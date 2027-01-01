import { afterEach, describe, expect, it } from 'vitest';
import { AVTransportError } from '../src/errors';
import { UpnpMediaRendererClient } from '../src/mediarendererClient';
import {
    LAST_CHANGE_NOTIFY_XML,
    LAST_CHANGE_RECORDING_XML,
    SOAP_FAULT_UNKNOWN_CODE_XML,
    SOAP_FAULT_XML,
    soapSuccess
} from './fixtures';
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
                additionalInfo: 'DLNA.ORG_PN=FLAC:DLNA.ORG_OP=01',
                dlna: { pn: 'FLAC', op: '01' }
            },
            {
                protocol: 'http-get',
                network: '*',
                contentFormat: 'audio/mpeg',
                additionalInfo: 'DLNA.ORG_PN=MP3',
                dlna: { pn: 'MP3' }
            }
        ]);
    });

    it('tracks AVTransport and RenderingControl IDs from PrepareForConnection', async () => {
        device = await startMockDevice({
            soapHandler: (action) => {
                if (action === 'PrepareForConnection') {
                    return {
                        statusCode: 200,
                        xml: soapSuccess(action, { ConnectionID: '9', AVTransportID: '2', RcsID: '3' })
                    };
                }
                return undefined;
            }
        });
        client = new UpnpMediaRendererClient(device.descriptionUrl);

        await client.load('http://127.0.0.1/music.flac', { contentType: 'audio/flac' });
        expect(client.instanceId).toBe(2);
        expect(client.rcsId).toBe(3);
        expect(client.connectionId).toBe(9);

        await client.setVolume(8);
        await client.setMute(true);
        expect(device.soapCalls.find((call) => call.action === 'SetVolume')?.instanceId).toBe('3');
        expect(device.soapCalls.find((call) => call.action === 'SetMute')?.instanceId).toBe('3');

        await client.stop();
        expect(device.soapCalls.map((call) => call.action)).toContain('ConnectionComplete');
        expect(client.connectionId).toBeNull();
    });

    it('refuses load when protocolInfo does not match Sink unless skipped', async () => {
        device = await startMockDevice();
        client = new UpnpMediaRendererClient(device.descriptionUrl);

        await expect(client.load('http://127.0.0.1/movie.mp4', { contentType: 'video/mp4' })).rejects.toMatchObject({
            code: 'EPROTOCOL'
        });
        await expect(
            client.load('http://127.0.0.1/movie.mp4', { contentType: 'video/mp4', skipProtocolMatch: true })
        ).resolves.toBeTruthy();
    });

    it('exposes remaining AVTransport, RenderingControl and ConnectionManager helpers', async () => {
        device = await startMockDevice();
        client = new UpnpMediaRendererClient(device.descriptionUrl);

        await expect(client.getDeviceCapabilities()).resolves.toMatchObject({ PlayMedia: 'NETWORK' });
        await expect(client.getTransportSettings()).resolves.toMatchObject({ PlayMode: 'NORMAL' });
        await expect(client.getCurrentTransportActions()).resolves.toEqual([
            'Play',
            'Pause',
            'Stop',
            'Seek',
            'Next',
            'Previous'
        ]);
        await client.setPlayMode('REPEAT_ALL');
        await client.play(1);
        await client.seek(2, 'TRACK_NR');
        await expect(client.getMute()).resolves.toBe(false);
        await expect(client.getVolumeDB()).resolves.toBe(-1000);
        await expect(client.getVolumeDBRange()).resolves.toEqual({ min: -15360, max: 0 });
        await expect(client.getLoudness()).resolves.toBe(false);
        await expect(client.listPresets()).resolves.toEqual(['FactoryDefaults']);
        await client.selectPreset('FactoryDefaults');
        await expect(client.getCurrentConnectionIDs()).resolves.toEqual(['0']);
        await expect(client.getCurrentConnectionInfo(0)).resolves.toMatchObject({ Direction: 'Input' });

        const seekCall = device.soapCalls.find((call) => call.action === 'Seek');
        expect(seekCall?.body).toContain('<Unit>TRACK_NR</Unit>');
        expect(seekCall?.body).toContain('<Target>2</Target>');
        expect(device.soapCalls.find((call) => call.action === 'SetPlayMode')?.body).toContain('REPEAT_ALL');
    });

    it('emits recording from LastChange', async () => {
        device = await startMockDevice();
        client = new UpnpMediaRendererClient(device.descriptionUrl);
        const events: string[] = [];
        client.on('recording', () => events.push('recording'));

        await new Promise<void>((resolve) => {
            const check = () => {
                if (client?.listening && (device?.subscriptions.length ?? 0) > 0) {
                    resolve();
                    return;
                }
                setTimeout(check, 10);
            };
            check();
        });

        const sid = device.subscriptions[0]?.sid ?? '';
        await device.notify(sid, LAST_CHANGE_NOTIFY_XML);
        await device.notify(sid, LAST_CHANGE_RECORDING_XML);
        expect(events).toEqual(['recording']);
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
