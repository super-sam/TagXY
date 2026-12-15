# TagXY System Specification

*   **Author:** super-sam
*   **Status:** Approved (Baseline as implemented at `2ef3feb`)
*   **Date:** 2026-12-13
*   **Document Standard:** EGM Re-Implementation Standard
*   **Package:** `tagxy@1.0.0` (private ES module PWA)

--------------------------------------------------------------------------------

## 1. System Overview & Architecture

TagXY is an offline-first, client-side encrypted Progressive Web App (PWA) for marking sequential custom trail checkpoints on unexplored routes, storing parked cars alongside nearest exits inside sprawling exhibitions or venues, attaching outdoor landmark photos, sharing routes or venues offline via encrypted QR/LocQR, and navigating straight back without cellular signal. All persistence and cryptographic operations execute exclusively in the browser without a backend server.

### Security & Encryption Boundary
*   **Encrypted at rest (`IndexedDB` `pins` and `photos` stores):** Every `Waypoint` JSON payload and every attached compressed photo binary blob is encrypted with `AES-256-GCM` using a fresh 12-byte random IV per write.
*   **Plaintext at rest (`IndexedDB` `sessions` store):** `VenueSession` metadata (`id`, `name`, `createdAt`, `updatedAt`, `archived`, `lockMode`, `pinCount`, plus `salt` and `keyCheck` when passphrase-locked) is stored in plaintext so sessions can be listed, switched, and prompted for unlock before decryption.
*   **Two session lock modes:**
    *   `quick` (Quick Vault): Uses a single device-local, randomly generated, non-extractable `AES-256-GCM` 256-bit `CryptoKey` stored via structured clone in IndexedDB (`keys` store, ID `'quick-vault-key'`). No `PBKDF2` derivation is used in `quick` mode.
    *   `passphrase` (Passphrase Lock): Derives a non-extractable `AES-256-GCM` 256-bit `CryptoKey` per session from a user passphrase and a per-session 16-byte random salt via `PBKDF2-HMAC-SHA256` (`250,000` iterations). Derived keys live strictly in React memory (`Map<string, CryptoKey>`) and are never written to IndexedDB, `localStorage`, or `sessionStorage`.

### Component & Data-Flow Architecture

```mermaid
flowchart TD
    HTML["index.html (#root)"] --> Main["src/main.tsx (registerSW + createRoot)"]
    Main --> SW["Workbox Service Worker (vite.config.ts)"]
    Main --> App["src/App.tsx (Vault, Session & View Coordinator)"]

    App --> UI["src/components (Map, Pins, Radar, Sheets & Modals)"]
    App --> GeoOnline["src/hooks (useGeolocation, useOnlineStatus)"]
    UI --> Compass["src/hooks/useCompass.ts"]

    App --> AppLib["src/lib (db, qr, tiles)"]
    UI --> AllLib["src/lib (crypto, db, geo, locqr, photo, qr, tiles)"]

    AppLib --> IDB[("IndexedDB: tagxy-vault-db")]
    AppLib --> WebCrypto["Web Crypto API (AES-256-GCM / PBKDF2-SHA256)"]
    AllLib --> IDB
    AllLib --> WebCrypto
    AppLib --> CacheAPI[("Cache Storage: tagxy-osm-tiles")]
    AllLib --> CacheAPI
    SW --> CacheAPI
    SW --> OSM["OpenStreetMap Tiles (tile.openstreetmap.org)"]
    UI --> OSM
    AllLib --> OSM
    UI --> LocQR["External Handoff (super-sam.github.io/LocQR/)"]
```

### Runtime, Build & Deployment Configuration
*   **Runtime dependencies (`package.json`):** `react` (`^19.0.0`), `react-dom` (`^19.0.0`), `idb` (`^8.0.3`), `leaflet` (`^1.9.4`), `lucide-react` (`^0.475.0`), `qrcode` (`^1.5.4`).
*   **Build & type tooling (`package.json` `devDependencies`):** `vite` (`^6.2.0`), `typescript` (`^5.7.3`), `tailwindcss` (`^4.0.9`), `@tailwindcss/vite` (`^4.0.9`), `@vitejs/plugin-react` (`^4.3.4`), `vite-plugin-pwa` (`^0.21.1`), `@types/leaflet` (`^1.9.16`), `@types/qrcode` (`^1.5.5`), `@types/react` (`^19.0.0`), `@types/react-dom` (`^19.0.0`).
*   **Package scripts (`package.json`):**
    *   `dev`: `vite`
    *   `build`: `tsc -b && vite build`
    *   `preview`: `vite preview --host 127.0.0.1 --port 4173`
    *   `typecheck`: `tsc -b --noEmit`
    *   No `test` script is defined.
*   **TypeScript project references:**
    *   `tsconfig.json`: `"files": []`, references `./tsconfig.app.json` and `./tsconfig.node.json`.
    *   `tsconfig.app.json`: includes `["src"]`, `target: "ES2022"`, `useDefineForClassFields: true`, `lib: ["ES2022", "DOM", "DOM.Iterable"]`, `module: "ESNext"`, `moduleResolution: "bundler"`, `allowImportingTsExtensions: true`, `isolatedModules: true`, `moduleDetection: "force"`, `noEmit: true`, `jsx: "react-jsx"`, `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noFallthroughCasesInSwitch: true`, `noUncheckedSideEffectImports: true`, `skipLibCheck: true`, `types: ["vite/client", "vite-plugin-pwa/client"]`, `tsBuildInfoFile: "./node_modules/.tmp/tsconfig.app.tsbuildinfo"`.
    *   `tsconfig.node.json`: includes `["vite.config.ts"]`, `target: "ES2022"`, `lib: ["ES2023"]`, `module: "ESNext"`, `moduleResolution: "bundler"`, `allowImportingTsExtensions: true`, `isolatedModules: true`, `moduleDetection: "force"`, `noEmit: true`, `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noFallthroughCasesInSwitch: true`, `noUncheckedSideEffectImports: true`, `skipLibCheck: true`, `tsBuildInfoFile: "./node_modules/.tmp/tsconfig.node.tsbuildinfo"` (omits `useDefineForClassFields`, `jsx`, and `types`).
*   **Deployment subpath (`/TagXY/`):** Hardcoded across Vite `base: '/TagXY/'`, PWA manifest `start_url: '/TagXY/'` and `scope: '/TagXY/'`, Workbox `navigateFallback: '/TagXY/index.html'`, HTML icon links (`/TagXY/favicon.svg`, `/TagXY/apple-touch-icon.png`), canonical/social URLs (`canonical`, `og:url`, `og:image`, `og:image:secure_url`, `twitter:image`), and `TAGXY_APP_URL = 'https://super-sam.github.io/TagXY/'`.
*   **HTML shell (`index.html`):**
    *   `<html lang="en" class="dark">`, UTF-8 charset, viewport `width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover`.
    *   `theme-color` `#0f172a`, `apple-mobile-web-app-capable="yes"`, `apple-mobile-web-app-status-bar-style="black-translucent"`, `apple-mobile-web-app-title="TagXY"`, `<meta name="description" content="Mark multi-checkpoint trails with outdoor photos, save parked cars &amp; nearest exits at expos, and share paths or venues offline via encrypted QR &amp; radar." />`, `<link rel="canonical" href="https://super-sam.github.io/TagXY/" />`, full Open Graph (`property="og:*"`) and Twitter Card (`name="twitter:*"`) tags targeting `https://super-sam.github.io/TagXY/og-image.jpg` (`1200x630`, `image/jpeg`), `<title>TagXY — Mark &amp; Share Custom Trails, Parked Cars &amp; Exits Offline</title>`.
    *   `<body class="bg-[#0f172a] text-slate-50 antialiased selection:bg-sky-500/30 selection:text-sky-100 overflow-hidden">` containing GTM `<noscript>` iframe (`GTM-T52SNSS2`), `<div id="root"></div>`, and `<script type="module" src="/src/main.tsx"></script>`.
    *   Async Google Tag Manager (`https://www.googletagmanager.com/gtm.js?id=GTM-T52SNSS2`) with `window.dataLayer` (`gtm.start`) and `gtag` initialization in `<head>` (strictly non-blocking offline; zero waypoint/photo/vault telemetry).
*   **PWA manifest, static assets & Workbox (`vite.config.ts`, `public/`):**
    *   `registerType: 'autoUpdate'`, `injectRegister: 'auto'`.
    *   Manifest: `name: 'TagXY — Offline Trail, Parking & Exit Waypoints'`, `short_name: 'TagXY'`, `description: '100% offline, zero-knowledge PWA to mark multi-checkpoint trail paths, parked cars, nearest exits, and outdoor photos — navigate back or share routes & venues via encrypted QR.'`, `theme_color: '#0f172a'`, `background_color: '#0f172a'`, `display: 'standalone'`, `orientation: 'portrait'`, `start_url: '/TagXY/'`, `scope: '/TagXY/'`, `categories: ['navigation', 'utilities', 'travel']`, and icons: `pwa-192x192.png` (`192x192`, `image/png`, `any`), `pwa-512x512.png` (`512x512`, `image/png`, `any`), `pwa-512x512.png` (`512x512`, `image/png`, `maskable`).
    *   Required static files in `public/`: `favicon.svg`, `apple-touch-icon.png`, `pwa-192x192.png`, `pwa-512x512.png`, `og-image.jpg` (`1200x630` progressive JPEG, excluded from SW precaching).
    *   Workbox: `globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}']` (excludes `.jpg`), `navigateFallback: '/TagXY/index.html'`, `navigateFallbackDenylist: [/\/og-image\.jpg(?:\?|$)/]`, `cleanupOutdatedCaches: true`, `clientsClaim: true`, `skipWaiting: true`.
    *   Workbox runtime caching: two `CacheFirst` rules (`cacheableResponse.statuses: [0, 200]`): (1) passive-only OSM viewing matching `/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/i`, `cacheName: 'tagxy-osm-tiles'`, `maxEntries: 600`, `maxAgeSeconds: 604800` (7 days); and (2) custom/self-hosted non-OSM XYZ tiles (`/^https?:\/\/(?!.*(?:openstreetmap|osm)\.org).+\/\d+\/\d+\/\d+(?:@2x)?\.(?:png|jpg|jpeg|webp)(?:\?.*)?$/i`), `cacheName: 'tagxy-custom-tiles'`, `maxEntries: 3000`, `maxAgeSeconds: 2592000` (30 days).
*   **Global CSS contracts (`src/index.css`):**
    *   Imports `"tailwindcss"` and `"leaflet/dist/leaflet.css"`.
    *   Sets `color-scheme: dark`, `height: 100%; width: 100%; margin: 0; padding: 0; background-color: #0f172a; color: #f8fafc; overscroll-behavior: none` on `html, body, #root`.
    *   `.tagxy-map-dark .leaflet-tile-pane`: applies `filter: invert(100%) hue-rotate(180deg) brightness(92%) contrast(94%) saturate(75%)`.
    *   `.leaflet-container`: background `#0b1220 !important`.
    *   `.tagxy-pin-icon` and `.tagxy-user-dot`: transparent background, no border; `.tagxy-user-pulse` animates `tagxy-pulse-ring` (`scale(0.75)` / `opacity: 0.75` to `scale(2.4)` / `opacity: 0` over `2.2s` infinite).
    *   `.pt-safe` / `.pb-safe`: `max(0.5rem, env(safe-area-inset-top | bottom))`.
*   **CI/CD (`.github/workflows/deploy.yml`):** Triggered on push to `main` or `workflow_dispatch` with permissions `contents: read`, `pages: write`, `id-token: write` and concurrency group `pages` (`cancel-in-progress: true`). Two jobs on `ubuntu-latest`: `build` (Node 22 with `npm` cache, `npm ci`, `npm run build`, `configure-pages@v5`, `upload-pages-artifact@v3` from `dist`) -> `deploy` (`needs: build`, environment `github-pages`, `deploy-pages@v4`).

--------------------------------------------------------------------------------

## 2. Domain Data Model & Static Catalogs

All domain types live in `src/types/tagxy.ts`.

```ts
export type PinCategory =
  | 'checkpoint'
  | 'parking'
  | 'entry_gate'
  | 'locker'
  | 'food_mart'
  | 'custom'
  | 'stall';

export interface CategoryMeta {
  id: PinCategory;
  code: string;
  label: string;
  shortLabel: string;
  placeholder: string;
  hex: string;
  bgClass: string;
  textClass: string;
  badgeClass: string;
}

export interface GeoFix {
  lat: number;
  lng: number;
  accuracyMeters: number;
  timestamp: number;
  heading?: number | null;
}

export interface Waypoint {
  id: string;
  sessionId: string;
  category: PinCategory;
  label: string;
  note?: string;
  lat: number;
  lng: number;
  accuracyMeters: number;
  manuallyAdjusted: boolean;
  hasPhoto: boolean;
  photoMimeType?: string;
  createdAt: number;
  updatedAt: number;
}

export type LockMode = 'quick' | 'passphrase';

export interface KeyCheckEnvelope {
  iv: string;         // base64 12-byte IV
  ciphertext: string; // base64 AES-GCM ciphertext
}

export interface VenueSession {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  archived: boolean;
  lockMode: LockMode;
  pinCount: number;
  salt?: string;              // base64 16-byte PBKDF2 salt when lockMode === 'passphrase'
  keyCheck?: KeyCheckEnvelope;
}

export interface EncryptedExportFile {
  app: 'TagXY';
  version: 1;
  format: 'tagxy-encrypted-v1';
  kdf: 'PBKDF2-SHA256';
  iterations: 250000;
  cipher: 'AES-256-GCM';
  exportedAt: number;
  salt: string;       // base64 16-byte salt
  iv: string;         // base64 12-byte IV
  ciphertext: string; // base64 AES-GCM ciphertext of ExportPlaintextPayload
}

export interface ExportPlaintextPin extends Waypoint {
  photoBase64?: string;
}

export interface ExportPlaintextPayload {
  sessionName: string;
  createdAt: number;
  pins: ExportPlaintextPin[];
}

export type ActiveView = 'map' | 'pins' | 'radar';
```

### Static Category Catalog (`CATEGORIES`, `LEGACY_CATEGORIES`, `ALL_CATEGORIES`, `CATEGORY_MAP`, `CODE_TO_CATEGORY`, `getCategoryMeta`)

`CATEGORIES` defines 6 active quick-tag entries in exact display order; `LEGACY_CATEGORIES` retains retired categories (`stall`) for existing vaults, `.tagxy` backups, and QR shares. `ALL_CATEGORIES` concatenates both arrays; `CATEGORY_MAP` indexes `ALL_CATEGORIES` by `id`; `CODE_TO_CATEGORY` indexes `ALL_CATEGORIES` by single-character `code`; `getCategoryMeta(category)` returns `CATEGORY_MAP[category] ?? CATEGORY_MAP.custom`.

| `id` | Status | `code` | `label` / `shortLabel` | `QuickTagBar` Compact Label | `hex` | Icon (`lucide-react`) | Tailwind Palette (`textClass` / `bgClass` / `badgeClass` color stem) | `placeholder` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `checkpoint` | Active | `K` | `Checkpoint` | `Checkpoint` | `#f97316` | `Flag` | `orange` (`text-orange-400`, `bg-orange-500/15 hover:bg-orange-500/25 active:bg-orange-500/30`, `bg-orange-500/15 text-orange-300 border-orange-500/30`) | `e.g. Ridge Fork — Trail Marker 3` |
| `parking` | Active | `P` | `Parking` | `Parking` | `#3b82f6` | `Car` | `blue` (`text-blue-400`, `bg-blue-500/15 hover:bg-blue-500/25 active:bg-blue-500/30`, `bg-blue-500/15 text-blue-300 border-blue-500/30`) | `e.g. Lot B — Level 2 Pillar 14` |
| `entry_gate` | Active | `G` | `Entry Gate` | `Gate` | `#10b981` | `DoorOpen` | `emerald` (`text-emerald-400`, `bg-emerald-500/15 hover:bg-emerald-500/25 active:bg-emerald-500/30`, `bg-emerald-500/15 text-emerald-300 border-emerald-500/30`) | `e.g. Gate 4 North Entrance` |
| `locker` | Active | `L` | `Locker` | `Locker` | `#0ea5e9` | `KeyRound` | `sky` (`text-sky-400`, `bg-sky-500/15 hover:bg-sky-500/25 active:bg-sky-500/30`, `bg-sky-500/15 text-sky-300 border-sky-500/30`) | `e.g. Locker #42 — West Wing` |
| `food_mart` | Active | `F` | `Mart / Food` | `Food` | `#f59e0b` | `Utensils` | `amber` (`text-amber-400`, `bg-amber-500/15 hover:bg-amber-500/25 active:bg-amber-500/30`, `bg-amber-500/15 text-amber-300 border-amber-500/30`) | `e.g. Espresso Bar / Food Court` |
| `custom` | Active | `C` | `Custom` | `Custom` | `#14b8a6` | `Crosshair` | `teal` (`text-teal-400`, `bg-teal-500/15 hover:bg-teal-500/25 active:bg-teal-500/30`, `bg-teal-500/15 text-teal-300 border-teal-500/30`) | `e.g. Family Meeting Point` |
| `stall` | Legacy | `S` | `Stall` | `Stall` | `#f43f5e` | `Store` | `rose` (`text-rose-400`, `bg-rose-500/15 hover:bg-rose-500/25 active:bg-rose-500/30`, `bg-rose-500/15 text-rose-300 border-rose-500/30`) | `e.g. Hall 3 — Booth #118` |

--------------------------------------------------------------------------------

## 3. Cryptography & Wire Formats

### 3.1 Core Cryptographic Primitives (`src/lib/crypto.ts`)
*   **Constants:** `PBKDF2_ITERATIONS = 250_000`, `SALT_BYTE_LENGTH = 16`, `IV_BYTE_LENGTH = 12`, `KEY_CHECK_SENTINEL = 'TAGXY-VAULT-VERIFIED-V1'`.
*   **RNG & Base64:**
    *   `randomBytes(length)` allocates an `ArrayBuffer(length)` and fills via `crypto.getRandomValues`.
    *   `bytesToBase64(bytes)` converts bytes to binary strings in `0x8000` (32,768-byte) slices before calling `btoa` (avoids call-stack limits on large photo blobs).
    *   `base64ToBytes(base64)` decodes via `atob` into a `Uint8Array<ArrayBuffer>`.
*   **Key Generation & Derivation:**
    *   `generateQuickVaultKey()`: `crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])`.
    *   `derivePassphraseKey(passphrase, salt)`: imports UTF-8 bytes of `passphrase` as non-extractable `'PBKDF2'` key material (`['deriveKey']`), then derives a non-extractable 256-bit `'AES-GCM'` key (`['encrypt', 'decrypt']`) with `{ name: 'PBKDF2', salt, iterations: 250_000, hash: 'SHA-256' }`.
*   **AEAD Encryption:**
    *   `encryptBytes(key, plaintext)`: generates a fresh 12-byte random IV and encrypts with `{ name: 'AES-GCM', iv }`, returning `{ iv, ciphertext }`.
    *   `decryptBytes(key, iv, ciphertext)`: decrypts with `{ name: 'AES-GCM', iv }`, returning `ArrayBuffer`.
    *   `encryptJson(key, payload)` / `decryptJson<T>(key, iv, ciphertext)`: UTF-8 `JSON.stringify` / `JSON.parse` over `encryptBytes` / `decryptBytes`.
*   **Passphrase Verification Sentinel:**
    *   `createKeyCheck(key)`: encrypts UTF-8 bytes of `'TAGXY-VAULT-VERIFIED-V1'` and returns `{ iv: base64, ciphertext: base64 }`.
    *   `verifyKeyCheck(key, envelope)`: decodes `iv` and `ciphertext`, decrypts with `key`, and returns `true` iff decoded UTF-8 strictly equals `'TAGXY-VAULT-VERIFIED-V1'`. Catches all errors and returns `false`.

### 3.2 Encrypted `.tagxy` Backup File Format (`src/lib/crypto.ts`)
*   **`encryptExportBundle(payload, passphrase)`:** Generates a fresh 16-byte `salt`, derives key via `derivePassphraseKey(passphrase, salt)`, encrypts `ExportPlaintextPayload` via `encryptJson`, and returns an `EncryptedExportFile` JSON object with `app: 'TagXY'`, `version: 1`, `format: 'tagxy-encrypted-v1'`, `kdf: 'PBKDF2-SHA256'`, `iterations: 250000`, `cipher: 'AES-256-GCM'`, `exportedAt: Date.now()`, and base64 `salt`, `iv`, `ciphertext`.
*   **`decryptExportBundle(bundle, passphrase)`:**
    1.  Checks `bundle && bundle.app === 'TagXY' && bundle.format === 'tagxy-encrypted-v1' && bundle.salt && bundle.iv && bundle.ciphertext`. If false, throws `Error('Invalid or unsupported .tagxy backup file.')`. (Does not check `version`, `kdf`, or `cipher` at runtime.)
    2.  Decodes `salt`, `iv`, and `ciphertext` via `base64ToBytes` (outside the `try/catch`; invalid base64 throws `DOMException` from `atob`).
    3.  Derives key using hardcoded `PBKDF2_ITERATIONS` (`250_000`, ignoring `bundle.iterations`).
    4.  Decrypts JSON inside `try/catch`; any decryption or JSON parse error throws `Error('Incorrect passphrase or corrupted backup file.')`.
*   **Download serialization (`BackupShareModal.tsx`):** Pretty-printed JSON (`JSON.stringify(bundle, null, 2)`), MIME `application/json`, filename `<slug>.tagxy` where `slug = activeSession.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'venue'`.

### 3.3 `TAGXY1:` Compact Coordinate QR & Deep-Link Format (`src/lib/qr.ts`)
*   **Prefix:** `QR_PREFIX = 'TAGXY1:'`.
*   **Compact JSON Schema:**
    ```json
    {
      "s": "<sessionName sliced to 40 chars>",
      "p": [
        ["<1-char category code, default 'C'>", "<pin label sliced to 32 chars>", 28.613900, 77.209000]
      ]
    }
    ```
*   **`encodePinsForQr(sessionName, pins, maxPins = 20)`:**
    *   Takes `pins.slice(0, maxPins)`. `truncated = pins.length > maxPins`, `includedCount = slice.length`.
    *   Rounds `lat` and `lng` via `Number(val.toFixed(6))`. Notes and photos are never included.
    *   Returns:
        *   `payload`: `'TAGXY1:' + JSON.stringify(compact)`
        *   `deepLinkUrl`: `'https://super-sam.github.io/TagXY/#TAGXY1:' + toBase64Url(utf8(json))`
        *   `truncated`, `includedCount`
*   **`decodeQrPayload(raw)`:**
    1.  Trims `raw`. If `#TAGXY1:` appears anywhere, slices starting at `TAGXY1:`. Strips leading `TAGXY1:` if present (prefix-less JSON or base64url is also accepted).
    2.  If body does not start with `'{'`, decodes via `fromBase64Url` + UTF-8 `TextDecoder`; decode errors throw `Error('Invalid TagXY share payload format.')`.
    3.  Parses JSON; errors throw `Error('Invalid TagXY QR payload JSON.')`.
    4.  Requires non-null object containing keys `'s'` and `'p'` where `Array.isArray(p)`; otherwise throws `Error('Payload does not contain valid TagXY coordinates.')`.
    5.  Filters `p` to array entries of length `>= 4` where `entry[2]` and `entry[3]` are finite numbers. Maps `entry[0]` via `CODE_TO_CATEGORY[code] ?? 'custom'`, and `label` via `String(label || 'Shared Pin').slice(0, 60)` (falsy check only; whitespace-only strings are kept).
    6.  If zero valid pins remain, throws `Error('No valid waypoints found in payload.')`.
    7.  Returns `{ sessionName: String(data.s || 'Shared Venue').slice(0, 60), pins }`.
*   **`generateQrSvg(payload)`:** Uses `QRCode.toString(payload, { type: 'svg', errorCorrectionLevel: payload.length > 260 ? 'L' : 'M', margin: 2, color: { dark: '#0f172a', light: '#f8fafc' } })`.

### 3.4 `LOCQR1:` Wire-Compatible Encrypted QR Format (`src/lib/locqr.ts`)
*   **Constants:** `LOCQR_PREFIX = 'LOCQR1:'`, `LOCQR_APP_URL = 'https://super-sam.github.io/LocQR/'`, `TAGXY_APP_URL = 'https://super-sam.github.io/TagXY/'`, `FLAG_COMPRESSED = 0x01`, `FLAG_STRUCTURED = 0x02`, `MIN_BINARY_LENGTH = 45` (`16 + 12 + 17`).
*   **Base64url:** `toBase64Url` replaces `+ -> -`, `/ -> _`, strips trailing `=`. `fromBase64Url` reverses replacements and restores `=` padding to a multiple of 4.
*   **Token Grammar & Extraction:**
    *   Canonical token: `LOCQR1:<cipherPart>[.<labelPart>]`.
    *   URL wrapper: `https://super-sam.github.io/LocQR/#LOCQR1:<cipherPart>[.<base64urlUtf8PublicLabel>]`.
    *   `extractLocQRToken(raw)`: trims input; if it starts with `#LOCQR1:`, strips the leading `#`; else if it does not start with `LOCQR1:`, slices from the **first** `#LOCQR1:` occurrence via `indexOf` (returning `null` if absent); splits remainder on `.` (at most 2 parts); requires `cipherPart.length >= 40` matching `/^[A-Za-z0-9_-]+$/`, and if `labelPart !== undefined`, requires `labelPart.length > 0` matching `/^[A-Za-z0-9_-]+$/`. Returns `null` on any mismatch.
    *   `extractLocQRPayload(raw)`: strips `.<labelPart>` if present, returning `LOCQR1:<cipherPart>` or `null`.
    *   `extractLocQRLabel(raw)`: base64url-decodes UTF-8 `labelPart`, trims, and returns `null` if absent, empty after trim, or invalid.
    *   `isLocQRInput(raw)`: returns `extractLocQRPayload(raw) !== null`.
    *   `formatLocQRUrl(rawLocqrPayload, publicLabel?)`: extracts canonical payload (or trims raw input), trims and slices `publicLabel` to max 64 chars, and formats `${LOCQR_APP_URL}#${canonical}` with optional `.${toBase64Url(utf8(trimmedLabel))}`.
*   **`encryptUrlForLocQR(url, passphrase, options?: { title?: string; publicLabel?: string })`:**
    1.  If `!passphrase`, throws `Error('Enter a passphrase to lock this LocQR.')`.
    2.  Constructs compact JSON `{ k: 'u', u: url.trim(), ...(options?.title?.trim() ? { t: options.title.trim() } : {}) }` and encodes UTF-8 bytes.
    3.  Sets `flags = FLAG_STRUCTURED` (`0x02`). Attempts raw deflate via `CompressionStream('deflate-raw')` only if `CompressionStream` exists and `rawBytes.length >= 48`; uses compressed bytes and sets `flags |= FLAG_COMPRESSED` (`0x01`) only when `compressed.length + 2 < rawBytes.length` (errors fall back silently to uncompressed).
    4.  Prepends 1-byte `flags` to body (`plaintext = [flags][body]`).
    5.  Generates random 16-byte `salt` and 12-byte `iv`, derives AES-256-GCM key via `derivePassphraseKey(passphrase, salt)`, encrypts `plaintext`.
    6.  Packs `wire = salt[16] || iv[12] || ciphertext` (ciphertext includes 16-byte GCM tag).
    7.  Returns `{ rawToken: 'LOCQR1:' + toBase64Url(wire), locqrUrl: formatLocQRUrl(rawToken, options?.publicLabel), compressed: Boolean(compressedBytes), iterations: 250_000 }`.
*   **`decryptLocQRPayload(rawInput, passphrase)`:**
    1.  Empty/falsy `passphrase` throws `Error('Enter the LocQR passphrase to unlock.')`.
    2.  Invalid token throws `Error('Not a valid LocQR (LOCQR1:) payload.')`.
    3.  Decodes `wire = fromBase64Url(cipherPart)`. If `wire.length < 45`, throws `Error('LocQR payload is truncated or corrupted.')`.
    4.  Splits `salt = wire[0..16)`, `iv = wire[16..28)`, `ciphertext = wire[28..]`, derives key, decrypts via `AES-GCM`; decryption errors throw `Error('Incorrect LocQR passphrase or tampered payload.')`.
    5.  If `decrypted.length < 2`, throws `Error('Decrypted LocQR envelope is empty.')`.
    6.  Reads `flags = decrypted[0]`, `body = decrypted.subarray(1)`. If `flags & 0x01`, decompresses via `DecompressionStream('deflate-raw')` (if unavailable, throws `Error('This browser cannot decompress deflate-raw LocQR payloads.')`).
    7.  Decodes UTF-8 `decodedText`. If `flags & 0x02` and `JSON.parse(decodedText)` yields `{ k: 'u', u: string, t?: string }`, returns `{ text: parsed.u, url: parsed.u, title: typeof parsed.t === 'string' ? parsed.t : undefined }`. Otherwise falls back to `{ text: decodedText }`.

--------------------------------------------------------------------------------

## 4. Local Persistence, Media & Offline Tile Caching

### 4.1 IndexedDB Vault (`src/lib/db.ts`)
*   **Database:** `tagxy-vault-db`, version `1`, lazily opened and cached in a module-scoped connection promise.
*   **Object Stores:**
    1.  `keys` (`keyPath: 'id'`): stores `VaultKeyEntry` (`{ id: string; key?: CryptoKey; activeSessionId?: string }`). Reserved IDs: `'quick-vault-key'` (holds `key`), `'vault-meta'` (holds `activeSessionId`).
    2.  `sessions` (`keyPath: 'id'`): stores plaintext `VenueSession`.
    3.  `pins` (`keyPath: 'id'`, index `'by-session'` on `'sessionId'`): stores `{ id: string; sessionId: string; iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer; updatedAt: number }`.
    4.  `photos` (`keyPath: 'pinId'`, index `'by-session'` on `'sessionId'`): stores `{ pinId: string; sessionId: string; mimeType: string; iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer }`.

#### Behavioral API Contracts
*   `getOrCreateQuickVaultKey()`: returns existing `keys['quick-vault-key'].key`, or generates via `generateQuickVaultKey()`, writes to `keys`, and returns it.
*   `getLastActiveSessionId()` / `setLastActiveSessionId(sessionId)`: reads/writes `keys['vault-meta'].activeSessionId`.
*   `listSessions()`: returns all `sessions` sorted descending by `updatedAt`.
*   `getSession(sessionId)`: returns `VenueSession | undefined`.
*   `createSession(name, options?: { lockMode?: LockMode; passphrase?: string })`:
    *   Defaults `lockMode` to `'quick'`, trims `name` with fallback `'Untitled Venue'`, generates UUID via `crypto.randomUUID()`, sets `createdAt = updatedAt = Date.now()`, `archived = false`, `pinCount = 0`.
    *   In `'passphrase'` mode: trims `options?.passphrase`; if missing or length `< 4`, throws `Error('Passphrase must be at least 4 characters.')`; generates 16-byte salt, derives key, creates `keyCheck`.
    *   In `'quick'` mode: calls `getOrCreateQuickVaultKey()`.
    *   Persists to `sessions` and returns `{ session, key }`.
*   `updateSessionMeta(sessionId, patch: Partial<Pick<VenueSession, 'name' | 'archived'>>)`: throws `Error('Session not found.')` if absent; merges `patch` (without trimming `patch.name`) and updates `updatedAt = Date.now()`.
*   `deleteSession(sessionId)`: in one `readwrite` transaction across `['sessions', 'pins', 'photos']`, deletes the session record and cascade-deletes all pin and photo keys matching `sessionId` via `'by-session'` indexes. Does not clear `keys['vault-meta']`.
*   `unlockSessionWithPassphrase(session, passphrase)`: if `lockMode !== 'passphrase'` or `!session.salt` or `!session.keyCheck`, falls back to `getOrCreateQuickVaultKey()` (which may initialize `'quick-vault-key'` in `keys`). Otherwise derives key from the **untrimmed** `passphrase` argument and `session.salt`; if `!verifyKeyCheck(derivedKey, session.keyCheck)`, throws `Error('Incorrect passphrase.')`.
*   `rekeySession(sessionId, currentKey, targetMode, newPassphrase?)`:
    *   Throws `Error('Session not found.')` if missing.
    *   For `targetMode === 'passphrase'`: checks `!newPassphrase || newPassphrase.length < 4` (untrimmed) -> throws `Error('Passphrase must be at least 4 characters.')`; derives `nextKey` with fresh 16-byte salt and `keyCheck`. For `'quick'`: uses `getOrCreateQuickVaultKey()` and clears `salt`/`keyCheck` to `undefined`.
    *   Reads all session pins and photos outside the write transaction, decrypts every record with `currentKey` and re-encrypts with `nextKey` (preserving each pin record's existing `rec.updatedAt`), then writes `updatedSession` (`...session` snapshot with updated `lockMode`, `salt`, `keyCheck`, `updatedAt = Date.now()`, without recounting `pinCount`), all re-encrypted pins, and all re-encrypted photos in a single `readwrite` transaction across `['sessions', 'pins', 'photos']`. Resolves to `{ session: updatedSession, key: nextKey }`.
*   `loadSessionPins(sessionId, key)`: reads `'by-session'` records from `pins`, decrypts each `Waypoint` (normalizing `rec.iv` into a fresh `ArrayBuffer`-backed `Uint8Array`), and returns pins sorted descending by `createdAt`.
*   `saveEncryptedPin(pin, key, photoBlob?: Blob | null)`:
    *   Encrypts `pin` and (if truthy `photoBlob`) encrypts `photoBlob` bytes (`mimeType: photoBlob.type || 'image/jpeg'`) prior to opening the transaction.
    *   In one `readwrite` transaction across `['pins', 'photos', 'sessions']`: upserts the pin record; if `photoBlob` is truthy upserts photo, if `photoBlob === null` deletes photo `pin.id`, if `photoBlob === undefined` leaves existing photo untouched; recalculates `session.pinCount` from `pins` `'by-session'` keys and sets `session.updatedAt = Date.now()`.
*   `deleteEncryptedPin(sessionId, pinId)`: in one `readwrite` transaction across `['pins', 'photos', 'sessions']`, deletes `pins[pinId]` and `photos[pinId]`, then recalculates `session.pinCount` and updates `session.updatedAt = Date.now()`.
*   `loadDecryptedPhotoBlob(pinId, key)`: returns `null` if no record exists in `photos`; otherwise decrypts and returns `new Blob([plainBuf], { type: record.mimeType || 'image/jpeg' })`.
*   `buildSessionExportPayload(session, key)`: loads decrypted pins; for each pin where `pin.hasPhoto` is truthy and `loadDecryptedPhotoBlob` returns a Blob, encodes bytes as `photoBase64`. Returns `{ sessionName: session.name, createdAt: session.createdAt, pins }`.
*   `importExportPayloadAsSession(payload)`: always creates a new `'quick'` session via `createSession(payload.sessionName, { lockMode: 'quick' })` (ignoring `payload.createdAt` so the restored session gets `createdAt = Date.now()`); for each pin assigns a fresh UUID (`crypto.randomUUID()`), decodes `photoBase64` if present (default MIME `'image/jpeg'`), sets `hasPhoto: Boolean(photoBlob)`, `photoMimeType: photoBlob?.type ?? item.photoMimeType`, `createdAt: item.createdAt || Date.now()`, `updatedAt: Date.now()`, and persists via `saveEncryptedPin`. Returns `{ session: updatedSession, key, pins }`.
*   `requestPersistentStorage()`: if `!navigator.storage`, returns `{ supported: false, persisted: false }`. Otherwise checks `persisted()`, calls `persist()` if not already persisted, and queries `estimate()` for `{ usageBytes, quotaBytes }`. Catches all storage API errors and returns `{ supported: true, persisted, usageBytes, quotaBytes }`.

### 4.2 Client-Side Photo Compression (`src/lib/photo.ts`)
*   **`compressPhotoFile(file, maxWidth = 800, quality = 0.75)`:**
    1.  Decodes via `createImageBitmap(file)` first; if `createImageBitmap` is undefined **or** rejects, falls back to `URL.createObjectURL(file)` + `HTMLImageElement` using dimensions `img.naturalWidth || img.width` and `img.naturalHeight || img.height` (rejects with `Error('Could not decode selected image.')` on `onerror`; note `objectUrl` is not revoked if `onerror` fires).
    2.  Computes `scale = width > maxWidth ? maxWidth / width : 1` (never upscales), `targetWidth = Math.max(1, Math.round(width * scale))`, `targetHeight = Math.max(1, Math.round(height * scale))`.
    3.  Draws onto `OffscreenCanvas` if defined and `canvas.getContext('2d')` is non-null; otherwise falls back to a detached `HTMLCanvasElement` (throws `Error('Canvas 2D context unavailable.')` if its `'2d'` context is null).
    4.  Attempts `'image/webp'` at `quality`; accepts only if returned Blob has `type === 'image/webp' && size > 0`. Otherwise encodes `'image/jpeg'` at `quality` (HTMLCanvasElement path throws `Error('Failed to encode compressed photo.')` if `toBlob` yields `null`).
    5.  Always calls image `cleanup()` (`bitmap.close()` or `URL.revokeObjectURL`) in `finally`.
*   **`formatBytes(bytes)`:** `< 1024` -> `${bytes} B`; `< 1048576` -> `${(bytes / 1024).toFixed(1)} KB`; `>= 1048576` -> `${(bytes / 1048576).toFixed(2)} MB`.

### 4.3 Geospatial Math & Offline Tile Caching (`src/lib/geo.ts`, `src/lib/tiles.ts`)
*   **Constants:** `EARTH_RADIUS_METERS = 6_371_000`, `OSM_TILE_URL_TEMPLATE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'`, `OSM_TILE_CACHE_NAME = 'tagxy-osm-tiles'`, `CUSTOM_TILE_CACHE_NAME = 'tagxy-custom-tiles'`, `localStorage` key `'tagxy-custom-tile-url'`.
*   **Geodesy (`src/lib/geo.ts`):**
    *   `haversineDistanceMeters(lat1, lng1, lat2, lng2)`: standard spherical Haversine with `Math.max(0, 1 - a)` guard before `Math.sqrt`.
    *   `initialBearingDegrees(lat1, lng1, lat2, lng2)`: spherical forward azimuth normalized to `[0, 360)`.
    *   `bearingToCardinal(bearingDegrees)`: normalizes to `[0, 360)` and maps `Math.round(normalized / 45) % 8` into `['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']`.
    *   `formatDistance(meters)`: non-finite -> `'—'`; `< 10` -> `${meters.toFixed(1)} m`; `< 1000` -> `${Math.round(meters)} m`; `>= 1000` -> `${(meters / 1000).toFixed(2)} km`.
    *   `formatCoords(lat, lng)`: `${lat.toFixed(5)}, ${lng.toFixed(5)}`.
    *   `latLngToTile(lat, lng, zoom)`: Web Mercator slippy-tile coordinates with `lat` clamped to `[-85.05112878, 85.05112878]` and `x, y` clamped to `[0, 2^zoom - 1]`.
    *   `tileCenterToLatLng(x, y, zoom)`: inverse Web Mercator at `(x + 0.5, y + 0.5)`.
    *   `computeTileUrlsInRadius(centerLat, centerLng, radiusMeters = 800, minZoom = 15, maxZoom = 18, tileTemplate = OSM_TILE_URL_TEMPLATE)`: computes lat/lng bounding box (`cosLat = Math.max(0.05, Math.cos(centerLat * DEG_TO_RAD))`); for each zoom `z` in `[minZoom, maxZoom]`, computes `tileMeters = (2 * Math.PI * 6_371_000 * cosLat) / 2^z` and `halfDiag = tileMeters * Math.SQRT1_2`, retaining every tile in the bounding box where `haversineDistanceMeters(centerLat, centerLng, tileCenter.lat, tileCenter.lng) <= radiusMeters + halfDiag`, replacing `{z}`, `{x}`, `{y}` in `tileTemplate`.
*   **Tile Cache Management (`src/lib/tiles.ts`):**
    *   **Type:** `TileDownloadProgress = { completed: number; total: number; cached: number; skipped: number; failed: number }`.
    *   `isOsmHostedTileUrl(template)`: returns `true` for `openstreetmap.org`, `*.openstreetmap.org`, `osm.org`, or `*.osm.org` hosts.
    *   `validateCustomTileTemplate(raw)`: requires `{z}`, `{x}`, `{y}` placeholders, `https:` (or `http://localhost` / `http://127.0.0.1`), and rejects any OSM-hosted tile URL.
    *   `getSavedCustomTileUrl()` / `saveCustomTileUrl(url)` / `getActiveTileTemplate(customUrl)`: read/write `localStorage['tagxy-custom-tile-url']` (re-validating on read) and fall back to `OSM_TILE_URL_TEMPLATE` when null or OSM-hosted.
    *   `precacheVenueTiles(centerLat, centerLng, tileTemplate, options = {}): Promise<TileDownloadProgress>`: hard-throws if `tileTemplate` is OSM-hosted or fails `validateCustomTileTemplate`; defaults `radiusMeters = 800`, `minZoom = 15`, `maxZoom = 18`, `concurrency = 6`. Initializes `progress = { completed: 0, total: urls.length, cached: 0, skipped: 0, failed: 0 }`. Throws `Error('Cache Storage API is not available in this browser context.')` if `typeof caches === 'undefined'`. Opens `'tagxy-custom-tiles'`, emits initial `{ ...progress }`, runs `Math.min(concurrency, urls.length || 1)` async workers, and **resolves** to the final `progress` object (even when aborted, never rejecting with `AbortError`):
        *   If `signal?.aborted` or `fetch` throws `DOMException` with `name === 'AbortError'`, the worker returns immediately without incrementing `completed`/`failed` and without calling `onProgress`.
        *   If `cache.match(url)` hits: increments `skipped` and `completed`, emits `{ ...progress }`, and skips network fetch.
        *   Otherwise fetches `{ mode: 'cors', credentials: 'omit', signal }`; if `response.ok || response.type === 'opaque'`, writes `cache.put(url, response.clone())` and increments `cached`; else increments `failed`. Any caught non-`AbortError` exception also increments `failed`. After every non-aborted fetch/failure attempt, increments `completed` and emits `{ ...progress }` to `onProgress`.
    *   `getCachedTileCounts()` / `getCachedTileCount()`: returns `{ osm, custom, total }` (or `total`) across `'tagxy-osm-tiles'` and `'tagxy-custom-tiles'`, returning zeros when `caches` is undefined or on error.
    *   `clearCachedTiles()`: no-op if `caches` is undefined; otherwise deletes both `'tagxy-osm-tiles'` and `'tagxy-custom-tiles'`.

--------------------------------------------------------------------------------

## 5. Device Sensors & Connectivity Hooks

### 5.1 Geolocation (`src/hooks/useGeolocation.ts`)
*   **Types:** `GeoStatus = 'idle' | 'searching' | 'ready' | 'denied' | 'unavailable'`; `LocateResult = { fix: GeoFix | null; error: string | null }`.
*   **Initial state:** `fix = null`, `status = ('geolocation' in navigator ? 'searching' : 'unavailable')`, `error = null`.
*   **Position conversion:** `accuracyMeters = Math.round(pos.coords.accuracy || 0)`, `timestamp = pos.timestamp || Date.now()`, `heading = pos.coords.heading`.
*   **Error formatting:**
    *   `PERMISSION_DENIED`: `'Location permission denied. Allow location access in your browser settings.'`
    *   `POSITION_UNAVAILABLE`: `'Location unavailable right now. Check GPS/Wi-Fi or drop a pin manually.'`
    *   `TIMEOUT`: `'Location request timed out. Tap locate again or move closer to a window.'`
    *   Fallback: `err.message || 'Unable to determine current location.'`
*   **Continuous watch (`startWatch` on mount, cleared on unmount):**
    *   If `navigator.geolocation` is missing: sets `status = 'unavailable'`, `error = 'Geolocation is not supported by this browser.'`, returns without calling `watchPosition`.
    *   Clears any existing watch, then starts high-accuracy watch (`{ enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }`).
    *   On fix: updates `fix`, sets `status = 'ready'`, `error = null`.
    *   On error: `PERMISSION_DENIED` sets `status = 'denied'` and formatted `error` (no retry, does not clear watch); any other error on `highAccuracy === true` silently restarts watch with `highAccuracy = false` (`{ enableHighAccuracy: false, maximumAge: 30000, timeout: 20000 }`); errors on `highAccuracy === false` set `error` while leaving `status` unchanged.
*   **Active locate (`locateNow(): Promise<LocateResult>`):** Never rejects; always resolves `{ fix, error }`:
    1.  Missing `navigator.geolocation`: sets `status = 'unavailable'`, `error = 'Geolocation is not supported by this browser.'`, resolves `{ fix: fixRef.current, error: msg }` (0 `getCurrentPosition` calls).
    2.  `!window.isSecureContext`: sets `error = 'Location requires HTTPS or localhost.'` (leaves `status` unchanged), resolves `{ fix: fixRef.current, error: msg }` (0 `getCurrentPosition` calls).
    3.  Transitions `status` to `'searching'` unless already `'ready'`.
    4.  Pass 1 (high accuracy): `getCurrentPosition({ enableHighAccuracy: true, maximumAge: 4000, timeout: 6500 })`. On success: updates `fix`, `status = 'ready'`, `error = null`, calls `startWatch(true)` if no active watch, resolves `{ fix: next, error: null }`. On `PERMISSION_DENIED`: sets `status = 'denied'`, sets `error`, resolves `{ fix: null, error: msg }`.
    5.  Pass 2 (indoor/network fallback): `getCurrentPosition({ enableHighAccuracy: false, maximumAge: 60000, timeout: 10000 })`. On success: updates `fix`, `status = 'ready'`, `error = null`, calls `startWatch(false)` if no active watch, resolves `{ fix: next, error: null }`.
    6.  Both passes fail: chooses error from `fallback.err`, else `highAcc.err`, else `'Could not get current location.'`; if `fallback.err?.code === PERMISSION_DENIED` sets `status = 'denied'`; sets `error` and resolves `{ fix: fixRef.current, error: msg }`.
*   **`requestCurrentFix()`:** Calls `locateNow()` and returns `res.fix` (`GeoFix | null`), inheriting all state updates and watch restarts while discarding `res.error`.

### 5.2 Compass & Orientation (`src/hooks/useCompass.ts`)
*   **Types:** `CompassPermissionState = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unsupported'`.
*   **`shortestAngleDelta(from, to)`:** Returns `(((to - from) % 360) + 540) % 360 - 180` in `[-180, 180)`.
*   **Permission initialization & `requestPermission()`:**
    *   Initial state: `'unsupported'` without `window` or `DeviceOrientationEvent`; `'prompt'` if `typeof DeviceOrientationEvent.requestPermission === 'function'`; `'granted'` otherwise.
    *   `requestPermission()`: without `DeviceOrientationEvent` sets `'unsupported'` and resolves `false`; if `requestPermission` API exists awaits it, sets returned `'granted' | 'denied'` and resolves `res === 'granted'` (catching rejections into `'denied'` / `false`); otherwise sets `'granted'` and resolves `true`.
*   **Sensor source lock & heading computation (active only when `active && permissionState === 'granted'`):**
    *   Registers capture-phase (`true`) `window` listeners for `'deviceorientationabsolute'` and `'deviceorientation'`. Resets `hasAbsoluteSourceRef.current = false` on effect start (retains `isAbsolute` state and smoothing refs across `active` toggles).
    *   **Priority 1 — iOS CoreMotion (`webkitCompassHeading`):** If numeric and non-NaN, discards readings when numeric `webkitCompassAccuracy < 0`; otherwise sets `hasAbsoluteSourceRef.current = true`, `isAbsolute = true`, `rawTarget = ((webkitCompassHeading % 360) + 360) % 360`, and returns early.
    *   **Priority 2 — W3C Absolute vs Relative Source Lock:** Treats `event.type === 'deviceorientationabsolute' || Boolean(e.absolute)` as absolute (`hasAbsoluteSourceRef.current = true`, `isAbsolute = true`). Once locked onto an absolute source, all subsequent non-absolute events are ignored so reference frames never mix.
    *   **Android/W3C heading (`computeAndroidHeading`):** Requires numeric non-NaN `e.alpha`. Reads `screenAngle = typeof window.screen?.orientation?.angle === 'number' ? angle : 0`. When `beta` and `gamma` are non-NaN numbers and `35 < beta < 145`, projects the rear-camera (`-Z`) vector onto the Earth East-North plane (`zx = cos(a)*sin(g) + sin(a)*sin(b)*cos(g)`, `zy = sin(a)*sin(g) - cos(a)*sin(b)*cos(g)`, `heading = atan2(-zx, -zy) * 180/PI + screenAngle`); otherwise computes flat heading `360 - alpha + screenAngle`. Normalizes result to `[0, 360)`.
*   **Smoothing & Commit Loop (`requestAnimationFrame`):**
    *   Gates the entire `tick` body (deadband, smoothing step, and state commit) to `now - lastFrameTime >= 34` ms (~25–30 fps).
    *   First valid `rawTarget` initializes `smoothed`, `unwrapped`, `lastCommitted`, `heading`, and `unwrappedHeading` directly.
    *   Subsequent frames compute `delta = shortestAngleDelta(smoothed, target)`. Deadband ignores `|delta| < 0.7°`. Adaptive smoothing factor: `0.24` (`|delta| > 25°`), `0.16` (`|delta| > 8°`), else `0.1`.
    *   Advances `smoothed` modulo `[0, 360)` and accumulates `unwrapped` continuously without wrapping. Commits React state (`setHeading`, `setUnwrappedHeading`) only when `|nextUnwrapped - lastCommitted| >= 0.4°`.

### 5.3 Online Connectivity (`src/hooks/useOnlineStatus.ts`)
*   Initializes from `typeof navigator !== 'undefined' ? navigator.onLine : true`. Subscribes to `window` `'online'` (`true`) and `'offline'` (`false`) events with cleanup on unmount.

--------------------------------------------------------------------------------

## 6. Application State Machine & UI Contracts

### 6.1 Entry Point & Root Coordinator (`src/main.tsx`, `src/App.tsx`)
*   **Boot (`src/main.tsx`):** Invokes `registerSW({ immediate: true })` and mounts `<StrictMode><App /></StrictMode>` into `document.getElementById('root')!`.
*   **Initialization Screen:** While `ready === false`, renders full-height (`h-dvh`) dark screen `"Initializing TagXY Encrypted Vault…"`.
*   **Async Bootstrap (`init`):**
    1.  Runs `Promise.all([requestPersistentStorage(), getCachedTileCount(), getOrCreateQuickVaultKey()])`.
    2.  Loads `listSessions()`. If empty, creates `'My Venue'` (`lockMode: 'quick'`).
    3.  Resolves initial active session in priority order: `getLastActiveSessionId()` match -> first non-archived session -> `existingSessions[0]`. If initial session has `lockMode === 'passphrase'`, opens `PassphrasePromptModal` in `'unlock'` mode.
    4.  If `window.location.hash.includes('TAGXY1:')`, attempts `decodeQrPayload(window.location.hash)`. On success, sets `incomingShare` banner state and clears the URL hash via `window.history.replaceState(null, '', window.location.pathname + window.location.search)` (silently ignoring malformed hashes).
    5.  Sets `ready = true`.
*   **Session & Key State Invariants:**
    *   `activeSessionKey` = `quickKeyRef.current` when `activeSession.lockMode === 'quick'`, or `unlockedKeysRef.current.get(activeSession.id) ?? null` when `'passphrase'`.
    *   `isActiveSessionLocked = Boolean(activeSession && activeSession.lockMode === 'passphrase' && !activeSessionKey)`.
    *   When `isActiveSessionLocked` is true: unmounts Map/Pins/Radar views and renders locked gate with `#btn-unlock-active-session` (clicking opens `PassphrasePromptModal` in `'unlock'` mode); disables `QuickTagBar` preset buttons; sets `TopBar` `floating = false`.
    *   Whenever `activeSession?.id` or `activeSessionKey` becomes `null`, immediately clears `pins = []`, `selectedPinId = null`, `adjustingPinId = null`. When both are present, asynchronously runs `loadSessionPins` with a `cancelled` guard (resetting `pins = []` on decryption error).
    *   **Handler Transitions:**
        *   `handleSelectSession(id)`: activates `id`, clears `selectedPinId`/`adjustingPinId`/`radarTargetPinId`, persists `setLastActiveSessionId(id)`, opens `'unlock'` modal if `'passphrase'` and not in `unlockedKeysRef`.
        *   `handleCreateSession(name, lockMode, passphrase?)`: creates session, caches key in `unlockedKeysRef` if `'passphrase'`, refreshes sessions, activates and persists `lastActiveSessionId`, clears `selectedPinId`/`adjustingPinId`, switches `activeView` to `'map'`, shows toast.
        *   `handleToggleArchive(id, archived)`: updates session metadata, refreshes sessions, shows `'Session archived'` / `'Session restored'`.
        *   `handleDeleteSession(id)`: deletes session, evicts key from `unlockedKeysRef`, refreshes sessions; if zero remain creates `'My Venue'` (`quick`) and activates it; else if deleted session was active switches to first non-archived session or `remaining[0]` and persists `lastActiveSessionId`; shows `'Session deleted'`.
        *   `handleLockSessionNow(id)`: deletes key from `unlockedKeysRef`; if active clears `pins` and `selectedPinId` immediately (`adjustingPinId` clears on the subsequent pin-load effect); shows lock toast.
        *   `handleRequestRekey(session, targetMode)`: closes `SessionVaultModal`, opens `PassphrasePromptModal` in `'set-passphrase'` or `'remove-passphrase'` mode.
        *   `handlePassphraseSubmit(passphrase)`: no-ops if `!passphraseModal`; `'unlock'` derives/verifies key and caches in `unlockedKeysRef`; `'set-passphrase'` / `'remove-passphrase'` require an available `currentKey` (else throws `Error('Unlock the session first before changing encryption mode.')`), call `rekeySession`, cache new key or evict key accordingly, refresh sessions, and show toast.
        *   `handleSaveNewPin(data)`: requires `activeSession` and `activeSessionKey` (else throws `Error('Unlock or select a session first.')`), creates `Waypoint` (`crypto.randomUUID()`, `createdAt === updatedAt`, `hasPhoto: Boolean(data.photoBlob)`, `photoMimeType: data.photoBlob?.type`), saves encrypted pin + optional photo, prepends to `pins`, sets `selectedPinId` and `radarTargetPinId` to new pin ID, refreshes sessions, shows toast.
        *   `handlePinDragged(pinId, lat, lng)` / `handleUpdatePin(pinId, label, note?)`: no-op without `activeSessionKey` or matching pin; drag always sets `manuallyAdjusted: true`; persists via `saveEncryptedPin` (leaving photo untouched) and updates local `pins`.
        *   `handleDeletePin(pinId)`: no-ops without `activeSession`; calls `deleteEncryptedPin`, removes from `pins`, clears matching `selectedPinId`/`radarTargetPinId`, refreshes sessions, shows toast.
        *   `handleImportExportPayload(payload)`: imports as `'quick'` session, refreshes sessions, activates & persists `lastActiveSessionId`, clears `selectedPinId`, shows toast.
        *   `handleImportQrSession(decoded)`: creates `'quick'` session, saves each pin with `crypto.randomUUID()`, `accuracyMeters: 15`, `manuallyAdjusted: false`, `hasPhoto: false`, refreshes sessions, activates & persists `lastActiveSessionId`, clears `selectedPinId`, switches `activeView` to `'map'`, shows toast.
        *   `handleFindTag(pinId)`: sets `radarTargetPinId` and `selectedPinId` to `pinId`, clears `adjustingPinId`, switches `activeView` to `'radar'`.
        *   `handleFocusOnMap(pinId)`: sets `selectedPinId` to `pinId`, switches `activeView` to `'map'`.
        *   `effectiveMapTarget`: resolves strictly in order `geoFix` -> `mapCenter` -> `pins[0]` -> `null`.
        *   `showToast(msg)`: displays `role="status"` toast banner and clears it after `3200 ms` only if `current === msg`.
        *   `darkTiles`: defaults to `true`, toggled via `VenueToolsSheet`.
        *   View mounting: while unlocked, `VenueMap` and `PinDetailSheet` remain mounted across `activeView` switches (toggled via `block` vs `hidden`) so Leaflet preserves camera state; `PinsListView` mounts only on `'pins'`; `CompassFinder` mounts only on `'radar'` with `targetPinId = radarTargetPinId ?? selectedPinId` and `onSelectTarget` syncing both `radarTargetPinId` and `selectedPinId`.
        *   `#TAGXY1:` banner: clicking `Import` clears `incomingShare` before awaiting `handleImportQrSession`; clicking dismiss clears `incomingShare`.

### 6.2 Component Contracts (`src/components/`)
*   **`TopBar`:** `floating` is `activeView === 'map' && !isActiveSessionLocked`. When floating, renders fixed `z-[480]` `pointer-events-none` header (controls `pointer-events-auto`); otherwise `relative z-30` dark header. Left pill `#btn-session-selector` shows `Lock` (locked passphrase), `LockOpen` (unlocked passphrase), or `ShieldCheck` (quick) and `activeSession?.name ?? 'Select Venue'`. Right controls show `'Offline'` badge only when `!isOnline`, emerald dot on `#btn-venue-tools` only when `cachedTileCount > 0`, and `.sr-only` GPS status inside `#btn-venue-tools` (`GPS accuracy ±<accuracyMeters>m`, `'GPS denied'`, or `'Searching GPS'`).
*   **`QuickTagBar`:** Renders 6 active preset buttons `#btn-quicktag-<PinCategory>` in order (`Checkpoint`, `Parking`, `Gate`, `Locker`, `Food`, `Custom`)—disabled only when `disabled === true`—above 3 always-enabled view tabs: `#tab-view-map` (`Map`), `#tab-view-pins` (`Pins` or `Pins (<pinCount>)` when `pinCount > 0`), and `#tab-view-radar` (`Find Tag`).
*   **`VenueMap`:**
    *   Initializes Leaflet in `#tagxy-leaflet-map` at `DEFAULT_CENTER = [28.6139, 77.209]`, `zoom: 17`, `minZoom: 3`, `maxZoom: 19`, `zoomControl: false`, `attributionControl: true`, dynamically mounting/swapping `L.tileLayer(tileUrlTemplate, { maxZoom: 19, maxNativeZoom: 18, crossOrigin: true, attribution })` whenever `tileUrlTemplate` changes (OpenStreetMap copyright link when `isOsmHostedTileUrl(tileUrlTemplate)` else `'Custom Tile Source'`). Applies `.tagxy-map-dark` wrapper class when `darkTiles` is true.
    *   Observes container via `ResizeObserver` -> `map.invalidateSize()`; notifies `onMapCenterChange` on `'moveend'`.
    *   Auto-centers once (guarded by `hasCenteredRef`) non-animated at zoom `17` on `userFix`, else `pins[0]`.
    *   User marker (`zIndexOffset: 500`, non-interactive) + blue accuracy circle clamped to `[4, 120]` m (fallback `10`).
    *   Pin markers: HTML-escapes `&`, `<`, `>` in `pin.label`; `zIndexOffset` order: adjusting (`1000`) > selected (`800`) > default (`100`). Accuracy circle clamped to `[4, 80]` m (fallback `12`), dashed `'4 4'` with opacity `0.18` / fill `0.05` when `manuallyAdjusted`, else solid `0.42` / `0.12`.
    *   Selection pan: `useEffect([selectedPinId, pins])` animates `map.panTo([pin.lat, pin.lng], { animate: true, duration: 0.35 })`.
    *   Drag-to-adjust: only marker matching `adjustingPinId` is draggable; shows banner with `#btn-cancel-drag-adjust` (reverts marker/circle to original coordinates) and `#btn-save-drag-adjust` (commits `pendingDragCoords` via `onPinDragged` and calls `onStopAdjusting`).
    *   Recenter FAB (`#btn-recenter-map`): positioned `bottom-[192px]` when `Boolean(selectedPinId && !adjustingPinId)` else `bottom-6`; status dot emerald (`userFix`), rose (`geoStatus === 'denied'`), or pulsing sky. Clicking (or incrementing `recenterNonce`) pans to existing `userFix` if present (`Math.max(map.getZoom(), 17)`), awaits `onLocateMe()`, invalidates size and centers on result, notifies `'Location locked (±Xm)'` only on initial lock (`!userFix`), or notifies `result.error` / `'Could not determine current location.'`.
*   **`PinDetailSheet`:** Renders `#pin-detail-sheet` (`z-[460]`) only when `pin && !isAdjusting`. Resets `editing` and `menuOpen` on `pin` change. Decrypts photo via `loadDecryptedPhotoBlob` when `pin.hasPhoto && sessionKey` (revoking Blob URL on cleanup). Overflow menu (`MoreVertical`) gates `'Edit details'` and `#btn-delete-pin`. Inline edit defaults blank label to `getCategoryMeta(pin.category).label` and blank note to `undefined`. Primary actions `#btn-pin-find-tag` and `#btn-pin-drag-adjust` hide while `editing`.
*   **`PinsListView`:** Shows search input and category filter pills (`All` + `CATEGORIES` + any `LEGACY_CATEGORIES` present in `pins`) only when `pins.length >= 4`. Matches trimmed lowercase query against `pin.label`, `pin.note`, or `getCategoryMeta(pin.category).label`. Sorts ascending by Haversine distance from `userFix` when available, else descending by `createdAt`. Differentiates empty states (`'No saved spots yet'` vs `'No matching spots'`).
*   **`CompassFinder`:** Resolves `targetPin = pins.find(p => p.id === targetPinId) ?? pins[0] ?? null`. When `!targetPin`, renders empty state without `#compass-finder-view` or `radar-*` test IDs. When `targetPin` exists, renders `#compass-finder-view`, target-switcher pills only if `pins.length > 1`, `data-testid="radar-distance"` (`formatDistance` or `'No GPS'`), `data-testid="radar-bearing"` (`<round(bearing)>° <cardinal>` or `'Waiting for GPS…'`), and decrypted photo if present. Uses `useCompass(!northUpLocked)`. Live compass mode (`!northUpLocked && heading !== null && unwrappedHeading !== null`) rotates arrow by `(bearingDeg - heading + 360) % 360` and dial by `-heading`, continuously unwrapped via `shortestAngleDelta`; North-Up mode rotates arrow by absolute `bearingDeg` and dial by `0`. Marks arrival at `distanceMeters !== null && distanceMeters <= 10`, replacing `data-testid="radar-arrow"` with an `'Arrived'` badge. Shows `#btn-enable-compass` when `permissionState === 'prompt' && !northUpLocked`; otherwise shows North-Up/Live toggle button.
*   **`QuickTagSheet`:** Returns `null` when `!category`. On truthy `category` change: resets all form fields, revokes prior photo preview URL, invokes `onRefreshFix()` (overriding `fix` and resetting `useFallbackCenter = false` if a fix resolves), and focuses `#input-pin-label` after `80 ms`. Resolves coordinates to `fallbackCenter` if `useFallbackCenter` or `!fix`, showing GPS/map-center toggle only when both exist. Enforces `maxLength={60}` on `#input-pin-label` and `maxLength={140}` on `#input-pin-note`; compresses `#input-pin-photo` (`accept="image/*"`, `capture="environment"`) at `(800, 0.75)`. Attaching a photo replaces the `"Add note"` / `"Add photo"` button row with the photo preview (so `"Add note"` is hidden if not already opened). On submit: requires defined coordinates, defaults blank label to `getCategoryMeta(category).label`, blank note to `undefined`, sets `accuracyMeters = usingMapFallback ? 15 : fix?.accuracyMeters ?? 15` and `manuallyAdjusted = usingMapFallback`, awaits `onSave`, then calls `onClose()`.
*   **`SessionVaultModal`:** Returns `null` when `!open`. Create form (`#input-new-session-name` `maxLength={50}`, `#input-new-session-passphrase`, `#btn-create-session`) requires non-empty trimmed name (`'Enter a venue or event name.'`) and, for `'passphrase'` mode, trimmed passphrase length `>= 4` (`'Passphrase must be at least 4 characters.'`); resets form and closes modal on success. Partitions Active vs Archived tabs. Treats session as unlocked iff `lockMode !== 'passphrase' || unlockedSessionIds.has(id)`. Shows immediate-lock button only when `isPassphrase && isUnlocked`, and rekey button only when `isUnlocked`. Clicking a session calls `onSelectSession` and `onClose()`. Displays `storageStatus.persisted` as `'Protected'` vs `'Best-Effort'`, `cachedTileCount`, and formatted `usageBytes` if defined.
*   **`PassphrasePromptModal`:** Returns `null` when `!mode || !session`. Supports `'unlock'`, `'set-passphrase'`, `'remove-passphrase'`. When not removing: auto-focuses `#input-vault-passphrase`, requires `passphrase.trim().length >= 4` (`'Passphrase must be at least 4 characters.'`) and (for `'set-passphrase'`) `passphrase === confirmPassphrase` (`'Passphrases do not match.'`). Submits `passphrase.trim()`, disables `#btn-submit-passphrase` while busy, clears inputs and closes only on resolution.
*   **`OfflineMapModal`:** Returns `null` when `!open`. Queries `getCachedTileCounts()` on open. Explains passive-only OSM caching (`tagxy-osm-tiles`), lets users configure/validate/reset a non-OSM custom XYZ tile URL (`onSaveCustomTileUrl`), and enables bulk `800m` (`z15–18`, `concurrency: 6`) pre-caching into `tagxy-custom-tiles` only when a custom tile provider is active. Disables `#btn-start-tile-download` when `!center || !isOnline`; swaps to `'Cancel Download'` while `downloading`; shows clear-cache button when `counts.total > 0 && !downloading`. Reset or header close cancels any active `AbortController` before updating/closing.
*   **`BackupShareModal`:** Returns `null` when `!open`. Defaults to `tab = 'qr'` and `qrMode = 'locqr'`. Resets `error`, `message`, `locqrUrl`, and prefills `locqrPublicLabel = activeSession?.name ?? ''` on open or session name change. Three tabs: `#tab-share-qr` (`#btn-qr-mode-locqr`, `#btn-qr-mode-plain`), `#tab-share-backup`, `#tab-share-import`.
    *   QR tab: shows empty state if `!activeSession || pins.length === 0`; caps QR encoding to `20` pins (`encodePinsForQr(activeSession.name, pins, 20)`). In **`plain` mode**, generates QR SVG from and copies `encodedQr.payload` (raw `TAGXY1:<JSON>`, not `deepLinkUrl`). In **`locqr` mode**, the form (`#input-locqr-passphrase`, label input `maxLength={48}`, `#btn-generate-locqr`) requires trimmed passphrase length `>= 4`, calls ``encryptUrlForLocQR(encodedQr.deepLinkUrl, locqrPassphrase.trim(), { title: `${activeSession.name} (${encodedQr.includedCount} TagXY pins)`, publicLabel: locqrPublicLabel.trim() || undefined })``, and generates QR SVG from and copies `result.locqrUrl` (not `rawToken`). Renders QR SVG asynchronously with a cleanup `cancelled` guard via `dangerouslySetInnerHTML`. Copy button writes to `navigator.clipboard.writeText` with `1800 ms` `'Copied!'` reset; LocQR mode renders an external `target="_blank" rel="noopener noreferrer"` `"Open in LocQR"` link.
    *   Backup tab: `#input-export-passphrase`, `#btn-export-tagxy` (disabled if `exportBusy || !activeSession || !sessionKey`), requires trimmed passphrase length `>= 4`, triggers `<slug>.tagxy` download.
    *   Import tab: (a) `.tagxy` file form (`accept=".tagxy,application/json"`) requires non-empty `importFileText` and trimmed `importPassphrase`, parses JSON, calls `decryptExportBundle` and `onImportExportPayload`; (b) paste form requires non-empty trimmed `pasteInput`; when `isLocQRInput` is true, previews `extractLocQRLabel` and shows passphrase input, decrypting via `decryptLocQRPayload` (delegating empty passphrase rejection there) before `decodeQrPayload` and `onImportQrSession`.
*   **`VenueToolsSheet`:** Returns `null` when `!open`. Closes on backdrop click. Four actions (each invoking `onClose()`): `#btn-offline-map`, `#btn-backup-share`, Venue Sessions, and `#btn-toggle-map-theme` (toggles `darkTiles`).
*   **`CategoryIcon` & `TagXYLogo`:** `CategoryIcon` renders category `lucide-react` icons (`w-5 h-5` default); `getCategorySvgPath` returns raw SVG shapes for Leaflet `DivIcon` markers (both default unknown categories to `'custom'`). `TagXYLogo` exports a decorative `64x64` SVG logo (`aria-hidden="true"`).

### 6.3 Stable DOM Selector Contract (`id` & `data-testid`)
*   **Root & Navigation:** `#root`, `#btn-session-selector`, `#btn-venue-tools`, `#btn-unlock-active-session`, `#btn-quicktag-checkpoint`, `#btn-quicktag-parking`, `#btn-quicktag-entry_gate`, `#btn-quicktag-locker`, `#btn-quicktag-food_mart`, `#btn-quicktag-custom`, `#tab-view-map`, `#tab-view-pins`, `#tab-view-radar`.
*   **Map & Pin Flows:** `#tagxy-leaflet-map`, `#btn-recenter-map`, `#btn-cancel-drag-adjust`, `#btn-save-drag-adjust`, `#pin-detail-sheet`, `#btn-pin-find-tag`, `#btn-pin-drag-adjust`, `#btn-delete-pin`, `#input-pin-label`, `#input-pin-note`, `#input-pin-photo`, `#btn-save-pin`.
*   **Radar Finder:** `#compass-finder-view`, `#btn-enable-compass`, `[data-testid="radar-arrow"]`, `[data-testid="radar-distance"]`, `[data-testid="radar-bearing"]`.
*   **Tools, Offline Map, Vault & Backup:** `#btn-offline-map`, `#btn-backup-share`, `#btn-toggle-map-theme`, `#btn-start-tile-download`, `#input-new-session-name`, `#input-new-session-passphrase`, `#btn-create-session`, `#input-vault-passphrase`, `#btn-submit-passphrase`, `#tab-share-qr`, `#tab-share-backup`, `#tab-share-import`, `#btn-qr-mode-locqr`, `#btn-qr-mode-plain`, `#input-locqr-passphrase`, `#btn-generate-locqr`, `#input-export-passphrase`, `#btn-export-tagxy`.

--------------------------------------------------------------------------------

## 7. Critical User Journeys (CUJs)

### CUJ 1: Cold Boot & One-Tap Encrypted Waypoint Capture
*   **Given:** A fresh browser with empty IndexedDB and granted geolocation access.
*   **When:** The user opens `/TagXY/`, taps `#btn-quicktag-locker`, enters a label in `#input-pin-label`, attaches a camera photo via `#input-pin-photo`, and submits `#btn-save-pin`.
*   **Then:** App creates the default `'My Venue'` (`quick`) session and non-extractable Quick Vault key in IndexedDB (`tagxy-vault-db`); photo compresses to `<= 800px` WebP (or JPEG fallback) at `0.75` quality; pin and photo encrypt with fresh 12-byte IVs and persist atomically updating `session.pinCount` to `1`; marker renders on `#tagxy-leaflet-map`, `#pin-detail-sheet` opens with decrypted photo preview, `radarTargetPinId` updates to the new pin, and a status toast confirms `Saved "<label>" (encrypted)`.

### CUJ 2: Indoor / No-GPS Fallback Tagging & Drag-to-Adjust Pin Precision
*   **Given:** An active unlocked session inside an indoor venue or trail canopy where high-accuracy GPS times out or is unavailable (`userFix === null`), and the user has panned `#tagxy-leaflet-map` over the target area (updating `mapCenter` via `'moveend'`).
*   **When:** The user taps `#btn-quicktag-checkpoint`, confirms the `"Map center"` coordinate indicator (or toggles `"Use map center"` when a low-accuracy GPS fix is present), submits `#btn-save-pin`, taps `#btn-pin-drag-adjust` in `#pin-detail-sheet`, drags the amber-ringed marker to the exact spot, and taps `#btn-save-drag-adjust` (or `#btn-cancel-drag-adjust` to abort).
*   **Then:** Initial save persists the encrypted waypoint with `manuallyAdjusted: true`, `accuracyMeters: 15`, and a dashed accuracy circle on the map. Entering adjust mode hides `#pin-detail-sheet`, raises the marker to `zIndexOffset: 1000`, and drags its accuracy circle in lockstep. Confirming `#btn-save-drag-adjust` persists the new `lat`/`lng` with `manuallyAdjusted: true` (leaving any stored photo untouched) and displays toast `Adjusted position for "<label>"`; cancelling `#btn-cancel-drag-adjust` reverts marker and circle coordinates with no IndexedDB write.

### CUJ 3: Offline Tile Caching & Zero-Network Compass Navigation
*   **Given:** An active unlocked session with at least one saved waypoint and initial online connectivity.
*   **When:** The user pans the venue map (passively caching viewed OSM tiles) — or configures a non-OSM custom XYZ tile provider in `#btn-venue-tools` -> `#btn-offline-map` and clicks `#btn-start-tile-download` until complete — goes offline, selects the pin, and taps `#btn-pin-find-tag`.
*   **Then:** Viewed OSM tiles (`tagxy-osm-tiles`, up to 600 entries / 7 days) or pre-cached custom tiles (`tagxy-custom-tiles`, `800m`, `z15–18`) are served offline by Workbox (`CacheFirst`); `TopBar` shows the `'Offline'` badge; `CompassFinder` displays Haversine distance and forward bearing computed directly from `userFix`, rotates the dial and arrow smoothly using smoothed compass heading and continuous unwrapping without `0°/360°` jumps (or locks North-Up), and replaces `radar-arrow` with the `'Arrived'` badge once `distanceMeters <= 10`.

### CUJ 4: Waypoint Search, Category Filtering, Inline Editing & Deletion
*   **Given:** An active unlocked session containing `>= 4` saved waypoints across multiple categories.
*   **When:** The user opens `#tab-view-pins`, filters by search text and category pill, taps a pin row to focus it on the map, opens `"More pin options"` in `#pin-detail-sheet` to edit the label/note (`Save`), and later re-opens the overflow menu to tap `#btn-delete-pin`.
*   **Then:** Search input and category filter pills render because `pins.length >= 4`; rows sort ascending by Haversine distance when `userFix` exists (else descending by `createdAt`); tapping a row switches to `'map'`, selects the pin, and smoothly pans Leaflet (`0.35s`) to it; inline edit updates encrypted pin data (defaulting empty label to `getCategoryMeta(pin.category).label` and empty note to `undefined`) without modifying stored photos; `#btn-delete-pin` removes both `pins[pinId]` and `photos[pinId]` and recalculates `session.pinCount` in one `readwrite` transaction while clearing matching `selectedPinId` and `radarTargetPinId`.

### CUJ 5: Passphrase Lock, Immediate Lock & Rekeying
*   **Given:** An active `'quick'` session containing encrypted pins and photos.
*   **When:** The user opens `#btn-session-selector`, clicks the rekey button on the session, enters a matching `>= 4`-char passphrase in `PassphrasePromptModal` (`#input-vault-passphrase` + confirm + `#btn-submit-passphrase`), and later clicks immediate lock in `SessionVaultModal`.
*   **Then:** All session pins and photos decrypt under the Quick Vault key and re-encrypt under a newly derived `PBKDF2-SHA256` (`250,000` iterations) key with 16-byte salt and sentinel `keyCheck`; locking evicts the key from `unlockedKeysRef`, clears in-memory `pins`, unmounts map/list/radar views, disables `QuickTagBar` presets, and renders the lock gate with `#btn-unlock-active-session` until the correct passphrase is re-entered.

### CUJ 6: Multi-Venue Session Management, Archiving & Empty-Vault Recovery
*   **Given:** An unlocked vault with an existing `'My Venue'` session.
*   **When:** The user opens `#btn-session-selector`, creates a new `'passphrase'` session (`#input-new-session-name`, `#input-new-session-passphrase`, `#btn-create-session`), switches between sessions, archives a completed venue, and deletes all sessions.
*   **Then:** Creating a `'passphrase'` session caches its derived `CryptoKey` in `unlockedKeysRef` (starting unlocked), activates it on `'map'`, and persists `lastActiveSessionId` in `keys['vault-meta']`. Archiving moves the session under the `Archived` tab via `updateSessionMeta`. Deleting a session cascade-deletes all matching `pins` and `photos` in one `readwrite` transaction and evicts its key from `unlockedKeysRef`; deleting the last remaining session automatically creates and activates a fresh `'My Venue'` (`lockMode: 'quick'`) session so the vault is never empty.

### CUJ 7: Encrypted LocQR & Plain Offline QR Sharing (`#TAGXY1:` Deep-Link Import)
*   **Given:** A sender session with `>= 1` pin and a recipient device.
*   **When:** The sender opens `#btn-backup-share` -> `#tab-share-qr` and either (a) selects `#btn-qr-mode-locqr`, enters a `>= 4`-char passphrase (`#input-locqr-passphrase`), and generates a LocQR URL (`#btn-generate-locqr`), or (b) selects `#btn-qr-mode-plain` to share a raw `TAGXY1:` QR/code; the recipient either opens the unlocked `https://super-sam.github.io/TagXY/#TAGXY1:<base64url>` link or pastes the `LOCQR1:` / `TAGXY1:` string in `#tab-share-import`.
*   **Then:** Up to 20 pins serialize without photos or notes (`encodePinsForQr`). LocQR mode wraps `deepLinkUrl` in a LocQR v1 `AES-256-GCM` structured URL envelope; Plain mode encodes raw `TAGXY1:<JSON>`. On the recipient device, deep-link `#TAGXY1:` fragments are parsed on boot, cleared from `window.location` via `history.replaceState`, and offered via the import banner; importing creates a new `'quick'` session (`accuracyMeters: 15`, `manuallyAdjusted: false`, `hasPhoto: false`), switches to `'map'`, and activates it.

### CUJ 8: Full Encrypted `.tagxy` Backup & Restore
*   **Given:** An unlocked session with waypoints and attached photos.
*   **When:** The user exports via `#tab-share-backup` (`#input-export-passphrase`, `#btn-export-tagxy`) with a `>= 4`-char passphrase and later restores the downloaded `<slug>.tagxy` file via `#tab-share-import` using the same passphrase.
*   **Then:** All pins and base64-encoded photos encrypt into a `tagxy-encrypted-v1` JSON file; restore decrypts via `PBKDF2-SHA256` (`250,000` rounds), creates a new `'quick'` session with fresh UUIDs for the session and every pin, re-encrypts pins and photos into local IndexedDB, and activates the restored session.

--------------------------------------------------------------------------------

## 8. Observed Implementation Edge Cases & Verification

### Observed Edge Cases (Current Behavior)
To preserve exact behavioral parity (or track for intentional hardening), note these verified behaviors in the current implementation:
1.  **Bootstrap unmount check (`src/App.tsx:148-176`):** `init` checks `if (!mounted) return;` after the first two awaits, but not after `await getLastActiveSessionId()`.
2.  **Backup envelope validation (`src/lib/crypto.ts:177-197`):** `decryptExportBundle` validates `app`, `format`, `salt`, `iv`, and `ciphertext` (not `version`, `kdf`, or `cipher`), and runs `base64ToBytes` outside `try/catch` (invalid base64 throws `DOMException` rather than the custom backup error).
3.  **Sync lock cleanup (`src/App.tsx:288-299`):** `handleLockSessionNow` clears `pins` and `selectedPinId` synchronously; `adjustingPinId` clears on the following `useEffect` render when `activeSessionKey` becomes `null`.
4.  **Rekey snapshot (`src/lib/db.ts:243-316`):** `rekeySession` reads records before async crypto work and writes the pre-read `...session` snapshot without recounting `pinCount`.
5.  **Image decode error URL cleanup (`src/lib/photo.ts:97-103`):** On the `HTMLImageElement` fallback path, if `el.onerror` fires, the created `objectUrl` is not revoked before rejecting.
6.  **Whitespace-only QR labels (`src/lib/qr.ts:148,158`):** `decodeQrPayload` uses falsiness (`||`) without `.trim()` when falling back to `'Shared Pin'` / `'Shared Venue'`.
7.  **LocQR public label prefill vs input cap (`src/components/BackupShareModal.tsx:97,455`):** `locqrPublicLabel` prefills from `activeSession?.name` (up to 50 chars) while `<input maxLength={48}>` limits only manual edits; `formatLocQRUrl` slices at 64 chars.
8.  **QuickTagSheet photo/note button row (`src/components/QuickTagSheet.tsx:271-317`):** Once a photo is attached, the `"Add note"` / `"Add photo"` row hides, so `"Add note"` cannot be opened unless toggled beforehand or after removing the photo.

### Verification Commands
No automated unit or E2E test suite is currently configured in `package.json`. Verify builds and static typing with:
*   **Typecheck:** `npm run typecheck` (`tsc -b --noEmit`)
*   **Production Build & PWA Bundle:** `npm run build` (`tsc -b && vite build`)
*   **Local Preview Server:** `npm run preview` (`vite preview --host 127.0.0.1 --port 4173`)

--------------------------------------------------------------------------------

*Drafted with EGM*
