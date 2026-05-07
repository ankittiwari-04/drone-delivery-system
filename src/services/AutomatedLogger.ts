import type { LatLng } from '../logic/tsp';

export interface FlightLog {
    timestamp: string;
    droneId: string;
    totalDistance: number;
    path: LatLng[];
    finalGps?: LatLng;
    flightTime?: number;
}

class AutomatedLogger {
    private logs: FlightLog[] = [];

    public saveLog(droneId: string, path: LatLng[], totalDistance: number, options?: { finalGps?: LatLng, flightTime?: number }) {
        const log: FlightLog = {
            timestamp: new Date().toISOString(),
            droneId,
            totalDistance,
            path,
            ...options
        };
        this.logs.push(log);
        console.log('Flight Log Saved:', log);
        return log;
    }

    public clearLogs() {
        this.logs = [];
        console.log('Flight Logs Cleared');
    }

    public getLatestLog(): FlightLog | null {
        if (this.logs.length === 0) return null;
        return this.logs[this.logs.length - 1];
    }

    public getAllLogs(): FlightLog[] {
        return this.logs;
    }

    public downloadLatestLog() {
        const log = this.getLatestLog();
        if (!log) {
            alert('No flight logs available to download.');
            return;
        }

        const logStr = JSON.stringify(log, null, 2);
        const blob = new Blob([logStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = url;
        a.download = `flight-log-${log.droneId}-${log.timestamp}.json`;
        document.body.appendChild(a);
        a.click();

        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }
}

export const flightLogger = new AutomatedLogger();
