export type BipolarAxisId =
  | 'viscosity'
  | 'ph'
  | 'temperature'
  | 'ecology'
  | 'naturalness'
  | 'bioActivity';

export interface BipolarAxisState {
  id: BipolarAxisId;
  lowLabel: string;
  highLabel: string;
  /** Soft-asymptotic low pole intensity (0..100) */
  low: number;
  /** Soft-asymptotic high pole intensity (0..100) */
  high: number;
  /** Pre-asymptote raw inputs (preserved for homogenizers & stacking) */
  rawLow: number;
  rawHigh: number;
  /** Net directional balance: high - low (-100..+100) */
  net: number;
  /** Coexistence / paradox magnitude: min(low, high) (0..100) */
  paradox: number;
  /** Total span: low + high (0..200) */
  span: number;
  /** Dry systemic effect label when paradox is elevated */
  paradoxEffectLabel: string;
}

export type BipolarPredicateKind =
  | 'pureHigh'
  | 'pureLow'
  | 'hasHigh'
  | 'hasLow'
  | 'paradox';

export interface BipolarPredicate {
  kind: BipolarPredicateKind;
  axis: BipolarAxisId;
  threshold: number;
}

export interface SandboxPhysicsState {
  axes: Record<BipolarAxisId, BipolarAxisState>;
  /** Weighted meta-metric derived from active paradox values across all 6 bipolar axes */
  incoherence: number;
  activeParadoxAxes: BipolarAxisId[];
  // Unipolar intensities (0..100)
  addiction: number;
  flammability: number;
  exoticRadiation: number;
  flavorPolarization: number;
  thermalEnergy: number;
  hazardousness: number;
  // Active homogenizer strength reducing paradoxes
  homogenizerStrength: number;
}

export interface MediaCultureState {
  curiosityHype: number;
  scandalFatigue: number;
  memeticPenetration: number;
  conspiracyIndex: number;
  trust: {
    consumers: number;
    parents: number;
    science: number;
    politics: number;
    finance: number;
  };
}

export type InstitutionId =
  | 'bernd'
  | 'finanzamt'
  | 'wissenschaft'
  | 'versicherer'
  | 'who'
  | 'geheimdienst'
  | 'kartellamt'
  | 'umwelt'
  | 'eu'
  | 'un';

export type CoreInstitutionId =
  | 'bernd'
  | 'finanzamt'
  | 'wissenschaft'
  | 'versicherer'
  | 'who'
  | 'geheimdienst';

export type InstitutionStage =
  | 'dormant'
  | 'watching'
  | 'active'
  | 'conflict'
  | 'countered';

export interface InstitutionState {
  id: InstitutionId;
  name: string;
  shortLabel: string;
  tier: 1 | 2 | 3 | 4;
  isCore: boolean;
  attention: number; // 0..100
  escalationLevel: 0 | 1 | 2 | 3;
  stage: InstitutionStage;
  jurisdictionScope: string;
  primaryDriver: string;
  counteredById?: string;
  counteredByLabel?: string;
  counteredDay?: number;
  handedOverTo?: InstitutionId;
  activeConflictWith?: InstitutionId[];
  lastTickerDay?: number;
}

export interface JurisdictionConflict {
  id: string;
  pair: [InstitutionId, InstitutionId];
  topic: string;
  startedDay: number;
  dampingLabel: string;
}

export interface EcologySupplyState {
  regionalSaturationAvg: number; // 0..100
  energyThermalBalance: number; // -100..+100 (positive = excess heat/fuel)
  hazmatRisk: number; // 0..100
  /** Dynamic biological rodent wave (0..100 normalized index) */
  rodentPopulation: number;
  rodentCarryingCapacity: number;
  rodentEffectiveSightingRisk: number; // 0..100
  /** Dynamic insect swarm health (0..100) */
  insectSwarmHealth: number;
  insurancePremiumEurPerDay: number;
  liabilityPressure: number; // 0..100
}

export interface ShadowFinanceState {
  dirtyCashFlow: number;
  launderingUtilization: number; // 0..1
  taxGrayZone: number; // 0..100
  depreciationTricks: number; // 0..100
  brandBubble: number; // 0..100
  legalCostsEurPerDay: number;
}

export interface SandboxReactionDef {
  id: string;
  name: string;
  kind: 'signature_synergy' | 'paradox' | 'extreme' | 'counter' | 'conflict' | 'tipping';
  channel: 'ticker' | 'dossier' | 'handover';
  requiredNodes?: string[];
  requiredTags?: string[];
  predicates?: BipolarPredicate[];
  minScalars?: {
    addiction?: number;
    flammability?: number;
    exoticRadiation?: number;
    incoherence?: number;
    rodentPopulation?: number;
    globalMarketShare?: number;
    brandBubble?: number;
    taxGrayZone?: number;
    conspiracyIndex?: number;
  };
  requiresBerndActive?: boolean;
  countersBernd?: boolean;
  berndExitTitle?: string;
  berndExitBody?: string;
  handsOverTo?: InstitutionId;
  headline: string;
  body?: string;
  accentColor?: string;
}

export interface RedactedSegment {
  text: string;
  redacted?: boolean;
}

export interface IntelState {
  intelLevel: 0 | 1 | 2 | 3;
  intelRevealed: boolean;
  intelRevealedByNodeId?: string;
  intelFirstActiveDay?: number;
  triggeredIntelAnomalies: string[];
}

export interface SandboxEnginesState {
  physics: SandboxPhysicsState;
  media: MediaCultureState;
  institutions: Record<InstitutionId, InstitutionState>;
  conflicts: JurisdictionConflict[];
  ecology: EcologySupplyState;
  shadowFinance: ShadowFinanceState;
  /** Semantic tags inferred from all unlocked upgrades */
  semanticTags: string[];
  /** Signature / paradox reaction IDs currently active mechanically */
  activeReactionIds: string[];
  /** Strict oncePerRun registry for all reactions, headlines, notices, and exits */
  oncePerRunFiredIds: string[];
  berndCountered: boolean;
  berndExitId?: string;
  berndExitDay?: number;
  /** Covert Geheimdienst state (hidden until revealed by an asymmetric upgrade) */
  intel?: IntelState;
  /** Human-readable causal links for the collapsible diagnostics drawer */
  liveFeedbackChains: string[];
}
