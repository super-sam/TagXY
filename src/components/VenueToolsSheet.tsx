import {
  ChevronRight,
  CloudDownload,
  Moon,
  Share2,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import type { GeoFix } from '../types/tagxy';
import type { GeoStatus } from '../hooks/useGeolocation';

interface VenueToolsSheetProps {
  open: boolean;
  darkTiles: boolean;
  cachedTileCount: number;
  geoFix: GeoFix | null;
  geoStatus: GeoStatus;
  onClose: () => void;
  onOpenOfflineMap: () => void;
  onOpenBackupShare: () => void;
  onOpenSessions: () => void;
  onToggleMapTheme: () => void;
}

export function VenueToolsSheet({
  open,
  darkTiles,
  cachedTileCount,
  geoFix,
  geoStatus,
  onClose,
  onOpenOfflineMap,
  onOpenBackupShare,
  onOpenSessions,
  onToggleMapTheme,
}: VenueToolsSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[600] flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Venue tools"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#1e293b] border border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-50">Venue Tools</h2>
            <p className="text-xs text-slate-400 tabular-nums mt-0.5">
              {geoFix
                ? `GPS locked · ±${geoFix.accuracyMeters}m accuracy`
                : geoStatus === 'denied'
                  ? 'Location permission blocked'
                  : 'Waiting for GPS signal…'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-300"
            aria-label="Close tools"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="divide-y divide-slate-800/90 px-2 pb-3">
          <button
            id="btn-offline-map"
            type="button"
            onClick={() => {
              onClose();
              onOpenOfflineMap();
            }}
            className="w-full flex items-center justify-between gap-3 px-3 py-3.5 rounded-2xl hover:bg-slate-800/70 transition-colors text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center shrink-0">
                <CloudDownload className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-100">
                  Offline Map &amp; Cache
                </p>
                <p className="text-xs text-slate-400">
                  {cachedTileCount > 0
                    ? `${cachedTileCount} viewed tiles cached · Custom tiles option`
                    : 'Auto-caches viewed tiles · Custom tile provider'}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
          </button>

          <button
            id="btn-backup-share"
            type="button"
            onClick={() => {
              onClose();
              onOpenBackupShare();
            }}
            className="w-full flex items-center justify-between gap-3 px-3 py-3.5 rounded-2xl hover:bg-slate-800/70 transition-colors text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                <Share2 className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-100">
                  Share &amp; Encrypted Backup
                </p>
                <p className="text-xs text-slate-400">
                  LocQR encrypted QR codes &amp; .tagxy files
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSessions();
            }}
            className="w-full flex items-center justify-between gap-3 px-3 py-3.5 rounded-2xl hover:bg-slate-800/70 transition-colors text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-100">
                  Venue Sessions &amp; Vault Lock
                </p>
                <p className="text-xs text-slate-400">
                  Switch events, archive, or add passphrase lock
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
          </button>

          <button
            id="btn-toggle-map-theme"
            type="button"
            onClick={() => {
              onToggleMapTheme();
              onClose();
            }}
            className="w-full flex items-center justify-between gap-3 px-3 py-3.5 rounded-2xl hover:bg-slate-800/70 transition-colors text-left"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-slate-800 text-slate-200 flex items-center justify-center shrink-0">
                {darkTiles ? (
                  <Sun className="w-5 h-5 text-amber-300" />
                ) : (
                  <Moon className="w-5 h-5 text-sky-400" />
                )}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-100">
                  {darkTiles ? 'Switch to Daylight Map' : 'Switch to Dark Map'}
                </p>
                <p className="text-xs text-slate-400">
                  {darkTiles
                    ? 'Better visibility in bright outdoor sun'
                    : 'Lower glare for indoor halls & night use'}
                </p>
              </div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
