import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  Compass,
  Copy,
  Download,
  Flag,
  FlaskConical,
  Home,
  Map as MapIcon,
  Monitor,
  Moon,
  Newspaper,
  Pause,
  Play,
  Save,
  Scale,
  Sparkles,
  Sun,
  Terminal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatHeadlineForPlayer } from './engine/auditFormatter';
import { ALL_NODES } from './data';
import { TOUR_MAP } from './data/tourSteps';
import { checkNodePurchase, isNodeVisibleInFog } from './engine/gearEngine';
import { buildFacilityAtCell } from './engine/expansion';
import { computeEffectivePaused, type ActiveView } from './engine/pauseState';
import { computeUiLayerInteraction } from './engine/uiTransition';
import {
  advanceDay,
  assignFacilitySpecialization,
  claimRegionMilestone,
  createNewGameState,
  demolishFacility,
  dismissPathReveal,
  dismissStoryModal,
  executeInfLobbying,
  executeRegionalCoup,
  installFacilityModule,
  purchaseNode,
  removeFacilityModule,
  renameFacility,
  resolveActiveEvent,
  resolveEnforcementNotice,
  selectHqAtCell,
  setRegionPrice,
  startPreventionMeasure,
  toggleAutoExpansionPaused,
  toggleMilestonePopups,
  upgradeFacilityTier,
  upgradeFacilitiesBulkInRegion,
  rollOutLaunderingNetwork,
} from './engine/simulation';
import { soundEngine } from './engine/sound';
import {
  deleteSave,
  getSaveSlots,
  loadGame,
  loadPersistentMeta,
  migrateLoadedState,
  resetAllStorage,
  saveGame,
  savePersistentMeta,
} from './engine/storage';
import {
  deleteCloudSave,
  fetchCloudOverview,
  loadCloudSave,
  mergePersistentMeta,
  mergeSaveSlots,
  uploadCloudMeta,
  uploadCloudSave,
} from './engine/cloudStorage';
import {
  buildRunChronicleSummary,
  computeSuppenaura,
} from './engine/chronicleEngine';
import { submitRunAuraXp } from './services/sidequestBridge';
import { ssoClient, type SSOUser } from './services/sso';
import {
  exportTelemetryJson,
  formatTelemetryMarkdown,
  recordTelemetryAction,
  recordTelemetryPopup,
} from './engine/telemetryLogger';
import { INTEL_REVEAL_NODE_IDS, resolveIntelState } from './engine/intelEngine';
import { ensureRunId, uploadTelemetry } from './engine/telemetrySync';
import { getNearestRegionId } from './engine/worldGrid';
import {
  acceptMission,
  cancelMission,
  launchMissionRocket,
  togglePauseMission,
  toggleRocketChecklistItem,
} from './engine/missionEngine';
import { renameComboSoup, rerollComboSoupName } from './engine/comboLabEngine';
import { GOVERNANCE_MEASURE_DEFS } from './engine/chaosEngine';
import { applyCharacterChoice, pickCharacterEpisode } from './engine/characterEngine';
import {
  AGB_VERSION,
  APP_VERSION,
  type CharacterDialogEpisode,
  type CharacterId,
  type FacilityModuleId,
  type FacilitySpecializationId,
  type GameSettings,
  type GameState,
  type GovernanceMeasureId,
  type PersistentMeta,
  type RunSummaryState,
  type SaveSlotMeta,
  type StoryModalItem,
  type ThemePreference,
} from './types/game';
import { applyThemeToDocument, type ResolvedTheme } from './engine/theme';
import { AlmanacModal } from './components/AlmanacModal';
import { ChaosArcModal, CharacterDialogModal } from './components/CharacterDialogModal';
import { CodexModal } from './components/CodexModal';
import { ComboLabModal } from './components/ComboLabModal';
import { EndScreenModal } from './components/EndScreenModal';
import { HexSkillTree } from './components/HexSkillTree';
import { BottomStatusBar, HudBar } from './components/HudBar';
import { FinanceQuickPopover, OversightQuickPopover } from './components/HudPopovers';
import { SandboxTelemetryDrawer } from './components/SandboxTelemetryDrawer';
import { LegalModal, type LegalTab } from './components/LegalModal';
import { MainMenu } from './components/MainMenu';
import { MapCreditsModal } from './components/MapCreditsModal';
import { MissionBoardModal } from './components/MissionBoardModal';
import { MissionDock } from './components/MissionDock';
import { NewsTicker } from './components/NewsTicker';
import { PathRevealSpotlight } from './components/PathRevealSpotlight';
import { StoryModal } from './components/StoryModal';
import { SynergyBottomSheet } from './components/SynergyBottomSheet';
import { TelemetryDrawer } from './components/TelemetryDrawer';
import { TourMenuModal } from './components/TourMenuModal';
import { TourSpotlight } from './components/TourSpotlight';
import { WorldMap } from './components/WorldMap';

// Aligned with v5 save schema (mirror of storage.ts SUPPORTED_SAVE_VERSION)
const SUPPORTED_SAVE_VERSION = 5;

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
  const [revealCardHeight, setRevealCardHeight] = useState<number>(220);
  const [synergySheetHeight, setSynergySheetHeight] = useState<number>(240);
  const [revealReturnToken, setRevealReturnToken] = useState<number>(0);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    applyThemeToDocument(meta.settings.theme ?? 'dark')
  );
  const [userPaused, setUserPaused] = useState<boolean>(false);
  const [userSpeed, setUserSpeed] = useState<1 | 2 | 4>(1);
  const [selectedRegionId, setSelectedRegionId] = useState<string | null>(null);
  const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(null);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [financeOpen, setFinanceOpen] = useState(false);
  const [oversightOpen, setOversightOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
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
  const [tourMenuOpen, setTourMenuOpen] = useState(false);
  const [activeTourId, setActiveTourId] = useState<string | null>(null);
  const [legalOpen, setLegalOpen] = useState(false);
  const [legalInitialTab, setLegalInitialTab] = useState<LegalTab>('impressum');
  const [legalRequireAcceptance, setLegalRequireAcceptance] = useState(false);
  const [endConfirmOpen, setEndConfirmOpen] = useState(false);
  const [pendingNewGameName, setPendingNewGameName] = useState<string | null>(null);
  const [telemetrySyncStatus, setTelemetrySyncStatus] = useState<{
    lastSyncedAt: string | null;
    syncing: boolean;
    lastError: string | null;
  }>({ lastSyncedAt: null, syncing: false, lastError: null });
  const [logCopied, setLogCopied] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'warn' } | null>(null);
  const [ssoUser, setSsoUser] = useState<SSOUser | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>(
    'idle'
  );

  const gameStateRef = useRef<GameState | null>(null);
  gameStateRef.current = gameState;
  const metaRef = useRef<PersistentMeta>(meta);
  metaRef.current = meta;
  const ssoUserRef = useRef<SSOUser | null>(null);
  ssoUserRef.current = ssoUser;
  const cloudSlotsRef = useRef<SaveSlotMeta[]>([]);
  const lastCloudAutosaveAtRef = useRef<number>(0);
  const activePlaySecondsRef = useRef<number>(0);
  const revealOriginViewRef = useRef<ActiveView | null>(null);
  const synergyOriginViewRef = useRef<ActiveView | null>(null);

  const lastSavedDayRef = useRef<number>(-1);
  const lastSyncedDayRef = useRef<number>(-1);
  const lastSyncedChaosIdRef = useRef<string | null>(null);
  const lastSyncedVictoryRef = useRef<boolean>(false);
  const autoStartedQuickstartRef = useRef<boolean>(false);
  const lastPhaseRef = useRef<GameState['phase'] | null>(null);
  const lastStoryIdRef = useRef<string | null>(null);
  const lastRevealIdRef = useRef<string | null>(null);
  const popupOpenedAtRef = useRef<Record<string, number>>({});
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

  // Sync Editorial theme preference (dark / light / system) and listen for OS changes
  useEffect(() => {
    const pref: ThemePreference = meta.settings.theme ?? 'dark';
    setResolvedTheme(applyThemeToDocument(pref));
    if (pref !== 'system' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => setResolvedTheme(applyThemeToDocument('system'));
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [meta.settings.theme]);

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

  // Helper to update meta and persist (plus optional D1 cloud sync)
  const updateMeta = useCallback((updater: (prev: PersistentMeta) => PersistentMeta) => {
    setMeta((prev) => {
      const next = updater(prev);
      savePersistentMeta(next);
      const token = ssoUserRef.current ? ssoClient.getToken() : null;
      if (token) {
        void uploadCloudMeta(token, next);
      }
      return next;
    });
  }, []);

  const refreshSlots = useCallback(() => {
    const localSlots = getSaveSlots();
    setSaveSlots(mergeSaveSlots(localSlots, cloudSlotsRef.current));
  }, []);

  const syncCloudSave = useCallback(
    async (slot: string, state: GameState, force = false) => {
      if (!ssoUserRef.current) return;
      const token = ssoClient.getToken();
      if (!token) return;

      const now = Date.now();
      if (!force && slot === 'autosave' && now - lastCloudAutosaveAtRef.current < 60_000) {
        return;
      }
      if (slot === 'autosave') {
        lastCloudAutosaveAtRef.current = now;
      }

      setCloudSyncStatus('syncing');
      const savedAt = new Date().toISOString();
      const ok = await uploadCloudSave(token, slot, state, savedAt);
      if (ok) {
        const entry: SaveSlotMeta = {
          slot,
          exists: true,
          version: state.version,
          companyName: state.companyName,
          day: state.day,
          globalMarketShare: state.globalMarketShare,
          authoritiesLevel: state.authoritiesLevel,
          difficulty: state.difficulty,
          gameMode: state.gameMode ?? 'standard',
          savedAt,
          source: 'cloud',
        };
        cloudSlotsRef.current = [
          ...cloudSlotsRef.current.filter((c) => c.slot !== slot),
          entry,
        ];
        setCloudSyncStatus('synced');
      } else {
        setCloudSyncStatus('error');
      }
    },
    []
  );

  // Suppenstudios ID (SSO) bootstrap & initial cloud sync
  useEffect(() => {
    let cancelled = false;
    const initSso = async () => {
      const token = ssoClient.handleCallback();
      if (!token) return;
      const user = await ssoClient.fetchCurrentUser();
      if (cancelled || !user) return;
      setSsoUser(user);
      ssoUserRef.current = user;

      setCloudSyncStatus('syncing');
      const overview = await fetchCloudOverview(token);
      if (cancelled) return;
      if (!overview) {
        setCloudSyncStatus('error');
        return;
      }

      cloudSlotsRef.current = overview.slots;
      const localSlots = getSaveSlots();
      setSaveSlots(mergeSaveSlots(localSlots, overview.slots));

      if (overview.meta) {
        const merged = mergePersistentMeta(metaRef.current, overview.meta);
        savePersistentMeta(merged);
        setMeta(merged);
      } else {
        void uploadCloudMeta(token, metaRef.current);
      }
      setCloudSyncStatus('synced');
    };
    void initSso();
    return () => {
      cancelled = true;
    };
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

  const activeSynergyStory = useMemo<StoryModalItem | null>(() => {
    const front = effectiveStoryQueue[0];
    return front && front.kind === 'synergy' ? front : null;
  }, [effectiveStoryQueue]);

  useEffect(() => {
    if (!activeSynergyStory) {
      if (synergyOriginViewRef.current !== null) {
        const origin = synergyOriginViewRef.current;
        synergyOriginViewRef.current = null;
        const nextFront = effectiveStoryQueue[0];
        // Restore origin view only when no path reveal or another synergy needs the HexSkillTree
        if (origin !== activeView && !gameState?.pendingPathReveals?.length && nextFront?.kind !== 'synergy') {
          setActiveView(origin);
        }
      }
      return;
    }
    if (synergyOriginViewRef.current === null) {
      synergyOriginViewRef.current = activeView;
    }
    if (activeView !== 'upgrades') {
      setActiveView('upgrades');
    }
  }, [activeSynergyStory, activeView, effectiveStoryQueue, gameState?.pendingPathReveals?.length]);

  const activePathReveal = useMemo(() => {
    if (!gameState || gameState.phase !== 'playing') return null;
    if (effectiveStoryQueue.length > 0) return null;
    return gameState.pendingPathReveals?.[0] ?? null;
  }, [gameState, effectiveStoryQueue.length]);

  useEffect(() => {
    if (!activePathReveal) {
      lastRevealIdRef.current = null;
      return;
    }
    if (revealOriginViewRef.current === null) {
      revealOriginViewRef.current = activeView;
    }
    if (activeView !== 'upgrades') {
      setActiveView('upgrades');
    }
    if (lastRevealIdRef.current !== activePathReveal.id) {
      lastRevealIdRef.current = activePathReveal.id;
      popupOpenedAtRef.current[`reveal:${activePathReveal.id}`] = Date.now();
      soundEngine.playSynergy();
    }
  }, [activePathReveal, activeView]);

  // Helper to upload telemetry to Cloudflare D1 without blocking gameplay
  const runTelemetrySync = useCallback(
    async (
      targetState: GameState,
      reason: string,
      opts?: { manual?: boolean; useBeacon?: boolean }
    ) => {
      const currentMeta = metaRef.current;
      if (currentMeta.acceptedAgbVersion !== AGB_VERSION || currentMeta.telemetryOptOut === true) {
        if (opts?.manual) {
          showToast('Telemetrie ist deaktiviert (Opt-Out oder AGB ausstehend).', 'warn');
        }
        return;
      }
      if (!opts?.useBeacon) {
        setTelemetrySyncStatus((prev) => ({ ...prev, syncing: true, lastError: null }));
      }
      const res = await uploadTelemetry(
        targetState,
        currentMeta,
        reason,
        Boolean(opts?.useBeacon)
      );
      if (opts?.useBeacon) return;
      if (res.ok) {
        setTelemetrySyncStatus({
          lastSyncedAt: new Date().toISOString(),
          syncing: false,
          lastError: null,
        });
        if (opts?.manual) {
          showToast('Telemetrie an Suppenstudios gesendet.');
        }
      } else {
        setTelemetrySyncStatus((prev) => ({
          ...prev,
          syncing: false,
          lastError: res.error ?? 'sync_failed',
        }));
        if (opts?.manual) {
          showToast(`Sync fehlgeschlagen: ${res.error ?? 'Netzwerkfehler'}`, 'warn');
        }
      }
    },
    [showToast]
  );

  // Best-effort beacon upload when closing or hiding the page
  useEffect(() => {
    const onPageHide = () => {
      const gs = gameStateRef.current;
      if (!gs || gs.phase !== 'playing') return;
      void uploadTelemetry(gs, metaRef.current, 'pagehide', true);
    };
    window.addEventListener('pagehide', onPageHide);
    return () => window.removeEventListener('pagehide', onPageHide);
  }, []);

  // Track open timestamps for popup dwellMs telemetry
  useEffect(() => {
    const now = Date.now();
    const topStory = effectiveStoryQueue[0] ?? null;
    if (topStory) {
      const key = `story:${topStory.id}`;
      if (!popupOpenedAtRef.current[key]) {
        popupOpenedAtRef.current[key] = now;
      }
    }
    if (gameState?.activeEvent) {
      const key = `event:${gameState.activeEvent.id}`;
      if (!popupOpenedAtRef.current[key]) {
        popupOpenedAtRef.current[key] = now;
      }
    }
    if (activeCharacterEp) {
      const key = `char:${activeCharacterEp.id}`;
      if (!popupOpenedAtRef.current[key]) {
        popupOpenedAtRef.current[key] = now;
      }
    }
    const activeEnforcementId =
      gameState?.activeEnforcementNotice?.id ?? gameState?.activeChaosArc?.id ?? null;
    if (activeEnforcementId) {
      const key = `chaos:${activeEnforcementId}`;
      if (!popupOpenedAtRef.current[key]) {
        popupOpenedAtRef.current[key] = now;
      }
    }
  }, [
    effectiveStoryQueue,
    gameState?.activeEvent,
    gameState?.activeChaosArc,
    gameState?.activeEnforcementNotice,
    activeCharacterEp,
  ]);

  const consumeDwellMs = useCallback((key: string): number | undefined => {
    const started = popupOpenedAtRef.current[key];
    if (!started) return undefined;
    delete popupOpenedAtRef.current[key];
    return Math.max(0, Date.now() - started);
  }, []);

  // Auto-start quickstart spotlight tour once on first gameplay entry
  useEffect(() => {
    if (!gameState || gameState.phase !== 'playing') return;
    if (autoStartedQuickstartRef.current) return;
    if (meta.completedTours?.includes('quickstart')) return;
    if (legalOpen || activeTourId) return;
    if (
      effectiveStoryQueue.length > 0 ||
      gameState.activeChaosArc ||
      gameState.activeEnforcementNotice ||
      activeCharacterEp
    )
      return;

    autoStartedQuickstartRef.current = true;
    setActiveTourId('quickstart');
  }, [
    gameState,
    meta.completedTours,
    legalOpen,
    activeTourId,
    effectiveStoryQueue.length,
    activeCharacterEp,
  ]);

  // Sync discovered synergies, achievements, story chimes, autosave, D1 telemetry & win counters
  useEffect(() => {
    if (!gameState) return;
    const prevPhase = lastPhaseRef.current;
    lastPhaseRef.current = gameState.phase;

    if (
      prevPhase === 'playing' &&
      (gameState.phase === 'victory' || gameState.phase === 'defeat')
    ) {
      if (gameState.phase === 'victory') {
        soundEngine.playVictory();
      } else {
        soundEngine.playDefeat();
      }
      const endedKind: RunSummaryState['endedKind'] =
        gameState.phase === 'victory'
          ? gameState.victoryKind === 'world_dictatorship'
            ? 'world_dictatorship'
            : 'victory'
          : 'defeat';
      const ensuredRunId = ensureRunId(gameState);
      const stateWithRunId: GameState = {
        ...gameState,
        runId: ensuredRunId,
      };
      const summary =
        stateWithRunId.runSummary ?? buildRunChronicleSummary(stateWithRunId, endedKind);
      const finalized: GameState =
        stateWithRunId.runSummary && stateWithRunId.runId === gameState.runId
          ? stateWithRunId
          : { ...stateWithRunId, runSummary: summary };
      if (!gameState.runSummary || gameState.runId !== ensuredRunId) {
        setGameState(finalized);
      }
      saveGame('autosave', finalized);
      void syncCloudSave('autosave', finalized, true);
      refreshSlots();
      void dispatchRunXpTransfer(finalized, summary);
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
      void syncCloudSave('autosave', gameState, false);
      refreshSlots();
    }

    // D1 auto-sync every 25 days, on Chaos Arc start, and on globalVictoryReached
    if (gameState.phase === 'playing') {
      if (
        gameState.day > 0 &&
        gameState.day % 25 === 0 &&
        gameState.day !== lastSyncedDayRef.current
      ) {
        lastSyncedDayRef.current = gameState.day;
        void runTelemetrySync(gameState, `day_${gameState.day}`);
      }

      const chaosId =
        gameState.activeEnforcementNotice?.id ?? gameState.activeChaosArc?.id ?? null;
      if (chaosId && chaosId !== lastSyncedChaosIdRef.current) {
        lastSyncedChaosIdRef.current = chaosId;
        void runTelemetrySync(gameState, `chaos_${chaosId}`);
      } else if (!chaosId) {
        lastSyncedChaosIdRef.current = null;
      }

      const victoryNow = Boolean(gameState.globalVictoryReached);
      if (victoryNow && !lastSyncedVictoryRef.current) {
        lastSyncedVictoryRef.current = true;
        void runTelemetrySync(gameState, 'global_victory');
      } else if (!victoryNow) {
        lastSyncedVictoryRef.current = false;
      }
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
    runTelemetrySync,
    syncCloudSave,
  ]);

  // Centralized Pause State Machine (Single Source of Truth)
  const phase = gameState?.phase ?? 'menu';
  const hasActiveModal =
    menuOpen ||
    financeOpen ||
    oversightOpen ||
    codexOpen ||
    creditsOpen ||
    saveModalOpen ||
    missionBoardOpen ||
    comboLabOpen ||
    almanacOpen ||
    newsArchiveOpen ||
    tourMenuOpen ||
    endConfirmOpen;

  const isSimulationEffectivelyPaused = computeEffectivePaused({
    userPaused,
    activeView,
    hasActiveEvent: Boolean(gameState?.activeEvent),
    hasActiveChaosArc: Boolean(
      gameState?.activeChaosArc || gameState?.activeEnforcementNotice
    ),
    hasActiveCharacterDialog: Boolean(activeCharacterEp),
    hasActiveStoryPopup: effectiveStoryQueue.length > 0,
    hasPendingPathReveal: Boolean(gameState?.pendingPathReveals?.length),
    hasActiveModal,
    tourActive: Boolean(activeTourId),
    legalOpen,
  });

  const uiLayer = computeUiLayerInteraction({
    phase,
    activeView,
    hasActiveModal,
    hasActiveStoryPopup: effectiveStoryQueue.length > 0,
    hasActiveCharacterDialog: Boolean(activeCharacterEp),
    hasActiveChaosArc: Boolean(
      gameState?.activeChaosArc || gameState?.activeEnforcementNotice
    ),
    hasPendingPathReveal: Boolean(activePathReveal),
    tourActive: Boolean(activeTourId),
    tourMenuOpen,
    legalOpen,
    telemetryOpen,
  });

  // Active playtime XP: award +15 XP every 5 minutes of unpaused play (no achievement XP)
  useEffect(() => {
    if (!ssoUser || phase !== 'playing' || isSimulationEffectivelyPaused) {
      return;
    }

    const timer = window.setInterval(() => {
      activePlaySecondsRef.current += 1;
      if (activePlaySecondsRef.current > 0 && activePlaySecondsRef.current % 300 === 0) {
        const now = new Date();
        const dateKey = now.toISOString().slice(0, 10);
        const bucket = Math.floor(Date.now() / 300_000);
        const refId = `suppe_inc_play_${dateKey}_${bucket}`;
        void ssoClient.awardPlaytimeXp(15, 'Suppe Inc. Spielzeit (5 Min.)', refId);
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [ssoUser, phase, isSimulationEffectivelyPaused]);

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
        if (e.defaultPrevented) return;
        if (legalOpen) {
          if (!legalRequireAcceptance) {
            e.preventDefault();
            setLegalOpen(false);
          }
          return;
        }
        if (tourMenuOpen) {
          e.preventDefault();
          setTourMenuOpen(false);
          return;
        }
        if (telemetryOpen) {
          e.preventDefault();
          setTelemetryOpen(false);
          return;
        }
        if (endConfirmOpen) {
          e.preventDefault();
          setEndConfirmOpen(false);
          return;
        }
        if (newsArchiveOpen) {
          e.preventDefault();
          setNewsArchiveOpen(false);
          return;
        }
        if (oversightOpen) {
          e.preventDefault();
          setOversightOpen(false);
          return;
        }
        if (financeOpen) {
          e.preventDefault();
          setFinanceOpen(false);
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
        if (
          activeView === 'upgrades' &&
          !activeTourId &&
          effectiveStoryQueue.length === 0 &&
          !activeCharacterEp &&
          !activePathReveal &&
          !gameState?.activeChaosArc &&
          !gameState?.activeEnforcementNotice &&
          gameState?.phase === 'playing'
        ) {
          e.preventDefault();
          soundEngine.playClick();
          setActiveView('map');
          return;
        }
      }

      if (!isTyping && !e.defaultPrevented && uiLayer.appViewShortcutsEnabled) {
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
      if (activeView !== 'map' || !uiLayer.appViewShortcutsEnabled) {
        return;
      }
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
    financeOpen,
    oversightOpen,
    creditsOpen,
    codexOpen,
    missionBoardOpen,
    comboLabOpen,
    almanacOpen,
    saveModalOpen,
    menuOpen,
    tourMenuOpen,
    legalOpen,
    legalRequireAcceptance,
    activeTourId,
    hasActiveModal,
    effectiveStoryQueue.length,
    activePathReveal,
    activeCharacterEp,
    uiLayer.appViewShortcutsEnabled,
  ]);

  // Compute total buyable upgrades across the single 1-tab canvas (strictly matching fog visibility)
  const buyableCount = useMemo<number>(() => {
    if (!gameState) return 0;
    return ALL_NODES.filter(
      (n) => isNodeVisibleInFog(gameState, n) && checkNodePurchase(gameState, n.id).canBuy
    ).length;
  }, [gameState]);

  // Internal helper to initialize a fresh game with guaranteed runId
  const launchFreshGame = useCallback(
    (companyName: string, logAgbAccepted = false) => {
      const created = createNewGameState(companyName);
      const runId = ensureRunId(created);
      let next: GameState = {
        ...created,
        runId,
        telemetry: {
          ...created.telemetry,
          runId,
        },
      };
      if (logAgbAccepted) {
        const telWithAction = recordTelemetryAction(
          next,
          'LEGAL',
          `AGB v${AGB_VERSION} akzeptiert.`
        );
        next = { ...next, telemetry: telWithAction };
        next = {
          ...next,
          telemetry: recordTelemetryPopup(next, {
            category: 'legal',
            popupId: `agb_v${AGB_VERSION}`,
            title: `AGB v${AGB_VERSION} akzeptiert`,
            chosenOptionId: 'accept',
          }),
        };
      }
      setGameState(next);
      setActiveView('map');
      revealOriginViewRef.current = null;
      setUserPaused(false);
      setUserSpeed(1);
      setSelectedRegionId(null);
      setSelectedFacilityId(null);
      setFocusNodeId(null);
      setMenuOpen(false);
      setFinanceOpen(false);
      setOversightOpen(false);
      setCodexOpen(false);
      setSaveModalOpen(false);
      setCreditsOpen(false);
      setTelemetryOpen(false);
      setMissionBoardOpen(false);
      setComboLabOpen(false);
      setAlmanacOpen(false);
      setNewsArchiveOpen(false);
      setTourMenuOpen(false);
      setActiveTourId(null);
      setActiveCharacterEp(null);
      setCharacterReply(null);
      setLegalOpen(false);
      setLegalRequireAcceptance(false);
      setPendingNewGameName(null);
      lastSavedDayRef.current = -1;
      lastSyncedDayRef.current = -1;
      lastSyncedChaosIdRef.current = null;
      lastSyncedVictoryRef.current = false;
      autoStartedQuickstartRef.current = false;
      updateMeta((prev) => ({ ...prev, gamesPlayed: prev.gamesPlayed + 1 }));
    },
    [updateMeta]
  );

  // Actions
  const handleStartNewGame = useCallback(
    (companyName: string) => {
      if (metaRef.current.acceptedAgbVersion !== AGB_VERSION) {
        setPendingNewGameName(companyName);
        setLegalInitialTab('agb');
        setLegalRequireAcceptance(true);
        setLegalOpen(true);
        return;
      }
      launchFreshGame(companyName, false);
    },
    [launchFreshGame]
  );

  const handleOpenLegal = useCallback((tab: LegalTab) => {
    setLegalInitialTab(tab);
    setLegalRequireAcceptance(false);
    setLegalOpen(true);
  }, []);

  const handleAcceptAgb = useCallback(() => {
    const acceptedAt = new Date().toISOString();
    updateMeta((prev) => ({
      ...prev,
      acceptedAgbVersion: AGB_VERSION,
      acceptedAgbAt: acceptedAt,
    }));
    setLegalOpen(false);
    setLegalRequireAcceptance(false);
    const pending = pendingNewGameName;
    setPendingNewGameName(null);
    if (pending !== null) {
      launchFreshGame(pending, true);
      showToast(`AGB v${AGB_VERSION} akzeptiert – los geht’s!`);
      return;
    }
    setGameState((prev) => {
      if (!prev) return prev;
      const withAct = recordTelemetryAction(prev, 'LEGAL', `AGB v${AGB_VERSION} akzeptiert.`);
      return {
        ...prev,
        telemetry: recordTelemetryPopup(
          { ...prev, telemetry: withAct },
          {
            category: 'legal',
            popupId: `agb_v${AGB_VERSION}`,
            title: `AGB v${AGB_VERSION} akzeptiert`,
            chosenOptionId: 'accept',
          }
        ),
      };
    });
    showToast(`AGB v${AGB_VERSION} akzeptiert.`);
  }, [updateMeta, pendingNewGameName, launchFreshGame, showToast]);

  const handleConfirmHq = useCallback(
    (gx: number, gy: number, exactLonLat?: { lon: number; lat: number }) => {
      const regionId = getNearestRegionId(gx, gy);
      setGameState((prev) => {
        if (!prev) return prev;
        const next = selectHqAtCell(prev, gx, gy, exactLonLat);
        saveGame('autosave', next);
        return next;
      });
      setSelectedRegionId(regionId);
      setSelectedFacilityId(null);
      soundEngine.playCash();
      refreshSlots();
      showToast('Hauptquartier eröffnet! Der erste Kessel dampft.');
    },
    [refreshSlots, showToast]
  );

  const handleBuildFacility = useCallback(
    (
      gx: number,
      gy: number,
      tierKey: string,
      exactLonLat?: { lon: number; lat: number }
    ) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const res = buildFacilityAtCell(prev, gx, gy, tierKey, false, exactLonLat);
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

  const handleUpgradeFacility = useCallback(
    (facilityId: string) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const res = upgradeFacilityTier(prev, facilityId);
        if (!res.ok) {
          soundEngine.playWarning();
          showToast(res.error ?? 'Upgrade nicht möglich.', 'warn');
          return prev;
        }
        soundEngine.playCash();
        showToast('Filiale aufgewertet!');
        return res.state;
      });
    },
    [showToast]
  );

  const handleBulkUpgradeFacilities = useCallback(
    (regionId: string, tierKey: string) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const res = upgradeFacilitiesBulkInRegion(prev, regionId, tierKey);
        if (!res.ok) {
          soundEngine.playWarning();
          showToast(res.error ?? 'Sammel-Ausbau nicht möglich.', 'warn');
          return prev;
        }
        soundEngine.playCash();
        showToast(`${res.upgradedCount}× Filialen im Land aufgewertet!`);
        return res.state;
      });
    },
    [showToast]
  );

  const handleAutoBuildLaundering = useCallback(() => {
    setGameState((prev) => {
      if (!prev) return prev;
      const res = rollOutLaunderingNetwork(prev);
      if (!res.ok) {
        soundEngine.playWarning();
        showToast(res.error ?? 'Auto-Ausbau nicht möglich.', 'warn');
        return prev;
      }
      soundEngine.playCash();
      const parts: string[] = [];
      if (res.specsAdded > 0) parts.push(`${res.specsAdded}× Waschküche`);
      if (res.safesAdded > 0) parts.push(`${res.safesAdded}× Safe`);
      showToast(
        `${parts.join(' + ')} gebaut (+${res.addedCapacityPerDay} €/T.)${
          res.covered ? ' — Stau gedeckt!' : ' — Budget erschöpft, noch Teil-Stau.'
        }`
      );
      return res.state;
    });
  }, [showToast]);

  const handleDemolishFacility = useCallback(
    (facilityId: string) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const res = demolishFacility(prev, facilityId);
        if (!res.ok) {
          soundEngine.playWarning();
          showToast(res.error ?? 'Abriss nicht möglich.', 'warn');
          return prev;
        }
        setSelectedFacilityId((cur) => (cur === facilityId ? null : cur));
        soundEngine.playClick();
        showToast('Filiale abgerissen (Rückerstattung gutgeschrieben).');
        return res.state;
      });
    },
    [showToast]
  );

  const handleRenameFacility = useCallback(
    (facilityId: string, name: string) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const res = renameFacility(prev, facilityId, name);
        if (!res.ok) {
          showToast(res.error ?? 'Umbenennen fehlgeschlagen.', 'warn');
          return prev;
        }
        return res.state;
      });
    },
    [showToast]
  );

  const handleAssignSpecialization = useCallback(
    (facilityId: string, specId: FacilitySpecializationId) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const res = assignFacilitySpecialization(prev, facilityId, specId);
        if (!res.ok) {
          soundEngine.playWarning();
          showToast(res.error ?? 'Spezialrolle nicht verfügbar.', 'warn');
          return prev;
        }
        soundEngine.playSynergy();
        showToast('Spezialrolle zugewiesen!');
        return res.state;
      });
    },
    [showToast]
  );

  const handleInstallModule = useCallback(
    (facilityId: string, moduleId: FacilityModuleId) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const res = installFacilityModule(prev, facilityId, moduleId);
        if (!res.ok) {
          soundEngine.playWarning();
          showToast(res.error ?? 'Modul kann nicht eingebaut werden.', 'warn');
          return prev;
        }
        soundEngine.playCash();
        showToast('Modul installiert!');
        return res.state;
      });
    },
    [showToast]
  );

  const handleRemoveModule = useCallback(
    (facilityId: string, moduleId: FacilityModuleId) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const res = removeFacilityModule(prev, facilityId, moduleId);
        if (!res.ok) {
          soundEngine.playWarning();
          showToast(res.error ?? 'Modul kann nicht entfernt werden.', 'warn');
          return prev;
        }
        soundEngine.playClick();
        showToast('Modul ausgebaut (Teil-Rückerstattung).');
        return res.state;
      });
    },
    [showToast]
  );

  const handleToggleAutoExpansion = useCallback(() => {
    setGameState((prev) => {
      if (!prev) return prev;
      const res = toggleAutoExpansionPaused(prev);
      showToast(
        res.state.autoExpansionPaused
          ? 'Auto-Expansion pausiert.'
          : 'Auto-Expansion fortgesetzt.'
      );
      return res.state;
    });
  }, [showToast]);

  const handleExecuteLobbying = useCallback(() => {
    setGameState((prev) => {
      if (!prev) return prev;
      const res = executeInfLobbying(prev);
      if (!res.ok) {
        soundEngine.playWarning();
        showToast(res.error ?? 'Lobbying derzeit nicht möglich.', 'warn');
        return prev;
      }
      soundEngine.playBubble();
      showToast('Krisen-PR & Lobbying gestartet!');
      return res.state;
    });
  }, [showToast]);

  const handleOpenRegionPriceHint = useCallback(() => {
    setActiveView('map');
    const gs = gameStateRef.current;
    if (!gs) return;
    let targetRegionId = gs.hqRegionId;
    let bestRevenue = -1;
    for (const rs of Object.values(gs.regions)) {
      if (rs.dailyRevenueEur > bestRevenue) {
        bestRevenue = rs.dailyRevenueEur;
        targetRegionId = rs.id;
      }
    }
    if (targetRegionId) {
      setSelectedFacilityId(null);
      setSelectedRegionId(targetRegionId);
    }
  }, []);

  const handleTourChangeView = useCallback((view: 'map' | 'upgrades') => {
    setActiveView(view);
  }, []);

  const handleCompleteTour = useCallback(
    (tourId: string) => {
      setActiveTourId(null);
      updateMeta((prev) => ({
        ...prev,
        completedTours: Array.from(new Set([...(prev.completedTours ?? []), tourId])),
      }));
      const tourTitle = TOUR_MAP[tourId]?.title ?? tourId;
      setGameState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          telemetry: recordTelemetryPopup(prev, {
            category: 'tour',
            popupId: tourId,
            title: tourTitle,
            chosenOptionId: 'completed',
          }),
        };
      });
      showToast(`Tour „${tourTitle}“ abgeschlossen!`);
    },
    [updateMeta, showToast]
  );

  const handleSkipTour = useCallback(
    (tourId: string, stepIndex: number) => {
      setActiveTourId(null);
      updateMeta((prev) => ({
        ...prev,
        completedTours: Array.from(new Set([...(prev.completedTours ?? []), tourId])),
      }));
      const tourTitle = TOUR_MAP[tourId]?.title ?? tourId;
      setGameState((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          telemetry: recordTelemetryPopup(prev, {
            category: 'tour',
            popupId: tourId,
            title: tourTitle,
            chosenOptionId: 'skipped',
            outcomeSummary: `Übersprungen bei Schritt ${stepIndex + 1}`,
          }),
        };
      });
    },
    [updateMeta]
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

  const handleSelectTier = useCallback((tierKey: string | null) => {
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
        if (INTEL_REVEAL_NODE_IDS.has(nodeId) && res.state.sandboxEngines) {
          const nextIntel = resolveIntelState(res.state);
          return {
            ...res.state,
            sandboxEngines: {
              ...res.state.sandboxEngines,
              intel: {
                ...nextIntel,
                intelRevealed: true,
                intelRevealedByNodeId: nextIntel.intelRevealedByNodeId ?? nodeId,
              },
            },
          };
        }
        return res.state;
      });
    },
    [showToast]
  );

  const handlePathRevealOk = useCallback(() => {
    setGameState((prev) => {
      if (!prev) return prev;
      const front = prev.pendingPathReveals?.[0];
      const dismissed = dismissPathReveal(prev);
      if (!front) return dismissed;
      const dwellMs = consumeDwellMs(`reveal:${front.id}`);
      const remaining = dismissed.pendingPathReveals?.length ?? 0;
      if (remaining === 0) {
        revealOriginViewRef.current = null;
      }
      return {
        ...dismissed,
        telemetry: recordTelemetryPopup(dismissed, {
          category: 'story',
          popupId: front.id,
          title: front.title,
          chosenOptionId: 'ok',
          dwellMs,
        }),
      };
    });
  }, [consumeDwellMs]);

  const handlePathRevealBack = useCallback(() => {
    setGameState((prev) => {
      if (!prev) return prev;
      const front = prev.pendingPathReveals?.[0];
      const dismissed = dismissPathReveal(prev);
      if (!front) return dismissed;
      const dwellMs = consumeDwellMs(`reveal:${front.id}`);
      const remaining = dismissed.pendingPathReveals?.length ?? 0;
      if (remaining === 0) {
        const origin = revealOriginViewRef.current;
        revealOriginViewRef.current = null;
        if (origin === 'map') {
          setActiveView('map');
        } else {
          setRevealReturnToken((n) => n + 1);
        }
      }
      return {
        ...dismissed,
        telemetry: recordTelemetryPopup(dismissed, {
          category: 'story',
          popupId: front.id,
          title: front.title,
          chosenOptionId: 'back',
          dwellMs,
        }),
      };
    });
  }, [consumeDwellMs]);

  const handleResolveEvent = useCallback(
    (optionId: string) => {
      setGameState((prev) => {
        if (!prev || !prev.activeEvent) return prev;
        const ev = prev.activeEvent;
        const chosenOpt = ev.options.find((o) => o.id === optionId);
        const dwellMs = consumeDwellMs(`event:${ev.id}`);
        const resolved = resolveActiveEvent(prev, optionId);
        return {
          ...resolved,
          telemetry: recordTelemetryPopup(resolved, {
            category: 'event',
            popupId: ev.id,
            title: ev.title,
            optionsOffered: ev.options.map((o) => o.id),
            chosenOptionId: optionId,
            chosenOptionLabel: chosenOpt?.label,
            dwellMs,
          }),
        };
      });
    },
    [consumeDwellMs]
  );

  const handleDismissStory = useCallback(() => {
    setGameState((prev) => {
      if (!prev) return prev;
      const front = prev.storyQueue?.[0];
      const dismissed = dismissStoryModal(prev);
      if (!front || front.event) return dismissed;
      const dwellMs = consumeDwellMs(`story:${front.id}`);
      const category =
        front.kind === 'synergy'
          ? 'synergy'
          : front.kind === 'milestone'
          ? front.id.startsWith('sig')
            ? 'pressure'
            : 'milestone'
          : 'story';
      return {
        ...dismissed,
        telemetry: recordTelemetryPopup(dismissed, {
          category,
          popupId: front.id,
          title: front.title,
          chosenOptionId: 'dismiss',
          dwellMs,
        }),
      };
    });
  }, [consumeDwellMs]);

  const handleToggleMilestonePopups = useCallback(() => {
    soundEngine.playClick();
    setGameState((prev) => {
      if (!prev) return prev;
      return toggleMilestonePopups(prev);
    });
  }, []);

  const handleToggleDevDiagnostics = useCallback(() => {
    soundEngine.playClick();
    setMeta((prev) => {
      const nextEnabled = !prev.settings.devDiagnosticsEnabled;
      const next: PersistentMeta = {
        ...prev,
        settings: {
          ...prev.settings,
          devDiagnosticsEnabled: nextEnabled,
        },
      };
      savePersistentMeta(next);
      if (!nextEnabled) {
        setDiagnosticsOpen(false);
      }
      return next;
    });
  }, []);

  const handleLoadSlot = useCallback(
    async (slot: string) => {
      const slotMeta = saveSlots.find((s) => s.slot === slot);
      const token = ssoUserRef.current ? ssoClient.getToken() : null;
      let loaded: GameState | null = null;

      if (token && slotMeta?.source === 'cloud') {
        setCloudSyncStatus('syncing');
        const cloud = await loadCloudSave(token, slot);
        if (cloud?.state && cloud.state.version === SUPPORTED_SAVE_VERSION) {
          loaded = migrateLoadedState(cloud.state);
          saveGame(slot, loaded);
          setCloudSyncStatus('synced');
        } else if (cloud?.state) {
          loaded = cloud.state;
          setCloudSyncStatus('synced');
        } else {
          setCloudSyncStatus('error');
        }
      }

      if (!loaded) {
        loaded = loadGame(slot);
      }

      if (!loaded) {
        soundEngine.playWarning();
        showToast('Spielstand konnte nicht geladen werden.', 'warn');
        return;
      }
      if (loaded.version !== SUPPORTED_SAVE_VERSION) {
        soundEngine.playWarning();
        showToast(
          `Dieser Spielstand stammt aus einer älteren Kartenversion und ist mit v${APP_VERSION} nicht kompatibel.`,
          'warn'
        );
        return;
      }
      const runId = ensureRunId(loaded);
      const hydrated: GameState = {
        ...loaded,
        runId,
        telemetry: {
          ...loaded.telemetry,
          runId,
        },
      };
      setGameState(hydrated);
      setActiveView('map');
      revealOriginViewRef.current = null;
      setUserPaused(hydrated.phase === 'playing');
      setUserSpeed(1);
      setSelectedRegionId(hydrated.hqRegionId);
      setSelectedFacilityId(null);
      setFocusNodeId(null);
      setMenuOpen(false);
      setFinanceOpen(false);
      setOversightOpen(false);
      setCodexOpen(false);
      setSaveModalOpen(false);
      setCreditsOpen(false);
      setTelemetryOpen(false);
      setMissionBoardOpen(false);
      setComboLabOpen(false);
      setAlmanacOpen(false);
      setNewsArchiveOpen(false);
      setTourMenuOpen(false);
      setActiveTourId(null);
      setActiveCharacterEp(null);
      setCharacterReply(null);
      lastSavedDayRef.current = hydrated.day;
      lastSyncedDayRef.current = -1;
      lastSyncedChaosIdRef.current = hydrated.activeChaosArc?.id ?? null;
      lastSyncedVictoryRef.current = Boolean(hydrated.globalVictoryReached);
      showToast(`Spielstand geladen (Tag ${hydrated.day}).`);
    },
    [saveSlots, showToast]
  );

  const handleSaveSlot = useCallback(
    (slot: string, label: string) => {
      if (!gameState) return;
      const ok = saveGame(slot, gameState);
      if (ok) {
        soundEngine.playCash();
        refreshSlots();
        void syncCloudSave(slot, gameState, true);
        showToast(`Gespeichert in ${label}.`);
      } else {
        soundEngine.playWarning();
        showToast('Speichern fehlgeschlagen.', 'warn');
      }
    },
    [gameState, refreshSlots, syncCloudSave, showToast]
  );

  const handleDeleteSlot = useCallback(
    (slot: string) => {
      deleteSave(slot);
      cloudSlotsRef.current = cloudSlotsRef.current.filter((c) => c.slot !== slot);
      const token = ssoUserRef.current ? ssoClient.getToken() : null;
      if (token) {
        void deleteCloudSave(token, slot);
      }
      refreshSlots();
      showToast('Spielstand gelöscht.');
    },
    [refreshSlots, showToast]
  );

  const dispatchRunXpTransfer = useCallback(
    async (baseState: GameState, summary: RunSummaryState) => {
      const result = await submitRunAuraXp(summary, {
        awardedRunIds: meta.awardedRunIds ?? [],
      });

      const updatedSummary: RunSummaryState = {
        ...summary,
        xpTransfer: result,
      };

      setGameState((prev) => {
        if (!prev || prev.runId !== baseState.runId) return prev;
        const next: GameState = {
          ...prev,
          runSummary: updatedSummary,
        };
        saveGame('autosave', next);
        void syncCloudSave('autosave', next, true);
        return next;
      });

      if (result.status === 'sent' || result.status === 'already_sent') {
        updateMeta((prev) => ({
          ...prev,
          awardedRunIds: Array.from(
            new Set([...(prev.awardedRunIds ?? []), summary.runId])
          ).slice(-500),
          bestSuppenaura: Math.max(prev.bestSuppenaura ?? 0, summary.suppenaura),
        }));
      } else {
        updateMeta((prev) => ({
          ...prev,
          bestSuppenaura: Math.max(prev.bestSuppenaura ?? 0, summary.suppenaura),
        }));
      }
      refreshSlots();
    },
    [meta.awardedRunIds, updateMeta, refreshSlots, syncCloudSave]
  );

  const handleConfirmEndRun = useCallback(() => {
    if (!gameState) return;
    soundEngine.playClick();
    setEndConfirmOpen(false);
    setMenuOpen(false);

    const ensuredRunId = ensureRunId(gameState);
    const stateWithRunId: GameState = {
      ...gameState,
      runId: ensuredRunId,
    };
    const summary =
      stateWithRunId.runSummary ?? buildRunChronicleSummary(stateWithRunId, 'manual');
    const finalized: GameState = {
      ...stateWithRunId,
      phase: 'ended',
      speed: 0,
      endReason: 'Run bewusst beendet und bilanziert.',
      runSummary: summary,
    };

    lastPhaseRef.current = 'ended';
    setGameState(finalized);
    saveGame('autosave', finalized);
    void syncCloudSave('autosave', finalized, true);
    refreshSlots();
    void dispatchRunXpTransfer(finalized, summary);
  }, [gameState, dispatchRunXpTransfer, refreshSlots, syncCloudSave]);

  const handleRetryRunXpTransfer = useCallback(() => {
    if (!gameState || !gameState.runSummary) return;
    const summary = gameState.runSummary;
    const resetSummary: RunSummaryState = {
      ...summary,
      xpTransfer: {
        ...summary.xpTransfer,
        status: 'pending',
        error: undefined,
      },
    };
    const nextState: GameState = {
      ...gameState,
      runSummary: resetSummary,
    };
    setGameState(nextState);
    void dispatchRunXpTransfer(nextState, resetSummary);
  }, [gameState, dispatchRunXpTransfer]);

  // Resume stuck `pending` XP transfer automatically when an ended run is loaded (e.g. after tab reload)
  const autoRetriedPendingRunRef = useRef<string | null>(null);
  useEffect(() => {
    if (!gameState || !gameState.runSummary) return;
    if (
      gameState.phase !== 'victory' &&
      gameState.phase !== 'defeat' &&
      gameState.phase !== 'ended'
    ) {
      return;
    }
    const summary = gameState.runSummary;
    if (summary.xpTransfer.status !== 'pending' || summary.suppenaura <= 0) return;
    if (autoRetriedPendingRunRef.current === summary.runId) return;
    autoRetriedPendingRunRef.current = summary.runId;
    void dispatchRunXpTransfer(gameState, summary);
  }, [gameState, dispatchRunXpTransfer]);

  const handleReturnMenu = useCallback(() => {
    if (gameState && gameState.phase === 'playing') {
      saveGame('autosave', gameState);
      void syncCloudSave('autosave', gameState, true);
      refreshSlots();
    }
    setGameState(null);
    setActiveView('map');
    revealOriginViewRef.current = null;
    setUserPaused(false);
    setSelectedRegionId(null);
    setSelectedFacilityId(null);
    setFocusNodeId(null);
    setMenuOpen(false);
    setEndConfirmOpen(false);
    setFinanceOpen(false);
    setOversightOpen(false);
    setSaveModalOpen(false);
    setCodexOpen(false);
    setCreditsOpen(false);
    setTelemetryOpen(false);
    setMissionBoardOpen(false);
    setComboLabOpen(false);
    setAlmanacOpen(false);
    setNewsArchiveOpen(false);
    setTourMenuOpen(false);
    setActiveTourId(null);
    setActiveCharacterEp(null);
    setCharacterReply(null);
  }, [gameState, refreshSlots, syncCloudSave]);

  const handleSsoLogin = useCallback(() => {
    ssoClient.redirectToLogin();
  }, []);

  const handleSsoLogout = useCallback(() => {
    ssoClient.logout(false);
    setSsoUser(null);
    ssoUserRef.current = null;
    cloudSlotsRef.current = [];
    setCloudSyncStatus('idle');
    setSaveSlots(getSaveSlots());
    showToast('Von Suppenstudios ID abgemeldet.');
  }, [showToast]);

  const handleToggleTelemetryOptOut = useCallback(() => {
    updateMeta((prev) => ({
      ...prev,
      telemetryOptOut: !(prev.telemetryOptOut === true),
    }));
  }, [updateMeta]);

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

  const handleStartPreventionMeasure = useCallback(
    (measureId: GovernanceMeasureId) => {
      setGameState((prev) => {
        if (!prev) return prev;
        const res = startPreventionMeasure(prev, measureId);
        if (!res.ok) {
          soundEngine.playWarning();
          showToast(res.error ?? 'Maßnahme derzeit nicht möglich.', 'warn');
          return prev;
        }
        soundEngine.playCash();
        const def = GOVERNANCE_MEASURE_DEFS[measureId];
        showToast(`${def.title} angeordnet (${def.warmupDays} Tage Vorlauf).`);
        return res.state;
      });
    },
    [showToast]
  );

  const highContrastClass = meta.settings.highContrast ? 'high-contrast' : '';

  // Render Main Menu
  if (!gameState || gameState.phase === 'menu') {
    return (
      <div
        className={`h-screen w-screen overflow-hidden overscroll-none bg-[var(--bg-canvas)] text-[var(--text-primary)] ${highContrastClass}`}
      >
        <MainMenu
          saveSlots={saveSlots}
          meta={meta}
          onStartNewGame={handleStartNewGame}
          onLoadSlot={handleLoadSlot}
          onDeleteSlot={handleDeleteSlot}
          onOpenCodex={() => setCodexOpen(true)}
          onUpdateSettings={handleUpdateSettings}
          acceptedAgbVersion={meta.acceptedAgbVersion ?? null}
          onOpenLegal={handleOpenLegal}
          onAcceptAgb={handleAcceptAgb}
          onResetAll={handleResetAll}
          ssoUser={ssoUser}
          cloudSyncStatus={cloudSyncStatus}
          onSsoLogin={handleSsoLogin}
          onSsoLogout={handleSsoLogout}
        />

        {codexOpen && (
          <CodexModal
            discoveredSynergies={meta.discoveredSynergies}
            unlockedAchievements={meta.unlockedAchievements}
            state={gameState}
            onClose={() => setCodexOpen(false)}
          />
        )}

        <LegalModal
          open={legalOpen}
          initialTab={legalInitialTab}
          requireAcceptance={legalRequireAcceptance}
          onAcceptAgb={handleAcceptAgb}
          onClose={() => {
            if (!legalRequireAcceptance) {
              setLegalOpen(false);
            }
          }}
        />

        {toast && (
          <div className="pointer-events-none fixed bottom-6 left-1/2 z-[95] -translate-x-1/2">
            <div
              className={`border px-4 py-1.5 font-mono text-xs font-semibold shadow-lg ${
                toast.kind === 'warn'
                  ? 'border-[var(--status-danger)] bg-[var(--bg-surface)] text-[var(--status-danger)]'
                  : 'border-[var(--accent-brass)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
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
        className={`flex h-screen w-screen flex-col overflow-hidden overscroll-none bg-[var(--bg-canvas)] text-[var(--text-primary)] ${highContrastClass}`}
      >
        <header className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate font-display text-xs font-semibold tracking-tight text-[var(--text-primary)] sm:text-sm">
              Standort für das Hauptquartier festlegen
            </h1>
          </div>
          <button
            type="button"
            onClick={handleReturnMenu}
            className="shrink-0 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3 py-1 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
          >
            Abbrechen
          </button>
        </header>

        <main className="relative z-10 isolate min-h-0 flex-1 overflow-hidden">
          <WorldMap
            state={gameState}
            selectedRegionId={selectedRegionId}
            onSelectRegion={setSelectedRegionId}
            onBuildFacility={handleBuildFacility}
            onSelectTier={handleSelectTier}
            onClaimMilestone={handleClaimMilestone}
            onConfirmHq={handleConfirmHq}
            isHqSelection
            isActive={uiLayer.worldMapActive}
            keyboardEnabled={uiLayer.worldMapKeyboardEnabled}
          />
        </main>
      </div>
    );
  }

  const milestonePopupsOn = gameState.milestonePopupsEnabled !== false;

  return (
    <div
      className={`flex h-screen w-screen flex-col overflow-hidden overscroll-none bg-[var(--bg-canvas)] text-[var(--text-primary)] ${highContrastClass}`}
    >
      {/* Top Dual-UI HUD Bar */}
      <HudBar
        state={gameState}
        activeView={activeView}
        buyableCount={buyableCount}
        isEffectivelyPaused={isSimulationEffectivelyPaused}
        userSpeed={userSpeed}
        onToggleUpgradesView={handleToggleUpgradesView}
        onTogglePause={handleTogglePause}
        onSetUserSpeed={handleSetUserSpeed}
        onOpenMenu={() => setMenuOpen(true)}
        onOpenFinance={() => {
          setOversightOpen(false);
          setFinanceOpen((v) => !v);
        }}
        onOpenOversight={() => {
          setFinanceOpen(false);
          setDiagnosticsOpen(false);
          setOversightOpen((v) => !v);
        }}
        onOpenComboLab={() => setComboLabOpen(true)}
        onToggleAutoExpansion={handleToggleAutoExpansion}
        onExecuteLobbying={handleExecuteLobbying}
        onOpenRegionPriceHint={handleOpenRegionPriceHint}
        onJumpToProblemHub={(facilityId, regionId) => {
          setActiveView('map');
          setSelectedRegionId(regionId);
          setSelectedFacilityId(facilityId);
        }}
        onAutoBuildLaundering={handleAutoBuildLaundering}
        onJumpToLaunderCandidate={() => {
          const regionHasWaschkueche = new Set(
            gameState.placedFacilities
              .filter((f) => f.specialization === 'schatten_waschkueche')
              .map((f) => f.regionId)
          );
          const candidate =
            gameState.placedFacilities
              .filter(
                (f) =>
                  (f.role === 'retail' || f.role === 'hub' || f.role === 'launder') &&
                  !regionHasWaschkueche.has(f.regionId)
              )
              .sort((a, b) => b.dailyProfitEur - a.dailyProfitEur)[0] ??
            gameState.placedFacilities
              .filter(
                (f) =>
                  (f.role === 'retail' || f.role === 'hub' || f.role === 'launder') &&
                  !(f.installedModules ?? []).includes('hinterzimmer_safe')
              )
              .sort((a, b) => b.dailyProfitEur - a.dailyProfitEur)[0] ??
            gameState.placedFacilities[0];
          if (candidate) {
            setActiveView('map');
            setSelectedRegionId(candidate.regionId);
            setSelectedFacilityId(candidate.id);
            showToast(
              'Im Inspektor: „Schatten-Waschküche“ (+380 €/T.) oder Modul „Hinterzimmer-Safe“ (+180 €/T.) aktivieren.'
            );
          }
        }}
        onQuickBuildTier={(tierKey) => {
          setActiveView('map');
          handleSelectTier(tierKey);
          showToast(
            tierKey === 'zentralkueche'
              ? 'Zentralküche (Hub) auf der Karte platzieren.'
              : tierKey === 'waschsalon'
              ? 'Tarn-Waschsalon auf der Karte platzieren.'
              : 'Gebäude auf der Karte platzieren.'
          );
        }}
      />

      {/* Transient Action Feedback Toast docked cleanly below HudBar/alerts */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`flex w-full shrink-0 items-center justify-center border-b px-3 py-1 text-center font-mono text-[11px] font-semibold leading-snug ${
            toast.kind === 'warn'
              ? 'border-[var(--status-danger)] bg-[var(--status-danger-soft)] text-[var(--status-danger)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--accent-brass)]'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Main Content Area: Live WorldMap is ALWAYS the primary stage; isolated at z-0 so drawers/dots never leak over header/footer/modals */}
      <main className="relative z-0 isolate min-h-0 flex-1 overflow-hidden">
        <WorldMap
          state={gameState}
          selectedRegionId={selectedRegionId}
          selectedFacilityId={selectedFacilityId}
          onSelectRegion={setSelectedRegionId}
          onSelectFacility={setSelectedFacilityId}
          onBuildFacility={handleBuildFacility}
          onSelectTier={handleSelectTier}
          onSetRegionPrice={handleSetRegionPrice}
          onExecuteCoup={handleExecuteCoup}
          onClaimMilestone={handleClaimMilestone}
          onUpgradeFacility={handleUpgradeFacility}
          onBulkUpgradeFacilities={handleBulkUpgradeFacilities}
          onDemolishFacility={handleDemolishFacility}
          onRenameFacility={handleRenameFacility}
          onAssignSpecialization={handleAssignSpecialization}
          onInstallModule={handleInstallModule}
          onRemoveModule={handleRemoveModule}
          isActive={uiLayer.worldMapActive}
          keyboardEnabled={uiLayer.worldMapKeyboardEnabled}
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
                const nextState = res.news
                  ? { ...res.state, news: [res.news, ...res.state.news].slice(0, 120) }
                  : res.state;
                return {
                  ...nextState,
                  telemetry: recordTelemetryPopup(nextState, {
                    category: 'mission',
                    popupId: defId,
                    title: res.news?.headline ?? `Rakete gestartet (${defId})`,
                    chosenOptionId: 'launch_rocket',
                  }),
                };
              });
            }}
          />
        )}

        {/* Hauptansicht 2: Single-Tab Nameless Upgrades Overlay */}
        {activeView === 'upgrades' && (
          <div
            className="absolute inset-0 z-[35] flex flex-col bg-[var(--bg-canvas-backdrop)] backdrop-blur-[3px]"
            role="region"
            aria-label="Upgrades und Entwicklung"
          >
            {/* Minimal 1-Tab Top Bar (NO path/domain tabs!) */}
            <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5">
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                  Upgrades &amp; Entwicklung
                </span>
                {buyableCount > 0 && !activeSynergyStory && (
                  <span className="font-mono text-xs text-[var(--accent-brass)] tabular-nums">
                    · {buyableCount} verfügbar
                  </span>
                )}
              </div>

              {!activePathReveal && !activeSynergyStory && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setActiveView('map');
                  }}
                  aria-label="Zurück zur Karte"
                  title="Zurück zur Weltkarte (ESC oder U)"
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
                >
                  <X className="h-4 w-4" />
                  <span className="hidden sm:inline">Zurück zur Karte</span>
                </button>
              )}
            </div>

            {/* Airy Single-Tab Hex-Tree Canvas */}
            <div className="relative isolate z-0 min-h-0 flex-1 overflow-hidden">
              <HexSkillTree
                state={gameState}
                focusNodeId={focusNodeId}
                onFocusConsumed={() => setFocusNodeId(null)}
                onBuyNode={handleBuyNode}
                activeReveal={activePathReveal}
                revealReservedBottomPx={revealCardHeight}
                revealReturnToken={revealReturnToken}
                activeSynergy={activeSynergyStory}
                synergyReservedBottomPx={synergySheetHeight}
                animSpeed={meta.settings.animSpeed}
                keyboardEnabled={uiLayer.upgradesKeyboardEnabled}
              />
              {activePathReveal && (
                <PathRevealSpotlight
                  reveal={activePathReveal}
                  queueLength={gameState.pendingPathReveals?.length ?? 1}
                  onOk={handlePathRevealOk}
                  onBack={handlePathRevealBack}
                  onCardHeightChange={setRevealCardHeight}
                />
              )}
              {activeSynergyStory && (
                <SynergyBottomSheet
                  item={activeSynergyStory}
                  queueLength={effectiveStoryQueue.length}
                  onDismiss={handleDismissStory}
                  onHeightChange={setSynergySheetHeight}
                />
              )}
            </div>
          </div>
        )}
      </main>

      {/* Controlled Archive Modal for Suppdeutsche Zeitung / Gäste-Stimmen */}
      <NewsTicker
        news={gameState.news}
        reviews={gameState.reviews}
        controlledOpen={newsArchiveOpen}
        controlledTab={newsArchiveTab}
        autoExpandLatest={newsArchiveTab === 'press'}
        onCloseControlled={() => setNewsArchiveOpen(false)}
        hideFloatingToast
        formatHeadline={(text) => formatHeadlineForPlayer(text, gameState)}
        intelRevealed={Boolean(gameState.sandboxEngines?.intel?.intelRevealed)}
      />

      {/* Bottom Full-Width Single-Line News Ticker */}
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
          className="fixed inset-0 z-[60] isolate flex justify-end bg-[var(--bg-overlay)] backdrop-blur-[2px]"
          onClick={() => setMenuOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Spielmenü"
        >
          <aside
            className="flex h-full w-72 max-w-[85vw] flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-4">
              <div className="min-w-0">
                <div className="truncate font-display text-sm font-bold text-[var(--text-primary)]">
                  {gameState.companyName}
                </div>
                <div className="truncate font-mono text-[10px] text-[var(--accent-brass)]">
                  {computeSuppenaura(gameState).auraTitle}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setMenuOpen(false);
                }}
                aria-label="Menü schließen"
                className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] transition hover:border-[var(--accent-brass)] hover:text-[var(--text-primary)]"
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
                  setComboLabOpen(true);
                }}
                className="flex w-full items-center gap-3 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3.5 py-2.5 text-left text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
              >
                <FlaskConical className="h-4 w-4 shrink-0 text-[var(--accent-brass)]" />
                <span>Kombo-Kessel</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setMenuOpen(false);
                  setAlmanacOpen(true);
                }}
                className="flex w-full items-center justify-between gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3.5 py-2.5 text-left text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
              >
                <span className="flex items-center gap-3">
                  <BookOpen className="h-4 w-4 shrink-0 text-[var(--accent-brass)]" />
                  <span>Almanach</span>
                </span>
                <span className="font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                  {(gameState.almanac?.discoveredTrophies.length ?? 0) + gameState.activeSynergies.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setMenuOpen(false);
                  setCodexOpen(true);
                }}
                className="flex w-full items-center gap-3 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3.5 py-2.5 text-left text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
              >
                <Sparkles className="h-4 w-4 shrink-0 text-[var(--status-success)]" />
                <span>Codex &amp; Erfolge</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setMenuOpen(false);
                  setTourMenuOpen(true);
                }}
                className="flex w-full items-center gap-3 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3.5 py-2.5 text-left text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
              >
                <Compass className="h-4 w-4 shrink-0 text-[var(--accent-brass)]" />
                <span>Hilfe &amp; Touren</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  refreshSlots();
                  setMenuOpen(false);
                  setSaveModalOpen(true);
                }}
                className="flex w-full items-center gap-3 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3.5 py-2.5 text-left text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
              >
                <Save className="h-4 w-4 shrink-0 text-[var(--accent-brass)]" />
                <span>Spielstand speichern</span>
              </button>

              <div className="my-2 border-t border-[var(--border-subtle)]" />

              {/* Settings */}
              <div className="px-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Darstellung
              </div>

              <div
                className="grid grid-cols-3 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-0.5"
                role="radiogroup"
                aria-label="Farbschema wählen"
              >
                {(
                  [
                    { id: 'light', label: 'Hell', icon: Sun },
                    { id: 'dark', label: 'Dunkel', icon: Moon },
                    { id: 'system', label: 'System', icon: Monitor },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const active = (meta.settings.theme ?? 'dark') === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        soundEngine.playClick();
                        updateMeta((prev) => ({
                          ...prev,
                          settings: { ...prev.settings, theme: id },
                        }));
                      }}
                      className={`flex items-center justify-center gap-1 py-1.5 font-mono text-[11px] font-semibold transition ${
                        active
                          ? 'bg-[var(--accent-brass)] text-[var(--text-on-accent)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="px-1 pt-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Einstellungen
              </div>

              {gameState.mods.expansionMode !== 'manual' && (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    handleToggleAutoExpansion();
                  }}
                  className="flex w-full items-center justify-between gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3.5 py-2.5 text-left text-sm font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
                >
                  <span className="flex items-center gap-3">
                    {gameState.autoExpansionPaused ? (
                      <Pause className="h-4 w-4 shrink-0 text-[var(--accent-brass)]" />
                    ) : (
                      <Play className="h-4 w-4 shrink-0 text-[var(--status-success)]" />
                    )}
                    <span>Auto-Ausbau</span>
                  </span>
                  <span
                    className={`font-mono text-[10px] font-semibold uppercase ${
                      gameState.autoExpansionPaused
                        ? 'text-[var(--accent-brass)]'
                        : 'text-[var(--status-success)]'
                    }`}
                  >
                    {gameState.autoExpansionPaused ? 'Pause' : 'Aktiv'}
                  </span>
                </button>
              )}

              {/* Audio Toggle */}
              <button
                type="button"
                onClick={() => {
                  handleToggleMute();
                }}
                className="flex w-full items-center justify-between gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3.5 py-2.5 text-left text-sm font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
              >
                <span className="flex items-center gap-3">
                  {meta.settings.muted ? (
                    <VolumeX className="h-4 w-4 shrink-0 text-[var(--status-danger)]" />
                  ) : (
                    <Volume2 className="h-4 w-4 shrink-0 text-[var(--status-success)]" />
                  )}
                  <span>Audio</span>
                </span>
                <span
                  className={`font-mono text-[10px] font-semibold uppercase ${
                    meta.settings.muted
                      ? 'text-[var(--status-danger)]'
                      : 'text-[var(--status-success)]'
                  }`}
                >
                  {meta.settings.muted ? 'Stumm' : 'An'}
                </span>
              </button>

              {/* Milestone Popups Toggle */}
              <button
                type="button"
                onClick={handleToggleMilestonePopups}
                className="flex w-full items-center justify-between gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3.5 py-2.5 text-left text-sm font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
              >
                <span className="flex items-center gap-3">
                  <Newspaper
                    className={`h-4 w-4 shrink-0 ${
                      milestonePopupsOn ? 'text-[var(--status-info)]' : 'text-[var(--text-muted)]'
                    }`}
                  />
                  <span>Meilenstein-Popups</span>
                </span>
                <span
                  className={`font-mono text-[10px] font-semibold uppercase ${
                    milestonePopupsOn
                      ? 'text-[var(--status-info)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {milestonePopupsOn ? 'An' : 'Aus'}
                </span>
              </button>

              <div className="my-2 border-t border-[var(--border-subtle)]" />

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setMenuOpen(false);
                  setCreditsOpen(true);
                }}
                className="flex w-full items-center gap-3 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3.5 py-2 text-left text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent-brass)] hover:text-[var(--text-primary)]"
              >
                <MapIcon className="h-3.5 w-3.5 shrink-0 text-[var(--status-info)]" />
                <span>Karten- &amp; Datenquellen</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setMenuOpen(false);
                  handleOpenLegal('impressum');
                }}
                className="flex w-full items-center gap-3 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3.5 py-2 text-left text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--accent-brass)] hover:text-[var(--text-primary)]"
              >
                <Scale className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                <span>Impressum, AGB &amp; Datenschutz</span>
              </button>

              {/* Collapsed Developer Section (default OFF) */}
              <details className="mt-3 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3 py-2 text-xs text-[var(--text-secondary)]">
                <summary className="cursor-pointer select-none font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                  Entwickler
                </summary>
                <div className="mt-2 space-y-1.5">
                  <button
                    type="button"
                    onClick={handleToggleDevDiagnostics}
                    className="flex w-full items-center justify-between gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-left text-[11px] font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
                  >
                    <span>Engine-Diagnose</span>
                    <span
                      className={`font-mono text-[9px] font-semibold uppercase ${
                        meta.settings.devDiagnosticsEnabled
                          ? 'text-[var(--accent-brass)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {meta.settings.devDiagnosticsEnabled ? 'An' : 'Aus'}
                    </span>
                  </button>

                  {meta.settings.devDiagnosticsEnabled && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          setMenuOpen(false);
                          setDiagnosticsOpen(true);
                        }}
                        className="flex w-full items-center gap-2 border border-[var(--accent-brass)] bg-[var(--accent-brass-soft)] px-2.5 py-2 text-left text-[11px] font-semibold text-[var(--accent-brass)] transition"
                      >
                        <Activity className="h-3.5 w-3.5 shrink-0" />
                        <span>Diagnose-Ansicht öffnen</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          soundEngine.playClick();
                          setMenuOpen(false);
                          setTelemetryOpen(true);
                        }}
                        className="flex w-full items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-left text-[11px] font-medium text-[var(--text-primary)] transition hover:border-[var(--status-info)]"
                      >
                        <Terminal className="h-3.5 w-3.5 shrink-0 text-[var(--status-info)]" />
                        <span>Live-Monitor (F9)</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleCopyBalancingLog}
                        className="flex w-full items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-left text-[11px] font-medium text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
                      >
                        {logCopied ? (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>{logCopied ? 'Log kopiert!' : 'Balancing-Log kopieren'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleDownloadTelemetryJson}
                        className="flex w-full items-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-left text-[11px] font-medium text-[var(--text-primary)] transition hover:border-[var(--status-info)]"
                      >
                        <Download className="h-3.5 w-3.5 shrink-0" />
                        <span>Rohdaten (.json)</span>
                      </button>
                    </>
                  )}
                </div>
              </details>
            </div>

            <div className="shrink-0 space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-3">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  setMenuOpen(false);
                  setEndConfirmOpen(true);
                }}
                className="flex w-full cursor-pointer items-center justify-center gap-2 border border-[var(--accent-brass)] bg-[var(--accent-brass-soft)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-brass)] transition hover:bg-[var(--accent-brass)] hover:text-[var(--text-on-accent)]"
              >
                <Flag className="h-4 w-4" />
                <span>Run beenden und bilanzieren</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  handleReturnMenu();
                }}
                className="flex w-full cursor-pointer items-center justify-center gap-2 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition hover:border-[var(--status-danger)] hover:text-[var(--status-danger)]"
              >
                <Home className="h-4 w-4" />
                <span>Hauptmenü</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Hidden Developer Diagnostics Drawer (strictly gated behind default-OFF developer toggle) */}
      {meta.settings.devDiagnosticsEnabled && diagnosticsOpen && (
        <SandboxTelemetryDrawer
          state={gameState}
          onClose={() => setDiagnosticsOpen(false)}
        />
      )}

      {/* Compact Kasse & Tagesbilanz Popover */}
      {financeOpen && (
        <FinanceQuickPopover
          state={gameState}
          onClose={() => setFinanceOpen(false)}
          onOpenRegionPriceHint={handleOpenRegionPriceHint}
          onOpenComboLab={() => setComboLabOpen(true)}
          onOpenUpgrades={() => setActiveView('upgrades')}
          onAutoBuildLaundering={handleAutoBuildLaundering}
          onJumpToLaunderCandidate={() => {
            const regionHasWaschkueche = new Set(
              gameState.placedFacilities
                .filter((f) => f.specialization === 'schatten_waschkueche')
                .map((f) => f.regionId)
            );
            const candidate =
              gameState.placedFacilities
                .filter(
                  (f) =>
                    (f.role === 'retail' || f.role === 'hub' || f.role === 'launder') &&
                    !regionHasWaschkueche.has(f.regionId)
                )
                .sort((a, b) => b.dailyProfitEur - a.dailyProfitEur)[0] ??
              gameState.placedFacilities
                .filter(
                  (f) =>
                    (f.role === 'retail' || f.role === 'hub' || f.role === 'launder') &&
                    !(f.installedModules ?? []).includes('hinterzimmer_safe')
                )
                .sort((a, b) => b.dailyProfitEur - a.dailyProfitEur)[0] ??
              gameState.placedFacilities[0];
            if (candidate) {
              setActiveView('map');
              setSelectedRegionId(candidate.regionId);
              setSelectedFacilityId(candidate.id);
              showToast(
                'Im Inspektor: „Schatten-Waschküche“ (+380 €/T.) oder Modul „Hinterzimmer-Safe“ (+180 €/T.) aktivieren.'
              );
            }
          }}
        />
      )}

      {/* Compact Aufsicht, Auflagen & Prävention Popover */}
      {oversightOpen && (
        <OversightQuickPopover
          state={gameState}
          onClose={() => setOversightOpen(false)}
          onOpenUpgrades={() => setActiveView('upgrades')}
          onStartPreventionMeasure={handleStartPreventionMeasure}
          onJumpToFacility={(facilityId, regionId) => {
            setActiveView('map');
            setSelectedRegionId(regionId);
            setSelectedFacilityId(facilityId);
          }}
          onJumpToRegion={(regionId) => {
            setActiveView('map');
            setSelectedFacilityId(null);
            setSelectedRegionId(regionId);
          }}
        />
      )}

      {/* Unified StoryModal Queue (events, domains, milestones; synergies render via SynergyBottomSheet) */}
      {effectiveStoryQueue.length > 0 && !activeSynergyStory && gameState.phase === 'playing' && (
        <StoryModal
          queue={effectiveStoryQueue}
          state={gameState}
          onResolveEvent={handleResolveEvent}
          onDismiss={handleDismissStory}
          onJumpToTab={(tab) => {
            setMenuOpen(false);
            setFinanceOpen(false);
            setOversightOpen(false);
            if (tab === 'map') {
              setActiveView('map');
            } else {
              setActiveView('upgrades');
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-4 backdrop-blur-[2px]"
          onClick={() => setSaveModalOpen(false)}
        >
          <div
            className="dossier-sheet dossier-modal-enter w-full max-w-md overflow-hidden border border-[var(--border-subtle)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-5 py-4">
              <div className="flex items-center gap-2">
                <Save className="h-4 w-4 text-[var(--accent-brass)]" />
                <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Spielstand speichern
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] hover:border-[var(--accent-brass)] hover:text-[var(--text-primary)]"
                aria-label="Schließen"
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
                    className="flex items-center justify-between gap-3 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="font-display text-sm font-bold text-[var(--text-primary)]">
                        {label}
                      </div>
                      {info?.exists ? (
                        <div className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                          {info.companyName} · Tag {info.day} ·{' '}
                          {(info.globalMarketShare ?? 0).toFixed(1)}%
                        </div>
                      ) : (
                        <div className="mt-0.5 font-prose text-xs italic text-[var(--text-muted)]">
                          Leerer Slot
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSaveSlot(slot, label)}
                      className="inline-flex shrink-0 items-center gap-1.5 border border-[var(--accent-brass)] bg-[var(--accent-brass-soft)] px-3 py-1.5 font-mono text-xs font-semibold text-[var(--accent-brass)] transition hover:bg-[var(--accent-brass)] hover:text-[var(--text-on-accent)]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Speichern
                    </button>
                  </div>
                );
              })}
              <p className="pt-1 text-center font-mono text-[11px] text-[var(--text-muted)]">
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
            setGameState((prev) => {
              if (!prev) return prev;
              const next = acceptMission(prev, defId);
              return {
                ...next,
                telemetry: recordTelemetryPopup(next, {
                  category: 'mission',
                  popupId: defId,
                  title: `Projekt angenommen (${defId})`,
                  chosenOptionId: 'accept_mission',
                }),
              };
            });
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

      {(gameState.activeEnforcementNotice || gameState.activeChaosArc) && (
        <ChaosArcModal
          state={gameState}
          notice={gameState.activeEnforcementNotice}
          arc={gameState.activeChaosArc}
          onChoose={(choiceId) => {
            setGameState((prev) => {
              if (!prev) return prev;
              const res = resolveEnforcementNotice(prev, choiceId);
              soundEngine.playWarning();
              showToast('Vollstreckungsbescheid unterzeichnet — 30 Tage Bewährungsauflage aktiv.');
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
              const ep = activeCharacterEp;
              const chosen = ep.choices.find((c) => c.id === choiceId);
              const dwellMs = consumeDwellMs(`char:${ep.id}`);
              const res = applyCharacterChoice(prev, ep, choiceId);
              setCharacterReply(res.responseLine);
              soundEngine.playBubble();
              return {
                ...res.state,
                telemetry: recordTelemetryPopup(res.state, {
                  category: 'character',
                  popupId: ep.id,
                  title: ep.title,
                  optionsOffered: ep.choices.map((c) => c.id),
                  chosenOptionId: choiceId,
                  chosenOptionLabel: chosen?.label,
                  outcomeSummary: res.responseLine,
                  dwellMs,
                }),
              };
            });
          }}
          onClose={() => {
            setActiveCharacterEp(null);
            setCharacterReply(null);
          }}
        />
      )}

      {/* Tour Menu & Spotlight Tutorial */}
      <TourMenuModal
        open={tourMenuOpen}
        completedTours={meta.completedTours ?? []}
        onClose={() => setTourMenuOpen(false)}
        onStartTour={(tourId) => {
          setTourMenuOpen(false);
          setActiveTourId(tourId);
        }}
      />

      <TourSpotlight
        tour={activeTourId ? TOUR_MAP[activeTourId] ?? null : null}
        onChangeView={handleTourChangeView}
        onComplete={handleCompleteTour}
        onSkip={handleSkipTour}
        keyboardEnabled={uiLayer.tourKeyboardEnabled}
      />

      {/* Legal Modal (Impressum, AGB, Datenschutz) */}
      <LegalModal
        open={legalOpen}
        initialTab={legalInitialTab}
        requireAcceptance={legalRequireAcceptance}
        onAcceptAgb={handleAcceptAgb}
        onClose={() => {
          if (!legalRequireAcceptance) {
            setLegalOpen(false);
          }
        }}
      />

      {/* Live Telemetry Drawer (F9) */}
      <TelemetryDrawer
        open={telemetryOpen}
        state={gameState}
        onClose={() => setTelemetryOpen(false)}
        telemetrySyncStatus={telemetrySyncStatus}
        onSyncTelemetryNow={() => {
          void runTelemetrySync(gameState, 'manual', { manual: true });
        }}
        telemetryOptOut={Boolean(meta.telemetryOptOut)}
        onToggleTelemetryOptOut={handleToggleTelemetryOptOut}
      />

      {/* Confirmation dialog before finalizing and billing the run */}
      {endConfirmOpen && gameState && (() => {
        const preview = computeSuppenaura(gameState);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-overlay)] p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-label="Run beenden und bilanzieren"
            onClick={() => setEndConfirmOpen(false)}
          >
            <div
              className="dossier-sheet dossier-modal-enter w-full max-w-md border border-[var(--border-subtle)] p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-[var(--accent-brass)]">
                Abschluss-Vorschau
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-[var(--text-primary)]">
                Run beenden und bilanzieren?
              </h2>
              <p className="mt-1.5 font-prose text-sm leading-relaxed text-[var(--text-secondary)]">
                Der Durchlauf von <strong className="text-[var(--text-primary)]">{gameState.companyName}</strong>{' '}
                (Tag {gameState.day}) wird endgültig abgeschlossen und in die Konzern-Chronik überführt.
              </p>

              <div className="mt-4 border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-4 py-3.5 text-center">
                <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent-brass)]">
                  Aktuelle Suppenaura
                </div>
                <div className="mt-1 font-mono text-3xl font-bold tabular-nums text-[var(--text-primary)]">
                  {preview.suppenaura.toLocaleString('de-DE')}
                </div>
                <div className="mt-0.5 font-prose text-sm italic text-[var(--text-secondary)]">
                  „{preview.auraTitle}“
                </div>
                <div className="mt-2 font-mono text-[11px] tabular-nums text-[var(--text-secondary)]">
                  {preview.upgradePercent} % freigeschaltet
                  {preview.suppenaura > 0
                    ? ssoUser
                      ? ' · Wird 1:1 als XP an Sidequest übertragen'
                      : ' · Gastmodus (lokal festgehalten)'
                    : ' · Bei 0 Aura erfolgt keine Übertragung'}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playClick();
                    setEndConfirmOpen(false);
                  }}
                  className="cursor-pointer border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)]"
                >
                  Weiterspielen
                </button>
                <button
                  type="button"
                  onClick={handleConfirmEndRun}
                  className="cursor-pointer bg-[var(--accent-brass)] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-on-accent)] transition hover:bg-[var(--accent-brass-hover)]"
                >
                  Jetzt bilanzieren
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Konzern-Chronik End-of-Run Card (manual end, victory, or defeat) */}
      {(gameState.phase === 'victory' ||
        gameState.phase === 'defeat' ||
        gameState.phase === 'ended') && (
        <EndScreenModal
          state={gameState}
          theme={resolvedTheme}
          onNewGame={() => {
            launchFreshGame(gameState.companyName, false);
          }}
          onMainMenu={handleReturnMenu}
          onRetryXpTransfer={handleRetryRunXpTransfer}
          isAuthenticated={Boolean(ssoUser)}
        />
      )}

    </div>
  );
}

export default App;
