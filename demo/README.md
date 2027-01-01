# Play to a Sony HT-A9

Discover the bar, serve a file with DLNA HTTP headers from your LAN IP, and push it with DIDL metadata.

The HT-A9 will not fetch `127.0.0.1`. This demo binds a private IPv4 address and keeps the server up until you hit Ctrl+C.

```bash
npm run build
node demo/play-to-hta9.mjs /path/to/track.flac
node demo/play-to-hta9.mjs /path/to/track.flac --cover /path/to/art.jpg
node demo/play-to-hta9.mjs /path/to/track.mp3 --url http://192.168.1.116:54380/MediaRenderer_HT-A9.xml
```

| Flag                           | Purpose                                      |
| ------------------------------ | -------------------------------------------- |
| `--url`                        | Skip SSDP and use a description URL          |
| `--cover`                      | Album art the renderer can GET               |
| `--title` `--artist` `--album` | DIDL fields (title defaults to the filename) |
| `--port`                       | Listen port (default `8765`)                 |

Verified against an HT-A9 (`BAR-2021`, DMR-1.50):

- **FLAC / WAV / MP3 / AAC** all match its Sink. Prefer a real FLAC; transcoding an MP3 does not add quality.
- Expect about **1–2 s** before `PLAYING`. That preroll is the bar’s jitter buffer — UPnP cannot disable it. HDMI/eARC is the low-latency path.
- `SetAVTransportURI` only succeeds if the file server answers `getcontentFeatures.dlna.org` and `transferMode.dlna.org`. Range stays in the demo server when `DLNA.ORG_OP=01`.

This is DLNA interop, not a Certified logo.
