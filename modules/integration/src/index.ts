import { readFile, readdir } from "node:fs/promises";
import { parseArgs } from "node:util";
import { parse as parseYaml } from "yaml";
import { Config, Module, SchemaGeneral, ConfigDevice, FactoryReturn, ModuleType } from "./types.js";
import { z } from "zod";
import { Logger, logger } from "./logger.js";
import { startHealthcheckServer } from "./server.js";
import { LocalStorage } from "./localstorage.js";
import { redactSecrets } from "./utils/redact.js";

const HELP = `Usage: yarn workspace integration start --config <path>

Options:
  --config <path>  path to config.yaml file (required)
  -h, --help       show this help`;

let args: { config?: string; help?: boolean }
try {
    args = parseArgs({
        options: {
            config: { type: "string" },
            help: { type: "boolean", short: "h" },
        },
    }).values
} catch (err) {
    logger.error(err instanceof Error ? err.message : err)
    console.error(HELP)
    process.exit(1)
}
if (args.help) {
    console.log(HELP)
    process.exit(0)
}
if (!args.config) {
    logger.error("Missing required --config argument")
    console.error(HELP)
    process.exit(1)
}

let config: Config
try {
    config = SchemaGeneral.parse(parseYaml(await readFile(args.config, "utf8")))
    logger.info("Config loaded", JSON.stringify(redactSecrets(config)))
} catch (err) {
    if (err instanceof z.ZodError) {
        for (const issue of err.issues) {
            logger.error(`Config validation failed, ${issue.message}, path: ${issue.path.join(".")}`)
        }
    } else {
        // Only the first line, YAML errors continue with an excerpt of the file, which may contain secrets
        logger.error(`Failed to read config ${args.config}`, err instanceof Error ? err.message.split("\n")[0] : err)
    }
    process.exit(1)
}

const moduleTypes = Object.values(ModuleType)

/** `.js` when running the build, `.ts` when running the sources (tsx) */
const sourceExtension = import.meta.url.endsWith(".ts") ? ".ts" : ".js";

/** Module names available per type: the source files in `./<type>/`, resolved relative to this file. */
const availableModules = Object.fromEntries(await Promise.all(moduleTypes.map(async (moduleType) => {
    const names: string[] = [];
    for (const entry of await readdir(new URL(`./${moduleType}/`, import.meta.url), { withFileTypes: true })) {
        if (entry.isFile() && !entry.name.startsWith(".") && entry.name.endsWith(sourceExtension) && !entry.name.endsWith(`_test${sourceExtension}`)) {
            names.push(entry.name.slice(0, -sourceExtension.length));
        }
    }
    return [moduleType, names.sort()] as const;
}))) as Record<ModuleType, string[]>;
logger.info("Available modules:", moduleTypes.map((type) => `${type}: ${availableModules[type].join(", ")}`).join("; "))

/** Modules are imported on demand, so only integrations used in the config load their dependencies. */
const moduleCache = new Map<string, Promise<Module>>();
function loadModule(moduleType: ModuleType, name: string): Promise<Module> {
    const key = `${moduleType}/${name}`;
    let module = moduleCache.get(key);
    if (!module) {
        module = import(new URL(`./${key}${sourceExtension}`, import.meta.url).href).then((mod) => {
            if (typeof mod.factory !== "function") throw new Error(`Module ${key} does not export a factory`);
            logger.info(`Loaded module ${key}`)
            return mod as Module;
        });
        moduleCache.set(key, module);
    }
    return module;
}

const SchemaDevice = z.looseObject({
    name: z.string().min(1),
    type: z.string(),
});

const localstorage = new LocalStorage(process.env.STORAGE_PATH || "local-storage")

/** Aborted on shutdown so factories still initializing (e.g. retry loops) can give up. */
const abortController = new AbortController();

function constructDevice(id: string, device: ConfigDevice, module: Module) {
    let data = { id, ...device };

    if (module.Schema) {
        const result = module.Schema.safeParse(data);
        if (!result.success) {
            for (const issue of result.error.issues) {
                logger.error(`Data validation failed. ${issue.message}, path: ${[id, ...issue.path].join(".")}`)
            }
            return
        }
        // Use the parsed values so schema defaults and transforms apply; keep id/name/type, which module schemas omit.
        data = { ...data, ...(result.data as Record<string, unknown>) };
    }

    const log = Object.fromEntries(Object.entries(logger).map(([k, fn]) => [k, (...arr: unknown[]) => fn(`Device ${id}:`, ...arr)])) as Logger

    return module.factory({
        userName: config.userName,
        mqtt: config.mqtt,
    }, data, log, localstorage, abortController.signal)
}

interface RegisteredDevice {
    id: string
    moduleType: ModuleType
    instance: FactoryReturn
}
const registered: RegisteredDevice[] = [];

startHealthcheckServer(() => registered.map(({ instance }) => instance))

/** Never rejects — failures are logged so one module cannot block or break the others. */
async function registerDevice(moduleType: ModuleType, id: string, value: unknown): Promise<void> {
    const result = SchemaDevice.safeParse(value);
    if (!result.success) {
        for (const issue of result.error.issues) {
            logger.error(`Data validation failed. ${issue.message}, path: ${[id, ...issue.path].join(".")}`)
        }
        return;
    }
    const device = result.data;
    if (!availableModules[moduleType].includes(device.type)) {
        logger.error(`Invalid type '${device.type}' for ${moduleType} ${id}, supported: ${availableModules[moduleType].join(", ")}`)
        return
    }

    try {
        const module = await loadModule(moduleType, device.type)
        const instance = await constructDevice(id, device, module)
        if (!instance) return

        logger.info(`Registered ${moduleType} ${id}`)
        registered.push({ id, moduleType, instance })
    } catch (err) {
        if (abortController.signal.aborted) logger.debug(`Registration of ${moduleType} ${id} cancelled by shutdown`)
        else logger.error(`Failed to register ${moduleType} ${id}`, err)
    }
}

// Construct all devices in parallel, so a slow or unreachable integration does not delay the rest.
const registrations = moduleTypes.flatMap((moduleType) =>
    Object.entries(config[moduleType] || {}).map(([id, value]) => registerDevice(moduleType, id, value))
);
Promise.all(registrations).then(() => {
    if (!abortController.signal.aborted) logger.info(`Startup finished, ${registered.length} registered`)
});

// Docker sends SIGKILL 10 s after SIGTERM by default — finish before that.
const SHUTDOWN_TIMEOUT = 8_000;
let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals) {
    if (shuttingDown) {
        logger.warning(`Received ${signal} again, forcing exit`)
        process.exit(1)
    }
    shuttingDown = true;
    logger.info(`Received ${signal}, shutting down...`)

    const timer = setTimeout(() => {
        logger.error(`Shutdown did not finish within ${SHUTDOWN_TIMEOUT} ms, forcing exit`)
        process.exit(1)
    }, SHUTDOWN_TIMEOUT);

    // Cancel pending initializations and wait for in-flight ones, so devices that are
    // still being constructed get cleaned up as well.
    abortController.abort();
    await Promise.all(registrations);

    const results = await Promise.allSettled(
        // Wrapped so that a synchronous throw in cleanUp becomes a rejection
        registered.map(({ instance }) => Promise.resolve().then(() => instance.cleanUp()))
    );
    let failed = 0;
    results.forEach((result, i) => {
        if (result.status === "fulfilled") return;
        failed++;
        const { moduleType, id } = registered[i];
        logger.error(`Failed to clean up ${moduleType} ${id}`, result.reason)
    });

    clearTimeout(timer);
    logger.info(failed ? `Shutdown finished, ${failed} cleanup(s) failed` : "Shutdown finished")
    process.exit(failed ? 1 : 0)
}

const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM", "SIGQUIT"];
for (const signal of signals) {
    process.on(signal, () => void shutdown(signal));
}