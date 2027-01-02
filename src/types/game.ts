export const APP_VERSION = '5.0.0';
export const AGB_VERSION = '1.0';

import type { SandboxEnginesState } from './sandbox';
export type { SandboxEnginesState };

export type HexLodLevel = 0 | 1 | 2;

export type HexOrientation = 'pointy' | 'flat';

export type HexBiome =
  | 'ocean'
  | 'coast'
  | 'plains'
  | 'forest'
  | 'farmland'
  | 'mountain'
  | 'desert'
  | 'tundra'
  | 'urban';

export type FacilitySpecializationId =
  | 'none'
  | 'sekten_hq'
  | 'schatten_waschkueche'
  | 'gourmet_flaggschiff'
  | 'versuchskueche'
  | 'pr_zentrale'
  | 'militaer_depot';

export type FacilityModuleId =
  | 'kuehl_puffer'
  | 'allwetter_zelt'
  | 'vip_terminal'
  | 'solar_kessel'
  | 'meditationsecke'
  | 'hinterzimmer_safe'
  | 'hub_turbo_flotte';

export type DomainId =
  | 'gastro'
  | 'industrie'
  | 'militaer'
  | 'mafia'
  | 'biologie'
  | 'guru'
  | 'raumfahrt'
  | 'pyro'
  | 'explosiv'
  | 'tiefsee'
  | 'tech'
  | 'medien';

export type TabId = 'rezept' | 'infrastruktur' | 'specials';

export type ViewTab = 'map' | TabId;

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

export type TransportClass = 'local' | 'land' | 'sea' | 'air' | 'secret';

export type RegimeStatus = 'normal' | 'embargo' | 'coup';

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
  | 'orbital'
  | 'ore';

export type FacilityRole =
  | 'retail'
  | 'hub'
  | 'launder'
  | 'temple'
  | 'military'
  | 'spaceport'
  | 'satellite'
  | 'carrier'
  | 'mine'
  | 'smelter'
  | 'armory';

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
  flammability?: number;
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

export type TileKind = 'core' | 'standard' | 'keystone' | 'bridge' | 'secret';

export type SynergyKind = 'synergy' | 'cross_domain' | 'friction' | 'chain';

export interface PathUnlockCondition {
  anyNodes?: string[];
  allNodes?: string[];
  anyFlags?: string[];
  allFlags?: string[];
  eventGate?: string;
  minFacilities?: number;
  minRegions?: number;
  minDay?: number;
  minGlobalShare?: number;
  minTotalRevenue?: number;
  minPhysics?: {
    shelfLifeDays?: number;
    stability?: number;
    nutrition?: number;
    naturalness?: number;
    addiction?: number;
    flammability?: number;
  };
  hasCoastalFacility?: boolean;
  requiresNoFlags?: string[];
  allOf?: PathUnlockCondition[];
  anyOf?: PathUnlockCondition[];
}

export interface PathRevealCopy {
  title: string;
  body: string;
}

export interface UpgradePathDef {
  id: string;
  color: string;
  border: string;
  bg: string;
  text: string;
  icon: string;
  starter?: boolean;
  /** Internal-only mapping for legacy subsystems (heatmaps/roles/domain systems). NEVER rendered in UI. */
  legacyDomain?: DomainId;
  nearPathId?: string;
  unlockRule?: PathUnlockCondition;
  revealCopy?: PathRevealCopy;
  nodes: SkillNodeData[];
}

export interface PathTreeFileData {
  version: string;
  coordinateSystem: string;
  totalNodes: number;
  totalPaths: number;
  basePhysics?: BasePhysics;
  paths: UpgradePathDef[];
}

export interface PathRevealItem {
  id: string; // reveal_${pathId}
  pathId: string;
  day: number;
  title: string;
  body: string;
  accentColor: string;
  icon: string;
  anchorNodeId: string;
  nodeIds: string[];
}

export interface StoryMemoryEntry {
  day: number;
  eventId: string;
  optionId: string;
  flag?: string;
  regionId?: string;
  summary: string;
}

export interface SkillNodeData {
  id: string;
  domain: DomainId;
  pathId?: string;
  /** @deprecated Legacy 3-tab ring field; decoupled into costWeight, scalesWithLateGame, and fogLookahead. */
  ring?: number;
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
  tileKind?: TileKind;
  clusterId?: string;
  branchId?: string;
  flavorText?: string;
  mutatesTags?: string[];
  physics?: NodePhysicsDelta;
  mods?: NodeMods;
  facilityTier?: FacilityTier;
  expansionMode?: 'semi_auto' | 'full_auto';
  minPhysics?: { shelfLifeDays?: number; stability?: number };
  tags?: string[];
  tagBonus?: TagBonus;
  riskMitigation?: RiskMitigation;
  desc: string;
  exclusiveGroup?: string;
  exclusiveLabel?: string;
  /** Contribution to global late-game cost scaling (0 = fixed early cost). */
  costWeight?: number;
  /** Whether this node's own price scales with the global late-game multiplier. */
  scalesWithLateGame?: boolean;
  /** How many graph hops ahead this frontier node reveals in the Fog of War (decoupled from pricing). */
  fogLookahead?: 1 | 2;
  /** @deprecated Alias for costWeight kept for backward compatibility. */
  ringCostWeight?: number;
  requiresNoFlags?: string[];
  primitiveBindings?: BehaviorPrimitiveBinding[];
}

export interface IndexedSkillNode extends SkillNodeData {
  tab: TabId;
  pathId: string;
  pathDepth: number;
  isStarterPath: boolean;
}

export interface BasePhysics {
  shelfLifeDays: number;
  temp: TempProfile;
  stability: number;
  nutrition: number;
  naturalness: number;
  addiction: number;
  flammability?: number;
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
  kind?: SynergyKind;
  domains: DomainId[];
  requiredNodes: string[];
  effects: NodeMods;
  pressureMod?: Partial<Record<PressureId, number>>;
  sideEffectTag?: string;
  comboName?: string;
  reviewHook?: string;
  hint: string;
  newsHeadline: string;
  desc: string;
  storyText?: string;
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
  flammability: number; // 0..100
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
  riskMitigationByPressure: Record<PressureId, number>; // legacy compat projection
  inspectionShield: number; // 0..0.75 reduces spatial site exposure
  trustProtection: number; // 0..0.75 dampens trust penalties from synthetic/industrial inputs
  marketResilience: number; // 0..0.75 dampens competitive counter-offensive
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
  transportClass?: TransportClass;
  hubDistanceDeg?: number;
  supplyBlockedReason?: string;
  // v4.2 fine placement (~0.01° ≈ 1 km) & facility upgrades
  lon?: number;
  lat?: number;
  specialization?: FacilitySpecializationId;
  installedModules?: FacilityModuleId[];
  // v5.0 7-LOD hex map build coordinates (LOD 6: 2560 × 1280)
  hexCol?: number;
  hexRow?: number;
  // v5.4 Spatial site oversight (instant spike / EMA recovery alpha=0.25, citation edge hysteresis)
  exposureScore?: number; // 0..100
  citationDays?: number; // 0..8+, increments at >=72, decays -1 at 65..71.9, resets <65
  dailyFineEur?: number;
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
  pyro: {
    flammabilityRating: number; // 0..100
    fuelStockLiters: number;
    dailyFuelProducedLiters: number;
    arcticMeltPct: number; // 0..100
    rocketFuelActive: boolean;
    fireIncidents: number;
  };
  explosiv: {
    oreTons: number;
    dailyOreMined: number;
    steelTons: number;
    dailySteelSmelted: number;
    weaponsStock: number;
    dailyWeaponsProduced: number;
    robotsActive: number;
    coupsExecuted: number;
    embargoCount: number;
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
  // v3.0 logistics, ore & regime extensions
  regimeStatus: RegimeStatus;
  oreDeposit: number; // 0..1 regional richness
  embargoDaysLeft?: number;
  hasPortHub?: boolean;
  hasAirportHub?: boolean;
  arcticMelted?: boolean;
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
  setStoryFlags?: string[];
  setsBlockedFlags?: string[];
  unlockPathId?: string;
  memorySummary?: string;
  startPreventionMeasure?: GovernanceMeasureId;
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

export type NewsDesk =
  | 'lokales'
  | 'wirtschaft'
  | 'feuilleton'
  | 'wissenschaft'
  | 'amtliches'
  | 'lifestyle'
  | 'umwelt'
  | 'leserbriefe'
  | 'kritik';

export interface NewsItem {
  id: string;
  day: number;
  headline: string;
  category: 'info' | 'warning' | 'synergy' | 'domain' | 'crisis' | 'milestone';
  regionId?: string;
  desk?: NewsDesk;
  byline?: string;
  lead?: string;
  body?: string[];
  redactedBodySegments?: Array<{ text: string; redacted?: boolean }>;
  hasRedactions?: boolean;
  gameNote?: string;
  articleId?: string;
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
  overheadEur?: number;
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
  oversightFinesEur?: number;
  overdraftInterestEur?: number;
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
  // v3.0 connectivity & transport
  transportClass?: TransportClass;
  hubDistanceDeg?: number;
  connectivityBlocked?: boolean;
  blockedReason?: string;
  // v5.0 hex map preview coordinates
  hexCol?: number;
  hexRow?: number;
  hexLod?: HexLodLevel;
}

export interface BalanceFlag {
  code:
    | 'TOO_MUCH_CASH'
    | 'GASTRO_BYPASS'
    | 'LOW_AUTHORITY_PRESSURE'
    | 'NO_CANNIBALIZATION'
    | 'DEAD_DOMAINS'
    | 'HUB_OVERLOAD'
    | 'DIRTY_CASH_STALL'
    | 'MARGIN_UNREALISTIC'
    | 'INSTANT_ROI'
    | 'TELEPORT_SUPPLY'
    | 'UPGRADE_TOO_CHEAP'
    | 'ZERO_SYNERGY_RUN'
    | 'UNINTENDED_SECRET_LEAK';
  severity: 'info' | 'warn' | 'critical';
  message: string;
}

export interface AuthoritiesBreakdown {
  total: number;
  dailyNetDelta: number;
  fromHygiene: number;
  fromFahndung: number;
  fromKonkurrenz: number;
  fromKosten: number;
  fromCoups: number;
  fromEventsLast10Days: number;
  mitigatedByDefense: number;
}

export interface TelemetryUnlockEntry {
  day: number;
  nodeId: string;
  domain: DomainId;
  costEur: number;
  eurBefore: number;
  eurAfter: number;
  dailyProfitBefore: number;
  dailyProfitAfter: number;
}

export interface TelemetryBuildEntry {
  day: number;
  tierKey: string;
  regionId: string;
  gx: number;
  gy: number;
  costEur: number;
  isAuto: boolean;
  hubId: string | null;
  distanceDeg: number;
  transportType: TransportClass;
}

export interface TelemetryEventEntry {
  day: number;
  eventId: string;
  triggerCause: string;
  optionsOffered: string[];
  chosenOption: string;
  wasGearCounter: boolean;
  authoritiesDelta: number;
  cashDelta: number;
}

export interface TelemetryPriceChangeEntry {
  day: number;
  regionId: string;
  fromMult: number;
  toMult: number;
}

export interface TelemetrySecretDiscoveryEntry {
  day: number;
  domain: DomainId;
  eventId: string;
  triggerCondition: string;
  outcome: 'offered' | 'accepted' | 'declined';
}

export interface RegionMatrixRow {
  regionId: string;
  sharePct: number;
  facilityCount: number;
  hubCount: number;
  undersuppliedCount: number;
  avgDeliveryDays: number;
  avgSpoilagePct: number;
  dailyRevenue: number;
  dailyProfit: number;
  priceMult: number;
  localResistance: number;
  regimeStatus: RegimeStatus;
}

export interface RegionMatrixSnapshot {
  day: number;
  rows: RegionMatrixRow[];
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
  overhead?: number;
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
  authoritiesBreakdown?: AuthoritiesBreakdown;
}

export type TelemetryPopupCategory =
  | 'event'
  | 'story'
  | 'milestone'
  | 'pressure'
  | 'chaos'
  | 'character'
  | 'mission'
  | 'synergy'
  | 'achievement'
  | 'tour'
  | 'tutorial_hint'
  | 'legal';

export interface TelemetryPopupEntry {
  seq: number;
  day: number;
  category: TelemetryPopupCategory;
  popupId: string;
  title: string;
  optionsOffered?: string[];
  chosenOptionId?: string;
  chosenOptionLabel?: string;
  outcomeSummary?: string;
  dwellMs?: number;
}

export interface TelemetryActionEntry {
  day: number;
  kind:
    | 'BUILD'
    | 'UNLOCK'
    | 'PRICE'
    | 'EVENT'
    | 'SYNERGY'
    | 'GATE'
    | 'SYSTEM'
    | 'UPGRADE'
    | 'DEMOLISH'
    | 'ROLE'
    | 'MODULE'
    | 'AUTO_EXP'
    | 'LOBBY'
    | 'CHAOS'
    | 'POPUP'
    | 'LEGAL';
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
  schemaVersion?: number; // 6 in v4.2
  appVersion?: string;
  agbVersion?: string;
  runId?: string;
  snapshots: TelemetrySnapshot[];
  last10DaysSnapshots?: TelemetrySnapshot[];
  actions: TelemetryActionEntry[];
  // v3.0+ separate unclipped event streams
  unlockTimeline: TelemetryUnlockEntry[];
  buildTimeline: TelemetryBuildEntry[];
  eventLedger: TelemetryEventEntry[];
  priceChanges: TelemetryPriceChangeEntry[];
  secretDiscoveries: TelemetrySecretDiscoveryEntry[];
  regionMatrix: RegionMatrixSnapshot[];
  popupLog?: TelemetryPopupEntry[];
  nextPopupSeq?: number;
  authoritiesEventsLast10Days: Array<{ day: number; delta: number }>;
  currentLossStreakDays: number;
  diagnostics: TelemetryDiagnostics;
}

export type ThemePreference = 'light' | 'dark' | 'system';

export interface GameSettings {
  volume: number; // 0..1
  muted: boolean;
  animSpeed: 'slow' | 'normal' | 'fast';
  highContrast: boolean;
  autoPauseInUpgradeTabs: boolean;
  devDiagnosticsEnabled?: boolean;
  theme?: ThemePreference;
}

export interface GameStats {
  peakDailyProfit: number;
  peakDailyRevenue: number;
  totalRevenueEur?: number;
  cumulativeGrossRevenueEur?: number;
  totalFacilitiesBuilt: number;
  cumulativePortions?: number;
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
  version: number; // 5 in v3.0
  gameMode?: GameMode;
  phase: 'menu' | 'select_hq' | 'playing' | 'victory' | 'defeat' | 'ended';
  victoryKind?: 'standard' | 'world_dictatorship';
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
  discoveredSecrets: DomainId[];
  declinedSecrets: DomainId[];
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
  selectedFacilityTierKey: string | null;
  stats: GameStats;
  endReason?: string;

  // --- v4.0 Open-Ended Sandbox Slices (optional for seamless v3.x migration) ---
  sandboxMood?: SandboxMood;
  startScenario?: StartScenarioId;
  effectiveCompanyName?: string; // temporary disguised name during Chaos arcs
  missions?: MissionSystemState;
  comboLab?: ComboLabState;
  characters?: Record<CharacterId, CharacterState>;
  activeChaosArc?: ChaosArcState | null;
  chaosHistory?: Array<{ day: number; arcId: string; title: string; outcome: string }>;
  reviews?: CustomerReview[];
  almanac?: AlmanacState;
  comedyDirector?: ComedyDirectorState;
  facilityNames?: Record<string, string>; // facilityId -> custom name
  facilityGimmicks?: Record<string, { kind: string; expiresDay: number }>;
  secretMilestonesShown?: string[];
  globalVictoryReached?: boolean;
  // --- v4.1 Diegetic Pressure Hysteresis (hidden internal stages 0..3) ---
  pressureSignalStage?: Record<string, 0 | 1 | 2 | 3>;
  // --- v4.2 Player control, INF lobbying & telemetry run identity ---
  autoExpansionPaused?: boolean;
  lastLobbyDay?: number;
  runId?: string;
  // --- v5.1 Modular 1-tab nameless paths & situational narrative engine ---
  unlockedPaths?: string[];
  seenPathPopups?: string[];
  pendingPathReveals?: PathRevealItem[];
  storyFlags?: string[];
  storyMemory?: StoryMemoryEntry[];
  eventEscalation?: Record<string, number>;
  lastDynamicEventDay?: number;
  consecutiveLossDays?: number;
  // --- v5.3 Domain-free typed primitives, causal audit buffer, exclusive forks & probation enforcement ---
  resourcePools?: Record<string, ResourcePoolRuntime>;
  auditFindings?: AuditFinding[];
  governance?: AuthorityGovernanceState;
  lockedExclusiveGroups?: Record<string, string>; // groupId -> chosenNodeId
  blockedFlags?: string[];
  activeEnforcementNotice?: EnforcementNoticeState | null;
  // --- v5.4 Equilibrium Friction, Spatial Site Oversight & Latch Hysteresis (0% Pressure Buckets!) ---
  equilibrium?: OperationalEquilibriumState;
  eventLatches?: Record<string, EventTriggerLatch>;
  // --- v6.0 Satire-Sandbox Multi-Engine Core (Bipolar Physics, 10 Institutions, oncePerRun) ---
  sandboxEngines?: SandboxEnginesState;
  v6AltBugsCleaned?: boolean;
  // --- v6.1 Suppenaura End-of-Run Chronicle & Idempotent Sidequest XP ---
  runSummary?: RunSummaryState;
}

export type RunArchetypeId =
  | 'early_exit'
  | 'honest_craft'
  | 'academic_excess'
  | 'concrete_industry'
  | 'shadow_empire'
  | 'holy_cult'
  | 'pyro_hazmat'
  | 'orbital_military'
  | 'media_hype'
  | 'greenwashing'
  | 'cryo_deepsea'
  | 'reality_fracture';

export type XpTransferStatus =
  | 'pending'
  | 'sent'
  | 'already_sent'
  | 'zero_aura'
  | 'guest'
  | 'failed';

export interface XpTransferState {
  status: XpTransferStatus;
  awardedXp: number;
  totalXp?: number;
  referenceId: string;
  transferredAt?: string;
  httpStatus?: number;
  error?: string;
}

export interface RunHighlight {
  id: string;
  label: string;
  detail: string;
  kind: 'synergy' | 'paradox' | 'counter' | 'milestone';
}

export interface RunFunStat {
  id: string;
  label: string;
  value: string;
  sublabel?: string;
}

export interface SuppenauraBreakdown {
  progressIndex: number; // R in [0, 1]
  suppenaura: number; // integer 0..10000
  auraTitle: string;
  upgradePercent: number; // integer 0..100 (0 only at 0, 100 only at all)
  components: {
    upgrades: number; // 0..1
    marketShare: number; // 0..1
    synergiesAndParadoxes: number; // 0..1
    institutions: number; // 0..1
    specialDomains: number; // 0..1
  };
}

export interface RunSummaryState {
  runId: string;
  companyName: string;
  closedAtDay: number;
  endedKind: 'manual' | 'victory' | 'world_dictatorship' | 'defeat';
  suppenaura: number;
  progressIndex: number;
  auraTitle: string;
  upgradePercent: number;
  archetypeId: RunArchetypeId;
  archetypeLabel: string;
  chronicleText: string;
  highlights: RunHighlight[];
  funStats: RunFunStat[];
  xpTransfer: XpTransferState;
}

export type SandboxMood = 'freies_imperium' | 'chaos_kessel';

export type StartScenarioId = 'bodenstaendig' | 'groenland' | 'kellerkueche';

export type MissionWidgetKind =
  | 'thermometer'
  | 'rat_stealth'
  | 'rocket_checklist'
  | 'sect_scale'
  | 'mech_foundry'
  | 'standard';

export type MissionCategory = 'story_arc' | 'snap_idea';

export interface MissionPhaseDef {
  id: string;
  title: string;
  objective: string;
  targetValue: number;
  unitLabel: string;
}

export interface MissionDef {
  id: string;
  title: string;
  tagline: string;
  domain: DomainId;
  secondaryDomains?: DomainId[];
  category: MissionCategory;
  widgetKind: MissionWidgetKind;
  phases: MissionPhaseDef[];
  rewardEur: number;
  rewardRnd: number;
  rewardInf: number;
  trophyId?: string;
  storyHook: string;
  completionHeadline: string;
  durationHint?: string;
  requiredDomain?: DomainId;
}

export interface ActiveMissionState {
  defId: string;
  phaseIndex: number;
  progress: number;
  secondaryValue?: number; // e.g. rat sighting %, sect balance
  paused: boolean;
  startedDay: number;
  checklistDone?: boolean[]; // for rocket_checklist widget
}

export interface MissionSystemState {
  active: ActiveMissionState[];
  completedIds: string[];
  offeredIds: string[];
  dismissedIds: string[];
  lastRefreshDay: number;
}

export interface ComboLabState {
  signatureName: string;
  customName: string | null;
  warningLabel: string;
  flavorLine: string;
  activeSideEffects: string[];
  discoveredCombos: string[];
  nameSeedOffset: number;
  spicyScoville: number;
}

export type CharacterId =
  | 'bedenklich'
  | 'alfredo'
  | 'remington'
  | 'lukas'
  | 'ursula'
  | 'astra';

export type CharacterMood = 'erzfeind' | 'skeptisch' | 'neutral' | 'wohlgesonnen' | 'komplize';

export interface CharacterDialogChoice {
  id: string;
  label: string;
  isCombo?: boolean;
  comboTag?: string;
  requiresDomain?: DomainId;
  relationDelta: number;
  eurDelta?: number;
  rndDelta?: number;
  infDelta?: number;
  authoritiesDelta?: number;
  responseLine: string;
}

export interface CharacterDialogEpisode {
  id: string;
  characterId: CharacterId;
  title: string;
  line: string;
  triggerHint: string;
  choices: CharacterDialogChoice[];
}

export interface CharacterState {
  id: CharacterId;
  name: string;
  title: string;
  domain: DomainId;
  relation: number; // -100 .. +100
  mood: CharacterMood;
  meetings: number;
  lastSeenDay: number;
  favoriteQuote: string;
  unlockedEpisodes: string[];
}

export interface ChaosArcChoice {
  id: string;
  label: string;
  description: string;
  isCombo?: boolean;
  requiresDomain?: DomainId;
  eurCost?: number;
  relationCharacter?: CharacterId;
  relationDelta?: number;
  outcomeHeadline: string;
  outcomeBody: string;
}

export interface ChaosArcState {
  id: string;
  title: string;
  summary: string;
  startedDay: number;
  daysLeft: number;
  totalDays: number;
  severity: 'mild' | 'chaos' | 'legendary';
  disguiseName?: string;
  saltBanned?: boolean;
  prisonHq?: boolean;
  bonusTag?: string;
  choices: ChaosArcChoice[];
  characterId: CharacterId;
}

export interface CustomerReview {
  id: string;
  day: number;
  stars: 1 | 2 | 3 | 4 | 5;
  author: string;
  city: string;
  text: string;
  hook: string;
  soupName: string;
}

export interface TrophyDef {
  id: string;
  title: string;
  desc: string;
  flavor: string;
  category: 'gastro' | 'combo' | 'chaos' | 'empire' | 'npc' | 'secret';
}

export interface AlmanacState {
  discoveredComboNames: string[];
  discoveredTrophies: string[];
  records: {
    maxScoville: number;
    maxPricePerPortion: number;
    maxIceMeltedPct: number;
    totalChaosArcsSurvived: number;
    maxDirtyCashEur: number;
    longestRunDay: number;
    totalReviewsGenerated: number;
    totalRocketsLaunched: number;
  };
  unseenCount: number;
}

export interface ComedyDirectorState {
  lastModalDay: number;
  lastReviewDay: number;
  lastChaosDay: number;
  lastNpcDay: number;
  cooldownDays: number;
  activePace: 'ruhig' | 'aufbau' | 'eskalation';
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
  source?: 'local' | 'cloud';
}

export interface PersistentMeta {
  discoveredSynergies: string[];
  unlockedAchievements: string[];
  wins: number;
  gamesPlayed: number;
  longestRunDays: number;
  settings: GameSettings;
  // v4.2 onboarding & legal metadata
  completedTours?: string[];
  acceptedAgbVersion?: string | null;
  acceptedAgbAt?: string | null;
  telemetryOptOut?: boolean;
  // v6.1 Suppenaura meta tracking & cross-slot XP idempotency
  awardedRunIds?: string[];
  bestSuppenaura?: number;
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
  effectiveCost?: NodeCost;
  lockedByExclusiveNodeId?: string | null;
  exclusiveSiblingIds?: string[];
  poolPaymentPoolId?: string | null;
  poolPaymentAvailable?: number;
  blockedByFlag?: string | null;
  lockedByPathId?: string | null;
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
  {
    id: 'ore',
    name: 'Erze & Seltene Erden',
    short: 'Rohstoffe',
    category: 'domain',
    requiredDomain: 'explosiv',
    desc: 'Eisen-, Stahl- & Lithium-Lagerstätten (Australien, Brasilien, Schweden, Anden, China).',
    legendLow: 'Taubes Gestein',
    legendHigh: 'Erz-Hotspot',
  },
];

/** Additional specialized map-placeable infrastructure roles unlocked by skill nodes */
export const SPECIAL_MAP_TIERS: FacilityTier[] = [
  {
    key: 'zentralkueche',
    buildCostEur: 65000,
    capacity: 4200,
    upkeepEur: 1400,
    reachRadius: 14,
    role: 'hub',
    unlockNodeId: 'inf_zentralkueche',
  },
  {
    key: 'grosskueche',
    buildCostEur: 420000,
    capacity: 14000,
    upkeepEur: 5800,
    reachRadius: 26,
    role: 'hub',
    unlockNodeId: 'inf_ind_grosskueche',
  },
  {
    key: 'waschsalon',
    buildCostEur: 75000,
    capacity: 600,
    upkeepEur: 950,
    reachRadius: 1.5,
    role: 'launder',
    unlockNodeId: 'inf_mafia_waschsalon',
  },
  {
    key: 'startplatz',
    buildCostEur: 45000000,
    capacity: 8000,
    upkeepEur: 180000,
    reachRadius: 20,
    role: 'spaceport',
    unlockNodeId: 'inf_raum_startplatz',
  },
  {
    key: 'satellit',
    buildCostEur: 18000000,
    capacity: 0,
    upkeepEur: 65000,
    reachRadius: 30,
    role: 'satellite',
    unlockNodeId: 'inf_raum_sat_radar',
  },
  {
    key: 'traeger',
    buildCostEur: 25000000,
    capacity: 5500,
    upkeepEur: 140000,
    reachRadius: 18,
    role: 'carrier',
    unlockNodeId: 'inf_mil_flugzeugtraeger',
  },
  {
    key: 'spreng_tagebau',
    buildCostEur: 350000,
    capacity: 0,
    upkeepEur: 4200,
    reachRadius: 5,
    role: 'mine',
    unlockNodeId: 'inf_exp_tagebau',
  },
  {
    key: 'hochofen',
    buildCostEur: 1800000,
    capacity: 0,
    upkeepEur: 12000,
    reachRadius: 6,
    role: 'smelter',
    unlockNodeId: 'inf_exp_hochofen',
  },
  {
    key: 'ruestungsschmiede',
    buildCostEur: 8500000,
    capacity: 0,
    upkeepEur: 45000,
    reachRadius: 6,
    role: 'armory',
    unlockNodeId: 'inf_exp_schmiede',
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
  pyro: {
    label: 'Thermochemie & Pyro',
    short: 'Pyro',
    color: '#f97316',
    bg: 'rgba(249, 115, 22, 0.18)',
    border: '#fb923c',
    text: '#fdba74',
  },
  explosiv: {
    label: 'Bergbau & Explosiv',
    short: 'Explosiv',
    color: '#eab308',
    bg: 'rgba(234, 179, 8, 0.18)',
    border: '#facc15',
    text: '#fef08a',
  },
  tiefsee: {
    label: 'Tiefsee & Piraten',
    short: 'Tiefsee',
    color: '#0284c7',
    bg: 'rgba(2, 132, 199, 0.18)',
    border: '#38bdf8',
    text: '#7dd3fc',
  },
  tech: {
    label: 'Tech-Bro & Krypto-Brühe',
    short: 'Tech',
    color: '#6366f1',
    bg: 'rgba(99, 102, 241, 0.18)',
    border: '#818cf8',
    text: '#a5b4fc',
  },
  medien: {
    label: 'Showbiz & Spektakel',
    short: 'Showbiz',
    color: '#ec4899',
    bg: 'rgba(236, 72, 153, 0.18)',
    border: '#f472b6',
    text: '#f9a8d4',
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
    desc: 'Großzügiges Startkapital, mildere Konkurrenz und geduldige Gesundheitsämter.',
    startEur: 9000,
    startRnd: 25,
    startInf: 15,
    pressureMult: 0.72,
    resistanceMult: 0.88,
    revenueMult: 1.15,
    costMult: 0.9,
  },
  standard: {
    label: 'Standard',
    desc: 'Realistische Gastronomie-Margen, echte Lieferketten und anspruchsvolle Expansion.',
    startEur: 5000,
    startRnd: 18,
    startInf: 12,
    pressureMult: 1.0,
    resistanceMult: 1.0,
    revenueMult: 1.0,
    costMult: 1.0,
  },
  crisis: {
    label: 'Konzern-Krise',
    desc: 'Knappe Liquidität, aggressive Fast-Food-Verbände und strenge Kontrollen.',
    startEur: 3000,
    startRnd: 12,
    startInf: 8,
    pressureMult: 1.32,
    resistanceMult: 1.18,
    revenueMult: 0.92,
    costMult: 1.12,
  },
};

export type AuditOrigin = 'internal_node' | 'external_environment' | 'operational_network';

export type FrictionMetricSource =
  | 'avgSpoilageRate'
  | 'naturalness'
  | 'addiction'
  | 'globalMarketShare'
  | 'fastFoodBreak'
  | 'maxLocalSighting'
  | 'dropoutPressure'
  | 'highResRegionsAbove30'
  | 'requiredTagOnly';

export type FrictionTargetChannel =
  | 'trustPenalty'
  | 'competitionOffset'
  | 'opCostSurcharge'
  | 'siteExposureAdd';

export interface RegionalHotspotState {
  regionId: string;
  weightedScore: number;
  streakDays: number;
  citedCount: number;
  maxExposure: number;
}

export interface OperationalEquilibriumState {
  /** Customer trust multiplier (0.50 .. 1.15); drops immediately, recovers via EMA (alpha=0.28) */
  trustFactor: number;
  targetTrustFactor: number;
  lastTrustDelta: number;
  /** Ongoing competition headwind offset (0 .. 45), damped by marketResilience & PR centers */
  competitionFrictionPct: number;
  /** Ongoing operating cost surcharge multiplier (0 .. 0.45) from friction/overflow */
  opCostSurchargePct: number;
  /** Real liquidity & overdraft status (replaces kostenDruck bucket) */
  liquidityStress: {
    active: boolean;
    runwayDays: number;
    dailyOverdraftEur: number;
    lossStreakDays: number;
  };
  /** Spatial site exposure & dual-trigger enforcement state (replaces global 0-100% authoritiesLevel) */
  oversight: {
    maxSiteExposure: number;
    avgSiteExposure: number;
    exposedFacilityCount: number;
    citedFacilityCount: number;
    maxCitationDays: number;
    dailyFinesEur: number;
    globalSiteExposureAdd: number;
    hotspotRegions: RegionalHotspotState[];
    regionStreakDays: Record<string, number>;
    enforcementTriggerReason: 'regional_quorum' | 'single_site_default' | null;
  };
}

export interface EventTriggerLatch {
  latched: boolean;
  quietDays: number;
  lastTriggeredDay: number;
}

/** Flache, diskriminierte Union der streng typisierten, domänenfreien Simulations-Primitiven */
export type BehaviorPrimitiveBinding =
  | {
      primitive: 'producePool';
      poolId: string;
      sourceKind: 'tagCount' | 'facilityRole' | 'facilityModule';
      sourceKey: string;
      ratePerUnit: number;
      maxDailyInflow?: number;
    }
  | {
      primitive: 'convertPoolToCash';
      fromPoolId: string;
      capacitySourceKind: 'tagCount' | 'facilityRole' | 'facilitySpec' | 'facilityModule';
      capacitySourceKey: string;
      capacityPerUnit: number;
      cashMultiplier: number;
    }
  | {
      primitive: 'scaleByGridLayer';
      gridLayer: 'underworld' | 'authority' | 'wealth' | 'population' | 'ore' | 'guru';
      minCellValue: number;
      targetEffect: 'poolInflow' | 'revenueDrain' | 'localDemand';
      poolId?: string;
      factorAtMax: number;
      mitigatedByTag?: string;
    }
  | {
      primitive: 'climateThresholdRule';
      requiredTag: string;
      tempComparison: 'below' | 'above';
      thresholdC: number;
      targetMetric: 'logisticsThroughput' | 'spoilageRate' | 'localDemand';
      penaltyOrBonusFactor: number;
    }
  | {
      primitive: 'consumeCapacitySlot';
      slotPoolId: string;
      providedByRole: string;
      slotsPerProvider: number;
      consumedByRole: string;
      baseSlots: number;
    }
  | {
      primitive: 'poolOverflowRule';
      poolId: string;
      freeAllowance: number;
      fullScaleExcess: number;
      targetChannel: 'siteExposureAdd' | 'opCostSurcharge' | 'trustPenalty';
      maxEffect: number;
      origin: AuditOrigin;
    }
  | {
      primitive: 'stateFrictionRule';
      metricSource: FrictionMetricSource;
      direction: 'above' | 'below';
      startThreshold: number;
      fullThreshold: number;
      requiredTag?: string;
      shieldTags?: string[];
      shieldReductionPerTag?: number;
      maxShieldReduction?: number;
      targetChannel: FrictionTargetChannel;
      maxEffect: number;
      origin: AuditOrigin;
    }
  | {
      primitive: 'allowPoolForCost';
      poolId: string;
      eligibleUpgradeTag: string;
      maxShareOfEurCost: number;
    }
  | {
      primitive: 'quotaContractRule';
      activationTag: string;
      dailyPortionQuotaPerRegion: number;
      dailyBonusEur: number;
      missedQuotaFineEur: number;
      missedQuotaExposureAdd: number;
      origin: AuditOrigin;
    };

/** Kausal-Herkunft (wird beim Einlesen/Aggregieren direkt an jedes Binding gehängt) */
export interface PrimitiveProvenance {
  bindingId: string;
  sourceNodeId?: string;
  sourceTagId?: string;
  auditTemplateId?: string;
}

/** Zur Laufzeit aufgelöstes Binding inklusive direkter Kausal-Referenz */
export type ResolvedPrimitiveBinding = BehaviorPrimitiveBinding & PrimitiveProvenance;

/** Deklarative Metadaten eines generischen Ressourcen-Pools */
export interface ResourcePoolDef {
  poolId: string;
  label: string;
  unit: string;
  unsecuredOnCrackdown: boolean;
}

/** Laufzeitzustand eines generischen Ressourcen-Pools */
export interface ResourcePoolRuntime {
  poolId: string;
  amount: number;
  dailyProduced: number;
  dailyConvertedOrConsumed: number;
  dailyCapacity: number;
  peakAmount: number;
  bottleneckRatio: number;
}

/** Sprachfreier Kausal-Befund aus dem Simulations-Tick (0 Prosa im Engine-Kern!) */
export interface AuditFinding {
  id: string;
  templateId: string;
  department: 'buchhaltung' | 'logistik' | 'kueche' | 'rechtsabteilung' | 'verwaltung';
  origin: AuditOrigin;
  severity: 'hinweis' | 'warnung' | 'kritisch';
  sourceNodeId?: string;
  sourceRegionIds?: string[];
  impactScore: number;
  metrics: Record<string, number>;
}

/** Deklarative UI-Textschablone in den JSON-Daten (wird erst beim Rendern befüllt) */
export interface AuditProseTemplate {
  templateId: string;
  department: AuditFinding['department'];
  defaultOrigin?: AuditOrigin;
  headlineTemplate: string;
  bodyTemplate: string;
}

export type GovernanceMeasureId = 'chargen_rueckruf' | 'compliance_etat' | 'standort_umbau';

/** Träge Präventions-Maßnahme & 30-Tage-Bewährungszustand */
export interface AuthorityGovernanceState {
  skepticismLevel: number; // 0..3
  lastMeasureDay: number;
  activeMeasures: Array<{
    measureId: GovernanceMeasureId;
    startedDay: number;
    warmupDaysLeft: number;
    activeDaysLeft: number;
    effectiveDailyDamping: number;
    dailyEurUpkeep: number;
  }>;
  probation: {
    daysRemaining: number;
    dampingFactor: number;
    sealedRegionsUntilDay: Record<string, number>;
  };
}

export interface EnforcementDirectiveChoice {
  id: string;
  label: string;
  description: string;
  upfrontEurCost?: number;
  upfrontInfCost?: number;
}

/** Gezielter Regionaler / Standort-Vollstreckungs-Bescheid */
export interface EnforcementNoticeState {
  id: string;
  day: number;
  caseNumber: string;
  triggerReason?: 'regional_quorum' | 'single_site_default';
  primaryRegionId?: string;
  seizedFacilitiesCount: number;
  remainingFacilitiesCount: number;
  affectedRegionIds: string[];
  confiscatedEur: number;
  protectedFloorEur: number;
  confiscatedPools: Array<{ poolId: string; amount: number }>;
  sealedDays: number;
  probationDays: number;
  directives: EnforcementDirectiveChoice[];
}

export interface ExclusiveForkGroupDef {
  groupId: string;
  label: string;
  nodeIds: string[];
}

export interface BlockedGateRuleDef {
  gateEventId: string;
  blockedFlag: string;
  legacyDomain: DomainId;
  blockedPathIds: string[];
}

export interface DeclarativeBindingEntry {
  bindingId: string;
  auditTemplateId?: string;
  triggerTag?: string;
  triggerNodeId?: string;
  binding: BehaviorPrimitiveBinding;
}

export interface PrimitiveRulesFileData {
  version: string;
  pools: ResourcePoolDef[];
  bindings: DeclarativeBindingEntry[];
  exclusiveGroups: ExclusiveForkGroupDef[];
  blockedGateRules: BlockedGateRuleDef[];
  auditTemplates: AuditProseTemplate[];
}

