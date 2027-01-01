import { UpnpDeviceClient } from './deviceClient';
import { AVTransportError, UpnpError } from './errors';
import { MediaEvents, MediaRendererOptions, Protocol, UpnpClientResponse, UpnpEvent } from './types';
import { buildMetadata } from './utils/builders';
import { parseTime, formatTime } from './utils/time';

const MEDIA_EVENTS: MediaEvents[] = ['status', 'loading', 'playing', 'paused', 'stopped', 'nomedia', 'speedChanged'];
const RENDERING_CONTROL_INSTANCE_ID = 0;

export class UpnpMediaRendererClient extends UpnpDeviceClient {
    instanceId: number;

    constructor(url: string) {
        super(url);
        this.instanceId = 0;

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

        return sink
            .split(',')
            .filter(Boolean)
            .map((line) => {
                const [protocol = '', network = '', contentFormat = '', ...rest] = line.split(':');
                return {
                    protocol,
                    network,
                    contentFormat,
                    additionalInfo: rest.join(':')
                };
            });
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

    load = async (url: string, options: MediaRendererOptions = {}): Promise<UpnpClientResponse> => {
        const metadata = buildMetadata(url, options.metadata, options);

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
                    this.instanceId = Number(connection['AVTransportID']);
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

    play = (): Promise<UpnpClientResponse> => {
        const params = { InstanceID: this.instanceId, Speed: 1 };
        return this.callAVTransport('Play', params);
    };

    pause = async () => {
        const params = { InstanceID: this.instanceId };
        await this.callAVTransport('Pause', params);
    };

    stop = async () => {
        const params = { InstanceID: this.instanceId };
        await this.callAVTransport('Stop', params);
    };

    next = async () => {
        const params = { InstanceID: this.instanceId };
        await this.callAVTransport('Next', params);
    };

    previous = async () => {
        const params = { InstanceID: this.instanceId };
        await this.callAVTransport('Previous', params);
    };

    seek = (seconds: number): Promise<UpnpClientResponse> => {
        const params = {
            InstanceID: this.instanceId,
            Unit: 'REL_TIME',
            Target: formatTime(seconds)
        };
        return this.callAVTransport('Seek', params);
    };

    getVolume = async (): Promise<number> => {
        const response = await this.callAction('RenderingControl', 'GetVolume', {
            InstanceID: RENDERING_CONTROL_INSTANCE_ID,
            Channel: 'Master'
        });
        return parseInt(response.CurrentVolume, 10);
    };

    setVolume = async (volume: number): Promise<void> => {
        const params = {
            InstanceID: RENDERING_CONTROL_INSTANCE_ID,
            Channel: 'Master',
            DesiredVolume: volume
        };
        await this.callAction('RenderingControl', 'SetVolume', params);
    };

    getTransportInfo = (): Promise<UpnpClientResponse> => {
        return this.callAVTransport('GetTransportInfo', { InstanceID: this.instanceId });
    };
}
