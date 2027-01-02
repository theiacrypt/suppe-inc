import type {
  DomainId,
  FacilityModuleId,
  FacilityRole,
  FacilitySpecializationId,
} from '../types/game';

export interface FacilitySpecializationDef {
  id: FacilitySpecializationId;
  name: string;
  shortLabel: string;
  description: string;
  color: string;
  accentBg: string;
  iconKey: string;
  unlockNodeIds?: string[];
  unlockTags?: string[];
  unlockDomain?: DomainId;
  costEur: number;
  costRnd: number;
  costInf: number;
  maxGlobal?: number;
  maxPerRegion?: number;
  allowedRoles: FacilityRole[];
  effects: {
    priceCapBonusPct?: number;
    cannibalizationMult?: number;
    spoilageMult?: number;
    rndPerDay?: number;
    infPerDay?: number;
    launderPerDay?: number;
    dropoutDeltaPerDay?: number;
    cultConversionBonus?: number;
    cultDonationBonus?: number;
    konkurrenzDeltaPerDay?: number;
    fahndungDeltaPerDay?: number;
    militaryQuotaMult?: number;
    blockadeImmune?: boolean;
  };
}

export interface FacilityModuleDef {
  id: FacilityModuleId;
  name: string;
  shortLabel: string;
  description: string;
  color: string;
  unlockNodeIds?: string[];
  unlockTags?: string[];
  unlockDomain?: DomainId;
  costEur: number;
  costRnd: number;
  costInf: number;
  allowedRoles: FacilityRole[];
  effects: {
    spoilageMult?: number;
    supplyFloorBonus?: number;
    seasonalPenaltyMult?: number;
    utilizationBonusPct?: number;
    rentStaffMult?: number;
    dropoutDeltaPerDay?: number;
    cultDonationBonus?: number;
    launderPerDay?: number;
    hubCapacityMult?: number;
    hubReachBonusDeg?: number;
  };
}

const RETAIL_ROLES: FacilityRole[] = ['retail', 'temple', 'military'];
const ALL_NON_SAT_ROLES: FacilityRole[] = [
  'retail',
  'hub',
  'launder',
  'temple',
  'military',
  'spaceport',
  'carrier',
];

export const FACILITY_SPECIALIZATIONS: FacilitySpecializationDef[] = [
  {
    id: 'none',
    name: 'Standard-Betrieb',
    shortLabel: 'Standard',
    description: 'Keine spezielle Konzernrolle zugewiesen.',
    color: '#94a3b8',
    accentBg: 'rgba(148, 163, 184, 0.14)',
    iconKey: 'store',
    costEur: 0,
    costRnd: 0,
    costInf: 0,
    allowedRoles: ALL_NON_SAT_ROLES,
    effects: {},
  },
  {
    id: 'sekten_hq',
    name: 'Sekten-Hauptquartier',
    shortLabel: 'Sekten-HQ',
    description:
      'Spirituelles Zentrum der Suppen-Bewegung (max. 1 weltweit): +60 % Bekehrung, +35 % Spenden, -0,95/T. Aussteigerdruck.',
    color: '#c084fc',
    accentBg: 'rgba(168, 85, 247, 0.24)',
    iconKey: 'sparkles',
    unlockDomain: 'guru',
    costEur: 28000,
    costRnd: 65,
    costInf: 90,
    maxGlobal: 1,
    allowedRoles: ['retail', 'temple'],
    effects: {
      cultConversionBonus: 0.0022,
      cultDonationBonus: 0.05,
      dropoutDeltaPerDay: -0.95,
      infPerDay: 1.5,
    },
  },
  {
    id: 'schatten_waschkueche',
    name: 'Schatten-Waschküche',
    shortLabel: 'Waschküche',
    description:
      'Unauffälliges Hinterzimmer mit diskretem Kassenstrom: wäscht +380 €/T. Schwarzgeld auch ohne 200k-Waschsalon.',
    color: '#f87171',
    accentBg: 'rgba(220, 38, 38, 0.22)',
    iconKey: 'shield_alert',
    unlockDomain: 'mafia',
    costEur: 18000,
    costRnd: 25,
    costInf: 45,
    maxPerRegion: 1,
    allowedRoles: ['retail', 'launder', 'hub'],
    effects: {
      launderPerDay: 380,
    },
  },
  {
    id: 'gourmet_flaggschiff',
    name: 'Gourmet-Flaggschiff',
    shortLabel: 'Gourmet',
    description:
      'Prestige-Adresse mit offener Showküche: +18 % Preisspielraum, -35 % Kannibalisierung, +2,5 INF/T.',
    color: '#fbbf24',
    accentBg: 'rgba(245, 158, 11, 0.22)',
    iconKey: 'award',
    unlockTags: ['gourmet_status'],
    costEur: 16000,
    costRnd: 45,
    costInf: 60,
    maxPerRegion: 1,
    allowedRoles: RETAIL_ROLES,
    effects: {
      priceCapBonusPct: 18,
      cannibalizationMult: 0.65,
      infPerDay: 2.5,
    },
  },
  {
    id: 'versuchskueche',
    name: 'F&E-Versuchsküche',
    shortLabel: 'F&E-Labor',
    description:
      'Testet Haltbarkeit, Einlagen und Kühlverfahren im Alltag: +4 F&E/T. und -30 % lokaler Verderb.',
    color: '#34d399',
    accentBg: 'rgba(16, 185, 129, 0.22)',
    iconKey: 'flask',
    unlockNodeIds: ['spc_uni_kooperation', 'spc_tech_messe', 'inf_vakuum_pack'],
    costEur: 15000,
    costRnd: 35,
    costInf: 40,
    maxPerRegion: 1,
    allowedRoles: ['retail', 'hub'],
    effects: {
      rndPerDay: 4.0,
      spoilageMult: 0.7,
    },
  },
  {
    id: 'pr_zentrale',
    name: 'PR- & Medien-Zentrale',
    shortLabel: 'PR-Hub',
    description:
      'Steuert Lokalpresse und Krisenkommunikation vor Ort: je -0,35/T. Konkurrenz- & Fahndungsdruck (stackbar bis -1,4/T.).',
    color: '#f472b6',
    accentBg: 'rgba(236, 72, 153, 0.22)',
    iconKey: 'megaphone',
    unlockDomain: 'medien',
    unlockTags: ['medien_kontrolle'],
    costEur: 22000,
    costRnd: 30,
    costInf: 85,
    maxPerRegion: 1,
    allowedRoles: RETAIL_ROLES,
    effects: {
      konkurrenzDeltaPerDay: -0.35,
      fahndungDeltaPerDay: -0.35,
      infPerDay: 1.0,
    },
  },
  {
    id: 'militaer_depot',
    name: 'Militär-Versorgungsdepot',
    shortLabel: 'Mil-Depot',
    description:
      'Gehärtete Rationierungs-Station: zählt 2× für Militär-Lieferquoten und ist immun gegen Handelsblockaden.',
    color: '#a3e635',
    accentBg: 'rgba(132, 204, 22, 0.22)',
    iconKey: 'shield',
    unlockDomain: 'militaer',
    costEur: 24000,
    costRnd: 40,
    costInf: 55,
    maxPerRegion: 1,
    allowedRoles: ['retail', 'hub', 'military'],
    effects: {
      militaryQuotaMult: 2,
      blockadeImmune: true,
    },
  },
];

export const FACILITY_SPEC_MAP: Record<FacilitySpecializationId, FacilitySpecializationDef> =
  Object.fromEntries(FACILITY_SPECIALIZATIONS.map((s) => [s.id, s])) as Record<
    FacilitySpecializationId,
    FacilitySpecializationDef
  >;

export const FACILITY_MODULES: FacilityModuleDef[] = [
  {
    id: 'kuehl_puffer',
    name: 'Kühl-Puffer-Lager',
    shortLabel: 'Kühl-Puffer',
    description: '-40 % lokaler Verderb & +0,15 Supply-Puffer bei Hub-Engpässen.',
    color: '#38bdf8',
    unlockNodeIds: ['inf_kuehl_lkw', 'inf_keller_lager', 'inf_thermos_container'],
    unlockTags: ['kuehlkette'],
    costEur: 6500,
    costRnd: 25,
    costInf: 15,
    allowedRoles: RETAIL_ROLES,
    effects: {
      spoilageMult: 0.6,
      supplyFloorBonus: 0.15,
    },
  },
  {
    id: 'allwetter_zelt',
    name: 'Allwetter-Heiz-/Kühltheke',
    shortLabel: 'Allwetter',
    description: '-55 % saisonaler Hitze-/Kälte-Malus auf Nachfrage und Verderb.',
    color: '#fb923c',
    unlockNodeIds: ['inf_garten_terrasse', 'inf_kalt_theke', 'inf_tee_bar'],
    costEur: 5500,
    costRnd: 20,
    costInf: 15,
    allowedRoles: RETAIL_ROLES,
    effects: {
      seasonalPenaltyMult: 0.45,
    },
  },
  {
    id: 'vip_terminal',
    name: 'Stempel- & App-Terminal',
    shortLabel: 'App-Terminal',
    description: '+14 % lokale Auslastung durch Bonus-Kundenbindung.',
    color: '#fbbf24',
    unlockNodeIds: ['spc_stempelkarte', 'spc_kunden_app', 'spc_lieferapps'],
    costEur: 7500,
    costRnd: 20,
    costInf: 35,
    allowedRoles: RETAIL_ROLES,
    effects: {
      utilizationBonusPct: 14,
    },
  },
  {
    id: 'solar_kessel',
    name: 'Solar- & Automatik-Kessel',
    shortLabel: 'Solar-Kessel',
    description: '-22 % lokale Miete & Personalkosten durch effizienten Betrieb.',
    color: '#34d399',
    unlockNodeIds: ['inf_bio_kompost', 'inf_ind_container_modul', 'inf_ind_grosskueche'],
    costEur: 12000,
    costRnd: 45,
    costInf: 25,
    allowedRoles: ALL_NON_SAT_ROLES,
    effects: {
      rentStaffMult: 0.78,
    },
  },
  {
    id: 'meditationsecke',
    name: 'Meditationsecke',
    shortLabel: 'Meditation',
    description: 'Stärkt Stammgäste-Bindung: -0,25/T. Aussteigerdruck & +0,01 €/Gast Spenden.',
    color: '#c084fc',
    unlockDomain: 'guru',
    costEur: 9000,
    costRnd: 20,
    costInf: 40,
    allowedRoles: ['retail', 'temple'],
    effects: {
      dropoutDeltaPerDay: -0.25,
      cultDonationBonus: 0.01,
    },
  },
  {
    id: 'hinterzimmer_safe',
    name: 'Hinterzimmer-Safe',
    shortLabel: 'Safe',
    description: 'Diskrete Tagesabrechnung: +180 €/T. lokale Waschkapazität.',
    color: '#f87171',
    unlockNodeIds: ['spc_nacht_kontakte', 'inf_hinterhof_lager', 'spc_mafia_kassen'],
    unlockDomain: 'mafia',
    costEur: 11000,
    costRnd: 15,
    costInf: 35,
    allowedRoles: ['retail', 'launder', 'hub'],
    effects: {
      launderPerDay: 180,
    },
  },
  {
    id: 'hub_turbo_flotte',
    name: 'Hub-Kühlrampe & Turbo-Flotte',
    shortLabel: 'Turbo-Flotte',
    description: 'Nur für Hubs: +25 % Hub-Kapazität & +6° Liefer-Reichweite.',
    color: '#60a5fa',
    unlockNodeIds: ['inf_zentralkueche', 'inf_ind_grosskueche'],
    costEur: 28000,
    costRnd: 50,
    costInf: 30,
    allowedRoles: ['hub', 'carrier', 'spaceport'],
    effects: {
      hubCapacityMult: 1.25,
      hubReachBonusDeg: 6,
    },
  },
];

export const FACILITY_MODULE_MAP: Record<FacilityModuleId, FacilityModuleDef> =
  Object.fromEntries(FACILITY_MODULES.map((m) => [m.id, m])) as Record<
    FacilityModuleId,
    FacilityModuleDef
  >;

export const RETAIL_UPGRADE_CHAIN: string[] = [
  'stand',
  'dreirad',
  'foodtruck',
  'bistro',
  'diner',
  'flagship',
  'drivethru',
  'megakuppel',
];

export function getNextUpgradeTierKey(tierKey: string): string | null {
  if (tierKey === 'zentralkueche') return 'grosskueche';
  const idx = RETAIL_UPGRADE_CHAIN.indexOf(tierKey);
  if (idx >= 0 && idx < RETAIL_UPGRADE_CHAIN.length - 1) {
    return RETAIL_UPGRADE_CHAIN[idx + 1];
  }
  return null;
}

export function getModuleSlotCount(tierKey: string, role: FacilityRole): number {
  if (role === 'satellite') return 0;
  if (role === 'hub' || role === 'carrier' || role === 'spaceport') return 3;
  if (tierKey === 'stand' || tierKey === 'dreirad') return 1;
  if (tierKey === 'foodtruck' || tierKey === 'bistro' || tierKey === 'diner') return 2;
  return 3;
}

export function isSpecializationUnlocked(
  spec: FacilitySpecializationDef,
  unlockedNodes: string[],
  activeTags: Record<string, number>,
  discoveredSecrets: DomainId[]
): { unlocked: boolean; reason?: string } {
  if (spec.id === 'none') return { unlocked: true };
  const owned = new Set(unlockedNodes);
  if (spec.unlockDomain) {
    if (discoveredSecrets.includes(spec.unlockDomain)) {
      return { unlocked: true };
    }
    return {
      unlocked: false,
      reason: 'Entdecke zuerst die passende Entwicklung.',
    };
  }
  if (spec.unlockTags && spec.unlockTags.some((t) => (activeTags[t] ?? 0) > 0)) {
    return { unlocked: true };
  }
  if (spec.unlockNodeIds && spec.unlockNodeIds.some((id) => owned.has(id))) {
    return { unlocked: true };
  }
  if (spec.unlockTags?.length) {
    return { unlocked: false, reason: `Benötigt Tag: ${spec.unlockTags.join(' oder ')}.` };
  }
  if (spec.unlockNodeIds?.length) {
    return { unlocked: false, reason: 'Schalte zuerst das passende Forschungs-Upgrade frei.' };
  }
  return { unlocked: true };
}

export function isModuleUnlocked(
  mod: FacilityModuleDef,
  unlockedNodes: string[],
  activeTags: Record<string, number>,
  discoveredSecrets: DomainId[]
): { unlocked: boolean; reason?: string } {
  if (mod.unlockDomain) {
    if (!discoveredSecrets.includes(mod.unlockDomain)) {
      return {
        unlocked: false,
        reason: 'Entdecke zuerst die passende Entwicklung.',
      };
    }
    return { unlocked: true };
  }
  const owned = new Set(unlockedNodes);
  if (mod.unlockTags && mod.unlockTags.some((t) => (activeTags[t] ?? 0) > 0)) {
    return { unlocked: true };
  }
  if (mod.unlockNodeIds && mod.unlockNodeIds.some((id) => owned.has(id))) {
    return { unlocked: true };
  }
  return {
    unlocked: false,
    reason: 'Schalte zuerst das zugehörige Upgrade frei.',
  };
}
