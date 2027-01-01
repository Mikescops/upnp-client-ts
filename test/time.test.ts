import { describe, expect, it } from 'vitest';
import { formatTime, parseTime } from '../src/utils/time';

describe('time helpers', () => {
    it('formats seconds as HH:MM:SS', () => {
        expect(formatTime(0)).toBe('00:00:00');
        expect(formatTime(61)).toBe('00:01:01');
        expect(formatTime(3723)).toBe('01:02:03');
        expect(formatTime(61.9)).toBe('00:01:01');
    });

    it('parses RelTime values and ignores RelCount-like strings', () => {
        expect(parseTime('00:01:23')).toBe(83);
        expect(parseTime('1:02:03')).toBe(3723);
        expect(parseTime('NOT_IMPLEMENTED')).toBe(0);
        expect(parseTime('')).toBe(0);
        expect(parseTime('5')).toBe(0);
        expect(parseTime('abc:def')).toBe(0);
    });
});
