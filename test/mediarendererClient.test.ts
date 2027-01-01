import { afterEach, describe, expect, it } from 'vitest';
import { AVTransportError } from '../src/errors';
import { UpnpMediaRendererClient } from '../src/mediarendererClient';
import { SOAP_FAULT_UNKNOWN_CODE_XML, SOAP_FAULT_XML } from './fixtures';
import { MockDevice, startMockDevice } from './mockDevice';

describe('UpnpMediaRendererClient', () => {
    let device: MockDevice | undefined;
    let client: UpnpMediaRendererClient | undefined;

    afterEach(async () => {
        if (client) {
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

    it('loads media then queues the next track without event listeners', async () => {
        device = await startMockDevice();
        client = new UpnpMediaRendererClient(device.descriptionUrl);

        await client.load('http://127.0.0.1/track-1.flac', {
            contentType: 'audio/flac',
            metadata: { title: 'One', type: 'audio' }
        });
        await client.loadNext('http://127.0.0.1/track-2.flac', {
            metadata: { title: 'Two', type: 'audio' }
        });

        const actions = device.soapCalls.map((call) => call.action);
        expect(actions).toContain('SetAVTransportURI');
        expect(actions).toContain('SetNextAVTransportURI');
        expect(client.listening).toBe(false);
    });

    it('reads position from RelTime rather than RelCount', async () => {
        device = await startMockDevice();
        client = new UpnpMediaRendererClient(device.descriptionUrl);

        await expect(client.getPosition()).resolves.toBe(83);
    });

    it('loads without metadata and keeps RenderingControl InstanceID at 0', async () => {
        device = await startMockDevice();
        client = new UpnpMediaRendererClient(device.descriptionUrl);
        client.instanceId = 7;

        await client.load('http://127.0.0.1/music.flac');
        await client.setVolume(12);
        const volume = await client.getVolume();

        expect(volume).toBe(15);
        const volumeCall = device.soapCalls.find((call) => call.action === 'GetVolume');
        expect(volumeCall?.instanceId).toBe('0');
        expect(device.soapCalls.find((call) => call.action === 'SetAVTransportURI')?.body).toContain(
            'http://127.0.0.1/music.flac'
        );
    });

    it('parses protocol info without splitting DLNA additional data', async () => {
        device = await startMockDevice();
        client = new UpnpMediaRendererClient(device.descriptionUrl);

        await expect(client.getSupportedProtocols()).resolves.toEqual([
            {
                protocol: 'http-get',
                network: '*',
                contentFormat: 'audio/flac',
                additionalInfo: 'DLNA.ORG_PN=FLAC:DLNA.ORG_OP=01'
            },
            {
                protocol: 'http-get',
                network: '*',
                contentFormat: 'audio/mpeg',
                additionalInfo: 'DLNA.ORG_PN=MP3'
            }
        ]);
    });

    it('maps SOAP AVTransport faults and survives unknown codes', async () => {
        device = await startMockDevice({
            soapHandler: (action) => {
                if (action === 'Play') {
                    return { statusCode: 500, xml: SOAP_FAULT_XML };
                }
                if (action === 'Stop') {
                    return { statusCode: 500, xml: SOAP_FAULT_UNKNOWN_CODE_XML };
                }
                return undefined;
            }
        });
        client = new UpnpMediaRendererClient(device.descriptionUrl);

        await expect(client.play()).rejects.toBeInstanceOf(AVTransportError);
        await expect(client.play()).rejects.toMatchObject({ errorCode: 701 });
        await expect(client.stop()).rejects.toMatchObject({ errorCode: 999 });
        await expect(client.callAVTransport('DoesNotExist', { InstanceID: 0 })).rejects.toMatchObject({
            code: 'ENOACTION'
        });
    });
});
