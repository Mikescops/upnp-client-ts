import { describe, expect, it } from 'vitest';
import { buildMetadata } from '../src/utils/builders';
import { parseXml } from '../src/utils/xml';

describe('buildMetadata', () => {
    it('builds DIDL-Lite without mutating the caller metadata object', () => {
        const original = { title: 'Song & Dance', type: 'audio' as const };
        const result = buildMetadata('http://127.0.0.1/music.flac', original, {
            contentType: 'audio/flac',
            dlnaFeatures: 'DLNA.ORG_OP=01'
        });

        expect(original).toEqual({ title: 'Song & Dance', type: 'audio' });
        expect(result.metadata.url).toBe('http://127.0.0.1/music.flac');
        expect(result.xml).toContain('object.item.audioItem.musicTrack');
        expect(result.xml).toContain('Song &amp; Dance');
        expect(result.xml).toContain('audio/flac');
    });

    it('accepts missing metadata and always includes title and class', () => {
        const result = buildMetadata('http://127.0.0.1/video.mpg', undefined);
        const doc = parseXml(result.xml);
        expect(doc.tag).toBe('DIDL-Lite');
        expect(result.metadata.url).toBe('http://127.0.0.1/video.mpg');
        expect(result.metadata.protocolInfo).toContain('video/mpeg');
        expect(result.xml).toContain('http://127.0.0.1/video.mpg');
        expect(result.xml).toContain('video.mpg');
        expect(result.xml).toContain('object.item');
        expect(doc.find('.//title')?.text).toBe('video.mpg');
    });

    it('adds optional res attributes and infers MIME from type', () => {
        const result = buildMetadata('http://127.0.0.1/track', {
            type: 'audio',
            title: 'Track',
            duration: 83,
            size: 1024,
            bitrate: 320000,
            sampleFrequency: 44100,
            nrAudioChannels: 2
        });
        expect(result.metadata.protocolInfo).toContain('audio/mpeg');
        expect(result.xml).toContain('duration="00:01:23"');
        expect(result.xml).toContain('size="1024"');
        expect(result.xml).toContain('bitrate="320000"');
        expect(result.xml).toContain('sampleFrequency="44100"');
        expect(result.xml).toContain('nrAudioChannels="2"');
    });

    it('includes subtitle resources', () => {
        const result = buildMetadata('http://127.0.0.1/movie.mkv', {
            type: 'video',
            title: 'Movie',
            subtitlesUrl: 'http://127.0.0.1/movie.srt'
        });
        expect(result.xml).toContain('sec:CaptionInfo');
        expect(result.xml).toContain('text/srt');
        expect(result.xml).toContain('http://127.0.0.1/movie.srt');
    });
});
