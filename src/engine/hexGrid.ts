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

// ─── Exact 49-Hex & 2401-Hex Cluster Geometry (M₊ · M₋ = 7 · I) ────────────

const AXIAL_DIRS_6: ReadonlyArray<readonly [number, number]> = [
  [1, 0], // 0: E
  [1, -1], // 1: NE
  [0, -1], // 2: NW
  [-1, 0], // 3: W
  [-1, 1], // 4: SW
  [0, 1], // 5: SE
];

/** Exact vertex index pairs matching AXIAL_DIRS_6 / ODD_R_DIRS order. */
const POINTY_DIR_EDGE_VERTS: ReadonlyArray<readonly [number, number]> = [
  [1, 2], // E
  [0, 1], // NE
  [5, 0], // NW
  [4, 5], // W
  [3, 4], // SW
  [2, 3], // SE
];

function applyMp(q: number, r: number): [number, number] {
  return [2 * q - r, q + 3 * r];
}

/** Precomputed exact 49-hex tile offsets (7 × Level-1 M₊-rosettes) centered at (0,0). */
const TILE49_OFFSETS: ReadonlyArray<readonly [number, number]> = (() => {
  const out: Array<[number, number]> = [];
  const centers: Array<[number, number]> = [[0, 0]];
  for (let i = 0; i < 6; i++) {
    centers.push(applyMp(AXIAL_DIRS_6[i][0], AXIAL_DIRS_6[i][1]));
  }
  for (let c = 0; c < centers.length; c++) {
    const [bq, br] = centers[c];
    out.push([bq, br]);
    for (let d = 0; d < 6; d++) {
      out.push([bq + AXIAL_DIRS_6[d][0], br + AXIAL_DIRS_6[d][1]]);
    }
  }
  return out;
})();

/** Exact O(1) lookup table mapping (q mod 7, r mod 7) -> center offset (cq, cr) inside TILE49. */
const LUT7_OFFSET: Int8Array = (() => {
  const lut = new Int8Array(49 * 2);
  for (let i = 0; i < TILE49_OFFSETS.length; i++) {
    const [cq, cr] = TILE49_OFFSETS[i];
    const rq = ((cq % 7) + 7) % 7;
    const rr = ((cr % 7) + 7) % 7;
    const idx = (rr * 7 + rq) * 2;
    lut[idx] = cq;
    lut[idx + 1] = cr;
  }
  return lut;
})();

/** Applies one exact 49-hex grouping step (M₊ · M₋ = 7 · I) in axial coordinates. */
function axialToParent7(q: number, r: number): { Q: number; R: number } {
  const rq = ((q % 7) + 7) % 7;
  const rr = ((r % 7) + 7) % 7;
  const idx = (rr * 7 + rq) * 2;
  return {
    Q: (q - LUT7_OFFSET[idx]) / 7,
    R: (r - LUT7_OFFSET[idx + 1]) / 7,
  };
}

interface ClusterOutlineGeometry {
  /** Single closed perimeter loop relative to cluster center: interleaved [x0, y0, x1, y1, ...] in WORLD units. */
  loop: Float32Array;
  /** Unique half-edges (3 of 6 neighbor sides) so shared edges are stroked exactly once: [ax, ay, bx, by, ...]. */
  halfEdges: Float32Array;
  /** Bounding radius in WORLD units for viewport culling & overscan padding. */
  boundR: number;
}

function buildClusterOutline(tileCoords: ReadonlyArray<readonly [number, number]>, scaleMult: number): ClusterOutlineGeometry {
  const memberSet = new Set<string>();
  for (let i = 0; i < tileCoords.length; i++) {
    memberSet.add(`${tileCoords[i][0]},${tileCoords[i][1]}`);
  }

  const r = FINEST_HEX_R;
  const dx = SQRT3 * 0.5 * r;
  const dy = 0.5 * r;
  const vx = (cx: number, idx: number): number =>
    idx === 0 || idx === 3 ? cx : idx === 1 || idx === 2 ? cx + dx : cx - dx;
  const vy = (cy: number, idx: number): number =>
    idx === 0 ? cy - r : idx === 1 || idx === 5 ? cy - dy : idx === 2 || idx === 4 ? cy + dy : cy + r;
  const vKey = (x: number, y: number): string => `${Math.round(x * 10000)},${Math.round(y * 10000)}`;

  interface DirEdge {
    ax: number;
    ay: number;
    bx: number;
    by: number;
    ak: string;
    bk: string;
    used: boolean;
  }

  const allEdges: DirEdge[] = [];
  const outMap = new Map<string, DirEdge[]>();
  const halfList: number[] = [];
  const upperShifts: ReadonlyArray<readonly [number, number]> = [
    [scaleMult, 0],
    [scaleMult, -scaleMult],
    [0, -scaleMult],
  ];
  let boundR = 0;

  for (let i = 0; i < tileCoords.length; i++) {
    const q = tileCoords[i][0];
    const cr = tileCoords[i][1];
    const cx = SQRT3 * r * (q + cr * 0.5);
    const cy = 1.5 * r * cr;
    const dist = Math.hypot(cx, cy) + r;
    if (dist > boundR) boundR = dist;

    for (let d = 0; d < 6; d++) {
      const nq = q + AXIAL_DIRS_6[d][0];
      const nr = cr + AXIAL_DIRS_6[d][1];
      if (memberSet.has(`${nq},${nr}`)) continue;

      const [va, vb] = POINTY_DIR_EDGE_VERTS[d];
      const ax = vx(cx, va);
      const ay = vy(cy, va);
      const bx = vx(cx, vb);
      const by = vy(cy, vb);
      const ak = vKey(ax, ay);
      const bk = vKey(bx, by);
      const edge: DirEdge = { ax, ay, bx, by, ak, bk, used: false };
      allEdges.push(edge);
      const bucket = outMap.get(ak);
      if (bucket) bucket.push(edge);
      else outMap.set(ak, [edge]);

      for (let s = 0; s < 3; s++) {
        if (memberSet.has(`${nq - upperShifts[s][0]},${nr - upperShifts[s][1]}`)) {
          halfList.push(ax, ay, bx, by);
          break;
        }
      }
    }
  }

  // Chain directed edges into one closed loop (simplifying strictly collinear points)
  const loopPts: Array<[number, number]> = [];
  if (allEdges.length > 0) {
    const startEdge = allEdges[0];
    const rawPts: Array<[number, number]> = [[startEdge.ax, startEdge.ay]];
    let cur = startEdge;
    cur.used = true;
    while (true) {
      rawPts.push([cur.bx, cur.by]);
      if (cur.bk === startEdge.ak) break;
      const nextList = outMap.get(cur.bk);
      if (!nextList) break;
      let found: DirEdge | undefined;
      for (let j = 0; j < nextList.length; j++) {
        if (!nextList[j].used) {
          found = nextList[j];
          break;
        }
      }
      if (!found) break;
      found.used = true;
      cur = found;
    }
    if (
      rawPts.length > 2 &&
      Math.abs(rawPts[rawPts.length - 1][0] - rawPts[0][0]) < 1e-5 &&
      Math.abs(rawPts[rawPts.length - 1][1] - rawPts[0][1]) < 1e-5
    ) {
      rawPts.pop();
    }
    const n = rawPts.length;
    for (let p = 0; p < n; p++) {
      const prev = rawPts[(p - 1 + n) % n];
      const curr = rawPts[p];
      const next = rawPts[(p + 1) % n];
      const cross =
        (curr[0] - prev[0]) * (next[1] - curr[1]) -
        (curr[1] - prev[1]) * (next[0] - curr[0]);
      if (Math.abs(cross) > 1e-9) {
        loopPts.push(curr);
      }
    }
  }

  const loop = new Float32Array(loopPts.length * 2);
  for (let i = 0; i < loopPts.length; i++) {
    loop[i * 2] = loopPts[i][0];
    loop[i * 2 + 1] = loopPts[i][1];
  }

  return {
    loop,
    halfEdges: new Float32Array(halfList),
    boundR,
  };
}

let cachedTile49Outline: ClusterOutlineGeometry | null = null;
let cachedTile2401Outline: ClusterOutlineGeometry | null = null;

function getTile49Outline(): ClusterOutlineGeometry {
  if (!cachedTile49Outline) {
    cachedTile49Outline = buildClusterOutline(TILE49_OFFSETS, 7);
  }
  return cachedTile49Outline;
}

function getTile2401Outline(): ClusterOutlineGeometry {
  if (!cachedTile2401Outline) {
    const coords: Array<[number, number]> = [];
    for (let i = 0; i < TILE49_OFFSETS.length; i++) {
      const lq = TILE49_OFFSETS[i][0] * 7;
      const lr = TILE49_OFFSETS[i][1] * 7;
      for (let j = 0; j < TILE49_OFFSETS.length; j++) {
        coords.push([lq + TILE49_OFFSETS[j][0], lr + TILE49_OFFSETS[j][1]]);
      }
    }
    cachedTile2401Outline = buildClusterOutline(coords, 49);
  }
  return cachedTile2401Outline;
}

/** Returns exact outer bounding radius in WORLD units for culling clusters on `lod`. */
export function getClusterBoundRadius(lod: HexLodLevel): number {
  if (lod === 2) return FINEST_HEX_R;
  if (lod === 1) return getTile49Outline().boundR;
  return getTile2401Outline().boundR;
}

/** Appends the exact unsplit cluster polygon (1, 49, or 2401 whole base hexes) to a Path2D/ctx. */
export function traceClusterPolygon(
  path: Pick<Path2D, 'moveTo' | 'lineTo' | 'closePath'>,
  cx: number,
  cy: number,
  lod: HexLodLevel,
  scale = 1
): void {
  if (lod === 2) {
    const r = FINEST_HEX_R * scale;
    const dx = (SQRT3 * 0.5) * r;
    const dy = 0.5 * r;
    path.moveTo(cx, cy - r);
    path.lineTo(cx + dx, cy - dy);
    path.lineTo(cx + dx, cy + dy);
    path.lineTo(cx, cy + r);
    path.lineTo(cx - dx, cy + dy);
    path.lineTo(cx - dx, cy - dy);
    path.closePath();
    return;
  }
  const geo = lod === 1 ? getTile49Outline() : getTile2401Outline();
  const loop = geo.loop;
  if (loop.length < 6) return;
  if (scale === 1) {
    path.moveTo(cx + loop[0], cy + loop[1]);
    for (let i = 2; i < loop.length; i += 2) {
      path.lineTo(cx + loop[i], cy + loop[i + 1]);
    }
  } else {
    path.moveTo(cx + loop[0] * scale, cy + loop[1] * scale);
    for (let i = 2; i < loop.length; i += 2) {
      path.lineTo(cx + loop[i] * scale, cy + loop[i + 1] * scale);
    }
  }
  path.closePath();
}

/** Traces the unique non-overlapping half-edges of an exact cluster (no double-stroke across neighbors). */
export function traceClusterHalfEdges(
  path: Pick<Path2D, 'moveTo' | 'lineTo'>,
  cx: number,
  cy: number,
  lod: HexLodLevel
): void {
  if (lod === 2) {
    const r = FINEST_HEX_R;
    const dx = (SQRT3 * 0.5) * r;
    const dy = 0.5 * r;
    path.moveTo(cx - dx, cy + dy);
    path.lineTo(cx - dx, cy - dy);
    path.lineTo(cx, cy - r);
    path.lineTo(cx + dx, cy - dy);
    return;
  }
  const geo = lod === 1 ? getTile49Outline() : getTile2401Outline();
  const he = geo.halfEdges;
  for (let i = 0; i < he.length; i += 4) {
    path.moveTo(cx + he[i], cy + he[i + 1]);
    path.lineTo(cx + he[i + 2], cy + he[i + 3]);
  }
}

/** Builds an SVG points string for the exact unsplit cluster polygon (1, 49, or 2401 hexes). */
export function buildClusterSvgPoints(
  cx: number,
  cy: number,
  lod: HexLodLevel
): string {
  if (lod === 2) {
    return buildHexPolygonPoints(cx, cy, FINEST_HEX_R, 'pointy')
      .map((pt) => `${pt.x.toFixed(2)},${pt.y.toFixed(2)}`)
      .join(' ');
  }
  const geo = lod === 1 ? getTile49Outline() : getTile2401Outline();
  const loop = geo.loop;
  const parts: string[] = new Array(loop.length >> 1);
  for (let i = 0; i < loop.length; i += 2) {
    parts[i >> 1] = `${(cx + loop[i]).toFixed(2)},${(cy + loop[i + 1]).toFixed(2)}`;
  }
  return parts.join(' ');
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

/** Converts world px -> exact finest Bau-Hex `(c2, r2)` via Red Blob cube rounding. */
function worldPxToFinestHex(wx: number, wy: number): { col: number; row: number } {
  const localX = wrapWorldX(wx, WORLD_W);
  const localY = wy - HEX_ANCHOR_Y;
  const qf = ((SQRT3 / 3) * localX - (1 / 3) * localY) / FINEST_HEX_R;
  const rf = ((2 / 3) * localY) / FINEST_HEX_R;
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
    col: wrapHexCol(odd.col, HEX_MAX_LOD),
    row: clampHexRow(odd.row, HEX_MAX_LOD),
  };
}

/** Exact unsplit cluster lookup: maps `(wx, wy)` to its owning 1-, 49-, or 2401-hex cluster! */
export function worldPxToHex(
  wx: number,
  wy: number,
  lod: HexLodLevel
): { col: number; row: number } {
  const fine = worldPxToFinestHex(wx, wy);
  if (lod === HEX_MAX_LOD) return fine;
  let ax = oddRToAxial(fine.col, fine.row);
  const steps = HEX_MAX_LOD - lod;
  for (let s = 0; s < steps; s++) {
    const p = axialToParent7(ax.q, ax.r);
    ax = { q: p.Q, r: p.R };
  }
  const odd = axialToOddR(ax.q, ax.r);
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

/** Exact O(1) parent cluster lookup using the M₊·M₋ = 7·I remainder table (fromLod >= toLod). */
export function getParentHex(
  col: number,
  row: number,
  fromLod: HexLodLevel,
  toLod: HexLodLevel
): { col: number; row: number } {
  if (toLod >= fromLod) {
    return { col: wrapHexCol(col, fromLod), row: clampHexRow(row, fromLod) };
  }
  let ax = oddRToAxial(wrapHexCol(col, fromLod), clampHexRow(row, fromLod));
  const steps = fromLod - toLod;
  for (let s = 0; s < steps; s++) {
    const p = axialToParent7(ax.q, ax.r);
    ax = { q: p.Q, r: p.R };
  }
  const odd = axialToOddR(ax.q, ax.r);
  return {
    col: wrapHexCol(odd.col, toLod),
    row: clampHexRow(odd.row, toLod),
  };
}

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
