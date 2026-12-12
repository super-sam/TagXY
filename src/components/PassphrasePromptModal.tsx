import { useState } from 'react';
import { KeyRound, Loader2, Lock, X } from 'lucide-react';
import type { VenueSession } from '../types/tagxy';

interface PassphrasePromptModalProps {
  mode: 'unlock' | 'set-passphrase' | 'remove-passphrase' | null;
  session: VenueSession | null;
  onSubmit: (passphrase: string) => Promise<void>;
  onClose: () => void;
}

export function PassphrasePromptModal({
  mode,
  session,
  onSubmit,
  onClose,
}: PassphrasePromptModalProps) {
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!mode || !session) return null;

  const isSetting = mode === 'set-passphrase';
  const isRemoving = mode === 'remove-passphrase';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isRemoving) {
      if (passphrase.trim().length < 4) {
        setError('Passphrase must be at least 4 characters.');
        return;
      }
      if (isSetting && passphrase !== confirmPassphrase) {
        setError('Passphrases do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      await onSubmit(passphrase.trim());
      setPassphrase('');
      setConfirmPassphrase('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[600] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Vault passphrase prompt"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm bg-[#1e293b] border border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/80">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
              {isSetting ? <KeyRound className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-50">
                {isSetting
                  ? 'Enable Passphrase Lock'
                  : isRemoving
                    ? 'Switch to Quick Vault'
                    : 'Unlock Venue Session'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate max-w-[200px]">
                {session.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {isRemoving ? (
            <p className="text-xs text-slate-300 leading-relaxed">
              Re-encrypt all waypoints and photos in <strong>{session.name}</strong> with the device&apos;s non-extractable Quick Vault key? You won&apos;t need to enter a passphrase on wake.
            </p>
          ) : (
            <>
              <p className="text-xs text-slate-400 leading-relaxed">
                {isSetting
                  ? 'All pins and photos in this session will be re-encrypted with PBKDF2-SHA256 (250,000 iterations) + AES-256-GCM.'
                  : 'Enter your passphrase to derive the AES-256-GCM key locally and decrypt this session.'}
              </p>
              <input
                id="input-vault-passphrase"
                type="password"
                autoFocus
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Enter passphrase"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-400 focus:outline-none text-sm text-slate-100"
              />
              {isSetting && (
                <input
                  type="password"
                  value={confirmPassphrase}
                  onChange={(e) => setConfirmPassphrase(e.target.value)}
                  placeholder="Confirm passphrase"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-400 focus:outline-none text-sm text-slate-100"
                />
              )}
            </>
          )}

          {error && (
            <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
            >
              Cancel
            </button>
            <button
              id="btn-submit-passphrase"
              type="submit"
              disabled={busy}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              {busy
                ? 'Deriving 250k PBKDF2…'
                : isSetting
                  ? 'Encrypt Session'
                  : isRemoving
                    ? 'Switch to Quick Vault'
                    : 'Unlock Vault'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
