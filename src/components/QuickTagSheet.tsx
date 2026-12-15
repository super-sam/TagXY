import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Loader2,
  MapPin,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import {
  getCategoryMeta,
  type GeoFix,
  type PinCategory,
} from '../types/tagxy';
import { compressPhotoFile, formatBytes } from '../lib/photo';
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
  const [showNoteField, setShowNoteField] = useState(false);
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
    setShowNoteField(false);
    setFix(initialFixRef.current);
    setUseFallbackCenter(false);
    setError(null);
    setPhotoBlob(null);
    setPhotoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });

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

  const meta = getCategoryMeta(category);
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
      className="fixed inset-0 z-[600] flex items-end justify-center bg-slate-950/70 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Tag ${meta.label}`}
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#1e293b] border border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden"
      >
        {/* Minimal Header */}
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center text-slate-950 shrink-0"
              style={{ backgroundColor: meta.hex }}
            >
              <CategoryIcon category={category} className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-50 leading-tight">
                {meta.label}
              </h2>
              <p className="text-[11px] text-slate-400 inline-flex items-center gap-1 tabular-nums">
                {locating ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin text-sky-400" />
                    <span>Refining GPS…</span>
                  </>
                ) : usingMapFallback ? (
                  <>
                    <MapPin className="w-3 h-3 text-amber-400" />
                    <span>Map center</span>
                  </>
                ) : (
                  <>
                    <MapPin className="w-3 h-3 text-emerald-400" />
                    <span>GPS ±{fix?.accuracyMeters ?? 0}m</span>
                  </>
                )}
                {fallbackCenter && fix && (
                  <button
                    type="button"
                    onClick={() => setUseFallbackCenter((v) => !v)}
                    className="ml-1.5 text-sky-400 hover:underline font-medium"
                  >
                    {useFallbackCenter ? 'Use GPS' : 'Use map center'}
                  </button>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-400 hover:text-slate-100"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 space-y-3">
          {/* Primary Input */}
          <input
            ref={labelInputRef}
            id="input-pin-label"
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={meta.placeholder}
            maxLength={60}
            className="w-full px-4 py-3 rounded-2xl bg-slate-900 border border-slate-700/90 focus:border-sky-400 focus:outline-none text-base text-slate-50 placeholder:text-slate-500"
          />

          {/* Progressive Disclosure: Optional Note & Photo Pills */}
          {showNoteField && (
            <input
              id="input-pin-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Short note (e.g. Floor 2 near escalator)"
              maxLength={140}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-slate-700/80 focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
            />
          )}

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
            <div className="relative rounded-2xl overflow-hidden border border-slate-700 bg-slate-900">
              <img
                src={photoPreviewUrl}
                alt="Compressed waypoint preview"
                className="w-full max-h-36 object-cover"
              />
              <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-slate-950/80 text-[11px] font-mono text-slate-200">
                {formatBytes(photoBlob.size)}
              </span>
              <button
                type="button"
                onClick={handleRemovePhoto}
                className="absolute top-2 right-2 p-1.5 rounded-full bg-slate-950/80 hover:bg-rose-600 text-slate-100"
                aria-label="Remove photo"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              {!showNoteField && (
                <button
                  type="button"
                  onClick={() => setShowNoteField(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700/70 text-xs font-medium text-slate-300"
                >
                  <StickyNote className="w-3.5 h-3.5 text-slate-400" />
                  Add note
                </button>
              )}

              <button
                type="button"
                disabled={compressingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700/70 text-xs font-medium text-slate-300"
              >
                {compressingPhoto ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                ) : (
                  <Camera className="w-3.5 h-3.5 text-sky-400" />
                )}
                {compressingPhoto ? 'Compressing…' : 'Add photo'}
              </button>
            </div>
          )}

          {error && (
            <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          {/* Single Clear Primary Action (Fitts's Law) */}
          <button
            id="btn-save-pin"
            type="submit"
            disabled={saving || effectiveLat === undefined}
            className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-2xl bg-sky-500 hover:bg-sky-400 active:scale-[0.99] disabled:opacity-50 text-slate-950 text-sm font-bold transition-all"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Check className="w-4 h-4" />
            )}
            Save Pin
          </button>
        </div>
      </form>
    </div>
  );
}
