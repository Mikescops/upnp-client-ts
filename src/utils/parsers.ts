import { ActionArgument, DeviceDescription, Icon, Service, ServiceDescription, UpnpEvent } from '../types';
import { buildAbsoluteUrl, extractBaseUrl, extractFields } from './helpers';
import { parseXml } from './xml';

const SUBSCRIPTION_TIMEOUT_FALLBACK = 300;

export const parseEvents = (eventsBuffer: Buffer): UpnpEvent[] => {
    const events: UpnpEvent[] = [];
    const doc = parseXml(eventsBuffer.toString());

    const lastChange = doc.find('.//LastChange');
    if (lastChange && (lastChange.text.trim() || lastChange.find('.//InstanceID'))) {
        const eventDoc = lastChange.text.trim() ? parseXml(lastChange.text) : lastChange;
        const instances = eventDoc.findall('.//InstanceID');
        instances.forEach((instance) => {
            const data: UpnpEvent = {
                InstanceID: Number(instance.get('val') ?? 0)
            };
            instance.children.forEach((node) => {
                data[node.tag] = node.get('val') ?? node.text;
            });
            events.push(data);
        });
        return events;
    }

    const data: UpnpEvent = {};
    doc.findall('./property/*').forEach((node) => {
        data[node.tag] = node.text;
    });
    events.push(data);

    return events;
};

export const parseTimeout = (header: string | undefined, fallback = SUBSCRIPTION_TIMEOUT_FALLBACK): number => {
    if (!header) {
        return fallback;
    }
    const match = /Second-(\d+)/i.exec(header);
    if (!match?.[1]) {
        return fallback;
    }
    const value = Number(match[1]);
    return Number.isFinite(value) && value > 0 ? value : fallback;
};

export const parseDeviceDescription = (xml: string, url: string): DeviceDescription => {
    const doc = parseXml(xml);

    const fields = extractFields<Partial<Omit<DeviceDescription, 'icons' | 'services'>>>(doc.find('./device'), [
        'deviceType',
        'friendlyName',
        'manufacturer',
        'manufacturerURL',
        'modelName',
        'modelNumber',
        'modelDescription',
        'UDN'
    ]);

    const desc: DeviceDescription = {
        deviceType: fields.deviceType ?? '',
        friendlyName: fields.friendlyName ?? '',
        manufacturer: fields.manufacturer ?? '',
        manufacturerURL: fields.manufacturerURL ?? '',
        modelName: fields.modelName ?? '',
        modelNumber: fields.modelNumber ?? '',
        modelDescription: fields.modelDescription ?? '',
        UDN: fields.UDN ?? '',
        icons: [],
        services: {}
    };

    const iconNodes = doc.findall('./device/iconList/icon');
    desc.icons = iconNodes.map((icon) => {
        return extractFields<Icon>(icon, ['mimetype', 'width', 'height', 'depth', 'url']);
    });

    const serviceNodes = doc.findall('./device/serviceList/service');
    serviceNodes.forEach((service) => {
        const tmp = extractFields<Service>(service, [
            'serviceType',
            'serviceId',
            'SCPDURL',
            'controlURL',
            'eventSubURL'
        ]);
        desc.services[tmp.serviceId] = tmp;
    });

    const baseUrl = extractBaseUrl(url);

    desc.icons = desc.icons.map((icon) => ({
        ...icon,
        url: buildAbsoluteUrl(baseUrl, icon.url)
    }));

    Object.keys(desc.services).forEach((id) => {
        const service = desc.services[id];
        service.SCPDURL = buildAbsoluteUrl(baseUrl, service.SCPDURL);
        service.controlURL = buildAbsoluteUrl(baseUrl, service.controlURL);
        service.eventSubURL = buildAbsoluteUrl(baseUrl, service.eventSubURL);
    });

    return desc;
};

export const parseServiceDescription = (xml: string): ServiceDescription => {
    const doc = parseXml(xml);
    const desc: ServiceDescription = {
        actions: {},
        stateVariables: {}
    };

    const actionNodes = doc.findall('./actionList/action');
    actionNodes.forEach((action) => {
        const name = action.findtext('./name') ?? '';
        const inputs: ActionArgument[] = [];
        const outputs: ActionArgument[] = [];

        const nodes = action.findall('./argumentList/argument');
        nodes.forEach((argument) => {
            const arg = extractFields<ActionArgument>(argument, ['name', 'direction', 'relatedStateVariable']);
            if (arg.direction === 'in') {
                inputs.push(arg);
            } else {
                outputs.push(arg);
            }
        });

        desc.actions[name] = { inputs, outputs };
    });

    const nodes = doc.findall('./serviceStateTable/stateVariable');
    nodes.forEach((stateVariable) => {
        const name = stateVariable.findtext('./name') ?? '';
        const allowedValues = stateVariable.findall('./allowedValueList/allowedValue').map((allowedValue) => {
            return allowedValue.text;
        });

        desc.stateVariables[name] = {
            dataType: stateVariable.findtext('./dataType') ?? '',
            sendEvents: stateVariable.get('sendEvents') ?? '',
            allowedValues,
            defaultValue: stateVariable.findtext('./defaultValue') ?? undefined
        };
    });

    return desc;
};
