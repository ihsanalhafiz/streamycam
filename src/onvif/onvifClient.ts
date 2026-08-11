import { CameraProfile } from '../types';
import { escapeXml, soapCall } from './soap';

export type PanTiltDirection =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'upleft'
  | 'upright'
  | 'downleft'
  | 'downright';

const PAN_TILT_VECTORS: Record<PanTiltDirection, { x: number; y: number }> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  up: { x: 0, y: 1 },
  down: { x: 0, y: -1 },
  upleft: { x: -1, y: 1 },
  upright: { x: 1, y: 1 },
  downleft: { x: -1, y: -1 },
  downright: { x: 1, y: -1 },
};

export interface OnvifPreset {
  token: string;
  name: string;
}

export interface OnvifSession {
  camera: CameraProfile;
  deviceServiceUrl: string;
  mediaXAddr: string;
  ptzXAddr: string;
  profileToken: string;
  ptzSupported: boolean;
}

function deviceServiceUrl(camera: CameraProfile): string {
  return `http://${camera.host}:${camera.onvifPort}/onvif/device_service`;
}

function toArray<T>(value: T | T[] | undefined | null): T[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

/**
 * Connects to the camera's ONVIF service: discovers the Media/PTZ service
 * addresses via GetCapabilities, then picks the first media profile to use
 * for both streaming and PTZ commands.
 */
export async function connect(camera: CameraProfile): Promise<OnvifSession> {
  const devUrl = deviceServiceUrl(camera);
  const creds = { username: camera.username, password: camera.password };

  const capsBody = await soapCall(
    devUrl,
    `<tds:GetCapabilities xmlns:tds="http://www.onvif.org/ver10/device/wsdl"><tds:Category>All</tds:Category></tds:GetCapabilities>`,
    creds
  );
  const capabilities = capsBody?.GetCapabilitiesResponse?.Capabilities;
  const mediaXAddr: string = capabilities?.Media?.XAddr ?? devUrl;
  const ptzXAddr: string = capabilities?.PTZ?.XAddr ?? devUrl;
  const ptzSupported = Boolean(capabilities?.PTZ?.XAddr);

  const profilesBody = await soapCall(
    mediaXAddr,
    `<trt:GetProfiles xmlns:trt="http://www.onvif.org/ver10/media/wsdl"/>`,
    creds
  );
  const profiles = toArray(profilesBody?.GetProfilesResponse?.Profiles);
  const profileToken = profiles[0]?.['@_token'];
  if (!profileToken) {
    throw new Error('The camera did not report any media profiles.');
  }

  return { camera, deviceServiceUrl: devUrl, mediaXAddr, ptzXAddr, profileToken, ptzSupported };
}

export async function ptzContinuousMove(
  session: OnvifSession,
  direction: PanTiltDirection,
  speed = 0.5
): Promise<void> {
  const v = PAN_TILT_VECTORS[direction];
  const x = (v.x * speed).toFixed(2);
  const y = (v.y * speed).toFixed(2);
  const creds = { username: session.camera.username, password: session.camera.password };
  await soapCall(
    session.ptzXAddr,
    `<tptz:ContinuousMove xmlns:tptz="http://www.onvif.org/ver20/ptz/wsdl">
      <tptz:ProfileToken>${escapeXml(session.profileToken)}</tptz:ProfileToken>
      <tptz:Velocity>
        <tt:PanTilt xmlns:tt="http://www.onvif.org/ver10/schema" x="${x}" y="${y}" space="http://www.onvif.org/ver10/tptz/PanTiltSpaces/VelocityGenericSpace"/>
      </tptz:Velocity>
      <tptz:Timeout>PT2S</tptz:Timeout>
    </tptz:ContinuousMove>`,
    creds
  );
}

export async function ptzStop(session: OnvifSession): Promise<void> {
  const creds = { username: session.camera.username, password: session.camera.password };
  await soapCall(
    session.ptzXAddr,
    `<tptz:Stop xmlns:tptz="http://www.onvif.org/ver20/ptz/wsdl">
      <tptz:ProfileToken>${escapeXml(session.profileToken)}</tptz:ProfileToken>
      <tptz:PanTilt>true</tptz:PanTilt>
      <tptz:Zoom>true</tptz:Zoom>
    </tptz:Stop>`,
    creds
  );
}

export async function getPresets(session: OnvifSession): Promise<OnvifPreset[]> {
  const creds = { username: session.camera.username, password: session.camera.password };
  const body = await soapCall(
    session.ptzXAddr,
    `<tptz:GetPresets xmlns:tptz="http://www.onvif.org/ver20/ptz/wsdl"><tptz:ProfileToken>${escapeXml(
      session.profileToken
    )}</tptz:ProfileToken></tptz:GetPresets>`,
    creds
  );
  const presets = toArray(body?.GetPresetsResponse?.Preset);
  return presets
    .map((p: any) => ({ token: p?.['@_token'], name: p?.Name ?? p?.['@_token'] }))
    .filter((p): p is OnvifPreset => Boolean(p.token));
}

export async function gotoPreset(session: OnvifSession, presetToken: string): Promise<void> {
  const creds = { username: session.camera.username, password: session.camera.password };
  await soapCall(
    session.ptzXAddr,
    `<tptz:GotoPreset xmlns:tptz="http://www.onvif.org/ver20/ptz/wsdl">
      <tptz:ProfileToken>${escapeXml(session.profileToken)}</tptz:ProfileToken>
      <tptz:PresetToken>${escapeXml(presetToken)}</tptz:PresetToken>
    </tptz:GotoPreset>`,
    creds
  );
}

export async function setPreset(session: OnvifSession, presetName: string): Promise<string | undefined> {
  const creds = { username: session.camera.username, password: session.camera.password };
  const body = await soapCall(
    session.ptzXAddr,
    `<tptz:SetPreset xmlns:tptz="http://www.onvif.org/ver20/ptz/wsdl">
      <tptz:ProfileToken>${escapeXml(session.profileToken)}</tptz:ProfileToken>
      <tptz:PresetName>${escapeXml(presetName)}</tptz:PresetName>
    </tptz:SetPreset>`,
    creds
  );
  return body?.SetPresetResponse?.PresetToken;
}

export async function removePreset(session: OnvifSession, presetToken: string): Promise<void> {
  const creds = { username: session.camera.username, password: session.camera.password };
  await soapCall(
    session.ptzXAddr,
    `<tptz:RemovePreset xmlns:tptz="http://www.onvif.org/ver20/ptz/wsdl">
      <tptz:ProfileToken>${escapeXml(session.profileToken)}</tptz:ProfileToken>
      <tptz:PresetToken>${escapeXml(presetToken)}</tptz:PresetToken>
    </tptz:RemovePreset>`,
    creds
  );
}
