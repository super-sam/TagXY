import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  ExportPlaintextPayload,
  ExportPlaintextPin,
  LockMode,
  VenueSession,
  Waypoint,
} from '../types/tagxy';
import {
  base64ToBytes,
  bytesToBase64,
  createKeyCheck,
  decryptBytes,
  decryptJson,
  derivePassphraseKey,
  encryptBytes,
  encryptJson,
  generateQuickVaultKey,
  randomBytes,
  SALT_BYTE_LENGTH,
  verifyKeyCheck,
} from './crypto';

const DB_NAME = 'tagxy-vault-db';
const DB_VERSION = 1;
const QUICK_KEY_ID = 'quick-vault-key';
const VAULT_META_ID = 'vault-meta';

interface EncryptedPinRecord {
  id: string;
  sessionId: string;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
  updatedAt: number;
}

interface EncryptedPhotoRecord {
  pinId: string;
  sessionId: string;
  mimeType: string;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: ArrayBuffer;
}

interface VaultKeyEntry {
  id: string;
  key?: CryptoKey;
  activeSessionId?: string;
}

interface TagXYDB extends DBSchema {
  keys: {
    key: string;
    value: VaultKeyEntry;
  };
  sessions: {
    key: string;
    value: VenueSession;
  };
  pins: {
    key: string;
    value: EncryptedPinRecord;
    indexes: { 'by-session': string };
  };
  photos: {
    key: string;
    value: EncryptedPhotoRecord;
    indexes: { 'by-session': string };
  };
}

let dbPromise: Promise<IDBPDatabase<TagXYDB>> | null = null;

function getDb(): Promise<IDBPDatabase<TagXYDB>> {
  if (!dbPromise) {
    dbPromise = openDB<TagXYDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('keys')) {
          db.createObjectStore('keys', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('sessions')) {
          db.createObjectStore('sessions', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('pins')) {
          const pinStore = db.createObjectStore('pins', { keyPath: 'id' });
          pinStore.createIndex('by-session', 'sessionId');
        }
        if (!db.objectStoreNames.contains('photos')) {
          const photoStore = db.createObjectStore('photos', { keyPath: 'pinId' });
          photoStore.createIndex('by-session', 'sessionId');
        }
      },
    });
  }
  return dbPromise;
}

function toArrayBufferView(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(bytes.byteLength);
  const view = new Uint8Array(buf);
  view.set(bytes);
  return view;
}

/**
 * Ensures a non-extractable AES-256-GCM Quick Vault CryptoKey exists in IndexedDB.
 */
export async function getOrCreateQuickVaultKey(): Promise<CryptoKey> {
  const db = await getDb();
  const existing = await db.get('keys', QUICK_KEY_ID);
  if (existing?.key) {
    return existing.key;
  }
  const key = await generateQuickVaultKey();
  await db.put('keys', { id: QUICK_KEY_ID, key });
  return key;
}

export async function getLastActiveSessionId(): Promise<string | undefined> {
  const db = await getDb();
  const meta = await db.get('keys', VAULT_META_ID);
  return meta?.activeSessionId;
}

export async function setLastActiveSessionId(sessionId: string): Promise<void> {
  const db = await getDb();
  await db.put('keys', { id: VAULT_META_ID, activeSessionId: sessionId });
}

export async function listSessions(): Promise<VenueSession[]> {
  const db = await getDb();
  const all = await db.getAll('sessions');
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getSession(sessionId: string): Promise<VenueSession | undefined> {
  const db = await getDb();
  return db.get('sessions', sessionId);
}

export async function createSession(
  name: string,
  options?: { lockMode?: LockMode; passphrase?: string }
): Promise<{ session: VenueSession; key: CryptoKey }> {
  const db = await getDb();
  const now = Date.now();
  const id = crypto.randomUUID();
  const lockMode: LockMode = options?.lockMode ?? 'quick';

  let key: CryptoKey;
  let saltBase64: string | undefined;
  let keyCheck: VenueSession['keyCheck'];

  if (lockMode === 'passphrase') {
    const passphrase = options?.passphrase?.trim();
    if (!passphrase || passphrase.length < 4) {
      throw new Error('Passphrase must be at least 4 characters.');
    }
    const salt = randomBytes(SALT_BYTE_LENGTH);
    key = await derivePassphraseKey(passphrase, salt);
    saltBase64 = bytesToBase64(salt);
    keyCheck = await createKeyCheck(key);
  } else {
    key = await getOrCreateQuickVaultKey();
  }

  const session: VenueSession = {
    id,
    name: name.trim() || 'Untitled Venue',
    createdAt: now,
    updatedAt: now,
    archived: false,
    lockMode,
    pinCount: 0,
    salt: saltBase64,
    keyCheck,
  };

  await db.put('sessions', session);
  return { session, key };
}

export async function updateSessionMeta(
  sessionId: string,
  patch: Partial<Pick<VenueSession, 'name' | 'archived'>>
): Promise<VenueSession> {
  const db = await getDb();
  const current = await db.get('sessions', sessionId);
  if (!current) throw new Error('Session not found.');
  const updated: VenueSession = {
    ...current,
    ...patch,
    updatedAt: Date.now(),
  };
  await db.put('sessions', updated);
  return updated;
}

export async function deleteSession(sessionId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['sessions', 'pins', 'photos'], 'readwrite');
  await tx.objectStore('sessions').delete(sessionId);

  const pinKeys = await tx.objectStore('pins').index('by-session').getAllKeys(sessionId);
  for (const key of pinKeys) {
    await tx.objectStore('pins').delete(key);
  }

  const photoKeys = await tx.objectStore('photos').index('by-session').getAllKeys(sessionId);
  for (const key of photoKeys) {
    await tx.objectStore('photos').delete(key);
  }

  await tx.done;
}

export async function unlockSessionWithPassphrase(
  session: VenueSession,
  passphrase: string
): Promise<CryptoKey> {
  if (session.lockMode !== 'passphrase' || !session.salt || !session.keyCheck) {
    return getOrCreateQuickVaultKey();
  }
  const salt = base64ToBytes(session.salt);
  const derivedKey = await derivePassphraseKey(passphrase, salt);
  const valid = await verifyKeyCheck(derivedKey, session.keyCheck);
  if (!valid) {
    throw new Error('Incorrect passphrase.');
  }
  return derivedKey;
}

/**
 * Re-encrypts every pin and photo in a session when switching between Quick Vault and Passphrase Lock.
 */
export async function rekeySession(
  sessionId: string,
  currentKey: CryptoKey,
  targetMode: LockMode,
  newPassphrase?: string
): Promise<{ session: VenueSession; key: CryptoKey }> {
  const db = await getDb();
  const session = await db.get('sessions', sessionId);
  if (!session) throw new Error('Session not found.');

  let nextKey: CryptoKey;
  let nextSalt: string | undefined;
  let nextKeyCheck: VenueSession['keyCheck'];

  if (targetMode === 'passphrase') {
    if (!newPassphrase || newPassphrase.length < 4) {
      throw new Error('Passphrase must be at least 4 characters.');
    }
    const salt = randomBytes(SALT_BYTE_LENGTH);
    nextKey = await derivePassphraseKey(newPassphrase, salt);
    nextSalt = bytesToBase64(salt);
    nextKeyCheck = await createKeyCheck(nextKey);
  } else {
    nextKey = await getOrCreateQuickVaultKey();
  }

  // Decrypt all existing pins and photos with currentKey
  const encryptedPins = await db.getAllFromIndex('pins', 'by-session', sessionId);
  const encryptedPhotos = await db.getAllFromIndex('photos', 'by-session', sessionId);

  const reencryptedPins: EncryptedPinRecord[] = [];
  for (const rec of encryptedPins) {
    const plain = await decryptJson<Waypoint>(
      currentKey,
      toArrayBufferView(rec.iv),
      rec.ciphertext
    );
    const { iv, ciphertext } = await encryptJson(nextKey, plain);
    reencryptedPins.push({
      id: rec.id,
      sessionId: rec.sessionId,
      iv,
      ciphertext,
      updatedAt: rec.updatedAt,
    });
  }

  const reencryptedPhotos: EncryptedPhotoRecord[] = [];
  for (const photo of encryptedPhotos) {
    const plainBytes = await decryptBytes(
      currentKey,
      toArrayBufferView(photo.iv),
      photo.ciphertext
    );
    const { iv, ciphertext } = await encryptBytes(nextKey, plainBytes);
    reencryptedPhotos.push({
      pinId: photo.pinId,
      sessionId: photo.sessionId,
      mimeType: photo.mimeType,
      iv,
      ciphertext,
    });
  }

  const updatedSession: VenueSession = {
    ...session,
    lockMode: targetMode,
    salt: nextSalt,
    keyCheck: nextKeyCheck,
    updatedAt: Date.now(),
  };

  const tx = db.transaction(['sessions', 'pins', 'photos'], 'readwrite');
  await tx.objectStore('sessions').put(updatedSession);
  for (const pin of reencryptedPins) {
    await tx.objectStore('pins').put(pin);
  }
  for (const photo of reencryptedPhotos) {
    await tx.objectStore('photos').put(photo);
  }
  await tx.done;

  return { session: updatedSession, key: nextKey };
}

export async function loadSessionPins(
  sessionId: string,
  key: CryptoKey
): Promise<Waypoint[]> {
  const db = await getDb();
  const records = await db.getAllFromIndex('pins', 'by-session', sessionId);
  const pins: Waypoint[] = [];

  for (const rec of records) {
    const pin = await decryptJson<Waypoint>(
      key,
      toArrayBufferView(rec.iv),
      rec.ciphertext
    );
    pins.push(pin);
  }

  return pins.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveEncryptedPin(
  pin: Waypoint,
  key: CryptoKey,
  photoBlob?: Blob | null
): Promise<void> {
  const db = await getDb();
  const { iv, ciphertext } = await encryptJson(key, pin);

  let photoRecord: EncryptedPhotoRecord | null = null;
  if (photoBlob) {
    const buf = await photoBlob.arrayBuffer();
    const encPhoto = await encryptBytes(key, buf);
    photoRecord = {
      pinId: pin.id,
      sessionId: pin.sessionId,
      mimeType: photoBlob.type || 'image/jpeg',
      iv: encPhoto.iv,
      ciphertext: encPhoto.ciphertext,
    };
  }

  const tx = db.transaction(['pins', 'photos', 'sessions'], 'readwrite');
  await tx.objectStore('pins').put({
    id: pin.id,
    sessionId: pin.sessionId,
    iv,
    ciphertext,
    updatedAt: pin.updatedAt,
  });

  if (photoRecord) {
    await tx.objectStore('photos').put(photoRecord);
  } else if (photoBlob === null) {
    await tx.objectStore('photos').delete(pin.id);
  }

  const session = await tx.objectStore('sessions').get(pin.sessionId);
  if (session) {
    const pinKeys = await tx
      .objectStore('pins')
      .index('by-session')
      .getAllKeys(pin.sessionId);
    session.pinCount = pinKeys.length;
    session.updatedAt = Date.now();
    await tx.objectStore('sessions').put(session);
  }

  await tx.done;
}

export async function deleteEncryptedPin(
  sessionId: string,
  pinId: string
): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['pins', 'photos', 'sessions'], 'readwrite');
  await tx.objectStore('pins').delete(pinId);
  await tx.objectStore('photos').delete(pinId);

  const session = await tx.objectStore('sessions').get(sessionId);
  if (session) {
    const pinKeys = await tx
      .objectStore('pins')
      .index('by-session')
      .getAllKeys(sessionId);
    session.pinCount = pinKeys.length;
    session.updatedAt = Date.now();
    await tx.objectStore('sessions').put(session);
  }
  await tx.done;
}

export async function loadDecryptedPhotoBlob(
  pinId: string,
  key: CryptoKey
): Promise<Blob | null> {
  const db = await getDb();
  const record = await db.get('photos', pinId);
  if (!record) return null;
  const plainBuf = await decryptBytes(
    key,
    toArrayBufferView(record.iv),
    record.ciphertext
  );
  return new Blob([plainBuf], { type: record.mimeType || 'image/jpeg' });
}

export async function buildSessionExportPayload(
  session: VenueSession,
  key: CryptoKey
): Promise<ExportPlaintextPayload> {
  const pins = await loadSessionPins(session.id, key);
  const exportPins: ExportPlaintextPin[] = [];

  for (const pin of pins) {
    let photoBase64: string | undefined;
    if (pin.hasPhoto) {
      const blob = await loadDecryptedPhotoBlob(pin.id, key);
      if (blob) {
        const buf = await blob.arrayBuffer();
        photoBase64 = bytesToBase64(buf);
      }
    }
    exportPins.push({ ...pin, photoBase64 });
  }

  return {
    sessionName: session.name,
    createdAt: session.createdAt,
    pins: exportPins,
  };
}

export async function importExportPayloadAsSession(
  payload: ExportPlaintextPayload
): Promise<{ session: VenueSession; key: CryptoKey; pins: Waypoint[] }> {
  const { session, key } = await createSession(payload.sessionName, {
    lockMode: 'quick',
  });
  const importedPins: Waypoint[] = [];

  for (const item of payload.pins) {
    const newId = crypto.randomUUID();
    let photoBlob: Blob | undefined;
    if (item.photoBase64) {
      const bytes = base64ToBytes(item.photoBase64);
      photoBlob = new Blob([bytes], { type: item.photoMimeType || 'image/jpeg' });
    }
    const pin: Waypoint = {
      id: newId,
      sessionId: session.id,
      category: item.category,
      label: item.label,
      note: item.note,
      lat: item.lat,
      lng: item.lng,
      accuracyMeters: item.accuracyMeters,
      manuallyAdjusted: item.manuallyAdjusted,
      hasPhoto: Boolean(photoBlob),
      photoMimeType: photoBlob?.type ?? item.photoMimeType,
      createdAt: item.createdAt || Date.now(),
      updatedAt: Date.now(),
    };
    await saveEncryptedPin(pin, key, photoBlob);
    importedPins.push(pin);
  }

  const updatedSession = (await getSession(session.id)) ?? session;
  return { session: updatedSession, key, pins: importedPins };
}

export interface StorageStatus {
  supported: boolean;
  persisted: boolean;
  usageBytes?: number;
  quotaBytes?: number;
}

export async function requestPersistentStorage(): Promise<StorageStatus> {
  if (!navigator.storage) {
    return { supported: false, persisted: false };
  }
  let persisted = false;
  try {
    persisted = (await navigator.storage.persisted?.()) ?? false;
    if (!persisted && navigator.storage.persist) {
      persisted = await navigator.storage.persist();
    }
  } catch {
    persisted = false;
  }

  let usageBytes: number | undefined;
  let quotaBytes: number | undefined;
  try {
    const estimate = await navigator.storage.estimate?.();
    usageBytes = estimate?.usage;
    quotaBytes = estimate?.quota;
  } catch {
    // ignore estimate errors
  }

  return {
    supported: true,
    persisted,
    usageBytes,
    quotaBytes,
  };
}
