import { Metadata } from '../types';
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

export const buildMetadata = (
    url: string,
    metadata: Metadata | null | undefined,
    options?: BuildMetadataOptions
): BuildMetadataOutput => {
    const dlnaFeatures = options?.dlnaFeatures ?? '*';
    const contentType = options?.contentType ?? 'video/mpeg';
    const protocolInfo = 'http-get:*:' + contentType + ':' + dlnaFeatures;

    const resolved: Metadata = {
        ...(metadata ?? {}),
        url,
        protocolInfo
    };

    const item: Record<string, unknown> = {
        '@_id': '0',
        '@_parentID': '-1',
        '@_restricted': 'false'
    };

    if (resolved.type) {
        item['upnp:class'] = OBJECT_CLASSES[resolved.type];
    }

    if (resolved.title) {
        item['dc:title'] = resolved.title;
    }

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
        resources.push({
            '@_protocolInfo': resolved.protocolInfo,
            '#text': resolved.url
        });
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
