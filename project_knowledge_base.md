# Drone Mission Control - Project Knowledge Base

## 1. Comprehensive Scope
This project is an **Enterprise Drone Fleet Management Platform** built as a web-based mission control system.

**Functional Requirements & Capabilities:**
*   **Mission Planning:** Users plot waypoints (LatLng) on a Leaflet map. The system applies a Traveling Salesperson Problem (TSP) algorithm to determine the optimal visit order.
*   **Pathfinding & Obstacle Avoidance:** A custom A* grid pathfinding algorithm routes drones around obstacles. 
*   **Geofencing & No-Go Zones:**
    *   **Global/Static Zones:** Permanent Flight Restriction Zones (FRZ) such as airports or government borders, ingested as GeoJSON polygons/circles (styled semi-transparent red/yellow).
    *   **Local/Manual Zones:** Ad-hoc No-Go circles drawn manually on the map by pilots.
*   **Robust Skip Logic & Safety Audits:** Waypoints placed *inside* an obstacle are automatically detected and skipped. The UI features a "Safety Audit" badge indicating `COMPLIANCE: VERIFIED` or `LEGAL CONFLICT`.
*   **Fleet Command & Telemetry:** Multi-drone tracking. Drones are assigned missions based on battery life and status (Idle vs Flying). Includes a "FLEET ALERT" feature to ground the fleet if no viable drones exist.
*   **Live Simulation:** A real-time animation loop simulating drone flight along 4D vectors, visually interpolated on the map.
*   **Weather Intelligence:** Integration with the Open-Meteo API to fetch weather at waypoints. Automatically flags missions and grounds the fleet if weather is deemed hazardous (e.g., high winds, rain).
*   **Analytics & ESG Logging:** Automated logging tracks flight distance, battery usage, and generates ESG (Environmental, Social, and Governance) impact reports viewable on an Analytics Dashboard.
*   **Role-Based Access Control (RBAC):** UI dynamically shifts based on the user's role (Admin, Pilot, Client). Clients only see relevant order/delivery telemetry, while pilots see technical map data.
*   **Hardware Comms:** A mocked MAVLink service capable of connecting to and uploading mission JSON to a theoretical flight controller.

---

## 2. Architecture & Tech Stack

**Core Frameworks & Libraries:**
*   **React (v19.2.0)** & **TypeScript (v5.9.3)**.
*   **Vite (v7.3.1)** for fast compilation and bundling.
*   **TailwindCSS (v4.1.18)** via PostCSS, with **Lucide-React (v0.563.0)** for iconography.

**Geospatial & Mapping:**
*   **Leaflet (v1.9.4)** + **React-Leaflet (v5.0.0)** for interactive map visualization.
*   **Turf.js (@turf/turf v7.3.4)** used for geospatial math and complex polygon intersection handling.

**Data Visualization:**
*   **Recharts (v3.7.0)** for rendering the ESG & Fleet Analytics Dashboard.

**Directory Structure:**
```
drone-mission-control/
├── package.json
├── vite.config.ts
├── tailwind.config.js
├── src/
│   ├── App.tsx                  # Main layout, telemetry interval, animation loop
│   ├── main.tsx
│   ├── index.css                # Global Tailwind injects
│   ├── components/              
│   │   ├── AnalyticsDashboard.tsx # Recharts dashboard
│   │   ├── RealWorldMap.tsx       # Leaflet Map container & layers
│   │   ├── Sidebar.tsx            # Mission configuration & toggles
│   │   └── SimulationView.tsx     # Alternative visualizer
│   ├── logic/
│   │   ├── flightTime.ts          # Kinematic time estimations
│   │   ├── pathfinding.ts         # Collision detection and A* grid search
│   │   └── tsp.ts                 # Haversine distance & Nearest Neighbor sorting
│   ├── services/
│   │   ├── AirspaceService.ts     # GeoJSON ingestion for global zones
│   │   ├── AutomatedLogger.ts     # LocalStorage-based flight logging
│   │   ├── WeatherService.ts      # Open-Meteo API client
│   │   └── mavlink.ts             # Mocked MAVLink serial connector
│   ├── context/
│   │   ├── AuthContext.tsx        # Role and Client ID state
│   │   └── FleetContext.tsx       # Drone inventory and status reducer
│   └── workers/
│       └── optimizer.worker.ts    # Web Worker wrapping TSP & Pathfinding
```

---

## 3. Low-Level Logic

### A. State Management & Animation
React Context handles global state (`FleetContext`, `AuthContext`), but high-frequency telemetry is decoupled from React's render cycle to prevent UI thrashing. 
*   `App.tsx` manages a `requestAnimationFrame` loop to visually animate the drone along a Polyline segment by segment.
*   A `setInterval` runs every 200ms to selectively sync the visually interpolated `currentPosition` into `FleetContext` for background data logging.

### B. Route Optimization & Multithreading
Heavy computation is pushed to `optimizer.worker.ts` so the main thread never drops below 60fps.
1.  **TSP Phase:** The worker calls `solveTSP()`, using a Nearest Neighbor algorithm and the Haversine formula (`calculateDistance`) to sort waypoints optimally.
2.  **Pathfinding Phase:** Between each sorted waypoint, the worker calls `findPath()`.

### C. A* Pathfinding Math (`pathfinding.ts`)
The `findPath` algorithm operates in a local Cartesian projection to utilize Euclidean distances for grid traversal.
*   **Step 1: Direct Path Optimization:** Before instantiating a grid, it projects a straight-line vector from `start` to `end` and checks perpendicular distance against all obstacle radii. If clear, it returns a straight line immediately ($O(n)$ where $n$ = obstacles).
*   **Step 2: Projection:** Equirectangular projection converts LatLng to local meters relative to the start node.
*   **Step 3: Grid Generation:** A 5-meter resolution grid is spawned. Node `g` cost is local step distance, `h` cost is straight-line to target.
*   **Step 4: Collision Check:** `isWalkable()` checks distance between grid cells and obstacle centroids, applying a 20m safety buffer for polygons.

```typescript
// Snippet: Direct Pathing Check inside pathfinding.ts
const l2 = (endM.x - startM.x) ** 2 + (endM.y - startM.y) ** 2;
let t = ((om.x - startM.x) * (endM.x - startM.x) + (om.y - startM.y) * (endM.y - startM.y)) / l2;
t = Math.max(0, Math.min(1, t)); // clamp to line segment
const projX = startM.x + t * (endM.x - startM.x);
const projY = startM.y + t * (endM.y - startM.y);
const distToSegment = Math.sqrt((om.x - projX) ** 2 + (om.y - projY) ** 2);

if (distToSegment < checkRadius + SAFETY_MARGIN) {
    blocked = true; // Fallback to A* Grid search
}
```

---

## 4. Current Task Status

*   **100% Finished:**
    *   Vite/React foundational scaffold.
    *   Leaflet mapping engine with custom marker rendering.
    *   TSP Nearest Neighbor sort and Haversine math.
    *   A* algorithm with straight-line optimizations.
    *   Web Worker integration (`optimizer.worker.ts`).
    *   Simulation animation engine (`requestAnimationFrame`).
    *   Global (static) and Local (manual) No-Go zone ingestion.
    *   Role-based Context (`AuthContext`).
*   **In Progress:**
    *   Full hookup of the Analytics & ESG Dashboard metrics with historical `AutomatedLogger` data.
    *   Granular refinement of the "Robust Skip Logic" to ensure waypoints inside polygons are gracefully ignored without terminating the route sequence.
*   **Next Immediate Step:**
    *   Test edge cases where a waypoint is placed inside a No-Go polygon, confirming the pathfinding skips it gracefully and plots a route to the *subsequent* valid waypoint. The next line of code should involve a filter or mapping routine directly inside `optimizer.worker.ts` prior to `findPath` execution.

---

## 5. Known Issues Log

1.  **A* Pathfinding Timeouts:** If the grid is extremely large (e.g., points spanning thousands of kilometers) or if the target waypoint is physically trapped inside an overlapping ring of obstacles, the A* `openSet` will expand endlessly. We currently catch this via a hard `Date.now() - startTime` timeout, which forces a straight-line fallback.
2.  **Equirectangular Distortion:** `toMeters()` in `pathfinding.ts` uses Equirectangular projection. For short, local drone deliveries (under 50km), this is fine. For intercontinental routing, the curvature distortion will result in inaccurate grid placement.
3.  **Polygon Ray-casting Accuracy:** Our polygon collision logic currently approximates polygons via bounding rectangles. True ray-casting (Point-in-Polygon) using Turf.js is needed in the inner `isWalkable` loop for pixel-perfect polygon geofencing.

---

## 6. Design Philosophy & Rules

*   **Rule 1: Never block the UI thread.** All math (TSP, A*, collision) must be piped through `optimizer.worker.ts`. The UI should remain perfectly responsive when dealing with 1,000+ points.
*   **Rule 2: Decouple State from Visuals.** React's rendering pipeline is too slow for 60fps map manipulation. Map elements are manipulated via `useRef` and `requestAnimationFrame` where possible, while React state (`useState`) is reserved only for human-readable dashboard metrics ticking at 200ms+ intervals.
*   **Rule 3: Safety is Absolute.** If a path calculation fails, or if weather exceeds thresholds, the system defaults to grounding the fleet. Pathfinding defaults to returning `[start, start]` (idle) if an obstacle overlap cannot be mathematically resolved.
*   **Rule 4: Mocked Hardware.** We operate on the assumption that hardware integration (MAVLink/WebSerial) will be unstable. All `services/` components act as isolated adapters that catch errors silently and return formatted objects to the UI.
