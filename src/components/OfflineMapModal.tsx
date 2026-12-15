import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  Compass,
  Loader2,
  MapPin,
  RotateCcw,
  Server,
  ShieldCheck,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { computeTileUrlsInRadius, formatCoords } from '../lib/geo';
import {
  clearCachedTiles,
  getCachedTileCounts,
  precacheVenueTiles,
  validateCustomTileTemplate,
  type TileDownloadProgress,
} from '../lib/tiles';

interface OfflineMapModalProps {
  open: boolean;
  center: { lat: number; lng: number } | null;
  isOnline: boolean;
  customTileUrl: string | null;
  onSaveCustomTileUrl: (url: string | null) => void;
  onClose: () => void;
  onCacheCountChange: (count: number) => void;
}

export function OfflineMapModal({
  open,
  center,
  isOnline,
  customTileUrl,
  onSaveCustomTileUrl,
  onClose,
  onCacheCountChange,
}: OfflineMapModalProps) {
  const [counts, setCounts] = useState({ osm: 0, custom: 0, total: 0 });
  const [showCustomForm, setShowCustomForm] = useState(Boolean(customTileUrl));
  const [urlDraft, setUrlDraft] = useState(customTileUrl ?? '');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<TileDownloadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    setUrlDraft(customTileUrl ?? '');
    setShowCustomForm(Boolean(customTileUrl));
    setUrlError(null);
    setError(null);
    getCachedTileCounts().then((c) => {
      setCounts(c);
      onCacheCountChange(c.total);
    });
  }, [open, customTileUrl, onCacheCountChange]);

  const estimatedCustomTiles = useMemo(() => {
    if (!center || !customTileUrl) return 0;
    return computeTileUrlsInRadius(
      center.lat,
      center.lng,
      800,
      15,
      18,
      customTileUrl
    ).length;
  }, [center, customTileUrl]);

  if (!open) return null;

  const pct =
    progress && progress.total > 0
      ? Math.round((progress.completed / progress.total) * 100)
      : 0;

  const handleSaveCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError(null);
    setError(null);
    const check = validateCustomTileTemplate(urlDraft);
    if (!check.valid || !check.normalized) {
      setUrlError(check.error ?? 'Invalid tile URL.');
      return;
    }
    onSaveCustomTileUrl(check.normalized);
    setProgress(null);
  };

  const handleResetToOsm = () => {
    abortRef.current?.abort();
    setDownloading(false);
    setProgress(null);
    setUrlDraft('');
    setUrlError(null);
    setError(null);
    onSaveCustomTileUrl(null);
  };

  const handleStartCustomDownload = async () => {
    if (!customTileUrl) return;
    if (!center) {
      setError('Waiting for GPS or map coordinates.');
      return;
    }
    setError(null);
    setDownloading(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await precacheVenueTiles(
        center.lat,
        center.lng,
        customTileUrl,
        {
          radiusMeters: 800,
          minZoom: 15,
          maxZoom: 18,
          concurrency: 6,
          signal: controller.signal,
          onProgress: (p) => setProgress(p),
        }
      );
      setProgress(result);
      const next = await getCachedTileCounts();
      setCounts(next);
      onCacheCountChange(next.total);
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
    setCounts({ osm: 0, custom: 0, total: 0 });
    setProgress(null);
    onCacheCountChange(0);
  };

  return (
    <div
      className="fixed inset-0 z-[600] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Offline Map and Tile Cache"
      onClick={() => {
        handleCancel();
        onClose();
      }}
    >
      <div
        className="w-full max-w-md bg-[#1e293b] border border-slate-700/90 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
              <CloudDownload className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-50">
                Offline Map &amp; Cache
              </h2>
              <p className="text-[11px] text-slate-400">
                {customTileUrl
                  ? 'Custom tile provider · Pre-caching enabled'
                  : 'OpenStreetMap · Passive viewport cache'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              handleCancel();
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300"
            aria-label="Close offline map settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto sheet-scroll">
          {!isOnline && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                Offline mode — cached tiles and Find Tag Compass continue working.
              </span>
            </div>
          )}

          {/* Passive OSM Cache Summary */}
          <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                Cached Map Tiles
              </span>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-100 tabular-nums">
                  {counts.total} cached
                </span>
                {counts.total > 0 && !downloading && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                    title="Clear cached map tiles"
                    aria-label="Clear cached map tiles"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {!customTileUrl && (
              <p className="text-xs text-slate-400 leading-relaxed">
                OpenStreetMap tiles are cached automatically as you pan and zoom
                around your venue (honoring OSM&apos;s tile policy—no bulk
                pre-fetching). For zero-tile navigation,{' '}
                <span className="text-sky-300 font-medium inline-flex items-center gap-0.5">
                  <Compass className="w-3 h-3 inline" /> Find Tag
                </span>{' '}
                works completely offline.
              </p>
            )}
          </div>

          {/* Custom Tile Provider (Progressive Disclosure) */}
          <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden">
            <button
              id="btn-toggle-custom-tiles"
              type="button"
              onClick={() => setShowCustomForm((v) => !v)}
              className="w-full flex items-center justify-between gap-2 px-3.5 py-3 text-left hover:bg-slate-800/50 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Server className="w-4 h-4 text-sky-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-100">
                    Custom Tile Provider (Area Pre-Cache)
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {customTileUrl
                      ? 'Active — 800m pre-download unlocked'
                      : 'Optional: MapTiler, Stadia, or self-hosted XYZ'}
                  </p>
                </div>
              </div>
              {showCustomForm ? (
                <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              )}
            </button>

            {showCustomForm && (
              <div className="px-3.5 pb-3.5 pt-1 border-t border-slate-800/80 space-y-3">
                <form onSubmit={handleSaveCustomUrl} className="space-y-2">
                  <label
                    htmlFor="input-custom-tile-url"
                    className="block text-[11px] font-medium text-slate-400"
                  >
                    XYZ Tile URL (must permit offline caching)
                  </label>
                  <input
                    id="input-custom-tile-url"
                    type="url"
                    value={urlDraft}
                    onChange={(e) => {
                      setUrlDraft(e.target.value);
                      setUrlError(null);
                    }}
                    placeholder="https://tiles.example.com/{z}/{x}/{y}.png"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-sky-400 focus:outline-none text-xs font-mono text-slate-100 placeholder:text-slate-600"
                  />

                  {urlError && (
                    <p
                      data-testid="custom-tile-error"
                      className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2"
                    >
                      {urlError}
                    </p>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      id="btn-save-custom-tile-url"
                      type="submit"
                      className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-100 transition-colors"
                    >
                      {customTileUrl ? 'Update Tile URL' : 'Use Custom Tile URL'}
                    </button>

                    {customTileUrl && (
                      <button
                        id="btn-reset-osm"
                        type="button"
                        onClick={handleResetToOsm}
                        className="inline-flex items-center gap-1 py-2 px-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-400 hover:text-slate-200"
                        title="Switch back to OpenStreetMap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        OSM
                      </button>
                    )}
                  </div>
                </form>

                {/* Pre-Cache Controls (ONLY unlocked when a valid non-OSM custom tile provider is configured) */}
                {customTileUrl && (
                  <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-sky-400" />
                        800m area (z15–z18)
                      </span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {center ? `${estimatedCustomTiles} tiles` : 'No GPS'}
                      </span>
                    </div>
                    {center && (
                      <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                        Center: {formatCoords(center.lat, center.lng)}
                      </p>
                    )}

                    {progress && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs tabular-nums">
                          <span className="text-slate-300 font-medium">
                            {downloading
                              ? 'Caching tiles…'
                              : progress.completed === progress.total
                                ? 'Area cached'
                                : 'Paused'}
                          </span>
                          <span className="text-sky-300 font-bold">
                            {progress.completed} / {progress.total} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-slate-950 overflow-hidden border border-slate-800">
                          <div
                            className="h-full bg-sky-400 transition-all duration-150"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {error && (
                      <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
                        {error}
                      </p>
                    )}

                    {downloading ? (
                      <button
                        type="button"
                        onClick={handleCancel}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                      >
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Cancel Pre-Cache
                      </button>
                    ) : (
                      <button
                        id="btn-start-tile-download"
                        type="button"
                        disabled={!center || !isOnline}
                        onClick={handleStartCustomDownload}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-slate-950 text-xs font-bold transition-colors"
                      >
                        {progress && progress.completed === progress.total ? (
                          <CheckCircle2 className="w-4 h-4" />
                        ) : (
                          <CloudDownload className="w-4 h-4" />
                        )}
                        Pre-Cache 800m Area
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
