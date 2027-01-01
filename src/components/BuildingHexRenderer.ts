import {
  BUILDING_SPRITE_SIZE,
  getBuildingBaseUrl,
  resolveBuildingSpriteLayers,
  resolveBuildingSpriteUrlsFast,
  resolveGlobalBuildingVisuals,
  type GlobalBuildingVisuals,
} from '../data/buildingVisuals';
import { FACILITY_SPEC_MAP } from '../data/facilityUpgrades';
import type { FacilityRole, GameState, PlacedFacility } from '../types/game';

export { resolveGlobalBuildingVisuals, type GlobalBuildingVisuals };

type BuildingRenderState = Pick<GameState, 'physics' | 'mods' | 'unlockedNodes'>;
type SpriteStatus = 'loading' | 'loaded' | 'error';

const CORE_PRELOAD_TIERS = [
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
  'tempel',
] as const;

const ROLE_FALLBACK_COLORS: Record<FacilityRole, string> = {
  retail: '#f59e0b',
  hub: '#f97316',
  launder: '#ef4444',
  temple: '#a855f7',
  military: '#84cc16',
  spaceport: '#06b6d4',
  satellite: '#38bdf8',
  carrier: '#0ea5e9',
  mine: '#78716c',
  smelter: '#fb923c',
  armory: '#dc2626',
};

const PREVIEW_SIZE = 128;
const MAX_COMPOSITE_CACHE_ENTRIES = 256;
const MAX_SEED_CACHE_ENTRIES = 4096;

const spriteCache = new Map<string, HTMLImageElement>();
const spriteStatus = new Map<string, SpriteStatus>();
const compositeSpriteCache = new Map<string, HTMLCanvasElement>();
const facilitySeedCache = new Map<string, number>();

let loadListener: (() => void) | null = null;
const extraLoadListeners = new Set<() => void>();
let notifyPending = false;

function flushLoadListeners(): void {
  notifyPending = false;
  loadListener?.();
  for (const listener of extraLoadListeners) {
    listener();
  }
}

function scheduleNotifyLoadListeners(): void {
  if (notifyPending) return;
  if (!loadListener && extraLoadListeners.size === 0) return;
  notifyPending = true;
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(flushLoadListeners);
  } else {
    setTimeout(flushLoadListeners, 0);
  }
}

function getOrLoadSprite(url: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;

  const status = spriteStatus.get(url);
  if (status === 'loaded') {
    return spriteCache.get(url) ?? null;
  }
  if (status === 'loading' || status === 'error') {
    return null;
  }

  const img = new Image();
  img.decoding = 'async';
  spriteCache.set(url, img);
  spriteStatus.set(url, 'loading');

  img.onload = () => {
    if (img.naturalWidth > 0) {
      spriteStatus.set(url, 'loaded');
      compositeSpriteCache.clear();
      scheduleNotifyLoadListeners();
    } else {
      spriteStatus.set(url, 'error');
    }
  };
  img.onerror = () => {
    spriteStatus.set(url, 'error');
  };
  img.src = url;

  if (img.complete && img.naturalWidth > 0) {
    spriteStatus.set(url, 'loaded');
    compositeSpriteCache.clear();
    return img;
  }
  return null;
}

function hashFacilitySeed(id: string): number {
  const cached = facilitySeedCache.get(id);
  if (cached !== undefined) return cached;
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  const value = (Math.abs(hash) % 100) * 0.13;
  if (facilitySeedCache.size >= MAX_SEED_CACHE_ENTRIES) {
    facilitySeedCache.clear();
  }
  facilitySeedCache.set(id, value);
  return value;
}

/**
 * Composites base building sprite + static overlays once onto a 64x64 offscreen canvas
 * so each facility renders in a single GPU drawImage call instead of 10-15 layered drawImages.
 */
function getOrCreateCompositeSprite(
  cacheKey: string,
  baseImg: HTMLImageElement,
  overlayUrls: readonly string[],
  extraUrls?: readonly string[]
): HTMLCanvasElement | null {
  const existing = compositeSpriteCache.get(cacheKey);
  if (existing) return existing;

  if (typeof document === 'undefined') return null;

  // Ensure every referenced overlay is either loaded or errored before caching
  const loadedOverlays: HTMLImageElement[] = [];
  for (let i = 0; i < overlayUrls.length; i += 1) {
    const url = overlayUrls[i];
    const img = getOrLoadSprite(url);
    if (img) {
      loadedOverlays.push(img);
    } else if (spriteStatus.get(url) !== 'error') {
      return null;
    }
  }
  if (extraUrls) {
    for (let i = 0; i < extraUrls.length; i += 1) {
      const url = extraUrls[i];
      const img = getOrLoadSprite(url);
      if (img) {
        loadedOverlays.push(img);
      } else if (spriteStatus.get(url) !== 'error') {
        return null;
      }
    }
  }

  const offscreen = document.createElement('canvas');
  offscreen.width = BUILDING_SPRITE_SIZE;
  offscreen.height = BUILDING_SPRITE_SIZE;
  const octx = offscreen.getContext('2d');
  if (!octx) return null;
  octx.imageSmoothingEnabled = false;
  octx.drawImage(baseImg, 0, 0, BUILDING_SPRITE_SIZE, BUILDING_SPRITE_SIZE);
  for (let i = 0; i < loadedOverlays.length; i += 1) {
    octx.drawImage(loadedOverlays[i], 0, 0, BUILDING_SPRITE_SIZE, BUILDING_SPRITE_SIZE);
  }

  if (compositeSpriteCache.size >= MAX_COMPOSITE_CACHE_ENTRIES) {
    const oldestKey = compositeSpriteCache.keys().next().value;
    if (oldestKey !== undefined) compositeSpriteCache.delete(oldestKey);
  }
  compositeSpriteCache.set(cacheKey, offscreen);
  return offscreen;
}

function drawFallbackBuildingPixel(
  ctx: CanvasRenderingContext2D,
  drawX: number,
  drawY: number,
  size: number,
  fac: PlacedFacility
): void {
  const specColor =
    fac.specialization && fac.specialization !== 'none'
      ? FACILITY_SPEC_MAP[fac.specialization]?.color
      : undefined;
  const accent = specColor ?? ROLE_FALLBACK_COLORS[fac.role] ?? '#f59e0b';

  const padX = Math.round(size * 0.22);
  const bodyW = Math.max(8, size - padX * 2);
  const bodyH = Math.max(6, Math.round(size * 0.34));
  const bodyX = drawX + padX;
  const bodyY = Math.round(drawY + size * 0.44);

  const roofOverhang = Math.max(1, Math.round(size * 0.05));
  const roofH = Math.max(4, Math.round(size * 0.18));
  const roofX = bodyX - roofOverhang;
  const roofY = bodyY - roofH;
  const roofW = bodyW + roofOverhang * 2;

  // Crisp pixel body with dark outline
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(bodyX - 1, bodyY - 1, bodyW + 2, bodyH + 2);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(bodyX, bodyY, bodyW, bodyH);

  // Subtle side shading
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(bodyX + Math.round(bodyW * 0.65), bodyY, bodyW - Math.round(bodyW * 0.65), bodyH);

  // Door & window
  const doorW = Math.max(2, Math.round(bodyW * 0.22));
  const doorH = Math.max(3, Math.round(bodyH * 0.56));
  const doorX = Math.round(bodyX + bodyW * 0.22);
  const doorY = bodyY + bodyH - doorH;
  ctx.fillStyle = '#334155';
  ctx.fillRect(doorX, doorY, doorW, doorH);

  const winW = Math.max(2, Math.round(bodyW * 0.22));
  const winH = Math.max(2, Math.round(bodyH * 0.34));
  const winX = Math.round(bodyX + bodyW * 0.58);
  const winY = Math.round(bodyY + bodyH * 0.24);
  ctx.fillStyle = '#fde68a';
  ctx.fillRect(winX, winY, winW, winH);

  // Crisp roof cap
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(roofX - 1, roofY - 1, roofW + 2, roofH + 2);
  ctx.fillStyle = accent;
  ctx.fillRect(roofX, roofY, roofW, roofH);

  // Highlight stripe on roof
  ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.fillRect(roofX, roofY, roofW, Math.max(1, Math.round(roofH * 0.28)));
}

function drawGroundEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number
): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
}

/**
 * Registers the primary sprite-load callback (used by WorldMap) to trigger
 * canvas redraws as 64x64 building PNGs finish loading.
 */
export function setBuildingSpriteLoadListener(listener: (() => void) | null): void {
  loadListener = listener;
}

/**
 * Adds a secondary sprite-load subscriber with a dedicated unsubscribe handle
 * so secondary panels (e.g. FacilityInspectorDrawer) never overwrite WorldMap's listener.
 */
export function subscribeBuildingSpriteLoad(listener: () => void): () => void {
  extraLoadListeners.add(listener);
  return () => {
    extraLoadListeners.delete(listener);
  };
}

/**
 * Begins loading the most common base building sprites into the module-level cache.
 */
export function preloadCoreBuildingSprites(): void {
  for (const tier of CORE_PRELOAD_TIERS) {
    getOrLoadSprite(getBuildingBaseUrl(tier));
  }
}

/**
 * Draws a reactive 64x64 pixel-art building with all active Skill-Tree,
 * specialization, and module overlays onto a WorldMap hex tile.
 */
export function drawReactiveBuildingOnHex(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hexW: number,
  fac: PlacedFacility,
  state: BuildingRenderState,
  animPhase: number,
  isSelected = false,
  precomputedGlobal?: GlobalBuildingVisuals,
  animate = true
): void {
  const globalVis = precomputedGlobal ?? resolveGlobalBuildingVisuals(state);
  const comp = resolveBuildingSpriteUrlsFast(fac, globalVis);
  const size = Math.round(Math.max(26, Math.min(156, hexW * 1.24)));
  const drawX = Math.round(cx - size / 2);
  const drawY = Math.round(cy - size * 0.62);
  const baseCenterX = Math.round(cx);
  const baseCenterY = Math.round(cy + size * 0.04);

  const specColor =
    fac.specialization && fac.specialization !== 'none'
      ? FACILITY_SPEC_MAP[fac.specialization]?.color
      : undefined;

  // Ground contact shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
  drawGroundEllipse(ctx, baseCenterX, baseCenterY + 1, Math.round(size * 0.34), Math.round(size * 0.13));
  ctx.fill();

  // Subtle hex-floor specialization aura ellipse
  if (specColor) {
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = specColor;
    drawGroundEllipse(ctx, baseCenterX, baseCenterY, Math.round(size * 0.44), Math.round(size * 0.17));
    ctx.fill();
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = specColor;
    ctx.lineWidth = Math.max(1, size / 42);
    ctx.stroke();
    ctx.restore();
  }

  // Crisp amber glow ring for the selected facility
  if (isSelected) {
    ctx.save();
    const rx = Math.round(size * 0.48);
    const ry = Math.round(size * 0.19);
    ctx.shadowColor = '#f59e0b';
    ctx.shadowBlur = Math.max(6, Math.round(size * 0.16));
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = Math.max(1.5, size / 30);
    drawGroundEllipse(ctx, baseCenterX, baseCenterY, rx, ry);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = Math.max(1, size / 56);
    drawGroundEllipse(ctx, baseCenterX, baseCenterY, Math.max(4, rx - 1), Math.max(2, ry - 1));
    ctx.stroke();
    ctx.restore();
  }

  // Razor-sharp nearest-neighbor rendering for 64x64 pixel art
  ctx.imageSmoothingEnabled = false;

  const baseImg = getOrLoadSprite(comp.baseUrl);
  const animUrls = comp.animatedOverlayUrls;

  if (baseImg) {
    // When animation is disabled (LOD 0/1 or dense views), bake animated overlays into the cached composite too (1 drawImage total!)
    if (!animate || animUrls.length === 0) {
      const fullKey = animUrls.length > 0 ? `${comp.compositeKey}|all` : comp.compositeKey;
      const composite = getOrCreateCompositeSprite(
        fullKey,
        baseImg,
        comp.staticOverlayUrls,
        animUrls.length > 0 ? animUrls : undefined
      );
      if (composite) {
        ctx.drawImage(composite, drawX, drawY, size, size);
        return;
      }
      // Fallback while an overlay image is still loading
      ctx.drawImage(baseImg, drawX, drawY, size, size);
      for (let i = 0; i < comp.staticOverlayUrls.length; i += 1) {
        const img = getOrLoadSprite(comp.staticOverlayUrls[i]);
        if (img) ctx.drawImage(img, drawX, drawY, size, size);
      }
      for (let i = 0; i < animUrls.length; i += 1) {
        const img = getOrLoadSprite(animUrls[i]);
        if (img) ctx.drawImage(img, drawX, drawY, size, size);
      }
      return;
    }

    // Animated path: 1 drawImage for cached static composite + 1..2 animated steam/aroma overlays
    const staticComposite = getOrCreateCompositeSprite(
      comp.compositeKey,
      baseImg,
      comp.staticOverlayUrls
    );
    if (staticComposite) {
      ctx.drawImage(staticComposite, drawX, drawY, size, size);
    } else {
      ctx.drawImage(baseImg, drawX, drawY, size, size);
      for (let i = 0; i < comp.staticOverlayUrls.length; i += 1) {
        const img = getOrLoadSprite(comp.staticOverlayUrls[i]);
        if (img) ctx.drawImage(img, drawX, drawY, size, size);
      }
    }

    const seed = hashFacilitySeed(fac.id);
    const floatAmp = Math.max(1, size / 40);
    for (let i = 0; i < animUrls.length; i += 1) {
      const overlayImg = getOrLoadSprite(animUrls[i]);
      if (!overlayImg) continue;
      const dy = Math.round(Math.sin(animPhase * 2.2 + seed + i * 0.7) * floatAmp);
      ctx.drawImage(overlayImg, drawX, drawY + dy, size, size);
    }
  } else {
    drawFallbackBuildingPixel(ctx, drawX, drawY, size, fac);
    for (let i = 0; i < comp.staticOverlayUrls.length; i += 1) {
      const img = getOrLoadSprite(comp.staticOverlayUrls[i]);
      if (img) ctx.drawImage(img, drawX, drawY, size, size);
    }
    if (animUrls.length > 0) {
      const seed = animate ? hashFacilitySeed(fac.id) : 0;
      const floatAmp = Math.max(1, size / 40);
      for (let i = 0; i < animUrls.length; i += 1) {
        const img = getOrLoadSprite(animUrls[i]);
        if (!img) continue;
        const dy = animate ? Math.round(Math.sin(animPhase * 2.2 + seed + i * 0.7) * floatAmp) : 0;
        ctx.drawImage(img, drawX, drawY + dy, size, size);
      }
    }
  }
}

/**
 * Renders a crisp 2x integer-scaled (128x128) live preview of a facility
 * and all its active reactive overlays onto an inspector canvas.
 */
export function drawReactiveBuildingPreviewCanvas(
  canvas: HTMLCanvasElement,
  fac: PlacedFacility,
  state: BuildingRenderState,
  animPhase = 0
): void {
  if (canvas.width !== PREVIEW_SIZE) canvas.width = PREVIEW_SIZE;
  if (canvas.height !== PREVIEW_SIZE) canvas.height = PREVIEW_SIZE;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const comp = resolveBuildingSpriteLayers(fac, state);
  const specColor =
    fac.specialization && fac.specialization !== 'none'
      ? FACILITY_SPEC_MAP[fac.specialization]?.color
      : undefined;

  ctx.save();
  ctx.clearRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);

  // Sleek dark-slate radial pedestal backdrop
  const bg = ctx.createRadialGradient(64, 58, 10, 64, 68, 78);
  bg.addColorStop(0, '#1e293b');
  bg.addColorStop(0.62, '#0f172a');
  bg.addColorStop(1, '#090e17');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);

  // Subtle floor pedestal disc
  ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
  drawGroundEllipse(ctx, 64, 106, 46, 12);
  ctx.fill();

  ctx.fillStyle = specColor ? `${specColor}26` : 'rgba(51, 65, 85, 0.45)';
  drawGroundEllipse(ctx, 64, 102, 42, 10);
  ctx.fill();

  ctx.strokeStyle = specColor ? `${specColor}99` : 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Exact 2x integer-scaled nearest-neighbor pixel art (64x64 -> 128x128)
  ctx.imageSmoothingEnabled = false;

  const baseImg = getOrLoadSprite(comp.baseUrl);
  if (baseImg) {
    ctx.drawImage(baseImg, 0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
  } else {
    drawFallbackBuildingPixel(ctx, 16, 16, 96, fac);
  }

  const animatedSet = new Set(comp.animatedOverlayUrls);
  const seed = hashFacilitySeed(fac.id);

  for (let i = 0; i < comp.overlayUrls.length; i += 1) {
    const url = comp.overlayUrls[i];
    const overlayImg = getOrLoadSprite(url);
    if (!overlayImg) continue;
    if (animatedSet.has(url)) {
      // Snap bob to whole sprite pixels (steps of 2 canvas px at 2x scale)
      const dy = Math.round(Math.sin(animPhase * 2.2 + seed + i * 0.7)) * 2;
      ctx.drawImage(overlayImg, 0, dy, PREVIEW_SIZE, PREVIEW_SIZE);
    } else {
      ctx.drawImage(overlayImg, 0, 0, PREVIEW_SIZE, PREVIEW_SIZE);
    }
  }

  ctx.restore();
}
