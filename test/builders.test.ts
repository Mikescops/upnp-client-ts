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

    it('accepts missing metadata', () => {
        const result = buildMetadata('http://127.0.0.1/video.mpg', undefined);
        const doc = parseXml(result.xml);
        expect(doc.tag).toBe('DIDL-Lite');
        expect(result.metadata.url).toBe('http://127.0.0.1/video.mpg');
        expect(result.metadata.protocolInfo).toContain('video/mpeg');
        expect(result.xml).toContain('http://127.0.0.1/video.mpg');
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
