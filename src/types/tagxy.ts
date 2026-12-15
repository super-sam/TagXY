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

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'checkpoint',
    code: 'K',
    label: 'Checkpoint',
    shortLabel: 'Checkpoint',
    placeholder: 'e.g. Ridge Fork — Trail Marker 3',
    hex: '#f97316',
    bgClass: 'bg-orange-500/15 hover:bg-orange-500/25 active:bg-orange-500/30',
    textClass: 'text-orange-400',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  },
  {
    id: 'parking',
    code: 'P',
    label: 'Parking',
    shortLabel: 'Parking',
    placeholder: 'e.g. Lot B — Level 2 Pillar 14',
    hex: '#3b82f6',
    bgClass: 'bg-blue-500/15 hover:bg-blue-500/25 active:bg-blue-500/30',
    textClass: 'text-blue-400',
    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  },
  {
    id: 'entry_gate',
    code: 'G',
    label: 'Entry Gate',
    shortLabel: 'Entry Gate',
    placeholder: 'e.g. Gate 4 North Entrance',
    hex: '#10b981',
    bgClass: 'bg-emerald-500/15 hover:bg-emerald-500/25 active:bg-emerald-500/30',
    textClass: 'text-emerald-400',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  {
    id: 'locker',
    code: 'L',
    label: 'Locker',
    shortLabel: 'Locker',
    placeholder: 'e.g. Locker #42 — West Wing',
    hex: '#0ea5e9',
    bgClass: 'bg-sky-500/15 hover:bg-sky-500/25 active:bg-sky-500/30',
    textClass: 'text-sky-400',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
  {
    id: 'food_mart',
    code: 'F',
    label: 'Mart / Food',
    shortLabel: 'Mart / Food',
    placeholder: 'e.g. Espresso Bar / Food Court',
    hex: '#f59e0b',
    bgClass: 'bg-amber-500/15 hover:bg-amber-500/25 active:bg-amber-500/30',
    textClass: 'text-amber-400',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  {
    id: 'custom',
    code: 'C',
    label: 'Custom',
    shortLabel: 'Custom',
    placeholder: 'e.g. Family Meeting Point',
    hex: '#14b8a6',
    bgClass: 'bg-teal-500/15 hover:bg-teal-500/25 active:bg-teal-500/30',
    textClass: 'text-teal-400',
    badgeClass: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  },
];

export const LEGACY_CATEGORIES: CategoryMeta[] = [
  {
    id: 'stall',
    code: 'S',
    label: 'Stall',
    shortLabel: 'Stall',
    placeholder: 'e.g. Hall 3 — Booth #118',
    hex: '#f43f5e',
    bgClass: 'bg-rose-500/15 hover:bg-rose-500/25 active:bg-rose-500/30',
    textClass: 'text-rose-400',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
];

export const ALL_CATEGORIES: CategoryMeta[] = [
  ...CATEGORIES,
  ...LEGACY_CATEGORIES,
];

export const CATEGORY_MAP: Record<PinCategory, CategoryMeta> = ALL_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<PinCategory, CategoryMeta>
);

export const CODE_TO_CATEGORY: Record<string, PinCategory> = ALL_CATEGORIES.reduce(
  (acc, item) => {
    acc[item.code] = item.id;
    return acc;
  },
  {} as Record<string, PinCategory>
);

export function getCategoryMeta(category: PinCategory): CategoryMeta {
  return CATEGORY_MAP[category] ?? CATEGORY_MAP.custom;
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
  iv: string; // base64 12-byte IV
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
  salt?: string; // base64 16-byte PBKDF2 salt when lockMode === 'passphrase'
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
  salt: string; // base64 16-byte salt
  iv: string; // base64 12-byte IV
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
