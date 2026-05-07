import React, { useState, useEffect } from 'react';
import type { LatLng } from '../logic/tsp';
import type { Obstacle } from '../logic/pathfinding';
import type { LinearMissionPoints } from '../App';
import { isPointInObstacle, GLOBAL_RESTRICTED_ZONES } from '../logic/pathfinding';
import { Plus, Trash2, Play, Map as MapIcon, RotateCcw, Package, ShieldCheck, ShieldAlert, Home, Flag, AlertTriangle, Zap, Database } from 'lucide-react';
import { useFleet } from '../context/FleetContext';

interface SidebarProps {
    missionPoints: LinearMissionPoints;
    setMissionPoints: React.Dispatch<React.SetStateAction<LinearMissionPoints>>;
    obstacles: Obstacle[];
    setObstacles: React.Dispatch<React.SetStateAction<Obstacle[]>>;
    globalZones?: Obstacle[];
    onOptimize: () => void;
    onSimulate: () => void;
    speed: number | '';
    setSpeed: (s: number | '') => void;
    onConnect: () => void;
    onUpload: () => void;
    isDroneConnected?: boolean;
    isMockEnabled?: boolean;
    setIsMockEnabled?: (val: boolean) => void;
    portInfo?: string;
    serialLogs?: string[];
    isWeatherHazardous: boolean;
    weatherReason: string | null;
    onDownloadLog: () => void;
    pendingMission: { path: LatLng[], droneId: string, duration: number, altitude: number, rtbIndex: number, totalDist: number } | null;
    onSimulateOrder: (order: { start: string, pickup: string, dropoff: string }) => void;
}

const MissionPointInput = ({ label, icon: Icon, pointKey, missionPoints, updatePoint, colorClass }: any) => {
    return (
        <div className="flex flex-col gap-1">
            <label className={`text-xs ${colorClass} flex items-center gap-1 font-bold`}><Icon size={12}/> {label}</label>
            <div className="flex gap-2">
                <div className="flex-1">
                    <span className="text-[8px] text-gray-500 uppercase font-bold block mb-0.5">Latitude</span>
                    <input 
                        type="number" 
                        value={missionPoints[pointKey]?.lat || ''} 
                        onChange={e => updatePoint(pointKey, 'lat', e.target.value)} 
                        placeholder="0.0000" 
                        className="w-full bg-gray-700 p-2 rounded text-xs text-white border border-gray-600 focus:border-blue-500 transition-colors" 
                    />
                </div>
                <div className="flex-1">
                    <span className="text-[8px] text-gray-500 uppercase font-bold block mb-0.5">Longitude</span>
                    <input 
                        type="number" 
                        value={missionPoints[pointKey]?.lng || ''} 
                        onChange={e => updatePoint(pointKey, 'lng', e.target.value)} 
                        placeholder="0.0000" 
                        className="w-full bg-gray-700 p-2 rounded text-xs text-white border border-gray-600 focus:border-blue-500 transition-colors" 
                    />
                </div>
            </div>
        </div>
    );
};

export const Sidebar = React.memo(function Sidebar({ missionPoints, setMissionPoints, obstacles, setObstacles, globalZones = [], onOptimize, onSimulate, speed, setSpeed, onConnect, onUpload, isDroneConnected, isMockEnabled, setIsMockEnabled, portInfo, serialLogs, isWeatherHazardous, weatherReason, onDownloadLog, pendingMission, onSimulateOrder }: SidebarProps) {
    const [newObs, setNewObs] = useState({ lat: '', lng: '', radius: '' });
    const [newDrone, setNewDrone] = useState({ id: `Drone-${Date.now().toString().slice(-4)}`, lat: '51.520', lng: '-0.11' });
    const { addDrone, removeDrone, drones } = useFleet();

    const handleAddDrone = () => {
        if (newDrone.id && newDrone.lat && newDrone.lng) {
            addDrone({
                id: newDrone.id,
                status: 'Idle',
                battery: 100,
                currentLat: parseFloat(newDrone.lat),
                currentLng: parseFloat(newDrone.lng),
                totalMissions: 0,
                totalDistance: 0
            });
            // Reset Drone ID with random suffix to prevent duplicates
            setNewDrone({ id: `Drone-${Date.now().toString().slice(-4)}`, lat: '51.520', lng: '-0.11' });
        }
    };

    const addObstacle = () => {
        if (newObs.lat && newObs.lng && newObs.radius) {
            setObstacles([...obstacles, { id: `manual-${Date.now()}`, lat: parseFloat(newObs.lat), lng: parseFloat(newObs.lng), radius: parseFloat(newObs.radius), shape: 'circle', type: 'local' }]);
            setNewObs({ lat: '', lng: '', radius: '' });
        }
    };

    const updatePoint = (point: 'start' | 'pickup' | 'dropoff', field: 'lat' | 'lng', value: string) => {
        setMissionPoints(prev => {
            const current = prev[point] || { lat: 0, lng: 0 };
            const parsed = parseFloat(value);
            return {
                ...prev,
                [point]: {
                    ...current,
                    [field]: isNaN(parsed) ? 0 : parsed
                }
            };
        });
    };

    useEffect(() => {
        if (missionPoints.start && missionPoints.pickup && missionPoints.dropoff) {
            onOptimize();
        }
    }, [missionPoints.start?.lat, missionPoints.start?.lng, missionPoints.pickup?.lat, missionPoints.pickup?.lng, missionPoints.dropoff?.lat, missionPoints.dropoff?.lng]);

    const hasConflict = [missionPoints.start, missionPoints.pickup, missionPoints.dropoff].some(l => l && (isPointInObstacle(l, obstacles) || isPointInObstacle(l, [...GLOBAL_RESTRICTED_ZONES, ...globalZones])));

    return (
        <div className="w-80 bg-gray-900 text-white h-screen p-4 overflow-y-auto flex flex-col gap-6 shadow-xl z-20 relative">
            <h1 className="text-2xl font-bold text-blue-400 flex items-center gap-2">
                <MapIcon /> Mission Control
            </h1>

            {/* Flight Parameters */}
            <div className="bg-gray-800 p-4 rounded-lg">
                <h2 className="font-semibold mb-2">Parameters</h2>
                <div className="flex flex-col gap-2">
                    <label className="text-xs text-gray-400">Drone Speed (m/s)</label>
                    <input
                        type="number"
                        min="1"
                        step="1"
                        value={speed}
                        onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            setSpeed(isNaN(val) ? '' : val);
                        }}
                        className="bg-gray-700 p-2 rounded text-sm w-full"
                    />
                </div>
            </div>
            {/* Automated B2B Order Ingestion */}
            <div className="bg-gray-800 p-4 rounded-lg flex-1 flex flex-col gap-4 border border-blue-500/20 shadow-lg">
                <div className="flex justify-between items-center">
                    <h2 className="font-semibold flex items-center gap-2">Mission Control</h2>
                    <div className="text-[10px] bg-green-500/20 text-green-400 px-2 py-0.5 rounded border border-green-500/30 font-bold uppercase tracking-wider">
                        Hybrid Mode Active
                    </div>
                </div>
                
                <button 
                    onClick={() => onSimulateOrder({
                        start: 'KIET Group of Institutions, Ghaziabad',
                        pickup: 'Pakwan Restaurant, Ghaziabad',
                        dropoff: 'Raj Nagar Extension, Ghaziabad'
                    })}
                    className="w-full bg-blue-600 hover:bg-blue-500 py-3 rounded-lg flex items-center justify-center gap-2 font-bold transition-all shadow-lg shadow-blue-500/20 active:scale-95 text-sm"
                >
                    <Zap size={16} fill="currentColor" />
                    SIMULATE INCOMING ORDER
                </button>

                <div className="border-t border-gray-700 pt-4 flex flex-col gap-6">
                    <h3 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest flex items-center gap-1">
                        <Database size={12} />
                        Advanced Mission Parameters
                    </h3>
                    
                    <div className="space-y-6">
                        <MissionPointInput 
                            label="Start Position" icon={Home} pointKey="start" 
                            missionPoints={missionPoints} updatePoint={updatePoint} colorClass="text-blue-400" 
                        />
                        
                        <MissionPointInput 
                            label="Pickup Point" icon={Package} pointKey="pickup" 
                            missionPoints={missionPoints} updatePoint={updatePoint} colorClass="text-yellow-400" 
                        />
                        
                        <MissionPointInput 
                            label="Drop-off Point" icon={Flag} pointKey="dropoff" 
                            missionPoints={missionPoints} updatePoint={updatePoint} colorClass="text-green-400" 
                        />
                    </div>
                </div>

                {pendingMission && (
                    <div className="bg-gray-700 p-3 rounded mt-2 border border-blue-500/50">
                        <h3 className="text-sm font-semibold mb-1 text-blue-300">Mission Summary (Including RTB)</h3>
                        <div className="text-xs flex justify-between">
                            <span className="text-gray-400">Est. Time:</span>
                            <span className="font-mono">{Math.round(pendingMission.duration / 60)} min</span>
                        </div>
                        <div className="text-xs flex justify-between">
                            <span className="text-gray-400">Total Dist:</span>
                            <span className="font-mono">{(pendingMission.totalDist / 1000).toFixed(2)} km</span>
                        </div>
                        {(() => {
                            const drone = drones.find(d => d.id === pendingMission.droneId);
                            // Simple battery heuristic: 1 min flight = 2% battery
                            const requiredBattery = (pendingMission.duration / 60) * 2; 
                            if (drone && drone.battery < requiredBattery) {
                                return (
                                    <div className="mt-2 text-xs text-red-400 font-bold flex items-center gap-1 animate-pulse">
                                        <AlertTriangle size={14} />
                                        LOW ENERGY WARNING
                                    </div>
                                );
                            }
                            return null;
                        })()}
                    </div>
                )}
            </div>

            {/* Obstacles (Admin Only) */}
            <div className="bg-gray-800 p-4 rounded-lg flex-1">
                <h2 className="font-semibold mb-2 text-red-500 flex items-center gap-2"><MapIcon size={16} /> Manual No-Go Zones (Solid)</h2>
                <div className="flex gap-2 mb-2">
                    <input
                        type="number" placeholder="Lat"
                        className="w-[28%] bg-gray-700 p-1 rounded text-xs"
                        value={newObs.lat} onChange={e => setNewObs({ ...newObs, lat: e.target.value })}
                    />
                    <input
                        type="number" placeholder="Lng"
                        className="w-[28%] bg-gray-700 p-1 rounded text-xs"
                        value={newObs.lng} onChange={e => setNewObs({ ...newObs, lng: e.target.value })}
                    />
                    <input
                        type="number" placeholder="R(m)"
                        className="w-[20%] bg-gray-700 p-1 rounded text-xs"
                        value={newObs.radius} onChange={e => setNewObs({ ...newObs, radius: e.target.value })}
                    />
                    <button onClick={addObstacle} className="bg-red-600 p-1 rounded hover:bg-red-500">
                        <Plus size={16} />
                    </button>
                </div>
                <ul className="space-y-1 max-h-40 overflow-y-auto">
                    {obstacles.map((o, i) => (
                        <li key={i} className="flex justify-between items-center text-sm bg-gray-700 p-2 rounded border-l-4 border-red-600">
                            <span>{o.radius}m Circle</span>
                            <button onClick={() => setObstacles(obstacles.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-300">
                                <Trash2 size={14} />
                            </button>
                        </li>
                    ))}
                </ul>
            </div>

            {/* Fleet Management - Add Drone */}
            <div className="bg-gray-800 p-4 rounded-lg flex-1">
                <h2 className="font-semibold mb-2 text-green-400">Add Drone to Fleet</h2>
                <div className="flex flex-col gap-2 mb-2">
                    <input
                        type="text" placeholder="Drone ID"
                        className="w-full bg-gray-700 p-1 rounded text-xs"
                        value={newDrone.id} onChange={e => setNewDrone({ ...newDrone, id: e.target.value })}
                    />
                    <div className="flex gap-2">
                        <input
                            type="number" placeholder="Lat"
                            className="w-1/2 bg-gray-700 p-1 rounded text-xs"
                            value={newDrone.lat} onChange={e => setNewDrone({ ...newDrone, lat: e.target.value })}
                        />
                        <input
                            type="number" placeholder="Lng"
                            className="w-1/2 bg-gray-700 p-1 rounded text-xs"
                            value={newDrone.lng} onChange={e => setNewDrone({ ...newDrone, lng: e.target.value })}
                        />
                    </div>
                    <button onClick={handleAddDrone} className="w-full bg-green-600 p-1 rounded hover:bg-green-500 flex justify-center text-xs">
                        <Plus size={16} /> Deploy Drone
                    </button>
                </div>

                <div className="mt-4">
                    <h3 className="font-semibold mb-2 text-sm text-gray-400 border-b border-gray-700 pb-1">Current Fleet Status</h3>
                    <ul className="space-y-2 mt-2">
                        {drones.map((d, _, arr) => {
                            const isMaintenance = d.totalMissions > 50;
                            const isOnlyAvailable = isMaintenance && arr.every(drone => drone.totalMissions > 50 || drone.status !== 'Idle');

                            const handleDelete = () => {
                                if (d.status === 'Flying') {
                                    alert('Cannot remove an active drone. Please land or cancel mission first.');
                                    return;
                                }
                                if (window.confirm(`Are you sure you want to permanently delete ${d.id}?`)) {
                                    removeDrone(d.id);
                                }
                            };

                            return (
                                <li key={d.id} className={`text-xs p-2 rounded transition-colors ${isOnlyAvailable ? 'bg-red-900/40 border border-red-500 shadow-[0_0_15px_rgba(239,68,68,0.3)] animate-pulse' : 'bg-gray-700'}`}>
                                    <div className="flex justify-between items-center mb-1">
                                        <div className="flex items-center gap-2">
                                            <span className="font-bold text-blue-300">{d.id}</span>
                                            <button onClick={handleDelete} className="text-gray-400 hover:text-red-400 transition-colors" title="Remove Drone">
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                        <span className={`px-1 rounded bg-black/50 ${d.status === 'Idle' ? 'text-green-400' : 'text-yellow-400'}`}>{d.status}</span>
                                    </div>
                                    <div className="flex justify-between text-gray-400 mt-1 pt-1 border-t border-gray-600">
                                        <span>Missions: {d.totalMissions}</span>
                                        <span>Dist: {(d.totalDistance / 1000).toFixed(1)}km</span>
                                    </div>
                                    {isMaintenance && (
                                        <div className={`mt-1 font-bold px-1 py-0.5 rounded text-center border ${isOnlyAvailable ? 'text-white bg-red-600 border-red-400 animate-none' : 'text-red-400 bg-red-900/30 animate-pulse border-red-500/50'}`}>
                                            ⚠️ Maintenance Required
                                        </div>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </div>
            </div>

            {/* Hardware Controls & Logs */}
            <div className="bg-gray-800 p-4 rounded-lg flex flex-col gap-2">
                <h2 className="font-semibold text-yellow-400 flex items-center gap-2">
                    <Database size={16} /> Drone Link & Logs
                </h2>
                <div className="flex justify-between items-center mb-1 px-1">
                    <span className="text-[10px] text-gray-400 uppercase font-bold tracking-wider">Simulation Mode</span>
                    <button 
                        onClick={() => setIsMockEnabled?.(!isMockEnabled)}
                        className={`w-10 h-5 rounded-full p-1 transition-colors ${isMockEnabled ? 'bg-indigo-600' : 'bg-gray-700'}`}
                    >
                        <div className={`w-3 h-3 bg-white rounded-full transition-transform ${isMockEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                </div>
                <div className="flex flex-col gap-2">
                    <div className="flex gap-2">
                        <button 
                            onClick={onConnect} 
                            className={`flex-1 py-1 rounded text-xs font-bold transition-colors ${isDroneConnected ? 'bg-green-600 text-white' : 'bg-gray-700 hover:bg-gray-600 text-gray-300'}`}
                        >
                            {isDroneConnected ? `Connected (${portInfo})` : 'Connect Serial'}
                        </button>
                        <button 
                            onClick={onUpload} 
                            disabled={!isDroneConnected}
                            className={`flex-1 py-1 rounded text-xs font-bold transition-colors ${isDroneConnected ? 'bg-yellow-600 hover:bg-yellow-500' : 'bg-gray-700 text-gray-500 cursor-not-allowed'}`}
                        >
                            Upload Mission
                        </button>
                    </div>

                    {/* MAVLink / Serial Console Area */}
                    <div className="bg-black/80 rounded border border-gray-700 p-2 h-32 overflow-y-auto font-mono text-[10px] text-green-400">
                        {serialLogs && serialLogs.length > 0 ? (
                            serialLogs.map((log, i) => <div key={i} className="mb-0.5 whitespace-pre-wrap">{log}</div>)
                        ) : (
                            <div className="text-gray-600 italic">No telemetry data...</div>
                        )}
                    </div>

                    <button onClick={onDownloadLog} className="w-full bg-blue-600 hover:bg-blue-500 py-1 rounded text-xs font-semibold">
                        Download Last Flight Log (JSON)
                    </button>
                </div>
            </div>

            <div className="flex flex-col gap-2 mt-auto">
                {/* Professional Safety HUD */}
                <div className="flex items-center gap-2 text-[10px] font-semibold p-2 bg-gray-800 rounded border border-gray-700">
                    {hasConflict ? (
                        <>
                            <ShieldAlert size={16} className="text-red-500 flex-shrink-0" />
                            <span className="text-red-500">LEGAL CONFLICT</span>
                        </>
                    ) : (
                        <>
                            <ShieldCheck size={16} className="text-green-400 flex-shrink-0" />
                            <span className="text-green-400">COMPLIANCE: VERIFIED</span>
                        </>
                    )}
                </div>

                <div className="flex gap-2">
                    <button
                        onClick={onOptimize}
                        className={`flex-1 bg-green-600 hover:bg-green-500 py-2 rounded font-semibold flex justify-center items-center gap-2`}
                    >
                        <RotateCcw size={18} /> Optimize
                    </button>
                    <button
                        onClick={onSimulate}
                        disabled={isWeatherHazardous || hasConflict}
                        title={isWeatherHazardous ? weatherReason || "Hazardous Weather" : (hasConflict ? "Critical Path Conflict" : "")}
                        className={`flex-1 ${isWeatherHazardous || hasConflict ? 'bg-gray-600 cursor-not-allowed text-gray-400' : 'bg-indigo-600 hover:bg-indigo-500'} py-2 rounded font-semibold flex justify-center items-center gap-2`}
                    >
                        <Play size={18} /> Fly
                    </button>
                </div>
            </div>
        </div>
    );
});
