import { useFleet } from '../context/FleetContext';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Leaf, Clock, TrendingUp, AlertTriangle, Trash2 } from 'lucide-react';
import { flightLogger } from '../services/AutomatedLogger';
import { useState, useEffect } from 'react';

export function AnalyticsDashboard() {
    const { drones, resetFleetStats } = useFleet();
    const [logCount, setLogCount] = useState(flightLogger.getAllLogs().length);

    // Force re-render when logs update (e.g. after a flight)
    useEffect(() => {
        const interval = setInterval(() => {
            if (flightLogger.getAllLogs().length !== logCount) {
                setLogCount(flightLogger.getAllLogs().length);
            }
        }, 1000);
        return () => clearInterval(interval);
    }, [logCount]);

    // Calculate live ESG data based on fleet distance
    const totalDistanceFlown = drones ? drones.reduce((sum, drone) => sum + (drone.totalDistance || 0), 0) : 0;
    const totalKm = totalDistanceFlown / 1000;
    const co2Saved = totalKm * 0.15; // 0.15kg per km

    // Map logs to dynamic efficiency data
    const logs = flightLogger.getAllLogs() || [];
    const dynamicEfficiencyData = logs.map((log, index) => {
        if (!log || typeof log.totalDistance !== 'number') return null;

        // Drone time: user's exact flight time logged (fallback to 15m/s math)
        let droneTimeMins = log.flightTime ? log.flightTime / 60 : (log.totalDistance / 15) / 60;
        droneTimeMins = parseFloat((droneTimeMins || 0).toFixed(1));

        // Truck time: (distance / speed) * road multiplier
        const truckSpeed = 15; // 15 m/s
        const truckTimeSecs = (log.totalDistance / truckSpeed) * 1.3;
        const truckTimeMins = parseFloat((truckTimeSecs / 60).toFixed(1));

        return {
            name: `Route ${index + 1}`,
            Drone: Math.max(0.1, droneTimeMins),
            Truck: Math.max(0.1, truckTimeMins),
        };
    }).filter(Boolean);

    const displayData = dynamicEfficiencyData.length > 0 ? dynamicEfficiencyData : [
        { name: 'No Missions Yet', Drone: 0, Truck: 0 }
    ];

    const maintenanceDrones = drones.filter(d => d.totalMissions > 50);

    const handleClearHistory = () => {
        if (confirm("Are you sure you want to completely reset all ESG and Fleet statistics?")) {
            flightLogger.clearLogs();
            resetFleetStats();
            setLogCount(0);
        }
    };

    const CustomTooltip = ({ active, payload, label }: any) => {
        if (active && payload && payload.length) {
            const droneTime = payload[0].value;
            const truckTime = payload[1].value;
            const diff = truckTime - droneTime;
            return (
                <div className="bg-gray-800 p-3 border border-gray-600 rounded shadow-lg text-sm text-white">
                    <p className="font-bold border-b border-gray-700 pb-1 mb-1">{label}</p>
                    <p className="text-purple-400">Drone: {droneTime} mins</p>
                    <p className="text-blue-400">Truck: {truckTime} mins</p>
                    <p className="text-green-400 font-bold mt-1 pt-1 border-t border-gray-700">
                        Time Saved: {diff} mins!
                    </p>
                </div>
            );
        }
        return null;
    };

    return (
        <div className="w-full h-full bg-gray-900 p-8 flex flex-col z-10 text-white relative overflow-hidden">
            {/* Custom Cyber Purple Scrollbar Styling */}
            <style>{`
                .cyber-scrollbar::-webkit-scrollbar {
                    height: 8px;
                    width: 8px;
                }
                .cyber-scrollbar::-webkit-scrollbar-track {
                    background: #1F2937; /* gray-800 */
                    border-radius: 4px;
                }
                .cyber-scrollbar::-webkit-scrollbar-thumb {
                    background: #8B5CF6; /* Cyber Purple */
                    border-radius: 4px;
                }
                .cyber-scrollbar::-webkit-scrollbar-thumb:hover {
                    background: #A855F7;
                }
            `}</style>

            <div className="flex-none">
                <div className="flex justify-between items-center mb-8">
                    <h2 className="text-3xl font-bold bg-gradient-to-r from-green-400 to-blue-500 bg-clip-text text-transparent">
                        Business Analytics & ESG
                    </h2>
                    <button
                        onClick={handleClearHistory}
                        className="flex items-center gap-2 bg-red-900/40 hover:bg-red-900/60 text-red-400 border border-red-500/50 px-4 py-2 rounded-lg font-bold transition-colors"
                    >
                        <Trash2 size={16} /> Clear History
                    </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
                    {/* ESG Widget */}
                    <div className="bg-gray-800 p-6 rounded-xl border border-gray-700 shadow-lg flex flex-col justify-between relative overflow-hidden">
                        <div className="absolute top-0 right-0 p-4 opacity-10">
                            <Leaf size={100} />
                        </div>
                        <div>
                            <h3 className="text-gray-400 font-semibold mb-1 flex items-center gap-2">
                                <Leaf size={16} className="text-green-400" />
                                ESG Impact Tracker
                            </h3>
                            <p className="text-sm text-gray-500 mb-4">Total CO2 emissions saved compared to traditional truck delivery.</p>
                        </div>
                        <div>
                            <div className="text-4xl font-bold text-green-400">{co2Saved.toFixed(1)} <span className="text-xl text-gray-400">kg</span></div>
                            <div className="text-sm mt-2 text-gray-400">Based on <strong className="text-white">{totalKm.toFixed(1)}</strong> km flown</div>
                        </div>
                    </div>

                    {/* KPI Widget */}
                    <div className="bg-gray-800 p-6 rounded-xl border border-gray-700 shadow-lg flex flex-col justify-between relative overflow-hidden">
                        <div className="absolute top-0 right-0 p-4 opacity-10">
                            <TrendingUp size={100} />
                        </div>
                        <div>
                            <h3 className="text-gray-400 font-semibold mb-1 flex items-center gap-2">
                                <TrendingUp size={16} className="text-blue-400" />
                                Total Fleet Distance
                            </h3>
                            <p className="text-sm text-gray-500 mb-4">Cumulative distance flown across all active drones.</p>
                        </div>
                        <div>
                            <div className="text-4xl font-bold text-blue-400">{totalKm.toFixed(1)} <span className="text-xl text-gray-400">km</span></div>
                        </div>
                    </div>

                    {/* Maintenance Alerts */}
                    <div className="bg-gray-800 p-6 rounded-xl border border-gray-700 shadow-lg flex flex-col justify-between relative overflow-hidden">
                        <div className="absolute top-0 right-0 p-4 opacity-10">
                            <AlertTriangle size={100} className="text-yellow-500" />
                        </div>
                        <div>
                            <h3 className="text-gray-400 font-semibold mb-1 flex items-center gap-2">
                                <AlertTriangle size={16} className="text-yellow-400" />
                                Predictive Maintenance
                            </h3>
                            <p className="text-sm text-gray-500 mb-4">Drones exceeding 50 missions require immediate inspection.</p>
                        </div>
                        <div>
                            {maintenanceDrones.length > 0 ? (
                                <div className="space-y-2 max-h-24 cyber-scrollbar overflow-y-auto">
                                    {maintenanceDrones.map(d => (
                                        <div key={d.id} className="bg-red-900/30 border border-red-500/50 text-red-400 px-3 py-2 rounded text-sm font-bold flex justify-between">
                                            <span>{d.id}</span>
                                            <span>{d.totalMissions} missions</span>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="text-xl font-bold text-green-400">All Systems Nominal</div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Scrollable Chart Area */}
            <div className="flex-1 overflow-y-auto cyber-scrollbar min-h-0 flex flex-col pb-4">
                <div className="bg-gray-800 p-6 rounded-xl border border-gray-700 shadow-lg flex-1 flex flex-col min-h-0">
                    <h3 className="text-gray-400 font-semibold mb-4 flex items-center gap-2 flex-none">
                        <Clock size={16} className="text-purple-400" />
                        Delivery Time Efficiency (Mins) - Drone vs Truck
                    </h3>
                    <div className="flex-1 w-full overflow-x-auto cyber-scrollbar">
                        <div style={{ minWidth: '1200px', height: '100%' }} className="min-h-[250px]">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart
                                    data={displayData}
                                    margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
                                >
                                    <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                                    <XAxis dataKey="name" stroke="#9CA3AF" />
                                    <YAxis stroke="#9CA3AF" />
                                    <Tooltip content={<CustomTooltip />} cursor={{ fill: '#374151' }} />
                                    <Legend />
                                    <Bar dataKey="Drone" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
                                    <Bar dataKey="Truck" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
