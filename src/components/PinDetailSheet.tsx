import { useEffect, useState } from 'react';
import {
  Clock,
  Compass,
  Move,
  Pencil,
  Trash2,
  X,
  Check,
} from 'lucide-react';
import { CATEGORY_MAP, type GeoFix, type Waypoint } from '../types/tagxy';
import {
  bearingToCardinal,
  formatCoords,
  formatDistance,
  haversineDistanceMeters,
  initialBearingDegrees,
} from '../lib/geo';
import { loadDecryptedPhotoBlob } from '../lib/db';
import { CategoryIcon } from './CategoryIcon';

interface PinDetailSheetProps {
  pin: Waypoint | null;
  userFix: GeoFix | null;
  sessionKey: CryptoKey | null;
  isAdjusting: boolean;
  onClose: () => void;
  onFindTag: (pinId: string) => void;
  onStartAdjust: (pinId: string) => void;
  onUpdatePin: (pinId: string, label: string, note?: string) => Promise<void>;
  onDeletePin: (pinId: string) => Promise<void>;
}

export function PinDetailSheet({
  pin,
  userFix,
  sessionKey,
  isAdjusting,
  onClose,
  onFindTag,
  onStartAdjust,
  onUpdatePin,
  onDeletePin,
}: PinDetailSheetProps) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editLabel, setEditLabel] = useState('');
  const [editNote, setEditNote] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setEditing(false);
    setConfirmDelete(false);
    if (pin) {
      setEditLabel(pin.label);
      setEditNote(pin.note ?? '');
    }
  }, [pin]);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    if (!pin?.hasPhoto || !sessionKey) {
      setPhotoUrl(null);
      return;
    }

    loadDecryptedPhotoBlob(pin.id, sessionKey)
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
  }, [pin?.id, pin?.hasPhoto, sessionKey]);

  if (!pin || isAdjusting) return null;

  const meta = CATEGORY_MAP[pin.category];
  const distance = userFix
    ? haversineDistanceMeters(userFix.lat, userFix.lng, pin.lat, pin.lng)
    : null;
  const bearing = userFix
    ? initialBearingDegrees(userFix.lat, userFix.lng, pin.lat, pin.lng)
    : null;

  const handleSaveEdit = async () => {
    await onUpdatePin(pin.id, editLabel.trim() || meta.label, editNote.trim() || undefined);
    setEditing(false);
  };

  return (
    <div
      id="pin-detail-sheet"
      className="absolute bottom-3 left-3 right-3 z-[460] max-w-lg mx-auto bg-[#1e293b]/96 backdrop-blur-md border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden"
    >
      <div className="p-3.5 space-y-3">
        {/* Top Row */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-950 shrink-0"
              style={{ backgroundColor: meta.hex }}
            >
              <CategoryIcon category={pin.category} className="w-5 h-5" />
            </div>

            {editing ? (
              <div className="flex-1 space-y-1.5">
                <input
                  type="text"
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-600 text-sm text-slate-50 focus:outline-none focus:border-sky-400"
                  placeholder="Waypoint label"
                />
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="w-full px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-sky-400"
                  placeholder="Optional note"
                />
                <div className="flex gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 text-slate-950 text-xs font-bold"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${meta.badgeClass}`}
                  >
                    {meta.label}
                  </span>
                  {pin.manuallyAdjusted && (
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                      Adjusted
                    </span>
                  )}
                </div>
                <h3 className="text-base font-bold text-slate-50 truncate mt-0.5">
                  {pin.label}
                </h3>
                {pin.note && (
                  <p className="text-xs text-slate-300 line-clamp-2 mt-0.5">
                    {pin.note}
                  </p>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 shrink-0"
            aria-label="Close pin details"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Metadata Bar */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 font-mono tabular-nums">
          <span>{formatCoords(pin.lat, pin.lng)}</span>
          <span>±{pin.accuracyMeters}m</span>
          {distance !== null && bearing !== null && (
            <span className="text-sky-300 font-semibold">
              {formatDistance(distance)} · {Math.round(bearing)}°{' '}
              {bearingToCardinal(bearing)}
            </span>
          )}
          <span className="inline-flex items-center gap-1 font-sans">
            <Clock className="w-3 h-3" />
            {new Date(pin.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        </div>

        {/* Decrypted Photo Thumbnail */}
        {photoUrl && (
          <img
            src={photoUrl}
            alt={`Snapshot for ${pin.label}`}
            className="w-full max-h-36 object-cover rounded-xl border border-slate-700"
          />
        )}

        {/* Action Row */}
        <div className="flex items-center gap-2">
          <button
            id="btn-pin-find-tag"
            type="button"
            onClick={() => onFindTag(pin.id)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs transition-colors"
          >
            <Compass className="w-4 h-4" />
            Find Tag
          </button>

          <button
            id="btn-pin-drag-adjust"
            type="button"
            onClick={() => onStartAdjust(pin.id)}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-xs transition-colors"
            title="Drag pin to exact indoor spot"
          >
            <Move className="w-3.5 h-3.5 text-amber-400" />
            Drag to Adjust
          </button>

          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300"
            aria-label="Edit pin"
            title="Edit label or note"
          >
            <Pencil className="w-4 h-4" />
          </button>

          {confirmDelete ? (
            <button
              id="btn-confirm-delete-pin"
              type="button"
              onClick={() => onDeletePin(pin.id)}
              className="px-2.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
            >
              Delete?
            </button>
          ) : (
            <button
              id="btn-delete-pin"
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-rose-500/20 border border-slate-700 text-slate-300 hover:text-rose-400"
              aria-label="Delete pin"
              title="Delete waypoint"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
