import { type LatLng, calculateDistance } from '../logic/tsp';
import { findPath, type Obstacle } from '../logic/pathfinding';
import { calculateFlightTime } from '../logic/flightTime';

export type OptimizerMessageData = {
    pointsToVisit: LatLng[];
    obstacles: Obstacle[];
    speed: number;
    assignedDroneId: string;
};

self.onmessage = (e: MessageEvent<OptimizerMessageData>) => {
    const { pointsToVisit, obstacles, speed, assignedDroneId } = e.data;

    try {
        if (pointsToVisit.length !== 3) {
            throw new Error("Linear Mission requires exactly 3 points: Start, Pickup, Dropoff");
        }

        const [start, pickup, dropoff] = pointsToVisit;

        const getLegPath = (p1: LatLng, p2: LatLng) => {
            const dist = calculateDistance(p1, p2);
            // If distance > 50km, skip A* grid search (prevent worker timeout)
            if (dist > 50000) {
                return [p1, p2];
            }
            return findPath(p1, p2, obstacles);
        };

        // Leg 1: Start -> Pickup
        const leg1 = getLegPath(start, pickup);

        // Leg 2: Pickup -> Dropoff
        const leg2 = getLegPath(pickup, dropoff);

        let fullPath: LatLng[] = [];
        fullPath = fullPath.concat(leg1);
        fullPath = fullPath.concat(leg2.slice(1));
        
        const rtbIndex = fullPath.length - 1;
        
        // DEFAULT: Always include RTB leg for a closed-loop mission
        const leg3 = getLegPath(dropoff, start);
        fullPath = fullPath.concat(leg3.slice(1));
        
        // Explicitly force closure: ensure the very last point is EXACTLY the start point
        if (fullPath.length > 0) {
            fullPath[fullPath.length - 1] = start;
        }

        // Calculate Time and Exact Distance
        let totalDist = 0;
        for (let i = 0; i < fullPath.length - 1; i++) {
            totalDist += calculateDistance(fullPath[i], fullPath[i + 1]);
        }
        
        const time = calculateFlightTime(fullPath, speed || 10, pointsToVisit.length);

        // Single Drone default altitude
        const assignedAltitude = 50;

        self.postMessage({
            type: 'SUCCESS',
            payload: {
                path: fullPath,
                droneId: assignedDroneId,
                duration: time,
                totalDist: totalDist,
                altitude: assignedAltitude,
                rtbIndex: rtbIndex
            }
        });
    } catch (err: any) {
        self.postMessage({
            type: 'ERROR',
            error: err.message || 'Unknown error in Web Worker'
        });
    }
};
