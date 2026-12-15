import { useEffect, useState } from 'react';
import {
  Check,
  Compass,
  MoreVertical,
  Move,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { getCategoryMeta, type GeoFix, type Waypoint } from '../types/tagxy';
import {
  bearingToCardinal,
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
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editLabel, setEditLabel] = useState('');
  const [editNote, setEditNote] = useState('');

  useEffect(() => {
    setEditing(false);
    setMenuOpen(false);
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

  const meta = getCategoryMeta(pin.category);
  const distance = userFix
    ? haversineDistanceMeters(userFix.lat, userFix.lng, pin.lat, pin.lng)
    : null;
  const bearing = userFix
    ? initialBearingDegrees(userFix.lat, userFix.lng, pin.lat, pin.lng)
    : null;

  const handleSaveEdit = async () => {
    await onUpdatePin(
      pin.id,
      editLabel.trim() || meta.label,
      editNote.trim() || undefined
    );
    setEditing(false);
  };

  return (
    <div
      id="pin-detail-sheet"
      className="absolute bottom-3 left-3 right-3 z-[460] max-w-md mx-auto bg-[#1e293b]/96 backdrop-blur-md border border-slate-700/80 rounded-3xl shadow-2xl"
    >
      <div className="p-4 space-y-3">
        {/* Clean Single-Row Summary */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center text-slate-950 shrink-0"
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
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-600 text-sm text-slate-50 focus:outline-none focus:border-sky-400"
                  placeholder="Waypoint label"
                />
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-200 focus:outline-none focus:border-sky-400"
                  placeholder="Optional note"
                />
                <div className="flex gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={handleSaveEdit}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-500 text-slate-950 text-xs font-bold"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-slate-50 truncate">
                  {pin.label}
                </h3>
                <p className="text-xs text-slate-400 truncate tabular-nums mt-0.5">
                  {meta.label}
                  {distance !== null && bearing !== null && (
                    <span className="text-sky-300 font-semibold">
                      {' '}
                      · {formatDistance(distance)} {bearingToCardinal(bearing)}
                    </span>
                  )}
                </p>
                {pin.note && (
                  <p className="text-xs text-slate-300 truncate mt-1">
                    {pin.note}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="relative flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="w-8 h-8 rounded-full hover:bg-slate-800 flex items-center justify-center text-slate-400 hover:text-slate-100"
              aria-label="More pin options"
            >
              <MoreVertical className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full hover:bg-slate-800 flex items-center justify-center text-slate-400 hover:text-slate-100"
              aria-label="Close pin details"
            >
              <X className="w-4 h-4" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 bottom-10 w-36 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl py-1 z-30">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setEditing(true);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 text-left"
                >
                  <Pencil className="w-3.5 h-3.5 text-slate-400" />
                  Edit details
                </button>
                <button
                  id="btn-delete-pin"
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void onDeletePin(pin.id);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-rose-400 hover:bg-rose-500/15 text-left"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete pin
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Decrypted Photo Preview (only when attached) */}
        {photoUrl && (
          <img
            src={photoUrl}
            alt={`Snapshot for ${pin.label}`}
            className="w-full max-h-32 object-cover rounded-2xl border border-slate-700/80"
          />
        )}

        {/* Just 2 Clear Actions (Hick's Law) */}
        {!editing && (
          <div className="flex items-center gap-2">
            <button
              id="btn-pin-find-tag"
              type="button"
              onClick={() => onFindTag(pin.id)}
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-sky-500 hover:bg-sky-400 active:scale-[0.99] text-slate-950 font-bold text-sm transition-all"
            >
              <Compass className="w-4 h-4" />
              Find Tag
            </button>

            <button
              id="btn-pin-drag-adjust"
              type="button"
              onClick={() => onStartAdjust(pin.id)}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-700/80 text-slate-100 font-semibold text-xs transition-colors"
              title="Drag pin to exact indoor spot"
            >
              <Move className="w-3.5 h-3.5 text-amber-400" />
              Adjust
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
