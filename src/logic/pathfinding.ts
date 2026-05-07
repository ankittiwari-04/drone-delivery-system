import { type LatLng, calculateDistance } from './tsp';

export interface Obstacle {
    id: string;
    lat: number;
    lng: number;
    radius: number; // meters, for circles
    shape?: 'circle' | 'polygon';
    width?: number; // meters, for polygons
    height?: number; // meters, for polygons
    type?: 'global-red' | 'global-yellow' | 'local' | 'live-active' | 'live-scheduled';
    label?: string;
}

export const GLOBAL_RESTRICTED_ZONES: Obstacle[] = [
    { id: 'static-india-red-1', lat: 28.5562, lng: 77.1000, radius: 5000, shape: 'circle', type: 'global-red' },
    { id: 'static-india-yellow-1', lat: 28.5562, lng: 77.1000, radius: 12000, shape: 'circle', type: 'global-yellow' }
];

export function isPointInObstacle(point: LatLng, obstacles: Obstacle[], safetyBuffer = 0): boolean {
    for (const obs of obstacles) {
        if (obs.type === 'global-yellow' || obs.type === 'live-scheduled') continue;

        if (obs.shape === 'polygon' && obs.width && obs.height) {
            // Approximate local distance in meters for rectangular bounding
            const R = 6371e3;
            const x = (point.lng - obs.lng) * (Math.PI / 180) * R * Math.cos(obs.lat * Math.PI / 180);
            const y = (point.lat - obs.lat) * (Math.PI / 180) * R;

            if (Math.abs(x) <= (obs.width / 2) + safetyBuffer && Math.abs(y) <= (obs.height / 2) + safetyBuffer) {
                return true;
            }
        } else {
            const dist = calculateDistance(point, { lat: obs.lat, lng: obs.lng });
            if (dist <= obs.radius + safetyBuffer) {
                return true;
            }
        }
    }
    return false;
}

export function findPath(start: LatLng, end: LatLng, obstacles: Obstacle[], timeoutMs: number = 500): LatLng[] {
    // 0. Zero Obstacles Check
    if (obstacles.length === 0) {
        return [start, end];
    }

    const startTime = Date.now();
    const MAX_ITERATIONS = 5000;
    let iterations = 0;

    // 1. Convert to Local Cartesian (meters) relative to Start
    const origin = start;

    // Helper to convert LatLng to Meters (x, y)
    function toMeters(p: LatLng): { x: number, y: number } {
        // Simple Equirectangular projection approximation for small areas
        const R = 6371e3;
        const x = (p.lng - origin.lng) * (Math.PI / 180) * R * Math.cos(origin.lat * Math.PI / 180);
        const y_val = (p.lat - origin.lat) * (Math.PI / 180) * R;
        return { x, y: y_val };
    }

    // Helper to convert Meters (x, y) back to LatLng
    function toLatLng(x: number, y: number): LatLng {
        const R = 6371e3;
        const lat = origin.lat + (y / R) * (180 / Math.PI);
        const lng = origin.lng + (x / (R * Math.cos(origin.lat * Math.PI / 180))) * (180 / Math.PI);
        return { lat, lng };
    }

    const startM = { x: 0, y: 0 };
    const endM = toMeters(end);

    // 1.5 Direct Path Check
    // Check if the straight line from startM to endM intersects any obstacle
    let blocked = false;
    const SAFETY_MARGIN = 5; // meters (should match or exceed resolution/buffer)

    for (const obs of obstacles) {
        if (obs.type === 'global-yellow' || obs.type === 'live-scheduled') continue;

        const om = toMeters(obs);
        let checkRadius = obs.radius;
        // For direct path segment check, treat polygon as a bounding circle to safely trigger A* fallback
        if (obs.shape === 'polygon' && obs.width && obs.height) {
            checkRadius = Math.sqrt(Math.pow(obs.width / 2, 2) + Math.pow(obs.height / 2, 2));
        }

        const l2 = (endM.x - startM.x) ** 2 + (endM.y - startM.y) ** 2;
        if (l2 === 0) {
            const dist = Math.sqrt((om.x - startM.x) ** 2 + (om.y - startM.y) ** 2);
            if (dist < checkRadius + SAFETY_MARGIN) {
                blocked = true;
                break;
            }
            continue;
        }

        let t = ((om.x - startM.x) * (endM.x - startM.x) + (om.y - startM.y) * (endM.y - startM.y)) / l2;
        t = Math.max(0, Math.min(1, t));
        const projX = startM.x + t * (endM.x - startM.x);
        const projY = startM.y + t * (endM.y - startM.y);

        const distToSegment = Math.sqrt((om.x - projX) ** 2 + (om.y - projY) ** 2);

        if (distToSegment < checkRadius + SAFETY_MARGIN) {
            blocked = true;
            break;
        }
    }

    if (!blocked) {
        return [start, end];
    }

    // 2. Define Grid
    const RESOLUTION = 5; // 5 meters per cell
    const BUFFER = 10; // 10 meters buffer around grid

    // Determine bounds
    let minX = Math.min(startM.x, endM.x);
    let maxX = Math.max(startM.x, endM.x);
    let minY = Math.min(startM.y, endM.y);
    let maxY = Math.max(startM.y, endM.y);

    obstacles.forEach(o => {
        const om = toMeters(o);
        minX = Math.min(minX, om.x - o.radius);
        maxX = Math.max(maxX, om.x + o.radius);
        minY = Math.min(minY, om.y - o.radius);
        maxY = Math.max(maxY, om.y + o.radius);
    });

    minX -= BUFFER;
    maxX += BUFFER;
    minY -= BUFFER;
    maxY += BUFFER;

    const width = Math.ceil((maxX - minX) / RESOLUTION);
    const height = Math.ceil((maxY - minY) / RESOLUTION);

    // 3. A* Algorithm
    interface Node {
        x: number;
        y: number;
        g: number;
        h: number;
        f: number;
        parent: Node | null;
        id: string; // "x,y"
    }

    const openSet: Node[] = [];
    const closedSet = new Set<string>();

    const startNode: Node = {
        x: Math.round((startM.x - minX) / RESOLUTION),
        y: Math.round((startM.y - minY) / RESOLUTION),
        g: 0,
        h: 0,
        f: 0,
        parent: null,
        id: `${Math.round((startM.x - minX) / RESOLUTION)},${Math.round((startM.y - minY) / RESOLUTION)}`
    };

    const targetX = Math.round((endM.x - minX) / RESOLUTION);
    const targetY = Math.round((endM.y - minY) / RESOLUTION);

    startNode.h = Math.sqrt(Math.pow(targetX - startNode.x, 2) + Math.pow(targetY - startNode.y, 2));
    startNode.f = startNode.g + startNode.h;

    openSet.push(startNode);

    // Obstacle map check
    function isWalkable(nx: number, ny: number): boolean {
        // Convert grid back to meters
        const mx = minX + nx * RESOLUTION;
        const my = minY + ny * RESOLUTION;

        for (const o of obstacles) {
            if (o.type === 'global-yellow' || o.type === 'live-scheduled') continue;

            const om = toMeters(o);
            if (o.shape === 'polygon' && o.width && o.height) {
                const dx = Math.abs(mx - om.x);
                const dy = Math.abs(my - om.y);
                // Sharp corners + 20m safety buffer
                if (dx <= (o.width / 2) + 20 && dy <= (o.height / 2) + 20) {
                    return false;
                }
            } else {
                const dist = Math.sqrt(Math.pow(mx - om.x, 2) + Math.pow(my - om.y, 2));
                if (dist < o.radius + RESOLUTION) { // Keep standard circle buffer
                    return false;
                }
            }
        }
        return true;
    }

    while (openSet.length > 0) {
        iterations++;
        // Check timeout every 100 iterations to save perf? No, just check directly, Date.now is fast enough.
        if (iterations > MAX_ITERATIONS || (iterations % 50 === 0 && Date.now() - startTime > timeoutMs)) {
            // Optimization: only check time every N iterations
            if (Date.now() - startTime > timeoutMs)
                throw new Error("Pathfinding timed out or exceeded max iterations.");
        }

        // Get lowest f
        let lowInd = 0;
        for (let i = 0; i < openSet.length; i++) {
            if (openSet[i].f < openSet[lowInd].f) {
                lowInd = i;
            }
        }
        let current = openSet[lowInd];

        // Found target? (Within 1 cell)
        if (Math.abs(current.x - targetX) <= 1 && Math.abs(current.y - targetY) <= 1) {
            // Reconstruct path
            const path: LatLng[] = [];
            let temp: Node | null = current;
            while (temp) {
                const mx = minX + temp.x * RESOLUTION;
                const my = minY + temp.y * RESOLUTION;
                path.push(toLatLng(mx, my));
                temp = temp.parent;
            }
            return path.reverse();
        }

        openSet.splice(lowInd, 1);
        closedSet.add(current.id);

        const neighbors = [
            { x: 0, y: -1 }, { x: 0, y: 1 }, // Top, Bottom
            { x: -1, y: 0 }, { x: 1, y: 0 }, // Left, Right
            { x: -1, y: -1 }, { x: 1, y: -1 }, // Diagonals
            { x: -1, y: 1 }, { x: 1, y: 1 }
        ];

        for (const n of neighbors) {
            const nx = current.x + n.x;
            const ny = current.y + n.y;

            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;

            const neighborId = `${nx},${ny}`;
            if (closedSet.has(neighborId)) continue;

            if (!isWalkable(nx, ny)) continue;

            const gScore = current.g + Math.sqrt(n.x * n.x + n.y * n.y); // 1 or 1.414

            let neighbor = openSet.find(node => node.id === neighborId);
            if (!neighbor) {
                neighbor = {
                    x: nx,
                    y: ny,
                    g: gScore,
                    h: Math.sqrt(Math.pow(targetX - nx, 2) + Math.pow(targetY - ny, 2)),
                    f: 0,
                    parent: current,
                    id: neighborId
                };
                neighbor.f = neighbor.g + neighbor.h;
                openSet.push(neighbor);
            } else if (gScore < neighbor.g) {
                neighbor.g = gScore;
                neighbor.parent = current;
                neighbor.f = neighbor.g + neighbor.h;
            }
        }
    }

    // No path found, return straight line for now or empty
    return [start, end];
}
