import { describe, expect, it } from 'vitest';
import { buildAbsoluteUrl, extractFields, resolveService } from '../src/utils/helpers';
import { parseXml } from '../src/utils/xml';

describe('helpers', () => {
    it('resolves short service names and leaves full IDs intact', () => {
        expect(resolveService('AVTransport')).toBe('urn:upnp-org:serviceId:AVTransport');
        expect(resolveService('urn:upnp-org:serviceId:AVTransport')).toBe('urn:upnp-org:serviceId:AVTransport');
    });

    it('builds absolute URLs from a description URL base', () => {
        expect(buildAbsoluteUrl('http://192.168.1.50:4873/foo.xml', '/bar')).toBe('http://192.168.1.50:4873/bar');
        expect(buildAbsoluteUrl('http://192.168.1.50:4873/foo.xml', 'bar')).toBe('http://192.168.1.50:4873/bar');
    });

    it('extracts fields and tolerates a missing node', () => {
        const doc = parseXml('<device><friendlyName>Speaker</friendlyName></device>');
        expect(extractFields(doc, ['friendlyName', 'UDN'])).toEqual({ friendlyName: 'Speaker' });
        expect(extractFields(null, ['friendlyName'])).toEqual({});
    });
});
