import { type LatLng } from '../logic/tsp';
import { type Obstacle } from '../logic/pathfinding';
import { get, set } from 'idb-keyval';

export async function fetchRestrictedZones(bounds: { _southWest: LatLng, _northEast: LatLng }): Promise<Obstacle[]> {
    const { _southWest, _northEast } = bounds;
    // Bounding Box format for Overpass: (south, west, north, east)
    const bbox = `${_southWest.lat},${_southWest.lng},${_northEast.lat},${_northEast.lng}`;

    // Query for Airports, Military Bases, and Government Buildings
    const query = `
        [out:json][timeout:15];
        (
          nwr["aeroway"="aerodrome"](${bbox});
          nwr["military"="danger_area"](${bbox});
          nwr["military"="base"](${bbox});
          nwr["office"="government"](${bbox});
        );
        out center;
        out geom;
    `;

    try {
        const response = await fetch('https://overpass-api.de/api/interpreter', {
            method: 'POST',
            body: query
        });

        if (!response.ok) {
            console.error("Overpass API error:", response.statusText);
            return [];
        }

        const data = await response.json();
        const zones: Obstacle[] = [];

        for (const element of data.elements) {
            // For ways (polygons like footprints) we calculate a bounding box roughly as width/height
            // Overpass `out geom` provides the exact coordinates of the way. 
            // To simplify math in our pathfinding, we'll convert them to bounding rectangles or circles.

            if (element.type === 'node') {
                zones.push({
                    id: `overpass-node-${element.id}`,
                    lat: element.lat,
                    lng: element.lon,
                    radius: 3000, // 3km default for a generic node point
                    shape: 'circle',
                    type: 'global-red'
                });
            } else if ((element.type === 'way' || element.type === 'relation') && element.geometry && element.tags) {
                // If we have geometry, figure out the bounding box
                let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
                element.geometry.forEach((p: any) => {
                    if (p.lat < minLat) minLat = p.lat;
                    if (p.lat > maxLat) maxLat = p.lat;
                    if (p.lon < minLng) minLng = p.lon;
                    if (p.lon > maxLng) maxLng = p.lon;
                });

                // Center point
                const cLat = (minLat + maxLat) / 2;
                const cLng = (minLng + maxLng) / 2;

                // Approximate meters using Haversine
                const R = 6371e3;
                const height = (maxLat - minLat) * (Math.PI / 180) * R;
                const width = (maxLng - minLng) * (Math.PI / 180) * R * Math.cos(cLat * Math.PI / 180);

                // If massive (like a whole airport), use polygon bounding logic
                // Otherwise default to a circle
                if (width > 100 && height > 100) {
                    zones.push({
                        id: `overpass-poly-${element.id}`,
                        lat: cLat,
                        lng: cLng,
                        radius: Math.max(width, height) / 2, // fallback for naive circles
                        shape: 'polygon',
                        width: width,
                        height: height,
                        type: 'global-red'
                    });
                } else if (element.center) {
                    zones.push({
                        id: `overpass-center-${element.id}`,
                        lat: element.center.lat,
                        lng: element.center.lon,
                        radius: 5000,
                        shape: 'circle',
                        type: 'global-red'
                    });
                }
            }
            // Fallback for relations that only return a center
            else if (element.center) {
                zones.push({
                    id: `overpass-rel-${element.id}`,
                    lat: element.center.lat,
                    lng: element.center.lon,
                    radius: 5000,
                    shape: 'circle',
                    type: 'global-red'
                });
            }
        }

        return zones;
    } catch (error) {
        console.error("Failed to fetch global airspace data:", error);
        return [];
    }
}

// --- Real-Time Global APIs ---


function parseGeoJsonFeatures(features: any[], regionPrefix: string): Obstacle[] {
    const now = Date.now();
    const obstacles: Obstacle[] = [];

    for (const [index, f] of features.entries()) {
        let type: 'live-active' | 'live-scheduled' = 'live-active';
        const id = f.properties?.id || `${regionPrefix}-${index}`;
        
        // Time logic based on NOTAM timestamps
        if (f.properties?.start_time && f.properties?.end_time) {
            const start = new Date(f.properties.start_time).getTime();
            const end = new Date(f.properties.end_time).getTime();
            if (now < start) type = 'live-scheduled';
            if (now > end) continue; // Expired restriction
        }

        const geom = f.geometry;
        if (!geom) continue;

        if (geom.type === 'Point') {
            obstacles.push({
                id,
                lat: geom.coordinates[1],
                lng: geom.coordinates[0],
                radius: f.properties?.radius || 5000,
                type,
                label: f.properties?.name || 'Live Restriction'
            });
        } else if (geom.type === 'Polygon' || geom.type === 'MultiPolygon') {
            const coords = geom.type === 'Polygon' ? geom.coordinates[0] : geom.coordinates[0][0];
            let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
            coords.forEach((p: [number, number]) => {
                if (p[1] < minLat) minLat = p[1];
                if (p[1] > maxLat) maxLat = p[1];
                if (p[0] < minLng) minLng = p[0];
                if (p[0] > maxLng) maxLng = p[0];
            });
            const cLat = (minLat + maxLat) / 2;
            const cLng = (minLng + maxLng) / 2;
            const R = 6371e3;
            const height = (maxLat - minLat) * (Math.PI / 180) * R;
            const width = (maxLng - minLng) * (Math.PI / 180) * R * Math.cos(cLat * Math.PI / 180);

            obstacles.push({
                id,
                lat: cLat,
                lng: cLng,
                radius: Math.max(width, height) / 2, // fallback radius
                shape: 'polygon',
                width,
                height,
                type,
                label: f.properties?.name || 'Live Polygon Restriction'
            });
        }
    }
    return obstacles;
}

async function fetchLocalFallback(): Promise<Obstacle[]> {
    const res = await fetch('/global_airspace.json');
    if (!res.ok) return [];
    const data = await res.json();
    return parseGeoJsonFeatures(data.features || [], 'local-fallback');
}

export async function loadRegionalBasemaps(onUpdate: (zones: Obstacle[]) => void): Promise<void> {
    const CACHE_KEY = 'global_basemap_zones';
    const TIME_KEY = 'global_basemap_time';
    const STALE_MS = 15 * 60 * 1000; // 15 mins

    try {
        const cachedZones = await get<Obstacle[]>(CACHE_KEY);
        const lastFetchTime = await get<number>(TIME_KEY);

        if (cachedZones && cachedZones.length > 0) {
            onUpdate(cachedZones);
        }

        const now = Date.now();
        if (!lastFetchTime || now - lastFetchTime > STALE_MS) {
            // Unauthenticated Public Data Fetching
            const [na, europe, asia, local] = await Promise.all([
                fetchRestrictedZones({ _southWest: { lat: 24, lng: -125 }, _northEast: { lat: 49, lng: -65 } }).catch(() => []), // North America
                fetchRestrictedZones({ _southWest: { lat: 35, lng: -10 }, _northEast: { lat: 60, lng: 30 } }).catch(() => []), // Europe
                fetchRestrictedZones({ _southWest: { lat: 6, lng: 68 }, _northEast: { lat: 36, lng: 98 } }).catch(() => []), // India/Asia
                fetchLocalFallback().catch(() => [])
            ]);

            const allZones = [...na, ...europe, ...asia, ...local];
            
            if (allZones.length > 0) {
                await set(CACHE_KEY, allZones);
                await set(TIME_KEY, now);
                onUpdate(allZones);
            }
        }
    } catch (error) {
        console.error("Live Data API failed. Map loading with whatever public data we have.", error);
    }
}
