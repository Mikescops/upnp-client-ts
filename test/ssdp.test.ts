import { describe, expect, it } from 'vitest';
import {
    DLNA_MEDIA_RENDERER_ST,
    UPNP_MEDIA_RENDERER_ST,
    buildMSearch,
    ingestSsdpMessage,
    parseSsdpMessage
} from '../src/ssdp';
import { DiscoveredDevice } from '../src/types';

const RESPONSE = [
    'HTTP/1.1 200 OK',
    'CACHE-CONTROL: max-age=1800',
    'EXT:',
    'LOCATION: http://192.168.1.50:1400/xml/device_description.xml',
    'SERVER: Linux/1.0 UPnP/1.0 Test/1',
    `ST: ${UPNP_MEDIA_RENDERER_ST}`,
    `USN: uuid:speaker::${UPNP_MEDIA_RENDERER_ST}`,
    '',
    ''
].join('\r\n');

const ALIVE = [
    'NOTIFY * HTTP/1.1',
    'HOST: 239.255.255.250:1900',
    `NT: ${DLNA_MEDIA_RENDERER_ST}`,
    'NTS: ssdp:alive',
    'LOCATION: http://192.168.1.80:52323/dmr.xml',
    'SERVER: Linux/2.0 UPnP/1.0 TV/1.50',
    `USN: uuid:tv::${DLNA_MEDIA_RENDERER_ST}`,
    '',
    ''
].join('\r\n');

const BYEBYE = [
    'NOTIFY * HTTP/1.1',
    'HOST: 239.255.255.250:1900',
    `NT: ${DLNA_MEDIA_RENDERER_ST}`,
    'NTS: ssdp:byebye',
    `USN: uuid:tv::${DLNA_MEDIA_RENDERER_ST}`,
    '',
    ''
].join('\r\n');

describe('ssdp', () => {
    it('builds a DMC-compliant M-SEARCH', () => {
        const message = buildMSearch(UPNP_MEDIA_RENDERER_ST, 3, 'darwin UPnP/1.1 upnp-client-ts/1.3.0');
        expect(message).toContain('M-SEARCH * HTTP/1.1');
        expect(message).toContain('HOST: 239.255.255.250:1900');
        expect(message).toContain('MAN: "ssdp:discover"');
        expect(message).toContain('MX: 3');
        expect(message).toContain(`ST: ${UPNP_MEDIA_RENDERER_ST}`);
        expect(message).toContain('USER-AGENT: darwin UPnP/1.1 upnp-client-ts/1.3.0');
        expect(message.endsWith('\r\n\r\n')).toBe(true);
    });

    it('clamps MX to 1-5', () => {
        expect(buildMSearch(UPNP_MEDIA_RENDERER_ST, 0)).toContain('MX: 1');
        expect(buildMSearch(UPNP_MEDIA_RENDERER_ST, 9)).toContain('MX: 5');
    });

    it('parses M-SEARCH responses and NOTIFY packets', () => {
        const response = parseSsdpMessage(RESPONSE);
        expect(response).toMatchObject({
            kind: 'response',
            headers: {
                LOCATION: 'http://192.168.1.50:1400/xml/device_description.xml',
                ST: UPNP_MEDIA_RENDERER_ST,
                USN: `uuid:speaker::${UPNP_MEDIA_RENDERER_ST}`
            }
        });

        const alive = parseSsdpMessage(ALIVE);
        expect(alive?.kind).toBe('notify');
        expect(alive?.headers.NTS).toBe('ssdp:alive');
        expect(alive?.headers.NT).toBe(DLNA_MEDIA_RENDERER_ST);
    });

    it('collects MediaRenderer devices and drops ssdp:byebye', () => {
        const devices = new Map<string, DiscoveredDevice>();
        const targets = [UPNP_MEDIA_RENDERER_ST, DLNA_MEDIA_RENDERER_ST];

        ingestSsdpMessage(RESPONSE, devices, targets);
        ingestSsdpMessage(ALIVE, devices, targets);
        expect(devices.size).toBe(2);

        ingestSsdpMessage(BYEBYE, devices, targets);
        expect([...devices.values()].map((device) => device.location)).toEqual([
            'http://192.168.1.50:1400/xml/device_description.xml'
        ]);
    });
});
