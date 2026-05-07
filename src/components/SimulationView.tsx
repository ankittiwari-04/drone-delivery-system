import React, { useEffect, useRef, useState } from 'react';
import droneIconUrl from '../assets/drone.svg';
import type { LatLng } from '../logic/tsp';
import type { Obstacle } from '../logic/pathfinding';
import { GLOBAL_RESTRICTED_ZONES } from '../logic/pathfinding';
import type { ActiveMission } from '../App';
import type { DroneInfo } from '../context/FleetContext';

interface SimulationViewProps {
    activeMission: ActiveMission | null;
    pendingMission: { path: LatLng[], droneId: string, duration: number, altitude: number, totalDist: number } | null;
    obstacles: Obstacle[];
    globalZones?: Obstacle[];
    drones: DroneInfo[];
}

export const SimulationView = React.memo(function SimulationView({ activeMission, pendingMission, obstacles, globalZones = [], drones }: SimulationViewProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [droneImage, setDroneImage] = useState<HTMLImageElement | null>(null);
    const headingRef = useRef(0);
    const prevPosRef = useRef<LatLng | null>(null);

    // Pan & Zoom State
    const [viewState, setViewState] = useState({ scale: 1, x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const lastMousePos = useRef({ x: 0, y: 0 });
    const containerRef = useRef<HTMLDivElement>(null);

    // Load Drone Image
    useEffect(() => {
        const img = new Image();
        img.src = droneIconUrl;
        img.onload = () => setDroneImage(img);
    }, []);

    // Calculate Heading
    useEffect(() => {
        if (activeMission) {
            const prev = prevPosRef.current;
            if (prev) {
                const dLat = activeMission.currentPosition.lat - prev.lat;
                const dLng = activeMission.currentPosition.lng - prev.lng;
                if (dLat !== 0 || dLng !== 0) {
                    const angle = Math.atan2(dLat, dLng) * 180 / Math.PI;
                    headingRef.current = 90 - angle;
                }
            }
            prevPosRef.current = activeMission.currentPosition;
        }
    }, [activeMission]);

    const handleWheel = (e: React.WheelEvent) => {
        const delta = e.deltaY > 0 ? 0.9 : 1.1;
        setViewState(prev => ({
            ...prev,
            scale: Math.max(0.1, Math.min(prev.scale * delta, 20))
        }));
    };

    const handleMouseDown = (e: React.MouseEvent) => {
        setIsDragging(true);
        lastMousePos.current = { x: e.clientX, y: e.clientY };
    };

    const handleMouseMove = (e: React.MouseEvent) => {
        if (!isDragging) return;
        const dx = e.clientX - lastMousePos.current.x;
        const dy = e.clientY - lastMousePos.current.y;
        setViewState(prev => ({
            ...prev,
            x: prev.x + dx,
            y: prev.y + dy
        }));
        lastMousePos.current = { x: e.clientX, y: e.clientY };
    };

    const handleMouseUp = () => setIsDragging(false);

    const zoomIn = () => setViewState(prev => ({ ...prev, scale: Math.min(prev.scale * 1.2, 20) }));
    const zoomOut = () => setViewState(prev => ({ ...prev, scale: Math.max(prev.scale / 1.2, 0.1) }));
    const resetView = () => setViewState({ scale: 1, x: 0, y: 0 });

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        // Auto-scale logic combining active and pending missions
        const allPoints: LatLng[] = [];
        if (pendingMission) {
            allPoints.push(...pendingMission.path);
        }
        if (activeMission) {
            allPoints.push(...activeMission.path);
            allPoints.push(activeMission.currentPosition);
        }

        obstacles.forEach(o => {
            allPoints.push({ lat: o.lat + 0.001, lng: o.lng + 0.001 });
            allPoints.push({ lat: o.lat - 0.001, lng: o.lng - 0.001 });
        });

        if (allPoints.length === 0) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            return;
        }

        let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
        allPoints.forEach(p => {
            minLat = Math.min(minLat, p.lat);
            maxLat = Math.max(maxLat, p.lat);
            minLng = Math.min(minLng, p.lng);
            maxLng = Math.max(maxLng, p.lng);
        });

        // Add padding
        const latPad = (maxLat - minLat) * 0.1 || 0.001;
        const lngPad = (maxLng - minLng) * 0.1 || 0.001;
        minLat -= latPad; maxLat += latPad;
        minLng -= lngPad; maxLng += lngPad;

        const width = canvas.width;
        const height = canvas.height;

        const toX = (lng: number) => {
            const base = ((lng - minLng) / (maxLng - minLng)) * width;
            return base * viewState.scale + viewState.x;
        };
        const toY = (lat: number) => {
            const base = height - ((lat - minLat) / (maxLat - minLat)) * height;
            return base * viewState.scale + viewState.y;
        };

        // Clear
        ctx.fillStyle = '#111827'; // Dark bg
        ctx.fillRect(0, 0, width, height);

        // Draw Grid
        ctx.strokeStyle = '#374151';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 10; i++) {
            ctx.beginPath();
            ctx.moveTo(i * width / 10, 0);
            ctx.lineTo(i * width / 10, height);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(0, i * height / 10);
            ctx.lineTo(width, i * height / 10);
            ctx.stroke();
        }

        // Draw Obstacles & FRZs
        const drawObstacle = (o: Obstacle) => {
            const x = toX(o.lng);
            const y = toY(o.lat);

            if (o.shape === 'polygon' && o.width && o.height) {
                const widthDeg = o.width / (111320 * Math.cos(o.lat * Math.PI / 180));
                const heightDeg = o.height / 111320;

                const wPx = Math.abs((widthDeg / (maxLng - minLng)) * width);
                const hPx = Math.abs((heightDeg / (maxLat - minLat)) * height);

                let fillColor = 'rgba(234, 88, 12, 0.4)'; // default orange
                let strokeColor = '#ea580c';
                let bufferColor = 'rgba(234, 88, 12, 0.3)';

                if (o.type === 'global-red') {
                    fillColor = 'rgba(239, 68, 68, 0.3)'; // 30% semi-transparent red
                    strokeColor = '#ef4444';
                    bufferColor = 'rgba(239, 68, 68, 0.3)';
                } else if (o.type === 'local' || !o.type) {
                    fillColor = 'rgba(239, 68, 68, 0.8)'; // solid red
                    strokeColor = '#b91c1c';
                    bufferColor = 'rgba(239, 68, 68, 0.4)';
                }

                ctx.fillStyle = fillColor;
                ctx.fillRect(x - wPx / 2, y - hPx / 2, wPx, hPx);
                ctx.strokeStyle = strokeColor;
                ctx.strokeRect(x - wPx / 2, y - hPx / 2, wPx, hPx);

                // Draw 20m safety buffer
                const pDeg = 20 / 111320;
                const pPxX = Math.abs((pDeg / (maxLng - minLng)) * width);
                const pPxY = Math.abs((pDeg / (maxLat - minLat)) * height);
                ctx.strokeStyle = bufferColor;
                ctx.setLineDash([5, 5]);
                ctx.strokeRect(x - (wPx / 2 + pPxX), y - (hPx / 2 + pPxY), wPx + pPxX * 2, hPx + pPxY * 2);
                ctx.setLineDash([]);
                return;
            }

            const rDeg = o.radius / 111320;
            const rPx = Math.abs((rDeg / (maxLng - minLng)) * width);
            if (o.id.startsWith('sudden') && !(o as any).isTriggered) return;

            ctx.beginPath();
            ctx.arc(x, y, rPx, 0, 2 * Math.PI);

            if (o.type === 'global-red') {
                ctx.fillStyle = 'rgba(239, 68, 68, 0.3)'; // 30% semi-transparent red
                ctx.strokeStyle = '#ef4444';
            } else if (o.id === 'drone-x') {
                ctx.fillStyle = '#ff6b00';
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 4;
                
                // Flashing ping effect
                const ping = (Math.sin(Date.now() / 50) + 1) * 10;
                ctx.beginPath();
                ctx.arc(x, y, rPx + ping, 0, 2 * Math.PI);
                ctx.strokeStyle = 'rgba(255, 107, 0, 0.4)';
                ctx.stroke();
                
                ctx.beginPath();
                ctx.arc(x, y, rPx, 0, 2 * Math.PI);
            } else if (o.id.startsWith('sudden') || o.id.startsWith('fallback') || o.id.startsWith('hardcoded') || o.id.startsWith('dynamic')) {
                ctx.fillStyle = '#ff6b00'; // Bright Orange (Emergency Visibility)
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 3;
                
                // Pulsing effect
                const pulse = Math.sin(Date.now() / 100) * 8;
                ctx.arc(x, y, rPx + pulse, 0, 2 * Math.PI);
            } else {
                ctx.fillStyle = 'rgba(239, 68, 68, 0.8)'; // solid red
                ctx.strokeStyle = '#b91c1c';
            }

            ctx.fill();
            ctx.stroke();

            if (o.id.startsWith('sudden')) {
                ctx.fillStyle = 'white';
                ctx.font = 'bold 10px Arial';
                ctx.textAlign = 'center';
                ctx.fillText('CONFLICT', x, y - rPx - 10);
            }
        };

        // Move drawing call to the end
        // [...obstacles, ...GLOBAL_RESTRICTED_ZONES, ...globalZones].forEach(drawObstacle);

        // Helper to draw a generic path line
        const drawPathLine = (pathLine: LatLng[], color: string, addWaypoints = false, altitude?: number) => {
            if (pathLine.length === 0) return;
            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(toX(pathLine[0].lng), toY(pathLine[0].lat));
            for (let i = 1; i < pathLine.length; i++) {
                ctx.lineTo(toX(pathLine[i].lng), toY(pathLine[i].lat));
            }
            if (pathLine.length > 0) {
                const first = pathLine[0];
                const last = pathLine[pathLine.length - 1];
                // ALWAYS force closure for default closed-loop mission
                if (Math.abs(first.lat - last.lat) > 0.0001 || Math.abs(first.lng - last.lng) > 0.0001) {
                    ctx.lineTo(toX(first.lng), toY(first.lat));
                }
            }
            ctx.stroke();

            // Draw Alt Label
            if (altitude) {
                ctx.fillStyle = color;
                ctx.font = '12px Courier';
                ctx.textAlign = 'left';
                ctx.fillText(`Alt: ${altitude}m`, toX(pathLine[pathLine.length - 1].lng) + 10, toY(pathLine[pathLine.length - 1].lat) - 10);
            }

            if (addWaypoints) {
                ctx.font = '10px Arial';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                pathLine.forEach((p, i) => {
                    const x = toX(p.lng);
                    const y = toY(p.lat);
                    ctx.fillStyle = color;
                    ctx.beginPath();
                    ctx.arc(x, y, 8, 0, 2 * Math.PI);
                    ctx.fill();
                    ctx.fillStyle = 'white';
                    ctx.fillText((i + 1).toString(), x, y);
                });
            }
        };

        // Draw Pending Path
        if (pendingMission) {
            drawPathLine(pendingMission.path, '#A855F7', true, pendingMission.altitude);
        }

        // Draw Active Mission Path and Drone
        if (activeMission) {
            // If evading, draw original path as dashed gray, and deviated segment as dotted red
            if (activeMission.proximityWarning) {
                ctx.save();
                ctx.setLineDash([5, 5]);
                drawPathLine(activeMission.path, '#4b5563', false); 
                ctx.restore();
                
                ctx.save();
                ctx.setLineDash([2, 10]);
                drawPathLine(activeMission.path, '#ef4444', false); 
                ctx.restore();
            }

            drawPathLine(activeMission.path, activeMission.proximityWarning ? '#ef4444' : '#3b82f6', true, activeMission.altitude);

            const x = toX(activeMission.currentPosition.lng);
            const y = toY(activeMission.currentPosition.lat);

            // Draw Drone Graphic
            if (droneImage) {
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(headingRef.current * Math.PI / 180);
                const size = 32;
                if (activeMission.proximityWarning) {
                    ctx.shadowBlur = 15;
                    ctx.shadowColor = "red";
                }
                ctx.drawImage(droneImage, -size / 2, -size / 2, size, size);
                ctx.restore();
            } else {
                ctx.fillStyle = '#fbbf24';
                ctx.beginPath();
                ctx.arc(x, y, 5, 0, 2 * Math.PI);
                ctx.fill();
            }

            // Drone Tag
            ctx.fillStyle = 'white';
            ctx.font = '10px Arial';
            ctx.textAlign = 'center';
            ctx.fillText(activeMission.droneId, x, y - 20);
        }

        // --- EMERGENCY FORCE RENDER AT THE END ---
        [...obstacles, ...GLOBAL_RESTRICTED_ZONES, ...globalZones].forEach(drawObstacle);
        console.log('Simulation View Rendering Obstacles:', obstacles.length);

    }, [activeMission, pendingMission, obstacles, droneImage, viewState, drones]);

    return (
        <div 
            ref={containerRef}
            className="relative w-full h-full bg-gray-900 rounded-lg overflow-hidden border border-gray-700 cursor-grab active:cursor-grabbing"
            onWheel={handleWheel}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
        >
            <h3 className="absolute top-2 left-2 text-white bg-black/50 px-2 py-1 rounded text-xs font-mono z-10">Simulation View</h3>
            
            {/* Zoom Controls */}
            <div className="absolute bottom-4 right-4 flex flex-col gap-2 z-10">
                <button onClick={zoomIn} className="w-8 h-8 bg-gray-800/80 hover:bg-gray-700 text-white rounded border border-gray-600 flex items-center justify-center font-bold shadow-lg">+</button>
                <button onClick={zoomOut} className="w-8 h-8 bg-gray-800/80 hover:bg-gray-700 text-white rounded border border-gray-600 flex items-center justify-center font-bold shadow-lg">−</button>
                <button onClick={resetView} className="w-8 h-8 bg-gray-800/80 hover:bg-gray-700 text-white rounded border border-gray-600 flex items-center justify-center text-[10px] shadow-lg">R</button>
            </div>

            <canvas
                ref={canvasRef}
                className="w-full h-full block"
                width={800}
                height={600}
            />
        </div>
    );
});
