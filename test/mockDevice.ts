import http from 'http';
import { AddressInfo } from 'net';
import {
    AVTRANSPORT_SCPD,
    CONNECTION_SCPD,
    DEVICE_DESCRIPTION_XML,
    RENDERING_SCPD,
    SOAP_FAULT_MISSING_CODE_XML,
    SOAP_FAULT_UNKNOWN_CODE_XML,
    SOAP_FAULT_XML,
    soapSuccess
} from './fixtures';

export interface SoapCall {
    action: string;
    body: string;
    instanceId?: string;
}

export interface MockSubscription {
    callback: string;
    sid: string;
}

export interface MockDevice {
    origin: string;
    descriptionUrl: string;
    soapCalls: SoapCall[];
    subscriptions: MockSubscription[];
    close: () => Promise<void>;
    notify: (sid: string, body: string) => Promise<{ statusCode: number }>;
}

interface MockDeviceOptions {
    soapHandler?: (action: string, body: string) => { statusCode: number; xml: string } | undefined;
    subscribeStatus?: number;
    deviceStatus?: number;
}

const DEFAULT_SOAP: Record<string, Record<string, string>> = {
    GetPositionInfo: {
        Track: '1',
        RelTime: '00:01:23',
        AbsTime: 'NOT_IMPLEMENTED',
        RelCount: '5',
        TrackDuration: '00:03:20'
    },
    GetMediaInfo: {
        NrTracks: '1',
        MediaDuration: '00:03:20',
        CurrentURI: 'http://127.0.0.1/music.flac'
    },
    GetVolume: { CurrentVolume: '15' },
    GetProtocolInfo: {
        Source: '',
        Sink: 'http-get:*:audio/flac:DLNA.ORG_PN=FLAC:DLNA.ORG_OP=01,http-get:*:audio/mpeg:DLNA.ORG_PN=MP3'
    },
    GetTransportInfo: {
        CurrentTransportState: 'STOPPED',
        CurrentTransportStatus: 'OK',
        CurrentSpeed: '1'
    },
    GetDeviceCapabilities: {
        PlayMedia: 'NETWORK',
        RecMedia: 'NOT_IMPLEMENTED',
        RecQualityModes: 'NOT_IMPLEMENTED'
    },
    GetTransportSettings: { PlayMode: 'NORMAL', RecQualityMode: 'NOT_IMPLEMENTED' },
    GetCurrentTransportActions: { Actions: 'Play,Pause,Stop,Seek,Next,Previous' },
    GetMute: { CurrentMute: '0' },
    GetVolumeDB: { CurrentVolume: '-1000' },
    GetVolumeDBRange: { MinValue: '-15360', MaxValue: '0' },
    GetLoudness: { CurrentLoudness: '0' },
    ListPresets: { CurrentPresetNameList: 'FactoryDefaults' },
    PrepareForConnection: { ConnectionID: '1', AVTransportID: '0', RcsID: '0' },
    GetCurrentConnectionIDs: { ConnectionIDs: '0' },
    GetCurrentConnectionInfo: {
        RcsID: '0',
        AVTransportID: '0',
        ProtocolInfo: 'http-get:*:audio/mpeg:*',
        PeerConnectionManager: '',
        PeerConnectionID: '-1',
        Direction: 'Input',
        Status: 'OK'
    }
};

const collectBody = (req: http.IncomingMessage): Promise<string> =>
    new Promise((resolve, reject) => {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => resolve(Buffer.concat(chunks).toString()));
        req.on('error', reject);
    });

const instanceIdFromBody = (body: string): string | undefined => {
    const match = /<InstanceID>([^<]*)<\/InstanceID>/.exec(body);
    return match?.[1];
};

export const startMockDevice = (options: MockDeviceOptions = {}): Promise<MockDevice> => {
    const soapCalls: SoapCall[] = [];
    const subscriptions: MockSubscription[] = [];

    const scpdByPath: Record<string, string> = {
        '/AVTransport/scpd.xml': AVTRANSPORT_SCPD,
        '/RenderingControl/scpd.xml': RENDERING_SCPD,
        '/ConnectionManager/scpd.xml': CONNECTION_SCPD
    };

    const server = http.createServer((req, res) => {
        const url = req.url ?? '/';
        const method = req.method ?? 'GET';

        void (async () => {
            if (method === 'GET' && url === '/device.xml') {
                res.writeHead(options.deviceStatus ?? 200, { 'Content-Type': 'text/xml' });
                res.end(options.deviceStatus && options.deviceStatus >= 400 ? 'missing' : DEVICE_DESCRIPTION_XML);
                return;
            }

            if (method === 'GET' && scpdByPath[url]) {
                res.writeHead(200, { 'Content-Type': 'text/xml' });
                res.end(scpdByPath[url]);
                return;
            }

            if (method === 'SUBSCRIBE') {
                const callbackHeader = req.headers.callback;
                const callback = Array.isArray(callbackHeader) ? callbackHeader[0] : callbackHeader;
                const sid = `uuid:test-sid-${subscriptions.length + 1}`;
                if (callback) {
                    subscriptions.push({ callback, sid });
                }
                res.writeHead(options.subscribeStatus ?? 200, {
                    SID: sid,
                    TIMEOUT: 'Second-300'
                });
                res.end();
                return;
            }

            if (method === 'UNSUBSCRIBE') {
                res.writeHead(200);
                res.end();
                return;
            }

            if (method === 'POST') {
                const body = await collectBody(req);
                const soapActionHeader = req.headers.soapaction;
                const soapAction = Array.isArray(soapActionHeader) ? soapActionHeader[0] : soapActionHeader;
                const action = (soapAction ?? '').replace(/"/g, '').split('#').pop() ?? '';
                soapCalls.push({ action, body, instanceId: instanceIdFromBody(body) });

                const custom = options.soapHandler?.(action, body);
                if (custom) {
                    res.writeHead(custom.statusCode, { 'Content-Type': 'text/xml' });
                    res.end(custom.xml);
                    return;
                }

                res.writeHead(200, { 'Content-Type': 'text/xml' });
                res.end(soapSuccess(action, DEFAULT_SOAP[action] ?? {}));
                return;
            }

            res.writeHead(404);
            res.end();
        })().catch((error: unknown) => {
            res.writeHead(500);
            res.end(String(error));
        });
    });

    return new Promise((resolve, reject) => {
        server.listen(0, '127.0.0.1', () => {
            const address = server.address() as AddressInfo;
            const origin = `http://127.0.0.1:${address.port}`;

            const notify = (sid: string, body: string): Promise<{ statusCode: number }> => {
                const subscription = subscriptions.find((item) => item.sid === sid);
                if (!subscription) {
                    return Promise.reject(new Error(`Unknown SID ${sid}`));
                }
                const callback = subscription.callback.replace(/^</, '').replace(/>$/, '');
                const url = new URL(callback);

                return new Promise((notifyResolve, notifyReject) => {
                    const req = http.request(
                        {
                            hostname: url.hostname,
                            port: url.port,
                            path: url.pathname,
                            method: 'NOTIFY',
                            headers: {
                                SID: sid,
                                SEQ: '0',
                                'CONTENT-TYPE': 'text/xml',
                                'CONTENT-LENGTH': Buffer.byteLength(body)
                            }
                        },
                        (res) => {
                            res.resume();
                            res.on('end', () => notifyResolve({ statusCode: res.statusCode ?? 0 }));
                        }
                    );
                    req.on('error', notifyReject);
                    req.end(body);
                });
            };

            resolve({
                origin,
                descriptionUrl: `${origin}/device.xml`,
                soapCalls,
                subscriptions,
                notify,
                close: () =>
                    new Promise((closeResolve, closeReject) => {
                        server.close((error) => {
                            if (error) {
                                closeReject(error);
                                return;
                            }
                            closeResolve();
                        });
                    })
            });
        });
        server.on('error', reject);
    });
};

export const faultingSoapHandler = (action: string) => {
    if (action === 'Play') {
        return { statusCode: 500, xml: SOAP_FAULT_XML };
    }
    if (action === 'Pause') {
        return { statusCode: 500, xml: SOAP_FAULT_MISSING_CODE_XML };
    }
    if (action === 'Stop') {
        return { statusCode: 500, xml: SOAP_FAULT_UNKNOWN_CODE_XML };
    }
    return undefined;
};
