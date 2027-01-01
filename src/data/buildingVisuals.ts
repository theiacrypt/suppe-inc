import type { GameState, PlacedFacility } from '../types/game';

export const BUILDING_SPRITE_SIZE = 64;

export const BUILDING_BASE_TIERS = [
  'stand',
  'dreirad',
  'foodtruck',
  'bistro',
  'diner',
  'flagship',
  'drivethru',
  'megakuppel',
  'zentralkueche',
  'grosskueche',
  'waschsalon',
  'feldkueche',
  'kaserne',
  'bunker',
  'tempel',
  'startplatz',
  'satellit',
  'traeger',
  'mondkantine',
  'spreng_tagebau',
  'hochofen',
  'ruestungsschmiede',
] as const;

export const BUILDING_OVERLAY_IDS = [
  // Skill-Tree 1: Rezept
  'rezept_hot',
  'rezept_cold',
  'rezept_dual',
  'rezept_gourmet',
  'rezept_bio',
  'rezept_pyro',
  'rezept_addict',
  // Skill-Tree 2: Infrastruktur
  'infra_cooling',
  'infra_franchise',
  'infra_tech',
  'infra_orbit',
  // Skill-Tree 3: Specials
  'special_media',
  'special_mafia',
  'special_guru',
  'special_military',
  // Facility Specializations
  'role_sekten_hq',
  'role_schatten_waschkueche',
  'role_gourmet_flaggschiff',
  'role_versuchskueche',
  'role_pr_zentrale',
  'role_militaer_depot',
  // Facility Modules
  'mod_kuehl_puffer',
  'mod_allwetter_zelt',
  'mod_vip_terminal',
  'mod_solar_kessel',
  'mod_meditationsecke',
  'mod_hinterzimmer_safe',
  'mod_hub_turbo_flotte',
] as const;

export type BuildingOverlayId = (typeof BUILDING_OVERLAY_IDS)[number];

export interface ActiveVisualBadge {
  id: BuildingOverlayId;
  label: string;
  source: 'rezept' | 'infrastruktur' | 'specials' | 'role' | 'module';
  color: string;
}

export interface BuildingSpriteComposition {
  baseUrl: string;
  overlayUrls: string[];
  animatedOverlayUrls: string[];
  activeBadges: ActiveVisualBadge[];
  steamTone: 'warm' | 'cold' | 'dual' | 'pyro' | 'bio' | 'addict' | 'none';
}

export function getBuildingBaseUrl(tierKey: string): string {
  const known = (BUILDING_BASE_TIERS as readonly string[]).includes(tierKey)
    ? tierKey
    : 'stand';
  return `/buildings/${known}.png`;
}

export function getOverlayUrl(overlayId: BuildingOverlayId): string {
  return `/buildings/overlays/${overlayId}.png`;
}

export interface GlobalBuildingVisuals {
  key: string;
  infraSpecialStaticUrls: string[];
  rezeptStaticUrls: string[];
  rezeptAnimatedUrls: string[];
  steamTone: BuildingSpriteComposition['steamTone'];
}

export interface FastBuildingSpriteLayers {
  compositeKey: string;
  baseUrl: string;
  staticOverlayUrls: string[];
  animatedOverlayUrls: string[];
}

const ROLE_OVERLAY_URL: Partial<Record<NonNullable<PlacedFacility['specialization']>, string>> = {
  sekten_hq: getOverlayUrl('role_sekten_hq'),
  schatten_waschkueche: getOverlayUrl('role_schatten_waschkueche'),
  gourmet_flaggschiff: getOverlayUrl('role_gourmet_flaggschiff'),
  versuchskueche: getOverlayUrl('role_versuchskueche'),
  pr_zentrale: getOverlayUrl('role_pr_zentrale'),
  militaer_depot: getOverlayUrl('role_militaer_depot'),
};

const MODULE_OVERLAY_URL: Record<string, string> = {
  kuehl_puffer: getOverlayUrl('mod_kuehl_puffer'),
  allwetter_zelt: getOverlayUrl('mod_allwetter_zelt'),
  vip_terminal: getOverlayUrl('mod_vip_terminal'),
  solar_kessel: getOverlayUrl('mod_solar_kessel'),
  meditationsecke: getOverlayUrl('mod_meditationsecke'),
  hinterzimmer_safe: getOverlayUrl('mod_hinterzimmer_safe'),
  hub_turbo_flotte: getOverlayUrl('mod_hub_turbo_flotte'),
};

const GLOBAL_VISUALS_CACHE = new WeakMap<
  Pick<GameState, 'physics' | 'mods' | 'unlockedNodes'>,
  GlobalBuildingVisuals
>();

/**
 * Resolves the skill-tree-wide overlays ONCE per render state object (cached via WeakMap),
 * avoiding O(unlockedNodes) Set allocations for every visible building on the map canvas.
 */
export function resolveGlobalBuildingVisuals(
  state: Pick<GameState, 'physics' | 'mods' | 'unlockedNodes'>
): GlobalBuildingVisuals {
  const cached = GLOBAL_VISUALS_CACHE.get(state);
  if (cached) return cached;

  const tags = state.mods.activeTags;
  const owned = new Set(state.unlockedNodes);
  const physics = state.physics;

  const infraSpecialIds: BuildingOverlayId[] = [];
  if (owned.has('inf_kuehl_lkw') || (tags['kuehlkette'] ?? 0) > 0) {
    infraSpecialIds.push('infra_cooling');
  }
  if (state.mods.expansionMode !== 'manual' || owned.has('inf_franchise_handbuch')) {
    infraSpecialIds.push('infra_franchise');
  }
  if (
    (tags['tech_hype'] ?? 0) > 0 ||
    (tags['robotik'] ?? 0) > 0 ||
    owned.has('inf_ind_grosskueche')
  ) {
    infraSpecialIds.push('infra_tech');
  }
  if ((tags['orbital_logistik'] ?? 0) > 0 || owned.has('inf_raum_sat_radar')) {
    infraSpecialIds.push('infra_orbit');
  }
  if ((tags['medien_kontrolle'] ?? 0) > 0 || (tags['showbiz_glamour'] ?? 0) > 0) {
    infraSpecialIds.push('special_media');
  }
  if ((tags['untergrund_netz'] ?? 0) > 0 || (tags['tarnung'] ?? 0) > 0) {
    infraSpecialIds.push('special_mafia');
  }
  if ((tags['kult_hingabe'] ?? 0) > 0 || (tags['religionsschutz'] ?? 0) > 0) {
    infraSpecialIds.push('special_guru');
  }
  if ((tags['militaer_freigabe'] ?? 0) > 0 || (tags['ruestung'] ?? 0) > 0) {
    infraSpecialIds.push('special_military');
  }

  const rezeptStaticIds: BuildingOverlayId[] = [];
  const rezeptAnimatedIds: BuildingOverlayId[] = [];
  let steamTone: BuildingSpriteComposition['steamTone'] = 'none';

  if ((tags['pyro_treibstoff'] ?? 0) > 0 || (physics.flammability ?? 0) >= 25) {
    steamTone = 'pyro';
    rezeptAnimatedIds.push('rezept_pyro');
  } else if (physics.temp === 'dual') {
    steamTone = 'dual';
    rezeptAnimatedIds.push('rezept_dual');
  } else if (physics.temp === 'cold') {
    steamTone = 'cold';
    rezeptAnimatedIds.push('rezept_cold');
  } else {
    steamTone = 'warm';
    rezeptAnimatedIds.push('rezept_hot');
  }

  if ((tags['gourmet_status'] ?? 0) > 0) {
    rezeptStaticIds.push('rezept_gourmet');
  }
  if ((tags['bio_alchemie'] ?? 0) > 0) {
    if (steamTone === 'warm') steamTone = 'bio';
    rezeptAnimatedIds.push('rezept_bio');
  }
  if (physics.addiction >= 45 || (tags['suchterzeugend'] ?? 0) > 0) {
    if (steamTone === 'warm') steamTone = 'addict';
    rezeptAnimatedIds.push('rezept_addict');
  }

  const result: GlobalBuildingVisuals = {
    key: `${infraSpecialIds.join(',')}|${rezeptStaticIds.join(',')}`,
    infraSpecialStaticUrls: infraSpecialIds.map(getOverlayUrl),
    rezeptStaticUrls: rezeptStaticIds.map(getOverlayUrl),
    rezeptAnimatedUrls: rezeptAnimatedIds.map(getOverlayUrl),
    steamTone,
  };
  GLOBAL_VISUALS_CACHE.set(state, result);
  return result;
}

/**
 * Zero-Set, zero-badge fast resolver for hot WorldMap Canvas loops.
 * Separates static overlays (eligible for 64×64 offscreen composite caching) from animated steam/aroma overlays.
 */
export function resolveBuildingSpriteUrlsFast(
  fac: Pick<PlacedFacility, 'tierKey' | 'role' | 'specialization' | 'installedModules'>,
  globalVis: GlobalBuildingVisuals
): FastBuildingSpriteLayers {
  const baseUrl = getBuildingBaseUrl(fac.tierKey);
  if (fac.role === 'satellite') {
    return {
      compositeKey: baseUrl,
      baseUrl,
      staticOverlayUrls: [],
      animatedOverlayUrls: [],
    };
  }

  const specUrl =
    fac.specialization && fac.specialization !== 'none'
      ? ROLE_OVERLAY_URL[fac.specialization]
      : undefined;
  const mods = fac.installedModules;
  const hasMods = Boolean(mods && mods.length > 0);

  const staticOverlayUrls: string[] = [];
  for (let i = 0; i < globalVis.infraSpecialStaticUrls.length; i++) {
    staticOverlayUrls.push(globalVis.infraSpecialStaticUrls[i]);
  }
  if (specUrl) staticOverlayUrls.push(specUrl);
  let modKey = '';
  if (hasMods && mods) {
    for (let i = 0; i < mods.length; i++) {
      const mUrl = MODULE_OVERLAY_URL[mods[i]];
      if (mUrl) staticOverlayUrls.push(mUrl);
    }
    modKey = mods.join(',');
  }
  for (let i = 0; i < globalVis.rezeptStaticUrls.length; i++) {
    staticOverlayUrls.push(globalVis.rezeptStaticUrls[i]);
  }

  const compositeKey = `${fac.tierKey}|${fac.specialization ?? ''}|${modKey}|${globalVis.key}`;
  return {
    compositeKey,
    baseUrl,
    staticOverlayUrls,
    animatedOverlayUrls: globalVis.rezeptAnimatedUrls,
  };
}

/**
 * Pure reactive layer resolver: combines a facility's tier, specialization, installed modules,
 * AND global upgrades from all 3 Skill-Trees (Rezept, Infrastruktur, Specials) into an ordered
 * stack of exact 64×64 pixel-art PNG layers.
 */
export function resolveBuildingSpriteLayers(
  fac: Pick<PlacedFacility, 'tierKey' | 'role' | 'specialization' | 'installedModules'>,
  state: Pick<GameState, 'physics' | 'mods' | 'unlockedNodes'>
): BuildingSpriteComposition {
  const tags = state.mods.activeTags;
  const owned = new Set(state.unlockedNodes);
  const physics = state.physics;
  const isSat = fac.role === 'satellite';

  const overlayIds: BuildingOverlayId[] = [];
  const animatedIds: BuildingOverlayId[] = [];
  const activeBadges: ActiveVisualBadge[] = [];

  const push = (
    id: BuildingOverlayId,
    label: string,
    source: ActiveVisualBadge['source'],
    color: string,
    animated = false
  ) => {
    overlayIds.push(id);
    if (animated) animatedIds.push(id);
    activeBadges.push({ id, label, source, color });
  };

  if (!isSat) {
    // 1. Infrastruktur-Tree reactive visuals (back/rooftop hardware)
    if (owned.has('inf_kuehl_lkw') || (tags['kuehlkette'] ?? 0) > 0) {
      push('infra_cooling', 'Kühlkette', 'infrastruktur', '#38bdf8');
    }
    if (state.mods.expansionMode !== 'manual' || owned.has('inf_franchise_handbuch')) {
      push('infra_franchise', 'Franchise-Wimpel', 'infrastruktur', '#fbbf24');
    }
    if (
      (tags['tech_hype'] ?? 0) > 0 ||
      (tags['robotik'] ?? 0) > 0 ||
      owned.has('inf_ind_grosskueche')
    ) {
      push('infra_tech', 'Automatik-Antenne', 'infrastruktur', '#22d3ee');
    }
    if ((tags['orbital_logistik'] ?? 0) > 0 || owned.has('inf_raum_sat_radar')) {
      push('infra_orbit', 'Orbital-Schüssel', 'infrastruktur', '#67e8f9');
    }

    // 2. Specials-Tree reactive visuals
    if ((tags['medien_kontrolle'] ?? 0) > 0 || (tags['showbiz_glamour'] ?? 0) > 0) {
      push('special_media', 'Medien-Leuchtreklame', 'specials', '#f472b6');
    }
    if ((tags['untergrund_netz'] ?? 0) > 0 || (tags['tarnung'] ?? 0) > 0) {
      push('special_mafia', 'Schatten-Laterne', 'specials', '#f87171');
    }
    if ((tags['kult_hingabe'] ?? 0) > 0 || (tags['religionsschutz'] ?? 0) > 0) {
      push('special_guru', 'Wellness-Wimpel', 'specials', '#c084fc');
    }
    if ((tags['militaer_freigabe'] ?? 0) > 0 || (tags['ruestung'] ?? 0) > 0) {
      push('special_military', 'Militär-Tarnbarriere', 'specials', '#a3e635');
    }

    // 3. Facility Specialization role overlay
    switch (fac.specialization) {
      case 'sekten_hq':
        push('role_sekten_hq', 'Sekten-HQ', 'role', '#c084fc');
        break;
      case 'schatten_waschkueche':
        push('role_schatten_waschkueche', 'Schatten-Waschküche', 'role', '#f87171');
        break;
      case 'gourmet_flaggschiff':
        push('role_gourmet_flaggschiff', 'Gourmet-Flaggschiff', 'role', '#fbbf24');
        break;
      case 'versuchskueche':
        push('role_versuchskueche', 'F&E-Versuchsküche', 'role', '#34d399');
        break;
      case 'pr_zentrale':
        push('role_pr_zentrale', 'PR-Zentrale', 'role', '#f472b6');
        break;
      case 'militaer_depot':
        push('role_militaer_depot', 'Militär-Depot', 'role', '#a3e635');
        break;
    }

    // 4. Installed Facility Modules
    for (const modId of fac.installedModules ?? []) {
      switch (modId) {
        case 'kuehl_puffer':
          push('mod_kuehl_puffer', 'Kühl-Puffer', 'module', '#38bdf8');
          break;
        case 'allwetter_zelt':
          push('mod_allwetter_zelt', 'Allwetter-Theke', 'module', '#fb923c');
          break;
        case 'vip_terminal':
          push('mod_vip_terminal', 'VIP-Terminal', 'module', '#fbbf24');
          break;
        case 'solar_kessel':
          push('mod_solar_kessel', 'Solar-Kessel', 'module', '#34d399');
          break;
        case 'meditationsecke':
          push('mod_meditationsecke', 'Meditationsecke', 'module', '#c084fc');
          break;
        case 'hinterzimmer_safe':
          push('mod_hinterzimmer_safe', 'Hinterzimmer-Safe', 'module', '#f87171');
          break;
        case 'hub_turbo_flotte':
          push('mod_hub_turbo_flotte', 'Turbo-Flotte', 'module', '#60a5fa');
          break;
      }
    }
  }

  // 5. Rezept-Tree reactive visuals (animated steam / frost / flame / aroma on top!)
  let steamTone: BuildingSpriteComposition['steamTone'] = 'none';
  if (!isSat) {
    if ((tags['pyro_treibstoff'] ?? 0) > 0 || (physics.flammability ?? 0) >= 25) {
      steamTone = 'pyro';
      push('rezept_pyro', 'Chili-Flammen', 'rezept', '#fb923c', true);
    } else if (physics.temp === 'dual') {
      steamTone = 'dual';
      push('rezept_dual', 'Dual-Dampf', 'rezept', '#38bdf8', true);
    } else if (physics.temp === 'cold') {
      steamTone = 'cold';
      push('rezept_cold', 'Eis-Aroma', 'rezept', '#67e8f9', true);
    } else {
      steamTone = 'warm';
      push('rezept_hot', 'Heißer Sud', 'rezept', '#fde68a', true);
    }

    if ((tags['gourmet_status'] ?? 0) > 0) {
      push('rezept_gourmet', 'Gourmet-Stern', 'rezept', '#fbbf24');
    }
    if ((tags['bio_alchemie'] ?? 0) > 0) {
      if (steamTone === 'warm') steamTone = 'bio';
      push('rezept_bio', 'Bio-Alchemie', 'rezept', '#34d399', true);
    }
    if (physics.addiction >= 45 || (tags['suchterzeugend'] ?? 0) > 0) {
      if (steamTone === 'warm') steamTone = 'addict';
      push('rezept_addict', 'Sucht-Aroma', 'rezept', '#e879f9', true);
    }
  }

  return {
    baseUrl: getBuildingBaseUrl(fac.tierKey),
    overlayUrls: overlayIds.map(getOverlayUrl),
    animatedOverlayUrls: animatedIds.map(getOverlayUrl),
    activeBadges,
    steamTone,
  };
}

export function describeActiveVisualUpgrades(
  fac: Pick<PlacedFacility, 'tierKey' | 'role' | 'specialization' | 'installedModules'>,
  state: Pick<GameState, 'physics' | 'mods' | 'unlockedNodes'>
): ActiveVisualBadge[] {
  return resolveBuildingSpriteLayers(fac, state).activeBadges;
}
