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
