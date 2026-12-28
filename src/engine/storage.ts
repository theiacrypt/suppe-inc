import type { GameState, PersistentMeta, SaveSlotMeta } from '../types/game';

const SAVE_SLOTS = ['autosave', 'slot_1', 'slot_2', 'slot_3'] as const;
const SAVE_PREFIX = 'suppe_inc_save_v1_';
const META_KEY = 'suppe_inc_meta_v1';
export const SUPPORTED_SAVE_VERSION = 4;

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
    settings: {
      volume: 0.65,
      muted: false,
      animSpeed: 'normal',
      highContrast: false,
      autoPauseInUpgradeTabs: true,
    },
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
    return parsed.state;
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
    storage.setItem(META_KEY, JSON.stringify(meta));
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
