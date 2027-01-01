import dgram from 'dgram';
import os from 'os';
import pkg from '../package.json';
import { DiscoveredDevice, DiscoverMediaRenderersOptions } from './types';
import { debug } from './utils/debug';
import { fetch } from './utils/fetch';
import { listNonInternalIpv4 } from './utils/ipaddress';
import { parseDeviceDescription } from './utils/parsers';

export const SSDP_ADDRESS = '239.255.255.250';
export const SSDP_PORT = 1900;

export const UPNP_MEDIA_RENDERER_ST = 'urn:schemas-upnp-org:device:MediaRenderer:1';
export const DLNA_MEDIA_RENDERER_ST = 'urn:schemas-dlna-org:device:MediaRenderer:1';

const OS_VERSION = [os.platform(), os.release()].join('/');
const PACKAGE_VERSION = [pkg.name, pkg.version].join('/');
const DEFAULT_USER_AGENT = `${OS_VERSION} UPnP/1.1 ${PACKAGE_VERSION}`;

export interface ParsedSsdpMessage {
    kind: 'response' | 'notify' | 'search';
    headers: Record<string, string>;
}

const bindSocket = (socket: dgram.Socket, port: number, address?: string): Promise<void> => {
    return new Promise((resolve, reject) => {
        const onError = (error: Error) => {
            socket.off('listening', onListening);
            reject(error);
        };
        const onListening = () => {
            socket.off('error', onError);
            resolve();
        };
        socket.once('error', onError);
        socket.once('listening', onListening);
        if (address) {
            socket.bind(port, address);
        } else {
            socket.bind(port);
        }
    });
};

const closeSocket = (socket: dgram.Socket): Promise<void> => {
    return new Promise((resolve) => {
        socket.close(() => resolve());
    });
};

export const buildMSearch = (st: string, mx = 3, userAgent = DEFAULT_USER_AGENT): string => {
    const clampedMx = Math.min(5, Math.max(1, mx));
    return [
        'M-SEARCH * HTTP/1.1',
        `HOST: ${SSDP_ADDRESS}:${SSDP_PORT}`,
        'MAN: "ssdp:discover"',
        `MX: ${clampedMx}`,
        `ST: ${st}`,
        `USER-AGENT: ${userAgent}`,
        '',
        ''
    ].join('\r\n');
};

export const parseSsdpMessage = (message: string): ParsedSsdpMessage | null => {
    const lines = message.split(/\r\n|\n/);
    const start = lines[0] ?? '';
    const isResponse = /^HTTP\/1\.\d\s+200/i.test(start);
    const isNotify = /^NOTIFY\s+/i.test(start);
    const isSearch = /^M-SEARCH\s+/i.test(start);
    if (!isResponse && !isNotify && !isSearch) {
        return null;
    }

    const headers: Record<string, string> = {};
    for (const line of lines.slice(1)) {
        const idx = line.indexOf(':');
        if (idx === -1) {
            continue;
        }
        const key = line.slice(0, idx).trim().toUpperCase();
        const value = line.slice(idx + 1).trim();
        if (key) {
            headers[key] = value;
        }
    }

    return {
        kind: isNotify ? 'notify' : isSearch ? 'search' : 'response',
        headers
    };
};

const matchesSearchTarget = (headers: Record<string, string>, searchTargets: string[]): boolean => {
    const target = headers.ST || headers.NT || '';
    const usn = headers.USN ?? '';
    return searchTargets.some((st) => target === st || usn.includes(st));
};

export const ingestSsdpMessage = (
    raw: string,
    devices: Map<string, DiscoveredDevice>,
    searchTargets: string[]
): void => {
    const parsed = parseSsdpMessage(raw);
    if (!parsed || parsed.kind === 'search') {
        return;
    }

    const { headers } = parsed;
    if (parsed.kind === 'notify' && (headers.NTS ?? '').toLowerCase() === 'ssdp:byebye') {
        const usn = headers.USN;
        const location = headers.LOCATION;
        for (const [key, device] of devices) {
            if ((usn && device.usn === usn) || (location && device.location === location) || key === usn) {
                devices.delete(key);
            }
        }
        return;
    }

    if (!matchesSearchTarget(headers, searchTargets)) {
        return;
    }

    const location = headers.LOCATION;
    if (!location) {
        return;
    }

    const key = headers.USN || location;
    devices.set(key, {
        location,
        usn: headers.USN,
        server: headers.SERVER,
        st: headers.ST,
        nt: headers.NT,
        nts: headers.NTS
    });
};

const enrichDevice = async (device: DiscoveredDevice): Promise<DiscoveredDevice> => {
    try {
        const response = await fetch(device.location);
        const description = parseDeviceDescription(response.body.toString(), device.location);
        return {
            ...device,
            description,
            dlnaDocs: description.dlnaDocs,
            dlnaCaps: description.dlnaCaps,
            isDlnaDmr: description.isDlnaDmr
        };
    } catch (error) {
        debug('Failed to fetch SSDP device description', device.location, error);
        return device;
    }
};

const createSearchSockets = async (): Promise<dgram.Socket[]> => {
    const ifaces = listNonInternalIpv4();
    const sockets: dgram.Socket[] = [];

    for (const iface of ifaces) {
        const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
        try {
            await bindSocket(socket, 0, iface === '0.0.0.0' ? undefined : iface);
            try {
                socket.setMulticastTTL(4);
                socket.addMembership(SSDP_ADDRESS, iface === '0.0.0.0' ? undefined : iface);
            } catch (error) {
                debug('SSDP multicast membership failed', iface, error);
            }
            sockets.push(socket);
        } catch (error) {
            debug('SSDP bind failed', iface, error);
            socket.close();
        }
    }

    if (sockets.length === 0) {
        const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
        await bindSocket(socket, 0);
        sockets.push(socket);
    }

    try {
        const notifySocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
        await bindSocket(notifySocket, SSDP_PORT);
        for (const iface of ifaces) {
            try {
                notifySocket.addMembership(SSDP_ADDRESS, iface === '0.0.0.0' ? undefined : iface);
            } catch (error) {
                debug('SSDP NOTIFY membership failed', iface, error);
            }
        }
        sockets.push(notifySocket);
    } catch (error) {
        debug('SSDP NOTIFY socket on port 1900 unavailable', error);
    }

    return sockets;
};

export const discoverMediaRenderers = async (
    options: DiscoverMediaRenderersOptions = {}
): Promise<DiscoveredDevice[]> => {
    const mx = Math.min(5, Math.max(1, options.mx ?? 3));
    const timeoutMs = options.timeoutMs ?? (mx + 1) * 1000;
    const searchTargets = Array.isArray(options.st)
        ? options.st
        : options.st
          ? [options.st]
          : [UPNP_MEDIA_RENDERER_ST, DLNA_MEDIA_RENDERER_ST];

    const devices = new Map<string, DiscoveredDevice>();
    const sockets = await createSearchSockets();

    const onMessage = (msg: Buffer) => {
        ingestSsdpMessage(msg.toString(), devices, searchTargets);
    };

    for (const socket of sockets) {
        socket.on('message', onMessage);
        socket.on('error', (error) => {
            debug('SSDP socket error', error);
        });
    }

    const searchSockets = sockets.filter((socket) => {
        const address = socket.address();
        return typeof address !== 'string' && address.port !== SSDP_PORT;
    });
    const senders = searchSockets.length > 0 ? searchSockets : sockets;

    for (const socket of senders) {
        for (const st of searchTargets) {
            const payload = Buffer.from(buildMSearch(st, mx));
            socket.send(payload, 0, payload.length, SSDP_PORT, SSDP_ADDRESS, (error) => {
                if (error) {
                    debug('SSDP M-SEARCH send failed', st, error);
                }
            });
        }
    }

    await new Promise((resolve) => {
        setTimeout(resolve, timeoutMs);
    });

    await Promise.all(sockets.map((socket) => closeSocket(socket)));

    const enriched = await Promise.all([...devices.values()].map(enrichDevice));
    return enriched;
};
