import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { RootStackParamList } from '../navigation/types';
import { listCameras } from '../storage/cameraStore';
import { CameraProfile } from '../types';
import { useFocusEffect } from '@react-navigation/native';

type Props = NativeStackScreenProps<RootStackParamList, 'CameraList'>;

export function CameraListScreen({ navigation }: Props) {
  const [cameras, setCameras] = useState<CameraProfile[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      setLoading(true);
      listCameras()
        .then((list) => {
          if (!cancelled) setCameras(list);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }, [])
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={cameras}
        keyExtractor={(item) => item.id}
        contentContainerStyle={cameras.length === 0 && styles.emptyContainer}
        ListEmptyComponent={
          !loading ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No cameras yet</Text>
              <Text style={styles.emptySubtitle}>
                Add your Tapo C210 with its IP address, ONVIF camera account username, and password.
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.row}
            onPress={() => navigation.navigate('LiveView', { cameraId: item.id })}
          >
            <View style={styles.rowMain}>
              <Text style={styles.rowTitle}>{item.name}</Text>
              <Text style={styles.rowSubtitle}>{item.host}</Text>
            </View>
            <Pressable
              hitSlop={12}
              onPress={() => navigation.navigate('CameraForm', { cameraId: item.id })}
              style={styles.editButton}
            >
              <Text style={styles.editButtonText}>Edit</Text>
            </Pressable>
          </Pressable>
        )}
      />
      <Pressable style={styles.addButton} onPress={() => navigation.navigate('CameraForm')}>
        <Text style={styles.addButtonText}>+ Add Camera</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0b0d12' },
  emptyContainer: { flexGrow: 1 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyTitle: { color: '#fff', fontSize: 18, fontWeight: '600', marginBottom: 8 },
  emptySubtitle: { color: '#9aa1ac', textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#262b35',
  },
  rowMain: { flex: 1 },
  rowTitle: { color: '#fff', fontSize: 17, fontWeight: '600' },
  rowSubtitle: { color: '#9aa1ac', marginTop: 2 },
  editButton: { paddingHorizontal: 12, paddingVertical: 6 },
  editButtonText: { color: '#4da3ff', fontSize: 15, fontWeight: '600' },
  addButton: {
    margin: 16,
    backgroundColor: '#2f6fed',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
  },
  addButtonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
