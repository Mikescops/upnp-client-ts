import { UpnpDeviceClient } from './deviceClient';
import { AVTransportError, UpnpError } from './errors';
import {
    MediaEvents,
    MediaRendererOptions,
    PlayMode,
    Protocol,
    SeekUnit,
    UpnpClientResponse,
    UpnpEvent,
    VolumeDbRange
} from './types';
import { buildMetadata } from './utils/builders';
import { debug } from './utils/debug';
import { matchesSink, parseProtocolInfo } from './utils/dlna';
import { parseTime, formatTime } from './utils/time';

const MEDIA_EVENTS: MediaEvents[] = [
    'status',
    'loading',
    'playing',
    'paused',
    'stopped',
    'nomedia',
    'speedChanged',
    'recording',
    'pausedRecording'
];

const parseId = (value: string | undefined, fallback: number): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const splitList = (value: string | undefined): string[] =>
    (value ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

export class UpnpMediaRendererClient extends UpnpDeviceClient {
    instanceId: number;
    rcsId: number;
    connectionId: number | null;

    constructor(url: string) {
        super(url);
        this.instanceId = 0;
        this.rcsId = 0;
        this.connectionId = null;

        let refs = 0;
        let receivedState = false;

        this.addListener('newListener', (eventName: MediaEvents) => {
            if (MEDIA_EVENTS.indexOf(eventName) === -1) {
                return;
            }
            if (refs === 0) {
                receivedState = false;
                void this.subscribe('AVTransport', onstatus);
            }
            refs++;
        });

        this.addListener('removeListener', (eventName: MediaEvents) => {
            if (MEDIA_EVENTS.indexOf(eventName) === -1) {
                return;
            }
            if (refs > 0) {
                refs--;
            }
            if (refs === 0) {
                void this.unsubscribe('AVTransport', onstatus);
            }
        });

        const onstatus = (event: UpnpEvent) => {
            this.emit('status', event);

            if (!receivedState) {
                receivedState = true;
                return;
            }

            if (Object.prototype.hasOwnProperty.call(event, 'TransportState')) {
                switch (event.TransportState) {
                    case 'TRANSITIONING':
                        this.emit('loading');
                        break;
                    case 'PLAYING':
                        this.emit('playing');
                        break;
                    case 'PAUSED_PLAYBACK':
                        this.emit('paused');
                        break;
                    case 'STOPPED':
                        this.emit('stopped');
                        break;
                    case 'NO_MEDIA_PRESENT':
                        this.emit('nomedia');
                        break;
                    case 'RECORDING':
                        this.emit('recording');
                        break;
                    case 'PAUSED_RECORDING':
                        this.emit('pausedRecording');
                        break;
                }
            }

            if (Object.prototype.hasOwnProperty.call(event, 'TransportPlaySpeed')) {
                this.emit('speedChanged', Number(event.TransportPlaySpeed));
            }
        };
    }

    callAVTransport = (actionName: string, params: Record<string, string | number>) =>
        this.callAction('AVTransport', actionName, params).catch((error: unknown) => {
            if (error instanceof UpnpError && error.extra.errorCode !== undefined) {
                throw new AVTransportError(error.extra.errorCode);
            }
            throw error;
        });

    getSupportedProtocols = async (): Promise<Protocol[]> => {
        const response = await this.callAction('ConnectionManager', 'GetProtocolInfo', {});
        const sink = response.Sink ?? '';
        if (!sink) {
            return [];
        }

        return sink.split(',').filter(Boolean).map(parseProtocolInfo);
    };

    getPosition = async (): Promise<number> => {
        const response = await this.callAVTransport('GetPositionInfo', {
            InstanceID: this.instanceId
        });

        return parseTime(response.RelTime);
    };

    getPositionInfo = (): Promise<UpnpClientResponse> => {
        return this.callAVTransport('GetPositionInfo', { InstanceID: this.instanceId });
    };

    getDuration = async (): Promise<number> => {
        const response = await this.callAVTransport('GetMediaInfo', { InstanceID: this.instanceId });

        return parseTime(response.MediaDuration);
    };

    getMediaInfo = (): Promise<UpnpClientResponse> => {
        return this.callAVTransport('GetMediaInfo', { InstanceID: this.instanceId });
    };

    getDeviceCapabilities = (): Promise<UpnpClientResponse> => {
        return this.callAVTransport('GetDeviceCapabilities', { InstanceID: this.instanceId });
    };

    getTransportSettings = (): Promise<UpnpClientResponse> => {
        return this.callAVTransport('GetTransportSettings', { InstanceID: this.instanceId });
    };

    getCurrentTransportActions = async (): Promise<string[]> => {
        const response = await this.callAVTransport('GetCurrentTransportActions', {
            InstanceID: this.instanceId
        });
        return splitList(response.Actions);
    };

    setPlayMode = (playMode: PlayMode): Promise<UpnpClientResponse> => {
        return this.callAVTransport('SetPlayMode', {
            InstanceID: this.instanceId,
            NewPlayMode: playMode
        });
    };

    load = async (url: string, options: MediaRendererOptions = {}): Promise<UpnpClientResponse> => {
        const metadata = buildMetadata(url, options.metadata, options);

        if (!options.skipProtocolMatch) {
            try {
                const protocols = await this.getSupportedProtocols();
                const protocolInfo = metadata.metadata.protocolInfo ?? '';
                if (protocols.length > 0 && protocolInfo && !matchesSink(protocolInfo, protocols)) {
                    throw new UpnpError('EPROTOCOL', `Renderer Sink does not match protocolInfo ${protocolInfo}`);
                }
            } catch (error) {
                if (error instanceof UpnpError && error.code === 'ENOACTION') {
                    // Sink unknown; DMC matching is skipped
                } else {
                    throw error;
                }
            }
        }

        await this.completePreparedConnection();

        const paramsPrepareForConnection = {
            RemoteProtocolInfo: metadata.metadata.protocolInfo ?? '',
            PeerConnectionManager: null,
            PeerConnectionID: -1,
            Direction: 'Input'
        };

        await this.callAction('ConnectionManager', 'PrepareForConnection', paramsPrepareForConnection)
            .catch((error: unknown) => {
                if (error instanceof UpnpError && error.code !== 'ENOACTION') {
                    throw error;
                }
            })
            .then((connection) => {
                if (connection) {
                    this.instanceId = parseId(connection.AVTransportID, 0);
                    this.rcsId = parseId(connection.RcsID, 0);
                    this.connectionId =
                        connection.ConnectionID !== undefined && connection.ConnectionID !== ''
                            ? parseId(connection.ConnectionID, 0)
                            : null;
                }
            });

        const paramsSetAVTransportURI = {
            InstanceID: this.instanceId,
            CurrentURI: url,
            CurrentURIMetaData: metadata.xml
        };

        const response = await this.callAVTransport('SetAVTransportURI', paramsSetAVTransportURI);

        if (options.autoplay) {
            return this.play();
        }

        return response;
    };

    loadNext = (url: string, options: MediaRendererOptions = {}): Promise<UpnpClientResponse> => {
        const params = {
            InstanceID: this.instanceId,
            NextURI: url,
            NextURIMetaData: buildMetadata(url, options.metadata, options).xml
        };

        return this.callAVTransport('SetNextAVTransportURI', params);
    };

    play = (speed: number | string = 1): Promise<UpnpClientResponse> => {
        const params = { InstanceID: this.instanceId, Speed: speed };
        return this.callAVTransport('Play', params);
    };

    pause = async () => {
        const params = { InstanceID: this.instanceId };
        await this.callAVTransport('Pause', params);
    };

    stop = async () => {
        const params = { InstanceID: this.instanceId };
        await this.callAVTransport('Stop', params);
        await this.completePreparedConnection();
    };

    next = async () => {
        const params = { InstanceID: this.instanceId };
        await this.callAVTransport('Next', params);
    };

    previous = async () => {
        const params = { InstanceID: this.instanceId };
        await this.callAVTransport('Previous', params);
    };

    seek = (target: number | string, unit: SeekUnit = 'REL_TIME'): Promise<UpnpClientResponse> => {
        const formatted =
            typeof target === 'number' && (unit === 'REL_TIME' || unit === 'ABS_TIME')
                ? formatTime(target)
                : String(target);
        const params = {
            InstanceID: this.instanceId,
            Unit: unit,
            Target: formatted
        };
        return this.callAVTransport('Seek', params);
    };

    getVolume = async (channel = 'Master'): Promise<number> => {
        const response = await this.callAction('RenderingControl', 'GetVolume', {
            InstanceID: this.rcsId,
            Channel: channel
        });
        return parseInt(response.CurrentVolume, 10);
    };

    setVolume = async (volume: number, channel = 'Master'): Promise<void> => {
        const params = {
            InstanceID: this.rcsId,
            Channel: channel,
            DesiredVolume: volume
        };
        await this.callAction('RenderingControl', 'SetVolume', params);
    };

    getMute = async (channel = 'Master'): Promise<boolean> => {
        const response = await this.callAction('RenderingControl', 'GetMute', {
            InstanceID: this.rcsId,
            Channel: channel
        });
        return response.CurrentMute === '1' || response.CurrentMute?.toLowerCase() === 'true';
    };

    setMute = async (mute: boolean, channel = 'Master'): Promise<void> => {
        await this.callAction('RenderingControl', 'SetMute', {
            InstanceID: this.rcsId,
            Channel: channel,
            DesiredMute: mute ? 1 : 0
        });
    };

    getVolumeDB = async (channel = 'Master'): Promise<number> => {
        const response = await this.callAction('RenderingControl', 'GetVolumeDB', {
            InstanceID: this.rcsId,
            Channel: channel
        });
        return parseInt(response.CurrentVolume, 10);
    };

    setVolumeDB = async (volume: number, channel = 'Master'): Promise<void> => {
        await this.callAction('RenderingControl', 'SetVolumeDB', {
            InstanceID: this.rcsId,
            Channel: channel,
            DesiredVolume: volume
        });
    };

    getVolumeDBRange = async (channel = 'Master'): Promise<VolumeDbRange> => {
        const response = await this.callAction('RenderingControl', 'GetVolumeDBRange', {
            InstanceID: this.rcsId,
            Channel: channel
        });
        return {
            min: parseInt(response.MinValue, 10),
            max: parseInt(response.MaxValue, 10)
        };
    };

    getLoudness = async (channel = 'Master'): Promise<boolean> => {
        const response = await this.callAction('RenderingControl', 'GetLoudness', {
            InstanceID: this.rcsId,
            Channel: channel
        });
        return response.CurrentLoudness === '1' || response.CurrentLoudness?.toLowerCase() === 'true';
    };

    setLoudness = async (loudness: boolean, channel = 'Master'): Promise<void> => {
        await this.callAction('RenderingControl', 'SetLoudness', {
            InstanceID: this.rcsId,
            Channel: channel,
            DesiredLoudness: loudness ? 1 : 0
        });
    };

    listPresets = async (): Promise<string[]> => {
        const response = await this.callAction('RenderingControl', 'ListPresets', {
            InstanceID: this.rcsId
        });
        return splitList(response.CurrentPresetNameList);
    };

    selectPreset = async (presetName: string): Promise<void> => {
        await this.callAction('RenderingControl', 'SelectPreset', {
            InstanceID: this.rcsId,
            PresetName: presetName
        });
    };

    getCurrentConnectionIDs = async (): Promise<string[]> => {
        const response = await this.callAction('ConnectionManager', 'GetCurrentConnectionIDs', {});
        return splitList(response.ConnectionIDs);
    };

    getCurrentConnectionInfo = (connectionId: number): Promise<UpnpClientResponse> => {
        return this.callAction('ConnectionManager', 'GetCurrentConnectionInfo', {
            ConnectionID: connectionId
        });
    };

    connectionComplete = (connectionId?: number): Promise<UpnpClientResponse> => {
        return this.callAction('ConnectionManager', 'ConnectionComplete', {
            ConnectionID: connectionId ?? this.connectionId ?? 0
        });
    };

    getTransportInfo = (): Promise<UpnpClientResponse> => {
        return this.callAVTransport('GetTransportInfo', { InstanceID: this.instanceId });
    };

    private completePreparedConnection = async () => {
        if (this.connectionId === null) {
            return;
        }
        const connectionId = this.connectionId;
        this.connectionId = null;
        try {
            await this.callAction('ConnectionManager', 'ConnectionComplete', { ConnectionID: connectionId });
        } catch (error) {
            if (!(error instanceof UpnpError && error.code === 'ENOACTION')) {
                debug('ConnectionComplete failed', error);
            }
        }
    };
}
