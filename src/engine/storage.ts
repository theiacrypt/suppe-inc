import type { GameState, PersistentMeta, SaveSlotMeta } from '../types/game';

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
    settings: {
      volume: 0.65,
      muted: false,
      animSpeed: 'normal',
      highContrast: false,
      autoPauseInUpgradeTabs: true,
    },
  };
}

function migrateLoadedState(rawState: GameState): GameState {
  const placedFacilities = Array.isArray(rawState.placedFacilities)
    ? rawState.placedFacilities.map((facility) => {
        const migrated = { ...facility };
        if (typeof facility.lon === 'number' && Number.isFinite(facility.lon)) {
          migrated.lon = facility.lon;
        }
        if (typeof facility.lat === 'number' && Number.isFinite(facility.lat)) {
          migrated.lat = facility.lat;
        }
        if (facility.specialization !== undefined) {
          migrated.specialization = facility.specialization;
        }
        if (Array.isArray(facility.installedModules)) {
          migrated.installedModules = [...facility.installedModules];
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

  return {
    ...rawState,
    placedFacilities,
    telemetry,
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
  try {
    const payload: StoredSaveEnvelope = {
      savedAt: new Date().toISOString(),
      state,
    };
    storage.setItem(SAVE_PREFIX + slot, JSON.stringify(payload));
    return true;
  } catch {
    return false;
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
      settings: {
        ...defaults.settings,
        ...(parsed.settings ?? {}),
        autoPauseInUpgradeTabs:
          typeof parsed.settings?.autoPauseInUpgradeTabs === 'boolean'
            ? parsed.settings.autoPauseInUpgradeTabs
            : true,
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
