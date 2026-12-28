import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  Copy,
  Download,
  Home,
  Map as MapIcon,
  Newspaper,
  Save,
  Soup,
  Sparkles,
  Terminal,
  Truck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TREES_BY_TAB } from './data';
import { checkNodePurchase } from './engine/gearEngine';
import { buildFacilityAtCell, buildFacilityInRegion } from './engine/expansion';
import { computeEffectivePaused, type ActiveView } from './engine/pauseState';
import {
  advanceDay,
  claimRegionMilestone,
  createNewGameState,
  dismissStoryModal,
  executeRegionalCoup,
  purchaseNode,
  resolveActiveEvent,
  selectHqAtCell,
  selectHqRegion,
  setRegionPrice,
  toggleMilestonePopups,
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
import {
  acceptMission,
  cancelMission,
  launchMissionRocket,
  togglePauseMission,
  toggleRocketChecklistItem,
} from './engine/missionEngine';
import { renameComboSoup, rerollComboSoupName } from './engine/comboLabEngine';
import { resolveChaosArcChoice } from './engine/chaosEngine';
import { applyCharacterChoice, pickCharacterEpisode } from './engine/characterEngine';
import type {
  CharacterDialogEpisode,
  CharacterId,
  GameSettings,
  GameState,
  PersistentMeta,
  SaveSlotMeta,
  StoryModalItem,
  TabId,
} from './types/game';
import { AlmanacModal } from './components/AlmanacModal';
import { AnalyticsPanel } from './components/AnalyticsPanel';
import { ChaosArcModal, CharacterDialogModal } from './components/CharacterDialogModal';
import { CodexModal } from './components/CodexModal';
import { ComboLabModal } from './components/ComboLabModal';
import { EndScreenModal } from './components/EndScreenModal';
import { HexSkillTree } from './components/HexSkillTree';
import { BottomStatusBar, HudBar } from './components/HudBar';
import { MainMenu } from './components/MainMenu';
import { MapCreditsModal } from './components/MapCreditsModal';
import { MissionBoardModal } from './components/MissionBoardModal';
import { MissionDock } from './components/MissionDock';
import { NewsTicker } from './components/NewsTicker';
import { StoryModal } from './components/StoryModal';
import { TelemetryDrawer } from './components/TelemetryDrawer';
import { WorldMap } from './components/WorldMap';

// Aligned with v4.0 save schema (mirror of storage.ts SUPPORTED_SAVE_VERSION)
const SUPPORTED_SAVE_VERSION = 4;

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

  const [activeView, setActiveView] = useState<ActiveView>('map');
  const [upgradeSubTab, setUpgradeSubTab] = useState<TabId>('rezept');
  const [userPaused, setUserPaused] = useState<boolean>(false);
  const [userSpeed, setUserSpeed] = useState<1 | 2 | 4>(1);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const [missionBoardOpen, setMissionBoardOpen] = useState(false);
  const [comboLabOpen, setComboLabOpen] = useState(false);
  const [almanacOpen, setAlmanacOpen] = useState(false);
  const [newsArchiveOpen, setNewsArchiveOpen] = useState(false);
  const [newsArchiveTab, setNewsArchiveTab] = useState<'press' | 'reviews'>('press');
  const [activeCharacterEp, setActiveCharacterEp] = useState<CharacterDialogEpisode | null>(null);
  const [characterReply, setCharacterReply] = useState<string | null>(null);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [logCopied, setLogCopied] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'warn' } | null>(null);

  const lastSavedDayRef = useRef<number>(-1);
  const lastPhaseRef = useRef<GameState['phase'] | null>(null);
  const lastStoryIdRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, kind: 'ok' | 'warn' = 'ok') => {
    setToast({ text, kind });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2600);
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

  // Build effective StoryModal queue (with graceful fallback to activeEvent)
  const effectiveStoryQueue = useMemo<StoryModalItem[]>(() => {
    if (!gameState || gameState.phase !== 'playing') return [];
    if (gameState.storyQueue && gameState.storyQueue.length > 0) {
      return gameState.storyQueue;
    }
    if (gameState.activeEvent) {
      const ev = gameState.activeEvent;
      return [
        {
          kind: 'event',
          id: ev.id,
          day: gameState.day,
          title: ev.title,
          subtitle: ev.triggerReason,
          body: ev.body,
          accentColor: ev.category === 'crisis' ? '#ef4444' : '#f59e0b',
          event: ev,
        },
      ];
    }
    return [];
  }, [gameState]);

  // Sync discovered synergies, achievements, story chimes & win counters into PersistentMeta
  useEffect(() => {
    if (!gameState) return;
    const prevPhase = lastPhaseRef.current;
    lastPhaseRef.current = gameState.phase;

    if (prevPhase === 'playing' && gameState.phase === 'victory') {
      soundEngine.playVictory();
      saveGame('autosave', gameState);
      refreshSlots();
    } else if (prevPhase === 'playing' && gameState.phase === 'defeat') {
      soundEngine.playDefeat();
      saveGame('autosave', gameState);
      refreshSlots();
    }

    // Play sound when a new story card enters the front of the queue
    const topStory = effectiveStoryQueue[0] ?? null;
    const topStoryId = topStory?.id ?? null;
    if (topStoryId && topStoryId !== lastStoryIdRef.current) {
      if (topStory.kind === 'synergy' || topStory.kind === 'domain') {
        soundEngine.playSynergy();
      } else if (topStory.kind === 'milestone') {
        soundEngine.playCash();
      } else {
        soundEngine.playWarning();
      }
    }
    lastStoryIdRef.current = topStoryId;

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
    const newRecordDay = gameState.day > (meta.longestRunDays ?? 0);

    if (newSyns.length > 0 || newAchs.length > 0 || wonNow || newRecordDay) {
      updateMeta((prev) => ({
        ...prev,
        discoveredSynergies: Array.from(
          new Set([...prev.discoveredSynergies, ...gameState.activeSynergies])
        ),
        unlockedAchievements: Array.from(
          new Set([...prev.unlockedAchievements, ...gameState.unlockedAchievements])
        ),
        wins: wonNow ? prev.wins + 1 : prev.wins,
        longestRunDays: Math.max(prev.longestRunDays ?? 0, gameState.day),
      }));
    }
  }, [
    gameState,
    effectiveStoryQueue,
    meta.discoveredSynergies,
    meta.unlockedAchievements,
    meta.longestRunDays,
    updateMeta,
    refreshSlots,
  ]);

  // Centralized Pause State Machine (Single Source of Truth)
  const phase = gameState?.phase ?? 'menu';
  const hasActiveModal =
    menuOpen ||
    analyticsOpen ||
    codexOpen ||
    creditsOpen ||
    saveModalOpen ||
    missionBoardOpen ||
    comboLabOpen ||
    almanacOpen ||
    newsArchiveOpen;

  const isSimulationEffectivelyPaused = computeEffectivePaused({
    userPaused,
    activeView,
    hasActiveEvent: Boolean(gameState?.activeEvent),
    hasActiveChaosArc: Boolean(gameState?.activeChaosArc),
    hasActiveCharacterDialog: Boolean(activeCharacterEp),
    hasActiveStoryPopup: effectiveStoryQueue.length > 0,
    hasActiveModal,
  });

  useEffect(() => {
    if (phase !== 'playing' || isSimulationEffectivelyPaused) {
      return;
    }

    const baseMs = BASE_TICK_MS[userSpeed] ?? 1100;
    const intervalMs = Math.max(120, Math.round(baseMs * ANIM_SPEED_MULT[meta.settings.animSpeed]));

    const id = window.setInterval(() => {
      setGameState((prev) => {
        if (!prev || prev.phase !== 'playing') {
          return prev;
        }
        return advanceDay(prev);
      });
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [phase, userSpeed, isSimulationEffectivelyPaused, meta.settings.animSpeed]);

  const handleTogglePause = useCallback(() => {
    if (activeView === 'upgrades') {
      // Clicking pause inside upgrades keeps userPaused toggled explicitly
      setUserPaused((p) => !p);
      return;
    }
    setUserPaused((p) => !p);
  }, [activeView]);

  const handleSetUserSpeed = useCallback((nextSpeed: 1 | 2 | 4) => {
    setUserSpeed(nextSpeed);
    setUserPaused(false);
  }, []);

  const handleToggleUpgradesView = useCallback(() => {
    setActiveView((prev) => (prev === 'map' ? 'upgrades' : 'map'));
  }, []);

  const handleOpenUpgradeTab = useCallback((tab: TabId) => {
    setUpgradeSubTab(tab);
    setActiveView('upgrades');
  }, []);

  // Spacebar pause/resume, U/Tab upgrades toggle, F9 TelemetryDrawer, Escape top-layer close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault();
        soundEngine.playClick();
        setTelemetryOpen((prev) => !prev);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT')
      );

      if (e.key === 'Escape') {
        if (telemetryOpen) {
          e.preventDefault();
          setTelemetryOpen(false);
          return;
        }
        if (newsArchiveOpen) {
          e.preventDefault();
          setNewsArchiveOpen(false);
          return;
        }
        if (analyticsOpen) {
          e.preventDefault();
          setAnalyticsOpen(false);
          return;
        }
        if (creditsOpen) {
          e.preventDefault();
          setCreditsOpen(false);
          return;
        }
        if (codexOpen) {
          e.preventDefault();
          setCodexOpen(false);
          return;
        }
        if (missionBoardOpen) {
          e.preventDefault();
          setMissionBoardOpen(false);
          return;
        }
        if (comboLabOpen) {
          e.preventDefault();
          setComboLabOpen(false);
          return;
        }
        if (almanacOpen) {
          e.preventDefault();
          setAlmanacOpen(false);
          return;
        }
        if (saveModalOpen) {
          e.preventDefault();
          setSaveModalOpen(false);
          return;
        }
        if (menuOpen) {
          e.preventDefault();
          setMenuOpen(false);
          return;
        }
        if (activeView === 'upgrades' && effectiveStoryQueue.length === 0 && !activeCharacterEp) {
          e.preventDefault();
          soundEngine.playClick();
          setActiveView('map');
          return;
        }
      }

      if (
        !isTyping &&
        gameState?.phase === 'playing' &&
        !hasActiveModal &&
        effectiveStoryQueue.length === 0 &&
        !activeCharacterEp &&
        !gameState.activeChaosArc
      ) {
        if (e.key === 'u' || e.key === 'U' || e.key === 'Tab') {
          e.preventDefault();
          soundEngine.playClick();
          setActiveView((prev) => (prev === 'map' ? 'upgrades' : 'map'));
          return;
        }
      }

      if (e.code !== 'Space') return;
      if (isTyping || target?.tagName === 'BUTTON') {
        return;
      }
      if (!gameState || gameState.phase !== 'playing' || activeView !== 'map' || hasActiveModal) {
        return;
      }
      if (effectiveStoryQueue.length > 0 || activeCharacterEp || gameState.activeChaosArc) return;
      e.preventDefault();
      soundEngine.playClick();
      setUserPaused((p) => !p);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    gameState,
    activeView,
    telemetryOpen,
    newsArchiveOpen,
    analyticsOpen,
    creditsOpen,
    codexOpen,
    missionBoardOpen,
    comboLabOpen,
    almanacOpen,
    saveModalOpen,
    menuOpen,
    hasActiveModal,
    effectiveStoryQueue.length,
    activeCharacterEp,
  ]);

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
    (companyName: string) => {
      const next = createNewGameState(companyName);
      setGameState(next);
      setActiveView('map');
      setUpgradeSubTab('rezept');
      setUserPaused(false);
      setUserSpeed(1);
      setSelectedRegionId(null);
      setFocusNodeId(null);
      setMenuOpen(false);
      setAnalyticsOpen(false);
      setCreditsOpen(false);
      setMissionBoardOpen(false);
      setComboLabOpen(false);
      setAlmanacOpen(false);
      setNewsArchiveOpen(false);
      setActiveCharacterEp(null);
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
    (regionId: string, multiplier: number, commit = true) => {
      setGameState((prev) => {
        if (!prev) return prev;
        return setRegionPrice(prev, regionId, multiplier, commit);
      });
    },
    []
  );

  const handleExecuteCoup = useCallback(
    (regionId: string) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const res = executeRegionalCoup(prev, regionId);
        if (!res.ok) {
          showToast(res.error ?? 'Putsch derzeit nicht möglich.', 'warn');
          return prev;
        }
        soundEngine.playCash();
        showToast('Suppen-Protektorat errichtet!');
        return res.state;
      });
    },
    [showToast]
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
        } else {
          soundEngine.playBubble();
        }
        return res.state;
      });
    },
    [showToast]
  );

  const handleJumpToNode = useCallback(
    (tab: TabId, nodeId: string) => {
      handleOpenUpgradeTab(tab);
      setFocusNodeId(nodeId);
    },
    [handleOpenUpgradeTab]
  );

  const handleResolveEvent = useCallback((optionId: string) => {
    setGameState((prev) => {
      if (!prev) return prev;
      return resolveActiveEvent(prev, optionId);
    });
  }, []);

  const handleDismissStory = useCallback(() => {
    setGameState((prev) => {
      if (!prev) return prev;
      return dismissStoryModal(prev);
    });
  }, []);

  const handleToggleMilestonePopups = useCallback(() => {
    soundEngine.playClick();
    setGameState((prev) => {
      if (!prev) return prev;
      return toggleMilestonePopups(prev);
    });
  }, []);

  const handleLoadSlot = useCallback(
    (slot: string) => {
      const loaded = loadGame(slot);
      if (!loaded) {
        soundEngine.playWarning();
        showToast('Spielstand konnte nicht geladen werden.', 'warn');
        return;
      }
      if (loaded.version !== SUPPORTED_SAVE_VERSION) {
        soundEngine.playWarning();
        showToast(
          'Dieser Spielstand stammt aus einer älteren Kartenversion und ist mit v4.1 nicht kompatibel.',
          'warn'
        );
        return;
      }
      setGameState(loaded);
      setActiveView('map');
      setUserPaused(loaded.phase === 'playing');
      setUserSpeed(1);
      setSelectedRegionId(loaded.hqRegionId);
      setFocusNodeId(null);
      setMenuOpen(false);
      setAnalyticsOpen(false);
      setCreditsOpen(false);
      setTelemetryOpen(false);
      setNewsArchiveOpen(false);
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
    setActiveView('map');
    setUserPaused(false);
    setMenuOpen(false);
    setAnalyticsOpen(false);
    setSaveModalOpen(false);
    setCodexOpen(false);
    setCreditsOpen(false);
    setTelemetryOpen(false);
    setNewsArchiveOpen(false);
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
      showToast('Rohdaten (.json) heruntergeladen.');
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
              className={`rounded-full border px-4 py-1.5 text-xs font-semibold shadow-xl backdrop-blur ${
                toast.kind === 'warn'
                  ? 'border-rose-500/50 bg-rose-950/90 text-rose-100'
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
        <header className="flex h-11 shrink-0 items-center justify-between border-b border-amber-500/35 bg-slate-950/95 px-3 shadow-sm sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />
            <h1 className="truncate text-xs font-bold tracking-tight text-slate-100 sm:text-sm">
              Standort für dein Hauptquartier wählen
            </h1>
          </div>
          <button
            type="button"
            onClick={handleReturnMenu}
            className="shrink-0 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-300 transition hover:border-slate-500 hover:text-white"
          >
            Abbrechen
          </button>
        </header>

        <main className="relative min-h-0 flex-1 overflow-hidden">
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

  const milestonePopupsOn = gameState.milestonePopupsEnabled !== false;
  const UPGRADE_SUBTABS: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'rezept', label: 'Rezept', icon: <Soup className="h-3.5 w-3.5 shrink-0" /> },
    { id: 'infrastruktur', label: 'Infrastruktur', icon: <Truck className="h-3.5 w-3.5 shrink-0" /> },
    { id: 'specials', label: 'Specials', icon: <Sparkles className="h-3.5 w-3.5 shrink-0" /> },
  ];

  return (
    <div
      className={`flex h-screen w-screen flex-col overflow-hidden overscroll-none bg-slate-950 text-slate-100 ${highContrastClass}`}
    >
      {/* Top Dual-UI HUD Bar */}
      <HudBar
        state={gameState}
        activeView={activeView}
        buyableCounts={buyableCounts}
        isEffectivelyPaused={isSimulationEffectivelyPaused}
        userSpeed={userSpeed}
        onToggleUpgradesView={handleToggleUpgradesView}
        onTogglePause={handleTogglePause}
        onSetUserSpeed={handleSetUserSpeed}
        onOpenMenu={() => setMenuOpen(true)}
        onOpenComboLab={() => setComboLabOpen(true)}
        onOpenAlmanac={() => setAlmanacOpen(true)}
      />

      {/* Main Content Area: Live WorldMap is ALWAYS the primary stage */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <WorldMap
          state={gameState}
          selectedRegionId={selectedRegionId}
          onSelectRegion={setSelectedRegionId}
          onBuildFacility={handleBuildFacility}
          onSelectTier={handleSelectTier}
          onSetRegionPrice={handleSetRegionPrice}
          onExecuteCoup={handleExecuteCoup}
          onClaimMilestone={handleClaimMilestone}
        />

        {activeView === 'map' && (
          <MissionDock
            state={gameState}
            onOpenBoard={() => setMissionBoardOpen(true)}
            onCancelMission={(defId) =>
              setGameState((prev) => (prev ? cancelMission(prev, defId) : prev))
            }
            onTogglePause={(defId) =>
              setGameState((prev) => (prev ? togglePauseMission(prev, defId) : prev))
            }
            onToggleChecklist={(defId, idx) =>
              setGameState((prev) => (prev ? toggleRocketChecklistItem(prev, defId, idx) : prev))
            }
            onLaunchRocket={(defId) => {
              setGameState((prev) => {
                if (!prev) return prev;
                const res = launchMissionRocket(prev, defId);
                soundEngine.playVictory();
                showToast('Rakete gestartet! Ein kleiner Löffel für die Menschheit.');
                return res.news
                  ? { ...res.state, news: [res.news, ...res.state.news].slice(0, 120) }
                  : res.state;
              });
            }}
          />
        )}

        {/* Hauptansicht 2: Semi-transparent blurred Upgrades Overlay (Plague Inc. style) */}
        {activeView === 'upgrades' && (
          <div
            className="absolute inset-0 z-20 flex flex-col bg-slate-950/72 backdrop-blur-[3px]"
            role="region"
            aria-label="Entwicklung und Upgrades"
          >
            {/* Segmented Sub-Tab Bar + Close (✕) */}
            <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-slate-700/70 bg-slate-950/88 px-3 backdrop-blur-md">
              <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/90 p-0.5">
                {UPGRADE_SUBTABS.map((t) => {
                  const active = upgradeSubTab === t.id;
                  const count = buyableCounts[t.id] ?? 0;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        soundEngine.playClick();
                        setUpgradeSubTab(t.id);
                      }}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                        active
                          ? 'bg-amber-500 text-slate-950 shadow-sm'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                      {count > 0 && (
                        <span
                          className={`inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold tabular-nums ${
                            active
                              ? 'bg-slate-950/25 text-slate-950'
                              : 'bg-amber-500/25 text-amber-300 ring-1 ring-amber-400/50'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setActiveView('map');
                }}
                aria-label="Zurück zur Karte"
                title="Zurück zur Weltkarte (ESC oder U)"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-600/80 bg-slate-900/95 px-3 text-xs font-bold text-slate-100 transition hover:border-amber-400 hover:bg-slate-800 hover:text-amber-200"
              >
                <X className="h-4 w-4" />
                <span className="hidden sm:inline">Zurück zur Karte</span>
              </button>
            </div>

            {/* Airy Hex-Tree Canvas over shimmering WorldMap */}
            <div className="relative min-h-0 flex-1 overflow-hidden">
              <HexSkillTree
                state={gameState}
                tab={upgradeSubTab}
                focusNodeId={focusNodeId}
                onFocusConsumed={() => setFocusNodeId(null)}
                onBuyNode={handleBuyNode}
                onJumpToNode={handleJumpToNode}
              />
            </div>
          </div>
        )}
      </main>

      {/* Controlled Archive Modal for Suopdeutsche Zeitung / Gäste-Stimmen */}
      <NewsTicker
        news={gameState.news}
        reviews={gameState.reviews}
        controlledOpen={newsArchiveOpen}
        controlledTab={newsArchiveTab}
        onCloseControlled={() => setNewsArchiveOpen(false)}
        hideFloatingToast
      />

      {/* Bottom Minimalist Resource + Diegetic Story Bar */}
      <BottomStatusBar
        state={gameState}
        onOpenNewsArchive={(tab) => {
          setNewsArchiveTab(tab);
          setNewsArchiveOpen(true);
        }}
      />

      {/* Slide-Over Menü Drawer */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-slate-950/65 backdrop-blur-xs"
          onClick={() => setMenuOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Spielmenü"
        >
          <aside
            className="flex h-full w-72 max-w-[85vw] flex-col border-l border-slate-800 bg-slate-950/98 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-slate-800/90 px-4">
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-slate-100">
                  {gameState.companyName}
                </div>
                <div className="font-mono text-[10px] text-amber-300/85">
                  Tag {gameState.day} · {gameState.finance.seasonLabel}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setMenuOpen(false);
                }}
                aria-label="Menü schließen"
                className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-300 transition hover:border-amber-500/50 hover:text-amber-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setMenuOpen(false);
                  setAnalyticsOpen(true);
                }}
                className="flex w-full items-center gap-3 rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5 text-left text-sm font-semibold text-slate-100 transition hover:border-amber-500/55 hover:bg-slate-900"
              >
                <Activity className="h-4 w-4 shrink-0 text-amber-400" />
                <span>Bilanz & Analyse</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setMenuOpen(false);
                  setTelemetryOpen(true);
                }}
                className="flex w-full items-center gap-3 rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5 text-left text-sm font-semibold text-slate-100 transition hover:border-amber-500/55 hover:bg-slate-900"
              >
                <Terminal className="h-4 w-4 shrink-0 text-cyan-400" />
                <span>Live-Monitor (F9)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setMenuOpen(false);
                  setCodexOpen(true);
                }}
                className="flex w-full items-center gap-3 rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5 text-left text-sm font-semibold text-slate-100 transition hover:border-amber-500/55 hover:bg-slate-900"
              >
                <BookOpen className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>Codex & Erfolge</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setMenuOpen(false);
                  setCreditsOpen(true);
                }}
                className="flex w-full items-center gap-3 rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5 text-left text-sm font-semibold text-slate-100 transition hover:border-amber-500/55 hover:bg-slate-900"
              >
                <MapIcon className="h-4 w-4 shrink-0 text-sky-400" />
                <span>Karten- & Datenquellen</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  refreshSlots();
                  setMenuOpen(false);
                  setSaveModalOpen(true);
                }}
                className="flex w-full items-center gap-3 rounded-xl border border-slate-800/90 bg-slate-900/75 px-3.5 py-2.5 text-left text-sm font-semibold text-slate-100 transition hover:border-amber-500/55 hover:bg-slate-900"
              >
                <Save className="h-4 w-4 shrink-0 text-amber-300" />
                <span>Spielstand speichern</span>
              </button>

              <div className="my-2 border-t border-slate-800/80" />

              {/* Audio Toggle */}
              <button
                type="button"
                onClick={() => {
                  handleToggleMute();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-900/60 px-3.5 py-2.5 text-left text-sm font-medium text-slate-200 transition hover:border-slate-700"
              >
                <span className="flex items-center gap-3">
                  {meta.settings.muted ? (
                    <VolumeX className="h-4 w-4 shrink-0 text-rose-400" />
                  ) : (
                    <Volume2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  )}
                  <span>Audio</span>
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    meta.settings.muted
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {meta.settings.muted ? 'Stumm' : 'An'}
                </span>
              </button>

              {/* Milestone Popups Toggle */}
              <button
                type="button"
                onClick={handleToggleMilestonePopups}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-900/60 px-3.5 py-2.5 text-left text-sm font-medium text-slate-200 transition hover:border-slate-700"
              >
                <span className="flex items-center gap-3">
                  <Newspaper
                    className={`h-4 w-4 shrink-0 ${
                      milestonePopupsOn ? 'text-sky-400' : 'text-slate-500'
                    }`}
                  />
                  <span>Meilenstein-Popups</span>
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    milestonePopupsOn
                      ? 'bg-sky-500/20 text-sky-200'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {milestonePopupsOn ? 'An' : 'Aus'}
                </span>
              </button>

              <div className="my-2 border-t border-slate-800/80" />

              {/* Balancing Exports */}
              <div className="space-y-1.5 px-0.5">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Export
                </div>
                <button
                  type="button"
                  onClick={handleCopyBalancingLog}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20"
                >
                  {logCopied ? (
                    <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{logCopied ? 'Log kopiert!' : 'Balancing-Log kopieren'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadTelemetryJson}
                  className="flex w-full items-center gap-2.5 rounded-xl border border-slate-700/90 bg-slate-900/75 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-200"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>Rohdaten (.json)</span>
                </button>
              </div>
            </div>

            <div className="shrink-0 border-t border-slate-800/90 p-3">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  handleReturnMenu();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-rose-500/50 hover:text-rose-200"
              >
                <Home className="h-4 w-4" />
                <span>Hauptmenü</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Full-Screen / Modal Bilanz & Analyse */}
      {analyticsOpen && (
        <div
          className="fixed inset-0 z-40 flex flex-col bg-slate-950/92 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Bilanz und Analyse"
        >
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-slate-800 bg-slate-950 px-4">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-amber-400" />
              <h2 className="text-sm font-bold text-slate-100">Bilanz & Analyse</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.playClick();
                setAnalyticsOpen(false);
              }}
              aria-label="Schließen"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-200 transition hover:border-amber-500/50 hover:text-amber-200"
            >
              <X className="h-3.5 w-3.5" />
              Schließen
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <AnalyticsPanel state={gameState} />
          </div>
        </div>
      )}

      {/* Unified StoryModal Queue (events, synergies, domains, milestones) */}
      {effectiveStoryQueue.length > 0 && gameState.phase === 'playing' && (
        <StoryModal
          queue={effectiveStoryQueue}
          state={gameState}
          onResolveEvent={handleResolveEvent}
          onDismiss={handleDismissStory}
          onJumpToTab={(tab) => {
            if (tab === 'analytics') {
              setAnalyticsOpen(true);
            } else if (tab === 'map') {
              setActiveView('map');
            } else {
              handleOpenUpgradeTab(tab);
            }
            handleDismissStory();
          }}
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

      {/* Map Credits & Data Sources Modal */}
      <MapCreditsModal open={creditsOpen} onClose={() => setCreditsOpen(false)} />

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
              <p className="pt-1 text-center text-[11px] text-slate-500">
                Autosave wird alle 15 Spieltage sowie beim Beenden erstellt.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* v4.0 Open-Ended Sandbox Modals */}
      {missionBoardOpen && (
        <MissionBoardModal
          state={gameState}
          onClose={() => setMissionBoardOpen(false)}
          onAcceptMission={(defId) => {
            setGameState((prev) => (prev ? acceptMission(prev, defId) : prev));
            setMissionBoardOpen(false);
            showToast('Neues Projekt angenommen!');
          }}
        />
      )}

      {comboLabOpen && (
        <ComboLabModal
          state={gameState}
          onClose={() => setComboLabOpen(false)}
          onRerollName={() => {
            setGameState((prev) => (prev ? rerollComboSoupName(prev) : prev));
          }}
          onRename={(name) => {
            setGameState((prev) => (prev ? renameComboSoup(prev, name) : prev));
            showToast('Flaggschiff-Suppe umgetauft!');
          }}
        />
      )}

      {almanacOpen && (
        <AlmanacModal
          state={gameState}
          onClose={() => setAlmanacOpen(false)}
          onTalkToCharacter={(id: CharacterId) => {
            const ep = pickCharacterEpisode(gameState, id);
            if (ep) {
              setAlmanacOpen(false);
              setCharacterReply(null);
              setActiveCharacterEp(ep);
            }
          }}
        />
      )}

      {gameState.activeChaosArc && (
        <ChaosArcModal
          state={gameState}
          arc={gameState.activeChaosArc}
          onChoose={(choiceId) => {
            setGameState((prev) => {
              if (!prev) return prev;
              const res = resolveChaosArcChoice(prev, choiceId);
              soundEngine.playSynergy();
              showToast('Chaos überstanden – weiter kochen!');
              return res.news
                ? { ...res.state, news: [res.news, ...res.state.news].slice(0, 120) }
                : res.state;
            });
          }}
        />
      )}

      {activeCharacterEp && (
        <CharacterDialogModal
          state={gameState}
          episode={activeCharacterEp}
          responseLine={characterReply}
          onChoose={(choiceId) => {
            setGameState((prev) => {
              if (!prev) return prev;
              const res = applyCharacterChoice(prev, activeCharacterEp, choiceId);
              setCharacterReply(res.responseLine);
              soundEngine.playBubble();
              return res.state;
            });
          }}
          onClose={() => {
            setActiveCharacterEp(null);
            setCharacterReply(null);
          }}
        />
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
            setGameState(createNewGameState(gameState.companyName));
            setActiveView('map');
            setUpgradeSubTab('rezept');
            setUserPaused(false);
            setUserSpeed(1);
            setSelectedRegionId(null);
            setFocusNodeId(null);
          }}
          onMainMenu={handleReturnMenu}
        />
      )}

      {/* Transient Action Feedback Toast (top so it never overlaps bottom NewsTicker) */}
      {toast && (
        <div className="pointer-events-none fixed left-1/2 top-13 z-50 -translate-x-1/2">
          <div
            className={`rounded-full border px-3.5 py-1 text-xs font-semibold shadow-lg backdrop-blur-md ${
              toast.kind === 'warn'
                ? 'border-rose-500/60 bg-rose-950/92 text-rose-100'
                : 'border-amber-500/50 bg-slate-950/92 text-amber-200'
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
