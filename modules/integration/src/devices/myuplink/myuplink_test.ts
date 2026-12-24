import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { MyuplinkClient, selectDevice, type MyuplinkPoint } from "./myuplinkClient.js";
import { alarmsToText, COMPRESSOR_STATUS, toBoolean, toHeatOutput, toNumber, toText } from "./convertor.js";
import { Schema } from "../myuplink.js";

const point = (value: MyuplinkPoint["value"], strVal: string | null = null): MyuplinkPoint =>
    ({ parameterId: "1", parameterName: "test", value, strVal });

const system = { systemId: "s1", devices: [{ id: "d1", connectionState: "Connected", product: { name: "SMO 20" } }] };

/** Replaces fetch, `api` handles everything except the login */
function mockFetch(t: TestContext, api: (url: string, token: string) => Response, expiresIn = 3600) {
    const calls = { login: 0, bodies: [] as string[] };
    t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
        if (url.endsWith("/oauth/token")) {
            calls.login++;
            calls.bodies.push(String(init.body));
            return Response.json({ access_token: `token${calls.login}`, expires_in: expiresIn });
        }
        return api(url, (init.headers as Record<string, string>).Authorization);
    });
    return calls;
}

test("myuplink schema requires credentials, device ID is optional", () => {
    const credentials = { myuplinkClientId: "id", myuplinkClientSecret: "secret" };
    assert.equal(Schema.parse({ ...credentials, myuplinkDeviceId: null }).myuplinkDeviceId, undefined);
    assert.equal(Schema.safeParse({ myuplinkClientId: "id" }).success, false);
});

test("myuplink converts point values", () => {
    assert.equal(toNumber(point(22.4)), "22.4");
    assert.equal(toNumber(point(0)), "0");
    assert.equal(toNumber(point(-32768)), undefined);
    assert.equal(toNumber(point(null)), undefined);
    assert.equal(toBoolean(point(1)), "true");
    assert.equal(toBoolean(point(0)), "false");
    assert.equal(toText(COMPRESSOR_STATUS)(point(60, "Operating")), "V provozu");
    assert.equal(toText(COMPRESSOR_STATUS)(point(99, "Un\u00adknown")), "Unknown");
});

test("myuplink heat output is zero when the compressor is off", () => {
    const compressor = (value: number) => ({ ...point(value), parameterId: "44064" });
    assert.equal(toHeatOutput(point(7.15), [compressor(20)]), "0");
    assert.equal(toHeatOutput(point(7.15), [compressor(60)]), "7.15");
    assert.equal(toHeatOutput(point(7.15), []), "7.15");
});

test("myuplink joins alarms to a text", () => {
    assert.equal(alarmsToText([]), "Žádný");
    assert.equal(alarmsToText([
        { deviceId: "d1", header: "Low pressure", description: "Check" },
        { deviceId: "d1", header: null, description: null },
    ]), "Low pressure: Check; Neznámý alarm");
});

test("myuplink selects the only or the configured device", () => {
    const first = { systemId: "s", deviceId: "d1", connected: true };
    const second = { ...first, deviceId: "d2" };
    assert.equal(selectDevice([first]), first);
    assert.equal(selectDevice([first, second], "d2"), second);
    assert.throws(() => selectDevice([first, second]), /myuplinkDeviceId.*d1.*d2/);
    assert.throws(() => selectDevice([first], "missing"), /not found/);
    assert.throws(() => selectDevice([]), /No device/);
});

test("myuplink client asks for read-only access and reuses the token", async (t) => {
    const calls = mockFetch(t, () => Response.json({ systems: [system] }));
    const client = new MyuplinkClient("id", "secret");
    assert.deepEqual(await client.getDevices(), [{ systemId: "s1", deviceId: "d1", name: "SMO 20", connected: true }]);
    await client.getDevices();
    assert.equal(calls.login, 1);
    assert.match(calls.bodies[0], /scope=READSYSTEM(&|$)/);
});

test("myuplink client logs in again when the token expires or is rejected", async (t) => {
    const expired = mockFetch(t, () => Response.json({ systems: [] }), 0);
    const client = new MyuplinkClient("id", "secret");
    await client.getDevices();
    await client.getDevices();
    assert.equal(expired.login, 2);

    t.mock.restoreAll();
    const rejected = mockFetch(t, (_url, token) =>
        token === "Bearer token1" ? new Response(null, { status: 401 }) : Response.json({ systems: [system] }));
    assert.equal((await new MyuplinkClient("id", "secret").getDevices()).length, 1);
    assert.equal(rejected.login, 2);
});

test("myuplink client reports failed requests", async (t) => {
    mockFetch(t, () => new Response(null, { status: 429 }));
    await assert.rejects(new MyuplinkClient("id", "secret").getActiveAlarms("s1"), /status 429/);
});
