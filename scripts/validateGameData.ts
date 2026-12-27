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
import { composeDynamicEvent, CROSS_BRANCH_RIPPLES } from '../src/engine/eventComposer';
import { ACHIEVEMENTS, EVENT_TEMPLATES, NEWS_TEMPLATES } from '../src/engine/eventEngine';
import { buildFacilityInRegion } from '../src/engine/expansion';
import { checkNodePurchase } from '../src/engine/gearEngine';
import {
  advanceDay,
  claimRegionMilestone,
  createNewGameState,
  dismissStoryModal,
  purchaseNode,
  resolveActiveEvent,
  selectHqRegion,
} from '../src/engine/simulation';
import { exportTelemetryJson, formatTelemetryMarkdown } from '../src/engine/telemetryLogger';
import {
  canBuildOnCell,
  getCellIndex,
  getCellSeasonalTempC,
  getWorldGrid,
  GRID_H,
  GRID_SIZE,
  GRID_W,
} from '../src/engine/worldGrid';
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

function stripComments(code: string): string {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '');
}

function validateStaticData() {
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

  const uniqueIds = new Set(ALL_NODES.map((n) => n.id));
  assertCheck(
    'Eindeutige Node-IDs',
    uniqueIds.size === ALL_NODES.length,
    `${uniqueIds.size}/${ALL_NODES.length} eindeutig`
  );

  const collisions: string[] = [];
  (['rezept', 'infrastruktur', 'specials'] as TabId[]).forEach((tab) => {
    const seen = new Map<string, string>();
    for (const node of TREES_BY_TAB[tab].nodes) {
      const key = `${node.q},${node.r}`;
      const existing = seen.get(key);
      if (existing) collisions.push(`${tab}(${key}): ${existing} vs ${node.id}`);
      else seen.set(key, node.id);
    }
  });
  assertCheck(
    'Koordinaten-Kollisionen (q, r)',
    collisions.length === 0,
    collisions.length === 0 ? '0 Kollisionen in allen 3 Tabs' : collisions.join('; ')
  );

  const badPrereqs: string[] = [];
  const badTags: string[] = [];
  const badGates: string[] = [];
  const knownEventGates = new Set(Object.keys(EVENT_TEMPLATES));
  for (const node of ALL_NODES) {
    for (const p of node.prereq) {
      if (!NODE_MAP[p]) badPrereqs.push(`${node.id}.prereq -> ${p}`);
      else if (NODE_MAP[p].tab !== node.tab) badPrereqs.push(`${node.id}.prereq cross-tab -> ${p}`);
    }
    for (const up of node.unlockAnyOf ?? []) {
      if (!NODE_MAP[up]) badPrereqs.push(`${node.id}.unlockAnyOf -> ${up}`);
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
    'Prereq / unlockAnyOf / CrossTabPrereq',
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

  const badSynergies: string[] = [];
  for (const syn of SYNERGIES) {
    for (const req of syn.requiredNodes) {
      if (!NODE_MAP[req]) badSynergies.push(`${syn.id} -> ${req}`);
    }
  }
  assertCheck(
    'Synergien (45)',
    SYNERGIES.length === 45 && badSynergies.length === 0,
    `count=${SYNERGIES.length}, ungültige Refs=${badSynergies.length}`
  );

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

  const eventCount = Object.keys(EVENT_TEMPLATES).length;
  const rippleCount = Object.keys(CROSS_BRANCH_RIPPLES).length;
  const missingRipples = Object.values(CROSS_BRANCH_RIPPLES).filter((r) => !EVENT_TEMPLATES[r.eventId]);
  assertCheck(
    'Events, Ripples, Headlines & Erfolge',
    eventCount >= 40 && rippleCount >= 12 && missingRipples.length === 0 && NEWS_TEMPLATES.length >= 80 && ACHIEVEMENTS.length === 30,
    `events=${eventCount}, ripples=${rippleCount} (missing=${missingRipples.length}), headlines=${NEWS_TEMPLATES.length}, achievements=${ACHIEVEMENTS.length}`
  );

  // Topological sort across all 309 nodes (prereq + unlockAnyOf + crossTabPrereq)
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  for (const node of ALL_NODES) {
    inDegree.set(node.id, 0);
    adjacency.set(node.id, []);
  }
  for (const node of ALL_NODES) {
    const deps = new Set([...node.prereq, ...(node.unlockAnyOf ?? []), ...(node.crossTabPrereq ?? [])]);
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

  // Multi-Origin Reachability BFS (prereq ALL + unlockAnyOf ANY + crossTabPrereq ALL)
  const reachable = new Set<string>(
    ALL_NODES.filter((n) => n.prereq.length === 0 && (!n.unlockAnyOf || n.unlockAnyOf.length === 0)).map((n) => n.id)
  );
  const anchorCount = reachable.size;
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of ALL_NODES) {
      if (reachable.has(node.id)) continue;
      const pOk = node.prereq.every((id) => reachable.has(id));
      const cOk = (node.crossTabPrereq ?? []).every((id) => reachable.has(id));
      const uOk =
        !node.unlockAnyOf || node.unlockAnyOf.length === 0
          ? true
          : node.unlockAnyOf.some((id) => reachable.has(id));
      if (pOk && cOk && uOk) {
        reachable.add(node.id);
        changed = true;
      }
    }
  }
  assertCheck(
    'Multi-Origin Erreichbarkeit (100%)',
    reachable.size === ALL_NODES.length && anchorCount === 18,
    `anchors=${anchorCount} (6 pro Tab), erreichbar=${reachable.size}/${ALL_NODES.length}`
  );

  // Zero Math.random() calls in executable code inside src/engine/
  const engineDir = path.resolve(process.cwd(), 'src/engine');
  const randomHits: string[] = [];
  for (const file of fs.readdirSync(engineDir)) {
    if (!file.endsWith('.ts') && !file.endsWith('.tsx')) continue;
    const content = stripComments(fs.readFileSync(path.join(engineDir, file), 'utf8'));
    if (content.includes('Math.random')) randomHits.push(file);
  }
  assertCheck(
    'Zero Math.random() in src/engine/',
    randomHits.length === 0,
    randomHits.length === 0 ? '0 ausführbare Vorkommen' : `Gefunden in: ${randomHits.join(', ')}`
  );

  assertCheck(
    'Meta-Zähler konsistent',
    GAME_META.counts.systemTags === SYSTEM_TAGS.length &&
      GAME_META.counts.pressures === PRESSURES.length &&
      GAME_META.counts.regions === REGIONS.length &&
      GAME_META.counts.synergies === SYNERGIES.length,
    `tags=${SYSTEM_TAGS.length}, pressures=${PRESSURES.length}, regions=${REGIONS.length}, synergies=${SYNERGIES.length}`
  );
}

function validateEventComposer() {
  const baseEvt = EVENT_TEMPLATES['evt_hygiene_razzia'];
  const makeState = (extraNodes: string[]): GameState => {
    const base = selectHqRegion(createNewGameState('ComposerTest', 'standard'), 'reg_fr');
    return {
      ...base,
      unlockedNodes: Array.from(new Set([...base.unlockedNodes, ...extraNodes])),
    };
  };
  const sA = makeState(['rez_ind_konservierung', 'spc_ind_lobby']);
  const sB = makeState(['spc_bio_artenschutz', 'inf_mafia_waschsalon', 'spc_ind_suopdeutsche', 'spc_bio_ratten_koeche']);
  const sC = makeState(['spc_guru_religion', 'spc_mil_staatsgeheimnis', 'spc_raum_weltraumrecht']);

  const eA = composeDynamicEvent(sA, baseEvt);
  const eB = composeDynamicEvent(sB, baseEvt);
  const eC = composeDynamicEvent(sC, baseEvt);

  const distinctBodies = new Set([eA.body, eB.body, eC.body]).size === 3;
  const distinctOptions =
    eA.options.map((o) => o.label).join('|') !== eB.options.map((o) => o.label).join('|') &&
    eB.options.map((o) => o.label).join('|') !== eC.options.map((o) => o.label).join('|');
  const noRawIds = ![eA, eB, eC].some((e) =>
    /spc_|inf_|rez_|hygieneDruck|fahndungsDruck/.test(e.body + ' ' + e.options.map((o) => o.label + o.desc).join(' '))
  );

  assertCheck(
    'Event-Composer (3 Zweig-Kombinationen)',
    distinctBodies && distinctOptions && noRawIds,
    `bodies=3/3 unterschiedlich, opts=[A:${eA.options.length}, B:${eB.options.length}, C:${eC.options.length}], keine internen IDs=${noRawIds}`
  );
}

function validateWorldGrid() {
  const grid = getWorldGrid();
  let landCells = 0;
  let waterCells = 0;
  for (let i = 0; i < GRID_SIZE; i++) {
    if (grid.terrain[i] === 0) waterCells++;
    else landCells++;
  }
  const euIdx = getCellIndex(122, 35);
  const auIdx = getCellIndex(202, 92);
  const euJan = getCellSeasonalTempC(euIdx, 15);
  const euJul = getCellSeasonalTempC(euIdx, 196);
  const auJan = getCellSeasonalTempC(auIdx, 15);
  const auJul = getCellSeasonalTempC(auIdx, 196);
  const seasonFlipOk = euJul > euJan + 10 && auJan > auJul + 8;

  const oceanIdx = getCellIndex(85, 55);
  const waterBlockedForRetail = !canBuildOnCell(oceanIdx % GRID_W, Math.floor(oceanIdx / GRID_W), 'retail', []).valid;
  const waterAllowedForCarrier = canBuildOnCell(oceanIdx % GRID_W, Math.floor(oceanIdx / GRID_W), 'carrier', ['inf_mil_flugzeugtraeger']).valid;

  assertCheck(
    'WorldGrid 240×120 (28.800 Zellen)',
    grid.width === 240 && grid.height === 120 && landCells > 3500 && waterCells > 15000,
    `land=${landCells}, water=${waterCells}, total=${landCells + waterCells}`
  );
  assertCheck(
    'Saisonale Halbkugel-Inversion',
    seasonFlipOk,
    `Europa Jan=${euJan.toFixed(1)}°C / Jul=${euJul.toFixed(1)}°C | Australien Jan=${auJan.toFixed(1)}°C / Jul=${auJul.toFixed(1)}°C`
  );
  assertCheck(
    'Terrain-Maske (Wasser gesperrt / Träger erlaubt)',
    waterBlockedForRetail && waterAllowedForCarrier,
    `retailAufWasser=${!waterBlockedForRetail}, traegerAufWasser=${waterAllowedForCarrier}`
  );
}

function chooseBestEventOption(state: GameState, preferSafe: boolean): string {
  const evt = state.activeEvent!;
  const affordable = evt.options.filter((opt) => {
    if (opt.requiredTag && !(state.mods.activeTags[opt.requiredTag] > 0)) return false;
    if (opt.costEur && state.eur < opt.costEur) return false;
    if (opt.costRnd && state.rnd < opt.costRnd) return false;
    if (opt.costInf && state.inf < opt.costInf) return false;
    return true;
  });
  const pool = affordable.length > 0 ? affordable : evt.options;
  const ranked = pool
    .map((opt) => {
      let score = 0;
      if (preferSafe) {
        if (opt.effects.unlockEventGate) score += 250;
        if (opt.isGearCounter) score += 120;
        if (opt.effects.authoritiesDelta) score -= opt.effects.authoritiesDelta * 12;
        for (const v of Object.values(opt.effects.pressureDeltas ?? {})) score -= (v ?? 0) * 1.4;
        if (opt.effects.eurDelta) score += opt.effects.eurDelta * 0.01;
      } else {
        if (opt.effects.authoritiesDelta) score += opt.effects.authoritiesDelta * 15;
        for (const v of Object.values(opt.effects.pressureDeltas ?? {})) score += v ?? 0;
        if (opt.effects.blockRegionId) score += 30;
      }
      return { id: opt.id, score };
    })
    .sort((a, b) => b.score - a.score);
  return ranked[0]?.id ?? evt.options[0].id;
}

function drainStoryQueue(state: GameState, preferSafe: boolean): GameState {
  let guard = 0;
  while ((state.storyQueue.length > 0 || state.activeEvent) && guard < 20) {
    guard++;
    const front = state.storyQueue[0];
    if (front && front.kind !== 'event' && !(front.kind === 'domain' && front.event)) {
      state = dismissStoryModal(state);
    } else if (state.activeEvent) {
      const optId = chooseBestEventOption(state, preferSafe);
      state = resolveActiveEvent(state, optId);
    } else {
      state = dismissStoryModal(state);
    }
  }
  return state;
}

function runStrategy(
  label: string,
  hq: string,
  preferredDomains: DomainId[],
  priorityNodes: string[],
  maxDays = 750,
  opts?: { allowHubs?: boolean; reckless?: boolean }
): { state: GameState; days: number } {
  const difficulty = opts?.reckless ? 'crisis' : 'standard';
  let state = selectHqRegion(createNewGameState(`Test ${label}`, difficulty), hq);
  const domainSet = new Set<DomainId>(preferredDomains);

  for (let i = 0; i < maxDays && state.phase === 'playing'; i++) {
    state = drainStoryQueue(state, !opts?.reckless);

    if (!opts?.reckless) {
      for (const r of REGIONS) {
        if (state.regions[r.id].milestoneClaimable) {
          state = claimRegionMilestone(state, r.id);
        }
      }
    }

    for (const pid of priorityNodes) {
      if (state.unlockedNodes.includes(pid)) continue;
      if (checkNodePurchase(state, pid).canBuy) {
        const res = purchaseNode(state, pid);
        if (res.ok) state = res.state;
      }
    }

    let boughtToday = 0;
    const candidates = ALL_NODES.filter(
      (n) => domainSet.has(n.domain) && !state.unlockedNodes.includes(n.id)
    ).sort((a, b) => {
      const aAuto = a.expansionMode === 'full_auto' ? -1000 : a.expansionMode === 'semi_auto' ? -500 : 0;
      const bAuto = b.expansionMode === 'full_auto' ? -1000 : b.expansionMode === 'semi_auto' ? -500 : 0;
      return (aAuto + a.ring * 100 + a.cost.eur * 0.04) - (bAuto + b.ring * 100 + b.cost.eur * 0.04);
    });

    for (const node of candidates) {
      if (boughtToday >= 4) break;
      if (checkNodePurchase(state, node.id).canBuy) {
        const res = purchaseNode(state, node.id);
        if (res.ok) {
          state = res.state;
          boughtToday++;
        }
      }
    }

    if (!opts?.reckless && state.day % 5 === 0 && state.finance.netProfitEur >= -20) {
      const tiers = state.mods.unlockedFacilityTiers;
      const hubTier =
        opts?.allowHubs !== false
          ? tiers.find((t) => t.key === 'grosskueche') ?? tiers.find((t) => t.key === 'zentralkueche')
          : undefined;
      const launderTier = tiers.find((t) => t.key === 'waschsalon');
      const retailTiers = tiers.filter((t) => !t.role || t.role === 'retail' || t.role === 'military' || t.role === 'temple');
      const chosenRetail = retailTiers[Math.min(retailTiers.length - 1, state.day > 80 ? retailTiers.length - 1 : 3)] ?? tiers[0];

      if (
        hubTier &&
        (state.finance.undersuppliedCount > 0 || state.finance.avgHubUtilizationPct > 78) &&
        state.eur > hubTier.buildCostEur + 200
      ) {
        const target =
          REGIONS.filter((r) => state.regions[r.id].facilities.length > 0)
            .sort((a, b) => state.regions[a.id].hubSupplyRatio - state.regions[b.id].hubSupplyRatio)[0] ??
          REGIONS[0];
        const built = buildFacilityInRegion(state, target.id, hubTier.key);
        if (built.ok) state = built.state;
      } else if (
        launderTier &&
        state.domainSystems.mafia.dirtyEur > 1000 &&
        state.eur + state.domainSystems.mafia.dirtyEur > launderTier.buildCostEur + 100
      ) {
        const built = buildFacilityInRegion(state, state.hqRegionId ?? 'reg_de', launderTier.key);
        if (built.ok) state = built.state;
      } else if (chosenRetail && state.eur > chosenRetail.buildCostEur + (state.day < 40 ? 180 : 450)) {
        const target =
          REGIONS.filter((r) => state.regions[r.id].facilities.length === 0)
            .sort((a, b) => b.populationM - a.populationM)[0] ??
          REGIONS.filter((r) => state.regions[r.id].marketShare < 95)
            .sort((a, b) => a.fastFoodResistance - b.fastFoodResistance)[0];
        if (target) {
          const built = buildFacilityInRegion(state, target.id, chosenRetail.key);
          if (built.ok) state = built.state;
        }
      }
    }

    if (opts?.reckless && state.day % 4 === 0) {
      const hotExpensive = ['reg_us', 'reg_jp', 'reg_au', 'reg_me', 'reg_it', 'reg_in'];
      const rId = hotExpensive[state.day % hotExpensive.length];
      const tiers = state.mods.unlockedFacilityTiers;
      const pricey = tiers[tiers.length - 1];
      if (pricey && state.eur >= pricey.buildCostEur) {
        const built = buildFacilityInRegion(state, rId, pricey.key);
        if (built.ok) state = built.state;
      }
    }

    state = drainStoryQueue(state, !opts?.reckless);
    state = advanceDay(state);
  }
  return { state, days: state.day };
}

function main() {
  console.log('=== Suppe Inc. v3.0 Validierung ===\n');
  validateStaticData();
  validateWorldGrid();
  validateEventComposer();

  console.log('\n=== Headless-Balancing-Tests (v3.0 Multi-Origin) ===\n');

  const gastroOnly = runStrategy(
    'Pure Gastro',
    'reg_de',
    ['gastro'],
    ['rez_gazpacho', 'inf_zentralkueche', 'inf_franchise_handbuch', 'spc_hygiene_kurs'],
    450,
    { allowHubs: true }
  );
  console.log(
    `  Pure Gastro: phase=${gastroOnly.state.phase}, day=${gastroOnly.days}, share=${gastroOnly.state.globalMarketShare.toFixed(2)}%, gastroMax=${gastroOnly.state.telemetry.diagnostics.gastroOnlyMaxShare.toFixed(2)}%, auth=${gastroOnly.state.authoritiesLevel.toFixed(1)}%`
  );
  assertCheck(
    'Gastro-Glasdecke (< 50% ohne Spezial-Domänen)',
    gastroOnly.state.telemetry.diagnostics.gastroOnlyMaxShare < 50 && gastroOnly.state.phase !== 'victory',
    `gastroOnlyMaxShare=${gastroOnly.state.telemetry.diagnostics.gastroOnlyMaxShare.toFixed(2)}%, phase=${gastroOnly.state.phase}`
  );

  const run1 = runStrategy(
    'Industrie/Militär/Raumfahrt',
    'reg_de',
    ['gastro', 'industrie', 'militaer', 'raumfahrt'],
    [
      'rez_gazpacho', 'rez_tomaten', 'rez_salz_pfeffer', 'rez_ind_konservierung', 'rez_ind_ultrahoch',
      'inf_dreirad', 'inf_zentralkueche', 'inf_foodtruck', 'inf_franchise_handbuch',
      'inf_ind_grosskueche', 'inf_ind_container_modul', 'inf_ind_auto_franchise',
      'spc_hygiene_kurs', 'spc_kantine_deal', 'spc_mil_ausschreibung', 'spc_ind_deklaration',
      'spc_tech_messe', 'spc_raum_agentur',
    ],
    750
  );
  console.log(
    `  Pfad 1 (Ind/Mil/Raum): phase=${run1.state.phase}, day=${run1.days}, share=${run1.state.globalMarketShare.toFixed(2)}%, syn=${run1.state.activeSynergies.length}, revealed=${run1.state.revealedHiddenIslands.length}`
  );
  assertCheck(
    'Siegespfad 1 (Industrie + Militär + Raumfahrt)',
    run1.state.phase === 'victory',
    `phase=${run1.state.phase} an Tag ${run1.days} (Share ${run1.state.globalMarketShare.toFixed(2)}%, Syn=${run1.state.activeSynergies.length})`
  );

  const run2 = runStrategy(
    'Mafia/Biologie/Guru',
    'reg_de',
    ['gastro', 'mafia', 'biologie', 'guru'],
    [
      'rez_gazpacho', 'rez_karotten', 'rez_zwiebeln', 'rez_kuerbis', 'rez_ingwer',
      'inf_dreirad', 'inf_foodtruck', 'inf_bistro', 'inf_hinterhof_lager', 'inf_zentralkueche',
      'inf_franchise_handbuch', 'inf_mafia_hinterzimmer', 'inf_mafia_keller_tunnel', 'inf_mafia_schatten_zellen',
      'spc_lokal_pr', 'spc_nacht_kontakte', 'spc_mafia_kontakt', 'spc_mafia_pruefer_kauf',
      'spc_mafia_geldwaesche', 'inf_mafia_waschsalon', 'spc_foodblogger',
      'spc_uni_kooperation', 'spc_bio_laborratten', 'spc_bio_artenschutz', 'spc_lifestyle_mag', 'spc_guru_start',
      'spc_guru_gemeinschaft', 'spc_guru_religion', 'inf_guru_tempel',
    ],
    750
  );
  console.log(
    `  Pfad 2 (Mafia/Bio/Guru): phase=${run2.state.phase}, day=${run2.days}, share=${run2.state.globalMarketShare.toFixed(2)}%, syn=${run2.state.activeSynergies.length}, revealed=${run2.state.revealedHiddenIslands.length}`
  );
  assertCheck(
    'Siegespfad 2 (Mafia + Biologie + Guru)',
    run2.state.phase === 'victory',
    `phase=${run2.state.phase} an Tag ${run2.days} (Share ${run2.state.globalMarketShare.toFixed(2)}%, Syn=${run2.state.activeSynergies.length})`
  );

  const defeatRun = runStrategy(
    'Risiko ohne Gegenmaßnahmen',
    'reg_it',
    ['gastro', 'mafia', 'industrie'],
    [
      'rez_kartoffeln', 'rez_knoblauch', 'rez_mafia_espresso', 'rez_mafia_zucker_sirup', 'rez_mafia_taurin',
      'rez_ind_hefeextrakt', 'rez_ind_msg', 'rez_ind_roestaroma',
      'spc_lokal_pr', 'spc_nacht_kontakte', 'spc_mafia_importeur', 'spc_mafia_kontakt',
    ],
    600,
    { reckless: true }
  );
  console.log(
    `  Niederlage-Test: phase=${defeatRun.state.phase}, day=${defeatRun.days}, share=${defeatRun.state.globalMarketShare.toFixed(2)}%, auth=${defeatRun.state.authoritiesLevel.toFixed(1)}%`
  );
  assertCheck(
    'Headless Niederlage-Test',
    defeatRun.state.phase === 'defeat',
    `phase=${defeatRun.state.phase} an Tag ${defeatRun.days} (Behörden ${defeatRun.state.authoritiesLevel.toFixed(1)}%)`
  );

  const md = formatTelemetryMarkdown(run1.state);
  const jsonStr = exportTelemetryJson(run1.state);
  const parsedJson = JSON.parse(jsonStr);
  assertCheck(
    'Telemetrie-Logger & Exporte',
    run1.state.telemetry.snapshots.length >= 5 &&
      run1.state.telemetry.actions.length >= 10 &&
      md.includes('Telemetrie') &&
      Array.isArray(parsedJson.snapshots) &&
      Array.isArray(parsedJson.placedFacilities),
    `snapshots=${run1.state.telemetry.snapshots.length}, actions=${run1.state.telemetry.actions.length}, md=${md.length}B, json=${jsonStr.length}B`
  );

  const failed = results.filter((r) => !r.ok);
  console.log(`\nErgebnis: ${results.length - failed.length}/${results.length} Checks bestanden.`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

main();
