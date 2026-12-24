const REDACTED = "<redacted>";

/** Matches keys by their ending, e.g. `usspaPassword`, `solaxApiKey`, `myuplinkClientSecret`, `access_token` */
const SECRET_KEY = /(password|passwd|secret|token|api[-_]?key|psk|auth|authorization|credentials?)$/i;
/** Values of these may contain anything, e.g. `Authorization` or custom `X-...` headers */
const SECRET_CONTAINER = /headers$/i;

const URL_CREDENTIALS = /([a-z][a-z\d+.-]*:\/\/)[^\s/?#]*@/gi;
const URL_PARAMETER = /([?&]([^=&#\s]+)=)[^&#\s]*/g;

function redactString(value: string): string {
    return value
        .replace(URL_CREDENTIALS, `$1${REDACTED}@`)
        .replace(URL_PARAMETER, (match, prefix: string, name: string) => SECRET_KEY.test(name) ? prefix + REDACTED : match);
}

/** Copy of the config safe to be logged. Empty secrets are kept, so a missing value is still visible. */
export function redactSecrets(value: unknown, secret = false): unknown {
    if (value === null || value === undefined || value === "") return value;
    if (Array.isArray(value)) return value.map((item) => redactSecrets(item, secret));
    if (typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([key, item]) =>
            [key, redactSecrets(item, secret || SECRET_KEY.test(key) || SECRET_CONTAINER.test(key))]));
    }
    if (secret) return REDACTED;
    return typeof value === "string" ? redactString(value) : value;
}
