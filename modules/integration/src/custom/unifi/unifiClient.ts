const REQUEST_TIMEOUT = 15_000;

/** Minimal cookie store for the UniFi session (the controller sets a TOKEN and a csrf_token cookie on login) */
class CookieJar {
    private cookies = new Map<string, string>();

    store(res: Response) {
        for (const header of res.headers.getSetCookie()) {
            const [pair] = header.split(";");
            const separator = pair.indexOf("=");
            if (separator > 0) this.cookies.set(pair.slice(0, separator).trim(), pair.slice(separator + 1).trim());
        }
    }

    get(name: string) {
        return this.cookies.get(name);
    }

    header() {
        return Array.from(this.cookies, ([name, value]) => `${name}=${value}`).join("; ");
    }

    clear() {
        this.cookies.clear();
    }
}

export class UnifiClient {
    baseUrl: string
    user: string
    password: string
    cookieJar = new CookieJar()

    constructor(_baseUrl: string, _user: string, _password: string) {
        this.baseUrl = _baseUrl
        this.user = _user
        this.password = _password
    }

    private async fetch(url: string, init: RequestInit & { headers: Record<string, string> }) {
        const cookie = this.cookieJar.header();
        const res = await fetch(url, { ...init, headers: cookie ? { ...init.headers, cookie } : init.headers });
        this.cookieJar.store(res);
        return res;
    }

    async login() {
        // clear previos cookies to prevent 403
        this.cookieJar.clear();

        // login
        const res = await this.fetch(this.baseUrl + "/api/auth/login", {
            headers: {
                referer: this.baseUrl + "/auth/login",
                "content-type": "application/json",

            },
            method: "POST",
            signal: AbortSignal.timeout(REQUEST_TIMEOUT),
            body: JSON.stringify({
                username: this.user,
                password: this.password,
            })
        })
        if (!res.ok) throw new Error("Failed to login")
    }

    async listActiveDevices() {
        const token = this.cookieJar.get("csrf_token");
        const res = await this.fetch(this.baseUrl + "/proxy/network/v2/api/site/default/clients/active", {
            method: "GET",
            signal: AbortSignal.timeout(REQUEST_TIMEOUT),
            headers: {
                referer: this.baseUrl + "/network/default/clients",
                "X-Csrf-Token": token || "",
                "content-type": "application/json"
            }
        })
        if (!res.ok) throw new Error("Failed to get active devices")

        const devices = await res.json() as UnifiDevice[]
        const activeDevices = devices.filter((d) => d.status === "online")

        return activeDevices
    }
}

export interface UnifiDevice {
    status: "online",
    id: string
    ip: string
    is_guest: boolean
    mac: string,
    user_id: string
}