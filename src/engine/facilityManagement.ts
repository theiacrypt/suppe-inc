import {
  FACILITY_TIER_LABELS,
  FACILITY_TIER_MAP,
  NODE_MAP,
  REGION_MAP,
  getFacilityRoleForTierKey,
} from '../data';
import {
  FACILITY_MODULE_MAP,
  FACILITY_SPEC_MAP,
  getModuleSlotCount,
  getNextUpgradeTierKey,
  isModuleUnlocked,
  isSpecializationUnlocked,
} from '../data/facilityUpgrades';
import { computeRegionAndGlobalEconomy } from './economy';
import { syncRegionFacilitiesFromPlaced } from './expansion';
import { recordTelemetryAction } from './telemetryLogger';
import type {
  FacilityModuleId,
  FacilitySpecializationId,
  GameState,
  NewsItem,
  PlacedFacility,
} from '../types/game';

export interface FacilityOpResult {
  ok: boolean;
  error?: string;
  state: GameState;
}

const LOBBY_COST_INF = 120;
const LOBBY_COOLDOWN_DAYS = 15;

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function getUpgradeCostEur(tierKey: string, nextTierKey: string): number {
  const curTier = FACILITY_TIER_MAP[tierKey];
  const nextTier = FACILITY_TIER_MAP[nextTierKey];
  if (!curTier || !nextTier) return 0;
  return Math.max(500, Math.round((nextTier.buildCostEur - curTier.buildCostEur) * 1.15));
}

export function getDemolishRefundEur(fac: PlacedFacility): number {
  const curTier = FACILITY_TIER_MAP[fac.tierKey];
  const tierRefund = (curTier?.buildCostEur ?? 0) * 0.55;
  const moduleRefund = (fac.installedModules ?? []).reduce((sum, modId) => {
    const mod = FACILITY_MODULE_MAP[modId];
    return sum + (mod?.costEur ?? 0) * 0.4;
  }, 0);
  return Math.round(tierRefund + moduleRefund);
}

export function upgradeFacilityTier(
  state: GameState,
  facilityId: string
): FacilityOpResult {
  const fac = state.placedFacilities.find((f) => f.id === facilityId);
  if (!fac) {
    return { ok: false, error: 'Filiale nicht gefunden.', state };
  }

  const nextTierKey = getNextUpgradeTierKey(fac.tierKey);
  if (!nextTierKey) {
    return {
      ok: false,
      error: 'Diese Filiale ist bereits auf der höchsten Ausbaustufe.',
      state,
    };
  }

  const nextTier = FACILITY_TIER_MAP[nextTierKey];
  if (!nextTier) {
    return { ok: false, error: 'Ziel-Ausbaustufe nicht gefunden.', state };
  }

  if (nextTier.unlockNodeId && !state.unlockedNodes.includes(nextTier.unlockNodeId)) {
    const nodeName = NODE_MAP[nextTier.unlockNodeId]?.name ?? nextTier.unlockNodeId;
    return {
      ok: false,
      error: `Benötigt erst das Upgrade „${nodeName}“ im Infrastruktur-Tree.`,
      state,
    };
  }

  const costEur = getUpgradeCostEur(fac.tierKey, nextTierKey);
  if (state.eur < costEur) {
    return {
      ok: false,
      error: `Zu wenig sauberes Budget (${Math.floor(state.eur)} € / ${costEur} €).`,
      state,
    };
  }

  const nextRole = nextTier.role ?? getFacilityRoleForTierKey(nextTierKey);
  const nextPlaced = state.placedFacilities.map((f) =>
    f.id === facilityId
      ? {
          ...f,
          tierKey: nextTierKey,
          role: nextRole,
          ...(f.hexCol !== undefined ? { hexCol: f.hexCol } : {}),
          ...(f.hexRow !== undefined ? { hexRow: f.hexRow } : {}),
        }
      : f
  );

  const draft: GameState = {
    ...state,
    eur: round2(state.eur - costEur),
    placedFacilities: nextPlaced,
    regions: syncRegionFacilitiesFromPlaced(state.regions, nextPlaced),
  };

  const econ = computeRegionAndGlobalEconomy(draft, false);
  const prevLabel = FACILITY_TIER_LABELS[fac.tierKey] ?? fac.tierKey;
  const nextLabel = FACILITY_TIER_LABELS[nextTierKey] ?? nextTierKey;
  const regionName = REGION_MAP[fac.regionId]?.name ?? fac.regionId;
  const telemetry = recordTelemetryAction(
    draft,
    'UPGRADE',
    `${prevLabel} -> ${nextLabel} in ${regionName} (${facilityId}) für ${costEur} €`
  );

  return {
    ok: true,
    state: {
      ...draft,
      regions: econ.regions,
      placedFacilities: econ.placedFacilities,
      finance: econ.finance,
      globalMarketShare: econ.globalMarketShare,
      telemetry,
    },
  };
}

export function demolishFacility(
  state: GameState,
  facilityId: string
): FacilityOpResult {
  const fac = state.placedFacilities.find((f) => f.id === facilityId);
  if (!fac) {
    return { ok: false, error: 'Filiale nicht gefunden.', state };
  }

  if (state.placedFacilities.length <= 1) {
    return {
      ok: false,
      error: 'Die letzte Filiale kann nicht abgerissen werden.',
      state,
    };
  }

  const refundEur = getDemolishRefundEur(fac);
  const nextPlaced = state.placedFacilities.filter((f) => f.id !== facilityId);

  let nextFacilityNames = state.facilityNames;
  if (state.facilityNames && Object.prototype.hasOwnProperty.call(state.facilityNames, facilityId)) {
    nextFacilityNames = { ...state.facilityNames };
    delete nextFacilityNames[facilityId];
  }

  const nextSpace =
    fac.role === 'satellite'
      ? {
          ...state.domainSystems.space,
          orbitalSlotsUsed: Math.max(0, state.domainSystems.space.orbitalSlotsUsed - 1),
        }
      : fac.role === 'spaceport'
      ? {
          ...state.domainSystems.space,
          spaceportCount: Math.max(0, state.domainSystems.space.spaceportCount - 1),
          orbitalSlotsMax: Math.max(0, state.domainSystems.space.orbitalSlotsMax - 2),
        }
      : state.domainSystems.space;

  const draft: GameState = {
    ...state,
    eur: round2(state.eur + refundEur),
    placedFacilities: nextPlaced,
    regions: syncRegionFacilitiesFromPlaced(state.regions, nextPlaced),
    facilityNames: nextFacilityNames,
    domainSystems: {
      ...state.domainSystems,
      space: nextSpace,
    },
  };

  const econ = computeRegionAndGlobalEconomy(draft, false);
  const label = FACILITY_TIER_LABELS[fac.tierKey] ?? fac.tierKey;
  const regionName = REGION_MAP[fac.regionId]?.name ?? fac.regionId;
  const telemetry = recordTelemetryAction(
    draft,
    'DEMOLISH',
    `${label} in ${regionName} (${facilityId}) abgerissen (+${refundEur} € Rückerstattung)`
  );

  return {
    ok: true,
    state: {
      ...draft,
      regions: econ.regions,
      placedFacilities: econ.placedFacilities,
      finance: econ.finance,
      globalMarketShare: econ.globalMarketShare,
      telemetry,
    },
  };
}

export function renameFacility(
  state: GameState,
  facilityId: string,
  name: string
): FacilityOpResult {
  const fac = state.placedFacilities.find((f) => f.id === facilityId);
  if (!fac) {
    return { ok: false, error: 'Filiale nicht gefunden.', state };
  }

  const trimmed = name.trim().slice(0, 40);
  const nextNames: Record<string, string> = { ...(state.facilityNames ?? {}) };
  if (trimmed.length > 0) {
    nextNames[facilityId] = trimmed;
  } else {
    delete nextNames[facilityId];
  }

  return {
    ok: true,
    state: {
      ...state,
      facilityNames: nextNames,
    },
  };
}

export function assignFacilitySpecialization(
  state: GameState,
  facilityId: string,
  specId: FacilitySpecializationId
): FacilityOpResult {
  const fac = state.placedFacilities.find((f) => f.id === facilityId);
  if (!fac) {
    return { ok: false, error: 'Filiale nicht gefunden.', state };
  }

  const spec = FACILITY_SPEC_MAP[specId];
  if (!spec) {
    return { ok: false, error: 'Spezialisierung unbekannt.', state };
  }

  const currentSpec = fac.specialization ?? 'none';
  if (currentSpec === specId) {
    return { ok: true, state };
  }

  if (!spec.allowedRoles.includes(fac.role)) {
    return {
      ok: false,
      error: `„${spec.name}“ ist für diesen Gebäudetyp (${fac.role}) nicht zugelassen.`,
      state,
    };
  }

  let costEur = 0;
  let costRnd = 0;
  let costInf = 0;

  if (specId !== 'none') {
    const unlockCheck = isSpecializationUnlocked(
      spec,
      state.unlockedNodes,
      state.mods.activeTags,
      state.discoveredSecrets ?? []
    );
    if (!unlockCheck.unlocked) {
      return {
        ok: false,
        error: unlockCheck.reason ?? 'Spezialisierung ist noch nicht freigeschaltet.',
        state,
      };
    }

    if (spec.maxGlobal !== undefined) {
      const globalCount = state.placedFacilities.filter(
        (f) => f.id !== facilityId && f.specialization === specId
      ).length;
      if (globalCount >= spec.maxGlobal) {
        return {
          ok: false,
          error: `Maximal ${spec.maxGlobal}× weltweit erlaubt („${spec.name}“ ist bereits vergeben).`,
          state,
        };
      }
    }

    if (spec.maxPerRegion !== undefined) {
      const regionCount = state.placedFacilities.filter(
        (f) =>
          f.id !== facilityId &&
          f.regionId === fac.regionId &&
          f.specialization === specId
      ).length;
      if (regionCount >= spec.maxPerRegion) {
        return {
          ok: false,
          error: `Maximal ${spec.maxPerRegion}× pro Region erlaubt („${spec.name}“ existiert hier bereits).`,
          state,
        };
      }
    }

    costEur = spec.costEur;
    costRnd = spec.costRnd;
    costInf = spec.costInf;

    if (state.eur < costEur || state.rnd < costRnd || state.inf < costInf) {
      return {
        ok: false,
        error: `Ressourcen fehlen (benötigt: ${costEur} €, ${costRnd} F&E, ${costInf} INF).`,
        state,
      };
    }
  }

  const nextPlaced = state.placedFacilities.map((f) =>
    f.id === facilityId
      ? {
          ...f,
          specialization: specId,
          ...(f.hexCol !== undefined ? { hexCol: f.hexCol } : {}),
          ...(f.hexRow !== undefined ? { hexRow: f.hexRow } : {}),
        }
      : f
  );

  const draft: GameState = {
    ...state,
    eur: round2(state.eur - costEur),
    rnd: round2(state.rnd - costRnd),
    inf: round2(state.inf - costInf),
    placedFacilities: nextPlaced,
  };

  const econ = computeRegionAndGlobalEconomy(draft, false);
  const regionName = REGION_MAP[fac.regionId]?.name ?? fac.regionId;
  const telemetry = recordTelemetryAction(
    draft,
    'ROLE',
    `${facilityId} (${regionName}): Rolle -> ${spec.shortLabel}${costEur > 0 ? ` (${costEur} €, ${costRnd} F&E, ${costInf} INF)` : ' (kostenlos)'}`
  );

  return {
    ok: true,
    state: {
      ...draft,
      regions: econ.regions,
      placedFacilities: econ.placedFacilities,
      finance: econ.finance,
      globalMarketShare: econ.globalMarketShare,
      telemetry,
    },
  };
}

export function installFacilityModule(
  state: GameState,
  facilityId: string,
  moduleId: FacilityModuleId
): FacilityOpResult {
  const fac = state.placedFacilities.find((f) => f.id === facilityId);
  if (!fac) {
    return { ok: false, error: 'Filiale nicht gefunden.', state };
  }

  const mod = FACILITY_MODULE_MAP[moduleId];
  if (!mod) {
    return { ok: false, error: 'Modul unbekannt.', state };
  }

  const installed = fac.installedModules ?? [];
  if (installed.includes(moduleId)) {
    return {
      ok: false,
      error: `„${mod.shortLabel}“ ist hier bereits eingebaut.`,
      state,
    };
  }

  const slotLimit = getModuleSlotCount(fac.tierKey, fac.role);
  if (installed.length >= slotLimit) {
    return {
      ok: false,
      error: `Alle Modul-Slots belegt (${installed.length}/${slotLimit}). Baue die Filiale zuerst aus.`,
      state,
    };
  }

  if (!mod.allowedRoles.includes(fac.role)) {
    return {
      ok: false,
      error: `„${mod.name}“ ist für diesen Gebäudetyp (${fac.role}) nicht kompatibel.`,
      state,
    };
  }

  const unlockCheck = isModuleUnlocked(
    mod,
    state.unlockedNodes,
    state.mods.activeTags,
    state.discoveredSecrets ?? []
  );
  if (!unlockCheck.unlocked) {
    return {
      ok: false,
      error: unlockCheck.reason ?? 'Modul ist noch nicht freigeschaltet.',
      state,
    };
  }

  if (state.eur < mod.costEur || state.rnd < mod.costRnd || state.inf < mod.costInf) {
    return {
      ok: false,
      error: `Ressourcen fehlen (benötigt: ${mod.costEur} €, ${mod.costRnd} F&E, ${mod.costInf} INF).`,
      state,
    };
  }

  const nextPlaced = state.placedFacilities.map((f) =>
    f.id === facilityId
      ? {
          ...f,
          installedModules: [...(f.installedModules ?? []), moduleId],
          ...(f.hexCol !== undefined ? { hexCol: f.hexCol } : {}),
          ...(f.hexRow !== undefined ? { hexRow: f.hexRow } : {}),
        }
      : f
  );

  const draft: GameState = {
    ...state,
    eur: round2(state.eur - mod.costEur),
    rnd: round2(state.rnd - mod.costRnd),
    inf: round2(state.inf - mod.costInf),
    placedFacilities: nextPlaced,
  };

  const econ = computeRegionAndGlobalEconomy(draft, false);
  const regionName = REGION_MAP[fac.regionId]?.name ?? fac.regionId;
  const telemetry = recordTelemetryAction(
    draft,
    'MODULE',
    `+${mod.shortLabel} in ${facilityId} (${regionName}) für ${mod.costEur} €, ${mod.costRnd} F&E, ${mod.costInf} INF`
  );

  return {
    ok: true,
    state: {
      ...draft,
      regions: econ.regions,
      placedFacilities: econ.placedFacilities,
      finance: econ.finance,
      globalMarketShare: econ.globalMarketShare,
      telemetry,
    },
  };
}

export function removeFacilityModule(
  state: GameState,
  facilityId: string,
  moduleId: FacilityModuleId
): FacilityOpResult {
  const fac = state.placedFacilities.find((f) => f.id === facilityId);
  if (!fac) {
    return { ok: false, error: 'Filiale nicht gefunden.', state };
  }

  const installed = fac.installedModules ?? [];
  if (!installed.includes(moduleId)) {
    return { ok: false, error: 'Dieses Modul ist hier nicht installiert.', state };
  }

  const mod = FACILITY_MODULE_MAP[moduleId];
  const refundEur = Math.round((mod?.costEur ?? 0) * 0.35);

  const nextPlaced = state.placedFacilities.map((f) =>
    f.id === facilityId
      ? {
          ...f,
          installedModules: (f.installedModules ?? []).filter((m) => m !== moduleId),
          ...(f.hexCol !== undefined ? { hexCol: f.hexCol } : {}),
          ...(f.hexRow !== undefined ? { hexRow: f.hexRow } : {}),
        }
      : f
  );

  const draft: GameState = {
    ...state,
    eur: round2(state.eur + refundEur),
    placedFacilities: nextPlaced,
  };

  const econ = computeRegionAndGlobalEconomy(draft, false);
  const regionName = REGION_MAP[fac.regionId]?.name ?? fac.regionId;
  const telemetry = recordTelemetryAction(
    draft,
    'MODULE',
    `-${mod?.shortLabel ?? moduleId} aus ${facilityId} (${regionName}) (+${refundEur} €)`
  );

  return {
    ok: true,
    state: {
      ...draft,
      regions: econ.regions,
      placedFacilities: econ.placedFacilities,
      finance: econ.finance,
      globalMarketShare: econ.globalMarketShare,
      telemetry,
    },
  };
}

export function executeInfLobbying(state: GameState): FacilityOpResult {
  if (state.lastLobbyDay !== undefined && state.day - state.lastLobbyDay < LOBBY_COOLDOWN_DAYS) {
    const remaining = LOBBY_COOLDOWN_DAYS - (state.day - state.lastLobbyDay);
    return {
      ok: false,
      error: `Lobby-Kampagne noch ${remaining} Tag${remaining === 1 ? '' : 'e'} im Cooldown.`,
      state,
    };
  }

  if (state.inf < LOBBY_COST_INF) {
    return {
      ok: false,
      error: `Zu wenig Einfluss (${Math.floor(state.inf)} / ${LOBBY_COST_INF} INF).`,
      state,
    };
  }

  const nextFacilities = state.placedFacilities.map((f) => ({
    ...f,
    exposureScore: round2(clamp((f.exposureScore ?? 0) - 18, 0, 100)),
    citationDays: Math.max(0, (f.citationDays ?? 0) - 3),
  }));

  const newMaxExposure = nextFacilities.reduce(
    (m, f) => Math.max(m, f.exposureScore ?? 0),
    0
  );
  const newCitedCount = nextFacilities.filter((f) => (f.citationDays ?? 0) > 0).length;
  const newMaxCitationDays = nextFacilities.reduce(
    (m, f) => Math.max(m, f.citationDays ?? 0),
    0
  );

  const prevEq = state.equilibrium;
  let nextEquilibrium = prevEq;
  if (prevEq) {
    const nextStreaks: Record<string, number> = {};
    for (const [rId, days] of Object.entries(prevEq.oversight.regionStreakDays ?? {})) {
      const reduced = Math.max(0, days - 2);
      if (reduced > 0) nextStreaks[rId] = reduced;
    }
    nextEquilibrium = {
      ...prevEq,
      oversight: {
        ...prevEq.oversight,
        maxSiteExposure: round2(newMaxExposure),
        citedFacilityCount: newCitedCount,
        maxCitationDays: newMaxCitationDays,
        regionStreakDays: nextStreaks,
        hotspotRegions: prevEq.oversight.hotspotRegions
          .map((h) => ({ ...h, streakDays: Math.max(0, h.streakDays - 2) }))
          .filter((h) => h.streakDays > 0 || h.weightedScore > 0),
      },
    };
  }

  const newsItem: NewsItem = {
    id: `news_lobby_d${state.day}_${Math.round(state.inf)}`,
    day: state.day,
    headline: `Einfluss-Kampagne wirkt: Standort-Exponiertheit um 18 Punkte gesenkt, laufende Auflagen verkürzt.`,
    category: 'info',
  };

  const telemetry = recordTelemetryAction(
    state,
    'LOBBY',
    `INF-Lobbying (-${LOBBY_COST_INF} INF): Spitzen-Exponiertheit ${state.authoritiesLevel.toFixed(1)} -> ${newMaxExposure.toFixed(1)}, Auflagen ${newCitedCount}`
  );

  return {
    ok: true,
    state: {
      ...state,
      inf: round2(state.inf - LOBBY_COST_INF),
      authoritiesLevel: round2(newMaxExposure),
      placedFacilities: nextFacilities,
      equilibrium: nextEquilibrium,
      lastLobbyDay: state.day,
      news: [newsItem, ...state.news].slice(0, 120),
      telemetry,
    },
  };
}

export function toggleAutoExpansionPaused(state: GameState): FacilityOpResult {
  const nextPaused = !state.autoExpansionPaused;
  const telemetry = recordTelemetryAction(
    state,
    'AUTO_EXP',
    nextPaused
      ? 'Auto-Expansion vom Spieler pausiert.'
      : 'Auto-Expansion vom Spieler fortgesetzt.'
  );

  return {
    ok: true,
    state: {
      ...state,
      autoExpansionPaused: nextPaused,
      telemetry,
    },
  };
}
