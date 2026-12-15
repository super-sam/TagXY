import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Lock, QrCode, ShieldCheck, X } from 'lucide-react';
import type {
  ActiveView,
  ExportPlaintextPayload,
  LockMode,
  PinCategory,
  VenueSession,
  Waypoint,
} from './types/tagxy';
import {
  createSession,
  deleteEncryptedPin,
  deleteSession,
  getLastActiveSessionId,
  getOrCreateQuickVaultKey,
  importExportPayloadAsSession,
  listSessions,
  loadSessionPins,
  rekeySession,
  requestPersistentStorage,
  saveEncryptedPin,
  setLastActiveSessionId,
  unlockSessionWithPassphrase,
  updateSessionMeta,
  type StorageStatus,
} from './lib/db';
import {
  getActiveTileTemplate,
  getCachedTileCount,
  getSavedCustomTileUrl,
  saveCustomTileUrl,
} from './lib/tiles';
import { decodeQrPayload, QR_PREFIX, type DecodedQrSession } from './lib/qr';
import { useGeolocation } from './hooks/useGeolocation';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { TopBar } from './components/TopBar';
import { QuickTagBar } from './components/QuickTagBar';
import { VenueMap } from './components/VenueMap';
import { CompassFinder } from './components/CompassFinder';
import { PinsListView } from './components/PinsListView';
import { QuickTagSheet } from './components/QuickTagSheet';
import { PinDetailSheet } from './components/PinDetailSheet';
import { SessionVaultModal } from './components/SessionVaultModal';
import { PassphrasePromptModal } from './components/PassphrasePromptModal';
import { OfflineMapModal } from './components/OfflineMapModal';
import { BackupShareModal } from './components/BackupShareModal';
import { VenueToolsSheet } from './components/VenueToolsSheet';

export function App() {
  const { fix: geoFix, status: geoStatus, locateNow, requestCurrentFix } =
    useGeolocation();
  const isOnline = useOnlineStatus();

  const [ready, setReady] = useState(false);
  const [sessions, setSessions] = useState<VenueSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [pins, setPins] = useState<Waypoint[]>([]);
  const [activeView, setActiveView] = useState<ActiveView>('map');
  const [darkTiles, setDarkTiles] = useState(true);
  const [customTileUrl, setCustomTileUrl] = useState<string | null>(() =>
    getSavedCustomTileUrl()
  );
  const [recenterNonce] = useState(0);

  // Selected / Adjusting pin
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [adjustingPinId, setAdjustingPinId] = useState<string | null>(null);
  const [radarTargetPinId, setRadarTargetPinId] = useState<string | null>(null);

  // Quick tag preset sheet
  const [quickTagCategory, setQuickTagCategory] = useState<PinCategory | null>(null);

  // Modals & sheets
  const [toolsSheetOpen, setToolsSheetOpen] = useState(false);
  const [sessionsModalOpen, setSessionsModalOpen] = useState(false);
  const [offlineMapOpen, setOfflineMapOpen] = useState(false);
  const [backupShareOpen, setBackupShareOpen] = useState(false);
  const [passphraseModal, setPassphraseModal] = useState<{
    mode: 'unlock' | 'set-passphrase' | 'remove-passphrase';
    session: VenueSession;
  } | null>(null);

  // Incoming shared venue from #TAGXY1:... URL fragment (e.g. unlocked via LocQR)
  const [incomingShare, setIncomingShare] = useState<DecodedQrSession | null>(null);

  // Map center fallback when GPS isn't locked yet
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [cachedTileCount, setCachedTileCount] = useState(0);
  const [storageStatus, setStorageStatus] = useState<StorageStatus>({
    supported: false,
    persisted: false,
  });
  const [toast, setToast] = useState<string | null>(null);

  // In-memory unlocked keys (never written to localStorage; quick-vault key lives non-extractable in IDB)
  const quickKeyRef = useRef<CryptoKey | null>(null);
  const unlockedKeysRef = useRef<Map<string, CryptoKey>>(new Map());
  const [unlockedKeyVersion, setUnlockedKeyVersion] = useState(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((current) => (current === msg ? null : current));
    }, 3200);
  }, []);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );

  const unlockedSessionIds = useMemo(() => {
    void unlockedKeyVersion;
    return new Set(unlockedKeysRef.current.keys());
  }, [unlockedKeyVersion]);

  const activeSessionKey = useMemo(() => {
    void unlockedKeyVersion;
    if (!activeSession) return null;
    if (activeSession.lockMode === 'quick') return quickKeyRef.current;
    return unlockedKeysRef.current.get(activeSession.id) ?? null;
  }, [activeSession, unlockedKeyVersion]);

  const isActiveSessionLocked = Boolean(
    activeSession &&
      activeSession.lockMode === 'passphrase' &&
      !activeSessionKey
  );

  // Bootstrap vault, persistent storage, sessions, cached tiles, and #TAGXY1 deep link
  useEffect(() => {
    let mounted = true;

    async function init() {
      const [persistStatus, tileCount, quickKey] = await Promise.all([
        requestPersistentStorage(),
        getCachedTileCount(),
        getOrCreateQuickVaultKey(),
      ]);

      if (!mounted) return;
      quickKeyRef.current = quickKey;
      setStorageStatus(persistStatus);
      setCachedTileCount(tileCount);

      let existingSessions = await listSessions();
      if (existingSessions.length === 0) {
        const { session } = await createSession('My Venue', { lockMode: 'quick' });
        existingSessions = [session];
      }

      if (!mounted) return;
      setSessions(existingSessions);

      const savedActiveId = await getLastActiveSessionId();
      const initial =
        existingSessions.find((s) => s.id === savedActiveId) ??
        existingSessions.find((s) => !s.archived) ??
        existingSessions[0];

      if (initial) {
        setActiveSessionId(initial.id);
        if (initial.lockMode === 'passphrase') {
          setPassphraseModal({ mode: 'unlock', session: initial });
        }
      }

      // Check for incoming #TAGXY1:... deep link (e.g., from LocQR unlock handoff)
      if (window.location.hash.includes(QR_PREFIX)) {
        try {
          const decoded = decodeQrPayload(window.location.hash);
          setIncomingShare(decoded);
          window.history.replaceState(
            null,
            '',
            window.location.pathname + window.location.search
          );
        } catch {
          // Ignore malformed hash
        }
      }

      setReady(true);
    }

    init();
    return () => {
      mounted = false;
    };
  }, []);

  // Load and decrypt pins whenever active session ID or its unlocked key changes
  const activeIdForLoad = activeSession?.id ?? null;
  useEffect(() => {
    let cancelled = false;

    if (!activeIdForLoad || !activeSessionKey) {
      setPins([]);
      setSelectedPinId(null);
      setAdjustingPinId(null);
      return;
    }

    loadSessionPins(activeIdForLoad, activeSessionKey)
      .then((loaded) => {
        if (!cancelled) {
          setPins(loaded);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPins([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeIdForLoad, activeSessionKey]);

  const refreshSessionsList = useCallback(async () => {
    const updated = await listSessions();
    setSessions(updated);
    return updated;
  }, []);

  const handleSelectSession = useCallback(
    async (sessionId: string) => {
      setActiveSessionId(sessionId);
      setSelectedPinId(null);
      setAdjustingPinId(null);
      setRadarTargetPinId(null);
      await setLastActiveSessionId(sessionId);

      const target = sessions.find((s) => s.id === sessionId);
      if (
        target &&
        target.lockMode === 'passphrase' &&
        !unlockedKeysRef.current.has(target.id)
      ) {
        setPassphraseModal({ mode: 'unlock', session: target });
      }
    },
    [sessions]
  );

  const handleCreateSession = useCallback(
    async (name: string, lockMode: LockMode, passphrase?: string) => {
      const { session, key } = await createSession(name, { lockMode, passphrase });
      if (lockMode === 'passphrase') {
        unlockedKeysRef.current.set(session.id, key);
        setUnlockedKeyVersion((v) => v + 1);
      }
      await refreshSessionsList();
      setActiveSessionId(session.id);
      await setLastActiveSessionId(session.id);
      setSelectedPinId(null);
      setAdjustingPinId(null);
      setActiveView('map');
      showToast(`Created session "${session.name}"`);
    },
    [refreshSessionsList, showToast]
  );

  const handleToggleArchive = useCallback(
    async (sessionId: string, archived: boolean) => {
      await updateSessionMeta(sessionId, { archived });
      await refreshSessionsList();
      showToast(archived ? 'Session archived' : 'Session restored');
    },
    [refreshSessionsList, showToast]
  );

  const handleDeleteSession = useCallback(
    async (sessionId: string) => {
      await deleteSession(sessionId);
      unlockedKeysRef.current.delete(sessionId);
      setUnlockedKeyVersion((v) => v + 1);
      let remaining = await refreshSessionsList();
      if (remaining.length === 0) {
        const { session } = await createSession('My Venue', { lockMode: 'quick' });
        remaining = await refreshSessionsList();
        setActiveSessionId(session.id);
        await setLastActiveSessionId(session.id);
      } else if (activeSessionId === sessionId) {
        const next = remaining.find((s) => !s.archived) ?? remaining[0];
        setActiveSessionId(next.id);
        await setLastActiveSessionId(next.id);
      }
      showToast('Session deleted');
    },
    [activeSessionId, refreshSessionsList, showToast]
  );

  const handleLockSessionNow = useCallback(
    (sessionId: string) => {
      unlockedKeysRef.current.delete(sessionId);
      setUnlockedKeyVersion((v) => v + 1);
      if (activeSessionId === sessionId) {
        setPins([]);
        setSelectedPinId(null);
      }
      showToast('Session locked — decryption key cleared from memory');
    },
    [activeSessionId, showToast]
  );

  const handleRequestRekey = useCallback(
    (session: VenueSession, targetMode: LockMode) => {
      setSessionsModalOpen(false);
      setPassphraseModal({
        mode: targetMode === 'passphrase' ? 'set-passphrase' : 'remove-passphrase',
        session,
      });
    },
    []
  );

  const handlePassphraseSubmit = useCallback(
    async (passphrase: string) => {
      if (!passphraseModal) return;
      const { mode, session } = passphraseModal;

      if (mode === 'unlock') {
        const key = await unlockSessionWithPassphrase(session, passphrase);
        unlockedKeysRef.current.set(session.id, key);
        setUnlockedKeyVersion((v) => v + 1);
        showToast(`Unlocked "${session.name}"`);
        return;
      }

      const currentKey =
        session.lockMode === 'quick'
          ? quickKeyRef.current
          : unlockedKeysRef.current.get(session.id) ?? null;
      if (!currentKey) {
        throw new Error('Unlock the session first before changing encryption mode.');
      }

      if (mode === 'set-passphrase') {
        const result = await rekeySession(
          session.id,
          currentKey,
          'passphrase',
          passphrase
        );
        unlockedKeysRef.current.set(session.id, result.key);
        setUnlockedKeyVersion((v) => v + 1);
        await refreshSessionsList();
        showToast(`Passphrase lock enabled for "${session.name}"`);
      } else if (mode === 'remove-passphrase') {
        await rekeySession(session.id, currentKey, 'quick');
        unlockedKeysRef.current.delete(session.id);
        setUnlockedKeyVersion((v) => v + 1);
        await refreshSessionsList();
        showToast(`Switched "${session.name}" back to Quick Vault`);
      }
    },
    [passphraseModal, refreshSessionsList, showToast]
  );

  const handleSaveNewPin = useCallback(
    async (data: {
      category: PinCategory;
      label: string;
      note?: string;
      lat: number;
      lng: number;
      accuracyMeters: number;
      manuallyAdjusted: boolean;
      photoBlob?: Blob;
    }) => {
      if (!activeSession || !activeSessionKey) {
        throw new Error('Unlock or select a session first.');
      }
      const now = Date.now();
      const pin: Waypoint = {
        id: crypto.randomUUID(),
        sessionId: activeSession.id,
        category: data.category,
        label: data.label,
        note: data.note,
        lat: data.lat,
        lng: data.lng,
        accuracyMeters: data.accuracyMeters,
        manuallyAdjusted: data.manuallyAdjusted,
        hasPhoto: Boolean(data.photoBlob),
        photoMimeType: data.photoBlob?.type,
        createdAt: now,
        updatedAt: now,
      };
      await saveEncryptedPin(pin, activeSessionKey, data.photoBlob);
      setPins((prev) => [pin, ...prev]);
      setSelectedPinId(pin.id);
      setRadarTargetPinId(pin.id);
      await refreshSessionsList();
      showToast(`Saved "${pin.label}" (encrypted)`);
    },
    [activeSession, activeSessionKey, refreshSessionsList, showToast]
  );

  const handlePinDragged = useCallback(
    async (pinId: string, lat: number, lng: number) => {
      if (!activeSessionKey) return;
      const existing = pins.find((p) => p.id === pinId);
      if (!existing) return;
      const updated: Waypoint = {
        ...existing,
        lat,
        lng,
        manuallyAdjusted: true,
        updatedAt: Date.now(),
      };
      await saveEncryptedPin(updated, activeSessionKey);
      setPins((prev) => prev.map((p) => (p.id === pinId ? updated : p)));
      showToast(`Adjusted position for "${updated.label}"`);
    },
    [activeSessionKey, pins, showToast]
  );

  const handleUpdatePin = useCallback(
    async (pinId: string, label: string, note?: string) => {
      if (!activeSessionKey) return;
      const existing = pins.find((p) => p.id === pinId);
      if (!existing) return;
      const updated: Waypoint = {
        ...existing,
        label,
        note,
        updatedAt: Date.now(),
      };
      await saveEncryptedPin(updated, activeSessionKey);
      setPins((prev) => prev.map((p) => (p.id === pinId ? updated : p)));
      showToast('Waypoint updated');
    },
    [activeSessionKey, pins, showToast]
  );

  const handleDeletePin = useCallback(
    async (pinId: string) => {
      if (!activeSession) return;
      await deleteEncryptedPin(activeSession.id, pinId);
      setPins((prev) => prev.filter((p) => p.id !== pinId));
      if (selectedPinId === pinId) setSelectedPinId(null);
      if (radarTargetPinId === pinId) setRadarTargetPinId(null);
      await refreshSessionsList();
      showToast('Waypoint deleted');
    },
    [activeSession, radarTargetPinId, refreshSessionsList, selectedPinId, showToast]
  );

  const handleImportExportPayload = useCallback(
    async (payload: ExportPlaintextPayload) => {
      const { session } = await importExportPayloadAsSession(payload);
      await refreshSessionsList();
      setActiveSessionId(session.id);
      await setLastActiveSessionId(session.id);
      setSelectedPinId(null);
      showToast(`Imported "${session.name}" (${payload.pins.length} pins)`);
    },
    [refreshSessionsList, showToast]
  );

  const handleImportQrSession = useCallback(
    async (decoded: DecodedQrSession) => {
      const { session, key } = await createSession(decoded.sessionName, {
        lockMode: 'quick',
      });
      const now = Date.now();
      for (const item of decoded.pins) {
        const pin: Waypoint = {
          id: crypto.randomUUID(),
          sessionId: session.id,
          category: item.category,
          label: item.label,
          lat: item.lat,
          lng: item.lng,
          accuracyMeters: 15,
          manuallyAdjusted: false,
          hasPhoto: false,
          createdAt: now,
          updatedAt: now,
        };
        await saveEncryptedPin(pin, key);
      }
      await refreshSessionsList();
      setActiveSessionId(session.id);
      await setLastActiveSessionId(session.id);
      setSelectedPinId(null);
      setActiveView('map');
      showToast(`Imported "${session.name}" (${decoded.pins.length} pins)`);
    },
    [refreshSessionsList, showToast]
  );

  const handleFindTag = useCallback((pinId: string) => {
    setRadarTargetPinId(pinId);
    setSelectedPinId(pinId);
    setAdjustingPinId(null);
    setActiveView('radar');
  }, []);

  const handleFocusOnMap = useCallback((pinId: string) => {
    setSelectedPinId(pinId);
    setActiveView('map');
  }, []);

  const handleMapCenterChange = useCallback((lat: number, lng: number) => {
    setMapCenter({ lat, lng });
  }, []);

  const selectedPin = useMemo(
    () => pins.find((p) => p.id === selectedPinId) ?? null,
    [pins, selectedPinId]
  );

  const effectiveMapTarget = useMemo(() => {
    if (geoFix) return { lat: geoFix.lat, lng: geoFix.lng };
    if (mapCenter) return mapCenter;
    if (pins.length > 0) return { lat: pins[0].lat, lng: pins[0].lng };
    return null;
  }, [geoFix, mapCenter, pins]);

  if (!ready) {
    return (
      <div className="h-dvh w-full bg-[#0f172a] flex flex-col items-center justify-center gap-3 text-slate-300">
        <ShieldCheck className="w-9 h-9 text-sky-400 animate-pulse" />
        <p className="text-sm font-semibold tracking-tight">
          Initializing TagXY Encrypted Vault…
        </p>
      </div>
    );
  }

  return (
    <div className="h-dvh w-full flex flex-col bg-[#0f172a] text-slate-50 overflow-hidden">
      <TopBar
        activeSession={activeSession}
        isSessionLocked={isActiveSessionLocked}
        geoFix={geoFix}
        geoStatus={geoStatus}
        isOnline={isOnline}
        cachedTileCount={cachedTileCount}
        floating={activeView === 'map' && !isActiveSessionLocked}
        onOpenSessions={() => setSessionsModalOpen(true)}
        onOpenTools={() => setToolsSheetOpen(true)}
      />

      {/* Incoming LocQR / TagXY Deep-Link Banner */}
      {incomingShare && (
        <div className="relative z-[490] px-3 py-2.5 bg-sky-500/15 border-b border-sky-500/35">
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <QrCode className="w-4 h-4 text-sky-400 shrink-0" />
              <p className="text-xs text-slate-100 truncate">
                Shared venue ready: <strong>{incomingShare.sessionName}</strong> (
                {incomingShare.pins.length} pins)
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  const data = incomingShare;
                  setIncomingShare(null);
                  await handleImportQrSession(data);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold"
              >
                <Check className="w-3.5 h-3.5" />
                Import
              </button>
              <button
                type="button"
                onClick={() => setIncomingShare(null)}
                className="p-1 rounded-lg text-slate-300 hover:bg-slate-800"
                aria-label="Dismiss shared venue"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="relative isolate z-0 flex-1 min-h-0 overflow-hidden">
        {isActiveSessionLocked && activeSession ? (
          <div className="w-full h-full flex flex-col items-center justify-center px-6 text-center bg-[#0f172a]">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mb-4">
              <Lock className="w-8 h-8 text-amber-400" />
            </div>
            <h1 className="text-lg font-bold text-slate-50">{activeSession.name}</h1>
            <p className="text-xs text-slate-400 mt-1 max-w-xs">
              This venue session is protected with PBKDF2-SHA256 (250k rounds) + AES-256-GCM. Unlock it to view or add waypoints.
            </p>
            <button
              id="btn-unlock-active-session"
              type="button"
              onClick={() =>
                setPassphraseModal({ mode: 'unlock', session: activeSession })
              }
              className="mt-5 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold transition-colors"
            >
              Unlock Session
            </button>
          </div>
        ) : (
          <>
            {/* Keep VenueMap mounted when switching views so Leaflet preserves camera state */}
            <div
              className={`w-full h-full ${activeView === 'map' ? 'block' : 'hidden'}`}
            >
              <VenueMap
                pins={pins}
                selectedPinId={selectedPinId}
                adjustingPinId={adjustingPinId}
                userFix={geoFix}
                geoStatus={geoStatus}
                darkTiles={darkTiles}
                tileUrlTemplate={getActiveTileTemplate(customTileUrl)}
                recenterNonce={recenterNonce}
                onLocateMe={locateNow}
                onNotify={showToast}
                onSelectPin={(id) => setSelectedPinId(id)}
                onPinDragged={handlePinDragged}
                onStopAdjusting={() => setAdjustingPinId(null)}
                onMapCenterChange={handleMapCenterChange}
              />

              <PinDetailSheet
                pin={selectedPin}
                userFix={geoFix}
                sessionKey={activeSessionKey}
                isAdjusting={adjustingPinId !== null}
                onClose={() => setSelectedPinId(null)}
                onFindTag={handleFindTag}
                onStartAdjust={(id) => setAdjustingPinId(id)}
                onUpdatePin={handleUpdatePin}
                onDeletePin={handleDeletePin}
              />
            </div>

            {activeView === 'pins' && (
              <PinsListView
                pins={pins}
                userFix={geoFix}
                onFocusOnMap={handleFocusOnMap}
                onFindTag={handleFindTag}
              />
            )}

            {activeView === 'radar' && (
              <CompassFinder
                pins={pins}
                targetPinId={radarTargetPinId ?? selectedPinId}
                userFix={geoFix}
                sessionKey={activeSessionKey}
                onSelectTarget={(id) => {
                  setRadarTargetPinId(id);
                  setSelectedPinId(id);
                }}
              />
            )}
          </>
        )}

        {/* Transient Toast */}
        {toast && (
          <div
            role="status"
            className="pointer-events-none fixed top-16 left-1/2 -translate-x-1/2 z-[520] px-4 py-2 rounded-full bg-slate-900/95 border border-slate-700 text-xs font-semibold text-slate-100 shadow-xl backdrop-blur-md max-w-[90vw] truncate"
          >
            {toast}
          </div>
        )}
      </main>

      {/* Bottom Quick Tag & View Dock */}
      <QuickTagBar
        activeView={activeView}
        pinCount={pins.length}
        disabled={isActiveSessionLocked}
        onChangeView={setActiveView}
        onQuickTag={(cat) => setQuickTagCategory(cat)}
      />

      {/* Modals & Sheets */}
      <VenueToolsSheet
        open={toolsSheetOpen}
        darkTiles={darkTiles}
        cachedTileCount={cachedTileCount}
        geoFix={geoFix}
        geoStatus={geoStatus}
        onClose={() => setToolsSheetOpen(false)}
        onOpenOfflineMap={() => setOfflineMapOpen(true)}
        onOpenBackupShare={() => setBackupShareOpen(true)}
        onOpenSessions={() => setSessionsModalOpen(true)}
        onToggleMapTheme={() => setDarkTiles((v) => !v)}
      />

      <QuickTagSheet
        category={quickTagCategory}
        initialFix={geoFix}
        fallbackCenter={effectiveMapTarget}
        onRefreshFix={requestCurrentFix}
        onSave={handleSaveNewPin}
        onClose={() => setQuickTagCategory(null)}
      />

      <SessionVaultModal
        open={sessionsModalOpen}
        sessions={sessions}
        activeSessionId={activeSessionId}
        unlockedSessionIds={unlockedSessionIds}
        storageStatus={storageStatus}
        cachedTileCount={cachedTileCount}
        onClose={() => setSessionsModalOpen(false)}
        onSelectSession={handleSelectSession}
        onCreateSession={handleCreateSession}
        onToggleArchive={handleToggleArchive}
        onDeleteSession={handleDeleteSession}
        onLockSessionNow={handleLockSessionNow}
        onRequestRekey={handleRequestRekey}
      />

      <PassphrasePromptModal
        mode={passphraseModal?.mode ?? null}
        session={passphraseModal?.session ?? null}
        onSubmit={handlePassphraseSubmit}
        onClose={() => setPassphraseModal(null)}
      />

      <OfflineMapModal
        open={offlineMapOpen}
        center={effectiveMapTarget}
        isOnline={isOnline}
        customTileUrl={customTileUrl}
        onSaveCustomTileUrl={(url) => {
          saveCustomTileUrl(url);
          setCustomTileUrl(url);
          showToast(
            url
              ? 'Custom tile provider saved'
              : 'Switched back to OpenStreetMap'
          );
        }}
        onClose={() => setOfflineMapOpen(false)}
        onCacheCountChange={setCachedTileCount}
      />

      <BackupShareModal
        open={backupShareOpen}
        activeSession={activeSession}
        pins={pins}
        sessionKey={activeSessionKey}
        onClose={() => setBackupShareOpen(false)}
        onImportExportPayload={handleImportExportPayload}
        onImportQrSession={handleImportQrSession}
      />
    </div>
  );
}

export default App;
