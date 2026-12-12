import QRCode from 'qrcode';
import {
  CATEGORY_MAP,
  CODE_TO_CATEGORY,
  type PinCategory,
  type Waypoint,
} from '../types/tagxy';
import {
  TAGXY_APP_URL,
  fromBase64Url,
  toBase64Url,
} from './locqr';

export const QR_PREFIX = 'TAGXY1:';
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

interface CompactQrPayload {
  s: string; // session name
  p: Array<[string, string, number, number]>; // [categoryCode, label, lat, lng]
}

export interface DecodedQrSession {
  sessionName: string;
  pins: Array<{
    category: PinCategory;
    label: string;
    lat: number;
    lng: number;
  }>;
}

function buildCompactObject(
  sessionName: string,
  pins: Waypoint[],
  maxPins = 20
): { compact: CompactQrPayload; truncated: boolean; includedCount: number } {
  const slice = pins.slice(0, maxPins);
  const compact: CompactQrPayload = {
    s: sessionName.slice(0, 40),
    p: slice.map((pin) => [
      CATEGORY_MAP[pin.category]?.code ?? 'C',
      pin.label.slice(0, 32),
      Number(pin.lat.toFixed(6)),
      Number(pin.lng.toFixed(6)),
    ]),
  };
  return {
    compact,
    truncated: pins.length > maxPins,
    includedCount: slice.length,
  };
}

/**
 * Encodes session coordinates as both a raw compact TAGXY1 JSON string
 * and a URL-safe TagXY deep link (https://super-sam.github.io/TagXY/#TAGXY1:<base64url>)
 * so LocQR can unlock and hand off straight into TagXY.
 */
export function encodePinsForQr(
  sessionName: string,
  pins: Waypoint[],
  maxPins = 20
): {
  payload: string;
  deepLinkUrl: string;
  truncated: boolean;
  includedCount: number;
} {
  const { compact, truncated, includedCount } = buildCompactObject(
    sessionName,
    pins,
    maxPins
  );
  const json = JSON.stringify(compact);
  const payload = `${QR_PREFIX}${json}`;
  const b64 = toBase64Url(textEncoder.encode(json));
  const deepLinkUrl = `${TAGXY_APP_URL}#${QR_PREFIX}${b64}`;

  return {
    payload,
    deepLinkUrl,
    truncated,
    includedCount,
  };
}

/**
 * Decodes a TagXY coordinate payload from:
 * - Raw JSON: TAGXY1:{"s":...,"p":[...]}
 * - Base64url token: TAGXY1:<base64url> or #TAGXY1:<base64url>
 * - Full TagXY share link: https://super-sam.github.io/TagXY/#TAGXY1:<base64url>
 */
export function decodeQrPayload(raw: string): DecodedQrSession {
  let candidate = raw.trim();

  // Extract from full URL hash if present
  const hashIdx = candidate.indexOf(`#${QR_PREFIX}`);
  if (hashIdx !== -1) {
    candidate = candidate.slice(hashIdx + 1);
  } else if (candidate.startsWith(`#${QR_PREFIX}`)) {
    candidate = candidate.slice(1);
  }

  const body = candidate.startsWith(QR_PREFIX)
    ? candidate.slice(QR_PREFIX.length)
    : candidate;

  let jsonString = body;
  if (!body.startsWith('{')) {
    try {
      jsonString = textDecoder.decode(fromBase64Url(body));
    } catch {
      throw new Error('Invalid TagXY share payload format.');
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    throw new Error('Invalid TagXY QR payload JSON.');
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !('s' in parsed) ||
    !('p' in parsed) ||
    !Array.isArray((parsed as CompactQrPayload).p)
  ) {
    throw new Error('Payload does not contain valid TagXY coordinates.');
  }

  const data = parsed as CompactQrPayload;
  const pins = data.p
    .filter(
      (entry): entry is [string, string, number, number] =>
        Array.isArray(entry) &&
        entry.length >= 4 &&
        typeof entry[2] === 'number' &&
        typeof entry[3] === 'number' &&
        Number.isFinite(entry[2]) &&
        Number.isFinite(entry[3])
    )
    .map(([code, label, lat, lng]) => ({
      category: CODE_TO_CATEGORY[code] ?? 'custom',
      label: String(label || 'Shared Pin').slice(0, 60),
      lat,
      lng,
    }));

  if (pins.length === 0) {
    throw new Error('No valid waypoints found in payload.');
  }

  return {
    sessionName: String(data.s || 'Shared Venue').slice(0, 60),
    pins,
  };
}

export async function generateQrSvg(payload: string): Promise<string> {
  return QRCode.toString(payload, {
    type: 'svg',
    errorCorrectionLevel: payload.length > 260 ? 'L' : 'M',
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#f8fafc',
    },
  });
}
