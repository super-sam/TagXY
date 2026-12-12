import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Loader2,
  MapPin,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORY_MAP,
  type GeoFix,
  type PinCategory,
} from '../types/tagxy';
import { compressPhotoFile, formatBytes } from '../lib/photo';
import { formatCoords } from '../lib/geo';
import { CategoryIcon } from './CategoryIcon';

interface QuickTagSheetProps {
  category: PinCategory | null;
  initialFix: GeoFix | null;
  fallbackCenter: { lat: number; lng: number } | null;
  onRefreshFix: () => Promise<GeoFix | null>;
  onSave: (data: {
    category: PinCategory;
    label: string;
    note?: string;
    lat: number;
    lng: number;
    accuracyMeters: number;
    manuallyAdjusted: boolean;
    photoBlob?: Blob;
  }) => Promise<void>;
  onClose: () => void;
}

export function QuickTagSheet({
  category,
  initialFix,
  fallbackCenter,
  onRefreshFix,
  onSave,
  onClose,
}: QuickTagSheetProps) {
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [fix, setFix] = useState<GeoFix | null>(initialFix);
  const [locating, setLocating] = useState(false);
  const [useFallbackCenter, setUseFallbackCenter] = useState(false);
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const labelInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const initialFixRef = useRef(initialFix);
  const onRefreshFixRef = useRef(onRefreshFix);
  initialFixRef.current = initialFix;
  onRefreshFixRef.current = onRefreshFix;

  useEffect(() => {
    if (!category) return;
    setLabel('');
    setNote('');
    setFix(initialFixRef.current);
    setUseFallbackCenter(false);
    setError(null);
    setPhotoBlob(null);
    setPhotoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });

    // Grab fresh GPS fix immediately when preset is tapped
    setLocating(true);
    onRefreshFixRef
      .current()
      .then((fresh) => {
        if (fresh) {
          setFix(fresh);
          setUseFallbackCenter(false);
        }
      })
      .finally(() => setLocating(false));

    const timer = window.setTimeout(() => {
      labelInputRef.current?.focus();
    }, 80);

    return () => window.clearTimeout(timer);
  }, [category]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  if (!category) return null;

  const meta = CATEGORY_MAP[category];
  const effectiveLat = useFallbackCenter
    ? fallbackCenter?.lat
    : fix?.lat ?? fallbackCenter?.lat;
  const effectiveLng = useFallbackCenter
    ? fallbackCenter?.lng
    : fix?.lng ?? fallbackCenter?.lng;
  const usingMapFallback = !fix || useFallbackCenter;

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressingPhoto(true);
    setError(null);
    try {
      const compressed = await compressPhotoFile(file, 800, 0.75);
      setPhotoBlob(compressed);
      setPhotoPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(compressed);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process photo.');
    } finally {
      setCompressingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemovePhoto = () => {
    setPhotoBlob(null);
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
      setPhotoPreviewUrl(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (effectiveLat === undefined || effectiveLng === undefined) {
      setError('No coordinates available yet. Wait for GPS or pan the map.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        category,
        label: label.trim() || meta.label,
        note: note.trim() || undefined,
        lat: effectiveLat,
        lng: effectiveLng,
        accuracyMeters: usingMapFallback ? 15 : fix?.accuracyMeters ?? 15,
        manuallyAdjusted: usingMapFallback,
        photoBlob: photoBlob ?? undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save waypoint.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Quick tag ${meta.label}`}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg bg-[#1e293b] border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/70">
          <div className="flex items-center gap-2.5">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-950"
              style={{ backgroundColor: meta.hex }}
            >
              <CategoryIcon category={category} className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-50">Tag {meta.label}</h2>
              <p className="text-[11px] text-slate-400">
                Encrypted locally on device
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800"
            aria-label="Close quick tag"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 max-h-[72vh] overflow-y-auto sheet-scroll">
          {/* Coordinates Pill */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-700/70">
            <div className="flex items-center gap-2 min-w-0">
              {locating ? (
                <Loader2 className="w-4 h-4 text-sky-400 animate-spin shrink-0" />
              ) : (
                <MapPin className="w-4 h-4 text-sky-400 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-mono text-slate-200 tabular-nums truncate">
                  {effectiveLat !== undefined && effectiveLng !== undefined
                    ? formatCoords(effectiveLat, effectiveLng)
                    : 'Acquiring GPS coordinates…'}
                </p>
                <p className="text-[11px] text-slate-400">
                  {usingMapFallback
                    ? 'Using current map center (can drag to refine)'
                    : `Live GPS lock · ±${fix?.accuracyMeters ?? 0}m accuracy`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  setLocating(true);
                  const fresh = await onRefreshFix();
                  if (fresh) {
                    setFix(fresh);
                    setUseFallbackCenter(false);
                  }
                  setLocating(false);
                }}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                title="Refresh GPS fix"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${locating ? 'animate-spin' : ''}`} />
              </button>
              {fallbackCenter && fix && (
                <button
                  type="button"
                  onClick={() => setUseFallbackCenter((v) => !v)}
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-300"
                >
                  {useFallbackCenter ? 'Use GPS' : 'Use Map'}
                </button>
              )}
            </div>
          </div>

          {/* Label Input */}
          <div>
            <label
              htmlFor="input-pin-label"
              className="block text-xs font-semibold text-slate-300 mb-1"
            >
              Waypoint Label
            </label>
            <input
              ref={labelInputRef}
              id="input-pin-label"
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder={meta.placeholder}
              maxLength={60}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-sky-400 focus:outline-none text-sm text-slate-50 placeholder:text-slate-500"
            />
          </div>

          {/* Optional Note */}
          <div>
            <label
              htmlFor="input-pin-note"
              className="block text-xs font-semibold text-slate-300 mb-1"
            >
              Quick Note <span className="text-slate-500 font-normal">(optional)</span>
            </label>
            <input
              id="input-pin-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Near blue escalator, floor 2"
              maxLength={140}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-sky-400 focus:outline-none text-sm text-slate-50 placeholder:text-slate-500"
            />
          </div>

          {/* Optional Camera Snapshot */}
          <div>
            <input
              ref={fileInputRef}
              id="input-pin-photo"
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoSelect}
              className="hidden"
            />
            {photoPreviewUrl && photoBlob ? (
              <div className="relative rounded-xl overflow-hidden border border-slate-700 bg-slate-900">
                <img
                  src={photoPreviewUrl}
                  alt="Compressed waypoint preview"
                  className="w-full max-h-40 object-cover"
                />
                <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-slate-950/85 text-[11px] font-mono text-slate-200">
                  {formatBytes(photoBlob.size)} · Encrypted on save
                </div>
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-950/80 hover:bg-rose-600 text-slate-100"
                  aria-label="Remove photo"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={compressingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-dashed border-slate-600 text-xs font-semibold text-slate-200 transition-colors"
              >
                {compressingPhoto ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                    <span>Compressing snapshot…</span>
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4 text-sky-400" />
                    <span>Add Photo Note (auto-compressed ≤800px)</span>
                  </>
                )}
              </button>
            )}
          </div>

          {error && (
            <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
              {error}
            </p>
          )}
        </div>

        {/* Submit Footer */}
        <div className="p-3 border-t border-slate-700/70 bg-slate-900/60 flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold"
          >
            Cancel
          </button>
          <button
            id="btn-save-pin"
            type="submit"
            disabled={saving || effectiveLat === undefined}
            className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-sm font-bold transition-colors"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Check className="w-4 h-4" />
            )}
            Save Encrypted Pin
          </button>
        </div>
      </form>
    </div>
  );
}
