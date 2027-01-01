import { describe, expect, it } from 'vitest';
import {
    DLNA_ORG_PN,
    buildDlnaFourthField,
    dlnaHelpers,
    matchesSink,
    parseDlnaAdditionalInfo,
    parseProtocolInfo
} from '../src/utils/dlna';

describe('dlna helpers', () => {
    it('emits unsigned 8-digit DLNA flags', () => {
        const flags = dlnaHelpers.toDlnaFlagString(dlnaHelpers.flagByteCodes.DLNA_ORG_FLAG_SENDER_PACED);
        expect(flags).toBe('DLNA.ORG_FLAGS=80000000000000000000000000000000');
        expect(flags).not.toContain('-');
    });

    it('pads shorter flag values to 8 hex digits', () => {
        const flags = dlnaHelpers.toDlnaFlagString(dlnaHelpers.flagByteCodes.DLNA_ORG_FLAG_DLNA_V15);
        expect(flags).toBe('DLNA.ORG_FLAGS=00100000000000000000000000000000');
    });

    it('builds seek and transcode features', () => {
        expect(dlnaHelpers.getDlnaSeekModeFeature('range')).toBe('DLNA.ORG_OP=01');
        expect(dlnaHelpers.getDlnaSeekModeFeature('both')).toBe('DLNA.ORG_OP=11');
        expect(dlnaHelpers.getDlnaTranscodeFeature(false)).toBe('DLNA.ORG_CI=0');
        expect(dlnaHelpers.getDlnaTranscodeFeature(true)).toBe('DLNA.ORG_CI=1');
    });

    it('builds and parses a full 4th field including PN and PS', () => {
        const field = buildDlnaFourthField({
            pn: DLNA_ORG_PN.FLAC,
            seekMode: 'range',
            transcode: false,
            playSpeeds: [1, '1/2'],
            flags: dlnaHelpers.flagByteCodes.DLNA_ORG_FLAG_DLNA_V15
        });
        expect(field).toContain('DLNA.ORG_PN=FLAC');
        expect(field).toContain('DLNA.ORG_OP=01');
        expect(field).toContain('DLNA.ORG_CI=0');
        expect(field).toContain('DLNA.ORG_PS=1,1/2');
        expect(parseDlnaAdditionalInfo(field)).toMatchObject({
            pn: 'FLAC',
            op: '01',
            ci: '0',
            ps: '1,1/2'
        });
    });

    it('parses colon-separated protocolInfo additional data', () => {
        const protocol = parseProtocolInfo('http-get:*:audio/flac:DLNA.ORG_PN=FLAC:DLNA.ORG_OP=01');
        expect(protocol).toEqual({
            protocol: 'http-get',
            network: '*',
            contentFormat: 'audio/flac',
            additionalInfo: 'DLNA.ORG_PN=FLAC:DLNA.ORG_OP=01',
            dlna: { pn: 'FLAC', op: '01' }
        });
    });

    it('matches Sink protocolInfo on MIME and PN', () => {
        const sink = 'http-get:*:audio/flac:DLNA.ORG_PN=FLAC:DLNA.ORG_OP=01,http-get:*:audio/mpeg:DLNA.ORG_PN=MP3';
        expect(matchesSink('http-get:*:audio/flac:DLNA.ORG_PN=FLAC', sink)).toBe(true);
        expect(matchesSink('http-get:*:audio/mp3:DLNA.ORG_PN=MP3', sink)).toBe(true);
        expect(matchesSink('http-get:*:video/mp4:DLNA.ORG_PN=AVC_MP4_BL_CIF15_AAC_520', sink)).toBe(false);
        expect(matchesSink('http-get:*:audio/flac:DLNA.ORG_PN=MP3', sink)).toBe(false);
        expect(matchesSink('http-get:*:audio/flac:*', [])).toBe(true);
    });
});
