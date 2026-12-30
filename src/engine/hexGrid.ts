/**
 * 7-LOD Virtual Pointy-Top Hex Pyramid (Suppe Inc. v5.0)
 *
 * Exact power-of-2 hierarchy: cols = 40 << L, rows = 20 << L for L ∈ 0..6.
 * LOD 0:   40 ×   20 (~750 km/hex)
 * LOD 1:   80 ×   40 (~375 km/hex)
 * LOD 2:  160 ×   80 (~185 km/hex)
 * LOD 3:  320 ×  160 (~92 km/hex)
 * LOD 4:  640 ×  320 (~46 km/hex)
 * LOD 5: 1280 ×  640 (~23 km/hex)
 * LOD 6: 2560 × 1280 (~11–13 km/hex — build level, 1 building = 1 hex!)
 *
 * ZERO Math calls for RNG — 100% deterministic pure integer coordinate math.
 */
import {
  lonLatToWorldPx,
  TEX_H,
  TEX_W,
  WORLD_H,
  WORLD_W,
  worldPxToLonLat,
  wrapWorldX,
} from './mapProjection';
import { REGION_MAP, REGIONS } from '../data';
import type { HexBiome, HexLodLevel, TerrainType } from '../types/game';

export const HEX_MAX_LOD: HexLodLevel = 6;
export const HEX_BASE_COLS = 40;
export const HEX_BASE_ROWS = 34;
const SQRT3 = Math.sqrt(3);

/** Vertical span shared identically by ALL 7 LOD levels inside WORLD_H = 750 (Web Mercator) */
export const HEX_GRID_TOTAL_H = HEX_BASE_ROWS * 1.5 * (WORLD_W / HEX_BASE_COLS / SQRT3); // ≈ 736.1216
export const HEX_ORIGIN_Y = (WORLD_H - HEX_GRID_TOTAL_H) / 2; // ≈ 6.9392 (lat ±79°)

export interface HexLodConfig {
  lod: HexLodLevel;
  cols: number;
  rows: number;
  hexW: number; // horizontal center-to-center distance in WORLD_W units
  hexR: number; // circumradius (center to vertex)
  rowH: number; // vertical center-to-center distance (1.5 * hexR)
  approxKm: number;
  label: string;
}

const LOD_LABELS = [
  'Welt-Übersicht',
  'Kontinent',
  'Großregion',
  'Land',
  'Metropolregion',
  'Stadtregion',
  'Bau-Ebene',
] as const;

/** Aperture-7 dimensions computed upwards from LOD 6 (2560 × 2176): round(size6 / 7^((6-L)/2)). */
const LOD_COLS = [8, 20, 52, 138, 366, 968, 2560] as const;
const LOD_ROWS = [7, 17, 44, 117, 311, 822, 2176] as const;
const LOD_APPROX_KM = [4020, 1520, 575, 217, 82, 31, 12] as const;

export const HEX_LOD_CONFIGS: readonly HexLodConfig[] = ([0, 1, 2, 3, 4, 5, 6] as const).map(
  (lod) => {
    const cols = LOD_COLS[lod];
    const rows = LOD_ROWS[lod];
    const hexW = WORLD_W / cols;
    const hexR = hexW / SQRT3;
    const rowH = 1.5 * hexR;
    return {
      lod,
      cols,
      rows,
      hexW,
      hexR,
      rowH,
      approxKm: LOD_APPROX_KM[lod],
      label: LOD_LABELS[lod],
    };
  }
);

export const HEX_LOD6_COLS = HEX_BASE_COLS << HEX_MAX_LOD; // 2560
export const HEX_LOD6_ROWS = HEX_BASE_ROWS << HEX_MAX_LOD; // 2176
export const HEX_LOD6_BITS = HEX_LOD6_COLS * HEX_LOD6_ROWS; // 5,570,560
export const HEX_LOD6_BYTE_LENGTH = HEX_LOD6_BITS >> 3; // 409,600 bytes

// ─── Coordinate Conversions ────────────────────────────────────────────────

export function oddRToAxial(col: number, row: number): { q: number; r: number } {
  const q = col - ((row - (row & 1)) >> 1);
  return { q, r: row };
}

export function axialToOddR(q: number, r: number): { col: number; row: number } {
  const col = q + ((r - (r & 1)) >> 1);
  return { col, row: r };
}

export function wrapHexCol(col: number, lod: HexLodLevel): number {
  const cols = HEX_LOD_CONFIGS[lod].cols;
  return ((col % cols) + cols) % cols;
}

export function clampHexRow(row: number, lod: HexLodLevel): number {
  const maxR = HEX_LOD_CONFIGS[lod].rows - 1;
  return row < 0 ? 0 : row > maxR ? maxR : row;
}

export function hexToWorldPx(
  col: number,
  row: number,
  lod: HexLodLevel
): { wx: number; wy: number } {
  const cfg = HEX_LOD_CONFIGS[lod];
  const wCol = wrapHexCol(col, lod);
  const cRow = clampHexRow(row, lod);
  const wx = wrapWorldX((wCol + ((cRow & 1) !== 0 ? 0.5 : 0)) * cfg.hexW, WORLD_W);
  const wy = HEX_ORIGIN_Y + (cRow + 0.5) * cfg.rowH;
  return { wx, wy };
}

/** Exact Odd-R hex center in world coordinates WITHOUT horizontal wrap (for drawing copies). */
export function hexToWorldPxRaw(
  col: number,
  row: number,
  lod: HexLodLevel
): { wx: number; wy: number } {
  const cfg = HEX_LOD_CONFIGS[lod];
  const wx = (col + ((row & 1) !== 0 ? 0.5 : 0)) * cfg.hexW;
  const wy = HEX_ORIGIN_Y + (row + 0.5) * cfg.rowH;
  return { wx, wy };
}

export function worldPxToHex(
  wx: number,
  wy: number,
  lod: HexLodLevel
): { col: number; row: number } {
  const cfg = HEX_LOD_CONFIGS[lod];
  const localX = wrapWorldX(wx, WORLD_W);
  const localY = wy - HEX_ORIGIN_Y - 0.5 * cfg.rowH;

  // Fractional axial coordinates for pointy-top hexes centered at (0, HEX_ORIGIN_Y + 0.5*rowH)
  const qf = ((SQRT3 / 3) * localX - (1 / 3) * localY) / cfg.hexR;
  const rf = ((2 / 3) * localY) / cfg.hexR;
  const sf = -qf - rf;

  // Cube rounding (Red Blob Games standard)
  let rq = Math.round(qf);
  let rr = Math.round(rf);
  const rs = Math.round(sf);
  const qDiff = Math.abs(rq - qf);
  const rDiff = Math.abs(rr - rf);
  const sDiff = Math.abs(rs - sf);
  if (qDiff > rDiff && qDiff > sDiff) {
    rq = -rr - rs;
  } else if (rDiff > sDiff) {
    rr = -rq - rs;
  }

  const odd = axialToOddR(rq, rr);
  return {
    col: wrapHexCol(odd.col, lod),
    row: clampHexRow(odd.row, lod),
  };
}

export function hexToLonLat(
  col: number,
  row: number,
  lod: HexLodLevel = HEX_MAX_LOD
): { lon: number; lat: number } {
  const { wx, wy } = hexToWorldPx(col, row, lod);
  const { lon, lat } = worldPxToLonLat(wx, wy, WORLD_W, WORLD_H);
  return {
    lon: Math.round(lon * 1000) / 1000,
    lat: Math.round(lat * 1000) / 1000,
  };
}

export function lonLatToHex(
  lon: number,
  lat: number,
  lod: HexLodLevel = HEX_MAX_LOD
): { col: number; row: number } {
  const { wx, wy } = lonLatToWorldPx(lon, lat, WORLD_W, WORLD_H);
  return worldPxToHex(wx, wy, lod);
}

/** World-space parent lookup between any two LODs (fromLod >= toLod). */
export function getParentHex(
  col: number,
  row: number,
  fromLod: HexLodLevel,
  toLod: HexLodLevel
): { col: number; row: number } {
  if (toLod >= fromLod) {
    return { col: wrapHexCol(col, fromLod), row: clampHexRow(row, fromLod) };
  }
  const { wx, wy } = hexToWorldPx(col, row, fromLod);
  return worldPxToHex(wx, wy, toLod);
}

const ODD_R_DIRS_EVEN: ReadonlyArray<readonly [number, number]> = [
  [1, 0],   // 0: E
  [0, -1],  // 1: NE
  [-1, -1], // 2: NW
  [-1, 0],  // 3: W
  [-1, 1],  // 4: SW
  [0, 1],   // 5: SE
];

const ODD_R_DIRS_ODD: ReadonlyArray<readonly [number, number]> = [
  [1, 0],   // 0: E
  [1, -1],  // 1: NE
  [0, -1],  // 2: NW
  [-1, 0],  // 3: W
  [0, 1],   // 4: SW
  [1, 1],   // 5: SE
];

export function hexNeighbors(
  col: number,
  row: number,
  lod: HexLodLevel
): Array<{ col: number; row: number }> {
  const dirs = (row & 1) !== 0 ? ODD_R_DIRS_ODD : ODD_R_DIRS_EVEN;
  const maxR = HEX_LOD_CONFIGS[lod].rows - 1;
  const out: Array<{ col: number; row: number }> = [];
  for (let i = 0; i < 6; i++) {
    const nr = row + dirs[i][1];
    if (nr < 0 || nr > maxR) continue;
    out.push({ col: wrapHexCol(col + dirs[i][0], lod), row: nr });
  }
  return out;
}

export function hexDistanceWrapped(
  c1: number,
  r1: number,
  c2: number,
  r2: number,
  lod: HexLodLevel = HEX_MAX_LOD
): number {
  const cols = HEX_LOD_CONFIGS[lod].cols;
  const a1 = oddRToAxial(wrapHexCol(c1, lod), clampHexRow(r1, lod));
  const rawC2 = wrapHexCol(c2, lod);
  let best = Infinity;
  for (const offset of [-cols, 0, cols]) {
    const a2 = oddRToAxial(rawC2 + offset, clampHexRow(r2, lod));
    const dq = a1.q - a2.q;
    const dr = a1.r - a2.r;
    const d = (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) >> 1;
    if (d < best) best = d;
  }
  return best;
}

export function hexSpiral(
  centerCol: number,
  centerRow: number,
  radius: number,
  lod: HexLodLevel
): Array<{ col: number; row: number; dist: number }> {
  const maxR = HEX_LOD_CONFIGS[lod].rows - 1;
  const out: Array<{ col: number; row: number; dist: number }> = [
    { col: wrapHexCol(centerCol, lod), row: clampHexRow(centerRow, lod), dist: 0 },
  ];
  const centerAx = oddRToAxial(wrapHexCol(centerCol, lod), clampHexRow(centerRow, lod));
  const axDirs: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
  ];
  for (let k = 1; k <= radius; k++) {
    let q = centerAx.q + axDirs[4][0] * k;
    let r = centerAx.r + axDirs[4][1] * k;
    for (let side = 0; side < 6; side++) {
      for (let step = 0; step < k; step++) {
        if (r >= 0 && r <= maxR) {
          const odd = axialToOddR(q, r);
          out.push({ col: wrapHexCol(odd.col, lod), row: r, dist: k });
        }
        q += axDirs[side][0];
        r += axDirs[side][1];
      }
    }
  }
  return out;
}

// ─── Dynamic Screen-Space LOD & Viewport Culling ───────────────────────────

export interface HexLodSelection {
  lod: HexLodLevel;
  nextLod: HexLodLevel | null;
  blend: number; // 0..1 crossfade opacity of nextLod
  hexWidthPx: number;
}

/**
 * Selects the active hex LOD so rendered hex width stays comfortably in ~[44 px, 88 px]
 * across LOD 0..5, then grows cleanly up to ~160 px on LOD 6 (build zoom for 64×64 sprites).
 * Guarantees ~120–350 visible land hexes per frame at every zoom level.
 */
export function chooseHexLod(pxPerWorld: number): HexLodSelection {
  let chosen: HexLodLevel = 0;
  for (let l = 0; l <= HEX_MAX_LOD; l++) {
    const wPx = HEX_LOD_CONFIGS[l].hexW * pxPerWorld;
    chosen = l as HexLodLevel;
    if (wPx <= 88 || l === HEX_MAX_LOD) {
      break;
    }
  }
  const hexWidthPx = HEX_LOD_CONFIGS[chosen].hexW * pxPerWorld;
  let nextLod: HexLodLevel | null = null;
  let blend = 0;
  if (chosen < HEX_MAX_LOD && hexWidthPx > 72) {
    nextLod = (chosen + 1) as HexLodLevel;
    blend = Math.max(0, Math.min(1, (hexWidthPx - 72) / 16));
  }
  return { lod: chosen, nextLod, blend, hexWidthPx };
}

export interface VisibleHexBounds {
  colMin: number; // unwrapped (may be < 0 or >= cols)
  colMax: number;
  rowMin: number;
  rowMax: number;
}

export function getVisibleHexBounds(
  worldLeftPx: number,
  worldTopPx: number,
  viewportW: number,
  viewportH: number,
  pxPerWorld: number,
  lod: HexLodLevel
): VisibleHexBounds {
  const cfg = HEX_LOD_CONFIGS[lod];
  const minWx = -worldLeftPx / pxPerWorld;
  const maxWx = (viewportW - worldLeftPx) / pxPerWorld;
  const minWy = -worldTopPx / pxPerWorld;
  const maxWy = (viewportH - worldTopPx) / pxPerWorld;

  const colMin = Math.floor(minWx / cfg.hexW) - 2;
  const colMax = Math.ceil(maxWx / cfg.hexW) + 2;
  const rowMin = Math.max(0, Math.floor((minWy - HEX_ORIGIN_Y) / cfg.rowH) - 2);
  const rowMax = Math.min(cfg.rows - 1, Math.ceil((maxWy - HEX_ORIGIN_Y) / cfg.rowH) + 2);
  return { colMin, colMax, rowMin, rowMax };
}

/** Computes the 6 vertices of a pointy-top hex centered at (cx, cy) with circumradius r. */
export function buildHexPolygonPoints(
  cx: number,
  cy: number,
  radius: number
): Array<{ x: number; y: number }> {
  const dx = (SQRT3 * 0.5) * radius;
  const dy = 0.5 * radius;
  return [
    { x: cx, y: cy - radius },
    { x: cx + dx, y: cy - dy },
    { x: cx + dx, y: cy + dy },
    { x: cx, y: cy + radius },
    { x: cx - dx, y: cy + dy },
    { x: cx - dx, y: cy - dy },
  ];
}

export const HEX_PYRAMID_OFFSETS: readonly number[] = (() => {
  const offsets = new Array<number>(HEX_MAX_LOD + 1);
  let cursor = 0;
  for (let l = HEX_MAX_LOD; l >= 0; l--) {
    const cfg = HEX_LOD_CONFIGS[l];
    offsets[l] = cursor;
    cursor += (cfg.cols * cfg.rows + 7) >> 3;
  }
  return offsets;
})();

export const HEX_PYRAMID_BYTE_LENGTH = (() => {
  let total = 0;
  for (let l = HEX_MAX_LOD; l >= 0; l--) {
    const cfg = HEX_LOD_CONFIGS[l];
    total += (cfg.cols * cfg.rows + 7) >> 3;
  }
  return total;
})(); // 546,100 bytes for LOD 6..0

let landMaskPyramid: Uint8Array[] | null = null;

function createEmptyMask(lod: HexLodLevel): Uint8Array {
  const cfg = HEX_LOD_CONFIGS[lod];
  return new Uint8Array((cfg.cols * cfg.rows + 7) >> 3);
}

function setBit(mask: Uint8Array, idx: number): void {
  mask[idx >> 3] |= 1 << (idx & 7);
}

function getBit(mask: Uint8Array, idx: number): boolean {
  return (mask[idx >> 3] & (1 << (idx & 7))) !== 0;
}

export function isHexLandMaskHydrated(): boolean {
  return landMaskPyramid !== null;
}

/** Hydrates all 7 LOD land masks from the baked contour-preserving `land_pyramid.bin`. */
export function hydrateHexLandPyramid(pyramidBytes: Uint8Array): boolean {
  if (pyramidBytes.length < HEX_PYRAMID_BYTE_LENGTH) {
    return false;
  }
  const pyramid: Uint8Array[] = new Array(HEX_MAX_LOD + 1);
  for (let l = HEX_MAX_LOD; l >= 0; l--) {
    const cfg = HEX_LOD_CONFIGS[l];
    const len = (cfg.cols * cfg.rows + 7) >> 3;
    const off = HEX_PYRAMID_OFFSETS[l];
    pyramid[l] = pyramidBytes.subarray(off, off + len);
  }
  landMaskPyramid = pyramid;
  return true;
}

/** Hydrates the 7-LOD land mask pyramid from the packed 409,600-byte LOD-6 mask (fallback). */
export function hydrateHexLandMask(lod6Bytes: Uint8Array): void {
  if (lod6Bytes.length < HEX_LOD6_BYTE_LENGTH) {
    return;
  }
  const pyramid: Uint8Array[] = new Array(HEX_MAX_LOD + 1);
  pyramid[HEX_MAX_LOD] = lod6Bytes.subarray(0, HEX_LOD6_BYTE_LENGTH);

  for (let l = HEX_MAX_LOD - 1; l >= 0; l--) {
    const childLod = (l + 1) as HexLodLevel;
    const parentLod = l as HexLodLevel;
    const childCfg = HEX_LOD_CONFIGS[childLod];
    const parentCfg = HEX_LOD_CONFIGS[parentLod];
    const childMask = pyramid[childLod];
    const parentMask = createEmptyMask(parentLod);

    for (let cr = 0; cr < childCfg.rows; cr++) {
      const rowOff = cr * childCfg.cols;
      for (let cc = 0; cc < childCfg.cols; cc++) {
        if (!getBit(childMask, rowOff + cc)) continue;
        const { wx, wy } = hexToWorldPx(cc, cr, childLod);
        const parent = worldPxToHex(wx, wy, parentLod);
        setBit(parentMask, parent.row * parentCfg.cols + parent.col);
      }
    }
    pyramid[parentLod] = parentMask;
  }
  landMaskPyramid = pyramid;
}

export function isHexLand(col: number, row: number, lod: HexLodLevel = HEX_MAX_LOD): boolean {
  if (!landMaskPyramid) return false;
  const cfg = HEX_LOD_CONFIGS[lod];
  if (row < 0 || row >= cfg.rows) return false;
  const wCol = wrapHexCol(col, lod);
  return getBit(landMaskPyramid[lod], row * cfg.cols + wCol);
}

export function isHexCoast(col: number, row: number, lod: HexLodLevel = HEX_MAX_LOD): boolean {
  if (!isHexLand(col, row, lod)) return false;
  const neighbors = hexNeighbors(col, row, lod);
  if (neighbors.length < 6) return true;
  for (let i = 0; i < neighbors.length; i++) {
    if (!isHexLand(neighbors[i].col, neighbors[i].row, lod)) {
      return true;
    }
  }
  return false;
}

/** Vertex index pairs matching ODD_R_DIRS_EVEN/ODD order (0:E, 1:NE, 2:NW, 3:W, 4:SW, 5:SE). */
const HEX_DIR_EDGE_VERTS: ReadonlyArray<readonly [number, number]> = [
  [1, 2], // E
  [0, 1], // NE
  [5, 0], // NW
  [4, 5], // W
  [3, 4], // SW
  [2, 3], // SE
];

/**
 * Traces only the coastline edges of a land hex (edges bordering water or map pole)
 * into the given Path2D / CanvasRenderingContext2D.
 */
export function traceHexCoastEdges(
  path: Pick<Path2D, 'moveTo' | 'lineTo'>,
  col: number,
  row: number,
  lod: HexLodLevel,
  hexR: number,
  cx: number,
  cy: number
): boolean {
  const dirs = (row & 1) !== 0 ? ODD_R_DIRS_ODD : ODD_R_DIRS_EVEN;
  const maxR = HEX_LOD_CONFIGS[lod].rows - 1;
  const dx = SQRT3 * 0.5 * hexR;
  const dy = 0.5 * hexR;
  let drew = false;

  for (let d = 0; d < 6; d++) {
    const nr = row + dirs[d][1];
    const isWaterNeighbor =
      nr < 0 || nr > maxR || !isHexLand(wrapHexCol(col + dirs[d][0], lod), nr, lod);
    if (!isWaterNeighbor) continue;

    const [va, vb] = HEX_DIR_EDGE_VERTS[d];
    const vx = (idx: number): number => {
      switch (idx) {
        case 0:
        case 3:
          return cx;
        case 1:
        case 2:
          return cx + dx;
        default:
          return cx - dx;
      }
    };
    const vy = (idx: number): number => {
      switch (idx) {
        case 0:
          return cy - hexR;
        case 1:
        case 5:
          return cy - dy;
        case 2:
        case 4:
          return cy + dy;
        default:
          return cy + hexR;
      }
    };
    path.moveTo(vx(va), vy(va));
    path.lineTo(vx(vb), vy(vb));
    drew = true;
  }
  return drew;
}

/**
 * Traces the outer boundary edges of an arbitrary set of wrapped hex coordinates (`"col,row"`).
 * Optionally clips out water hexes so catchment areas follow coastlines cleanly.
 */
export function traceHexSetBoundaryPath(
  path: Pick<Path2D, 'moveTo' | 'lineTo'>,
  memberKeys: ReadonlySet<string>,
  cells: ReadonlyArray<{ col: number; row: number }>,
  lod: HexLodLevel,
  hexR: number,
  worldOffsetX = 0
): void {
  const maxR = HEX_LOD_CONFIGS[lod].rows - 1;
  const dx = SQRT3 * 0.5 * hexR;
  const dy = 0.5 * hexR;

  for (let i = 0; i < cells.length; i++) {
    const { col, row } = cells[i];
    const dirs = (row & 1) !== 0 ? ODD_R_DIRS_ODD : ODD_R_DIRS_EVEN;
    const { wx, wy } = hexToWorldPxRaw(col, row, lod);
    const cx = wx + worldOffsetX;
    const cy = wy;

    for (let d = 0; d < 6; d++) {
      const nr = row + dirs[d][1];
      if (nr >= 0 && nr <= maxR) {
        const nc = wrapHexCol(col + dirs[d][0], lod);
        if (memberKeys.has(`${nc},${nr}`)) continue;
      }
      const [va, vb] = HEX_DIR_EDGE_VERTS[d];
      const vx = (idx: number): number => {
        switch (idx) {
          case 0:
          case 3:
            return cx;
          case 1:
          case 2:
            return cx + dx;
          default:
            return cx - dx;
        }
      };
      const vy = (idx: number): number => {
        switch (idx) {
          case 0:
            return cy - hexR;
          case 1:
          case 5:
            return cy - dy;
          case 2:
          case 4:
            return cy + dy;
          default:
            return cy + hexR;
        }
      };
      path.moveTo(vx(va), vy(va));
      path.lineTo(vx(vb), vy(vb));
    }
  }
}

/** Converts a facility catchment radius in km to an integer hex radius on the given LOD. */
export function getFacilityHexRadius(catchmentKm: number, lod: HexLodLevel): number {
  const approxKm = HEX_LOD_CONFIGS[lod].approxKm;
  // Slightly generous mapping at retail zoom so even small stands cover a clear hex cluster
  const raw = Math.round(catchmentKm / Math.max(12, approxKm));
  return Math.max(1, Math.min(8, raw));
}

/** Returns the baked country ID (1..241, or 0 for water/unassigned) for a hex center. */
export function getHexCountryId(
  col: number,
  row: number,
  lod: HexLodLevel,
  country720: Uint8Array
): number {
  const cfg = HEX_LOD_CONFIGS[lod];
  if (row < 0 || row >= cfg.rows) return 0;
  const { lon, lat } = hexToLonLat(wrapHexCol(col, lod), row, lod);
  const tx = Math.max(0, Math.min(TEX_W - 1, Math.floor(((lon + 180) / 360) * TEX_W)));
  const ty = Math.max(0, Math.min(TEX_H - 1, Math.floor(((90 - lat) / 180) * TEX_H)));
  return country720[ty * TEX_W + tx];
}

/**
 * Traces shared hex edges separating two different countries (both > 0).
 * Uses `countryId < nbCountry` so each country border edge is stroked exactly once.
 */
export function traceHexCountryBorderEdges(
  path: Pick<Path2D, 'moveTo' | 'lineTo'>,
  col: number,
  row: number,
  lod: HexLodLevel,
  hexR: number,
  cx: number,
  cy: number,
  countryId: number,
  country720: Uint8Array
): boolean {
  if (countryId === 0) return false;
  const dirs = (row & 1) !== 0 ? ODD_R_DIRS_ODD : ODD_R_DIRS_EVEN;
  const maxR = HEX_LOD_CONFIGS[lod].rows - 1;
  const dx = SQRT3 * 0.5 * hexR;
  const dy = 0.5 * hexR;
  let drew = false;

  for (let d = 0; d < 6; d++) {
    const nr = row + dirs[d][1];
    if (nr < 0 || nr > maxR) continue;
    const nc = wrapHexCol(col + dirs[d][0], lod);
    if (landMaskPyramid && !isHexLand(nc, nr, lod)) continue;
    const nbCountry = getHexCountryId(nc, nr, lod, country720);
    if (nbCountry === 0 || nbCountry === countryId) continue;
    // Draw each shared border edge exactly once (lower ID side owns it)
    if (countryId > nbCountry) continue;

    const [va, vb] = HEX_DIR_EDGE_VERTS[d];
    const vx = (idx: number): number => {
      switch (idx) {
        case 0:
        case 3:
          return cx;
        case 1:
        case 2:
          return cx + dx;
        default:
          return cx - dx;
      }
    };
    const vy = (idx: number): number => {
      switch (idx) {
        case 0:
          return cy - hexR;
        case 1:
        case 5:
          return cy - dy;
        case 2:
        case 4:
          return cy + dy;
        default:
          return cy + hexR;
      }
    };
    path.moveTo(vx(va), vy(va));
    path.lineTo(vx(vb), vy(vb));
    drew = true;
  }
  return drew;
}

// ─── Deterministic Integer Coordinate Hash (no PRNG state) ────────────────

function hashHex(col: number, row: number, lod: number): number {
  let h = (col * 374761393 + row * 668265263 + lod * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ─── O(1) Hex Cell Data Sampler from 720×360 Baked Assets ──────────────────

export interface HexSampleAssets {
  terrain720: Uint8Array;
  region720: Uint8Array;
  population720: Uint8Array;
  wealth720: Uint8Array;
  competition720: Uint8Array;
  authority720: Uint8Array;
  underworld720: Uint8Array;
  guru720: Uint8Array;
  ore720?: Uint8Array;
  temps720: Int8Array[];
}

export interface HexCellSample {
  col: number;
  row: number;
  lod: HexLodLevel;
  lon: number;
  lat: number;
  isLand: boolean;
  isCoast: boolean;
  terrain: TerrainType;
  biome: HexBiome;
  regionId: string | null;
  pop: number; // 0..100
  wealth: number; // 0..100
  comp: number; // 0..100
  auth: number; // 0..100
  uw: number; // 0..100
  burnout: number; // 0..100
  ore: number; // 0..100
  tempC: number;
  toneJitter: number; // -0.05..+0.05 deterministic subtle variation
}

const BIOME_COLORS: Record<HexBiome, string> = {
  ocean: '#0a1628',
  coast: '#2a5a68',
  plains: '#2f5d42',
  forest: '#1f4734',
  farmland: '#4a6b3b',
  mountain: '#58606d',
  desert: '#8f7245',
  tundra: '#4b6174',
  urban: '#4e485f',
};

export function getHexBiomeColor(biome: HexBiome, toneJitter = 0): string {
  const base = BIOME_COLORS[biome];
  if (Math.abs(toneJitter) < 0.005) return base;
  const r = parseInt(base.slice(1, 3), 16);
  const g = parseInt(base.slice(3, 5), 16);
  const b = parseInt(base.slice(5, 7), 16);
  const scale = 1 + toneJitter;
  const nr = Math.max(0, Math.min(255, Math.round(r * scale)));
  const ng = Math.max(0, Math.min(255, Math.round(g * scale)));
  const nb = Math.max(0, Math.min(255, Math.round(b * scale)));
  return `rgb(${nr},${ng},${nb})`;
}

export function classifyHexBiome(
  isLand: boolean,
  isCoast: boolean,
  terrain: TerrainType,
  popPct: number,
  tempC: number,
  jitter: number
): HexBiome {
  if (!isLand) return 'ocean';
  if (popPct >= 52) return 'urban';
  if (terrain === 3) return 'mountain';
  if (terrain === 4) return 'desert';
  if (terrain === 5 || tempC < -4) return 'tundra';
  if (isCoast && terrain === 1) return 'coast';
  if (tempC >= 6 && tempC <= 22 && popPct >= 14 && jitter > 0.35) return 'farmland';
  if (tempC >= 3 && jitter > 0.5) return 'forest';
  return 'plains';
}

export function sampleHexCell(
  col: number,
  row: number,
  lod: HexLodLevel,
  assets: HexSampleAssets,
  monthIndex = 0
): HexCellSample {
  const wCol = wrapHexCol(col, lod);
  const cRow = clampHexRow(row, lod);
  const { lon, lat } = hexToLonLat(wCol, cRow, lod);

  const u = (lon + 180) / 360;
  const v = (90 - lat) / 180;
  const tx = Math.max(0, Math.min(TEX_W - 1, Math.floor(u * TEX_W)));
  const ty = Math.max(0, Math.min(TEX_H - 1, Math.floor(v * TEX_H)));
  const tIdx = ty * TEX_W + tx;

  const rawTerrain = assets.terrain720[tIdx] as TerrainType;
  const isLand = landMaskPyramid ? isHexLand(wCol, cRow, lod) : rawTerrain !== 0;
  const coast = isLand && (landMaskPyramid ? isHexCoast(wCol, cRow, lod) : rawTerrain === 1);

  const pop = Math.round((assets.population720[tIdx] / 255) * 100);
  const wealth = Math.round((assets.wealth720[tIdx] / 255) * 100);
  const comp = Math.round((assets.competition720[tIdx] / 255) * 100);
  const auth = Math.round((assets.authority720[tIdx] / 255) * 100);
  const uw = Math.round((assets.underworld720[tIdx] / 255) * 100);
  const burnout = Math.round((assets.guru720[tIdx] / 255) * 100);
  const ore = assets.ore720 ? Math.round((assets.ore720[tIdx] / 255) * 100) : 0;

  const mIdx = ((monthIndex % 12) + 12) % 12;
  const tempC = assets.temps720[mIdx]?.[tIdx] ?? 12;

  const regCode = assets.region720[tIdx];
  const regObj = regCode < REGIONS.length ? REGIONS[regCode] : null;
  const regionId = regObj && REGION_MAP[regObj.id] ? regObj.id : null;

  const h = hashHex(wCol, cRow, lod);
  const terrain: TerrainType = !isLand ? 0 : rawTerrain === 0 ? (coast ? 1 : 2) : rawTerrain;
  const biome = classifyHexBiome(isLand, coast, terrain, pop, tempC, h);

  return {
    col: wCol,
    row: cRow,
    lod,
    lon,
    lat,
    isLand,
    isCoast: coast,
    terrain,
    biome,
    regionId,
    pop,
    wealth,
    comp,
    auth,
    uw,
    burnout,
    ore,
    tempC,
    toneJitter: (h - 0.5) * 0.14,
  };
}

/** Finds the nearest free land (or ocean for carrier) LOD-6 hex starting from (col, row). */
export function findNearestFreeLandHex(
  col: number,
  row: number,
  occupiedKeys: ReadonlySet<string>,
  requireWater = false,
  maxRadius = 18
): { col: number; row: number } {
  const candidates = hexSpiral(col, row, maxRadius, HEX_MAX_LOD);
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const key = `${c.col},${c.row}`;
    if (occupiedKeys.has(key)) continue;
    const land = landMaskPyramid ? isHexLand(c.col, c.row, HEX_MAX_LOD) : true;
    if (requireWater ? !land : land) {
      return { col: c.col, row: c.row };
    }
  }
  return { col: wrapHexCol(col, HEX_MAX_LOD), row: clampHexRow(row, HEX_MAX_LOD) };
}

// ─── Aperture-7 (7-to-1) Hierarchical Hex Grid over LOD-6 Base ─────────────

/** Number of 7-to-1 coarsening steps (0 = finest LOD-6, 4 = world overview). */
export const APERTURE7_MAX_LEVEL = 4;

/** Exact per-step rotation angle of the Aperture-7 matrix M = [[2, -1], [1, 3]]: atan(sqrt(3) / 5) ≈ 19.1066°. */
export const APERTURE7_STEP_ANGLE = Math.atan(Math.sqrt(3) / 5);

const APERTURE7_SCALE_FACTOR = Math.sqrt(7);

const AXIAL_DIRS_6: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];

/** Exact cube-coordinate rounding for fractional axial coordinates (q, r). */
function cubeRoundAxial(qf: number, rf: number): { q: number; r: number } {
  const sf = -qf - rf;
  let rq = Math.round(qf);
  let rr = Math.round(rf);
  const rs = Math.round(sf);

  const qDiff = Math.abs(rq - qf);
  const rDiff = Math.abs(rr - rf);
  const sDiff = Math.abs(rs - sf);

  if (qDiff > rDiff && qDiff > sDiff) {
    rq = -rr - rs;
  } else if (rDiff > sDiff) {
    rr = -rq - rs;
  }
  return { q: rq === 0 ? 0 : rq, r: rr === 0 ? 0 : rr };
}

/** Maps an Aperture-7 parent axial coord (Q, R) to its center child using M = [[2, -1], [1, 3]]. */
export function aperture7ParentToCenterChild(Q: number, R: number): { q: number; r: number } {
  return {
    q: 2 * Q - R,
    r: Q + 3 * R,
  };
}

/** Returns all 7 exact child axial coordinates (center + 6 neighbors) of parent (Q, R). */
export function aperture7Children(Q: number, R: number): Array<{ q: number; r: number }> {
  const center = aperture7ParentToCenterChild(Q, R);
  const out: Array<{ q: number; r: number }> = [center];
  for (let i = 0; i < 6; i++) {
    out.push({ q: center.q + AXIAL_DIRS_6[i][0], r: center.r + AXIAL_DIRS_6[i][1] });
  }
  return out;
}

/** Maps a child axial coordinate (q, r) to its unique Aperture-7 parent via M^-1 = 1/7 * [[3, 1], [-1, 2]] + cube round. */
export function aperture7ChildToParent(q: number, r: number): { Q: number; R: number } {
  const qf = (3 * q + r) / 7;
  const rf = (-q + 2 * r) / 7;
  const rounded = cubeRoundAxial(qf, rf);
  return { Q: rounded.q, R: rounded.r };
}

/** Applies aperture7ChildToParent `steps` times to find the ancestor axial coord at coarsening level `steps`. */
export function aperture7ToAncestor(
  q: number,
  r: number,
  steps: number
): { Q: number; R: number } {
  let cq = q;
  let cr = r;
  for (let i = 0; i < steps; i++) {
    const p = aperture7ChildToParent(cq, cr);
    cq = p.Q;
    cr = p.R;
  }
  return { Q: cq, R: cr };
}

/** Returns the exact world-pixel center and corresponding LOD-6 axial/odd-R hex of an Aperture-7 cell. */
export function aperture7CenterToWorldPx(
  Q: number,
  R: number,
  steps: number
): { wx: number; wy: number; q6: number; r6: number; col6: number; row6: number } {
  let q6 = Q;
  let r6 = R;
  for (let i = 0; i < steps; i++) {
    const c = aperture7ParentToCenterChild(q6, r6);
    q6 = c.q;
    r6 = c.r;
  }
  const { col: col6, row: row6 } = axialToOddR(q6, r6);
  const { wx, wy } = hexToWorldPxRaw(col6, row6, HEX_MAX_LOD);
  return { wx, wy, q6, r6, col6, row6 };
}

/** Returns Aperture-7 hex circumradius and rotation angle for the given coarsening step count. */
export function getAperture7Geometry(steps: number): {
  radius: number;
  width: number;
  angleRad: number;
  approxKm: number;
} {
  const cfg6 = HEX_LOD_CONFIGS[HEX_MAX_LOD];
  const scale = Math.pow(APERTURE7_SCALE_FACTOR, steps);
  return {
    radius: cfg6.hexR * scale,
    width: cfg6.hexW * scale,
    angleRad: steps * APERTURE7_STEP_ANGLE,
    approxKm: cfg6.approxKm * scale,
  };
}

/** Chooses the finest Aperture-7 coarsening step (0 = LOD-6, 4 = world overview) keeping hex width <= 88 px. */
export function chooseAperture7Steps(pxPerWorld: number): number {
  const w6 = HEX_LOD_CONFIGS[HEX_MAX_LOD].hexW;
  let chosen = 0;
  for (let s = 0; s <= APERTURE7_MAX_LEVEL; s++) {
    const wPx = w6 * Math.pow(APERTURE7_SCALE_FACTOR, s) * pxPerWorld;
    if (wPx >= 26 || s === APERTURE7_MAX_LEVEL) {
      chosen = s;
      break;
    }
    chosen = s;
  }
  // Ensure we don't exceed ~88 px wide unless already at finest LOD-6
  while (chosen > 0 && w6 * Math.pow(APERTURE7_SCALE_FACTOR, chosen) * pxPerWorld > 88) {
    chosen--;
  }
  return chosen;
}

/** Appends a closed rotated hex polygon directly to a Path2D (pointy-top at angleRad = 0). */
export function traceRotatedHexPolygon(
  path: Pick<Path2D, 'moveTo' | 'lineTo' | 'closePath'>,
  cx: number,
  cy: number,
  radius: number,
  angleRad: number
): void {
  const start = -Math.PI / 2 + angleRad;
  for (let i = 0; i < 6; i++) {
    const a = start + i * (Math.PI / 3);
    const x = cx + Math.cos(a) * radius;
    const y = cy + Math.sin(a) * radius;
    if (i === 0) path.moveTo(x, y);
    else path.lineTo(x, y);
  }
  path.closePath();
}

/** Traces the 3 unique rotated edges (indices 0→1→2→3) so shared edges are stroked only once. */
export function traceRotatedHexEdges(
  path: Pick<Path2D, 'moveTo' | 'lineTo'>,
  cx: number,
  cy: number,
  radius: number,
  angleRad: number
): void {
  const start = -Math.PI / 2 + angleRad;
  const x0 = cx + Math.cos(start) * radius;
  const y0 = cy + Math.sin(start) * radius;
  path.moveTo(x0, y0);
  for (let i = 1; i <= 3; i++) {
    const a = start + i * (Math.PI / 3);
    path.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
  }
}

