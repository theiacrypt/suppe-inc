import fs from 'node:fs';
import path from 'node:path';
import {
  ALL_NODES,
  GAME_META,
  INFRASTRUKTUR_TREE,
  NODE_MAP,
  PRESSURES,
  REGION_MAP,
  REGIONS,
  REZEPT_TREE,
  SPECIALS_TREE,
  SYNERGIES,
  SYSTEM_TAG_MAP,
  SYSTEM_TAGS,
  TREES_BY_TAB,
} from '../src/data/index';
import { ACHIEVEMENTS, EVENT_TEMPLATES, NEWS_TEMPLATES } from '../src/engine/eventEngine';
import { buildFacilityInRegion } from '../src/engine/expansion';
import { checkNodePurchase } from '../src/engine/gearEngine';
import {
  advanceDay,
  claimRegionMilestone,
  createNewGameState,
  purchaseNode,
  resolveActiveEvent,
  selectHqRegion,
} from '../src/engine/simulation';
import type { DomainId, GameState, TabId } from '../src/types/game';

interface CheckResult {
  name: string;
  ok: boolean;
  details: string;
}

const results: CheckResult[] = [];
function assertCheck(name: string, ok: boolean, details: string) {
  results.push({ name, ok, details });
  const icon = ok ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${name}: ${details}`);
}

function validateStaticData() {
  // 1. Node counts
  const tabCounts: Record<TabId, number> = {
    rezept: REZEPT_TREE.nodes.length,
    infrastruktur: INFRASTRUKTUR_TREE.nodes.length,
    specials: SPECIALS_TREE.nodes.length,
  };
  assertCheck(
    'Node-Anzahl',
    ALL_NODES.length === 309 && tabCounts.rezept === 103 && tabCounts.infrastruktur === 103 && tabCounts.specials === 103,
    `total=${ALL_NODES.length} (rezept=${tabCounts.rezept}, infra=${tabCounts.infrastruktur}, specials=${tabCounts.specials})`
  );

  // 2. Duplicate IDs
  const uniqueIds = new Set(ALL_NODES.map((n) => n.id));
  assertCheck(
    'Eindeutige Node-IDs',
    uniqueIds.size === ALL_NODES.length,
    `${uniqueIds.size}/${ALL_NODES.length} eindeutig`
  );

  // 3. Coordinate collisions per tab
  const collisions: string[] = [];
  (['rezept', 'infrastruktur', 'specials'] as TabId[]).forEach((tab) => {
    const seen = new Map<string, string>();
    for (const node of TREES_BY_TAB[tab].nodes) {
      const key = `${node.q},${node.r}`;
      const existing = seen.get(key);
      if (existing) {
        collisions.push(`${tab}(${key}): ${existing} vs ${node.id}`);
      } else {
        seen.set(key, node.id);
      }
    }
  });
  assertCheck(
    'Koordinaten-Kollisionen (q, r)',
    collisions.length === 0,
    collisions.length === 0 ? '0 Kollisionen in allen 3 Tabs' : collisions.join('; ')
  );

  // 4. Valid prerequisite IDs & crossTabPrereq IDs & tags
  const badPrereqs: string[] = [];
  const badTags: string[] = [];
  const badGates: string[] = [];
  const knownEventGates = new Set(Object.keys(EVENT_TEMPLATES));
  for (const node of ALL_NODES) {
    for (const p of node.prereq) {
      if (!NODE_MAP[p]) badPrereqs.push(`${node.id}.prereq -> ${p}`);
      else if (NODE_MAP[p].tab !== node.tab) badPrereqs.push(`${node.id}.prereq cross-tab -> ${p}`);
    }
    for (const cp of node.crossTabPrereq ?? []) {
      if (!NODE_MAP[cp]) badPrereqs.push(`${node.id}.crossTabPrereq -> ${cp}`);
      else if (NODE_MAP[cp].tab === node.tab) badPrereqs.push(`${node.id}.crossTabPrereq same-tab -> ${cp}`);
    }
    for (const t of node.tags ?? []) {
      if (!SYSTEM_TAG_MAP[t]) badTags.push(`${node.id}.tags -> ${t}`);
    }
    if (node.tagBonus && !SYSTEM_TAG_MAP[node.tagBonus.tag]) {
      badTags.push(`${node.id}.tagBonus -> ${node.tagBonus.tag}`);
    }
    if (node.eventGate && !knownEventGates.has(node.eventGate)) {
      badGates.push(`${node.id}.eventGate -> ${node.eventGate}`);
    }
  }
  assertCheck(
    'Prereq / CrossTabPrereq Referenzen',
    badPrereqs.length === 0,
    badPrereqs.length === 0 ? '100 % gültige IDs' : badPrereqs.join('; ')
  );
  assertCheck(
    'System-Tag Referenzen',
    badTags.length === 0,
    badTags.length === 0 ? `${SYSTEM_TAGS.length} Tags geprüft, 0 ungültige Referenzen` : badTags.join('; ')
  );
  assertCheck(
    'Event-Gate Referenzen',
    badGates.length === 0,
    badGates.length === 0 ? 'Alle eventGate-IDs vorhanden' : badGates.join('; ')
  );

  // 5. Synergy checks
  const badSynergies: string[] = [];
  for (const syn of SYNERGIES) {
    for (const req of syn.requiredNodes) {
      if (!NODE_MAP[req]) badSynergies.push(`${syn.id} -> ${req}`);
    }
  }
  assertCheck(
    'Synergien (45)',
    SYNERGIES.length === 45 && badSynergies.length === 0,
    `count=${SYNERGIES.length}, ungültige Refs=${badSynergies.length}${badSynergies.length ? ' (' + badSynergies.join(', ') + ')' : ''}`
  );

  // 6. Regions & pressures integrity
  const badRegionRefs: string[] = [];
  for (const r of REGIONS) {
    for (const ref of [...r.neighbors, ...r.seaRoutes, ...r.airRoutes]) {
      if (!REGION_MAP[ref]) badRegionRefs.push(`${r.id} -> ${ref}`);
    }
  }
  assertCheck(
    'Regionen (28) & Druckspeicher (8)',
    REGIONS.length === 28 && PRESSURES.length === 8 && badRegionRefs.length === 0,
    `regions=${REGIONS.length}, pressures=${PRESSURES.length}, badRefs=${badRegionRefs.length}`
  );

  // 7. Narrative asset counts
  const eventCount = Object.keys(EVENT_TEMPLATES).length;
  assertCheck(
    'Events, Headlines & Erfolge',
    eventCount >= 32 && NEWS_TEMPLATES.length >= 80 && ACHIEVEMENTS.length === 30,
    `events=${eventCount}, headlines=${NEWS_TEMPLATES.length}, achievements=${ACHIEVEMENTS.length}`
  );

  // 8. Topological sort across all 309 nodes (combined prereq + crossTabPrereq)
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  for (const node of ALL_NODES) {
    inDegree.set(node.id, 0);
    adjacency.set(node.id, []);
  }
  for (const node of ALL_NODES) {
    const deps = new Set([...node.prereq, ...(node.crossTabPrereq ?? [])]);
    inDegree.set(node.id, deps.size);
    for (const d of deps) {
      adjacency.get(d)?.push(node.id);
    }
  }
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  let visited = 0;
  while (queue.length > 0) {
    const cur = queue.shift()!;
    visited++;
    for (const nxt of adjacency.get(cur) ?? []) {
      const nd = (inDegree.get(nxt) ?? 0) - 1;
      inDegree.set(nxt, nd);
      if (nd === 0) queue.push(nxt);
    }
  }
  assertCheck(
    'Topologischer Sort (0 Zyklen)',
    visited === ALL_NODES.length,
    `${visited}/${ALL_NODES.length} Nodes sortiert (${ALL_NODES.length - visited} in Zyklen)`
  );

  // 9. Zero Math.random in src/engine/
  const engineDir = path.resolve(process.cwd(), 'src/engine');
  const randomHits: string[] = [];
  for (const file of fs.readdirSync(engineDir)) {
    if (!file.endsWith('.ts') && !file.endsWith('.tsx')) continue;
    const content = fs.readFileSync(path.join(engineDir, file), 'utf8');
    if (content.includes('Math.random')) {
      randomHits.push(file);
    }
  }
  assertCheck(
    'Zero Math.random() in src/engine/',
    randomHits.length === 0,
    randomHits.length === 0 ? '0 Vorkommen' : `Gefunden in: ${randomHits.join(', ')}`
  );

  // 10. Counts metadata sanity
  assertCheck(
    'Meta-Zähler konsistent',
    GAME_META.counts.systemTags === SYSTEM_TAGS.length &&
      GAME_META.counts.pressures === PRESSURES.length &&
      GAME_META.counts.regions === REGIONS.length &&
      GAME_META.counts.synergies === SYNERGIES.length,
    `tags=${SYSTEM_TAGS.length}, pressures=${PRESSURES.length}, regions=${REGIONS.length}, synergies=${SYNERGIES.length}`
  );
}

function chooseBestEventOption(state: GameState, preferSafe: boolean): string {
  const evt = state.activeEvent!;
  if (preferSafe) {
    // Prefer gear counters first, then options that reduce authorities/pressures or accept domain gates
    const ranked = evt.options
      .filter((opt) => {
        if (opt.requiredTag && !(state.mods.activeTags[opt.requiredTag] > 0)) return false;
        if (opt.costEur && state.eur < opt.costEur) return false;
        if (opt.costRnd && state.rnd < opt.costRnd) return false;
        if (opt.costInf && state.inf < opt.costInf) return false;
        return true;
      })
      .map((opt) => {
        let score = 0;
        if (opt.effects.unlockEventGate) score += 200;
        if (opt.isGearCounter) score += 100;
        if (opt.effects.authoritiesDelta) score -= opt.effects.authoritiesDelta * 10;
        for (const v of Object.values(opt.effects.pressureDeltas ?? {})) {
          score -= (v ?? 0) * 1.2;
        }
        if (opt.effects.eurDelta) score += opt.effects.eurDelta * 0.01;
        return { id: opt.id, score };
      })
      .sort((a, b) => b.score - a.score);
    return ranked[0]?.id ?? evt.options[0].id;
  } else {
    // Reckless path to test defeat: pick highest authoritiesDelta / pressureDeltas
    const ranked = evt.options
      .filter((opt) => {
        if (opt.requiredTag && !(state.mods.activeTags[opt.requiredTag] > 0)) return false;
        if (opt.costEur && state.eur < opt.costEur) return false;
        return true;
      })
      .map((opt) => {
        let badScore = 0;
        if (opt.effects.authoritiesDelta) badScore += opt.effects.authoritiesDelta * 15;
        for (const v of Object.values(opt.effects.pressureDeltas ?? {})) {
          badScore += v ?? 0;
        }
        if (opt.effects.blockRegionId) badScore += 25;
        return { id: opt.id, badScore };
      })
      .sort((a, b) => b.badScore - a.badScore);
    return ranked[0]?.id ?? evt.options[0].id;
  }
}

function runVictoryStrategy(
  label: string,
  hq: string,
  preferredDomains: DomainId[],
  priorityNodes: string[],
  maxDays = 900
): { state: GameState; days: number } {
  let state = selectHqRegion(createNewGameState(`Test ${label}`, 'standard'), hq);
  const domainSet = new Set<DomainId>(['gastro', ...preferredDomains]);

  for (let i = 0; i < maxDays && state.phase === 'playing'; i++) {
    // Resolve events safely
    while (state.activeEvent) {
      const optId = chooseBestEventOption(state, true);
      state = resolveActiveEvent(state, optId);
    }

    // Claim milestones
    for (const r of REGIONS) {
      if (state.regions[r.id].milestoneClaimable) {
        state = claimRegionMilestone(state, r.id);
      }
    }

    // Buy priority nodes first
    for (const pid of priorityNodes) {
      if (state.unlockedNodes.includes(pid)) continue;
      if (checkNodePurchase(state, pid).canBuy) {
        const res = purchaseNode(state, pid);
        if (res.ok) state = res.state;
      }
    }

    // Buy affordable nodes matching preferred domains (up to 4 per day to mimic human play)
    let boughtToday = 0;
    const candidates = ALL_NODES.filter(
      (n) => domainSet.has(n.domain) && !state.unlockedNodes.includes(n.id)
    ).sort((a, b) => {
      const aAuto = a.expansionMode === 'full_auto' ? -1000 : a.expansionMode === 'semi_auto' ? -500 : 0;
      const bAuto = b.expansionMode === 'full_auto' ? -1000 : b.expansionMode === 'semi_auto' ? -500 : 0;
      const aScore = aAuto + a.ring * 100 + a.cost.eur * 0.05;
      const bScore = bAuto + b.ring * 100 + b.cost.eur * 0.05;
      return aScore - bScore;
    });

    for (const node of candidates) {
      if (boughtToday >= 4) break;
      const check = checkNodePurchase(state, node.id);
      if (check.canBuy) {
        const res = purchaseNode(state, node.id);
        if (res.ok) {
          state = res.state;
          boughtToday++;
        }
      }
    }

    // Build facilities strategically while saving a small reserve
    if (state.day % 4 === 0 && state.finance.netProfitEur >= 0) {
      const tiers = state.mods.unlockedFacilityTiers;
      const tier = tiers[Math.min(tiers.length - 1, state.day > 80 ? tiers.length - 1 : 2)] ?? tiers[0];
      const reserve = state.day < 40 ? 220 : 600;
      if (tier && state.eur > tier.buildCostEur + reserve) {
        // Pick unentered region first, else lowest share active region
        const target =
          REGIONS.filter((r) => state.regions[r.id].facilities.length === 0)
            .sort((a, b) => b.populationM - a.populationM)[0] ??
          REGIONS.filter((r) => state.regions[r.id].marketShare < 95)
            .sort((a, b) => a.fastFoodResistance - b.fastFoodResistance)[0];
        if (target) {
          const built = buildFacilityInRegion(state, target.id, tier.key);
          if (built.ok) state = built.state;
        }
      }
    }

    state = advanceDay(state);
  }

  return { state, days: state.day };
}

function runDefeatStrategy(maxDays = 700): { state: GameState; days: number } {
  // Start on crisis difficulty in Italy (hot + high resistance -> high spoilage/cost), pursue addictive/mafia nodes without mitigation, pick reckless event options
  let state = selectHqRegion(createNewGameState('Risiko-Kette', 'crisis'), 'reg_it');
  const recklessOrder = [
    'rez_kartoffeln',
    'rez_knoblauch',
    'rez_mafia_espresso',
    'rez_mafia_zucker_sirup',
    'rez_mafia_taurin',
    'rez_tomaten',
    'rez_salz_pfeffer',
    'rez_ind_hefeextrakt',
    'rez_ind_msg',
    'rez_ind_konservierung',
    'rez_ind_roestaroma',
    'rez_ind_appetit_trigger',
    'inf_diner',
    'inf_flagship',
    'spc_lokal_pr',
    'spc_nacht_kontakte',
    'spc_mafia_importeur',
    'spc_mafia_kontakt',
    'spc_mafia_kassen',
    'spc_mafia_geldwaesche',
  ];

  // Force reckless overspending into hot/expensive regions without cold recipe or hygiene mitigation
  for (let i = 0; i < maxDays && state.phase === 'playing'; i++) {
    while (state.activeEvent) {
      const optId = chooseBestEventOption(state, false);
      state = resolveActiveEvent(state, optId);
    }

    for (const pid of recklessOrder) {
      if (state.unlockedNodes.includes(pid)) continue;
      if (checkNodePurchase(state, pid).canBuy) {
        const res = purchaseNode(state, pid);
        if (res.ok) state = res.state;
      }
    }

    // Overbuild in hot/high-rent regions to cause hygiene & cost crises
    if (state.day % 5 === 0) {
      const hotExpensive = ['reg_us', 'reg_jp', 'reg_au', 'reg_me', 'reg_it', 'reg_in'];
      const rId = hotExpensive[state.day % hotExpensive.length];
      const tiers = state.mods.unlockedFacilityTiers;
      const pricey = tiers[tiers.length - 1];
      if (pricey && state.eur >= pricey.buildCostEur) {
        const built = buildFacilityInRegion(state, rId, pricey.key);
        if (built.ok) state = built.state;
      }
    }

    state = advanceDay(state);
  }
  return { state, days: state.day };
}

function main() {
  console.log('=== Suppe Inc. Validierung ===\n');
  validateStaticData();

  console.log('\n=== Headless-Simulations-Tests ===\n');

  const indMilPriority = [
    'rez_gazpacho',
    'rez_tomaten',
    'rez_salz_pfeffer',
    'rez_ind_konservierung',
    'rez_ind_ultrahoch',
    'inf_dreirad',
    'inf_zentralkueche',
    'inf_foodtruck',
    'inf_franchise_handbuch',
    'inf_ind_grosskueche',
    'inf_ind_container_modul',
    'inf_ind_auto_franchise',
    'spc_hygiene_kurs',
    'spc_kantine_deal',
    'spc_mil_ausschreibung',
    'spc_ind_deklaration',
  ];
  const run1 = runVictoryStrategy('Industrie/Militär', 'reg_de', ['industrie', 'militaer'], indMilPriority, 900);
  console.log(
    `  Pfad 1 (Gastro → Industrie/Militär): phase=${run1.state.phase}, day=${run1.days}, share=${run1.state.globalMarketShare.toFixed(2)}%, auth=${run1.state.authoritiesLevel.toFixed(1)}%, nodes=${run1.state.unlockedNodes.length}, syn=${run1.state.activeSynergies.length}, profit=${run1.state.finance.netProfitEur.toFixed(0)}€/d`
  );
  assertCheck(
    'Headless Siegespfad 1 (Industrie/Militär)',
    run1.state.phase === 'victory',
    `phase=${run1.state.phase} an Tag ${run1.days} (Marktanteil ${run1.state.globalMarketShare.toFixed(2)}%, Behörden ${run1.state.authoritiesLevel.toFixed(1)}%)`
  );

  const mafBioSpacePriority = [
    'rez_gazpacho',
    'rez_karotten',
    'rez_zwiebeln',
    'rez_kuerbis',
    'rez_kokos_curry',
    'inf_dreirad',
    'inf_foodtruck',
    'inf_bistro',
    'inf_hinterhof_lager',
    'inf_franchise_handbuch',
    'inf_mafia_hinterzimmer',
    'inf_mafia_keller_tunnel',
    'inf_mafia_schatten_zellen',
    'inf_vakuum_pack',
    'spc_lokal_pr',
    'spc_nacht_kontakte',
    'spc_mafia_kontakt',
    'spc_foodblogger',
    'spc_uni_kooperation',
    'spc_bio_laborratten',
    'spc_tech_messe',
    'spc_raum_agentur',
  ];
  const run2 = runVictoryStrategy(
    'Mafia/Biologie/Raumfahrt',
    'reg_de',
    ['mafia', 'biologie', 'raumfahrt'],
    mafBioSpacePriority,
    900
  );
  console.log(
    `  Pfad 2 (Gastro → Mafia/Biologie/Raumfahrt): phase=${run2.state.phase}, day=${run2.days}, share=${run2.state.globalMarketShare.toFixed(2)}%, auth=${run2.state.authoritiesLevel.toFixed(1)}%, nodes=${run2.state.unlockedNodes.length}, syn=${run2.state.activeSynergies.length}, profit=${run2.state.finance.netProfitEur.toFixed(0)}€/d`
  );
  assertCheck(
    'Headless Siegespfad 2 (Mafia/Biologie/Raumfahrt)',
    run2.state.phase === 'victory',
    `phase=${run2.state.phase} an Tag ${run2.days} (Marktanteil ${run2.state.globalMarketShare.toFixed(2)}%, Behörden ${run2.state.authoritiesLevel.toFixed(1)}%)`
  );

  const defeatRun = runDefeatStrategy(700);
  console.log(
    `  Niederlage-Test (Risiko ohne Gegenmaßnahmen): phase=${defeatRun.state.phase}, day=${defeatRun.days}, share=${defeatRun.state.globalMarketShare.toFixed(2)}%, auth=${defeatRun.state.authoritiesLevel.toFixed(1)}%, hyg=${defeatRun.state.pressures.hygieneDruck.value.toFixed(1)}, fah=${defeatRun.state.pressures.fahndungsDruck.value.toFixed(1)}, kos=${defeatRun.state.pressures.kostenDruck.value.toFixed(1)}`
  );
  assertCheck(
    'Headless Niederlage-Test',
    defeatRun.state.phase === 'defeat',
    `phase=${defeatRun.state.phase} an Tag ${defeatRun.days} (Behörden ${defeatRun.state.authoritiesLevel.toFixed(1)}%)`
  );

  const failed = results.filter((r) => !r.ok);
  console.log(`\nErgebnis: ${results.length - failed.length}/${results.length} Checks bestanden.`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

main();
