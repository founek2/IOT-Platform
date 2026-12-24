const API_URL = "https://api.myuplink.com";
const REQUEST_TIMEOUT = 20 * 1000; /* ms */
/** Refresh the token a bit earlier, so it does not expire during a request */
const TOKEN_MARGIN = 60 * 1000; /* ms */

export interface MyuplinkDevice {
    systemId: string;
    deviceId: string;
    name?: string;
    connected: boolean;
}

export interface MyuplinkPoint {
    parameterId: string;
    parameterName: string;
    value: number | string | null;
    strVal: string | null;
}

export interface MyuplinkAlarm {
    deviceId: string;
    header: string | null;
    description: string | null;
}

interface SystemsResponse {
    systems?: {
        systemId: string;
        devices?: { id: string; connectionState: string; product?: { name?: string } }[];
    }[];
}

/** Read-only client of the myUplink public API, limited by the service to 25 requests per minute. */
export class MyuplinkClient {
    private token?: { value: string; expiresAt: number };

    constructor(private clientId: string, private clientSecret: string) { }

    async getDevices(): Promise<MyuplinkDevice[]> {
        const { systems = [] } = await this.get<SystemsResponse>("/v2/systems/me?itemsPerPage=100");
        return systems.flatMap(({ systemId, devices = [] }) => devices.map((device) => ({
            systemId,
            deviceId: device.id,
            name: device.product?.name,
            connected: device.connectionState === "Connected",
        })));
    }

    getPoints(deviceId: string, parameterIds: string[]): Promise<MyuplinkPoint[]> {
        return this.get(`/v3/devices/${encodeURIComponent(deviceId)}/points?parameters=${parameterIds.join(",")}`);
    }

    /** Active alarms of the whole system, which may contain several devices */
    async getActiveAlarms(systemId: string): Promise<MyuplinkAlarm[]> {
        const { notifications } = await this.get<{ notifications?: MyuplinkAlarm[] }>(
            `/v2/systems/${encodeURIComponent(systemId)}/notifications/active?itemsPerPage=100`
        );
        return notifications ?? [];
    }

    private async get<T>(path: string): Promise<T> {
        let res = await this.request(path);
        if (res.status === 401) {
            // The token may be revoked before its expiration
            this.token = undefined;
            res = await this.request(path);
        }
        if (!res.ok) throw new Error(`myUplink request ${path.split("?")[0]} failed with status ${res.status}`);

        return await res.json() as T;
    }

    private async request(path: string) {
        const token = await this.getToken();
        return fetch(API_URL + path, {
            headers: { Authorization: `Bearer ${token}`, "Accept-Language": "cs-CZ" },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT),
        });
    }

    private async getToken(): Promise<string> {
        if (this.token && Date.now() < this.token.expiresAt) return this.token.value;

        const res = await fetch(`${API_URL}/oauth/token`, {
            method: "POST",
            body: new URLSearchParams({
                grant_type: "client_credentials",
                scope: "READSYSTEM",
                client_id: this.clientId,
                client_secret: this.clientSecret,
            }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT),
        });
        if (!res.ok) throw new Error(`myUplink login failed with status ${res.status}, check client ID and secret`);

        const { access_token, expires_in } = await res.json() as { access_token: string; expires_in: number };
        this.token = { value: access_token, expiresAt: Date.now() + expires_in * 1000 - TOKEN_MARGIN };
        return access_token;
    }
}

/** Picks the configured device, or the only one available. */
export function selectDevice(devices: MyuplinkDevice[], deviceId?: string): MyuplinkDevice {
    const available = devices.map((device) => `${device.deviceId} (${device.name ?? "unknown"})`).join(", ") || "none";
    if (deviceId) {
        const device = devices.find((d) => d.deviceId === deviceId);
        if (!device) throw new Error(`myUplink device ${deviceId} not found, available: ${available}`);
        return device;
    }
    if (devices.length === 0) throw new Error("No device found in the myUplink account which owns the credentials");
    if (devices.length > 1) throw new Error(`Multiple myUplink devices found, set myuplinkDeviceId to one of: ${available}`);
    return devices[0];
}
