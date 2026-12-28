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

// Generate all hex coordinates in ring R (exact hexDist from 0,0 === R)
function ringCoords(radius: number): Array<[number, number]> {
  if (radius === 0) return [[0, 0]];
  const out: Array<[number, number]> = [];
  let q = -radius;
  let r = radius;
  // Walk 6 sides of the hexagon in order
  const walkDirs: Array<[number, number]> = [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
  ];
  for (let side = 0; side < 6; side++) {
    for (let step = 0; step < radius; step++) {
      out.push([q, r]);
      q += walkDirs[side][0];
      r += walkDirs[side][1];
    }
  }
  return out;
}

// New Pyro & Explosiv nodes (6 per tab = 36 total)
const NEW_NODES: Record<TabId, SkillNodeData[]> = {
  rezept: [
    // PYRO
    {
      id: 'rez_pyro_flambier',
      domain: 'pyro',
      ring: 4,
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
      ring: 5,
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
      ring: 6,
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
      ring: 6,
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
      ring: 7,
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
      ring: 8,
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
    // EXPLOSIV
    {
      id: 'rez_exp_ueberdruck',
      domain: 'explosiv',
      ring: 4,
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
      ring: 5,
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
      ring: 6,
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
      ring: 6,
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
      ring: 7,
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
      ring: 8,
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
    // PYRO
    {
      id: 'inf_pyro_brennkessel',
      domain: 'pyro',
      ring: 4,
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
      ring: 5,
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
      ring: 6,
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
      ring: 6,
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
      ring: 7,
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
      ring: 8,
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
    // EXPLOSIV
    {
      id: 'inf_exp_tagebau',
      domain: 'explosiv',
      ring: 4,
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
      ring: 5,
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
      ring: 6,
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
      ring: 6,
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
      ring: 7,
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
      ring: 8,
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
    // PYRO
    {
      id: 'spc_pyro_feuerschau',
      domain: 'pyro',
      ring: 4,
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
      ring: 5,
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
      ring: 6,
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
      ring: 6,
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
      ring: 7,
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
      ring: 8,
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
    // EXPLOSIV
    {
      id: 'spc_exp_schuerfrechte',
      domain: 'explosiv',
      ring: 4,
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
      ring: 5,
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
      ring: 6,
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
      ring: 6,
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
      ring: 7,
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
      ring: 8,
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

// Spoiler-free rewrites for core gastro/industrie descriptions
const SPOILER_FREE_DESCS: Record<string, string> = {
  inf_tee_bar: 'Entschleunigtes Ambiente mit warmen Kräuterbrühen für längere Verweildauer.',
  inf_vakuum_pack: 'Hochstabile Vakuumverpackung für lange Transportwege und Krisenlagerung.',
  spc_kantine_deal: 'Erschließt Ausschreibungen für Schulen, Universitäten und Behördenkantinen.',
  spc_tech_messe: 'Kontakte zu Lebensmitteltechnikern, Ingenieuren und Verpackungszulieferern.',
  spc_ind_lobby: 'Bündelt die Interessen der Nahrungsmittelbranche gegenüber Regulierungsbehörden.',
};

// Realistic v3 building costs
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

function roundNice(val: number): number {
  if (val < 1000) return Math.round(val / 50) * 50;
  if (val < 10000) return Math.round(val / 250) * 250;
  if (val < 100000) return Math.round(val / 1000) * 1000;
  if (val < 1000000) return Math.round(val / 10000) * 10000;
  if (val < 10000000) return Math.round(val / 100000) * 100000;
  return Math.round(val / 1000000) * 1000000;
}

function computeV3Price(node: SkillNodeData, rankRatio: number): number {
  // Specific landmark overrides
  if (node.id === 'inf_raum_startplatz') return 45000000;
  if (node.id === 'inf_raum_express_raketen' || node.id === 'inf_raum_raketen') return 120000000;
  if (node.id === 'inf_raum_orbital_labor' || node.id === 'inf_raum_labor') return 220000000;
  if (node.id === 'inf_raum_mond_kantine') return 450000000;

  const t = Math.max(0, Math.min(1, rankRatio));
  const lerpLog = (lo: number, hi: number, p: number) =>
    roundNice(Math.exp(Math.log(lo) + (Math.log(hi) - Math.log(lo)) * p));

  switch (node.domain) {
    case 'gastro':
      if (node.ring <= 2) return lerpLog(350, 12000, t);
      return lerpLog(18000, 180000, t);
    case 'industrie':
      if (node.ring <= 3) return lerpLog(18000, 450000, t);
      return lerpLog(600000, 12000000, t);
    case 'biologie':
    case 'guru':
      return lerpLog(50000, 8000000, t);
    case 'mafia':
    case 'pyro':
    case 'explosiv':
      return lerpLog(120000, 25000000, t);
    case 'militaer':
      return lerpLog(500000, 60000000, t);
    case 'raumfahrt':
      return lerpLog(5000000, 450000000, t);
  }
}

function layoutTree(nodes: SkillNodeData[]): SkillNodeData[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const coreNodes = nodes.filter((n) => n.domain === 'gastro' || n.domain === 'industrie');
  const coreIds = new Set(coreNodes.map((n) => n.id));

  // Track placed coords and ownership (to enforce zero inter-arm touching)
  const used = new Map<string, string>(); // "q,r" -> nodeId
  const domainOfCell = new Map<string, string>(); // "q,r" -> 'core' | secretDomain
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

  // --- 1. CORE LAYOUT (compact central hexagon, rings 0..3) ---
  // Pick a deterministic core BFS order starting from gastro roots (ring 0/1)
  const coreChildren = new Map<string, SkillNodeData[]>();
  const coreRoots: SkillNodeData[] = [];
  for (const n of coreNodes) {
    const validParents = (n.prereq ?? []).filter((p) => coreIds.has(p));
    if (validParents.length === 0) {
      coreRoots.push(n);
    } else {
      const p0 = validParents[0];
      const list = coreChildren.get(p0) ?? [];
      list.push(n);
      coreChildren.set(p0, list);
    }
  }
  coreRoots.sort((a, b) => a.ring - b.ring || a.id.localeCompare(b.id));

  // Place first root at (0,0), remaining roots on adjacent ring-1 hexes so core is 100% connected
  const coreOrder: SkillNodeData[] = [];
  const coreSet = new Set<string>();
  const pushCore = (n: SkillNodeData) => {
    if (coreSet.has(n.id)) return;
    coreSet.add(n.id);
    coreOrder.push(n);
  };
  const bfsQueue: SkillNodeData[] = [...coreRoots];
  while (bfsQueue.length > 0) {
    const curr = bfsQueue.shift()!;
    if (coreSet.has(curr.id)) continue;
    pushCore(curr);
    const kids = (coreChildren.get(curr.id) ?? []).sort((a, b) => a.ring - b.ring || a.id.localeCompare(b.id));
    for (const k of kids) bfsQueue.push(k);
  }
  // Safety catch for any core nodes with cycles/orphans
  for (const n of coreNodes) pushCore(n);

  // Place first core node at origin
  place(coreOrder[0], 0, 0, 'core');
  const coreParentMap = new Map<string, string>(); // nodeId -> single hexDist=1 parent id

  for (let i = 1; i < coreOrder.length; i++) {
    const node = coreOrder[i];
    // Candidate parents: already-placed original prereqs first, else any placed core node with a free neighbor
    const origParents = (node.prereq ?? []).filter((p) => placed.has(p) && coreIds.has(p));
    let chosenParentId: string | null = null;
    let chosenPos: { q: number; r: number } | null = null;

    const tryParents = origParents.length > 0
      ? origParents
      : Array.from(placed.keys())
          .filter((id) => coreIds.has(id))
          .sort((a, b) => {
            const pa = placed.get(a)!;
            const pb = placed.get(b)!;
            const na = byId.get(a)!;
            const nb = byId.get(b)!;
            // prefer same domain, lower ring, closer to center
            const scoreA = (na.domain === node.domain ? -10 : 0) + hexDist(pa.q, pa.r, 0, 0);
            const scoreB = (nb.domain === node.domain ? -10 : 0) + hexDist(pb.q, pb.r, 0, 0);
            return scoreA - scoreB;
          });

    const pickFreeNeighbor = (parentId: string): { q: number; r: number; score: number } | null => {
      const p = placed.get(parentId)!;
      let best: { q: number; r: number; score: number } | null = null;
      for (const [dq, dr] of HEX_DIRS) {
        const nq = p.q + dq;
        const nr = p.r + dr;
        if (used.has(keyOf(nq, nr))) continue;
        const dCenter = hexDist(nq, nr, 0, 0);
        // Keep core tight (ring <= 3 if possible)
        // Prefer industrie slightly toward outer ring so arms can attach naturally
        const desiredRing = node.domain === 'industrie' ? 2.8 : 1.6;
        const score = Math.abs(dCenter - desiredRing) + dCenter * 0.6;
        if (!best || score < best.score) best = { q: nq, r: nr, score };
      }
      return best;
    };

    for (const pid of tryParents) {
      const cand = pickFreeNeighbor(pid);
      if (cand) {
        chosenParentId = pid;
        chosenPos = { q: cand.q, r: cand.r };
        break;
      }
    }

    // Fallback: any placed core node with a free neighbor
    if (!chosenPos) {
      for (const [pid, p] of placed.entries()) {
        if (!coreIds.has(pid)) continue;
        for (const [dq, dr] of HEX_DIRS) {
          const nq = p.q + dq;
          const nr = p.r + dr;
          if (!used.has(keyOf(nq, nr))) {
            chosenParentId = pid;
            chosenPos = { q: nq, r: nr };
            break;
          }
        }
        if (chosenPos) break;
      }
    }

    if (!chosenPos || !chosenParentId) {
      throw new Error(`Could not place core node ${node.id}`);
    }
    place(node, chosenPos.q, chosenPos.r, 'core');
    coreParentMap.set(node.id, chosenParentId);
  }

  // Rewrite core prereqs strictly to hexDist === 1 edges
  for (const node of coreNodes) {
    const keptPrereqs = (node.prereq ?? []).filter((pid) => {
      const p = placed.get(pid);
      return p && coreIds.has(pid) && hexDist(node.q, node.r, p.q, p.r) === 1;
    });
    const assigned = coreParentMap.get(node.id);
    if (keptPrereqs.length === 0 && assigned && assigned !== node.id) {
      // Only make roots truly rootless if they were originally roots
      const wasRoot = node.id === coreOrder[0].id;
      if (!wasRoot) keptPrereqs.push(assigned);
    }
    node.prereq = Array.from(new Set(keptPrereqs));
    if (node.unlockAnyOf) {
      const adjAny = node.unlockAnyOf.filter((pid) => {
        const p = placed.get(pid);
        return p && coreIds.has(pid) && hexDist(node.q, node.r, p.q, p.r) === 1;
      });
      if (adjAny.length > 0) node.unlockAnyOf = adjAny;
      else delete node.unlockAnyOf;
    }
    // Keep ring synced to actual hex distance from origin for clean visual hierarchy
    node.ring = hexDist(node.q, node.r, 0, 0);
  }

  // --- 2. SECRET ARMS (7 completely separated outward wedges) ---
  // Gather perimeter cells of the placed core sorted by angle
  const corePerimeter: Array<{ id: string; q: number; r: number; ang: number; exit: [number, number] }> = [];
  for (const n of coreNodes) {
    const d0 = hexDist(n.q, n.r, 0, 0);
    // Find an empty neighbor strictly farther from origin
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
  const targetAngles = SECRET_DOMAINS.map((_, idx) => -Math.PI + ((idx + 0.5) / SECRET_DOMAINS.length) * Math.PI * 2);

  SECRET_DOMAINS.forEach((dom, domIdx) => {
    const armNodes = nodes.filter((n) => n.domain === dom);
    if (armNodes.length === 0) return;

    const targetAng = targetAngles[domIdx];
    // Pick closest unused perimeter anchor exit whose cell is not adjacent to any other secret arm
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
    // Fallback if perimeter anchor crowded: pick best unused exit anywhere on core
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
    if (!anchor) throw new Error(`No perimeter anchor found for secret arm ${dom}`);
    usedAnchorIds.add(anchor.id);

    // Order arm nodes deterministically from root outward
    const armIds = new Set(armNodes.map((n) => n.id));
    const orderedArm: SkillNodeData[] = [];
    const seenArm = new Set<string>();
    const armRoots = armNodes
      .filter((n) => !(n.prereq ?? []).some((p) => armIds.has(p)))
      .sort((a, b) => a.ring - b.ring || a.id.localeCompare(b.id));
    const qArm: SkillNodeData[] = [...armRoots];
    while (qArm.length > 0) {
      const curr = qArm.shift()!;
      if (seenArm.has(curr.id)) continue;
      seenArm.add(curr.id);
      orderedArm.push(curr);
      const kids = armNodes
        .filter((k) => !seenArm.has(k.id) && (k.prereq ?? []).includes(curr.id))
        .sort((a, b) => a.ring - b.ring || a.id.localeCompare(b.id));
      qArm.push(...kids);
    }
    for (const n of armNodes) {
      if (!seenArm.has(n.id)) orderedArm.push(n);
    }

    // Place arm root right at anchor.exit (guaranteed hexDist === 1 to anchor core node!)
    const armParentMap = new Map<string, string>();
    const rayAng = angleOf(anchor.exit[0], anchor.exit[1]);
    place(orderedArm[0], anchor.exit[0], anchor.exit[1], dom);
    armParentMap.set(orderedArm[0].id, anchor.id);

    // Check cell validity: free, not adjacent to core (except root), not adjacent to ANY other secret arm
    const canPlaceArmCell = (q: number, r: number, allowTouchCore: boolean, strictWedge: boolean): boolean => {
      if (used.has(keyOf(q, r))) return false;
      const dist0 = hexDist(q, r, 0, 0);
      if (dist0 < hexDist(anchor!.exit[0], anchor!.exit[1], 0, 0)) return false;
      if (strictWedge && angleDiff(angleOf(q, r), rayAng) > 0.40) return false;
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
      const origParents = (node.prereq ?? []).filter((p) => placed.has(p) && armIds.has(p));
      const allPlacedArm = Array.from(placed.keys()).filter((id) => armIds.has(id));
      const candidates = origParents.length > 0 ? origParents : allPlacedArm;

      let chosen: { pid: string; q: number; r: number; score: number } | null = null;
      const tryModes: Array<[boolean, boolean]> = [
        [false, true],  // strict wedge, no core touch
        [false, false], // no core touch, no other arm touch
        [true, false],  // fallback: no other arm touch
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
            // Encourage clean compact 2-hex-wide arm extending straight out along rayAng
            const score = dist0 * 1.0 + ad * 9.5;
            if (!chosen || score < chosen.score) {
              chosen = { pid, q: nq, r: nr, score };
            }
          }
        }
        if (chosen) break;
        // Also retry across ALL placed arm cells if origParent was boxed in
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
        throw new Error(`Could not place secret arm node ${node.id} (${dom}) without collisions`);
      }
      place(node, chosen.q, chosen.r, dom);
      armParentMap.set(node.id, chosen.pid);
    }

    // Rewrite prereqs inside the arm strictly to hexDist === 1 edges
    for (const node of orderedArm) {
      const kept = (node.prereq ?? []).filter((pid) => {
        const p = placed.get(pid);
        return p && (armIds.has(pid) || pid === anchor!.id) && hexDist(node.q, node.r, p.q, p.r) === 1;
      });
      const assigned = armParentMap.get(node.id);
      if (kept.length === 0 && assigned) kept.push(assigned);
      node.prereq = Array.from(new Set(kept));
      // Keep unlockAnyOf strictly adjacent too
      if (node.unlockAnyOf) {
        const adjAny = node.unlockAnyOf.filter((pid) => {
          const p = placed.get(pid);
          return p && hexDist(node.q, node.r, p.q, p.r) === 1;
        });
        if (adjAny.length > 0) node.unlockAnyOf = adjAny;
        else delete node.unlockAnyOf;
      }
      // Mark all secret nodes clearly
      node.secret = true;
      if (!node.hiddenIslandId) node.hiddenIslandId = `H_${dom.toUpperCase()}`;
      node.ring = hexDist(node.q, node.r, 0, 0);
    }

    // Recompute v3 prices monotonically outward along arm
    const maxRing = Math.max(...orderedArm.map((n) => n.ring));
    const minRing = Math.min(...orderedArm.map((n) => n.ring));
    orderedArm.forEach((n, idx) => {
      const ratio = maxRing > minRing ? (n.ring - minRing) / (maxRing - minRing) : idx / Math.max(1, orderedArm.length - 1);
      // Only overwrite prices for existing domains (new nodes already have exact curated prices)
      if (!n.id.includes('_pyro_') && !n.id.includes('_exp_')) {
        n.cost.eur = computeV3Price(n, ratio);
      }
    });
  });

  // Update core prices monotonically + realistic building costs + spoiler-free descriptions
  const maxCoreRing = Math.max(...coreNodes.map((n) => n.ring), 1);
  for (const n of coreNodes) {
    const ratio = n.ring / maxCoreRing;
    n.cost.eur = computeV3Price(n, ratio);
    if (SPOILER_FREE_DESCS[n.id]) {
      n.desc = SPOILER_FREE_DESCS[n.id];
    }
    delete n.secret;
    delete n.hiddenIslandId;
    delete n.eventGate;
  }

  // Update facility tier build/upkeep costs everywhere
  for (const n of nodes) {
    if (n.facilityTier && V3_FACILITY_COSTS[n.facilityTier.key]) {
      const ov = V3_FACILITY_COSTS[n.facilityTier.key];
      n.facilityTier.buildCostEur = ov.buildCostEur;
      n.facilityTier.upkeepEur = ov.upkeepEur;
    }
  }

  // Strict assertion: ZERO non-adjacent edges, ZERO collisions
  const finalMap = new Map(nodes.map((n) => [n.id, n]));
  const coords = new Set<string>();
  for (const n of nodes) {
    const k = keyOf(n.q, n.r);
    if (coords.has(k)) throw new Error(`Final collision at ${k} (${n.id})`);
    coords.add(k);
    for (const pid of [...(n.prereq ?? []), ...(n.unlockAnyOf ?? [])]) {
      const p = finalMap.get(pid);
      if (!p) throw new Error(`Missing prereq ${pid} on ${n.id}`);
      const d = hexDist(n.q, n.r, p.q, p.r);
      if (d !== 1) {
        throw new Error(`ADJACENCY VIOLATION: ${n.id}(${n.q},${n.r}) -> ${pid}(${p.q},${p.r}) dist=${d}`);
      }
    }
  }

  return nodes;
}

function processTab(tab: TabId, fileName: string) {
  const filePath = path.join(DATA_DIR, fileName);
  const tree = JSON.parse(fs.readFileSync(filePath, 'utf8')) as TreeData;

  // Deduplicate if re-run
  const newIds = new Set(NEW_NODES[tab].map((n) => n.id));
  const existing = tree.nodes.filter((n) => !newIds.has(n.id));
  const merged = [...existing, ...NEW_NODES[tab].map((n) => JSON.parse(JSON.stringify(n)) as SkillNodeData)];

  const laidOut = layoutTree(merged);
  tree.nodes = laidOut;
  tree.totalNodes = laidOut.length;
  tree.coordinateSystem = 'axial-q-r-strict-adjacent-v3';
  if (tab === 'rezept' && tree.basePhysics) {
    tree.basePhysics.flammability = 0;
  }

  fs.writeFileSync(filePath, JSON.stringify(tree, null, 2) + '\n', 'utf8');
  const maxR = Math.max(...laidOut.map((n) => n.ring));
  console.log(`[v3 Tree] ${tab}: ${laidOut.length} nodes, maxRing=${maxR}, 0 non-adjacent edges, 0 collisions`);
}

function updateSynergiesAndTags() {
  const filePath = path.join(DATA_DIR, 'synergies_and_tags.json');
  const meta = JSON.parse(fs.readFileSync(filePath, 'utf8')) as SynergiesAndTagsData;

  const newTags: SystemTagDef[] = [
    {
      id: 'pyro_treibstoff',
      name: 'Pyro-Treibstoff',
      category: 'chemie',
      desc: 'Brennbare Brühen-Emulsionen für Arktis-Schmelze, Bio-Kraftstoff und Raketentriebwerke.',
    },
    {
      id: 'eis_schmelze',
      name: 'Eisschmelze',
      category: 'logistik',
      desc: 'Thermale Kanäle tauen Permafrost und Packeis in Polarregionen dauerhaft auf.',
    },
    {
      id: 'erz_abbau',
      name: 'Erz-Abbau',
      category: 'industrie',
      desc: 'Erschließt Eisen-, Stahl- und Lithium-Vorkommen über Spreng-Tagebau.',
    },
    {
      id: 'robotik',
      name: 'Autonome Robotik',
      category: 'industrie',
      desc: 'Selbstgefertigte Küchen- und Lieferroboter senken Personal- und Großbaukosten.',
    },
    {
      id: 'ruestung',
      name: 'Rüstungsfertigung',
      category: 'macht',
      desc: 'Verdeckte Waffenproduktion für Syndikate oder Verteidigungsministerien.',
    },
    {
      id: 'putsch_bereit',
      name: 'Protektorat-Logistik',
      category: 'macht',
      desc: 'Ermöglicht die regionale Machtübernahme (Operation Suppen-Putsch).',
    },
  ];

  const existingTagIds = new Set(meta.systemTags.map((t) => t.id));
  for (const t of newTags) {
    if (!existingTagIds.has(t.id)) meta.systemTags.push(t);
  }

  const newSynergies: SynergyDef[] = [
    {
      id: 'syn_pyro_hochofen',
      name: 'Hochofen-Befeuerung',
      domains: ['pyro', 'explosiv'],
      requiredNodes: ['rez_pyro_brennwert', 'inf_exp_hochofen'],
      effects: { opCostMult: -0.08, expansionSpeed: 10 },
      hint: 'Brennbare Brühe speist eigene Hochöfen ohne Stromkosten.',
      newsHeadline: 'Wärme-Durchbruch: Eigene Hochöfen laufen jetzt mit Chili-Brühe!',
      desc: 'Schmilzt Erz ohne externe Energie und senkt globale Betriebskosten um 8 %.',
    },
    {
      id: 'syn_pyro_militaer',
      name: 'Taktisches Brand-Gulasch',
      domains: ['pyro', 'militaer'],
      requiredNodes: ['rez_pyro_brand_gulasch', 'spc_pyro_ruestungs_fuel'],
      effects: { revenueMult: 0.12, fastFoodBreak: 10 },
      pressureMod: { militaerInteresse: 8 },
      hint: 'Militär zahlt extreme Rüstungsprämien für hochkalorische Thermoratio.',
      newsHeadline: 'Verteidigungsministerium ordert Großchargen Brand-Gulasch!',
      desc: 'Steigert Einnahmen um 12 % durch exklusive Spezialverträge.',
    },
    {
      id: 'syn_pyro_guru',
      name: 'Das Wunder der brennenden Schüssel',
      domains: ['pyro', 'guru'],
      requiredNodes: ['spc_pyro_wunder_schuessel', 'spc_pyro_feuerschau'],
      effects: { demand: 15, infRate: 0.18 },
      pressureMod: { guruResonanz: 10 },
      hint: 'Flambierte Brühe lässt spirituelle Retreats rasant wachsen.',
      newsHeadline: 'Tausende pilgern zur ewig brennenden Suppen-Schüssel!',
      desc: 'Verdoppelt die Anziehungskraft von Tempeln und erhöht Einfluss deutlich.',
    },
    {
      id: 'syn_pyro_raumfahrt',
      name: 'Suppen-Booster-Stufe',
      domains: ['pyro', 'raumfahrt'],
      requiredNodes: ['rez_pyro_raketentreibstoff', 'inf_pyro_kryo_tanklager'],
      effects: { expansionSpeed: 20, opCostMult: -0.06 },
      hint: 'Kryogener Suppen-Treibstoff senkt Raumfahrtkosten um 60 %.',
      newsHeadline: 'Erster Orbitalstart mit biologischem Brühen-Raketentreibstoff!',
      desc: 'Macht Raketenstarts und die Mond-Kantine wirtschaftlich tragfähig.',
    },
    {
      id: 'syn_exp_mafia',
      name: 'Schwerbewaffnetes Hafensyndikat',
      domains: ['explosiv', 'mafia'],
      requiredNodes: ['inf_exp_schmiede', 'spc_exp_syndikat_waffen'],
      effects: { fastFoodBreak: 25, demand: 10 },
      pressureMod: { fahndungsDruck: 12 },
      hint: 'Bewaffnete Hafenreviere fegen Fast-Food-Resistenz hinweg.',
      newsHeadline: 'Machtwechsel in den Hafenbezirken: Konkurrenz zieht ab!',
      desc: 'Bricht regionale Konkurrenz-Wälle massiv, zieht aber Fahndungsdruck an.',
    },
    {
      id: 'syn_exp_militaer',
      name: 'Stahl-Rüstungs-Komplex',
      domains: ['explosiv', 'militaer'],
      requiredNodes: ['inf_exp_bunker_werk', 'spc_exp_ruestungskonzern'],
      effects: { revenueMult: 0.14, infRate: 0.22 },
      pressureMod: { fahndungsDruck: -8 },
      hint: 'Eigener Stahl plus Rüstungskonzern-Status macht dich unangreifbar.',
      newsHeadline: 'Suppe Inc. offiziell als systemrelevanter Stahl- & Rüstungspartner eingestuft.',
      desc: 'Gewaltige Vertragseinnahmen und deutliche Entlastung bei Kontrollen.',
    },
    // Early-reachable pure Gastro + Industrie synergies so players ALWAYS trigger synergies naturally
    {
      id: 'syn_v3_klassiker',
      name: 'Hausgemachte Marken-Kette',
      domains: ['gastro', 'gastro'],
      requiredNodes: ['rez_gemuesebruehe', 'inf_stand'],
      effects: { demand: 6, prestige: 4 },
      hint: 'Solide Gemüsebrühe am ersten Suppenstand schafft Stammkundschaft.',
      newsHeadline: 'Mundpropaganda: Der erste Suppenstand läuft auf Hochtouren!',
      desc: 'Einfacher, starker Grundstein: +6 Nachfrage und +4 Prestige ab dem Start.',
    },
    {
      id: 'syn_v3_kette_pro',
      name: 'Regionale Frische-Kette',
      domains: ['gastro', 'gastro'],
      requiredNodes: ['inf_bistro', 'inf_kuehl_lkw'],
      effects: { spoilageReduction: 12, expansionSpeed: 8 },
      hint: 'Eck-Bistro kombiniert mit eigener Kühl-Logistik.',
      newsHeadline: 'Frischegarantie: Kühlkette verbindet erste Bistros zuverlässig!',
      desc: 'Reduziert Verderb um 12 % und beschleunigt regionale Lieferungen.',
    },
  ];

  const existingSynIds = new Set(meta.synergies.map((s) => s.id));
  for (const s of newSynergies) {
    if (!existingSynIds.has(s.id)) meta.synergies.push(s);
  }

  meta.version = '5.0';
  meta.counts = {
    systemTags: meta.systemTags.length,
    pressures: meta.pressures.length,
    regions: meta.regions.length,
    synergies: meta.synergies.length,
  };

  fs.writeFileSync(filePath, JSON.stringify(meta, null, 2) + '\n', 'utf8');
  console.log(`[v3 Meta] tags=${meta.counts.systemTags}, pressures=${meta.counts.pressures}, regions=${meta.counts.regions}, synergies=${meta.counts.synergies}`);
}

function main() {
  processTab('rezept', 'rezept_tree.json');
  processTab('infrastruktur', 'infrastruktur_tree.json');
  processTab('specials', 'specials_tree.json');
  updateSynergiesAndTags();
}

main();
