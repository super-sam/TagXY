# Hooks (`src/hooks`)

## Overview
Provides React hooks bridging browser device APIs—orientation/compass sensors, geolocation fixes with indoor fallback, and network connectivity status—into TagXY's UI state.

## Interface
- `[useCompass.ts:CompassPermissionState]` Union type for device orientation permission state: `'unknown' | 'prompt' | 'granted' | 'denied' | 'unsupported'`.
- `[useCompass.ts:shortestAngleDelta]` Function `shortestAngleDelta(from: number, to: number): number` returning the signed shortest angular difference between two headings.
- `[useCompass.ts:useCompass]` Hook `useCompass(active: boolean)` returning `{ heading: number | null, unwrappedHeading: number | null, isAbsolute: boolean, permissionState: CompassPermissionState, requestPermission: () => Promise<boolean> }`.
- `[useGeolocation.ts:GeoStatus]` Union type for geolocation lifecycle state: `'idle' | 'searching' | 'ready' | 'denied' | 'unavailable'`.
- `[useGeolocation.ts:LocateResult]` Interface `{ fix: GeoFix | null; error: string | null }` returned by active locate attempts.
- `[useGeolocation.ts:useGeolocation]` Hook `useGeolocation()` returning `{ fix: GeoFix | null, status: GeoStatus, error: string | null, locateNow: () => Promise<LocateResult>, requestCurrentFix: () => Promise<GeoFix | null> }`.
- `[useOnlineStatus.ts:useOnlineStatus]` Hook `useOnlineStatus(): boolean` tracking browser online/offline state.

## Invariants
- `[useCompass.ts:shortestAngleDelta]` Always normalizes the signed delta into `[-180, 180)` via `(((to - from) % 360) + 540) % 360 - 180`.
- `[useCompass.ts:getScreenAngle]` Returns `0` when `window` is undefined or `window.screen?.orientation?.angle` is not a number.
- `[useCompass.ts:computeAndroidHeading]` Always normalizes heading into `[0, 360)`; applies tilt-compensated rear-camera (`-Z`) projection onto the Earth East-North plane only when `beta` and `gamma` are non-NaN numbers and `35 < beta < 145`, otherwise uses `360 - alpha + screenAngle`.
- `[useCompass.ts:useCompass]` Initializes `permissionState` to `'unsupported'` without `window` or `DeviceOrientationEvent`, `'prompt'` when `DeviceOrientationEvent.requestPermission` is a function, and `'granted'` otherwise.
- `[useCompass.ts:useCompass]` Attaches sensor listeners and runs the `requestAnimationFrame` smoothing loop only when `active` is `true` and `permissionState === 'granted'`, resetting `hasAbsoluteSourceRef.current` to `false` on effect start.
- `[useCompass.ts:useCompass]` Rejects iOS `webkitCompassHeading` readings when `webkitCompassAccuracy` is a number `< 0`; locks onto absolute orientation once `webkitCompassHeading`, `deviceorientationabsolute`, or `e.absolute` is seen (`hasAbsoluteSourceRef.current = true`) and ignores subsequent non-absolute events and non-numeric/`NaN` `e.alpha`.
- `[useCompass.ts:useCompass]` Throttles `requestAnimationFrame` state commits to `>= 34ms`, suppresses deltas with `Math.abs(delta) < 0.7`, applies adaptive exponential smoothing (`0.24` for `|delta| > 25`, `0.16` for `|delta| > 8`, else `0.1`), keeps `heading` in `[0, 360)` while `unwrappedHeading` accumulates continuously, and commits state only on the first sample or when `Math.abs(nextUnwrapped - lastCommittedRef.current) >= 0.4`.
- `[useGeolocation.ts:positionToFix]` Rounds `accuracyMeters` with `Math.round(pos.coords.accuracy || 0)` and falls back to `Date.now()` when `pos.timestamp` is falsy.
- `[useGeolocation.ts:formatGeoError]` Maps `PERMISSION_DENIED`, `POSITION_UNAVAILABLE`, and `TIMEOUT` to dedicated messages and falls back to `err.message || 'Unable to determine current location.'`.
- `[useGeolocation.ts:useGeolocation]` Initializes `status` to `'searching'` when `navigator.geolocation` exists or `'unavailable'` otherwise, and keeps `fixRef.current` synchronized with the latest `fix`.
- `[useGeolocation.ts:useGeolocation]` `startWatch` clears any existing watch before starting a new one; on `PERMISSION_DENIED` sets `status` to `'denied'` without retrying; on non-permission errors during high-accuracy watch (`enableHighAccuracy: true`, `maximumAge: 5000`, `timeout: 12000`), falls back to `startWatch(false)` (`enableHighAccuracy: false`, `maximumAge: 30000`, `timeout: 20000`).
- `[useGeolocation.ts:useGeolocation]` `locateNow` rejects when `navigator.geolocation` is absent (`status: 'unavailable'`) or `window.isSecureContext` is `false` (`'Location requires HTTPS or localhost.'`), tries high-accuracy `getPositionOnce` (`maximumAge: 4000`, `timeout: 6500`) first, stops immediately with `status: 'denied'` on `PERMISSION_DENIED`, otherwise falls back to network `getPositionOnce` (`enableHighAccuracy: false`, `maximumAge: 60000`, `timeout: 10000`), returning cached `fixRef.current` with error if fallback fails, and restarts `startWatch` after a successful fix only when `watchIdRef.current === null`.
- `[useOnlineStatus.ts:useOnlineStatus]` Initializes online status from `navigator.onLine` when `navigator` is defined, defaulting to `true` otherwise.

## Side Effects
- `[useCompass.ts:useCompass]` `requestPermission` invokes `window.DeviceOrientationEvent.requestPermission()` when present and updates React `permissionState`.
- `[useCompass.ts:useCompass]` Effect registers capture-phase (`true`) `window` listeners for `'deviceorientationabsolute'` and `'deviceorientation'`, starts a `window.requestAnimationFrame` loop, and removes listeners and cancels the frame on cleanup.
- `[useCompass.ts:getScreenAngle]` Reads global `window.screen?.orientation?.angle`.
- `[useGeolocation.ts:getPositionOnce]` Calls `navigator.geolocation.getCurrentPosition`.
- `[useGeolocation.ts:useGeolocation]` Mount effect invokes `startWatch(true)` calling `navigator.geolocation.watchPosition`; watch restarts and unmount cleanup call `navigator.geolocation.clearWatch`.
- `[useGeolocation.ts:useGeolocation]` `locateNow` triggers one or two `navigator.geolocation.getCurrentPosition` calls via `getPositionOnce` and may start a `navigator.geolocation.watchPosition` watch.
- `[useOnlineStatus.ts:useOnlineStatus]` Subscribes to `window` `'online'` and `'offline'` events via `window.addEventListener` and unsubscribes via `window.removeEventListener` on cleanup.

## Verification
- Run: `npm run typecheck && npm run build` (no `test` script is defined in `package.json`)
