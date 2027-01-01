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

export type MediaEvents = 'status' | 'loading' | 'playing' | 'paused' | 'stopped' | 'nomedia' | 'speedChanged';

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
}

export interface Protocol {
    protocol: string;
    network: string;
    contentFormat: string;
    additionalInfo: string;
}

export interface MediaRendererOptions {
    autoplay?: boolean;
    metadata?: Metadata;
    dlnaFeatures?: string;
    contentType?: string;
}
