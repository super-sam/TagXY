# Types (`src/types`)

## Overview
Defines the shared TypeScript domain types, wire/export schemas, and static waypoint category metadata used across TagXY's storage, encryption, QR serialization, sensor hooks, and React UI layers.

## Interface
- `[tagxy.ts:PinCategory]` Union type for waypoint categories: `'checkpoint' | 'parking' | 'entry_gate' | 'locker' | 'food_mart' | 'custom' | 'stall'` (`'stall'` retained for legacy vaults/exports).
- `[tagxy.ts:CategoryMeta]` Interface describing category display and encoding metadata (`id`, `code`, `label`, `shortLabel`, `placeholder`, `hex`, `bgClass`, `textClass`, `badgeClass`).
- `[tagxy.ts:CATEGORIES]` Constant `CategoryMeta[]` defining the 6 active quick-tag categories in display order (`checkpoint` `'K'`, `parking` `'P'`, `entry_gate` `'G'`, `locker` `'L'`, `food_mart` `'F'`, `custom` `'C'`) along with hex colors, Tailwind classes, and input placeholders.
- `[tagxy.ts:LEGACY_CATEGORIES]` Constant `CategoryMeta[]` defining retired categories retained for backward compatibility (`stall` `'S'`).
- `[tagxy.ts:ALL_CATEGORIES]` Constant `CategoryMeta[]` combining `CATEGORIES` and `LEGACY_CATEGORIES`.
- `[tagxy.ts:CATEGORY_MAP]` Constant `Record<PinCategory, CategoryMeta>` mapping each `PinCategory` ID across `ALL_CATEGORIES` to its `CategoryMeta` definition.
- `[tagxy.ts:CODE_TO_CATEGORY]` Constant `Record<string, PinCategory>` mapping each single-character category code (`'K'`, `'P'`, `'G'`, `'L'`, `'F'`, `'C'`, `'S'`) to its `PinCategory`.
- `[tagxy.ts:getCategoryMeta]` Function `(category: PinCategory) => CategoryMeta` returning `CATEGORY_MAP[category] ?? CATEGORY_MAP.custom`.
- `[tagxy.ts:GeoFix]` Interface for a geolocation reading (`lat`, `lng`, `accuracyMeters`, `timestamp`, optional `heading`).
- `[tagxy.ts:Waypoint]` Interface for a saved venue pin (`id`, `sessionId`, `category`, `label`, optional `note`, `lat`, `lng`, `accuracyMeters`, `manuallyAdjusted`, `hasPhoto`, optional `photoMimeType`, `createdAt`, `updatedAt`).
- `[tagxy.ts:LockMode]` Union type for session encryption mode: `'quick' | 'passphrase'`.
- `[tagxy.ts:KeyCheckEnvelope]` Interface holding base64-encoded AES-GCM key-verification fields (`iv`, `ciphertext`).
- `[tagxy.ts:VenueSession]` Interface for a venue session vault record (`id`, `name`, `createdAt`, `updatedAt`, `archived`, `lockMode`, `pinCount`, optional `salt`, optional `keyCheck`).
- `[tagxy.ts:EncryptedExportFile]` Interface for encrypted JSON backup files (`app: 'TagXY'`, `version: 1`, `format: 'tagxy-encrypted-v1'`, `kdf: 'PBKDF2-SHA256'`, `iterations: 250000`, `cipher: 'AES-256-GCM'`, `exportedAt`, `salt`, `iv`, `ciphertext`).
- `[tagxy.ts:ExportPlaintextPin]` Interface extending `Waypoint` with optional `photoBase64`.
- `[tagxy.ts:ExportPlaintextPayload]` Interface for decrypted export bundles (`sessionName`, `createdAt`, `pins: ExportPlaintextPin[]`).
- `[tagxy.ts:ActiveView]` Union type for primary workspace tabs: `'map' | 'pins' | 'radar'`.

## Invariants
- `[tagxy.ts:CATEGORY_MAP]` Populated at module load by reducing `ALL_CATEGORIES` over all 7 unique `PinCategory` IDs (6 active + 1 legacy `'stall'`) so every `PinCategory` has a corresponding `CategoryMeta` entry.
- `[tagxy.ts:CODE_TO_CATEGORY]` Populated at module load by reducing `ALL_CATEGORIES` over unique 1-character codes (`'K'`, `'P'`, `'G'`, `'L'`, `'F'`, `'C'`, `'S'`) without key collisions.
- `[tagxy.ts:getCategoryMeta]` Always returns a valid `CategoryMeta`, falling back to `CATEGORY_MAP.custom` if an unrecognized runtime value is passed from an external backup.
- `[tagxy.ts:KeyCheckEnvelope]` `iv` represents a base64-encoded 12-byte IV and `ciphertext` represents base64-encoded AES-GCM ciphertext.
- `[tagxy.ts:VenueSession]` `salt` is a base64-encoded 16-byte PBKDF2 salt when `lockMode === 'passphrase'`.
- `[tagxy.ts:EncryptedExportFile]` Literal type constraints fix `app` to `'TagXY'`, `version` to `1`, `format` to `'tagxy-encrypted-v1'`, `kdf` to `'PBKDF2-SHA256'`, `iterations` to `250000`, and `cipher` to `'AES-256-GCM'`, with base64-encoded `salt` (16 bytes), `iv` (12 bytes), and `ciphertext` of `ExportPlaintextPayload`.
- `[tagxy.ts:ExportPlaintextPin]` Preserves all `Waypoint` fields while optionally attaching `photoBase64`.

## Side Effects
- None

## Verification
- Run: `npm run typecheck && npm run build` (no `test` script is defined in `package.json`)
