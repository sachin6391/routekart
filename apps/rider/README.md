# RouteKart Rider

The Expo (React Native) app for delivery riders. A rider logs in with the phone number and temporary password the shop owner gave them, starts duty (their location then goes to the shop's live map, also in the background), sees today's orders, and updates each order's status.

Since Phase 2B the app runs as a **development build** (expo-dev-client). Expo Go cannot run background location.

## 1. Make the development build (once, and again after native changes)

The build runs on Expo's cloud (EAS); no Android Studio needed.

```
npm install -g eas-cli
eas login                      # free account on expo.dev
cd apps/rider
eas init                       # links this app to your expo.dev account (adds a projectId to app.json)
eas build --profile development --platform android
```

The build takes 10–20 minutes. At the end, EAS shows a link and a QR code. Open it on the phone, download the APK and install it (allow "Install unknown apps" for your browser if Android asks).

Build again only when native settings change: new native packages, permissions, or plugins in `app.json`. JavaScript changes just need Metro.

Phase 3B added the camera (`expo-image-picker`, `expo-image-manipulator`, `CAMERA` permission), so a build made before Phase 3B must be rebuilt and reinstalled.

## 2. Run it

1. Create `apps/rider/.env` with the laptop's Wi-Fi IP (find it with `ipconfig`):

   ```
   EXPO_PUBLIC_API_URL=http://<laptop-ip>:4000
   ```

2. From the repo root: `pnpm dev` (API + web), and in a second terminal `pnpm dev:rider` (runs `expo start --dev-client`).
3. Open **RouteKart Rider** on the phone (not Expo Go) and scan the QR code, or pick the server from the list.

The phone and laptop must be on the same Wi-Fi. If the phone cannot connect, allow Node.js through Windows Firewall on **Private** networks (ports 4000 and 8081), and check `http://<laptop-ip>:4000/health` in the phone's browser.

The `preview` profile builds a standalone APK with the JavaScript inside. It is a release build, so Android blocks plain `http://`; use it once the API runs on HTTPS.

## How tracking works

- **Start duty** asks for location step by step: while using the app, then "Allow all the time" (after a screen that explains why), GPS on, notifications. Then it calls `POST /me/duty/start` and starts background updates with a foreground service ("RouteKart: duty on").
- **Adaptive interval**: about every 5 s while moving (a ping is sent every ~10 m), every 60 s with cheaper Wi-Fi/cell location when standing still. Updates are restarted only when the mode changes.
- **Sending**: in the background, HTTP batches to `POST /me/locations`; on screen, the socket. Pings wait in a small buffer on the phone (max 200) until they are sent.
- **Stop duty or log out** stops updates, tells the API, and clears the buffer.

## Structure

```
index.ts            entry: defines the background task, then starts Expo Router
src/app/            Expo Router screens
  _layout.tsx       providers, offline banner, login guard (Stack.Protected)
  login.tsx
  (tabs)/index.tsx  Today: duty card, then orders grouped To pick up / Out for delivery / Done
  (tabs)/profile.tsx
  order/[id].tsx    order detail, COD badge, call, maps, status buttons
  phone-help.tsx    battery optimisation help per phone brand
src/components/     big buttons, duty card, permission sheet, states, badges, fail-reason modal
src/hooks/          TanStack Query hooks, network state, tracking state
src/lib/            API client (refresh on 401), secure token store, formatting, theme
src/lib/tracking/   background task, adaptive interval, sender, ping buffer, duty, permissions
src/providers/      auth (auto-login, rider-only, logout)
```

## Checks

```
pnpm --filter @routekart/rider typecheck
pnpm --filter @routekart/rider exec expo export --platform android   # full Metro bundle
```
