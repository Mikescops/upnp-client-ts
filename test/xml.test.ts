import { describe, expect, it } from 'vitest';
import { MAX_XML_BYTES, buildXml, parseXml } from '../src/utils/xml';

describe('xml helper', () => {
    it('parses elements, text, and attributes', () => {
        const doc = parseXml('<root xmlns:u="urn:x"><u:child val="1">hello</u:child></root>');
        expect(doc.tag).toBe('root');
        const child = doc.find('./child');
        expect(child?.text).toBe('hello');
        expect(child?.get('val')).toBe('1');
        expect(doc.findtext('.//child')).toBe('hello');
    });

    it('builds XML with a declaration and escapes text', () => {
        const xml = buildXml(
            's:Envelope',
            {
                '@_xmlns:s': 'http://schemas.xmlsoap.org/soap/envelope/',
                's:Body': {
                    title: 'A & B <C>'
                }
            },
            { declaration: true }
        );

        expect(xml).toContain('<?xml');
        expect(xml).toContain('s:Envelope');
        expect(xml).toContain('A &amp; B &lt;C&gt;');
    });

    it('rejects oversized payloads', () => {
        const xml = `<root>${'a'.repeat(MAX_XML_BYTES)}</root>`;
        expect(() => parseXml(xml)).toThrow('XML payload too large');
    });

    it('rejects invalid XML', () => {
        expect(() => parseXml('<root><oops></root>')).toThrow(/Invalid XML/);
    });
});
