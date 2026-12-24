import assert from "node:assert/strict";
import { test } from "node:test";
import { redactSecrets } from "./redact.js";

test("redact hides secrets of all integrations", () => {
    const secrets = {
        deeplApiKey: "x", password: "x", basicAuth: "x", unifiPassword: "x", solaxApiKey: "x", solaxMqttPassword: "x",
        tizenToken: "x", usspaPassword: "x", braviaPsk: 5211, plexToken: "x", myuplinkClientSecret: "x", prusaPassword: "x",
    };
    const result = redactSecrets({ devices: { device: secrets } }) as { devices: { device: Record<string, unknown> } };
    for (const [key, value] of Object.entries(result.devices.device)) assert.equal(value, "<redacted>", key);
});

test("redact keeps other values and does not change the input", () => {
    const config = {
        userName: "user", mqtt: { uri: "mqtt://local", port: 1883 }, bridges: undefined,
        devices: { device: { name: "NIBE", type: "myuplink", myuplinkClientId: "id", whitelist: ["a"], plexToken: null, tizenToken: "" } },
    };
    const copy = structuredClone(config);
    assert.deepEqual(redactSecrets(config), copy);

    const secret = { usspaPassword: "x" };
    redactSecrets(secret);
    assert.equal(secret.usspaPassword, "x");
});

test("redact hides secrets in URLs and headers", () => {
    assert.deepEqual(redactSecrets({
        uri: "mqtt://user:p@ss@local:1883",
        url: "https://example.com/hook?src=door&token=abc#top",
        webhooksUp: [{ url: "http://local", headers: { "X-Custom": "abc" } }],
    }), {
        uri: "mqtt://<redacted>@local:1883",
        url: "https://example.com/hook?src=door&token=<redacted>#top",
        webhooksUp: [{ url: "http://local", headers: { "X-Custom": "<redacted>" } }],
    });
});
