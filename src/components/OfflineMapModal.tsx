import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudDownload,
  Loader2,
  MapPin,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { computeTileUrlsInRadius, formatCoords } from '../lib/geo';
import {
  clearCachedTiles,
  getCachedTileCount,
  precacheVenueTiles,
  type TileDownloadProgress,
} from '../lib/tiles';

interface OfflineMapModalProps {
  open: boolean;
  center: { lat: number; lng: number } | null;
  isOnline: boolean;
  onClose: () => void;
  onCacheCountChange: (count: number) => void;
}

export function OfflineMapModal({
  open,
  center,
  isOnline,
  onClose,
  onCacheCountChange,
}: OfflineMapModalProps) {
  const [cachedCount, setCachedCount] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<TileDownloadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    getCachedTileCount().then((c) => {
      setCachedCount(c);
      onCacheCountChange(c);
    });
  }, [open, onCacheCountChange]);

  const estimatedTiles = useMemo(() => {
    if (!center) return 0;
    return computeTileUrlsInRadius(center.lat, center.lng, 800, 15, 18).length;
  }, [center]);

  if (!open) return null;

  const pct =
    progress && progress.total > 0
      ? Math.round((progress.completed / progress.total) * 100)
      : 0;

  const handleStartDownload = async () => {
    if (!center) {
      setError('Waiting for GPS or map coordinates.');
      return;
    }
    setError(null);
    setDownloading(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await precacheVenueTiles(center.lat, center.lng, {
        radiusMeters: 800,
        minZoom: 15,
        maxZoom: 18,
        concurrency: 6,
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });
      setProgress(result);
      const nextCount = await getCachedTileCount();
      setCachedCount(nextCount);
      onCacheCountChange(nextCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tile download failed.');
    } finally {
      setDownloading(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    setDownloading(false);
  };

  const handleClear = async () => {
    await clearCachedTiles();
    setCachedCount(0);
    setProgress(null);
    onCacheCountChange(0);
  };

  return (
    <div
      className="fixed inset-0 z-[600] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Download Offline Map"
    >
      <div className="w-full max-w-md bg-[#1e293b] border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
              <CloudDownload className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-50">
                Download Offline Map
              </h2>
              <p className="text-[11px] text-slate-400">
                800m venue radius · OSM zoom levels 15–18
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              handleCancel();
              onClose();
            }}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3.5">
          {!isOnline && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                You are offline. Cached tiles still load, and Find Tag Radar works with zero tiles.
              </span>
            </div>
          )}

          {/* Target Area Summary */}
          <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-sky-400" />
                Target Center
              </span>
              <span className="font-mono text-slate-200 tabular-nums">
                {center ? formatCoords(center.lat, center.lng) : 'Unavailable'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Tiles in 800m (z15–z18)</span>
              <span className="font-semibold text-slate-200 tabular-nums">
                {estimatedTiles} tiles
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Stored in tagxy-osm-tiles</span>
              <span className="font-semibold text-emerald-400 tabular-nums">
                {cachedCount} cached
              </span>
            </div>
          </div>

          {/* Live Progress Bar */}
          {progress && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="text-slate-300 font-medium">
                  {downloading
                    ? 'Caching map tiles…'
                    : progress.completed === progress.total
                      ? 'Offline map ready'
                      : 'Download paused'}
                </span>
                <span className="text-sky-300 font-bold">
                  {progress.completed} / {progress.total} ({pct}%)
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-sky-400 transition-all duration-150"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-400 tabular-nums">
                {progress.cached} new · {progress.skipped} already cached
                {progress.failed > 0 ? ` · ${progress.failed} failed` : ''}
              </p>
            </div>
          )}

          {error && (
            <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          {/* Actions */}
          <div className="flex items-center gap-2 pt-1">
            {downloading ? (
              <button
                type="button"
                onClick={handleCancel}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                <Loader2 className="w-4 h-4 animate-spin" />
                Cancel Download
              </button>
            ) : (
              <button
                id="btn-start-tile-download"
                type="button"
                disabled={!center || !isOnline}
                onClick={handleStartDownload}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-slate-950 text-xs font-bold transition-colors"
              >
                {progress && progress.completed === progress.total ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <CloudDownload className="w-4 h-4" />
                )}
                Download Offline Map
              </button>
            )}

            {cachedCount > 0 && !downloading && (
              <button
                type="button"
                onClick={handleClear}
                className="p-2.5 rounded-xl bg-slate-800 hover:bg-rose-500/20 border border-slate-700 text-slate-300 hover:text-rose-400"
                title="Clear cached OSM tiles"
                aria-label="Clear cached map tiles"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
