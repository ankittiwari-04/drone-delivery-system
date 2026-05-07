import { MapContainer, TileLayer, Marker, Popup, Polyline, Circle, Rectangle, useMap } from 'react-leaflet';
import type { LatLng } from '../logic/tsp';
import type { Obstacle } from '../logic/pathfinding';
import { GLOBAL_RESTRICTED_ZONES } from '../logic/pathfinding';
import L from 'leaflet';
import React, { useEffect, useState, useRef, useMemo } from 'react';
import droneIconUrl from '../assets/drone.svg';
import { useFleet } from '../context/FleetContext';
import { checkHazardousWeather, type WeatherPoint } from '../services/WeatherService';
import type { DroneInfo } from '../context/FleetContext';
import type { ActiveMission, LinearMissionPoints } from '../App';

// Fix Leaflet icon issue
import icon from 'leaflet/dist/images/marker-icon.png';
import iconShadow from 'leaflet/dist/images/marker-shadow.png';

let DefaultIcon = L.icon({
    iconUrl: icon,
    shadowUrl: iconShadow,
    iconSize: [25, 41],
    iconAnchor: [12, 41]
});

L.Marker.prototype.options.icon = DefaultIcon;

interface RealWorldMapProps {
    activeMission: ActiveMission | null;
    pendingMission: { path: LatLng[], droneId: string, duration: number, altitude: number, totalDist: number } | null;
    onAddDroneClick: (lat: number, lng: number) => void;
    obstacles: Obstacle[];
    missionPoints?: LinearMissionPoints;
    pointWeather?: WeatherPoint[];
    role?: 'Admin' | 'Pilot' | 'Client';
    clientId?: string | null;
}

function MapController({ currentPosition }: { currentPosition: LatLng }) {
    const map = useMap();
    useEffect(() => {
        map.panTo([currentPosition.lat, currentPosition.lng]);
    }, [currentPosition, map]);
    return null;
}

function MapResetController({ center }: { center: LatLng }) {
    const map = useMap();
    useEffect(() => {
        map.setView([center.lat, center.lng], 13);
    }, [center.lat, center.lng, map]);
    return null;
}

const NoGoZone = React.memo(({ obstacle }: { obstacle: Obstacle }) => {
    const isGlobalRed = obstacle.type === 'global-red';
    const isGlobalYellow = obstacle.type === 'global-yellow';
    const isLiveActive = obstacle.type === 'live-active';
    const isLiveScheduled = obstacle.type === 'live-scheduled';
    
    let color = 'red';
    let fillOpacity = 0.7;
    let className = '';
    let dashArray = '';

    if (isGlobalRed) {
        fillOpacity = 0.3;
    } else if (isGlobalYellow) {
        color = 'yellow';
        fillOpacity = 0.15;
    } else if (isLiveActive) {
        color = '#ff0044';
        fillOpacity = 0.4;
        className = 'animate-pulse';
    } else if (isLiveScheduled) {
        color = 'orange';
        fillOpacity = 0.2;
        dashArray = '10, 10';
    } else if (obstacle.id === 'drone-x') {
        color = '#ff6b00';
        fillOpacity = 1.0;
        className = 'animate-ping scale-125';
    } else if (obstacle.id.startsWith('dynamic') || obstacle.id.startsWith('hardcoded') || obstacle.id.startsWith('sudden') || obstacle.id.startsWith('fallback') || obstacle.id.startsWith('bird')) {
        color = '#ff6b00';
        fillOpacity = 0.9;
        className = 'animate-pulse scale-110'; 
    }

    if ((obstacle.id.startsWith('sudden') || obstacle.id.startsWith('fallback')) && !(obstacle as any).isTriggered) return null;

    if (obstacle.shape === 'polygon' && obstacle.width && obstacle.height) {
        const dLat = (obstacle.height / 2) / 111320;
        const dLng = (obstacle.width / 2) / (111320 * Math.cos(obstacle.lat * Math.PI / 180));
        return (
            <Rectangle
                bounds={[
                    [obstacle.lat - dLat, obstacle.lng - dLng],
                    [obstacle.lat + dLat, obstacle.lng + dLng]
                ]}
                pathOptions={{ color, fillColor: color, fillOpacity, className, dashArray }}
            >
                <Popup>{obstacle.label || (isGlobalRed ? 'Global No-Fly Polygon' : isGlobalYellow ? 'Warning: Yellow Advisory Polygon' : 'Local Polygon')}</Popup>
            </Rectangle>
        );
    }

    return (
        <Circle
            center={[obstacle.lat, obstacle.lng]}
            radius={obstacle.radius}
            pathOptions={{ 
                color, 
                fillColor: color, 
                fillOpacity, 
                className, 
                dashArray,
                pane: (obstacle.id.startsWith('dynamic') || obstacle.id.startsWith('hardcoded') || obstacle.id.startsWith('sudden') || obstacle.id.startsWith('fallback') || obstacle.id.startsWith('bird')) ? 'markerPane' : 'overlayPane'
            }}
        >
            <Popup>
                {obstacle.label || (
                    isGlobalYellow ? 'Warning: Yellow Advisory Zone' :
                    isGlobalRed ? 'Permanent FRZ (Flight Restriction Zone) - RED' :
                    'Manual Local Restriction'
                )}
            </Popup>
        </Circle>
    );
});

const FlightPath = React.memo(({ path, color, isEvading, currentPos }: { path: LatLng[], color: string, isEvading?: boolean, currentPos?: LatLng }) => {
    const positions = useMemo(() => {
        let base = path.map(p => [p.lat, p.lng] as [number, number]);
        
        // MANDATORY HARD-FIX: Force absolute visual closure for default closed-loop
        if (base.length > 0) {
            const home = base[0];
            const currentLast = base[base.length - 1];
            // If the last point isn't already Home, force a line back to Home
            if (Math.abs(home[0] - currentLast[0]) > 0.0001 || Math.abs(home[1] - currentLast[1]) > 0.0001) {
                base.push(home);
            }
        }

        if (isEvading && currentPos) {
            const mid = Math.floor(base.length / 2);
            base.splice(mid, 0, [currentPos.lat, currentPos.lng]);
        }
        return base;
    }, [path, isEvading, currentPos]);
    
    return (
        <>
            <Polyline
                positions={positions}
                pathOptions={{ color, weight: isEvading ? 6 : 4, opacity: 0.8 }}
            />
            {isEvading && (
                <Polyline
                    positions={positions}
                    pathOptions={{ color: '#ff0000', weight: 4, opacity: 1.0, dashArray: '2, 8' }}
                />
            )}
        </>
    );
});

export const DroneIcon = React.memo(function DroneIcon({ drone, isAssigned, activeMission }: { drone: DroneInfo, isAssigned: boolean, activeMission?: ActiveMission }) {
    const [droneWeather, setDroneWeather] = useState<WeatherPoint | null>(null);
    const markerRef = useRef<L.Marker>(null);
    const prevPosRef = useRef<LatLng | null>(null);
    const headingRef = useRef(0);

    if (activeMission && prevPosRef.current) {
        const dLat = activeMission.currentPosition.lat - prevPosRef.current.lat;
        const dLng = activeMission.currentPosition.lng - prevPosRef.current.lng;
        if (dLat !== 0 || dLng !== 0) {
            headingRef.current = 90 - (Math.atan2(dLat, dLng) * 180 / Math.PI);
        }
    }
    if (activeMission) prevPosRef.current = activeMission.currentPosition;

    const handleMouseOver = () => {
        if (!droneWeather) {
            checkHazardousWeather(drone.currentLat, drone.currentLng).then(setDroneWeather);
        }
        markerRef.current?.openPopup();
    };

    const handleMouseOut = () => {
        markerRef.current?.closePopup();
    };

    const currentPosition = activeMission ? activeMission.currentPosition : { lat: drone.currentLat, lng: drone.currentLng };
    const isFlashing = activeMission?.proximityWarning;
    let iconFilter = '';
    if (isFlashing) {
        iconFilter = 'drop-shadow(0 0 20px #ff0000) drop-shadow(0 0 10px #ff0000)';
    }

    return (
        <Marker
            ref={markerRef}
            position={[currentPosition.lat, currentPosition.lng]}
            eventHandlers={{ mouseover: handleMouseOver, mouseout: handleMouseOut }}
            icon={L.divIcon({
                className: 'bg-transparent',
                html: `<div style="transform: rotate(${isAssigned && drone.status === 'Flying' ? headingRef.current : 0}deg); transition: transform 0.1s linear; display: flex; flex-direction: column; align-items: center;">
                    <div class="${isFlashing ? 'animate-pulse' : ''}" style="${iconFilter ? `filter: ${iconFilter};` : ''} ${isFlashing ? 'transform: scale(2);' : ''}">
                        <img src="${droneIconUrl}" width="34" height="34" alt="${drone.id}" style="${isFlashing ? 'border: 3px solid red; border-radius: 50%; padding: 1px; background: rgba(255,0,0,0.4);' : ''}" />
                    </div>
                    <div class="bg-black/70 text-white text-[10px] px-1 rounded mt-1 whitespace-nowrap border ${isFlashing ? 'border-red-500 text-red-400 font-bold' : 'border-transparent'}">${drone.id} (${drone.battery}%) ${activeMission ? `[${activeMission.altitude}m]` : ''}</div>
                </div>`,
                iconSize: [34, 34],
                iconAnchor: [17, 17]
            })}
        >
            <Popup closeButton={false}>
                <div className="text-xs font-mono p-1">
                    <strong className="text-blue-600">{drone.id}</strong> - {drone.status}<br />
                    🔋 {drone.battery}%<br />
                    {activeMission && <span>Alt: {activeMission.altitude}m<br /></span>}
                    {isFlashing && <span className="text-red-500 font-bold animate-pulse">PROXIMITY WARNING<br /></span>}
                    {droneWeather ? (
                        <div className="mt-1 border-t pt-1">
                            💨 Wind: {droneWeather.windSpeed} m/s<br />
                            🌧 Rain: {droneWeather.precipitation} mm
                        </div>
                    ) : (
                        <em className="text-gray-400">Fetching weather...</em>
                    )}
                </div>
            </Popup>
        </Marker>
    );
});

const DeliveryWaypoint = React.memo(({ loc, title, emoji, wpWeather }: { loc: LatLng, title: string, emoji: string, wpWeather?: WeatherPoint }) => {
    const isBad = wpWeather?.isHazardous;
    const markerClass = isBad
        ? 'bg-orange-500 animate-pulse border-red-500'
        : 'bg-blue-600 border-white';

    return (
        <Marker
            position={[loc.lat, loc.lng]}
            icon={L.divIcon({
                className: 'bg-transparent',
                html: `<div class="w-8 h-8 ${markerClass} rounded-full border-2 shadow-md flex items-center justify-center text-sm font-bold text-white">${emoji}</div>`,
                iconSize: [32, 32],
                iconAnchor: [16, 16]
            })}
        >
            <Popup>
                <div className="text-sm">
                    <strong>{title}</strong>
                    {wpWeather && (
                        <div className="mt-1 text-xs">
                            <p>Wind: {wpWeather.windSpeed} m/s</p>
                            <p>Rain: {wpWeather.precipitation} mm</p>
                        </div>
                    )}
                </div>
            </Popup>
        </Marker>
    );
});

export const RealWorldMap = React.memo(function RealWorldMap({ activeMission, pendingMission, obstacles, missionPoints, pointWeather, role, clientId }: RealWorldMapProps) {
    const center = activeMission ? activeMission.currentPosition : (missionPoints?.start ? missionPoints.start : { lat: 51.505, lng: -0.09 });
    const { drones, globalZones } = useFleet();

    const visibleDrones = role === 'Client' && clientId
        ? drones.filter(d => d.id === clientId)
        : drones;

    const [mapWeather, setMapWeather] = useState<WeatherPoint | null>(null);

    useEffect(() => {
        checkHazardousWeather(center.lat, center.lng).then(setMapWeather);
    }, [center.lat, center.lng]);

    return (
        <div className="w-full h-full rounded-lg overflow-hidden border border-gray-700 relative z-10">
            {role !== 'Client' && (
                <h3 className="absolute top-2 right-2 z-[1000] text-white bg-black/50 px-2 py-1 rounded text-xs font-mono">Real-World View</h3>
            )}

            {mapWeather && (
                <div className="absolute top-10 right-2 z-[1000] bg-black/70 backdrop-blur-sm text-white p-3 rounded-lg border border-gray-600 shadow-xl text-xs font-mono w-48 pointer-events-none">
                    <h4 className="font-bold border-b border-gray-500 pb-1 mb-2 text-blue-300">Live Weather Center</h4>
                    <div className="grid grid-cols-2 gap-2">
                        <span className="text-gray-400">Wind:</span>
                        <span className="text-right">{mapWeather.windSpeed} m/s</span>
                        <span className="text-gray-400">Rain:</span>
                        <span className="text-right">{mapWeather.precipitation} mm</span>
                        <span className="text-gray-400">Status:</span>
                        <span className={`text-right font-bold ${mapWeather.isHazardous ? 'text-red-500' : 'text-green-400'}`}>
                            {mapWeather.isHazardous ? 'HAZARDOUS' : 'SAFE'}
                        </span>
                    </div>
                </div>
            )}

            <MapContainer
                center={[center.lat, center.lng]}
                zoom={13}
                style={{ height: '100%', width: '100%' }}
                className="z-0"
                preferCanvas={true}
            >
                <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />

                {[...GLOBAL_RESTRICTED_ZONES, ...globalZones].map((o, i) => (
                    <NoGoZone key={`global-obs-${i}`} obstacle={o} />
                ))}
                {obstacles.map((o, i) => (
                    <NoGoZone key={`obs-${i}`} obstacle={o} />
                ))}

                {pendingMission && (
                    <FlightPath 
                        path={pendingMission.path} 
                        color="#A855F7" 
                    />
                )}
                {activeMission && (
                    <FlightPath 
                        path={activeMission.path} 
                        color="#3b82f6" 
                        isEvading={activeMission.proximityWarning}
                        currentPos={activeMission.currentPosition}
                    />
                )}

                {missionPoints?.start && (
                    <DeliveryWaypoint 
                        loc={missionPoints.start} 
                        title="Start Position" 
                        emoji="🏠" 
                        wpWeather={pointWeather?.find(w => w.lat === missionPoints.start!.lat && w.lng === missionPoints.start!.lng)} 
                    />
                )}
                {missionPoints?.pickup && (
                    <DeliveryWaypoint 
                        loc={missionPoints.pickup} 
                        title="Pickup Point" 
                        emoji="📦" 
                        wpWeather={pointWeather?.find(w => w.lat === missionPoints.pickup!.lat && w.lng === missionPoints.pickup!.lng)} 
                    />
                )}
                {missionPoints?.dropoff && (
                    <DeliveryWaypoint 
                        loc={missionPoints.dropoff} 
                        title="Drop-off Point" 
                        emoji="🏁" 
                        wpWeather={pointWeather?.find(w => w.lat === missionPoints.dropoff!.lat && w.lng === missionPoints.dropoff!.lng)} 
                    />
                )}

                {visibleDrones.map((drone) => {
                    const isMissionActiveForDrone = activeMission?.droneId === drone.id;
                    return (
                        <DroneIcon
                            key={drone.id}
                            drone={drone}
                            isAssigned={isMissionActiveForDrone}
                            activeMission={isMissionActiveForDrone ? activeMission : undefined}
                        />
                    );
                })}

                {activeMission && <MapController currentPosition={center} />}
                {missionPoints?.start && !activeMission && <MapResetController center={missionPoints.start} />}

            </MapContainer>


        </div>
    );
});
