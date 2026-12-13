import { createServer } from "node:http";
import type { FactoryReturn, HealthCheck } from "./types.js";

const HEALTH_PATH = "/api/devices/health";

/** `getInstances` is read on every request, so devices registered later are included. */
export function startHealthcheckServer(getInstances: () => FactoryReturn[], port = Number(process.env.PORT || "8080")) {
    const server = createServer((req, res) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        if (req.method !== "GET" || url.pathname !== HEALTH_PATH) {
            res.writeHead(404, { "content-type": "text/plain" }).end("Not found");
            return;
        }

        const checks: HealthCheck[] = getInstances().flatMap((instance) => {
            try {
                return instance.healthCheck();
            } catch {
                return [];
            }
        });

        res.writeHead(checks.some((c) => !c.connected) ? 503 : 200, { "content-type": "application/json" })
            .end(JSON.stringify(checks));
    });
    // Must not keep the process alive on shutdown
    server.unref();
    return server.listen(port);
}
