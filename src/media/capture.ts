import { Directory, File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';

const ALBUM_NAME = 'StreamyCam';

function sanitize(name: string): string {
  return name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'camera';
}

/** Converts an expo-file-system `file://` URI to the bare path VLC's native snapshot/record calls expect. */
function toNativePath(uri: string): string {
  return uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
}

/** Picks a destination file for a snapshot. VLC writes the JPEG directly to this path. */
export function snapshotTargetPath(cameraName: string): { uri: string; nativePath: string } {
  const dir = new Directory(Paths.cache, 'streamycam-snapshots');
  dir.create({ intermediates: true, idempotent: true });
  const file = new File(dir, `${sanitize(cameraName)}-${Date.now()}.jpg`);
  return { uri: file.uri, nativePath: toNativePath(file.uri) };
}

/**
 * Picks a destination *directory* for a recording. VLC records to a
 * filename of its own choosing inside this folder and reports the final
 * path back via the player's `onRecordingCreated` callback.
 */
export function recordingTargetDir(): { nativePath: string } {
  const dir = new Directory(Paths.cache, 'streamycam-recordings');
  dir.create({ intermediates: true, idempotent: true });
  return { nativePath: toNativePath(dir.uri) };
}

/** Saves a local file (snapshot or finished recording) into a "StreamyCam" album in the device gallery. */
export async function saveToGallery(localPath: string): Promise<void> {
  const permission = await MediaLibrary.requestPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Photo library permission was not granted.');
  }
  const uri = localPath.startsWith('file://') ? localPath : `file://${localPath}`;

  const existingAlbum = await MediaLibrary.Album.get(ALBUM_NAME).catch(() => null);
  if (existingAlbum) {
    await MediaLibrary.Asset.create(uri, existingAlbum);
  } else {
    const asset = await MediaLibrary.Asset.create(uri);
    await MediaLibrary.Album.create(ALBUM_NAME, [asset]);
  }
}
