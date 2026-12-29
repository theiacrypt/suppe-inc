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
  HEX_LOD6_BYTE_LENGTH,
  HEX_LOD6_COLS,
  HEX_LOD6_ROWS,
  HEX_LOD_CONFIGS,
  HEX_MAX_LOD,
  HEX_ORIGIN_Y,
  HEX_PYRAMID_BYTE_LENGTH,
  HEX_PYRAMID_OFFSETS,
  hexNeighbors,
  hydrateHexLandPyramid,
  isHexLand,
  lonLatToHex,
} from '../src/engine/hexGrid';
import type { HexLodLevel } from '../src/types/game';
import { WORLD_H, WORLD_W } from '../src/engine/mapProjection';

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

function ringToWorldEdges(ring: Position[], out: EdgeSeg[]): void {
  for (let i = 0; i < ring.length - 1; i++) {
    const [lon1, lat1] = ring[i];
    const [lon2, lat2] = ring[i + 1];
    // Skip antimeridian wrap artifacts spanning > 180° longitude
    if (Math.abs(lon2 - lon1) > 180) continue;
    const x1 = ((lon1 + 180) / 360) * WORLD_W;
    const y1 = ((90 - lat1) / 180) * WORLD_H;
    const x2 = ((lon2 + 180) / 360) * WORLD_W;
    const y2 = ((90 - lat2) / 180) * WORLD_H;
    if (y1 === y2) continue;
    out.push(y1 < y2 ? { x1, y1, x2, y2 } : { x1: x2, y1: y2, x2: x1, y2: y1 });
  }
}

function rasterizeRingScanline(
  edges: EdgeSeg[],
  mask: Uint8Array,
  mode: 'set' | 'clear'
): void {
  const cfg = HEX_LOD_CONFIGS[HEX_MAX_LOD];
  const cols = HEX_LOD6_COLS;
  const rows = HEX_LOD6_ROWS;
  const rowBitBuf = new Uint8Array(cols);

  for (let row = 0; row < rows; row++) {
    const wy = HEX_ORIGIN_Y + (row + 0.5) * cfg.rowH;
    const xHits: number[] = [];
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (wy >= e.y1 && wy < e.y2) {
        const t = (wy - e.y1) / (e.y2 - e.y1);
        xHits.push(e.x1 + t * (e.x2 - e.x1));
      }
    }
    if (xHits.length < 2) continue;
    xHits.sort((a, b) => a - b);

    const oddOffset = (row & 1) !== 0 ? 0.5 : 0;
    rowBitBuf.fill(0);
    for (let i = 0; i + 1 < xHits.length; i += 2) {
      const xa = xHits[i];
      const xb = xHits[i + 1];
      const cStart = Math.max(0, Math.ceil(xa / cfg.hexW - oddOffset));
      const cEnd = Math.min(cols - 1, Math.floor(xb / cfg.hexW - oddOffset));
      for (let col = cStart; col <= cEnd; col++) {
        rowBitBuf[col] = 1;
      }
    }

    const rowOffset = row * cols;
    for (let col = 0; col < cols; col++) {
      if (rowBitBuf[col] === 1) {
        const bitIdx = rowOffset + col;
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
  const shift = HEX_MAX_LOD - lod;
  const span = 1 << shift;
  const totalChildren = span * span;
  const byteLen = (cfg.cols * cfg.rows + 7) >> 3;
  const mask = new Uint8Array(byteLen);
  const childCounts = new Uint32Array(cfg.cols * cfg.rows);
  const primary = new Uint8Array(cfg.cols * cfg.rows);

  for (let pr = 0; pr < cfg.rows; pr++) {
    const r0 = pr << shift;
    const r1 = Math.min(HEX_LOD6_ROWS, r0 + span);
    for (let pc = 0; pc < cfg.cols; pc++) {
      const c0 = pc << shift;
      const c1 = Math.min(HEX_LOD6_COLS, c0 + span);
      let land = 0;
      for (let r = r0; r < r1; r++) {
        const rowOff = r * HEX_LOD6_COLS;
        for (let c = c0; c < c1; c++) {
          if (getMaskBit(lod6Mask, rowOff + c)) land++;
        }
      }
      const idx = pr * cfg.cols + pc;
      childCounts[idx] = land;
      if (land / totalChildren >= minLandRatio) {
        primary[idx] = 1;
        setMaskBit(mask, idx);
      }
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

  const outerEdges: EdgeSeg[] = [];
  const holeEdges: EdgeSeg[] = [];
  for (const poly of polygons) {
    if (poly[0]) ringToWorldEdges(poly[0], outerEdges);
    for (let h = 1; h < poly.length; h++) {
      ringToWorldEdges(poly[h], holeEdges);
    }
  }

  const mask = new Uint8Array(HEX_LOD6_BYTE_LENGTH);
  rasterizeRingScanline(outerEdges, mask, 'set');
  if (holeEdges.length > 0) {
    rasterizeRingScanline(holeEdges, mask, 'clear');
  }

  fs.writeFileSync(outLod6Path, mask);

  // Build packed contour- & island-preserving pyramid (LOD 6 -> LOD 0)
  const pyramid = new Uint8Array(HEX_PYRAMID_BYTE_LENGTH);
  pyramid.set(mask, HEX_PYRAMID_OFFSETS[HEX_MAX_LOD]);

  for (let l = HEX_MAX_LOD - 1; l >= 0; l--) {
    const lod = l as HexLodLevel;
    const cfg = HEX_LOD_CONFIGS[lod];
    const { mask: coarseMask, landCount, islandPreservedCount } = buildCoarseMaskFromLod6(mask, lod, 0.3);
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
  ];

  let ok = true;
  for (const lod of [6, 3, 0] as const) {
    console.log(`Landmark checks @ LOD ${lod}:`);
    for (const c of checks) {
      const h = lonLatToHex(c.lon, c.lat, lod);
      const got = isHexLand(h.col, h.row, lod);
      const pass = got === c.expectLand;
      // Only fail hard on LOD 6 (coarse LOD 0 hexes near coastal cities like Sydney/New York may straddle water)
      if (!pass && lod === 6) ok = false;
      console.log(`  [${pass ? 'OK' : lod === 6 ? 'FAIL' : 'WARN'}] ${c.name} (${c.lon},${c.lat}) -> hex(${h.col},${h.row}) land=${got}`);
    }
  }

  const pct = ((landCount / (HEX_LOD6_COLS * HEX_LOD6_ROWS)) * 100).toFixed(1);
  console.log(
    `Wrote ${outLod6Path} (${mask.byteLength} B, ${landCount} land hexes = ${pct}%) and ${outPyramidPath} (${pyramid.byteLength} B) in ${Date.now() - startMs} ms.`
  );
  if (!ok) {
    process.exit(1);
  }
}

main();
