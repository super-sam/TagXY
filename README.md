# TagXY Blueprint

## System Overview
TagXY is an offline-first, zero-knowledge React 19 + TypeScript + Vite Progressive Web App (`tagxy@1.0.0`) for marking and sharing custom multi-checkpoint trail paths, parked cars, nearest exits, and outdoor photo waypoints—and navigating straight back without cellular signal. All waypoints and compressed reference photos are encrypted client-side with Web Crypto (`AES-256-GCM`, with `PBKDF2-SHA256` for passphrase-locked sessions) and persisted locally in IndexedDB (`tagxy-vault-db`), while Leaflet map tiles from OpenStreetMap can be cached offline via Workbox runtime caching and the Cache Storage API (`tagxy-osm-tiles`).

```mermaid
flowchart TD
    HTML["index.html (#root)"] --> Main["src/main.tsx (registerSW + createRoot)"]
    Main --> App["src/App.tsx (Session, Key & View Coordinator)"]

    App --> UI["src/components (Map, Pins, Radar, Modals)"]
    App --> Hooks["src/hooks (Geolocation, OnlineStatus)"]
    UI --> Compass["src/hooks/useCompass.ts"]
    App --> Lib["src/lib (db, crypto, qr, tiles)"]
    UI --> Lib

    Lib --> IDB[("IndexedDB: tagxy-vault-db")]
    Lib --> WebCrypto["Web Crypto API (AES-256-GCM / PBKDF2-SHA256)"]
    Lib --> CacheAPI[("Cache Storage: tagxy-osm-tiles")]
    SW["Workbox Service Worker (vite.config.ts)"] --> CacheAPI
    UI --> OSM["OpenStreetMap Tiles (tile.openstreetmap.org)"]
    Lib --> OSM
```

## Local Interface & Invariants
- `[package.json:name]`, `[package.json:private]`, `[package.json:type]`, `[package.json:license]` MIT-licensed (`LICENSE`) private ES module package `tagxy@1.0.0` declaring runtime dependencies (`idb`, `leaflet`, `lucide-react`, `qrcode`, `react`, `react-dom`) and build tooling (`vite`, `typescript`, `tailwindcss`, `@tailwindcss/vite`, `@vitejs/plugin-react`, `vite-plugin-pwa`).
- `[package.json:scripts.dev]`, `[package.json:scripts.build]`, `[package.json:scripts.preview]`, `[package.json:scripts.typecheck]` Expose `vite`, `tsc -b && vite build`, `vite preview --host 127.0.0.1 --port 4173`, and `tsc -b --noEmit` (no `test` script is defined).
- `[index.html:root]`, `[index.html:script]`, `[index.html:head]` Enforce `<html lang="en" class="dark">`, non-zoomable cover viewport (`maximum-scale=1.0, user-scalable=no, viewport-fit=cover`), `#0f172a` theme/background, `<div id="root"></div>`, `/TagXY/` icon links, canonical link, Open Graph (`property="og:*"`) and Twitter Card (`name="twitter:*"`) social metadata pointing to `https://super-sam.github.io/TagXY/og-image.jpg` (`1200x630` JPEG), async Google Tag Manager (`GTM-T52SNSS2`, non-blocking offline, with `dataLayer` + `gtag` init and `<noscript>` fallback), and ES module loading of `/src/main.tsx`.
- `[vite.config.ts:default]`, `[vite.config.ts:base]`, `[vite.config.ts:VitePWA]` Configure base path `'/TagXY/'`, `react()`, `tailwindcss()`, and `VitePWA` (`registerType: 'autoUpdate'`, `injectRegister: 'auto'`, standalone portrait manifest `'TagXY — Offline Trail, Parking & Exit Waypoints'`, `start_url`/`scope: '/TagXY/'`, `navigateFallback: '/TagXY/index.html'`, `navigateFallbackDenylist: [/\/og-image\.jpg(?:\?|$)/]`, `clientsClaim: true`, `skipWaiting: true`, `cleanupOutdatedCaches: true`, `globPatterns` excluding `.jpg` so `public/og-image.jpg` is not precached, and two Workbox `CacheFirst` runtime rules: passive-only OSM viewing on `tile.openstreetmap.org/{z}/{x}/{y}.png` into `'tagxy-osm-tiles'` capped at `600` entries / `7` days, and third-party/self-hosted non-OSM XYZ tiles into `'tagxy-custom-tiles'` capped at `3000` entries / `30` days, both for statuses `0` and `200`).
- `[tsconfig.json:references]`, `[tsconfig.app.json:compilerOptions]`, `[tsconfig.node.json:compilerOptions]` Enforce TypeScript project references (`./tsconfig.app.json` for `src` with `react-jsx` and Vite/PWA client types; `./tsconfig.node.json` for `vite.config.ts`), strict mode, `noEmit`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, and incremental `.tsbuildinfo` files under `./node_modules/.tmp/`.

## Subdirectories & System Boundaries
- `src`: [`./src/README.md`](./src/README.md) — PWA bootstrap (`main.tsx`), Vite/PWA ambient types, and root `App` state coordinator wiring encrypted vault state, sensor hooks, `#TAGXY1:` deep-link ingestion, and views.
  - `src/components`: [`./src/components/README.md`](./src/components/README.md) — Interactive Leaflet `VenueMap`, `CompassFinder` radar, `PinsListView`, quick-tag creation/detail sheets, session vault manager, passphrase prompt, offline map downloader, and `.tagxy`/QR/LocQR sharing modal.
  - `src/hooks`: [`./src/hooks/README.md`](./src/hooks/README.md) — Browser device hooks for smoothed absolute/relative orientation (`useCompass`), high-accuracy-with-indoor-fallback geolocation (`useGeolocation`), and online/offline tracking (`useOnlineStatus`).
  - `src/lib`: [`./src/lib/README.md`](./src/lib/README.md) — Client-side cryptography (`crypto.ts`), encrypted IndexedDB persistence (`db.ts`), geospatial and slippy-tile math (`geo.ts`), LocQR v1 encryption (`locqr.ts`), image compression (`photo.ts`), `TAGXY1:` QR payloads (`qr.ts`), and OSM-compliant passive / custom tile Cache Storage management (`tiles.ts`).
  - `src/types`: [`./src/types/README.md`](./src/types/README.md) — Shared TypeScript domain models, encrypted backup file contract, and static `CATEGORIES`/`CATEGORY_MAP`/`CODE_TO_CATEGORY` metadata.

## Global Invariants
- **Consistent `/TagXY/` Deployment Subpath**: `[vite.config.ts:base]`, `[vite.config.ts:manifest.start_url]`, `[vite.config.ts:manifest.scope]`, `[vite.config.ts:workbox.navigateFallback]`, `[index.html:head]` (icons, `canonical`, `og:url`, `og:image`, `og:image:secure_url`, `twitter:image`), and `[src/lib/locqr.ts:TAGXY_APP_URL]` all assume hosting under `/TagXY/`.
- **Client-Side Zero-Knowledge Key Isolation**: `[src/lib/crypto.ts:generateQuickVaultKey]` and `[src/lib/crypto.ts:derivePassphraseKey]` produce non-extractable 256-bit `AES-GCM` keys (250,000 PBKDF2-SHA256 iterations with 16-byte salts and fresh 12-byte IVs per encryption); `[src/App.tsx:unlockedKeysRef]` keeps passphrase-derived keys strictly in memory and clears active pin state immediately upon locking or missing key.
- **OSM-Compliant Dual Tile Cache Boundary**: `[vite.config.ts:workbox.runtimeCaching]` and `[src/lib/tiles.ts:OSM_TILE_CACHE_NAME]` / `[src/lib/tiles.ts:CUSTOM_TILE_CACHE_NAME]` separate passive-only OSM viewing (`'tagxy-osm-tiles'`, 600 entries / 7 days, `[src/lib/geo.ts:OSM_TILE_URL_TEMPLATE]`) from user-configured non-OSM custom tile pre-caching (`'tagxy-custom-tiles'`, 3000 entries / 30 days); `[src/lib/tiles.ts:isOsmHostedTileUrl]` hard-blocks bulk pre-fetching against `openstreetmap.org` / `osm.org`.
- **Non-Empty Active Vault & Transactional Counts**: `[src/App.tsx:init]` and `[src/App.tsx:handleDeleteSession]` guarantee at least one `'My Venue'` session exists, while `[src/lib/db.ts:saveEncryptedPin]`, `[src/lib/db.ts:deleteEncryptedPin]`, `[src/lib/db.ts:deleteSession]`, and `[src/lib/db.ts:rekeySession]` maintain `sessions`, `pins`, `photos`, and `session.pinCount` atomically per IndexedDB `readwrite` transaction.
- **Bounded Sharing & Export Formats**: `[src/lib/qr.ts:encodePinsForQr]` / `[src/components/BackupShareModal.tsx:encodedQr]` cap QR exports at 20 pins, `[src/lib/locqr.ts:encryptUrlForLocQR]` enforces binary `salt || iv || ciphertext` (`MIN_BINARY_LENGTH = 45`), and `[src/lib/crypto.ts:decryptExportBundle]` enforces `app === 'TagXY'`, `format === 'tagxy-encrypted-v1'`, and hardcoded `PBKDF2_ITERATIONS = 250_000`.
- **DOM Mount Contract**: `[src/main.tsx:createRoot]` requires `[index.html:root]` (`#root`) to be present at boot.

## Global Side Effects
- **IndexedDB Persistence (`tagxy-vault-db`)**: `[src/lib/db.ts:getDb]` creates and mutates object stores `keys`, `sessions`, `pins`, and `photos`, and `[src/lib/db.ts:requestPersistentStorage]` invokes `navigator.storage.persist()` / `estimate()`.
- **Service Worker, Cache Storage & Custom Tile Preference**: `[src/main.tsx:registerSW]` and `[vite.config.ts:VitePWA]` register an auto-updating Workbox service worker precaching app assets and passively caching viewed OSM (`tagxy-osm-tiles`) and custom (`tagxy-custom-tiles`) tiles; `[src/lib/tiles.ts:saveCustomTileUrl]` persists the optional custom tile template in `localStorage` (`'tagxy-custom-tile-url'`), while `[src/lib/tiles.ts:precacheVenueTiles]` actively fetches tiles only from a validated non-OSM custom tile URL and `[src/lib/tiles.ts:clearCachedTiles]` clears both tile caches.
- **Browser Sensors, Clipboard, History, and File I/O**: `[src/hooks/useGeolocation.ts:useGeolocation]`, `[src/hooks/useCompass.ts:useCompass]`, and `[src/hooks/useOnlineStatus.ts:useOnlineStatus]` subscribe to geolocation, device orientation, and online/offline browser APIs; `[src/App.tsx:init]` mutates browser history via `window.history.replaceState` to clear imported `#TAGXY1:` URL fragments; `[src/components/BackupShareModal.tsx:BackupShareModal]` interacts with `navigator.clipboard`, file inputs, and Blob downloads.
- **Async Analytics Tag (`GTM-T52SNSS2`)**: `[index.html:head]` initializes `window.dataLayer` / `gtag` and asynchronously loads `https://www.googletagmanager.com/gtm.js?id=GTM-T52SNSS2` when online (non-blocking offline; no waypoint coordinates, photos, or vault secrets are ever pushed to `dataLayer`).
- **Build Artifacts**: `[package.json:scripts.build]` and `[package.json:scripts.typecheck]` write incremental `.tsbuildinfo` files to `./node_modules/.tmp/` and (on `build`) emit production PWA bundles.

## System Verification
- Run: `npm run typecheck && npm run build` (no `test` script is defined in `package.json`)
