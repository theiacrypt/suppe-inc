import fs from 'node:fs';
import path from 'node:path';
import type {
  DomainId,
  PathTreeFileData,
  PathUnlockCondition,
  SkillNodeData,
  TabId,
  TreeData,
  UpgradePathDef,
} from '../src/types/game';

const DATA_DIR = path.resolve('src/data');

const HEX_DIRS: Array<[number, number]> = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

function hexDist(q1: number, r1: number, q2: number, r2: number): number {
  const dq = q1 - q2;
  const dr = r1 - r2;
  return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
}

function axialToXY(q: number, r: number): [number, number] {
  return [q + r * 0.5, (r * Math.sqrt(3)) / 2];
}

function orient2d(a: [number, number], b: [number, number], c: [number, number]): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function segmentsCross(
  a: [number, number],
  b: [number, number],
  c: [number, number],
  d: [number, number]
): boolean {
  const o1 = orient2d(a, b, c);
  const o2 = orient2d(a, b, d);
  const o3 = orient2d(c, d, a);
  const o4 = orient2d(c, d, b);
  return (
    ((o1 > 1e-6 && o2 < -1e-6) || (o1 < -1e-6 && o2 > 1e-6)) &&
    ((o3 > 1e-6 && o4 < -1e-6) || (o3 < -1e-6 && o4 > 1e-6))
  );
}

function pointOnSegmentInterior(
  p: [number, number],
  a: [number, number],
  b: [number, number]
): boolean {
  const cross = Math.abs(orient2d(a, b, p));
  if (cross > 1e-5) return false;
  const dot = (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]);
  const lenSq = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  return dot > 1e-5 && dot < lenSq - 1e-5;
}

interface RawNodeWithTab {
  node: SkillNodeData;
  tab: TabId;
}

interface PathBlueprint {
  id: string;
  color: string;
  border: string;
  bg: string;
  text: string;
  icon: string;
  starter?: boolean;
  legacyDomain?: DomainId;
  nearPathId?: string;
  anchorNodeId: string;
  unlockRule?: PathUnlockCondition;
  revealCopy?: { title: string; body: string };
  /** Preferred angle in degrees on the outer ring (for non-starters) */
  angleDeg?: number;
}

const PATH_BLUEPRINTS: PathBlueprint[] = [
  // ---- 4 STARTER PATHS (balanced quadrants around origin) ----
  {
    id: 'path_ingredients',
    color: '#f59e0b',
    border: '#fbbf24',
    bg: 'rgba(245, 158, 11, 0.16)',
    text: '#fde68a',
    icon: 'soup',
    starter: true,
    legacyDomain: 'gastro',
    anchorNodeId: 'rez_gemuesebruehe',
  },
  {
    id: 'path_facilities',
    color: '#14b8a6',
    border: '#2dd4bf',
    bg: 'rgba(20, 184, 166, 0.16)',
    text: '#99f6e4',
    icon: 'store',
    starter: true,
    legacyDomain: 'gastro',
    anchorNodeId: 'inf_stand',
  },
  {
    id: 'path_logistics',
    color: '#38bdf8',
    border: '#7dd3fc',
    bg: 'rgba(56, 189, 248, 0.16)',
    text: '#bae6fd',
    icon: 'truck',
    starter: true,
    legacyDomain: 'gastro',
    anchorNodeId: 'inf_thermos_container',
  },
  {
    id: 'path_marketing',
    color: '#c084fc',
    border: '#d8b4fe',
    bg: 'rgba(192, 132, 252, 0.16)',
    text: '#e9d5ff',
    icon: 'megaphone',
    starter: true,
    legacyDomain: 'gastro',
    anchorNodeId: 'spc_start_flyer',
  },

  // ---- 14 UNLOCKABLE PATHS (outer ring, diegetic copy with ZERO meta path names) ----
  {
    id: 'path_chemistry',
    color: '#94a3b8',
    border: '#cbd5e1',
    bg: 'rgba(148, 163, 184, 0.18)',
    text: '#e2e8f0',
    icon: 'flask',
    legacyDomain: 'industrie',
    nearPathId: 'path_ingredients',
    anchorNodeId: 'rez_ind_hefeextrakt',
    angleDeg: -150,
    unlockRule: {
      anyNodes: ['rez_salz_pfeffer', 'rez_nudeln', 'inf_vakuum_pack'],
    },
    revealCopy: {
      title: 'Ein weißer Kittel im Küchenflügel',
      body: 'Zwischen Salzstreuer und Messbecher tauchen plötzlich Reagenzgläser, Tabellen für Geschmacksverstärker und ein verdächtig dickes Datenblatt für Sorbinsäure auf. Ab sofort lässt sich die Brühe auch mit industrieller Präzision verlängern.',
    },
  },
  {
    id: 'path_pyro',
    color: '#f97316',
    border: '#fb923c',
    bg: 'rgba(249, 115, 22, 0.18)',
    text: '#fdba74',
    icon: 'flame',
    legacyDomain: 'pyro',
    nearPathId: 'path_ingredients',
    anchorNodeId: 'rez_pyro_flambier',
    angleDeg: -124,
    unlockRule: {
      anyOf: [
        { anyFlags: ['flag_pyro_research'] },
        { eventGate: 'evt_tipping_pyro' },
      ],
    },
    revealCopy: {
      title: 'Der Topf brennt lichterloh',
      body: 'Dein schärfster Sud hat im Testlabor soeben einen völlig respektablen Flammpunkt erreicht. Die Feuerwehr rät zum Verdünnen – deine Produktentwicklung blättert bereits nervös nach Thermoskanistern mit Druckventil.',
    },
  },
  {
    id: 'path_mining_boom',
    color: '#eab308',
    border: '#facc15',
    bg: 'rgba(234, 179, 8, 0.18)',
    text: '#fef08a',
    icon: 'zap',
    legacyDomain: 'explosiv',
    nearPathId: 'path_chemistry',
    anchorNodeId: 'rez_exp_ueberdruck',
    angleDeg: -96,
    unlockRule: {
      anyOf: [
        { anyFlags: ['flag_explosiv_mining'] },
        { eventGate: 'evt_tipping_explosiv' },
      ],
    },
    revealCopy: {
      title: 'Ein Loch im Fundament von Halle 4',
      body: 'Mehrere übermütige Konservendosen haben sich selbstständig gemacht und dabei erstaunlich sauber ein Stück Kalkstein freigelegt. Ein Sprengmeister aus der Nachbarschaft fragt höflich, ob er die Rezeptur auch im Großgebinde bestellen kann.',
    },
  },
  {
    id: 'path_military',
    color: '#84cc16',
    border: '#a3e635',
    bg: 'rgba(132, 204, 22, 0.18)',
    text: '#d9f99d',
    icon: 'shield',
    legacyDomain: 'militaer',
    nearPathId: 'path_facilities',
    anchorNodeId: 'spc_mil_ausschreibung',
    angleDeg: -68,
    unlockRule: {
      anyOf: [
        { anyFlags: ['flag_military_contract'] },
        { eventGate: 'evt_militaer_anfrage' },
      ],
    },
    revealCopy: {
      title: 'Stempel in Olivgrün',
      body: 'Ein Oberst in tadelloser Uniform hat zwei Becher mit dem geeichten Thermometer getestet und zufrieden genickt. Plötzlich liegen Ausschreibungsunterlagen für Übungsplätze, Feldkessel und stoßfeste Notreserven auf deinem Tisch.',
    },
  },
  {
    id: 'path_space',
    color: '#06b6d4',
    border: '#22d3ee',
    bg: 'rgba(6, 182, 212, 0.18)',
    text: '#67e8f9',
    icon: 'rocket',
    legacyDomain: 'raumfahrt',
    nearPathId: 'path_logistics',
    anchorNodeId: 'rez_raum_gefrier',
    angleDeg: -38,
    unlockRule: {
      anyOf: [
        { anyFlags: ['flag_space_partner'] },
        { eventGate: 'evt_raumfahrt_interesse' },
      ],
    },
    revealCopy: {
      title: 'Post mit Blick nach ganz oben',
      body: 'Eine Raumfahrtagentur gratuliert per Einschreiben: Deine Brühe schwappt selbst bei 4 g Querbeschleunigung keinen Millimeter. Auf dem beigefügten Skizzenblock prangt bereits ein Vakuum-Beutel mit deiner Handschrift.',
    },
  },
  {
    id: 'path_deepsea',
    color: '#0284c7',
    border: '#38bdf8',
    bg: 'rgba(2, 132, 199, 0.18)',
    text: '#7dd3fc',
    icon: 'anchor',
    legacyDomain: 'tiefsee',
    nearPathId: 'path_logistics',
    anchorNodeId: 'rez_tief_plankton_sud',
    angleDeg: -10,
    unlockRule: {
      anyOf: [
        { anyFlags: ['flag_deepsea_pirates'] },
        {
          allOf: [
            { hasCoastalFacility: true },
            { anyNodes: ['inf_ind_kuehlhafen', 'inf_ind_frachtschiff'] },
          ],
        },
      ],
    },
    revealCopy: {
      title: 'Salzwasser an der Laderampe',
      body: 'Ein Kapitän mit nassem Ölzeug und auffällig leerem Frachtbuch klopft nach Ladenschluss an. Er spricht von sturmfesten Kutter-Kesselöfen, unkartierten Buchten und einem Zollbeamten, der nachts sehr schlecht sieht.',
    },
  },
  {
    id: 'path_corporate',
    color: '#64748b',
    border: '#94a3b8',
    bg: 'rgba(100, 116, 139, 0.22)',
    text: '#cbd5e1',
    icon: 'building',
    legacyDomain: 'industrie',
    nearPathId: 'path_marketing',
    anchorNodeId: 'spc_ind_lobby',
    angleDeg: 18,
    unlockRule: {
      anyOf: [
        { minFacilities: 3 },
        { anyNodes: ['spc_marken_logo', 'inf_franchise_handbuch'] },
      ],
    },
    revealCopy: {
      title: 'Vom Kochtopf in die Chefetage',
      body: 'Zum ersten Mal sind mehr Tabellen als Löffel im Büro. Lobbyisten, Franchise-Berater und auffällig gut gekleidete Anwälte drängen sich an deinen Ausgabeschalter – und bringen eigene Ideen für echte Großkonzern-Dimensionen mit.',
    },
  },
  {
    id: 'path_techbro',
    color: '#6366f1',
    border: '#818cf8',
    bg: 'rgba(99, 102, 241, 0.18)',
    text: '#a5b4fc',
    icon: 'cpu',
    legacyDomain: 'tech',
    nearPathId: 'path_marketing',
    anchorNodeId: 'rez_tech_soylent_basis',
    angleDeg: 46,
    unlockRule: {
      anyOf: [
        { anyFlags: ['flag_techbro_pitch'] },
        { allNodes: ['spc_kunden_app', 'spc_tech_messe'] },
      ],
    },
    revealCopy: {
      title: 'Ein Pitchdeck voller Dampf',
      body: 'Drei junge Investoren im Hoodie haben deine Kelle als „disruptive Flüssig-Plattform“ bezeichnet und fragen nach der Roadmap für das nächste Quartal. In deinem Notizbuch stehen plötzlich Worte wie Cloud-Küche und Token-Trüffel.',
    },
  },
  {
    id: 'path_showbiz',
    color: '#ec4899',
    border: '#f472b6',
    bg: 'rgba(236, 72, 153, 0.18)',
    text: '#f9a8d4',
    icon: 'clapperboard',
    legacyDomain: 'medien',
    nearPathId: 'path_marketing',
    anchorNodeId: 'spc_med_casting_show',
    angleDeg: 74,
    unlockRule: {
      anyOf: [
        { anyFlags: ['flag_showbiz_deal'] },
        { allNodes: ['spc_social_media', 'spc_foodblogger', 'spc_chrisnet_vip'] },
      ],
    },
    revealCopy: {
      title: 'Plötzlich im Abendprogramm',
      body: 'Ein TV-Produzent mit verspiegelter Sonnenbrille will deine Küche sofort als Showbühne vermieten. Noch bevor du den Vertrag liest, stehen Scheinwerfer vor der Theke und jemand schlägt einen eigenen Sammler-Becher vor.',
    },
  },
  {
    id: 'path_wellness_cult',
    color: '#a855f7',
    border: '#c084fc',
    bg: 'rgba(168, 85, 247, 0.18)',
    text: '#d8b4fe',
    icon: 'sun',
    legacyDomain: 'guru',
    nearPathId: 'path_marketing',
    anchorNodeId: 'spc_guru_start',
    angleDeg: 102,
    unlockRule: {
      anyOf: [
        { anyFlags: ['flag_cult_born'] },
        { eventGate: 'evt_guru_resonanz' },
      ],
    },
    revealCopy: {
      title: 'Kerzenlicht vor der Ausgabe',
      body: 'Die Schlange vor deinem Laden schweigt neuerdings mit geschlossenen Augen. Ein barfüßiger Podcaster hat deine Brühe zur „warmen Mitte des Universums“ erklärt – und fragt, ob man auch Abos für Vollmond-Schalen abschließen kann.',
    },
  },
  {
    id: 'path_underworld',
    color: '#dc2626',
    border: '#f87171',
    bg: 'rgba(220, 38, 38, 0.18)',
    text: '#fca5a5',
    icon: 'skull',
    legacyDomain: 'mafia',
    nearPathId: 'path_marketing',
    anchorNodeId: 'spc_mafia_kontakt',
    angleDeg: 130,
    unlockRule: {
      anyOf: [
        { anyFlags: ['flag_underworld_deal'] },
        { eventGate: 'evt_unterwelt_angebot' },
      ],
    },
    revealCopy: {
      title: 'Eine Serviette mit Hafen-Codes',
      body: 'Nach Geschäftsschluss liegt ein sorgfältig gefalteter Zettel unter deiner Salatschüssel. Darauf stehen drei diskrete Nachtrouten, ein Waschsalon mit überraschend hohem Stromverbrauch und der freundliche Rat, nicht alle Rechnungen im Hellen zu schreiben.',
    },
  },
  {
    id: 'path_stimulants',
    color: '#e11d48',
    border: '#fb7185',
    bg: 'rgba(225, 29, 72, 0.18)',
    text: '#fda4af',
    icon: 'coffee',
    legacyDomain: 'mafia',
    nearPathId: 'path_ingredients',
    anchorNodeId: 'rez_mafia_espresso',
    angleDeg: 156,
    unlockRule: {
      anyOf: [
        { anyFlags: ['flag_espresso_fluke', 'flag_underworld_deal'] },
        { allNodes: ['rez_ind_roestaroma', 'spc_nacht_kontakte'] },
      ],
    },
    revealCopy: {
      title: 'Kein Auge mehr zu seit Dienstag',
      body: 'Ein übernächtigter Mitarbeiter hat versehentlich doppelten Espresso in den großen Fond gekippt. Die Testgruppe bestellte sofort drei Nachschläge, sortierte dann freiwillig das gesamte Gewürzregal alphabetisch und wollte wissen, wann es wieder so etwas gibt.',
    },
  },
  {
    id: 'path_rats',
    color: '#10b981',
    border: '#34d399',
    bg: 'rgba(16, 185, 129, 0.18)',
    text: '#6ee7b7',
    icon: 'rat',
    legacyDomain: 'biologie',
    nearPathId: 'path_facilities',
    anchorNodeId: 'spc_bio_laborratten',
    angleDeg: 180,
    unlockRule: {
      anyOf: [
        { anyFlags: ['flag_hired_rats'] },
        { allNodes: ['inf_hinterhof_lager', 'spc_nacht_kontakte'] },
      ],
    },
    revealCopy: {
      title: 'Leises Schnippeln nach Mitternacht',
      body: 'Am Morgen sind alle Schalotten auf den Millimeter genau gewürfelt, obwohl niemand Schicht hatte. Im Regal lehnt eine verdächtig kleine weiße Mütze – und die Suppe schmeckt besser als jemals zuvor.',
    },
  },
  {
    id: 'path_swarm',
    color: '#059669',
    border: '#6ee7b7',
    bg: 'rgba(5, 150, 105, 0.18)',
    text: '#a7f3d0',
    icon: 'bug',
    legacyDomain: 'biologie',
    nearPathId: 'path_logistics',
    anchorNodeId: 'inf_bio_kompost_farm',
    angleDeg: -176,
    unlockRule: {
      anyOf: [
        { anyFlags: ['flag_swarm_study'] },
        { allNodes: ['inf_bio_kompost', 'inf_keller_lager'] },
      ],
    },
    revealCopy: {
      title: 'Perfekte Straßen im Hinterhof',
      body: 'Ein Biologe staunt über verblüffend geradlinige Laufwege zwischen deinem Kompost, dem Kühlkeller und dem Seitentor. Offenbar interessiert sich nicht nur die Kundschaft für die Logistik deiner Brühe.',
    },
  },
];

// Explicit assignments for split domains (gastro infra, industrie infra, biologie, mafia)
const FACILITY_IDS = new Set([
  'inf_stand',
  'inf_dreirad',
  'inf_foodtruck',
  'inf_diner',
  'inf_bistro',
  'inf_drivethru',
  'inf_flagship',
  'inf_mega_kuppel',
  'inf_garten_terrasse',
  'inf_kalt_theke',
  'inf_tee_bar',
  'inf_franchise_handbuch',
]);

const LOGISTICS_IDS = new Set([
  'inf_thermos_container',
  'inf_vakuum_pack',
  'inf_keller_lager',
  'inf_hinterhof_lager',
  'inf_zentralkueche',
  'inf_kuehl_lkw',
  'inf_bio_kompost',
  'inf_ind_grosskueche',
  'inf_ind_kuehlhafen',
  'inf_ind_tankzuege',
  'inf_ind_frachtschiff',
  'inf_ind_flugzeug',
  'inf_ind_pipeline',
  'inf_ind_tiefkuehl_depot',
  'inf_ind_globale_roehre',
  'inf_ind_trinkwasser',
]);

const CORPORATE_INFRA_IDS = new Set([
  'inf_ind_container_modul',
  'inf_ind_auto_franchise',
  'inf_ind_ki_radar',
  'inf_ind_roboter_kelle',
  'inf_ind_selbstbau_fabrik',
]);

const RAT_NODE_IDS = new Set([
  'rez_bio_ratten_abschmeck',
  'rez_bio_ratatouille_krone',
  'rez_bio_truffel_fond',
  'rez_bio_gedaechtnis',
  'inf_bio_ratten_kanal',
  'inf_bio_ratten_metropole',
  'spc_bio_laborratten',
  'spc_bio_kochmuetzen',
  'spc_bio_ratten_koeche',
  'spc_bio_artenschutz',
  'spc_bio_tier_gewerkschaft',
  'spc_bio_kritiker_vip',
  'spc_bio_gourmet_orden',
  'spc_bio_nobel_gourmet',
]);

function assignPathId(entry: RawNodeWithTab): string {
  const { node, tab } = entry;
  const id = node.id;

  // Explicit split rules
  if (FACILITY_IDS.has(id)) return 'path_facilities';
  if (LOGISTICS_IDS.has(id)) return 'path_logistics';
  if (CORPORATE_INFRA_IDS.has(id)) return 'path_corporate';

  if (node.domain === 'gastro') {
    if (tab === 'rezept') return 'path_ingredients';
    if (tab === 'specials') return 'path_marketing';
    return 'path_logistics';
  }
  if (node.domain === 'industrie') {
    if (tab === 'rezept') return 'path_chemistry';
    return 'path_corporate';
  }
  if (node.domain === 'biologie') {
    if (RAT_NODE_IDS.has(id)) return 'path_rats';
    return 'path_swarm';
  }
  if (node.domain === 'mafia') {
    if (tab === 'rezept') return 'path_stimulants';
    return 'path_underworld';
  }
  if (node.domain === 'guru') return 'path_wellness_cult';
  if (node.domain === 'militaer') return 'path_military';
  if (node.domain === 'pyro') return 'path_pyro';
  if (node.domain === 'explosiv') return 'path_mining_boom';
  if (node.domain === 'raumfahrt') return 'path_space';
  if (node.domain === 'tiefsee') return 'path_deepsea';
  if (node.domain === 'tech') return 'path_techbro';
  if (node.domain === 'medien') return 'path_showbiz';

  throw new Error(`Unassigned node: ${id} (domain=${node.domain}, tab=${tab})`);
}

/**
 * Ensures every node inside a path forms a single clean rooted tree anchored at `anchorNodeId`,
 * preserving existing intra-path prereqs whenever valid and cleanly reattaching orphans / bridges.
 */
function buildCleanIntraPathTree(
  rawNodes: SkillNodeData[],
  anchorNodeId: string,
  pathId: string
): SkillNodeData[] {
  const idSet = new Set(rawNodes.map((n) => n.id));
  const sorted = [...rawNodes].sort((a, b) => {
    if (a.id === anchorNodeId) return -1;
    if (b.id === anchorNodeId) return 1;
    if (a.ring !== b.ring) return a.ring - b.ring;
    return a.id.localeCompare(b.id);
  });

  // Clean node copies (strip legacy cross-tab, revealCondition, hiddenIslandId, eventGate, unlockAnyOf)
  const nodes: SkillNodeData[] = sorted.map((n) => {
    const clean: SkillNodeData = {
      ...n,
      pathId,
      prereq: n.id === anchorNodeId ? [] : n.prereq.filter((p) => idSet.has(p) && p !== n.id),
      tileKind: n.id === anchorNodeId ? 'core' : n.tileKind === 'bridge' ? 'standard' : n.tileKind ?? 'standard',
    };
    delete clean.crossTabPrereq;
    delete clean.unlockAnyOf;
    delete clean.revealCondition;
    delete clean.hiddenIslandId;
    delete clean.eventGate;
    return clean;
  });

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const reachable = new Set<string>([anchorNodeId]);

  // First pass: keep valid intra-path prereqs that reach from anchor
  let changed = true;
  while (changed) {
    changed = false;
    for (const n of nodes) {
      if (reachable.has(n.id)) continue;
      if (n.prereq.length > 0 && n.prereq.every((p) => reachable.has(p))) {
        reachable.add(n.id);
        changed = true;
      }
    }
  }

  // Keep a single primary parent per node to ensure clean, readable planar trees
  for (const n of nodes) {
    if (n.id === anchorNodeId) {
      n.prereq = [];
    } else if (n.prereq.length > 1) {
      const valid = n.prereq.filter((p) => reachable.has(p));
      n.prereq = valid.length > 0 ? [valid[0]] : [n.prereq[0]];
    }
  }

  // Re-attach any unreachable/orphan nodes (including former cross-tab/bridge roots)
  // onto a sensible node inside the SAME path with low child count and close ring!
  const childCounts = new Map<string, number>();
  for (const n of nodes) {
    if (reachable.has(n.id)) {
      for (const p of n.prereq) {
        childCounts.set(p, (childCounts.get(p) ?? 0) + 1);
      }
    }
  }

  // Order remaining nodes by ring then id so parents come before children
  const unreachable = nodes.filter((n) => !reachable.has(n.id));
  for (const n of unreachable) {
    // Prefer an already-reachable original prereq if any
    const origReachable = n.prereq.filter((p) => reachable.has(p));
    let parentId: string;
    if (origReachable.length > 0) {
      parentId = origReachable[0];
    } else {
      // Pick best reachable parent: prefer same ring-1 / ring, lowest child count, anchor as tiebreaker
      const candidates = Array.from(reachable)
        .map((rid) => byId.get(rid)!)
        .filter(Boolean)
        .sort((a, b) => {
          const degA = childCounts.get(a.id) ?? 0;
          const degB = childCounts.get(b.id) ?? 0;
          // Prefer nodes with <= 2 children (max 4 to keep hex layout crisp)
          const capA = degA >= 3 ? 1 : 0;
          const capB = degB >= 3 ? 1 : 0;
          if (capA !== capB) return capA - capB;
          const ringDiffA = Math.abs(a.ring - Math.max(0, n.ring - 1));
          const ringDiffB = Math.abs(b.ring - Math.max(0, n.ring - 1));
          if (ringDiffA !== ringDiffB) return ringDiffA - ringDiffB;
          if (degA !== degB) return degA - degB;
          return a.id.localeCompare(b.id);
        });
      parentId = candidates[0]?.id ?? anchorNodeId;
    }

    n.prereq = [parentId];
    childCounts.set(parentId, (childCounts.get(parentId) ?? 0) + 1);
    reachable.add(n.id);

    // Cascade any children waiting on this node
    let subChanged = true;
    while (subChanged) {
      subChanged = false;
      for (const m of nodes) {
        if (reachable.has(m.id)) continue;
        if (m.prereq.some((p) => p === n.id || reachable.has(p))) {
          const rp = m.prereq.find((p) => reachable.has(p))!;
          m.prereq = [rp];
          childCounts.set(rp, (childCounts.get(rp) ?? 0) + 1);
          reachable.add(m.id);
          subChanged = true;
        }
      }
    }
  }

  // Verify every node has exactly 0 (anchor) or 1 prereq and no cycles
  for (const n of nodes) {
    if (n.id === anchorNodeId) {
      n.prereq = [];
    } else if (n.prereq.length !== 1 || !byId.has(n.prereq[0])) {
      n.prereq = [anchorNodeId];
    }
  }

  return nodes;
}

/**
 * Clean planar local hex-tree embedding rooted at (0, 0).
 * Always places every child on an adjacent (hexDist === 1) or distance-2 free hex
 * with zero collisions and zero edge crossings inside the path island.
 */
function layoutLocalHexTree(nodes: SkillNodeData[], anchorNodeId: string): void {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const children = new Map<string, SkillNodeData[]>();
  for (const n of nodes) {
    for (const p of n.prereq) {
      const arr = children.get(p) ?? [];
      arr.push(n);
      children.set(p, arr);
    }
  }
  for (const arr of children.values()) {
    arr.sort((a, b) => a.ring - b.ring || a.id.localeCompare(b.id));
  }

  // Compute subtree weights (number of leaves) for proportional angular allocation
  const weight = new Map<string, number>();
  const calcWeight = (id: string): number => {
    const kids = children.get(id) ?? [];
    if (kids.length === 0) {
      weight.set(id, 1);
      return 1;
    }
    const sum = kids.reduce((acc, k) => acc + calcWeight(k.id), 0);
    weight.set(id, sum);
    return sum;
  };
  calcWeight(anchorNodeId);

  const ring1Offsets = HEX_DIRS;
  const ring2Offsets: Array<[number, number]> = [];
  for (let dq = -2; dq <= 2; dq++) {
    for (let dr = -2; dr <= 2; dr++) {
      if (hexDist(0, 0, dq, dr) === 2) ring2Offsets.push([dq, dr]);
    }
  }

  // Sort nodes by depth so every node moves outward cleanly
  const occupied = new Set<string>();
  const edges: Array<{ fromId: string; toId: string }> = [];

  const placeAt = (node: SkillNodeData, q: number, r: number) => {
    node.q = q;
    node.r = r;
    occupied.add(`${q},${r}`);
  };

  const causesCrossingOrOverlap = (
    parent: SkillNodeData,
    candQ: number,
    candR: number,
    childId: string
  ): boolean => {
    const p1 = axialToXY(parent.q, parent.r);
    const p2 = axialToXY(candQ, candR);
    for (const n of nodes) {
      if (n.id === parent.id || n.id === childId) continue;
      if (!occupied.has(`${n.q},${n.r}`)) continue;
      if (pointOnSegmentInterior(axialToXY(n.q, n.r), p1, p2)) return true;
    }
    for (const e of edges) {
      if (e.fromId === parent.id || e.toId === parent.id) continue;
      const a = byId.get(e.fromId)!;
      const b = byId.get(e.toId)!;
      if (segmentsCross(p1, p2, axialToXY(a.q, a.r), axialToXY(b.q, b.r))) {
        return true;
      }
    }
    return false;
  };

  const findBestPlacement = (
    parent: SkillNodeData,
    childId: string,
    targetAngle: number,
    idealDist: number
  ): [number, number] | null => {
    const cands = [...ring1Offsets, ...ring2Offsets]
      .map(([dq, dr]) => {
        const cq = parent.q + dq;
        const cr = parent.r + dr;
        const edgeLen = hexDist(0, 0, dq, dr);
        const [x, y] = axialToXY(cq, cr);
        const rDist = Math.hypot(x, y);
        const ang = Math.atan2(y, x);
        const angDiff = Math.abs(Math.atan2(Math.sin(ang - targetAngle), Math.cos(ang - targetAngle)));
        // Prefer exact ring-1 step aligned with polar target angle AND smooth outward radial progress
        const score =
          (edgeLen === 2 ? 1.8 : 0) +
          angDiff * (1.6 + rDist * 0.35) +
          Math.abs(rDist - idealDist) * 0.55;
        return { cq, cr, score };
      })
      .sort((a, b) => a.score - b.score);

    for (const c of cands) {
      if (occupied.has(`${c.cq},${c.cr}`)) continue;
      if (causesCrossingOrOverlap(parent, c.cq, c.cr, childId)) continue;
      return [c.cq, c.cr];
    }
    return null;
  };

  // Strategy: Place every node using continuous polar ideal coords snapped to unique non-crossing axial hexes.
  // Retry with slightly larger radial step spacing if a very dense path needs extra breathing room.
  const placeWithScale = (stepRadius: number): boolean => {
    occupied.clear();
    edges.length = 0;

    const idealAngle = new Map<string, number>();
    const depthMap = new Map<string, number>();

    const assignAngles = (id: string, aStart: number, aEnd: number, depth: number) => {
      idealAngle.set(id, (aStart + aEnd) / 2);
      depthMap.set(id, depth);
      const kids = children.get(id) ?? [];
      if (kids.length === 0) return;
      const totalW = kids.reduce((acc, k) => acc + (weight.get(k.id) ?? 1), 0);
      let cursor = aStart;
      for (const k of kids) {
        const span = ((aEnd - aStart) * (weight.get(k.id) ?? 1)) / totalW;
        assignAngles(k.id, cursor, cursor + span, depth + 1);
        cursor += span;
      }
    };

    const root = byId.get(anchorNodeId)!;
    assignAngles(root.id, -Math.PI, Math.PI, 0);
    placeAt(root, 0, 0);

    // DFS ensures each branch stays completely inside its own wedge!
    const dfs = (parent: SkillNodeData): boolean => {
      const kids = children.get(parent.id) ?? [];
      for (const k of kids) {
        const ang = idealAngle.get(k.id) ?? 0;
        const depth = depthMap.get(k.id) ?? 1;
        const pos = findBestPlacement(parent, k.id, ang, depth * stepRadius);
        if (!pos) return false;
        placeAt(k, pos[0], pos[1]);
        edges.push({ fromId: parent.id, toId: k.id });
        if (!dfs(k)) return false;
      }
      return true;
    };

    return dfs(root);
  };

  for (const scale of [1.0, 1.15, 1.3, 1.45, 1.6, 1.8]) {
    if (placeWithScale(scale)) return;
  }

  // Guaranteed fallback: stretch edges radially along polar wedge (maxDist <= 2) using BFS with 2-pass retry
  // This uses direct polar snap from center ensuring huge trees expand cleanly outward
  const maxDepthMap = new Map<string, number>();
  const setDepth = (id: string, d: number) => {
    maxDepthMap.set(id, d);
    for (const k of children.get(id) ?? []) setDepth(k.id, d + 1);
  };
  setDepth(anchorNodeId, 0);

  const idealAngle = new Map<string, number>();
  const assignAngles = (id: string, aStart: number, aEnd: number) => {
    idealAngle.set(id, (aStart + aEnd) / 2);
    const kids = children.get(id) ?? [];
    if (kids.length === 0) return;
    const totalW = kids.reduce((acc, k) => acc + (weight.get(k.id) ?? 1), 0);
    let cursor = aStart;
    for (const k of kids) {
      const span = ((aEnd - aStart) * (weight.get(k.id) ?? 1)) / totalW;
      assignAngles(k.id, cursor, cursor + span);
      cursor += span;
    }
  };
  assignAngles(anchorNodeId, -Math.PI, Math.PI);

  for (const radStep of [1.0, 1.25, 1.5, 1.75]) {
    occupied.clear();
    edges.length = 0;
    const root = byId.get(anchorNodeId)!;
    placeAt(root, 0, 0);
    const bfs: SkillNodeData[] = [root];
    let ok = true;
    while (bfs.length > 0 && ok) {
      const parent = bfs.shift()!;
      for (const k of children.get(parent.id) ?? []) {
        const ang = idealAngle.get(k.id) ?? 0;
        const d = (maxDepthMap.get(k.id) ?? 1) * radStep;
        const pos = findBestPlacement(parent, k.id, ang, d);
        if (!pos) {
          ok = false;
          break;
        }
        placeAt(k, pos[0], pos[1]);
        edges.push({ fromId: parent.id, toId: k.id });
        bfs.push(k);
      }
    }
    if (ok) return;
  }

  throw new Error(`Could not embed path tree anchored at ${anchorNodeId} with 0 crossings and maxDist <= 2`);
}

function getBounds(nodes: SkillNodeData[]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
  radius: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    const [x, y] = axialToXY(n.q, n.r);
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  let radius = 0;
  for (const n of nodes) {
    const [x, y] = axialToXY(n.q, n.r);
    const d = Math.hypot(x - cx, y - cy);
    if (d > radius) radius = d;
  }
  return { minX, maxX, minY, maxY, cx, cy, radius: radius + 1 };
}

function xyToNearestAxial(x: number, y: number): [number, number] {
  const qf = x - (y / Math.sqrt(3));
  const rf = (2 / Math.sqrt(3)) * y;
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(sf);
  const dq = Math.abs(q - qf);
  const dr = Math.abs(r - rf);
  const ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return [q, r];
}

function hasIslandClearance(
  placedNodes: SkillNodeData[],
  candidateNodes: SkillNodeData[],
  shiftQ: number,
  shiftR: number,
  minHexGap: number
): boolean {
  for (const c of candidateNodes) {
    const cq = c.q + shiftQ;
    const cr = c.r + shiftR;
    for (const p of placedNodes) {
      if (hexDist(cq, cr, p.q, p.r) < minHexGap) {
        return false;
      }
    }
  }
  return true;
}

function main() {
  const allRaw: RawNodeWithTab[] = [];
  for (const [tab, file] of [
    ['rezept', 'rezept_tree.json'],
    ['infrastruktur', 'infrastruktur_tree.json'],
    ['specials', 'specials_tree.json'],
  ] as Array<[TabId, string]>) {
    const raw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8')) as TreeData;
    for (const node of raw.nodes) {
      allRaw.push({ node, tab });
    }
  }

  const rezeptRaw = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'rezept_tree.json'), 'utf8')) as TreeData;

  const grouped = new Map<string, SkillNodeData[]>();
  for (const bp of PATH_BLUEPRINTS) grouped.set(bp.id, []);

  for (const entry of allRaw) {
    const pid = assignPathId(entry);
    grouped.get(pid)!.push(entry.node);
  }

  // Build clean local trees & compute local hex layouts
  const builtPaths: UpgradePathDef[] = [];
  for (const bp of PATH_BLUEPRINTS) {
    const rawNodes = grouped.get(bp.id) ?? [];
    if (rawNodes.length === 0) throw new Error(`Path ${bp.id} has 0 nodes`);
    if (!rawNodes.some((n) => n.id === bp.anchorNodeId)) {
      throw new Error(`Anchor ${bp.anchorNodeId} not found in path ${bp.id}`);
    }

    const cleanNodes = buildCleanIntraPathTree(rawNodes, bp.anchorNodeId, bp.id);
    layoutLocalHexTree(cleanNodes, bp.anchorNodeId);

    // Center local coords around (0, 0) slightly before packing
    const b = getBounds(cleanNodes);
    const [offsetQ, offsetR] = xyToNearestAxial(b.cx, b.cy);
    for (const n of cleanNodes) {
      n.q -= offsetQ;
      n.r -= offsetR;
    }

    builtPaths.push({
      id: bp.id,
      color: bp.color,
      border: bp.border,
      bg: bp.bg,
      text: bp.text,
      icon: bp.icon,
      ...(bp.starter ? { starter: true } : {}),
      ...(bp.legacyDomain ? { legacyDomain: bp.legacyDomain } : {}),
      ...(bp.nearPathId ? { nearPathId: bp.nearPathId } : {}),
      ...(bp.unlockRule ? { unlockRule: bp.unlockRule } : {}),
      ...(bp.revealCopy ? { revealCopy: bp.revealCopy } : {}),
      nodes: cleanNodes,
    });
  }

  // Pack the 4 starter paths cleanly into 4 quadrants around (0, 0)
  const placedNodes: SkillNodeData[] = [];
  const starterAngles: Record<string, number> = {
    path_ingredients: -135,
    path_facilities: -45,
    path_logistics: 45,
    path_marketing: 135,
  };

  for (const p of builtPaths.filter((x) => x.starter)) {
    const deg = starterAngles[p.id] ?? 0;
    const rad = (deg * Math.PI) / 180;
    let placed = false;
    for (let dist = 4; dist <= 24 && !placed; dist += 0.5) {
      const [sq, sr] = xyToNearestAxial(Math.cos(rad) * dist, Math.sin(rad) * dist);
      if (hasIslandClearance(placedNodes, p.nodes, sq, sr, 4)) {
        for (const n of p.nodes) {
          n.q += sq;
          n.r += sr;
        }
        placedNodes.push(...p.nodes);
        placed = true;
      }
    }
    if (!placed) throw new Error(`Failed to pack starter path ${p.id}`);
  }

  // Pack the 14 unlockable paths in an airy outer ring around the starter core
  for (const p of builtPaths.filter((x) => !x.starter)) {
    const bp = PATH_BLUEPRINTS.find((x) => x.id === p.id)!;
    const deg = bp.angleDeg ?? 0;
    const rad = (deg * Math.PI) / 180;
    let placed = false;

    for (let dist = 12; dist <= 48 && !placed; dist += 0.5) {
      // Also allow tiny angular jitter if needed for tight packing
      for (const jitterDeg of [0, 4, -4, 8, -8, 12, -12]) {
        const a = rad + (jitterDeg * Math.PI) / 180;
        const [sq, sr] = xyToNearestAxial(Math.cos(a) * dist, Math.sin(a) * dist);
        if (hasIslandClearance(placedNodes, p.nodes, sq, sr, 4)) {
          for (const n of p.nodes) {
            n.q += sq;
            n.r += sr;
          }
          placedNodes.push(...p.nodes);
          placed = true;
          break;
        }
      }
    }
    if (!placed) throw new Error(`Failed to pack outer path ${p.id}`);
  }

  // ---- FINAL GLOBAL VERIFICATION ----
  const allNodes = builtPaths.flatMap((p) => p.nodes);
  const idSet = new Set<string>();
  const posMap = new Map<string, string>();
  const byId = new Map(allNodes.map((n) => [n.id, n]));

  for (const n of allNodes) {
    if (idSet.has(n.id)) throw new Error(`Duplicate node ID: ${n.id}`);
    idSet.add(n.id);
    const key = `${n.q},${n.r}`;
    if (posMap.has(key)) throw new Error(`Hex collision at ${key}: ${posMap.get(key)} vs ${n.id}`);
    posMap.set(key, n.id);
  }

  const allEdges: Array<{ from: SkillNodeData; to: SkillNodeData }> = [];
  let maxDist = 0;
  for (const n of allNodes) {
    for (const pid of n.prereq) {
      const parent = byId.get(pid);
      if (!parent) throw new Error(`Missing prereq ${pid} for ${n.id}`);
      if (parent.pathId !== n.pathId) throw new Error(`Cross-path prereq ${n.id} -> ${pid}`);
      const d = hexDist(parent.q, parent.r, n.q, n.r);
      if (d > maxDist) maxDist = d;
      if (d > 2) throw new Error(`Edge too long (${d}): ${parent.id} -> ${n.id}`);
      allEdges.push({ from: parent, to: n });
    }
  }

  let crossings = 0;
  for (let i = 0; i < allEdges.length; i++) {
    const e1 = allEdges[i];
    const p1 = axialToXY(e1.from.q, e1.from.r);
    const p2 = axialToXY(e1.to.q, e1.to.r);
    for (const n of allNodes) {
      if (n.id === e1.from.id || n.id === e1.to.id) continue;
      if (pointOnSegmentInterior(axialToXY(n.q, n.r), p1, p2)) {
        crossings++;
      }
    }
    for (let j = i + 1; j < allEdges.length; j++) {
      const e2 = allEdges[j];
      if (
        e1.from.id === e2.from.id ||
        e1.from.id === e2.to.id ||
        e1.to.id === e2.from.id ||
        e1.to.id === e2.to.id
      ) {
        continue;
      }
      if (segmentsCross(p1, p2, axialToXY(e2.from.q, e2.from.r), axialToXY(e2.to.q, e2.to.r))) {
        crossings++;
      }
    }
  }

  if (crossings > 0) {
    throw new Error(`Found ${crossings} edge crossings/overlaps!`);
  }

  const out: PathTreeFileData = {
    version: '5.1',
    coordinateSystem: 'axial_hex_1tab',
    totalNodes: allNodes.length,
    totalPaths: builtPaths.length,
    basePhysics: rezeptRaw.basePhysics,
    paths: builtPaths,
  };

  fs.writeFileSync(path.join(DATA_DIR, 'paths_tree.json'), JSON.stringify(out, null, 2) + '\n', 'utf8');

  console.log(`SUCCESS: Generated src/data/paths_tree.json`);
  console.log(`  Paths: ${builtPaths.length} (${builtPaths.filter((p) => p.starter).length} starter, ${builtPaths.filter((p) => !p.starter).length} unlockable)`);
  console.log(`  Nodes: ${allNodes.length} | Edges: ${allEdges.length} | Max edge dist: ${maxDist} | Crossings: ${crossings}`);
  for (const p of builtPaths) {
    const anchor = p.nodes.find((n) => n.prereq.length === 0)!;
    console.log(`  - ${p.id.padEnd(20)} ${String(p.nodes.length).padStart(2)} nodes | starter=${Boolean(p.starter)} | anchor=${anchor.id} @ (${anchor.q},${anchor.r})`);
  }
}

main();
