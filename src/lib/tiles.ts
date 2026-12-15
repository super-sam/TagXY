import { computeTileUrlsInRadius, OSM_TILE_URL_TEMPLATE } from './geo';

export const OSM_TILE_CACHE_NAME = 'tagxy-osm-tiles';
export const CUSTOM_TILE_CACHE_NAME = 'tagxy-custom-tiles';
const CUSTOM_TILE_URL_STORAGE_KEY = 'tagxy-custom-tile-url';

export interface TileDownloadProgress {
  completed: number;
  total: number;
  cached: number;
  skipped: number;
  failed: number;
}

/**
 * Returns true if the URL targets OpenStreetMap Foundation tile servers,
 * which strictly prohibit bulk pre-fetching / area downloads.
 */
export function isOsmHostedTileUrl(template: string): boolean {
  try {
    const sample = template
      .trim()
      .replace(/\{z\}/gi, '15')
      .replace(/\{x\}/gi, '0')
      .replace(/\{y\}/gi, '0')
      .replace(/\{s\}/gi, 'a');
    const parsed = new URL(sample);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'openstreetmap.org' ||
      host.endsWith('.openstreetmap.org') ||
      host === 'osm.org' ||
      host.endsWith('.osm.org')
    );
  } catch {
    return /openstreetmap\.org|osm\.org/i.test(template);
  }
}

export function validateCustomTileTemplate(raw: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter an XYZ tile URL template.' };
  }

  if (
    !trimmed.includes('{z}') ||
    !trimmed.includes('{x}') ||
    !trimmed.includes('{y}')
  ) {
    return {
      valid: false,
      error: 'Tile URL must contain {z}, {x}, and {y} placeholders.',
    };
  }

  const sample = trimmed
    .replace(/\{z\}/g, '16')
    .replace(/\{x\}/g, '100')
    .replace(/\{y\}/g, '100')
    .replace(/\{s\}/g, 'a');

  let parsed: URL;
  try {
    parsed = new URL(sample);
  } catch {
    return { valid: false, error: 'Enter a valid HTTPS tile URL.' };
  }

  const isLocal =
    parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) {
    return {
      valid: false,
      error: 'Custom tile URL must use HTTPS (or http://localhost).',
    };
  }

  if (isOsmHostedTileUrl(trimmed)) {
    return {
      valid: false,
      error:
        'OpenStreetMap servers prohibit bulk pre-fetching. Use a third-party or self-hosted tile provider (e.g. MapTiler, Stadia, or your own tiles).',
    };
  }

  return { valid: true, normalized: trimmed };
}

export function getSavedCustomTileUrl(): string | null {
  try {
    const val = localStorage.getItem(CUSTOM_TILE_URL_STORAGE_KEY)?.trim() ?? '';
    if (!val) return null;
    const check = validateCustomTileTemplate(val);
    return check.valid ? check.normalized ?? null : null;
  } catch {
    return null;
  }
}

export function saveCustomTileUrl(url: string | null): void {
  try {
    if (!url) {
      localStorage.removeItem(CUSTOM_TILE_URL_STORAGE_KEY);
    } else {
      localStorage.setItem(CUSTOM_TILE_URL_STORAGE_KEY, url.trim());
    }
  } catch {
    // ignore storage errors
  }
}

export function getActiveTileTemplate(customUrl: string | null): string {
  return customUrl && !isOsmHostedTileUrl(customUrl)
    ? customUrl
    : OSM_TILE_URL_TEMPLATE;
}

/**
 * Pre-caches tiles within an 800m radius ONLY for a user-configured custom/self-hosted
 * tile provider that permits offline caching. Hard-blocks openstreetmap.org to remain
 * 100% compliant with OSMF's Tile Usage Policy.
 */
export async function precacheVenueTiles(
  centerLat: number,
  centerLng: number,
  tileTemplate: string,
  options: {
    radiusMeters?: number;
    minZoom?: number;
    maxZoom?: number;
    concurrency?: number;
    signal?: AbortSignal;
    onProgress?: (progress: TileDownloadProgress) => void;
  } = {}
): Promise<TileDownloadProgress> {
  if (isOsmHostedTileUrl(tileTemplate)) {
    throw new Error(
      'Bulk pre-fetching is disabled for OpenStreetMap tiles to comply with OSMF Tile Usage Policy.'
    );
  }

  const check = validateCustomTileTemplate(tileTemplate);
  if (!check.valid || !check.normalized) {
    throw new Error(check.error || 'Invalid custom tile URL.');
  }

  const {
    radiusMeters = 800,
    minZoom = 15,
    maxZoom = 18,
    concurrency = 6,
    signal,
    onProgress,
  } = options;

  const urls = computeTileUrlsInRadius(
    centerLat,
    centerLng,
    radiusMeters,
    minZoom,
    maxZoom,
    check.normalized
  );

  const progress: TileDownloadProgress = {
    completed: 0,
    total: urls.length,
    cached: 0,
    skipped: 0,
    failed: 0,
  };

  if (typeof caches === 'undefined') {
    throw new Error('Cache Storage API is not available in this browser context.');
  }

  const cache = await caches.open(CUSTOM_TILE_CACHE_NAME);
  onProgress?.({ ...progress });

  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < urls.length) {
      if (signal?.aborted) {
        return;
      }
      const index = cursor++;
      const url = urls[index];

      try {
        const existing = await cache.match(url);
        if (existing) {
          progress.skipped++;
          progress.completed++;
          onProgress?.({ ...progress });
          continue;
        }

        const response = await fetch(url, {
          mode: 'cors',
          credentials: 'omit',
          signal,
        });

        if (response.ok || response.type === 'opaque') {
          await cache.put(url, response.clone());
          progress.cached++;
        } else {
          progress.failed++;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        progress.failed++;
      }

      progress.completed++;
      onProgress?.({ ...progress });
    }
  }

  const workerCount = Math.min(concurrency, urls.length || 1);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return progress;
}

export async function getCachedTileCounts(): Promise<{
  osm: number;
  custom: number;
  total: number;
}> {
  if (typeof caches === 'undefined') {
    return { osm: 0, custom: 0, total: 0 };
  }
  try {
    const [osmCache, customCache] = await Promise.all([
      caches.open(OSM_TILE_CACHE_NAME),
      caches.open(CUSTOM_TILE_CACHE_NAME),
    ]);
    const [osmKeys, customKeys] = await Promise.all([
      osmCache.keys(),
      customCache.keys(),
    ]);
    return {
      osm: osmKeys.length,
      custom: customKeys.length,
      total: osmKeys.length + customKeys.length,
    };
  } catch {
    return { osm: 0, custom: 0, total: 0 };
  }
}

export async function getCachedTileCount(): Promise<number> {
  const counts = await getCachedTileCounts();
  return counts.total;
}

export async function clearCachedTiles(): Promise<void> {
  if (typeof caches === 'undefined') return;
  await Promise.all([
    caches.delete(OSM_TILE_CACHE_NAME),
    caches.delete(CUSTOM_TILE_CACHE_NAME),
  ]);
}
