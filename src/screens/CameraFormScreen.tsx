import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ReactNode, useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { RootStackParamList } from '../navigation/types';
import { connect } from '../onvif/onvifClient';
import { deleteCamera, getCamera, saveCamera } from '../storage/cameraStore';
import {
  CameraProfile,
  DEFAULT_ONVIF_PORT,
  DEFAULT_RTSP_PORT,
  DEFAULT_STREAM_PATH,
  createCameraId,
} from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'CameraForm'>;

export function CameraFormScreen({ navigation, route }: Props) {
  const editingId = route.params?.cameraId;
  const [id] = useState(editingId ?? createCameraId());
  const [loaded, setLoaded] = useState(!editingId);

  const [name, setName] = useState('');
  const [host, setHost] = useState('');
  const [onvifPort, setOnvifPort] = useState(String(DEFAULT_ONVIF_PORT));
  const [rtspPort, setRtspPort] = useState(String(DEFAULT_RTSP_PORT));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [streamPath, setStreamPath] = useState(DEFAULT_STREAM_PATH);
  const [hdStream, setHdStream] = useState(true);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    navigation.setOptions({ title: editingId ? 'Edit Camera' : 'Add Camera' });
  }, [editingId, navigation]);

  useEffect(() => {
    if (!editingId) return;
    getCamera(editingId).then((camera) => {
      if (!camera) {
        setLoaded(true);
        return;
      }
      setName(camera.name);
      setHost(camera.host);
      setOnvifPort(String(camera.onvifPort));
      setRtspPort(String(camera.rtspPort));
      setUsername(camera.username);
      setPassword(camera.password);
      setStreamPath(camera.streamPath);
      setHdStream(camera.streamPath === 'stream1');
      setLoaded(true);
    });
  }, [editingId]);

  function buildProfile(): CameraProfile | null {
    if (!name.trim() || !host.trim() || !username.trim()) {
      Alert.alert('Missing info', 'Name, IP address, and username are required.');
      return null;
    }
    const onvifPortNum = parseInt(onvifPort, 10);
    const rtspPortNum = parseInt(rtspPort, 10);
    if (!Number.isFinite(onvifPortNum) || !Number.isFinite(rtspPortNum)) {
      Alert.alert('Invalid port', 'Ports must be numbers.');
      return null;
    }
    return {
      id,
      name: name.trim(),
      host: host.trim(),
      onvifPort: onvifPortNum,
      rtspPort: rtspPortNum,
      username: username.trim(),
      password,
      streamPath: streamPath.trim() || DEFAULT_STREAM_PATH,
    };
  }

  async function handleTestConnection() {
    const profile = buildProfile();
    if (!profile) return;
    setTesting(true);
    try {
      const session = await connect(profile);
      Alert.alert(
        'Connected',
        session.ptzSupported
          ? 'ONVIF connection succeeded. Pan/tilt control is available.'
          : 'ONVIF connection succeeded, but this camera did not report PTZ support.'
      );
    } catch (err: any) {
      Alert.alert('Connection failed', err?.message ?? String(err));
    } finally {
      setTesting(false);
    }
  }

  async function handleSave() {
    const profile = buildProfile();
    if (!profile) return;
    setSaving(true);
    try {
      await saveCamera(profile);
      navigation.goBack();
    } catch (err: any) {
      Alert.alert('Could not save camera', err?.message ?? String(err));
    } finally {
      setSaving(false);
    }
  }

  function handleDelete() {
    Alert.alert('Delete camera?', `Remove "${name || 'this camera'}" from the app.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteCamera(id);
          navigation.goBack();
        },
      },
    ]);
  }

  if (!loaded) {
    return <View style={styles.container} />;
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Field label="Name">
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Living room"
            placeholderTextColor="#6b7280"
          />
        </Field>

        <Field label="Camera IP address">
          <TextInput
            style={styles.input}
            value={host}
            onChangeText={setHost}
            placeholder="192.168.1.50"
            placeholderTextColor="#6b7280"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="decimal-pad"
          />
        </Field>

        <View style={styles.row}>
          <Field label="ONVIF port" style={styles.half}>
            <TextInput
              style={styles.input}
              value={onvifPort}
              onChangeText={setOnvifPort}
              keyboardType="number-pad"
            />
          </Field>
          <Field label="RTSP port" style={styles.half}>
            <TextInput
              style={styles.input}
              value={rtspPort}
              onChangeText={setRtspPort}
              keyboardType="number-pad"
            />
          </Field>
        </View>

        <Field label="Camera account username">
          <TextInput
            style={styles.input}
            value={username}
            onChangeText={setUsername}
            placeholder="Set in Tapo app > Advanced Settings > Camera Account"
            placeholderTextColor="#6b7280"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </Field>

        <Field label="Password">
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
          />
        </Field>

        <Field label="Stream quality">
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>{hdStream ? 'HD (stream1)' : 'SD (stream2)'}</Text>
            <Switch
              value={hdStream}
              onValueChange={(value) => {
                setHdStream(value);
                setStreamPath(value ? 'stream1' : 'stream2');
              }}
            />
          </View>
        </Field>

        <Pressable
          style={[styles.button, styles.secondaryButton]}
          onPress={handleTestConnection}
          disabled={testing}
        >
          <Text style={styles.secondaryButtonText}>
            {testing ? 'Testing…' : 'Test ONVIF Connection'}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.button, styles.primaryButton]}
          onPress={handleSave}
          disabled={saving}
        >
          <Text style={styles.primaryButtonText}>{saving ? 'Saving…' : 'Save Camera'}</Text>
        </Pressable>

        {editingId && (
          <Pressable style={[styles.button, styles.deleteButton]} onPress={handleDelete}>
            <Text style={styles.deleteButtonText}>Delete Camera</Text>
          </Pressable>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({
  label,
  children,
  style,
}: {
  label: string;
  children: ReactNode;
  style?: any;
}) {
  return (
    <View style={[styles.field, style]}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0b0d12' },
  scroll: { padding: 20, paddingBottom: 48 },
  field: { marginBottom: 16 },
  row: { flexDirection: 'row', gap: 12 },
  half: { flex: 1 },
  label: { color: '#9aa1ac', fontSize: 13, marginBottom: 6, fontWeight: '600' },
  input: {
    backgroundColor: '#171b22',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#fff',
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#262b35',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#171b22',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#262b35',
  },
  switchLabel: { color: '#fff', fontSize: 15 },
  button: {
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryButton: { backgroundColor: '#2f6fed' },
  primaryButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondaryButton: { backgroundColor: '#171b22', borderWidth: 1, borderColor: '#262b35' },
  secondaryButtonText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  deleteButton: { backgroundColor: 'transparent' },
  deleteButtonText: { color: '#ff5c5c', fontSize: 15, fontWeight: '600' },
});
