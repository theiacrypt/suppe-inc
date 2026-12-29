/**
 * Build-time generator for Suppe Inc. per-country simulation.
 * Splits the 28 legacy macro-regions into real sovereign countries (~170-210 countries
 * with land pixels on the 720×360 grid, capped at 254 so every index fits in Uint8Array).
 *
 * Outputs:
 * - src/data/countries_sim.json
 * - public/map/region_mask.bin (0-based index into regions array, 255 = water/Antarctica)
 * - public/map/transport_hubs.json (updated regionId per port/airport)
 *
 * Run with: npx tsx scripts/bakeCountrySimulation.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { FeatureCollection, Geometry, Position } from 'geojson';
import {
  TEX_H,
  TEX_SIZE,
  TEX_W,
  WORLD_H,
  WORLD_W,
  latToMercatorY,
} from '../src/engine/mapProjection';
import {
  HEX_LOD6_COLS,
  HEX_LOD6_ROWS,
  HEX_LOD_CONFIGS,
  HEX_MAX_LOD,
  HEX_ORIGIN_Y,
  lonLatToHex,
} from '../src/engine/hexGrid';
import { LEGACY_ISO_TO_REGION, padIsoCode } from '../src/data/regionIsoMap';
import type { RegionData } from '../src/types/game';

interface EdgeSeg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const CANONICAL_ISO_TO_ID: Record<string, string> = {
  '276': 'reg_de',
  '250': 'reg_fr',
  '380': 'reg_it',
  '724': 'reg_es',
  '826': 'reg_uk',
  '352': 'reg_is',
  '643': 'reg_ru',
  '304': 'reg_gl',
  '124': 'reg_ca',
  '840': 'reg_us',
  '484': 'reg_mx',
  '450': 'reg_mg',
  '356': 'reg_in',
  '156': 'reg_cn',
  '392': 'reg_jp',
  '036': 'reg_au',
  '554': 'reg_nz',
};

const TEMPLATE_TO_REP_ID: Record<string, string> = {
  reg_de: 'reg_de',
  reg_fr: 'reg_fr',
  reg_it: 'reg_it',
  reg_es: 'reg_es',
  reg_uk: 'reg_uk',
  reg_scand: 'c_752',
  reg_is: 'reg_is',
  reg_east_eu: 'c_616',
  reg_ru: 'reg_ru',
  reg_gl: 'reg_gl',
  reg_ca: 'reg_ca',
  reg_us: 'reg_us',
  reg_mx: 'reg_mx',
  reg_car: 'c_192',
  reg_sa_n: 'c_076',
  reg_sa_s: 'c_032',
  reg_me: 'c_792',
  reg_nafr: 'c_818',
  reg_wafr: 'c_566',
  reg_eafr: 'c_710',
  reg_mg: 'reg_mg',
  reg_casia: 'c_398',
  reg_in: 'reg_in',
  reg_cn: 'reg_cn',
  reg_jp: 'reg_jp',
  reg_sea: 'c_360',
  reg_au: 'reg_au',
  reg_nz: 'reg_nz',
};

const GERMAN_NAMES: Record<string, string> = {
  '276': 'Deutschland',
  '040': 'Österreich',
  '756': 'Schweiz',
  '438': 'Liechtenstein',
  '250': 'Frankreich',
  '056': 'Belgien',
  '528': 'Niederlande',
  '442': 'Luxemburg',
  '492': 'Monaco',
  '380': 'Italien',
  '724': 'Spanien',
  '620': 'Portugal',
  '020': 'Andorra',
  '826': 'Vereinigtes Königreich',
  '372': 'Irland',
  '208': 'Dänemark',
  '578': 'Norwegen',
  '752': 'Schweden',
  '246': 'Finnland',
  '352': 'Island',
  '616': 'Polen',
  '203': 'Tschechien',
  '703': 'Slowakei',
  '348': 'Ungarn',
  '642': 'Rumänien',
  '100': 'Bulgarien',
  '300': 'Griechenland',
  '191': 'Kroatien',
  '705': 'Slowenien',
  '688': 'Serbien',
  '070': 'Bosnien & Herzegowina',
  '499': 'Montenegro',
  '008': 'Albanien',
  '807': 'Nordmazedonien',
  '498': 'Moldau',
  '804': 'Ukraine',
  '112': 'Belarus',
  '440': 'Litauen',
  '428': 'Lettland',
  '233': 'Estland',
  '196': 'Zypern',
  '643': 'Russland',
  '304': 'Grönland',
  '124': 'Kanada',
  '840': 'USA',
  '484': 'Mexiko',
  '192': 'Kuba',
  '076': 'Brasilien',
  '032': 'Argentinien',
  '152': 'Chile',
  '170': 'Kolumbien',
  '604': 'Peru',
  '862': 'Venezuela',
  '218': 'Ecuador',
  '068': 'Bolivien',
  '600': 'Paraguay',
  '858': 'Uruguay',
  '792': 'Türkei',
  '682': 'Saudi-Arabien',
  '364': 'Iran',
  '368': 'Irak',
  '376': 'Israel',
  '784': 'Ver. Arabische Emirate',
  '818': 'Ägypten',
  '504': 'Marokko',
  '012': 'Algerien',
  '788': 'Tunesien',
  '434': 'Libyen',
  '566': 'Nigeria',
  '288': 'Ghana',
  '384': 'Elfenbeinküste',
  '686': 'Senegal',
  '231': 'Äthiopien',
  '404': 'Kenia',
  '834': 'Tansania',
  '710': 'Südafrika',
  '450': 'Madagaskar',
  '180': 'DR Kongo',
  '024': 'Angola',
  '516': 'Namibia',
  '072': 'Botswana',
  '508': 'Mosambik',
  '716': 'Simbabwe',
  '894': 'Sambia',
  '398': 'Kasachstan',
  '860': 'Usbekistan',
  '356': 'Indien',
  '586': 'Pakistan',
  '050': 'Bangladesch',
  '144': 'Sri Lanka',
  '524': 'Nepal',
  '004': 'Afghanistan',
  '156': 'China',
  '496': 'Mongolei',
  '410': 'Südkorea',
  '408': 'Nordkorea',
  '158': 'Taiwan',
  '392': 'Japan',
  '360': 'Indonesien',
  '764': 'Thailand',
  '704': 'Vietnam',
  '458': 'Malaysia',
  '608': 'Philippinen',
  '104': 'Myanmar',
  '116': 'Kambodscha',
  '418': 'Laos',
  '036': 'Australien',
  '554': 'Neuseeland',
  '598': 'Papua-Neuguinea',
  '760': 'Syrien',
  '400': 'Jordanien',
  '887': 'Jemen',
  '512': 'Oman',
  '729': 'Sudan',
  '728': 'Südsudan',
  '706': 'Somalia',
  '120': 'Kamerun',
  '148': 'Tschad',
  '562': 'Niger',
  '466': 'Mali',
  '478': 'Mauretanien',
  '320': 'Guatemala',
  '340': 'Honduras',
  '558': 'Nicaragua',
  '188': 'Costa Rica',
  '591': 'Panama',
  '332': 'Haiti',
  '214': 'Dominikanische Republik',
  '388': 'Jamaika',
  '630': 'Puerto Rico',
  '051': 'Armenien',
  '268': 'Georgien',
  '031': 'Aserbaidschan',
  '795': 'Turkmenistan',
  '417': 'Kirgisistan',
  '762': 'Tadschikistan',
  '308': 'Grenada',
  '470': 'Malta',
  '242': 'Fidschi',
  '090': 'Salomonen',
  '548': 'Vanuatu',
  '084': 'Belize',
  '222': 'El Salvador',
  '328': 'Guyana',
  '740': 'Suriname',
};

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

function ringToTexEdges(ring: Position[], out: EdgeSeg[]): void {
  for (let i = 0; i < ring.length - 1; i++) {
    const [lon1, lat1] = ring[i];
    const [lon2, lat2] = ring[i + 1];
    if (Math.abs(lon2 - lon1) > 180) continue;
    const x1 = ((lon1 + 180) / 360) * TEX_W;
    const y1 = ((90 - lat1) / 180) * TEX_H;
    const x2 = ((lon2 + 180) / 360) * TEX_W;
    const y2 = ((90 - lat2) / 180) * TEX_H;
    if (y1 === y2) continue;
    out.push(y1 < y2 ? { x1, y1, x2, y2 } : { x1: x2, y1: y2, x2: x1, y2: y1 });
  }
}

function countryIdForIso(iso3: string): string {
  return CANONICAL_ISO_TO_ID[iso3] ?? `c_${iso3}`;
}

function main() {
  const rootDir = process.cwd();
  const countriesTopoPath = path.join(rootDir, 'public/map/countries-50m.json');
  const popPath = path.join(rootDir, 'public/map/population.bin');
  const terrainPath = path.join(rootDir, 'public/map/terrain_mask.bin');
  const metaPath = path.join(rootDir, 'src/data/synergies_and_tags.json');
  const hubsPath = path.join(rootDir, 'public/map/transport_hubs.json');
  const outSimPath = path.join(rootDir, 'src/data/countries_sim.json');
  const outMaskPath = path.join(rootDir, 'public/map/region_mask.bin');

  const topo = JSON.parse(fs.readFileSync(countriesTopoPath, 'utf8')) as Topology<{
    countries: GeometryCollection<{ name?: string }>;
  }>;
  const fc = feature(topo, topo.objects.countries) as unknown as FeatureCollection<
    Geometry,
    { name?: string }
  >;

  const popBuf = fs.readFileSync(popPath);
  const pop720 = new Uint8Array(popBuf.buffer, popBuf.byteOffset, popBuf.byteLength);
  const terrainBuf = fs.readFileSync(terrainPath);
  const terrain720 = new Uint8Array(terrainBuf.buffer, terrainBuf.byteOffset, terrainBuf.byteLength);

  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as { regions: RegionData[] };
  const templateById = new Map<string, RegionData>();
  for (const r of meta.regions) {
    templateById.set(r.id, r);
  }
  const defaultTemplate = templateById.get('reg_de')!;

  // Rasterize each country (excluding Antarctica) onto Int16Array(TEX_SIZE) with feature index
  const featGrid = new Int16Array(TEX_SIZE);
  featGrid.fill(-1);

  interface RawCountryInfo {
    featIdx: number;
    iso3: string;
    countryId: string;
    name: string;
    templateId: string;
    isCanonical: boolean;
    polys: Position[][][];
    centroidLon: number;
    centroidLat: number;
  }

  const computePolygonCentroid = (polys: Position[][][]): { lon: number; lat: number } => {
    let sLon = 0;
    let sLat = 0;
    let count = 0;
    for (const poly of polys) {
      const ring = poly[0];
      if (!ring || ring.length === 0) continue;
      const limit = ring.length > 1 ? ring.length - 1 : ring.length;
      for (let j = 0; j < limit; j++) {
        sLon += ring[j][0];
        sLat += ring[j][1];
        count++;
      }
    }
    return count > 0 ? { lon: sLon / count, lat: sLat / count } : { lon: 10.5, lat: 50.8 };
  };

  const rawCountries: RawCountryInfo[] = [];

  for (let i = 0; i < fc.features.length; i++) {
    const f = fc.features[i];
    const iso3 = padIsoCode(f.id as string | number | undefined) || `u${String(i).padStart(2, '0')}`;
    const rawName = String(f.properties?.name ?? iso3).trim();
    if (iso3 === '010' || rawName.toLowerCase() === 'antarctica') continue;

    // Avoid duplicate IDs if Natural Earth ever has two geometries with identical ISO
    let safeIso = iso3;
    if (rawCountries.some((c) => c.iso3 === safeIso)) {
      continue;
    }

    const polys: Position[][][] = [];
    collectRingsFromGeometry(f.geometry, polys);

    const outerEdges: EdgeSeg[] = [];
    const holeEdges: EdgeSeg[] = [];
    for (const poly of polys) {
      if (poly[0]) ringToTexEdges(poly[0], outerEdges);
      for (let h = 1; h < poly.length; h++) {
        ringToTexEdges(poly[h], holeEdges);
      }
    }

    const featIdx = rawCountries.length;
    const countryId = countryIdForIso(safeIso);
    const templateId = LEGACY_ISO_TO_REGION[safeIso] ?? 'reg_de';
    const name = GERMAN_NAMES[safeIso] ?? rawName;
    const centroid = computePolygonCentroid(polys);
    rawCountries.push({
      featIdx,
      iso3: safeIso,
      countryId,
      name,
      templateId,
      isCanonical: Boolean(CANONICAL_ISO_TO_ID[safeIso]),
      polys,
      centroidLon: centroid.lon,
      centroidLat: centroid.lat,
    });

    const fillFeat = (edges: EdgeSeg[], val: number) => {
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
            const lon = ((tx + 0.5) / TEX_W) * 360 - 180;
            const lat = 90 - ((ty + 0.5) / TEX_H) * 180;
            // Exclave guard: don't paint French/Dutch/UK overseas islands in Americas/Pacific as mainland Europe
            if (val >= 0 && (safeIso === '250' || safeIso === '528' || safeIso === '826')) {
              if (lon < -35 || lon > 55 || lat < 22) continue;
            }
            if (val >= 0 && safeIso === '208' && lon < -15 && lat > 55) continue;
            featGrid[rowOff + tx] = val;
          }
        }
      }
    };

    fillFeat(outerEdges, featIdx);
    if (holeEdges.length > 0) {
      fillFeat(holeEdges, -1);
    }
  }

  // Gather pixel stats per raw country
  const pxCount = new Uint32Array(rawCountries.length);
  const popSum = new Float64Array(rawCountries.length);
  const sumX = new Float64Array(rawCountries.length);
  const sumY = new Float64Array(rawCountries.length);
  const hasCoast = new Uint8Array(rawCountries.length);

  for (let ty = 0; ty < TEX_H; ty++) {
    const rowOff = ty * TEX_W;
    const lat = 90 - ((ty + 0.5) / TEX_H) * 180;
    const areaWeight = Math.max(0.01, Math.cos((lat * Math.PI) / 180));
    for (let tx = 0; tx < TEX_W; tx++) {
      const fi = featGrid[rowOff + tx];
      if (fi < 0) continue;
      pxCount[fi]++;
      popSum[fi] += pop720[rowOff + tx] * areaWeight;
      sumX[fi] += ((tx + 0.5) / TEX_W) * 360 - 180;
      sumY[fi] += lat;
      if (terrain720[rowOff + tx] === 1) {
        hasCoast[fi] = 1;
      } else {
        const up = ty > 0 ? featGrid[(ty - 1) * TEX_W + tx] : -1;
        const dn = ty < TEX_H - 1 ? featGrid[(ty + 1) * TEX_W + tx] : -1;
        const lf = featGrid[rowOff + ((tx - 1 + TEX_W) % TEX_W)];
        const rt = featGrid[rowOff + ((tx + 1) % TEX_W)];
        if (up < 0 || dn < 0 || lf < 0 || rt < 0) {
          hasCoast[fi] = 1;
        }
      }
    }
  }

  // Keep ALL non-Antarctica countries (including microstates with 0 px on 720×360), capped at 254 (index 0..253, 255 = water)
  const candidates = rawCountries
    .slice()
    .sort((a, b) => {
      if (a.isCanonical !== b.isCanonical) return a.isCanonical ? -1 : 1;
      return pxCount[b.featIdx] - pxCount[a.featIdx];
    })
    .slice(0, 254);

  // Build final 0-based index mapping & write region_mask.bin
  const featToFinalIdx = new Int16Array(rawCountries.length);
  featToFinalIdx.fill(-1);
  candidates.forEach((c, finalIdx) => {
    featToFinalIdx[c.featIdx] = finalIdx;
  });

  const regionMask = new Uint8Array(TEX_SIZE);
  regionMask.fill(255);
  for (let i = 0; i < TEX_SIZE; i++) {
    const fi = featGrid[i];
    if (fi >= 0) {
      const fIdx = featToFinalIdx[fi];
      if (fIdx >= 0) regionMask[i] = fIdx;
    }
  }
  fs.writeFileSync(outMaskPath, regionMask);

  // Detect real land neighbor edges from the final 720×360 region_mask.bin
  const neighborSets: Array<Set<number>> = candidates.map(() => new Set<number>());
  for (let ty = 0; ty < TEX_H; ty++) {
    const rowOff = ty * TEX_W;
    for (let tx = 0; tx < TEX_W; tx++) {
      const a = regionMask[rowOff + tx];
      if (a >= candidates.length) continue;
      // Right neighbor (with horizontal wrap)
      const b = regionMask[rowOff + ((tx + 1) % TEX_W)];
      if (b < candidates.length && b !== a) {
        neighborSets[a].add(b);
        neighborSets[b].add(a);
      }
      // Down neighbor
      if (ty + 1 < TEX_H) {
        const c = regionMask[(ty + 1) * TEX_W + tx];
        if (c < candidates.length && c !== a) {
          neighborSets[a].add(c);
          neighborSets[c].add(a);
        }
      }
    }
  }

  // Link microstates (0 px on 720×360) to surrounding countries via centroid + 4-connected texel check
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (pxCount[c.featIdx] > 0) continue;
    const tx0 = Math.max(0, Math.min(TEX_W - 1, Math.floor(((c.centroidLon + 180) / 360) * TEX_W)));
    const ty0 = Math.max(0, Math.min(TEX_H - 1, Math.floor(((90 - c.centroidLat) / 180) * TEX_H)));
    const offsets: Array<[number, number]> = [
      [0, 0],
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const [dx, dy] of offsets) {
      const ty = ty0 + dy;
      if (ty < 0 || ty >= TEX_H) continue;
      const tx = ((tx0 + dx) % TEX_W + TEX_W) % TEX_W;
      const nb = regionMask[ty * TEX_W + tx];
      if (nb < candidates.length && nb !== i) {
        neighborSets[i].add(nb);
        neighborSets[nb].add(i);
      }
    }
  }

  // Build sparse LOD-6 hex override map for microstates & small countries (pxCount < 16 on 720×360)
  const microstateHexes: Record<string, string> = {};
  const cfg6 = HEX_LOD_CONFIGS[HEX_MAX_LOD];
  const smallCountries = candidates
    .filter((c) => pxCount[c.featIdx] < 16)
    // Paint larger small countries first so tiniest enclaves (e.g. Monaco/Vatican) win overlaps
    .sort((a, b) => pxCount[b.featIdx] - pxCount[a.featIdx]);

  for (const c of smallCountries) {
    let added = 0;
    const fillMicroRing = (ring: Position[], val: string | null) => {
      const n = ring.length;
      if (n < 3) return;
      const uLon = new Float64Array(n);
      uLon[0] = ring[0][0];
      let minY = latToMercatorY(ring[0][1]);
      let maxY = minY;
      for (let j = 1; j < n; j++) {
        let dl = ring[j][0] - ring[j - 1][0];
        while (dl > 180) dl -= 360;
        while (dl < -180) dl += 360;
        uLon[j] = uLon[j - 1] + dl;
        const y = latToMercatorY(ring[j][1]);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const edges: EdgeSeg[] = [];
      for (let j = 0; j < n - 1; j++) {
        const y1 = latToMercatorY(ring[j][1]);
        const y2 = latToMercatorY(ring[j + 1][1]);
        if (y1 === y2) continue;
        const x1 = ((uLon[j] + 180) / 360) * WORLD_W;
        const x2 = ((uLon[j + 1] + 180) / 360) * WORLD_W;
        edges.push(y1 < y2 ? { x1, y1, x2, y2 } : { x1: x2, y1: y2, x2: x1, y2: y1 });
      }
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
      if (edges.length === 0) return;

      const rowMin = Math.max(0, Math.floor((minY - HEX_ORIGIN_Y) / cfg6.rowH) - 1);
      const rowMax = Math.min(HEX_LOD6_ROWS - 1, Math.ceil((maxY - HEX_ORIGIN_Y) / cfg6.rowH) + 1);
      const xHits: number[] = [];
      for (let row = rowMin; row <= rowMax; row++) {
        const wy = HEX_ORIGIN_Y + (row + 0.5) * cfg6.rowH;
        xHits.length = 0;
        for (let eIdx = 0; eIdx < edges.length; eIdx++) {
          const e = edges[eIdx];
          if (wy >= e.y1 && wy < e.y2) {
            const t = (wy - e.y1) / (e.y2 - e.y1);
            xHits.push(e.x1 + t * (e.x2 - e.x1));
          }
        }
        if (xHits.length < 2 || (xHits.length & 1) !== 0) continue;
        xHits.sort((a, b) => a - b);
        const oddOffset = (row & 1) !== 0 ? 0.5 : 0;
        for (let p = 0; p + 1 < xHits.length; p += 2) {
          const cStart = Math.ceil(xHits[p] / cfg6.hexW - oddOffset);
          const cEnd = Math.floor(xHits[p + 1] / cfg6.hexW - oddOffset);
          for (let rawCol = cStart; rawCol <= cEnd; rawCol++) {
            const wCol = ((rawCol % HEX_LOD6_COLS) + HEX_LOD6_COLS) % HEX_LOD6_COLS;
            const key = `${wCol},${row}`;
            if (val === null) {
              if (microstateHexes[key] === c.countryId) delete microstateHexes[key];
            } else {
              microstateHexes[key] = val;
              added++;
            }
          }
        }
      }
    };

    for (const poly of c.polys) {
      if (poly[0]) fillMicroRing(poly[0], c.countryId);
      for (let h = 1; h < poly.length; h++) fillMicroRing(poly[h], null);
    }
    // Guarantee at least the centroid LOD-6 hex for sub-hex microstates (e.g. Monaco, Vatican)
    if (added === 0) {
      const h = lonLatToHex(c.centroidLon, c.centroidLat, HEX_MAX_LOD);
      microstateHexes[`${h.col},${h.row}`] = c.countryId;
    }
  }
  const outMicroHexPath = path.join(rootDir, 'public/map/microstate_hexes.json');
  fs.writeFileSync(outMicroHexPath, JSON.stringify(microstateHexes));
  console.log(
    `Wrote ${outMicroHexPath} (${Object.keys(microstateHexes).length} hexes for ${smallCountries.length} small countries, ${fs.statSync(outMicroHexPath).size} B)`
  );

  // Compute global population scale so total population across countries ≈ 8,000 Mio.
  let totalPopSum = 0;
  for (let i = 0; i < candidates.length; i++) {
    totalPopSum += popSum[candidates[i].featIdx];
  }
  const popScale = totalPopSum > 0 ? 8000 / totalPopSum : 1;

  // Map final regionId set & resolve template references cleanly
  const finalIdSet = new Set(candidates.map((c) => c.countryId));
  const mapLegacyRef = (legacyId: string): string | null => {
    if (finalIdSet.has(legacyId)) return legacyId;
    const rep = TEMPLATE_TO_REP_ID[legacyId];
    if (rep && finalIdSet.has(rep)) return rep;
    return null;
  };

  // Load transport hubs & update each hub's regionId to match the new country mask
  const hubs = JSON.parse(fs.readFileSync(hubsPath, 'utf8')) as Array<{
    id: string;
    name: string;
    kind: 'port' | 'airport';
    lon: number;
    lat: number;
    regionId: string;
  }>;

  const findNearestCountryIdx = (tx0: number, ty0: number): number => {
    for (let r = 0; r <= 12; r++) {
      for (let dy = -r; dy <= r; dy++) {
        const ty = ty0 + dy;
        if (ty < 0 || ty >= TEX_H) continue;
        for (let dx = -r; dx <= r; dx++) {
          const tx = ((tx0 + dx) % TEX_W + TEX_W) % TEX_W;
          const v = regionMask[ty * TEX_W + tx];
          if (v < candidates.length) return v;
        }
      }
    }
    return 0;
  };

  const portCountries = new Set<string>();
  const airportCountries = new Set<string>();
  for (const hub of hubs) {
    const tx = Math.max(0, Math.min(TEX_W - 1, Math.floor(((hub.lon + 180) / 360) * TEX_W)));
    const ty = Math.max(0, Math.min(TEX_H - 1, Math.floor(((90 - hub.lat) / 180) * TEX_H)));
    let idx = regionMask[ty * TEX_W + tx];
    if (idx >= candidates.length) idx = findNearestCountryIdx(tx, ty);
    hub.regionId = candidates[idx].countryId;
    if (hub.kind === 'port') portCountries.add(hub.regionId);
    else airportCountries.add(hub.regionId);
  }
  fs.writeFileSync(hubsPath, JSON.stringify(hubs, null, 2));

  // Sync file sizes in public/map/manifest.json so manifest integrity check passes
  const manifestPath = path.join(rootDir, 'public/map/manifest.json');
  if (fs.existsSync(manifestPath)) {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      layers: Array<{ file: string; byteSize?: number }>;
    };
    const hubsBytes = fs.statSync(hubsPath).size;
    const maskBytes = fs.statSync(outMaskPath).size;
    for (const layer of manifest.layers) {
      if (layer.file === 'transport_hubs.json') {
        layer.byteSize = hubsBytes;
      } else if (layer.file === 'region_mask.bin') {
        layer.byteSize = maskBytes;
      }
    }
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  }

  // Build RegionData[] + countryLonLat + isoToCountryId
  const regions: RegionData[] = [];
  const countryLonLat: Record<string, { lon: number; lat: number }> = {};
  const isoToCountryId: Record<string, string> = {};

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const tpl = templateById.get(c.templateId) ?? defaultTemplate;
    const nPx = pxCount[c.featIdx];
    const lon =
      nPx > 0
        ? Math.round((sumX[c.featIdx] / nPx) * 100) / 100
        : Math.round(c.centroidLon * 100) / 100;
    const lat =
      nPx > 0
        ? Math.round((sumY[c.featIdx] / nPx) * 100) / 100
        : Math.round(c.centroidLat * 100) / 100;
    const populationM =
      nPx > 0
        ? Math.max(0.5, Math.round(popSum[c.featIdx] * popScale * 10) / 10)
        : 0.1;

    const neighbors = Array.from(neighborSets[i])
      .map((ni) => candidates[ni].countryId)
      .filter((id) => id !== c.countryId);
    const isIsland = neighbors.length === 0;
    const hasPort =
      isIsland || hasCoast[c.featIdx] === 1 || portCountries.has(c.countryId);
    const hasAirport =
      c.isCanonical ||
      airportCountries.has(c.countryId) ||
      populationM >= 4 ||
      isIsland;

    const seaRoutes = hasPort
      ? Array.from(
          new Set(
            tpl.seaRoutes
              .map(mapLegacyRef)
              .filter((id): id is string => Boolean(id && id !== c.countryId))
          )
        )
      : [];
    const airRoutes = hasAirport
      ? Array.from(
          new Set(
            tpl.airRoutes
              .map(mapLegacyRef)
              .filter((id): id is string => Boolean(id && id !== c.countryId))
          )
        )
      : [];

    const region: RegionData = {
      id: c.countryId,
      name: c.name,
      continent: tpl.continent,
      climate: tpl.climate,
      wealth: tpl.wealth,
      populationM,
      fastFoodResistance: tpl.fastFoodResistance,
      baseRentEur: tpl.baseRentEur,
      isIsland,
      hasPort,
      hasAirport,
      neighbors,
      seaRoutes,
      airRoutes,
      mapCoords: {
        x: Math.round(((lon + 180) / 360) * WORLD_W),
        y: Math.round(((90 - lat) / 180) * WORLD_H),
      },
    };

    regions.push(region);
    countryLonLat[c.countryId] = { lon, lat };
    isoToCountryId[c.iso3] = c.countryId;
  }

  // Ensure symmetric sea/air connectivity for canonical island checks (no dead isolated countries)
  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    if (r.neighbors.length === 0 && r.seaRoutes.length === 0 && r.airRoutes.length === 0) {
      r.hasPort = true;
      r.hasAirport = true;
      r.seaRoutes = ['reg_uk', 'reg_us'].filter((id) => finalIdSet.has(id) && id !== r.id);
    }
  }

  fs.writeFileSync(
    outSimPath,
    JSON.stringify({ total: regions.length, regions, countryLonLat, isoToCountryId }, null, 2)
  );

  const de = regions.find((r) => r.id === 'reg_de');
  const ch = regions.find((r) => r.id === 'c_756');
  const at = regions.find((r) => r.id === 'c_040');
  const fr = regions.find((r) => r.id === 'reg_fr');
  const it = regions.find((r) => r.id === 'reg_it');
  console.log(`Baked ${regions.length} countries -> ${outSimPath}`);
  console.log(`Wrote ${outMaskPath} (${regionMask.byteLength} B, 0..${regions.length - 1}, 255=water)`);
  console.log(`Updated ${hubs.length} transport hubs -> ${hubsPath}`);
  console.log('Sample countries:');
  for (const s of [de, fr, it, ch, at]) {
    if (!s) continue;
    console.log(
      `  ${s.id} (${s.name}): pop=${s.populationM}M, island=${s.isIsland}, neighbors=[${s.neighbors.join(',')}]`
    );
  }
}

main();
