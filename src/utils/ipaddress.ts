import os from 'os';

const pickInterface = (interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>, family: string) => {
    for (const name of Object.keys(interfaces)) {
        const faces = interfaces[name];
        if (!faces) {
            continue;
        }
        for (let j = faces.length - 1; j >= 0; j--) {
            const face = faces[j];
            const reachable = family === 'IPv4' || face.scopeid === 0;
            if (!face.internal && face.family === family && reachable) {
                return face.address;
            }
        }
    }
    return family === 'IPv4' ? '127.0.0.1' : '::1';
};

const reduceInterfaces = (interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>, iface: string) => {
    const ifaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = {};
    if (interfaces[iface]) {
        ifaces[iface] = interfaces[iface];
    }
    return ifaces;
};

export const ipv4 = (iface?: string) => {
    try {
        let interfaces = os.networkInterfaces();
        if (iface) {
            interfaces = reduceInterfaces(interfaces, iface);
        }
        return pickInterface(interfaces, 'IPv4');
    } catch {
        return '127.0.0.1';
    }
};

export const ipv6 = (iface?: string) => {
    try {
        let interfaces = os.networkInterfaces();
        if (iface) {
            interfaces = reduceInterfaces(interfaces, iface);
        }
        return pickInterface(interfaces, 'IPv6');
    } catch {
        return '::1';
    }
};

const isIpv4Family = (family: string | number) => family === 'IPv4' || family === 4;

export const listNonInternalIpv4 = (): string[] => {
    try {
        const interfaces = os.networkInterfaces();
        const addresses: string[] = [];
        for (const faces of Object.values(interfaces)) {
            if (!faces) {
                continue;
            }
            for (const face of faces) {
                if (!face.internal && isIpv4Family(face.family)) {
                    addresses.push(face.address);
                }
            }
        }
        return addresses.length > 0 ? addresses : ['0.0.0.0'];
    } catch {
        return ['0.0.0.0'];
    }
};
