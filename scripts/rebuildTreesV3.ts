import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type {
  DomainId,
  SkillNodeData,
  SynergiesAndTagsData,
  SynergyDef,
  SystemTagDef,
  TabId,
  TreeData,
} from '../src/types/game';

const DATA_DIR = path.resolve('src/data');
const ORIG_REF = 'a610335';

const HEX_DIRS: Array<[number, number]> = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

const SECRET_DOMAINS: DomainId[] = [
  'mafia',
  'militaer',
  'biologie',
  'guru',
  'raumfahrt',
  'pyro',
  'explosiv',
];

function hexDist(q1: number, r1: number, q2: number, r2: number): number {
  const dq = q1 - q2;
  const dr = r1 - r2;
  return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
}

function keyOf(q: number, r: number): string {
  return `${q},${r}`;
}

function axialToCartesian(q: number, r: number): [number, number] {
  return [q + r * 0.5, (r * Math.sqrt(3)) / 2];
}

function angleOf(q: number, r: number): number {
  const [x, y] = axialToCartesian(q, r);
  return Math.atan2(y, x);
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

// Fix 1.1: Remove misleading secret tags from harmless core gastro nodes
const TAG_OVERRIDES: Record<string, string[]> = {
  spc_lifestyle_mag: ['medien_kontrolle'],
  inf_tee_bar: ['gourmet_status'],
  inf_hinterhof_lager: [],
  spc_tech_messe: [],
  spc_uni_kooperation: [],
  inf_bio_kompost: [],
};

// Fix 3: Explicit semantic tier overrides (0..6) for logical progression
const SEMANTIC_TIER_OVERRIDES: Record<string, number> = {
  // Core Rezept
  rez_gemuesebruehe: 0,
  rez_ind_hefeextrakt: 3,
  rez_ind_ultrahoch: 4,
  rez_ind_ewig_haltbar: 5,
  // Core Infrastruktur
  inf_stand: 0,
  inf_dreirad: 1,
  inf_foodtruck: 1,
  inf_bistro: 2,
  inf_kuehl_lkw: 2,
  inf_zentralkueche: 2,
  inf_franchise_handbuch: 2,
  inf_ind_grosskueche: 3,
  inf_ind_kuehlhafen: 3,
  inf_ind_frachtschiff: 4,
  inf_ind_auto_franchise: 4,
  inf_ind_flugzeug: 5,
  inf_ind_trinkwasser: 6,
  // Core Specials
  spc_start_flyer: 0,
  spc_lokal_pr: 1,
  spc_social_media: 1,
  spc_hygiene_kurs: 1,
  spc_ind_lobby: 3,
  spc_ind_suopdeutsche: 4,
  spc_ind_medien_monopol: 5,
  // Mafia ordering (truck cheap -> tunnel empire -> subs outer!)
  inf_mafia_nacht_lkw: 3,
  inf_mafia_hinterzimmer: 3,
  inf_mafia_keller_tunnel: 4,
  inf_mafia_waschsalon: 4,
  inf_mafia_uboote: 5,
  inf_mafia_tunnel_imperium: 6,
};

// Explicit semantic parent hints so key chains ALWAYS make logical sense
const PREFERRED_PARENT: Record<string, string> = {
  inf_ind_auto_franchise: 'inf_franchise_handbuch',
  inf_ind_frachtschiff: 'inf_ind_kuehlhafen',
  inf_ind_flugzeug: 'inf_ind_frachtschiff',
  inf_ind_trinkwasser: 'inf_ind_flugzeug',
  rez_ind_ewig_haltbar: 'rez_ind_ultrahoch',
  spc_ind_suopdeutsche: 'spc_ind_lobby',
  spc_ind_medien_monopol: 'spc_ind_suopdeutsche',
};

// Realistic v3.1 building costs
const V3_FACILITY_COSTS: Record<string, { buildCostEur: number; upkeepEur: number }> = {
  stand: { buildCostEur: 1500, upkeepEur: 48 },
  dreirad: { buildCostEur: 4500, upkeepEur: 110 },
  foodtruck: { buildCostEur: 12000, upkeepEur: 260 },
  bistro: { buildCostEur: 18000, upkeepEur: 380 },
  diner: { buildCostEur: 55000, upkeepEur: 950 },
  flagship: { buildCostEur: 120000, upkeepEur: 1950 },
  drivethru: { buildCostEur: 165000, upkeepEur: 2400 },
  megakuppel: { buildCostEur: 850000, upkeepEur: 9500 },
  feldkueche: { buildCostEur: 95000, upkeepEur: 1600 },
  kaserne: { buildCostEur: 280000, upkeepEur: 3400 },
  bunker: { buildCostEur: 1500000, upkeepEur: 14000 },
  tempel: { buildCostEur: 450000, upkeepEur: 2800 },
  mondkantine: { buildCostEur: 450000000, upkeepEur: 950000 },
};

// Spoiler-free rewrites for core gastro/industrie descriptions
const SPOILER_FREE_DESCS: Record<string, string> = {
  inf_tee_bar: 'Entschleunigtes Ambiente mit warmen Kräuterbrühen für längere Verweildauer.',
  inf_vakuum_pack: 'Hochstabile Vakuumverpackung für lange Transportwege und Krisenlagerung.',
  spc_kantine_deal: 'Erschließt Ausschreibungen für Schulen, Universitäten und Behördenkantinen.',
  spc_tech_messe: 'Kontakte zu Lebensmitteltechnikern, Ingenieuren und Verpackungszulieferern.',
  spc_ind_lobby: 'Bündelt die Interessen der Nahrungsmittelbranche gegenüber Regulierungsbehörden.',
};

// Semantic tier pricing table (EUR) — strictly monotonic by domain & semanticTier!
const TIER_PRICE: Record<DomainId, Record<number, number>> = {
  gastro: { 0: 350, 1: 1200, 2: 6500, 3: 28000, 4: 85000, 5: 180000, 6: 350000 },
  industrie: { 0: 15000, 1: 22000, 2: 42000, 3: 110000, 4: 480000, 5: 2200000, 6: 6500000 },
  biologie: { 3: 55000, 4: 260000, 5: 1400000, 6: 6500000 },
  guru: { 3: 60000, 4: 290000, 5: 1600000, 6: 7200000 },
  mafia: { 3: 140000, 4: 680000, 5: 3800000, 6: 18000000 },
  pyro: { 3: 180000, 4: 650000, 5: 2600000, 6: 9500000 },
  explosiv: { 3: 240000, 4: 1100000, 5: 5500000, 6: 20000000 },
  militaer: { 3: 550000, 4: 2400000, 5: 12000000, 6: 48000000 },
  raumfahrt: { 3: 5500000, 4: 28000000, 5: 95000000, 6: 260000000 },
  tiefsee: { 3: 95000, 4: 420000, 5: 2100000, 6: 8800000 },
  tech: { 3: 110000, 4: 480000, 5: 2400000, 6: 9600000 },
  medien: { 3: 90000, 4: 390000, 5: 1950000, 6: 8200000 },
};

const EXACT_PRICE_OVERRIDES: Record<string, number> = {
  rez_gemuesebruehe: 350,
  inf_stand: 350,
  spc_start_flyer: 350,
  inf_dreirad: 900,
  inf_foodtruck: 1800,
  inf_bistro: 4500,
  inf_kuehl_lkw: 5500,
  inf_zentralkueche: 18000,
  inf_franchise_handbuch: 24000,
  rez_ind_hefeextrakt: 75000,
  rez_ind_ultrahoch: 420000,
  rez_ind_ewig_haltbar: 1800000,
  inf_ind_kuehlhafen: 120000,
  inf_ind_grosskueche: 150000,
  inf_ind_frachtschiff: 380000,
  inf_ind_auto_franchise: 520000,
  inf_ind_flugzeug: 1900000,
  inf_ind_trinkwasser: 6500000,
  spc_lokal_pr: 850,
  spc_social_media: 1100,
  spc_ind_lobby: 140000,
  spc_ind_suopdeutsche: 950000,
  spc_ind_medien_monopol: 4800000,
  inf_mafia_nacht_lkw: 150000,
  inf_mafia_uboote: 5500000,
  inf_mafia_tunnel_imperium: 18500000,
  inf_raum_startplatz: 45000000,
  inf_raum_express_raketen: 120000000,
  inf_raum_raketen: 120000000,
  inf_raum_orbital_labor: 220000000,
  inf_raum_labor: 220000000,
  inf_raum_mond_kantine: 450000000,
};

function loadOriginalTree(fileName: string): Map<string, SkillNodeData> {
  const raw = execSync(`git show ${ORIG_REF}:src/data/${fileName}`, {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  const tree = JSON.parse(raw) as TreeData;
  return new Map(tree.nodes.map((n) => [n.id, n]));
}

// New Pyro & Explosiv nodes (6 per tab = 36 total)
const NEW_NODES: Record<TabId, SkillNodeData[]> = {
  rezept: [
    {
      id: 'rez_pyro_flambier',
      domain: 'pyro',
      ring: 3,
      q: 0,
      r: 0,
      name: 'Flambier- & Brand-Brühe',
      cost: { eur: 180000, rnd: 24, inf: 8 },
      prereq: [],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      physics: { flammability: 25, stability: -5, shelfLifeDays: 8 },
      mods: { revenueMult: 0.08, prestige: 4 },
      tags: ['pyro_treibstoff'],
      desc: 'Hochprozentige Chili-Öl-Reduktion mit Flammpunkt unter 40 °C. Wärmt ohne externe Energiequelle.',
    },
    {
      id: 'rez_pyro_chili_oel',
      domain: 'pyro',
      ring: 4,
      q: 0,
      r: 0,
      name: 'Capsaicin-Öl-Extrakt',
      cost: { eur: 450000, rnd: 35, inf: 12 },
      prereq: ['rez_pyro_flambier'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      physics: { flammability: 20, addiction: 8 },
      mods: { revenueMult: 0.06, demand: 6 },
      tags: ['pyro_treibstoff'],
      desc: 'Konzentriertes Würzöl mit extremem Brennwert für polare Standorte und Thermoprozesse.',
    },
    {
      id: 'rez_pyro_katalysator',
      domain: 'pyro',
      ring: 4,
      q: 0,
      r: 0,
      name: 'Emulsions-Katalysator',
      cost: { eur: 1200000, rnd: 50, inf: 18 },
      prereq: ['rez_pyro_chili_oel'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      physics: { flammability: 15, stability: 10 },
      mods: { opCostMult: -0.05 },
      tags: ['pyro_treibstoff'],
      desc: 'Stabilisiert die brennbare Emulsion für sicheren Tanktransport und industrielle Befeuerung.',
    },
    {
      id: 'rez_pyro_brand_gulasch',
      domain: 'pyro',
      ring: 5,
      q: 0,
      r: 0,
      name: 'Taktisches Brand-Gulasch',
      cost: { eur: 2800000, rnd: 65, inf: 26 },
      prereq: ['rez_pyro_katalysator'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      physics: { flammability: 15, nutrition: 10 },
      mods: { revenueMult: 0.09 },
      tags: ['pyro_treibstoff'],
      desc: 'Hochkalorische Spezialration mit extremer Heizleistung für Krisen- und Feldoperationen.',
    },
    {
      id: 'rez_pyro_brennwert',
      domain: 'pyro',
      ring: 5,
      q: 0,
      r: 0,
      name: 'Maximaler Brennwert',
      cost: { eur: 6500000, rnd: 80, inf: 35 },
      prereq: ['rez_pyro_brand_gulasch'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      physics: { flammability: 20, stability: 8 },
      mods: { opCostMult: -0.08, spoilageReduction: 12 },
      tags: ['pyro_treibstoff'],
      desc: 'Verwandelt überschüssige Restbrühen verlustfrei in energiedichten Bio-Kraftstoff.',
    },
    {
      id: 'rez_pyro_raketentreibstoff',
      domain: 'pyro',
      ring: 6,
      q: 0,
      r: 0,
      name: 'Kryogener Suppen-Treibstoff',
      cost: { eur: 18000000, rnd: 110, inf: 45 },
      prereq: ['rez_pyro_brennwert'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      physics: { flammability: 15, stability: 15 },
      mods: { expansionSpeed: 20 },
      tags: ['pyro_treibstoff', 'raumfahrt_kompatibel'],
      desc: 'Hochdichter Flüssig-Treibstoff auf Brühenbasis. Senkt Bau- und Startkosten der Raumfahrt um 60 %.',
    },
    {
      id: 'rez_exp_ueberdruck',
      domain: 'explosiv',
      ring: 3,
      q: 0,
      r: 0,
      name: 'Überdruck-Konserve',
      cost: { eur: 220000, rnd: 28, inf: 10 },
      prereq: [],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      physics: { stability: 12, flammability: 10, shelfLifeDays: 25 },
      mods: { spoilageReduction: 8 },
      tags: ['erz_abbau'],
      desc: 'Hermetisch versiegelte Druckdosen aus dem Vorfall in Lagerhalle 4. Überraschend wirkungsvoll gegen Gestein.',
    },
    {
      id: 'rez_exp_spreng_bouillon',
      domain: 'explosiv',
      ring: 4,
      q: 0,
      r: 0,
      name: 'Spreng-Bouillon',
      cost: { eur: 600000, rnd: 40, inf: 14 },
      prereq: ['rez_exp_ueberdruck'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      physics: { stability: 8, flammability: 12 },
      mods: { fastFoodBreak: 8 },
      tags: ['erz_abbau'],
      desc: 'Standardisierte Emulsions-Ladung für den Tagebau und den schnellen Vortrieb durch Gebirgspässe.',
    },
    {
      id: 'rez_exp_nitrat_reduktion',
      domain: 'explosiv',
      ring: 4,
      q: 0,
      r: 0,
      name: 'Stickstoff-Reduktion',
      cost: { eur: 1500000, rnd: 55, inf: 22 },
      prereq: ['rez_exp_spreng_bouillon'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      physics: { stability: 10 },
      mods: { opCostMult: -0.06 },
      tags: ['erz_abbau'],
      desc: 'Präzise Fermentation erhöht die Sprengenergie pro Liter und senkt den Materialverbrauch.',
    },
    {
      id: 'rez_exp_form_ladung',
      domain: 'explosiv',
      ring: 5,
      q: 0,
      r: 0,
      name: 'Gerichtete Brühen-Ladung',
      cost: { eur: 3600000, rnd: 70, inf: 30 },
      prereq: ['rez_exp_nitrat_reduktion'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      physics: { stability: 12 },
      mods: { expansionSpeed: 14 },
      tags: ['erz_abbau', 'ruestung'],
      desc: 'Gezielte Druckwellen ermöglichen präzises Schachtsprengen und robuste Metallbearbeitung.',
    },
    {
      id: 'rez_exp_schmelz_fluss',
      domain: 'explosiv',
      ring: 5,
      q: 0,
      r: 0,
      name: 'Thermit-Schmelzfluss',
      cost: { eur: 8500000, rnd: 88, inf: 38 },
      prereq: ['rez_exp_form_ladung'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      physics: { flammability: 10, stability: 10 },
      mods: { opCostMult: -0.08 },
      tags: ['erz_abbau', 'robotik'],
      desc: 'Metallurgischer Flusszusatz für eigene Hochöfen und verlustfreie Stahlgewinnung.',
    },
    {
      id: 'rez_exp_stahl_kapsel',
      domain: 'explosiv',
      ring: 6,
      q: 0,
      r: 0,
      name: 'Hochfeste Legierungskapsel',
      cost: { eur: 22000000, rnd: 115, inf: 48 },
      prereq: ['rez_exp_schmelz_fluss'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      physics: { stability: 20, shelfLifeDays: 120 },
      mods: { revenueMult: 0.08, spoilageReduction: 15 },
      tags: ['ruestung', 'robotik'],
      desc: 'Unzerstörbare Verpackung für Industrie-, Militär- und Exportprojekte unter Extremdruck.',
    },
  ],
  infrastruktur: [
    {
      id: 'inf_pyro_brennkessel',
      domain: 'pyro',
      ring: 3,
      q: 0,
      r: 0,
      name: 'Sicherheits-Brennkessel',
      cost: { eur: 240000, rnd: 26, inf: 10 },
      prereq: [],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      mods: { opCostMult: -0.04 },
      tags: ['pyro_treibstoff'],
      desc: 'Explosionsgeschützte Kesselanlagen reduzieren Heizkosten und Brandrisiko in Großküchen.',
    },
    {
      id: 'inf_pyro_eis_schmelze',
      domain: 'pyro',
      ring: 4,
      q: 0,
      r: 0,
      name: 'Thermale Eis-Schmelzkanäle',
      cost: { eur: 950000, rnd: 42, inf: 18 },
      prereq: ['inf_pyro_brennkessel'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      mods: { expansionSpeed: 12, demand: 8 },
      tags: ['eis_schmelze', 'pyro_treibstoff'],
      desc: 'Schmilzt Packeis und Permafrost in Grönland, Island und Sibirien. Senkt Arktis-Baukosten um 75 %.',
    },
    {
      id: 'inf_pyro_polar_hafen',
      domain: 'pyro',
      ring: 4,
      q: 0,
      r: 0,
      name: 'Ganzjährige Polar-Häfen',
      cost: { eur: 2400000, rnd: 58, inf: 24 },
      prereq: ['inf_pyro_eis_schmelze'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      mods: { expansionSpeed: 15, spoilageReduction: 10 },
      tags: ['eis_schmelze'],
      desc: 'Eisfreie Häfen öffnen ganzjährige Nordrouten nach Grönland, Island und Sibirien.',
    },
    {
      id: 'inf_pyro_raffinerie',
      domain: 'pyro',
      ring: 5,
      q: 0,
      r: 0,
      name: 'Brühen-Raffinerie',
      cost: { eur: 4800000, rnd: 70, inf: 30 },
      prereq: ['inf_pyro_polar_hafen'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      mods: { opCostMult: -0.09, spoilageReduction: 14 },
      tags: ['pyro_treibstoff'],
      desc: 'Raffiniert überschüssige Suppe zu Bio-Diesel und Kerosin. Drückt globale Transportkosten deutlich.',
    },
    {
      id: 'inf_pyro_pipeline_heizung',
      domain: 'pyro',
      ring: 5,
      q: 0,
      r: 0,
      name: 'Beheizte Fern-Pipelines',
      cost: { eur: 10500000, rnd: 88, inf: 40 },
      prereq: ['inf_pyro_raffinerie'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      mods: { expansionSpeed: 18, opCostMult: -0.06 },
      tags: ['pyro_treibstoff', 'eis_schmelze'],
      desc: 'Transportiert heiße Brühe und Kraftstoff ganzjährig über Kontinente und Frostzonen.',
    },
    {
      id: 'inf_pyro_kryo_tanklager',
      domain: 'pyro',
      ring: 6,
      q: 0,
      r: 0,
      name: 'Kryo-Treibstoff-Tanklager',
      cost: { eur: 21000000, rnd: 112, inf: 48 },
      prereq: ['inf_pyro_pipeline_heizung'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      mods: { opCostMult: -0.07 },
      tags: ['pyro_treibstoff', 'raumfahrt_kompatibel'],
      desc: 'Lagert verflüssigten Suppen-Raketentreibstoff direkt neben Schwerlast- und Startanlagen.',
    },
    {
      id: 'inf_exp_tagebau',
      domain: 'explosiv',
      ring: 3,
      q: 0,
      r: 0,
      name: 'Spreng-Tagebau',
      cost: { eur: 350000, rnd: 30, inf: 12 },
      prereq: [],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      facilityTier: {
        key: 'spreng_tagebau',
        buildCostEur: 350000,
        capacity: 0,
        upkeepEur: 4200,
        reachRadius: 5,
        role: 'mine',
      },
      mods: { opCostMult: -0.03 },
      tags: ['erz_abbau'],
      desc: 'Fördert Eisen, Lithium und Seltene Erden direkt auf den Rohstoff-Hotspots der Weltkarte.',
    },
    {
      id: 'inf_exp_gebirgssprengung',
      domain: 'explosiv',
      ring: 4,
      q: 0,
      r: 0,
      name: 'Alpen- & Anden-Durchbruch',
      cost: { eur: 1400000, rnd: 46, inf: 20 },
      prereq: ['inf_exp_tagebau'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      mods: { expansionSpeed: 18, opCostMult: -0.05 },
      tags: ['erz_abbau'],
      desc: 'Senkt Baukosten und Lieferzeiten dauerhaft durch Alpen, Anden und Himalaya.',
    },
    {
      id: 'inf_exp_hochofen',
      domain: 'explosiv',
      ring: 4,
      q: 0,
      r: 0,
      name: 'Suppen-Hochofen',
      cost: { eur: 3200000, rnd: 64, inf: 28 },
      prereq: ['inf_exp_gebirgssprengung'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      facilityTier: {
        key: 'hochofen',
        buildCostEur: 1800000,
        capacity: 0,
        upkeepEur: 12000,
        reachRadius: 6,
        role: 'smelter',
      },
      mods: { opCostMult: -0.06 },
      tags: ['erz_abbau', 'robotik'],
      desc: 'Verhüttet geförderte Erze zu eigenem Baustahl – besonders günstig mit brennbarer Suppe.',
    },
    {
      id: 'inf_exp_roboter_fabrik',
      domain: 'explosiv',
      ring: 5,
      q: 0,
      r: 0,
      name: 'Autonome Roboter-Fabrik',
      cost: { eur: 7500000, rnd: 82, inf: 35 },
      prereq: ['inf_exp_hochofen'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      mods: { opCostMult: -0.18, expansionSpeed: 22 },
      tags: ['robotik'],
      desc: 'Fertigt autonome Küchen- und Lieferroboter aus eigenem Stahl. Senkt Personal- und Großbaukosten massiv.',
    },
    {
      id: 'inf_exp_schmiede',
      domain: 'explosiv',
      ring: 5,
      q: 0,
      r: 0,
      name: 'Verdeckte Rüstungsschmiede',
      cost: { eur: 14500000, rnd: 98, inf: 42 },
      prereq: ['inf_exp_roboter_fabrik'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      facilityTier: {
        key: 'ruestungsschmiede',
        buildCostEur: 8500000,
        capacity: 0,
        upkeepEur: 45000,
        reachRadius: 6,
        role: 'armory',
      },
      mods: { revenueMult: 0.08 },
      tags: ['ruestung'],
      desc: 'Fertigt Waffen, Panzerung und Sprengköpfe aus eigenem Stahl für verdeckte Großabnehmer.',
    },
    {
      id: 'inf_exp_bunker_werk',
      domain: 'explosiv',
      ring: 6,
      q: 0,
      r: 0,
      name: 'Unterirdisches Walzwerk',
      cost: { eur: 24000000, rnd: 118, inf: 52 },
      prereq: ['inf_exp_schmiede'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      mods: { opCostMult: -0.1, fastFoodBreak: 10 },
      tags: ['ruestung', 'robotik'],
      desc: 'Krisenfeste Tiefen-Industrie verdoppelt Stahl- und Waffenausstoß unter voller Abschirmung.',
    },
  ],
  specials: [
    {
      id: 'spc_pyro_feuerschau',
      domain: 'pyro',
      ring: 3,
      q: 0,
      r: 0,
      name: 'Flambier-Showküchen',
      cost: { eur: 160000, rnd: 22, inf: 12 },
      prereq: [],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      mods: { demand: 10, prestige: 6 },
      tags: ['pyro_treibstoff'],
      desc: 'Spektakuläre offene Flammen in ausgewählten Flagships ziehen kaufkräftige Kundschaft an.',
    },
    {
      id: 'spc_pyro_versicherung',
      domain: 'pyro',
      ring: 4,
      q: 0,
      r: 0,
      name: 'Spezial-Brandversicherung',
      cost: { eur: 480000, rnd: 32, inf: 18 },
      prereq: ['spc_pyro_feuerschau'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      riskMitigation: { targetPressure: 'hygieneDruck', factor: 0.25 },
      tags: ['pyro_treibstoff'],
      desc: 'Sichert thermochemische Anlagen gegen Zwischenfälle und mildert Aufsichtsdruck.',
    },
    {
      id: 'spc_pyro_wunder_schuessel',
      domain: 'pyro',
      ring: 4,
      q: 0,
      r: 0,
      name: 'Wunder der brennenden Schüssel',
      cost: { eur: 1400000, rnd: 48, inf: 28 },
      prereq: ['spc_pyro_versicherung'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      mods: { infRate: 0.2, demand: 12 },
      tags: ['pyro_treibstoff'],
      desc: 'Spektakuläre Flammenrituale verdoppeln die Anziehungskraft spiritueller Suppen-Zentren.',
    },
    {
      id: 'spc_pyro_arktispakt',
      domain: 'pyro',
      ring: 5,
      q: 0,
      r: 0,
      name: 'Arktis-Erschließungspakt',
      cost: { eur: 3600000, rnd: 65, inf: 35 },
      prereq: ['spc_pyro_wunder_schuessel'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      mods: { prestige: 8, expansionSpeed: 12 },
      tags: ['eis_schmelze'],
      desc: 'Verträge mit Polar-Gemeinden sichern eisfreie Lieferrouten und Exklusivkonzessionen.',
    },
    {
      id: 'spc_pyro_klima_lobby',
      domain: 'pyro',
      ring: 5,
      q: 0,
      r: 0,
      name: 'Abwärme-Schönrechner',
      cost: { eur: 8500000, rnd: 80, inf: 42 },
      prereq: ['spc_pyro_arktispakt'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      riskMitigation: { targetPressure: 'fahndungsDruck', factor: 0.22 },
      mods: { infRate: 0.15 },
      tags: ['eis_schmelze'],
      desc: 'Gutachten deklarieren die Eisschmelze als regionale Fernwärme-Initiative.',
    },
    {
      id: 'spc_pyro_ruestungs_fuel',
      domain: 'pyro',
      ring: 6,
      q: 0,
      r: 0,
      name: 'Taktik-Treibstoff-Lizenz',
      cost: { eur: 19500000, rnd: 105, inf: 55 },
      prereq: ['spc_pyro_klima_lobby'],
      secret: true,
      hiddenIslandId: 'H_PYRO',
      mods: { revenueMult: 0.1, infRate: 0.2 },
      tags: ['pyro_treibstoff', 'ruestung'],
      desc: 'Militär- und Raumfahrtbehörden zahlen Spitzenprämien für hochreinen Suppen-Treibstoff.',
    },
    {
      id: 'spc_exp_schuerfrechte',
      domain: 'explosiv',
      ring: 3,
      q: 0,
      r: 0,
      name: 'Konzessions-Schürfrechte',
      cost: { eur: 280000, rnd: 26, inf: 16 },
      prereq: [],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      mods: { infRate: 0.1 },
      tags: ['erz_abbau'],
      desc: 'Sichert exklusive Abbauflächen in erzreichen Regionen und schaltet die Rohstoff-Ansicht frei.',
    },
    {
      id: 'spc_exp_rohstoff_boerse',
      domain: 'explosiv',
      ring: 4,
      q: 0,
      r: 0,
      name: 'Metall- & Lithium-Handel',
      cost: { eur: 950000, rnd: 40, inf: 24 },
      prereq: ['spc_exp_schuerfrechte'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      mods: { revenueMult: 0.06, opCostMult: -0.04 },
      tags: ['erz_abbau'],
      desc: 'Monetarisiert überschüssige Erz- und Stahlförderung am Weltmarkt.',
    },
    {
      id: 'spc_exp_syndikat_waffen',
      domain: 'explosiv',
      ring: 4,
      q: 0,
      r: 0,
      name: 'Syndikats-Bewaffnung',
      cost: { eur: 3500000, rnd: 60, inf: 36 },
      prereq: ['spc_exp_rohstoff_boerse'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      mods: { fastFoodBreak: 20 },
      tags: ['ruestung'],
      desc: 'Liefert Ausrüstung an Hafen- und Stadtreviere. Zerschlägt lokale Fast-Food-Resistenz, erhöht aber Fahndungsdruck.',
    },
    {
      id: 'spc_exp_ruestungskonzern',
      domain: 'explosiv',
      ring: 5,
      q: 0,
      r: 0,
      name: 'Rüstungskonzern-Status',
      cost: { eur: 8500000, rnd: 78, inf: 48 },
      prereq: ['spc_exp_syndikat_waffen'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      riskMitigation: { targetPressure: 'fahndungsDruck', factor: 0.35 },
      mods: { revenueMult: 0.12, infRate: 0.25 },
      tags: ['ruestung'],
      desc: 'Macht den Konzern systemrelevant für Verteidigungsministerien – inkl. automatischem Staatsgeheimnis.',
    },
    {
      id: 'spc_exp_putsch',
      domain: 'explosiv',
      ring: 5,
      q: 0,
      r: 0,
      name: 'Operation Suppen-Putsch',
      cost: { eur: 18000000, rnd: 100, inf: 65 },
      prereq: ['spc_exp_ruestungskonzern'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      mods: { fastFoodBreak: 30, infRate: 0.3 },
      tags: ['ruestung', 'putsch_bereit'],
      desc: 'Ermöglicht regionale Machtübernahmen (0 % Steuer/Miete/Kontrolle) gegen internationale Schockwellen.',
    },
    {
      id: 'spc_exp_weltdiktatur',
      domain: 'explosiv',
      ring: 6,
      q: 0,
      r: 0,
      name: 'Welt-Suppen-Protektorat',
      cost: { eur: 25000000, rnd: 130, inf: 85 },
      prereq: ['spc_exp_putsch'],
      secret: true,
      hiddenIslandId: 'H_EXPLOSIV',
      mods: { demand: 25, fastFoodBreak: 40 },
      tags: ['putsch_bereit'],
      desc: 'Koordiniert alle regionalen Protektorate zum geheimen Alternativ-Sieg: Welt-Suppen-Diktatur.',
    },
  ],
};

function computeSemanticPrice(node: SkillNodeData, semanticTier: number): number {
  if (EXACT_PRICE_OVERRIDES[node.id] !== undefined) {
    return EXACT_PRICE_OVERRIDES[node.id];
  }
  const table = TIER_PRICE[node.domain];
  const clampedTier = Math.max(
    Math.min(...Object.keys(table).map(Number)),
    Math.min(6, semanticTier)
  );
  if (table[clampedTier] !== undefined) return table[clampedTier];
  // Small fallback interpolation
  return table[3] ?? 50000;
}

function layoutSemanticTree(
  nodes: SkillNodeData[],
  origMap: Map<string, SkillNodeData>
): SkillNodeData[] {
  const tierOf = new Map<string, number>();
  const origPrereqOf = new Map<string, string[]>();

  for (const n of nodes) {
    const orig = origMap.get(n.id);
    const semTier =
      SEMANTIC_TIER_OVERRIDES[n.id] ?? (orig ? orig.ring : n.ring);
    tierOf.set(n.id, semTier);
    origPrereqOf.set(n.id, orig ? [...(orig.prereq ?? [])] : [...(n.prereq ?? [])]);
    // Fix 1.1 tag cleanup
    if (TAG_OVERRIDES[n.id] !== undefined) {
      n.tags = [...TAG_OVERRIDES[n.id]];
    }
    if (SPOILER_FREE_DESCS[n.id]) {
      n.desc = SPOILER_FREE_DESCS[n.id];
    }
  }

  const coreNodes = nodes.filter((n) => n.domain === 'gastro' || n.domain === 'industrie');
  const coreIds = new Set(coreNodes.map((n) => n.id));

  // Strict semantic sort: Tier 0 -> 1 -> 2 -> 3 -> 4 -> 5 -> 6
  const coreOrder = [...coreNodes].sort((a, b) => {
    const ta = tierOf.get(a.id) ?? 0;
    const tb = tierOf.get(b.id) ?? 0;
    if (ta !== tb) return ta - tb;
    // Prefer gastro slightly before industrie within same tier
    if (a.domain !== b.domain) return a.domain === 'gastro' ? -1 : 1;
    // Guarantee inf_zentralkueche & inf_franchise_handbuch placed early in tier 2
    const prio = (id: string) =>
      id === 'inf_zentralkueche' || id === 'inf_franchise_handbuch' ? 0 : 1;
    const pa = prio(a.id);
    const pb = prio(b.id);
    if (pa !== pb) return pa - pb;
    return a.id.localeCompare(b.id);
  });

  const used = new Map<string, string>();
  const domainOfCell = new Map<string, string>();
  const placed = new Map<string, { q: number; r: number }>();

  const place = (node: SkillNodeData, q: number, r: number, groupKey: string) => {
    const k = keyOf(q, r);
    if (used.has(k)) throw new Error(`Collision placing ${node.id} at (${q},${r})`);
    used.set(k, node.id);
    domainOfCell.set(k, groupKey);
    placed.set(node.id, { q, r });
    node.q = q;
    node.r = r;
  };

  // --- 1. CORE PLACEMENT (strictly semanticTier-ordered from (0,0) outward) ---
  place(coreOrder[0], 0, 0, 'core');
  const coreParentMap = new Map<string, string>();

  for (let i = 1; i < coreOrder.length; i++) {
    const node = coreOrder[i];
    const semT = tierOf.get(node.id) ?? 1;

    // Candidate parents strictly from already placed lower-or-equal tier core nodes
    const pref = PREFERRED_PARENT[node.id];
    const origP = (origPrereqOf.get(node.id) ?? []).filter((p) => placed.has(p) && coreIds.has(p));

    const parentCandidates: string[] = [];
    if (pref && placed.has(pref) && coreIds.has(pref)) parentCandidates.push(pref);
    for (const p of origP) {
      if (!parentCandidates.includes(p)) parentCandidates.push(p);
    }

    // Fallback pool sorted by semantic tier proximity (prefer semT - 1!), same domain, outermost ring
    const allPlacedCore = Array.from(placed.keys())
      .filter((id) => coreIds.has(id))
      .sort((a, b) => {
        const ta = tierOf.get(a) ?? 0;
        const tb = tierOf.get(b) ?? 0;
        const na = coreNodes.find((x) => x.id === a)!;
        const nb = coreNodes.find((x) => x.id === b)!;
        const distA = Math.abs(ta - Math.max(0, semT - 1)) * 10 + (na.domain === node.domain ? 0 : 4);
        const distB = Math.abs(tb - Math.max(0, semT - 1)) * 10 + (nb.domain === node.domain ? 0 : 4);
        return distA - distB;
      });
    for (const id of allPlacedCore) {
      if (!parentCandidates.includes(id)) parentCandidates.push(id);
    }

    let chosenPid: string | null = null;
    let chosenPos: { q: number; r: number } | null = null;

    for (const pid of parentCandidates) {
      const p = placed.get(pid)!;
      let bestPos: { q: number; r: number; score: number } | null = null;
      for (const [dq, dr] of HEX_DIRS) {
        const nq = p.q + dq;
        const nr = p.r + dr;
        if (used.has(keyOf(nq, nr))) continue;
        const dCenter = hexDist(nq, nr, 0, 0);
        // Keep core compact and layer rings monotonically with semanticTier
        const targetRing = Math.min(4, Math.max(1, Math.round(semT * 0.72 + (node.domain === 'industrie' ? 0.5 : 0))));
        const score = Math.abs(dCenter - targetRing) * 2.5 + dCenter * 0.4;
        if (!bestPos || score < bestPos.score) {
          bestPos = { q: nq, r: nr, score };
        }
      }
      if (bestPos) {
        chosenPid = pid;
        chosenPos = { q: bestPos.q, r: bestPos.r };
        break;
      }
    }

    if (!chosenPid || !chosenPos) {
      throw new Error(`Could not place core node ${node.id}`);
    }
    place(node, chosenPos.q, chosenPos.r, 'core');
    coreParentMap.set(node.id, chosenPid);
  }

  // Finalize core prereqs (strictly hexDist === 1!) and restore semantic ring
  for (const node of coreNodes) {
    if (node.id === coreOrder[0].id) {
      node.prereq = [];
    } else {
      const assigned = coreParentMap.get(node.id)!;
      node.prereq = [assigned];
    }
    delete node.unlockAnyOf;
    delete node.secret;
    delete node.hiddenIslandId;
    delete node.eventGate;
    const semT = tierOf.get(node.id) ?? 0;
    node.ring = semT;
    node.cost.eur = computeSemanticPrice(node, semT);
  }

  // --- 2. SECRET ARMS (7 completely separated outward wedges, strictly semanticTier ascending) ---
  const corePerimeter: Array<{ id: string; q: number; r: number; ang: number; exit: [number, number] }> = [];
  for (const n of coreNodes) {
    const d0 = hexDist(n.q, n.r, 0, 0);
    let bestExit: [number, number] | null = null;
    let bestDist = d0;
    for (const [dq, dr] of HEX_DIRS) {
      const nq = n.q + dq;
      const nr = n.r + dr;
      if (used.has(keyOf(nq, nr))) continue;
      const nd = hexDist(nq, nr, 0, 0);
      if (nd > bestDist) {
        bestDist = nd;
        bestExit = [nq, nr];
      }
    }
    if (bestExit) {
      corePerimeter.push({
        id: n.id,
        q: n.q,
        r: n.r,
        ang: angleOf(bestExit[0], bestExit[1]),
        exit: bestExit,
      });
    }
  }
  corePerimeter.sort((a, b) => a.ang - b.ang);

  const usedAnchorIds = new Set<string>();
  const targetAngles = SECRET_DOMAINS.map(
    (_, idx) => -Math.PI + ((idx + 0.5) / SECRET_DOMAINS.length) * Math.PI * 2
  );

  SECRET_DOMAINS.forEach((dom, domIdx) => {
    const armNodes = nodes.filter((n) => n.domain === dom);
    if (armNodes.length === 0) return;

    const targetAng = targetAngles[domIdx];
    let anchor: (typeof corePerimeter)[number] | null = null;
    let bestAngDiff = Infinity;
    for (const cand of corePerimeter) {
      if (usedAnchorIds.has(cand.id)) continue;
      const [eq, er] = cand.exit;
      if (used.has(keyOf(eq, er))) continue;
      const touchesOtherArm = HEX_DIRS.some(([dq, dr]) => {
        const owner = domainOfCell.get(keyOf(eq + dq, er + dr));
        return owner !== undefined && owner !== 'core' && owner !== dom;
      });
      if (touchesOtherArm) continue;
      const ad = angleDiff(cand.ang, targetAng);
      if (ad < bestAngDiff) {
        bestAngDiff = ad;
        anchor = cand;
      }
    }
    if (!anchor) {
      for (const cand of corePerimeter) {
        const [eq, er] = cand.exit;
        if (used.has(keyOf(eq, er))) continue;
        const ad = angleDiff(cand.ang, targetAng);
        if (ad < bestAngDiff) {
          bestAngDiff = ad;
          anchor = cand;
        }
      }
    }
    if (!anchor) throw new Error(`No perimeter anchor found for ${dom}`);
    usedAnchorIds.add(anchor.id);

    // Strictly sort arm nodes by semanticTier ascending!
    const armIds = new Set(armNodes.map((n) => n.id));
    const orderedArm = [...armNodes].sort((a, b) => {
      const ta = tierOf.get(a.id) ?? 3;
      const tb = tierOf.get(b.id) ?? 3;
      if (ta !== tb) return ta - tb;
      return a.id.localeCompare(b.id);
    });

    const armParentMap = new Map<string, string>();
    const rayAng = angleOf(anchor.exit[0], anchor.exit[1]);
    place(orderedArm[0], anchor.exit[0], anchor.exit[1], dom);
    armParentMap.set(orderedArm[0].id, anchor.id);

    const canPlaceArmCell = (
      q: number,
      r: number,
      allowTouchCore: boolean,
      strictWedge: boolean
    ): boolean => {
      if (used.has(keyOf(q, r))) return false;
      if (hexDist(q, r, 0, 0) < hexDist(anchor!.exit[0], anchor!.exit[1], 0, 0)) return false;
      if (strictWedge && angleDiff(angleOf(q, r), rayAng) > 0.42) return false;
      for (const [dq, dr] of HEX_DIRS) {
        const owner = domainOfCell.get(keyOf(q + dq, r + dr));
        if (owner === undefined) continue;
        if (owner !== dom) {
          if (owner === 'core' && allowTouchCore) continue;
          return false;
        }
      }
      return true;
    };

    for (let i = 1; i < orderedArm.length; i++) {
      const node = orderedArm[i];
      const origParents = (origPrereqOf.get(node.id) ?? []).filter(
        (p) => placed.has(p) && armIds.has(p)
      );
      const allPlacedArm = Array.from(placed.keys()).filter((id) => armIds.has(id));
      const candidates = origParents.length > 0 ? origParents : allPlacedArm;

      let chosen: { pid: string; q: number; r: number; score: number } | null = null;
      const tryModes: Array<[boolean, boolean]> = [
        [false, true],
        [false, false],
        [true, false],
      ];

      for (const [allowCore, strictWedge] of tryModes) {
        for (const pid of candidates) {
          const p = placed.get(pid)!;
          for (const [dq, dr] of HEX_DIRS) {
            const nq = p.q + dq;
            const nr = p.r + dr;
            if (!canPlaceArmCell(nq, nr, allowCore, strictWedge)) continue;
            const ad = angleDiff(angleOf(nq, nr), rayAng);
            const dist0 = hexDist(nq, nr, 0, 0);
            const score = dist0 * 1.0 + ad * 9.5;
            if (!chosen || score < chosen.score) {
              chosen = { pid, q: nq, r: nr, score };
            }
          }
        }
        if (chosen) break;
        for (const pid of allPlacedArm) {
          const p = placed.get(pid)!;
          for (const [dq, dr] of HEX_DIRS) {
            const nq = p.q + dq;
            const nr = p.r + dr;
            if (!canPlaceArmCell(nq, nr, allowCore, strictWedge)) continue;
            const ad = angleDiff(angleOf(nq, nr), rayAng);
            const dist0 = hexDist(nq, nr, 0, 0);
            const score = dist0 * 1.0 + ad * 9.5;
            if (!chosen || score < chosen.score) {
              chosen = { pid, q: nq, r: nr, score };
            }
          }
        }
        if (chosen) break;
      }

      if (!chosen) {
        throw new Error(`Could not place secret arm node ${node.id} (${dom})`);
      }
      place(node, chosen.q, chosen.r, dom);
      armParentMap.set(node.id, chosen.pid);
    }

    // Rewrite prereqs strictly to hexDist === 1 & price strictly by semanticTier!
    for (const node of orderedArm) {
      const assigned = armParentMap.get(node.id)!;
      node.prereq = [assigned];
      delete node.unlockAnyOf;
      node.secret = true;
      if (!node.hiddenIslandId) node.hiddenIslandId = `H_${dom.toUpperCase()}`;
      const semT = Math.max(3, Math.min(6, tierOf.get(node.id) ?? 4));
      node.ring = semT;
      if (!node.id.includes('_pyro_') && !node.id.includes('_exp_')) {
        node.cost.eur = computeSemanticPrice(node, semT);
      } else if (EXACT_PRICE_OVERRIDES[node.id] !== undefined) {
        node.cost.eur = EXACT_PRICE_OVERRIDES[node.id];
      }
    }
  });

  // Update facility tier build/upkeep costs everywhere
  for (const n of nodes) {
    if (n.facilityTier && V3_FACILITY_COSTS[n.facilityTier.key]) {
      const ov = V3_FACILITY_COSTS[n.facilityTier.key];
      n.facilityTier.buildCostEur = ov.buildCostEur;
      n.facilityTier.upkeepEur = ov.upkeepEur;
    }
  }

  // Strict assertions: ZERO non-adjacent edges, ZERO collisions, ZERO cycles
  const finalMap = new Map(nodes.map((n) => [n.id, n]));
  const coords = new Set<string>();
  for (const n of nodes) {
    const k = keyOf(n.q, n.r);
    if (coords.has(k)) throw new Error(`Collision at ${k} (${n.id})`);
    coords.add(k);
    for (const pid of n.prereq ?? []) {
      const p = finalMap.get(pid);
      if (!p) throw new Error(`Missing prereq ${pid} on ${n.id}`);
      const d = hexDist(n.q, n.r, p.q, p.r);
      if (d !== 1) {
        throw new Error(`ADJACENCY VIOLATION: ${n.id}(${n.q},${n.r}) -> ${pid}(${p.q},${p.r}) d=${d}`);
      }
    }
  }

  return nodes;
}

function processTab(tab: TabId, fileName: string): Map<string, SkillNodeData> {
  const filePath = path.join(DATA_DIR, fileName);
  const tree = JSON.parse(fs.readFileSync(filePath, 'utf8')) as TreeData;
  const origMap = loadOriginalTree(fileName);

  const newIds = new Set(NEW_NODES[tab].map((n) => n.id));
  const existing = tree.nodes.filter((n) => !newIds.has(n.id));
  const merged = [
    ...existing,
    ...NEW_NODES[tab].map((n) => JSON.parse(JSON.stringify(n)) as SkillNodeData),
  ];

  const laidOut = layoutSemanticTree(merged, origMap);
  tree.nodes = laidOut;
  tree.totalNodes = laidOut.length;
  tree.coordinateSystem = 'axial-q-r-strict-adjacent-semantic-v3.1';
  if (tab === 'rezept' && tree.basePhysics) {
    tree.basePhysics.flammability = 0;
  }

  fs.writeFileSync(filePath, JSON.stringify(tree, null, 2) + '\n', 'utf8');
  console.log(`[v3.1 Tree] ${tab}: ${laidOut.length} nodes, 0 non-adjacent edges, 0 collisions`);
  return new Map(laidOut.map((n) => [n.id, n]));
}

function hasAncestor(map: Map<string, SkillNodeData>, nodeId: string, targetIds: string[]): boolean {
  const seen = new Set<string>();
  const q = [...(map.get(nodeId)?.prereq ?? [])];
  while (q.length > 0) {
    const id = q.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    if (targetIds.includes(id)) return true;
    for (const p of map.get(id)?.prereq ?? []) q.push(p);
  }
  return false;
}

function assertMonotonicity(all: Map<string, SkillNodeData>) {
  const c = (id: string) => {
    const n = all.get(id);
    if (!n) throw new Error(`Missing node ${id}`);
    return n.cost.eur;
  };

  if (!(c('inf_ind_auto_franchise') > c('inf_zentralkueche'))) {
    throw new Error('Invariant failed: auto_franchise <= zentralkueche');
  }
  if (!hasAncestor(all, 'inf_ind_auto_franchise', ['inf_zentralkueche', 'inf_franchise_handbuch'])) {
    throw new Error('Invariant failed: auto_franchise missing zentralkueche/franchise_handbuch ancestor');
  }
  if (!(c('inf_ind_trinkwasser') > c('inf_ind_frachtschiff') && c('inf_ind_trinkwasser') >= 1_500_000)) {
    throw new Error('Invariant failed: trinkwasser vs frachtschiff');
  }
  if (!(c('rez_ind_hefeextrakt') < c('rez_ind_ultrahoch') && c('rez_ind_ultrahoch') < c('rez_ind_ewig_haltbar'))) {
    throw new Error('Invariant failed: hefeextrakt < ultrahoch < ewig_haltbar');
  }
  if (!(c('inf_mafia_nacht_lkw') < c('inf_mafia_tunnel_imperium'))) {
    throw new Error('Invariant failed: nacht_lkw < tunnel_imperium');
  }
  if (!(c('spc_lokal_pr') < c('spc_ind_suopdeutsche') && c('spc_ind_suopdeutsche') < c('spc_ind_medien_monopol'))) {
    throw new Error('Invariant failed: lokal_pr < suopdeutsche < medien_monopol');
  }
  console.log('[v3.1 Invariants] ALL 5 semantic monotonicity & ancestor checks PASSED!');
}

function main() {
  const rez = processTab('rezept', 'rezept_tree.json');
  const inf = processTab('infrastruktur', 'infrastruktur_tree.json');
  const spc = processTab('specials', 'specials_tree.json');

  const all = new Map<string, SkillNodeData>([...rez, ...inf, ...spc]);
  assertMonotonicity(all);

  // Verify Fix 1.1 tags are clean
  const metaPath = path.join(DATA_DIR, 'synergies_and_tags.json');
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as SynergiesAndTagsData;
  const tagIds = new Set(meta.systemTags.map((t: SystemTagDef) => t.id));
  for (const n of all.values()) {
    for (const t of n.tags ?? []) {
      if (!tagIds.has(t)) throw new Error(`Unknown tag ${t} on ${n.id}`);
    }
  }
  for (const s of meta.synergies as SynergyDef[]) {
    for (const r of s.requiredNodes) {
      if (!all.has(r)) throw new Error(`Unknown synergy node ${r} in ${s.id}`);
    }
  }
  console.log('[v3.1 Tags] Verified tags & synergies clean.');
}

main();
