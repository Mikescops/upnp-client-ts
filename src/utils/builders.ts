import { Metadata } from '../types';
import { formatTime } from './time';
import { buildXml } from './xml';

interface BuildMetadataOptions {
    dlnaFeatures?: string;
    contentType?: string;
}

interface BuildMetadataOutput {
    xml: string;
    metadata: Metadata;
}

const OBJECT_CLASSES: Record<NonNullable<Metadata['type']>, string> = {
    audio: 'object.item.audioItem.musicTrack',
    video: 'object.item.videoItem.movie',
    image: 'object.item.imageItem.photo'
};

const CONTENT_TYPE_BY_KIND: Record<NonNullable<Metadata['type']>, string> = {
    audio: 'audio/mpeg',
    video: 'video/mpeg',
    image: 'image/jpeg'
};

const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
    mp3: 'audio/mpeg',
    flac: 'audio/flac',
    aac: 'audio/aac',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    l16: 'audio/L16',
    pcm: 'audio/L16',
    ogg: 'audio/ogg',
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    mkv: 'video/x-matroska',
    mpg: 'video/mpeg',
    mpeg: 'video/mpeg',
    webm: 'video/webm',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png'
};

const inferContentType = (url: string, type?: Metadata['type'], contentType?: string): string => {
    if (contentType) {
        return contentType;
    }
    if (type) {
        return CONTENT_TYPE_BY_KIND[type];
    }
    try {
        const pathname = new URL(url).pathname;
        const ext = pathname.split('.').pop()?.toLowerCase();
        if (ext && CONTENT_TYPE_BY_EXTENSION[ext]) {
            return CONTENT_TYPE_BY_EXTENSION[ext];
        }
    } catch {
        // ignore invalid URLs
    }
    return 'video/mpeg';
};

const titleFromUrl = (url: string): string => {
    try {
        const pathname = new URL(url).pathname;
        const base = pathname.split('/').filter(Boolean).pop();
        return base ? decodeURIComponent(base) : 'Media';
    } catch {
        return 'Media';
    }
};

export const buildMetadata = (
    url: string,
    metadata: Metadata | null | undefined,
    options?: BuildMetadataOptions
): BuildMetadataOutput => {
    const contentType = inferContentType(url, metadata?.type, options?.contentType);
    const dlnaFeatures = options?.dlnaFeatures ?? '*';
    const protocolInfo = 'http-get:*:' + contentType + ':' + dlnaFeatures;

    const resolved: Metadata = {
        ...(metadata ?? {}),
        url,
        protocolInfo,
        title: metadata?.title || titleFromUrl(url)
    };

    const item: Record<string, unknown> = {
        '@_id': '0',
        '@_parentID': '-1',
        '@_restricted': 'false',
        'dc:title': resolved.title,
        'upnp:class': resolved.type ? OBJECT_CLASSES[resolved.type] : 'object.item'
    };

    if (resolved.creator) {
        item['dc:creator'] = resolved.creator;
    }

    if (resolved.artist) {
        item['upnp:artist'] = resolved.artist;
    }

    if (resolved.album) {
        item['upnp:album'] = resolved.album;
    }

    if (resolved.albumArtURI) {
        item['upnp:albumArtURI'] = resolved.albumArtURI;
    }

    if (resolved.genre) {
        item['upnp:genre'] = resolved.genre;
    }

    const resources: Record<string, unknown>[] = [];
    if (resolved.url && resolved.protocolInfo) {
        const res: Record<string, unknown> = {
            '@_protocolInfo': resolved.protocolInfo,
            '#text': resolved.url
        };
        if (resolved.duration !== undefined) {
            res['@_duration'] =
                typeof resolved.duration === 'number' ? formatTime(resolved.duration) : resolved.duration;
        }
        if (resolved.size !== undefined) {
            res['@_size'] = String(resolved.size);
        }
        if (resolved.bitrate !== undefined) {
            res['@_bitrate'] = String(resolved.bitrate);
        }
        if (resolved.sampleFrequency !== undefined) {
            res['@_sampleFrequency'] = String(resolved.sampleFrequency);
        }
        if (resolved.nrAudioChannels !== undefined) {
            res['@_nrAudioChannels'] = String(resolved.nrAudioChannels);
        }
        if (resolved.resolution) {
            res['@_resolution'] = resolved.resolution;
        }
        resources.push(res);
    }

    if (resolved.subtitlesUrl) {
        item['sec:CaptionInfo'] = {
            '@_sec:type': 'srt',
            '#text': resolved.subtitlesUrl
        };
        item['sec:CaptionInfoEx'] = {
            '@_sec:type': 'srt',
            '#text': resolved.subtitlesUrl
        };
        resources.push({
            '@_protocolInfo': 'http-get:*:text/srt:*',
            '#text': resolved.subtitlesUrl
        });
    }

    if (resources.length === 1) {
        item.res = resources[0];
    } else if (resources.length > 1) {
        item.res = resources;
    }

    const xml = buildXml('DIDL-Lite', {
        '@_xmlns': 'urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/',
        '@_xmlns:dc': 'http://purl.org/dc/elements/1.1/',
        '@_xmlns:upnp': 'urn:schemas-upnp-org:metadata-1-0/upnp/',
        '@_xmlns:sec': 'http://www.sec.co.kr/',
        item
    });

    return { metadata: resolved, xml };
};
