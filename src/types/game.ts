export type DomainId =
  | 'gastro'
  | 'industrie'
  | 'militaer'
  | 'mafia'
  | 'biologie'
  | 'guru'
  | 'raumfahrt';

export type TabId = 'rezept' | 'infrastruktur' | 'specials';

export type ViewTab = 'map' | TabId | 'analytics';

export type TempProfile = 'hot' | 'cold' | 'dual';

export type ExpansionMode = 'manual' | 'semi_auto' | 'full_auto';

export type DifficultyId = 'relaxed' | 'standard' | 'crisis';

/** Extensible mode identifier (kept decoupled from map projection/geodata stack) */
export type GameMode = 'standard';

export type PressureId =
  | 'hygieneDruck'
  | 'fahndungsDruck'
  | 'konkurrenzDruck'
  | 'kostenDruck'
  | 'militaerInteresse'
  | 'raumfahrtInteresse'
  | 'unterweltAngebot'
  | 'guruResonanz';

export type RouteType = 'land' | 'sea' | 'air' | 'ant' | 'military' | 'rocket';

/** Terrain types in the 360x180 deterministic world grid */
export type TerrainType = 0 | 1 | 2 | 3 | 4 | 5;
// 0=water, 1=coast, 2=plains, 3=mountain, 4=desert, 5=arctic

export type HeatmapId =
  | 'terrain'
  | 'population'
  | 'climate'
  | 'wealth'
  | 'competition'
  | 'authority'
  | 'coverage'
  | 'logistics'
  | 'underworld'
  | 'ecosystem'
  | 'military'
  | 'burnout'
  | 'orbital';

export type FacilityRole =
  | 'retail'
  | 'hub'
  | 'launder'
  | 'temple'
  | 'military'
  | 'spaceport'
  | 'satellite'
  | 'carrier';

export interface NodeCost {
  eur: number;
  rnd: number;
  inf: number;
}

export interface NodePhysicsDelta {
  shelfLifeDays?: number;
  temp?: TempProfile;
  stability?: number;
  nutrition?: number;
  naturalness?: number;
  addiction?: number;
}

export interface NodeMods {
  demand?: number;
  prestige?: number;
  revenueMult?: number;
  opCostMult?: number;
  rndRate?: number;
  infRate?: number;
  expansionSpeed?: number;
  spoilageReduction?: number;
  fastFoodBreak?: number;
}

export interface FacilityTier {
  key: string;
  buildCostEur: number;
  capacity: number;
  upkeepEur: number;
  reachRadius: number;
  role?: FacilityRole;
  unlockNodeId?: string;
}

export interface TagBonus {
  tag: string;
  effect: keyof NodeMods;
  value: number;
}

export interface RiskMitigation {
  targetPressure: PressureId;
  factor: number;
}

export interface RevealCondition {
  nodes?: string[];
  minFacilities?: number;
  minTotalRevenue?: number;
  eventGate?: string;
}

export interface SkillNodeData {
  id: string;
  domain: DomainId;
  ring: number;
  q: number;
  r: number;
  name: string;
  cost: NodeCost;
  prereq: string[];
  unlockAnyOf?: string[];
  crossTabPrereq?: string[];
  eventGate?: string;
  revealCondition?: RevealCondition;
  hiddenIslandId?: string;
  secret?: boolean;
  physics?: NodePhysicsDelta;
  mods?: NodeMods;
  facilityTier?: FacilityTier;
  expansionMode?: 'semi_auto' | 'full_auto';
  minPhysics?: { shelfLifeDays?: number; stability?: number };
  tags?: string[];
  tagBonus?: TagBonus;
  riskMitigation?: RiskMitigation;
  desc: string;
}

export interface IndexedSkillNode extends SkillNodeData {
  tab: TabId;
}

export interface BasePhysics {
  shelfLifeDays: number;
  temp: TempProfile;
  stability: number;
  nutrition: number;
  naturalness: number;
  addiction: number;
}

export interface TreeData {
  tab: TabId;
  coordinateSystem: string;
  totalNodes: number;
  basePhysics?: BasePhysics;
  nodes: SkillNodeData[];
}

export interface SystemTagDef {
  id: string;
  name: string;
  category: string;
  desc: string;
}

export interface PressureDef {
  id: PressureId;
  name: string;
  type: 'crisis' | 'domain_gate';
  warningThreshold: number;
  triggerThreshold: number;
  authoritiesImpact?: number;
  unlocksEventGate?: string;
  causes: string[];
  mitigatedByTags: string[];
  triggerEventId: string;
}

export interface RegionData {
  id: string;
  name: string;
  continent: string;
  climate: 'cold' | 'temperate' | 'hot' | 'tropical';
  wealth: 'low' | 'medium' | 'high';
  populationM: number;
  fastFoodResistance: number;
  baseRentEur: number;
  isIsland: boolean;
  hasPort: boolean;
  hasAirport: boolean;
  neighbors: string[];
  seaRoutes: string[];
  airRoutes: string[];
  mapCoords: { x: number; y: number };
}

export interface SynergyDef {
  id: string;
  name: string;
  domains: DomainId[];
  requiredNodes: string[];
  effects: NodeMods;
  pressureMod?: Partial<Record<PressureId, number>>;
  hint: string;
  newsHeadline: string;
  desc: string;
}

export interface SynergiesAndTagsData {
  version: string;
  counts: {
    systemTags: number;
    pressures: number;
    regions: number;
    synergies: number;
  };
  systemTags: SystemTagDef[];
  pressures: PressureDef[];
  regions: RegionData[];
  synergies: SynergyDef[];
}

export interface SoupPhysics {
  shelfLifeDays: number;
  temp: TempProfile;
  stability: number; // 0..100
  nutrition: number; // 0..100
  naturalness: number; // 0..100
  addiction: number; // 0..100
}

export interface AggregatedModifiers {
  demand: number;
  prestige: number;
  revenueMult: number;
  opCostMult: number;
  rndRate: number;
  infRate: number;
  expansionSpeed: number;
  spoilageReduction: number;
  fastFoodBreak: number;
  activeTags: Record<string, number>;
  tagBonusesApplied: Array<{
    sourceNodeId: string;
    tag: string;
    effect: keyof NodeMods;
    value: number;
    totalValue: number;
  }>;
  riskMitigationByPressure: Record<PressureId, number>; // combined multiplier 0..0.9 reduction
  unlockedFacilityTiers: FacilityTier[];
  expansionMode: ExpansionMode;
  activeSynergies: string[];
}

export interface FacilityInstance {
  tierKey: string;
  count: number;
}

export interface PlacedFacility {
  id: string;
  tierKey: string;
  role: FacilityRole;
  gx: number;
  gy: number;
  regionId: string;
  builtDay: number;
  isAuto: boolean;
  hubId: string | null;
  supplyRatio: number; // 0..1
  utilization: number; // 0..1.5
  cannibalizationPct: number; // 0..100
  dailyProfitEur: number;
  dailyPortions: number;
  dailySpoilageRate: number; // 0..1
  deliveryDays: number;
  sightingScore: number; // local rat sighting / visibility
}

export interface DomainSubsystemsState {
  mafia: {
    dirtyEur: number;
    launderingCapacityPerDay: number;
    dailyLaunderedEur: number;
    dailyDirtyIncomeEur: number;
    dailyTributeEur: number;
    totalLaunderedEur: number;
    peakDirtyEur: number;
  };
  biology: {
    activeRatFacilities: number;
    ratScandalsTriggered: number;
    antThroughputFactor: number; // 0.2..1.0
    frozenAntDays: number;
    maxLocalSighting: number;
  };
  military: {
    activeContract: boolean;
    dailyQuotaLiters: number;
    dailyDeliveredLiters: number;
    missedQuotaDays: number;
    contractIncomeEur: number;
  };
  guru: {
    cultFollowers: number;
    dailyDonationEur: number;
    dropoutPressure: number; // 0..100
  };
  space: {
    orbitalSlotsUsed: number;
    orbitalSlotsMax: number;
    spaceportCount: number;
    avgLaunchEfficiency: number; // 0.5..1.0 (equator best)
    rocketsLaunched: number;
  };
}

export interface RegionState {
  id: string;
  marketShare: number; // 0..100
  facilities: FacilityInstance[];
  isBlocked: boolean;
  blockadeDaysLeft: number;
  connectedFromId: string | null;
  activeRouteType: RouteType | null;
  spoilageRate: number; // 0..1
  effectiveDeliveryDays: number;
  climatePenalty: number; // 0..1
  dailyRevenueEur: number;
  dailyUpkeepEur: number;
  dailyProfitEur: number;
  dailyPortions: number;
  autoProgress: number; // 0..100 deterministic spawn progress
  warningLevel: 'none' | 'warn' | 'crisis';
  milestoneClaimable: boolean;
  // v2.0 spatial economy extensions
  priceMultiplier: number; // 0.70..1.60
  dynamicCompetitionBonus: number; // 0..45 (fast-food counter-offensive)
  localInflationMult: number; // 1.0..1.8
  cannibalizationPct: number; // 0..100
  hubSupplyRatio: number; // 0..1
  cultFollowers: number;
}

export interface PressureCause {
  label: string;
  deltaPerDay: number;
  kind: 'increase' | 'mitigation';
}

export interface PressureState {
  id: PressureId;
  value: number; // 0..100
  dailyDelta: number;
  causes: PressureCause[];
  warnedAt65: boolean;
  triggeredCount: number;
  cooldownDays: number;
}

export interface CausalQueueItem {
  id: string;
  eventId: string;
  title: string;
  daysLeft: number;
  sourceLabel: string;
  preventedByTag?: string;
  regionId?: string;
}

export interface EventOptionEffect {
  eurDelta?: number;
  dirtyEurDelta?: number;
  rndDelta?: number;
  infDelta?: number;
  authoritiesDelta?: number;
  pressureDeltas?: Partial<Record<PressureId, number>>;
  unlockEventGate?: string;
  blockRegionId?: string;
  blockDays?: number;
  clearBlockades?: boolean;
  queueFollowUp?: {
    eventId: string;
    title: string;
    delayDays: number;
    sourceLabel: string;
    preventedByTag?: string;
  };
  newsText?: string;
}

export interface EventOption {
  id: string;
  label: string;
  desc: string;
  costEur?: number;
  costRnd?: number;
  costInf?: number;
  requiredTag?: string;
  isGearCounter?: boolean;
  branchDomain?: DomainId;
  effects: EventOptionEffect;
}

export interface GameEvent {
  id: string;
  title: string;
  category: 'crisis' | 'domain_gate' | 'followup' | 'milestone';
  pressureId?: PressureId;
  triggerReason: string;
  body: string;
  regionId?: string;
  options: EventOption[];
}

export interface NewsItem {
  id: string;
  day: number;
  headline: string;
  category: 'info' | 'warning' | 'synergy' | 'domain' | 'crisis' | 'milestone';
  regionId?: string;
}

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  category: 'expansion' | 'physics' | 'domain' | 'synergy' | 'crisis' | 'economy';
}

export interface DailyFinanceReport {
  grossRevenueEur: number;
  spoilageLossEur: number;
  netRevenueEur: number;
  rentEur: number;
  staffEur: number;
  logisticsEur: number;
  totalCostsEur: number;
  netProfitEur: number;
  totalPortions: number;
  avgSpoilageRate: number;
  rndGain: number;
  infGain: number;
  activeRegions: number;
  totalFacilities: number;
  // v2.0 P&L breakdown
  ingredientsEur: number;
  tributeEur: number;
  cannibalizationPct: number;
  profitMarginPct: number;
  avgHubUtilizationPct: number;
  undersuppliedCount: number;
  dirtyIncomeEur: number;
  launderedEur: number;
  seasonLabel: string;
  monthIndex: number; // 0..11
}

export interface BuildPreview {
  regionId: string;
  tier: FacilityTier;
  buildCostEur: number;
  canAfford: boolean;
  climateFitLabel: string;
  climatePenaltyPct: number;
  effectiveResistance: number;
  deliveryDays: number;
  spoilagePct: number;
  estimatedDailyProfitEur: number;
  estimatedDailyPortions: number;
  routeType: RouteType;
  warnings: string[];
  // v2.0 cell-level preview
  gx: number;
  gy: number;
  terrain: TerrainType;
  terrainLabel: string;
  terrainValid: boolean;
  cannibalizationPct: number;
  localTempC: number;
  localRentMult: number;
  localControlPct: number;
  hubSupplyRatio: number;
  role: FacilityRole;
  payWithDirtyCash?: boolean;
}

export interface BalanceFlag {
  code:
    | 'TOO_MUCH_CASH'
    | 'GASTRO_BYPASS'
    | 'LOW_AUTHORITY_PRESSURE'
    | 'NO_CANNIBALIZATION'
    | 'DEAD_DOMAINS'
    | 'HUB_OVERLOAD'
    | 'DIRTY_CASH_STALL';
  severity: 'info' | 'warn' | 'critical';
  message: string;
}

export interface TelemetrySnapshot {
  day: number;
  monthIndex: number;
  seasonLabel: string;
  globalMarketShare: number;
  authoritiesLevel: number;
  expansionMode: ExpansionMode;
  eur: number;
  dirtyEur: number;
  launderingCap: number;
  rnd: number;
  rndGain: number;
  inf: number;
  infGain: number;
  grossRevenue: number;
  rent: number;
  staff: number;
  ingredients: number;
  logistics: number;
  spoilageLoss: number;
  spoilagePct: number;
  cannibalizationPct: number;
  tribute: number;
  netProfit: number;
  profitMarginPct: number;
  totalFacilities: number;
  hubCount: number;
  avgHubUtilizationPct: number;
  undersuppliedCount: number;
  activeDomains: DomainId[];
  physics: SoupPhysics;
  pressures: Record<PressureId, number>;
  topPressureCauses: Record<PressureId, string[]>;
  tagCount: number;
  synergyCount: number;
}

export interface TelemetryActionEntry {
  day: number;
  kind: 'BUILD' | 'UNLOCK' | 'PRICE' | 'EVENT' | 'SYNERGY' | 'GATE' | 'SYSTEM';
  summary: string;
}

export interface TelemetryDiagnostics {
  firstPositiveCashflowDay: number | null;
  snowballDay: number | null;
  longestLossStreakDays: number;
  maxIdleCashEur: number;
  daysTooMuchCash: number;
  gastroOnlyMaxShare: number;
  spendByDomain: Record<DomainId, number>;
  peakSpoilagePct: number;
  peakCannibalizationPct: number;
  overloadedHubDays: number;
  worstRouteLabel: string;
  peakAuthoritiesLevel: number;
  daysAbove70Authorities: number;
  gearCountersUsed: number;
  standardResponsesUsed: number;
  flags: BalanceFlag[];
}

export interface TelemetryState {
  snapshots: TelemetrySnapshot[];
  actions: TelemetryActionEntry[];
  currentLossStreakDays: number;
  diagnostics: TelemetryDiagnostics;
}

export interface GameSettings {
  volume: number; // 0..1
  muted: boolean;
  animSpeed: 'slow' | 'normal' | 'fast';
  highContrast: boolean;
  autoPauseInUpgradeTabs: boolean;
}

export interface GameStats {
  peakDailyProfit: number;
  peakDailyRevenue: number;
  totalRevenueEur?: number;
  totalFacilitiesBuilt: number;
  crisesMitigated: number;
  eventsResolved: number;
  synergiesTriggered: number;
  dominantDomain: DomainId;
  daysToHalfWorld: number | null;
}

export type StoryModalKind = 'event' | 'synergy' | 'domain' | 'milestone';

export interface StoryModalItem {
  kind: StoryModalKind;
  id: string;
  day: number;
  title: string;
  subtitle?: string;
  body: string;
  accentColor: string;
  iconKeys?: string[];
  event?: GameEvent;
  synergyId?: string;
  domainId?: DomainId;
  detailsText?: string;
  dismissLabel?: string;
}

export interface GameState {
  version: number; // 4 in v4.0
  gameMode?: GameMode;
  phase: 'menu' | 'select_hq' | 'playing' | 'victory' | 'defeat';
  companyName: string;
  difficulty: DifficultyId;
  day: number;
  speed: 0 | 1 | 2 | 4;
  hqRegionId: string | null;

  eur: number; // clean cash
  rnd: number;
  inf: number;

  globalMarketShare: number; // 0..100
  authoritiesLevel: number; // 0..100

  unlockedNodes: string[]; // all node IDs across all 3 tabs
  unlockedEventGates: string[];
  activeSynergies: string[];
  unlockedAchievements: string[];

  regions: Record<string, RegionState>;
  placedFacilities: PlacedFacility[];
  nextFacilitySeq: number;
  domainSystems: DomainSubsystemsState;
  pressures: Record<PressureId, PressureState>;
  physics: SoupPhysics;
  mods: AggregatedModifiers;
  finance: DailyFinanceReport;
  telemetry: TelemetryState;

  causalQueue: CausalQueueItem[];
  activeEvent: GameEvent | null;
  pendingEvents: GameEvent[];
  storyQueue: StoryModalItem[];
  revealedHiddenIslands: string[];
  branchDecisionCounts: Partial<Record<DomainId, number>>;
  milestonePopupsEnabled: boolean;
  recentSynergyBanner: { id: string; name: string; desc: string; day: number } | null;
  eventHistory: Array<{ day: number; eventId: string; optionId: string; title: string }>;
  resolvedOneTimeEvents: string[];

  news: NewsItem[];
  selectedFacilityTierKey: string;
  stats: GameStats;
  endReason?: string;
}

export interface SaveSlotMeta {
  slot: string; // 'autosave' | 'slot_1' | 'slot_2' | 'slot_3'
  exists: boolean;
  version?: number;
  gameMode?: GameMode;
  companyName?: string;
  day?: number;
  globalMarketShare?: number;
  authoritiesLevel?: number;
  difficulty?: DifficultyId;
  savedAt?: string;
}

export interface PersistentMeta {
  discoveredSynergies: string[];
  unlockedAchievements: string[];
  wins: number;
  gamesPlayed: number;
  settings: GameSettings;
}

export interface NodePurchaseCheck {
  canBuy: boolean;
  alreadyOwned: boolean;
  missingPrereqs: string[];
  missingUnlockAnyOf?: string[];
  missingCrossTabPrereqs: string[];
  missingEventGate: string | null;
  missingResources: { eur: number; rnd: number; inf: number };
  physicsWarnings: string[];
  usesDirtyCash?: boolean;
}

export interface HeatmapMeta {
  id: HeatmapId;
  name: string;
  short: string;
  category: 'base' | 'ops' | 'domain';
  requiredDomain?: DomainId;
  desc: string;
  legendLow: string;
  legendHigh: string;
}

export const HEATMAP_META: HeatmapMeta[] = [
  {
    id: 'terrain',
    name: 'Terrain & Baubarkeit',
    short: 'Terrain',
    category: 'base',
    desc: 'Wasser, Küste, Flachland, Gebirge, Wüste & Arktis. Wasser gesperrt (außer Suppen-Träger).',
    legendLow: 'Ozean / Küste',
    legendHigh: 'Gebirge / Arktis',
  },
  {
    id: 'population',
    name: 'Bevölkerungsdichte',
    short: 'Bevölkerung',
    category: 'base',
    desc: 'Ballungsräume (Rhein-Ruhr, Tokio, Ganges, US-Ostküste) vs. ländliche Gebiete.',
    legendLow: 'Dünn',
    legendHigh: 'Metropole',
  },
  {
    id: 'climate',
    name: 'Klima & Jahreszeiten',
    short: 'Klima',
    category: 'base',
    desc: 'Dynamische Zelltemperatur (°C) über Tag 1–365. Nord-/Südhalbkugel kippen saisonal.',
    legendLow: '-25 °C',
    legendHigh: '+40 °C',
  },
  {
    id: 'wealth',
    name: 'Preisniveau & Miete',
    short: 'Kaufkraft',
    category: 'base',
    desc: 'Immobilien-, Lohn- und Zahlungsbereitschaft je Zelle.',
    legendLow: 'Günstig',
    legendHigh: 'Teuer / VIP',
  },
  {
    id: 'competition',
    name: 'Konkurrenz & Festkost',
    short: 'Konkurrenz',
    category: 'base',
    desc: 'Dichte etablierter Burger-, Pizza- & Ramen-Ketten inkl. dynamischer Preiskriege.',
    legendLow: 'Offen',
    legendHigh: 'Festkost-Wall',
  },
  {
    id: 'authority',
    name: 'Behörden & Kontrolle',
    short: 'Kontrolle',
    category: 'base',
    desc: 'Strenge von Gesundheitsamt, Zoll, Finanzamt & Polizei vor Ort.',
    legendLow: 'Locker',
    legendHigh: 'Hoch-Risiko',
  },
  {
    id: 'coverage',
    name: 'Abdeckung & Kannibalisierung',
    short: 'Abdeckung',
    category: 'ops',
    desc: 'Grün = unerschlossene Kunden; Gelb/Rot = eigene Filialen klauen sich gegenseitig Gäste!',
    legendLow: 'Frei / Neu',
    legendHigh: 'Überlappt',
  },
  {
    id: 'logistics',
    name: 'Logistik & Verderb',
    short: 'Logistik',
    category: 'ops',
    desc: 'Reale Lieferzeit ab Hubs/Küchen vs. Haltbarkeit. Rot = Verderb unterwegs.',
    legendLow: 'Frisch',
    legendHigh: 'Verderb!',
  },
  {
    id: 'underworld',
    name: 'Unterwelt & Schattenmärkte',
    short: 'Unterwelt',
    category: 'domain',
    requiredDomain: 'mafia',
    desc: 'Schmuggel-Häfen, Kartell-Reviere und optimale Standorte für Tarn-Waschsalons.',
    legendLow: 'Clean',
    legendHigh: 'Schatten-Hotspot',
  },
  {
    id: 'ecosystem',
    name: 'Ökosystem & Schwarm',
    short: 'Ökosystem',
    category: 'domain',
    requiredDomain: 'biologie',
    desc: 'Städtische Kanalisation (Ratten), Bodenwärme (Ameisen) & Zugvogel-Routen.',
    legendLow: 'Frost / Leer',
    legendHigh: 'Habitat',
  },
  {
    id: 'military',
    name: 'Militär & Engpässe',
    short: 'Militär',
    category: 'domain',
    requiredDomain: 'militaer',
    desc: 'Basen, Sperrgebiete & strategische See-Engpässe (Suez, Panama, Nordostpassage).',
    legendLow: 'Zivil',
    legendHigh: 'Sperrzone',
  },
  {
    id: 'burnout',
    name: 'Burnout & Resonanz',
    short: 'Resonanz',
    category: 'domain',
    requiredDomain: 'guru',
    desc: 'Urbaner Stress & Wellness-Affinität für Retreats, Kommunen und Tempel.',
    legendLow: 'Bodenständig',
    legendHigh: 'Kult-Reif',
  },
  {
    id: 'orbital',
    name: 'Orbital-Fenster & Kegel',
    short: 'Orbital',
    category: 'domain',
    requiredDomain: 'raumfahrt',
    desc: 'Äquatornähe (günstigste Raketenstarts) & Satelliten-Ausleuchtungszonen.',
    legendLow: 'Polar (teuer)',
    legendHigh: 'Äquator / Spot',
  },
];

/** Additional specialized map-placeable infrastructure roles unlocked by skill nodes */
export const SPECIAL_MAP_TIERS: FacilityTier[] = [
  {
    key: 'zentralkueche',
    buildCostEur: 950,
    capacity: 4200,
    upkeepEur: 140,
    reachRadius: 5,
    role: 'hub',
    unlockNodeId: 'inf_zentralkueche',
  },
  {
    key: 'grosskueche',
    buildCostEur: 2200,
    capacity: 14000,
    upkeepEur: 290,
    reachRadius: 7,
    role: 'hub',
    unlockNodeId: 'inf_ind_grosskueche',
  },
  {
    key: 'waschsalon',
    buildCostEur: 1100,
    capacity: 600,
    upkeepEur: 75,
    reachRadius: 3,
    role: 'launder',
    unlockNodeId: 'inf_mafia_waschsalon',
  },
  {
    key: 'startplatz',
    buildCostEur: 3200,
    capacity: 8000,
    upkeepEur: 240,
    reachRadius: 6,
    role: 'spaceport',
    unlockNodeId: 'inf_raum_startplatz',
  },
  {
    key: 'satellit',
    buildCostEur: 2800,
    capacity: 0,
    upkeepEur: 120,
    reachRadius: 12,
    role: 'satellite',
    unlockNodeId: 'inf_raum_sat_radar',
  },
  {
    key: 'traeger',
    buildCostEur: 4800,
    capacity: 5500,
    upkeepEur: 260,
    reachRadius: 8,
    role: 'carrier',
    unlockNodeId: 'inf_mil_flugzeugtraeger',
  },
];

export const DOMAIN_META: Record<
  DomainId,
  { label: string; short: string; color: string; bg: string; border: string; text: string }
> = {
  gastro: {
    label: 'Gastronomie',
    short: 'Gastro',
    color: '#f59e0b',
    bg: 'rgba(245, 158, 11, 0.16)',
    border: '#f59e0b',
    text: '#fcd34d',
  },
  industrie: {
    label: 'Industrie',
    short: 'Industrie',
    color: '#64748b',
    bg: 'rgba(100, 116, 139, 0.22)',
    border: '#94a3b8',
    text: '#cbd5e1',
  },
  militaer: {
    label: 'Militär',
    short: 'Militär',
    color: '#65a30d',
    bg: 'rgba(101, 163, 13, 0.18)',
    border: '#84cc16',
    text: '#bef264',
  },
  mafia: {
    label: 'Unterwelt & Mafia',
    short: 'Mafia',
    color: '#dc2626',
    bg: 'rgba(220, 38, 38, 0.18)',
    border: '#ef4444',
    text: '#fca5a5',
  },
  biologie: {
    label: 'Biologie & Schwarm',
    short: 'Biologie',
    color: '#10b981',
    bg: 'rgba(16, 185, 129, 0.18)',
    border: '#34d399',
    text: '#6ee7b7',
  },
  guru: {
    label: 'Guru & Kult',
    short: 'Guru',
    color: '#a855f7',
    bg: 'rgba(168, 85, 247, 0.18)',
    border: '#c084fc',
    text: '#d8b4fe',
  },
  raumfahrt: {
    label: 'Raumfahrt',
    short: 'Raumfahrt',
    color: '#06b6d4',
    bg: 'rgba(6, 182, 212, 0.18)',
    border: '#22d3ee',
    text: '#67e8f9',
  },
};

export const DIFFICULTY_CONFIG: Record<
  DifficultyId,
  {
    label: string;
    desc: string;
    startEur: number;
    startRnd: number;
    startInf: number;
    pressureMult: number;
    resistanceMult: number;
    revenueMult: number;
    costMult: number;
  }
> = {
  relaxed: {
    label: 'Entspannt',
    desc: 'Großzügiges Startbudget, mildere Kontrollen und geduldige Gesundheitsämter.',
    startEur: 1400,
    startRnd: 25,
    startInf: 15,
    pressureMult: 0.72,
    resistanceMult: 0.88,
    revenueMult: 1.2,
    costMult: 0.88,
  },
  standard: {
    label: 'Standard',
    desc: 'Das vorgesehene Konzern-Erlebnis mit harter Gastro-Glasdecke und echtem Sparten-Zwang.',
    startEur: 950,
    startRnd: 18,
    startInf: 12,
    pressureMult: 1.0,
    resistanceMult: 1.0,
    revenueMult: 1.0,
    costMult: 1.0,
  },
  crisis: {
    label: 'Konzern-Krise',
    desc: 'Knappe Liquidität, aggressive Fast-Food-Verbände und wachsame Ermittler.',
    startEur: 700,
    startRnd: 12,
    startInf: 8,
    pressureMult: 1.32,
    resistanceMult: 1.18,
    revenueMult: 0.9,
    costMult: 1.14,
  },
};
