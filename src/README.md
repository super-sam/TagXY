# Application Source (`src`)

## Overview
Bootstraps the TagXY React 19 Progressive Web App, registers its service worker, and hosts the root `App` state coordinator that wires encrypted IndexedDB venue sessions, browser geolocation/online hooks, `#TAGXY1:` deep-link imports, and the Map, Pins, and Radar views together.

## Interface
- `[App.tsx:App]` Named and default (`export default App`) root React component accepting no props; orchestrates vault initialization, session/key lifecycle, `ActiveView` switching (`'map' | 'pins' | 'radar'`), dark-tile map toggle (`[App.tsx:darkTiles]`), optional custom XYZ tile provider state (`[App.tsx:customTileUrl]` initialized via `getSavedCustomTileUrl()` and resolved via `getActiveTileTemplate()`), `#TAGXY1:` hash import banner (`[App.tsx:incomingShare]`), locked-session gate (`#btn-unlock-active-session`), transient status toast (`[App.tsx:toast]`), and all modals/sheets.
- `[main.tsx:createRoot]` Application entry point (no exports) invoking `[main.tsx:registerSW]` (`virtual:pwa-register`) and mounting `<StrictMode><App /></StrictMode>` into `#root`.
- `[vite-env.d.ts:vite/client]` Ambient triple-slash type references for `vite/client` and `[vite-env.d.ts:vite-plugin-pwa/client]`.
- Subdirectories:
  - [`./components/README.md`](./components/README.md) — Map, compass finder, waypoint list, quick-tag sheets, session vault, offline tile, and backup/QR modals.
  - [`./hooks/README.md`](./hooks/README.md) — Device compass (`useCompass`), geolocation (`useGeolocation`), and online status (`useOnlineStatus`) hooks.
  - [`./lib/README.md`](./lib/README.md) — Web Crypto AES-GCM/PBKDF2 primitives, encrypted IndexedDB vault, geospatial/tile math, LocQR, photo compression, QR serialization, and OSM-compliant passive / custom tile caching.
  - [`./types/README.md`](./types/README.md) — Shared domain types, wire/backup schemas, and static category metadata.

## Invariants
- `[main.tsx:createRoot]` Host HTML must provide a `#root` element (non-null asserted via `document.getElementById('root')!`).
- `[App.tsx:ready]` Main UI waits behind an initialization screen until `[App.tsx:init]` resolves; `init` guards post-await state updates with a `mounted` cleanup flag.
- `[App.tsx:unlockedKeysRef]` Passphrase-derived `CryptoKey` instances live exclusively in an in-memory `Map<string, CryptoKey>` ref (never persisted to `localStorage`); every mutation increments `[App.tsx:unlockedKeyVersion]` to recompute `[App.tsx:unlockedSessionIds]` and `[App.tsx:activeSessionKey]`.
- `[App.tsx:activeSessionKey]` Resolves to `[App.tsx:quickKeyRef]` for `'quick'` sessions and `unlockedKeysRef.current.get(activeSession.id) ?? null` for `'passphrase'` sessions.
- `[App.tsx:isActiveSessionLocked]` True iff `activeSession` exists, `activeSession.lockMode === 'passphrase'`, and `activeSessionKey` is `null`; while locked, map/list/radar views unmount in favor of the unlock gate, `QuickTagBar` is disabled, and `TopBar` `floating` is `false`.
- `[App.tsx:init]` & `[App.tsx:handleDeleteSession]` Guarantee at least one session exists by creating a `'My Venue'` (`lockMode: 'quick'`) fallback whenever the vault is empty; active session selection prefers `getLastActiveSessionId()`, then the first non-archived session, then `existingSessions[0]`.
- `[App.tsx:handleSelectSession]` Selecting (or booting into in `[App.tsx:init]`) a locked `'passphrase'` session opens `[App.tsx:passphraseModal]` in `'unlock'` mode.
- `[App.tsx:activeIdForLoad]` Whenever `activeIdForLoad` or `activeSessionKey` is `null`—or when `[App.tsx:handleLockSessionNow]` locks the active session—`pins`, `selectedPinId`, and `adjustingPinId` are cleared immediately; async `loadSessionPins` guards state updates with a `cancelled` flag and resets `pins` to `[]` on error.
- `[App.tsx:handlePassphraseSubmit]` Rekeying (`'set-passphrase'` or `'remove-passphrase'`) requires an available `currentKey` (`quickKeyRef.current` for `'quick'`, unlocked key from `unlockedKeysRef` for `'passphrase'`) and throws `Error('Unlock the session first before changing encryption mode.')` if missing.
- `[App.tsx:handleSaveNewPin]` Requires both `activeSession` and `activeSessionKey` (else throws `Error('Unlock or select a session first.')`), generates a UUID via `crypto.randomUUID()`, sets `hasPhoto: Boolean(data.photoBlob)`, and initializes `createdAt === updatedAt`.
- `[App.tsx:handlePinDragged]`, `[App.tsx:handleUpdatePin]`, `[App.tsx:handleDeletePin]` No-op when required session/key/pin state is missing; dragging always sets `manuallyAdjusted: true`; deletion clears matching `selectedPinId` and `radarTargetPinId`.
- `[App.tsx:handleImportQrSession]` Always imports QR sessions as `'quick'` sessions with fresh UUIDs, `accuracyMeters: 15`, `manuallyAdjusted: false`, and `hasPhoto: false`.
- `[App.tsx:effectiveMapTarget]` Resolves fallback map coordinates strictly in order: `geoFix` -> `mapCenter` -> `pins[0]` -> `null`.
- `[App.tsx:App]` While unlocked, keeps `VenueMap` mounted across `activeView` transitions (toggling `block` vs `hidden`) so Leaflet retains camera state; `CompassFinder` targets `radarTargetPinId ?? selectedPinId`.
- `[App.tsx:showToast]` Auto-dismiss timer (`3200 ms`) clears `toast` only when `current === msg`, preventing stale timers from dismissing newer messages.

## Side Effects
- `[main.tsx:registerSW]` Registers the PWA service worker with `immediate: true` on module load; `[main.tsx:createRoot]` imports `./index.css` and mounts React into `#root`.
- `[App.tsx:App]` Subscribes to device geolocation (`useGeolocation`) and online/offline events (`useOnlineStatus`), reads `getSavedCustomTileUrl()` from `localStorage` on initial render, and persists updates via `saveCustomTileUrl()` from `OfflineMapModal`.
- `[App.tsx:init]` Requests persistent storage (`requestPersistentStorage`), reads cached tile count (`getCachedTileCount`), initializes/reads the quick-vault key (`getOrCreateQuickVaultKey`), queries sessions and last active session ID, optionally creates `'My Venue'`, and parses `window.location.hash` for `QR_PREFIX`—stripping valid hashes via `window.history.replaceState`.
- `[App.tsx:loadSessionPins]` Reads and decrypts all waypoints for `[App.tsx:activeIdForLoad]` from IndexedDB whenever active session ID or key changes.
- `[App.tsx:handleSelectSession]`, `[App.tsx:handleCreateSession]`, `[App.tsx:handleToggleArchive]`, `[App.tsx:handleDeleteSession]`, `[App.tsx:handleLockSessionNow]`, `[App.tsx:handlePassphraseSubmit]`, `[App.tsx:handleSaveNewPin]`, `[App.tsx:handlePinDragged]`, `[App.tsx:handleUpdatePin]`, `[App.tsx:handleDeletePin]`, `[App.tsx:handleImportExportPayload]`, `[App.tsx:handleImportQrSession]` Mutate IndexedDB vault stores (`sessions`, `pins`, `photos`, `keys`), update in-memory `unlockedKeysRef`, and schedule `3200 ms` toast timers via `[App.tsx:showToast]`.

## Verification
- Run: `npm run typecheck && npm run build` (no `test` script is defined in `package.json`)
