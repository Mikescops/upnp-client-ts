import { DlnaTransferMode } from '../types';
import { parseDlnaAdditionalInfo, parseProtocolInfo } from './dlna';

const fourthFieldFrom = (protocolInfoOrField: string): string => {
    const colons = protocolInfoOrField.split(':');
    if (colons.length >= 4) {
        return colons.slice(3).join(':');
    }
    return protocolInfoOrField;
};

export const getDlnaContentFeatures = (fourthField: string, options?: { includePn?: boolean }): string => {
    const field = fourthFieldFrom(fourthField);
    const parsed = parseDlnaAdditionalInfo(field);
    const parts: string[] = [];

    if (options?.includePn && parsed.pn) {
        parts.push(`DLNA.ORG_PN=${parsed.pn}`);
    }
    if (parsed.op) {
        parts.push(`DLNA.ORG_OP=${parsed.op}`);
    }
    if (parsed.ci) {
        parts.push(`DLNA.ORG_CI=${parsed.ci}`);
    }
    if (parsed.ps) {
        parts.push(`DLNA.ORG_PS=${parsed.ps}`);
    }
    if (parsed.flags) {
        parts.push(`DLNA.ORG_FLAGS=${parsed.flags}`);
    }

    return parts.join(';');
};

export const getDlnaTransferMode = (mode: DlnaTransferMode = 'Streaming'): DlnaTransferMode => mode;

export const wantsDlnaContentFeatures = (reqHeaders: Record<string, string | string[] | undefined>): boolean => {
    const entry = Object.entries(reqHeaders).find(([key]) => key.toLowerCase() === 'getcontentfeatures.dlna.org');
    const value = entry?.[1];
    const raw = Array.isArray(value) ? value[0] : value;
    return String(raw ?? '').trim() === '1';
};

export interface BuildDlnaMediaHeadersOptions {
    protocolInfo?: string;
    fourthField?: string;
    transferMode?: DlnaTransferMode;
    contentType?: string;
    includePn?: boolean;
}

export const buildDlnaMediaHeaders = (options: BuildDlnaMediaHeadersOptions = {}): Record<string, string> => {
    const headers: Record<string, string> = {
        'transferMode.dlna.org': getDlnaTransferMode(options.transferMode ?? 'Streaming')
    };

    if (options.contentType) {
        headers['Content-Type'] = options.contentType;
    }

    const fourthField =
        options.fourthField ?? (options.protocolInfo ? parseProtocolInfo(options.protocolInfo).additionalInfo : '');

    if (fourthField) {
        const features = getDlnaContentFeatures(fourthField, { includePn: options.includePn });
        if (features) {
            headers['contentFeatures.dlna.org'] = features;
        }
    }

    return headers;
};
