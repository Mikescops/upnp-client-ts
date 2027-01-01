import { describe, expect, it } from 'vitest';
import { parseDeviceDescription, parseEvents, parseServiceDescription, parseTimeout } from '../src/utils/parsers';
import {
    AVTRANSPORT_SCPD,
    DEVICE_DESCRIPTION_DLNA_XML,
    DEVICE_DESCRIPTION_XML,
    LAST_CHANGE_NOTIFY_XML,
    PROPERTYSET_NOTIFY_XML
} from './fixtures';

describe('parsers', () => {
    it('parses a device description and absolutizes URLs', () => {
        const desc = parseDeviceDescription(DEVICE_DESCRIPTION_XML, 'http://192.168.1.50:4873/foo.xml');
        expect(desc.friendlyName).toBe('Test Renderer');
        expect(desc.services['urn:upnp-org:serviceId:AVTransport']?.serviceId).toBe(
            'urn:upnp-org:serviceId:AVTransport'
        );
        expect(desc.services['urn:upnp-org:serviceId:AVTransport']?.SCPDURL).toBe(
            'http://192.168.1.50:4873/AVTransport/scpd.xml'
        );
        expect(desc.icons[0]?.url).toBe('http://192.168.1.50:4873/icon.png');
        expect(desc.dlnaDocs).toEqual([]);
        expect(desc.isDlnaDmr).toBe(false);
    });

    it('parses URLBase, DLNA docs/caps, and one level of embedded devices', () => {
        const desc = parseDeviceDescription(DEVICE_DESCRIPTION_DLNA_XML, 'http://192.168.1.80:1400/xml/device.xml');
        expect(desc.URLBase).toBe('http://192.168.1.80:1400/');
        expect(desc.friendlyName).toBe('DLNA TV');
        expect(desc.dlnaDocs).toEqual(['DMR-1.50']);
        expect(desc.dlnaCaps).toEqual(['av-upload', 'image-upload', 'audio-upload']);
        expect(desc.isDlnaDmr).toBe(true);
        expect(desc.services['urn:upnp-org:serviceId:AVTransport']?.controlURL).toBe(
            'http://192.168.1.80:1400/AVTransport/control'
        );
        expect(desc.services['urn:upnp-org:serviceId:RenderingControl']?.SCPDURL).toBe(
            'http://192.168.1.80:1400/RenderingControl/scpd.xml'
        );
    });

    it('parses a service description including allowed values', () => {
        const desc = parseServiceDescription(AVTRANSPORT_SCPD);
        expect(desc.actions.GetPositionInfo.outputs.map((arg) => arg.name)).toContain('RelTime');
        expect(desc.stateVariables.A_ARG_TYPE_InstanceID.dataType).toBe('ui4');
        expect(desc.stateVariables.A_ARG_TYPE_InstanceID.allowedValues).toEqual(['0']);
        expect(desc.stateVariables.A_ARG_TYPE_InstanceID.defaultValue).toBe('0');
    });

    it('parses LastChange events', () => {
        const events = parseEvents(Buffer.from(LAST_CHANGE_NOTIFY_XML));
        expect(events).toEqual([
            {
                InstanceID: 0,
                TransportState: 'PLAYING',
                TransportPlaySpeed: '1'
            }
        ]);
    });

    it('parses propertyset events', () => {
        const events = parseEvents(Buffer.from(PROPERTYSET_NOTIFY_XML));
        expect(events).toEqual([{ SystemUpdateID: '12' }]);
    });

    it('parses subscription timeouts and falls back for invalid values', () => {
        expect(parseTimeout('Second-180')).toBe(180);
        expect(parseTimeout('infinite')).toBe(300);
        expect(parseTimeout(undefined)).toBe(300);
        expect(parseTimeout('Second-abc')).toBe(300);
    });
});
