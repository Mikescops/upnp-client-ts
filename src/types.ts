export interface Icon {
    mimetype: string;
    width: string;
    height: string;
    depth: string;
    url: string;
}

export interface Service {
    serviceType: string;
    serviceId: string;
    SCPDURL: string;
    controlURL: string;
    eventSubURL: string;
}

export interface DeviceDescription {
    icons: Icon[];
    services: Record<string, Service>;
    deviceType: string;
    friendlyName: string;
    manufacturer: string;
    manufacturerURL: string;
    modelName: string;
    modelNumber: string;
    modelDescription: string;
    UDN: string;
    URLBase?: string;
    dlnaDocs: string[];
    dlnaCaps: string[];
    isDlnaDmr: boolean;
}

export interface Action {
    inputs: ActionArgument[];
    outputs: ActionArgument[];
}

export interface ActionArgument {
    name: string;
    direction: string;
    relatedStateVariable: string;
}

export interface StateVariable {
    dataType: string;
    sendEvents: string;
    allowedValues: string[];
    defaultValue?: string;
}

export interface ServiceDescription {
    actions: Record<string, Action>;
    stateVariables: Record<string, StateVariable>;
}

export interface Subscription {
    sid: string;
    url: string;
    timer: NodeJS.Timeout;
    listeners: Listener[];
}

export type UpnpEvent = Record<string, string | number>;

export type UpnpClientResponse = Record<string, string>;

export type Listener = (event: UpnpEvent) => void;

export type MediaEvents =
    | 'status'
    | 'loading'
    | 'playing'
    | 'paused'
    | 'stopped'
    | 'nomedia'
    | 'speedChanged'
    | 'recording'
    | 'pausedRecording';

export interface Metadata {
    title?: string;
    type?: 'audio' | 'video' | 'image';
    url?: string;
    creator?: string;
    artist?: string;
    album?: string;
    albumArtURI?: string;
    genre?: string;
    subtitlesUrl?: string;
    protocolInfo?: string;
    duration?: string | number;
    size?: number;
    bitrate?: number;
    sampleFrequency?: number;
    nrAudioChannels?: number;
    resolution?: string;
}

export interface DlnaAdditionalInfo {
    pn?: string;
    op?: string;
    ci?: string;
    ps?: string;
    flags?: string;
}

export interface Protocol {
    protocol: string;
    network: string;
    contentFormat: string;
    additionalInfo: string;
    dlna: DlnaAdditionalInfo;
}

export interface MediaRendererOptions {
    autoplay?: boolean;
    metadata?: Metadata;
    dlnaFeatures?: string;
    contentType?: string;
    skipProtocolMatch?: boolean;
}

export type SeekUnit = 'REL_TIME' | 'TRACK_NR' | 'ABS_TIME';

export type PlayMode = 'NORMAL' | 'REPEAT_ONE' | 'REPEAT_ALL' | 'RANDOM' | 'SHUFFLE' | 'INTRO';

export type DlnaTransferMode = 'Streaming' | 'Interactive' | 'Background';

export interface DiscoveredDevice {
    location: string;
    usn?: string;
    server?: string;
    st?: string;
    nt?: string;
    nts?: string;
    description?: DeviceDescription;
    dlnaDocs?: string[];
    dlnaCaps?: string[];
    isDlnaDmr?: boolean;
}

export interface DiscoverMediaRenderersOptions {
    timeoutMs?: number;
    st?: string | string[];
    mx?: number;
}

export interface VolumeDbRange {
    min: number;
    max: number;
}
