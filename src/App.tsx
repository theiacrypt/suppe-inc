import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Save, Sparkles, X } from 'lucide-react';
import { TREES_BY_TAB } from './data';
import { checkNodePurchase } from './engine/gearEngine';
import { buildFacilityAtCell, buildFacilityInRegion } from './engine/expansion';
import {
  advanceDay,
  claimRegionMilestone,
  createNewGameState,
  purchaseNode,
  resolveActiveEvent,
  selectHqAtCell,
  selectHqRegion,
  setRegionPrice,
} from './engine/simulation';
import { soundEngine } from './engine/sound';
import {
  deleteSave,
  getSaveSlots,
  loadGame,
  loadPersistentMeta,
  resetAllStorage,
  saveGame,
  savePersistentMeta,
} from './engine/storage';
import { exportTelemetryJson, formatTelemetryMarkdown } from './engine/telemetryLogger';
import type {
  DifficultyId,
  GameSettings,
  GameState,
  PersistentMeta,
  SaveSlotMeta,
  TabId,
  ViewTab,
} from './types/game';
import { AnalyticsPanel } from './components/AnalyticsPanel';
import { CodexModal } from './components/CodexModal';
import { EndScreenModal } from './components/EndScreenModal';
import { EventModal } from './components/EventModal';
import { HexSkillTree } from './components/HexSkillTree';
import { HudBar } from './components/HudBar';
import { MainMenu } from './components/MainMenu';
import { NewsTicker } from './components/NewsTicker';
import { TelemetryDrawer } from './components/TelemetryDrawer';
import { WorldMap } from './components/WorldMap';

const MANUAL_SAVE_SLOTS = [
  { slot: 'slot_1', label: 'Spielstand 1' },
  { slot: 'slot_2', label: 'Spielstand 2' },
  { slot: 'slot_3', label: 'Spielstand 3' },
] as const;

const ANIM_SPEED_MULT: Record<GameSettings['animSpeed'], number> = {
  slow: 1.35,
  normal: 1.0,
  fast: 0.72,
};

const BASE_TICK_MS: Record<1 | 2 | 4, number> = {
  1: 1100,
  2: 550,
  4: 240,
};

export function App() {
  const [meta, setMeta] = useState<PersistentMeta>(() => loadPersistentMeta());
  const [saveSlots, setSaveSlots] = useState<SaveSlotMeta[]>(() => getSaveSlots());
  const [gameState, setGameState] = useState<GameState | null>(null);

  const [activeTab, setActiveTab] = useState<ViewTab>('map');
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);

  const [codexOpen, setCodexOpen] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [logCopied, setLogCopied] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'warn' } | null>(null);
  const [dismissedBannerId, setDismissedBannerId] = useState<string | null>(null);

  const lastSavedDayRef = useRef<number>(-1);
  const lastPhaseRef = useRef<GameState['phase'] | null>(null);
  const lastEventIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, kind: 'ok' | 'warn' = 'ok') => {
    setToast({ text, kind });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2800);
  }, []);

  // Sync audio engine with persistent settings
  useEffect(() => {
    soundEngine.setVolume(meta.settings.volume);
    soundEngine.setMuted(meta.settings.muted);
  }, [meta.settings.volume, meta.settings.muted]);

  // Global browser zoom blockers so UI stays locked razor-sharp at 100%
  useEffect(() => {
    const onWindowWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };
    const preventGesture = (e: Event) => {
      e.preventDefault();
    };
    const onZoomKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) {
        if (
          e.key === '+' ||
          e.key === '-' ||
          e.key === '=' ||
          e.key === '_' ||
          e.key === '0' ||
          e.code === 'NumpadAdd' ||
          e.code === 'NumpadSubtract' ||
          e.code === 'Numpad0'
        ) {
          e.preventDefault();
        }
      }
    };

    window.addEventListener('wheel', onWindowWheel, { passive: false });
    window.addEventListener('keydown', onZoomKeyDown);
    document.addEventListener('gesturestart', preventGesture);
    document.addEventListener('gesturechange', preventGesture);
    document.addEventListener('gestureend', preventGesture);

    return () => {
      window.removeEventListener('wheel', onWindowWheel);
      window.removeEventListener('keydown', onZoomKeyDown);
      document.removeEventListener('gesturestart', preventGesture);
      document.removeEventListener('gesturechange', preventGesture);
      document.removeEventListener('gestureend', preventGesture);
    };
  }, []);

  // Helper to update meta and persist
  const updateMeta = useCallback((updater: (prev: PersistentMeta) => PersistentMeta) => {
    setMeta((prev) => {
      const next = updater(prev);
      savePersistentMeta(next);
      return next;
    });
  }, []);

  const refreshSlots = useCallback(() => {
    setSaveSlots(getSaveSlots());
  }, []);

  // Sync discovered synergies, achievements & win counters into PersistentMeta
  useEffect(() => {
    if (!gameState) return;
    const prevPhase = lastPhaseRef.current;
    lastPhaseRef.current = gameState.phase;

    // Trigger end screen sounds + autosave
    if (prevPhase === 'playing' && gameState.phase === 'victory') {
      soundEngine.playVictory();
      saveGame('autosave', gameState);
      refreshSlots();
    } else if (prevPhase === 'playing' && gameState.phase === 'defeat') {
      soundEngine.playDefeat();
      saveGame('autosave', gameState);
      refreshSlots();
    }

    // Trigger warning chime when a new event appears
    const evId = gameState.activeEvent?.id ?? null;
    if (evId && evId !== lastEventIdRef.current) {
      soundEngine.playWarning();
    }
    lastEventIdRef.current = evId;

    // Autosave every 15 days
    if (
      gameState.phase === 'playing' &&
      gameState.day > 0 &&
      gameState.day % 15 === 0 &&
      gameState.day !== lastSavedDayRef.current
    ) {
      lastSavedDayRef.current = gameState.day;
      saveGame('autosave', gameState);
      refreshSlots();
    }

    // Sync meta discoveries
    const newSyns = gameState.activeSynergies.filter(
      (id) => !meta.discoveredSynergies.includes(id)
    );
    const newAchs = gameState.unlockedAchievements.filter(
      (id) => !meta.unlockedAchievements.includes(id)
    );
    const wonNow = prevPhase === 'playing' && gameState.phase === 'victory';

    if (newSyns.length > 0 || newAchs.length > 0 || wonNow) {
      updateMeta((prev) => ({
        ...prev,
        discoveredSynergies: Array.from(
          new Set([...prev.discoveredSynergies, ...gameState.activeSynergies])
        ),
        unlockedAchievements: Array.from(
          new Set([...prev.unlockedAchievements, ...gameState.unlockedAchievements])
        ),
        wins: wonNow ? prev.wins + 1 : prev.wins,
      }));
    }
  }, [gameState, meta.discoveredSynergies, meta.unlockedAchievements, updateMeta, refreshSlots]);

  // Main simulation tick loop
  const speed = gameState?.speed ?? 0;
  const phase = gameState?.phase ?? 'menu';
  const hasActiveEvent = Boolean(gameState?.activeEvent);

  useEffect(() => {
    if (phase !== 'playing' || speed === 0 || hasActiveEvent || codexOpen || saveModalOpen) {
      return;
    }

    const baseMs = BASE_TICK_MS[speed as 1 | 2 | 4] ?? 1100;
    const intervalMs = Math.max(120, Math.round(baseMs * ANIM_SPEED_MULT[meta.settings.animSpeed]));

    const id = window.setInterval(() => {
      setGameState((prev) => {
        if (!prev || prev.phase !== 'playing' || prev.speed === 0 || prev.activeEvent) {
          return prev;
        }
        return advanceDay(prev);
      });
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [phase, speed, hasActiveEvent, codexOpen, saveModalOpen, meta.settings.animSpeed]);

  // Spacebar pause / resume toggle & F9 TelemetryDrawer shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault();
        soundEngine.playClick();
        setTelemetryOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape' && telemetryOpen) {
        e.preventDefault();
        setTelemetryOpen(false);
        return;
      }
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'BUTTON')
      ) {
        return;
      }
      if (!gameState || gameState.phase !== 'playing' || gameState.activeEvent) return;
      e.preventDefault();
      soundEngine.playClick();
      setGameState((prev) => {
        if (!prev || prev.phase !== 'playing') return prev;
        return { ...prev, speed: prev.speed === 0 ? 1 : 0 };
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, telemetryOpen]);

  // Compute buyable counts per tree tab for HudBar badges
  const buyableCounts = useMemo<Record<TabId, number>>(() => {
    if (!gameState) return { rezept: 0, infrastruktur: 0, specials: 0 };
    return {
      rezept: TREES_BY_TAB.rezept.nodes.filter((n) => checkNodePurchase(gameState, n.id).canBuy)
        .length,
      infrastruktur: TREES_BY_TAB.infrastruktur.nodes.filter(
        (n) => checkNodePurchase(gameState, n.id).canBuy
      ).length,
      specials: TREES_BY_TAB.specials.nodes.filter(
        (n) => checkNodePurchase(gameState, n.id).canBuy
      ).length,
    };
  }, [gameState]);

  // Actions
  const handleStartNewGame = useCallback(
    (companyName: string, difficulty: DifficultyId) => {
      const next = createNewGameState(companyName, difficulty);
      setGameState(next);
      setActiveTab('map');
      setSelectedRegionId(null);
      setFocusNodeId(null);
      setDismissedBannerId(null);
      lastSavedDayRef.current = -1;
      updateMeta((prev) => ({ ...prev, gamesPlayed: prev.gamesPlayed + 1 }));
    },
    [updateMeta]
  );

  const handleConfirmHq = useCallback(
    (regionId: string, gx?: number, gy?: number) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const next =
          typeof gx === 'number' && typeof gy === 'number'
            ? selectHqAtCell(prev, gx, gy)
            : selectHqRegion(prev, regionId);
        saveGame('autosave', next);
        return next;
      });
      setSelectedRegionId(regionId);
      soundEngine.playCash();
      refreshSlots();
      showToast('Hauptquartier eröffnet! Der erste Kessel dampft.');
    },
    [refreshSlots, showToast]
  );

  const handleBuildFacility = useCallback(
    (regionId: string, tierKey: string, gx?: number, gy?: number) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const res =
          typeof gx === 'number' && typeof gy === 'number'
            ? buildFacilityAtCell(prev, gx, gy, tierKey)
            : buildFacilityInRegion(prev, regionId, tierKey);
        if (!res.ok) {
          soundEngine.playWarning();
          showToast(res.error ?? 'Bau nicht möglich.', 'warn');
          return prev;
        }
        soundEngine.playCash();
        showToast('Neue Anlage errichtet!');
        return res.state;
      });
    },
    [showToast]
  );

  const handleSetRegionPrice = useCallback(
    (regionId: string, multiplier: number) => {
      setGameState((prev) => {
        if (!prev) return prev;
        return setRegionPrice(prev, regionId, multiplier);
      });
    },
    []
  );

  const handleSelectTier = useCallback((tierKey: string) => {
    setGameState((prev) => (prev ? { ...prev, selectedFacilityTierKey: tierKey } : prev));
  }, []);

  const handleClaimMilestone = useCallback(
    (regionId: string) => {
      setGameState((prev) => {
        if (!prev) return prev;
        soundEngine.playCash();
        showToast('Regions-Meilenstein kassiert!');
        return claimRegionMilestone(prev, regionId);
      });
    },
    [showToast]
  );

  const handleBuyNode = useCallback(
    (nodeId: string) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const res = purchaseNode(prev, nodeId);
        if (!res.ok) {
          soundEngine.playWarning();
          showToast(res.error ?? 'Forschung fehlgeschlagen.', 'warn');
          return prev;
        }
        if (res.newSynergies.length > 0) {
          soundEngine.playSynergy();
          setDismissedBannerId(null);
          showToast(`Synergie aktiviert: ${res.newSynergies[0].name}!`);
        } else {
          soundEngine.playBubble();
        }
        return res.state;
      });
    },
    [showToast]
  );

  const handleJumpToNode = useCallback((tab: TabId, nodeId: string) => {
    setActiveTab(tab);
    setFocusNodeId(nodeId);
  }, []);

  const handleResolveEvent = useCallback((optionId: string) => {
    setGameState((prev) => {
      if (!prev) return prev;
      return resolveActiveEvent(prev, optionId);
    });
  }, []);

  const handleChangeSpeed = useCallback((nextSpeed: 0 | 1 | 2 | 4) => {
    setGameState((prev) => (prev ? { ...prev, speed: nextSpeed } : prev));
  }, []);

  const handleLoadSlot = useCallback(
    (slot: string) => {
      const loaded = loadGame(slot);
      if (!loaded) {
        soundEngine.playWarning();
        showToast('Spielstand konnte nicht geladen werden.', 'warn');
        return;
      }
      if (loaded.version !== 2) {
        soundEngine.playWarning();
        showToast('Alter v1-Spielstand ist mit v2.0 nicht kompatibel.', 'warn');
        return;
      }
      setGameState({ ...loaded, speed: loaded.phase === 'playing' ? 0 : loaded.speed });
      setActiveTab('map');
      setSelectedRegionId(loaded.hqRegionId);
      setFocusNodeId(null);
      setDismissedBannerId(null);
      setTelemetryOpen(false);
      lastSavedDayRef.current = loaded.day;
      showToast(`Spielstand geladen (Tag ${loaded.day}).`);
    },
    [showToast]
  );

  const handleSaveSlot = useCallback(
    (slot: string, label: string) => {
      if (!gameState) return;
      const ok = saveGame(slot, gameState);
      if (ok) {
        soundEngine.playCash();
        refreshSlots();
        showToast(`Gespeichert in ${label}.`);
      } else {
        soundEngine.playWarning();
        showToast('Speichern fehlgeschlagen.', 'warn');
      }
    },
    [gameState, refreshSlots, showToast]
  );

  const handleDeleteSlot = useCallback(
    (slot: string) => {
      deleteSave(slot);
      refreshSlots();
      showToast('Spielstand gelöscht.');
    },
    [refreshSlots, showToast]
  );

  const handleReturnMenu = useCallback(() => {
    if (gameState && gameState.phase === 'playing') {
      saveGame('autosave', gameState);
      refreshSlots();
    }
    setGameState(null);
    setSaveModalOpen(false);
    setCodexOpen(false);
    setTelemetryOpen(false);
  }, [gameState, refreshSlots]);

  const handleUpdateSettings = useCallback(
    (settings: GameSettings) => {
      updateMeta((prev) => ({ ...prev, settings }));
    },
    [updateMeta]
  );

  const handleToggleMute = useCallback(() => {
    updateMeta((prev) => ({
      ...prev,
      settings: { ...prev.settings, muted: !prev.settings.muted },
    }));
  }, [updateMeta]);

  const handleResetAll = useCallback(() => {
    resetAllStorage();
    const fresh = loadPersistentMeta();
    setMeta(fresh);
    refreshSlots();
    showToast('Alle Spielstände & Codex zurückgesetzt.');
  }, [refreshSlots, showToast]);

  const handleCopyBalancingLog = useCallback(async () => {
    if (!gameState) return;
    soundEngine.playClick();
    try {
      await navigator.clipboard.writeText(formatTelemetryMarkdown(gameState));
      setLogCopied(true);
      showToast('Balancing-Log in Zwischenablage kopiert.');
      window.setTimeout(() => setLogCopied(false), 2200);
    } catch {
      showToast('Kopieren fehlgeschlagen.', 'warn');
    }
  }, [gameState, showToast]);

  const handleDownloadTelemetryJson = useCallback(() => {
    if (!gameState) return;
    soundEngine.playClick();
    try {
      const json = exportTelemetryJson(gameState);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const a = document.createElement('a');
      a.href = url;
      a.download = `suppe-inc-run-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Telemetrie-JSON heruntergeladen.');
    } catch {
      showToast('Export fehlgeschlagen.', 'warn');
    }
  }, [gameState, showToast]);

  const highContrastClass = meta.settings.highContrast ? 'high-contrast' : '';

  // Render Main Menu
  if (!gameState || gameState.phase === 'menu') {
    return (
      <div
        className={`h-screen w-screen overflow-hidden overscroll-none bg-slate-950 text-slate-100 ${highContrastClass}`}
      >
        <MainMenu
          saveSlots={saveSlots}
          meta={meta}
          onStartNewGame={handleStartNewGame}
          onLoadSlot={handleLoadSlot}
          onDeleteSlot={handleDeleteSlot}
          onOpenCodex={() => setCodexOpen(true)}
          onUpdateSettings={handleUpdateSettings}
          onResetAll={handleResetAll}
        />

        {codexOpen && (
          <CodexModal
            discoveredSynergies={meta.discoveredSynergies}
            unlockedAchievements={meta.unlockedAchievements}
            state={gameState}
            onClose={() => setCodexOpen(false)}
          />
        )}

        {toast && (
          <div className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2">
            <div
              className={`rounded-xl border px-4 py-2 text-sm font-semibold shadow-xl backdrop-blur ${
                toast.kind === 'warn'
                  ? 'border-red-500/50 bg-red-950/90 text-red-100'
                  : 'border-amber-500/50 bg-slate-900/95 text-amber-100'
              }`}
            >
              {toast.text}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Render HQ Selection Phase
  if (gameState.phase === 'select_hq') {
    return (
      <div
        className={`flex h-screen w-screen flex-col overflow-hidden overscroll-none bg-slate-950 text-slate-100 ${highContrastClass}`}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-amber-500/40 bg-slate-950/95 px-5 py-3 shadow-lg">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-400">
              Gründungsphase · {gameState.companyName}
            </div>
            <h1 className="text-lg font-black text-slate-100">
              Wählen Sie Ihren ersten Standort (Hauptquartier)
            </h1>
          </div>
          <button
            type="button"
            onClick={handleReturnMenu}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-slate-500"
          >
            Abbrechen
          </button>
        </header>

        <main className="min-h-0 flex-1 overflow-hidden">
          <WorldMap
            state={gameState}
            selectedRegionId={selectedRegionId}
            onSelectRegion={setSelectedRegionId}
            onBuildFacility={handleBuildFacility}
            onSelectTier={handleSelectTier}
            onClaimMilestone={handleClaimMilestone}
            onConfirmHq={handleConfirmHq}
            isHqSelection
          />
        </main>
      </div>
    );
  }

  const synergyBanner =
    gameState.recentSynergyBanner &&
    gameState.recentSynergyBanner.id !== dismissedBannerId
      ? gameState.recentSynergyBanner
      : null;

  return (
    <div
      className={`flex h-screen w-screen flex-col overflow-hidden overscroll-none bg-slate-950 text-slate-100 ${highContrastClass}`}
    >
      <HudBar
        state={gameState}
        activeTab={activeTab}
        muted={meta.settings.muted}
        buyableCounts={buyableCounts}
        telemetryOpen={telemetryOpen}
        onChangeTab={(tab) => {
          setActiveTab(tab);
        }}
        onChangeSpeed={handleChangeSpeed}
        onOpenSave={() => {
          refreshSlots();
          setSaveModalOpen(true);
        }}
        onOpenCodex={() => setCodexOpen(true)}
        onToggleTelemetry={() => setTelemetryOpen((prev) => !prev)}
        onToggleMute={handleToggleMute}
        onReturnMenu={handleReturnMenu}
      />

      {/* Active Synergy Banner Toast */}
      {synergyBanner && (
        <div className="relative z-20 shrink-0 border-b border-emerald-500/50 bg-gradient-to-r from-emerald-950/90 via-slate-900 to-amber-950/70 px-4 py-2">
          <div className="mx-auto flex max-w-6xl items-center gap-3">
            <Sparkles className="h-5 w-5 shrink-0 text-amber-300" />
            <div className="min-w-0 flex-1 text-xs sm:text-sm">
              <strong className="text-emerald-300">
                SYNERGIE ENTDECKT: {synergyBanner.name}
              </strong>
              <span className="ml-2 text-slate-300">{synergyBanner.desc}</span>
            </div>
            <button
              type="button"
              onClick={() => setDismissedBannerId(synergyBanner.id)}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              aria-label="Banner schließen"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="min-h-0 flex-1 overflow-hidden">
        {activeTab === 'map' && (
          <WorldMap
            state={gameState}
            selectedRegionId={selectedRegionId}
            onSelectRegion={setSelectedRegionId}
            onBuildFacility={handleBuildFacility}
            onSelectTier={handleSelectTier}
            onSetRegionPrice={handleSetRegionPrice}
            onClaimMilestone={handleClaimMilestone}
          />
        )}

        {(activeTab === 'rezept' ||
          activeTab === 'infrastruktur' ||
          activeTab === 'specials') && (
          <HexSkillTree
            state={gameState}
            tab={activeTab}
            focusNodeId={focusNodeId}
            onFocusConsumed={() => setFocusNodeId(null)}
            onBuyNode={handleBuyNode}
            onJumpToNode={handleJumpToNode}
          />
        )}

        {activeTab === 'analytics' && <AnalyticsPanel state={gameState} />}
      </main>

      <NewsTicker news={gameState.news} day={gameState.day} />

      {/* Deterministic Event Modal */}
      {gameState.activeEvent && gameState.phase === 'playing' && (
        <EventModal
          event={gameState.activeEvent}
          state={gameState}
          onResolve={handleResolveEvent}
        />
      )}

      {/* Codex Modal */}
      {codexOpen && (
        <CodexModal
          discoveredSynergies={meta.discoveredSynergies}
          unlockedAchievements={meta.unlockedAchievements}
          state={gameState}
          onClose={() => setCodexOpen(false)}
        />
      )}

      {/* Save Slot Modal */}
      {saveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          onClick={() => setSaveModalOpen(false)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/80 px-5 py-4">
              <div className="flex items-center gap-2">
                <Save className="h-5 w-5 text-amber-400" />
                <h2 className="text-base font-bold text-slate-100">Spielstand speichern</h2>
              </div>
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2.5 p-5">
              {MANUAL_SAVE_SLOTS.map(({ slot, label }) => {
                const info = saveSlots.find((s) => s.slot === slot);
                return (
                  <div
                    key={slot}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-700/80 bg-slate-950/70 p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-amber-200">{label}</div>
                      {info?.exists ? (
                        <div className="mt-0.5 truncate text-xs text-slate-400">
                          {info.companyName} · Tag {info.day} ·{' '}
                          {(info.globalMarketShare ?? 0).toFixed(1)}%
                        </div>
                      ) : (
                        <div className="mt-0.5 text-xs italic text-slate-500">Leerer Slot</div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSaveSlot(slot, label)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-500/60 bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500 hover:text-slate-950"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Speichern
                    </button>
                  </div>
                );
              })}
              <div className="border-t border-slate-800 pt-3">
                <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Telemetrie & Balancing-Export
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCopyBalancingLog}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500 hover:text-slate-950"
                  >
                    {logCopied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {logCopied ? 'Kopiert!' : 'Balancing-Log kopieren'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadTelemetryJson}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 transition hover:border-cyan-500/60 hover:text-cyan-200"
                  >
                    <Download className="h-3.5 w-3.5" />
                    JSON Export
                  </button>
                </div>
              </div>
              <p className="pt-1 text-center text-[11px] text-slate-500">
                Autosave wird automatisch alle 15 Spieltage sowie beim Beenden erstellt.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Live Telemetry Drawer (F9) */}
      <TelemetryDrawer
        open={telemetryOpen}
        state={gameState}
        onClose={() => setTelemetryOpen(false)}
      />

      {/* Victory / Defeat Modal */}
      {(gameState.phase === 'victory' || gameState.phase === 'defeat') && (
        <EndScreenModal
          state={gameState}
          onNewGame={() => {
            setGameState(createNewGameState(gameState.companyName, gameState.difficulty));
            setActiveTab('map');
            setSelectedRegionId(null);
            setFocusNodeId(null);
          }}
          onMainMenu={handleReturnMenu}
        />
      )}

      {/* Transient Feedback Toast */}
      {toast && (
        <div className="pointer-events-none fixed bottom-14 left-1/2 z-50 -translate-x-1/2">
          <div
            className={`rounded-xl border px-4 py-2 text-xs font-bold shadow-xl backdrop-blur sm:text-sm ${
              toast.kind === 'warn'
                ? 'border-red-500/60 bg-red-950/95 text-red-100'
                : 'border-amber-500/50 bg-slate-900/95 text-amber-200'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
