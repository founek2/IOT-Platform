import type { MyuplinkAlarm, MyuplinkPoint } from "./myuplinkClient.js";

/** Reported instead of a temperature when the sensor is not available */
const MISSING_VALUE = -32768;

export const COMPRESSOR_STATUS: Record<string, string> = {
    20: "Vypnuto",
    40: "Spouští se",
    60: "V provozu",
    100: "Zastavuje se",
};

export const PRIORITY: Record<string, string> = {
    10: "Vypnuto",
    20: "Teplá voda",
    30: "Vytápění",
    40: "Bazén",
    41: "Bazén 2",
    50: "Přenos",
    60: "Chlazení",
};

type Convert = (point: MyuplinkPoint) => string | undefined;

export const toNumber: Convert = ({ value }) => {
    if (value === null || value === undefined || value === "") return undefined;
    const number = Number(value);
    return Number.isFinite(number) && number !== MISSING_VALUE ? number.toString() : undefined;
};

export const toBoolean: Convert = (point) => {
    const number = toNumber(point);
    return number === undefined ? undefined : (number !== "0").toString();
};

export interface SettingRange {
    min: number;
    max: number;
    step: number;
}

/** Parses a requested setting, only multiples of the step in the range are valid */
export function parseSetting(value: string, { min, max, step }: SettingRange): number | undefined {
    if (!/^-?\d+(\.\d+)?$/.test(value)) return undefined;
    const number = Number(value);
    return number >= min && number <= max && Number.isInteger(number / step) ? number : undefined;
}

const COMPRESSOR_STATUS_ID = "44064";
const COMPRESSOR_OFF = "20";

/** myUplink keeps reporting the last heat output after the compressor stops */
export function toHeatOutput(point: MyuplinkPoint, points: MyuplinkPoint[]): string | undefined {
    const compressor = points.find(({ parameterId }) => parameterId === COMPRESSOR_STATUS_ID);
    return compressor && toNumber(compressor) === COMPRESSOR_OFF ? "0" : toNumber(point);
}

/** Unknown values fall back to the text provided by myUplink, which contains soft hyphens */
export const toText = (texts: Record<string, string>): Convert => (point) => {
    const number = toNumber(point);
    if (number === undefined) return undefined;
    return texts[number] ?? (point.strVal?.replaceAll("\u00ad", "") || number);
};

export function alarmsToText(alarms: MyuplinkAlarm[]): string {
    if (alarms.length === 0) return "Žádný";
    return alarms
        .map(({ header, description }) => [header, description].filter(Boolean).join(": ") || "Neznámý alarm")
        .join("; ")
        .replaceAll("\u00ad", "");
}
