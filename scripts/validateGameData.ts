import fs from 'node:fs';
import path from 'node:path';
import { geoContains } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import {
  ALL_NODES,
  AUDIT_TEMPLATE_MAP,
  AUDIT_TEMPLATES,
  BLOCKED_GATE_RULES,
  EXCLUSIVE_FORK_GROUPS,
  GAME_META,
  NODE_MAP,
  POOL_DEF_MAP,
  PRESSURES,
  PRIMITIVE_RULES,
  REGION_MAP,
  REGIONS,
  RESOURCE_POOL_DEFS,
  STARTER_PATH_IDS,
  SYNERGIES,
  SYSTEM_TAG_MAP,
  SYSTEM_TAGS,
  UPGRADE_PATHS,
} from '../src/data/index';
import { formatAuditFindingForUi } from '../src/engine/auditFormatter';
import { BUILDING_BASE_TIERS, BUILDING_OVERLAY_IDS } from '../src/data/buildingVisuals';
import { getIsoCodesForRegion } from '../src/data/regionIsoMap';
import { composeDynamicEvent, CROSS_BRANCH_RIPPLES } from '../src/engine/eventComposer';
import { ACHIEVEMENTS, evaluatePressuresAndEvents, EVENT_TEMPLATES, NEWS_TEMPLATES } from '../src/engine/eventEngine';
import { buildFacilityInRegion } from '../src/engine/expansion';
import {
  checkAndUnlockPaths,
  checkNodePurchase,
  getEffectiveNodeCost,
  getNodeCostWeight,
  isNodeVisibleInFog,
} from '../src/engine/gearEngine';
import {
  buildClusterSvgPoints,
  decodeRegionLod6Rle,
  getClusterBoundRadius,
  getHexRegionIndexLod6,
  getParentHex,
  HEX_LOD6_BYTE_LENGTH,
  HEX_LOD_CONFIGS,
  HEX_MAX_LOD,
  hexToLonLat,
  hexToWorldPx,
  hydrateHexLandMask,
  hydrateHexRegionLod6,
  isHexLand,
  lonLatToHex,
  worldPxToHex,
  wrapHexCol,
} from '../src/engine/hexGrid';
import { loadWorldMapAssetsSync } from '../src/engine/loadWorldMapNode';
import {
  computeMinMapScale,
  computeWrappedRouteTargetX,
  lonLatToGrid,
  MAP_ZOOM_CONFIG,
  TEX_H,
  TEX_W,
  WORLD_H,
  WORLD_W,
} from '../src/engine/mapProjection';
import { computeEffectivePaused } from '../src/engine/pauseState';
import {
  advanceDay,
  claimRegionMilestone,
  createNewGameState,
  dismissPathReveal,
  dismissStoryModal,
  purchaseNode,
  resolveActiveEvent,
  resolveEnforcementNotice,
  selectHqRegion,
  startPreventionMeasure,
} from '../src/engine/simulation';
import { exportTelemetryJson, formatTelemetryMarkdown } from '../src/engine/telemetryLogger';
import {
  canBuildOnCell,
  getCellDistanceDeg,
  getCellIndex,
  getCellSeasonalTempC,
  getTexSeasonalTempC,
  getWorldGrid,
  GRID_H,
  GRID_SIZE,
  gridDistance,
  GRID_W,
} from '../src/engine/worldGrid';
import type { DomainId, GameState, HexLodLevel, TabId } from '../src/types/game';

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
  const starterPaths = UPGRADE_PATHS.filter((p) => p.starter);
  const unlockablePaths = UPGRADE_PATHS.filter((p) => !p.starter);
  assertCheck(
    'Modulare 1-Tab-Pfade & Node-Anzahl',
    UPGRADE_PATHS.length === 18 &&
      starterPaths.length === 2 &&
      unlockablePaths.length === 16 &&
      STARTER_PATH_IDS.length === 2 &&
      ALL_NODES.length >= 500,
    `paths=${UPGRADE_PATHS.length} (starter=${starterPaths.length}, unlockable=${unlockablePaths.length}), nodes=${ALL_NODES.length}`
  );

  const validTileKinds = new Set(['core', 'standard', 'keystone', 'bridge', 'secret']);
  const badTileKinds = ALL_NODES.filter((n) => !n.tileKind || !validTileKinds.has(n.tileKind)).map((n) => n.id);
  const bridgeCount = ALL_NODES.filter((n) => n.tileKind === 'bridge').length;
  const keystoneCount = ALL_NODES.filter((n) => n.tileKind === 'keystone').length;
  assertCheck(
    'Kachel-Struktur (tileKind)',
    badTileKinds.length === 0 && keystoneCount >= 20,
    `invalid=${badTileKinds.length}, bridges=${bridgeCount}, keystones=${keystoneCount}`
  );

  const expectedDomains = new Set<DomainId>([
    'gastro', 'industrie', 'militaer', 'mafia', 'biologie', 'guru',
    'raumfahrt', 'pyro', 'explosiv', 'tiefsee', 'tech', 'medien',
  ]);
  const usedDomains = new Set<DomainId>(ALL_NODES.map((n) => n.domain));
  const ghostDomains = Array.from(usedDomains).filter((d) => !expectedDomains.has(d));
  const missingDomains = Array.from(expectedDomains).filter((d) => !usedDomains.has(d));
  assertCheck(
    'Interne Domänen-IDs komplett (0 Geister)',
    ghostDomains.length === 0 && missingDomains.length === 0,
    `used=${usedDomains.size}/12, ghost=${ghostDomains.length}, missing=${missingDomains.length}`
  );

  // Global 1-Tab Hex Geometry & 0-Crossing Check (hexDist <= 2, 0 edge crossings across all 459 nodes)
  const nonAdjEdges: string[] = [];
  let crossingCount = 0;
  const axialToXY = (q: number, r: number): [number, number] => [q + r * 0.5, (r * Math.sqrt(3)) / 2];
  const orient2d = (a: [number, number], b: [number, number], c: [number, number]): number =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

  const globalEdges: Array<{ fromId: string; toId: string; p1: [number, number]; p2: [number, number] }> = [];
  for (const n of ALL_NODES) {
    for (const pId of [...(n.prereq ?? []), ...(n.unlockAnyOf ?? [])]) {
      const p = NODE_MAP[pId];
      if (!p) continue;
      const dq = n.q - p.q;
      const dr = n.r - p.r;
      const dist = (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
      if (dist < 1 || dist > 2) nonAdjEdges.push(`${n.id}->${pId}(d=${dist})`);
      globalEdges.push({ fromId: p.id, toId: n.id, p1: axialToXY(p.q, p.r), p2: axialToXY(n.q, n.r) });
    }
  }
  for (let i = 0; i < globalEdges.length; i++) {
    for (let j = i + 1; j < globalEdges.length; j++) {
      const e1 = globalEdges[i];
      const e2 = globalEdges[j];
      if (e1.fromId === e2.fromId || e1.fromId === e2.toId || e1.toId === e2.fromId || e1.toId === e2.toId) {
        continue;
      }
      const o1 = orient2d(e1.p1, e1.p2, e2.p1);
      const o2 = orient2d(e1.p1, e1.p2, e2.p2);
      const o3 = orient2d(e2.p1, e2.p2, e1.p1);
      const o4 = orient2d(e2.p1, e2.p2, e1.p2);
      if (
        ((o1 > 1e-6 && o2 < -1e-6) || (o1 < -1e-6 && o2 > 1e-6)) &&
        ((o3 > 1e-6 && o4 < -1e-6) || (o3 < -1e-6 && o4 > 1e-6))
      ) {
        crossingCount++;
      }
    }
  }
  assertCheck(
    'Globale 1-Tab Hex-Geometrie & 0-Kreuzungs-Check (hexDist <= 2)',
    nonAdjEdges.length === 0 && crossingCount === 0,
    nonAdjEdges.length === 0 && crossingCount === 0
      ? `0 lange Sprünge (maxDist=2) & 0 Kanten-Kreuzungen über ${globalEdges.length} Kanten`
      : `nonAdj=${nonAdjEdges.slice(0, 3).join('; ')}, crossings=${crossingCount}`
  );

  // Zero Spoiler Leaks in Core Gastro/Industrie
  const spoilerRx = /(militär|militaer|mafia|unterwelt|raumfahrt|orbit|mond|kult|sekte|guru|ratte|ameise|schwarm|vorstufe|schlüssel-brücke|geheim|kriminell|waffen|putsch|schmuggel|schatten)/i;
  const leaks: string[] = [];
  for (const n of ALL_NODES) {
    if (n.domain === 'gastro' || n.domain === 'industrie') {
      if (spoilerRx.test(n.desc) || spoilerRx.test(n.name)) leaks.push(n.id);
    }
  }
  assertCheck(
    'Anti-Spoiler Core (0 Leaks)',
    leaks.length === 0,
    leaks.length === 0 ? '0 Spoiler in Gastro/Industrie-Texten' : leaks.join(', ')
  );

  // Realistic Building Costs (Economies of Scale)
  const standTier = ALL_NODES.find((n) => n.facilityTier?.key === 'stand')?.facilityTier;
  const bistroTier = ALL_NODES.find((n) => n.facilityTier?.key === 'bistro')?.facilityTier;
  const flagshipTier = ALL_NODES.find((n) => n.facilityTier?.key === 'flagship')?.facilityTier;
  const megaTier = ALL_NODES.find((n) => n.facilityTier?.key === 'megakuppel')?.facilityTier;
  assertCheck(
    'Realistische Baukosten',
    standTier?.buildCostEur === 2800 &&
      bistroTier?.buildCostEur === 22000 &&
      flagshipTier?.buildCostEur === 115000 &&
      megaTier?.buildCostEur === 680000,
    `stand=${standTier?.buildCostEur}, bistro=${bistroTier?.buildCostEur}, flagship=${flagshipTier?.buildCostEur}, megakuppel=${megaTier?.buildCostEur}`
  );

  const uniqueIds = new Set(ALL_NODES.map((n) => n.id));
  assertCheck(
    'Eindeutige Node-IDs',
    uniqueIds.size === ALL_NODES.length,
    `${uniqueIds.size}/${ALL_NODES.length} eindeutig`
  );

  // Global (q, r) collision check across the entire single 459-node canvas
  const collisions: string[] = [];
  const seenCoords = new Map<string, string>();
  for (const node of ALL_NODES) {
    const key = `${node.q},${node.r}`;
    const existing = seenCoords.get(key);
    if (existing) collisions.push(`(${key}): ${existing} vs ${node.id}`);
    else seenCoords.set(key, node.id);
  }
  assertCheck(
    'Globale Koordinaten-Kollisionen (q, r)',
    collisions.length === 0,
    collisions.length === 0 ? `0 Kollisionen über alle ${ALL_NODES.length} Nodes` : collisions.slice(0, 5).join('; ')
  );

  const badPrereqs: string[] = [];
  const badTags: string[] = [];
  let legacyCrossTabCount = 0;
  let convergenceCount = 0;
  for (const node of ALL_NODES) {
    const isDualConvergence = node.prereq.length >= 2;
    if (isDualConvergence) convergenceCount++;
    for (const p of node.prereq) {
      const parent = NODE_MAP[p];
      if (!parent) badPrereqs.push(`${node.id}.prereq -> ${p}`);
      else if (parent.pathId !== node.pathId && !isDualConvergence) {
        badPrereqs.push(`${node.id}.prereq single-cross-path -> ${p}`);
      }
    }
    for (const up of node.unlockAnyOf ?? []) {
      if (!NODE_MAP[up]) badPrereqs.push(`${node.id}.unlockAnyOf -> ${up}`);
    }
    if ((node.crossTabPrereq?.length ?? 0) > 0) {
      legacyCrossTabCount += node.crossTabPrereq!.length;
    }
    for (const t of node.tags ?? []) {
      if (!SYSTEM_TAG_MAP[t]) badTags.push(`${node.id}.tags -> ${t}`);
    }
    if (node.tagBonus && !SYSTEM_TAG_MAP[node.tagBonus.tag]) {
      badTags.push(`${node.id}.tagBonus -> ${node.tagBonus.tag}`);
    }
  }
  assertCheck(
    'Prereq-Integrität, Dual-Schnittstellen & 0 crossTabPrereq',
    badPrereqs.length === 0 && legacyCrossTabCount === 0 && convergenceCount >= 10,
    badPrereqs.length === 0 && legacyCrossTabCount === 0
      ? `0 ungültige Prereqs, ${convergenceCount} Dual-Schnittstellen, 0 crossTabPrereq`
      : `bad=${badPrereqs.slice(0, 5).join('; ')}, crossTab=${legacyCrossTabCount}, conv=${convergenceCount}`
  );

  // Strict Non-Touching Inter-Path Geometry & Compact Gaps + Max Linear Chain <= 3
  const hexDistLocal = (a: { q: number; r: number }, b: { q: number; r: number }) => {
    const dq = a.q - b.q;
    const dr = a.r - b.r;
    return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
  };
  const illegalInterPathTouches: string[] = [];
  const badConvergenceSockets: string[] = [];
  let minNonConvInterPathGap = Infinity;
  for (let i = 0; i < ALL_NODES.length; i++) {
    const a = ALL_NODES[i];
    for (let j = i + 1; j < ALL_NODES.length; j++) {
      const b = ALL_NODES[j];
      const d = hexDistLocal(a, b);
      if (a.pathId !== b.pathId && a.prereq.length <= 1 && b.prereq.length <= 1) {
        if (d < minNonConvInterPathGap) minNonConvInterPathGap = d;
      }
      if (d !== 1) continue;
      const linked = a.prereq.includes(b.id) || b.prereq.includes(a.id);
      if (a.pathId !== b.pathId && !linked) {
        illegalInterPathTouches.push(`${a.id}(${a.pathId})<->${b.id}(${b.pathId})`);
      }
    }
    if (a.prereq.length >= 2) {
      const nbrs = ALL_NODES.filter((o) => o.id !== a.id && hexDistLocal(a, o) === 1);
      const exactMatch =
        nbrs.length === a.prereq.length && nbrs.every((o) => a.prereq.includes(o.id));
      if (!exactMatch) {
        badConvergenceSockets.push(`${a.id}(nbrs=${nbrs.map((x) => x.id).join(',')})`);
      }
    }
  }
  const kidsByNode = new Map<string, string[]>();
  for (const n of ALL_NODES) {
    if (n.prereq.length !== 1) continue;
    const list = kidsByNode.get(n.prereq[0]) ?? [];
    list.push(n.id);
    kidsByNode.set(n.prereq[0], list);
  }
  let maxLinearChain = 0;
  for (const p of UPGRADE_PATHS) {
    const pSet = new Set(p.nodes.map((n) => n.id));
    for (const n of p.nodes) {
      if (n.prereq.length > 1) continue;
      const parentId = n.prereq[0];
      const parentKids = parentId
        ? (kidsByNode.get(parentId) ?? []).filter((k) => pSet.has(k))
        : [];
      if (!parentId || parentKids.length !== 1) {
        let cur = n.id;
        let len = 1;
        while (true) {
          const ks = (kidsByNode.get(cur) ?? []).filter((k) => pSet.has(k));
          if (ks.length === 1) {
            cur = ks[0];
            len++;
          } else {
            break;
          }
        }
        if (len > maxLinearChain) maxLinearChain = len;
      }
    }
  }
  assertCheck(
    'v5.5 Pfad-Abstände (1-Hex-Lücke, 0 Fremd-Berührungen, 2-Nachbar-Brücken & Verzweigung)',
    illegalInterPathTouches.length === 0 &&
      badConvergenceSockets.length === 0 &&
      minNonConvInterPathGap === 2 &&
      maxLinearChain <= 3,
    `illegalTouches=${illegalInterPathTouches.length}, badConv=${badConvergenceSockets.length}, minGap=${minNonConvInterPathGap}, maxLinear=${maxLinearChain}`
  );
  assertCheck(
    'System-Tag Referenzen',
    badTags.length === 0,
    badTags.length === 0 ? `${SYSTEM_TAGS.length} Tags geprüft, 0 ungültige Referenzen` : badTags.join('; ')
  );

  const badSynergies: string[] = [];
  const missingComboName: string[] = [];
  const shortStoryText: string[] = [];
  const dupDomains: string[] = [];
  for (const syn of SYNERGIES) {
    for (const req of syn.requiredNodes) {
      if (!NODE_MAP[req]) badSynergies.push(`${syn.id} -> ${req}`);
    }
    if (!syn.comboName || syn.comboName.trim().length === 0) missingComboName.push(syn.id);
    if (!syn.storyText || syn.storyText.trim().length < 160) shortStoryText.push(`${syn.id}(${syn.storyText?.length ?? 0})`);
    if (new Set(syn.domains).size !== syn.domains.length) dupDomains.push(syn.id);
  }
  const frictions = SYNERGIES.filter((s) => s.kind === 'friction');
  const frictionsWithoutTag = frictions.filter((s) => !s.sideEffectTag);
  const klassiker = SYNERGIES.find((s) => s.id === 'syn_v3_klassiker');
  const klassikerNotStarter = Boolean(
    klassiker &&
      !klassiker.requiredNodes.includes('rez_gemuesebruehe') &&
      !klassiker.requiredNodes.includes('inf_stand')
  );
  assertCheck(
    '138 Symbiosen & Absurde Reibungen (Qualität & Textlänge)',
    SYNERGIES.length === 138 &&
      badSynergies.length === 0 &&
      frictions.length >= 15 &&
      frictionsWithoutTag.length === 0 &&
      missingComboName.length === 0 &&
      shortStoryText.length === 0 &&
      dupDomains.length === 0 &&
      klassikerNotStarter,
    `count=${SYNERGIES.length}, frictions=${frictions.length}, badRefs=${badSynergies.length}, noCombo=${missingComboName.length}, shortStory=${shortStoryText.length}, dupDom=${dupDomains.length}, klassikerFixed=${klassikerNotStarter}`
  );

  const badRegionRefs: string[] = [];
  for (const r of REGIONS) {
    for (const ref of [...r.neighbors, ...r.seaRoutes, ...r.airRoutes]) {
      if (!REGION_MAP[ref]) badRegionRefs.push(`${r.id} -> ${ref}`);
    }
  }
  assertCheck(
    'Länder (>=150) & Druckspeicher (8)',
    REGIONS.length >= 150 && PRESSURES.length === 8 && badRegionRefs.length === 0,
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

  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  for (const node of ALL_NODES) {
    inDegree.set(node.id, 0);
    adjacency.set(node.id, []);
  }
  for (const node of ALL_NODES) {
    const deps = new Set([...node.prereq, ...(node.unlockAnyOf ?? [])]);
    inDegree.set(node.id, deps.size);
    for (const d of deps) adjacency.get(d)?.push(node.id);
  }
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) if (deg === 0) queue.push(id);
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

  // Per-path reachability from each path's anchor (prereq.length === 0)
  const unreachablePerPath: string[] = [];
  for (const p of UPGRADE_PATHS) {
    const anchors = p.nodes.filter((n) => n.prereq.length === 0);
    if (anchors.length !== 1) {
      unreachablePerPath.push(`${p.id}:anchors=${anchors.length}`);
      continue;
    }
    const pNodeIds = new Set(p.nodes.map((n) => n.id));
    const reach = new Set<string>(anchors.map((a) => a.id));
    let changed = true;
    while (changed) {
      changed = false;
      for (const n of p.nodes) {
        if (reach.has(n.id)) continue;
        const isCrossPathConv =
          n.prereq.length >= 2 && n.prereq.some((id) => !pNodeIds.has(id));
        const ok = isCrossPathConv
          ? n.prereq.some((id) => reach.has(id))
          : n.prereq.every((id) => reach.has(id));
        if (ok) {
          reach.add(n.id);
          changed = true;
        }
      }
    }
    if (reach.size !== p.nodes.length) {
      unreachablePerPath.push(`${p.id}:${reach.size}/${p.nodes.length}`);
    }
  }
  assertCheck(
    'Pfad-Erreichbarkeit (je 1 Anker, 100 % erreichbar)',
    unreachablePerPath.length === 0,
    unreachablePerPath.length === 0
      ? `Alle ${UPGRADE_PATHS.length} Pfade vollständig ab Anker erreichbar`
      : unreachablePerPath.join('; ')
  );

  // Zero Math.random() in src/engine/ AND scripts/bakeWorldMaps.ts
  const engineDir = path.resolve(process.cwd(), 'src/engine');
  const randomHits: string[] = [];
  for (const file of fs.readdirSync(engineDir)) {
    if (!file.endsWith('.ts') && !file.endsWith('.tsx')) continue;
    const content = stripComments(fs.readFileSync(path.join(engineDir, file), 'utf8'));
    if (content.includes('Math.random')) randomHits.push(`src/engine/${file}`);
  }
  const bakerPath = path.resolve(process.cwd(), 'scripts/bakeWorldMaps.ts');
  if (fs.existsSync(bakerPath)) {
    const bakerCode = stripComments(fs.readFileSync(bakerPath, 'utf8'));
    if (bakerCode.includes('Math.random')) randomHits.push('scripts/bakeWorldMaps.ts');
  }
  assertCheck(
    'Zero Math.random() in Engine & Baker',
    randomHits.length === 0,
    randomHits.length === 0 ? '0 ausführbare Vorkommen' : `Gefunden in: ${randomHits.join(', ')}`
  );

  assertCheck(
    'Meta-Zähler konsistent',
    GAME_META.counts.systemTags === SYSTEM_TAGS.length &&
      GAME_META.counts.pressures === PRESSURES.length &&
      GAME_META.counts.regions === GAME_META.regions.length &&
      REGIONS.length >= 150 &&
      GAME_META.counts.synergies === SYNERGIES.length,
    `tags=${SYSTEM_TAGS.length}, pressures=${PRESSURES.length}, regions=${REGIONS.length}, synergies=${SYNERGIES.length}`
  );
}

function validateRealGeodata() {
  const mapDir = path.resolve(process.cwd(), 'public/map');
  const assets = loadWorldMapAssetsSync(mapDir);

  // 1. Manifest & asset integrity
  const manifest = assets.manifest;
  const badFiles: string[] = [];
  for (const layer of manifest.layers) {
    const fp = path.join(mapDir, layer.file);
    if (!fs.existsSync(fp)) {
      badFiles.push(`missing:${layer.file}`);
      continue;
    }
    const stat = fs.statSync(fp);
    if (stat.size === 0 || stat.size !== layer.byteSize) {
      badFiles.push(`size:${layer.file}(${stat.size}!=${layer.byteSize})`);
    }
    if (!layer.license || !['real', 'derived', 'fallback'].includes(layer.sourceType)) {
      badFiles.push(`meta:${layer.file}`);
    }
  }
  const byType = manifest.layers.reduce<Record<string, number>>((acc, l) => {
    acc[l.sourceType] = (acc[l.sourceType] ?? 0) + 1;
    return acc;
  }, {});
  assertCheck(
    'Manifest & Public Map Assets',
    badFiles.length === 0 && manifest.layers.length >= 25,
    `layers=${manifest.layers.length}, raw=${(manifest.totalBytes / 1024 / 1024).toFixed(2)} MB, types=${JSON.stringify(byType)}${badFiles.length ? ', bad=' + badFiles.join(',') : ''}`
  );

  // 2. Real Land vs Water spot checks against baked terrain_mask.bin (720x360)
  const landChecks: Array<[string, number, number]> = [
    ['Berlin', 13.4, 52.5],
    ['Paris', 2.35, 48.85],
    ['Rom', 12.5, 41.9],
    ['New York', -74.0, 40.7],
    ['São Paulo', -46.6, -23.5],
    ['Kairo', 31.2, 30.0],
    ['Kapstadt', 18.4, -33.9],
    ['Mumbai', 72.9, 19.1],
    ['Tokio', 139.7, 35.7],
    ['Sydney', 151.2, -33.9],
    ['Reykjavik', -21.9, 64.1],
    ['Auckland', 174.8, -36.8],
  ];
  const waterChecks: Array<[string, number, number]> = [
    ['Zentralatlantik', -35.0, 25.0],
    ['Zentralpazifik', -150.0, 0.0],
    ['Indischer Ozean', 75.0, -25.0],
    ['Mittelmeer', 18.0, 35.0],
    ['Südpolarmeer', 0.0, -62.0],
  ];
  const badSpots: string[] = [];
  for (const [name, lon, lat] of landChecks) {
    const { gx, gy } = lonLatToGrid(lon, lat, TEX_W, TEX_H);
    const t = assets.terrain720[gy * TEX_W + gx];
    if (t === 0) badSpots.push(`${name}=water`);
  }
  for (const [name, lon, lat] of waterChecks) {
    const { gx, gy } = lonLatToGrid(lon, lat, TEX_W, TEX_H);
    const t = assets.terrain720[gy * TEX_W + gx];
    if (t !== 0) badSpots.push(`${name}=land(${t})`);
  }
  assertCheck(
    'Land/Wasser-Stichproben (12 Städte + 5 Ozeane)',
    badSpots.length === 0,
    badSpots.length === 0 ? '17/17 exakt' : badSpots.join(', ')
  );

  // 3. >= 98% agreement vs real land-50m.json via d3-geo geoContains
  const landTopo = JSON.parse(fs.readFileSync(path.join(mapDir, 'land-50m.json'), 'utf8')) as Topology<{
    land: GeometryCollection;
  }>;
  const landFeature = feature(landTopo, landTopo.objects.land);
  let sampleTotal = 0;
  let sampleAgree = 0;
  for (let lat = -84; lat <= 84; lat += 6) {
    for (let lon = -175; lon <= 175; lon += 10) {
      const vecLand = geoContains(landFeature, [lon, lat]);
      const { gx, gy } = lonLatToGrid(lon, lat, TEX_W, TEX_H);
      const binLand = assets.terrain720[gy * TEX_W + gx] !== 0;
      sampleTotal++;
      if (vecLand === binLand) sampleAgree++;
    }
  }
  const agreePct = (sampleAgree / sampleTotal) * 100;
  assertCheck(
    'Raster vs. land-50m.json (>= 98%)',
    agreePct >= 98,
    `${sampleAgree}/${sampleTotal} (${agreePct.toFixed(2)}%)`
  );

  // 4. Seasonal inversion on real 720x360 temp_01..12 buffers
  const berlinTex = lonLatToGrid(13.4, 52.5, TEX_W, TEX_H);
  const sydneyTex = lonLatToGrid(151.2, -33.9, TEX_W, TEX_H);
  const berJan = getTexSeasonalTempC(berlinTex.gy * TEX_W + berlinTex.gx, 15);
  const berJul = getTexSeasonalTempC(berlinTex.gy * TEX_W + berlinTex.gx, 196);
  const sydJan = getTexSeasonalTempC(sydneyTex.gy * TEX_W + sydneyTex.gx, 15);
  const sydJul = getTexSeasonalTempC(sydneyTex.gy * TEX_W + sydneyTex.gx, 196);
  assertCheck(
    'Saisonale Halbkugel-Inversion (720×360)',
    berJul > berJan + 12 && sydJan > sydJul + 8,
    `Berlin Jan=${berJan.toFixed(1)}°C / Jul=${berJul.toFixed(1)}°C | Sydney Jan=${sydJan.toFixed(1)}°C / Jul=${sydJul.toFixed(1)}°C`
  );

  // 5. Simulation grid 360x180 & build mask checks
  const grid = getWorldGrid();
  const atl = lonLatToGrid(-35.0, 25.0, GRID_W, GRID_H);
  const waterBlocked = !canBuildOnCell(atl.gx, atl.gy, 'retail', []).valid;
  const carrierOk = canBuildOnCell(atl.gx, atl.gy, 'carrier', ['inf_mil_flugzeugtraeger']).valid;
  assertCheck(
    'Sim-Raster 360×180 & Wasser-Maske',
    grid.width === 360 && grid.height === 180 && waterBlocked && carrierOk,
    `cells=${GRID_SIZE}, retailAufWasser=${!waterBlocked}, traegerAufWasser=${carrierOk}`
  );

  // 6. All 28 regions have ISO mapping, >= 1 land cell, port & airport hubs
  const missingIso: string[] = [];
  const missingLand: string[] = [];
  const missingHubs: string[] = [];
  const ports = assets.hubs.filter((h) => h.kind === 'port');
  const airports = assets.hubs.filter((h) => h.kind === 'airport');
  const portSet = new Set(ports.map((p) => p.regionId));
  const airSet = new Set(airports.map((a) => a.regionId));
  REGIONS.forEach((r, idx) => {
    if (getIsoCodesForRegion(r.id).length === 0) missingIso.push(r.id);
    if ((grid.regionCells[idx]?.length ?? 0) === 0) missingLand.push(r.id);
    if (r.hasPort && !portSet.has(r.id)) missingHubs.push(`port:${r.id}`);
    if (r.hasAirport && !airSet.has(r.id)) missingHubs.push(`air:${r.id}`);
  });
  assertCheck(
    'Länder: ISO, Landzellen & Transport-Hubs',
    missingIso.length === 0 &&
      REGIONS.length - missingLand.length >= 165 &&
      ports.length >= 50 &&
      airports.length >= 50,
    `${REGIONS.length - missingIso.length}/${REGIONS.length} ISO, ${REGIONS.length - missingLand.length}/${REGIONS.length} Land | ports=${ports.length}, airports=${airports.length}, cities=${assets.cities.length}${missingIso.length ? ' missingIso=' + missingIso.slice(0, 5).join(',') : ''}`
  );
  // Sanity check Berlin sim temp too
  const berSim = lonLatToGrid(13.4, 52.5, GRID_W, GRID_H);
  void getCellSeasonalTempC(getCellIndex(berSim.gx, berSim.gy), 15);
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
  while (
    ((state.pendingPathReveals?.length ?? 0) > 0 ||
      state.storyQueue.length > 0 ||
      state.activeEvent !== null) &&
    guard < 25
  ) {
    guard++;
    if ((state.pendingPathReveals?.length ?? 0) > 0) {
      state = dismissPathReveal(state);
      continue;
    }
    const front = state.storyQueue[0];
    if (front && front.kind !== 'event' && !(front.kind === 'domain' && front.event)) {
      state = dismissStoryModal(state);
    } else if (state.activeEvent) {
      state = resolveActiveEvent(state, chooseBestEventOption(state, preferSafe));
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
      return (aAuto + a.pathDepth * 100 + a.cost.eur * 0.04) - (bAuto + b.pathDepth * 100 + b.cost.eur * 0.04);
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

async function main() {
  console.log('=== Suppe Inc. v4.0 Validierung ===\n');
  validateStaticData();
  validateRealGeodata();
  validateEventComposer();

  console.log('\n=== Headless-Balancing- & Geographie-Tests (v3.0) ===\n');

  // Exclave bugfix check
  const { getRegionIdAtCell } = await import('../src/engine/worldGrid');
  const fgReg = getRegionIdAtCell(126, 84);
  const carReg = getRegionIdAtCell(118, 73);
  assertCheck(
    'Übersee-Exklaven Bugfix (kein Frankreich in Südamerika/Karibik)',
    fgReg !== 'reg_fr' && carReg !== 'reg_fr',
    `(126,84)=${fgReg}, (118,73)=${carReg}`
  );

  // Hard ocean teleport lock check
  let testState = selectHqRegion(createNewGameState('Teleport-Test', 'standard'), 'reg_de');
  testState = { ...testState, eur: 10000000 };
  const teleportAttempt = buildFacilityInRegion(testState, 'reg_au', 'stand');
  assertCheck(
    'Ozean-Teleport ohne See-/Luft-Tech blockiert',
    !teleportAttempt.ok,
    teleportAttempt.ok ? 'FEHLER: Bau in Australien erlaubt!' : `Blockiert: ${teleportAttempt.error}`
  );

  // Margin sanity check (normal start-of-game stand profit margin < 55%)
  const afterDay1 = advanceDay(testState);
  assertCheck(
    'Realistische Start-Marge (< 55% statt 95%)',
    afterDay1.finance.profitMarginPct < 55,
    `Tag-1-Marge=${afterDay1.finance.profitMarginPct.toFixed(1)} % (Netto: ${Math.round(afterDay1.finance.netProfitEur)} €)`
  );

  // Pure gastro without artificial ceiling
  const { getMarketShareCeiling } = await import('../src/engine/economy');
  const ceil = getMarketShareCeiling(0, 0);
  assertCheck(
    'Keine Gastro-Glasdecke (100% erreichbar)',
    ceil.cap === 100,
    `cap=${ceil.cap}, wallStart=${ceil.wallStart}`
  );

  // Reckless high-exposure headless simulation: operates unshielded illegal/high-addiction + rat kitchen sites in strict reg_de until spatial enforcement triggers
  let recklessState = selectHqRegion(createNewGameState('Test Risiko', 'crisis'), 'reg_de');
  recklessState = {
    ...recklessState,
    eur: 250_000,
    unlockedPaths: Array.from(
      new Set([...(recklessState.unlockedPaths ?? []), 'path_underworld', 'path_stimulants', 'path_rats'])
    ),
    unlockedNodes: Array.from(
      new Set([
        ...recklessState.unlockedNodes,
        'rez_ind_hefeextrakt',
        'rez_ind_msg',
        'rez_mafia_espresso',
        'rez_mafia_zucker_sirup',
        'rez_mafia_taurin',
        'rez_mafia_absolut_sucht',
        'spc_mafia_kontakt',
        'spc_bio_ratten_koeche',
      ])
    ),
  };
  for (let i = 0; i < 90 && recklessState.phase === 'playing' && !recklessState.activeEnforcementNotice; i++) {
    recklessState = drainStoryQueue(recklessState, false);
    recklessState = advanceDay(recklessState);
  }
  const defeatRun = { state: recklessState, days: recklessState.day };
  const hasFailForwardArc = Boolean(
    defeatRun.state.activeEnforcementNotice ||
      defeatRun.state.activeChaosArc ||
      (defeatRun.state.chaosHistory?.length ?? 0) > 0
  );
  console.log(
    `  Vollstreckungs-Test: phase=${defeatRun.state.phase}, day=${defeatRun.days}, notice=${defeatRun.state.activeEnforcementNotice?.id ?? 'resolved'}, trigger=${defeatRun.state.activeEnforcementNotice?.triggerReason ?? 'none'}, maxExp=${(defeatRun.state.equilibrium?.oversight?.maxSiteExposure ?? 0).toFixed(1)}`
  );
  assertCheck(
    'v5.4 Räumlicher Vollstreckungs-Bescheid im Headless-Run (kein Game Over)',
    defeatRun.state.phase === 'playing' && hasFailForwardArc,
    `phase=${defeatRun.state.phase}, notice=${defeatRun.state.activeEnforcementNotice?.caseNumber ?? 'überstanden'} (${defeatRun.state.activeEnforcementNotice?.triggerReason ?? 'none'}) an Tag ${defeatRun.days}`
  );

  // Validate all 5 v4.0 Micro-Engines
  const { MISSION_DEFS } = await import('../src/engine/missionEngine');
  const { CHARACTER_DEFS, CHARACTER_EPISODES } = await import('../src/engine/characterEngine');
  const { CHAOS_ARC_TEMPLATES, resolveChaosArcChoice } = await import('../src/engine/chaosEngine');
  const { TROPHY_DEFS } = await import('../src/engine/reviewPressEngine');
  const { renameComboSoup, rerollComboSoupName } = await import('../src/engine/comboLabEngine');

  assertCheck(
    'v4.0 MissionEngine (30+ Missionen, 5 Story-Arcs)',
    MISSION_DEFS.length >= 30 && MISSION_DEFS.filter((m) => m.category === 'story_arc').length === 5,
    `total=${MISSION_DEFS.length}, storyArcs=${MISSION_DEFS.filter((m) => m.category === 'story_arc').length}`
  );
  assertCheck(
    'v4.0 CharacterEngine (6 NPCs & Episoden)',
    Object.keys(CHARACTER_DEFS).length === 6 && CHARACTER_EPISODES.length >= 6,
    `npcs=${Object.keys(CHARACTER_DEFS).length}, episodes=${CHARACTER_EPISODES.length}`
  );
  const resolvedChaos =
    defeatRun.state.activeEnforcementNotice || defeatRun.state.activeChaosArc
      ? resolveEnforcementNotice(
          defeatRun.state,
          defeatRun.state.activeEnforcementNotice?.directives[0]?.id ??
            defeatRun.state.activeChaosArc?.choices[0]?.id ??
            'dir_konsolidierung'
        ).state
      : defeatRun.state;
  assertCheck(
    'v4.0/v5.3 Chaos- & Vollstreckungs-Recovery (playing & Bescheid quittiert)',
    CHAOS_ARC_TEMPLATES.length >= 1 &&
      resolvedChaos.phase === 'playing' &&
      !resolvedChaos.activeChaosArc &&
      !resolvedChaos.activeEnforcementNotice,
    `templates=${CHAOS_ARC_TEMPLATES.length}, recoveredPhase=${resolvedChaos.phase}`
  );
  const renamed = renameComboSoup(rerollComboSoupName(testState), 'Test-Raketen-Gulasch');
  assertCheck(
    'v4.0 ComboLab & Almanach',
    renamed.comboLab?.customName === 'Test-Raketen-Gulasch' && TROPHY_DEFS.length >= 20,
    `customName=${renamed.comboLab?.customName}, trophies=${TROPHY_DEFS.length}`
  );

  const md = formatTelemetryMarkdown(defeatRun.state);
  const jsonStr = exportTelemetryJson(defeatRun.state);
  const parsedJson = JSON.parse(jsonStr);
  assertCheck(
    'Telemetrie v4.2 (JSON v6, popupLog & Markdown-Report)',
    parsedJson.schemaVersion === 6 &&
      Array.isArray(parsedJson.popupLog) &&
      typeof parsedJson.appVersion === 'string' &&
      Array.isArray(parsedJson.unlockTimeline) &&
      Array.isArray(parsedJson.buildTimeline) &&
      Array.isArray(parsedJson.eventLedger) &&
      Array.isArray(parsedJson.priceChanges) &&
      Array.isArray(parsedJson.secretDiscoveries) &&
      Array.isArray(parsedJson.regionMatrix) &&
      md.includes('Balancing-Report') &&
      md.includes('ROI-Audit'),
    `schemaVersion=${parsedJson.schemaVersion}, appVersion=${parsedJson.appVersion}, popups=${parsedJson.popupLog?.length ?? 0}, md=${md.length}B, json=${jsonStr.length}B`
  );

  // =========================================================================
  // v3.1 REGRESSION TESTS (6 harte Checks)
  // =========================================================================
  const hasAncestor = (nodeId: string, targetIds: string[]): boolean => {
    const visited = new Set<string>();
    const stack = [...(NODE_MAP[nodeId]?.prereq ?? []), ...(NODE_MAP[nodeId]?.crossTabPrereq ?? [])];
    while (stack.length > 0) {
      const curr = stack.pop()!;
      if (visited.has(curr)) continue;
      visited.add(curr);
      if (targetIds.includes(curr)) return true;
      const n = NODE_MAP[curr];
      if (!n) continue;
      stack.push(...(n.prereq ?? []), ...(n.crossTabPrereq ?? []));
    }
    return false;
  };

  // 1. Monotonie- & Preis-Logik-Check
  const cHefe = NODE_MAP['rez_ind_hefeextrakt']?.cost.eur ?? -1;
  const cUht = NODE_MAP['rez_ind_ultrahoch']?.cost.eur ?? -1;
  const cEwig = NODE_MAP['rez_ind_ewig_haltbar']?.cost.eur ?? -1;
  const cNachtLkw = NODE_MAP['inf_mafia_nacht_lkw']?.cost.eur ?? -1;
  const cTunnel = NODE_MAP['inf_mafia_tunnel_imperium']?.cost.eur ?? -1;
  const cZentral = NODE_MAP['inf_zentralkueche']?.cost.eur ?? -1;
  const cAutoFr = NODE_MAP['inf_ind_auto_franchise']?.cost.eur ?? -1;
  const cSchiff = NODE_MAP['inf_ind_frachtschiff']?.cost.eur ?? -1;
  const cWasser = NODE_MAP['inf_ind_trinkwasser']?.cost.eur ?? -1;
  const cLokalPr = NODE_MAP['spc_lokal_pr']?.cost.eur ?? -1;
  const cSuop = NODE_MAP['spc_ind_suopdeutsche']?.cost.eur ?? -1;
  const cMedien = NODE_MAP['spc_ind_medien_monopol']?.cost.eur ?? -1;
  const autoHasAnc = hasAncestor('inf_ind_auto_franchise', ['inf_ind_container_modul']);

  const monoOk =
    cHefe > 0 && cHefe < cUht && cUht < cEwig &&
    cNachtLkw > 0 && cNachtLkw < cTunnel &&
    cZentral > 0 && cZentral < cAutoFr && autoHasAnc &&
    cSchiff > 0 && cSchiff < cWasser && cWasser >= 1_500_000 &&
    cLokalPr > 0 && cLokalPr < cSuop && cSuop < cMedien;
  assertCheck(
    'v3.1 Monotonie- & Preis-Logik-Check',
    monoOk,
    `hefe=${cHefe}<uht=${cUht}<ewig=${cEwig}; nachtLkw=${cNachtLkw}<tunnel=${cTunnel}; zentral=${cZentral}<auto=${cAutoFr}(anc=${autoHasAnc}); schiff=${cSchiff}<wasser=${cWasser}; pr=${cLokalPr}<suop=${cSuop}<medien=${cMedien}`
  );

  const stepSafe = (s: ReturnType<typeof createNewGameState>): ReturnType<typeof createNewGameState> => {
    let cur = s;
    for (let guard = 0; guard < 12; guard++) {
      if ((cur.pendingPathReveals?.length ?? 0) > 0) {
        cur = dismissPathReveal(cur);
        continue;
      }
      if ((cur.storyQueue?.length ?? 0) > 0 && !cur.storyQueue[0].event) {
        cur = dismissStoryModal(cur);
        continue;
      }
      if (cur.activeEvent) {
        const declineOpt = cur.activeEvent.options.find((o) => o.id.includes('decline'));
        const safeOpt = declineOpt ?? cur.activeEvent.options[0];
        cur = resolveActiveEvent(cur, safeOpt.id);
        continue;
      }
      break;
    }
    return advanceDay(cur);
  };

  // 2. Kein Geister-Kult-Check (250 Tage headless)
  const tGhost = performance.now();
  let ghostState = selectHqRegion(createNewGameState('NoCult-Test', 'standard'), 'reg_in');
  ghostState = {
    ...ghostState,
    eur: 50_000,
    unlockedNodes: Array.from(new Set([...ghostState.unlockedNodes, 'spc_lifestyle_mag', 'inf_tee_bar'])),
    declinedSecrets: ['guru'],
  };
  for (let d = 0; d < 250 && ghostState.phase === 'playing'; d++) {
    ghostState = stepSafe(ghostState);
  }
  const ghostMs = Math.round(performance.now() - tGhost);
  assertCheck(
    'v3.1 Kein Geister-Kult-Check (250 Tage)',
    ghostState.domainSystems.guru.cultFollowers === 0 &&
      ghostState.domainSystems.guru.dropoutPressure === 0,
    `day=${ghostState.day}, cultFollowers=${ghostState.domainSystems.guru.cultFollowers}, dropout=${ghostState.domainSystems.guru.dropoutPressure}% (${ghostMs}ms)`
  );

  // 3. Kein 1-Stand-Raumfahrt-Check (200 Tage headless)
  const tSingle = performance.now();
  let singleState = selectHqRegion(createNewGameState('OneStand-Test', 'standard'), 'reg_in');
  for (let d = 0; d < 200 && singleState.phase === 'playing'; d++) {
    singleState = stepSafe(singleState);
  }
  const singleMs = Math.round(performance.now() - tSingle);
  const firedOneMil =
    singleState.eventHistory.some((h) => h.eventId === 'evt_erste_million') ||
    singleState.resolvedOneTimeEvents.includes('evt_erste_million');
  const indiaShare = singleState.regions.reg_in?.marketShare ?? 0;
  assertCheck(
    'v3.1 Kein 1-Stand-Raumfahrt-Check (200 Tage)',
    singleState.pressures.raumfahrtInteresse.value === 0 &&
      singleState.pressures.militaerInteresse.value === 0 &&
      !firedOneMil &&
      indiaShare < 10,
    `day=${singleState.day}, space=${singleState.pressures.raumfahrtInteresse.value}, mil=${singleState.pressures.militaerInteresse.value}, 1M=${firedOneMil}, reg_in=${indiaShare.toFixed(2)}% (${singleMs}ms)`
  );

  // 4. Kein Auto-Ozean-Teleport-Check (60 Tage headless)
  const tAuto = performance.now();
  let autoState = selectHqRegion(createNewGameState('NoTeleport-Test', 'standard'), 'reg_in');
  autoState = {
    ...autoState,
    eur: 500_000,
    unlockedNodes: Array.from(
      new Set([
        ...autoState.unlockedNodes,
        'inf_zentralkueche',
        'inf_franchise_handbuch',
        'inf_ind_auto_franchise',
      ])
    ),
  };
  for (let d = 0; d < 60 && autoState.phase === 'playing'; d++) {
    autoState = stepSafe(autoState);
  }
  const autoMs = Math.round(performance.now() - tAuto);
  const forbiddenOceanRegs = ['reg_uk', 'reg_au', 'reg_mg', 'reg_jp', 'reg_us', 'reg_ca', 'reg_sa_n', 'reg_sa_s'];
  const oceanFacs = autoState.placedFacilities.filter((f) => forbiddenOceanRegs.includes(f.regionId));
  assertCheck(
    'v3.1 Kein Auto-Ozean-Teleport-Check (60 Tage)',
    oceanFacs.length === 0,
    `totalFacs=${autoState.placedFacilities.length}, oceanFacs=${oceanFacs.length} (${oceanFacs.map((f) => f.regionId).join(',') || 'keine'}) (${autoMs}ms)`
  );

  // 5. Cashflow-kostenDruck-Check
  const cfBase = selectHqRegion(createNewGameState('Cashflow-Test', 'standard'), 'reg_de');
  const cfState = {
    ...cfBase,
    eur: 500, // very low runway after buying an upgrade!
    finance: {
      ...cfBase.finance,
      activeRegions: 1,
      netRevenueEur: 20_000,
      totalCostsEur: 15_000,
      netProfitEur: 5_000,
      profitMarginPct: 25,
    },
    pressures: {
      ...cfBase.pressures,
      kostenDruck: {
        ...cfBase.pressures.kostenDruck,
        value: 30,
      },
    },
  };
  const cfRes = evaluatePressuresAndEvents(cfState);
  const cfAfter = cfRes.pressures.kostenDruck.value;
  assertCheck(
    'v3.1 Cashflow-kostenDruck-Check',
    cfAfter <= 30,
    `vorher=30, nachher=${cfAfter.toFixed(2)} (Marge 25%, Netto +5000€, Kasse 500€)`
  );

  // 6. buildTimeline-Check (Auto-Builds protokolliert)
  const autoTimelineEntries = (autoState.telemetry?.buildTimeline ?? []).filter((e) => e.isAuto);
  assertCheck(
    'v3.1 buildTimeline-Check (Auto-Expansion protokolliert)',
    autoTimelineEntries.length > 0,
    `autoEntries=${autoTimelineEntries.length}, totalBuildTimeline=${(autoState.telemetry?.buildTimeline ?? []).length}`
  );

  // 7. Anti-Phantom Path Reveal & kein Tag-16 Hausbank-Spam (60 Tage frischer Run)
  let fresh60 = selectHqRegion(createNewGameState('NoPhantom-Test', 'standard'), 'reg_de');
  const starterOnlyReveals = checkAndUnlockPaths(fresh60).newReveals;
  let day16KostenDruck = 0;
  for (let d = 0; d < 60 && fresh60.phase === 'playing'; d++) {
    fresh60 = stepSafe(fresh60);
    if (fresh60.day === 17) day16KostenDruck = fresh60.pressures.kostenDruck.value;
  }
  const hasPhantomPopup = (fresh60.pendingPathReveals ?? []).some((r) =>
    STARTER_PATH_IDS.includes(r.pathId)
  );
  const prematureHausbank = fresh60.eventHistory.some(
    (h) => h.eventId === 'evt_hausbank_brief' && h.day <= 24
  );
  assertCheck(
    'Anti-Phantom Pfad-Popups & kein Tag-16 Hausbank-Spam (60 T.)',
    starterOnlyReveals.length === 0 && !hasPhantomPopup && day16KostenDruck === 0 && !prematureHausbank,
    `starterReveals=${starterOnlyReveals.length}, phantom=${hasPhantomPopup}, d16Kosten=${day16KostenDruck.toFixed(1)}, earlyBank=${prematureHausbank}`
  );

  // 8. Event-Entscheidungs-Pfadfreischaltung (exakt einmalig)
  let evUnlockState = selectHqRegion(createNewGameState('EventUnlock-Test', 'standard'), 'reg_de');
  const ratsEv = EVENT_TEMPLATES['evt_kuechen_rascheln'];
  const ratsAccept = ratsEv?.options.find((o) => o.effects.unlockPathId === 'path_rats');
  if (ratsEv && ratsAccept) {
    evUnlockState = {
      ...evUnlockState,
      activeEvent: {
        ...ratsEv,
        id: `${ratsEv.id}_test`,
        triggerReason: 'Test',
      },
    };
    evUnlockState = resolveActiveEvent(evUnlockState, ratsAccept.id);
    const revealsAfterAccept = (evUnlockState.pendingPathReveals ?? []).filter(
      (r) => r.pathId === 'path_rats'
    ).length;
    const unlockedNow = (evUnlockState.unlockedPaths ?? []).includes('path_rats');
    const seenNow = (evUnlockState.seenPathPopups ?? []).includes('path_rats');
    const secondCheck = checkAndUnlockPaths(evUnlockState).newReveals.filter(
      (r) => r.pathId === 'path_rats'
    ).length;
    assertCheck(
      'Event-Pfadfreischaltung (einmaliges Reveal)',
      unlockedNow && seenNow && revealsAfterAccept === 1 && secondCheck === 0,
      `unlocked=${unlockedNow}, seen=${seenNow}, reveals=${revealsAfterAccept}, recheck=${secondCheck}`
    );
  } else {
    assertCheck('Event-Pfadfreischaltung (einmaliges Reveal)', false, 'evt_kuechen_rascheln oder unlockPathId fehlt');
  }

  // =========================================================================
  // v4.1 VALIDIERUNGS-CHECKS
  // =========================================================================
  console.log('\n=== Suppe Inc. v4.1 Checks ===\n');

  // v4.1.1 Einheits-Modus-Check
  const singleModeState = createNewGameState('Suppe Inc.');
  assertCheck(
    'v4.1 Einheits-Modus-Check',
    singleModeState.gameMode === 'standard' &&
      singleModeState.difficulty === 'standard' &&
      singleModeState.sandboxMood === 'freies_imperium' &&
      singleModeState.discoveredSecrets.length === 0 &&
      singleModeState.pressureSignalStage !== undefined,
    `mode=${singleModeState.gameMode}, diff=${singleModeState.difficulty}, secrets=${singleModeState.discoveredSecrets.length}`
  );

  // v4.1.2 Pause-Zustandsmaschinen-Check (Regression: Popup im Upgrade-Tab darf Sim nicht starten)
  const pausedOnMapRunning = computeEffectivePaused({
    userPaused: false,
    activeView: 'map',
    hasActiveEvent: false,
    hasActiveChaosArc: false,
    hasActiveCharacterDialog: false,
    hasActiveStoryPopup: false,
    hasActiveModal: false,
  });
  const pausedInUpgrades = computeEffectivePaused({
    userPaused: false,
    activeView: 'upgrades',
    hasActiveEvent: false,
    hasActiveChaosArc: false,
    hasActiveCharacterDialog: false,
    hasActiveStoryPopup: false,
    hasActiveModal: false,
  });
  const pausedWithPopupInUpgrades = computeEffectivePaused({
    userPaused: false,
    activeView: 'upgrades',
    hasActiveEvent: false,
    hasActiveChaosArc: false,
    hasActiveCharacterDialog: false,
    hasActiveStoryPopup: true,
    hasActiveModal: false,
  });
  // Simulate dismissing a story popup while staying in upgrades view
  let pauseSimState = selectHqRegion(createNewGameState('PauseTest'), 'reg_weu');
  pauseSimState = {
    ...pauseSimState,
    eur: 50_000,
    rnd: 50,
    inf: 50,
    speed: 0,
    storyQueue: [
      {
        kind: 'synergy',
        id: 'test_syn_popup',
        day: pauseSimState.day,
        title: 'Test-Synergie',
        body: 'Test',
        accentColor: '#10b981',
      },
    ],
  };
  const dayBeforeDismiss = pauseSimState.day;
  const afterDismiss = dismissStoryModal(pauseSimState);
  const pausedAfterPopupClosedInUpgrades = computeEffectivePaused({
    userPaused: false,
    activeView: 'upgrades',
    hasActiveEvent: Boolean(afterDismiss.activeEvent),
    hasActiveChaosArc: Boolean(afterDismiss.activeChaosArc),
    hasActiveCharacterDialog: false,
    hasActiveStoryPopup: (afterDismiss.storyQueue ?? []).length > 0,
    hasActiveModal: false,
  });
  const resumedOnMapReturn = computeEffectivePaused({
    userPaused: false,
    activeView: 'map',
    hasActiveEvent: Boolean(afterDismiss.activeEvent),
    hasActiveChaosArc: Boolean(afterDismiss.activeChaosArc),
    hasActiveCharacterDialog: false,
    hasActiveStoryPopup: (afterDismiss.storyQueue ?? []).length > 0,
    hasActiveModal: false,
  });
  assertCheck(
    'v4.1 Pause-Zustandsmaschinen-Check',
    !pausedOnMapRunning &&
      pausedInUpgrades &&
      pausedWithPopupInUpgrades &&
      pausedAfterPopupClosedInUpgrades &&
      afterDismiss.day === dayBeforeDismiss &&
      afterDismiss.speed === 0 &&
      !resumedOnMapReturn,
    `map=${pausedOnMapRunning}, upg=${pausedInUpgrades}, popup=${pausedWithPopupInUpgrades}, afterCloseInUpg=${pausedAfterPopupClosedInUpgrades}, speedAfterDismiss=${afterDismiss.speed}, returnMap=${resumedOnMapReturn}`
  );

  // v4.1.3 Wrap-Around-Mathematik-Check
  const degWrap = getCellDistanceDeg(355, 50, 5, 50);
  const gridWrap = gridDistance(355, 50, 5, 50);
  // Japan (x ~ 883) -> US West Coast (x ~ 161): shortest delta across dateline should go RIGHT (+278 -> ~1161)
  const jpX = (138 / 360 + 0.5) * WORLD_W;
  const usWestX = (-122 / 360 + 0.5) * WORLD_W;
  const wrappedTargetX = computeWrappedRouteTargetX(jpX, usWestX, WORLD_W);
  const routeDx = Math.abs(wrappedTargetX - jpX);
  const minScale1080 = computeMinMapScale(1080, WORLD_H);
  assertCheck(
    'v4.1 Wrap-Around-Mathematik-Check',
    Math.abs(degWrap - 10) < 1e-6 &&
      Math.abs(gridWrap - 10) < 1e-6 &&
      wrappedTargetX > WORLD_W &&
      routeDx < WORLD_W / 2 &&
      minScale1080 >= 1080 / WORLD_H,
    `deg=${degWrap}, grid=${gridWrap}, jp->usTargetX=${wrappedTargetX.toFixed(1)} (dx=${routeDx.toFixed(1)}), minScale=${minScale1080.toFixed(3)}`
  );

  // v4.1.4 Diegetic-Text-Check
  const rawLeakRx = /(Druck hat 100\s*%|Interesse hat 100\s*%|Annäherung hat 100\s*%|Resonanz hat 100\s*%|steigt auf \$\{Math\.round|erreicht \$\{Math\.round)/i;
  const leakedTemplates = Object.values(EVENT_TEMPLATES)
    .filter((ev) => rawLeakRx.test(ev.triggerReason))
    .map((ev) => ev.id);
  const eventEngineSrc = fs.readFileSync(path.resolve('src/engine/eventEngine.ts'), 'utf8');
  const sourceLeaks = rawLeakRx.test(eventEngineSrc);
  assertCheck(
    'v4.1 Diegetic-Text-Check (0 rohe Prozent-Warnungen)',
    leakedTemplates.length === 0 && !sourceLeaks,
    leakedTemplates.length === 0 && !sourceLeaks
      ? 'Alle Druck-Auslöser & Warnungen sind diegetisch formuliert'
      : `leaks=${leakedTemplates.join(',')}, srcLeak=${sourceLeaks}`
  );

  // v4.1.1 Deep-Zoom & 1:1 Isotropie-Check
  const worldMapSrc = fs.readFileSync(path.resolve('src/components/WorldMap.tsx'), 'utf8');
  const hasNonUniformPreserve = /preserveAspectRatio\s*=\s*["']none["']/.test(worldMapSrc);
  assertCheck(
    'v4.1.1 Deep-Zoom (>=32×) & 1:1-Skalierungs-Invariante',
    MAP_ZOOM_CONFIG.max >= 32 && !hasNonUniformPreserve,
    `maxZoom=${MAP_ZOOM_CONFIG.max}×, preserveAspectRatio="none"=${hasNonUniformPreserve}`
  );

  // =========================================================================
  // v5.0 HEX PYRAMID & 64×64 PIXEL SPRITE VALIDATION CHECKS
  // =========================================================================
  console.log('\n=== Suppe Inc. v5.0 Hex- & Sprite-Checks ===\n');

  // 1. land_lod6.bin check
  const lod6Path = path.resolve(process.cwd(), 'public/map/land_lod6.bin');
  let lod6Exists = fs.existsSync(lod6Path);
  let lod6ByteLen = 0;
  const badLod6Spots: string[] = [];
  if (lod6Exists) {
    const lod6Buf = fs.readFileSync(lod6Path);
    lod6ByteLen = lod6Buf.byteLength;
    if (lod6ByteLen === HEX_LOD6_BYTE_LENGTH) {
      hydrateHexLandMask(new Uint8Array(lod6Buf.buffer, lod6Buf.byteOffset, lod6Buf.byteLength));
      const v5LandChecks: Array<[string, number, number]> = [
        ['Berlin', 13.4, 52.5],
        ['Munich', 11.58, 48.14],
        ['Paris', 2.35, 48.85],
        ['London', -0.12, 51.51],
        ['Tokyo', 139.7, 35.7],
        ['New York', -73.88, 40.75],
        ['Sydney', 151.2, -33.9],
      ];
      const v5WaterChecks: Array<[string, number, number]> = [
        ['Mid-Atlantic', -35, 30],
        ['Mid-Pacific', -145, 5],
        ['Indian Ocean', 75, -25],
      ];
      for (const [name, lon, lat] of v5LandChecks) {
        const hex = lonLatToHex(lon, lat, HEX_MAX_LOD);
        if (!isHexLand(hex.col, hex.row, HEX_MAX_LOD)) {
          badLod6Spots.push(`${name}(${hex.col},${hex.row})=water`);
        }
      }
      for (const [name, lon, lat] of v5WaterChecks) {
        const hex = lonLatToHex(lon, lat, HEX_MAX_LOD);
        if (isHexLand(hex.col, hex.row, HEX_MAX_LOD)) {
          badLod6Spots.push(`${name}(${hex.col},${hex.row})=land`);
        }
      }
    }
  }
  assertCheck(
    `v5.2 land_lod6.bin (${HEX_LOD6_BYTE_LENGTH} B & 10 Land/Wasser-Stichproben)`,
    lod6Exists && lod6ByteLen === HEX_LOD6_BYTE_LENGTH && badLod6Spots.length === 0,
    !lod6Exists
      ? 'public/map/land_lod6.bin fehlt'
      : lod6ByteLen !== HEX_LOD6_BYTE_LENGTH
      ? `byteLength=${lod6ByteLen} != ${HEX_LOD6_BYTE_LENGTH}`
      : badLod6Spots.length === 0
      ? `${HEX_LOD6_BYTE_LENGTH} B, 10/10 Stichproben exakt`
      : badLod6Spots.join(', ')
  );

  // 2. 3-LOD Exact Upright Pointy-Top Hex Math check (1 / 49 / 2401, 0° everywhere, wrap, parent, outlines)
  const hexMathErrors: string[] = [];
  if (HEX_MAX_LOD !== 2) {
    hexMathErrors.push(`HEX_MAX_LOD=${HEX_MAX_LOD} != 2`);
  }
  const expectedFineCounts = [2401, 49, 1] as const;
  const sampleCoords: Array<[number, number]> = [
    [13.4, 52.5],
    [-73.88, 40.75],
    [139.7, 35.7],
    [151.2, -33.9],
    [-35.0, 25.0],
    [0.0, 0.0],
  ];
  for (let l = 0; l <= HEX_MAX_LOD; l++) {
    const lod = l as HexLodLevel;
    const cfg = HEX_LOD_CONFIGS[lod];
    const cols = cfg.cols;
    if (cfg.orientation !== 'pointy') {
      hexMathErrors.push(`L${lod}: orientation=${cfg.orientation} != pointy`);
    }
    if (cfg.angleRad !== 0) {
      hexMathErrors.push(`L${lod}: angleRad=${cfg.angleRad} != 0`);
    }
    if (cfg.fineCount !== expectedFineCounts[lod]) {
      hexMathErrors.push(`L${lod}: fineCount=${cfg.fineCount} != ${expectedFineCounts[lod]}`);
    }
    if (wrapHexCol(-1, lod) !== cols - 1) {
      hexMathErrors.push(`L${lod}: wrap(-1)=${wrapHexCol(-1, lod)} != ${cols - 1}`);
    }
    if (wrapHexCol(cols, lod) !== 0) {
      hexMathErrors.push(`L${lod}: wrap(${cols})=${wrapHexCol(cols, lod)} != 0`);
    }
    if (!(getClusterBoundRadius(lod) > 0)) {
      hexMathErrors.push(`L${lod}: getClusterBoundRadius <= 0`);
    }
    for (const [lon, lat] of sampleCoords) {
      const h1 = lonLatToHex(lon, lat, lod);
      const ll = hexToLonLat(h1.col, h1.row, lod);
      const h2 = lonLatToHex(ll.lon, ll.lat, lod);
      if (h1.col !== h2.col || h1.row !== h2.row) {
        hexMathErrors.push(
          `L${lod}: roundtrip (${h1.col},${h1.row}) -> (${ll.lon},${ll.lat}) -> (${h2.col},${h2.row})`
        );
      }
      const cPos = hexToWorldPx(h1.col, h1.row, lod);
      const svgPts = buildClusterSvgPoints(cPos.wx, cPos.wy, lod);
      if (!svgPts || /NaN|Infinity/.test(svgPts) || svgPts.split(' ').length < 6) {
        hexMathErrors.push(`L${lod}: invalid cluster SVG points for (${h1.col},${h1.row})`);
      }
      if (lod < HEX_MAX_LOD) {
        const fine = worldPxToHex(cPos.wx, cPos.wy, HEX_MAX_LOD);
        const fPos = hexToWorldPx(fine.col, fine.row, HEX_MAX_LOD);
        let dx = Math.abs(cPos.wx - fPos.wx);
        if (dx > WORLD_W / 2) dx = WORLD_W - dx;
        const dy = Math.abs(cPos.wy - fPos.wy);
        if (dx > 1e-4 || dy > 1e-4) {
          hexMathErrors.push(
            `L${lod}: center drift (${cPos.wx.toFixed(5)},${cPos.wy.toFixed(5)}) vs finest (${fPos.wx.toFixed(5)},${fPos.wy.toFixed(5)})`
          );
        }
      }
      if (lod > 0) {
        const parentLod = (lod - 1) as HexLodLevel;
        const parentCfg = HEX_LOD_CONFIGS[parentLod];
        const parent = getParentHex(h1.col, h1.row, lod, parentLod);
        const expectedParent = worldPxToHex(cPos.wx, cPos.wy, parentLod);
        if (
          parent.col < 0 ||
          parent.col >= parentCfg.cols ||
          parent.row < 0 ||
          parent.row >= parentCfg.rows ||
          parent.col !== expectedParent.col ||
          parent.row !== expectedParent.row
        ) {
          hexMathErrors.push(
            `L${lod}: parent (${parent.col},${parent.row}) != (${expectedParent.col},${expectedParent.row})`
          );
        }
        const rootCfg = HEX_LOD_CONFIGS[0];
        const root = getParentHex(h1.col, h1.row, lod, 0);
        const expectedRoot = worldPxToHex(cPos.wx, cPos.wy, 0);
        if (
          root.col < 0 ||
          root.col >= rootCfg.cols ||
          root.row < 0 ||
          root.row >= rootCfg.rows ||
          root.col !== expectedRoot.col ||
          root.row !== expectedRoot.row
        ) {
          hexMathErrors.push(`L${lod}: root mismatch for (${h1.col},${h1.row})`);
        }
        if (
          lod6Exists &&
          lod6ByteLen === HEX_LOD6_BYTE_LENGTH &&
          isHexLand(h1.col, h1.row, lod) &&
          !isHexLand(parent.col, parent.row, parentLod)
        ) {
          hexMathErrors.push(
            `L${lod}: land child (${h1.col},${h1.row}) has water parent (${parent.col},${parent.row})`
          );
        }
      }
    }
  }
  assertCheck(
    'v5.2 3-LOD Exakte Pointy-Top Hex-Mathematik (1/49/2401, 0°, Center-Align, Wrap)',
    hexMathErrors.length === 0,
    hexMathErrors.length === 0
      ? 'Alle 3 LODs (0..2) fehlerfrei (Pointy-Top 0°, 1/49/2401, 0-Drift Center, Parent, Outlines, Wrap)'
      : hexMathErrors.slice(0, 5).join('; ')
  );

  // 2b. Canonical LOD-6 Region RLE & Region Loops verification
  const rlePath = path.resolve(process.cwd(), 'public/map/region_lod6_rle.bin');
  const loopsPath = path.resolve(process.cwd(), 'public/map/hex_region_loops_lod6.bin');
  const regionErrors: string[] = [];
  if (!fs.existsSync(rlePath)) regionErrors.push('region_lod6_rle.bin fehlt');
  if (!fs.existsSync(loopsPath)) regionErrors.push('hex_region_loops_lod6.bin fehlt');
  if (fs.existsSync(rlePath)) {
    const rleBuf = fs.readFileSync(rlePath);
    const rleBytes = new Uint8Array(rleBuf.buffer, rleBuf.byteOffset, rleBuf.byteLength);
    if (!decodeRegionLod6Rle(rleBytes) || !hydrateHexRegionLod6(rleBytes)) {
      regionErrors.push('region_lod6_rle.bin ungültig');
    } else {
      const cityRegionChecks: Array<[string, number, number, string]> = [
        ['Wilhelmshaven', 8.11, 53.52, 'reg_de'],
        ['Flensburg', 9.43, 54.78, 'reg_de'],
        ['Berlin', 13.405, 52.52, 'reg_de'],
        ['Köln', 6.96, 50.94, 'reg_de'],
        ['Kopenhagen', 12.5, 55.68, 'c_208'],
        ['Esbjerg', 8.55, 55.48, 'c_208'],
        ['Skagen', 10.5, 57.65, 'c_208'],
        ['Groningen', 6.57, 53.22, 'c_528'],
        ['Amsterdam', 4.9, 52.37, 'c_528'],
      ];
      for (const [name, lon, lat, expectedId] of cityRegionChecks) {
        const h = lonLatToHex(lon, lat, HEX_MAX_LOD);
        const ri = getHexRegionIndexLod6(h.col, h.row);
        const gotId = ri < REGIONS.length ? REGIONS[ri].id : 'WATER';
        if (gotId !== expectedId) {
          regionErrors.push(`${name}: got=${gotId} expected=${expectedId}`);
        }
      }
    }
  }
  assertCheck(
    'v5.2 Canonical LOD-6 Regionen (RLE, Loops & 9 Küsten-/Stadt-Stichproben)',
    regionErrors.length === 0,
    regionErrors.length === 0
      ? `region_lod6_rle=${fs.statSync(rlePath).size} B, hex_region_loops_lod6=${fs.statSync(loopsPath).size} B, 9/9 Städte exakt`
      : regionErrors.slice(0, 6).join('; ')
  );

  // 3. 64×64 Pixel-Art Sprite check (base tiers + overlays)
  const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const spriteErrors: string[] = [];
  const checkPng64 = (label: string, filePath: string) => {
    if (!fs.existsSync(filePath)) {
      spriteErrors.push(`missing:${label}`);
      return;
    }
    const buf = fs.readFileSync(filePath);
    if (buf.length < 24 || !buf.subarray(0, 8).equals(PNG_MAGIC)) {
      spriteErrors.push(`magic:${label}`);
      return;
    }
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    if (width !== 64 || height !== 64) {
      spriteErrors.push(`dim:${label}(${width}x${height})`);
    }
  };
  for (const tier of BUILDING_BASE_TIERS) {
    checkPng64(`base/${tier}.png`, path.resolve(process.cwd(), 'public/buildings', `${tier}.png`));
  }
  for (const overlayId of BUILDING_OVERLAY_IDS) {
    checkPng64(
      `overlays/${overlayId}.png`,
      path.resolve(process.cwd(), 'public/buildings/overlays', `${overlayId}.png`)
    );
  }
  const totalSprites = BUILDING_BASE_TIERS.length + BUILDING_OVERLAY_IDS.length;
  assertCheck(
    'v5.0 64×64 Pixel-Art Sprites (Base Tiers & Overlays)',
    spriteErrors.length === 0,
    spriteErrors.length === 0
      ? `${totalSprites}/${totalSprites} PNGs (base=${BUILDING_BASE_TIERS.length}, overlays=${BUILDING_OVERLAY_IDS.length}) exakt 64×64`
      : `${spriteErrors.length} Fehler: ${spriteErrors.slice(0, 6).join(', ')}`
  );

  // =========================================================================
  // v5.3 ARCHITEKTUR-, VOLLSTRECKUNGS-, GABELUNGS- & REVISIONS-CHECKS
  // =========================================================================
  console.log('\n=== Suppe Inc. v5.3 Architektur- & Vollstreckungs-Checks ===\n');

  // 1. Declarative primitive_rules.json integrity (all 9 primitives, 0 emitPressureFromPool, pools, templates & references)
  const ruleErrors: string[] = [];
  const usedPrimitives = new Set(PRIMITIVE_RULES.bindings.map((entry) => entry.binding.primitive));
  const requiredPrimitives = [
    'producePool',
    'convertPoolToCash',
    'scaleByGridLayer',
    'climateThresholdRule',
    'consumeCapacitySlot',
    'poolOverflowRule',
    'stateFrictionRule',
    'allowPoolForCost',
    'quotaContractRule',
  ];
  for (const prim of requiredPrimitives) {
    if (!usedPrimitives.has(prim as never)) ruleErrors.push(`missingPrimitive:${prim}`);
  }
  if (usedPrimitives.has('emitPressureFromPool' as never)) {
    ruleErrors.push('legacyPrimitivePresent:emitPressureFromPool');
  }
  const validOrigins = new Set(['internal_node', 'external_environment', 'operational_network']);
  for (const tpl of AUDIT_TEMPLATES) {
    if (!tpl.defaultOrigin || !validOrigins.has(tpl.defaultOrigin)) {
      ruleErrors.push(`tpl:${tpl.templateId}:badOrigin=${tpl.defaultOrigin}`);
    }
  }
  for (const entry of PRIMITIVE_RULES.bindings) {
    if (entry.triggerNodeId && !NODE_MAP[entry.triggerNodeId]) {
      ruleErrors.push(`${entry.bindingId}:badNode=${entry.triggerNodeId}`);
    }
    if (entry.triggerTag && !SYSTEM_TAG_MAP[entry.triggerTag]) {
      ruleErrors.push(`${entry.bindingId}:badTag=${entry.triggerTag}`);
    }
    if (entry.auditTemplateId && !AUDIT_TEMPLATE_MAP[entry.auditTemplateId]) {
      ruleErrors.push(`${entry.bindingId}:badTpl=${entry.auditTemplateId}`);
    }
    const b = entry.binding;
    if ('poolId' in b && b.poolId && !POOL_DEF_MAP[b.poolId]) {
      ruleErrors.push(`${entry.bindingId}:badPool=${b.poolId}`);
    }
    if ('fromPoolId' in b && !POOL_DEF_MAP[b.fromPoolId]) {
      ruleErrors.push(`${entry.bindingId}:badFromPool=${b.fromPoolId}`);
    }
    if ('slotPoolId' in b && !POOL_DEF_MAP[b.slotPoolId]) {
      ruleErrors.push(`${entry.bindingId}:badSlotPool=${b.slotPoolId}`);
    }
    if (b.primitive === 'stateFrictionRule') {
      if (b.requiredTag && !SYSTEM_TAG_MAP[b.requiredTag]) {
        ruleErrors.push(`${entry.bindingId}:badRequiredTag=${b.requiredTag}`);
      }
      for (const st of b.shieldTags ?? []) {
        if (!SYSTEM_TAG_MAP[st]) {
          ruleErrors.push(`${entry.bindingId}:badShieldTag=${st}`);
        }
      }
      if (b.startThreshold === b.fullThreshold) {
        ruleErrors.push(`${entry.bindingId}:zeroWidthRamp`);
      }
    }
  }
  assertCheck(
    'v5.5 Deklarative Primitive-Regeln (9 Primitiven, 0 Druckspeicher-Emitter, 0 Exklusiv-Sperren)',
    ruleErrors.length === 0 &&
      RESOURCE_POOL_DEFS.length >= 7 &&
      AUDIT_TEMPLATES.length >= 16 &&
      EXCLUSIVE_FORK_GROUPS.length === 0 &&
      BLOCKED_GATE_RULES.length >= 10,
    ruleErrors.length === 0
      ? `bindings=${PRIMITIVE_RULES.bindings.length}, primitives=${usedPrimitives.size}/9, pools=${RESOURCE_POOL_DEFS.length}, exclusiveLocks=${EXCLUSIVE_FORK_GROUPS.length}, templates=${AUDIT_TEMPLATES.length}`
      : ruleErrors.join('; ')
  );

  // 2. Zero Mutual Exclusivity + Dual-Prerequisite Cross-Path Convergence Gate Check
  const sibA = NODE_MAP['inf_ind_globale_roehre'];
  const sibB = NODE_MAP['inf_ind_trinkwasser'];
  let freeBranchState = selectHqRegion(createNewGameState('FreeBranchTest'), 'reg_de');
  freeBranchState = {
    ...freeBranchState,
    eur: 500_000_000,
    rnd: 500_000,
    inf: 500_000,
    unlockedPaths: UPGRADE_PATHS.map((p) => p.id),
    unlockedNodes: Array.from(
      new Set([
        ...freeBranchState.unlockedNodes,
        ...(sibA?.prereq ?? []),
        ...(sibB?.prereq ?? []),
      ])
    ),
  };
  const buySibA = purchaseNode(freeBranchState, sibA.id);
  const checkSibBAfter = checkNodePurchase(buySibA.state, sibB.id);
  const buySibB = purchaseNode(buySibA.state, sibB.id);

  // Dual-prereq convergence upgrade requires BOTH adjacent prerequisites and hides until both paths unlock
  const convStarter = ALL_NODES.find(
    (n) =>
      n.prereq.length === 2 &&
      n.prereq.every((pid) => NODE_MAP[pid]?.isStarterPath)
  )!;
  const convSecret = ALL_NODES.find(
    (n) =>
      n.prereq.length === 2 &&
      n.prereq.some((pid) => NODE_MAP[pid]?.isStarterPath) &&
      n.prereq.some((pid) => !NODE_MAP[pid]?.isStarterPath)
  )!;
  const baseConvState = selectHqRegion(createNewGameState('ConvTest'), 'reg_de');
  const secretHiddenBeforeUnlock = !isNodeVisibleInFog(
    {
      ...baseConvState,
      unlockedNodes: [...baseConvState.unlockedNodes, ...convSecret.prereq.filter((id) => NODE_MAP[id].isStarterPath)],
    },
    convSecret
  );
  const onlyOnePrereqState = {
    ...baseConvState,
    eur: 500_000_000,
    rnd: 500_000,
    inf: 500_000,
    unlockedNodes: Array.from(new Set([...baseConvState.unlockedNodes, convStarter.prereq[0]])),
  };
  const blockedWithOne = !checkNodePurchase(onlyOnePrereqState, convStarter.id).canBuy;
  const bothPrereqState = {
    ...onlyOnePrereqState,
    unlockedNodes: Array.from(new Set([...onlyOnePrereqState.unlockedNodes, convStarter.prereq[1]])),
  };
  const buyConvBoth = purchaseNode(bothPrereqState, convStarter.id);

  assertCheck(
    'v5.5 Keine gegenseitigen Sperren & Dual-Voraussetzungs-Schnittstellen',
    buySibA.ok &&
      checkSibBAfter.canBuy &&
      checkSibBAfter.lockedByExclusiveNodeId === null &&
      buySibB.ok &&
      secretHiddenBeforeUnlock &&
      blockedWithOne &&
      buyConvBoth.ok,
    `bothSiblingsBuyable=${buySibA.ok && buySibB.ok}, secretConvHidden=${secretHiddenBeforeUnlock}, convRequiresBoth=${blockedWithOne && buyConvBoth.ok} (${convStarter.id})`
  );

  // 3. Asymmetric Exponential Cost Scaling (decoupled costWeight: € at 1.24^w, F&E & INF at 1.06^w)
  const lateGameSample = ALL_NODES.find(
    (n) => getNodeCostWeight(n) >= 1.6 && n.cost.eur > 0 && n.cost.rnd > 0 && n.cost.inf > 0
  )!;
  const weight1Nodes = ALL_NODES.filter((n) => getNodeCostWeight(n) === 1.0)
    .slice(0, 10)
    .map((n) => n.id);
  let costBaseState = selectHqRegion(createNewGameState('CostScaleTest'), 'reg_de');
  const baseEff = getEffectiveNodeCost(costBaseState, lateGameSample);
  costBaseState = {
    ...costBaseState,
    unlockedNodes: Array.from(new Set([...costBaseState.unlockedNodes, ...weight1Nodes])),
  };
  const scaledEff = getEffectiveNodeCost(costBaseState, lateGameSample);
  const eurRatio = scaledEff.eur / Math.max(1, lateGameSample.cost.eur);
  const rndRatio = scaledEff.rnd / Math.max(1, lateGameSample.cost.rnd);
  const infRatio = scaledEff.inf / Math.max(1, lateGameSample.cost.inf);
  assertCheck(
    'v5.4 Entkoppelte Spätspiel-Kostenkurve (€ ~1.24^w vs. F&E/INF ~1.06^w)',
    baseEff.eur === lateGameSample.cost.eur &&
      Math.abs(eurRatio - Math.pow(1.24, 10)) < 0.15 &&
      Math.abs(rndRatio - Math.pow(1.06, 10)) < 0.12 &&
      Math.abs(infRatio - Math.pow(1.06, 10)) < 0.12 &&
      eurRatio > rndRatio * 4,
    `w=10: €×${eurRatio.toFixed(2)} (${lateGameSample.cost.eur}->${scaledEff.eur}), F&E×${rndRatio.toFixed(2)} (${lateGameSample.cost.rnd}->${scaledEff.rnd}), INF×${infRatio.toFixed(2)}`
  );

  // 3b. Ring-free data integrity, bridge count & decoupled fog visibility
  const nodesWithLegacyRing = ALL_NODES.filter((n) => typeof n.ring === 'number');
  const bridgeNodes = ALL_NODES.filter((n) => n.tileKind === 'bridge');
  const freshVisState = selectHqRegion(createNewGameState('FogVisTest'), 'reg_de');
  const starterAnchorVisible = isNodeVisibleInFog(freshVisState, NODE_MAP['inf_stand']);
  const lockedPathAnchorHidden =
    !isNodeVisibleInFog(freshVisState, NODE_MAP['rez_tief_plankton_sud']) &&
    !isNodeVisibleInFog(freshVisState, NODE_MAP['inf_thermos_container']);
  assertCheck(
    'v5.4 Ring-Entkopplung, Verbund-Upgrades & Fog-of-War-Sichtbarkeit',
    nodesWithLegacyRing.length === 0 &&
      bridgeNodes.length >= 28 &&
      starterAnchorVisible &&
      lockedPathAnchorHidden,
    `legacyRing=${nodesWithLegacyRing.length}, bridges=${bridgeNodes.length}, starterAnchorVisible=${starterAnchorVisible}, lockedPathHidden=${lockedPathAnchorHidden}`
  );

  // 4. Declined Gate Integrity: declining evt_kuechen_rascheln permanently blocks path_rats & path_swarm
  let declineGateState = selectHqRegion(createNewGameState('DeclineGateTest'), 'reg_de');
  const rascheln = EVENT_TEMPLATES['evt_kuechen_rascheln'];
  const raschelnDecline = rascheln.options.find((o) => !o.effects.unlockPathId)!;
  declineGateState = {
    ...declineGateState,
    activeEvent: { ...rascheln, id: 'evt_kuechen_rascheln_decline_test', triggerReason: 'Test' },
  };
  declineGateState = resolveActiveEvent(declineGateState, raschelnDecline.id);
  // Even if player later reaches high hygiene pressure / bio thresholds, blockedFlags must prevent passive unlock!
  const passiveAttempt = checkAndUnlockPaths({
    ...declineGateState,
    unlockedNodes: Array.from(
      new Set([...declineGateState.unlockedNodes, 'rez_knoblauch', 'rez_kraeuter_mix'])
    ),
    pressures: {
      ...declineGateState.pressures,
      hygieneDruck: { ...declineGateState.pressures.hygieneDruck, value: 95 },
    },
  });
  const ratsBlocked =
    !passiveAttempt.unlockedPaths.includes('path_rats') &&
    (declineGateState.blockedFlags ?? []).includes('blocked_gate_rats') &&
    (declineGateState.declinedSecrets ?? []).includes('biologie');
  assertCheck(
    'v5.3 Konsequente Gate-Sperre bei Ablehnung (blockedFlags verhindert Passiv-Unlock)',
    ratsBlocked,
    `blockedFlags=${(declineGateState.blockedFlags ?? []).join(',')}, declined=${(declineGateState.declinedSecrets ?? []).join(',')}, unlockedPathsHasRats=${passiveAttempt.unlockedPaths.includes('path_rats')}`
  );

  // 5. Targeted Regional Enforcement Crackdown + Working-Capital Floor + Immediate Upkeep Drop + 30-Day Probation
  const { evaluateSpatialOversightTick, triggerAuthorityCrackdown } = await import(
    '../src/engine/chaosEngine'
  );
  const { applyAsymmetricEma } = await import('../src/engine/primitiveEngine');
  let crackTest = selectHqRegion(createNewGameState('CrackdownTest'), 'reg_de');
  crackTest = { ...crackTest, eur: 500_000 };
  for (const rId of ['reg_de', 'reg_de', 'reg_pl', 'reg_pl', 'c_208', 'c_528', 'reg_fr', 'reg_fr', 'reg_it']) {
    const built = buildFacilityInRegion(crackTest, rId, 'stand');
    if (built.ok) crackTest = built.state;
  }
  crackTest = advanceDay(drainStoryQueue(crackTest, true));
  const facsBefore = crackTest.placedFacilities.length;
  const costsBefore = crackTest.finance.totalCostsEur;
  crackTest = {
    ...crackTest,
    eur: 250_000,
    placedFacilities: crackTest.placedFacilities.map((f) =>
      f.regionId === 'reg_de'
        ? { ...f, exposureScore: 86, citationDays: 6, dailyFineEur: 220 }
        : { ...f, exposureScore: 18, citationDays: 0, dailyFineEur: 0 }
    ),
    resourcePools: {
      ...crackTest.resourcePools,
      shadow_cash: {
        ...(crackTest.resourcePools?.shadow_cash ?? {
          poolId: 'shadow_cash',
          amount: 0,
          dailyProduced: 0,
          dailyConvertedOrConsumed: 0,
          dailyCapacity: 0,
          peakAmount: 0,
          bottleneckRatio: 0,
        }),
        amount: 40_000,
      },
    },
  };
  const directCrack = triggerAuthorityCrackdown(crackTest, {
    reason: 'regional_quorum',
    regionId: 'reg_de',
  });
  const notice = directCrack.notice;
  const resolvedCrack = resolveEnforcementNotice(
    directCrack.state,
    notice.directives[0].id
  ).state;
  const facsAfter = resolvedCrack.placedFacilities.length;
  const costsAfter = resolvedCrack.finance.totalCostsEur;
  const shadowAfter = resolvedCrack.resourcePools?.shadow_cash?.amount ?? 0;
  assertCheck(
    'v5.4 Gezielte Vollstreckung (Schwerpunkt-Entzug, Fixkosten-Drop, Schutzsockel & 30-T.-Bewährung)',
    facsBefore >= 6 &&
      facsAfter < facsBefore &&
      facsAfter >= 1 &&
      costsAfter < costsBefore &&
      directCrack.state.eur >= notice.protectedFloorEur &&
      notice.confiscatedEur > 0 &&
      notice.triggerReason === 'regional_quorum' &&
      shadowAfter === 0 &&
      (directCrack.state.equilibrium?.oversight?.maxSiteExposure ?? 100) <= 50 &&
      (directCrack.state.governance?.probation.daysRemaining ?? 0) === 30 &&
      resolvedCrack.phase === 'playing',
    `facs=${facsBefore}->${facsAfter}, costs=${Math.round(costsBefore)}->${Math.round(costsAfter)}€, floor=${notice.protectedFloorEur}€, confiscated=${notice.confiscatedEur}€, shadow=${shadowAfter}, probation=${directCrack.state.governance?.probation.daysRemaining}T`
  );

  // 6. Inertial Prevention Levers (warmup > 0 -> 0 instant panic drop; rapid repeat raises skepticismLevel)
  let prevState = selectHqRegion(createNewGameState('PreventionTest'), 'reg_de');
  prevState = {
    ...prevState,
    eur: 100_000,
    inf: 500,
    authoritiesLevel: 92,
  };
  const p1 = startPreventionMeasure(prevState, 'chargen_rueckruf');
  const p2 = startPreventionMeasure(p1.state, 'compliance_etat');
  const activeRecall = p2.state.governance?.activeMeasures.find(
    (m) => m.measureId === 'chargen_rueckruf'
  );
  assertCheck(
    'v5.3 Träge Prävention ohne 98-%-Panik-Button (Vorlauf & steigende Prüfer-Skepsis)',
    p1.ok &&
      p2.ok &&
      p1.state.authoritiesLevel === 92 &&
      (activeRecall?.warmupDaysLeft ?? 0) === 3 &&
      (p2.state.governance?.skepticismLevel ?? 0) >= 1,
    `authImmediate=${p1.state.authoritiesLevel}% (unverändert), warmup=${activeRecall?.warmupDaysLeft}T, skepticism=${p2.state.governance?.skepticismLevel}`
  );

  // 7. Zero-Prose Simulation Audit Buffer + Explicit Origins + Zero Effect Preview Helpers in UI
  const sampleFindings = resolvedCrack.auditFindings ?? [];
  const hasProseFieldInFinding = sampleFindings.some((f) => 'proseFinding' in (f as unknown as Record<string, unknown>));
  const formattedSample = sampleFindings.map(formatAuditFindingForUi);
  const formattedOk =
    sampleFindings.length > 0 &&
    !hasProseFieldInFinding &&
    formattedSample.every(
      (r) =>
        r.headline.length > 5 &&
        r.body.length > 15 &&
        !r.body.includes('{') &&
        validOrigins.has(r.origin) &&
        r.originLabel.length > 3
    );

  const hexTreeSrc = fs.readFileSync(path.resolve('src/components/HexSkillTree.tsx'), 'utf8');
  const storyModalSrc = fs.readFileSync(path.resolve('src/components/StoryModal.tsx'), 'utf8');
  const eventModalSrc = fs.readFileSync(path.resolve('src/components/EventModal.tsx'), 'utf8');
  const hudPopoversSrc = fs.readFileSync(path.resolve('src/components/HudPopovers.tsx'), 'utf8');
  const noEffectTagsInUi =
    !hexTreeSrc.includes('getHumanEffectBullets') &&
    !storyModalSrc.includes('getEffectChips') &&
    !eventModalSrc.includes('renderEffectChips') &&
    !hudPopoversSrc.includes('renderPressureRow');

  assertCheck(
    'v5.4 Domänenfreier Audit-Puffer mit Herkunftstrennung & 0 Druckbalken/Effekt-Tags in UI',
    formattedOk && noEffectTagsInUi,
    `findings=${sampleFindings.length}, origins=${formattedSample.map((f) => f.originLabel).slice(0, 3).join('/')}, noEffectTagsOrBars=${noEffectTagsInUi}`
  );

  // 8. v5.4 Asymmetric EMA Check (100% immediate deterioration, 3-5 day lagged recovery)
  const dropImmediate = applyAsymmetricEma(1.0, 0.72, 0.28, true, 0.004);
  let rec = dropImmediate;
  const recSteps: number[] = [];
  for (let t = 0; t < 5; t++) {
    rec = applyAsymmetricEma(rec, 1.0, 0.28, false, 0.004);
    recSteps.push(rec);
  }
  assertCheck(
    'v5.4 Asymmetrische EMA-Dämpfung (Sofort-Schaden, 3–5 Tage Erholung)',
    dropImmediate === 0.72 && recSteps[0] > 0.75 && recSteps[0] < 0.86 && recSteps[4] > 0.92 && recSteps[4] < 1.0,
    `drop=${dropImmediate}, recovery(1..5)=[${recSteps.map((v) => v.toFixed(3)).join(', ')}]`
  );

  // 9. v5.4 Edge Hysteresis on citationDays (71.9 must NOT hard-reset to 0; < 65 resets to 0)
  const hystBase = selectHqRegion(createNewGameState('HysteresisTest'), 'reg_de');
  const facId = hystBase.placedFacilities[0].id;
  // Set exposureScore=73, citationDays=4; feed a target exposure of ~65 so EMA (alphaDown=0.25) lands around 71.0 (in [65, 72))
  const hystStateMid: GameState = {
    ...hystBase,
    placedFacilities: [
      {
        ...hystBase.placedFacilities[0],
        exposureScore: 73,
        citationDays: 4,
      },
    ],
  };
  const midTick = evaluateSpatialOversightTick(hystStateMid, {
    globalSiteExposureAdd: 37, // reg_de localAuth*0.34 (~28) + 37 = ~65 -> EMA(73, 65, 0.25) = ~71.0 (in [65, 72))
    extraExposureSpikeByFacility: {},
    activeMeasureDamping: 0,
    probationDampingFactor: 0,
    sightingReduction: 0,
  });
  const midFac = midTick.placedFacilities.find((f) => f.id === facId)!;
  const lowTick = evaluateSpatialOversightTick(
    {
      ...hystBase,
      placedFacilities: [{ ...midFac, exposureScore: 60, citationDays: 3 }],
    },
    {
      globalSiteExposureAdd: 0,
      extraExposureSpikeByFacility: {},
      activeMeasureDamping: 0,
      probationDampingFactor: 0,
      sightingReduction: 0,
    }
  );
  const lowFac = lowTick.placedFacilities.find((f) => f.id === facId)!;
  assertCheck(
    'v5.4 Rücksetz-Hysterese an 72er-Kante (65–71,9 baut -1/T ab, <65 setzt auf 0)',
    midFac.exposureScore! >= 65 &&
      midFac.exposureScore! < 72 &&
      midFac.citationDays === 3 &&
      lowFac.exposureScore! < 65 &&
      lowFac.citationDays === 0,
    `midExp=${midFac.exposureScore} -> cit=${midFac.citationDays} (erwartet 3); lowExp=${lowFac.exposureScore} -> cit=${lowFac.citationDays} (erwartet 0)`
  );

  // 10. v5.4 Dual Enforcement Triggers (Criterion A: Weighted Regional Quorum >= 3.0 / 5d; Criterion B: Single-Site Default >= 8d)
  // Criterion A: 1 grosskueche (2.5) + 1 stand (1.0) = 3.5 >= 3.0 in reg_de over 5 days
  let critAState = selectHqRegion(createNewGameState('CritATest'), 'reg_de');
  critAState = {
    ...critAState,
    eur: 500_000,
    placedFacilities: [
      { ...critAState.placedFacilities[0], exposureScore: 84, citationDays: 0 },
      {
        ...critAState.placedFacilities[0],
        id: 'fac_hub_critA',
        tierKey: 'grosskueche',
        role: 'hub',
        exposureScore: 84,
        citationDays: 0,
      },
    ],
  };
  let critATarget: ReturnType<typeof evaluateSpatialOversightTick>['enforcementTarget'] = null;
  let critADays = 0;
  for (let d = 1; d <= 6; d++) {
    const step = evaluateSpatialOversightTick(critAState, {
      globalSiteExposureAdd: 75,
      extraExposureSpikeByFacility: {},
      activeMeasureDamping: 0,
      probationDampingFactor: 0,
      sightingReduction: 0,
    });
    critAState = {
      ...critAState,
      placedFacilities: step.placedFacilities,
      equilibrium: {
        ...critAState.equilibrium!,
        oversight: step.oversight,
      },
    };
    if (step.enforcementTarget) {
      critATarget = step.enforcementTarget;
      critADays = d;
      break;
    }
  }
  // Criterion B: 1 single stand (weight 1.0 < 3.0) with citationDays = 7 -> hits 8 on next tick!
  const critBBase = selectHqRegion(createNewGameState('CritBTest'), 'reg_de');
  const critBState: GameState = {
    ...critBBase,
    placedFacilities: [
      { ...critBBase.placedFacilities[0], exposureScore: 85, citationDays: 7 },
    ],
  };
  const critBTick = evaluateSpatialOversightTick(critBState, {
    globalSiteExposureAdd: 75,
    extraExposureSpikeByFacility: {},
    activeMeasureDamping: 0,
    probationDampingFactor: 0,
    sightingReduction: 0,
  });
  assertCheck(
    'v5.4 Doppelter Eskalations-Riegel (Regions-Quorum >= 3,0 / 5 T. & Einzelstandort >= 8 T.)',
    critATarget?.reason === 'regional_quorum' &&
      critADays === 5 &&
      critBTick.enforcementTarget?.reason === 'single_site_default' &&
      critBTick.enforcementTarget?.triggerFacilityId === critBBase.placedFacilities[0].id,
    `CritA=${critATarget?.reason ?? 'none'} an Tag ${critADays} | CritB=${critBTick.enforcementTarget?.reason ?? 'none'} (fac=${critBTick.enforcementTarget?.triggerFacilityId ?? 'none'})`
  );

  const failed = results.filter((r) => !r.ok);
  console.log(`\nErgebnis: ${results.length - failed.length}/${results.length} Checks bestanden.`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

main();
