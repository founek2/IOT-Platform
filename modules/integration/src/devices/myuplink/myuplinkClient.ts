const API_URL = "https://api.myuplink.com";
const REQUEST_TIMEOUT = 20 * 1000; /* ms */
/** Refresh the token a bit earlier, so it does not expire during a request */
const TOKEN_MARGIN = 60 * 1000; /* ms */

type Scope = "READSYSTEM" | "WRITESYSTEM";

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

/** Client of the myUplink public API, limited by the service to 25 requests per minute. */
export class MyuplinkClient {
    /** Write access is requested only when something is changed */
    private tokens = new Map<Scope, { value: string; expiresAt: number }>();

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

    async setPoint(deviceId: string, parameterId: string, value: number): Promise<void> {
        const res = await this.request(`/v2/devices/${encodeURIComponent(deviceId)}/points`, "WRITESYSTEM", {
            method: "PATCH",
            body: JSON.stringify({ [parameterId]: value }),
        });
        // 207 means that the parameter was not changed
        if (res.status !== 200) throw new Error(`myUplink change of ${parameterId} failed with status ${res.status}`);
    }

    private async get<T>(path: string): Promise<T> {
        const res = await this.request(path, "READSYSTEM");
        if (!res.ok) throw new Error(`myUplink request ${path.split("?")[0]} failed with status ${res.status}`);

        return await res.json() as T;
    }

    private async request(path: string, scope: Scope, init: { method?: string; body?: string } = {}): Promise<Response> {
        const send = async () => fetch(API_URL + path, {
            ...init,
            headers: {
                Authorization: `Bearer ${await this.getToken(scope)}`,
                "Accept-Language": "cs-CZ",
                "Content-Type": "application/json",
            },
            signal: AbortSignal.timeout(REQUEST_TIMEOUT),
        });

        const res = await send();
        if (res.status !== 401) return res;

        // The token may be revoked before its expiration
        this.tokens.delete(scope);
        return send();
    }

    private async getToken(scope: Scope): Promise<string> {
        const token = this.tokens.get(scope);
        if (token && Date.now() < token.expiresAt) return token.value;

        const res = await fetch(`${API_URL}/oauth/token`, {
            method: "POST",
            body: new URLSearchParams({
                grant_type: "client_credentials",
                scope,
                client_id: this.clientId,
                client_secret: this.clientSecret,
            }),
            signal: AbortSignal.timeout(REQUEST_TIMEOUT),
        });
        if (!res.ok) throw new Error(`myUplink login failed with status ${res.status}, check client ID and secret`);

        const { access_token, expires_in } = await res.json() as { access_token: string; expires_in: number };
        this.tokens.set(scope, { value: access_token, expiresAt: Date.now() + expires_in * 1000 - TOKEN_MARGIN });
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
