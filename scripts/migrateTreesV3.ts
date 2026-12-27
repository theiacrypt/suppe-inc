import fs from 'node:fs';
import path from 'node:path';
import type { RevealCondition, SkillNodeData, TabId, TreeData } from '../src/types/game';

interface AnchorSpec {
  id: string;
  q: number;
  r: number;
  islandId: string;
  hidden?: boolean;
  revealCondition?: RevealCondition;
}

interface ConvergenceSpec {
  id: string;
  q: number;
  r: number;
  unlockAnyOf: string[];
  /** Clear strict prereq so unlockAnyOf drives the junction */
  clearPrereq?: boolean;
}

const AXIAL_DIRS: Array<[number, number]> = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
];

function axialX(q: number, r: number): number {
  return q + r / 2;
}

function axialDist(q1: number, r1: number, q2: number, r2: number): number {
  const dq = q1 - q2;
  const dr = r1 - r2;
  return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
}

function keyOf(q: number, r: number): string {
  return `${q},${r}`;
}

function findNearestFreeCoord(
  targetQ: number,
  targetR: number,
  biasX: number,
  biasY: number,
  used: Set<string>,
  qMin = -14,
  qMax = 14,
  rMin = -6,
  rMax = 6
): { q: number; r: number } {
  const clampQ = Math.max(qMin, Math.min(qMax, Math.round(targetQ)));
  const clampR = Math.max(rMin, Math.min(rMax, Math.round(targetR)));

  if (!used.has(keyOf(clampQ, clampR))) {
    return { q: clampQ, r: clampR };
  }

  let best: { q: number; r: number; score: number } | null = null;
  for (let r = rMin; r <= rMax; r++) {
    for (let q = qMin; q <= qMax; q++) {
      if (used.has(keyOf(q, r))) continue;
      // Keep wide landscape aspect ratio visually balanced
      const x = axialX(q, r);
      const tx = axialX(targetQ, targetR);
      const dx = x - tx;
      const dy = r - targetR;
      const dist = Math.sqrt(dx * dx + dy * dy * 1.15);
      // Slight directional bias so branches fan cleanly outward
      const biasDot = (dx * biasX + dy * biasY) * -0.06;
      const score = dist + biasDot;
      if (!best || score < best.score) {
        best = { q, r, score };
      }
    }
  }

  if (!best) {
    throw new Error(`No free coordinate found near (${targetQ}, ${targetR})`);
  }
  return { q: best.q, r: best.r };
}

interface TabPlan {
  tab: TabId;
  file: string;
  anchors: AnchorSpec[];
  convergences: ConvergenceSpec[];
  fixedCoords: Record<string, { q: number; r: number }>;
  /** Directional fan vector per domain so clusters stay spacious & legible */
  domainBias: Record<string, [number, number]>;
}

const TAB_PLANS: TabPlan[] = [
  {
    tab: 'rezept',
    file: 'src/data/rezept_tree.json',
    anchors: [
      { id: 'rez_gemuesebruehe', q: -4, r: 0, islandId: 'A1' },
      { id: 'rez_huehnerbruehe', q: -7, r: 3, islandId: 'A2' },
      { id: 'rez_tomaten', q: 4, r: 1, islandId: 'A3' },
      { id: 'rez_pilze', q: 1, r: -4, islandId: 'A4' },
      {
        id: 'rez_mafia_espresso',
        q: -12,
        r: 0,
        islandId: 'H1',
        hidden: true,
        revealCondition: { nodes: ['rez_knoblauch', 'spc_nacht_kontakte'] },
      },
      {
        id: 'rez_raum_gefrier',
        q: 12,
        r: -3,
        islandId: 'H2',
        hidden: true,
        revealCondition: { nodes: ['rez_ramen_tare', 'spc_tech_messe'] },
      },
    ],
    convergences: [
      {
        id: 'rez_ind_ultrahoch',
        q: 5,
        r: 3,
        unlockAnyOf: ['rez_ind_konservierung', 'rez_mil_feldration', 'rez_raum_gefrier'],
        clearPrereq: true,
      },
      {
        id: 'rez_mafia_taurin',
        q: -8,
        r: 1,
        unlockAnyOf: ['rez_mafia_espresso', 'rez_ind_msg', 'rez_mil_nachtwache'],
        clearPrereq: true,
      },
      {
        id: 'rez_guru_pilz_elixier',
        q: 0,
        r: -5,
        unlockAnyOf: ['rez_guru_mondkraeuter', 'rez_bio_myzel_bruehe', 'rez_raum_algen'],
        clearPrereq: true,
      },
    ],
    fixedCoords: {
      // Anchor neighbors kept crisp and spaced like Rebel Inc.
      rez_karotten: { q: -4, r: -1 },
      rez_kraeuter: { q: -5, r: -1 },
      rez_kartoffeln: { q: -5, r: 1 },
      rez_knoblauch: { q: -6, r: 1 },
      rez_nudeln: { q: -6, r: 3 },
      rez_gulasch: { q: -8, r: 4 },
      rez_borscht: { q: -7, r: 4 },
      rez_salz_pfeffer: { q: 5, r: 1 },
      rez_kokos_curry: { q: 5, r: 0 },
      rez_ramen_tare: { q: 4, r: 0 },
      rez_gazpacho: { q: 3, r: 1 },
      rez_kuerbis: { q: 0, r: -4 },
      rez_ingwer: { q: 1, r: -5 },
      rez_truffel_basis: { q: 0, r: -3 },
      rez_zwiebeln: { q: -3, r: 0 },
      rez_mafia_zucker_sirup: { q: -11, r: 0 },
      rez_mafia_schwarz_pfeffer: { q: -12, r: 1 },
      rez_raum_tuben_paste: { q: 11, r: -3 },
      rez_raum_gel_bruehe: { q: 11, r: -2 },
    },
    domainBias: {
      gastro: [0, 0],
      industrie: [1.5, 0.8],
      militaer: [-0.9, 1.4],
      mafia: [-1.8, 0.2],
      biologie: [-1.1, -1.2],
      guru: [0.2, -1.5],
      raumfahrt: [1.8, -0.8],
    },
  },
  {
    tab: 'infrastruktur',
    file: 'src/data/infrastruktur_tree.json',
    anchors: [
      { id: 'inf_stand', q: -7, r: 0, islandId: 'B1' },
      { id: 'inf_bistro', q: 0, r: 0, islandId: 'B2' },
      { id: 'inf_kuehl_lkw', q: 5, r: 3, islandId: 'B3' },
      { id: 'inf_bio_kompost', q: -5, r: -4, islandId: 'B4a' },
      {
        id: 'inf_hinterhof_lager',
        q: -12,
        r: 2,
        islandId: 'B4b',
        hidden: true,
        revealCondition: { minFacilities: 2 },
      },
      {
        id: 'inf_raum_zulieferer',
        q: 13,
        r: -4,
        islandId: 'H3',
        hidden: true,
        revealCondition: { nodes: ['inf_vakuum_pack', 'spc_raum_agentur'] },
      },
    ],
    convergences: [
      {
        id: 'inf_bio_maulwurf',
        q: -6,
        r: 5,
        unlockAnyOf: ['inf_bio_ratten_kanal', 'inf_mafia_keller_tunnel', 'inf_mil_bunker'],
        clearPrereq: true,
      },
      {
        id: 'inf_mafia_tunnel_imperium',
        q: -5,
        r: 5,
        unlockAnyOf: ['inf_mafia_kasino_kette', 'inf_mafia_nacht_flug', 'inf_bio_maulwurf'],
        clearPrereq: true,
      },
      {
        id: 'inf_ind_auto_franchise',
        q: 4,
        r: -1,
        unlockAnyOf: ['inf_ind_grosskueche', 'inf_ind_container_modul', 'inf_mafia_schatten_zellen', 'inf_guru_mission_netz'],
        clearPrereq: true,
      },
      {
        id: 'inf_ind_flugzeug',
        q: 7,
        r: 0,
        unlockAnyOf: ['inf_ind_auto_franchise', 'inf_mil_luftabwurf', 'inf_raum_wetterballon'],
        clearPrereq: true,
      },
    ],
    fixedCoords: {
      inf_dreirad: { q: -6, r: 0 },
      inf_foodtruck: { q: -6, r: 1 },
      inf_drivethru: { q: -7, r: 1 },
      inf_diner: { q: 1, r: 0 },
      inf_flagship: { q: 0, r: -1 },
      inf_mega_kuppel: { q: 1, r: -1 },
      inf_tee_bar: { q: -1, r: -1 },
      inf_garten_terrasse: { q: -1, r: 0 },
      inf_zentralkueche: { q: 2, r: 0 },
      inf_franchise_handbuch: { q: 3, r: -1 },
      inf_thermos_container: { q: 5, r: 2 },
      inf_kalt_theke: { q: 6, r: 3 },
      inf_vakuum_pack: { q: 6, r: 2 },
      inf_bio_dach_garten: { q: -4, r: -4 },
      inf_bio_brieftauben: { q: -5, r: -3 },
      inf_bio_kompost_farm: { q: -6, r: -4 },
      inf_keller_lager: { q: -11, r: 2 },
      inf_mafia_hinterzimmer: { q: -11, r: 3 },
      inf_raum_drohnen_port: { q: 12, r: -3 },
      inf_raum_startplatz: { q: 12, r: -4 },
      inf_mil_feldkueche: { q: -5, r: 2 },
    },
    domainBias: {
      gastro: [0, 0],
      industrie: [1.5, 0.4],
      militaer: [-0.8, 1.5],
      mafia: [-1.8, 0.4],
      biologie: [-1.0, -1.2],
      guru: [0.2, -1.4],
      raumfahrt: [1.8, -0.9],
    },
  },
  {
    tab: 'specials',
    file: 'src/data/specials_tree.json',
    anchors: [
      { id: 'spc_start_flyer', q: -5, r: -1, islandId: 'C1' },
      { id: 'spc_hygiene_kurs', q: -2, r: 4, islandId: 'C2' },
      { id: 'spc_lieferapps', q: 5, r: 1, islandId: 'C3' },
      { id: 'spc_uni_kooperation', q: -1, r: -5, islandId: 'C4a' },
      {
        id: 'spc_tech_messe',
        q: 7,
        r: -5,
        islandId: 'C4b',
        hidden: true,
        revealCondition: { minTotalRevenue: 5000, nodes: ['inf_vakuum_pack'] },
      },
      {
        id: 'spc_lifestyle_mag',
        q: -10,
        r: -4,
        islandId: 'C5',
        hidden: true,
        revealCondition: { nodes: ['rez_ingwer', 'rez_kraeuter', 'inf_tee_bar'] },
      },
    ],
    convergences: [
      {
        id: 'spc_ind_medien_monopol',
        q: 3,
        r: -1,
        unlockAnyOf: [
          'spc_ind_suopdeutsche',
          'spc_guru_botschaft',
          'spc_raum_astronauten_pr',
          'spc_bio_duft_marketing',
        ],
        clearPrereq: true,
      },
      // Spatial convergence of the 4 legal shields in South-Center (q=0..3, r=5..6)
      {
        id: 'spc_mil_staatsgeheimnis',
        q: 0,
        r: 5,
        unlockAnyOf: ['spc_mil_wehrdienst', 'spc_mil_geheimhaltung'],
        clearPrereq: true,
      },
      {
        id: 'spc_mafia_streik',
        q: -1,
        r: 5,
        unlockAnyOf: ['spc_mafia_zoll_blind', 'spc_mafia_pruefer_kauf'],
        clearPrereq: true,
      },
      {
        id: 'spc_guru_religion',
        q: 1,
        r: 6,
        unlockAnyOf: ['spc_guru_gemeinschaft', 'spc_guru_spenden'],
        clearPrereq: true,
      },
      {
        id: 'spc_raum_auslagerung',
        q: 2,
        r: 5,
        unlockAnyOf: ['spc_raum_privatprogramm', 'spc_raum_weltraumrecht'],
        clearPrereq: true,
      },
    ],
    fixedCoords: {
      spc_stempelkarte: { q: -4, r: -1 },
      spc_lokal_pr: { q: -6, r: -1 },
      spc_foodblogger: { q: -5, r: -2 },
      spc_social_media: { q: -4, r: -2 },
      spc_chrisnet_vip: { q: -3, r: -2 },
      spc_krisen_pr: { q: -3, r: 4 },
      spc_kantine_deal: { q: -2, r: 5 },
      spc_steuer_berater: { q: -1, r: 4 },
      spc_nacht_kontakte: { q: -3, r: 3 },
      spc_kunden_app: { q: 4, r: 1 },
      spc_patente: { q: 6, r: 1 },
      spc_fastfood_vergleich: { q: 5, r: 2 },
      spc_bio_laborratten: { q: -2, r: -5 },
      spc_bio_insekt_pr: { q: 0, r: -5 },
      spc_raum_agentur: { q: 7, r: -4 },
      spc_raum_tech_fond: { q: 6, r: -4 },
      spc_guru_influencer: { q: -9, r: -4 },
      spc_guru_start: { q: -10, r: -3 },
    },
    domainBias: {
      gastro: [0, 0],
      industrie: [1.5, 0.3],
      militaer: [-0.8, 1.5],
      mafia: [-1.8, 0.8],
      biologie: [-0.4, -1.5],
      guru: [-1.6, -1.2],
      raumfahrt: [1.8, -1.0],
    },
  },
];

function migrateTree(plan: TabPlan): TreeData {
  const filePath = path.resolve(process.cwd(), plan.file);
  const tree = JSON.parse(fs.readFileSync(filePath, 'utf8')) as TreeData;
  const nodeMap = new Map<string, SkillNodeData>();
  for (const n of tree.nodes) {
    // Clean any old v3 migration fields first so script is idempotent
    delete n.unlockAnyOf;
    delete n.revealCondition;
    delete n.hiddenIslandId;
    nodeMap.set(n.id, n);
  }

  const anchorMap = new Map(plan.anchors.map((a) => [a.id, a]));
  const convMap = new Map(plan.convergences.map((c) => [c.id, c]));
  const used = new Set<string>();
  const placed = new Set<string>();

  // 1. Place anchors
  for (const anchor of plan.anchors) {
    const node = nodeMap.get(anchor.id);
    if (!node) throw new Error(`Missing anchor ${anchor.id} in ${plan.tab}`);
    node.prereq = [];
    node.q = anchor.q;
    node.r = anchor.r;
    node.hiddenIslandId = anchor.islandId;
    if (anchor.hidden && anchor.revealCondition) {
      node.revealCondition = anchor.revealCondition;
      node.secret = true;
    } else {
      node.secret = false;
    }
    used.add(keyOf(node.q, node.r));
    placed.add(node.id);
  }

  // 2. Place convergence nodes
  for (const conv of plan.convergences) {
    const node = nodeMap.get(conv.id);
    if (!node) throw new Error(`Missing convergence ${conv.id} in ${plan.tab}`);
    node.q = conv.q;
    node.r = conv.r;
    node.unlockAnyOf = conv.unlockAnyOf.filter((id) => nodeMap.has(id));
    if (conv.clearPrereq) {
      node.prereq = [];
    }
    used.add(keyOf(node.q, node.r));
    placed.add(node.id);
  }

  // 3. Place fixed neighbor coordinates (keep prereq valid & intact)
  for (const [id, coord] of Object.entries(plan.fixedCoords)) {
    const node = nodeMap.get(id);
    if (!node || placed.has(id)) continue;
    const pos = findNearestFreeCoord(coord.q, coord.r, 0, 0, used);
    node.q = pos.q;
    node.r = pos.r;
    used.add(keyOf(pos.q, pos.r));
    placed.add(id);
  }

  // Ensure hidden anchor children don't accidentally depend on non-island anchors via stale links
  // (Keep original prereqs intact except where replaced by anchors/convergences)

  // 4. Layout remaining nodes in BFS waves outward from their parent(s)
  let remaining = tree.nodes.filter((n) => !placed.has(n.id));
  let guard = 0;
  while (remaining.length > 0 && guard < 30) {
    guard++;
    const nextRemaining: SkillNodeData[] = [];
    let placedThisPass = false;

    for (const node of remaining) {
      const depIds = [...node.prereq, ...(node.unlockAnyOf ?? [])];
      const placedDeps = depIds.filter((id) => placed.has(id)).map((id) => nodeMap.get(id)!);
      if (placedDeps.length === 0 && guard < 20) {
        nextRemaining.push(node);
        continue;
      }

      // Compute centroid of placed parents
      let avgQ = 0;
      let avgR = 0;
      if (placedDeps.length > 0) {
        for (const p of placedDeps) {
          avgQ += p.q;
          avgR += p.r;
        }
        avgQ /= placedDeps.length;
        avgR /= placedDeps.length;
      }

      const [bx, by] = plan.domainBias[node.domain] ?? [0, 0];
      // Push outward gently along domain bias vector
      const targetQ = avgQ + bx * 0.9;
      const targetR = avgR + by * 0.7;
      const pos = findNearestFreeCoord(targetQ, targetR, bx, by, used, -14, 14, -6, 6);
      node.q = pos.q;
      node.r = pos.r;
      used.add(keyOf(pos.q, pos.r));
      placed.add(node.id);
      placedThisPass = true;
    }

    remaining = nextRemaining;
    if (!placedThisPass && remaining.length > 0) {
      // Fallback: place next node at bias anchor
      const node = remaining.shift()!;
      const [bx, by] = plan.domainBias[node.domain] ?? [0, 0];
      const pos = findNearestFreeCoord(bx * 4, by * 2, bx, by, used, -14, 14, -6, 6);
      node.q = pos.q;
      node.r = pos.r;
      used.add(keyOf(pos.q, pos.r));
      placed.add(node.id);
    }
  }

  // Verify no hidden island leaks from open anchor prereq (clean up cross-links on hidden anchors)
  for (const anchor of plan.anchors) {
    if (anchor.hidden) {
      const node = nodeMap.get(anchor.id)!;
      node.prereq = [];
    }
  }

  // Verify reachability inside tab using prereq + unlockAnyOf
  const reachable = new Set<string>(plan.anchors.map((a) => a.id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of tree.nodes) {
      if (reachable.has(node.id)) continue;
      const prereqOk = node.prereq.every((id) => reachable.has(id));
      const anyOk =
        !node.unlockAnyOf || node.unlockAnyOf.length === 0
          ? true
          : node.unlockAnyOf.some((id) => reachable.has(id));
      if (prereqOk && anyOk) {
        reachable.add(node.id);
        changed = true;
      }
    }
  }

  const unreachable = tree.nodes.filter((n) => !reachable.has(n.id)).map((n) => n.id);
  if (unreachable.length > 0) {
    throw new Error(`Unreachable nodes in ${plan.tab}: ${unreachable.join(', ')}`);
  }

  // Verify 0 collisions
  const checkSet = new Set<string>();
  for (const n of tree.nodes) {
    const k = keyOf(n.q, n.r);
    if (checkSet.has(k)) throw new Error(`Collision in ${plan.tab} at (${n.q}, ${n.r})`);
    checkSet.add(k);
  }

  // Verify bounds
  const qs = tree.nodes.map((n) => n.q);
  const rs = tree.nodes.map((n) => n.r);
  console.log(
    `[OK] ${plan.tab}: ${tree.nodes.length} nodes, ${plan.anchors.length} anchors (${plan.anchors.filter((a) => a.hidden).length} hidden), ${plan.convergences.length} convergences, q∈[${Math.min(...qs)},${Math.max(...qs)}], r∈[${Math.min(...rs)},${Math.max(...rs)}], 0 collisions, 100% reachable`
  );

  // Format neatly
  const formatted = JSON.stringify(tree, null, 2) + '\n';
  fs.writeFileSync(filePath, formatted, 'utf8');
  return tree;
}

function main() {
  console.log('Migrating Suppe Inc. trees to v3.0 Multi-Origin Landscape...\n');
  const migrated = TAB_PLANS.map(migrateTree);
  const total = migrated.reduce((sum, t) => sum + t.nodes.length, 0);
  console.log(`\nDone! ${total} total nodes migrated cleanly.`);
}

main();
