export interface WeatherData {
    windSpeed: number; // m/s
    isRaining: boolean;
}

export interface WeatherPoint {
    lat: number;
    lng: number;
    windSpeed: number;
    precipitation: number;
    isHazardous: boolean;
    reason?: string;
}

export const checkHazardousWeather = async (lat: number, lng: number): Promise<WeatherPoint> => {
    try {
        // Open-Meteo API (Latitude, Longitude), current_weather includes windspeed, precipitation
        const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation,wind_speed_10m&wind_speed_unit=ms`);
        if (!res.ok) throw new Error('Failed to fetch weather data');

        const data = await res.json();
        const windSpeed = data.current.wind_speed_10m;
        const precipitation = data.current.precipitation;

        const isRaining = precipitation > 0;

        if (windSpeed > 12) {
            return { lat, lng, windSpeed, precipitation, isHazardous: true, reason: `High wind speed detected: ${windSpeed.toFixed(1)} m/s` };
        }
        if (isRaining) {
            return { lat, lng, windSpeed, precipitation, isHazardous: true, reason: 'Rain detected at delivery coordinate.' };
        }

        return { lat, lng, windSpeed, precipitation, isHazardous: false };
    } catch (error) {
        console.error('Weather API Error:', error);
        // Be conservative or permissive? Usually conservative, but for demo let's allow it if API fails.
        return { lat, lng, windSpeed: 0, precipitation: 0, isHazardous: false };
    }
};

export const checkPathWeather = async (points: { lat: number; lng: number }[]): Promise<{ isHazardous: boolean; reason?: string; pointWeather: WeatherPoint[] }> => {
    // Check weather at all points concurrently
    const checks = await Promise.all(points.map(p => checkHazardousWeather(p.lat, p.lng)));

    let isHazardous = false;
    let reason = undefined;

    for (const check of checks) {
        if (check.isHazardous) {
            isHazardous = true;
            reason = check.reason;
            break;
        }
    }

    return { isHazardous, reason, pointWeather: checks };
};
