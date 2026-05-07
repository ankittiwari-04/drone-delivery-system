
export interface LatLng {
    lat: number;
    lng: number;
    id?: string;
}

export function calculateDistance(p1: LatLng, p2: LatLng): number {
    const R = 6371e3; // metres
    const φ1 = p1.lat * Math.PI / 180;
    const φ2 = p2.lat * Math.PI / 180;
    const Δφ = (p2.lat - p1.lat) * Math.PI / 180;
    const Δλ = (p2.lng - p1.lng) * Math.PI / 180;

    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
        Math.cos(φ1) * Math.cos(φ2) *
        Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
}

export function solveTSP(locations: LatLng[]): LatLng[] {
    if (locations.length <= 2) return locations;

    // Nearest Neighbor Heuristic
    const unvisited = [...locations];
    const path: LatLng[] = [];

    // Start with the first location (Depot/Start)
    let current = unvisited.shift()!;
    path.push(current);

    while (unvisited.length > 0) {
        let nearestIndex = -1;
        let minDist = Infinity;

        for (let i = 0; i < unvisited.length; i++) {
            const dist = calculateDistance(current, unvisited[i]);
            if (dist < minDist) {
                minDist = dist;
                nearestIndex = i;
            }
        }

        if (nearestIndex !== -1) {
            current = unvisited.splice(nearestIndex, 1)[0];
            path.push(current);
        } else {
            break; // Should not happen
        }
    }

    // Return to start is handled by the caller constructing leg-by-leg path
    // or we can just return the ordered list of visits.
    // The previous implementation returned an ordered list.

    return path;
}
