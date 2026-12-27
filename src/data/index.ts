import rezeptRaw from './rezept_tree.json';
import infrastrukturRaw from './infrastruktur_tree.json';
import specialsRaw from './specials_tree.json';
import metaRaw from './synergies_and_tags.json';
import type {
  BasePhysics,
  FacilityTier,
  IndexedSkillNode,
  PressureDef,
  PressureId,
  RegionData,
  SynergiesAndTagsData,
  SynergyDef,
  SystemTagDef,
  TabId,
  TreeData,
} from '../types/game';

export const REZEPT_TREE = rezeptRaw as unknown as TreeData;
export const INFRASTRUKTUR_TREE = infrastrukturRaw as unknown as TreeData;
export const SPECIALS_TREE = specialsRaw as unknown as TreeData;
export const GAME_META = metaRaw as unknown as SynergiesAndTagsData;

export const TREES_BY_TAB: Record<TabId, TreeData> = {
  rezept: REZEPT_TREE,
  infrastruktur: INFRASTRUKTUR_TREE,
  specials: SPECIALS_TREE,
};

export const BASE_PHYSICS: BasePhysics = REZEPT_TREE.basePhysics ?? {
  shelfLifeDays: 2,
  temp: 'hot',
  stability: 10,
  nutrition: 20,
  naturalness: 80,
  addiction: 5,
};

export const ALL_NODES: IndexedSkillNode[] = [
  ...REZEPT_TREE.nodes.map((n) => ({ ...n, tab: 'rezept' as TabId })),
  ...INFRASTRUKTUR_TREE.nodes.map((n) => ({ ...n, tab: 'infrastruktur' as TabId })),
  ...SPECIALS_TREE.nodes.map((n) => ({ ...n, tab: 'specials' as TabId })),
];

export const NODE_MAP: Record<string, IndexedSkillNode> = Object.fromEntries(
  ALL_NODES.map((node) => [node.id, node])
);

export const SYSTEM_TAGS: SystemTagDef[] = GAME_META.systemTags;
export const SYSTEM_TAG_MAP: Record<string, SystemTagDef> = Object.fromEntries(
  SYSTEM_TAGS.map((t) => [t.id, t])
);

export const PRESSURES: PressureDef[] = GAME_META.pressures;
export const PRESSURE_MAP: Record<PressureId, PressureDef> = Object.fromEntries(
  PRESSURES.map((p) => [p.id, p])
) as Record<PressureId, PressureDef>;

export const REGIONS: RegionData[] = GAME_META.regions;
export const REGION_MAP: Record<string, RegionData> = Object.fromEntries(
  REGIONS.map((r) => [r.id, r])
);

export const SYNERGIES: SynergyDef[] = GAME_META.synergies;
export const SYNERGY_MAP: Record<string, SynergyDef> = Object.fromEntries(
  SYNERGIES.map((s) => [s.id, s])
);

export const ALL_FACILITY_TIERS: FacilityTier[] = INFRASTRUKTUR_TREE.nodes
  .filter((n): n is typeof n & { facilityTier: FacilityTier } => Boolean(n.facilityTier))
  .map((n) => n.facilityTier);

export const FACILITY_TIER_MAP: Record<string, FacilityTier> = Object.fromEntries(
  ALL_FACILITY_TIERS.map((ft) => [ft.key, ft])
);

export const FACILITY_TIER_LABELS: Record<string, string> = {
  stand: 'Suppenstand',
  dreirad: 'Dreirad',
  foodtruck: 'Food-Truck',
  bistro: 'Eck-Bistro',
  diner: 'Suppen-Diner',
  flagship: 'Flagship',
  drivethru: 'Drive-Thru',
  megakuppel: 'Mega-Kuppel',
  feldkueche: 'Feldküche',
  kaserne: 'Kasernen-Kantine',
  bunker: 'Bunker-Küche',
  tempel: 'Tempel-Filiale',
  mondkantine: 'Mond-Kantine',
};

export const TOTAL_POPULATION_M: number = REGIONS.reduce((acc, r) => acc + r.populationM, 0);
