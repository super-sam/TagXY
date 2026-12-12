import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileUp,
  KeyRound,
  Loader2,
  Lock,
  QrCode,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import type {
  EncryptedExportFile,
  ExportPlaintextPayload,
  VenueSession,
  Waypoint,
} from '../types/tagxy';
import { decryptExportBundle, encryptExportBundle } from '../lib/crypto';
import { buildSessionExportPayload } from '../lib/db';
import {
  decodeQrPayload,
  encodePinsForQr,
  generateQrSvg,
  type DecodedQrSession,
} from '../lib/qr';
import {
  decryptLocQRPayload,
  encryptUrlForLocQR,
  extractLocQRLabel,
  isLocQRInput,
} from '../lib/locqr';

interface BackupShareModalProps {
  open: boolean;
  activeSession: VenueSession | null;
  pins: Waypoint[];
  sessionKey: CryptoKey | null;
  onClose: () => void;
  onImportExportPayload: (payload: ExportPlaintextPayload) => Promise<void>;
  onImportQrSession: (decoded: DecodedQrSession) => Promise<void>;
}

type ModalTab = 'qr' | 'backup' | 'import';
type QrShareMode = 'locqr' | 'plain';

export function BackupShareModal({
  open,
  activeSession,
  pins,
  sessionKey,
  onClose,
  onImportExportPayload,
  onImportQrSession,
}: BackupShareModalProps) {
  const [tab, setTab] = useState<ModalTab>('qr');

  // QR Share state
  const [qrMode, setQrMode] = useState<QrShareMode>('locqr');
  const [locqrPassphrase, setLocqrPassphrase] = useState('');
  const [locqrPublicLabel, setLocqrPublicLabel] = useState('');
  const [locqrUrl, setLocqrUrl] = useState<string | null>(null);
  const [locqrBusy, setLocqrBusy] = useState(false);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Encrypted .tagxy export state
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [exportBusy, setExportBusy] = useState(false);

  // Import state (.tagxy file OR pasted TAGXY1 / LOCQR1 payload)
  const [importFileText, setImportFileText] = useState<string | null>(null);
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [importPassphrase, setImportPassphrase] = useState('');
  const [pasteInput, setPasteInput] = useState('');
  const [pastePassphrase, setPastePassphrase] = useState('');
  const [importBusy, setImportBusy] = useState(false);

  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const encodedQr = useMemo(() => {
    if (!activeSession || pins.length === 0) return null;
    return encodePinsForQr(activeSession.name, pins, 20);
  }, [activeSession, pins]);

  // Reset transient state when opened
  useEffect(() => {
    if (!open) return;
    setError(null);
    setMessage(null);
    setLocqrUrl(null);
    setLocqrPublicLabel(activeSession?.name ?? '');
  }, [open, activeSession?.name]);

  // Generate QR SVG whenever plain mode is active or LocQR URL is generated
  useEffect(() => {
    if (!open || tab !== 'qr') return;

    const targetPayload =
      qrMode === 'plain' ? encodedQr?.payload ?? null : locqrUrl;

    if (!targetPayload) {
      setQrSvg(null);
      return;
    }

    let cancelled = false;
    generateQrSvg(targetPayload)
      .then((svg) => {
        if (!cancelled) setQrSvg(svg);
      })
      .catch(() => {
        if (!cancelled) setQrSvg(null);
      });

    return () => {
      cancelled = true;
    };
  }, [open, tab, qrMode, encodedQr?.payload, locqrUrl]);

  if (!open) return null;

  const pastedIsLocqr = isLocQRInput(pasteInput);
  const pastedLocqrLabel = pastedIsLocqr ? extractLocQRLabel(pasteInput) : null;

  const handleGenerateLocQR = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!encodedQr || !activeSession) return;
    if (locqrPassphrase.trim().length < 4) {
      setError('Enter a passphrase (at least 4 characters) to lock this LocQR.');
      return;
    }

    setLocqrBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await encryptUrlForLocQR(
        encodedQr.deepLinkUrl,
        locqrPassphrase.trim(),
        {
          title: `${activeSession.name} (${encodedQr.includedCount} TagXY pins)`,
          publicLabel: locqrPublicLabel.trim() || undefined,
        }
      );
      setLocqrUrl(result.locqrUrl);
      setMessage(
        'Encrypted with LocQR v1 (AES-256-GCM + PBKDF2 250k). Scanning opens LocQR to unlock, or paste into TagXY offline.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate LocQR.');
    } finally {
      setLocqrBusy(false);
    }
  };

  const handleCopyPayload = async () => {
    const text = qrMode === 'locqr' ? locqrUrl : encodedQr?.payload;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard unavailable.');
    }
  };

  const handleExportTagXY = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession || !sessionKey) {
      setError('Unlock the active session before exporting.');
      return;
    }
    if (exportPassphrase.trim().length < 4) {
      setError('Choose a backup passphrase (at least 4 characters).');
      return;
    }

    setExportBusy(true);
    setError(null);
    setMessage(null);
    try {
      const plaintext = await buildSessionExportPayload(activeSession, sessionKey);
      const bundle = await encryptExportBundle(plaintext, exportPassphrase.trim());
      const blob = new Blob([JSON.stringify(bundle, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = activeSession.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      a.href = url;
      a.download = `${slug || 'venue'}.tagxy`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMessage(`Exported encrypted backup (${plaintext.pins.length} pins + photos).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExportBusy(false);
    }
  };

  const handleFileChosen = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      setImportFileText(text);
      setImportFileName(file.name);
    } catch {
      setError('Could not read selected file.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleImportTagXYFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFileText) {
      setError('Select a .tagxy backup file first.');
      return;
    }
    if (!importPassphrase.trim()) {
      setError('Enter the backup passphrase.');
      return;
    }
    setImportBusy(true);
    setError(null);
    setMessage(null);
    try {
      const parsed = JSON.parse(importFileText) as EncryptedExportFile;
      const payload = await decryptExportBundle(parsed, importPassphrase.trim());
      await onImportExportPayload(payload);
      setImportFileText(null);
      setImportFileName(null);
      setImportPassphrase('');
      setMessage(
        `Restored "${payload.sessionName}" (${payload.pins.length} pins) into your local vault.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to decrypt .tagxy file.');
    } finally {
      setImportBusy(false);
    }
  };

  const handleImportPastedPayload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteInput.trim()) {
      setError('Paste a LocQR URL/token (LOCQR1:) or TagXY share code (TAGXY1:).');
      return;
    }
    setImportBusy(true);
    setError(null);
    setMessage(null);
    try {
      let tagxySource = pasteInput.trim();
      if (isLocQRInput(tagxySource)) {
        const unlocked = await decryptLocQRPayload(
          tagxySource,
          pastePassphrase.trim()
        );
        tagxySource = unlocked.url ?? unlocked.text;
      }
      const decoded = decodeQrPayload(tagxySource);
      await onImportQrSession(decoded);
      setPasteInput('');
      setPastePassphrase('');
      setMessage(
        `Imported "${decoded.sessionName}" (${decoded.pins.length} pins) into your local vault.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decode shared payload.');
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[600] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Encrypted Backup and Offline QR Share"
    >
      <div className="w-full max-w-lg bg-[#1e293b] border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/80">
          <div>
            <h2 className="text-base font-bold text-slate-50">
              Backup &amp; Offline Share
            </h2>
            <p className="text-xs text-slate-400">
              Zero-knowledge .tagxy files &amp; LocQR encrypted QR codes
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800"
            aria-label="Close backup and share"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-3 gap-1 p-2 bg-slate-900/70 border-b border-slate-800">
          <button
            id="tab-share-qr"
            type="button"
            onClick={() => {
              setTab('qr');
              setError(null);
              setMessage(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === 'qr'
                ? 'bg-slate-800 text-sky-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <QrCode className="w-4 h-4" />
            QR / LocQR
          </button>
          <button
            id="tab-share-backup"
            type="button"
            onClick={() => {
              setTab('backup');
              setError(null);
              setMessage(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === 'backup'
                ? 'bg-slate-800 text-sky-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Download className="w-4 h-4" />
            Export .tagxy
          </button>
          <button
            id="tab-share-import"
            type="button"
            onClick={() => {
              setTab('import');
              setError(null);
              setMessage(null);
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === 'import'
                ? 'bg-slate-800 text-sky-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileUp className="w-4 h-4" />
            Import
          </button>
        </div>

        <div className="p-4 space-y-3.5 overflow-y-auto sheet-scroll">
          {/* TAB 1: QR / LocQR Share */}
          {tab === 'qr' && (
            <>
              {!encodedQr ? (
                <div className="py-10 text-center space-y-2">
                  <QrCode className="w-8 h-8 text-slate-600 mx-auto" />
                  <p className="text-sm font-semibold text-slate-300">
                    Add at least 1 pin to share via QR
                  </p>
                  <p className="text-xs text-slate-500">
                    Coordinates-only QR codes work completely offline phone-to-phone.
                  </p>
                </div>
              ) : (
                <>
                  {/* LocQR Encrypted vs Plain Offline QR Mode */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      id="btn-qr-mode-locqr"
                      type="button"
                      onClick={() => {
                        setQrMode('locqr');
                        setError(null);
                        setMessage(null);
                      }}
                      className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                        qrMode === 'locqr'
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                          : 'bg-slate-900/80 border-slate-800 text-slate-400'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      LocQR Encrypted
                    </button>
                    <button
                      id="btn-qr-mode-plain"
                      type="button"
                      onClick={() => {
                        setQrMode('plain');
                        setError(null);
                        setMessage(null);
                      }}
                      className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                        qrMode === 'plain'
                          ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                          : 'bg-slate-900/80 border-slate-800 text-slate-400'
                      }`}
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Plain Offline QR
                    </button>
                  </div>

                  {qrMode === 'locqr' && (
                    <form
                      onSubmit={handleGenerateLocQR}
                      className="p-3 rounded-2xl bg-slate-900/85 border border-slate-800 space-y-2.5"
                    >
                      <div className="flex items-start gap-2">
                        <ShieldCheck className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                        <p className="text-xs text-slate-300 leading-relaxed">
                          Locks your {encodedQr.includedCount} waypoint coordinates inside a wire-compatible{' '}
                          <strong className="text-slate-100">LocQR</strong> code (AES-256-GCM). Scanning opens LocQR to unlock, then hands straight back into TagXY.
                        </p>
                      </div>

                      <input
                        id="input-locqr-passphrase"
                        type="password"
                        value={locqrPassphrase}
                        onChange={(e) => setLocqrPassphrase(e.target.value)}
                        placeholder="Shared LocQR passphrase (min 4 chars)"
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 focus:outline-none text-xs text-slate-100"
                      />

                      <input
                        type="text"
                        value={locqrPublicLabel}
                        onChange={(e) => setLocqrPublicLabel(e.target.value)}
                        placeholder="Optional public label / hint (visible before unlock)"
                        maxLength={48}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-slate-600 focus:outline-none text-xs text-slate-200 placeholder:text-slate-500"
                      />

                      <button
                        id="btn-generate-locqr"
                        type="submit"
                        disabled={locqrBusy}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold"
                      >
                        {locqrBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Lock className="w-4 h-4" />
                        )}
                        {locqrBusy
                          ? 'Encrypting with LocQR (250k PBKDF2)…'
                          : locqrUrl
                            ? 'Regenerate Encrypted LocQR'
                            : 'Generate Encrypted LocQR'}
                      </button>
                    </form>
                  )}

                  {/* Rendered Offline QR Code */}
                  {qrSvg && (
                    <div className="flex flex-col items-center p-4 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-3">
                      <div
                        className="w-56 h-56 p-2 rounded-xl bg-white shadow-inner [&>svg]:w-full [&>svg]:h-full"
                        dangerouslySetInnerHTML={{ __html: qrSvg }}
                      />
                      <div className="text-center">
                        <p className="text-xs font-bold text-slate-100">
                          {activeSession?.name} · {encodedQr.includedCount}{' '}
                          {encodedQr.includedCount === 1 ? 'pin' : 'pins'}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {qrMode === 'locqr'
                            ? 'LOCQR1 · AES-256-GCM Encrypted Coordinates'
                            : 'TAGXY1 · Unencrypted Compact Coordinates'}
                          {encodedQr.truncated ? ' (first 20 pins)' : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 w-full">
                        <button
                          type="button"
                          onClick={handleCopyPayload}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200"
                        >
                          {copied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copied ? 'Copied!' : qrMode === 'locqr' ? 'Copy LocQR Link' : 'Copy Code'}
                        </button>

                        {qrMode === 'locqr' && locqrUrl && (
                          <a
                            href={locqrUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-amber-300"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Open in LocQR
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* TAB 2: Encrypted .tagxy File Export */}
          {tab === 'backup' && (
            <form onSubmit={handleExportTagXY} className="space-y-3">
              <div className="p-3.5 rounded-2xl bg-slate-900/85 border border-slate-800 space-y-1.5">
                <p className="text-xs font-bold text-slate-100">
                  Full Encrypted Session Backup (.tagxy)
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Exports <strong>{activeSession?.name ?? 'current session'}</strong> ({pins.length}{' '}
                  pins + compressed photo snapshots) as a zero-knowledge AES-256-GCM encrypted JSON file (<code className="text-sky-300">salt</code>, <code className="text-sky-300">iv</code>, <code className="text-sky-300">ciphertext</code>).
                </p>
              </div>

              <div>
                <label
                  htmlFor="input-export-passphrase"
                  className="block text-xs font-semibold text-slate-300 mb-1"
                >
                  Transfer / Backup Passphrase
                </label>
                <input
                  id="input-export-passphrase"
                  type="password"
                  value={exportPassphrase}
                  onChange={(e) => setExportPassphrase(e.target.value)}
                  placeholder="Enter passphrase to encrypt .tagxy file"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-sky-400 focus:outline-none text-sm text-slate-100"
                />
              </div>

              <button
                id="btn-export-tagxy"
                type="submit"
                disabled={exportBusy || !activeSession || !sessionKey}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-slate-950 text-xs font-bold"
              >
                {exportBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                {exportBusy ? 'Encrypting Session…' : 'Download Encrypted .tagxy'}
              </button>
            </form>
          )}

          {/* TAB 3: Import (.tagxy file OR LocQR / TagXY payload) */}
          {tab === 'import' && (
            <div className="space-y-4">
              {/* Import .tagxy file */}
              <form
                onSubmit={handleImportTagXYFile}
                className="p-3.5 rounded-2xl bg-slate-900/85 border border-slate-800 space-y-2.5"
              >
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Restore .tagxy File
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".tagxy,application/json"
                  onChange={handleFileChosen}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-dashed border-slate-700 text-xs font-semibold text-slate-200"
                >
                  {importFileName ? `Selected: ${importFileName}` : 'Choose .tagxy Backup File'}
                </button>
                <input
                  type="password"
                  value={importPassphrase}
                  onChange={(e) => setImportPassphrase(e.target.value)}
                  placeholder="Backup passphrase"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-sky-400 focus:outline-none text-xs text-slate-100"
                />
                <button
                  type="submit"
                  disabled={importBusy || !importFileText}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-45 text-slate-950 text-xs font-bold"
                >
                  <FileUp className="w-4 h-4" />
                  Decrypt &amp; Restore Session
                </button>
              </form>

              {/* Paste LocQR or TAGXY1 code */}
              <form
                onSubmit={handleImportPastedPayload}
                className="p-3.5 rounded-2xl bg-slate-900/85 border border-slate-800 space-y-2.5"
              >
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Import LocQR Link or TAGXY1 Code
                </p>
                <textarea
                  rows={3}
                  value={pasteInput}
                  onChange={(e) => setPasteInput(e.target.value)}
                  placeholder="Paste https://super-sam.github.io/LocQR/#LOCQR1:... or TAGXY1:..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-sky-400 focus:outline-none text-xs font-mono text-slate-100 placeholder:text-slate-500"
                />
                {pastedIsLocqr && (
                  <div className="space-y-1.5">
                    {pastedLocqrLabel && (
                      <p className="text-[11px] text-amber-300 flex items-center gap-1">
                        <KeyRound className="w-3 h-3" />
                        LocQR Label: {pastedLocqrLabel}
                      </p>
                    )}
                    <input
                      type="password"
                      value={pastePassphrase}
                      onChange={(e) => setPastePassphrase(e.target.value)}
                      placeholder="Enter LocQR passphrase to decrypt offline"
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-amber-500/50 focus:border-amber-400 focus:outline-none text-xs text-slate-100"
                    />
                  </div>
                )}
                <button
                  type="submit"
                  disabled={importBusy || !pasteInput.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-45 border border-slate-700 text-slate-100 text-xs font-bold"
                >
                  <Unlock className="w-3.5 h-3.5 text-sky-400" />
                  {pastedIsLocqr ? 'Unlock LocQR & Import Pins' : 'Import Coordinates'}
                </button>
              </form>
            </div>
          )}

          {error && (
            <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
              {error}
            </p>
          )}
          {message && (
            <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2">
              {message}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
