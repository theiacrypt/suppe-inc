import { FACILITY_TIER_MAP, NODE_MAP } from '../data';
import {
  getCellIndex,
  getCellSeasonalTempC,
  getWorldGrid,
} from './worldGrid';
import type {
  DomainId,
  DomainSubsystemsState,
  GameState,
  NewsItem,
  PlacedFacility,
} from '../types/game';

export const SPECIAL_DOMAINS: DomainId[] = [
  'industrie',
  'militaer',
  'mafia',
  'biologie',
  'guru',
  'raumfahrt',
  'pyro',
  'explosiv',
  'tiefsee',
  'tech',
  'medien',
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function createInitialDomainSubsystems(): DomainSubsystemsState {
  return {
    mafia: {
      dirtyEur: 0,
      launderingCapacityPerDay: 0,
      dailyLaunderedEur: 0,
      dailyDirtyIncomeEur: 0,
      dailyTributeEur: 0,
      totalLaunderedEur: 0,
      peakDirtyEur: 0,
    },
    biology: {
      activeRatFacilities: 0,
      ratScandalsTriggered: 0,
      antThroughputFactor: 1.0,
      frozenAntDays: 0,
      maxLocalSighting: 0,
    },
    military: {
      activeContract: false,
      dailyQuotaLiters: 0,
      dailyDeliveredLiters: 0,
      missedQuotaDays: 0,
      contractIncomeEur: 0,
    },
    guru: {
      cultFollowers: 0,
      dailyDonationEur: 0,
      dropoutPressure: 0,
    },
    space: {
      orbitalSlotsUsed: 0,
      orbitalSlotsMax: 2,
      spaceportCount: 0,
      avgLaunchEfficiency: 0.75,
      rocketsLaunched: 0,
    },
    pyro: {
      flammabilityRating: 0,
      fuelStockLiters: 0,
      dailyFuelProducedLiters: 0,
      arcticMeltPct: 0,
      rocketFuelActive: false,
      fireIncidents: 0,
    },
    explosiv: {
      oreTons: 0,
      dailyOreMined: 0,
      steelTons: 0,
      dailySteelSmelted: 0,
      weaponsStock: 0,
      dailyWeaponsProduced: 0,
      robotsActive: 0,
      coupsExecuted: 0,
      embargoCount: 0,
    },
  };
}

export const SECRET_DOMAINS: ReadonlySet<DomainId> = new Set<DomainId>([
  'mafia',
  'militaer',
  'biologie',
  'guru',
  'raumfahrt',
  'pyro',
  'explosiv',
  'tiefsee',
  'tech',
  'medien',
]);

export function isSecretDomainActive(state: GameState, domain: DomainId): boolean {
  if (!SECRET_DOMAINS.has(domain)) return true;
  if ((state.declinedSecrets ?? []).includes(domain)) {
    // Even if previously declined via old event, owning a node activates the subsystem
    return state.unlockedNodes.some((id) => NODE_MAP[id]?.domain === domain);
  }
  return state.unlockedNodes.some((id) => NODE_MAP[id]?.domain === domain);
}

export function getActiveSpecialDomains(unlockedNodes: string[]): DomainId[] {
  const present = new Set<DomainId>();
  for (const id of unlockedNodes) {
    const node = NODE_MAP[id];
    if (node && node.domain !== 'gastro') {
      present.add(node.domain);
    }
  }
  return SPECIAL_DOMAINS.filter((d) => present.has(d));
}

export function computeLaunderingCapacity(state: GameState): number {
  const owned = new Set(state.unlockedNodes);
  const hasMafiaNode = state.unlockedNodes.some((id) => NODE_MAP[id]?.domain === 'mafia');
  // Small baseline petty-cash buffer so exploring Mafia doesn't immediately hard-stall before first Laundromat
  let cap = hasMafiaNode ? 180 : 0;

  for (const fac of state.placedFacilities) {
    if (fac.role === 'launder' || fac.tierKey === 'waschsalon') {
      cap += 520;
    } else if (fac.role === 'temple' || fac.tierKey === 'tempel') {
      // Cross-domain synergy: Guru temples quietly launder cash through donations
      cap += 380;
    }
    if (fac.specialization === 'schatten_waschkueche') {
      cap += 380;
    }
    if (fac.installedModules?.includes('hinterzimmer_safe')) {
      cap += 180;
    }
  }

  if (owned.has('spc_mafia_geldwaesche')) cap += 900;
  if (owned.has('inf_mafia_bank_turm')) cap += 4500;

  return cap;
}

export interface DomainSubsystemsUpdateResult {
  domainSystems: DomainSubsystemsState;
  placedFacilities: PlacedFacility[];
  regionCultUpdates: Record<string, number>;
  bonusNews: NewsItem[];
  extraAuthoritiesDelta: number;
  extraEurDelta: number;
  extraPrestigeHit: number;
  antFrostActive: boolean;
}

export function updateDomainSubsystems(state: GameState): DomainSubsystemsUpdateResult {
  const grid = getWorldGrid();
  const owned = new Set(state.unlockedNodes);
  const prev = state.domainSystems ?? createInitialDomainSubsystems();
  const bonusNews: NewsItem[] = [];

  let extraAuthoritiesDelta = 0;
  let extraEurDelta = 0;
  let extraPrestigeHit = 0;

  const mafiaActive = isSecretDomainActive(state, 'mafia');
  const bioActive = isSecretDomainActive(state, 'biologie');
  const milActive = isSecretDomainActive(state, 'militaer');
  const guruActive = isSecretDomainActive(state, 'guru');
  const spaceActive = isSecretDomainActive(state, 'raumfahrt');
  const pyroActive = isSecretDomainActive(state, 'pyro');
  const expActive = isSecretDomainActive(state, 'explosiv');

  const mafiaNodes = mafiaActive
    ? state.unlockedNodes.filter((id) => NODE_MAP[id]?.domain === 'mafia')
    : [];
  const milNodes = milActive
    ? state.unlockedNodes.filter((id) => NODE_MAP[id]?.domain === 'militaer')
    : [];
  const hasMafiaProtection =
    mafiaActive &&
    (owned.has('spc_mafia_kontakt') ||
      owned.has('inf_mafia_schatten_zellen') ||
      owned.has('spc_mafia_schatten_zellen') ||
      (milActive && owned.has('spc_mil_soeldner')));

  // ---------------------------------------------------------------------------
  // 1. MAFIA: Tribute in high-underworld cells, dirty income & laundering
  // ---------------------------------------------------------------------------
  let dailyTributeEur = 0;
  let launderFacilityCount = 0;
  let templeFacilityCount = 0;
  let sektenHqCount = 0;
  let meditationModuleCount = 0;
  let underworldSkimEur = 0;

  for (const fac of state.placedFacilities) {
    if (mafiaActive && (fac.role === 'launder' || fac.tierKey === 'waschsalon')) {
      launderFacilityCount += 1;
    }
    if (guruActive) {
      if (fac.role === 'temple' || fac.tierKey === 'tempel') {
        templeFacilityCount += 1;
      }
      if (fac.specialization === 'sekten_hq') {
        sektenHqCount += 1;
      }
      if (fac.installedModules?.includes('meditationsecke')) {
        meditationModuleCount += 1;
      }
    }
    if (fac.role === 'satellite' || !mafiaActive) continue;

    const idx = getCellIndex(fac.gx, fac.gy);
    const uw = grid.underworld[idx];
    const approxRev = Math.max(0, fac.dailyProfitEur > 0 ? fac.dailyProfitEur * 1.6 : fac.dailyPortions * 1.8);

    if (uw >= 62 && !hasMafiaProtection) {
      // 15%..25% tribute in high-underworld cells without protection/contact
      const rate = 0.15 + clamp((uw - 62) / 38, 0, 1) * 0.1;
      dailyTributeEur += approxRev * rate * 0.35;
    }

    if (mafiaNodes.length > 0 && (fac.role === 'launder' || uw >= 45)) {
      underworldSkimEur += 24 + (uw / 100) * 65;
    }
  }

  dailyTributeEur = mafiaActive ? round2(dailyTributeEur) : 0;
  const mafiaNodeDirtyIncome =
    mafiaActive && mafiaNodes.length > 0
      ? mafiaNodes.length * 75 +
        (owned.has('spc_mafia_geldwaesche') ? 260 : 0) +
        (owned.has('inf_mafia_bank_turm') ? 680 : 0)
      : 0;
  const launderDirtyIncome = mafiaActive ? launderFacilityCount * 160 : 0;
  const dailyDirtyIncomeEur = mafiaActive
    ? round2(mafiaNodeDirtyIncome + launderDirtyIncome + Math.min(1150, underworldSkimEur * 0.6))
    : 0;

  const launderingCapacityPerDay = mafiaActive ? computeLaunderingCapacity(state) : 0;
  const availableDirty = mafiaActive ? Math.max(0, prev.mafia.dirtyEur + dailyDirtyIncomeEur) : 0;
  const dailyLaunderedEur = mafiaActive ? round2(Math.min(availableDirty, launderingCapacityPerDay)) : 0;
  const nextDirtyEur = mafiaActive ? round2(Math.max(0, availableDirty - dailyLaunderedEur)) : 0;
  const totalLaunderedEur = round2(prev.mafia.totalLaunderedEur + dailyLaunderedEur);
  const peakDirtyEur = round2(Math.max(prev.mafia.peakDirtyEur, nextDirtyEur));

  extraEurDelta += dailyLaunderedEur;

  // ---------------------------------------------------------------------------
  // 2. BIOLOGY: Urban sewer rat capacity / sighting scandals & ant trail frost
  // ---------------------------------------------------------------------------
  const hasRatKitchen = bioActive && (state.mods.activeTags['ratten_kueche'] ?? 0) > 0;
  const hasTarnung = (state.mods.activeTags['tarnung'] ?? 0) > 0;
  const hasArtenschutz = bioActive && owned.has('spc_bio_artenschutz');
  const hasSuopdeutsche = owned.has('spc_ind_suopdeutsche');

  let ratDamping = 1.0;
  if (hasTarnung) ratDamping *= 0.58;
  if (launderFacilityCount > 0) {
    ratDamping *= Math.max(0.42, 1 - launderFacilityCount * 0.1);
  }
  if (hasArtenschutz) ratDamping *= 0.45;
  if (hasSuopdeutsche) ratDamping *= 0.5;

  let activeRatFacilities = 0;
  let ratScandalsTriggered = bioActive ? prev.biology.ratScandalsTriggered : 0;
  let maxLocalSighting = 0;
  let scandalsToday = 0;

  const updatedFacilities: PlacedFacility[] = state.placedFacilities.map((fac) => {
    if (fac.role === 'satellite') return fac;

    let sighting = fac.sightingScore ?? 0;
    if (!bioActive) {
      sighting = 0;
    } else if (hasRatKitchen) {
      activeRatFacilities += 1;
      const idx = getCellIndex(fac.gx, fac.gy);
      const authCtrl = grid.authorityControl[idx] / 100;
      const eco = grid.ecosystem[idx] / 100;
      const gain = (0.35 + authCtrl * 1.15 + eco * 0.45) * ratDamping;
      sighting += gain;

      if (sighting >= 100) {
        sighting = 28;
        if (scandalsToday < 1) {
          scandalsToday += 1;
          ratScandalsTriggered += 1;
          extraAuthoritiesDelta += 2.6;
          extraPrestigeHit += 5;
          bonusNews.push({
            id: `news_rat_scandal_${fac.id}_${state.day}`,
            day: state.day,
            headline: `RATTEN-SKANDAL in Filiale ${fac.id} (${fac.regionId})! Virales Video zwingt das Gesundheitsamt zum Eingreifen.`,
            category: 'crisis',
            regionId: fac.regionId,
          });
        }
      }
    } else if (sighting > 0) {
      sighting = Math.max(0, sighting - 1.5);
    }

    const roundedSighting = round2(clamp(sighting, 0, 100));
    if (roundedSighting > maxLocalSighting) {
      maxLocalSighting = roundedSighting;
    }

    return roundedSighting === fac.sightingScore
      ? fac
      : { ...fac, sightingScore: roundedSighting };
  });

  // Ant trail seasonal frost check
  const hasAntTech =
    bioActive &&
    (owned.has('inf_bio_ameisenstrassen') || owned.has('inf_bio_schwarm_drohnen'));
  const hasFrostProtection =
    owned.has('inf_bio_maulwurf') || owned.has('rez_ind_selbstwaermer');

  let antThroughputFactor = 1.0;
  let antFrostActive = false;
  let frozenAntDays = bioActive ? prev.biology.frozenAntDays : 0;

  if (hasAntTech && updatedFacilities.length > 0 && !hasFrostProtection) {
    let tempSum = 0;
    let tempCount = 0;
    for (const fac of updatedFacilities) {
      if (fac.role === 'satellite') continue;
      tempSum += getCellSeasonalTempC(getCellIndex(fac.gx, fac.gy), state.day);
      tempCount += 1;
    }
    const avgTemp = tempCount > 0 ? tempSum / tempCount : 15;
    if (avgTemp < 5) {
      antThroughputFactor = 0.2;
      antFrostActive = true;
      frozenAntDays += 1;
      if (frozenAntDays === 1 || frozenAntDays % 15 === 0) {
        bonusNews.push({
          id: `news_ant_frost_${state.day}`,
          day: state.day,
          headline: `Kältewelle (${avgTemp.toFixed(1)} °C): Ameisen-Lieferstraßen erstarren (20 % Durchsatz). Maulwurf-Tunnel oder Selbstwärmer nötig!`,
          category: 'warning',
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 3. MILITARY: Reliable contract quotas vs missed-quota penalties
  // ---------------------------------------------------------------------------
  const activeContract =
    milActive &&
    (owned.has('spc_mil_ausschreibung') || (state.mods.activeTags['militaer_freigabe'] ?? 0) > 0);

  let milFacilityCount = 0;
  let milCapacityLiters = 0;
  let hubAndCarrierCapLiters = 0;
  if (milActive) {
    for (const fac of updatedFacilities) {
      const tier = FACILITY_TIER_MAP[fac.tierKey];
      const cap = tier?.capacity ?? 0;
      const isMilDepot = fac.specialization === 'militaer_depot';
      if (
        fac.role === 'military' ||
        fac.tierKey === 'kaserne' ||
        fac.tierKey === 'feldkueche' ||
        fac.tierKey === 'bunker'
      ) {
        milFacilityCount += 1;
        milCapacityLiters += isMilDepot ? cap * 2 : cap;
      } else if (isMilDepot) {
        milCapacityLiters += cap * 2;
      } else if (fac.role === 'hub' || fac.role === 'carrier') {
        hubAndCarrierCapLiters += cap * 0.45;
      }
    }
  }

  let dailyQuotaLiters = 0;
  let dailyDeliveredLiters = 0;
  let contractIncomeEur = 0;
  let missedQuotaDays = milActive ? prev.military.missedQuotaDays : 0;

  if (activeContract) {
    dailyQuotaLiters = Math.round(
      320 + milNodes.length * 140 + milFacilityCount * 580
    );
    const grossDeliverable =
      milCapacityLiters * 0.85 +
      hubAndCarrierCapLiters * 0.55 +
      state.finance.totalPortions * 0.25;
    dailyDeliveredLiters = Math.round(
      grossDeliverable * Math.max(0.1, 1 - state.finance.avgSpoilageRate)
    );

    if (dailyDeliveredLiters >= dailyQuotaLiters) {
      contractIncomeEur = round2(dailyQuotaLiters * 0.65 + milFacilityCount * 110);
      extraEurDelta += contractIncomeEur;
    } else {
      missedQuotaDays += 1;
      contractIncomeEur = round2(dailyDeliveredLiters * 0.16);
      extraEurDelta += contractIncomeEur;
      extraAuthoritiesDelta += 0.85;
      if (missedQuotaDays === 1 || missedQuotaDays % 10 === 0) {
        bonusNews.push({
          id: `news_mil_miss_${state.day}`,
          day: state.day,
          headline: `Militär-Lieferquote verfehlt (${dailyDeliveredLiters}/${dailyQuotaLiters} L). Vertragsstrafe erhöht Behördendruck!`,
          category: 'warning',
        });
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 4. GURU: Cult follower conversion, donations & dropout pressure
  // ---------------------------------------------------------------------------
  const hasCult =
    guruActive &&
    ((state.mods.activeTags['kult_hingabe'] ?? 0) > 0 || templeFacilityCount > 0);
  const hasMediaCtrl = (state.mods.activeTags['medien_kontrolle'] ?? 0) > 0;
  const hasRelProtection = guruActive && (state.mods.activeTags['religionsschutz'] ?? 0) > 0;

  const regionCultUpdates: Record<string, number> = {};
  let totalFollowers = 0;
  let dropoutPressure = guruActive ? prev.guru.dropoutPressure : 0;
  let dailyDonationEur = 0;

  if (guruActive && hasCult) {
    // Average burnout per region from placed facilities (fallback to region center)
    const regionBurnoutSum: Record<string, number> = {};
    const regionBurnoutCnt: Record<string, number> = {};
    for (const fac of updatedFacilities) {
      if (fac.role === 'satellite') continue;
      const b = grid.burnout[getCellIndex(fac.gx, fac.gy)];
      regionBurnoutSum[fac.regionId] = (regionBurnoutSum[fac.regionId] ?? 0) + b;
      regionBurnoutCnt[fac.regionId] = (regionBurnoutCnt[fac.regionId] ?? 0) + 1;
    }

    const conversionBase =
      0.0028 + templeFacilityCount * 0.0012 + sektenHqCount * 0.0022;
    for (const [rId, rs] of Object.entries(state.regions)) {
      const prevCult = rs.cultFollowers ?? 0;
      const avgBurn =
        (regionBurnoutCnt[rId] ?? 0) > 0
          ? regionBurnoutSum[rId] / regionBurnoutCnt[rId]
          : 25;
      const burnMult = 0.6 + (avgBurn / 100) * 1.4;
      const gained = rs.dailyPortions * conversionBase * burnMult;
      const dropoutLoss = prevCult * (dropoutPressure / 100) * 0.012;
      const nextCult = Math.max(0, Math.round(prevCult + gained - dropoutLoss));
      regionCultUpdates[rId] = nextCult;
      totalFollowers += nextCult;
    }

    const donationRate =
      0.14 +
      (hasRelProtection ? 0.06 : 0) +
      Math.min(0.18, templeFacilityCount * 0.025) +
      sektenHqCount * 0.05 +
      Math.min(0.08, meditationModuleCount * 0.01);
    dailyDonationEur = round2(totalFollowers * donationRate);
    extraEurDelta += dailyDonationEur;

    // Dropout pressure rises with large cult & authority scrutiny, decays cleanly with investments
    let dpDelta =
      (totalFollowers > 800 ? 0.55 : 0.2) +
      (state.authoritiesLevel > 55 ? 0.5 : 0) +
      (state.physics.naturalness < 60 ? 0.45 : 0);
    if (state.physics.naturalness >= 85) dpDelta -= 0.35;
    if (hasMediaCtrl) dpDelta -= 0.45;
    if (hasRelProtection) dpDelta -= 0.55;
    if (templeFacilityCount > 0) dpDelta -= Math.min(0.9, templeFacilityCount * 0.25);
    if (sektenHqCount > 0) dpDelta -= sektenHqCount * 0.95;
    if (meditationModuleCount > 0) dpDelta -= Math.min(0.9, meditationModuleCount * 0.25);
    dropoutPressure = round2(clamp(dropoutPressure + dpDelta, 0, 100));
  } else {
    for (const rId of Object.keys(state.regions)) {
      regionCultUpdates[rId] = 0;
    }
    totalFollowers = 0;
    dropoutPressure = 0;
    dailyDonationEur = 0;
  }

  // ---------------------------------------------------------------------------
  // 5. SPACE: Spaceports, orbital slots, equatorial efficiency, rockets
  // ---------------------------------------------------------------------------
  let spaceportCount = 0;
  let orbitalSlotsUsed = 0;
  let launchEffSum = 0;

  if (spaceActive) {
    for (const fac of updatedFacilities) {
      if (fac.role === 'spaceport' || fac.tierKey === 'startplatz') {
        spaceportCount += 1;
        const orbVal = grid.orbital[getCellIndex(fac.gx, fac.gy)];
        // equator (orbVal=100) => ~1.0; polar (orbVal=12) => ~0.58; floor 0.52
        launchEffSum += clamp(0.52 + (orbVal / 100) * 0.48, 0.52, 1.0);
      } else if (fac.role === 'satellite' || fac.tierKey === 'satellit') {
        orbitalSlotsUsed += 1;
      }
    }
  }

  const orbitalSlotsMax = spaceActive
    ? 2 + spaceportCount * 2 + (owned.has('spc_raum_privatprogramm') ? 3 : 0)
    : 0;
  const avgLaunchEfficiency =
    spaceActive && spaceportCount > 0 ? round2(launchEffSum / spaceportCount) : 0.75;
  const rocketsLaunched =
    spaceActive && owned.has('inf_raum_raketen')
      ? prev.space.rocketsLaunched + Math.max(1, spaceportCount)
      : spaceActive
      ? prev.space.rocketsLaunched
      : 0;

  // ---------------------------------------------------------------------------
  // 6. PYRO: Flammability, fuel refinery, Arctic melt, rocket fuel
  // ---------------------------------------------------------------------------
  const flammabilityRating = pyroActive ? (state.physics.flammability ?? 0) : 0;
  const hasRefinery = pyroActive && owned.has('inf_pyro_raffinerie');
  const hasArcticMelt =
    pyroActive && (owned.has('inf_pyro_eis_schmelze') || owned.has('inf_pyro_polar_hafen'));
  const rocketFuelActive = pyroActive && owned.has('rez_pyro_raketentreibstoff');
  const hasFireIns =
    pyroActive && (owned.has('spc_pyro_versicherung') || owned.has('inf_pyro_brennkessel'));

  const dailyFuelProducedLiters = pyroActive
    ? hasRefinery
      ? Math.round(180 + Math.max(0, state.finance.spoilageLossEur) * 0.4 + flammabilityRating * 4)
      : flammabilityRating >= 20
      ? Math.round(flammabilityRating * 1.2)
      : 0
    : 0;
  const fuelStockLiters = pyroActive
    ? Math.round((prev.pyro?.fuelStockLiters ?? 0) + dailyFuelProducedLiters)
    : 0;
  const arcticMeltPct =
    pyroActive && hasArcticMelt
      ? round2(clamp((prev.pyro?.arcticMeltPct ?? 0) + (owned.has('inf_pyro_polar_hafen') ? 1.8 : 0.9), 0, 100))
      : pyroActive
      ? prev.pyro?.arcticMeltPct ?? 0
      : 0;

  let fireIncidents = pyroActive ? (prev.pyro?.fireIncidents ?? 0) : 0;
  if (
    pyroActive &&
    flammabilityRating >= 55 &&
    !hasFireIns &&
    state.day % 18 === 0 &&
    updatedFacilities.length > 0
  ) {
    fireIncidents += 1;
    extraAuthoritiesDelta += 1.2;
    extraPrestigeHit += 2;
    bonusNews.push({
      id: `news_pyro_fire_${state.day}`,
      day: state.day,
      headline: 'Küchenbrand durch hochprozentige Chili-Emulsion! Feuerwehr rückt aus.',
      category: 'warning',
    });
  }

  // ---------------------------------------------------------------------------
  // 7. EXPLOSIV: Ore mining, smelting to steel, weapons armory, robotics
  // ---------------------------------------------------------------------------
  let dailyOreMined = 0;
  let smelterCount = 0;
  let armoryCount = 0;
  let oreTons = expActive ? (prev.explosiv?.oreTons ?? 0) : 0;
  let dailySteelSmelted = 0;
  let steelTons = expActive ? (prev.explosiv?.steelTons ?? 0) : 0;
  let dailyWeaponsProduced = 0;
  let weaponsStock = expActive ? (prev.explosiv?.weaponsStock ?? 0) : 0;
  let robotsActive = expActive ? (prev.explosiv?.robotsActive ?? 0) : 0;

  if (expActive) {
    for (const fac of updatedFacilities) {
      if (fac.role === 'mine') {
        const oreRich = (grid.ore[getCellIndex(fac.gx, fac.gy)] ?? 20) / 100;
        dailyOreMined += 14 + oreRich * 42;
      } else if (fac.role === 'smelter') {
        smelterCount += 1;
      } else if (fac.role === 'armory') {
        armoryCount += 1;
      }
    }
    const hasBunkerMill = owned.has('inf_exp_bunker_werk');
    if (hasBunkerMill) {
      dailyOreMined *= 1.5;
    }
    dailyOreMined = round2(dailyOreMined);
    oreTons = round2(oreTons + dailyOreMined);
    if (smelterCount > 0 && oreTons > 0) {
      const pyroBonus = pyroActive && owned.has('rez_pyro_brennwert') ? 1.5 : 1.0;
      const maxSmelt = smelterCount * 22 * pyroBonus * (hasBunkerMill ? 2 : 1);
      const usedOre = Math.min(oreTons, maxSmelt * 1.4);
      oreTons = round2(oreTons - usedOre);
      dailySteelSmelted = round2(usedOre / 1.4);
    }
    steelTons = round2(steelTons + dailySteelSmelted);
    if (armoryCount > 0 && steelTons > 0) {
      const maxW = armoryCount * 15 * (hasBunkerMill ? 2 : 1);
      const usedSteel = Math.min(steelTons, maxW * 1.1);
      steelTons = round2(steelTons - usedSteel);
      dailyWeaponsProduced = round2(usedSteel / 1.1);
    }
    weaponsStock = round2(weaponsStock + dailyWeaponsProduced);
    robotsActive = owned.has('inf_exp_roboter_fabrik')
      ? Math.max(robotsActive, Math.min(500, Math.floor(steelTons * 0.8 + updatedFacilities.length)))
      : robotsActive;

    // Ore market sales income when metal trading unlocked
    if (owned.has('spc_exp_rohstoff_boerse') && dailySteelSmelted > 0) {
      extraEurDelta += round2(dailySteelSmelted * 1450);
    }
    // Weapons arms-dealer premium income
    if (owned.has('spc_exp_ruestungskonzern') && dailyWeaponsProduced > 0) {
      extraEurDelta += round2(dailyWeaponsProduced * 4800);
    }
  }

  return {
    domainSystems: {
      mafia: {
        dirtyEur: nextDirtyEur,
        launderingCapacityPerDay,
        dailyLaunderedEur,
        dailyDirtyIncomeEur,
        dailyTributeEur,
        totalLaunderedEur,
        peakDirtyEur,
      },
      biology: {
        activeRatFacilities,
        ratScandalsTriggered,
        antThroughputFactor,
        frozenAntDays,
        maxLocalSighting,
      },
      military: {
        activeContract,
        dailyQuotaLiters,
        dailyDeliveredLiters,
        missedQuotaDays,
        contractIncomeEur,
      },
      guru: {
        cultFollowers: totalFollowers,
        dailyDonationEur,
        dropoutPressure,
      },
      space: {
        orbitalSlotsUsed,
        orbitalSlotsMax,
        spaceportCount,
        avgLaunchEfficiency,
        rocketsLaunched,
      },
      pyro: {
        flammabilityRating,
        fuelStockLiters,
        dailyFuelProducedLiters,
        arcticMeltPct,
        rocketFuelActive,
        fireIncidents,
      },
      explosiv: {
        oreTons,
        dailyOreMined,
        steelTons,
        dailySteelSmelted,
        weaponsStock,
        dailyWeaponsProduced,
        robotsActive,
        coupsExecuted: prev.explosiv?.coupsExecuted ?? 0,
        embargoCount: prev.explosiv?.embargoCount ?? 0,
      },
    },
    placedFacilities: updatedFacilities,
    regionCultUpdates,
    bonusNews,
    extraAuthoritiesDelta: round2(extraAuthoritiesDelta),
    extraEurDelta: round2(extraEurDelta),
    extraPrestigeHit: round2(extraPrestigeHit),
    antFrostActive,
  };
}

export function canExecuteRegionalCoup(
  state: GameState,
  regionId: string
): { allowed: boolean; reason?: string } {
  const rs = state.regions[regionId];
  if (!rs) return { allowed: false, reason: 'Region unbekannt.' };
  if (rs.regimeStatus === 'coup') return { allowed: false, reason: 'Bereits ein Suppen-Protektorat.' };
  if (!state.unlockedNodes.includes('spc_exp_putsch')) {
    return { allowed: false, reason: 'Erfordert Operation Suppen-Putsch.' };
  }
  const hasWeapons = (state.domainSystems?.explosiv?.weaponsStock ?? 0) >= 25;
  if (!hasWeapons) {
    return { allowed: false, reason: 'Mindestens 25 Waffen-Einheiten benötigt.' };
  }
  const hasLever =
    state.unlockedNodes.includes('spc_exp_syndikat_waffen') ||
    state.unlockedNodes.includes('spc_exp_ruestungskonzern') ||
    (state.domainSystems?.guru?.cultFollowers ?? 0) >= 2500 ||
    state.placedFacilities.some((f) => f.regionId === regionId && (f.role === 'military' || f.role === 'temple' || f.role === 'launder'));
  if (!hasLever) {
    return { allowed: false, reason: 'Benötigt Machthebel (Mafia, Militär oder Guru) in der Region.' };
  }
  return { allowed: true };
}
