import { Platform, DeviceStatus, ComponentType, PropertyDataType, PropertyClass, type PropertyArgs } from "client-sdk";
import { FactoryFn, optional } from '../types.js';
import { z } from "zod";
import { MyuplinkClient, selectDevice, type MyuplinkPoint } from "./myuplink/myuplinkClient.js";
import {
    alarmsToText, COMPRESSOR_STATUS, parseSetting, PRIORITY, toBoolean, toHeatOutput, toNumber, toText, type SettingRange,
} from "./myuplink/convertor.js";
import { handleAction, platformDevice } from "../utils/device.js";

const MIN_5 = 5 * 60 * 1000; /* ms */

export const Schema = z.object({
    myuplinkClientId: z.string().min(1),
    myuplinkClientSecret: z.string().min(1),
    myuplinkDeviceId: optional(z.string()),
})

type MyuplinkConfig = z.infer<typeof Schema>;

interface PointProperty extends PropertyArgs {
    /** ID of the parameter in myUplink, these are for NIBE SMO 20 */
    parameterId: string;
    convert: (point: MyuplinkPoint, points: MyuplinkPoint[]) => string | undefined;
    /** The value can be changed within this range */
    range?: SettingRange;
}

const temperature = (parameterId: string, propertyId: string, name: string): PointProperty => ({
    parameterId,
    propertyId,
    name,
    dataType: PropertyDataType.float,
    propertyClass: PropertyClass.Temperature,
    unitOfMeasurement: '°C',
    convert: toNumber,
});

const power = (parameterId: string, propertyId: string, name: string): PointProperty => ({
    parameterId,
    propertyId,
    name,
    dataType: PropertyDataType.float,
    propertyClass: PropertyClass.Voltage,
    unitOfMeasurement: 'kW',
    convert: toNumber,
});

const TEMPERATURES: PointProperty[] = [
    temperature('40033', 'tempRoom', 'Pokojová teplota'),
    { ...temperature('47398', 'tempRoomTarget', 'Cílová pokojová teplota'), range: { min: 5, max: 30, step: 0.5 } },
    temperature('40004', 'tempOutdoor', 'Venkovní teplota'),
    temperature('40071', 'tempSupply', 'Výstupní teplota'),
    temperature('43009', 'tempSupplyTarget', 'Požadovaná výstupní teplota'),
    temperature('44055', 'tempReturn', 'Teplota vratné vody'),
];

const OPERATION: PointProperty[] = [
    { parameterId: '44064', propertyId: 'compressor', name: 'Kompresor', dataType: PropertyDataType.string, convert: toText(COMPRESSOR_STATUS) },
    { parameterId: '49994', propertyId: 'priority', name: 'Aktuální činnost', dataType: PropertyDataType.string, convert: toText(PRIORITY) },
    power('32486', 'powerConsumption', 'Příkon'),
    { ...power('50312', 'heatOutput', 'Tepelný výkon'), convert: toHeatOutput },
    { parameterId: '44396', propertyId: 'pumpSpeed', name: 'Otáčky oběhového čerpadla', dataType: PropertyDataType.float, unitOfMeasurement: '%', convert: toNumber },
    { parameterId: '47394', propertyId: 'roomSensorControl', name: 'Řízení dle pokojového čidla', dataType: PropertyDataType.boolean, convert: toBoolean },
    { parameterId: '47402', propertyId: 'roomSensorFactor', name: 'Činitel pokojového čidla', dataType: PropertyDataType.float, convert: toNumber },
];

const SETTINGS: PointProperty[] = [
    // 0 is not the lowest curve, it switches the heat pump to the "own curve"
    { parameterId: '47007', propertyId: 'heatingCurve', name: 'Topná křivka', dataType: PropertyDataType.integer, convert: toNumber, range: { min: 1, max: 15, step: 1 } },
    { parameterId: '47011', propertyId: 'curveOffset', name: 'Posun topné křivky', dataType: PropertyDataType.integer, convert: toNumber, range: { min: -10, max: 10, step: 1 } },
];

const PARAMETER_IDS = [...TEMPERATURES, ...OPERATION, ...SETTINGS].map(({ parameterId }) => parameterId);

export const factory: FactoryFn<MyuplinkConfig> = function (config, device, logger, storage) {
    const myuplink = new MyuplinkClient(device.myuplinkClientId, device.myuplinkClientSecret);

    const plat = new Platform(device.id, config.userName, device.name, config.mqtt.uri, config.mqtt.port, storage);

    const nodeTemperature = plat.addNode('sensor', 'Tepelné čerpadlo teploty', ComponentType.sensor);
    const nodeOperation = plat.addNode('operation', 'Tepelné čerpadlo provoz', ComponentType.sensor);

    /** Makes a property with a range settable */
    function withControl(definition: PointProperty): PropertyArgs {
        const { parameterId, propertyId, range } = definition;
        if (!range) return definition;

        return {
            ...definition,
            format: `${range.min}:${range.max}`,
            settable: true,
            callback: handleAction(plat, logger, async (value) => {
                const number = parseSetting(value, range);
                if (number === undefined) {
                    logger.warning(`Invalid value '${value}' of ${propertyId}`);
                    return false;
                }
                const heatPump = selectDevice(await myuplink.getDevices(), device.myuplinkDeviceId);
                if (!heatPump.connected) throw new Error("Heat pump is not connected to myUplink");
                await myuplink.setPoint(heatPump.deviceId, parameterId, number);
                return true;
            }),
        };
    }

    const properties = [
        ...TEMPERATURES.map((definition) => ({ definition, property: nodeTemperature.addProperty(withControl(definition)) })),
        ...[...OPERATION, ...SETTINGS].map((definition) => ({ definition, property: nodeOperation.addProperty(withControl(definition)) })),
    ];
    const alarmProperty = nodeOperation.addProperty({
        propertyId: 'alarm',
        dataType: PropertyDataType.string,
        name: 'Alarm',
    });

    let status = DeviceStatus.ready;
    function setStatus(newStatus: DeviceStatus) {
        status = newStatus;
        if (plat.status !== status) plat.publishStatus(status);
    }
    // Platform reports `ready` after every (re)connect
    plat.on("connect", () => setStatus(status));

    plat.init();

    async function syncPlatform() {
        try {
            const heatPump = selectDevice(await myuplink.getDevices(), device.myuplinkDeviceId);
            if (!heatPump.connected) {
                // myUplink would return only the last known values
                setStatus(DeviceStatus.disconnected);
                return;
            }

            const [points, alarms] = await Promise.all([
                myuplink.getPoints(heatPump.deviceId, PARAMETER_IDS),
                myuplink.getActiveAlarms(heatPump.systemId),
            ]);

            for (const { definition, property } of properties) {
                const point = points.find(({ parameterId }) => parameterId === definition.parameterId);
                const value = point && definition.convert(point, points);
                if (value !== undefined) property.setValue(value);
            }
            alarmProperty.setValue(alarmsToText(alarms.filter(({ deviceId }) => deviceId === heatPump.deviceId)));
            setStatus(DeviceStatus.ready);
        } catch (err) {
            logger.error("Failed to sync", err);
            setStatus(DeviceStatus.alert);
        }
    }

    return platformDevice(plat, logger, { poll: { fn: syncPlatform, interval: MIN_5 } });
}
