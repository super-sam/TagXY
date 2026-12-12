/**
 * Wire-compatible LocQR (https://super-sam.github.io/LocQR/) cryptographic codec.
 *
 * Wire format (v1):
 *   LOCQR1:<base64url(salt[16] || iv[12] || ciphertext_with_16B_gcm_tag)>
 *
 * Plaintext envelope inside AES-256-GCM (PBKDF2-HMAC-SHA256, 250,000 iterations):
 *   [1 byte flags][payload bytes]
 *   - bit 0 (0x01): payload is deflate-raw compressed
 *   - bit 1 (0x02): payload is structured JSON envelope ({ k: 'u', u: url, t?: title })
 *
 * URL wrapper for native phone cameras (fragment is never sent to any server):
 *   https://super-sam.github.io/LocQR/#LOCQR1:<cipher>[.<base64urlPublicLabel>]
 */

import {
  IV_BYTE_LENGTH,
  PBKDF2_ITERATIONS,
  SALT_BYTE_LENGTH,
  base64ToBytes,
  bytesToBase64,
  derivePassphraseKey,
  randomBytes,
} from './crypto';

export const LOCQR_PREFIX = 'LOCQR1:';
export const LOCQR_APP_URL = 'https://super-sam.github.io/LocQR/';
export const TAGXY_APP_URL = 'https://super-sam.github.io/TagXY/';

const FLAG_COMPRESSED = 0x01;
const FLAG_STRUCTURED = 0x02;
const MIN_BINARY_LENGTH = SALT_BYTE_LENGTH + IV_BYTE_LENGTH + 17;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function toBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function fromBase64Url(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLength = (4 - (normalized.length % 4)) % 4;
  return base64ToBytes(normalized + '='.repeat(padLength));
}

async function tryDeflateRaw(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined' || data.length < 48) {
    return null;
  }
  try {
    const stream = new CompressionStream('deflate-raw');
    const writer = stream.writable.getWriter();
    const copy = new Uint8Array(new ArrayBuffer(data.byteLength));
    copy.set(data);
    const writePromise = writer.write(copy).then(() => writer.close());
    const compressedBuffer = await new Response(stream.readable).arrayBuffer();
    await writePromise;
    const compressed = new Uint8Array(compressedBuffer);
    return compressed.length + 2 < data.length ? compressed : null;
  } catch {
    return null;
  }
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot decompress deflate-raw LocQR payloads.');
  }
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  const copy = new Uint8Array(new ArrayBuffer(data.byteLength));
  copy.set(data);
  const writePromise = writer.write(copy).then(() => writer.close());
  const buffer = await new Response(stream.readable).arrayBuffer();
  await writePromise;
  return new Uint8Array(buffer);
}

export function extractLocQRToken(raw: string): string | null {
  const trimmed = raw.trim();
  let candidate = trimmed;

  if (trimmed.startsWith(`#${LOCQR_PREFIX}`)) {
    candidate = trimmed.slice(1);
  } else if (!trimmed.startsWith(LOCQR_PREFIX)) {
    const hashMarker = `#${LOCQR_PREFIX}`;
    const idx = trimmed.indexOf(hashMarker);
    if (idx === -1) return null;
    candidate = trimmed.slice(idx + 1);
  }

  const rest = candidate.slice(LOCQR_PREFIX.length);
  const parts = rest.split('.');
  if (parts.length > 2) return null;

  const [cipherPart, labelPart] = parts;
  if (cipherPart.length < 40 || !/^[A-Za-z0-9_-]+$/.test(cipherPart)) {
    return null;
  }
  if (
    labelPart !== undefined &&
    (labelPart.length === 0 || !/^[A-Za-z0-9_-]+$/.test(labelPart))
  ) {
    return null;
  }
  return candidate;
}

export function extractLocQRPayload(raw: string): string | null {
  const token = extractLocQRToken(raw);
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  return dotIdx === -1 ? token : token.slice(0, dotIdx);
}

export function extractLocQRLabel(raw: string): string | null {
  const token = extractLocQRToken(raw);
  if (!token) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx === -1) return null;
  try {
    const labelBytes = fromBase64Url(token.slice(dotIdx + 1));
    return decoder.decode(labelBytes).trim() || null;
  } catch {
    return null;
  }
}

export function isLocQRInput(raw: string): boolean {
  return extractLocQRPayload(raw) !== null;
}

export function formatLocQRUrl(rawLocqrPayload: string, publicLabel?: string): string {
  const canonical = extractLocQRPayload(rawLocqrPayload) ?? rawLocqrPayload.trim();
  const trimmedLabel = publicLabel?.trim().slice(0, 64) ?? '';
  if (trimmedLabel) {
    const labelEncoded = toBase64Url(encoder.encode(trimmedLabel));
    return `${LOCQR_APP_URL}#${canonical}.${labelEncoded}`;
  }
  return `${LOCQR_APP_URL}#${canonical}`;
}

export interface LocQREncryptResult {
  /** Canonical LOCQR1:<cipher> string */
  rawToken: string;
  /** Native-camera-friendly https://super-sam.github.io/LocQR/#LOCQR1:<cipher>[.<label>] URL */
  locqrUrl: string;
  compressed: boolean;
  iterations: number;
}

/**
 * Encrypts a TagXY deep-link URL inside a wire-compatible LocQR v1 structured URL envelope.
 * Scanning this QR with a phone camera opens LocQR; unlocking it shows a clickable link
 * that opens TagXY and imports the shared waypoints automatically.
 */
export async function encryptUrlForLocQR(
  url: string,
  passphrase: string,
  options?: { title?: string; publicLabel?: string }
): Promise<LocQREncryptResult> {
  if (!passphrase) {
    throw new Error('Enter a passphrase to lock this LocQR.');
  }

  const compact: { k: 'u'; u: string; t?: string } = {
    k: 'u',
    u: url.trim(),
  };
  if (options?.title?.trim()) {
    compact.t = options.title.trim();
  }

  let flags = FLAG_STRUCTURED;
  const rawBytes = encoder.encode(JSON.stringify(compact));
  const compressedBytes = await tryDeflateRaw(rawBytes);
  const bodyBytes = compressedBytes ?? rawBytes;
  if (compressedBytes) {
    flags |= FLAG_COMPRESSED;
  }

  const plaintextBuf = new ArrayBuffer(1 + bodyBytes.length);
  const plaintext = new Uint8Array(plaintextBuf);
  plaintext[0] = flags;
  plaintext.set(bodyBytes, 1);

  const salt = randomBytes(SALT_BYTE_LENGTH);
  const iv = randomBytes(IV_BYTE_LENGTH);
  const key = await derivePassphraseKey(passphrase, salt);
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext
  );
  const ciphertext = new Uint8Array(encryptedBuffer);

  const wire = new Uint8Array(SALT_BYTE_LENGTH + IV_BYTE_LENGTH + ciphertext.length);
  wire.set(salt, 0);
  wire.set(iv, SALT_BYTE_LENGTH);
  wire.set(ciphertext, SALT_BYTE_LENGTH + IV_BYTE_LENGTH);

  const rawToken = `${LOCQR_PREFIX}${toBase64Url(wire)}`;
  const locqrUrl = formatLocQRUrl(rawToken, options?.publicLabel);

  return {
    rawToken,
    locqrUrl,
    compressed: Boolean(compressedBytes),
    iterations: PBKDF2_ITERATIONS,
  };
}

/**
 * Decrypts any LOCQR1 token or https://super-sam.github.io/LocQR/#LOCQR1:... URL
 * and returns the inner URL or plaintext string.
 */
export async function decryptLocQRPayload(
  rawInput: string,
  passphrase: string
): Promise<{ text: string; url?: string; title?: string }> {
  if (!passphrase) {
    throw new Error('Enter the LocQR passphrase to unlock.');
  }

  const canonical = extractLocQRPayload(rawInput);
  if (!canonical) {
    throw new Error('Not a valid LocQR (LOCQR1:) payload.');
  }

  const wire = fromBase64Url(canonical.slice(LOCQR_PREFIX.length));
  if (wire.length < MIN_BINARY_LENGTH) {
    throw new Error('LocQR payload is truncated or corrupted.');
  }

  const saltBuf = new ArrayBuffer(SALT_BYTE_LENGTH);
  const salt = new Uint8Array(saltBuf);
  salt.set(wire.subarray(0, SALT_BYTE_LENGTH));

  const ivBuf = new ArrayBuffer(IV_BYTE_LENGTH);
  const iv = new Uint8Array(ivBuf);
  iv.set(wire.subarray(SALT_BYTE_LENGTH, SALT_BYTE_LENGTH + IV_BYTE_LENGTH));

  const cipherSlice = wire.subarray(SALT_BYTE_LENGTH + IV_BYTE_LENGTH);
  const cipherBuf = new ArrayBuffer(cipherSlice.length);
  new Uint8Array(cipherBuf).set(cipherSlice);

  const key = await derivePassphraseKey(passphrase, salt);

  let decryptedBuffer: ArrayBuffer;
  try {
    decryptedBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      cipherBuf
    );
  } catch {
    throw new Error('Incorrect LocQR passphrase or tampered payload.');
  }

  const decrypted = new Uint8Array(decryptedBuffer);
  if (decrypted.length < 2) {
    throw new Error('Decrypted LocQR envelope is empty.');
  }

  const flags = decrypted[0];
  let body: Uint8Array = decrypted.subarray(1);
  if ((flags & FLAG_COMPRESSED) !== 0) {
    body = await inflateRaw(body);
  }

  const decodedText = decoder.decode(body);
  if ((flags & FLAG_STRUCTURED) !== 0) {
    try {
      const parsed = JSON.parse(decodedText) as {
        k?: string;
        u?: string;
        t?: string;
      };
      if (parsed?.k === 'u' && typeof parsed.u === 'string') {
        return {
          text: parsed.u,
          url: parsed.u,
          title: typeof parsed.t === 'string' ? parsed.t : undefined,
        };
      }
    } catch {
      // fall back to raw text
    }
  }

  return { text: decodedText };
}
