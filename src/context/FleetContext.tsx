import { createContext, useContext, useState, useCallback } from 'react';
import type { ReactNode } from 'react';
import type { Obstacle } from '../logic/pathfinding';

export type DroneStatus = 'Idle' | 'Flying' | 'Returning to Base' | 'Processing Pickup' | 'Delivering (Payload Locked)' | 'Unloading Payload';

export interface DroneInfo {
    id: string;
    status: DroneStatus;
    battery: number; // percentage
    currentLat: number;
    currentLng: number;
    totalMissions: number;
    totalDistance: number; // in meters
}

interface FleetContextType {
    drones: DroneInfo[];
    updateDrone: (id: string, updates: Partial<DroneInfo>) => void;
    getBestDroneForMission: () => DroneInfo | undefined;
    addDrone: (drone: DroneInfo) => void;
    removeDrone: (id: string) => void;
    resetFleetStats: () => void;
    globalZones: Obstacle[];
    updateZones: (newZones: Obstacle[]) => void;
}

const FleetContext = createContext<FleetContextType | undefined>(undefined);

export const CRITICAL_BATTERY_LIMIT = 20;

export const FleetProvider = ({ children }: { children: ReactNode }) => {
    const [drones, setDrones] = useState<DroneInfo[]>([
        { id: 'Drone-Alpha', status: 'Idle', battery: 100, currentLat: 51.505, currentLng: -0.09, totalMissions: 48, totalDistance: 125000 },
        { id: 'Drone-Beta', status: 'Idle', battery: 85, currentLat: 51.51, currentLng: -0.095, totalMissions: 12, totalDistance: 32000 },
        { id: 'Drone-Gamma', status: 'Idle', battery: 40, currentLat: 51.515, currentLng: -0.1, totalMissions: 55, totalDistance: 150000 },
    ]);
    const [globalZones, setGlobalZonesState] = useState<Obstacle[]>([]);

    const updateDrone = (id: string, updates: Partial<DroneInfo>) => {
        setDrones((prev) =>
            prev.map((d) => (d.id === id ? { ...d, ...updates } : d))
        );
    };

    const getBestDroneForMission = () => {
        const availableDrones = drones.filter((d) => d.status === 'Idle');
        if (availableDrones.length === 0) return undefined;

        // Priority 1: Healthy (Total Missions <= 50) + Battery > CRITICAL_BATTERY_LIMIT
        const priority1 = availableDrones.filter(d => d.totalMissions <= 50 && d.battery > CRITICAL_BATTERY_LIMIT);
        if (priority1.length > 0) {
            return priority1.reduce((best, current) => current.battery > best.battery ? current : best);
        }

        // Priority 2: Healthy (Total Missions <= 50) + Battery <= CRITICAL_BATTERY_LIMIT
        const priority2 = availableDrones.filter(d => d.totalMissions <= 50 && d.battery <= CRITICAL_BATTERY_LIMIT);
        if (priority2.length > 0) {
            return priority2.reduce((best, current) => current.battery > best.battery ? current : best);
        }

        // Priority 3: No valid drone fit to fly safely (Maintenance Required + Battery <= CRITICAL_BATTERY_LIMIT)
        return undefined;
    };

    const addDrone = (drone: DroneInfo) => {
        if (!drones.some(d => d.id === drone.id)) {
            setDrones(prev => [...prev, drone]);
        } else {
            alert(`Drone with ID ${drone.id} already exists!`);
        }
    };

    const removeDrone = (id: string) => {
        setDrones(prev => prev.filter(d => d.id !== id));
    };

    const resetFleetStats = () => {
        setDrones(prev => prev.map(d => ({
            ...d,
            totalMissions: 0,
            totalDistance: 0
        })));
    };

    const updateZones = useCallback((newZones: Obstacle[]) => {
        setGlobalZonesState(prevZones => {
            const map = new Map<string, Obstacle>();
            // Add existing
            prevZones.forEach(z => map.set(z.id, z));
            // Add new (overwrites old if same ID)
            newZones.forEach(z => map.set(z.id, z));
            return Array.from(map.values());
        });
    }, []);

    return (
        <FleetContext.Provider value={{ drones, updateDrone, getBestDroneForMission, addDrone, removeDrone, resetFleetStats, globalZones, updateZones }}>
            {children}
        </FleetContext.Provider>
    );
};

export const useFleet = () => {
    const context = useContext(FleetContext);
    if (!context) {
        throw new Error('useFleet must be used within a FleetProvider');
    }
    return context;
};
