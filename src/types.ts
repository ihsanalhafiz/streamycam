export interface CameraProfile {
  id: string;
  name: string;
  /** IP address or hostname of the camera */
  host: string;
  /** ONVIF control port (Tapo cameras use 2020, not 80) */
  onvifPort: number;
  /** RTSP streaming port */
  rtspPort: number;
  /** ONVIF / RTSP "camera account" username (set in the Tapo app under Advanced Settings > Camera Account) */
  username: string;
  password: string;
  /** RTSP stream path, e.g. "stream1" (HD) or "stream2" (SD) on Tapo cameras */
  streamPath: string;
}

export const DEFAULT_ONVIF_PORT = 2020;
export const DEFAULT_RTSP_PORT = 554;
export const DEFAULT_STREAM_PATH = 'stream1';

export function buildRtspUrl(camera: CameraProfile): string {
  const user = encodeURIComponent(camera.username);
  const pass = encodeURIComponent(camera.password);
  const auth = camera.username ? `${user}:${pass}@` : '';
  const path = camera.streamPath.replace(/^\/+/, '');
  return `rtsp://${auth}${camera.host}:${camera.rtspPort}/${path}`;
}

export function createCameraId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
