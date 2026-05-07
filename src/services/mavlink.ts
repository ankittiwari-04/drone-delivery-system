import type { LatLng } from '../logic/tsp';

// MAVLink Constants
const MAV_CMD_NAV_WAYPOINT = 16;
const MAV_FRAME_GLOBAL_RELATIVE_ALT_INT = 6;
const MAVLINK_MSG_ID_MISSION_COUNT = 44;
const MAVLINK_MSG_ID_MISSION_ITEM_INT = 73;
const MAVLINK_MSG_ID_MISSION_CLEAR_ALL = 45;

// Helper to pack MAVLink v1 packet (simplified)
// Structure: [0xFE, len, seq, sysid, compid, msgid, payload..., crc1, crc2]
function packMavlink(msgId: number, payload: Uint8Array, seq: number): Uint8Array {
    const header = new Uint8Array([0xFE, payload.length, seq, 1, 1, msgId]);
    const packet = new Uint8Array(header.length + payload.length + 2);
    packet.set(header);
    packet.set(payload, header.length);

    // CRC Calculation (X.25)
    let crc = 0xFFFF;
    for (let i = 0; i < packet.length - 2; i++) {
        let tmp = packet[i] ^ (crc & 0xFF);
        tmp = (tmp ^ (tmp << 4)) & 0xFF;
        crc = (crc >> 8) ^ (tmp << 8) ^ (tmp << 3) ^ (tmp >> 4);
    }

    packet[packet.length - 2] = crc & 0xFF;
    packet[packet.length - 1] = (crc >> 8) & 0xFF;

    return packet;
}

export class MAVLinkService {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    private port: any = null;
    private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
    private seq = 0;
    public isConnected = false;
    public portInfo = '';
    public onData: ((data: string) => void) | null = null;

    async connect() {
        if (!('serial' in navigator)) {
            alert("WebSerial not supported in this browser.");
            return;
        }

        try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const nav = navigator as any;
            this.port = await nav.serial.requestPort();
            await this.port.open({ baudRate: 57600 });
            this.writer = this.port.writable?.getWriter() || null;
            
            // Wait for first byte to confirm "Heartbeat"
            if (this.port.readable) {
                this.readLoop();
                const hasData = await this.waitForHeartbeat(3000);
                if (!hasData) {
                    await this.disconnect();
                    throw new Error("Connection Timeout: Drone not responding");
                }
            }

            this.isConnected = true;
            this.portInfo = 'COM Port Active';
            console.log("Connected to Flight Controller via WebSerial");
            if (this.onData) this.onData("SYSTEM: Serial Port Connected. Heartbeat detected.\n");
            return true;
        } catch (err: any) {
            console.error("Hardware connection failed", err);
            this.isConnected = false;
            this.portInfo = '';
            throw err; // Propagate to UI
        }
    }

    private async waitForHeartbeat(timeout: number): Promise<boolean> {
        return new Promise((resolve) => {
            const start = Date.now();
            const check = setInterval(() => {
                // If readLoop updated seq or we received any data
                if (this.seq > 0) {
                    clearInterval(check);
                    resolve(true);
                }
                if (Date.now() - start > timeout) {
                    clearInterval(check);
                    resolve(false);
                }
            }, 100);
        });
    }

    async disconnect() {
        if (this.writer) {
            this.writer.releaseLock();
            this.writer = null;
        }
        if (this.port) {
            await this.port.close();
            this.port = null;
        }
        this.isConnected = false;
        this.portInfo = '';
    }

    async readLoop() {
        if (!this.port?.readable) return;
        const reader = this.port.readable.getReader();
        try {
            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                const text = new TextDecoder().decode(value);
                if (this.onData) this.onData(text);
                console.log("RX:", text);
            }
        } catch (err) {
            console.error(err);
        } finally {
            reader.releaseLock();
        }
    }

    async sendMission(path: LatLng[]) {
        if (!this.writer) {
            console.warn("Not connected to drone");
            return;
        }

        // 1. Clear All
        const clearPayload = new Uint8Array([1, 1]);
        await this.writer.write(packMavlink(MAVLINK_MSG_ID_MISSION_CLEAR_ALL, clearPayload, this.seq++));

        await new Promise(r => setTimeout(r, 500));

        // 2. Send Mission Count
        const countPayload = new Uint8Array(4);
        countPayload[0] = 1;
        countPayload[1] = 1;
        new DataView(countPayload.buffer).setUint16(2, path.length + 1, true); // +1 for home?
        await this.writer.write(packMavlink(MAVLINK_MSG_ID_MISSION_COUNT, countPayload, this.seq++));

        // 3. Send Mission Items
        for (let i = 0; i < path.length; i++) {
            const p = path[i];
            const buffer = new ArrayBuffer(37);
            const view = new DataView(buffer);

            view.setFloat32(0, 10, true); // Param1 (Hold time 10s)
            view.setFloat32(4, 0, true);
            view.setFloat32(8, 0, true);
            view.setFloat32(12, 0, true);
            view.setInt32(16, Math.round(p.lat * 1e7), true); // x
            view.setInt32(20, Math.round(p.lng * 1e7), true); // y
            view.setFloat32(24, 50, true); // z (Altitude 50m)
            view.setUint16(28, i, true); // seq
            view.setUint16(30, MAV_CMD_NAV_WAYPOINT, true); // command
            view.setUint8(32, 1); // target_sys
            view.setUint8(33, 1); // target_comp
            view.setUint8(34, MAV_FRAME_GLOBAL_RELATIVE_ALT_INT); // frame
            view.setUint8(35, i === 0 ? 1 : 0); // current
            view.setUint8(36, 1); // autocontinue

            await this.writer.write(packMavlink(MAVLINK_MSG_ID_MISSION_ITEM_INT, new Uint8Array(buffer), this.seq++));
            
            const logMsg = `WAYPOINT [${i}] | ${p.lat.toFixed(6)} | ${p.lng.toFixed(6)} | ALT: 50m\n`;
            if (this.onData) this.onData(logMsg);
            console.log(logMsg);

            await new Promise(r => setTimeout(r, 50));
        }

        console.log(`Sent ${path.length} mission items.`);
    }
}

export const mavlinkService = new MAVLinkService();
