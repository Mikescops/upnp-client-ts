# UPNP Client and MediaRenderer for NodeJS

![GitHub package.json version](https://img.shields.io/github/package-json/v/mikescops/upnp-client-ts)
![npm](https://img.shields.io/npm/v/upnp-client-ts)
![npm](https://img.shields.io/npm/dw/upnp-client-ts)
![GitHub](https://img.shields.io/github/license/mikescops/upnp-client-ts)
![GitHub Workflow Status](https://img.shields.io/github/actions/workflow/status/mikescops/upnp-client-ts/pr-validation.yml)

A modern UPNP client made in Typescript. Compatible with both ESM and CommonJS.

- UpnpDeviceClient: to connect to any UPNP devices
- UpnpMediaRendererClient: to play medias on UPNP devices
- SSDP discovery for UPnP and DLNA MediaRenderers
- DLNA DMC interoperability helpers (protocolInfo, HTTP content-feature headers)

This library implements DLNA Digital Media Controller **interop** so apps can play to certified DMRs. It is **not** a DLNA Certified product and does not grant the Certified logo.

Requires Node.js 22.12 or later.

## Install

```bash
$ npm install upnp-client-ts
```

## Discover MediaRenderers (SSDP)

```ts
import { discoverMediaRenderers, UpnpMediaRendererClient } from 'upnp-client-ts';

const devices = await discoverMediaRenderers({ timeoutMs: 4000 });
for (const device of devices) {
    console.log(device.location, device.server, device.isDlnaDmr);
    const client = new UpnpMediaRendererClient(device.location);
}
```

`discoverMediaRenderers` sends DMC-style `M-SEARCH` (`MAN`, `MX`, `USER-AGENT`) for both `urn:schemas-upnp-org:device:MediaRenderer:1` and `urn:schemas-dlna-org:device:MediaRenderer:1`, listens for `NOTIFY` alive/byebye during the window, then fetches each description to attach `X_DLNADOC` / `X_DLNACAP`.

## Usage of UpnpDeviceClient

```ts
import { UpnpDeviceClient } from 'upnp-client-ts';
import type { UpnpEvent } from 'upnp-client-ts';

// Instantiate a client with a device description URL (discovered by SSDP)
const client = new UpnpDeviceClient('http://192.168.1.50:4873/foo.xml');

// Get the device description
const deviceDescription = await client.getDeviceDescription();
console.log(deviceDescription);

// Get the device's AVTransport service description
const serviceDescription = await client.getServiceDescription('AVTransport');
console.log(serviceDescription);

// Call GetMediaInfo on the AVTransport service
const callActionResponse = await client.callAction('AVTransport', 'GetMediaInfo', { InstanceID: 0 });
console.log(callActionResponse);

const listener = (event: UpnpEvent) => {
    console.log(event);
};

await client.subscribe('AVTransport', listener);
// Will receive events like { InstanceID: 0, TransportState: 'PLAYING' } when playing media

await client.unsubscribe('AVTransport', listener);
```

## Usage of UpnpMediaRendererClient

```ts
import { UpnpMediaRendererClient, buildDlnaFourthField, DLNA_ORG_PN, dlnaHelpers } from 'upnp-client-ts';

const client = new UpnpMediaRendererClient('http://192.168.1.50:54380/MediaRenderer_HT-A9.xml');

const dlnaFeatures = buildDlnaFourthField({
    pn: DLNA_ORG_PN.FLAC,
    seekMode: 'range',
    transcode: false,
    flags: dlnaHelpers.defaultFlags.DLNA_STREAMING_TIME_BASED_FLAGS
});

const options = {
    autoplay: true,
    contentType: 'audio/flac',
    dlnaFeatures,
    metadata: {
        title: 'My song',
        creator: 'My creator',
        artist: 'My artist',
        album: 'My album',
        albumArtURI: 'http://127.0.0.1/albumArtURI.jpg',
        type: 'audio'
    }
};

await client.load('http://127.0.0.1/music.flac', options);

await client.loadNext('http://127.0.0.1/next-music.flac', options);

await client.pause();

await client.play();

await client.stop();

await client.next();

await client.previous();

await client.seek(60);

// you can also call any AVTransport action supported by your device
const response = await client.callAVTransport('YourCustomAVTransportCall', {
    InstanceID: client.instanceId
});
```

## Usage of DLNA helpers

`load()` matches your `protocolInfo` against the renderer Sink unless you pass `skipProtocolMatch: true`.

```ts
import { buildDlnaFourthField, DLNA_ORG_PN, matchesSink } from 'upnp-client-ts';

const protocolInfo = `http-get:*:audio/flac:${buildDlnaFourthField({ pn: DLNA_ORG_PN.FLAC, seekMode: 'range' })}`;
const sink = await client.getSupportedProtocols();
if (!matchesSink(protocolInfo, sink)) {
    throw new Error('This renderer cannot play that stream');
}
```

Certified DMRs often refuse `SetAVTransportURI` unless **your** HTTP media server answers DLNA headers. Range / `TimeSeekRange.dlna.org` handling stays in the app’s file server.

```ts
import { buildDlnaMediaHeaders, wantsDlnaContentFeatures } from 'upnp-client-ts';
import { createServer } from 'http';

createServer((req, res) => {
    const headers = buildDlnaMediaHeaders({
        protocolInfo: 'http-get:*:audio/flac:DLNA.ORG_PN=FLAC:DLNA.ORG_OP=01:DLNA.ORG_CI=0',
        transferMode: 'Streaming',
        contentType: 'audio/flac'
    });
    if (wantsDlnaContentFeatures(req.headers)) {
        res.writeHead(200, headers);
        res.end();
        return;
    }
    res.writeHead(200, headers);
    // stream the file, honoring Range if you advertised DLNA.ORG_OP=01
}).listen(8000);
```

This is DLNA-interop, not a Certified logo.

## Demo: Sony HT-A9

A complete play-to-speaker example (SSDP, DLNA HTTP headers, DIDL) lives in [`demo/`](demo/README.md).

```bash
npm run build
node demo/play-to-hta9.mjs /path/to/track.flac
```

## Tips and tricks

In the metadata you're passing to your speaker, make sure to avoid using accents and special characters.

Here is a simple helper you could use:

```ts
const escapeSpecialChars = (value: string) => {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '') // remove all accents from characters
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/’/g, "'");
};
```

## Development

Install dependencies with `npm ci`, then use the local Parcel 2 from this project. A globally installed Parcel 1 (`parcel-bundler`) will fail.

```bash
npm ci
npm run lint
npm test
npm run build
```

## Debugging

Run with debug traces

```sh
$ DEBUG=true node index.js
```

## Inspiration

This project is based on the [awesome work from @thibauts](https://github.com/thibauts/node-upnp-device-client).

## Maintainer

| [![twitter/mikescops](https://avatars0.githubusercontent.com/u/4266283?s=100&v=4)](https://pixelswap.fr 'Personal Website') |
| --------------------------------------------------------------------------------------------------------------------------- |
| [Corentin Mors](https://pixelswap.fr/)                                                                                      |
