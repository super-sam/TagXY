import { computeTileUrlsInRadius } from './geo';

export const OSM_TILE_CACHE_NAME = 'tagxy-osm-tiles';

export interface TileDownloadProgress {
  completed: number;
  total: number;
  cached: number;
  skipped: number;
  failed: number;
}

export async function precacheVenueTiles(
  centerLat: number,
  centerLng: number,
  options: {
    radiusMeters?: number;
    minZoom?: number;
    maxZoom?: number;
    concurrency?: number;
    signal?: AbortSignal;
    onProgress?: (progress: TileDownloadProgress) => void;
  } = {}
): Promise<TileDownloadProgress> {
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
    maxZoom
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

  const cache = await caches.open(OSM_TILE_CACHE_NAME);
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

export async function getCachedTileCount(): Promise<number> {
  if (typeof caches === 'undefined') return 0;
  try {
    const cache = await caches.open(OSM_TILE_CACHE_NAME);
    const keys = await cache.keys();
    return keys.length;
  } catch {
    return 0;
  }
}

export async function clearCachedTiles(): Promise<void> {
  if (typeof caches === 'undefined') return;
  await caches.delete(OSM_TILE_CACHE_NAME);
}
