import { FACILITY_TIER_MAP, REGION_MAP, REGIONS } from '../data';
import { getNearestRegionByLonLat, REGION_LON_LAT } from '../data/regionIsoMap';
import {
  HEX_MAX_LOD,
  hydrateHexLandMask,
  hydrateHexLandPyramid,
  hydrateHexRegionLod6,
  isHexLand,
  isHexLandMaskHydrated,
  lonLatToHex,
} from './hexGrid';
import {
  gridToLonLat,
  haversineKm,
  lonLatToGrid,
  SIM_H,
  SIM_SIZE,
  SIM_W,
  TEX_H,
  TEX_SIZE,
  TEX_W,
  WORLD_H,
  WORLD_W,
} from './mapProjection';
import type {
  FacilityRole,
  GameState,
  PlacedFacility,
  TerrainType,
} from '../types/game';

export { TEX_W, TEX_H, TEX_SIZE };

export const GRID_W = SIM_W; // 360
export const GRID_H = SIM_H; // 180
export const GRID_SIZE = SIM_SIZE; // 64,800 cells
export const WORLD_SVG_W = WORLD_W; // 1000
export const WORLD_SVG_H = WORLD_H; // 500
/** Spatial ratio relative to the legacy 240x120 grid (used to preserve balance) */
export const GRID_SCALE = GRID_W / 240; // 1.5

export interface Point2D {
  x: number;
  y: number;
}

export interface MapManifestLayer {
  file: string;
  format: string;
  width?: number;
  height?: number;
  byteSize: number;
  sourceType: 'real' | 'derived' | 'fallback' | string;
  datasetName: string;
  license: string;
  attribution: string;
  url: string;
  notes?: string;
}

export interface MapManifest {
  version: string;
  generatedAt: string;
  projection: string;
  textureWidth: number;
  textureHeight: number;
  totalBytes: number;
  layers: MapManifestLayer[];
}

export interface CityPoint {
  name: string;
  lon: number;
  lat: number;
  pop: number;
  tier: number;
  regionId: string;
}

export interface TransportHubPoint {
  id: string;
  name: string;
  kind: 'port' | 'airport';
  lon: number;
  lat: number;
  regionId: string;
}

export type TransportHubsData = TransportHubPoint[];

export interface LoadedWorldAssets {
  terrain720: Uint8Array;
  region720: Uint8Array;
  population720: Uint8Array;
  wealth720: Uint8Array;
  competition720: Uint8Array;
  authority720: Uint8Array;
  underworld720: Uint8Array;
  guru720: Uint8Array;
  ore720?: Uint8Array;
  landLod6?: Uint8Array;
  landPyramid?: Uint8Array;
  country720?: Uint8Array;
  hexCoastLod6?: Uint8Array;
  hexBordersLod6?: Uint8Array;
  regionLod6Rle?: Uint8Array;
  hexRegionLoopsLod6?: Uint8Array;
  microstateHexes?: Record<string, string>;
  temps720: Int8Array[]; // 12 arrays (Jan..Dez °C, length TEX_SIZE)
  manifest: MapManifest;
  cities: CityPoint[];
  hubs: TransportHubsData;
}

/**
 * Legacy stub kept strictly for backwards-compatibility until WorldMap.tsx
 * switches fully to fetched Natural Earth land-50m.json TopoJSON.
 */
export const WORLD_LAND_POLYGONS: Array<{ name: string; pts: Point2D[] }> = [];

export function polygonToSvgPath(pts: Point2D[]): string {
  if (pts.length === 0) return '';
  const head = `M ${pts[0].x} ${pts[0].y}`;
  const rest = pts.slice(1).map((p) => `L ${p.x} ${p.y}`).join(' ');
  return `${head} ${rest} Z`;
}

/** Deterministic pseudo-noise in [-1, 1] using pure integer bit-mixing */
function hashNoise(x: number, y: number, seed = 1337): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  h = h ^ (h >> 16);
  return (h & 0x7fffffff) / 0x3fffffff - 1;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lonLatGaussian(
  lon: number,
  lat: number,
  targetLon: number,
  targetLat: number,
  radiusKm: number
): number {
  const km = haversineKm(lon, lat, targetLon, targetLat);
  const r = km / Math.max(1, radiusKm);
  return Math.exp(-(r * r));
}

/** Real-world strategic choke points & command zones [lon, lat, radiusKm, weight] */
const MILITARY_HOTSPOTS_LONLAT: Array<[number, number, number, number]> = [
  [32.5, 30.0, 950, 0.92], // Suez Canal
  [-79.6, 9.1, 900, 0.90], // Panama Canal
  [75.0, 73.0, 2200, 0.78], // Northeast Passage / Siberia
  [103.8, 1.3, 1100, 0.86], // Strait of Malacca / SCS
  [56.2, 26.6, 1200, 0.85], // Strait of Hormuz / Middle East
  [-97.5, 39.2, 1600, 0.72], // US Command Zones
  [-42.0, 68.0, 1500, 0.75], // Arctic / GIUK Gap
  [65.5, 43.5, 1300, 0.70], // Central Asia
  [25.0, 48.0, 1100, 0.78], // Eastern Europe
];

export interface WorldGridData {
  width: number;
  height: number;
  terrain: Uint8Array; // 0..5
  regionIndex: Int16Array; // -1 for water/unplayable, 0..27 index into REGIONS
  population: Float32Array; // 0..1 normalized density
  baseTempC: Float32Array; // annual average °C
  wealthPrice: Float32Array; // 0.32..1.85 relative price/rent index
  baseCompetition: Float32Array; // 0..100 fast-food dominance
  authorityControl: Float32Array; // 0..100 regulatory strictness
  underworld: Float32Array; // 0..100 mafia hotspot intensity
  ecosystem: Float32Array; // 0..100 rat/ant habitat quality
  military: Float32Array; // 0..100 strategic choke/base intensity
  burnout: Float32Array; // 0..100 urban stress/wellness affinity
  orbital: Float32Array; // 0..100 equatorial rocket launch window
  ore: Float32Array; // 0..100 iron/steel/lithium deposit richness
  landmassId: Int16Array; // -1 for water, >=0 connected landmass component ID
  regionCells: number[][]; // pre-indexed playable land cells per region index
}

function computeLandmassComponents(terrain: Uint8Array): Int16Array {
  const comp = new Int16Array(GRID_SIZE).fill(-1);
  const queue = new Int32Array(GRID_SIZE);
  let nextId = 0;

  for (let start = 0; start < GRID_SIZE; start++) {
    if (terrain[start] === 0 || comp[start] !== -1) continue;
    const id = nextId++;
    comp[start] = id;
    let qHead = 0;
    let qTail = 0;
    queue[qTail++] = start;

    while (qHead < qTail) {
      const curr = queue[qHead++];
      const cx = curr % GRID_W;
      const cy = Math.floor(curr / GRID_W);

      for (let dy = -1; dy <= 1; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= GRID_H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = (cx + dx + GRID_W) % GRID_W; // wrap antimeridian
          const ni = ny * GRID_W + nx;
          if (terrain[ni] !== 0 && comp[ni] === -1) {
            comp[ni] = id;
            queue[qTail++] = ni;
          }
        }
      }
    }
  }
  return comp;
}

let cachedGrid: WorldGridData | null = null;
let loadedAssets: LoadedWorldAssets | null = null;
let cachedTemps360: Float32Array[] | null = null;
let gridHydrated = false;
let loadPromise: Promise<LoadedWorldAssets> | null = null;
let loadPromiseBaseUrl: string | null = null;

function computeMonthBlend(day: number): { m0: number; m1: number; frac: number } {
  const doy = (Math.max(1, day) - 1) % 365;
  // Month centers sit at 0.5, 1.5, ..., 11.5 in [0, 12)
  const monthPos = (doy / 365) * 12;
  const shifted = (monthPos - 0.5 + 12) % 12;
  const m0 = Math.floor(shifted) % 12;
  const m1 = (m0 + 1) % 12;
  const frac = shifted - Math.floor(shifted);
  return { m0, m1, frac };
}

/**
 * Downsamples the 720x360 baked textures cleanly into the 360x180 simulation grid.
 * Uses 2x2 majority voting for land/region masks and land-weighted averaging
 * for continuous socioeconomic layers so coastlines remain crisp.
 */
function buildGridFromAssets(assets: LoadedWorldAssets): {
  grid: WorldGridData;
  temps360: Float32Array[];
} {
  const terrain = new Uint8Array(GRID_SIZE);
  const regionIndex = new Int16Array(GRID_SIZE).fill(-1);
  const population = new Float32Array(GRID_SIZE);
  const baseTempC = new Float32Array(GRID_SIZE);
  const wealthPrice = new Float32Array(GRID_SIZE);
  const baseCompetition = new Float32Array(GRID_SIZE);
  const authorityControl = new Float32Array(GRID_SIZE);
  const underworld = new Float32Array(GRID_SIZE);
  const ecosystem = new Float32Array(GRID_SIZE);
  const military = new Float32Array(GRID_SIZE);
  const burnout = new Float32Array(GRID_SIZE);
  const orbital = new Float32Array(GRID_SIZE);
  const ore = new Float32Array(GRID_SIZE);
  const regionCells: number[][] = REGIONS.map(() => []);
  const temps360: Float32Array[] = Array.from(
    { length: 12 },
    () => new Float32Array(GRID_SIZE)
  );

  const subOffsets = [0, 1, TEX_W, TEX_W + 1];
  const terrainVotes = new Uint8Array(6);
  const regionVotes: Array<[number, number]> = [];
  const validRegionCount = REGIONS.length;

  for (let gy = 0; gy < GRID_H; gy++) {
    const ty0 = gy * 2;
    for (let gx = 0; gx < GRID_W; gx++) {
      const tx0 = gx * 2;
      const baseTexIdx = ty0 * TEX_W + tx0;
      const idx = gy * GRID_W + gx;
      const { lon, lat } = gridToLonLat(gx, gy, GRID_W, GRID_H);
      const noise = hashNoise(gx, gy, 73);

      // 1. Orbital launch efficiency (equator = 100)
      const latAbs = Math.abs(lat) / 90;
      orbital[idx] = clamp(100 - latAbs * 88, 12, 100);

      // 2. Strategic military hotspots (visible over oceans too)
      let mil = 8 + Math.max(0, noise) * 8;
      for (const [mLon, mLat, radKm, w] of MILITARY_HOTSPOTS_LONLAT) {
        mil += lonLatGaussian(lon, lat, mLon, mLat, radKm) * w * 92;
      }
      military[idx] = clamp(mil, 0, 100);

      // 3. Monthly temperatures (average of 2x2 block)
      let tempSumAll = 0;
      for (let m = 0; m < 12; m++) {
        const src = assets.temps720[m];
        const avg =
          (src[baseTexIdx] +
            src[baseTexIdx + 1] +
            src[baseTexIdx + TEX_W] +
            src[baseTexIdx + TEX_W + 1]) *
          0.25;
        temps360[m][idx] = avg;
        tempSumAll += avg;
      }
      baseTempC[idx] = tempSumAll / 12;

      // 4. Underworld (visible on coastal/ocean trade routes too)
      const underAvg =
        (assets.underworld720[baseTexIdx] +
          assets.underworld720[baseTexIdx + 1] +
          assets.underworld720[baseTexIdx + TEX_W] +
          assets.underworld720[baseTexIdx + TEX_W + 1]) *
        0.25;
      underworld[idx] = clamp((underAvg / 255) * 100, 0, 100);

      // 5. Terrain 2x2 majority vote
      terrainVotes.fill(0);
      let landCount = 0;
      for (let s = 0; s < 4; s++) {
        const tVal = assets.terrain720[baseTexIdx + subOffsets[s]];
        if (tVal > 0 && tVal <= 5) {
          terrainVotes[tVal]++;
          landCount++;
        }
      }

      if (landCount < 2) {
        terrain[idx] = 0; // water
        regionIndex[idx] = -1;
        population[idx] = 0;
        wealthPrice[idx] = 0.5;
        baseCompetition[idx] = 0;
        authorityControl[idx] = 15;
        const eqDist = Math.abs(lat) / 35;
        ecosystem[idx] = clamp(Math.exp(-(eqDist * eqDist)) * 18, 0, 25);
        burnout[idx] = 0;
        continue;
      }

      // Pick winning non-zero terrain subtype (tie-break favors 1=coast, 2=plains, ...)
      let bestTerrain: TerrainType = 2;
      let bestTVote = -1;
      for (let tv = 1; tv <= 5; tv++) {
        if (terrainVotes[tv] > bestTVote) {
          bestTVote = terrainVotes[tv];
          bestTerrain = tv as TerrainType;
        }
      }
      terrain[idx] = bestTerrain;

      // 6. Region 2x2 majority vote (ignoring 255 = water/Antarctica)
      regionVotes.length = 0;
      for (let s = 0; s < 4; s++) {
        const rv = assets.region720[baseTexIdx + subOffsets[s]];
        if (rv < validRegionCount) {
          let found = false;
          for (let k = 0; k < regionVotes.length; k++) {
            if (regionVotes[k][0] === rv) {
              regionVotes[k][1]++;
              found = true;
              break;
            }
          }
          if (!found) regionVotes.push([rv, 1]);
        }
      }
      let chosenReg = -1;
      let bestRVote = 0;
      for (let k = 0; k < regionVotes.length; k++) {
        if (regionVotes[k][1] > bestRVote) {
          bestRVote = regionVotes[k][1];
          chosenReg = regionVotes[k][0];
        }
      }
      regionIndex[idx] = chosenReg;
      if (chosenReg >= 0) {
        regionCells[chosenReg].push(idx);
      }

      // 7. Land-weighted average for continuous socioeconomic surfaces
      let popSum = 0;
      let wealthSum = 0;
      let compSum = 0;
      let authSum = 0;
      let guruSum = 0;
      let landWeight = 0;
      for (let s = 0; s < 4; s++) {
        const ti = baseTexIdx + subOffsets[s];
        if (assets.terrain720[ti] === 0) continue;
        popSum += assets.population720[ti];
        wealthSum += assets.wealth720[ti];
        compSum += assets.competition720[ti];
        authSum += assets.authority720[ti];
        guruSum += assets.guru720[ti];
        landWeight++;
      }
      const invW = landWeight > 0 ? 1 / landWeight : 0;

      population[idx] = clamp((popSum * invW) / 255, 0.01, 1.0);
      wealthPrice[idx] = clamp(0.32 + ((wealthSum * invW) / 255) * 1.48, 0.32, 1.85);
      baseCompetition[idx] = clamp(((compSum * invW) / 255) * 100, 0, 100);
      authorityControl[idx] = clamp(((authSum * invW) / 255) * 100, 10, 98);
      burnout[idx] = clamp(((guruSum * invW) / 255) * 100, 0, 100);

      // 8. Ecosystem (urban sewer rat habitat + warm ground for ants)
      const warmthFactor = clamp((baseTempC[idx] + 5) / 30, 0.1, 1.0);
      ecosystem[idx] = clamp(
        population[idx] * 78 +
          warmthFactor * 26 +
          (bestTerrain === 1 ? 8 : 0) +
          noise * 5,
        4,
        100
      );

      // 9. Ore / Lithium / Rare-Earth deposit richness (0..100)
      if (assets.ore720 && assets.ore720.byteLength === TEX_SIZE) {
        let oreSum = 0;
        let oWeight = 0;
        for (let s = 0; s < 4; s++) {
          const ti = baseTexIdx + subOffsets[s];
          if (assets.terrain720[ti] === 0) continue;
          oreSum += assets.ore720[ti];
          oWeight++;
        }
        ore[idx] = oWeight > 0 ? clamp(((oreSum / oWeight) / 255) * 100, 0, 100) : 0;
      } else {
        ore[idx] = bestTerrain === 3 ? clamp(22 + Math.max(0, noise) * 40, 0, 100) : 0;
      }
    }
  }

  const landmassId = computeLandmassComponents(terrain);

  return {
    grid: {
      width: GRID_W,
      height: GRID_H,
      terrain,
      regionIndex,
      population,
      baseTempC,
      wealthPrice,
      baseCompetition,
      authorityControl,
      underworld,
      ecosystem,
      military,
      burnout,
      orbital,
      ore,
      landmassId,
      regionCells,
    },
    temps360,
  };
}

/**
 * Lightweight zero-crash equirectangular bootstrap grid returned strictly
 * before async browser fetch (or Node sync hydration) finishes.
 * Uses real REGION_LON_LAT anchors so early renders never throw.
 */
function buildBootstrapGrid(): WorldGridData {
  const terrain = new Uint8Array(GRID_SIZE);
  const regionIndex = new Int16Array(GRID_SIZE).fill(-1);
  const population = new Float32Array(GRID_SIZE);
  const baseTempC = new Float32Array(GRID_SIZE);
  const wealthPrice = new Float32Array(GRID_SIZE).fill(0.5);
  const baseCompetition = new Float32Array(GRID_SIZE);
  const authorityControl = new Float32Array(GRID_SIZE).fill(15);
  const underworld = new Float32Array(GRID_SIZE);
  const ecosystem = new Float32Array(GRID_SIZE);
  const military = new Float32Array(GRID_SIZE);
  const burnout = new Float32Array(GRID_SIZE);
  const orbital = new Float32Array(GRID_SIZE);
  const ore = new Float32Array(GRID_SIZE);
  const regionCells: number[][] = REGIONS.map(() => []);

  for (let gy = 0; gy < GRID_H; gy++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      const idx = gy * GRID_W + gx;
      const { lat } = gridToLonLat(gx, gy, GRID_W, GRID_H);
      const latAbs = Math.abs(lat) / 90;
      baseTempC[idx] = clamp(29 - latAbs * 56, -30, 36);
      orbital[idx] = clamp(100 - latAbs * 88, 12, 100);
      military[idx] = 10;
      underworld[idx] = 8;
    }
  }

  for (let ri = 0; ri < REGIONS.length; ri++) {
    const reg = REGIONS[ri];
    const anchor = REGION_LON_LAT[reg.id];
    const center = anchor
      ? lonLatToGrid(anchor.lon, anchor.lat, GRID_W, GRID_H)
      : svgToGrid(reg.mapCoords.x, reg.mapCoords.y);
    const radius = 3;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (dx * dx + dy * dy > radius * radius) continue;
        const cx = clamp(center.gx + dx, 0, GRID_W - 1);
        const cy = clamp(center.gy + dy, 0, GRID_H - 1);
        const idx = cy * GRID_W + cx;
        if (terrain[idx] !== 0) continue;
        terrain[idx] = Math.abs(dx) === radius || Math.abs(dy) === radius ? 1 : 2;
        regionIndex[idx] = ri;
        regionCells[ri].push(idx);
        const pop = Math.max(0.15, 0.72 - Math.hypot(dx, dy) * 0.14);
        population[idx] = pop;
        wealthPrice[idx] =
          reg.wealth === 'high' ? 1.25 : reg.wealth === 'medium' ? 0.78 : 0.48;
        baseCompetition[idx] = clamp(reg.fastFoodResistance * 0.75 + pop * 20, 8, 95);
        authorityControl[idx] =
          reg.wealth === 'high' ? 72 : reg.wealth === 'medium' ? 46 : 30;
        ecosystem[idx] = clamp(pop * 70 + 18, 10, 95);
        burnout[idx] = reg.wealth === 'high' ? 48 : reg.wealth === 'medium' ? 26 : 12;
        ore[idx] = [
          'reg_au',
          'c_076',
          'c_032',
          'c_152',
          'c_752',
          'c_578',
          'reg_ru',
          'reg_cn',
          'c_710',
          'c_180',
        ].includes(reg.id)
          ? 70
          : 15;
      }
    }
    // Guarantee at least one playable cell even if anchors overlap
    if (regionCells[ri].length === 0) {
      const idx = getCellIndex(center.gx, center.gy);
      terrain[idx] = 2;
      regionIndex[idx] = ri;
      regionCells[ri].push(idx);
      population[idx] = 0.5;
    }
  }

  const landmassId = computeLandmassComponents(terrain);

  return {
    width: GRID_W,
    height: GRID_H,
    terrain,
    regionIndex,
    population,
    baseTempC,
    wealthPrice,
    baseCompetition,
    authorityControl,
    underworld,
    ecosystem,
    military,
    burnout,
    orbital,
    ore,
    landmassId,
    regionCells,
  };
}

export function isWorldGridHydrated(): boolean {
  return gridHydrated;
}

export function getLoadedWorldAssets(): LoadedWorldAssets | null {
  return loadedAssets;
}

export function hydrateWorldGridFromBuffers(input: LoadedWorldAssets): void {
  const expected = TEX_SIZE;
  const u8Checks: Array<[string, Uint8Array]> = [
    ['terrain720', input.terrain720],
    ['region720', input.region720],
    ['population720', input.population720],
    ['wealth720', input.wealth720],
    ['competition720', input.competition720],
    ['authority720', input.authority720],
    ['underworld720', input.underworld720],
    ['guru720', input.guru720],
  ];
  for (const [name, arr] of u8Checks) {
    if (arr.byteLength !== expected) {
      throw new Error(
        `Invalid buffer length for ${name}: expected ${expected}, got ${arr.byteLength}`
      );
    }
  }
  if (input.temps720.length !== 12) {
    throw new Error(`Expected 12 monthly temp arrays, got ${input.temps720.length}`);
  }
  for (let m = 0; m < 12; m++) {
    if (input.temps720[m].length !== expected) {
      throw new Error(
        `Invalid length for temps720[${m}]: expected ${expected}, got ${input.temps720[m].length}`
      );
    }
  }

  const { grid, temps360 } = buildGridFromAssets(input);
  if (input.landPyramid && hydrateHexLandPyramid(input.landPyramid)) {
    // Baked contour-preserving multi-LOD pyramid hydrated successfully
  } else if (input.landLod6) {
    try {
      hydrateHexLandMask(input.landLod6);
    } catch {
      // Graceful fallback when LOD-6 land mask is absent or malformed in tests
    }
  }
  if (input.regionLod6Rle) {
    hydrateHexRegionLod6(input.regionLod6Rle);
  }
  loadedAssets = input;
  cachedGrid = grid;
  cachedTemps360 = temps360;
  gridHydrated = true;
}

async function fetchBinary(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch map asset ${url}: HTTP ${res.status}`);
  }
  return res.arrayBuffer();
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch map JSON ${url}: HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

const MAP_ASSET_VERSION = '20261230c-clean-hex';

export function loadWorldMapAssets(baseUrl = '/map'): Promise<LoadedWorldAssets> {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const ver = `?v=${MAP_ASSET_VERSION}`;
  if (loadedAssets && gridHydrated && loadPromiseBaseUrl === normalizedBase) {
    return Promise.resolve(loadedAssets);
  }
  if (loadPromise && loadPromiseBaseUrl === normalizedBase) {
    return loadPromise;
  }

  loadPromiseBaseUrl = normalizedBase;
  loadPromise = (async () => {
    const tempFiles = Array.from(
      { length: 12 },
      (_, m) => `${normalizedBase}/temp_${String(m + 1).padStart(2, '0')}.bin${ver}`
    );

    const [
      terrainBuf,
      regionBuf,
      popBuf,
      wealthBuf,
      compBuf,
      authBuf,
      underBuf,
      guruBuf,
      oreBuf,
      landLod6Buf,
      landPyramidBuf,
      countryBuf,
      hexCoastBuf,
      hexBordersBuf,
      regionLod6RleBuf,
      hexRegionLoopsBuf,
      microstateHexes,
      manifest,
      cities,
      hubs,
      ...tempBufs
    ] = await Promise.all([
      fetchBinary(`${normalizedBase}/terrain_mask.bin${ver}`),
      fetchBinary(`${normalizedBase}/region_mask.bin${ver}`),
      fetchBinary(`${normalizedBase}/population.bin${ver}`),
      fetchBinary(`${normalizedBase}/wealth.bin${ver}`),
      fetchBinary(`${normalizedBase}/competition_base.bin${ver}`),
      fetchBinary(`${normalizedBase}/authorities_base.bin${ver}`),
      fetchBinary(`${normalizedBase}/underworld_base.bin${ver}`),
      fetchBinary(`${normalizedBase}/guru_resonance.bin${ver}`),
      fetchBinary(`${normalizedBase}/ore_deposits.bin${ver}`).catch(() => null),
      fetchBinary(`${normalizedBase}/land_lod6.bin${ver}`).catch(() => null),
      fetchBinary(`${normalizedBase}/land_pyramid.bin${ver}`).catch(() => null),
      fetchBinary(`${normalizedBase}/country_mask.bin${ver}`).catch(() => null),
      fetchBinary(`${normalizedBase}/hex_coast_lod6.bin${ver}`).catch(() => null),
      fetchBinary(`${normalizedBase}/hex_borders_lod6.bin${ver}`).catch(() => null),
      fetchBinary(`${normalizedBase}/region_lod6_rle.bin${ver}`).catch(() => null),
      fetchBinary(`${normalizedBase}/hex_region_loops_lod6.bin${ver}`).catch(() => null),
      fetchJson<Record<string, string>>(`${normalizedBase}/microstate_hexes.json${ver}`).catch(() => null),
      fetchJson<MapManifest>(`${normalizedBase}/manifest.json${ver}`),
      fetchJson<CityPoint[]>(`${normalizedBase}/cities_lod.json${ver}`),
      fetchJson<TransportHubsData>(`${normalizedBase}/transport_hubs.json${ver}`),
      ...tempFiles.map((f) => fetchBinary(f)),
    ]);

    const assets: LoadedWorldAssets = {
      terrain720: new Uint8Array(terrainBuf),
      region720: new Uint8Array(regionBuf),
      population720: new Uint8Array(popBuf),
      wealth720: new Uint8Array(wealthBuf),
      competition720: new Uint8Array(compBuf),
      authority720: new Uint8Array(authBuf),
      underworld720: new Uint8Array(underBuf),
      guru720: new Uint8Array(guruBuf),
      ore720: oreBuf ? new Uint8Array(oreBuf) : undefined,
      landLod6: landLod6Buf ? new Uint8Array(landLod6Buf) : undefined,
      landPyramid: landPyramidBuf ? new Uint8Array(landPyramidBuf) : undefined,
      country720: countryBuf ? new Uint8Array(countryBuf) : undefined,
      hexCoastLod6: hexCoastBuf ? new Uint8Array(hexCoastBuf) : undefined,
      hexBordersLod6: hexBordersBuf ? new Uint8Array(hexBordersBuf) : undefined,
      regionLod6Rle: regionLod6RleBuf ? new Uint8Array(regionLod6RleBuf) : undefined,
      hexRegionLoopsLod6: hexRegionLoopsBuf ? new Uint8Array(hexRegionLoopsBuf) : undefined,
      microstateHexes: microstateHexes ?? undefined,
      temps720: tempBufs.map((b) => new Int8Array(b)),
      manifest,
      cities,
      hubs,
    };

    hydrateWorldGridFromBuffers(assets);
    return assets;
  })().catch((err) => {
    loadPromise = null;
    loadPromiseBaseUrl = null;
    throw err;
  });

  return loadPromise;
}

export function getWorldGrid(): WorldGridData {
  if (!cachedGrid) {
    cachedGrid = buildBootstrapGrid();
  }
  return cachedGrid;
}

export function getCellIndex(gx: number, gy: number): number {
  const cx = clamp(Math.floor(gx), 0, GRID_W - 1);
  const cy = clamp(Math.floor(gy), 0, GRID_H - 1);
  return cy * GRID_W + cx;
}

export function svgToGrid(sx: number, sy: number): { gx: number; gy: number } {
  return {
    gx: clamp(Math.floor((sx / WORLD_SVG_W) * GRID_W), 0, GRID_W - 1),
    gy: clamp(Math.floor((sy / WORLD_SVG_H) * GRID_H), 0, GRID_H - 1),
  };
}

export function gridToSvg(gx: number, gy: number): { x: number; y: number } {
  return {
    x: ((gx + 0.5) / GRID_W) * WORLD_SVG_W,
    y: ((gy + 0.5) / GRID_H) * WORLD_SVG_H,
  };
}

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun',
  'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez',
];

export function getSeasonInfo(day: number): {
  monthIndex: number;
  monthName: string;
  seasonLabel: string;
} {
  const doy = (Math.max(1, day) - 1) % 365;
  const monthIndex = Math.min(11, Math.floor((doy / 365) * 12));
  const monthName = MONTH_NAMES[monthIndex];
  let seasonLabel = 'Frühling';
  if (monthIndex >= 5 && monthIndex <= 7) seasonLabel = 'Sommer (N) / Winter (S)';
  else if (monthIndex >= 8 && monthIndex <= 10) seasonLabel = 'Herbst (N) / Frühling (S)';
  else if (monthIndex === 11 || monthIndex <= 1) seasonLabel = 'Winter (N) / Sommer (S)';
  else seasonLabel = 'Frühling (N) / Herbst (S)';
  return { monthIndex, monthName, seasonLabel };
}

/**
 * Dynamic seasonal cell temperature (°C) on the 360x180 simulation grid:
 * Linearly interpolates between adjacent monthly temperature rasters.
 */
export function getCellSeasonalTempC(idx: number, day: number): number {
  const safeIdx = clamp(Math.floor(idx), 0, GRID_SIZE - 1);
  if (cachedTemps360) {
    const { m0, m1, frac } = computeMonthBlend(day);
    const t0 = cachedTemps360[m0][safeIdx];
    const t1 = cachedTemps360[m1][safeIdx];
    return t0 * (1 - frac) + t1 * frac;
  }

  // Bootstrap fallback before map hydration completes
  const grid = getWorldGrid();
  const gy = Math.floor(safeIdx / GRID_W);
  const latNorm = (gy + 0.5) / GRID_H;
  const signedLat = (0.5 - latNorm) * 2;
  const doy = (Math.max(1, day) - 1) % 365;
  const phase = ((doy - 196) / 365) * Math.PI * 2;
  return grid.baseTempC[safeIdx] + Math.cos(phase) * signedLat * 16.5;
}

/**
 * Dynamic seasonal texel temperature (°C) directly on the 720x360 texture grid
 * for crisp heatmap canvas rendering.
 */
export function getTexSeasonalTempC(texIdx: number, day: number): number {
  const safeIdx = clamp(Math.floor(texIdx), 0, TEX_SIZE - 1);
  if (loadedAssets && loadedAssets.temps720.length === 12) {
    const { m0, m1, frac } = computeMonthBlend(day);
    const t0 = loadedAssets.temps720[m0][safeIdx];
    const t1 = loadedAssets.temps720[m1][safeIdx];
    return t0 * (1 - frac) + t1 * frac;
  }

  // Bootstrap fallback before map hydration completes
  const ty = Math.floor(safeIdx / TEX_W);
  const latNorm = (ty + 0.5) / TEX_H;
  const signedLat = (0.5 - latNorm) * 2;
  const doy = (Math.max(1, day) - 1) % 365;
  const phase = ((doy - 196) / 365) * Math.PI * 2;
  const base = clamp(29 - Math.abs(signedLat) * 56, -30, 36);
  return base + Math.cos(phase) * signedLat * 16.5;
}

export function getCellTerrainInfo(terrain: TerrainType): {
  label: string;
  buildCostMult: number;
  landSpeedMult: number;
} {
  switch (terrain) {
    case 0:
      return { label: 'Ozean / Wasser', buildCostMult: 2.5, landSpeedMult: 0.4 };
    case 1:
      return { label: 'Küste & Hafen', buildCostMult: 1.0, landSpeedMult: 1.05 };
    case 2:
      return { label: 'Flachland', buildCostMult: 1.0, landSpeedMult: 1.0 };
    case 3:
      return { label: 'Gebirge', buildCostMult: 1.65, landSpeedMult: 0.6 };
    case 4:
      return { label: 'Wüste', buildCostMult: 1.45, landSpeedMult: 0.72 };
    case 5:
      return { label: 'Arktis & Eis', buildCostMult: 1.85, landSpeedMult: 0.52 };
  }
}

export function getRegionIdAtCell(gx: number, gy: number): string | null {
  const grid = getWorldGrid();
  const ri = grid.regionIndex[getCellIndex(gx, gy)];
  if (ri < 0 || ri >= REGIONS.length) return null;
  return REGIONS[ri].id;
}

export function getNearestRegionId(gx: number, gy: number): string {
  const grid = getWorldGrid();
  const ri = grid.regionIndex[getCellIndex(gx, gy)];
  if (ri >= 0 && ri < REGIONS.length) return REGIONS[ri].id;
  const { lon, lat } = gridToLonLat(gx, gy, GRID_W, GRID_H);
  return getNearestRegionByLonLat(lon, lat);
}

export function canBuildOnCell(
  gx: number,
  gy: number,
  role: FacilityRole,
  unlockedNodes: string[],
  exactLonLat?: { lon: number; lat: number }
): { valid: boolean; reason?: string } {
  const grid = getWorldGrid();
  const t = grid.terrain[getCellIndex(gx, gy)] as TerrainType;
  const owned = new Set(unlockedNodes);

  if (role === 'satellite') {
    return { valid: true }; // satellites orbit anywhere
  }

  const hexLand = isHexLandMaskHydrated()
    ? (() => {
        const ll = exactLonLat ?? gridToLonLat(gx, gy, GRID_W, GRID_H);
        const h6 = lonLatToHex(ll.lon, ll.lat, HEX_MAX_LOD);
        return isHexLand(h6.col, h6.row, HEX_MAX_LOD);
      })()
    : null;

  if (role === 'carrier') {
    if (hexLand !== null) {
      if (!hexLand || t === 0 || t === 1) return { valid: true };
    } else if (t === 0 || t === 1) {
      return { valid: true };
    }
    return { valid: false, reason: 'Suppen-Träger operieren nur auf Wasser oder an Küsten.' };
  }

  const isWater = hexLand !== null ? !hexLand : t === 0;
  if (isWater) {
    return {
      valid: false,
      reason: 'Offenes Wasser ist gesperrt (nur mit Schwimmendem Suppen-Träger bebaubar).',
    };
  }

  if (t === 3 && role === 'temple' && owned.has('inf_guru_kloster_kueche')) {
    return { valid: true }; // mountain monastery bonus!
  }
  if (t === 5 && owned.has('inf_mil_vulkan_kessel')) {
    return { valid: true }; // geothermal arctic bonus!
  }

  return { valid: true };
}

export function gridDistance(ax: number, ay: number, bx: number, by: number): number {
  const rawDx = Math.abs(ax - bx);
  const dx = Math.min(rawDx, GRID_W - rawDx);
  const dy = ay - by;
  return Math.hypot(dx, dy);
}

/**
 * Deterministic spatial site-selector: picks the highest-scoring valid land cell
 * inside a region (or strict water cell for carriers) while avoiding heavy overlap.
 */
export function findBestBuildCellInRegion(
  regionId: string,
  existingFacilities: PlacedFacility[],
  role: FacilityRole,
  unlockedNodes: string[],
  minPopulation = 0,
  cellFilter?: (gx: number, gy: number) => boolean
): { gx: number; gy: number } {
  const grid = getWorldGrid();
  const ri = REGIONS.findIndex((r) => r.id === regionId);
  const reg = REGION_MAP[regionId];
  const anchor = REGION_LON_LAT[regionId];
  const center = anchor
    ? lonLatToGrid(anchor.lon, anchor.lat, GRID_W, GRID_H)
    : reg
    ? svgToGrid(reg.mapCoords.x, reg.mapCoords.y)
    : { gx: Math.floor(GRID_W / 2), gy: Math.floor(GRID_H / 2) };

  if (role === 'carrier') {
    let bestWater = center;
    let bestD = Infinity;
    const maxRad = Math.round(18 * GRID_SCALE); // 27 cells on 360x180
    for (let rad = 0; rad <= maxRad; rad++) {
      for (let dy = -rad; dy <= rad; dy++) {
        for (let dx = -rad; dx <= rad; dx++) {
          const cx = clamp(center.gx + dx, 0, GRID_W - 1);
          const cy = clamp(center.gy + dy, 0, GRID_H - 1);
          if (grid.terrain[cy * GRID_W + cx] === 0) {
            const d = dx * dx + dy * dy;
            if (d < bestD) {
              bestD = d;
              bestWater = { gx: cx, gy: cy };
            }
          }
        }
      }
      if (bestD < Infinity) return bestWater;
    }
    // Deep-inland fallback: scan full grid deterministically for closest water cell
    for (let gy = 0; gy < GRID_H; gy++) {
      for (let gx = 0; gx < GRID_W; gx++) {
        if (grid.terrain[gy * GRID_W + gx] !== 0) continue;
        const d = (gx - center.gx) ** 2 + (gy - center.gy) ** 2;
        if (d < bestD) {
          bestD = d;
          bestWater = { gx, gy };
        }
      }
    }
    return bestWater;
  }

  if (ri < 0 || !grid.regionCells[ri] || grid.regionCells[ri].length === 0) {
    return center;
  }

  const cells = grid.regionCells[ri];
  let bestCell = -1;
  let bestScore = -Infinity;

  // Deterministic stride keeps search fast even in huge regions (Russia)
  const stride = cellFilter
    ? Math.max(1, Math.floor(cells.length / 400))
    : Math.max(1, Math.floor(cells.length / 260));
  for (let i = 0; i < cells.length; i += stride) {
    const idx = cells[i];
    const t = grid.terrain[idx] as TerrainType;
    if (t === 0) continue; // strictly land for non-carriers
    if (minPopulation > 0 && grid.population[idx] < minPopulation) continue;
    const gx = idx % GRID_W;
    const gy = Math.floor(idx / GRID_W);
    if (!canBuildOnCell(gx, gy, role, unlockedNodes).valid) continue;
    if (cellFilter && !cellFilter(gx, gy)) continue;

    let score = grid.population[idx] * 100;
    if (t === 1 || t === 2) score += 12;
    else if (t === 3) score -= 18;
    else if (t === 4) score -= 14;
    else if (t === 5) score -= 24;

    if (role === 'spaceport') {
      score = grid.orbital[idx] * 1.4 + grid.population[idx] * 18;
    } else if (role === 'launder') {
      score = grid.underworld[idx] * 1.1 + grid.population[idx] * 35;
    } else if (role === 'temple') {
      score = grid.burnout[idx] * 1.1 + grid.population[idx] * 28;
    } else if (role === 'hub') {
      score = grid.population[idx] * 70 - Math.abs(grid.wealthPrice[idx] - 0.8) * 18;
    }

    // Penalize overlap with existing facilities (scaled by GRID_SCALE=1.5)
    for (const fac of existingFacilities) {
      if (fac.role === 'satellite') continue;
      const tier = FACILITY_TIER_MAP[fac.tierKey];
      const rad = Math.max(0.4, tier?.reachRadius ?? 0.5) * GRID_SCALE;
      const d = gridDistance(gx, gy, fac.gx, fac.gy);
      if (d < rad * 1.8) {
        score -= (1 - d / (rad * 1.8)) * (role === 'hub' ? 40 : 62);
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestCell = idx;
    }
  }

  // Fallback without stride if nothing valid was hit
  if (bestCell < 0) {
    for (let i = 0; i < cells.length; i++) {
      const idx = cells[i];
      if (grid.terrain[idx] === 0) continue;
      if (minPopulation > 0 && grid.population[idx] < minPopulation) continue;
      const gx = idx % GRID_W;
      const gy = Math.floor(idx / GRID_W);
      if (cellFilter && !cellFilter(gx, gy)) continue;
      bestCell = idx;
      break;
    }
  }
  if (bestCell < 0) {
    return center;
  }

  return { gx: bestCell % GRID_W, gy: Math.floor(bestCell / GRID_W) };
}

export interface OperationalGridLayers {
  coverage: Float32Array; // 0..100 effective market share
  cannibalization: Float32Array; // 0..100 overlap pressure
  deliveryDays: Float32Array; // days from nearest hub/retail
  spoilage: Float32Array; // 0..100 spoilage %
  dynamicComp: Float32Array; // 0..100 competition + dynamic counter-offensive
}

export function computeOperationalGridLayers(state: GameState): OperationalGridLayers {
  const grid = getWorldGrid();
  const coverage = new Float32Array(GRID_SIZE);
  const cannibalization = new Float32Array(GRID_SIZE);
  const deliveryDays = new Float32Array(GRID_SIZE);
  const spoilage = new Float32Array(GRID_SIZE);
  const dynamicComp = new Float32Array(GRID_SIZE);

  // Fill baseline dynamic competition
  for (let i = 0; i < GRID_SIZE; i++) {
    const ri = grid.regionIndex[i];
    if (ri >= 0 && ri < REGIONS.length) {
      const rs = state.regions[REGIONS[ri].id];
      dynamicComp[i] = clamp(
        grid.baseCompetition[i] +
          (rs?.dynamicCompetitionBonus ?? 0) -
          state.mods.fastFoodBreak * 0.45,
        0,
        100
      );
      coverage[i] = rs ? rs.marketShare : 0;
    }
    deliveryDays[i] = 9.9;
  }

  // Paint facility footprints & overlap counts (scaled for 360x180 grid)
  const overlapCount = new Float32Array(GRID_SIZE);
  const hubs = state.placedFacilities.filter(
    (f) => f.role === 'hub' || f.role === 'carrier' || f.role === 'spaceport'
  );
  const sources = hubs.length > 0 ? hubs : state.placedFacilities;

  for (const fac of state.placedFacilities) {
    if (fac.role === 'satellite') continue;
    const tier = FACILITY_TIER_MAP[fac.tierKey];
    const isHub = fac.role === 'hub' || fac.role === 'carrier' || fac.role === 'spaceport';
    const baseR = Math.round(Math.max(0.4, tier?.reachRadius ?? (isHub ? 12 : 0.5)) * GRID_SCALE);
    const r = isHub ? Math.max(3, baseR + 1) : Math.max(1, baseR);
    const r2 = r * r;
    const minY = Math.max(0, fac.gy - r);
    const maxY = Math.min(GRID_H - 1, fac.gy + r);
    const minX = Math.max(0, fac.gx - r);
    const maxX = Math.min(GRID_W - 1, fac.gx + r);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - fac.gx;
        const dy = y - fac.gy;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const idx = y * GRID_W + x;
        const falloff = 1 - Math.sqrt(d2) / (r + 0.5);
        overlapCount[idx] += falloff;
        coverage[idx] = Math.max(coverage[idx], clamp(coverage[idx] + falloff * 18, 0, 100));
      }
    }
  }

  for (let i = 0; i < GRID_SIZE; i++) {
    if (overlapCount[i] > 1.05) {
      cannibalization[i] = clamp(((overlapCount[i] - 1) / 2.2) * 100, 0, 100);
    }
  }

  // Compute nearest supply delivery time & spoilage on land cells (sample-fast)
  const shelf = Math.max(1, state.physics.shelfLifeDays);
  const speedBonus = Math.max(0.45, 1 - Math.min(state.mods.expansionSpeed, 200) * 0.0022);
  const spoilageRed = Math.max(0.08, 1 - Math.max(0, state.mods.spoilageReduction) / 100);
  const hasRocket = state.unlockedNodes.includes('inf_raum_raketen');
  const hasAnt = state.unlockedNodes.includes('inf_bio_ameisenstrassen');

  if (sources.length > 0) {
    for (let gy = 0; gy < GRID_H; gy++) {
      for (let gx = 0; gx < GRID_W; gx++) {
        const idx = gy * GRID_W + gx;
        if (grid.terrain[idx] === 0 && !hasRocket) continue;

        let bestDist = Infinity;
        for (const src of sources) {
          const d = gridDistance(gx, gy, src.gx, src.gy);
          if (d < bestDist) bestDist = d;
        }
        const terrainInfo = getCellTerrainInfo(grid.terrain[idx] as TerrainType);
        // Scaled by GRID_SCALE=1.5 to preserve v3.0 delivery times
        const speedDiv = hasRocket
          ? 26 * GRID_SCALE
          : hasAnt
          ? 14 * GRID_SCALE
          : 9 * GRID_SCALE * terrainInfo.landSpeedMult;
        const days = clamp((0.4 + bestDist / speedDiv) * speedBonus, 0.3, 12);
        deliveryDays[idx] = days;

        const temp = getCellSeasonalTempC(idx, state.day);
        const heatMult =
          temp > 26 &&
          state.physics.temp === 'hot' &&
          (state.mods.activeTags['kalt_geeignet'] ?? 0) === 0
            ? 1.85
            : temp > 28
            ? 1.25
            : 1.0;

        let rawSp = 0.02;
        if (days > shelf) {
          rawSp = Math.min(0.95, 0.08 + ((days - shelf) / shelf) * 0.52);
        } else {
          rawSp = Math.min(0.08, days * 0.014);
        }
        spoilage[idx] = clamp(rawSp * heatMult * spoilageRed * 100, 0, 100);
      }
    }
  }

  return { coverage, cannibalization, deliveryDays, spoilage, dynamicComp };
}

/** True if both cells lie on the same contiguous landmass (8-neighbor connected component). */
export function areCellsOnSameLandmass(gx1: number, gy1: number, gx2: number, gy2: number): boolean {
  const grid = getWorldGrid();
  const c1 = grid.landmassId[getCellIndex(gx1, gy1)];
  const c2 = grid.landmassId[getCellIndex(gx2, gy2)];
  return c1 >= 0 && c1 === c2;
}

/** Approximate angular distance in degrees between two 360x180 grid cells (1 cell = 1 deg). */
export function getCellDistanceDeg(gx1: number, gy1: number, gx2: number, gy2: number): number {
  let dx = Math.abs(gx1 - gx2);
  if (dx > GRID_W / 2) dx = GRID_W - dx;
  const dy = gy1 - gy2;
  return Math.hypot(dx, dy);
}

/** Ore/lithium/rare-earth deposit richness (0..100) at a 360x180 cell. */
export function getCellOre(gx: number, gy: number): number {
  const grid = getWorldGrid();
  return grid.ore[getCellIndex(gx, gy)] ?? 0;
}

/** Average ore richness (0..1) across a region's land cells. */
export function getRegionAvgOre(regionId: string): number {
  const ri = REGIONS.findIndex((r) => r.id === regionId);
  if (ri < 0) return 0;
  const grid = getWorldGrid();
  const cells = grid.regionCells[ri];
  if (!cells || cells.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < cells.length; i++) sum += grid.ore[cells[i]];
  return clamp(sum / cells.length / 100, 0, 1);
}
