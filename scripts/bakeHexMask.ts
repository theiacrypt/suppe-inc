/**
 * Build-time scanline rasterizer for Suppe Inc. v5.0 LOD-6 1-bit land mask.
 * Reads Natural Earth 1:50m (`public/map/land-50m.json`) and emits
 * `public/map/land_lod6.bin` (2560 × 1280 bits = 409,600 bytes).
 *
 * Run with: npx tsx scripts/bakeHexMask.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, FeatureCollection, Geometry, Position } from 'geojson';
import {
  HEX_ANCHOR_Y,
  HEX_LOD6_BYTE_LENGTH,
  HEX_LOD6_COLS,
  HEX_LOD6_ROWS,
  HEX_LOD_CONFIGS,
  HEX_MAX_LOD,
  HEX_PYRAMID_BYTE_LENGTH,
  HEX_PYRAMID_OFFSETS,
  decodeRegionLod6Rle,
  hexNeighbors,
  hexSpiral,
  hexToLonLat,
  hexToWorldPx,
  hydrateHexLandPyramid,
  isHexLand,
  lonLatToHex,
  worldPxToHex,
} from '../src/engine/hexGrid';
import { padIsoCode } from '../src/data/regionIsoMap';
import type { HexLodLevel } from '../src/types/game';
import {
  TEX_H,
  TEX_SIZE,
  TEX_W,
  WORLD_H,
  WORLD_W,
  latToMercatorY,
} from '../src/engine/mapProjection';

interface EdgeSeg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function collectRingsFromGeometry(geom: Geometry | null, out: Position[][][]): void {
  if (!geom) return;
  if (geom.type === 'Polygon') {
    out.push(geom.coordinates);
  } else if (geom.type === 'MultiPolygon') {
    for (const poly of geom.coordinates) {
      out.push(poly);
    }
  } else if (geom.type === 'GeometryCollection') {
    for (const g of geom.geometries) {
      collectRingsFromGeometry(g, out);
    }
  }
}

interface RingEdges {
  edges: EdgeSeg[];
  minY: number;
  maxY: number;
}

/**
 * Converts a single closed GeoJSON ring into unwrapped world-space edges (Web Mercator Y).
 * Unwrapping prevents dropping antimeridian-crossing segments (which caused
 * odd-parity horizontal scanline inversions around ~68–71° N!).
 */
function buildUnwrappedRingEdges(ring: Position[]): RingEdges {
  const n = ring.length;
  const edges: EdgeSeg[] = [];
  if (n < 3) return { edges, minY: WORLD_H, maxY: 0 };

  const uLon = new Float64Array(n);
  uLon[0] = ring[0][0];
  let minY = latToMercatorY(ring[0][1]);
  let maxY = minY;

  for (let i = 1; i < n; i++) {
    let dl = ring[i][0] - ring[i - 1][0];
    while (dl > 180) dl -= 360;
    while (dl < -180) dl += 360;
    uLon[i] = uLon[i - 1] + dl;

    const y = latToMercatorY(ring[i][1]);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  for (let i = 0; i < n - 1; i++) {
    const x1 = ((uLon[i] + 180) / 360) * WORLD_W;
    const y1 = latToMercatorY(ring[i][1]);
    const x2 = ((uLon[i + 1] + 180) / 360) * WORLD_W;
    const y2 = latToMercatorY(ring[i + 1][1]);
    if (y1 === y2) continue;
    edges.push(y1 < y2 ? { x1, y1, x2, y2 } : { x1: x2, y1: y2, x2: x1, y2: y1 });
  }

  // If the ring wrapped a full multiple of 360° (e.g. polar cap), keep closing edge skipped cleanly
  const totalWrap = Math.round((uLon[n - 1] - uLon[0]) / 360);
  if (totalWrap === 0 && n > 2) {
    const y1 = latToMercatorY(ring[n - 1][1]);
    const y2 = latToMercatorY(ring[0][1]);
    if (y1 !== y2) {
      const x1 = ((uLon[n - 1] + 180) / 360) * WORLD_W;
      const x2 = ((uLon[0] + 180) / 360) * WORLD_W;
      edges.push(y1 < y2 ? { x1, y1, x2, y2 } : { x1: x2, y1: y2, x2: x1, y2: y1 });
    }
  }

  return { edges, minY, maxY };
}

function rasterizeSingleRingScanline(
  ringEdges: RingEdges,
  mask: Uint8Array,
  mode: 'set' | 'clear'
): void {
  const { edges, minY, maxY } = ringEdges;
  if (edges.length === 0) return;
  const cfg = HEX_LOD_CONFIGS[HEX_MAX_LOD];
  const cols = HEX_LOD6_COLS;
  const rows = HEX_LOD6_ROWS;

  const rowMin = Math.max(0, Math.floor((minY - HEX_ANCHOR_Y) / cfg.rowH) - 1);
  const rowMax = Math.min(rows - 1, Math.ceil((maxY - HEX_ANCHOR_Y) / cfg.rowH) + 1);
  const xHits: number[] = [];

  for (let row = rowMin; row <= rowMax; row++) {
    const wy = HEX_ANCHOR_Y + row * cfg.rowH;
    xHits.length = 0;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (wy >= e.y1 && wy < e.y2) {
        const t = (wy - e.y1) / (e.y2 - e.y1);
        xHits.push(e.x1 + t * (e.x2 - e.x1));
      }
    }
    // Skip malformed odd-parity rings instead of inverting an entire latitude band
    if (xHits.length < 2 || (xHits.length & 1) !== 0) continue;
    xHits.sort((a, b) => a - b);

    const oddOffset = (row & 1) !== 0 ? 0.5 : 0;
    const rowOffset = row * cols;
    for (let i = 0; i + 1 < xHits.length; i += 2) {
      const xa = xHits[i];
      const xb = xHits[i + 1];
      const cStart = Math.ceil(xa / cfg.hexW - oddOffset);
      const cEnd = Math.floor(xb / cfg.hexW - oddOffset);
      for (let rawCol = cStart; rawCol <= cEnd; rawCol++) {
        const wCol = ((rawCol % cols) + cols) % cols;
        const bitIdx = rowOffset + wCol;
        if (mode === 'set') {
          mask[bitIdx >> 3] |= 1 << (bitIdx & 7);
        } else {
          mask[bitIdx >> 3] &= ~(1 << (bitIdx & 7));
        }
      }
    }
  }
}

function getMaskBit(mask: Uint8Array, idx: number): boolean {
  return (mask[idx >> 3] & (1 << (idx & 7))) !== 0;
}

function setMaskBit(mask: Uint8Array, idx: number): void {
  mask[idx >> 3] |= 1 << (idx & 7);
}

/**
 * Builds a contour- and island-preserving coarse land mask directly from LOD 6.
 * - Pass 1: A coarse hex is land if >= 30% of its LOD-6 children are land (sharp coastlines, no OR bloat).
 * - Pass 2: Any coarse hex with >= 1 land child whose 6 neighbors are ALL water becomes land
 *           (preserves isolated small islands and archipelagos on coarse LODs).
 */
function buildCoarseMaskFromLod6(
  lod6Mask: Uint8Array,
  lod: HexLodLevel,
  minLandRatio = 0.3
): { mask: Uint8Array; landCount: number; islandPreservedCount: number } {
  const cfg = HEX_LOD_CONFIGS[lod];
  const byteLen = (cfg.cols * cfg.rows + 7) >> 3;
  const mask = new Uint8Array(byteLen);
  const totalCounts = new Uint32Array(cfg.cols * cfg.rows);
  const childCounts = new Uint32Array(cfg.cols * cfg.rows);
  const primary = new Uint8Array(cfg.cols * cfg.rows);

  for (let r = 0; r < HEX_LOD6_ROWS; r++) {
    const rowOff = r * HEX_LOD6_COLS;
    for (let c = 0; c < HEX_LOD6_COLS; c++) {
      const { wx, wy } = hexToWorldPx(c, r, HEX_MAX_LOD);
      const { col: pc, row: pr } = worldPxToHex(wx, wy, lod);
      const pIdx = pr * cfg.cols + pc;
      totalCounts[pIdx]++;
      if (getMaskBit(lod6Mask, rowOff + c)) {
        childCounts[pIdx]++;
      }
    }
  }

  for (let idx = 0; idx < cfg.cols * cfg.rows; idx++) {
    if (totalCounts[idx] > 0 && childCounts[idx] / totalCounts[idx] >= minLandRatio) {
      primary[idx] = 1;
      setMaskBit(mask, idx);
    }
  }

  let landCount = 0;
  let islandPreservedCount = 0;
  for (let pr = 0; pr < cfg.rows; pr++) {
    for (let pc = 0; pc < cfg.cols; pc++) {
      const idx = pr * cfg.cols + pc;
      if (primary[idx] === 1) {
        landCount++;
        continue;
      }
      if (childCounts[idx] === 0) continue;
      // Check whether any direct neighbor already qualifies as primary land
      const neighbors = hexNeighbors(pc, pr, lod);
      let touchesLand = false;
      for (let i = 0; i < neighbors.length; i++) {
        const nb = neighbors[i];
        if (primary[nb.row * cfg.cols + nb.col] === 1) {
          touchesLand = true;
          break;
        }
      }
      if (!touchesLand) {
        setMaskBit(mask, idx);
        landCount++;
        islandPreservedCount++;
      }
    }
  }

  return { mask, landCount, islandPreservedCount };
}

function main() {
  const startMs = Date.now();
  const topoPath = path.resolve(process.cwd(), 'public/map/land-50m.json');
  const outLod6Path = path.resolve(process.cwd(), 'public/map/land_lod6.bin');
  const outPyramidPath = path.resolve(process.cwd(), 'public/map/land_pyramid.bin');

  const topo = JSON.parse(fs.readFileSync(topoPath, 'utf8')) as Topology<{
    land: GeometryCollection;
  }>;
  const fc = feature(topo, topo.objects.land) as unknown as
    | FeatureCollection
    | Feature;

  const polygons: Position[][][] = [];
  if (fc.type === 'FeatureCollection') {
    for (const f of fc.features) {
      collectRingsFromGeometry(f.geometry, polygons);
    }
  } else {
    collectRingsFromGeometry(fc.geometry, polygons);
  }

  console.log(`Rasterizing ${polygons.length} Natural Earth 1:50m land polygons onto ${HEX_LOD6_COLS}×${HEX_LOD6_ROWS}...`);

  const mask = new Uint8Array(HEX_LOD6_BYTE_LENGTH);
  for (const poly of polygons) {
    if (poly[0]) {
      rasterizeSingleRingScanline(buildUnwrappedRingEdges(poly[0]), mask, 'set');
    }
  }
  for (const poly of polygons) {
    for (let h = 1; h < poly.length; h++) {
      rasterizeSingleRingScanline(buildUnwrappedRingEdges(poly[h]), mask, 'clear');
    }
  }

  fs.writeFileSync(outLod6Path, mask);

  // Build packed gap-free OR land pyramid (LOD 6 -> LOD 0) so clipped 1:50m coastlines never show gaps
  const pyramid = new Uint8Array(HEX_PYRAMID_BYTE_LENGTH);
  pyramid.set(mask, HEX_PYRAMID_OFFSETS[HEX_MAX_LOD]);

  for (let l = HEX_MAX_LOD - 1; l >= 0; l--) {
    const lod = l as HexLodLevel;
    const cfg = HEX_LOD_CONFIGS[lod];
    const { mask: coarseMask, landCount, islandPreservedCount } = buildCoarseMaskFromLod6(mask, lod, 1e-9);
    pyramid.set(coarseMask, HEX_PYRAMID_OFFSETS[lod]);
    const pct = ((landCount / (cfg.cols * cfg.rows)) * 100).toFixed(1);
    console.log(
      `  LOD ${lod} (${cfg.cols}×${cfg.rows}): ${landCount} land hexes (${pct}%, +${islandPreservedCount} islands preserved)`
    );
  }

  fs.writeFileSync(outPyramidPath, pyramid);
  hydrateHexLandPyramid(pyramid);

  // Count LOD-6 land bits & verify key landmarks across LOD 6, LOD 3, and LOD 0
  let landCount = 0;
  for (let i = 0; i < mask.length; i++) {
    let b = mask[i];
    while (b !== 0) {
      landCount += b & 1;
      b >>>= 1;
    }
  }

  const checks: Array<{ name: string; lon: number; lat: number; expectLand: boolean }> = [
    { name: 'Berlin', lon: 13.405, lat: 52.52, expectLand: true },
    { name: 'Munich', lon: 11.582, lat: 48.135, expectLand: true },
    { name: 'Paris', lon: 2.352, lat: 48.856, expectLand: true },
    { name: 'London', lon: -0.127, lat: 51.507, expectLand: true },
    { name: 'Tokyo', lon: 139.691, lat: 35.689, expectLand: true },
    { name: 'New York', lon: -73.88, lat: 40.75, expectLand: true },
    { name: 'Sydney', lon: 151.209, lat: -33.868, expectLand: true },
    { name: 'Mid-Atlantic', lon: -35, lat: 30, expectLand: false },
    { name: 'Mid-Pacific', lon: -145, lat: 5, expectLand: false },
    { name: 'Indian Ocean', lon: 75, lat: -25, expectLand: false },
    { name: 'Nordic Sea (0,70)', lon: 0, lat: 70, expectLand: false },
    { name: 'Norwegian Sea (-10,70)', lon: -10, lat: 70, expectLand: false },
    { name: 'North Sea (3,56)', lon: 3, lat: 56, expectLand: false },
  ];

  let ok = true;
  for (const lod of [HEX_MAX_LOD, 1, 0] as const) {
    console.log(`Landmark checks @ LOD ${lod}:`);
    for (const c of checks) {
      const h = lonLatToHex(c.lon, c.lat, lod);
      const got = isHexLand(h.col, h.row, lod);
      const pass = got === c.expectLand;
      // Only fail hard on finest build LOD (coarse hexes near coastal cities may straddle water)
      if (!pass && lod === HEX_MAX_LOD) ok = false;
      console.log(`  [${pass ? 'OK' : lod === HEX_MAX_LOD ? 'FAIL' : 'WARN'}] ${c.name} (${c.lon},${c.lat}) -> hex(${h.col},${h.row}) land=${got}`);
    }
  }

function rasterizeCountryMask720(topoPath: string, outPath: string): Uint8Array {
  const topo = JSON.parse(fs.readFileSync(topoPath, 'utf8')) as Topology<{
    countries: GeometryCollection;
  }>;
  const fc = feature(topo, topo.objects.countries) as unknown as FeatureCollection;
  const mask = new Uint8Array(TEX_SIZE);

  for (let i = 0; i < fc.features.length; i++) {
    const countryId = i + 1;
    if (countryId > 255) break;
    const f = fc.features[i];
    const polys: Position[][][] = [];
    collectRingsFromGeometry(f.geometry, polys);

    const outerEdges: EdgeSeg[] = [];
    const holeEdges: EdgeSeg[] = [];
    for (const poly of polys) {
      if (poly[0]) {
        for (let j = 0; j < poly[0].length - 1; j++) {
          const [lon1, lat1] = poly[0][j];
          const [lon2, lat2] = poly[0][j + 1];
          if (Math.abs(lon2 - lon1) > 180) continue;
          const x1 = ((lon1 + 180) / 360) * TEX_W;
          const y1 = ((90 - lat1) / 180) * TEX_H;
          const x2 = ((lon2 + 180) / 360) * TEX_W;
          const y2 = ((90 - lat2) / 180) * TEX_H;
          if (y1 === y2) continue;
          outerEdges.push(y1 < y2 ? { x1, y1, x2, y2 } : { x1: x2, y1: y2, x2: x1, y2: y1 });
        }
      }
      for (let h = 1; h < poly.length; h++) {
        const ring = poly[h];
        for (let j = 0; j < ring.length - 1; j++) {
          const [lon1, lat1] = ring[j];
          const [lon2, lat2] = ring[j + 1];
          if (Math.abs(lon2 - lon1) > 180) continue;
          const x1 = ((lon1 + 180) / 360) * TEX_W;
          const y1 = ((90 - lat1) / 180) * TEX_H;
          const x2 = ((lon2 + 180) / 360) * TEX_W;
          const y2 = ((90 - lat2) / 180) * TEX_H;
          if (y1 === y2) continue;
          holeEdges.push(y1 < y2 ? { x1, y1, x2, y2 } : { x1: x2, y1: y2, x2: x1, y2: y1 });
        }
      }
    }

    const fillCountry = (edges: EdgeSeg[], val: number) => {
      for (let ty = 0; ty < TEX_H; ty++) {
        const sy = ty + 0.5;
        const xHits: number[] = [];
        for (let eIdx = 0; eIdx < edges.length; eIdx++) {
          const e = edges[eIdx];
          if (sy >= e.y1 && sy < e.y2) {
            const t = (sy - e.y1) / (e.y2 - e.y1);
            xHits.push(e.x1 + t * (e.x2 - e.x1));
          }
        }
        if (xHits.length < 2) continue;
        xHits.sort((a, b) => a - b);
        const rowOff = ty * TEX_W;
        for (let p = 0; p + 1 < xHits.length; p += 2) {
          const xStart = Math.max(0, Math.ceil(xHits[p] - 0.5));
          const xEnd = Math.min(TEX_W - 1, Math.floor(xHits[p + 1] - 0.5));
          for (let tx = xStart; tx <= xEnd; tx++) {
            mask[rowOff + tx] = val;
          }
        }
      }
    };

    fillCountry(outerEdges, countryId);
    if (holeEdges.length > 0) {
      fillCountry(holeEdges, 0);
    }
  }

  fs.writeFileSync(outPath, mask);
  return mask;
}

  const pct = ((landCount / (HEX_LOD6_COLS * HEX_LOD6_ROWS)) * 100).toFixed(1);
  console.log(
    `Wrote ${outLod6Path} (${mask.byteLength} B, ${landCount} land hexes = ${pct}%) and ${outPyramidPath} (${pyramid.byteLength} B) in ${Date.now() - startMs} ms.`
  );

  // Bake 720×360 country ID mask from Natural Earth countries-50m.json (241 countries -> IDs 1..241)
  const countriesTopoPath = path.resolve(process.cwd(), 'public/map/countries-50m.json');
  const outCountryPath = path.resolve(process.cwd(), 'public/map/country_mask.bin');
  const countryMask = rasterizeCountryMask720(countriesTopoPath, outCountryPath);
  const sampleCountry = (lon: number, lat: number) => {
    const tx = Math.max(0, Math.min(TEX_W - 1, Math.floor(((lon + 180) / 360) * TEX_W)));
    const ty = Math.max(0, Math.min(TEX_H - 1, Math.floor(((90 - lat) / 180) * TEX_H)));
    return countryMask[ty * TEX_W + tx];
  };
  const deId = sampleCountry(13.405, 52.52);
  const frId = sampleCountry(2.352, 48.856);
  const ukId = sampleCountry(-0.127, 51.507);
  const chId = sampleCountry(7.447, 46.948);
  const plId = sampleCountry(21.012, 52.23);
function bakeHexCoastLod6Binary(outPath: string): {
  loops: number;
  points: number;
  bytes: number;
} {
  const cfg = HEX_LOD_CONFIGS[HEX_MAX_LOD];
  const cols = HEX_LOD6_COLS;
  const rows = HEX_LOD6_ROWS;
  const hexR = cfg.hexR;
  const dx = Math.sqrt(3) * 0.5 * hexR;
  const dy = 0.5 * hexR;

  // Clockwise vertex order matching hexToWorldPxRaw & buildHexPolygonPoints
  const DIRS_EVEN: ReadonlyArray<readonly [number, number]> = [
    [1, 0],   // E: v1 -> v2
    [0, -1],  // NE: v0 -> v1
    [-1, -1], // NW: v5 -> v0
    [-1, 0],  // W: v4 -> v5
    [-1, 1],  // SW: v3 -> v4
    [0, 1],   // SE: v2 -> v3
  ];
  const DIRS_ODD: ReadonlyArray<readonly [number, number]> = [
    [1, 0],   // E: v1 -> v2
    [1, -1],  // NE: v0 -> v1
    [0, -1],  // NW: v5 -> v0
    [-1, 0],  // W: v4 -> v5
    [0, 1],   // SW: v3 -> v4
    [1, 1],   // SE: v2 -> v3
  ];
  const EDGE_VERTS: ReadonlyArray<readonly [number, number]> = [
    [1, 2],
    [0, 1],
    [5, 0],
    [4, 5],
    [3, 4],
    [2, 3],
  ];

  // Key vertices in integer sub-millipixel units to avoid floating-point drift during chaining
  const vKey = (x: number, y: number): string =>
    `${Math.round(x * 1000)},${Math.round(y * 1000)}`;

  interface DirEdge {
    ax: number;
    ay: number;
    bx: number;
    by: number;
    bk: string;
    used: boolean;
  }

  const outMap = new Map<string, DirEdge[]>();
  const allEdges: DirEdge[] = [];

  for (let row = 0; row < rows; row++) {
    const dirs = (row & 1) !== 0 ? DIRS_ODD : DIRS_EVEN;
    const oddOff = (row & 1) !== 0 ? 0.5 : 0;
    const cy = HEX_ANCHOR_Y + row * cfg.rowH;

    for (let col = 0; col < cols; col++) {
      if (!isHexLand(col, row, HEX_MAX_LOD)) continue;
      const cx = (col + oddOff) * cfg.hexW;

      for (let d = 0; d < 6; d++) {
        const nc = col + dirs[d][0];
        const nr = row + dirs[d][1];
        // Close loops cleanly at antimeridian seam [0, WORLD_W] and polar boundaries
        const isBoundary =
          nr < 0 || nr >= rows || nc < 0 || nc >= cols || !isHexLand(nc, nr, HEX_MAX_LOD);
        if (!isBoundary) continue;

        const [va, vb] = EDGE_VERTS[d];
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

        const ax = Math.max(0, Math.min(WORLD_W, vx(va)));
        const ay = Math.max(0, Math.min(WORLD_H, vy(va)));
        const bx = Math.max(0, Math.min(WORLD_W, vx(vb)));
        const by = Math.max(0, Math.min(WORLD_H, vy(vb)));
        const ak = vKey(ax, ay);
        const bk = vKey(bx, by);
        if (ak === bk) continue;

        const edge: DirEdge = { ax, ay, bx, by, bk, used: false };
        allEdges.push(edge);
        const bucket = outMap.get(ak);
        if (bucket) bucket.push(edge);
        else outMap.set(ak, [edge]);
      }
    }
  }

  // Chain directed edges into closed loops (remove collinear intermediate points to shrink size!)
  const loops: Array<Array<[number, number]>> = [];
  let totalPoints = 0;

  for (let i = 0; i < allEdges.length; i++) {
    const startEdge = allEdges[i];
    if (startEdge.used) continue;

    const rawPts: Array<[number, number]> = [[startEdge.ax, startEdge.ay]];
    let cur = startEdge;
    cur.used = true;
    const startKey = vKey(startEdge.ax, startEdge.ay);

    while (true) {
      rawPts.push([cur.bx, cur.by]);
      if (cur.bk === startKey) break;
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

    // Remove closing duplicate if identical to start
    if (
      rawPts.length > 2 &&
      Math.abs(rawPts[rawPts.length - 1][0] - rawPts[0][0]) < 1e-3 &&
      Math.abs(rawPts[rawPts.length - 1][1] - rawPts[0][1]) < 1e-3
    ) {
      rawPts.pop();
    }
    if (rawPts.length < 3) continue;

    // Simplify strictly collinear points (e.g. straight vertical/horizontal seam edges)
    const clean: Array<[number, number]> = [];
    const n = rawPts.length;
    for (let p = 0; p < n; p++) {
      const prev = rawPts[(p - 1 + n) % n];
      const curr = rawPts[p];
      const next = rawPts[(p + 1) % n];
      const cross =
        (curr[0] - prev[0]) * (next[1] - curr[1]) -
        (curr[1] - prev[1]) * (next[0] - curr[0]);
      if (Math.abs(cross) > 1e-6) {
        clean.push(curr);
      }
    }
    if (clean.length < 3) continue;

    loops.push(clean);
    totalPoints += clean.length;
  }

  // Binary layout: Uint32 loopCount | per loop: Uint32 ptCount, ptCount * (Uint16 qx, Uint16 qy)
  const totalBytes = 4 + loops.length * 4 + totalPoints * 4;
  const buf = new ArrayBuffer(totalBytes);
  const view = new DataView(buf);
  let off = 0;
  view.setUint32(off, loops.length, true);
  off += 4;

  for (let i = 0; i < loops.length; i++) {
    const lp = loops[i];
    view.setUint32(off, lp.length, true);
    off += 4;
    for (let j = 0; j < lp.length; j++) {
      const qx = Math.max(0, Math.min(65535, Math.round((lp[j][0] / WORLD_W) * 65535)));
      const qy = Math.max(0, Math.min(65535, Math.round((lp[j][1] / WORLD_H) * 65535)));
      view.setUint16(off, qx, true);
      view.setUint16(off + 2, qy, true);
      off += 4;
    }
  }

  fs.writeFileSync(outPath, new Uint8Array(buf));
  return { loops: loops.length, points: totalPoints, bytes: totalBytes };
}

  const countryOk =
    deId > 0 &&
    frId > 0 &&
    ukId > 0 &&
    chId > 0 &&
    plId > 0 &&
    new Set([deId, frId, ukId, chId, plId]).size === 5;
  console.log(
    `Wrote ${outCountryPath} (${countryMask.byteLength} B) — sample IDs: DE=${deId}, FR=${frId}, UK=${ukId}, CH=${chId}, PL=${plId} [${countryOk ? 'OK' : 'FAIL'}]`
  );
  if (!countryOk) ok = false;

  // Bake exact LOD-6 hex coastline loops (1:1 match with finest hex layer!)
  const outHexCoastPath = path.resolve(process.cwd(), 'public/map/hex_coast_lod6.bin');
  const coastStats = bakeHexCoastLod6Binary(outHexCoastPath);
  console.log(
    `Wrote ${outHexCoastPath} (${coastStats.bytes} B, ${coastStats.loops} loops, ${coastStats.points} vertices)`
  );

  // Bake canonical finest-LOD region mask (`regionLod6`, 0..regions.length-1, 255 = water/Antarctica)
  const simPath = path.resolve(process.cwd(), 'src/data/countries_sim.json');
  const microPath = path.resolve(process.cwd(), 'public/map/microstate_hexes.json');
  const simData = JSON.parse(fs.readFileSync(simPath, 'utf8')) as {
    regions: Array<{ id: string; name: string }>;
    countryLonLat: Record<string, { lon: number; lat: number }>;
    isoToCountryId: Record<string, string>;
  };
  const regionIdToIdx = new Map<string, number>();
  simData.regions.forEach((r, idx) => regionIdToIdx.set(r.id, idx));
  const iso3ToRegionIdx = new Map<string, number>();
  for (const [iso3, cid] of Object.entries(simData.isoToCountryId)) {
    const idx = regionIdToIdx.get(cid);
    if (idx !== undefined) iso3ToRegionIdx.set(iso3, idx);
  }

  const regionLod6 = buildCanonicalRegionLod6Grid(
    countriesTopoPath,
    microPath,
    iso3ToRegionIdx,
    regionIdToIdx,
    simData.regions,
    simData.countryLonLat
  );

  // Bake exact LOD-6 hex country border polylines directly from canonical `regionLod6`
  const outHexBordersPath = path.resolve(process.cwd(), 'public/map/hex_borders_lod6.bin');
  const borderStats = bakeHexBordersLod6Binary(regionLod6, outHexBordersPath);
  console.log(
    `Wrote ${outHexBordersPath} (${borderStats.bytes} B, ${borderStats.chains} chains, ${borderStats.points} vertices)`
  );

  // Bake compact RLE-encoded `region_lod6_rle.bin` and verify byte-for-byte roundtrip
  const outRegionRlePath = path.resolve(process.cwd(), 'public/map/region_lod6_rle.bin');
  const rleBytes = encodeRegionLod6Rle(regionLod6);
  const decodedCheck = decodeRegionLod6Rle(rleBytes);
  let rleOk = decodedCheck !== null && decodedCheck.length === regionLod6.length;
  if (rleOk && decodedCheck) {
    for (let i = 0; i < regionLod6.length; i++) {
      if (decodedCheck[i] !== regionLod6[i]) {
        rleOk = false;
        break;
      }
    }
  }
  fs.writeFileSync(outRegionRlePath, rleBytes);
  console.log(
    `Wrote ${outRegionRlePath} (${rleBytes.byteLength} B, roundtrip=${rleOk ? 'OK' : 'FAIL'})`
  );
  if (!rleOk) ok = false;

  // Bake closed simplified per-region LOD-6 hex loops for exact progress fill across ALL zoom levels
  const outRegionLoopsPath = path.resolve(process.cwd(), 'public/map/hex_region_loops_lod6.bin');
  const regionLoopStats = bakeHexRegionLoopsLod6Binary(
    regionLod6,
    simData.regions.length,
    outRegionLoopsPath
  );
  console.log(
    `Wrote ${outRegionLoopsPath} (${regionLoopStats.bytes} B, ${regionLoopStats.regionsWithLoops} regions, ${regionLoopStats.loops} loops, ${regionLoopStats.points} vertices)`
  );

  // Verify zero/minimal missing region hexes (lat >= -60) & key European coastal cities
  let nonAntLand = 0;
  let nonAntMissing = 0;
  for (let row = 0; row < HEX_LOD6_ROWS; row++) {
    for (let col = 0; col < HEX_LOD6_COLS; col++) {
      if (!isHexLand(col, row, HEX_MAX_LOD)) continue;
      const { lat } = hexToLonLat(col, row, HEX_MAX_LOD);
      if (lat < -60) continue;
      nonAntLand++;
      if (regionLod6[row * HEX_LOD6_COLS + col] === 255) nonAntMissing++;
    }
  }
  const missingPct = nonAntLand > 0 ? (nonAntMissing / nonAntLand) * 100 : 0;
  console.log(
    `Region coverage (lat >= -60): ${nonAntLand - nonAntMissing}/${nonAntLand} land hexes assigned (${nonAntMissing} missing = ${missingPct.toFixed(4)}%)`
  );

  const cityChecks: Array<[string, number, number, string]> = [
    ['Wilhelmshaven', 8.11, 53.52, 'reg_de'],
    ['Berlin', 13.405, 52.52, 'reg_de'],
    ['Köln', 6.96, 50.94, 'reg_de'],
    ['Kopenhagen', 12.5, 55.68, 'c_208'],
    ['Esbjerg', 8.55, 55.48, 'c_208'],
    ['Skagen', 10.5, 57.65, 'c_208'],
    ['Flensburg', 9.43, 54.78, 'reg_de'],
    ['Groningen', 6.57, 53.22, 'c_528'],
    ['Amsterdam', 4.9, 52.37, 'c_528'],
  ];
  console.log('European coastal & city regionLod6 checks:');
  for (const [name, lon, lat, expectedId] of cityChecks) {
    const h = lonLatToHex(lon, lat, HEX_MAX_LOD);
    const ri = regionLod6[h.row * HEX_LOD6_COLS + h.col];
    const gotId = ri < simData.regions.length ? simData.regions[ri].id : 'WATER';
    const pass = gotId === expectedId;
    if (!pass) ok = false;
    console.log(`  [${pass ? 'OK' : 'FAIL'}] ${name} (${lon},${lat}) -> hex(${h.col},${h.row}) got=${gotId} expected=${expectedId}`);
  }

function encodeRegionLod6Rle(regionLod6: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  const n = regionLod6.length;
  while (i < n) {
    const val = regionLod6[i];
    let run = 1;
    while (i + run < n && regionLod6[i + run] === val && run < 256) {
      run++;
    }
    out.push(run - 1, val);
    i += run;
  }
  return new Uint8Array(out);
}

function rasterizeRegionLod6Ring(
  ringEdges: RingEdges,
  regionLod6: Uint8Array,
  regionIdx: number,
  isHole: boolean,
  iso3: string
): void {
  const { edges, minY, maxY } = ringEdges;
  if (edges.length === 0) return;
  const cfg = HEX_LOD_CONFIGS[HEX_MAX_LOD];
  const cols = HEX_LOD6_COLS;
  const rows = HEX_LOD6_ROWS;
  const checkEurExclave =
    !isHole && (iso3 === '250' || iso3 === '528' || iso3 === '826');
  const checkDkExclave = !isHole && iso3 === '208';

  const rowMin = Math.max(0, Math.floor((minY - HEX_ANCHOR_Y) / cfg.rowH) - 1);
  const rowMax = Math.min(rows - 1, Math.ceil((maxY - HEX_ANCHOR_Y) / cfg.rowH) + 1);
  const xHits: number[] = [];

  for (let row = rowMin; row <= rowMax; row++) {
    const wy = HEX_ANCHOR_Y + row * cfg.rowH;
    xHits.length = 0;
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (wy >= e.y1 && wy < e.y2) {
        const t = (wy - e.y1) / (e.y2 - e.y1);
        xHits.push(e.x1 + t * (e.x2 - e.x1));
      }
    }
    if (xHits.length < 2 || (xHits.length & 1) !== 0) continue;
    xHits.sort((a, b) => a - b);

    const oddOffset = (row & 1) !== 0 ? 0.5 : 0;
    const rowOffset = row * cols;
    for (let i = 0; i + 1 < xHits.length; i += 2) {
      const xa = xHits[i];
      const xb = xHits[i + 1];
      const cStart = Math.ceil(xa / cfg.hexW - oddOffset);
      const cEnd = Math.floor(xb / cfg.hexW - oddOffset);
      for (let rawCol = cStart; rawCol <= cEnd; rawCol++) {
        const wCol = ((rawCol % cols) + cols) % cols;
        if (checkEurExclave || checkDkExclave) {
          const { lon, lat } = hexToLonLat(wCol, row, HEX_MAX_LOD);
          if (checkEurExclave && (lon < -35 || lon > 55 || lat < 22)) continue;
          if (checkDkExclave && lon < -15 && lat > 55) continue;
        }
        const idx = rowOffset + wCol;
        if (isHole) {
          // Only clear pixels belonging to this region so enclaves (e.g. Lesotho) stay intact
          if (regionLod6[idx] === regionIdx) regionLod6[idx] = 255;
        } else {
          regionLod6[idx] = regionIdx;
        }
      }
    }
  }
}

function buildCanonicalRegionLod6Grid(
  topoPath: string,
  microstatePath: string,
  iso3ToRegionIdx: ReadonlyMap<string, number>,
  regionIdToIdx: ReadonlyMap<string, number>,
  regions: ReadonlyArray<{ id: string; name: string }>,
  countryLonLat: Record<string, { lon: number; lat: number }>
): Uint8Array {
  const cols = HEX_LOD6_COLS;
  const rows = HEX_LOD6_ROWS;
  const total = cols * rows;
  const regionLod6 = new Uint8Array(total);
  regionLod6.fill(255);

  const topo = JSON.parse(fs.readFileSync(topoPath, 'utf8')) as Topology<{
    countries: GeometryCollection<{ name?: string }>;
  }>;
  const fc = feature(topo, topo.objects.countries) as unknown as FeatureCollection<
    Geometry,
    { name?: string }
  >;

  for (let i = 0; i < fc.features.length; i++) {
    const f = fc.features[i];
    const iso3 = padIsoCode(f.id as string | number | undefined) || `u${String(i).padStart(2, '0')}`;
    const rawName = String(f.properties?.name ?? iso3).trim();
    if (iso3 === '010' || rawName.toLowerCase() === 'antarctica') continue;
    const regionIdx = iso3ToRegionIdx.get(iso3);
    if (regionIdx === undefined || regionIdx >= 255) continue;

    const polys: Position[][][] = [];
    collectRingsFromGeometry(f.geometry, polys);

    for (const poly of polys) {
      if (poly[0]) {
        const outerEdges = buildUnwrappedRingEdges(poly[0]);
        rasterizeRegionLod6Ring(outerEdges, regionLod6, regionIdx, false, iso3);
      }
      for (let h = 1; h < poly.length; h++) {
        const holeEdges = buildUnwrappedRingEdges(poly[h]);
        rasterizeRegionLod6Ring(holeEdges, regionLod6, regionIdx, true, iso3);
      }
    }
  }

  // Apply sparse microstate overrides for sub-texel sovereign states
  if (fs.existsSync(microstatePath)) {
    const micro = JSON.parse(fs.readFileSync(microstatePath, 'utf8')) as Record<string, string>;
    let applied = 0;
    for (const [key, cid] of Object.entries(micro)) {
      const ri = regionIdToIdx.get(cid);
      if (ri === undefined || ri >= 255) continue;
      const comma = key.indexOf(',');
      if (comma < 0) continue;
      const col = Number(key.slice(0, comma));
      const row = Number(key.slice(comma + 1));
      if (
        !Number.isInteger(col) ||
        !Number.isInteger(row) ||
        col < 0 ||
        col >= cols ||
        row < 0 ||
        row >= rows
      ) {
        continue;
      }
      regionLod6[row * cols + col] = ri;
      applied++;
    }
    console.log(`Applied ${applied} microstate_hexes.json overrides onto regionLod6.`);
  }

  // 100% agreement with land_lod6.bin: clear ocean hexes back to 255, enqueue assigned land hexes
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;
  const rowIsAntarctica = new Uint8Array(rows);
  for (let row = 0; row < rows; row++) {
    const { lat } = hexToLonLat(0, row, HEX_MAX_LOD);
    if (lat < -60) rowIsAntarctica[row] = 1;
    const rowOff = row * cols;
    for (let col = 0; col < cols; col++) {
      const idx = rowOff + col;
      if (!isHexLand(col, row, HEX_MAX_LOD)) {
        regionLod6[idx] = 255;
      } else if (regionLod6[idx] < 255) {
        queue[qTail++] = idx;
      }
    }
  }

  // Multi-source BFS coastal gap fill (eliminates coastal WATER holes like Wilhelmshaven/Kopenhagen/Esbjerg)
  const DIRS_EVEN: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [0, -1],
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
  ];
  const DIRS_ODD: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [0, 1],
    [1, 1],
  ];
  let bfsFilled = 0;
  while (qHead < qTail) {
    const curr = queue[qHead++];
    const ri = regionLod6[curr];
    const row = Math.floor(curr / cols);
    const col = curr - row * cols;
    const dirs = (row & 1) !== 0 ? DIRS_ODD : DIRS_EVEN;

    for (let d = 0; d < 6; d++) {
      const nr = row + dirs[d][1];
      if (nr < 0 || nr >= rows || rowIsAntarctica[nr] === 1) continue;
      let nc = col + dirs[d][0];
      if (nc < 0) nc += cols;
      else if (nc >= cols) nc -= cols;
      const nIdx = nr * cols + nc;
      if (regionLod6[nIdx] !== 255) continue;
      if (!isHexLand(nc, nr, HEX_MAX_LOD)) continue;
      regionLod6[nIdx] = ri;
      queue[qTail++] = nIdx;
      bfsFilled++;
    }
  }

  // Fallback for disconnected tiny coastal islets / remote islands (spiral <= 12, then nearest centroid)
  const regionCenters = regions.map((r) => {
    const ll = countryLonLat[r.id] ?? { lon: 10.5, lat: 50.8 };
    const rad = Math.PI / 180;
    return {
      cosLat: Math.cos(ll.lat * rad),
      sinLat: Math.sin(ll.lat * rad),
      lonRad: ll.lon * rad,
    };
  });
  let spiralFilled = 0;
  let centroidFilled = 0;
  for (let row = 0; row < rows; row++) {
    if (rowIsAntarctica[row] === 1) continue;
    const rowOff = row * cols;
    for (let col = 0; col < cols; col++) {
      const idx = rowOff + col;
      if (regionLod6[idx] !== 255 || !isHexLand(col, row, HEX_MAX_LOD)) continue;

      let foundRi = 255;
      const candidates = hexSpiral(col, row, 12, HEX_MAX_LOD);
      for (let i = 1; i < candidates.length; i++) {
        const cand = candidates[i];
        const v = regionLod6[cand.row * cols + cand.col];
        if (v < 255) {
          foundRi = v;
          break;
        }
      }
      if (foundRi < 255) {
        regionLod6[idx] = foundRi;
        spiralFilled++;
        continue;
      }

      const { lon, lat } = hexToLonLat(col, row, HEX_MAX_LOD);
      const rad = Math.PI / 180;
      const sinL = Math.sin(lat * rad);
      const cosL = Math.cos(lat * rad);
      const lonR = lon * rad;
      let bestDot = -2;
      let bestIdx = 0;
      for (let ri = 0; ri < regionCenters.length; ri++) {
        const rc = regionCenters[ri];
        const dot = sinL * rc.sinLat + cosL * rc.cosLat * Math.cos(lonR - rc.lonRad);
        if (dot > bestDot) {
          bestDot = dot;
          bestIdx = ri;
        }
      }
      regionLod6[idx] = bestIdx;
      centroidFilled++;
    }
  }

  console.log(
    `Region coastal gap fill: BFS=${bfsFilled}, spiral=${spiralFilled}, centroid=${centroidFilled}`
  );
  return regionLod6;
}

function bakeHexBordersLod6Binary(
  regionLod6: Uint8Array,
  outPath: string
): {
  chains: number;
  points: number;
  bytes: number;
} {
  const cfg = HEX_LOD_CONFIGS[HEX_MAX_LOD];
  const cols = HEX_LOD6_COLS;
  const rows = HEX_LOD6_ROWS;
  const hexR = cfg.hexR;
  const dx = Math.sqrt(3) * 0.5 * hexR;
  const dy = 0.5 * hexR;

  const DIRS_EVEN: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [0, -1],
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
  ];
  const DIRS_ODD: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [0, 1],
    [1, 1],
  ];
  const EDGE_VERTS: ReadonlyArray<readonly [number, number]> = [
    [1, 2],
    [0, 1],
    [5, 0],
    [4, 5],
    [3, 4],
    [2, 3],
  ];

  const getRegion = (col: number, row: number): number => regionLod6[row * cols + col];

  interface UndirEdge {
    ax: number;
    ay: number;
    bx: number;
    by: number;
    ak: string;
    bk: string;
    used: boolean;
  }

  const vKey = (x: number, y: number): string =>
    `${Math.round(x * 1000)},${Math.round(y * 1000)}`;

  const allEdges: UndirEdge[] = [];
  const adjMap = new Map<string, UndirEdge[]>();
  const addAdj = (k: string, e: UndirEdge) => {
    const bucket = adjMap.get(k);
    if (bucket) bucket.push(e);
    else adjMap.set(k, [e]);
  };

  for (let row = 0; row < rows; row++) {
    const isOdd = (row & 1) !== 0;
    const dirs = isOdd ? DIRS_ODD : DIRS_EVEN;
    const cy = HEX_ANCHOR_Y + row * cfg.rowH;
    const xShift = isOdd ? 0.5 * cfg.hexW : 0;

    for (let col = 0; col < cols; col++) {
      if (!isHexLand(col, row, HEX_MAX_LOD)) continue;
      const cid = getRegion(col, row);
      if (cid === 255) continue;

      const cx = col * cfg.hexW + xShift;
      for (let d = 0; d < 6; d++) {
        const nr = row + dirs[d][1];
        if (nr < 0 || nr >= rows) continue;
        const nc = (col + dirs[d][0] + cols) % cols;
        if (!isHexLand(nc, nr, HEX_MAX_LOD)) continue;
        const nid = getRegion(nc, nr);
        if (nid === 255 || nid === cid || cid > nid) continue;

        const [va, vb] = EDGE_VERTS[d];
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

        const ax = Math.max(0, Math.min(WORLD_W, vx(va)));
        const ay = Math.max(0, Math.min(WORLD_H, vy(va)));
        const bx = Math.max(0, Math.min(WORLD_W, vx(vb)));
        const by = Math.max(0, Math.min(WORLD_H, vy(vb)));
        const ak = vKey(ax, ay);
        const bk = vKey(bx, by);
        if (ak === bk) continue;

        const edge: UndirEdge = { ax, ay, bx, by, ak, bk, used: false };
        allEdges.push(edge);
        addAdj(ak, edge);
        addAdj(bk, edge);
      }
    }
  }

  const chains: Array<Array<[number, number]>> = [];
  let totalPoints = 0;

  const pickUnused = (key: string): UndirEdge | undefined => {
    const list = adjMap.get(key);
    if (!list) return undefined;
    for (let j = 0; j < list.length; j++) {
      if (!list[j].used) return list[j];
    }
    return undefined;
  };

  for (let i = 0; i < allEdges.length; i++) {
    const startEdge = allEdges[i];
    if (startEdge.used) continue;
    startEdge.used = true;

    const fwd: Array<[number, number]> = [[startEdge.bx, startEdge.by]];
    let endKey = startEdge.bk;
    while (true) {
      const next = pickUnused(endKey);
      if (!next) break;
      next.used = true;
      if (next.ak === endKey) {
        fwd.push([next.bx, next.by]);
        endKey = next.bk;
      } else {
        fwd.push([next.ax, next.ay]);
        endKey = next.ak;
      }
    }

    const bwd: Array<[number, number]> = [[startEdge.ax, startEdge.ay]];
    let startKey = startEdge.ak;
    while (true) {
      const prev = pickUnused(startKey);
      if (!prev) break;
      prev.used = true;
      if (prev.ak === startKey) {
        bwd.push([prev.bx, prev.by]);
        startKey = prev.bk;
      } else {
        bwd.push([prev.ax, prev.ay]);
        startKey = prev.ak;
      }
    }
    bwd.reverse();
    const rawPts = bwd.concat(fwd);
    if (rawPts.length < 2) continue;

    const clean: Array<[number, number]> = [rawPts[0]];
    for (let p = 1; p < rawPts.length - 1; p++) {
      const prev = clean[clean.length - 1];
      const curr = rawPts[p];
      const next = rawPts[p + 1];
      const cross =
        (curr[0] - prev[0]) * (next[1] - curr[1]) -
        (curr[1] - prev[1]) * (next[0] - curr[0]);
      if (Math.abs(cross) > 1e-6) {
        clean.push(curr);
      }
    }
    clean.push(rawPts[rawPts.length - 1]);
    if (clean.length < 2) continue;

    chains.push(clean);
    totalPoints += clean.length;
  }

  const totalBytes = 4 + chains.length * 4 + totalPoints * 4;
  const buf = new ArrayBuffer(totalBytes);
  const view = new DataView(buf);
  let off = 0;
  view.setUint32(off, chains.length, true);
  off += 4;

  for (let i = 0; i < chains.length; i++) {
    const ch = chains[i];
    view.setUint32(off, ch.length, true);
    off += 4;
    for (let j = 0; j < ch.length; j++) {
      const qx = Math.max(0, Math.min(65535, Math.round((ch[j][0] / WORLD_W) * 65535)));
      const qy = Math.max(0, Math.min(65535, Math.round((ch[j][1] / WORLD_H) * 65535)));
      view.setUint16(off, qx, true);
      view.setUint16(off + 2, qy, true);
      off += 4;
    }
  }

  fs.writeFileSync(outPath, new Uint8Array(buf));
  return { chains: chains.length, points: totalPoints, bytes: totalBytes };
}

function bakeHexRegionLoopsLod6Binary(
  regionLod6: Uint8Array,
  regionCount: number,
  outPath: string
): {
  regionsWithLoops: number;
  loops: number;
  points: number;
  bytes: number;
} {
  const cfg = HEX_LOD_CONFIGS[HEX_MAX_LOD];
  const cols = HEX_LOD6_COLS;
  const rows = HEX_LOD6_ROWS;
  const hexR = cfg.hexR;
  const dx = Math.sqrt(3) * 0.5 * hexR;
  const dy = 0.5 * hexR;

  const DIRS_EVEN: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [0, -1],
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, 1],
  ];
  const DIRS_ODD: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [1, -1],
    [0, -1],
    [-1, 0],
    [0, 1],
    [1, 1],
  ];
  const EDGE_VERTS: ReadonlyArray<readonly [number, number]> = [
    [1, 2],
    [0, 1],
    [5, 0],
    [4, 5],
    [3, 4],
    [2, 3],
  ];

  interface DirEdge {
    ax: number;
    ay: number;
    bx: number;
    by: number;
    ak: string;
    bk: string;
    used: boolean;
  }

  const vKey = (x: number, y: number): string =>
    `${Math.round(x * 1000)},${Math.round(y * 1000)}`;

  const edgesByRegion: DirEdge[][] = Array.from({ length: regionCount }, () => []);

  for (let row = 0; row < rows; row++) {
    const isOdd = (row & 1) !== 0;
    const dirs = isOdd ? DIRS_ODD : DIRS_EVEN;
    const cy = HEX_ANCHOR_Y + row * cfg.rowH;
    const xShift = isOdd ? 0.5 * cfg.hexW : 0;

    for (let col = 0; col < cols; col++) {
      const ri = regionLod6[row * cols + col];
      if (ri >= regionCount) continue;
      const cx = col * cfg.hexW + xShift;

      for (let d = 0; d < 6; d++) {
        const nr = row + dirs[d][1];
        const nc = col + dirs[d][0];
        const isBoundary =
          nr < 0 || nr >= rows || nc < 0 || nc >= cols || regionLod6[nr * cols + nc] !== ri;
        if (!isBoundary) continue;

        const [va, vb] = EDGE_VERTS[d];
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

        const ax = Math.max(0, Math.min(WORLD_W, vx(va)));
        const ay = Math.max(0, Math.min(WORLD_H, vy(va)));
        const bx = Math.max(0, Math.min(WORLD_W, vx(vb)));
        const by = Math.max(0, Math.min(WORLD_H, vy(vb)));
        const ak = vKey(ax, ay);
        const bk = vKey(bx, by);
        if (ak === bk) continue;

        edgesByRegion[ri].push({ ax, ay, bx, by, ak, bk, used: false });
      }
    }
  }

  const encodedRegions: Array<{ ri: number; loops: Array<Array<[number, number]>> }> = [];
  let totalLoops = 0;
  let totalPoints = 0;

  for (let ri = 0; ri < regionCount; ri++) {
    const rEdges = edgesByRegion[ri];
    if (rEdges.length === 0) continue;

    const outMap = new Map<string, DirEdge[]>();
    for (let i = 0; i < rEdges.length; i++) {
      const e = rEdges[i];
      const bucket = outMap.get(e.ak);
      if (bucket) bucket.push(e);
      else outMap.set(e.ak, [e]);
    }

    const loops: Array<Array<[number, number]>> = [];
    for (let i = 0; i < rEdges.length; i++) {
      const startEdge = rEdges[i];
      if (startEdge.used) continue;

      const rawPts: Array<[number, number]> = [[startEdge.ax, startEdge.ay]];
      let cur = startEdge;
      cur.used = true;
      const startKey = startEdge.ak;

      while (true) {
        rawPts.push([cur.bx, cur.by]);
        if (cur.bk === startKey) break;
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
        Math.abs(rawPts[rawPts.length - 1][0] - rawPts[0][0]) < 1e-3 &&
        Math.abs(rawPts[rawPts.length - 1][1] - rawPts[0][1]) < 1e-3
      ) {
        rawPts.pop();
      }
      if (rawPts.length < 3) continue;

      const clean: Array<[number, number]> = [];
      const n = rawPts.length;
      for (let p = 0; p < n; p++) {
        const prev = rawPts[(p - 1 + n) % n];
        const curr = rawPts[p];
        const next = rawPts[(p + 1) % n];
        const cross =
          (curr[0] - prev[0]) * (next[1] - curr[1]) -
          (curr[1] - prev[1]) * (next[0] - curr[0]);
        if (Math.abs(cross) > 1e-6) {
          clean.push(curr);
        }
      }
      if (clean.length < 3) continue;

      loops.push(clean);
      totalPoints += clean.length;
    }

    if (loops.length > 0) {
      encodedRegions.push({ ri, loops });
      totalLoops += loops.length;
    }
  }

  // Binary layout: Uint32 regionCount | per region: Uint16 regionIdx, Uint32 loopCount | per loop: Uint32 ptCount, ptCount * (Uint16 qx, Uint16 qy)
  const totalBytes =
    4 + encodedRegions.length * 6 + totalLoops * 4 + totalPoints * 4;
  const buf = new ArrayBuffer(totalBytes);
  const view = new DataView(buf);
  let off = 0;
  view.setUint32(off, encodedRegions.length, true);
  off += 4;

  for (let i = 0; i < encodedRegions.length; i++) {
    const er = encodedRegions[i];
    view.setUint16(off, er.ri, true);
    off += 2;
    view.setUint32(off, er.loops.length, true);
    off += 4;
    for (let j = 0; j < er.loops.length; j++) {
      const lp = er.loops[j];
      view.setUint32(off, lp.length, true);
      off += 4;
      for (let p = 0; p < lp.length; p++) {
        const qx = Math.max(0, Math.min(65535, Math.round((lp[p][0] / WORLD_W) * 65535)));
        const qy = Math.max(0, Math.min(65535, Math.round((lp[p][1] / WORLD_H) * 65535)));
        view.setUint16(off, qx, true);
        view.setUint16(off + 2, qy, true);
        off += 4;
      }
    }
  }

  fs.writeFileSync(outPath, new Uint8Array(buf));
  return {
    regionsWithLoops: encodedRegions.length,
    loops: totalLoops,
    points: totalPoints,
    bytes: totalBytes,
  };
}

  if (!ok) {
    process.exit(1);
  }
}

main();

