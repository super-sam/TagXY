import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  MapPin,
  Navigation,
  ShieldAlert,
} from 'lucide-react';
import { CATEGORY_MAP, type GeoFix, type Waypoint } from '../types/tagxy';
import {
  bearingToCardinal,
  formatCoords,
  formatDistance,
  haversineDistanceMeters,
  initialBearingDegrees,
} from '../lib/geo';
import { useCompass } from '../hooks/useCompass';
import { loadDecryptedPhotoBlob } from '../lib/db';
import { CategoryIcon } from './CategoryIcon';

interface CompassFinderProps {
  pins: Waypoint[];
  targetPinId: string | null;
  userFix: GeoFix | null;
  sessionKey: CryptoKey | null;
  onSelectTarget: (pinId: string) => void;
  onBackToMap: () => void;
}

export function CompassFinder({
  pins,
  targetPinId,
  userFix,
  sessionKey,
  onSelectTarget,
  onBackToMap,
}: CompassFinderProps) {
  const targetPin =
    pins.find((p) => p.id === targetPinId) ?? pins[0] ?? null;

  const { heading, isAbsolute, permissionState, requestPermission } =
    useCompass(true);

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

  if (!targetPin) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center px-6 text-center bg-[#0f172a]">
        <div className="w-16 h-16 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center mb-4">
          <Compass className="w-8 h-8 text-sky-400" />
        </div>
        <h2 className="text-lg font-bold text-slate-100">Zero-Tile Offline Radar</h2>
        <p className="text-sm text-slate-400 mt-1.5 max-w-xs">
          Save a waypoint using the Quick Tag bar below, then use Find Tag to navigate straight back without any map tiles or signal.
        </p>
      </div>
    );
  }

  const distanceMeters = userFix
    ? haversineDistanceMeters(
        userFix.lat,
        userFix.lng,
        targetPin.lat,
        targetPin.lng
      )
    : null;

  const bearingDeg = userFix
    ? initialBearingDegrees(
        userFix.lat,
        userFix.lng,
        targetPin.lat,
        targetPin.lng
      )
    : null;

  const cardinal = bearingDeg !== null ? bearingToCardinal(bearingDeg) : '—';
  const hasLiveCompass = heading !== null;
  const arrowAngle =
    bearingDeg !== null
      ? hasLiveCompass
        ? ((bearingDeg - heading + 360) % 360)
        : bearingDeg
      : 0;

  const dialRotation = hasLiveCompass ? -heading : 0;
  const arrived = distanceMeters !== null && distanceMeters <= 10;
  const catMeta = CATEGORY_MAP[targetPin.category];

  return (
    <div
      id="compass-finder-view"
      className="w-full h-full overflow-y-auto sheet-scroll bg-[#0f172a] px-4 py-4 flex flex-col justify-between"
    >
      <div className="max-w-md w-full mx-auto space-y-4">
        {/* Target Pin Selector Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {pins.map((pin) => {
            const active = pin.id === targetPin.id;
            const meta = CATEGORY_MAP[pin.category];
            return (
              <button
                key={pin.id}
                type="button"
                onClick={() => onSelectTarget(pin.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap border transition-colors shrink-0 ${
                  active
                    ? 'bg-slate-800 text-slate-50 border-sky-400/60'
                    : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-slate-200'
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

        {/* Target Header Card */}
        <div className="flex items-center justify-between gap-3 bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 text-slate-950"
              style={{ backgroundColor: catMeta.hex }}
            >
              <CategoryIcon category={targetPin.category} className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {catMeta.label}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-medium">
                  Offline Radar
                </span>
              </div>
              <h1 className="text-base font-bold text-slate-50 truncate">
                {targetPin.label}
              </h1>
              <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                {formatCoords(targetPin.lat, targetPin.lng)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToMap}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 shrink-0"
          >
            Map
          </button>
        </div>

        {/* Main Tactical Compass / Radar Dial */}
        <div className="flex flex-col items-center py-2">
          <div className="relative w-64 h-64 flex items-center justify-center">
            {/* Concentric Radar Rings */}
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
                r="92"
                fill="none"
                stroke="#1e293b"
                strokeWidth="1.5"
                strokeDasharray="4 6"
              />
              <circle
                cx="130"
                cy="130"
                r="58"
                fill="none"
                stroke="#1e293b"
                strokeWidth="1.5"
              />
              {/* Rotating Compass Ring (North-Up when no magnetometer) */}
              <g
                style={{
                  transform: `rotate(${dialRotation}deg)`,
                  transformOrigin: '130px 130px',
                  transition: 'transform 160ms linear',
                }}
              >
                {Array.from({ length: 36 }).map((_, idx) => {
                  const deg = idx * 10;
                  const major = deg % 90 === 0;
                  const medium = deg % 30 === 0;
                  return (
                    <line
                      key={deg}
                      x1="130"
                      y1={major ? '12' : medium ? '14' : '17'}
                      x2="130"
                      y2="24"
                      stroke={deg === 0 ? '#f43f5e' : major ? '#94a3b8' : '#334155'}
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

            {/* Directional Pointer Arrow */}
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
                  transform: `rotate(${arrowAngle}deg)`,
                  transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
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
                  <circle cx="60" cy="60" r="7" fill="#0f172a" stroke="#f8fafc" strokeWidth="2.5" />
                </svg>
              </div>
            )}
          </div>

          {/* Distance & Bearing Readouts */}
          <div className="mt-3 text-center">
            <div
              data-testid="radar-distance"
              className={`text-4xl font-extrabold tracking-tight tabular-nums ${
                arrived ? 'text-emerald-400' : 'text-slate-50'
              }`}
            >
              {distanceMeters !== null ? formatDistance(distanceMeters) : 'No GPS Fix'}
            </div>
            <div
              data-testid="radar-bearing"
              className="mt-1 inline-flex items-center gap-2 text-sm font-semibold text-sky-300 tabular-nums"
            >
              <Navigation className="w-4 h-4" />
              {bearingDeg !== null ? (
                <span>
                  {Math.round(bearingDeg)}° {cardinal}
                </span>
              ) : (
                <span className="text-slate-400">Waiting for live GPS position…</span>
              )}
            </div>
          </div>

          {/* Sensor Mode Status / iOS Permission Button */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {permissionState === 'prompt' ? (
              <button
                id="btn-enable-compass"
                type="button"
                onClick={requestPermission}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition-colors"
              >
                <Compass className="w-4 h-4" />
                Enable Live Compass Sensor
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 text-xs font-medium text-slate-300">
                {hasLiveCompass ? (
                  <>
                    <Compass className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      Live Compass {isAbsolute ? '(True/Mag)' : '(Relative)'} ·{' '}
                      {Math.round(heading)}°
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                    <span>Static North-Up Bearing Dial (No Compass Sensor)</span>
                  </>
                )}
              </span>
            )}
          </div>
        </div>

        {/* Optional Note & Encrypted Photo Preview */}
        {(targetPin.note || photoUrl) && (
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3 space-y-2.5">
            {targetPin.note && (
              <p className="text-xs text-slate-300 leading-relaxed flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" />
                <span>{targetPin.note}</span>
              </p>
            )}
            {photoUrl && (
              <img
                src={photoUrl}
                alt={`Reference photo for ${targetPin.label}`}
                className="w-full max-h-48 object-cover rounded-xl border border-slate-700/80"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
