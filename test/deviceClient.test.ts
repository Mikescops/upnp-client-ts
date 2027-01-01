import { afterEach, describe, expect, it } from 'vitest';
import { UpnpDeviceClient } from '../src/deviceClient';
import { UpnpError } from '../src/errors';
import { LAST_CHANGE_NOTIFY_XML } from './fixtures';
import { MockDevice, startMockDevice } from './mockDevice';

describe('UpnpDeviceClient', () => {
    let device: MockDevice | undefined;
    let client: UpnpDeviceClient | undefined;

    afterEach(async () => {
        if (client) {
            client.removeAllListeners();
            for (const subscription of Object.values(client.subscriptions)) {
                clearTimeout(subscription.timer);
            }
            client.subscriptions = {};
            if (client.server) {
                await new Promise<void>((resolve) => {
                    client?.server?.close(() => resolve());
                });
            }
            client = undefined;
        }
        if (device) {
            await device.close();
            device = undefined;
        }
    });

    it('parses SOAP success and missing fault fields', async () => {
        device = await startMockDevice({
            soapHandler: (action) => {
                if (action === 'Pause') {
                    return {
                        statusCode: 500,
                        xml: `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><s:Fault><detail><UPnPError xmlns="urn:schemas-upnp-org:control-1-0"></UPnPError></detail></s:Fault></s:Body></s:Envelope>`
                    };
                }
                return undefined;
            }
        });
        client = new UpnpDeviceClient(device.descriptionUrl);

        const position = await client.callAction('AVTransport', 'GetPositionInfo', { InstanceID: 0 });
        expect(position.RelTime).toBe('00:01:23');

        await expect(client.callAction('AVTransport', 'Pause', { InstanceID: 0 })).rejects.toMatchObject({
            code: 'EUPNP',
            extra: { errorCode: 0, httpCode: 500 }
        });
    });

    it('throws ENOACTION without crashing when extra is missing', async () => {
        device = await startMockDevice();
        client = new UpnpDeviceClient(device.descriptionUrl);

        await expect(client.callAction('AVTransport', 'DoesNotExist', {})).rejects.toBeInstanceOf(UpnpError);
        await expect(client.callAction('AVTransport', 'DoesNotExist', {})).rejects.toMatchObject({
            code: 'ENOACTION'
        });
    });

    it('rejects description fetches with a non-success status', async () => {
        device = await startMockDevice({ deviceStatus: 404 });
        client = new UpnpDeviceClient(device.descriptionUrl);

        await expect(client.getDeviceDescription()).rejects.toThrow(/HTTP 404/);
    });

    it('replies 200 to GENA NOTIFY and can restart the event server', async () => {
        device = await startMockDevice();
        client = new UpnpDeviceClient(device.descriptionUrl);
        const events: unknown[] = [];
        const listener = (event: unknown) => events.push(event);

        await client.subscribe('AVTransport', listener);
        expect(client.listening).toBe(true);
        expect(device.subscriptions).toHaveLength(1);

        const first = await device.notify(device.subscriptions[0].sid, LAST_CHANGE_NOTIFY_XML);
        expect(first.statusCode).toBe(200);
        expect(events).toEqual([
            {
                InstanceID: 0,
                TransportState: 'PLAYING',
                TransportPlaySpeed: '1'
            }
        ]);

        await client.unsubscribe('AVTransport', listener);
        expect(client.server).toBeNull();
        expect(client.listening).toBe(false);

        await client.subscribe('AVTransport', listener);
        expect(client.listening).toBe(true);
        const second = await device.notify(device.subscriptions[1].sid, LAST_CHANGE_NOTIFY_XML);
        expect(second.statusCode).toBe(200);

        await client.unsubscribe('AVTransport', listener);
    });

    it('rethrows subscribe failures', async () => {
        device = await startMockDevice({ subscribeStatus: 500 });
        client = new UpnpDeviceClient(device.descriptionUrl);
        const errors: unknown[] = [];
        client.on('error', (error) => errors.push(error));

        await expect(client.subscribe('AVTransport', () => undefined)).rejects.toMatchObject({
            code: 'ESUB'
        });
        expect(errors).toHaveLength(1);
        expect(client.listening).toBe(false);
    });
});
