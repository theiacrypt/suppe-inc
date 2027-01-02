import {
  BLOCKED_GATE_RULES,
  BLOCKED_PATHS_BY_FLAG,
  NODE_PATH_MAP,
  STARTER_PATH_IDS,
  UPGRADE_PATHS,
} from '../data';
import type { GameState, PersistentMeta, SaveSlotMeta } from '../types/game';
import { createInitialGovernanceState } from './chaosEngine';
import { pruneExcessLaunderers, pruneIdleHubs } from './facilityManagement';
import { createInitialSandboxEnginesState } from './sandboxEngine';
import {
  HEX_LOD6_COLS,
  HEX_LOD6_ROWS,
  HEX_MAX_LOD,
  findNearestFreeLandHex,
  hexToLonLat,
  lonLatToHex,
} from './hexGrid';
import { gridToLonLat } from './mapProjection';
import { createInitialEquilibriumState, createInitialResourcePools } from './primitiveEngine';
import { readStoredThemePreference } from './theme';
import { GRID_H, GRID_W } from './worldGrid';

const SAVE_SLOTS = ['autosave', 'slot_1', 'slot_2', 'slot_3'] as const;
const SAVE_PREFIX = 'suppe_inc_save_v1_';
const META_KEY = 'suppe_inc_meta_v1';
export const SUPPORTED_SAVE_VERSION = 5;

interface StoredSaveEnvelope {
  savedAt: string;
  state: GameState;
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      return localStorage;
    }
    if (typeof localStorage !== 'undefined') {
      return localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function createDefaultPersistentMeta(): PersistentMeta {
  return {
    discoveredSynergies: [],
    unlockedAchievements: [],
    wins: 0,
    gamesPlayed: 0,
    longestRunDays: 0,
    completedTours: [],
    acceptedAgbVersion: null,
    acceptedAgbAt: null,
    telemetryOptOut: false,
    awardedRunIds: [],
    bestSuppenaura: 0,
    settings: {
      volume: 0.65,
      muted: false,
      animSpeed: 'normal',
      highContrast: false,
      autoPauseInUpgradeTabs: true,
      devDiagnosticsEnabled: false,
      theme: readStoredThemePreference(),
    },
  };
}

export function migrateLoadedState(rawState: GameState): GameState {
  const occupied = new Set<string>();
  const placedFacilities = Array.isArray(rawState.placedFacilities)
    ? rawState.placedFacilities.map((facility) => {
        const migrated = { ...facility };
        const hasValidLon = typeof facility.lon === 'number' && Number.isFinite(facility.lon);
        const hasValidLat = typeof facility.lat === 'number' && Number.isFinite(facility.lat);
        if (hasValidLon) {
          migrated.lon = facility.lon;
        }
        if (hasValidLat) {
          migrated.lat = facility.lat;
        }
        if (facility.specialization !== undefined) {
          migrated.specialization = facility.specialization;
        }
        if (Array.isArray(facility.installedModules)) {
          migrated.installedModules = [...facility.installedModules];
        }
        migrated.exposureScore =
          typeof facility.exposureScore === 'number' && Number.isFinite(facility.exposureScore)
            ? facility.exposureScore
            : 0;
        migrated.citationDays =
          typeof facility.citationDays === 'number' && Number.isFinite(facility.citationDays)
            ? facility.citationDays
            : 0;
        migrated.dailyFineEur =
          typeof facility.dailyFineEur === 'number' && Number.isFinite(facility.dailyFineEur)
            ? facility.dailyFineEur
            : 0;

        const isSatellite = migrated.role === 'satellite';
        const hasValidHex =
          typeof facility.hexCol === 'number' &&
          Number.isInteger(facility.hexCol) &&
          facility.hexCol >= 0 &&
          facility.hexCol < HEX_LOD6_COLS &&
          typeof facility.hexRow === 'number' &&
          Number.isInteger(facility.hexRow) &&
          facility.hexRow >= 0 &&
          facility.hexRow < HEX_LOD6_ROWS;

        const existingKey = hasValidHex ? `${facility.hexCol},${facility.hexRow}` : '';
        let hexDrifted = false;
        if (hasValidHex && hasValidLon && hasValidLat) {
          const checkLL = hexToLonLat(
            facility.hexCol as number,
            facility.hexRow as number,
            HEX_MAX_LOD
          );
          let dLon = Math.abs(checkLL.lon - (facility.lon as number));
          if (dLon > 180) dLon = 360 - dLon;
          const dLat = Math.abs(checkLL.lat - (facility.lat as number));
          if (dLon > 0.25 || dLat > 0.25) {
            hexDrifted = true;
          }
        }
        const needsSnap = !hasValidHex || hexDrifted || (!isSatellite && occupied.has(existingKey));

        if (needsSnap) {
          const fallback = gridToLonLat(migrated.gx, migrated.gy, GRID_W, GRID_H);
          const baseLon = hasValidLon ? (migrated.lon as number) : fallback.lon;
          const baseLat = hasValidLat ? (migrated.lat as number) : fallback.lat;
          const baseHex = lonLatToHex(baseLon, baseLat, HEX_MAX_LOD);
          const snapped = isSatellite
            ? baseHex
            : findNearestFreeLandHex(
                baseHex.col,
                baseHex.row,
                occupied,
                migrated.role === 'carrier'
              );
          const centered = hexToLonLat(snapped.col, snapped.row, HEX_MAX_LOD);
          migrated.hexCol = snapped.col;
          migrated.hexRow = snapped.row;
          migrated.lon = centered.lon;
          migrated.lat = centered.lat;
        } else {
          migrated.hexCol = facility.hexCol;
          migrated.hexRow = facility.hexRow;
        }

        if (!isSatellite && migrated.hexCol !== undefined && migrated.hexRow !== undefined) {
          occupied.add(`${migrated.hexCol},${migrated.hexRow}`);
        }
        return migrated;
      })
    : [];

  const rawTelemetry = rawState.telemetry;
  const popupLog = Array.isArray(rawTelemetry?.popupLog) ? rawTelemetry.popupLog : [];
  const maxPopupSeq = popupLog.reduce(
    (max, entry) => (typeof entry?.seq === 'number' && entry.seq > max ? entry.seq : max),
    0
  );
  const nextPopupSeq =
    typeof rawTelemetry?.nextPopupSeq === 'number' &&
    Number.isFinite(rawTelemetry.nextPopupSeq) &&
    rawTelemetry.nextPopupSeq > maxPopupSeq
      ? rawTelemetry.nextPopupSeq
      : maxPopupSeq + 1;

  const resolvedRunId =
    typeof rawState.runId === 'string' && rawState.runId.length > 0
      ? rawState.runId
      : typeof rawTelemetry?.runId === 'string' && rawTelemetry.runId.length > 0
      ? rawTelemetry.runId
      : undefined;

  const telemetry = rawTelemetry
    ? {
        ...rawTelemetry,
        popupLog,
        nextPopupSeq,
        ...(resolvedRunId ? { runId: resolvedRunId } : {}),
      }
    : rawTelemetry;

  // Hydrate blockedFlags from explicit blockedFlags + legacy declinedSecrets
  const hydratedBlockedFlags = new Set<string>(
    Array.isArray(rawState.blockedFlags)
      ? rawState.blockedFlags.filter((f): f is string => typeof f === 'string')
      : []
  );
  const declinedSet = new Set(rawState.declinedSecrets ?? []);
  const ownedSet = new Set(rawState.unlockedNodes ?? []);
  for (const rule of BLOCKED_GATE_RULES) {
    if (declinedSet.has(rule.legacyDomain)) {
      hydratedBlockedFlags.add(rule.blockedFlag);
    }
  }

  const blockedPaths = new Set<string>();
  for (const flag of hydratedBlockedFlags) {
    for (const pid of BLOCKED_PATHS_BY_FLAG[flag] ?? []) {
      blockedPaths.add(pid);
    }
  }

  // Hydrate modular 1-tab path state from legacy discoveredSecrets / unlockedNodes (respecting blocked gates!)
  const hydratedUnlockedPaths = new Set<string>(STARTER_PATH_IDS);
  if (Array.isArray(rawState.unlockedPaths)) {
    for (const pid of rawState.unlockedPaths) {
      if (typeof pid === 'string' && !blockedPaths.has(pid)) {
        hydratedUnlockedPaths.add(pid);
      }
    }
  }
  for (const nid of ownedSet) {
    const p = NODE_PATH_MAP[nid];
    if (p) hydratedUnlockedPaths.add(p.id);
  }
  const legacySecrets = new Set(rawState.discoveredSecrets ?? []);
  for (const p of UPGRADE_PATHS) {
    if (p.legacyDomain && legacySecrets.has(p.legacyDomain) && !blockedPaths.has(p.id)) {
      hydratedUnlockedPaths.add(p.id);
    }
  }
  const unlockedPathsArr = Array.from(hydratedUnlockedPaths);
  const seenPathPopupsArr = Array.from(
    new Set([
      ...(Array.isArray(rawState.seenPathPopups) ? rawState.seenPathPopups : []),
      ...unlockedPathsArr,
    ])
  );

  // Mutually exclusive upgrade locks removed — clear any legacy lockedExclusiveGroups from older saves
  const hydratedExclusiveGroups: Record<string, string> = {};

  // Hydrate resourcePools from saved state or mirror legacy domainSystems pools
  const defaultPools = createInitialResourcePools();
  const hydratedPools = rawState.resourcePools
    ? { ...defaultPools, ...rawState.resourcePools }
    : {
        ...defaultPools,
        shadow_cash: {
          ...defaultPools.shadow_cash,
          amount: rawState.domainSystems?.mafia?.dirtyEur ?? 0,
          peakAmount: rawState.domainSystems?.mafia?.peakDirtyEur ?? 0,
        },
        raw_ore: {
          ...defaultPools.raw_ore,
          amount: rawState.domainSystems?.explosiv?.oreTons ?? 0,
        },
        refined_steel: {
          ...defaultPools.refined_steel,
          amount: rawState.domainSystems?.explosiv?.steelTons ?? 0,
        },
        device_stock: {
          ...defaultPools.device_stock,
          amount: rawState.domainSystems?.explosiv?.weaponsStock ?? 0,
        },
        fuel_reserve: {
          ...defaultPools.fuel_reserve,
          amount: rawState.domainSystems?.pyro?.fuelStockLiters ?? 0,
        },
        follower_network: {
          ...defaultPools.follower_network,
          amount: rawState.domainSystems?.guru?.cultFollowers ?? 0,
        },
      };

  const defaultGov = createInitialGovernanceState();
  const hydratedGovernance = rawState.governance
    ? {
        ...defaultGov,
        ...rawState.governance,
        activeMeasures: Array.isArray(rawState.governance.activeMeasures)
          ? rawState.governance.activeMeasures
          : [],
        probation: {
          ...defaultGov.probation,
          ...(rawState.governance.probation ?? {}),
          sealedRegionsUntilDay:
            rawState.governance.probation?.sealedRegionsUntilDay ?? {},
        },
      }
    : defaultGov;

  const defaultEq = createInitialEquilibriumState();
  const hydratedEquilibrium = rawState.equilibrium
    ? {
        ...defaultEq,
        ...rawState.equilibrium,
        liquidityStress: {
          ...defaultEq.liquidityStress,
          ...(rawState.equilibrium.liquidityStress ?? {}),
        },
        oversight: {
          ...defaultEq.oversight,
          ...(rawState.equilibrium.oversight ?? {}),
          hotspotRegions: Array.isArray(rawState.equilibrium.oversight?.hotspotRegions)
            ? rawState.equilibrium.oversight.hotspotRegions
            : [],
          regionStreakDays: rawState.equilibrium.oversight?.regionStreakDays ?? {},
        },
      }
    : defaultEq;

  let migratedState: GameState = {
    ...rawState,
    rnd: 0,
    inf: 0,
    placedFacilities,
    telemetry,
    unlockedPaths: unlockedPathsArr,
    seenPathPopups: seenPathPopupsArr,
    pendingPathReveals: Array.isArray(rawState.pendingPathReveals) ? rawState.pendingPathReveals : [],
    storyFlags: Array.isArray(rawState.storyFlags) ? rawState.storyFlags : [],
    storyMemory: Array.isArray(rawState.storyMemory) ? rawState.storyMemory : [],
    eventEscalation: rawState.eventEscalation ?? {},
    consecutiveLossDays: typeof rawState.consecutiveLossDays === 'number' ? rawState.consecutiveLossDays : 0,
    resourcePools: hydratedPools,
    auditFindings: Array.isArray(rawState.auditFindings) ? rawState.auditFindings : [],
    governance: hydratedGovernance,
    equilibrium: hydratedEquilibrium,
    eventLatches: rawState.eventLatches ?? {},
    lockedExclusiveGroups: hydratedExclusiveGroups,
    blockedFlags: Array.from(hydratedBlockedFlags),
    activeEnforcementNotice: rawState.activeEnforcementNotice ?? null,
    selectedFacilityTierKey:
      rawState.selectedFacilityTierKey === null || rawState.selectedFacilityTierKey === undefined
        ? null
        : rawState.selectedFacilityTierKey,
    autoExpansionPaused:
      typeof rawState.autoExpansionPaused === 'boolean' ? rawState.autoExpansionPaused : false,
    ...(typeof rawState.lastLobbyDay === 'number' && Number.isFinite(rawState.lastLobbyDay)
      ? { lastLobbyDay: rawState.lastLobbyDay }
      : {}),
    ...(resolvedRunId ? { runId: resolvedRunId } : {}),
  };

  // Silent one-time cleanup of legacy auto-build excess hubs & wash-kitchens (no maintenance UI buttons)
  if (!rawState.v6AltBugsCleaned && migratedState.regions && migratedState.placedFacilities.length > 0) {
    const savedNews = Array.isArray(migratedState.news) ? migratedState.news : [];
    const idleHubCount = migratedState.placedFacilities.filter(
      (f) => f.role === 'hub' && (f.utilization ?? 0) < 0.1
    ).length;
    if (idleHubCount > 3) {
      const hubRes = pruneIdleHubs(migratedState, 0.1);
      if (hubRes.ok) {
        migratedState = { ...hubRes.state, news: savedNews };
      }
    }
    const washCount = migratedState.placedFacilities.filter(
      (f) => f.specialization === 'schatten_waschkueche'
    ).length;
    const inflow = Math.max(0, migratedState.domainSystems?.mafia?.dailyDirtyIncomeEur ?? 0);
    const neededWash = inflow > 0 ? Math.max(1, Math.ceil((inflow * 1.75) / 380)) : 0;
    if (washCount >= 5 && washCount > Math.max(4, neededWash)) {
      const washRes = pruneExcessLaunderers(migratedState);
      if (washRes.ok) {
        migratedState = { ...washRes.state, news: savedNews };
      }
    }
    migratedState = { ...migratedState, v6AltBugsCleaned: true };
  }

  return {
    ...migratedState,
    ...(rawState.runSummary ? { runSummary: rawState.runSummary } : {}),
    sandboxEngines:
      rawState.sandboxEngines ??
      createInitialSandboxEnginesState(migratedState),
  };
}

export function getSaveSlots(): SaveSlotMeta[] {
  const storage = getStorage();
  return SAVE_SLOTS.map((slot) => {
    if (!storage) {
      return { slot, exists: false };
    }
    try {
      const raw = storage.getItem(SAVE_PREFIX + slot);
      if (!raw) {
        return { slot, exists: false };
      }
      const parsed = JSON.parse(raw) as StoredSaveEnvelope;
      if (!parsed?.state) {
        return { slot, exists: false };
      }
      return {
        slot,
        exists: true,
        version: typeof parsed.state.version === 'number' ? parsed.state.version : 1,
        companyName: parsed.state.companyName,
        day: parsed.state.day,
        globalMarketShare: parsed.state.globalMarketShare,
        authoritiesLevel: parsed.state.authoritiesLevel,
        difficulty: parsed.state.difficulty,
        gameMode: parsed.state.gameMode ?? 'standard',
        savedAt: parsed.savedAt,
      };
    } catch {
      return { slot, exists: false };
    }
  });
}

export function saveGame(slot: string, state: GameState): boolean {
  const storage = getStorage();
  if (!storage) return false;
  const savedAt = new Date().toISOString();
  try {
    const payload: StoredSaveEnvelope = {
      savedAt,
      state,
    };
    storage.setItem(SAVE_PREFIX + slot, JSON.stringify(payload));
    return true;
  } catch {
    // Fallback on mobile localStorage 5MB quota pressure: trim bulky historical telemetry arrays in stored copy only
    try {
      if (!state.telemetry) return false;
      const compactState: GameState = {
        ...state,
        telemetry: {
          ...state.telemetry,
          regionMatrix: (state.telemetry.regionMatrix ?? []).slice(-8),
          snapshots: (state.telemetry.snapshots ?? []).slice(-120),
          buildTimeline: (state.telemetry.buildTimeline ?? []).slice(-400),
          popupLog: (state.telemetry.popupLog ?? []).slice(-200),
        },
      };
      const fallbackPayload: StoredSaveEnvelope = {
        savedAt,
        state: compactState,
      };
      storage.setItem(SAVE_PREFIX + slot, JSON.stringify(fallbackPayload));
      return true;
    } catch {
      return false;
    }
  }
}

export function loadGame(slot: string): GameState | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(SAVE_PREFIX + slot);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSaveEnvelope;
    if (
      !parsed?.state ||
      typeof parsed.state.day !== 'number' ||
      parsed.state.version !== SUPPORTED_SAVE_VERSION
    ) {
      return null;
    }
    return migrateLoadedState(parsed.state);
  } catch {
    return null;
  }
}

export function deleteSave(slot: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(SAVE_PREFIX + slot);
  } catch {
    // ignore storage errors
  }
}

export function loadPersistentMeta(): PersistentMeta {
  const storage = getStorage();
  const defaults = createDefaultPersistentMeta();
  if (!storage) return defaults;
  try {
    const raw = storage.getItem(META_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistentMeta>;
    return {
      discoveredSynergies: Array.isArray(parsed.discoveredSynergies)
        ? parsed.discoveredSynergies
        : [],
      unlockedAchievements: Array.isArray(parsed.unlockedAchievements)
        ? parsed.unlockedAchievements
        : [],
      wins: typeof parsed.wins === 'number' ? parsed.wins : 0,
      gamesPlayed: typeof parsed.gamesPlayed === 'number' ? parsed.gamesPlayed : 0,
      longestRunDays: typeof parsed.longestRunDays === 'number' ? parsed.longestRunDays : 0,
      completedTours: Array.isArray(parsed.completedTours)
        ? parsed.completedTours.filter((id): id is string => typeof id === 'string')
        : [],
      acceptedAgbVersion:
        typeof parsed.acceptedAgbVersion === 'string' ? parsed.acceptedAgbVersion : null,
      acceptedAgbAt: typeof parsed.acceptedAgbAt === 'string' ? parsed.acceptedAgbAt : null,
      telemetryOptOut:
        typeof parsed.telemetryOptOut === 'boolean' ? parsed.telemetryOptOut : false,
      awardedRunIds: Array.isArray(parsed.awardedRunIds)
        ? parsed.awardedRunIds.filter((id): id is string => typeof id === 'string').slice(-500)
        : [],
      bestSuppenaura:
        typeof parsed.bestSuppenaura === 'number' && Number.isFinite(parsed.bestSuppenaura)
          ? Math.max(0, Math.min(10000, Math.round(parsed.bestSuppenaura)))
          : 0,
      settings: {
        ...defaults.settings,
        ...(parsed.settings ?? {}),
        autoPauseInUpgradeTabs:
          typeof parsed.settings?.autoPauseInUpgradeTabs === 'boolean'
            ? parsed.settings.autoPauseInUpgradeTabs
            : true,
        devDiagnosticsEnabled:
          typeof parsed.settings?.devDiagnosticsEnabled === 'boolean'
            ? parsed.settings.devDiagnosticsEnabled
            : false,
        theme:
          parsed.settings?.theme === 'light' ||
          parsed.settings?.theme === 'dark' ||
          parsed.settings?.theme === 'system'
            ? parsed.settings.theme
            : readStoredThemePreference(),
      },
    };
  } catch {
    return defaults;
  }
}

export function savePersistentMeta(meta: PersistentMeta): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const normalized: PersistentMeta = {
      ...meta,
      completedTours: Array.isArray(meta.completedTours)
        ? meta.completedTours.filter((id): id is string => typeof id === 'string')
        : [],
      acceptedAgbVersion:
        typeof meta.acceptedAgbVersion === 'string' ? meta.acceptedAgbVersion : null,
      acceptedAgbAt: typeof meta.acceptedAgbAt === 'string' ? meta.acceptedAgbAt : null,
      telemetryOptOut: typeof meta.telemetryOptOut === 'boolean' ? meta.telemetryOptOut : false,
      awardedRunIds: Array.isArray(meta.awardedRunIds)
        ? Array.from(new Set(meta.awardedRunIds.filter((id): id is string => typeof id === 'string'))).slice(-500)
        : [],
      bestSuppenaura:
        typeof meta.bestSuppenaura === 'number' && Number.isFinite(meta.bestSuppenaura)
          ? Math.max(0, Math.min(10000, Math.round(meta.bestSuppenaura)))
          : 0,
    };
    storage.setItem(META_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage errors
  }
}

export function resetAllStorage(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    for (const slot of SAVE_SLOTS) {
      storage.removeItem(SAVE_PREFIX + slot);
    }
    storage.removeItem(META_KEY);
  } catch {
    // ignore storage errors
  }
}
