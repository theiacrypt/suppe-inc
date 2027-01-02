import type { GameState, PersistentMeta, SaveSlotMeta } from '../types/game';

const SAVES_ENDPOINT = '/api/saves';

export interface CloudOverview {
  slots: SaveSlotMeta[];
  meta: PersistentMeta | null;
}

export interface CloudSavePayload {
  slot: string;
  savedAt: string;
  state: GameState;
}

function authHeaders(token: string, json = false): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (json) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

export async function fetchCloudOverview(token: string): Promise<CloudOverview | null> {
  try {
    const res = await fetch(SAVES_ENDPOINT, {
      method: 'GET',
      headers: authHeaders(token),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      slots?: SaveSlotMeta[];
      meta?: PersistentMeta | null;
    };
    if (!data?.ok) return null;
    return {
      slots: Array.isArray(data.slots) ? data.slots : [],
      meta: data.meta && typeof data.meta === 'object' ? data.meta : null,
    };
  } catch (err) {
    console.warn('Cloud overview fetch failed:', err);
    return null;
  }
}

export async function loadCloudSave(token: string, slot: string): Promise<CloudSavePayload | null> {
  try {
    const res = await fetch(`${SAVES_ENDPOINT}?slot=${encodeURIComponent(slot)}`, {
      method: 'GET',
      headers: authHeaders(token),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      slot?: string;
      savedAt?: string;
      state?: GameState;
    };
    if (!data?.ok || !data.state) return null;
    return {
      slot: data.slot || slot,
      savedAt: data.savedAt || new Date().toISOString(),
      state: data.state,
    };
  } catch (err) {
    console.warn(`Cloud load failed for slot ${slot}:`, err);
    return null;
  }
}

export async function uploadCloudSave(
  token: string,
  slot: string,
  state: GameState,
  savedAt = new Date().toISOString()
): Promise<boolean> {
  try {
    const res = await fetch(SAVES_ENDPOINT, {
      method: 'PUT',
      headers: authHeaders(token, true),
      body: JSON.stringify({ slot, state, savedAt }),
    });
    return res.ok;
  } catch (err) {
    console.warn(`Cloud upload failed for slot ${slot}:`, err);
    return false;
  }
}

export async function uploadCloudMeta(token: string, meta: PersistentMeta): Promise<boolean> {
  try {
    const res = await fetch(SAVES_ENDPOINT, {
      method: 'PUT',
      headers: authHeaders(token, true),
      body: JSON.stringify({ meta }),
    });
    return res.ok;
  } catch (err) {
    console.warn('Cloud meta upload failed:', err);
    return false;
  }
}

export async function deleteCloudSave(token: string, slot: string): Promise<boolean> {
  try {
    const res = await fetch(`${SAVES_ENDPOINT}?slot=${encodeURIComponent(slot)}`, {
      method: 'DELETE',
      headers: authHeaders(token),
    });
    return res.ok;
  } catch (err) {
    console.warn(`Cloud delete failed for slot ${slot}:`, err);
    return false;
  }
}

export function mergeSaveSlots(
  localSlots: SaveSlotMeta[],
  cloudSlots: SaveSlotMeta[]
): SaveSlotMeta[] {
  const cloudBySlot = new Map<string, SaveSlotMeta>();
  for (const c of cloudSlots) {
    if (c.exists) {
      cloudBySlot.set(c.slot, { ...c, source: 'cloud' });
    }
  }

  return localSlots.map((local) => {
    const cloud = cloudBySlot.get(local.slot);
    if (!cloud) {
      return local.exists ? { ...local, source: 'local' } : local;
    }
    if (!local.exists) {
      return cloud;
    }
    const localTime = local.savedAt ? Date.parse(local.savedAt) : 0;
    const cloudTime = cloud.savedAt ? Date.parse(cloud.savedAt) : 0;
    if (Number.isFinite(cloudTime) && cloudTime > (Number.isFinite(localTime) ? localTime : 0)) {
      return cloud;
    }
    return { ...local, source: 'local' };
  });
}

export function mergePersistentMeta(
  local: PersistentMeta,
  cloud: PersistentMeta
): PersistentMeta {
  const union = (a: string[] | undefined, b: string[] | undefined): string[] =>
    Array.from(new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]));

  return {
    ...local,
    discoveredSynergies: union(local.discoveredSynergies, cloud.discoveredSynergies),
    unlockedAchievements: union(local.unlockedAchievements, cloud.unlockedAchievements),
    completedTours: union(local.completedTours, cloud.completedTours),
    awardedRunIds: union(local.awardedRunIds, cloud.awardedRunIds),
    bestSuppenaura: Math.max(local.bestSuppenaura || 0, cloud.bestSuppenaura || 0),
    wins: Math.max(local.wins || 0, cloud.wins || 0),
    gamesPlayed: Math.max(local.gamesPlayed || 0, cloud.gamesPlayed || 0),
    longestRunDays: Math.max(local.longestRunDays || 0, cloud.longestRunDays || 0),
    acceptedAgbVersion: local.acceptedAgbVersion ?? cloud.acceptedAgbVersion ?? null,
    acceptedAgbAt: local.acceptedAgbAt ?? cloud.acceptedAgbAt ?? null,
  };
}
