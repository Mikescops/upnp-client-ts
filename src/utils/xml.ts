import { XMLBuilder, XMLParser, XMLValidator } from 'fast-xml-parser';

export const MAX_XML_BYTES = 1_000_000;

export class XmlNode {
    constructor(
        public readonly tag: string,
        public readonly attributes: Record<string, string>,
        public readonly text: string,
        public readonly children: XmlNode[]
    ) {}

    get(attr: string): string | undefined {
        return this.attributes[attr];
    }

    find(path: string): XmlNode | null {
        return this.findall(path)[0] ?? null;
    }

    findtext(path: string): string | null {
        const node = this.find(path);
        return node ? node.text : null;
    }

    findall(path: string): XmlNode[] {
        const trimmed = path.replace(/^\./, '');
        if (trimmed.startsWith('//')) {
            const rest = trimmed.slice(2);
            if (rest.includes('/')) {
                const [head, ...tail] = rest.split('/');
                return this.descendants(head ?? '*').flatMap((node) => node.walk(tail));
            }
            return this.descendants(rest || '*');
        }
        const relative = trimmed.startsWith('/') ? trimmed.slice(1) : trimmed;
        if (!relative) {
            return [this];
        }
        return this.walk(relative.split('/'));
    }

    private walk(parts: string[]): XmlNode[] {
        if (parts.length === 0) {
            return [this];
        }
        const [head, ...rest] = parts;
        const next = head === '*' ? this.children : this.children.filter((child) => child.tag === head);
        if (rest.length === 0) {
            return next;
        }
        return next.flatMap((child) => child.walk(rest));
    }

    private descendants(name: string): XmlNode[] {
        const matches: XmlNode[] = [];
        const visit = (node: XmlNode) => {
            for (const child of node.children) {
                if (name === '*' || child.tag === name) {
                    matches.push(child);
                }
                visit(child);
            }
        };
        visit(this);
        return matches;
    }
}

const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    textNodeName: '#text',
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
    ignoreDeclaration: true,
    removeNSPrefix: true,
    processEntities: true
});

const builder = new XMLBuilder({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    textNodeName: '#text',
    suppressEmptyNode: false,
    processEntities: true
});

const scalarToString = (value: unknown): string => {
    if (
        typeof value === 'string' ||
        typeof value === 'number' ||
        typeof value === 'boolean' ||
        typeof value === 'bigint'
    ) {
        return String(value);
    }
    return '';
};

function toNode(value: unknown, tag: string): XmlNode {
    if (value === null || value === undefined) {
        return new XmlNode(tag, {}, '', []);
    }
    if (typeof value !== 'object') {
        return new XmlNode(tag, {}, scalarToString(value), []);
    }

    const obj = value as Record<string, unknown>;
    const attributes: Record<string, string> = {};
    const children: XmlNode[] = [];
    let text = '';

    for (const [key, val] of Object.entries(obj)) {
        if (key.startsWith('@_')) {
            attributes[key.slice(2)] = scalarToString(val);
            continue;
        }
        if (key === '#text') {
            text = scalarToString(val);
            continue;
        }
        const items = Array.isArray(val) ? val : [val];
        for (const item of items) {
            children.push(toNode(item, key));
        }
    }

    return new XmlNode(tag, attributes, text, children);
}

export const parseXml = (xml: string): XmlNode => {
    if (Buffer.byteLength(xml, 'utf8') > MAX_XML_BYTES) {
        throw new Error('XML payload too large');
    }

    const validation = XMLValidator.validate(xml);
    if (validation !== true) {
        throw new Error(`Invalid XML: ${validation.err.msg}`);
    }

    const parsed: unknown = parser.parse(xml);
    if (typeof parsed !== 'object' || parsed === null) {
        throw new Error('Empty XML document');
    }

    const entries = Object.entries(parsed as Record<string, unknown>).filter(
        ([key]) => key !== '#text' && key !== '?xml' && !key.startsWith('@_')
    );
    if (entries.length === 0) {
        throw new Error('Empty XML document');
    }

    const [rootTag, rootValue] = entries[0];
    return toNode(rootValue, rootTag);
};

export const buildXml = (
    rootTag: string,
    node: Record<string, unknown>,
    options?: { declaration?: boolean }
): string => {
    const document = options?.declaration
        ? {
              '?xml': {
                  '@_version': '1.0',
                  '@_encoding': 'UTF-8'
              },
              [rootTag]: node
          }
        : { [rootTag]: node };

    return builder.build(document);
};
