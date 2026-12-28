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
  Pause,
  Save,
  Terminal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TREES_BY_TAB } from './data';
import { checkNodePurchase } from './engine/gearEngine';
import { buildFacilityAtCell, buildFacilityInRegion } from './engine/expansion';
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
  DifficultyId,
  GameSettings,
  GameState,
  PersistentMeta,
  SandboxMood,
  SaveSlotMeta,
  StartScenarioId,
  StoryModalItem,
  TabId,
  ViewTab,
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

function isUpgradeTab(tab: ViewTab): tab is TabId {
  return tab === 'rezept' || tab === 'infrastruktur' || tab === 'specials';
}

export function App() {
  const [meta, setMeta] = useState<PersistentMeta>(() => loadPersistentMeta());
  const [saveSlots, setSaveSlots] = useState<SaveSlotMeta[]>(() => getSaveSlots());
  const [gameState, setGameState] = useState<GameState | null>(null);

  const [activeTab, setActiveTab] = useState<ViewTab>('map');
  const [autoPauseActive, setAutoPauseActive] = useState(false);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [codexOpen, setCodexOpen] = useState(false);
  const [missionBoardOpen, setMissionBoardOpen] = useState(false);
  const [comboLabOpen, setComboLabOpen] = useState(false);
  const [almanacOpen, setAlmanacOpen] = useState(false);
  const [activeCharacterEp, setActiveCharacterEp] = useState<CharacterDialogEpisode | null>(null);
  const [characterReply, setCharacterReply] = useState<string | null>(null);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [logCopied, setLogCopied] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'warn' } | null>(null);

  const speedBeforeAutoPauseRef = useRef<0 | 1 | 2 | 4 | null>(null);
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
  }, [
    gameState,
    effectiveStoryQueue,
    meta.discoveredSynergies,
    meta.unlockedAchievements,
    updateMeta,
    refreshSlots,
  ]);

  // Main simulation tick loop
  const speed = gameState?.speed ?? 0;
  const phase = gameState?.phase ?? 'menu';
  const hasStoryModal = effectiveStoryQueue.length > 0;
  const isOverlayPaused =
    hasStoryModal || menuOpen || analyticsOpen || codexOpen || creditsOpen || saveModalOpen;

  useEffect(() => {
    if (phase !== 'playing' || speed === 0 || isOverlayPaused) {
      return;
    }

    const baseMs = BASE_TICK_MS[speed as 1 | 2 | 4] ?? 1100;
    const intervalMs = Math.max(120, Math.round(baseMs * ANIM_SPEED_MULT[meta.settings.animSpeed]));

    const id = window.setInterval(() => {
      setGameState((prev) => {
        if (
          !prev ||
          prev.phase !== 'playing' ||
          prev.speed === 0 ||
          prev.activeEvent ||
          (prev.storyQueue && prev.storyQueue.length > 0)
        ) {
          return prev;
        }
        return advanceDay(prev);
      });
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [phase, speed, isOverlayPaused, meta.settings.animSpeed]);

  const handleChangeSpeed = useCallback(
    (nextSpeed: 0 | 1 | 2 | 4) => {
      if (isUpgradeTab(activeTab)) {
        if (nextSpeed === 0) {
          // Explicit pause inside an upgrade tab keeps the game paused on return to map
          setAutoPauseActive(false);
          speedBeforeAutoPauseRef.current = 0;
        } else {
          // Explicit play/fast-forward inside an upgrade tab overrides auto-pause for this visit
          setAutoPauseActive(false);
          speedBeforeAutoPauseRef.current = null;
        }
      }
      setGameState((prev) => (prev ? { ...prev, speed: nextSpeed } : prev));
    },
    [activeTab]
  );

  const handleChangeTab = useCallback(
    (nextTab: ViewTab) => {
      if (nextTab === 'analytics') {
        setAnalyticsOpen(true);
        return;
      }
      if (nextTab === activeTab) {
        return;
      }

      const wasUpgrade = isUpgradeTab(activeTab);
      const willBeUpgrade = isUpgradeTab(nextTab);

      if (!wasUpgrade && willBeUpgrade) {
        const autoPauseEnabled = meta.settings.autoPauseInUpgradeTabs !== false;
        if (autoPauseEnabled && gameState?.phase === 'playing') {
          if (gameState.speed > 0) {
            speedBeforeAutoPauseRef.current = gameState.speed;
            setAutoPauseActive(true);
            setGameState((prev) =>
              prev && prev.phase === 'playing' ? { ...prev, speed: 0 } : prev
            );
          } else {
            // Already manually paused before opening upgrade tab: keep paused on return
            speedBeforeAutoPauseRef.current = 0;
            setAutoPauseActive(false);
          }
        } else {
          speedBeforeAutoPauseRef.current = null;
          setAutoPauseActive(false);
        }
      } else if (wasUpgrade && nextTab === 'map') {
        const savedSpeed = speedBeforeAutoPauseRef.current;
        if (autoPauseActive && savedSpeed !== null && savedSpeed > 0) {
          setGameState((prev) =>
            prev && prev.phase === 'playing' && prev.speed === 0
              ? { ...prev, speed: savedSpeed }
              : prev
          );
        }
        setAutoPauseActive(false);
        speedBeforeAutoPauseRef.current = null;
      }

      setActiveTab(nextTab);
    },
    [activeTab, autoPauseActive, gameState, meta.settings.autoPauseInUpgradeTabs]
  );

  // Spacebar pause/resume, F9 TelemetryDrawer, Escape top-layer close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault();
        soundEngine.playClick();
        setTelemetryOpen((prev) => !prev);
        return;
      }
      if (e.key === 'Escape') {
        if (telemetryOpen) {
          e.preventDefault();
          setTelemetryOpen(false);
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
      if (!gameState || gameState.phase !== 'playing' || isOverlayPaused) return;
      e.preventDefault();
      soundEngine.playClick();
      handleChangeSpeed(gameState.speed === 0 ? 1 : 0);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    gameState,
    telemetryOpen,
    analyticsOpen,
    creditsOpen,
    codexOpen,
    saveModalOpen,
    menuOpen,
    isOverlayPaused,
    handleChangeSpeed,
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
    (
      companyName: string,
      difficulty: DifficultyId,
      sandboxMood: SandboxMood = 'freies_imperium',
      startScenario: StartScenarioId = 'bodenstaendig'
    ) => {
      const next = createNewGameState(companyName, difficulty, sandboxMood, startScenario);
      setGameState(next);
      setActiveTab('map');
      setAutoPauseActive(false);
      speedBeforeAutoPauseRef.current = null;
      setSelectedRegionId(null);
      setFocusNodeId(null);
      setMenuOpen(false);
      setAnalyticsOpen(false);
      setCreditsOpen(false);
      setMissionBoardOpen(false);
      setComboLabOpen(false);
      setAlmanacOpen(false);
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
      handleChangeTab(tab);
      setFocusNodeId(nodeId);
    },
    [handleChangeTab]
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
          'Dieser Spielstand stammt aus einer älteren Kartenversion und ist mit v4.0 nicht kompatibel.',
          'warn'
        );
        return;
      }
      setGameState({ ...loaded, speed: loaded.phase === 'playing' ? 0 : loaded.speed });
      setActiveTab('map');
      setAutoPauseActive(false);
      speedBeforeAutoPauseRef.current = null;
      setSelectedRegionId(loaded.hqRegionId);
      setFocusNodeId(null);
      setMenuOpen(false);
      setAnalyticsOpen(false);
      setCreditsOpen(false);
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
    setAutoPauseActive(false);
    speedBeforeAutoPauseRef.current = null;
    setMenuOpen(false);
    setAnalyticsOpen(false);
    setSaveModalOpen(false);
    setCodexOpen(false);
    setCreditsOpen(false);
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

  const handleToggleAutoPause = useCallback(() => {
    soundEngine.playClick();
    updateMeta((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        autoPauseInUpgradeTabs: prev.settings.autoPauseInUpgradeTabs === false,
      },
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

  return (
    <div
      className={`flex h-screen w-screen flex-col overflow-hidden overscroll-none bg-slate-950 text-slate-100 ${highContrastClass}`}
    >
      {/* Top Minimalist Bar (~44px) */}
      <HudBar
        state={gameState}
        activeTab={activeTab}
        buyableCounts={buyableCounts}
        isAutoPaused={autoPauseActive && isUpgradeTab(activeTab) && gameState.speed === 0}
        onChangeTab={handleChangeTab}
        onChangeSpeed={handleChangeSpeed}
        onOpenMenu={() => setMenuOpen(true)}
        onOpenComboLab={() => setComboLabOpen(true)}
        onOpenAlmanac={() => setAlmanacOpen(true)}
      />

      {/* Main Content Area (80%+ Canvas) */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        {activeTab === 'map' && (
          <>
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
          </>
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
      </main>

      {/* Subtle Floating Auto-Fading News Toast + Archive + Gäste-Stimmen */}
      <NewsTicker news={gameState.news} reviews={gameState.reviews} />

      {/* Bottom Minimalist Status Bar (~40px) */}
      <BottomStatusBar state={gameState} />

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

              {/* Auto-Pause in Upgrade-Tabs Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={meta.settings.autoPauseInUpgradeTabs !== false}
                onClick={handleToggleAutoPause}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-900/60 px-3.5 py-2.5 text-left text-sm font-medium text-slate-200 transition hover:border-slate-700"
              >
                <span className="flex items-center gap-3">
                  <Pause
                    className={`h-4 w-4 shrink-0 ${
                      meta.settings.autoPauseInUpgradeTabs !== false
                        ? 'text-amber-400'
                        : 'text-slate-500'
                    }`}
                  />
                  <span>In Upgrade-Tabs pausieren</span>
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    meta.settings.autoPauseInUpgradeTabs !== false
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {meta.settings.autoPauseInUpgradeTabs !== false ? 'An' : 'Aus'}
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
            handleChangeTab(tab);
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
            setGameState(createNewGameState(gameState.companyName, gameState.difficulty));
            setActiveTab('map');
            setAutoPauseActive(false);
            speedBeforeAutoPauseRef.current = null;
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
