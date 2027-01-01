import http from 'http';
import { EventEmitter } from 'events';
import os from 'os';
import * as address from './utils/ipaddress';
import pkg from '../package.json';
import { DeviceDescription, Listener, Service, ServiceDescription, Subscription, UpnpClientResponse } from './types';
import { doRequest, fetch, MAX_BODY_BYTES } from './utils/fetch';
import { parseDeviceDescription, parseEvents, parseServiceDescription, parseTimeout } from './utils/parsers';
import { resolveService } from './utils/helpers';
import { urlToHttpOptions } from 'url';
import { UpnpError } from './errors';
import { colorizeText, debug } from './utils/debug';
import { buildXml, parseXml } from './utils/xml';

const OS_VERSION = [os.platform(), os.release()].join('/');
const PACKAGE_VERSION = [pkg.name, pkg.version].join('/');

const SUBSCRIPTION_TIMEOUT = 300;

export class UpnpDeviceClient extends EventEmitter {
    url: string;
    deviceDescription: DeviceDescription | null;
    serviceDescriptions: Record<string, ServiceDescription>;
    server: http.Server | null;
    listening: boolean;
    subscriptions: Record<string, Subscription>;
    private eventingReady: Promise<void> | null;

    constructor(url: string) {
        super();

        this.url = url;
        this.deviceDescription = null;
        this.serviceDescriptions = {};
        this.listening = false;
        this.subscriptions = {};
        this.server = null;
        this.eventingReady = null;
    }

    getDeviceDescription = async (): Promise<DeviceDescription> => {
        if (this.deviceDescription) {
            return this.deviceDescription;
        }

        debug('Fetch device description');
        const response = await fetch(this.url);
        const desc = parseDeviceDescription(response.body.toString(), this.url);
        this.deviceDescription = desc;
        return desc;
    };

    getServiceDescription = async (serviceId: string): Promise<ServiceDescription> => {
        serviceId = resolveService(serviceId);

        const deviceDescription = await this.getDeviceDescription();

        const service = deviceDescription.services[serviceId];
        if (!service) {
            throw new UpnpError('ENOSERVICE', `Service ${serviceId} not provided by device`);
        }

        if (this.serviceDescriptions[serviceId]) {
            return this.serviceDescriptions[serviceId];
        }

        debug(`Fetch service description (${colorizeText(serviceId, 'FgMagenta')})`);
        const response = await fetch(service.SCPDURL);
        const desc = parseServiceDescription(response.body.toString());
        this.serviceDescriptions[serviceId] = desc;
        return desc;
    };

    callAction = async (
        serviceId: string,
        actionName: string,
        params: Record<string, string | number | null>
    ): Promise<UpnpClientResponse> => {
        serviceId = resolveService(serviceId);

        const serviceDescription = await this.getServiceDescription(serviceId);

        if (!serviceDescription.actions[actionName]) {
            throw new UpnpError('ENOACTION', `Action ${actionName} not implemented by service`);
        }

        const service = this.deviceDescription?.services[serviceId];
        if (!service) {
            throw new UpnpError('ENOSERVICE', `Service ${serviceId} not provided by device`);
        }

        const actionBody: Record<string, unknown> = {
            '@_xmlns:u': service.serviceType
        };
        Object.keys(params).forEach((paramName) => {
            const value = params[paramName];
            actionBody[paramName] = value === null || value === undefined ? '' : value.toString();
        });

        const xml = buildXml(
            's:Envelope',
            {
                '@_xmlns:s': 'http://schemas.xmlsoap.org/soap/envelope/',
                '@_s:encodingStyle': 'http://schemas.xmlsoap.org/soap/encoding/',
                's:Body': {
                    [`u:${actionName}`]: actionBody
                }
            },
            { declaration: true }
        );

        const options = urlToHttpOptions(new URL(service.controlURL));
        options.method = 'POST';
        options.headers = {
            'Content-Type': 'text/xml; charset="utf-8"',
            'Content-Length': Buffer.byteLength(xml, 'utf8'),
            Connection: 'close',
            SOAPACTION: '"' + service.serviceType + '#' + actionName + '"'
        };

        debug(`Call action ${actionName} on service ${colorizeText(serviceId, 'FgMagenta')} with params:\n`, params);

        const response = await doRequest({ requestOptions: options, bodyString: xml });
        const responseDoc = parseXml(response.body.toString());

        if (response.statusCode !== 200) {
            const errorCode = responseDoc.findtext('.//errorCode') ?? '0';
            const errorDescription = (responseDoc.findtext('.//errorDescription') ?? 'Unknown error').trim();

            throw new UpnpError('EUPNP', errorDescription, {
                errorCode: parseInt(errorCode, 10),
                httpCode: response.statusCode
            });
        }

        const actionDesc = serviceDescription.actions[actionName];
        const result: UpnpClientResponse = {};
        actionDesc.outputs.forEach((desc) => {
            result[desc.name] = responseDoc.findtext('.//' + desc.name) ?? '';
        });

        return result;
    };

    subscribe = async (serviceId: string, listener: Listener) => {
        serviceId = resolveService(serviceId);

        if (this.subscriptions[serviceId]) {
            this.subscriptions[serviceId].listeners.push(listener);
            return;
        }

        const deviceDescription = await this.getDeviceDescription();
        const service = deviceDescription.services[serviceId];

        if (!service) {
            throw new UpnpError('ENOSERVICE', `Service ${serviceId} not provided by device`);
        }

        await this.ensureEventingServer();

        const options = urlToHttpOptions(new URL(service.eventSubURL));
        const serverAddress = this.server?.address();
        if (!serverAddress || typeof serverAddress === 'string') {
            throw new UpnpError('ESUB', 'Eventing server has no address');
        }

        const host = options.port ? `${options.hostname}:${options.port}` : (options.hostname ?? '');
        options.method = 'SUBSCRIBE';
        options.headers = {
            HOST: host,
            'USER-AGENT': `${OS_VERSION} UPnP/1.1 ${PACKAGE_VERSION}`,
            CALLBACK: `<http://${serverAddress.address}:${serverAddress.port}/>`,
            NT: 'upnp:event',
            TIMEOUT: `Second-${SUBSCRIPTION_TIMEOUT}`
        };

        try {
            const response = await doRequest({ requestOptions: options, bodyString: null });

            if (response.statusCode !== 200) {
                throw new UpnpError('ESUB', `${response.statusCode} - SUBSCRIBE error`, {
                    httpCode: response.statusCode
                });
            }

            debug(`Subscribed to ${colorizeText(serviceId, 'FgMagenta')}`);

            const sid = response.headers['sid'] as string;
            const timeout = parseTimeout(response.headers['timeout'] as string | undefined);

            const renewTimeout = Math.max(timeout - 30, 30);
            debug(`Renewing subscription to ${colorizeText(serviceId, 'FgMagenta')} in ${renewTimeout} seconds`);
            const timer = setTimeout(() => {
                void this.renew(serviceId, sid, service);
            }, renewTimeout * 1000);

            this.subscriptions[serviceId] = {
                sid,
                url: service.eventSubURL,
                timer,
                listeners: [listener]
            };
        } catch (error) {
            this.releaseEventingServer();
            this.emit('error', error);
            throw error;
        }
    };

    renew = async (serviceId: string, sid: string, service: Service): Promise<void> => {
        debug('Renew subscription to', serviceId);

        try {
            const options = urlToHttpOptions(new URL(service.eventSubURL));
            const host = options.port ? `${options.hostname}:${options.port}` : (options.hostname ?? '');
            options.method = 'SUBSCRIBE';
            options.headers = {
                HOST: host,
                SID: sid,
                TIMEOUT: `Second-${SUBSCRIPTION_TIMEOUT}`
            };

            const response = await doRequest({ requestOptions: options, bodyString: null });

            if (response.statusCode !== 200) {
                throw new UpnpError('ESUB', `${response.statusCode} - SUBSCRIBE renewal error`, {
                    httpCode: response.statusCode
                });
            }

            const timeout = parseTimeout(response.headers['timeout'] as string | undefined);
            const renewTimeout = Math.max(timeout - 30, 30);
            debug(`Renewing subscription to ${colorizeText(serviceId, 'FgMagenta')} in ${renewTimeout} seconds`);
            const timer = setTimeout(() => {
                void this.renew(serviceId, sid, service);
            }, renewTimeout * 1000);

            if (this.subscriptions[serviceId]) {
                this.subscriptions[serviceId].timer = timer;
            } else {
                clearTimeout(timer);
            }
        } catch (error) {
            this.emit('error', error);
        }
    };

    unsubscribe = async (serviceId: string, listener: Listener) => {
        serviceId = resolveService(serviceId);

        const subscription = this.subscriptions[serviceId];
        if (!subscription) return;

        const idx = subscription.listeners.indexOf(listener);
        if (idx === -1) return;

        subscription.listeners.splice(idx, 1);

        if (subscription.listeners.length === 0) {
            debug('Unsubscribe from service', serviceId);

            const options = urlToHttpOptions(new URL(subscription.url));
            const host = options.port ? `${options.hostname}:${options.port}` : (options.hostname ?? '');
            options.method = 'UNSUBSCRIBE';
            options.headers = {
                HOST: host,
                SID: subscription.sid
            };

            try {
                const response = await doRequest({ requestOptions: options, bodyString: null });

                if (response.statusCode !== 200) {
                    const error = new UpnpError('EUNSUB', `${response.statusCode} - UNSUBSCRIBE error`, {
                        httpCode: response.statusCode
                    });
                    this.emit('error', error);
                }
            } catch (error) {
                this.emit('error', error);
            } finally {
                clearTimeout(this.subscriptions[serviceId]?.timer);
                delete this.subscriptions[serviceId];
                this.releaseEventingServer();
            }
        }
    };

    ensureEventingServer = (): Promise<void> => {
        if (this.listening && this.server) {
            return Promise.resolve();
        }
        if (this.eventingReady) {
            return this.eventingReady;
        }

        this.eventingReady = new Promise((resolve, reject) => {
            if (!this.server) {
                this.server = this.createEventingServer();
            }

            const onError = (error: Error) => {
                this.eventingReady = null;
                reject(error);
            };

            this.server.once('error', onError);
            this.server.listen(0, address.ipv4());
            this.server.once('listening', () => {
                this.server?.off('error', onError);
                this.listening = true;
                debug('Eventing server started to listen');
                resolve();
            });
        });

        return this.eventingReady;
    };

    releaseEventingServer = () => {
        if (Object.keys(this.subscriptions).length === 0 && this.server) {
            debug('Shutdown eventing server');
            this.server.close();
            this.server = null;
            this.listening = false;
            this.eventingReady = null;
        }
    };

    private createEventingServer = (): http.Server => {
        debug('Create eventing server');
        return http.createServer((req, res) => {
            const chunks: Buffer[] = [];
            let size = 0;

            req.on('data', (chunk: Buffer) => {
                size += chunk.length;
                if (size > MAX_BODY_BYTES) {
                    req.destroy();
                    return;
                }
                chunks.push(chunk);
            });

            req.on('end', () => {
                try {
                    const sidHeader = req.headers.sid;
                    const sid = Array.isArray(sidHeader) ? sidHeader[0] : sidHeader;
                    const seq = req.headers.seq;

                    const events = parseEvents(Buffer.concat(chunks));

                    debug(`Received events from ${sid ?? ''}, number ${String(seq ?? '')}:\n`, events);

                    const keys = Object.keys(this.subscriptions);
                    const sids = keys.map((key) => this.subscriptions[key].sid);
                    const idx = sids.indexOf(sid ?? '');
                    if (idx === -1) {
                        debug('WARNING unknown SID:', sid);
                        return;
                    }

                    const serviceId = keys[idx];
                    const listeners = this.subscriptions[serviceId].listeners;
                    listeners.forEach((listener) => {
                        events.forEach((event) => {
                            listener(event);
                        });
                    });
                } catch (error) {
                    debug('Failed to parse incoming event:', error);
                } finally {
                    res.writeHead(200);
                    res.end();
                }
            });
        });
    };
}
