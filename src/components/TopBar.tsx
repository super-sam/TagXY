import {
  ChevronDown,
  Lock,
  LockOpen,
  MoreHorizontal,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import type { GeoFix, VenueSession } from '../types/tagxy';
import type { GeoStatus } from '../hooks/useGeolocation';

interface TopBarProps {
  activeSession: VenueSession | null;
  isSessionLocked: boolean;
  geoFix: GeoFix | null;
  geoStatus: GeoStatus;
  isOnline: boolean;
  cachedTileCount: number;
  floating?: boolean;
  onOpenSessions: () => void;
  onOpenTools: () => void;
}

export function TopBar({
  activeSession,
  isSessionLocked,
  geoFix,
  geoStatus,
  isOnline,
  cachedTileCount,
  floating = false,
  onOpenSessions,
  onOpenTools,
}: TopBarProps) {
  return (
    <header
      className={
        floating
          ? 'pointer-events-none fixed top-0 left-0 right-0 z-[480] pt-safe px-3 pb-2'
          : 'relative z-30 pt-safe px-3 pb-2 bg-[#0f172a] border-b border-slate-800/80'
      }
    >
      <div className="max-w-2xl mx-auto flex items-center justify-between gap-2">
        {/* Left: Calm Session Switcher Pill */}
        <button
          id="btn-session-selector"
          type="button"
          onClick={onOpenSessions}
          className="pointer-events-auto flex items-center gap-2 min-w-0 h-11 px-3.5 rounded-full bg-slate-900/90 hover:bg-slate-800 active:scale-[0.98] backdrop-blur-md border border-slate-700/75 shadow-lg transition-all text-left"
          title="Switch or manage venue sessions"
        >
          {activeSession?.lockMode === 'passphrase' ? (
            isSessionLocked ? (
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <LockOpen className="w-4 h-4 text-emerald-400 shrink-0" />
            )
          ) : (
            <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
          )}
          <span className="text-sm font-semibold text-slate-100 truncate max-w-[170px] sm:max-w-[240px]">
            {activeSession?.name ?? 'Select Venue'}
          </span>
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        {/* Right: Minimal Status Dot (only if offline) + Single Tools Menu */}
        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          {!isOnline && (
            <span
              className="inline-flex items-center gap-1.5 h-10 px-3 rounded-full bg-slate-900/90 backdrop-blur-md border border-amber-500/40 text-amber-300 text-xs font-semibold shadow-lg"
              title="Working offline"
            >
              <WifiOff className="w-3.5 h-3.5" />
              <span>Offline</span>
            </span>
          )}

          <button
            id="btn-venue-tools"
            type="button"
            onClick={onOpenTools}
            className="relative w-11 h-11 rounded-full bg-slate-900/90 hover:bg-slate-800 active:scale-95 backdrop-blur-md border border-slate-700/75 shadow-lg flex items-center justify-center text-slate-200 transition-all"
            aria-label="Venue tools, offline map, and sharing"
            title="Offline map, backup & LocQR share, map theme"
          >
            <MoreHorizontal className="w-5 h-5" />
            {cachedTileCount > 0 && (
              <span
                className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400"
                title={`${cachedTileCount} offline tiles cached`}
              />
            )}
            <span className="sr-only">
              {geoFix
                ? `GPS accuracy ±${geoFix.accuracyMeters}m`
                : geoStatus === 'denied'
                  ? 'GPS denied'
                  : 'Searching GPS'}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
