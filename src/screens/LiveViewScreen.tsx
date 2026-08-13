import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { VLCPlayer } from 'react-native-vlc-media-player';
import { PTZPad } from '../components/PTZPad';
import { ZoomableVideo } from '../components/ZoomableVideo';
import { recordingTargetDir, saveToGallery, snapshotTargetPath } from '../media/capture';
import { RootStackParamList } from '../navigation/types';
import {
  OnvifPreset,
  OnvifSession,
  PanTiltDirection,
  connect,
  getPresets,
  gotoPreset,
  ptzContinuousMove,
  ptzStop,
  setPreset,
} from '../onvif/onvifClient';
import { getCamera } from '../storage/cameraStore';
import { CameraProfile, buildRtspUrl } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'LiveView'>;

type OnvifStatus = 'connecting' | 'ready' | 'unsupported' | 'error';

export function LiveViewScreen({ navigation, route }: Props) {
  const { cameraId } = route.params;
  const [camera, setCamera] = useState<CameraProfile | null>(null);
  const [session, setSession] = useState<OnvifSession | null>(null);
  const [onvifStatus, setOnvifStatus] = useState<OnvifStatus>('connecting');
  const [onvifError, setOnvifError] = useState<string | null>(null);
  const [presets, setPresets] = useState<OnvifPreset[]>([]);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [savePresetVisible, setSavePresetVisible] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureMessage, setCaptureMessage] = useState<string | null>(null);
  const activeDirection = useRef<PanTiltDirection | null>(null);
  const playerRef = useRef<VLCPlayer>(null);
  const captureMessageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const snapshotTimeoutTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  // Allow this screen to rotate freely; every other screen stays portrait-locked
  // (set back on unmount) so forms/lists don't awkwardly follow.
  useEffect(() => {
    ScreenOrientation.unlockAsync().catch(() => {});
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, []);

  useEffect(() => {
    navigation.setOptions({ headerShown: !isLandscape });
  }, [isLandscape, navigation]);

  useEffect(() => {
    return () => {
      if (captureMessageTimer.current) clearTimeout(captureMessageTimer.current);
      if (snapshotTimeoutTimer.current) clearTimeout(snapshotTimeoutTimer.current);
    };
  }, []);

  function flashMessage(message: string) {
    setCaptureMessage(message);
    if (captureMessageTimer.current) clearTimeout(captureMessageTimer.current);
    captureMessageTimer.current = setTimeout(() => setCaptureMessage(null), 2500);
  }

  useEffect(() => {
    getCamera(cameraId).then((c) => {
      setCamera(c);
      navigation.setOptions({ title: c?.name ?? 'Live View' });
    });
  }, [cameraId, navigation]);

  useEffect(() => {
    if (!camera) return;
    let cancelled = false;
    setOnvifStatus('connecting');
    setOnvifError(null);
    connect(camera)
      .then(async (s) => {
        if (cancelled) return;
        setSession(s);
        if (!s.ptzSupported) {
          setOnvifStatus('unsupported');
          return;
        }
        setOnvifStatus('ready');
        try {
          const list = await getPresets(s);
          if (!cancelled) setPresets(list);
        } catch {
          // Presets are a bonus feature; ignore failures here.
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setOnvifStatus('error');
        setOnvifError(err?.message ?? String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [camera]);

  const handleMoveStart = useCallback(
    (direction: PanTiltDirection) => {
      if (!session) return;
      activeDirection.current = direction;
      ptzContinuousMove(session, direction).catch((err) =>
        Alert.alert('PTZ error', err?.message ?? String(err))
      );
    },
    [session]
  );

  const handleMoveEnd = useCallback(() => {
    if (!session || !activeDirection.current) return;
    activeDirection.current = null;
    ptzStop(session).catch(() => {
      // Best-effort: the camera also auto-stops after the ContinuousMove timeout.
    });
  }, [session]);

  const handleGotoPreset = useCallback(
    (preset: OnvifPreset) => {
      if (!session) return;
      gotoPreset(session, preset.token).catch((err) =>
        Alert.alert('Preset error', err?.message ?? String(err))
      );
    },
    [session]
  );

  async function handleSavePreset() {
    if (!session || !presetName.trim()) return;
    try {
      await setPreset(session, presetName.trim());
      const list = await getPresets(session);
      setPresets(list);
      setSavePresetVisible(false);
      setPresetName('');
    } catch (err: any) {
      Alert.alert('Could not save preset', err?.message ?? String(err));
    }
  }

  function handleSnapshot() {
    if (!camera || isCapturing) return;
    setIsCapturing(true);
    const { nativePath } = snapshotTargetPath(camera.name);
    playerRef.current?.snapshot(nativePath);
    // The underlying player only fires onSnapshot on success (a library
    // limitation), so a failed capture would otherwise leave isCapturing
    // stuck forever. This timeout is the fallback for that case.
    if (snapshotTimeoutTimer.current) clearTimeout(snapshotTimeoutTimer.current);
    snapshotTimeoutTimer.current = setTimeout(() => {
      setIsCapturing(false);
      flashMessage('Snapshot timed out');
    }, 5000);
  }

  function handleToggleRecording() {
    if (!camera) return;
    if (isRecording) {
      playerRef.current?.stopRecording();
      setIsRecording(false);
      flashMessage('Finishing recording…');
    } else {
      const { nativePath } = recordingTargetDir();
      playerRef.current?.startRecording(nativePath);
      setIsRecording(true);
      flashMessage('Recording…');
    }
  }

  async function handleSnapshotResult(event: { success: boolean; path?: string; error?: string }) {
    if (snapshotTimeoutTimer.current) {
      clearTimeout(snapshotTimeoutTimer.current);
      snapshotTimeoutTimer.current = null;
    }
    setIsCapturing(false);
    if (!event.success || !event.path) {
      flashMessage(`Snapshot failed${event.error ? `: ${event.error}` : ''}`);
      return;
    }
    try {
      await saveToGallery(event.path);
      flashMessage('Snapshot saved to Photos');
    } catch (err: any) {
      flashMessage(`Could not save snapshot: ${err?.message ?? err}`);
    }
  }

  async function handleRecordingCreated(recordingPath: string) {
    try {
      await saveToGallery(recordingPath);
      flashMessage('Recording saved to Photos');
    } catch (err: any) {
      flashMessage(`Could not save recording: ${err?.message ?? err}`);
    }
  }

  if (!camera) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }

  const rtspUrl = buildRtspUrl(camera);
  const ptzReady = onvifStatus === 'ready' && Boolean(session);
  const statusMessage =
    onvifStatus === 'connecting'
      ? 'Connecting to camera controls…'
      : onvifStatus === 'error'
      ? `PTZ unavailable: ${onvifError}`
      : onvifStatus === 'unsupported'
      ? 'This camera does not report pan/tilt support.'
      : null;

  const video = (
    <ZoomableVideo style={styles.zoomFill}>
      <VLCPlayer
        ref={playerRef}
        style={styles.video}
        source={{
          uri: rtspUrl,
          initType: 2,
          initOptions: ['--network-caching=150', '--rtsp-tcp'],
        }}
        autoplay
        resizeMode="contain"
        onError={() => setVideoError('Could not play the RTSP stream. Check the IP, port, and credentials.')}
        onBuffering={() => setVideoError(null)}
        onPlaying={() => setVideoError(null)}
        onSnapshot={handleSnapshotResult}
        onRecordingCreated={handleRecordingCreated}
      />
      {videoError && (
        <View style={styles.overlayMessage}>
          <Text style={styles.overlayMessageText}>{videoError}</Text>
        </View>
      )}
    </ZoomableVideo>
  );

  const captureButtons = (
    <View style={styles.captureRow}>
      <Pressable
        onPress={handleSnapshot}
        disabled={isCapturing}
        style={[styles.captureButton, isCapturing && styles.buttonDisabled]}
      >
        <Text style={styles.captureButtonText}>📷</Text>
      </Pressable>
      <Pressable
        onPress={handleToggleRecording}
        style={[styles.captureButton, isRecording && styles.captureButtonRecording]}
      >
        <Text style={styles.captureButtonText}>{isRecording ? '⏹' : '⏺'}</Text>
      </Pressable>
    </View>
  );

  const presetsSection = (
    <View style={styles.presetsSection}>
      <View style={styles.presetsHeader}>
        <Text style={styles.presetsTitle}>Presets</Text>
        <Pressable
          disabled={!ptzReady}
          onPress={() => setSavePresetVisible(true)}
          style={[styles.smallButton, !ptzReady && styles.buttonDisabled]}
        >
          <Text style={styles.smallButtonText}>+ Save current position</Text>
        </Pressable>
      </View>
      <View style={styles.presetsRow}>
        {presets.length === 0 && <Text style={styles.presetsEmpty}>No presets saved yet.</Text>}
        {presets.map((preset) => (
          <Pressable
            key={preset.token}
            disabled={!ptzReady}
            onPress={() => handleGotoPreset(preset)}
            style={[styles.presetChip, !ptzReady && styles.buttonDisabled]}
          >
            <Text style={styles.presetChipText}>{preset.name}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  const savePresetModal = (
    <Modal visible={savePresetVisible} transparent animationType="fade">
      <View style={styles.modalBackdrop}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>Save Preset</Text>
          <TextInput
            style={styles.modalInput}
            value={presetName}
            onChangeText={setPresetName}
            placeholder="Preset name"
            placeholderTextColor="#6b7280"
            autoFocus
          />
          <View style={styles.modalActions}>
            <Pressable
              style={[styles.button, styles.secondaryButton]}
              onPress={() => {
                setSavePresetVisible(false);
                setPresetName('');
              }}
            >
              <Text style={styles.secondaryButtonText}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[styles.button, styles.primaryButton]}
              onPress={handleSavePreset}
              disabled={!presetName.trim()}
            >
              <Text style={styles.primaryButtonText}>Save</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );

  if (isLandscape) {
    return (
      <View style={styles.landscapeContainer}>
        <StatusBar hidden />
        {video}
        <Pressable style={styles.floatingBack} onPress={() => navigation.goBack()}>
          <Text style={styles.floatingBackText}>‹</Text>
        </Pressable>
        <View style={styles.floatingCaptureRow}>{captureButtons}</View>
        <View style={styles.floatingPtz}>
          <PTZPad onMoveStart={handleMoveStart} onMoveEnd={handleMoveEnd} disabled={!ptzReady} />
        </View>
        {(statusMessage || captureMessage) && (
          <View style={styles.floatingMessage}>
            <Text style={styles.statusText}>{captureMessage ?? statusMessage}</Text>
          </View>
        )}
        {savePresetModal}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar hidden={false} />
      <View style={styles.videoWrapper}>
        {video}
        <View style={styles.portraitCaptureRow}>{captureButtons}</View>
      </View>

      {captureMessage && (
        <View style={styles.statusBanner}>
          <Text style={styles.statusText}>{captureMessage}</Text>
        </View>
      )}
      {!captureMessage && onvifStatus === 'connecting' && (
        <View style={styles.statusBanner}>
          <ActivityIndicator color="#fff" size="small" />
          <Text style={styles.statusText}>Connecting to camera controls…</Text>
        </View>
      )}
      {!captureMessage && onvifStatus === 'error' && (
        <View style={[styles.statusBanner, styles.statusBannerError]}>
          <Text style={styles.statusText}>PTZ unavailable: {onvifError}</Text>
        </View>
      )}
      {!captureMessage && onvifStatus === 'unsupported' && (
        <View style={styles.statusBanner}>
          <Text style={styles.statusText}>This camera does not report pan/tilt support.</Text>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.controls}>
        <PTZPad onMoveStart={handleMoveStart} onMoveEnd={handleMoveEnd} disabled={!ptzReady} />
        {presetsSection}
      </ScrollView>

      {savePresetModal}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
  videoWrapper: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000' },
  zoomFill: { flex: 1 },
  video: { flex: 1 },
  overlayMessage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  overlayMessageText: { color: '#fff', textAlign: 'center' },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#171b22',
  },
  statusBannerError: { backgroundColor: '#3a1414' },
  statusText: { color: '#fff', fontSize: 13, flexShrink: 1 },
  controls: { padding: 20, alignItems: 'center', gap: 24 },
  presetsSection: { width: '100%' },
  presetsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  presetsTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  smallButton: {
    backgroundColor: '#171b22',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#262b35',
  },
  smallButtonText: { color: '#4da3ff', fontSize: 13, fontWeight: '600' },
  presetsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  presetsEmpty: { color: '#6b7280', fontSize: 13 },
  presetChip: {
    backgroundColor: '#171b22',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#262b35',
  },
  presetChipText: { color: '#fff', fontSize: 14 },
  buttonDisabled: { opacity: 0.4 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: { backgroundColor: '#171b22', borderRadius: 14, padding: 20, width: '100%' },
  modalTitle: { color: '#fff', fontSize: 17, fontWeight: '700', marginBottom: 12 },
  modalInput: {
    backgroundColor: '#0b0d12',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#fff',
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#262b35',
    marginBottom: 16,
  },
  modalActions: { flexDirection: 'row', gap: 12, justifyContent: 'flex-end' },
  button: { borderRadius: 10, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center' },
  primaryButton: { backgroundColor: '#2f6fed' },
  primaryButtonText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  secondaryButton: { backgroundColor: 'transparent', borderWidth: 1, borderColor: '#262b35' },
  secondaryButtonText: { color: '#fff', fontSize: 15, fontWeight: '600' },

  captureRow: { flexDirection: 'row', gap: 10 },
  captureButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  captureButtonRecording: { backgroundColor: 'rgba(220,38,38,0.85)' },
  captureButtonText: { fontSize: 20 },
  portraitCaptureRow: { position: 'absolute', top: 12, right: 12 },

  landscapeContainer: { flex: 1, backgroundColor: '#000' },
  floatingBack: {
    position: 'absolute',
    top: 16,
    left: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  floatingBackText: { color: '#fff', fontSize: 24, marginTop: -2 },
  floatingCaptureRow: { position: 'absolute', top: 16, right: 16 },
  floatingPtz: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 16,
    padding: 10,
  },
  floatingMessage: {
    position: 'absolute',
    top: 16,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    maxWidth: '60%',
  },
});
