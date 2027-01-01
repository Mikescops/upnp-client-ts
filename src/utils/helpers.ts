import { XmlNode } from './xml';

export const extractFields = <T>(node: XmlNode | null, fields: string[]): T => {
    const data: Record<string, string> = {};
    if (!node) {
        return data as T;
    }
    fields.forEach((field) => {
        const value = node.findtext('./' + field);
        if (value !== null && value !== undefined) {
            data[field] = value;
        }
    });
    return data as T;
};

export const extractBaseUrl = (url: string) => {
    return new URL(url).href;
};

export const buildAbsoluteUrl = (baseUrl: string, url: string) => {
    return new URL(url, baseUrl).toString();
};

export const resolveService = (serviceId: string) => {
    return serviceId.indexOf(':') === -1 ? 'urn:upnp-org:serviceId:' + serviceId : serviceId;
};
