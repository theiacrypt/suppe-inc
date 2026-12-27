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

export interface SkillNodeData {
  id: string;
  domain: DomainId;
  ring: number;
  q: number;
  r: number;
  name: string;
  cost: NodeCost;
  prereq: string[];
  crossTabPrereq?: string[];
  eventGate?: string;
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
}

export interface GameSettings {
  volume: number; // 0..1
  muted: boolean;
  animSpeed: 'slow' | 'normal' | 'fast';
  highContrast: boolean;
}

export interface GameStats {
  peakDailyProfit: number;
  peakDailyRevenue: number;
  totalFacilitiesBuilt: number;
  crisesMitigated: number;
  eventsResolved: number;
  synergiesTriggered: number;
  dominantDomain: DomainId;
  daysToHalfWorld: number | null;
}

export interface GameState {
  version: number;
  phase: 'menu' | 'select_hq' | 'playing' | 'victory' | 'defeat';
  companyName: string;
  difficulty: DifficultyId;
  day: number;
  speed: 0 | 1 | 2 | 4;
  hqRegionId: string | null;

  eur: number;
  rnd: number;
  inf: number;

  globalMarketShare: number; // 0..100
  authoritiesLevel: number; // 0..100

  unlockedNodes: string[]; // all node IDs across all 3 tabs
  unlockedEventGates: string[];
  activeSynergies: string[];
  unlockedAchievements: string[];

  regions: Record<string, RegionState>;
  pressures: Record<PressureId, PressureState>;
  physics: SoupPhysics;
  mods: AggregatedModifiers;
  finance: DailyFinanceReport;

  causalQueue: CausalQueueItem[];
  activeEvent: GameEvent | null;
  pendingEvents: GameEvent[];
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
  missingCrossTabPrereqs: string[];
  missingEventGate: string | null;
  missingResources: { eur: number; rnd: number; inf: number };
  physicsWarnings: string[];
}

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
    startEur: 1200,
    startRnd: 25,
    startInf: 15,
    pressureMult: 0.65,
    resistanceMult: 0.85,
    revenueMult: 1.25,
    costMult: 0.85,
  },
  standard: {
    label: 'Standard',
    desc: 'Das vorgesehene Konzern-Erlebnis mit fairem Risiko-Nutzen-Gleichgewicht.',
    startEur: 850,
    startRnd: 18,
    startInf: 10,
    pressureMult: 1.0,
    resistanceMult: 1.0,
    revenueMult: 1.0,
    costMult: 1.0,
  },
  crisis: {
    label: 'Konzern-Krise',
    desc: 'Knappe Liquidität, aggressive Fast-Food-Verbände und wachsame Ermittler.',
    startEur: 620,
    startRnd: 12,
    startInf: 6,
    pressureMult: 1.35,
    resistanceMult: 1.2,
    revenueMult: 0.9,
    costMult: 1.12,
  },
};
