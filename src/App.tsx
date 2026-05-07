import { useState, useRef, useEffect, useCallback, startTransition } from 'react';
import { Sidebar } from './components/Sidebar';
import { SimulationView } from './components/SimulationView';
import { RealWorldMap } from './components/RealWorldMap';
import { type LatLng, calculateDistance } from './logic/tsp';
import { type Obstacle, isPointInObstacle, GLOBAL_RESTRICTED_ZONES } from './logic/pathfinding';
import { calculateFlightTime } from './logic/flightTime';
import { mavlinkService } from './services/mavlink';
import { loadRegionalBasemaps } from './services/AirspaceService';
import { useFleet } from './context/FleetContext';
import { checkPathWeather, type WeatherPoint } from './services/WeatherService';
import { flightLogger } from './services/AutomatedLogger';
import { useAuth, type UserRole } from './context/AuthContext';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AlertTriangle } from 'lucide-react';

export interface LinearMissionPoints {
  start: LatLng | null;
  pickup: LatLng | null;
  dropoff: LatLng | null;
}

export interface ActiveMission {
  id: string; // unique mission ID
  droneId: string;
  path: LatLng[];
  distances: number[];
  totalDist: number;
  startTime: number | null;
  speed: number;
  altitude: number;
  currentPosition: LatLng;
  isCompleted: boolean;
  isDelayed: boolean;
  proximityWarning: boolean; // Flashing Red flag
  rtbIndex: number; // Index in path where RTB starts
  birdTriggered?: boolean; // Track if bird intercept happened
}

function App() {
  const [missionPoints, setMissionPoints] = useState<LinearMissionPoints>({
    start: { lat: 51.505, lng: -0.09 },
    pickup: { lat: 51.515, lng: -0.1 },
    dropoff: { lat: 51.51, lng: -0.12 }
  });
  const [obstacles, setObstacles] = useState<Obstacle[]>([
    { id: 'initial-obs-1', lat: 51.5100, lng: -0.1033, radius: 250, shape: 'circle', type: 'global-red', label: 'Permanent FRZ: Critical Infrastructure' }
  ]);
  const [speed, setSpeed] = useState<number | ''>(10); // m/s

  // Single Drone State
  const [activeMission, setActiveMission] = useState<ActiveMission | null>(null);
  const [pendingMission, setPendingMission] = useState<{ path: LatLng[], droneId: string, duration: number, altitude: number, rtbIndex: number, totalDist: number } | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isDroneConnected, setIsDroneConnected] = useState(false);
  const [isMockEnabled, setIsMockEnabled] = useState(false); // Simulation Mode Toggle
  const [portInfo, setPortInfo] = useState('');
  const [serialLogs, setSerialLogs] = useState<string[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [dynamicObstacles, setDynamicObstacles] = useState<Obstacle[]>([]);
  const [lastEvadeTime, setLastEvadeTime] = useState(0);
  const swerveRef = useRef({ lat: 0, lng: 0 });
  const { drones, updateDrone, getBestDroneForMission, globalZones, updateZones } = useFleet();
  const [isAirspaceLoading, setIsAirspaceLoading] = useState(true);
  const { role, setRole, clientId, setClientId } = useAuth();
  const [assignedDroneId, setAssignedDroneId] = useState<string | null>(null);
  const [isWeatherHazardous, setIsWeatherHazardous] = useState(false);
  const [weatherReason, setWeatherReason] = useState<string | null>(null);
  const [pointWeather, setPointWeather] = useState<WeatherPoint[]>([]);

  // View Mode
  const [viewMode, setViewMode] = useState<'Map' | 'Analytics'>('Map');

  // Check Fleet Health for Enterprise Logic
  const bestAvailableDrone = getBestDroneForMission();
  const isFleetGrounded = !bestAvailableDrone && drones.length > 0;

  useEffect(() => {
    const pointsArray = [missionPoints.start, missionPoints.pickup, missionPoints.dropoff].filter((p): p is LatLng => p !== null);
    if (pointsArray.length > 0) {
      checkPathWeather(pointsArray).then(res => {
        setIsWeatherHazardous(res.isHazardous);
        setWeatherReason(res.reason || null);
        setPointWeather(res.pointWeather);
        if (res.isHazardous) {
          showToast(`Hazardous Weather: ${res.reason}`);
        }
      });
    } else {
      setIsWeatherHazardous(false);
      setWeatherReason(null);
      setPointWeather([]);
    }
  }, [missionPoints]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Dynamic visibility: Obstacles move only during active simulation
  useEffect(() => {
    if (!isSimulating) {
      setDynamicObstacles([]);
      return;
    }

    const interval = setInterval(() => {
      setDynamicObstacles(prev => prev.map(obs => {
        const velocity = (obs as any).velocity || { lat: 0, lng: 0 };
        return {
          ...obs,
          lat: obs.lat + velocity.lat,
          lng: obs.lng + velocity.lng
        };
      }));
    }, 50); // 50ms update as requested
    return () => clearInterval(interval);
  }, [isSimulating]);

  useEffect(() => {
    setPendingMission(null);
    setActiveMission(null);
  }, [missionPoints]);

  const runOptimization = useCallback((pointsToVisit: LatLng[], assignedId: string) => {
    if (!workerRef.current) return;

    showToast("Calculating optimal path and 4D vectors...");

    workerRef.current.onmessage = (e) => {
      const { type, payload, error } = e.data;
      if (type === 'SUCCESS') {
        setPendingMission({
          path: payload.path,
          droneId: payload.droneId,
          duration: payload.duration,
          totalDist: payload.totalDist,
          altitude: payload.altitude,
          rtbIndex: payload.rtbIndex
        });
        showToast('Math optimized. Airspace clear.');
      } else if (type === 'ERROR') {
        alert("Path calculation failed: " + error);
      }
    };

    workerRef.current.postMessage({
      pointsToVisit,
      obstacles: [...obstacles, ...globalZones],
      speed: Number(speed) || 10,
      assignedDroneId: assignedId || 'Unknown'
    });
  }, [obstacles, globalZones, speed]);

  const handleOptimize = useCallback(() => {
    if (!missionPoints.start || !missionPoints.pickup || !missionPoints.dropoff) {
      return;
    }

    const pointsArray = [missionPoints.start, missionPoints.pickup, missionPoints.dropoff];

    // Pre-Flight Validation Background Check
    const hasGlobalConflict = pointsArray.some(loc => isPointInObstacle(loc, [...GLOBAL_RESTRICTED_ZONES, ...globalZones]));

    if (hasGlobalConflict) {
      alert("LEGAL CONFLICT: Location is in a permanent No-Fly Zone.");
      return;
    }

    if (!bestAvailableDrone) {
      alert("No drones fit to fly. Fleet is grounded.");
      return;
    }

    setAssignedDroneId(bestAvailableDrone.id);
    showToast(`Assigned mission to ${bestAvailableDrone.id} (Battery: ${bestAvailableDrone.battery}%)`);

    runOptimization(pointsArray, bestAvailableDrone.id);
  }, [missionPoints, globalZones, bestAvailableDrone, runOptimization]);

  const handleIncomingOrder = useCallback(async (order: { start: string, pickup: string, dropoff: string }) => {
    setPendingMission(null);
    setActiveMission(null);
    showToast("Processing B2B Order Ingestion...");
    
    const geocode = async (query: string) => {
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1`, {
          headers: { 'User-Agent': 'DroneMissionControl/1.0 (drone-control-dev@example.com)' }
        });
        const data = await res.json();
        return data[0] ? { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) } : null;
      } catch (e) {
        console.error("B2B Geocode Error:", e);
        return null;
      }
    };

    const [startPos, pickupPos, dropoffPos] = await Promise.all([
      geocode(order.start),
      geocode(order.pickup),
      geocode(order.dropoff)
    ]);

    if (startPos && pickupPos && dropoffPos) {
      setMissionPoints({
        start: startPos,
        pickup: pickupPos,
        dropoff: dropoffPos
      });
      showToast("Mission Hydrated Successfully. Routing...");
    } else {
      showToast("B2B Ingestion Error: One or more addresses could not be resolved.");
    }
  }, [showToast]);

  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    workerRef.current = new Worker(new URL('./workers/optimizer.worker.ts', import.meta.url), { type: 'module' });
    return () => {
      workerRef.current?.terminate();
    };
  }, []);



  const simulationRef = useRef<number>(0);
  const speedRef = useRef<number>(Number(speed) || 10);
  const activeMissionRef = useRef<ActiveMission | null>(null);

  useEffect(() => {
    mavlinkService.onData = (data: string) => {
      setSerialLogs(prev => [...prev.slice(-49), data]);
    };
  }, []);

  const handleConnect = async () => {
    if (isMockEnabled) {
      setIsDroneConnected(true);
      setPortInfo('Simulated Port');
      setSerialLogs(prev => [...prev.slice(-49), "SYSTEM: Mock Mode Active. Connected to Virtual Drone.\n"]);
      return;
    }

    try {
      setSerialLogs(prev => [...prev.slice(-49), "SYSTEM: Requesting Serial Port...\n"]);
      const success = await mavlinkService.connect();
      if (success) {
        setIsDroneConnected(mavlinkService.isConnected);
        setPortInfo(mavlinkService.portInfo);
      }
    } catch (err: any) {
      console.error("Connection Flow Error:", err);
      setIsDroneConnected(false);
      setPortInfo('');
      const errMsg = err.message || "No drone detected on USB/Serial port";
      setSerialLogs(prev => [...prev.slice(-49), `ERROR: ${errMsg}\n`]);
      showToast(`Error: ${errMsg}`);
    }
  };

  const handleUpload = () => {
    if (pendingMission) {
      mavlinkService.sendMission(pendingMission.path);
    } else {
      showToast("No mission generated to upload");
    }
  };

  useEffect(() => {
    activeMissionRef.current = activeMission;
  }, [activeMission]);

  // 200ms Telemetry Throttle Loop decoupled from animation thread
  useEffect(() => {
    const interval = setInterval(() => {
      startTransition(() => {
        const mission = activeMissionRef.current;
        if (mission && !mission.isCompleted && mission.startTime && Date.now() >= mission.startTime) {
          updateDrone(mission.droneId, {
            currentLat: mission.currentPosition.lat,
            currentLng: mission.currentPosition.lng
          });
        }
      });
    }, 200);
    return () => clearInterval(interval);
  }, [updateDrone]);

  // Sync speed state to ref so animate loop sees dynamic updates without re-triggering
  useEffect(() => {
    speedRef.current = Number(speed) || 10;
  }, [speed]);

  // Dynamically update Flight Time if speed changes while idle
  useEffect(() => {
    if (pendingMission && pendingMission.path && !isSimulating) {
      const pointsArray = [missionPoints.start, missionPoints.pickup, missionPoints.dropoff].filter((p): p is LatLng => p !== null);
      const time = calculateFlightTime(pendingMission.path, Number(speed) || 10, pointsArray.filter(l => !isPointInObstacle(l, obstacles)).length);
      setPendingMission(prev => prev ? { ...prev, duration: time } : null);
    }
  }, [speed, pendingMission, missionPoints, obstacles, isSimulating]);

  const animateLoop = useCallback(() => {
    const prevMission = activeMissionRef.current;
    if (!prevMission || prevMission.isCompleted) {
      setIsSimulating(false);
      simulationRef.current = 0;
      return;
    }

    const now = Date.now();
    const elapsedSinceStart = (now - (prevMission.startTime || now)) / 1000;
    
    const simSpeedMultiplier = 20;

    if (prevMission.startTime && now < prevMission.startTime) {
      simulationRef.current = requestAnimationFrame(animateLoop);
      return;
    }

    const currentSpeed = prevMission.proximityWarning ? (prevMission.speed * 0.5) : prevMission.speed;
    const distanceCovered = elapsedSinceStart * currentSpeed * simSpeedMultiplier;

    if (distanceCovered >= prevMission.totalDist) {
      // Mission Complete
      const drone = drones.find(d => d.id === prevMission.droneId);
      updateDrone(prevMission.droneId, {
        status: 'Idle',
        currentLat: prevMission.path[prevMission.path.length - 1].lat,
        currentLng: prevMission.path[prevMission.path.length - 1].lng,
        totalMissions: (drone?.totalMissions || 0) + 1,
        totalDistance: (drone?.totalDistance || 0) + prevMission.totalDist
      });

      flightLogger.saveLog(prevMission.droneId, prevMission.path, prevMission.totalDist, {
        finalGps: prevMission.path[prevMission.path.length - 1],
        flightTime: calculateFlightTime(prevMission.path, prevMission.speed, prevMission.path.length)
      });

      showToast(`${prevMission.droneId} Mission Successful! Returning to Idle.`);

      setIsSimulating(false);
      const completedMission = { ...prevMission, isCompleted: true, currentPosition: prevMission.path[prevMission.path.length - 1] };
      activeMissionRef.current = completedMission;
      setActiveMission(completedMission);
      simulationRef.current = 0;
      return;
    }

    // Update Position
    let segmentIndex = prevMission.distances.findIndex(d => d > distanceCovered);
    if (segmentIndex === -1) segmentIndex = prevMission.distances.length - 1;
    const prevIndex = segmentIndex - 1;

    let curLat = prevMission.path[0].lat;
    let curLng = prevMission.path[0].lng;

    if (prevIndex >= 0) {
      const p1 = prevMission.path[prevIndex];
      const p2 = prevMission.path[segmentIndex];
      const segmentLen = prevMission.distances[segmentIndex] - prevMission.distances[prevIndex];
      const distInSegment = distanceCovered - prevMission.distances[prevIndex];
      const percent = distInSegment / segmentLen;
      curLat = p1.lat + (p2.lat - p1.lat) * percent;
      curLng = p1.lng + (p2.lng - p1.lng) * percent;

      // --- Exaggerated S-Curve Logic (150m Offset) ---
      let targetSwerveLat = 0;
      let targetSwerveLng = 0;
      let isEvading = false;

      // Trigger bird spawn at 50% of any leg if not already triggered
      if (percent > 0.48 && percent < 0.52 && !activeMissionRef.current?.birdTriggered) {
        const dLat = p2.lat - p1.lat;
        const dLng = p2.lng - p1.lng;
        const len = Math.sqrt(dLat * dLat + dLng * dLng) || 1;
        
        // Spawn 100m ahead
        const aheadDist = 0.0009; // ~100m
        const spawnLat = curLat + (dLat / len) * aheadDist;
        const spawnLng = curLng + (dLng / len) * aheadDist;
        
        // Move perpendicular
        const perpLat = -dLng / len;
        const perpLng = dLat / len;

        const bird = {
          id: `bird-${Date.now()}`,
          lat: spawnLat + perpLat * 0.0005, 
          lng: spawnLng + perpLng * 0.0005,
          radius: 15,
          shape: 'circle',
          label: '🐦 BIRD INTERCEPT',
          isTriggered: true,
          velocity: { lat: -perpLat * 0.0001, lng: -perpLng * 0.0001 }
        };
        
        setDynamicObstacles(prev => [...prev, bird as any]);
        if (activeMissionRef.current) activeMissionRef.current.birdTriggered = true;
        showToast('⚠️ BIRD DETECTED: EXECUTING EVASIVE MANEUVER');
      }

      dynamicObstacles.forEach(obs => {
        const dist = calculateDistance({ lat: curLat, lng: curLng }, { lat: obs.lat, lng: obs.lng });
        
        // If within 50 meters, calculate 150-meter exaggerated swerve
        if (dist < 50) {
          isEvading = true;
          const dLat = p2.lat - p1.lat;
          const dLng = p2.lng - p1.lng;
          const len = Math.sqrt(dLat * dLat + dLng * dLng) || 1;
          
          // Exaggerated offset: 150m (approx 0.00135 degrees)
          targetSwerveLat = (-dLng / len) * 0.00135;
          targetSwerveLng = (dLat / len) * 0.00135;
        }
      });

      // Smooth Ease-In/Ease-Out recovery
      swerveRef.current.lat += (targetSwerveLat - swerveRef.current.lat) * 0.05;
      swerveRef.current.lng += (targetSwerveLng - swerveRef.current.lng) * 0.05;

      curLat += swerveRef.current.lat;
      curLng += swerveRef.current.lng;

      if (isEvading && Date.now() - lastEvadeTime > 2000) {
        setLastEvadeTime(Date.now());
      }

      const nextMission = {
        ...prevMission,
        currentPosition: { lat: curLat, lng: curLng },
        proximityWarning: isEvading,
        birdTriggered: activeMissionRef.current?.birdTriggered
      };

      if (segmentIndex >= prevMission.rtbIndex) {
        updateDrone(prevMission.droneId, { status: 'Returning to Base' });
      }

      if (segmentIndex < prevMission.rtbIndex) {
        updateDrone(prevMission.droneId, { status: 'Flying' });
      }

      activeMissionRef.current = nextMission;
      setActiveMission(nextMission);
    }

    simulationRef.current = requestAnimationFrame(animateLoop);
  }, [updateDrone, drones]);

  const handleSimulate = useCallback(() => {
    if (!pendingMission) return;
    setIsSimulating(true);
    swerveRef.current = { lat: 0, lng: 0 };

    const timeOffset = Date.now();

    const distances = [0];
    let totalDist = 0;
    for (let i = 1; i < pendingMission.path.length; i++) {
      const d = calculateDistance(pendingMission.path[i - 1], pendingMission.path[i]);
      totalDist += d;
      distances.push(totalDist);
    }

    const newMission: ActiveMission = {
      id: `m-${Date.now()}`,
      droneId: pendingMission.droneId,
      path: pendingMission.path,
      distances,
      totalDist,
      startTime: timeOffset,
      speed: Number(speed) || 10,
      altitude: pendingMission.altitude,
      currentPosition: pendingMission.path[0],
      isCompleted: false,
      isDelayed: false,
      proximityWarning: false,
      rtbIndex: pendingMission.rtbIndex
    };

    activeMissionRef.current = newMission;
    setActiveMission(newMission);
    setPendingMission(null);
    updateDrone(newMission.droneId, { status: 'Flying' });

    const path = newMission.path;
    if (path.length >= 3) {
      const obs: Obstacle[] = [];
      const leg2StartIdx = Math.floor(path.length * 0.6);
      const base = path[leg2StartIdx];
      
      obs.push({
        id: 'drone-x',
        lat: base.lat + 0.0015,
        lng: base.lng + 0.0015,
        radius: 15,
        shape: 'circle',
        label: '🚀 INTERCEPTOR DRONE-X',
        isTriggered: true,
        velocity: { lat: 0, lng: 0 }
      } as any);
      
      setDynamicObstacles(obs);
    }

    if (!simulationRef.current) {
      simulationRef.current = requestAnimationFrame(animateLoop);
    }
  }, [pendingMission, speed, animateLoop, updateDrone]);


  useEffect(() => {
    return () => {
      if (simulationRef.current) cancelAnimationFrame(simulationRef.current);
    }
  }, []);

  useEffect(() => {
    loadRegionalBasemaps((zones) => {
      updateZones(zones);
      setIsAirspaceLoading(false);
    });

    const interval = setInterval(() => {
      loadRegionalBasemaps(updateZones);
    }, 15 * 60 * 1000);

    return () => clearInterval(interval);
  }, [updateZones]);

  if (isAirspaceLoading) {
    return (
      <div className="flex items-center justify-center h-screen bg-gray-900 text-white flex-col">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-white mb-4"></div>
        <h2 className="text-xl font-mono">Synchronizing Global Airspace...</h2>
        <p className="text-gray-400 font-mono mt-2">Loading FAA, DGCA, and OpenAIP Datasets from IndexedDB</p>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-black text-white overflow-hidden font-sans">
      {role !== 'Client' && (
        <Sidebar
          missionPoints={missionPoints} setMissionPoints={setMissionPoints}
          obstacles={obstacles} setObstacles={setObstacles}
          globalZones={globalZones}
          speed={speed} setSpeed={setSpeed}
          onOptimize={handleOptimize}
          onSimulate={handleSimulate}
          onConnect={handleConnect}
          onUpload={handleUpload}
          isDroneConnected={isDroneConnected}
          isMockEnabled={isMockEnabled}
          setIsMockEnabled={setIsMockEnabled}
          portInfo={portInfo}
          serialLogs={serialLogs}
          isWeatherHazardous={isWeatherHazardous}
          weatherReason={weatherReason}
          onDownloadLog={() => flightLogger.downloadLatestLog()}
          pendingMission={pendingMission}
          onSimulateOrder={handleIncomingOrder}
        />
      )}

      <div className="flex-1 flex flex-col h-full w-full">
        <div className="bg-gray-900 border-b border-gray-800 p-4 flex justify-between items-center shadow-lg z-20">
          <div className="flex items-center gap-4">
            <h2 className="text-xl font-bold bg-gradient-to-r from-blue-400 to-purple-500 bg-clip-text text-transparent">
              Mission Dashboard
            </h2>
            <div className="flex bg-gray-800 rounded-lg p-1 border border-gray-700">
              {(['Admin', 'Pilot', 'Client'] as UserRole[]).map(r => (
                <button
                  key={r}
                  onClick={() => {
                    setRole(r);
                    if (r === 'Client') {
                      setClientId(assignedDroneId || 'Drone-Alpha');
                    }
                  }}
                  className={`px-3 py-1 text-xs font-bold rounded-md transition-colors ${role === r ? 'bg-blue-600 text-white shadow-md' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {isFleetGrounded && (
            <div className="absolute top-20 left-1/2 -translate-x-1/2 bg-red-900 border-2 border-red-500 text-white px-6 py-3 rounded-xl shadow-2xl z-50 flex items-center gap-3 animate-bounce">
              <AlertTriangle size={24} className="text-yellow-400" />
              <div>
                <h3 className="font-bold text-lg">FLEET ALERT</h3>
                <p className="text-sm text-red-100">All available drones require maintenance or have critically low battery.</p>
              </div>
            </div>
          )}

          <div className="flex gap-6 text-sm font-mono">
            <div className="flex bg-gray-800 rounded-lg p-1 border border-gray-700 mr-4">
              <button
                onClick={() => setViewMode('Map')}
                className={`px-3 py-1 text-xs font-bold rounded-md transition-colors ${viewMode === 'Map' ? 'bg-indigo-600 text-white shadow-md' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}
              >
                Map View
              </button>
              <button
                onClick={() => setViewMode('Analytics')}
                className={`px-3 py-1 text-xs font-bold rounded-md transition-colors ${viewMode === 'Analytics' ? 'bg-indigo-600 text-white shadow-md' : 'text-gray-400 hover:text-white hover:bg-gray-700'}`}
              >
                Analytics & ESG
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-gray-400">STATUS:</span>
              <span className={`px-2 py-0.5 rounded ${isSimulating ? "bg-green-500/20 text-green-400 border border-green-500/50" : "bg-yellow-500/20 text-yellow-500 border border-yellow-500/50"}`}>
                {isSimulating ? "MISSIONS ACTIVE" : "IDLE"}
              </span>
            </div>
          </div>
        </div>

        {viewMode === 'Analytics' ? (
          <div className="flex-1 bg-gray-800 relative">
            <ErrorBoundary>
              <AnalyticsDashboard />
            </ErrorBoundary>
          </div>
        ) : (
          <div className="flex-1 flex flex-col">
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-[1px] bg-gray-800">
              <div className="bg-gray-900 relative">
                <div className="absolute inset-0 p-4">
                  <SimulationView
                    activeMission={activeMission}
                    pendingMission={pendingMission}
                    obstacles={obstacles}
                    globalZones={globalZones}
                    drones={drones}
                  />
                </div>
              </div>
              <div className="bg-gray-900 relative">
                <div className="absolute inset-0">
                  <RealWorldMap
                    missionPoints={missionPoints}
                    activeMission={activeMission}
                    pendingMission={pendingMission}
                    obstacles={[...(role !== 'Client' ? obstacles : []), ...dynamicObstacles]} 
                    pointWeather={pointWeather}
                    role={role}
                    clientId={clientId}
                    onAddDroneClick={(lat, lng) => setMissionPoints(prev => ({ ...prev, start: { lat, lng } }))}
                  />
                </div>
              </div>
            </div>

          </div>
        )}
      </div>

      {toastMessage && (
        <div className="fixed bottom-10 left-1/2 transform -translate-x-1/2 z-[2000] bg-gray-900 border border-blue-500 text-white px-6 py-3 rounded-full shadow-2xl flex items-center gap-3 animate-bounce">
          <div className="w-2 h-2 bg-blue-500 rounded-full animate-ping"></div>
          {toastMessage}
        </div>
      )}

      {isWeatherHazardous && weatherReason && (
        <div className="absolute bottom-16 left-1/2 transform -translate-x-1/2 bg-red-600/90 text-white px-6 py-3 rounded-lg shadow-2xl z-50 border-2 border-red-400 flex items-center gap-2 font-bold animate-pulse">
          MISSION GROUNDED: {weatherReason}
        </div>
      )}



    </div>
  );
}

export default App;
