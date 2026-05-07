import { type LatLng, calculateDistance } from './tsp';

export function calculateFlightTime(path: LatLng[], speedMPS: number, stops: number): number {
    let totalDistance = 0;
    for (let i = 0; i < path.length - 1; i++) {
        totalDistance += calculateDistance(path[i], path[i + 1]);
    }

    const flightTime = totalDistance / speedMPS;
    const hoverTime = stops * 10;

    return flightTime + hoverTime;
}
