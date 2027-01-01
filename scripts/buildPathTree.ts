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
 * Hand-curated semantic parent overrides so upgrades inside every path follow
 * natural, coherent culinary, operational, and strategic progressions instead of
 * arbitrary alphabetical orphan attachment.
 */
const EXPLICIT_PREREQ_OVERRIDES: Record<string, string> = {
  // ── 1. Basis-Rezepte (path_ingredients) ───────────────────────────────
  rez_gazpacho: 'rez_tomaten',
  rez_nudeln: 'rez_huehnerbruehe',
  rez_ramen_tare: 'rez_huehnerbruehe',
  rez_truffel_basis: 'rez_pilze',
  rez_gulasch: 'rez_zwiebeln',
  rez_knoblauch: 'rez_zwiebeln',
  rez_kuerbis: 'rez_karotten',
  rez_kraeuter: 'rez_karotten',
  rez_ingwer: 'rez_karotten',
  rez_kokos_curry: 'rez_ingwer',
  rez_borscht: 'rez_kartoffeln',
  rez_salz_pfeffer: 'rez_kraeuter',

  // ── 2. Filial-Ausbau (path_facilities) ────────────────────────────────
  inf_dreirad: 'inf_stand',
  inf_foodtruck: 'inf_dreirad',
  inf_drivethru: 'inf_foodtruck',
  inf_kalt_theke: 'inf_foodtruck',
  inf_bistro: 'inf_stand',
  inf_garten_terrasse: 'inf_bistro',
  inf_tee_bar: 'inf_bistro',
  inf_diner: 'inf_bistro',
  inf_franchise_handbuch: 'inf_diner',
  inf_flagship: 'inf_diner',
  inf_mega_kuppel: 'inf_flagship',

  // ── 3. Logistik & Kühlkette (path_logistics — branched, no 7-node line) ─
  inf_hinterhof_lager: 'inf_thermos_container',
  inf_vakuum_pack: 'inf_thermos_container',
  inf_bio_kompost: 'inf_thermos_container',
  inf_keller_lager: 'inf_hinterhof_lager',
  inf_kuehl_lkw: 'inf_keller_lager',
  inf_ind_kuehlhafen: 'inf_kuehl_lkw',
  inf_ind_frachtschiff: 'inf_ind_kuehlhafen',
  inf_ind_flugzeug: 'inf_ind_frachtschiff',
  inf_ind_trinkwasser: 'inf_ind_frachtschiff',
  inf_zentralkueche: 'inf_vakuum_pack',
  inf_ind_grosskueche: 'inf_zentralkueche',
  inf_ind_tankzuege: 'inf_ind_grosskueche',
  inf_ind_pipeline: 'inf_ind_tankzuege',
  inf_ind_tiefkuehl_depot: 'inf_ind_tankzuege',
  inf_ind_globale_roehre: 'inf_ind_pipeline',

  // ── 4. Marke & Vertrieb (path_marketing) ──────────────────────────────
  spc_stempelkarte: 'spc_start_flyer',
  spc_lokal_pr: 'spc_start_flyer',
  spc_foodblogger: 'spc_start_flyer',
  spc_hygiene_kurs: 'spc_start_flyer',
  spc_lieferapps: 'spc_start_flyer',
  spc_kunden_app: 'spc_stempelkarte',
  spc_marken_logo: 'spc_stempelkarte',
  spc_patente: 'spc_marken_logo',
  spc_steuer_berater: 'spc_lokal_pr',
  spc_nacht_kontakte: 'spc_lokal_pr',
  spc_tech_messe: 'spc_lokal_pr',
  spc_social_media: 'spc_foodblogger',
  spc_chrisnet_vip: 'spc_social_media',
  spc_lifestyle_mag: 'spc_social_media',
  spc_kantine_deal: 'spc_hygiene_kurs',
  spc_krisen_pr: 'spc_hygiene_kurs',
  spc_uni_kooperation: 'spc_hygiene_kurs',
  spc_fastfood_vergleich: 'spc_lieferapps',

  // ── 5. Lebensmittelchemie (path_chemistry) ────────────────────────────
  rez_ind_msg: 'rez_ind_hefeextrakt',
  rez_ind_konservierung: 'rez_ind_hefeextrakt',
  rez_ind_roestaroma: 'rez_ind_msg',
  rez_ind_appetit_trigger: 'rez_ind_roestaroma',
  rez_ind_universal_fluessig: 'rez_ind_appetit_trigger',
  rez_ind_neon_optik: 'rez_ind_msg',
  rez_ind_geschmacks_ki: 'rez_ind_neon_optik',
  rez_ind_ultrahoch: 'rez_ind_konservierung',
  rez_ind_ewig_haltbar: 'rez_ind_ultrahoch',
  rez_ind_nanobot_kraeuter: 'rez_ind_ewig_haltbar',
  rez_ind_verdicker: 'rez_ind_konservierung',
  rez_ind_pulver_konz: 'rez_ind_verdicker',
  rez_ind_selbstwaermer: 'rez_ind_pulver_konz',

  // ── 6. Großkonzern & Lobby (path_corporate) ───────────────────────────
  inf_ind_container_modul: 'spc_ind_lobby',
  inf_ind_auto_franchise: 'inf_ind_container_modul',
  inf_ind_ki_radar: 'inf_ind_auto_franchise',
  inf_ind_roboter_kelle: 'inf_ind_auto_franchise',
  inf_ind_selbstbau_fabrik: 'inf_ind_roboter_kelle',
  spc_ind_guetesiegel: 'spc_ind_lobby',
  spc_ind_anwalt_armee: 'spc_ind_guetesiegel',
  spc_ind_subvention: 'spc_ind_anwalt_armee',
  spc_ind_zahnarzt: 'spc_ind_lobby',
  spc_ind_deklaration: 'spc_ind_zahnarzt',
  spc_ind_kauen_studie: 'spc_ind_deklaration',
  spc_ind_kartell_trick: 'spc_ind_kauen_studie',
  spc_ind_konzern_staat: 'spc_ind_kartell_trick',
  spc_ind_suopdeutsche: 'spc_ind_lobby',
  spc_ind_medien_monopol: 'spc_ind_suopdeutsche',
  spc_ind_grundrecht: 'spc_ind_medien_monopol',
  spc_ind_wurstketten: 'spc_ind_suopdeutsche',
  spc_ind_weltnorm: 'spc_ind_wurstketten',

  // ── 7. Pyro-Thermik (path_pyro — branched wings, no 4-node lines) ─────
  rez_pyro_chili_oel: 'rez_pyro_flambier',
  inf_pyro_brennkessel: 'rez_pyro_flambier',
  spc_pyro_feuerschau: 'rez_pyro_flambier',
  inf_pyro_heiss_pipeline: 'inf_pyro_brennkessel',
  rez_pyro_thermit_bruhe: 'rez_pyro_chili_oel',
  spc_pyro_brand_patent: 'spc_pyro_feuerschau',
  spc_pyro_ruestungs_fuel: 'spc_pyro_arktispakt',
  rez_br_pyro_ind: 'rez_pyro_chili_oel',
  rez_br_pyro_raum: 'rez_pyro_brand_gulasch',
  inf_br_pyro_raum: 'inf_pyro_polar_hafen',
  spc_br_ind_pyro: 'spc_pyro_versicherung',

  // ── 8. Bergbau & Schwerindustrie (path_mining_boom — branched wings) ──
  rez_exp_spreng_bouillon: 'rez_exp_ueberdruck',
  rez_exp_nitrat_reduktion: 'rez_exp_spreng_bouillon',
  rez_exp_form_ladung: 'rez_exp_nitrat_reduktion',
  rez_exp_stahl_kapsel: 'rez_exp_form_ladung',
  inf_exp_tagebau: 'rez_exp_ueberdruck',
  spc_exp_schuerfrechte: 'rez_exp_ueberdruck',
  inf_exp_schacht_express: 'inf_exp_tagebau',
  inf_exp_eisen_zitadelle: 'inf_exp_bohr_filiale',
  spc_exp_spreng_norm: 'spc_exp_schuerfrechte',
  spc_exp_tiefen_souveraen: 'spc_exp_erz_kartell',
  rez_exp_granit_bruehe: 'rez_exp_spreng_bouillon',
  rez_br_exp_ind: 'rez_exp_spreng_bouillon',
  inf_br_exp_pyro: 'inf_exp_hochofen',

  // ── 9. Militär & Staatsversorgung (path_military) ─────────────────────
  inf_mil_feldkueche: 'spc_mil_ausschreibung',
  rez_mil_eisen_fond: 'spc_mil_ausschreibung',
  spc_mil_sicherheit: 'spc_mil_ausschreibung',
  inf_br_bio_mil: 'inf_mil_sicherheits_hub',
  spc_br_mafia_mil: 'spc_mil_krisen_doktrin',

  // ── 10. Raumfahrt & Orbit (path_space) ────────────────────────────────
  rez_raum_hydro_tomaten: 'rez_raum_gefrier',
  inf_raum_drohnen_port: 'rez_raum_gefrier',
  spc_raum_agentur: 'rez_raum_gefrier',
  inf_raum_wetterballon: 'inf_raum_zulieferer',
  rez_br_guru_raum: 'rez_raum_hydro_tomaten',
  spc_br_guru_raum: 'spc_raum_agentur',

  // ── 11. Tiefsee & Hochsee (path_deepsea — branching wings, max 2-3) ───
  rez_tief_salz_kruste: 'rez_tief_plankton_sud',
  inf_tief_fischer_kahn: 'rez_tief_plankton_sud',
  spc_tief_kaperbrief: 'rez_tief_plankton_sud',
  inf_tief_uboot_kessel: 'inf_tief_kaper_kombuese',
  inf_tief_glaskuppel_riff: 'inf_tief_bohrinsel_bistro',
  inf_tief_geisterschiff: 'inf_tief_bermuda_hub',
  inf_tief_atlantis_hub: 'inf_tief_bermuda_hub',
  spc_tief_piraten_bank: 'spc_tief_seerecht_trick',
  spc_tief_neptun_ablass: 'spc_tief_shanty_pr',
  spc_tief_schmuggel_index: 'spc_tief_piraten_bank',
  spc_tief_krone_meere: 'spc_tief_schmuggel_index',
  rez_tief_hydrothermal: 'rez_tief_tinte_ramen',
  rez_tief_kraken_bisque: 'rez_tief_rum_flambe',
  rez_tief_leucht_meduse: 'rez_tief_hydrothermal',

  // ── 12. Food-Tech & Disruption (path_techbro — branching wings) ───────
  rez_tech_elektrolyt_bruehe: 'rez_tech_soylent_basis',
  inf_tech_cloud_kueche: 'rez_tech_soylent_basis',
  spc_tech_pitchdeck: 'rez_tech_soylent_basis',
  inf_tech_server_waerme: 'inf_tech_qr_kelle',
  inf_tech_auto_kiosk: 'inf_tech_drohnen_schacht',
  inf_tech_daten_keller: 'inf_tech_app_lockin',
  inf_tech_campus_ring: 'inf_tech_app_lockin',
  spc_tech_algo_preis: 'spc_tech_suppen_coin',
  spc_tech_agb_wand: 'spc_tech_keynote_hype',
  spc_tech_dao_vorstand: 'spc_tech_algo_preis',
  spc_tech_algorithmus_monopol: 'spc_tech_dao_vorstand',
  rez_tech_nootropika_ramen: 'rez_tech_ki_rezeptur',
  rez_tech_3d_kloesse: 'rez_tech_blockchain_truffel',
  rez_tech_metaverse_fond: 'rez_tech_nootropika_ramen',

  // ── 13. Medien & Freizeitparks (path_showbiz — branching wings) ───────
  rez_med_popcorn_consomme: 'spc_med_casting_show',
  inf_med_merch_stand: 'spc_med_casting_show',
  spc_med_lizenz_imperium: 'spc_med_casting_show',
  rez_med_stunt_chili: 'rez_med_zuckerwatte_ramen',
  rez_med_merch_becher: 'rez_med_glitzer_bouillon',
  rez_med_hollywood_elixir: 'rez_med_oscar_truffel',
  inf_med_achterbahn_kessel: 'inf_med_kessel_kino',
  inf_med_wachs_museum: 'inf_med_studio_kueche',
  inf_med_hollywood_studio: 'inf_med_stunt_tournee',
  inf_med_suppenland_resort: 'inf_med_stunt_tournee',
  spc_med_themepark_pass: 'spc_med_product_placement',
  spc_med_award_show: 'spc_med_fan_convention',
  spc_med_theme_world: 'spc_med_themepark_pass',

  // ── 14. Wellness & Suppen-Bewegung (path_wellness_cult) ───────────────
  rez_guru_heilfasten: 'spc_guru_start',
  inf_guru_kraeuter_hof: 'spc_guru_start',
  spc_guru_influencer: 'spc_guru_start',
  spc_guru_gemeinschaft: 'spc_guru_start',
  spc_guru_spenden: 'spc_guru_gemeinschaft',
  spc_guru_religion: 'spc_guru_gemeinschaft',
  spc_guru_missionare: 'spc_guru_religion',
  spc_guru_festkost_tabu: 'spc_guru_promi_bekehrung',
  rez_br_bio_guru: 'rez_guru_kraeuter_tee',

  // ── 15. Schattenwirtschaft (path_underworld) ──────────────────────────
  inf_mafia_hinterzimmer: 'spc_mafia_kontakt',
  inf_mafia_waschsalon: 'inf_mafia_hinterzimmer',
  inf_mafia_schatten_zellen: 'inf_mafia_waschsalon',
  inf_mafia_uboote: 'inf_mafia_schatten_zellen',
  spc_mafia_importeur: 'spc_mafia_kontakt',
  spc_mafia_pruefer_kauf: 'spc_mafia_kontakt',
  spc_mafia_zoll_blind: 'spc_mafia_kontakt',
  inf_br_exp_mafia: 'inf_mafia_keller_tunnel',

  // ── 16. Ratten-Gastronomie (path_rats) ────────────────────────────────
  rez_bio_truffel_fond: 'spc_bio_laborratten',
  spc_bio_kochmuetzen: 'spc_bio_laborratten',
  spc_bio_kritiker_vip: 'spc_bio_laborratten',
  inf_bio_ratten_kanal: 'spc_bio_kochmuetzen',
  inf_bio_ratten_metropole: 'inf_bio_ratten_kanal',
  rez_bio_ratatouille_krone: 'rez_bio_gedaechtnis',
  spc_bio_artenschutz: 'spc_bio_gourmet_orden',
  spc_bio_nobel_gourmet: 'spc_bio_gourmet_orden',

  // ── 17. Stimulanzien (path_stimulants — open branching at anchor) ─────
  rez_mafia_zucker_sirup: 'rez_mafia_espresso',
  rez_mafia_taurin: 'rez_mafia_espresso',

  // ── 18. Bio-Schwarm & Natur (path_swarm) ──────────────────────────────
  inf_bio_dach_garten: 'inf_bio_kompost_farm',
  inf_bio_brieftauben: 'inf_bio_kompost_farm',
  rez_bio_ferment: 'inf_bio_kompost_farm',
  spc_bio_insekt_pr: 'inf_bio_kompost_farm',
  inf_bio_schwarm_drohnen: 'inf_bio_brieftauben',
  spc_br_bio_mil: 'inf_bio_brieftauben',
  rez_bio_myzel_bruehe: 'rez_bio_ferment',
  spc_bio_tauben_verein: 'spc_bio_insekt_pr',
  spc_bio_super_organismus: 'spc_bio_schwarm_ki',
};

/**
 * Diegetic copy cleanups removing legacy 3-tab / internal system wording.
 */
const DESC_OVERRIDES: Record<string, string> = {
  rez_gemuesebruehe: 'Das solide Grundrezept jeder Suppenküche.',
  inf_stand: 'Ein kompakter Straßenstand für den direkten Einstieg in der Fußgängerzone.',
  spc_start_flyer: 'Bodenständige Nachbarschaftswerbung mit handgeschriebener Tageskarte.',
  spc_ind_deklaration: 'Erlaubt langfristige Konservierung ohne Image-Verlust im Handel.',
  spc_mil_ausschreibung: 'Staatliche Rahmenverträge öffnen den Zugang zu Feldverpflegung und Armee-Logistik.',
  spc_raum_agentur: 'Gemeinsame Forschungsprogramme mit Raumfahrtagenturen eröffnen orbitale Lieferketten.',
  spc_guru_start: 'Eine charismatische Stimme macht deine Brühe zum täglichen Ritual für Sinnsuchende.',
  spc_mafia_kontakt: 'Diskrete Mittelsmänner bieten inoffizielle Lieferrouten und verschwiegene Abnehmer.',
  spc_bio_laborratten: 'Ungewöhnlich begabte Nager verfeinern jede Brühe mit feinster Nasenarbeit.',
  spc_bio_pheromon_forschung: 'Gezielte Duftspuren koordinieren ganze Schwärme entlang deiner Lieferwege.',
  rez_br_exp_ind: 'Verbindet industrielle Zusatzstoffe mit hochreaktiver Bergbau-Rezeptur.',
};

/**
 * Cost curve fixes eliminating legacy v3/v4 price cliffs and broken bridge pricing.
 */
const COST_OVERRIDES: Record<string, Partial<{ eur: number; rnd: number; inf: number }>> = {
  // Starter logistics entry accessible early on
  inf_thermos_container: { eur: 1200, rnd: 6, inf: 0 },
  inf_hinterhof_lager: { eur: 3200 },
  inf_bio_kompost: { eur: 3200 },
  inf_vakuum_pack: { eur: 4800 },
  inf_keller_lager: { eur: 4800 },
  // Corporate order & anchor cost fix
  spc_ind_lobby: { eur: 90000 },
  spc_ind_zahnarzt: { eur: 160000 },
  // Pyro v4 sub-wings aligned with path_pyro economy
  inf_pyro_heiss_pipeline: { eur: 750000 },
  inf_pyro_heiz_kessel_mobil: { eur: 2400000 },
  inf_pyro_thermo_turm: { eur: 8500000 },
  inf_pyro_arktische_strandbar: { eur: 20000000 },
  rez_pyro_thermit_bruhe: { eur: 950000 },
  rez_pyro_lava_fondu: { eur: 2800000 },
  rez_pyro_plasma_chili: { eur: 8500000 },
  rez_pyro_sonnenkern: { eur: 19000000 },
  spc_pyro_brand_patent: { eur: 520000 },
  spc_pyro_eis_tourismus: { eur: 1800000 },
  spc_pyro_heiz_subvention: { eur: 6800000 },
  spc_pyro_phoenix_doktrin: { eur: 19000000 },
  // Mining v4 sub-wings aligned with path_mining_boom economy
  inf_exp_schacht_express: { eur: 1100000 },
  inf_exp_bohr_filiale: { eur: 3600000 },
  inf_exp_mech_hangar: { eur: 11500000 },
  inf_exp_eisen_zitadelle: { eur: 23500000 },
  spc_exp_spreng_norm: { eur: 880000 },
  spc_exp_erz_kartell: { eur: 3200000 },
  spc_exp_mech_parade: { eur: 10500000 },
  spc_exp_tiefen_souveraen: { eur: 23000000 },
  rez_exp_granit_bruehe: { eur: 1400000 },
  rez_exp_spreng_knoblauch: { eur: 3800000 },
  rez_exp_titan_bruehwuerfel: { eur: 11000000 },
  rez_exp_kern_gulasch: { eur: 22500000 },
  // Bridge upgrades scaled smoothly to their parent progression
  rez_br_pyro_ind: { eur: 680000 },
  spc_br_ind_pyro: { eur: 720000 },
  inf_br_pyro_raum: { eur: 3200000 },
  rez_br_pyro_raum: { eur: 3800000 },
  rez_br_exp_ind: { eur: 850000 },
  inf_br_exp_pyro: { eur: 4200000 },
  inf_br_bio_mil: { eur: 3200000 },
  spc_br_mafia_mil: { eur: 3200000 },
  rez_br_guru_raum: { eur: 7500000 },
  spc_br_guru_raum: { eur: 7500000 },
  rez_br_bio_guru: { eur: 95000 },
  inf_br_guru_raum: { eur: 420000 },
  spc_br_bio_guru: { eur: 420000 },
  spc_br_exp_mafia: { eur: 950000 },
  inf_br_exp_mafia: { eur: 950000 },
  spc_br_bio_mil: { eur: 95000 },
  inf_br_bio_ind: { eur: 380000 },
  rez_br_bio_mil: { eur: 380000 },
};

const EARLY_LOGISTICS_IDS = new Set([
  'inf_thermos_container',
  'inf_bio_kompost',
  'inf_hinterhof_lager',
  'inf_keller_lager',
  'inf_kuehl_lkw',
  'inf_vakuum_pack',
  'inf_zentralkueche',
  'inf_log_pfand_flotte',
  'inf_log_nacht_depots',
  'inf_log_waermerueck',
]);

/**
 * Brand-new intra-path upgrades enriching smaller paths and turning linear chains into lively forks.
 */
interface ExtraNodeSpec {
  pathId: string;
  node: SkillNodeData;
}

const EXTRA_INTRA_PATH_NODES: ExtraNodeSpec[] = [
  // ── path_facilities (+6 -> 18) ────────────────────────────────────────
  {
    pathId: 'path_facilities',
    node: {
      id: 'inf_fac_dampf_bar',
      name: 'Steh-Dampfbar',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 1400, rnd: 6, inf: 0 },
      prereq: ['inf_stand'],
      desc: 'Ein schmaler Stehtresen neben dem Hauptkessel verdoppelt das Tempo in der Mittagspause.',
      mods: { demand: 0.08, prestige: 2 },
    },
  },
  {
    pathId: 'path_facilities',
    node: {
      id: 'inf_fac_suppen_automat',
      name: 'Heißsuppen-Automat',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 5500, rnd: 14, inf: 0 },
      prereq: ['inf_foodtruck'],
      desc: 'Beheizte Edelstahl-Automaten versorgen Bahnhöfe und Kliniken rund um die Uhr ohne Personal.',
      mods: { revenueMult: 0.09, opCostMult: -0.04 },
    },
  },
  {
    pathId: 'path_facilities',
    node: {
      id: 'inf_fac_kinder_kelle',
      name: 'Familien-Löffel-Ecke',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 7200, rnd: 12, inf: 4 },
      prereq: ['inf_bistro'],
      desc: 'Standfeste Schüsseln, kleine Holzlöffel und warme Bänke machen das Bistro zum Familientreffpunkt.',
      mods: { demand: 0.1, prestige: 4 },
    },
  },
  {
    pathId: 'path_facilities',
    node: {
      id: 'inf_fac_kochkurs_studio',
      name: 'Offene Schauküche',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 28000, rnd: 18, inf: 8 },
      prereq: ['inf_diner'],
      desc: 'Gäste verfolgen das Abschmecken direkt am großen Kupferkessel und schätzen das sichtbare Handwerk.',
      mods: { prestige: 8, revenueMult: 0.08 },
    },
  },
  {
    pathId: 'path_facilities',
    node: {
      id: 'inf_fac_suppen_halle',
      name: 'Markthallen-Kesselhof',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 68000, rnd: 26, inf: 10 },
      prereq: ['inf_franchise_handbuch'],
      desc: 'Mehrere Themenkessel unter einem Dach verwandeln belebte Markthallen in zentrale Anlaufstellen.',
      mods: { demand: 0.14, expansionSpeed: 0.1 },
    },
  },
  {
    pathId: 'path_facilities',
    node: {
      id: 'inf_fac_dach_bistro',
      name: 'Dachterrassen-Pavillon',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 95000, rnd: 24, inf: 10 },
      prereq: ['inf_flagship'],
      desc: 'Beheizte Glas-Pavillons auf Innenstadtdächern machen heiße Brühe bei jedem Wetter zum Erlebnis.',
      mods: { prestige: 10, demand: 0.12 },
    },
  },

  // ── path_logistics (+5 -> 21) ─────────────────────────────────────────
  {
    pathId: 'path_logistics',
    node: {
      id: 'inf_log_waermerueck',
      name: 'Fernwärme-Kopplung',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 14000, rnd: 24, inf: 6 },
      prereq: ['inf_bio_kompost'],
      desc: 'Abwärme aus den Großkesseln beheizt Nachbargebäude und drückt die laufenden Energiekosten.',
      mods: { opCostMult: -0.08, prestige: 6 },
    },
  },
  {
    pathId: 'path_logistics',
    node: {
      id: 'inf_log_pfand_flotte',
      name: 'Mehrweg-Thermos-Kreislauf',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 9500, rnd: 20, inf: 4 },
      prereq: ['inf_vakuum_pack'],
      desc: 'Genormte Edelstahl-Kannen im Pfandsystem senken Verpackungskosten und halten länger heiß.',
      mods: { opCostMult: -0.07, prestige: 5 },
    },
  },
  {
    pathId: 'path_logistics',
    node: {
      id: 'inf_log_nacht_depots',
      name: 'Innenstadt-Nachtdepots',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 12000, rnd: 22, inf: 4 },
      prereq: ['inf_keller_lager'],
      desc: 'Kleine Zwischenlager am Stadtrand sichern pünktliche Erstbefüllung vor dem Berufsverkehr.',
      mods: { demand: 0.08, expansionSpeed: 0.08 },
    },
  },
  {
    pathId: 'path_logistics',
    node: {
      id: 'inf_log_thermo_silo',
      name: 'Beheizte Brühen-Silos',
      domain: 'industrie',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 45000, rnd: 26, inf: 4 },
      prereq: ['inf_kuehl_lkw'],
      desc: 'Isolierte Großtanks halten tausende Liter ohne Aromaverlust exakt auf Serviertemperatur.',
      mods: { revenueMult: 0.08, opCostMult: -0.06 },
      physics: { stability: 6 },
    },
  },
  {
    pathId: 'path_logistics',
    node: {
      id: 'inf_log_schnell_umschlag',
      name: 'Automatik-Verladebahnhof',
      domain: 'industrie',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 1100000, rnd: 78, inf: 12 },
      prereq: ['inf_ind_tankzuege'],
      desc: 'Direkte Schienen-Pumpstationen befüllen ganze Kesselzüge vollautomatisch binnen zwanzig Minuten.',
      mods: { expansionSpeed: 0.14, opCostMult: -0.08 },
    },
  },

  // ── path_ingredients (+3 -> 22) ───────────────────────────────────────
  {
    pathId: 'path_ingredients',
    node: {
      id: 'rez_ing_sauerteig_croutons',
      name: 'Sauerteig-Croutons',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 4800, rnd: 18, inf: 0 },
      prereq: ['rez_zwiebeln'],
      desc: 'In Kräuterbutter geröstete Brotwürfel verleihen jeder klaren Brühe begehrten knusprigen Biss.',
      mods: { demand: 0.09, prestige: 4 },
    },
  },
  {
    pathId: 'path_ingredients',
    node: {
      id: 'rez_ing_miso_ferment',
      name: 'Handwerks-Miso-Paste',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 9200, rnd: 30, inf: 2 },
      prereq: ['rez_pilze'],
      desc: 'Langsam gereifte Soja- und Gerstenpasten vertiefen das Aroma ganz ohne künstliche Hilfsmittel.',
      mods: { prestige: 7, revenueMult: 0.07 },
      physics: { nutrition: 5 },
    },
  },
  {
    pathId: 'path_ingredients',
    node: {
      id: 'rez_ing_safran_faden',
      name: 'Safran- & Zitronenabrieb',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 11000, rnd: 32, inf: 4 },
      prereq: ['rez_tomaten'],
      desc: 'Hauchfeine Fäden und frische Zitrusschale heben klassische Suppen auf Feinkost-Niveau.',
      mods: { prestige: 9, revenueMult: 0.09 },
    },
  },

  // ── path_marketing (+2 -> 21) ─────────────────────────────────────────
  {
    pathId: 'path_marketing',
    node: {
      id: 'spc_mkt_suppen_abo',
      name: 'Büro-Mittags-Abo',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 8500, rnd: 6, inf: 16 },
      prereq: ['spc_lieferapps'],
      desc: 'Feste Wochenkontingente für Kanzleien und Agenturen sichern eine planbare Grundauslastung.',
      mods: { demand: 0.1, revenueMult: 0.06 },
    },
  },
  {
    pathId: 'path_marketing',
    node: {
      id: 'spc_mkt_geschmacks_club',
      name: 'Stammkunden-Verkostung',
      domain: 'gastro',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 9500, rnd: 8, inf: 18 },
      prereq: ['spc_stempelkarte'],
      desc: 'Probierabende für treue Gäste verwandeln zufriedene Esser in begeisterte Fürsprecher.',
      mods: { prestige: 7, infRate: 0.12 },
    },
  },

  // ── path_chemistry (+4 -> 18) ─────────────────────────────────────────
  {
    pathId: 'path_chemistry',
    node: {
      id: 'rez_chem_schaum_krone',
      name: 'Stabiler Mikro-Schaum',
      domain: 'industrie',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 320000, rnd: 68, inf: 4 },
      prereq: ['rez_ind_verdicker'],
      desc: 'Feinporige Eiweißschäume halten den Dampf im Becher und wirken optisch wie gehobene Küche.',
      mods: { prestige: 7, revenueMult: 0.08 },
      physics: { stability: 5 },
    },
  },
  {
    pathId: 'path_chemistry',
    node: {
      id: 'rez_chem_kalt_loeslich',
      name: 'Sofort-Kaltlöslichkeit',
      domain: 'industrie',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 1400000, rnd: 120, inf: 8 },
      prereq: ['rez_ind_pulver_konz'],
      desc: 'Mikrogranulat löst sich selbst in eiskaltem Leitungswasser innerhalb von Sekunden klumpenfrei auf.',
      mods: { demand: 0.12, expansionSpeed: 0.1 },
      physics: { shelfLifeDays: 120 },
    },
  },
  {
    pathId: 'path_chemistry',
    node: {
      id: 'rez_chem_duft_kapsel',
      name: 'Aroma-Mikrokapseln',
      domain: 'industrie',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 1500000, rnd: 115, inf: 10 },
      prereq: ['rez_ind_roestaroma'],
      desc: 'Erst beim Umrühren platzen winzige Duftkugeln und erfüllen den ganzen Raum mit Bratenaroma.',
      mods: { demand: 0.15, revenueMult: 0.09 },
    },
  },
  {
    pathId: 'path_chemistry',
    node: {
      id: 'rez_chem_mineral_matrix',
      name: 'Elektrolyt-Vollmatrix',
      domain: 'industrie',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 1200000, rnd: 125, inf: 8 },
      prereq: ['rez_ind_ultrahoch'],
      desc: 'Präzise abgestimmte Mineralstoffe machen jede Portion zu einem vollwertigen Tagesersatz.',
      mods: { demand: 0.1, prestige: 5 },
      physics: { nutrition: 14 },
    },
  },

  // ── path_corporate (+3 -> 22, breaks 5-node chain!) ───────────────────
  {
    pathId: 'path_corporate',
    node: {
      id: 'spc_corp_steuer_oase',
      name: 'Holding-Sitz im Steuerhafen',
      domain: 'industrie',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 850000, rnd: 25, inf: 42 },
      prereq: ['spc_ind_deklaration'],
      desc: 'Eine verschachtelte Lizenz-Holding lenkt Markenabgaben geräuschlos an lokalen Fiskalämtern vorbei.',
      mods: { revenueMult: 0.14, opCostMult: -0.09 },
    },
  },
  {
    pathId: 'path_corporate',
    node: {
      id: 'spc_corp_kantine_monopol',
      name: 'Werkskantinen-Rahmenverträge',
      domain: 'industrie',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 1600000, rnd: 35, inf: 58 },
      prereq: ['spc_ind_kauen_studie'],
      desc: 'Großkonzerne stellen ihre Werkskantinen per langfristigem Rahmenvertrag komplett auf Löffelkost um.',
      mods: { demand: 0.16, revenueMult: 0.1 },
    },
  },
  {
    pathId: 'path_corporate',
    node: {
      id: 'inf_corp_automat_turm',
      name: 'Konzern-Ausgabeturm',
      domain: 'industrie',
      q: 0,
      r: 0,
      tileKind: 'standard',
      cost: { eur: 4200000, rnd: 145, inf: 28 },
      prereq: ['inf_ind_roboter_kelle'],
      desc: 'Personalfreie Ausgabetürme versorgen ganze Büroviertel in der Mittagspause im Sekundentakt.',
      mods: { opCostMult: -0.12, expansionSpeed: 0.14 },
    },
  },

  // ── path_stimulants (+4 -> 18, breaks 4-node chain!) ──────────────────
  {
    pathId: 'path_stimulants',
    node: {
      id: 'rez_stim_schwarzkaffee_fond',
      name: 'Röstkaffee-Bratenfond',
      domain: 'mafia',
      q: 0,
      r: 0,
      tileKind: 'secret',
      cost: { eur: 320000, rnd: 64, inf: 14 },
      prereq: ['rez_mafia_espresso'],
      desc: 'Tiefdunkle Röstnoten tarnen das Koffein perfekt unter kräftiger Bratensoße.',
      mods: { demand: 0.1, prestige: 5 },
      physics: { addiction: 5 },
    },
  },
  {
    pathId: 'path_stimulants',
    node: {
      id: 'rez_stim_guarana_shot',
      name: 'Guarana-Nachtschicht-Shot',
      domain: 'mafia',
      q: 0,
      r: 0,
      tileKind: 'secret',
      cost: { eur: 2200000, rnd: 140, inf: 28 },
      prereq: ['rez_mafia_spezialgewuerz'],
      desc: 'Ein bitter-süßer Aufguss hält Fernfahrer und Nachtarbeiter bis zum Morgengrauen hellwach.',
      mods: { demand: 0.14, revenueMult: 0.11 },
      physics: { addiction: 8 },
    },
  },
  {
    pathId: 'path_stimulants',
    node: {
      id: 'rez_stim_kapsel_abo',
      name: 'Diskretes Nachschub-Abo',
      domain: 'mafia',
      q: 0,
      r: 0,
      tileKind: 'secret',
      cost: { eur: 2400000, rnd: 125, inf: 26 },
      prereq: ['rez_mafia_verschnitt'],
      desc: 'Neutrale Braunpakete liefern wöchentliche Hochkonzentrate ohne Absender direkt ins Büro.',
      mods: { revenueMult: 0.14, opCostMult: -0.06 },
    },
  },
  {
    pathId: 'path_stimulants',
    node: {
      id: 'rez_stim_wach_elixier',
      name: 'Dauerwach-Konzentrat',
      domain: 'mafia',
      q: 0,
      r: 0,
      tileKind: 'secret',
      cost: { eur: 9500000, rnd: 230, inf: 52 },
      prereq: ['rez_mafia_gold_extrakt'],
      desc: 'Ein einziger Löffel ersetzt drei Kannen Filterkaffee und sorgt für verlässliche Stammkundschaft.',
      mods: { demand: 0.18, revenueMult: 0.15 },
      physics: { addiction: 12 },
    },
  },

  // ── path_rats (+4 -> 18, breaks 4-node chain!) ────────────────────────
  {
    pathId: 'path_rats',
    node: {
      id: 'rez_rat_truffel_extrakt',
      name: 'Nacht-Trüffel-Essenz',
      domain: 'biologie',
      q: 0,
      r: 0,
      tileKind: 'secret',
      cost: { eur: 240000, rnd: 78, inf: 10 },
      prereq: ['rez_bio_truffel_fond'],
      desc: 'Flinke Spürnasen finden reife Knollen in Stadtparks, bevor ein einziger Händler wach ist.',
      mods: { revenueMult: 0.1, prestige: 8 },
    },
  },
  {
    pathId: 'path_rats',
    node: {
      id: 'rez_rat_kaese_fondue',
      name: 'Gereifte Keller-Käsebrühe',
      domain: 'biologie',
      q: 0,
      r: 0,
      tileKind: 'secret',
      cost: { eur: 780000, rnd: 120, inf: 18 },
      prereq: ['rez_bio_ratten_abschmeck'],
      desc: 'Die kleinen Feinschmecker sortieren seltene Rohmilchkäse nach Reifegrad auf die Stunde genau.',
      mods: { prestige: 12, revenueMult: 0.11 },
    },
  },
  {
    pathId: 'path_rats',
    node: {
      id: 'spc_rat_hauben_guide',
      name: 'Anonymer Keller-Restaurantführer',
      domain: 'biologie',
      q: 0,
      r: 0,
      tileKind: 'secret',
      cost: { eur: 480000, rnd: 40, inf: 48 },
      prereq: ['spc_bio_kritiker_vip'],
      desc: 'Ein begehrter Geheimtipp-Führer vergibt goldene Kellen und löst monatelange Wartelisten aus.',
      mods: { prestige: 14, infRate: 0.16 },
    },
  },
  {
    pathId: 'path_rats',
    node: {
      id: 'inf_rat_gewuerz_speicher',
      name: 'Untergrund-Gewürzgewölbe',
      domain: 'biologie',
      q: 0,
      r: 0,
      tileKind: 'secret',
      cost: { eur: 1800000, rnd: 115, inf: 24 },
      prereq: ['inf_bio_ratten_kanal'],
      desc: 'Trockene Gewölbekeller lagern kostbare Gewürzballen perfekt klimatisiert und vor fremden Blicken geschützt.',
      mods: { opCostMult: -0.1, prestige: 8 },
    },
  },

  // ── path_pyro (+3 -> 37, breaks all remaining 4-node lines!) ──────────
  {
    pathId: 'path_pyro',
    node: {
      id: 'inf_pyro_sauna_bistro',
      name: 'Dampfsauna-Suppenhaus',
      domain: 'pyro',
      q: 0,
      r: 0,
      tileKind: 'secret',
      cost: { eur: 5200000, rnd: 110, inf: 24 },
      prereq: ['inf_pyro_heiz_kessel_mobil'],
      desc: 'Aufguss mit Lorbeer-Sud verbindet Wellness-Hitze mit dampfenden Schüsseln in einem Gebäude.',
      mods: { demand: 0.14, prestige: 10 },
    },
  },
  {
    pathId: 'path_pyro',
    node: {
      id: 'rez_pyro_gluthitze_fond',
      name: 'Glutofen-Rauchfond',
      domain: 'pyro',
      q: 0,
      r: 0,
      tileKind: 'secret',
      cost: { eur: 6200000, rnd: 145, inf: 22 },
      prereq: ['rez_pyro_lava_fondu'],
      desc: 'Über offener Buchenholzglut eingekochter Fond liefert rauchige Tiefe bei extremer Schärfe.',
      mods: { prestige: 11, revenueMult: 0.12 },
      physics: { flammability: 8 },
    },
  },
  {
    pathId: 'path_pyro',
    node: {
      id: 'spc_pyro_grill_verband',
      name: 'Pyro-Gastronomie-Verband',
      domain: 'pyro',
      q: 0,
      r: 0,
      tileKind: 'secret',
      cost: { eur: 4800000, rnd: 42, inf: 64 },
      prereq: ['spc_pyro_eis_tourismus'],
      desc: 'Ein eigener Branchenverband erklärt offenes Flambieren am Tisch zum schützenswerten Kulturgut.',
      mods: { prestige: 10, infRate: 0.18 },
    },
  },

  // ── path_mining_boom (+1 -> 33, breaks remaining 4-node line!) ────────
  {
    pathId: 'path_mining_boom',
    node: {
      id: 'rez_exp_basalt_salz',
      name: 'Tiefen-Basaltsalz-Sud',
      domain: 'explosiv',
      q: 0,
      r: 0,
      tileKind: 'secret',
      cost: { eur: 7200000, rnd: 165, inf: 24 },
      prereq: ['rez_exp_spreng_knoblauch'],
      desc: 'Aus tiefen Stollen gefördertes Ur-Steinsalz gibt jeder Kessel-Charge eine markante Mineralnote.',
      mods: { prestige: 12, revenueMult: 0.13 },
    },
  },
];

/**
 * Handcrafted Dual-Prerequisite Cross-Path Convergence Upgrades.
 * Each sits in a strict 1-hex gap socket touching ONLY its two prerequisite upgrades
 * (one from each neighboring path) and ZERO other nodes anywhere on the map.
 */
interface ConvergenceTemplate {
  pairKey: string; // sorted `${pathA}|${pathB}`
  id: string;
  name: string;
  desc: string;
  preferredDomain?: DomainId;
  mods: SkillNodeData['mods'];
  physics?: SkillNodeData['physics'];
}

function pairKeyOf(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

const CONVERGENCE_TEMPLATES: ConvergenceTemplate[] = [
  // Starter <-> Starter (100% wholesome gastro/industrie copy, zero spoilers)
  {
    pairKey: pairKeyOf('path_ingredients', 'path_facilities'),
    id: 'rez_conv_ing_fac',
    name: 'Tageskessel-Speisekarte',
    desc: 'Frische Zutaten werden direkt auf die Kesselgröße deiner Standorte abgestimmt und ohne Reste ausgegeben.',
    preferredDomain: 'gastro',
    mods: { demand: 0.14, revenueMult: 0.1, prestige: 6 },
  },
  {
    pairKey: pairKeyOf('path_facilities', 'path_logistics'),
    id: 'inf_conv_fac_log',
    name: 'Direkt-Andock-Kessel',
    desc: 'Genormte Anschlüsse an Standorten und Transportern machen das Umfüllen sauber, heiß und minutenschnell.',
    preferredDomain: 'gastro',
    mods: { opCostMult: -0.1, expansionSpeed: 0.14 },
  },
  {
    pairKey: pairKeyOf('path_logistics', 'path_marketing'),
    id: 'spc_conv_log_mkt',
    name: 'Heiß-Garantie-Versprechen',
    desc: 'Pünktliche Lieferketten erlauben eine öffentliche Temperatur-Garantie, die neue Stammkunden überzeugt.',
    preferredDomain: 'gastro',
    mods: { demand: 0.12, prestige: 8, infRate: 0.1 },
  },
  {
    pairKey: pairKeyOf('path_ingredients', 'path_marketing'),
    id: 'spc_conv_ing_mkt',
    name: 'Herkunfts-Geschichten',
    desc: 'Jede Zutat bekommt eine eigene kleine Geschichte auf der Tageskarte und steigert Zahlungsbereitschaft spürbar.',
    preferredDomain: 'gastro',
    mods: { prestige: 10, revenueMult: 0.11 },
  },
  // Starter <-> Specialized (always stored in the specialized path & domain -> zero spoilers!)
  {
    pairKey: pairKeyOf('path_ingredients', 'path_chemistry'),
    id: 'rez_conv_ing_chem',
    name: 'Natur-Synthese-Abgleich',
    desc: 'Klassische Grundbrühen werden im Labor so fein nachjustiert, dass jede Charge exakt wie frisch gekocht schmeckt.',
    preferredDomain: 'industrie',
    mods: { demand: 0.15, revenueMult: 0.12, prestige: 6 },
  },
  {
    pairKey: pairKeyOf('path_facilities', 'path_pyro'),
    id: 'inf_conv_fac_pyro',
    name: 'Offene Flamm-Theken',
    desc: 'Feuerfeste Ausschanktheken verbinden Straßen-Gastronomie mit spektakulärer Hochtemperatur-Zubereitung.',
    preferredDomain: 'pyro',
    mods: { demand: 0.16, prestige: 10, revenueMult: 0.12 },
  },
  {
    pairKey: pairKeyOf('path_logistics', 'path_deepsea'),
    id: 'inf_conv_log_deep',
    name: 'Gezeiten-Kühlterminals',
    desc: 'Hafenlogistik und Hochsee-Kutter greifen nahtlos ineinander und drücken Frachtkosten über alle Küsten hinweg.',
    preferredDomain: 'tiefsee',
    mods: { opCostMult: -0.11, expansionSpeed: 0.16, revenueMult: 0.1 },
  },
  {
    pairKey: pairKeyOf('path_logistics', 'path_techbro'),
    id: 'inf_conv_log_tech',
    name: 'Prädiktive Kessel-Steuerung',
    desc: 'Echtzeit-Bestandsdaten steuern Lieferwagen und Abfüllstationen, bevor überhaupt eine Warteschlange entsteht.',
    preferredDomain: 'tech',
    mods: { opCostMult: -0.12, demand: 0.12, rndRate: 0.14 },
  },
  {
    pairKey: pairKeyOf('path_marketing', 'path_wellness_cult'),
    id: 'spc_conv_mkt_guru',
    name: 'Achtsame Marken-Jünger',
    desc: 'Klassische Kundenbindung verschmilzt mit täglichen Suppen-Ritualen zu einer außergewöhnlich treuen Anhängerschaft.',
    preferredDomain: 'guru',
    mods: { demand: 0.16, prestige: 12, infRate: 0.16 },
  },
  {
    pairKey: pairKeyOf('path_marketing', 'path_stimulants'),
    id: 'spc_conv_mkt_stim',
    name: 'Wachmacher-Mundpropaganda',
    desc: 'Gezielte Gratis-Kostproben am frühen Morgen sorgen dafür, dass ganze Büros nach mehr verlangen.',
    preferredDomain: 'mafia',
    mods: { demand: 0.18, revenueMult: 0.13 },
  },
  {
    pairKey: pairKeyOf('path_ingredients', 'path_rats'),
    id: 'rez_conv_ing_rats',
    name: 'Feinnasen-Vorauswahl',
    desc: 'Die wählerischen Nager prüfen jede Gemüsekiste vor dem Schneiden und sortieren nur die besten Aromaträger aus.',
    preferredDomain: 'biologie',
    mods: { prestige: 14, revenueMult: 0.14 },
  },
  {
    pairKey: pairKeyOf('path_facilities', 'path_military'),
    id: 'inf_conv_fac_mil',
    name: 'Zivil-Taktische Schnellkantinen',
    desc: 'Robuste Modul-Stände lassen sich binnen einer Stunde aufbauen und versorgen Großveranstaltungen wie ganze Garnisonen.',
    preferredDomain: 'militaer',
    mods: { expansionSpeed: 0.18, opCostMult: -0.1, demand: 0.12 },
  },
  // Specialized <-> Specialized
  {
    pairKey: pairKeyOf('path_chemistry', 'path_pyro'),
    id: 'rez_conv_chem_pyro',
    name: 'Thermo-Stabile Emulsion',
    desc: 'Spezial-Stabilisatoren verhindern das Ausflocken selbst bei extremen Flambier- und Kesseltemperaturen.',
    preferredDomain: 'pyro',
    mods: { revenueMult: 0.15, demand: 0.14 },
    physics: { stability: 8 },
  },
  {
    pairKey: pairKeyOf('path_chemistry', 'path_rats'),
    id: 'rez_conv_chem_rats',
    name: 'Sensorik-Labor-Abgleich',
    desc: 'Feine Nagernasen kalibrieren die Labor-Aromen präziser als jedes elektronische Messgerät.',
    preferredDomain: 'biologie',
    mods: { prestige: 14, rndRate: 0.16, revenueMult: 0.12 },
  },
  {
    pairKey: pairKeyOf('path_pyro', 'path_mining_boom'),
    id: 'inf_conv_pyro_mine',
    name: 'Hochofen-Wärmetauscher',
    desc: 'Schmelzwärme aus dem Tagebau hält riesige Suppenkessel fast zum Nulltarif dauerhaft am Sieden.',
    preferredDomain: 'explosiv',
    mods: { opCostMult: -0.14, revenueMult: 0.16 },
  },
  {
    pairKey: pairKeyOf('path_pyro', 'path_military'),
    id: 'spc_conv_pyro_mil',
    name: 'Allwetter-Heißrationen',
    desc: 'Selbstheizende Hochtemperatur-Brühen machen Wintermanöver erträglich und sichern langfristige Staatsaufträge.',
    preferredDomain: 'militaer',
    mods: { revenueMult: 0.16, demand: 0.14, infRate: 0.14 },
  },
  {
    pairKey: pairKeyOf('path_mining_boom', 'path_military'),
    id: 'inf_conv_mine_mil',
    name: 'Gepanzerte Kessel-Kolonnen',
    desc: 'Schwere Stollen-Technik und Feldlogistik verschmelzen zu unaufhaltsamen Versorgungszügen.',
    preferredDomain: 'militaer',
    mods: { expansionSpeed: 0.18, revenueMult: 0.15 },
  },
  {
    pairKey: pairKeyOf('path_military', 'path_space'),
    id: 'inf_conv_mil_space',
    name: 'Stratosphären-Versorgungskapseln',
    desc: 'Präzise Abwurfkapseln liefern kochend heiße Großportionen aus großer Höhe punktgenau ans Ziel.',
    preferredDomain: 'raumfahrt',
    mods: { expansionSpeed: 0.2, prestige: 14, revenueMult: 0.16 },
  },
  {
    pairKey: pairKeyOf('path_deepsea', 'path_military'),
    id: 'inf_conv_deep_mil',
    name: 'Hochsee-Versorgungsflotte',
    desc: 'Seetaugliche Kessel-Schiffe verbinden zivile Hafenrouten mit strategischer Fernversorgung.',
    preferredDomain: 'tiefsee',
    mods: { expansionSpeed: 0.18, revenueMult: 0.14, opCostMult: -0.09 },
  },
  {
    pairKey: pairKeyOf('path_deepsea', 'path_corporate'),
    id: 'spc_conv_deep_corp',
    name: 'Freihafen-Konzerncharta',
    desc: 'Internationale Seehandels-Sonderzonen verschaffen dem Konzern dauerhafte Zollvorteile auf allen Weltmeeren.',
    preferredDomain: 'tiefsee',
    mods: { revenueMult: 0.16, opCostMult: -0.12, infRate: 0.14 },
  },
  {
    pairKey: pairKeyOf('path_corporate', 'path_techbro'),
    id: 'spc_conv_corp_tech',
    name: 'Plattform-Lizenz-Monopol',
    desc: 'Konzernverträge und App-Ökosystem greifen ineinander und lenken jede Bestellung über deine eigene Kasse.',
    preferredDomain: 'tech',
    mods: { revenueMult: 0.18, infRate: 0.15, rndRate: 0.12 },
  },
  {
    pairKey: pairKeyOf('path_techbro', 'path_showbiz'),
    id: 'spc_conv_tech_show',
    name: 'Interaktive Livestream-Kessel',
    desc: 'Zuschauer stimmen per App in Echtzeit über Gewürze ab und verwandeln jede Mahlzeit in eine Show.',
    preferredDomain: 'medien',
    mods: { demand: 0.18, prestige: 12, infRate: 0.16 },
  },
  {
    pairKey: pairKeyOf('path_showbiz', 'path_wellness_cult'),
    id: 'spc_conv_show_guru',
    name: 'Erleuchtungs-Bühnentour',
    desc: 'Ausverkaufte Hallen verbinden Show-Inszenierung mit gemeinschaftlichem Löffel-Ritual.',
    preferredDomain: 'medien',
    mods: { demand: 0.18, prestige: 14, revenueMult: 0.14 },
  },
  {
    pairKey: pairKeyOf('path_wellness_cult', 'path_underworld'),
    id: 'spc_conv_guru_mafia',
    name: 'Diskrete Stiftungs-Kassen',
    desc: 'Gemeinnützige Stiftungsstrukturen und verschwiegene Finanzkanäle sichern erstaunlich ruhige Bilanzen.',
    preferredDomain: 'mafia',
    mods: { revenueMult: 0.18, opCostMult: -0.11 },
  },
  {
    pairKey: pairKeyOf('path_underworld', 'path_stimulants'),
    id: 'rez_conv_mafia_stim',
    name: 'Nachtclub-Sonderabfüllung',
    desc: 'Verschwiegene Hinterzimmer-Routen liefern hochkonzentrierte Wachmacher direkt an exklusive Nachtadressen.',
    preferredDomain: 'mafia',
    mods: { revenueMult: 0.2, demand: 0.16 },
  },
  {
    pairKey: pairKeyOf('path_stimulants', 'path_swarm'),
    id: 'rez_conv_stim_swarm',
    name: 'Nektar-Kurier-Schwarm',
    desc: 'Aromatische Konzentrate locken emsige Schwärme an, die jede Lieferung noch schneller ans Ziel tragen.',
    preferredDomain: 'biologie',
    mods: { expansionSpeed: 0.18, demand: 0.15, revenueMult: 0.14 },
  },
  {
    pairKey: pairKeyOf('path_rats', 'path_swarm'),
    id: 'inf_conv_rats_swarm',
    name: 'Untergrund-Bienenstock-Küche',
    desc: 'Ratten-Köche und fliegende Kuriere teilen sich perfekt eingespielte Übergabeschächte unter der Stadt.',
    preferredDomain: 'biologie',
    mods: { opCostMult: -0.13, prestige: 14, expansionSpeed: 0.16 },
  },
  {
    pairKey: pairKeyOf('path_underworld', 'path_swarm'),
    id: 'inf_conv_mafia_swarm',
    name: 'Lautlose Schwarm-Kuriere',
    desc: 'Statt auffälliger Lieferwagen transportieren unauffällige Natur-Kuriere sensible Ladungen über die Dächer.',
    preferredDomain: 'mafia',
    mods: { opCostMult: -0.12, expansionSpeed: 0.18, revenueMult: 0.15 },
  },
];

function roundNiceCost(val: number): number {
  if (val <= 0) return 0;
  if (val < 100) return Math.round(val / 5) * 5;
  if (val < 1000) return Math.round(val / 50) * 50;
  if (val < 10000) return Math.round(val / 500) * 500;
  if (val < 100000) return Math.round(val / 2500) * 2500;
  if (val < 1000000) return Math.round(val / 25000) * 25000;
  return Math.round(val / 250000) * 250000;
}

function trackPrefix(id: string): string {
  return id.slice(0, 4);
}

/**
 * Ensures every node inside a path forms a single clean rooted tree anchored at `anchorNodeId`,
 * applying semantic overrides first, preserving valid intra-path prereqs, and reattaching any
 * remaining orphans onto matching-track parents rather than arbitrary alphabetical order.
 */
function buildCleanIntraPathTree(
  rawNodes: SkillNodeData[],
  anchorNodeId: string,
  pathId: string,
  isStarterPath: boolean
): SkillNodeData[] {
  const idSet = new Set(rawNodes.map((n) => n.id));
  const sorted = [...rawNodes].sort((a, b) => {
    if (a.id === anchorNodeId) return -1;
    if (b.id === anchorNodeId) return 1;
    const ra = a.ring ?? 0;
    const rb = b.ring ?? 0;
    if (ra !== rb) return ra - rb;
    return a.id.localeCompare(b.id);
  });

  // Clean node copies (strip legacy cross-tab, revealCondition, hiddenIslandId, eventGate, unlockAnyOf)
  const nodes: SkillNodeData[] = sorted.map((n) => {
    const overrideParent = EXPLICIT_PREREQ_OVERRIDES[n.id];
    const initialPrereq =
      n.id === anchorNodeId
        ? []
        : overrideParent && idSet.has(overrideParent) && overrideParent !== n.id
        ? [overrideParent]
        : n.prereq.filter((p) => idSet.has(p) && p !== n.id);
    const costOverride = COST_OVERRIDES[n.id];
    const isBridge = n.id.includes('_br_') || n.tileKind === 'bridge';
    const cleanTileKind =
      n.id === anchorNodeId
        ? 'core'
        : isBridge
        ? 'bridge'
        : n.tileKind === 'core'
        ? 'standard'
        : n.tileKind ?? 'standard';
    const clean: SkillNodeData = {
      ...n,
      pathId,
      cost: costOverride
        ? {
            eur: costOverride.eur ?? n.cost.eur,
            rnd: costOverride.rnd ?? n.cost.rnd,
            inf: costOverride.inf ?? n.cost.inf,
          }
        : { ...n.cost },
      desc: DESC_OVERRIDES[n.id] ?? n.desc,
      prereq: initialPrereq,
      tileKind: cleanTileKind,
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

  // Re-attach any unreachable/orphan nodes onto a sensible node inside the SAME path
  const childCounts = new Map<string, number>();
  for (const n of nodes) {
    if (reachable.has(n.id)) {
      for (const p of n.prereq) {
        childCounts.set(p, (childCounts.get(p) ?? 0) + 1);
      }
    }
  }

  const unreachable = nodes.filter((n) => !reachable.has(n.id));
  for (const n of unreachable) {
    const origReachable = n.prereq.filter((p) => reachable.has(p));
    let parentId: string;
    if (origReachable.length > 0) {
      parentId = origReachable[0];
    } else {
      const nPrefix = trackPrefix(n.id);
      const candidates = Array.from(reachable)
        .map((rid) => byId.get(rid)!)
        .filter(Boolean)
        .sort((a, b) => {
          const sameTrackA = trackPrefix(a.id) === nPrefix || a.id === anchorNodeId ? 0 : 1;
          const sameTrackB = trackPrefix(b.id) === nPrefix || b.id === anchorNodeId ? 0 : 1;
          if (sameTrackA !== sameTrackB) return sameTrackA - sameTrackB;
          const degA = childCounts.get(a.id) ?? 0;
          const degB = childCounts.get(b.id) ?? 0;
          const capA = degA >= 3 ? 1 : 0;
          const capB = degB >= 3 ? 1 : 0;
          if (capA !== capB) return capA - capB;
          const ringDiffA = Math.abs((a.ring ?? 0) - Math.max(0, (n.ring ?? 0) - 1));
          const ringDiffB = Math.abs((b.ring ?? 0) - Math.max(0, (n.ring ?? 0) - 1));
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

  // Compute exact tree depth from anchor for decoupled costWeight & fogLookahead assignment
  const kidsMap = new Map<string, string[]>();
  for (const n of nodes) {
    for (const p of n.prereq) {
      const arr = kidsMap.get(p) ?? [];
      arr.push(n.id);
      kidsMap.set(p, arr);
    }
  }
  const depthMap = new Map<string, number>();
  const bfs: Array<[string, number]> = [[anchorNodeId, 0]];
  while (bfs.length > 0) {
    const [id, d] = bfs.shift()!;
    depthMap.set(id, d);
    for (const cid of kidsMap.get(id) ?? []) {
      bfs.push([cid, d + 1]);
    }
  }

  // Assign completely decoupled pricing (`costWeight`, `scalesWithLateGame`) and visibility (`fogLookahead`),
  // and remove the legacy `ring` field entirely.
  for (const n of nodes) {
    const depth = depthMap.get(n.id) ?? 0;
    const isEarlyStarter =
      isStarterPath && (pathId !== 'path_logistics' || EARLY_LOGISTICS_IDS.has(n.id));

    if (isEarlyStarter) {
      n.costWeight = 0;
      n.scalesWithLateGame = false;
      n.fogLookahead = depth >= 2 ? 2 : 1;
    } else if (pathId === 'path_logistics') {
      // Industrial logistics sub-branch inside starter logistics path
      const indDepth = Math.max(0, depth - 3);
      n.scalesWithLateGame = true;
      n.costWeight =
        n.tileKind === 'keystone' || indDepth >= 2 ? 2.4 : indDepth >= 1 ? 1.6 : 1.0;
      n.fogLookahead = 2;
    } else {
      // Specialized unlockable path: smooth progression weight by actual path depth (never legacy ring 7/8!)
      n.scalesWithLateGame = true;
      n.costWeight =
        n.tileKind === 'keystone' || depth >= 4 ? 2.4 : depth >= 2 ? 1.6 : 1.0;
      n.fogLookahead = 2;
    }

    delete n.ring;
    delete n.ringCostWeight;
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
    arr.sort((a, b) => a.cost.eur - b.cost.eur || a.id.localeCompare(b.id));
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

  // Inject brand-new intra-path upgrades enriching smaller paths and breaking linear chains
  for (const extra of EXTRA_INTRA_PATH_NODES) {
    const list = grouped.get(extra.pathId);
    if (!list) throw new Error(`Unknown pathId for extra node ${extra.node.id}: ${extra.pathId}`);
    list.push({ ...extra.node, cost: { ...extra.node.cost }, prereq: [...extra.node.prereq] });
  }

  // Build clean local trees & compute local hex layouts
  const builtPaths: UpgradePathDef[] = [];
  for (const bp of PATH_BLUEPRINTS) {
    const rawNodes = grouped.get(bp.id) ?? [];
    if (rawNodes.length === 0) throw new Error(`Path ${bp.id} has 0 nodes`);
    if (!rawNodes.some((n) => n.id === bp.anchorNodeId)) {
      throw new Error(`Anchor ${bp.anchorNodeId} not found in path ${bp.id}`);
    }

    const cleanNodes = buildCleanIntraPathTree(
      rawNodes,
      bp.anchorNodeId,
      bp.id,
      Boolean(bp.starter)
    );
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

  // Pack the 4 starter paths tightly into 4 quadrants around (0, 0) with strict 1-hex gap (minHexGap = 2)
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
    for (let dist = 1.5; dist <= 22 && !placed; dist += 0.5) {
      for (const jitterDeg of [0, 5, -5, 10, -10, 15, -15]) {
        const a = rad + (jitterDeg * Math.PI) / 180;
        const [sq, sr] = xyToNearestAxial(Math.cos(a) * dist, Math.sin(a) * dist);
        if (hasIslandClearance(placedNodes, p.nodes, sq, sr, 2)) {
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
    if (!placed) throw new Error(`Failed to pack starter path ${p.id}`);
  }

  // Pack the 14 unlockable paths tightly around the starter core with strict 1-hex gap (minHexGap = 2)
  for (const p of builtPaths.filter((x) => !x.starter)) {
    const bp = PATH_BLUEPRINTS.find((x) => x.id === p.id)!;
    const deg = bp.angleDeg ?? 0;
    const rad = (deg * Math.PI) / 180;
    let placed = false;

    for (let dist = 5.5; dist <= 44 && !placed; dist += 0.5) {
      for (const jitterDeg of [0, 4, -4, 8, -8, 12, -12, 16, -16]) {
        const a = rad + (jitterDeg * Math.PI) / 180;
        const [sq, sr] = xyToNearestAxial(Math.cos(a) * dist, Math.sin(a) * dist);
        if (hasIslandClearance(placedNodes, p.nodes, sq, sr, 2)) {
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

  // Inward compaction pass: pull each path as close to center as possible while preserving strict minHexGap = 2
  // so gaps between neighboring paths stay crisp and compact without EVER touching.
  for (let pass = 0; pass < 6; pass++) {
    let movedAny = false;
    for (const p of builtPaths) {
      const otherNodes = builtPaths.filter((o) => o.id !== p.id).flatMap((o) => o.nodes);
      const b = getBounds(p.nodes);
      const curDist = Math.hypot(b.cx, b.cy);
      if (curDist < 1.0) continue;

      let bestShift: [number, number] | null = null;
      let bestDist = curDist - 0.15;
      for (const [dq, dr] of HEX_DIRS) {
        if (!hasIslandClearance(otherNodes, p.nodes, dq, dr, 2)) continue;
        const [dx, dy] = axialToXY(dq, dr);
        const nd = Math.hypot(b.cx + dx, b.cy + dy);
        if (nd < bestDist) {
          bestDist = nd;
          bestShift = [dq, dr];
        }
      }
      if (bestShift) {
        for (const n of p.nodes) {
          n.q += bestShift[0];
          n.r += bestShift[1];
        }
        movedAny = true;
      }
    }
    if (!movedAny) break;
  }

  // ---- STRICT 2-NEIGHBOR CROSS-PATH CONVERGENCE UPGRADES ----
  // Place handcrafted dual-prerequisite upgrades ONLY in empty 1-hex gap cells (q, r)
  // whose ENTIRE set of adjacent occupied hexes (hexDist === 1) across the whole canvas
  // is EXACTLY two nodes [nodeA, nodeB] from two different paths!
  const pathById = new Map(builtPaths.map((p) => [p.id, p]));
  const templateByPair = new Map(CONVERGENCE_TEMPLATES.map((t) => [t.pairKey, t]));
  const convergenceNodes: SkillNodeData[] = [];
  const usedPairs = new Set<string>();

  const getAllCurrentNodes = (): SkillNodeData[] => builtPaths.flatMap((p) => p.nodes);

  // Build candidate map of empty cells adjacent to occupied nodes
  const allBaseNodes = getAllCurrentNodes();
  const baseCoordMap = new Map<string, SkillNodeData>();
  for (const n of allBaseNodes) baseCoordMap.set(`${n.q},${n.r}`, n);

  const emptyCandidates = new Map<string, { q: number; r: number }>();
  for (const n of allBaseNodes) {
    for (const [dq, dr] of HEX_DIRS) {
      const cq = n.q + dq;
      const cr = n.r + dr;
      const key = `${cq},${cr}`;
      if (!baseCoordMap.has(key) && !emptyCandidates.has(key)) {
        emptyCandidates.set(key, { q: cq, r: cr });
      }
    }
  }

  interface SocketCandidate {
    q: number;
    r: number;
    nodeA: SkillNodeData;
    nodeB: SkillNodeData;
    pairKey: string;
    score: number;
  }

  const socketsByPair = new Map<string, SocketCandidate[]>();
  for (const { q, r } of emptyCandidates.values()) {
    const neighbors: SkillNodeData[] = [];
    for (const [dq, dr] of HEX_DIRS) {
      const hit = baseCoordMap.get(`${q + dq},${r + dr}`);
      if (hit) neighbors.push(hit);
    }
    if (neighbors.length !== 2) continue;
    const [a, b] = neighbors;
    if (!a.pathId || !b.pathId || a.pathId === b.pathId) continue;
    // Prefer non-anchor nodes when possible, and ensure a template exists
    const pk = pairKeyOf(a.pathId, b.pathId);
    if (!templateByPair.has(pk)) continue;
    // Score sockets: prefer non-anchors, similar cost tiers, and mid-tier progression
    const anchorPenalty = (a.prereq.length === 0 ? 50 : 0) + (b.prereq.length === 0 ? 50 : 0);
    const costRatio =
      Math.max(a.cost.eur, b.cost.eur, 1) / Math.max(Math.min(a.cost.eur, b.cost.eur), 1);
    const score = anchorPenalty + Math.log10(costRatio) * 10 + Math.abs(q) * 0.01 + Math.abs(r) * 0.01;
    const arr = socketsByPair.get(pk) ?? [];
    arr.push({ q, r, nodeA: a, nodeB: b, pairKey: pk, score });
    socketsByPair.set(pk, arr);
  }

  // Sort pair placement order deterministically (starter-starter first, then specialized)
  const orderedPairs = Array.from(socketsByPair.keys()).sort((pkA, pkB) => {
    const tA = templateByPair.get(pkA)!;
    const tB = templateByPair.get(pkB)!;
    return CONVERGENCE_TEMPLATES.indexOf(tA) - CONVERGENCE_TEMPLATES.indexOf(tB);
  });

  for (const pk of orderedPairs) {
    if (usedPairs.has(pk)) continue;
    const tpl = templateByPair.get(pk)!;
    const cands = (socketsByPair.get(pk) ?? []).sort((x, y) => x.score - y.score);

    for (const sock of cands) {
      // Ensure this convergence hex does NOT touch any previously placed convergence hex
      const touchesConv = convergenceNodes.some((cn) => hexDist(cn.q, cn.r, sock.q, sock.r) < 2);
      if (touchesConv) continue;
      // Double-check exact 2 neighbors against ALL currently placed nodes
      const allNow = getAllCurrentNodes();
      const exactNeighbors = allNow.filter((n) => hexDist(n.q, n.r, sock.q, sock.r) === 1);
      if (exactNeighbors.length !== 2) continue;

      const pA = pathById.get(sock.nodeA.pathId!)!;
      const pB = pathById.get(sock.nodeB.pathId!)!;
      // Always attach starter<->unlockable convergence to the UNLOCKABLE path (zero spoilers!)
      const hostPath =
        pA.starter && !pB.starter
          ? pB
          : !pA.starter && pB.starter
          ? pA
          : pA.id < pB.id
          ? pA
          : pB;

      const eur = roundNiceCost(Math.max(sock.nodeA.cost.eur, sock.nodeB.cost.eur) * 1.25);
      const rnd = Math.max(
        6,
        roundNiceCost(Math.max(sock.nodeA.cost.rnd, sock.nodeB.cost.rnd) * 1.15)
      );
      const inf = roundNiceCost(Math.max(sock.nodeA.cost.inf, sock.nodeB.cost.inf) * 1.1);
      const maxWeight = Math.max(sock.nodeA.costWeight ?? 0, sock.nodeB.costWeight ?? 0);
      const bothStarter = Boolean(pA.starter && pB.starter);

      const convNode: SkillNodeData = {
        id: tpl.id,
        name: tpl.name,
        domain: tpl.preferredDomain ?? hostPath.legacyDomain ?? sock.nodeA.domain,
        pathId: hostPath.id,
        q: sock.q,
        r: sock.r,
        tileKind: 'bridge',
        cost: { eur, rnd, inf },
        prereq: [sock.nodeA.id, sock.nodeB.id],
        desc: tpl.desc,
        mods: tpl.mods,
        ...(tpl.physics ? { physics: tpl.physics } : {}),
        costWeight: bothStarter ? 0 : Math.max(1.0, maxWeight),
        scalesWithLateGame: !bothStarter,
        fogLookahead: 2,
      };

      hostPath.nodes.push(convNode);
      convergenceNodes.push(convNode);
      usedPairs.add(pk);
      break;
    }
  }

  // ---- FINAL GLOBAL VERIFICATION ----
  const allNodes = builtPaths.flatMap((p) => p.nodes);
  const idSet = new Set<string>();
  const posMap = new Map<string, SkillNodeData>();
  const byId = new Map(allNodes.map((n) => [n.id, n]));

  for (const n of allNodes) {
    if (idSet.has(n.id)) throw new Error(`Duplicate node ID: ${n.id}`);
    idSet.add(n.id);
    const key = `${n.q},${n.r}`;
    if (posMap.has(key)) throw new Error(`Hex collision at ${key}: ${posMap.get(key)!.id} vs ${n.id}`);
    posMap.set(key, n);
  }

  const allEdges: Array<{ from: SkillNodeData; to: SkillNodeData }> = [];
  let maxDist = 0;
  for (const n of allNodes) {
    for (const pid of n.prereq) {
      const parent = byId.get(pid);
      if (!parent) throw new Error(`Missing prereq ${pid} for ${n.id}`);
      const isCrossPath = parent.pathId !== n.pathId;
      if (isCrossPath && n.prereq.length < 2) {
        throw new Error(`Single-prereq cross-path edge not allowed: ${n.id} -> ${pid}`);
      }
      const d = hexDist(parent.q, parent.r, n.q, n.r);
      if (d > maxDist) maxDist = d;
      if (d > 2) throw new Error(`Edge too long (${d}): ${parent.id} -> ${n.id}`);
      if (isCrossPath && d !== 1) {
        throw new Error(`Convergence edge must be hexDist === 1 (${d}): ${parent.id} -> ${n.id}`);
      }
      allEdges.push({ from: parent, to: n });
    }
  }

  // STRICT NON-TOUCHING INVARIANT:
  // 1) No two nodes from different paths may touch (hexDist === 1) UNLESS one is in the other's prereq!
  // 2) Any dual-prereq convergence node may ONLY touch nodes that are in its prereq!
  const convIdSet = new Set(convergenceNodes.map((c) => c.id));
  for (let i = 0; i < allNodes.length; i++) {
    const a = allNodes[i];
    for (let j = i + 1; j < allNodes.length; j++) {
      const b = allNodes[j];
      if (hexDist(a.q, a.r, b.q, b.r) !== 1) continue;
      const linked = a.prereq.includes(b.id) || b.prereq.includes(a.id);
      if (a.pathId !== b.pathId && !linked) {
        throw new Error(`Illegal inter-path touch: ${a.id} (${a.pathId}) touches ${b.id} (${b.pathId})`);
      }
      if ((convIdSet.has(a.id) || convIdSet.has(b.id)) && !linked) {
        throw new Error(`Convergence node touches non-prereq neighbor: ${a.id} <-> ${b.id}`);
      }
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
    version: '5.5',
    coordinateSystem: 'axial_hex_1tab',
    totalNodes: allNodes.length,
    totalPaths: builtPaths.length,
    basePhysics: rezeptRaw.basePhysics,
    paths: builtPaths,
  };

  fs.writeFileSync(path.join(DATA_DIR, 'paths_tree.json'), JSON.stringify(out, null, 2) + '\n', 'utf8');

  console.log(`SUCCESS: Generated src/data/paths_tree.json`);
  console.log(`  Paths: ${builtPaths.length} (${builtPaths.filter((p) => p.starter).length} starter, ${builtPaths.filter((p) => !p.starter).length} unlockable)`);
  console.log(`  Nodes: ${allNodes.length} (+${EXTRA_INTRA_PATH_NODES.length} intra-path, +${convergenceNodes.length} dual-prereq convergence) | Edges: ${allEdges.length} | Max edge dist: ${maxDist} | Crossings: ${crossings}`);
  for (const cn of convergenceNodes) {
    console.log(`  [CONV] ${cn.id} (${cn.name}) @ (${cn.q},${cn.r}) <= ${cn.prereq.join(' + ')}`);
  }
  for (const p of builtPaths) {
    const anchor = p.nodes.find((n) => n.prereq.length === 0)!;
    console.log(`  - ${p.id.padEnd(20)} ${String(p.nodes.length).padStart(2)} nodes | starter=${Boolean(p.starter)} | anchor=${anchor.id} @ (${anchor.q},${anchor.r})`);
  }
}

main();
