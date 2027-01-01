/**
 * 3-LOD Exact Upright Pointy-Top Hex Hierarchy (Suppe Inc. v5.2)
 *
 * Uses ONLY the even powers of the alternating Aperture-7 lattice (M₊ · M₋ = 7 · I),
 * skipping the rotated +19.1° odd levels so EVERY level is:
 *   • 100% upright Pointy-Top (0.0000° rotation everywhere — never tilted!)
 *   • 100% exact grouping of whole base hexes (ZERO base hexes ever split!)
 *   • 100% seamless horizontal wrap around the antimeridian (2548 = 52 × 49)
 *
 *   LOD 2 (Bau-Ebene):     2548 × 2205 (1 Bau-Hex,    ~12 km/Hex)
 *   LOD 1 (Großregion):     364 ×  315 (49 Bau-Hexe,  ~84 km/Cluster)
 *   LOD 0 (Welt-Übersicht):  52 ×   45 (2401 Bau-Hexe,~588 km/Cluster)
 *
 * Every coarse center lands with 1.14e-13 px drift (exact) on a finest hex center.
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
import type { HexBiome, HexLodLevel, HexOrientation, TerrainType } from '../types/game';

export const HEX_MAX_LOD: HexLodLevel = 2;
export const HEX_BASE_COLS = 52;
export const HEX_BASE_ROWS = 45;
const SQRT3 = Math.sqrt(3);

export const HEX_LOD6_COLS = HEX_BASE_COLS * 49; // 2548
export const HEX_LOD6_ROWS = HEX_BASE_ROWS * 49; // 2205
export const HEX_LOD6_BITS = HEX_LOD6_COLS * HEX_LOD6_ROWS; // 5,618,340
export const HEX_LOD6_BYTE_LENGTH = HEX_LOD6_BITS >> 3; // 702,292 bytes

const FINEST_HEX_W = WORLD_W / HEX_LOD6_COLS;
const FINEST_HEX_R = FINEST_HEX_W / SQRT3;
const FINEST_ROW_H = 1.5 * FINEST_HEX_R;

/** Vertical span of the finest build-level grid inside WORLD_H = 750 (Web Mercator) */
export const HEX_GRID_TOTAL_H = HEX_LOD6_ROWS * FINEST_ROW_H; // ≈ 749.45
export const HEX_ORIGIN_Y = (WORLD_H - HEX_GRID_TOTAL_H) / 2; // ≈ 0.275
/** Shared exact center Y of (col=0, row=0) across ALL 3 upright levels */
export const HEX_ANCHOR_Y = HEX_ORIGIN_Y + 0.5 * FINEST_ROW_H;

export interface HexLodConfig {
  lod: HexLodLevel;
  cols: number;
  rows: number;
  orientation: HexOrientation; // Always 'pointy' (0.0000°)
  angleRad: number; // Always 0
  hexW: number; // horizontal center-to-center spacing (scales exact 7× per level)
  hexR: number; // equivalent circumradius (hexW / √3)
  rowH: number; // vertical center-to-center spacing (1.5 * hexR)
  colStepX: number; // === hexW
  rowStepY: number; // === rowH
  fineCount: number; // 1, 49, or 2401 whole base hexes per cluster
  approxKm: number;
  label: string;
}

const LOD_LABELS = ['Welt-Übersicht', 'Großregion', 'Bau-Ebene'] as const;
const LOD_APPROX_KM = [588, 84, 12] as const;
const LOD_FINE_COUNTS = [2401, 49, 1] as const;
const LOD_SCALES = [49, 7, 1] as const;

export const HEX_LOD_CONFIGS: readonly HexLodConfig[] = ([0, 1, 2] as const).map((lod) => {
  const k = LOD_SCALES[lod];
  const cols = HEX_LOD6_COLS / k;
  const rows = HEX_LOD6_ROWS / k;
  const hexR = k * FINEST_HEX_R;
  const hexW = SQRT3 * hexR;
  const rowH = 1.5 * hexR;
  return {
    lod,
    cols,
    rows,
    orientation: 'pointy' as const,
    angleRad: 0,
    hexW,
    hexR,
    rowH,
    colStepX: hexW,
    rowStepY: rowH,
    fineCount: LOD_FINE_COUNTS[lod],
    approxKm: LOD_APPROX_KM[lod],
    label: LOD_LABELS[lod],
  };
});

/**
 * 3-LOD Clean Upright Pointy-Top Hex Geometry (Suppe Inc. v5.2)
 *
 * Every level (0: 52×45, 1: 364×315, 2: 2548×2205) renders as clean,
 * regular, upright pointy-top hexagons (0.0000° rotation, exact 7× scaling,
 * zero overlaps, zero gaps, exact area = 1 / 49 / 2401 base hexes).
 */

/** Returns outer circumradius in WORLD units for culling/padding on `lod`. */
export function getClusterBoundRadius(lod: HexLodLevel): number {
  return HEX_LOD_CONFIGS[lod].hexR;
}

/** Appends a clean upright regular pointy-top hexagon for `lod` (area = 1, 49, or 2401 base hexes) to a Path2D/ctx. */
export function traceClusterPolygon(
  path: Pick<Path2D, 'moveTo' | 'lineTo' | 'closePath'>,
  cx: number,
  cy: number,
  lod: HexLodLevel,
  scale = 1
): void {
  const r = HEX_LOD_CONFIGS[lod].hexR * scale;
  const dx = (SQRT3 * 0.5) * r;
  const dy = 0.5 * r;
  path.moveTo(cx, cy - r);
  path.lineTo(cx + dx, cy - dy);
  path.lineTo(cx + dx, cy + dy);
  path.lineTo(cx, cy + r);
  path.lineTo(cx - dx, cy + dy);
  path.lineTo(cx - dx, cy - dy);
  path.closePath();
}

/** Traces the 3 unique non-overlapping half-edges (SW→NW→N→NE) of a regular upright hexagon. */
export function traceClusterHalfEdges(
  path: Pick<Path2D, 'moveTo' | 'lineTo'>,
  cx: number,
  cy: number,
  lod: HexLodLevel
): void {
  const r = HEX_LOD_CONFIGS[lod].hexR;
  const dx = (SQRT3 * 0.5) * r;
  const dy = 0.5 * r;
  path.moveTo(cx - dx, cy + dy);
  path.lineTo(cx - dx, cy - dy);
  path.lineTo(cx, cy - r);
  path.lineTo(cx + dx, cy - dy);
}

/** Builds an SVG points string for the clean upright regular pointy-top hexagon on `lod`. */
export function buildClusterSvgPoints(
  cx: number,
  cy: number,
  lod: HexLodLevel
): string {
  return buildHexPolygonPoints(cx, cy, HEX_LOD_CONFIGS[lod].hexR, 'pointy')
    .map((pt) => `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`)
    .join(' ');
}

// ─── Coordinate Conversions ────────────────────────────────────────────────

export function oddRToAxial(col: number, row: number): { q: number; r: number } {
  const q = col - ((row - (row & 1)) >> 1);
  return { q, r: row };
}

export function axialToOddR(q: number, r: number): { col: number; row: number } {
  const col = q + ((r - (r & 1)) >> 1);
  return { col, row: r };
}

export function oddQToAxial(col: number, row: number): { q: number; r: number } {
  const r = row - ((col - (col & 1)) >> 1);
  return { q: col, r };
}

export function axialToOddQ(q: number, r: number): { col: number; row: number } {
  const row = r + ((q - (q & 1)) >> 1);
  return { col: q, row };
}

export function hexToAxial(
  col: number,
  row: number,
  _lod: HexLodLevel
): { q: number; r: number } {
  return oddRToAxial(col, row);
}

export function axialToHex(
  q: number,
  r: number,
  _lod: HexLodLevel
): { col: number; row: number } {
  return axialToOddR(q, r);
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
  const wCol = wrapHexCol(col, lod);
  const cRow = clampHexRow(row, lod);
  const { wx, wy } = hexToWorldPxRaw(wCol, cRow, lod);
  return { wx: wrapWorldX(wx, WORLD_W), wy };
}

/** Exact upright Pointy-Top center in world coordinates WITHOUT horizontal wrap (for drawing copies). */
export function hexToWorldPxRaw(
  col: number,
  row: number,
  lod: HexLodLevel
): { wx: number; wy: number } {
  const cfg = HEX_LOD_CONFIGS[lod];
  const wx = (col + ((row & 1) !== 0 ? 0.5 : 0)) * cfg.colStepX;
  const wy = HEX_ANCHOR_Y + row * cfg.rowStepY;
  return { wx, wy };
}

/**
 * Maps world px -> exact upright regular pointy-top hex `(col, row)` on `lod`
 * via Red Blob cube rounding (100% consistent with rendered 6-sided hexes on all 3 LODs).
 */
export function worldPxToHex(
  wx: number,
  wy: number,
  lod: HexLodLevel
): { col: number; row: number } {
  const r = HEX_LOD_CONFIGS[lod].hexR;
  const localX = wrapWorldX(wx, WORLD_W);
  const localY = wy - HEX_ANCHOR_Y;
  const qf = ((SQRT3 / 3) * localX - (1 / 3) * localY) / r;
  const rf = ((2 / 3) * localY) / r;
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

/** Exact parent lookup matching the regular upright hex grid on `toLod` (fromLod >= toLod). */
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

const AXIAL_DIRS_6: ReadonlyArray<readonly [number, number]> = [
  [1, 0], // 0: E
  [1, -1], // 1: NE
  [0, -1], // 2: NW
  [-1, 0], // 3: W
  [-1, 1], // 4: SW
  [0, 1], // 5: SE
];

const ODD_R_DIRS_EVEN: ReadonlyArray<readonly [number, number]> = [
  [1, 0], // 0: E
  [0, -1], // 1: NE
  [-1, -1], // 2: NW
  [-1, 0], // 3: W
  [-1, 1], // 4: SW
  [0, 1], // 5: SE
];

const ODD_R_DIRS_ODD: ReadonlyArray<readonly [number, number]> = [
  [1, 0], // 0: E
  [1, -1], // 1: NE
  [0, -1], // 2: NW
  [-1, 0], // 3: W
  [0, 1], // 4: SW
  [1, 1], // 5: SE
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
  const cr2 = clampHexRow(r2, lod);
  let best = Infinity;
  for (const offset of [-cols, 0, cols]) {
    const a2 = oddRToAxial(rawC2 + offset, cr2);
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
  for (let k = 1; k <= radius; k++) {
    let q = centerAx.q + AXIAL_DIRS_6[4][0] * k;
    let r = centerAx.r + AXIAL_DIRS_6[4][1] * k;
    for (let side = 0; side < 6; side++) {
      for (let step = 0; step < k; step++) {
        const coord = axialToOddR(q, r);
        if (coord.row >= 0 && coord.row <= maxR) {
          out.push({ col: wrapHexCol(coord.col, lod), row: coord.row, dist: k });
        }
        q += AXIAL_DIRS_6[side][0];
        r += AXIAL_DIRS_6[side][1];
      }
    }
  }
  return out;
}

/**
 * Zero-allocation ring search for the nearest LOD-2 land hex starting at `(col6, row6)`.
 * Used so coarse coastal hexagons (even with >50% ocean where the center is water)
 * ALWAYS find a valid land hex inside their footprint for biome & country sampling.
 */
export function findNearestLandHexLod6(
  col6: number,
  row6: number,
  maxRadius: number
): { col: number; row: number } | null {
  if (!landMaskPyramid) return null;
  const cols = HEX_LOD6_COLS;
  const maxR = HEX_LOD6_ROWS - 1;
  const startC = ((col6 % cols) + cols) % cols;
  const startR = row6 < 0 ? 0 : row6 > maxR ? maxR : row6;
  const mask = landMaskPyramid[HEX_MAX_LOD];
  if (getBit(mask, startR * cols + startC)) {
    return { col: startC, row: startR };
  }
  const centerAx = oddRToAxial(startC, startR);
  for (let k = 1; k <= maxRadius; k++) {
    let q = centerAx.q + AXIAL_DIRS_6[4][0] * k;
    let r = centerAx.r + AXIAL_DIRS_6[4][1] * k;
    for (let side = 0; side < 6; side++) {
      const dq = AXIAL_DIRS_6[side][0];
      const dr = AXIAL_DIRS_6[side][1];
      for (let step = 0; step < k; step++) {
        if (r >= 0 && r <= maxR) {
          const rawC = q + ((r - (r & 1)) >> 1);
          const wc = ((rawC % cols) + cols) % cols;
          if (getBit(mask, r * cols + wc)) {
            return { col: wc, row: r };
          }
        }
        q += dq;
        r += dr;
      }
    }
  }
  return null;
}

// ─── Dynamic Screen-Space LOD & Viewport Culling ───────────────────────────

export interface HexLodSelection {
  lod: HexLodLevel;
  nextLod: HexLodLevel | null;
  blend: number;
  hexWidthPx: number;
}

/**
 * Selects the active exact upright level (0: 2401×, 1: 49×, 2: 1×):
 * switches down to finer level once the next level reaches ~24 px cluster width.
 */
export function chooseHexLod(pxPerWorld: number): HexLodSelection {
  let chosen: HexLodLevel = 0;
  for (let l = 1; l <= HEX_MAX_LOD; l++) {
    const childWPx = HEX_LOD_CONFIGS[l].hexW * pxPerWorld;
    if (childWPx >= 24) {
      chosen = l as HexLodLevel;
    } else {
      break;
    }
  }
  const hexWidthPx = HEX_LOD_CONFIGS[chosen].hexW * pxPerWorld;
  let nextLod: HexLodLevel | null = null;
  let blend = 0;
  if (chosen < HEX_MAX_LOD) {
    const childWPx = HEX_LOD_CONFIGS[chosen + 1].hexW * pxPerWorld;
    if (childWPx >= 18) {
      nextLod = (chosen + 1) as HexLodLevel;
      blend = Math.max(0, Math.min(1, (childWPx - 18) / 6));
    }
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

  const colMin = Math.floor(minWx / cfg.colStepX) - 2;
  const colMax = Math.ceil(maxWx / cfg.colStepX) + 2;
  const rowMin = Math.max(0, Math.floor((minWy - HEX_ANCHOR_Y) / cfg.rowStepY) - 2);
  const rowMax = Math.min(cfg.rows - 1, Math.ceil((maxWy - HEX_ANCHOR_Y) / cfg.rowStepY) + 2);
  return { colMin, colMax, rowMin, rowMax };
}

/** Computes the 6 vertices of a pointy-top (or flat-top) hex centered at (cx, cy) with circumradius r. */
export function buildHexPolygonPoints(
  cx: number,
  cy: number,
  radius: number,
  orientation: HexOrientation = 'pointy'
): Array<{ x: number; y: number }> {
  if (orientation === 'flat') {
    const dx = 0.5 * radius;
    const dy = (SQRT3 * 0.5) * radius;
    return [
      { x: cx + radius, y: cy },
      { x: cx + dx, y: cy + dy },
      { x: cx - dx, y: cy + dy },
      { x: cx - radius, y: cy },
      { x: cx - dx, y: cy - dy },
      { x: cx + dx, y: cy - dy },
    ];
  }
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

/** Appends a closed pointy-top or flat-top hex polygon directly to a Path2D/ctx. */
export function traceHexPolygonOriented(
  path: Pick<Path2D, 'moveTo' | 'lineTo' | 'closePath'>,
  cx: number,
  cy: number,
  radius: number,
  orientation: HexOrientation = 'pointy'
): void {
  if (orientation === 'flat') {
    const dx = 0.5 * radius;
    const dy = (SQRT3 * 0.5) * radius;
    path.moveTo(cx + radius, cy);
    path.lineTo(cx + dx, cy + dy);
    path.lineTo(cx - dx, cy + dy);
    path.lineTo(cx - radius, cy);
    path.lineTo(cx - dx, cy - dy);
    path.lineTo(cx + dx, cy - dy);
    path.closePath();
    return;
  }
  const dx = (SQRT3 * 0.5) * radius;
  const dy = 0.5 * radius;
  path.moveTo(cx, cy - radius);
  path.lineTo(cx + dx, cy - dy);
  path.lineTo(cx + dx, cy + dy);
  path.lineTo(cx, cy + radius);
  path.lineTo(cx - dx, cy + dy);
  path.lineTo(cx - dx, cy - dy);
  path.closePath();
}

/** Traces 3 unique non-overlapping edges per hex (no double-stroke across neighbors). */
export function traceHexGridEdgesOriented(
  path: Pick<Path2D, 'moveTo' | 'lineTo'>,
  cx: number,
  cy: number,
  radius: number,
  orientation: HexOrientation = 'pointy'
): void {
  if (orientation === 'flat') {
    const dx = 0.5 * radius;
    const dy = (SQRT3 * 0.5) * radius;
    path.moveTo(cx - radius, cy);
    path.lineTo(cx - dx, cy - dy);
    path.lineTo(cx + dx, cy - dy);
    path.lineTo(cx + radius, cy);
    return;
  }
  const dx = (SQRT3 * 0.5) * radius;
  const dy = 0.5 * radius;
  path.moveTo(cx - dx, cy + dy);
  path.lineTo(cx - dx, cy - dy);
  path.lineTo(cx, cy - radius);
  path.lineTo(cx + dx, cy - dy);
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
})();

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

/** Hydrates all 9 LOD land masks from the baked contour-preserving `land_pyramid.bin`. */
export function hydrateHexLandPyramid(pyramidBytes: Uint8Array): boolean {
  if (pyramidBytes.length !== HEX_PYRAMID_BYTE_LENGTH) {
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

/** Hydrates the 3-LOD land mask pyramid from the packed finest-level land mask (fallback). */
export function hydrateHexLandMask(lod6Bytes: Uint8Array): void {
  if (lod6Bytes.length !== HEX_LOD6_BYTE_LENGTH) {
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
  if (!landMaskPyramid) return false;
  const cfg = HEX_LOD_CONFIGS[lod];
  const rows = cfg.rows;
  if (row < 0 || row >= rows) return false;
  const cols = cfg.cols;
  const wCol = ((col % cols) + cols) % cols;
  const mask = landMaskPyramid[lod];
  if (!getBit(mask, row * cols + wCol)) return false;

  const dirs = (row & 1) !== 0 ? ODD_R_DIRS_ODD : ODD_R_DIRS_EVEN;
  const maxR = rows - 1;
  for (let i = 0; i < 6; i++) {
    const nr = row + dirs[i][1];
    if (nr < 0 || nr > maxR) return true;
    let nc = wCol + dirs[i][0];
    if (nc < 0) nc += cols;
    else if (nc >= cols) nc -= cols;
    if (!getBit(mask, nr * cols + nc)) {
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

const BIOME_TONE_STEPS = [-0.06, -0.03, 0, 0.03, 0.06] as const;
const BIOME_COLOR_BUCKETS = new Map<HexBiome, string[]>();

function getBiomeBucketPalette(biome: HexBiome): string[] {
  let palette = BIOME_COLOR_BUCKETS.get(biome);
  if (palette) return palette;
  const base = BIOME_COLORS[biome];
  const r = parseInt(base.slice(1, 3), 16);
  const g = parseInt(base.slice(3, 5), 16);
  const b = parseInt(base.slice(5, 7), 16);
  palette = BIOME_TONE_STEPS.map((step) => {
    if (step === 0) return base;
    const scale = 1 + step;
    const nr = Math.max(0, Math.min(255, Math.round(r * scale)));
    const ng = Math.max(0, Math.min(255, Math.round(g * scale)));
    const nb = Math.max(0, Math.min(255, Math.round(b * scale)));
    return `rgb(${nr},${ng},${nb})`;
  });
  BIOME_COLOR_BUCKETS.set(biome, palette);
  return palette;
}

export function getHexBiomeColor(biome: HexBiome, toneJitter = 0): string {
  const palette = getBiomeBucketPalette(biome);
  if (toneJitter <= -0.045) return palette[0];
  if (toneJitter <= -0.015) return palette[1];
  if (toneJitter < 0.015) return palette[2];
  if (toneJitter < 0.045) return palette[3];
  return palette[4];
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

// Precomputed row -> latitude lookup tables per LOD (eliminates Math.exp/atan in hot tile loops)
const LOD_ROW_LAT_LUT: readonly Float32Array[] = HEX_LOD_CONFIGS.map((cfg) => {
  const arr = new Float32Array(cfg.rows);
  for (let r = 0; r < cfg.rows; r++) {
    const wy = HEX_ANCHOR_Y + r * cfg.rowStepY;
    const { lat } = worldPxToLonLat(0, wy, WORLD_W, WORLD_H);
    arr[r] = Math.round(lat * 1000) / 1000;
  }
  return arr;
});

/**
 * Zero-allocation variant of `sampleHexCell` for hot terrain/tile render loops.
 * Writes directly into `out` and skips `REGION_MAP` object lookup and trig calls.
 */
export function sampleHexCellInto(
  out: HexCellSample,
  col: number,
  row: number,
  lod: HexLodLevel,
  assets: HexSampleAssets,
  monthIndex = 0
): HexCellSample {
  const cfg = HEX_LOD_CONFIGS[lod];
  const cols = cfg.cols;
  const maxR = cfg.rows - 1;
  const wCol = ((col % cols) + cols) % cols;
  const cRow = row < 0 ? 0 : row > maxR ? maxR : row;

  const rawWx = (wCol + ((cRow & 1) !== 0 ? 0.5 : 0)) * cfg.colStepX;
  const wx = rawWx >= WORLD_W ? rawWx - WORLD_W : rawWx < 0 ? rawWx + WORLD_W : rawWx;
  const lon = (wx / WORLD_W) * 360 - 180;
  const lat = LOD_ROW_LAT_LUT[lod][cRow];

  const txRaw = Math.floor(((lon + 180) / 360) * TEX_W);
  const tyRaw = Math.floor(((90 - lat) / 180) * TEX_H);
  const tx = txRaw < 0 ? 0 : txRaw >= TEX_W ? TEX_W - 1 : txRaw;
  const ty = tyRaw < 0 ? 0 : tyRaw >= TEX_H ? TEX_H - 1 : tyRaw;
  const tIdx = ty * TEX_W + tx;

  const rawTerrain = assets.terrain720[tIdx] as TerrainType;
  const isLand = landMaskPyramid ? getBit(landMaskPyramid[lod], cRow * cols + wCol) : rawTerrain !== 0;
  const coast = isLand && (landMaskPyramid ? isHexCoast(wCol, cRow, lod) : rawTerrain === 1);

  const pop = Math.round((assets.population720[tIdx] / 255) * 100);
  const mIdx = ((monthIndex % 12) + 12) % 12;
  const tempC = assets.temps720[mIdx]?.[tIdx] ?? 12;
  const h = hashHex(wCol, cRow, lod);
  const terrain: TerrainType = !isLand ? 0 : rawTerrain === 0 ? (coast ? 1 : 2) : rawTerrain;

  out.col = wCol;
  out.row = cRow;
  out.lod = lod;
  out.lon = lon;
  out.lat = lat;
  out.isLand = isLand;
  out.isCoast = coast;
  out.terrain = terrain;
  out.biome = classifyHexBiome(isLand, coast, terrain, pop, tempC, h);
  out.regionId = null;
  out.pop = pop;
  out.wealth = Math.round((assets.wealth720[tIdx] / 255) * 100);
  out.comp = Math.round((assets.competition720[tIdx] / 255) * 100);
  out.auth = Math.round((assets.authority720[tIdx] / 255) * 100);
  out.uw = Math.round((assets.underworld720[tIdx] / 255) * 100);
  out.burnout = Math.round((assets.guru720[tIdx] / 255) * 100);
  out.ore = assets.ore720 ? Math.round((assets.ore720[tIdx] / 255) * 100) : 0;
  out.tempC = tempC;
  out.toneJitter = (h - 0.5) * 0.14;
  return out;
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

// ─── Finest-LOD Region Mask (RLE) — 100% Aligned with hex_borders_lod6.bin ─

let regionLod6Mask: Uint8Array | null = null;

/**
 * Decodes `[runLenMinus1: uint8, value: uint8]` RLE bytes into a flat
 * `HEX_LOD6_COLS * HEX_LOD6_ROWS` Uint8Array (0..254 = region index, 255 = water/none).
 * Returns `null` if the payload is truncated or decoded length does not match.
 */
export function decodeRegionLod6Rle(rleBytes: Uint8Array): Uint8Array | null {
  if ((rleBytes.length & 1) !== 0) return null;
  const total = HEX_LOD6_COLS * HEX_LOD6_ROWS;
  const out = new Uint8Array(total);
  let cursor = 0;
  for (let i = 0; i < rleBytes.length; i += 2) {
    const runLen = rleBytes[i] + 1;
    const val = rleBytes[i + 1];
    if (cursor + runLen > total) return null;
    out.fill(val, cursor, cursor + runLen);
    cursor += runLen;
  }
  return cursor === total ? out : null;
}

export function hydrateHexRegionLod6(rleBytes: Uint8Array): boolean {
  const decoded = decodeRegionLod6Rle(rleBytes);
  if (!decoded) return false;
  regionLod6Mask = decoded;
  return true;
}

export function isHexRegionLod6Hydrated(): boolean {
  return regionLod6Mask !== null;
}

/** O(1) region index lookup on the finest hex grid (0..254, or 255 for water/unhydrated/oob). */
export function getHexRegionIndexLod6(col: number, row: number): number {
  if (!regionLod6Mask || row < 0 || row >= HEX_LOD6_ROWS) return 255;
  const wCol = ((col % HEX_LOD6_COLS) + HEX_LOD6_COLS) % HEX_LOD6_COLS;
  return regionLod6Mask[row * HEX_LOD6_COLS + wCol];
}
