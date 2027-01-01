import { describe, expect, it } from 'vitest';
import { dlnaHelpers } from '../src/utils/dlna';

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
});
