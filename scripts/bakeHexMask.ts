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
  hydrateHexLandMask,
  isHexLand,
  lonLatToHex,
} from '../src/engine/hexGrid';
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

function main() {
  const startMs = Date.now();
  const topoPath = path.resolve(process.cwd(), 'public/map/land-50m.json');
  const outPath = path.resolve(process.cwd(), 'public/map/land_lod6.bin');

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

  fs.writeFileSync(outPath, mask);
  hydrateHexLandMask(mask);

  // Count land bits & verify key landmarks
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
  for (const c of checks) {
    const h = lonLatToHex(c.lon, c.lat, HEX_MAX_LOD);
    const got = isHexLand(h.col, h.row, HEX_MAX_LOD);
    const pass = got === c.expectLand;
    if (!pass) ok = false;
    console.log(`  [${pass ? 'OK' : 'FAIL'}] ${c.name} (${c.lon},${c.lat}) -> hex(${h.col},${h.row}) land=${got}`);
  }

  const pct = ((landCount / (HEX_LOD6_COLS * HEX_LOD6_ROWS)) * 100).toFixed(1);
  console.log(
    `Wrote ${outPath} (${mask.byteLength} B, ${landCount} land hexes = ${pct}%) in ${Date.now() - startMs} ms.`
  );
  if (!ok) {
    process.exit(1);
  }
}

main();
