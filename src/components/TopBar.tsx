import {
  ChevronDown,
  CloudDownload,
  Lock,
  LockOpen,
  Share2,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import type { GeoFix, VenueSession } from '../types/tagxy';
import type { GeoStatus } from '../hooks/useGeolocation';
import { TagXYLogo } from './TagXYLogo';

interface TopBarProps {
  activeSession: VenueSession | null;
  isSessionLocked: boolean;
  geoFix: GeoFix | null;
  geoStatus: GeoStatus;
  isOnline: boolean;
  cachedTileCount: number;
  onOpenSessions: () => void;
  onLocateMe: () => void;
  onOpenOfflineMap: () => void;
  onOpenBackupShare: () => void;
}

export function TopBar({
  activeSession,
  isSessionLocked,
  geoFix,
  geoStatus,
  isOnline,
  cachedTileCount,
  onOpenSessions,
  onLocateMe,
  onOpenOfflineMap,
  onOpenBackupShare,
}: TopBarProps) {
  return (
    <header className="relative z-30 pt-safe px-3 pb-2 bg-[#0f172a]/92 backdrop-blur-md border-b border-slate-800/90">
      <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
        {/* Brand + Active Venue Session Selector */}
        <div className="flex items-center gap-2 min-w-0">
          <TagXYLogo className="w-8 h-8 shrink-0" />
          <button
            id="btn-session-selector"
            type="button"
            onClick={onOpenSessions}
            className="flex items-center gap-1.5 min-w-0 px-2.5 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700/90 active:bg-slate-700 border border-slate-700/80 transition-colors text-left"
            title="Switch or manage Venue Sessions"
          >
            {activeSession?.lockMode === 'passphrase' ? (
              isSessionLocked ? (
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              ) : (
                <LockOpen className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              )
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            )}
            <span className="text-sm font-semibold text-slate-100 truncate max-w-[130px] sm:max-w-[200px]">
              {activeSession?.name ?? 'Select Venue'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>
        </div>

        {/* Status + Offline Map + Backup/Share */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!isOnline && (
            <span
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-medium"
              title="Running completely offline"
            >
              <WifiOff className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">Offline</span>
            </span>
          )}

          {/* Live GPS Accuracy Pill (tap to locate & recenter) */}
          <button
            id="btn-gps-status"
            type="button"
            onClick={onLocateMe}
            className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 active:scale-95 border border-slate-700/70 text-xs font-medium tabular-nums transition-all"
            title={
              geoFix
                ? `GPS accuracy ±${geoFix.accuracyMeters}m — tap to center on my location`
                : 'Tap to acquire current GPS location'
            }
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                geoFix
                  ? geoFix.accuracyMeters <= 15
                    ? 'bg-emerald-400'
                    : geoFix.accuracyMeters <= 35
                      ? 'bg-amber-400'
                      : 'bg-rose-400'
                  : geoStatus === 'denied'
                    ? 'bg-rose-500'
                    : 'bg-sky-400 animate-pulse'
              }`}
            />
            <span className="text-slate-200">
              {geoFix ? `±${geoFix.accuracyMeters}m` : geoStatus === 'denied' ? 'No GPS' : 'GPS…'}
            </span>
          </button>

          <button
            id="btn-offline-map"
            type="button"
            onClick={onOpenOfflineMap}
            className="relative p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 active:bg-slate-700 border border-slate-700/80 text-slate-200 transition-colors"
            aria-label="Download Offline Map"
            title="Download Offline Map (800m radius)"
          >
            <CloudDownload className="w-4 h-4 text-sky-400" />
            {cachedTileCount > 0 && (
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0f172a]" />
            )}
          </button>

          <button
            id="btn-backup-share"
            type="button"
            onClick={onOpenBackupShare}
            className="p-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 active:bg-slate-700 border border-slate-700/80 text-slate-200 transition-colors"
            aria-label="Backup & QR Share"
            title="Encrypted Backup & Offline QR Share"
          >
            <Share2 className="w-4 h-4 text-slate-200" />
          </button>
        </div>
      </div>
    </header>
  );
}
