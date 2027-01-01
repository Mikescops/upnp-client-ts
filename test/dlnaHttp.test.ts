import { describe, expect, it } from 'vitest';
import {
    buildDlnaMediaHeaders,
    getDlnaContentFeatures,
    getDlnaTransferMode,
    wantsDlnaContentFeatures
} from '../src/utils/dlnaHttp';
import { buildDlnaFourthField } from '../src/utils/dlna';

describe('dlna HTTP helpers', () => {
    it('builds contentFeatures without PN by default', () => {
        const field = buildDlnaFourthField({ pn: 'FLAC', seekMode: 'range', transcode: false });
        expect(getDlnaContentFeatures(field)).toBe('DLNA.ORG_OP=01;DLNA.ORG_CI=0');
        expect(getDlnaContentFeatures(field, { includePn: true })).toContain('DLNA.ORG_PN=FLAC');
    });

    it('detects getcontentFeatures.dlna.org requests', () => {
        expect(wantsDlnaContentFeatures({ 'getcontentFeatures.dlna.org': '1' })).toBe(true);
        expect(wantsDlnaContentFeatures({ 'GetContentFeatures.dlna.org': ['1'] })).toBe(true);
        expect(wantsDlnaContentFeatures({ 'getcontentFeatures.dlna.org': '0' })).toBe(false);
        expect(wantsDlnaContentFeatures({})).toBe(false);
    });

    it('builds GET/HEAD media headers for a caller HTTP server', () => {
        expect(getDlnaTransferMode()).toBe('Streaming');
        const headers = buildDlnaMediaHeaders({
            protocolInfo: 'http-get:*:audio/flac:DLNA.ORG_PN=FLAC:DLNA.ORG_OP=01:DLNA.ORG_CI=0',
            transferMode: 'Streaming',
            contentType: 'audio/flac'
        });
        expect(headers['Content-Type']).toBe('audio/flac');
        expect(headers['transferMode.dlna.org']).toBe('Streaming');
        expect(headers['contentFeatures.dlna.org']).toBe('DLNA.ORG_OP=01;DLNA.ORG_CI=0');
    });
});
