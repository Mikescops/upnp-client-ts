import { describe, expect, it } from 'vitest';
import { AVTransportError, UpnpError } from '../src/errors';

describe('errors', () => {
    it('defaults extra to an empty object', () => {
        const error = new UpnpError('ENOACTION', 'missing');
        expect(error.name).toBe('UpnpError');
        expect(error.extra).toEqual({});
        expect(error.message).toBe('ENOACTION: missing');
    });

    it('describes known and unknown AVTransport codes', () => {
        const known = new AVTransportError(701);
        expect(known.message).toContain('Transition not available');
        expect(known.errorCode).toBe(701);

        const unknown = new AVTransportError(999);
        expect(unknown.message).toBe('AVTransportError: 999 - Unknown error');
        expect(unknown.errorCode).toBe(999);
    });
});
