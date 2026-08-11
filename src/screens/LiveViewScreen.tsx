import { NativeStackScreenProps } from '@react-navigation/native-stack';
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
  View,
} from 'react-native';
import { VLCPlayer } from 'react-native-vlc-media-player';
import { PTZPad } from '../components/PTZPad';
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
  const activeDirection = useRef<PanTiltDirection | null>(null);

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

  if (!camera) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }

  const rtspUrl = buildRtspUrl(camera);
  const ptzReady = onvifStatus === 'ready' && Boolean(session);

  return (
    <View style={styles.container}>
      <View style={styles.videoWrapper}>
        <VLCPlayer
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
        />
        {videoError && (
          <View style={styles.overlayMessage}>
            <Text style={styles.overlayMessageText}>{videoError}</Text>
          </View>
        )}
      </View>

      {onvifStatus === 'connecting' && (
        <View style={styles.statusBanner}>
          <ActivityIndicator color="#fff" size="small" />
          <Text style={styles.statusText}>Connecting to camera controls…</Text>
        </View>
      )}
      {onvifStatus === 'error' && (
        <View style={[styles.statusBanner, styles.statusBannerError]}>
          <Text style={styles.statusText}>PTZ unavailable: {onvifError}</Text>
        </View>
      )}
      {onvifStatus === 'unsupported' && (
        <View style={styles.statusBanner}>
          <Text style={styles.statusText}>This camera does not report pan/tilt support.</Text>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.controls}>
        <PTZPad onMoveStart={handleMoveStart} onMoveEnd={handleMoveEnd} disabled={!ptzReady} />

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
      </ScrollView>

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
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
  videoWrapper: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000' },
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
});
