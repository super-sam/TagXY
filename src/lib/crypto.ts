import type {
  EncryptedExportFile,
  ExportPlaintextPayload,
  KeyCheckEnvelope,
} from '../types/tagxy';

export const PBKDF2_ITERATIONS = 250_000;
export const SALT_BYTE_LENGTH = 16;
export const IV_BYTE_LENGTH = 12;

const KEY_CHECK_SENTINEL = 'TAGXY-VAULT-VERIFIED-V1';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(length);
  const view = new Uint8Array(buf);
  crypto.getRandomValues(view);
  return view;
}

export function bytesToBase64(bytes: Uint8Array | ArrayBuffer): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < arr.length; i += chunkSize) {
    const chunk = arr.subarray(i, Math.min(i + chunkSize, arr.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buf = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

/**
 * Generates a non-extractable AES-256-GCM CryptoKey for Quick Vault mode.
 * Stored directly in IndexedDB via structured clone so raw key bytes can never be exported.
 */
export async function generateQuickVaultKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Derives a non-extractable AES-256-GCM CryptoKey from a user passphrase
 * using PBKDF2-HMAC-SHA256 with 250,000 iterations and a 16-byte random salt.
 */
export async function derivePassphraseKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>
): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBytes(
  key: CryptoKey,
  plaintext: ArrayBuffer | Uint8Array<ArrayBuffer>
): Promise<{ iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer }> {
  const iv = randomBytes(IV_BYTE_LENGTH);
  const data = plaintext instanceof Uint8Array ? plaintext : new Uint8Array(plaintext);
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    data
  );
  return { iv, ciphertext };
}

export async function decryptBytes(
  key: CryptoKey,
  iv: Uint8Array<ArrayBuffer>,
  ciphertext: ArrayBuffer
): Promise<ArrayBuffer> {
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
}

export async function encryptJson<T>(
  key: CryptoKey,
  payload: T
): Promise<{ iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer }> {
  const encoded = textEncoder.encode(JSON.stringify(payload));
  const buf = new ArrayBuffer(encoded.byteLength);
  new Uint8Array(buf).set(encoded);
  return encryptBytes(key, buf);
}

export async function decryptJson<T>(
  key: CryptoKey,
  iv: Uint8Array<ArrayBuffer>,
  ciphertext: ArrayBuffer
): Promise<T> {
  const decrypted = await decryptBytes(key, iv, ciphertext);
  return JSON.parse(textDecoder.decode(decrypted)) as T;
}

export async function createKeyCheck(key: CryptoKey): Promise<KeyCheckEnvelope> {
  const encoded = textEncoder.encode(KEY_CHECK_SENTINEL);
  const buf = new ArrayBuffer(encoded.byteLength);
  new Uint8Array(buf).set(encoded);
  const { iv, ciphertext } = await encryptBytes(key, buf);
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(ciphertext),
  };
}

export async function verifyKeyCheck(
  key: CryptoKey,
  envelope: KeyCheckEnvelope
): Promise<boolean> {
  try {
    const iv = base64ToBytes(envelope.iv);
    const ciphertext = base64ToBytes(envelope.ciphertext).buffer;
    const plain = await decryptBytes(key, iv, ciphertext);
    return textDecoder.decode(plain) === KEY_CHECK_SENTINEL;
  } catch {
    return false;
  }
}

export async function encryptExportBundle(
  payload: ExportPlaintextPayload,
  passphrase: string
): Promise<EncryptedExportFile> {
  const salt = randomBytes(SALT_BYTE_LENGTH);
  const key = await derivePassphraseKey(passphrase, salt);
  const { iv, ciphertext } = await encryptJson(key, payload);
  return {
    app: 'TagXY',
    version: 1,
    format: 'tagxy-encrypted-v1',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    cipher: 'AES-256-GCM',
    exportedAt: Date.now(),
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(ciphertext),
  };
}

export async function decryptExportBundle(
  bundle: EncryptedExportFile,
  passphrase: string
): Promise<ExportPlaintextPayload> {
  if (
    !bundle ||
    bundle.app !== 'TagXY' ||
    bundle.format !== 'tagxy-encrypted-v1' ||
    !bundle.salt ||
    !bundle.iv ||
    !bundle.ciphertext
  ) {
    throw new Error('Invalid or unsupported .tagxy backup file.');
  }

  const salt = base64ToBytes(bundle.salt);
  const iv = base64ToBytes(bundle.iv);
  const ciphertext = base64ToBytes(bundle.ciphertext).buffer;
  const key = await derivePassphraseKey(passphrase, salt);

  try {
    return await decryptJson<ExportPlaintextPayload>(key, iv, ciphertext);
  } catch {
    throw new Error('Incorrect passphrase or corrupted backup file.');
  }
}
