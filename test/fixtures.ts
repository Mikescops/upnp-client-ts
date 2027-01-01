export const DEVICE_DESCRIPTION_XML = `<?xml version="1.0"?>
<root xmlns="urn:schemas-upnp-org:device-1-0">
  <device>
    <deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType>
    <friendlyName>Test Renderer</friendlyName>
    <manufacturer>Pixelswap</manufacturer>
    <manufacturerURL>https://pixelswap.fr</manufacturerURL>
    <modelName>TestModel</modelName>
    <modelNumber>1</modelNumber>
    <modelDescription>A test media renderer</modelDescription>
    <UDN>uuid:test-device</UDN>
    <iconList>
      <icon>
        <mimetype>image/png</mimetype>
        <width>48</width>
        <height>48</height>
        <depth>24</depth>
        <url>/icon.png</url>
      </icon>
    </iconList>
    <serviceList>
      <service>
        <serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType>
        <serviceId>urn:upnp-org:serviceId:AVTransport</serviceId>
        <SCPDURL>/AVTransport/scpd.xml</SCPDURL>
        <controlURL>/AVTransport/control</controlURL>
        <eventSubURL>/AVTransport/event</eventSubURL>
      </service>
      <service>
        <serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType>
        <serviceId>urn:upnp-org:serviceId:RenderingControl</serviceId>
        <SCPDURL>/RenderingControl/scpd.xml</SCPDURL>
        <controlURL>/RenderingControl/control</controlURL>
        <eventSubURL>/RenderingControl/event</eventSubURL>
      </service>
      <service>
        <serviceType>urn:schemas-upnp-org:service:ConnectionManager:1</serviceType>
        <serviceId>urn:upnp-org:serviceId:ConnectionManager</serviceId>
        <SCPDURL>/ConnectionManager/scpd.xml</SCPDURL>
        <controlURL>/ConnectionManager/control</controlURL>
        <eventSubURL>/ConnectionManager/event</eventSubURL>
      </service>
    </serviceList>
  </device>
</root>`;

const argumentXml = (name: string, direction: 'in' | 'out') =>
    `<argument><name>${name}</name><direction>${direction}</direction><relatedStateVariable>${name}</relatedStateVariable></argument>`;

export const buildScpd = (actions: Record<string, { inputs?: string[]; outputs?: string[] }>): string => {
    const actionXml = Object.entries(actions)
        .map(([name, def]) => {
            const args = [
                ...(def.inputs ?? []).map((input) => argumentXml(input, 'in')),
                ...(def.outputs ?? []).map((output) => argumentXml(output, 'out'))
            ].join('');
            return `<action><name>${name}</name><argumentList>${args}</argumentList></action>`;
        })
        .join('');

    return `<?xml version="1.0"?>
<scpd xmlns="urn:schemas-upnp-org:service-1-0">
  <actionList>${actionXml}</actionList>
  <serviceStateTable>
    <stateVariable sendEvents="no">
      <name>A_ARG_TYPE_InstanceID</name>
      <dataType>ui4</dataType>
      <allowedValueList>
        <allowedValue>0</allowedValue>
      </allowedValueList>
      <defaultValue>0</defaultValue>
    </stateVariable>
  </serviceStateTable>
</scpd>`;
};

export const AVTRANSPORT_SCPD = buildScpd({
    GetPositionInfo: { inputs: ['InstanceID'], outputs: ['Track', 'RelTime', 'AbsTime', 'RelCount', 'TrackDuration'] },
    GetMediaInfo: { inputs: ['InstanceID'], outputs: ['NrTracks', 'MediaDuration', 'CurrentURI'] },
    SetAVTransportURI: { inputs: ['InstanceID', 'CurrentURI', 'CurrentURIMetaData'] },
    SetNextAVTransportURI: { inputs: ['InstanceID', 'NextURI', 'NextURIMetaData'] },
    Play: { inputs: ['InstanceID', 'Speed'] },
    Pause: { inputs: ['InstanceID'] },
    Stop: { inputs: ['InstanceID'] },
    Next: { inputs: ['InstanceID'] },
    Previous: { inputs: ['InstanceID'] },
    Seek: { inputs: ['InstanceID', 'Unit', 'Target'] },
    GetTransportInfo: {
        inputs: ['InstanceID'],
        outputs: ['CurrentTransportState', 'CurrentTransportStatus', 'CurrentSpeed']
    },
    GetDeviceCapabilities: { inputs: ['InstanceID'], outputs: ['PlayMedia', 'RecMedia', 'RecQualityModes'] },
    GetTransportSettings: { inputs: ['InstanceID'], outputs: ['PlayMode', 'RecQualityMode'] },
    GetCurrentTransportActions: { inputs: ['InstanceID'], outputs: ['Actions'] },
    SetPlayMode: { inputs: ['InstanceID', 'NewPlayMode'] }
});

export const RENDERING_SCPD = buildScpd({
    GetVolume: { inputs: ['InstanceID', 'Channel'], outputs: ['CurrentVolume'] },
    SetVolume: { inputs: ['InstanceID', 'Channel', 'DesiredVolume'] },
    GetMute: { inputs: ['InstanceID', 'Channel'], outputs: ['CurrentMute'] },
    SetMute: { inputs: ['InstanceID', 'Channel', 'DesiredMute'] },
    GetVolumeDB: { inputs: ['InstanceID', 'Channel'], outputs: ['CurrentVolume'] },
    SetVolumeDB: { inputs: ['InstanceID', 'Channel', 'DesiredVolume'] },
    GetVolumeDBRange: { inputs: ['InstanceID', 'Channel'], outputs: ['MinValue', 'MaxValue'] },
    GetLoudness: { inputs: ['InstanceID', 'Channel'], outputs: ['CurrentLoudness'] },
    SetLoudness: { inputs: ['InstanceID', 'Channel', 'DesiredLoudness'] },
    ListPresets: { inputs: ['InstanceID'], outputs: ['CurrentPresetNameList'] },
    SelectPreset: { inputs: ['InstanceID', 'PresetName'] }
});

export const CONNECTION_SCPD = buildScpd({
    GetProtocolInfo: { outputs: ['Source', 'Sink'] },
    PrepareForConnection: {
        inputs: ['RemoteProtocolInfo', 'PeerConnectionManager', 'PeerConnectionID', 'Direction'],
        outputs: ['ConnectionID', 'AVTransportID', 'RcsID']
    },
    ConnectionComplete: { inputs: ['ConnectionID'] },
    GetCurrentConnectionIDs: { outputs: ['ConnectionIDs'] },
    GetCurrentConnectionInfo: {
        inputs: ['ConnectionID'],
        outputs: [
            'RcsID',
            'AVTransportID',
            'ProtocolInfo',
            'PeerConnectionManager',
            'PeerConnectionID',
            'Direction',
            'Status'
        ]
    }
});

export const DEVICE_DESCRIPTION_DLNA_XML = `<?xml version="1.0"?>
<root xmlns="urn:schemas-upnp-org:device-1-0" xmlns:dlna="urn:schemas-dlna-org:device-1-0">
  <URLBase>http://192.168.1.80:1400/</URLBase>
  <dlna:X_DLNADOC>DMR-1.50</dlna:X_DLNADOC>
  <device>
    <deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType>
    <friendlyName>DLNA TV</friendlyName>
    <manufacturer>Pixelswap</manufacturer>
    <manufacturerURL>https://pixelswap.fr</manufacturerURL>
    <modelName>TV</modelName>
    <modelNumber>1</modelNumber>
    <modelDescription>A nested DLNA renderer</modelDescription>
    <UDN>uuid:dlna-tv</UDN>
    <dlna:X_DLNADOC>DMR-1.50</dlna:X_DLNADOC>
    <dlna:X_DLNACAP>av-upload,image-upload,audio-upload</dlna:X_DLNACAP>
    <serviceList>
      <service>
        <serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType>
        <serviceId>urn:upnp-org:serviceId:AVTransport</serviceId>
        <SCPDURL>/AVTransport/scpd.xml</SCPDURL>
        <controlURL>/AVTransport/control</controlURL>
        <eventSubURL>/AVTransport/event</eventSubURL>
      </service>
    </serviceList>
    <deviceList>
      <device>
        <deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType>
        <friendlyName>Embedded Renderer</friendlyName>
        <serviceList>
          <service>
            <serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType>
            <serviceId>urn:upnp-org:serviceId:RenderingControl</serviceId>
            <SCPDURL>/RenderingControl/scpd.xml</SCPDURL>
            <controlURL>/RenderingControl/control</controlURL>
            <eventSubURL>/RenderingControl/event</eventSubURL>
          </service>
        </serviceList>
      </device>
    </deviceList>
  </device>
</root>`;

export const SOAP_FAULT_XML = `<?xml version="1.0"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
  <s:Body>
    <s:Fault>
      <faultcode>s:Client</faultcode>
      <faultstring>UPnPError</faultstring>
      <detail>
        <UPnPError xmlns="urn:schemas-upnp-org:control-1-0">
          <errorCode>701</errorCode>
          <errorDescription>Transition not available</errorDescription>
        </UPnPError>
      </detail>
    </s:Fault>
  </s:Body>
</s:Envelope>`;

export const SOAP_FAULT_MISSING_CODE_XML = `<?xml version="1.0"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
  <s:Body>
    <s:Fault>
      <detail>
        <UPnPError xmlns="urn:schemas-upnp-org:control-1-0"></UPnPError>
      </detail>
    </s:Fault>
  </s:Body>
</s:Envelope>`;

export const SOAP_FAULT_UNKNOWN_CODE_XML = `<?xml version="1.0"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
  <s:Body>
    <s:Fault>
      <detail>
        <UPnPError xmlns="urn:schemas-upnp-org:control-1-0">
          <errorCode>999</errorCode>
          <errorDescription>Custom device error</errorDescription>
        </UPnPError>
      </detail>
    </s:Fault>
  </s:Body>
</s:Envelope>`;

export const LAST_CHANGE_NOTIFY_XML = `<?xml version="1.0"?>
<e:propertyset xmlns:e="urn:schemas-upnp-org:event-1-0">
  <e:property>
    <LastChange>&lt;Event xmlns="urn:schemas-upnp-org:metadata-1-0/AVT/"&gt;&lt;InstanceID val="0"&gt;&lt;TransportState val="PLAYING"/&gt;&lt;TransportPlaySpeed val="1"/&gt;&lt;/InstanceID&gt;&lt;/Event&gt;</LastChange>
  </e:property>
</e:propertyset>`;

export const LAST_CHANGE_RECORDING_XML = `<?xml version="1.0"?>
<e:propertyset xmlns:e="urn:schemas-upnp-org:event-1-0">
  <e:property>
    <LastChange>&lt;Event xmlns="urn:schemas-upnp-org:metadata-1-0/AVT/"&gt;&lt;InstanceID val="0"&gt;&lt;TransportState val="RECORDING"/&gt;&lt;/InstanceID&gt;&lt;/Event&gt;</LastChange>
  </e:property>
</e:propertyset>`;

export const PROPERTYSET_NOTIFY_XML = `<?xml version="1.0"?>
<e:propertyset xmlns:e="urn:schemas-upnp-org:event-1-0">
  <e:property>
    <SystemUpdateID>12</SystemUpdateID>
  </e:property>
</e:propertyset>`;

export const soapSuccess = (action: string, fields: Record<string, string> = {}): string => {
    const inner = Object.entries(fields)
        .map(([key, value]) => `<${key}>${value}</${key}>`)
        .join('');
    return `<?xml version="1.0"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
  <s:Body>
    <u:${action}Response xmlns:u="urn:schemas-upnp-org:service:AVTransport:1">${inner}</u:${action}Response>
  </s:Body>
</s:Envelope>`;
};
