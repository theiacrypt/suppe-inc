import pathsRaw from './paths_tree.json';
import metaRaw from './synergies_and_tags.json';
import countriesSimRaw from './countries_sim.json';
import primitiveRulesRaw from './primitive_rules.json';
import {
  SPECIAL_MAP_TIERS,
  type AuditProseTemplate,
  type BasePhysics,
  type BlockedGateRuleDef,
  type ExclusiveForkGroupDef,
  type FacilityRole,
  type FacilityTier,
  type IndexedSkillNode,
  type PathTreeFileData,
  type PressureDef,
  type PressureId,
  type PrimitiveRulesFileData,
  type RegionData,
  type ResourcePoolDef,
  type SynergiesAndTagsData,
  type SynergyDef,
  type SystemTagDef,
  type TabId,
  type UpgradePathDef,
} from '../types/game';

export const PATHS_TREE = pathsRaw as unknown as PathTreeFileData;
export const GAME_META = metaRaw as unknown as SynergiesAndTagsData;
export const PRIMITIVE_RULES = primitiveRulesRaw as unknown as PrimitiveRulesFileData;
export const COUNTRIES_SIM = countriesSimRaw as unknown as {
  total: number;
  regions: RegionData[];
  countryLonLat: Record<string, { lon: number; lat: number }>;
  isoToCountryId: Record<string, string>;
};

export const RESOURCE_POOL_DEFS: ResourcePoolDef[] = PRIMITIVE_RULES.pools;
export const POOL_DEF_MAP: Record<string, ResourcePoolDef> = Object.fromEntries(
  RESOURCE_POOL_DEFS.map((p) => [p.poolId, p])
);

export const AUDIT_TEMPLATES: AuditProseTemplate[] = PRIMITIVE_RULES.auditTemplates;
export const AUDIT_TEMPLATE_MAP: Record<string, AuditProseTemplate> = Object.fromEntries(
  AUDIT_TEMPLATES.map((t) => [t.templateId, t])
);

export const EXCLUSIVE_FORK_GROUPS: ExclusiveForkGroupDef[] = PRIMITIVE_RULES.exclusiveGroups;
export const EXCLUSIVE_GROUP_MAP: Record<string, ExclusiveForkGroupDef> = Object.fromEntries(
  EXCLUSIVE_FORK_GROUPS.map((g) => [g.groupId, g])
);

export const EXCLUSIVE_GROUP_BY_NODE_ID: Record<string, ExclusiveForkGroupDef> = {};
export const EXCLUSIVE_SIBLINGS_BY_NODE_ID: Record<string, string[]> = {};
for (const grp of EXCLUSIVE_FORK_GROUPS) {
  for (const nid of grp.nodeIds) {
    EXCLUSIVE_GROUP_BY_NODE_ID[nid] = grp;
    EXCLUSIVE_SIBLINGS_BY_NODE_ID[nid] = grp.nodeIds.filter((other) => other !== nid);
  }
}

export const BLOCKED_GATE_RULES: BlockedGateRuleDef[] = PRIMITIVE_RULES.blockedGateRules;
export const BLOCKED_GATE_BY_EVENT_ID: Record<string, BlockedGateRuleDef> = Object.fromEntries(
  BLOCKED_GATE_RULES.map((r) => [r.gateEventId, r])
);
export const BLOCKED_PATHS_BY_FLAG: Record<string, string[]> = Object.fromEntries(
  BLOCKED_GATE_RULES.map((r) => [r.blockedFlag, r.blockedPathIds])
);

export const UPGRADE_PATHS: UpgradePathDef[] = PATHS_TREE.paths;
export const PATH_MAP: Record<string, UpgradePathDef> = Object.fromEntries(
  UPGRADE_PATHS.map((p) => [p.id, p])
);
export const STARTER_PATH_IDS: string[] = UPGRADE_PATHS.filter((p) => p.starter).map((p) => p.id);

function inferLegacyTab(nodeId: string): TabId {
  if (nodeId.startsWith('inf_')) return 'infrastruktur';
  if (nodeId.startsWith('spc_')) return 'specials';
  return 'rezept';
}

function computePathDepthMap(path: UpgradePathDef): Map<string, number> {
  const children = new Map<string, string[]>();
  const anchors: string[] = [];
  for (const n of path.nodes) {
    if ((n.prereq?.length ?? 0) === 0) {
      anchors.push(n.id);
    } else {
      for (const pid of n.prereq) {
        const list = children.get(pid) ?? [];
        list.push(n.id);
        children.set(pid, list);
      }
    }
  }
  const depth = new Map<string, number>();
  const queue: Array<[string, number]> = anchors.map((id) => [id, 0]);
  while (queue.length > 0) {
    const [id, d] = queue.shift()!;
    if (depth.has(id)) continue;
    depth.set(id, d);
    for (const cid of children.get(id) ?? []) {
      if (!depth.has(cid)) queue.push([cid, d + 1]);
    }
  }
  return depth;
}

export const BASE_PHYSICS: BasePhysics = PATHS_TREE.basePhysics ?? {
  shelfLifeDays: 2,
  temp: 'hot',
  stability: 10,
  nutrition: 20,
  naturalness: 80,
  addiction: 5,
  flammability: 0,
};

export const ALL_NODES: IndexedSkillNode[] = UPGRADE_PATHS.flatMap((p) => {
  const depthMap = computePathDepthMap(p);
  const isStarterPath = Boolean(p.starter);
  return p.nodes.map((n) => {
    const grp = EXCLUSIVE_GROUP_BY_NODE_ID[n.id];
    return {
      ...n,
      ...(grp && !n.exclusiveGroup
        ? { exclusiveGroup: grp.groupId, exclusiveLabel: grp.label }
        : {}),
      pathId: p.id,
      pathDepth: depthMap.get(n.id) ?? 0,
      isStarterPath,
      tab: inferLegacyTab(n.id),
    };
  });
});

export const NODE_MAP: Record<string, IndexedSkillNode> = Object.fromEntries(
  ALL_NODES.map((node) => [node.id, node])
);

export const NODE_PATH_MAP: Record<string, UpgradePathDef> = Object.fromEntries(
  ALL_NODES.map((node) => [node.id, PATH_MAP[node.pathId]])
);

export const SYSTEM_TAGS: SystemTagDef[] = GAME_META.systemTags;
export const SYSTEM_TAG_MAP: Record<string, SystemTagDef> = Object.fromEntries(
  SYSTEM_TAGS.map((t) => [t.id, t])
);

export const PRESSURES: PressureDef[] = GAME_META.pressures;
export const PRESSURE_MAP: Record<PressureId, PressureDef> = Object.fromEntries(
  PRESSURES.map((p) => [p.id, p])
) as Record<PressureId, PressureDef>;

export const REGIONS: RegionData[] = COUNTRIES_SIM.regions;
export const REGION_MAP: Record<string, RegionData> = Object.fromEntries(
  REGIONS.map((r) => [r.id, r])
);

export const SYNERGIES: SynergyDef[] = GAME_META.synergies;
export const SYNERGY_MAP: Record<string, SynergyDef> = Object.fromEntries(
  SYNERGIES.map((s) => [s.id, s])
);

export function getFacilityRoleForTierKey(tierKey: string): FacilityRole {
  const special = SPECIAL_MAP_TIERS.find((t) => t.key === tierKey);
  if (special?.role) return special.role;
  switch (tierKey) {
    case 'zentralkueche':
    case 'grosskueche':
    case 'bunker':
      return 'hub';
    case 'waschsalon':
      return 'launder';
    case 'tempel':
      return 'temple';
    case 'feldkueche':
    case 'kaserne':
      return 'military';
    case 'startplatz':
      return 'spaceport';
    case 'satellit':
      return 'satellite';
    case 'traeger':
      return 'carrier';
    case 'spreng_tagebau':
      return 'mine';
    case 'hochofen':
      return 'smelter';
    case 'ruestungsschmiede':
      return 'armory';
    default:
      return 'retail';
  }
}

const TREE_FACILITY_TIERS: FacilityTier[] = ALL_NODES
  .filter((n): n is typeof n & { facilityTier: FacilityTier } => Boolean(n.facilityTier))
  .map((n) => ({
    ...n.facilityTier,
    role: getFacilityRoleForTierKey(n.facilityTier.key),
    unlockNodeId: n.id,
  }));

export const ALL_FACILITY_TIERS: FacilityTier[] = [
  ...TREE_FACILITY_TIERS,
  ...SPECIAL_MAP_TIERS,
];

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
  zentralkueche: 'Zentralküche (Hub)',
  grosskueche: 'Großküche (Hub)',
  waschsalon: 'Tarn-Waschsalon',
  feldkueche: 'Feldküche',
  kaserne: 'Kasernen-Kantine',
  bunker: 'Bunker-Hub',
  tempel: 'Tempel-Filiale',
  startplatz: 'Weltraumbahnhof',
  satellit: 'Orbital-Satellit',
  traeger: 'Suppen-Träger (See)',
  mondkantine: 'Mond-Kantine',
  spreng_tagebau: 'Spreng-Tagebau',
  hochofen: 'Suppen-Hochofen',
  ruestungsschmiede: 'Rüstungsschmiede',
};

export const TOTAL_POPULATION_M: number = REGIONS.reduce((acc, r) => acc + r.populationM, 0);
