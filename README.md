# StreamyCam

A simple cross-platform (Android + iOS) app for viewing and controlling an IP
camera over your local network — built with your Tapo C210 in mind, but it
works with any ONVIF/RTSP camera.

- **Live video** — plays the camera's RTSP stream directly (no cloud, no
  relay server; your phone talks straight to the camera over Wi-Fi).
- **Pan/Tilt control** — an on-screen D-pad sends ONVIF PTZ commands
  (`ContinuousMove` / `Stop`) while you hold a direction.
- **Presets** — save the current pan/tilt position and jump back to it later.
- **Landscape mode** — rotate the phone on the Live View screen for a
  full-screen view; other screens stay portrait-locked.
- **Pinch-to-zoom** — pinch and drag on the video to digitally zoom/pan
  (the C210 has no optical zoom, so this is a client-side crop-zoom).
- **Snapshot & recording** — capture a still frame or record a clip straight
  from the stream; both are saved to a "StreamyCam" album in your photo
  library.
- **Multiple cameras** — add as many camera profiles as you want; credentials
  are stored encrypted via the OS keychain/keystore (`expo-secure-store`),
  never in plain text.

## How it works

| Feature | Protocol | Port (Tapo default) |
|---|---|---|
| Video streaming | RTSP | 554 |
| Pan/Tilt/presets | ONVIF (SOAP over HTTP, WS-Security digest auth) | 2020 |

The app never talks to TP-Link's cloud — everything is a direct connection
from your phone to the camera's IP address on your LAN.

## One-time camera setup (Tapo C210)

1. In the **Tapo app** → your camera → **Settings → Advanced Settings →
   Camera Account**, create a local username/password. This is *not* your
   TP-Link cloud login — ONVIF and RTSP only accept the camera account.
2. Under **Settings → Device Info**, note the camera's **IP address**. Give
   it a DHCP reservation on your router so it doesn't change.
3. Make sure **ONVIF** is enabled (Advanced Settings → Camera Account screen
   enables it automatically once you set the account).
4. Your phone must be on the **same Wi-Fi network** as the camera.

In the app, tap **+ Add Camera** and fill in:
- IP address
- ONVIF port `2020` (default, already filled in)
- RTSP port `554` (default, already filled in)
- The camera account username/password
- Stream quality (HD = `stream1`, SD = `stream2`)

Use **Test ONVIF Connection** before saving to confirm the credentials and
PTZ support are working.

## Project structure

```
App.tsx                        # Navigation root
src/
  types.ts                     # CameraProfile type + RTSP URL builder
  storage/cameraStore.ts       # Encrypted camera profile persistence
  onvif/soap.ts                # SOAP transport + WS-Security digest auth
  onvif/onvifClient.ts         # GetCapabilities/GetProfiles/PTZ/presets
  screens/CameraListScreen.tsx
  screens/CameraFormScreen.tsx # Add/edit camera + connection test
  screens/LiveViewScreen.tsx   # Video player + PTZ pad + presets + capture + landscape
  components/PTZPad.tsx        # 8-direction hold-to-move control
  components/ZoomableVideo.tsx # Pinch-to-zoom/pan wrapper for the video view
  media/capture.ts             # Snapshot/recording file paths + save-to-gallery
```

## Running it

This app plays RTSP video via `react-native-vlc-media-player`, which bundles
native VLC code. That means it **cannot run in the plain Expo Go app** — you
need a custom "development build" (a one-time step) or a production build.

### 1. Install dependencies

```bash
npm install
```

### 2. Development build (recommended while working on the app)

Build once, then get instant JS reloads for all further changes:

```bash
npx expo prebuild          # generates ios/ and android/ native projects
npx expo run:android       # builds & installs on a connected Android device/emulator
npx expo run:ios           # builds & installs on iOS (requires a Mac + Xcode)
```

Don't have a Mac for iOS? Use [EAS Build](https://docs.expo.dev/build/introduction/)
to build the iOS app in the cloud instead:

```bash
npm install -g eas-cli
eas build --profile development --platform ios
eas build --profile development --platform android
```

Install the resulting build on your phone, then run `npx expo start --dev-client`
and scan the QR code to connect.

### 3. Production build (to install permanently / share with others)

```bash
eas build --platform android --profile preview   # produces an installable .apk/.aab
eas build --platform ios --profile preview        # produces an installable .ipa (needs an Apple Developer account to sideload/TestFlight)
```

## Notes & troubleshooting

- **Android version support** — `minSdkVersion` is pinned to 26 (Android
  8.0+) via `expo-build-properties`, because `react-native-vlc-media-player`'s
  native library requires it. Devices older than Android 8.0 can't install
  the app.
- **Snapshots/recordings and photo library permission** — the first capture
  prompts for photo library access (`expo-media-library`); if denied, capture
  will fail until it's re-granted in system settings. Files land in a
  "StreamyCam" album, not mixed into the general camera roll.
- **Zoom** — pinch/drag on the video is a visual crop-zoom on the rendered
  frame, not an ONVIF digital-zoom call (the C210 doesn't support one). It
  resets automatically once you pinch back down to 1x.
- **"Connection failed" on Test Connection"** — double check the camera
  account credentials (not your TP-Link cloud account), that ONVIF is
  enabled, and that your phone and camera are on the same network. Large
  clock drift between phone and camera can also break the WS-Security
  digest — this is rarely an issue on modern phones.
- **Video won't play but ONVIF connects fine** — verify the RTSP port and
  stream path. Try `stream2` (SD) first since it uses less bandwidth.
- **iOS Local Network prompt** — iOS will ask permission the first time the
  app tries to reach a device on your LAN; allow it.
- **PTZ only pans/tilts** — the C210 has no optical zoom, so zoom controls
  were intentionally left out.
- Want snapshots, recording, or two-way audio next? `react-native-vlc-media-player`
  already exposes `snapshot()` and `startRecording()` methods on the player
  ref, and the ONVIF client can be extended with `GetSnapshotUri` — both are
  straightforward additions on top of this structure.
