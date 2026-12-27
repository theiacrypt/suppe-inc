import { FACILITY_TIER_MAP, REGION_MAP, REGIONS } from '../data';
import type {
  FacilityRole,
  GameState,
  PlacedFacility,
  TerrainType,
} from '../types/game';

export const GRID_W = 240;
export const GRID_H = 120;
export const GRID_SIZE = GRID_W * GRID_H; // 28,800 cells
export const WORLD_SVG_W = 1000;
export const WORLD_SVG_H = 500;

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Shared stylized continent polygons in SVG space (1000 x 500).
 * Both the 240x120 deterministic raster AND the crisp SVG coastline overlay
 * are derived from this single source of truth for pixel-perfect alignment.
 */
export const WORLD_LAND_POLYGONS: Array<{ name: string; pts: Point2D[] }> = [
  // Greenland
  {
    name: 'Grönland',
    pts: [
      { x: 342, y: 26 }, { x: 416, y: 20 }, { x: 438, y: 38 }, { x: 422, y: 74 },
      { x: 396, y: 100 }, { x: 368, y: 98 }, { x: 350, y: 72 }, { x: 336, y: 48 },
    ],
  },
  // North & Central America
  {
    name: 'Nord- & Mittelamerika',
    pts: [
      { x: 64, y: 80 }, { x: 118, y: 66 }, { x: 175, y: 54 }, { x: 236, y: 48 },
      { x: 288, y: 56 }, { x: 318, y: 84 }, { x: 302, y: 108 }, { x: 264, y: 110 },
      { x: 256, y: 124 }, { x: 296, y: 122 }, { x: 306, y: 138 }, { x: 278, y: 162 },
      { x: 258, y: 184 }, { x: 246, y: 206 }, { x: 224, y: 204 }, { x: 214, y: 222 },
      { x: 234, y: 242 }, { x: 252, y: 264 }, { x: 240, y: 276 }, { x: 220, y: 262 },
      { x: 196, y: 242 }, { x: 166, y: 216 }, { x: 142, y: 190 }, { x: 134, y: 158 },
      { x: 128, y: 128 }, { x: 102, y: 106 }, { x: 68, y: 100 },
    ],
  },
  // Caribbean (Cuba / Hispaniola stylized)
  {
    name: 'Karibik',
    pts: [
      { x: 250, y: 236 }, { x: 272, y: 234 }, { x: 284, y: 244 }, { x: 276, y: 254 },
      { x: 254, y: 250 },
    ],
  },
  // South America
  {
    name: 'Südamerika',
    pts: [
      { x: 248, y: 268 }, { x: 282, y: 262 }, { x: 320, y: 278 }, { x: 360, y: 302 },
      { x: 366, y: 326 }, { x: 342, y: 366 }, { x: 320, y: 404 }, { x: 306, y: 444 },
      { x: 288, y: 454 }, { x: 278, y: 430 }, { x: 274, y: 382 }, { x: 262, y: 338 },
      { x: 242, y: 302 },
    ],
  },
  // Iceland
  {
    name: 'Island',
    pts: [
      { x: 422, y: 80 }, { x: 454, y: 78 }, { x: 458, y: 94 }, { x: 426, y: 96 },
    ],
  },
  // UK & Ireland
  {
    name: 'Großbritannien & Irland',
    pts: [
      { x: 460, y: 118 }, { x: 482, y: 116 }, { x: 488, y: 146 }, { x: 460, y: 148 },
    ],
  },
  // Continental Europe & Asia (Eurasia)
  {
    name: 'Eurasien',
    pts: [
      { x: 450, y: 184 }, { x: 472, y: 158 }, { x: 488, y: 134 }, { x: 504, y: 92 },
      { x: 534, y: 76 }, { x: 562, y: 84 }, { x: 580, y: 76 }, { x: 642, y: 66 },
      { x: 726, y: 60 }, { x: 816, y: 68 }, { x: 892, y: 80 }, { x: 912, y: 102 },
      { x: 862, y: 120 }, { x: 836, y: 150 }, { x: 814, y: 176 }, { x: 814, y: 204 },
      { x: 794, y: 236 }, { x: 782, y: 268 }, { x: 774, y: 292 }, { x: 752, y: 282 },
      { x: 734, y: 258 }, { x: 718, y: 260 }, { x: 700, y: 296 }, { x: 684, y: 278 },
      { x: 668, y: 244 }, { x: 636, y: 234 }, { x: 622, y: 256 }, { x: 588, y: 264 },
      { x: 568, y: 240 }, { x: 558, y: 214 }, { x: 540, y: 202 }, { x: 526, y: 204 },
      { x: 516, y: 196 }, { x: 492, y: 188 }, { x: 476, y: 198 }, { x: 452, y: 196 },
    ],
  },
  // Africa
  {
    name: 'Afrika',
    pts: [
      { x: 458, y: 218 }, { x: 500, y: 210 }, { x: 548, y: 220 }, { x: 572, y: 244 },
      { x: 598, y: 272 }, { x: 604, y: 298 }, { x: 586, y: 332 }, { x: 576, y: 368 },
      { x: 552, y: 398 }, { x: 530, y: 398 }, { x: 516, y: 362 }, { x: 508, y: 320 },
      { x: 486, y: 306 }, { x: 460, y: 290 }, { x: 446, y: 258 },
    ],
  },
  // Madagascar
  {
    name: 'Madagaskar',
    pts: [
      { x: 594, y: 356 }, { x: 608, y: 352 }, { x: 612, y: 382 }, { x: 598, y: 396 },
      { x: 590, y: 376 },
    ],
  },
  // Japan
  {
    name: 'Japan',
    pts: [
      { x: 836, y: 170 }, { x: 856, y: 170 }, { x: 860, y: 198 }, { x: 836, y: 212 },
      { x: 828, y: 196 },
    ],
  },
  // Southeast Asia Islands (Sumatra/Java/Borneo/Philippines stylized)
  {
    name: 'Indonesien',
    pts: [
      { x: 750, y: 292 }, { x: 806, y: 288 }, { x: 822, y: 308 }, { x: 794, y: 322 },
      { x: 756, y: 314 },
    ],
  },
  // Australia
  {
    name: 'Australien',
    pts: [
      { x: 774, y: 356 }, { x: 824, y: 344 }, { x: 868, y: 354 }, { x: 882, y: 388 },
      { x: 860, y: 416 }, { x: 808, y: 412 }, { x: 770, y: 392 },
    ],
  },
  // New Zealand
  {
    name: 'Neuseeland',
    pts: [
      { x: 888, y: 408 }, { x: 906, y: 406 }, { x: 910, y: 432 }, { x: 890, y: 440 },
    ],
  },
];

export function polygonToSvgPath(pts: Point2D[]): string {
  if (pts.length === 0) return '';
  const head = `M ${pts[0].x} ${pts[0].y}`;
  const rest = pts.slice(1).map((p) => `L ${p.x} ${p.y}`).join(' ');
  return `${head} ${rest} Z`;
}

function pointInPolygon(x: number, y: number, pts: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Deterministic pseudo-noise in [-1, 1] using integer bit-mixing (ZERO Math.random) */
function hashNoise(x: number, y: number, seed = 1337): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  h = h ^ (h >> 16);
  return (h & 0x7fffffff) / 0x3fffffff - 1;
}

function gaussian(x: number, y: number, cx: number, cy: number, rx: number, ry: number): number {
  const dx = (x - cx) / rx;
  const dy = (y - cy) / ry;
  return Math.exp(-(dx * dx + dy * dy));
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface WorldGridData {
  width: number;
  height: number;
  terrain: Uint8Array; // 0..5
  regionIndex: Int16Array; // -1 for water, 0..27 index into REGIONS
  population: Float32Array; // 0..1 normalized density
  baseTempC: Float32Array; // annual average °C
  wealthPrice: Float32Array; // 0.3..1.8 relative price/rent index
  baseCompetition: Float32Array; // 0..100 fast-food dominance
  authorityControl: Float32Array; // 0..100 regulatory strictness
  underworld: Float32Array; // 0..100 mafia hotspot intensity
  ecosystem: Float32Array; // 0..100 rat/ant habitat quality
  military: Float32Array; // 0..100 strategic choke/base intensity
  burnout: Float32Array; // 0..100 urban stress/wellness affinity
  orbital: Float32Array; // 0..100 equatorial rocket launch window
  regionCells: number[][]; // pre-indexed land cells per region index
}

const POP_HOTSPOTS: Array<[number, number, number, number, number]> = [
  // [svgX, svgY, rx, ry, weight]
  [508, 144, 24, 18, 0.92], // Rhein-Ruhr / Mitteleuropa
  [485, 158, 18, 15, 0.78], // Paris / Benelux
  [474, 134, 14, 14, 0.76], // London
  [518, 178, 16, 15, 0.70], // Mailand / Norditalien
  [466, 186, 14, 12, 0.62], // Madrid / Lissabon
  [556, 152, 22, 16, 0.58], // Osteuropa
  [596, 126, 20, 16, 0.64], // Moskau
  [586, 206, 20, 15, 0.68], // Istanbul / Nahost
  [532, 226, 18, 14, 0.85], // Nildelta / Kairo
  [490, 294, 22, 18, 0.82], // Lagos / Westafrika
  [552, 340, 20, 24, 0.62], // Ost- & Südafrika
  [698, 232, 36, 22, 1.00], // Ganges-Ebene / Delhi
  [688, 258, 22, 22, 0.88], // Mumbai / Südindien
  [770, 176, 28, 20, 0.96], // Peking
  [788, 204, 28, 22, 1.00], // Shanghai / Ostchina
  [766, 234, 26, 18, 0.92], // Pearl River / Südchina
  [842, 192, 18, 18, 0.95], // Tokio / Osaka
  [778, 292, 34, 20, 0.82], // Jakarta / Bangkok
  [254, 164, 24, 18, 0.94], // US-Nordost / NYC
  [208, 172, 28, 18, 0.72], // US-Midwest
  [164, 182, 18, 18, 0.80], // Kalifornien / LA
  [206, 236, 22, 18, 0.78], // Mexiko-Stadt
  [330, 342, 24, 22, 0.80], // São Paulo / Rio
  [302, 396, 18, 18, 0.65], // Buenos Aires
  [854, 392, 18, 16, 0.56], // Sydney / Melbourne
];

const UNDERWORLD_HOTSPOTS: Array<[number, number, number, number]> = [
  [520, 192, 26, 0.92], // Süditalien / Mittelmeer
  [272, 246, 30, 0.88], // Karibik / Schmuggel
  [280, 290, 28, 0.92], // Kolumbien / Nord-Südamerika
  [214, 244, 28, 0.86], // Mexiko
  [486, 148, 20, 0.72], // Hafen Rotterdam / Antwerpen
  [566, 172, 28, 0.75], // Balkan-Route
  [768, 232, 30, 0.76], // Südchinesische Häfen
  [782, 296, 32, 0.78], // Straße von Malakka
  [496, 296, 26, 0.72], // Golf von Guinea
  [616, 242, 24, 0.74], // Golf von Aden / Suez
];

const MILITARY_HOTSPOTS: Array<[number, number, number, number]> = [
  [546, 234, 26, 0.92], // Suez-Engpass
  [244, 266, 24, 0.90], // Panama-Kanal
  [648, 102, 52, 0.78], // Nordostpassage / Sibirien
  [774, 296, 26, 0.86], // Malakka / Südchinesisches Meer
  [622, 224, 32, 0.85], // Nahost / Hormus
  [226, 168, 36, 0.72], // US-Kommandozonen
  [412, 82, 38, 0.75], // Arktis / Grönland-Passage
  [656, 176, 32, 0.70], // Zentralasien
  [580, 164, 28, 0.78], // Osteuropa
];

const BURNOUT_HOTSPOTS: Array<[number, number, number, number]> = [
  [842, 192, 24, 0.96], // Tokio
  [254, 164, 26, 0.92], // NYC
  [164, 182, 26, 0.95], // Kalifornien (Wellness + Burnout!)
  [508, 144, 26, 0.82], // Mitteleuropa
  [474, 134, 22, 0.86], // London
  [485, 158, 22, 0.80], // Paris
  [788, 204, 28, 0.88], // Shanghai
  [854, 392, 24, 0.80], // Sydney
  [526, 104, 26, 0.78], // Skandinavien
  [698, 232, 28, 0.76], // Indien (Ashram-Resonanz!)
];

function buildWorldGrid(): WorldGridData {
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
  const regionCells: number[][] = REGIONS.map(() => []);

  // Pass 1: Land/water mask & nearest region assignment
  const isLandMask = new Uint8Array(GRID_SIZE);
  for (let gy = 0; gy < GRID_H; gy++) {
    const sy = ((gy + 0.5) / GRID_H) * WORLD_SVG_H;
    for (let gx = 0; gx < GRID_W; gx++) {
      const sx = ((gx + 0.5) / GRID_W) * WORLD_SVG_W;
      const idx = gy * GRID_W + gx;
      let land = false;
      for (const poly of WORLD_LAND_POLYGONS) {
        if (pointInPolygon(sx, sy, poly.pts)) {
          land = true;
          break;
        }
      }
      isLandMask[idx] = land ? 1 : 0;

      // Orbital launch window exists globally (equator y=250 is highest = 100)
      const latDist = Math.abs(sy - 250) / 250;
      orbital[idx] = clamp(100 - latDist * 88, 12, 100);
    }
  }

  // Pass 2: Coast detection, terrain biomes, regions & heatmaps
  for (let gy = 0; gy < GRID_H; gy++) {
    const sy = ((gy + 0.5) / GRID_H) * WORLD_SVG_H;
    const latAbs = Math.abs(sy - 250) / 250; // 0 equator .. 1 pole
    for (let gx = 0; gx < GRID_W; gx++) {
      const sx = ((gx + 0.5) / GRID_W) * WORLD_SVG_W;
      const idx = gy * GRID_W + gx;
      const noise = hashNoise(gx, gy, 73);
      const noise2 = hashNoise(gx, gy, 911);

      // Base annual temperature (even for ocean for visual smoothness)
      let temp = 29 - latAbs * 56 + noise * 2.2;
      // Sahara/Arabia extra heat
      if (sx > 450 && sx < 640 && sy > 205 && sy < 275) temp += 7;
      // Siberia / Greenland extra cold
      if ((sx > 580 && sy < 130) || (sx > 330 && sx < 445 && sy < 105)) temp -= 8;
      baseTempC[idx] = clamp(temp, -30, 38);

      // Military sea choke points stay visible on ocean too
      let mil = 8 + Math.max(0, noise) * 8;
      for (const [mx, my, rad, w] of MILITARY_HOTSPOTS) {
        mil += gaussian(sx, sy, mx, my, rad, rad * 0.85) * w * 92;
      }
      military[idx] = clamp(mil, 0, 100);

      // Underworld visible on coastal/sea trade routes
      let und = 4 + Math.max(0, noise2) * 8;
      for (const [ux, uy, rad, w] of UNDERWORLD_HOTSPOTS) {
        und += gaussian(sx, sy, ux, uy, rad, rad * 0.85) * w * 88;
      }
      underworld[idx] = clamp(und, 0, 100);

      if (isLandMask[idx] === 0) {
        terrain[idx] = 0; // water
        regionIndex[idx] = -1;
        population[idx] = 0;
        wealthPrice[idx] = 0.5;
        baseCompetition[idx] = 0;
        authorityControl[idx] = 15;
        ecosystem[idx] = clamp(gaussian(sx, sy, sx, 250, 999, 120) * 18, 0, 25);
        burnout[idx] = 0;
        continue;
      }

      // Check coast neighbor
      let touchesWater = false;
      for (let dy = -1; dy <= 1 && !touchesWater; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx < 0 || ny < 0 || nx >= GRID_W || ny >= GRID_H || isLandMask[ny * GRID_W + nx] === 0) {
            touchesWater = true;
            break;
          }
        }
      }

      // Assign nearest region (weighted slightly to respect island boundaries)
      let bestRegionIdx = 0;
      let bestDist = Infinity;
      for (let ri = 0; ri < REGIONS.length; ri++) {
        const reg = REGIONS[ri];
        const dx = sx - reg.mapCoords.x;
        const dy = (sy - reg.mapCoords.y) * 1.15;
        let d = Math.sqrt(dx * dx + dy * dy);
        // Prevent distant continent stealing small islands
        if (reg.id === 'reg_gl' && (sx < 330 || sx > 445 || sy > 110)) d += 900;
        if (reg.id === 'reg_is' && (sx < 415 || sx > 465 || sy < 70 || sy > 102)) d += 900;
        if (reg.id === 'reg_mg' && (sx < 584 || sx > 620 || sy < 348 || sy > 404)) d += 900;
        if (reg.id === 'reg_jp' && (sx < 822 || sx > 868 || sy < 162 || sy > 220)) d += 900;
        if (reg.id === 'reg_nz' && (sx < 880 || sx > 920 || sy < 398 || sy > 450)) d += 900;
        if (reg.id === 'reg_car' && (sx < 245 || sx > 292 || sy < 228 || sy > 260)) d += 900;
        if (reg.id === 'reg_uk' && (sx < 454 || sx > 494 || sy < 110 || sy > 154)) d += 900;
        if (d < bestDist) {
          bestDist = d;
          bestRegionIdx = ri;
        }
      }
      regionIndex[idx] = bestRegionIdx;
      regionCells[bestRegionIdx].push(idx);
      const region = REGIONS[bestRegionIdx];

      // Determine biome / terrain
      let t: TerrainType = touchesWater ? 1 : 2; // coast or plains
      const isArctic =
        sy < 95 || (sx > 335 && sx < 445 && sy < 105) || (sx > 590 && sy < 120);
      const isDesert =
        gaussian(sx, sy, 505, 240, 58, 22) > 0.45 || // Sahara
        gaussian(sx, sy, 598, 240, 30, 18) > 0.48 || // Arabia
        gaussian(sx, sy, 822, 384, 34, 20) > 0.46 || // Outback
        gaussian(sx, sy, 706, 178, 36, 16) > 0.50 || // Gobi
        gaussian(sx, sy, 186, 208, 22, 18) > 0.58; // Sonora
      const isMountain =
        gaussian(sx, sy, 514, 168, 24, 9) > 0.52 || // Alps
        gaussian(sx, sy, 268, 340, 12, 82) > 0.52 || // Andes
        gaussian(sx, sy, 172, 148, 16, 48) > 0.54 || // Rockies
        gaussian(sx, sy, 708, 208, 38, 14) > 0.48 || // Himalaya
        gaussian(sx, sy, 616, 134, 10, 42) > 0.58; // Ural

      if (isArctic) t = 5;
      else if (isMountain) t = 3;
      else if (isDesert) t = 4;
      terrain[idx] = t;

      // Population density
      let pop = 0.04 + Math.max(0, noise) * 0.03;
      if (t === 5) pop *= 0.16;
      else if (t === 4) pop *= 0.25;
      else if (t === 3) pop *= 0.42;
      else if (t === 1) pop += 0.06;
      for (const [px, py, rx, ry, w] of POP_HOTSPOTS) {
        pop += gaussian(sx, sy, px, py, rx, ry) * w;
      }
      population[idx] = clamp(pop, 0.01, 1.0);

      // Wealth / rent price index
      const baseWealth =
        region.wealth === 'high' ? 1.15 : region.wealth === 'medium' ? 0.72 : 0.42;
      wealthPrice[idx] = clamp(
        baseWealth + population[idx] * 0.42 + noise * 0.08 + (t === 3 ? 0.12 : 0),
        0.32,
        1.85
      );

      // Base fast-food competition (scaled by region resistance + metro density)
      baseCompetition[idx] = clamp(
        region.fastFoodResistance * 0.78 + population[idx] * 26 + noise * 4,
        6,
        98
      );

      // Regulatory authority & hygiene control strictness
      const regStrict =
        region.id === 'reg_de' || region.id === 'reg_jp' || region.id === 'reg_us' || region.id === 'reg_scand' || region.id === 'reg_uk' || region.id === 'reg_fr'
          ? 74
          : region.wealth === 'high'
          ? 64
          : region.wealth === 'medium'
          ? 44
          : 28;
      authorityControl[idx] = clamp(
        regStrict + population[idx] * 18 - underworld[idx] * 0.22 + noise2 * 5,
        10,
        98
      );

      // Biology ecosystem: urban sewer rat habitat + warm ground for ants
      const warmthFactor = clamp((baseTempC[idx] + 5) / 30, 0.1, 1.0);
      ecosystem[idx] = clamp(
        population[idx] * 78 + warmthFactor * 26 + (t === 1 ? 8 : 0) + noise * 5,
        4,
        100
      );

      // Guru burnout & wellness affinity
      let burn = region.wealth === 'high' ? 28 : region.wealth === 'medium' ? 16 : 8;
      for (const [bx, by, rad, w] of BURNOUT_HOTSPOTS) {
        burn += gaussian(sx, sy, bx, by, rad, rad * 0.85) * w * 68;
      }
      burnout[idx] = clamp(burn + noise * 4, 0, 100);
    }
  }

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
    regionCells,
  };
}

let cachedGrid: WorldGridData | null = null;
export function getWorldGrid(): WorldGridData {
  if (!cachedGrid) {
    cachedGrid = buildWorldGrid();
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
  const doy = ((Math.max(1, day) - 1) % 365);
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
 * Dynamic seasonal cell temperature (°C):
 * Northern hemisphere peaks in July (~day 196); Southern hemisphere peaks in Jan (~day 14).
 */
export function getCellSeasonalTempC(idx: number, day: number): number {
  const grid = getWorldGrid();
  const gy = Math.floor(idx / GRID_W);
  const latNorm = (gy + 0.5) / GRID_H; // 0 north .. 0.5 equator .. 1 south
  const signedLat = (0.5 - latNorm) * 2; // +1 north pole .. -1 south pole
  const doy = (Math.max(1, day) - 1) % 365;
  // Peak summer at doy ~ 196 (mid July) for north
  const phase = ((doy - 196) / 365) * Math.PI * 2;
  const seasonalSwing = Math.cos(phase) * signedLat * 16.5;
  return grid.baseTempC[idx] + seasonalSwing;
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
  const p = gridToSvg(gx, gy);
  let best = REGIONS[0].id;
  let bestDist = Infinity;
  for (const r of REGIONS) {
    const dx = p.x - r.mapCoords.x;
    const dy = p.y - r.mapCoords.y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = r.id;
    }
  }
  return best;
}

export function canBuildOnCell(
  gx: number,
  gy: number,
  role: FacilityRole,
  unlockedNodes: string[]
): { valid: boolean; reason?: string } {
  const grid = getWorldGrid();
  const t = grid.terrain[getCellIndex(gx, gy)] as TerrainType;
  const owned = new Set(unlockedNodes);

  if (role === 'satellite') {
    return { valid: true }; // satellites orbit anywhere
  }

  if (role === 'carrier') {
    if (t === 0 || t === 1) return { valid: true };
    return { valid: false, reason: 'Suppen-Träger operieren nur auf Wasser oder an Küsten.' };
  }

  if (t === 0) {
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
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Deterministic spatial site-selector: picks the highest-population valid land cell
 * inside a region while avoiding heavy overlap with existing facilities.
 */
export function findBestBuildCellInRegion(
  regionId: string,
  existingFacilities: PlacedFacility[],
  role: FacilityRole,
  unlockedNodes: string[]
): { gx: number; gy: number } {
  const grid = getWorldGrid();
  const ri = REGIONS.findIndex((r) => r.id === regionId);
  const reg = REGION_MAP[regionId];

  if (role === 'carrier') {
    const center = reg ? svgToGrid(reg.mapCoords.x, reg.mapCoords.y) : { gx: 110, gy: 55 };
    // Find nearest water cell to region center
    let bestWater = center;
    let bestD = Infinity;
    for (let rad = 1; rad <= 18; rad++) {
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
    return bestWater;
  }

  if (ri < 0 || !grid.regionCells[ri] || grid.regionCells[ri].length === 0) {
    return reg ? svgToGrid(reg.mapCoords.x, reg.mapCoords.y) : { gx: 120, gy: 40 };
  }

  const cells = grid.regionCells[ri];
  let bestCell = cells[0];
  let bestScore = -Infinity;

  // Deterministic stride keeps search fast even in huge regions (Russia)
  const stride = Math.max(1, Math.floor(cells.length / 260));
  for (let i = 0; i < cells.length; i += stride) {
    const idx = cells[i];
    const gx = idx % GRID_W;
    const gy = Math.floor(idx / GRID_W);
    if (!canBuildOnCell(gx, gy, role, unlockedNodes).valid) continue;

    let score = grid.population[idx] * 100;
    const t = grid.terrain[idx] as TerrainType;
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

    // Penalize overlap with existing facilities of same/retail role
    for (const fac of existingFacilities) {
      if (fac.role === 'satellite') continue;
      const tier = FACILITY_TIER_MAP[fac.tierKey];
      const rad = Math.max(2, tier?.reachRadius ?? 2);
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
    if (ri >= 0) {
      const rs = state.regions[REGIONS[ri].id];
      dynamicComp[i] = clamp(
        grid.baseCompetition[i] + (rs?.dynamicCompetitionBonus ?? 0) - state.mods.fastFoodBreak * 0.45,
        0,
        100
      );
      coverage[i] = rs ? rs.marketShare : 0;
    }
    deliveryDays[i] = 9.9;
  }

  // Paint facility footprints & overlap counts
  const overlapCount = new Float32Array(GRID_SIZE);
  const hubs = state.placedFacilities.filter(
    (f) => f.role === 'hub' || f.role === 'carrier' || f.role === 'spaceport'
  );
  const sources = hubs.length > 0 ? hubs : state.placedFacilities;

  for (const fac of state.placedFacilities) {
    if (fac.role === 'satellite') continue;
    const tier = FACILITY_TIER_MAP[fac.tierKey];
    const r = Math.max(2, Math.round(tier?.reachRadius ?? 2) + 1);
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
        const speedDiv = hasRocket ? 26 : hasAnt ? 14 : 9 * terrainInfo.landSpeedMult;
        const days = clamp((0.4 + bestDist / speedDiv) * speedBonus, 0.3, 12);
        deliveryDays[idx] = days;

        const temp = getCellSeasonalTempC(idx, state.day);
        const heatMult =
          temp > 26 && state.physics.temp === 'hot' && (state.mods.activeTags['kalt_geeignet'] ?? 0) === 0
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
