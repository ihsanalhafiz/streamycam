import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { CameraFormScreen } from './src/screens/CameraFormScreen';
import { CameraListScreen } from './src/screens/CameraListScreen';
import { LiveViewScreen } from './src/screens/LiveViewScreen';
import { RootStackParamList } from './src/navigation/types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
  return (
    <NavigationContainer theme={DarkTheme}>
      <StatusBar style="light" />
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: '#0b0d12' },
          headerTintColor: '#fff',
          contentStyle: { backgroundColor: '#0b0d12' },
        }}
      >
        <Stack.Screen name="CameraList" component={CameraListScreen} options={{ title: 'StreamyCam' }} />
        <Stack.Screen name="CameraForm" component={CameraFormScreen} />
        <Stack.Screen name="LiveView" component={LiveViewScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
