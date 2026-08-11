import * as SecureStore from 'expo-secure-store';
import { CameraProfile } from '../types';

// All camera profiles (including credentials) live in SecureStore so they are
// encrypted at rest by the OS keychain/keystore instead of sitting in plain
// AsyncStorage. Each camera is its own entry so the payload per key stays
// small; an index entry tracks which ids exist.

const INDEX_KEY = 'streamycam_camera_index';
const cameraKey = (id: string) => `streamycam_camera_${id}`;

async function getIndex(): Promise<string[]> {
  const raw = await SecureStore.getItemAsync(INDEX_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function setIndex(ids: string[]): Promise<void> {
  await SecureStore.setItemAsync(INDEX_KEY, JSON.stringify(ids));
}

export async function listCameras(): Promise<CameraProfile[]> {
  const ids = await getIndex();
  const cameras = await Promise.all(
    ids.map(async (id) => {
      const raw = await SecureStore.getItemAsync(cameraKey(id));
      if (!raw) return null;
      try {
        return JSON.parse(raw) as CameraProfile;
      } catch {
        return null;
      }
    })
  );
  return cameras.filter((c): c is CameraProfile => c !== null);
}

export async function getCamera(id: string): Promise<CameraProfile | null> {
  const raw = await SecureStore.getItemAsync(cameraKey(id));
  return raw ? (JSON.parse(raw) as CameraProfile) : null;
}

export async function saveCamera(camera: CameraProfile): Promise<void> {
  const ids = await getIndex();
  if (!ids.includes(camera.id)) {
    await setIndex([...ids, camera.id]);
  }
  await SecureStore.setItemAsync(cameraKey(camera.id), JSON.stringify(camera));
}

export async function deleteCamera(id: string): Promise<void> {
  const ids = await getIndex();
  await setIndex(ids.filter((existing) => existing !== id));
  await SecureStore.deleteItemAsync(cameraKey(id));
}
