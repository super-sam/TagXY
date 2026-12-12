import { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Database,
  KeyRound,
  Lock,
  LockOpen,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { LockMode, VenueSession } from '../types/tagxy';
import type { StorageStatus } from '../lib/db';
import { formatBytes } from '../lib/photo';

interface SessionVaultModalProps {
  open: boolean;
  sessions: VenueSession[];
  activeSessionId: string | null;
  unlockedSessionIds: Set<string>;
  storageStatus: StorageStatus;
  cachedTileCount: number;
  onClose: () => void;
  onSelectSession: (sessionId: string) => void;
  onCreateSession: (name: string, lockMode: LockMode, passphrase?: string) => Promise<void>;
  onToggleArchive: (sessionId: string, archived: boolean) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onLockSessionNow: (sessionId: string) => void;
  onRequestRekey: (session: VenueSession, targetMode: LockMode) => void;
}

export function SessionVaultModal({
  open,
  sessions,
  activeSessionId,
  unlockedSessionIds,
  storageStatus,
  cachedTileCount,
  onClose,
  onSelectSession,
  onCreateSession,
  onToggleArchive,
  onDeleteSession,
  onLockSessionNow,
  onRequestRekey,
}: SessionVaultModalProps) {
  const [newName, setNewName] = useState('');
  const [newLockMode, setNewLockMode] = useState<LockMode>('quick');
  const [newPassphrase, setNewPassphrase] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const activeList = sessions.filter((s) => !s.archived);
  const archivedList = sessions.filter((s) => s.archived);
  const visibleSessions = showArchived ? archivedList : activeList;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('Enter a venue or event name.');
      return;
    }
    if (newLockMode === 'passphrase' && newPassphrase.trim().length < 4) {
      setError('Passphrase must be at least 4 characters.');
      return;
    }

    setCreating(true);
    setError(null);
    try {
      await onCreateSession(
        trimmed,
        newLockMode,
        newLockMode === 'passphrase' ? newPassphrase.trim() : undefined
      );
      setNewName('');
      setNewPassphrase('');
      setNewLockMode('quick');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create session.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[600] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Venue Sessions and Encrypted Vault"
    >
      <div className="w-full max-w-lg bg-[#1e293b] border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700/80">
          <div>
            <h2 className="text-base font-bold text-slate-50">
              Venue Sessions &amp; Vault
            </h2>
            <p className="text-xs text-slate-400">
              AES-256-GCM encrypted in local IndexedDB · Zero servers
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800"
            aria-label="Close venue sessions"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto sheet-scroll">
          {/* Create New Venue Session */}
          <form
            onSubmit={handleCreate}
            className="p-3.5 rounded-2xl bg-slate-900/90 border border-slate-800 space-y-2.5"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
              New Venue Session
            </p>
            <input
              id="input-new-session-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder='e.g. "Tech Expo 2026" or "Auto Show"'
              maxLength={50}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-sky-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
            />

            {/* Encryption Mode Toggle */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setNewLockMode('quick')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                  newLockMode === 'quick'
                    ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                    : 'bg-slate-950/70 border-slate-800 text-slate-400'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Quick Vault
              </button>
              <button
                type="button"
                onClick={() => setNewLockMode('passphrase')}
                className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                  newLockMode === 'passphrase'
                    ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                    : 'bg-slate-950/70 border-slate-800 text-slate-400'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                Passphrase Lock
              </button>
            </div>

            {newLockMode === 'passphrase' && (
              <input
                id="input-new-session-passphrase"
                type="password"
                value={newPassphrase}
                onChange={(e) => setNewPassphrase(e.target.value)}
                placeholder="Passphrase (PBKDF2 · 250k rounds)"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-amber-500/40 focus:border-amber-400 focus:outline-none text-sm text-slate-100 placeholder:text-slate-500"
              />
            )}

            {error && <p className="text-xs text-rose-400">{error}</p>}

            <button
              id="btn-create-session"
              type="submit"
              disabled={creating}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-bold transition-colors"
            >
              <Plus className="w-4 h-4" />
              {creating ? 'Deriving Key & Creating…' : 'Create Session'}
            </button>
          </form>

          {/* Active vs Archived Switcher */}
          <div className="flex items-center justify-between">
            <div className="inline-flex p-0.5 rounded-xl bg-slate-900 border border-slate-800">
              <button
                type="button"
                onClick={() => setShowArchived(false)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                  !showArchived
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400'
                }`}
              >
                Active ({activeList.length})
              </button>
              <button
                type="button"
                onClick={() => setShowArchived(true)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                  showArchived
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400'
                }`}
              >
                Archived ({archivedList.length})
              </button>
            </div>
          </div>

          {/* Sessions List */}
          <div className="space-y-2">
            {visibleSessions.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                {showArchived
                  ? 'No archived venue sessions.'
                  : 'Create your first venue session above.'}
              </p>
            ) : (
              visibleSessions.map((session) => {
                const isActive = session.id === activeSessionId;
                const isPassphrase = session.lockMode === 'passphrase';
                const isUnlocked = !isPassphrase || unlockedSessionIds.has(session.id);

                return (
                  <div
                    key={session.id}
                    className={`p-3 rounded-2xl border transition-colors ${
                      isActive
                        ? 'bg-slate-800/95 border-sky-500/60'
                        : 'bg-slate-900/70 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSession(session.id);
                          onClose();
                        }}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                      >
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isPassphrase
                              ? isUnlocked
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-amber-500/15 text-amber-400'
                              : 'bg-sky-500/15 text-sky-400'
                          }`}
                        >
                          {isPassphrase ? (
                            isUnlocked ? (
                              <LockOpen className="w-4 h-4" />
                            ) : (
                              <Lock className="w-4 h-4" />
                            )
                          ) : (
                            <ShieldCheck className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-100 truncate">
                            {session.name}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {session.pinCount} {session.pinCount === 1 ? 'pin' : 'pins'} ·{' '}
                            {isPassphrase
                              ? isUnlocked
                                ? 'Passphrase Unlocked'
                                : 'Passphrase Locked'
                              : 'Quick Vault'}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {isPassphrase && isUnlocked && (
                          <button
                            type="button"
                            onClick={() => onLockSessionNow(session.id)}
                            className="p-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300"
                            title="Lock session immediately"
                          >
                            <Lock className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isUnlocked && (
                          <button
                            type="button"
                            onClick={() =>
                              onRequestRekey(
                                session,
                                isPassphrase ? 'quick' : 'passphrase'
                              )
                            }
                            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                            title={
                              isPassphrase
                                ? 'Switch to Quick Vault (remove passphrase)'
                                : 'Upgrade to Passphrase Lock'
                            }
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onToggleArchive(session.id, !session.archived)
                          }
                          className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                          title={session.archived ? 'Unarchive session' : 'Archive session'}
                        >
                          {session.archived ? (
                            <ArchiveRestore className="w-3.5 h-3.5" />
                          ) : (
                            <Archive className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteSession(session.id)}
                          className="p-2 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                          title="Delete session and all its pins"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Storage Persistence Health */}
          <div className="p-3 rounded-2xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-300">
              <Database className="w-4 h-4 text-sky-400 shrink-0" />
              <div>
                <p className="font-semibold text-slate-200">
                  Persistent Storage:{' '}
                  <span
                    className={
                      storageStatus.persisted ? 'text-emerald-400' : 'text-amber-300'
                    }
                  >
                    {storageStatus.persisted ? 'Protected' : 'Best-Effort'}
                  </span>
                </p>
                <p className="text-[11px] text-slate-400">
                  {cachedTileCount} cached map tiles
                  {storageStatus.usageBytes !== undefined &&
                    ` · ${formatBytes(storageStatus.usageBytes)} used`}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
