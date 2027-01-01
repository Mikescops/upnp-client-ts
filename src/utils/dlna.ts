import { DlnaAdditionalInfo, Protocol } from '../types';

/** Convert flag byte codes to a final flags string */
const toDlnaFlagString = (flags: number) => {
    const hex = (flags >>> 0).toString(16).toUpperCase().padStart(8, '0');
    return 'DLNA.ORG_FLAGS=' + hex + '000000000000000000000000';
};

const flagByteCodes = {
    /** Content source is the clock source during transport */
    DLNA_ORG_FLAG_SENDER_PACED: 0x80000000,
    /** Limited Operation: time-seek supported */
    DLNA_ORG_FLAG_TIME_BASED_SEEK: 1 << 30,
    /** Limited Operation: byte-seek supported */
    DLNA_ORG_FLAG_BYTE_BASED_SEEK: 1 << 29,
    /** Resource supports 'Container Playback' */
    DLNA_ORG_FLAG_PLAY_CONTAINER: 1 << 28,
    /** Content does not have a fixed beginning */
    DLNA_ORG_FLAG_S0_INCREASE: 1 << 27,
    /** Content does not have a fixed end */
    DLNA_ORG_FLAG_SN_INCREASE: 1 << 26,
    /** RTSP resource supports pausing of media transfer */
    DLNA_ORG_FLAG_RTSP_PAUSE: 1 << 25,
    /** Streaming transfer mode supported */
    DLNA_ORG_FLAG_STREAMING_TRANSFER_MODE: 1 << 24,
    /** Interactive transfer mode supported */
    DLNA_ORG_FLAG_INTERACTIVE_TRANSFER_MODE: 1 << 23,
    /** @deprecated Use DLNA_ORG_FLAG_INTERACTIVE_TRANSFER_MODE */
    DLNA_ORG_FLAG_INTERACTIVE_TRANSFERT_MODE: 1 << 23,
    /** Background transfer mode supported */
    DLNA_ORG_FLAG_BACKGROUND_TRANSFER_MODE: 1 << 22,
    /** @deprecated Use DLNA_ORG_FLAG_BACKGROUND_TRANSFER_MODE */
    DLNA_ORG_FLAG_BACKGROUND_TRANSFERT_MODE: 1 << 22,
    /** No content transfer when paused */
    DLNA_ORG_FLAG_CONNECTION_STALL: 1 << 21,
    /** DLNAv1.5 version flag  */
    DLNA_ORG_FLAG_DLNA_V15: 1 << 20
};

const defaultFlags = {
    DLNA_STREAMING_BYTE_BASED_FLAGS: toDlnaFlagString(
        flagByteCodes.DLNA_ORG_FLAG_DLNA_V15 |
            flagByteCodes.DLNA_ORG_FLAG_BYTE_BASED_SEEK |
            flagByteCodes.DLNA_ORG_FLAG_BACKGROUND_TRANSFER_MODE |
            flagByteCodes.DLNA_ORG_FLAG_STREAMING_TRANSFER_MODE
    ),
    DLNA_STREAMING_TIME_BASED_FLAGS: toDlnaFlagString(
        flagByteCodes.DLNA_ORG_FLAG_DLNA_V15 |
            flagByteCodes.DLNA_ORG_FLAG_TIME_BASED_SEEK |
            flagByteCodes.DLNA_ORG_FLAG_BACKGROUND_TRANSFER_MODE |
            flagByteCodes.DLNA_ORG_FLAG_STREAMING_TRANSFER_MODE
    ),
    DLNA_ORIGIN_FLAGS: toDlnaFlagString(
        flagByteCodes.DLNA_ORG_FLAG_DLNA_V15 |
            flagByteCodes.DLNA_ORG_FLAG_CONNECTION_STALL |
            flagByteCodes.DLNA_ORG_FLAG_INTERACTIVE_TRANSFER_MODE
    )
};

export const DLNA_ORG_PN = {
    MP3: 'MP3',
    MP3X: 'MP3',
    AAC_ISO: 'AAC_ISO',
    AAC_ISO_320: 'AAC_ISO_320',
    FLAC: 'FLAC',
    LPCM: 'LPCM',
    LPCM_LOW: 'LPCM',
    JPEG_SM: 'JPEG_SM',
    JPEG_MED: 'JPEG_MED',
    JPEG_LRG: 'JPEG_LRG',
    MPEG_PS_NTSC: 'MPEG_PS_NTSC',
    MPEG_PS_PAL: 'MPEG_PS_PAL',
    AVC_MP4_BL_CIF15_AAC_520: 'AVC_MP4_BL_CIF15_AAC_520'
} as const;

type SeekMode = 'none' | 'time' | 'range' | 'both';

const MIME_ALIASES: Record<string, string> = {
    'audio/mp3': 'audio/mpeg',
    'audio/x-mpeg': 'audio/mpeg',
    'audio/x-flac': 'audio/flac',
    'audio/x-wav': 'audio/wav'
};

const getDlnaSeekModeFeature = (seekMode: SeekMode) => {
    let feature = 'DLNA.ORG_OP=';

    switch (seekMode) {
        case 'none':
        default:
            feature += '00';
            break;
        case 'range':
            feature += '01';
            break;
        case 'time':
            feature += '10';
            break;
        case 'both':
            feature += '11';
            break;
    }

    return feature;
};

const getDlnaTranscodeFeature = (transcodeEnabled: boolean) => {
    return 'DLNA.ORG_CI=' + (transcodeEnabled ? '1' : '0');
};

export const getDlnaProfileFeature = (pn: string) => `DLNA.ORG_PN=${pn}`;

export const getDlnaPlaySpeedFeature = (speeds: Array<string | number>) =>
    'DLNA.ORG_PS=' + speeds.map(String).join(',');

export interface BuildDlnaFourthFieldOptions {
    pn?: string;
    seekMode?: SeekMode;
    transcode?: boolean;
    playSpeeds?: Array<string | number>;
    flags?: string | number;
}

export const buildDlnaFourthField = (options: BuildDlnaFourthFieldOptions = {}): string => {
    const parts: string[] = [];
    if (options.pn) {
        parts.push(getDlnaProfileFeature(options.pn));
    }
    parts.push(getDlnaSeekModeFeature(options.seekMode ?? 'none'));
    parts.push(getDlnaTranscodeFeature(options.transcode ?? false));
    if (options.playSpeeds && options.playSpeeds.length > 0) {
        parts.push(getDlnaPlaySpeedFeature(options.playSpeeds));
    }
    if (typeof options.flags === 'number') {
        parts.push(toDlnaFlagString(options.flags));
    } else if (options.flags) {
        parts.push(options.flags.startsWith('DLNA.ORG_FLAGS=') ? options.flags : `DLNA.ORG_FLAGS=${options.flags}`);
    }
    return parts.join(';');
};

export const parseDlnaAdditionalInfo = (info: string): DlnaAdditionalInfo => {
    const result: DlnaAdditionalInfo = {};
    if (!info || info === '*') {
        return result;
    }

    const pattern = /DLNA\.ORG_(PN|OP|CI|PS|FLAGS)=([^:;]+)/gi;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(info)) !== null) {
        const key = match[1]?.toUpperCase();
        const value = match[2];
        if (!key || value === undefined) {
            continue;
        }
        if (key === 'PN') result.pn = value;
        else if (key === 'OP') result.op = value;
        else if (key === 'CI') result.ci = value;
        else if (key === 'PS') result.ps = value;
        else if (key === 'FLAGS') result.flags = value;
    }

    return result;
};

export const parseProtocolInfo = (line: string): Protocol => {
    const [protocol = '', network = '', contentFormat = '', ...rest] = line.split(':');
    const additionalInfo = rest.join(':');
    return {
        protocol,
        network,
        contentFormat,
        additionalInfo,
        dlna: parseDlnaAdditionalInfo(additionalInfo)
    };
};

const normalizeMime = (mime: string) => MIME_ALIASES[mime.toLowerCase()] ?? mime.toLowerCase();

const fieldMatch = (a: string, b: string) => !a || !b || a === '*' || b === '*' || a.toLowerCase() === b.toLowerCase();

export const matchesSink = (protocolInfo: string, sink: string | Protocol[]): boolean => {
    const source = parseProtocolInfo(protocolInfo);
    const sinks: Protocol[] = typeof sink === 'string' ? sink.split(',').filter(Boolean).map(parseProtocolInfo) : sink;

    if (sinks.length === 0) {
        return true;
    }

    return sinks.some((entry) => {
        if (!fieldMatch(source.protocol, entry.protocol)) {
            return false;
        }
        if (!fieldMatch(source.network, entry.network)) {
            return false;
        }
        if (source.contentFormat && entry.contentFormat) {
            if (source.contentFormat !== '*' && entry.contentFormat !== '*') {
                if (normalizeMime(source.contentFormat) !== normalizeMime(entry.contentFormat)) {
                    return false;
                }
            }
        }
        const sourcePn = source.dlna.pn;
        const sinkPn = entry.dlna.pn;
        if (sourcePn && sinkPn && sourcePn !== '*' && sinkPn !== '*' && sourcePn !== sinkPn) {
            return false;
        }
        return true;
    });
};

export const dlnaHelpers = {
    defaultFlags,
    flagByteCodes,
    getDlnaSeekModeFeature,
    getDlnaTranscodeFeature,
    toDlnaFlagString,
    getDlnaProfileFeature,
    getDlnaPlaySpeedFeature,
    buildDlnaFourthField,
    parseDlnaAdditionalInfo,
    parseProtocolInfo,
    matchesSink,
    profiles: DLNA_ORG_PN
};
