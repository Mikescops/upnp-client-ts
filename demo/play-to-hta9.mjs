#!/usr/bin/env node
/**
 * Play a local audio file to a Sony HT-A9 (or any UPnP/DLNA MediaRenderer).
 *
 *   npm run build
 *   node demo/play-to-hta9.mjs /path/to/track.flac
 *   node demo/play-to-hta9.mjs /path/to/track.flac --cover /path/to/art.jpg
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
    DLNA_ORG_PN,
    UpnpMediaRendererClient,
    buildDlnaFourthField,
    buildDlnaMediaHeaders,
    discoverMediaRenderers,
    dlnaHelpers,
    matchesSink,
    wantsDlnaContentFeatures
} from '../dist/module.js';

const MIME_BY_EXT = {
    flac: 'audio/flac',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    aac: 'audio/aac',
    m4a: 'audio/mp4',
    ogg: 'audio/ogg',
    l16: 'audio/L16'
};

const PN_BY_MIME = {
    'audio/mpeg': DLNA_ORG_PN.MP3,
    'audio/flac': DLNA_ORG_PN.FLAC,
    'audio/L16': DLNA_ORG_PN.LPCM,
    'audio/mp4': DLNA_ORG_PN.AAC_ISO
};

const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        url: { type: 'string' },
        cover: { type: 'string' },
        title: { type: 'string' },
        artist: { type: 'string' },
        album: { type: 'string' },
        port: { type: 'string', default: '8765' },
        help: { type: 'boolean', short: 'h' }
    }
});

if (values.help || !positionals[0]) {
    console.log(`Usage: node demo/play-to-hta9.mjs <audio-file> [options]

  --url <device-description>   Skip SSDP (HT-A9 is usually http://<ip>:54380/MediaRenderer_HT-A9.xml)
  --cover <image>              Album art (JPEG/PNG the renderer can GET)
  --title --artist --album     DIDL metadata (defaults from the filename)
  --port <n>                   HTTP listen port (default 8765)

The renderer fetches the file over the LAN — not 127.0.0.1. Ctrl+C stops playback.`);
    process.exit(values.help ? 0 : 1);
}

const audioPath = path.resolve(positionals[0]);
if (!fs.existsSync(audioPath)) {
    throw new Error(`File not found: ${audioPath}`);
}

const ext = path.extname(audioPath).slice(1).toLowerCase();
const contentType = MIME_BY_EXT[ext];
if (!contentType) {
    throw new Error(`Unsupported extension .${ext}. Use flac, mp3, wav, m4a, aac, ogg, or l16.`);
}

const coverPath = values.cover ? path.resolve(values.cover) : null;
if (coverPath && !fs.existsSync(coverPath)) {
    throw new Error(`Cover not found: ${coverPath}`);
}

const audioStat = fs.statSync(audioPath);
const lanAddress = pickLanAddress();
const port = Number(values.port);
const origin = `http://${lanAddress}:${port}`;
const mediaUrl = `${origin}/media.${ext}`;
const coverUrl = coverPath ? `${origin}/cover${path.extname(coverPath)}` : undefined;

const dlnaFeatures = buildDlnaFourthField({
    pn: PN_BY_MIME[contentType],
    seekMode: 'range',
    transcode: false,
    flags: dlnaHelpers.defaultFlags.DLNA_STREAMING_BYTE_BASED_FLAGS
});
const protocolInfo = `http-get:*:${contentType}:${dlnaFeatures}`;

const server = serve({ audioPath, audioStat, coverPath, contentType, protocolInfo });
await listen(server, port);
console.log(`Serving ${path.basename(audioPath)} at ${mediaUrl}`);

const descriptionUrl = values.url ?? (await findRenderer());
console.log(`Renderer ${descriptionUrl}`);

const client = new UpnpMediaRendererClient(descriptionUrl);
const sink = await client.getSupportedProtocols();
if (!matchesSink(protocolInfo, sink)) {
    throw new Error(`HT-A9 Sink does not match ${protocolInfo}`);
}

await client.setMute(false);

const title = values.title ?? path.basename(audioPath, path.extname(audioPath));
await client.load(mediaUrl, {
    autoplay: true,
    contentType,
    dlnaFeatures,
    metadata: {
        title,
        type: 'audio',
        artist: values.artist,
        creator: values.artist,
        album: values.album,
        albumArtURI: coverUrl,
        size: audioStat.size
    }
});

const info = await client.getTransportInfo();
const position = await client.getPositionInfo();
console.log(`${info.CurrentTransportState}  ${position.RelTime ?? '0:00:00'}  ${title}`);
console.log('Playing. Ctrl+C to stop.');

process.on('SIGINT', () => {
    void shutdown(client, server);
});
process.on('SIGTERM', () => {
    void shutdown(client, server);
});

function pickLanAddress() {
    const addresses = Object.values(os.networkInterfaces())
        .flat()
        .filter((iface) => iface && !iface.internal && (iface.family === 'IPv4' || iface.family === 4))
        .map((iface) => iface.address);
    return addresses.find((address) => address.startsWith('192.168.')) ?? addresses[0] ?? '127.0.0.1';
}

async function findRenderer() {
    console.log('Discovering MediaRenderers…');
    const devices = await discoverMediaRenderers({ timeoutMs: 4000 });
    if (devices.length === 0) {
        throw new Error('No MediaRenderer found. Pass --url with the device description.');
    }
    const blob = (device) => `${device.description?.friendlyName ?? ''} ${device.server ?? ''}`;
    const preferred = devices.find((device) => /ht-a9|sony/i.test(blob(device))) ?? devices[0];
    const name = preferred.description?.friendlyName ?? preferred.location;
    console.log(`Using ${name}${preferred.isDlnaDmr ? ' (DMR)' : ''} — ${devices.length} device(s) on the network`);
    return preferred.location;
}

function serve({ audioPath, audioStat, coverPath, contentType, protocolInfo }) {
    return http.createServer((req, res) => {
        const url = (req.url ?? '/').split('?')[0];
        const isCover = url.startsWith('/cover');
        const filePath = isCover ? coverPath : audioPath;
        if (!filePath) {
            res.writeHead(404);
            res.end();
            return;
        }

        const size = isCover ? fs.statSync(filePath).size : audioStat.size;
        const type = isCover ? mimeFromName(filePath) : contentType;
        const headers = {
            ...buildDlnaMediaHeaders({
                protocolInfo,
                transferMode: isCover ? 'Interactive' : 'Streaming',
                contentType: type,
                includePn: !isCover
            }),
            'Accept-Ranges': 'bytes',
            Connection: 'close'
        };

        if (wantsDlnaContentFeatures(req.headers) && req.method === 'HEAD') {
            res.writeHead(200, { ...headers, 'Content-Length': size });
            res.end();
            return;
        }

        const range = req.headers.range;
        if (range) {
            const match = /bytes=(\d+)-(\d*)/.exec(range);
            const start = Number(match?.[1] ?? 0);
            const last = match?.[2] ? Number(match[2]) : size - 1;
            const end = Math.min(last, size - 1);
            res.writeHead(206, {
                ...headers,
                'Content-Length': end - start + 1,
                'Content-Range': `bytes ${start}-${end}/${size}`
            });
            if (req.method === 'HEAD') {
                res.end();
                return;
            }
            fs.createReadStream(filePath, { start, end }).pipe(res);
            return;
        }

        res.writeHead(200, { ...headers, 'Content-Length': size });
        if (req.method === 'HEAD') {
            res.end();
            return;
        }
        fs.createReadStream(filePath).pipe(res);
    });
}

function mimeFromName(filePath) {
    const kind = path.extname(filePath).slice(1).toLowerCase();
    if (kind === 'jpg' || kind === 'jpeg') return 'image/jpeg';
    if (kind === 'png') return 'image/png';
    return 'application/octet-stream';
}

function listen(server, port) {
    return new Promise((resolve, reject) => {
        server.listen(port, lanAddress, resolve);
        server.on('error', reject);
    });
}

async function shutdown(client, server) {
    try {
        await client.stop();
    } catch {
        // renderer may already be idle
    }
    await new Promise((resolve) => server.close(() => resolve()));
    process.exit(0);
}
