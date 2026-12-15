import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Compass, Navigation } from 'lucide-react';
import { getCategoryMeta, type GeoFix, type Waypoint } from '../types/tagxy';
import {
  bearingToCardinal,
  formatDistance,
  haversineDistanceMeters,
  initialBearingDegrees,
} from '../lib/geo';
import { shortestAngleDelta, useCompass } from '../hooks/useCompass';
import { loadDecryptedPhotoBlob } from '../lib/db';
import { CategoryIcon } from './CategoryIcon';

interface CompassFinderProps {
  pins: Waypoint[];
  targetPinId: string | null;
  userFix: GeoFix | null;
  sessionKey: CryptoKey | null;
  onSelectTarget: (pinId: string) => void;
}

/**
 * Tracks a continuous unwrapped angle so CSS/SVG rotate() never spins 358° backwards across 0°/360°.
 */
function useContinuousAngle(targetDeg: number): number {
  const ref = useRef<number>(targetDeg);
  const delta = shortestAngleDelta(ref.current, targetDeg);
  ref.current = ref.current + delta;
  return ref.current;
}

export function CompassFinder({
  pins,
  targetPinId,
  userFix,
  sessionKey,
  onSelectTarget,
}: CompassFinderProps) {
  const targetPin = pins.find((p) => p.id === targetPinId) ?? pins[0] ?? null;
  const [northUpLocked, setNorthUpLocked] = useState(false);
  const { heading, unwrappedHeading, permissionState, requestPermission } =
    useCompass(!northUpLocked);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    if (!targetPin?.hasPhoto || !sessionKey) {
      setPhotoUrl(null);
      return;
    }

    loadDecryptedPhotoBlob(targetPin.id, sessionKey)
      .then((blob) => {
        if (!active || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setPhotoUrl(objectUrl);
      })
      .catch(() => {
        if (active) setPhotoUrl(null);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [targetPin?.id, targetPin?.hasPhoto, sessionKey]);

  const distanceMeters =
    userFix && targetPin
      ? haversineDistanceMeters(
          userFix.lat,
          userFix.lng,
          targetPin.lat,
          targetPin.lng
        )
      : null;

  const bearingDeg =
    userFix && targetPin
      ? initialBearingDegrees(
          userFix.lat,
          userFix.lng,
          targetPin.lat,
          targetPin.lng
        )
      : null;

  const hasLiveCompass = !northUpLocked && heading !== null && unwrappedHeading !== null;

  const targetArrowDeg =
    bearingDeg !== null
      ? hasLiveCompass
        ? (bearingDeg - heading + 360) % 360
        : bearingDeg
      : 0;

  // Continuous unwrapped angles prevent any 360° -> 0° reverse whip-spin
  const continuousArrowDeg = useContinuousAngle(targetArrowDeg);
  const continuousDialDeg = useContinuousAngle(
    hasLiveCompass ? -heading : 0
  );

  if (!targetPin) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center px-8 text-center bg-[#0f172a]">
        <Compass className="w-10 h-10 text-slate-600 mb-3" />
        <h2 className="text-base font-bold text-slate-200">
          No pins to guide to yet
        </h2>
        <p className="text-xs text-slate-400 mt-1 max-w-[240px]">
          Tap any preset below to tag a spot, then Find Tag guides you back even
          offline.
        </p>
      </div>
    );
  }

  const cardinal = bearingDeg !== null ? bearingToCardinal(bearingDeg) : '—';
  const arrived = distanceMeters !== null && distanceMeters <= 10;
  const catMeta = getCategoryMeta(targetPin.category);

  return (
    <div
      id="compass-finder-view"
      className="w-full h-full overflow-y-auto sheet-scroll bg-[#0f172a] px-5 py-4 flex flex-col items-center justify-center"
    >
      <div className="max-w-sm w-full flex flex-col items-center space-y-5">
        {/* Only show target switcher if multiple pins exist */}
        {pins.length > 1 && (
          <div className="w-full flex items-center justify-center gap-1.5 overflow-x-auto pb-1">
            {pins.map((pin) => {
              const active = pin.id === targetPin.id;
              const meta = getCategoryMeta(pin.category);
              return (
                <button
                  key={pin.id}
                  type="button"
                  onClick={() => onSelectTarget(pin.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors shrink-0 ${
                    active
                      ? 'bg-slate-800 text-slate-50 border-sky-400/60'
                      : 'bg-slate-900/60 text-slate-400 border-slate-800 hover:text-slate-200'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: meta.hex }}
                  />
                  {pin.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Calm Target Title */}
        <div className="flex items-center gap-2.5 text-center">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-950 shrink-0"
            style={{ backgroundColor: catMeta.hex }}
          >
            <CategoryIcon category={targetPin.category} className="w-4 h-4" />
          </div>
          <div className="text-left">
            <h1 className="text-base font-bold text-slate-50 leading-tight">
              {targetPin.label}
            </h1>
            {targetPin.note && (
              <p className="text-xs text-slate-400 truncate max-w-[240px]">
                {targetPin.note}
              </p>
            )}
          </div>
        </div>

        {/* Clean High-Contrast Compass Dial */}
        <div className="relative w-60 h-60 flex items-center justify-center">
          <svg
            viewBox="0 0 260 260"
            className="absolute inset-0 w-full h-full"
            aria-hidden="true"
          >
            <circle
              cx="130"
              cy="130"
              r="122"
              fill="#0b1220"
              stroke="#1e293b"
              strokeWidth="2"
            />
            <circle
              cx="130"
              cy="130"
              r="76"
              fill="none"
              stroke="#1e293b"
              strokeWidth="1.25"
              strokeDasharray="4 6"
            />
            <g
              style={{
                transform: `rotate(${continuousDialDeg.toFixed(1)}deg)`,
                transformOrigin: '130px 130px',
                willChange: 'transform',
              }}
            >
              {Array.from({ length: 12 }).map((_, idx) => {
                const deg = idx * 30;
                const major = deg % 90 === 0;
                return (
                  <line
                    key={deg}
                    x1="130"
                    y1={major ? '12' : '16'}
                    x2="130"
                    y2="23"
                    stroke={
                      deg === 0 ? '#f43f5e' : major ? '#64748b' : '#334155'
                    }
                    strokeWidth={major ? '2.5' : '1.5'}
                    transform={`rotate(${deg} 130 130)`}
                  />
                );
              })}
              <text
                x="130"
                y="42"
                textAnchor="middle"
                fill="#f43f5e"
                fontSize="13"
                fontWeight="800"
              >
                N
              </text>
              <text
                x="219"
                y="134"
                textAnchor="middle"
                fill="#64748b"
                fontSize="12"
                fontWeight="700"
              >
                E
              </text>
              <text
                x="130"
                y="224"
                textAnchor="middle"
                fill="#64748b"
                fontSize="12"
                fontWeight="700"
              >
                S
              </text>
              <text
                x="41"
                y="134"
                textAnchor="middle"
                fill="#64748b"
                fontSize="12"
                fontWeight="700"
              >
                W
              </text>
            </g>
          </svg>

          {arrived ? (
            <div className="relative z-10 flex flex-col items-center justify-center w-28 h-28 rounded-full bg-emerald-500/15 border-2 border-emerald-400">
              <CheckCircle2 className="w-10 h-10 text-emerald-400" />
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-300 mt-1">
                Arrived
              </span>
            </div>
          ) : (
            <div
              data-testid="radar-arrow"
              style={{
                transform: `rotate(${continuousArrowDeg.toFixed(1)}deg)`,
                willChange: 'transform',
              }}
              className="relative z-10 w-36 h-36 flex items-center justify-center"
            >
              <svg viewBox="0 0 120 120" className="w-32 h-32 drop-shadow-lg">
                <path
                  d="M60 10 L84 86 L60 72 L36 86 Z"
                  fill={bearingDeg !== null ? '#38bdf8' : '#475569'}
                  stroke="#0f172a"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                <circle
                  cx="60"
                  cy="60"
                  r="6.5"
                  fill="#0f172a"
                  stroke="#f8fafc"
                  strokeWidth="2.5"
                />
              </svg>
            </div>
          )}
        </div>

        {/* Hero Distance & Bearing */}
        <div className="text-center">
          <div
            data-testid="radar-distance"
            className={`text-5xl font-extrabold tracking-tight tabular-nums ${
              arrived ? 'text-emerald-400' : 'text-slate-50'
            }`}
          >
            {distanceMeters !== null ? formatDistance(distanceMeters) : 'No GPS'}
          </div>
          <div
            data-testid="radar-bearing"
            className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-sky-300 tabular-nums"
          >
            <Navigation className="w-4 h-4" />
            {bearingDeg !== null ? (
              <span>
                {Math.round(bearingDeg)}° {cardinal}
              </span>
            ) : (
              <span className="text-slate-400">Waiting for GPS…</span>
            )}
          </div>
        </div>

        {/* Quiet Compass Mode Control (tap to lock North-Up indoors near metal) */}
        {permissionState === 'prompt' && !northUpLocked ? (
          <button
            id="btn-enable-compass"
            type="button"
            onClick={requestPermission}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300 font-semibold text-xs transition-colors"
          >
            <Compass className="w-3.5 h-3.5" />
            Enable Live Compass
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setNorthUpLocked((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-900/80 hover:bg-slate-800 border border-slate-800 text-[11px] font-medium text-slate-400 hover:text-slate-200 transition-colors tabular-nums"
            title="Tap to toggle between Live Compass and North-Up mode"
          >
            <Compass className="w-3.5 h-3.5 text-sky-400" />
            {northUpLocked
              ? 'North-Up locked · Tap for Live'
              : hasLiveCompass
                ? `Live · ${Math.round(heading)}° · Tap to lock North-Up`
                : 'North-up bearing dial · Works offline'}
          </button>
        )}

        {/* Attached Photo (only if present) */}
        {photoUrl && (
          <img
            src={photoUrl}
            alt={`Reference photo for ${targetPin.label}`}
            className="w-full max-h-40 object-cover rounded-2xl border border-slate-800"
          />
        )}
      </div>
    </div>
  );
}
