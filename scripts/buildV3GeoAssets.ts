import fs from 'node:fs';
import path from 'node:path';
import { REGIONS } from '../src/data';
import { getNearestRegionByLonLat } from '../src/data/regionIsoMap';
import { gridToLonLat, TEX_H, TEX_SIZE, TEX_W } from '../src/engine/mapProjection';

const MAP_DIR = path.resolve('public/map');
const MAPS_OUT_DIR = path.resolve('public/maps');

const REGION_INDEX = Object.fromEntries(REGIONS.map((r, i) => [r.id, i]));

interface OreHotspot {
  name: string;
  lon: number;
  lat: number;
  radiusDeg: number;
  intensity: number; // 0..1
}

// Real-world Iron/Steel, Copper/Cobalt, Lithium & Rare-Earth hotspots
const ORE_HOTSPOTS: OreHotspot[] = [
  // Iron / Steel
  { name: 'Pilbara (AU)', lon: 118.5, lat: -22.5, radiusDeg: 7.5, intensity: 1.0 },
  { name: 'Carajas (BR)', lon: -50.2, lat: -6.0, radiusDeg: 6.5, intensity: 0.96 },
  { name: 'Minas Gerais (BR)', lon: -43.5, lat: -20.0, radiusDeg: 6.0, intensity: 0.92 },
  { name: 'Kiruna (SE)', lon: 20.2, lat: 67.8, radiusDeg: 5.5, intensity: 0.94 },
  { name: 'Kursk (RU)', lon: 36.2, lat: 51.2, radiusDeg: 6.0, intensity: 0.9 },
  { name: 'Ural / Magnitogorsk (RU)', lon: 59.0, lat: 53.5, radiusDeg: 7.0, intensity: 0.92 },
  { name: 'Norilsk (RU)', lon: 88.2, lat: 69.3, radiusDeg: 6.0, intensity: 0.88 },
  { name: 'Mesabi / Superior (US/CA)', lon: -92.5, lat: 47.4, radiusDeg: 6.5, intensity: 0.84 },
  { name: 'Labrador (CA)', lon: -66.8, lat: 52.8, radiusDeg: 6.0, intensity: 0.82 },
  { name: 'Odisha (IN)', lon: 85.4, lat: 21.8, radiusDeg: 5.5, intensity: 0.86 },
  { name: 'Bushveld / Sishen (ZA)', lon: 23.0, lat: -27.7, radiusDeg: 6.0, intensity: 0.88 },
  // Lithium & Rare Earths
  { name: 'Anden Lithium-Dreieck (CL/AR/BO)', lon: -67.8, lat: -22.5, radiusDeg: 7.5, intensity: 1.0 },
  { name: 'Bayan Obo (CN)', lon: 109.9, lat: 41.8, radiusDeg: 7.0, intensity: 0.98 },
  { name: 'Jiangxi / Sichuan (CN)', lon: 114.9, lat: 25.8, radiusDeg: 6.5, intensity: 0.88 },
  { name: 'Katanga / Copperbelt (CD/ZM)', lon: 26.5, lat: -11.5, radiusDeg: 6.5, intensity: 0.96 },
  { name: 'Nevada / Clayton Valley (US)', lon: -117.6, lat: 37.8, radiusDeg: 5.0, intensity: 0.78 },
  { name: 'Greenbushes (AU)', lon: 116.0, lat: -33.8, radiusDeg: 4.5, intensity: 0.84 },
  { name: 'Ruhr / Erzgebirge (DE)', lon: 11.5, lat: 50.8, radiusDeg: 4.0, intensity: 0.52 },
  { name: 'Kasachstan / Rudny', lon: 63.1, lat: 52.9, radiusDeg: 6.0, intensity: 0.8 },
];

function distDeg(lon1: number, lat1: number, lon2: number, lat2: number): number {
  let dLon = Math.abs(lon1 - lon2);
  if (dLon > 180) dLon = 360 - dLon;
  const dLat = lat1 - lat2;
  const cosLat = Math.cos(((lat1 + lat2) * 0.5 * Math.PI) / 180);
  return Math.sqrt((dLon * cosLat) ** 2 + dLat ** 2);
}

function main() {
  const terrainPath = path.join(MAP_DIR, 'terrain_mask.bin');
  const regionPath = path.join(MAP_DIR, 'region_mask.bin');

  const terrain = new Uint8Array(fs.readFileSync(terrainPath));
  const regionMask = new Uint8Array(fs.readFileSync(regionPath));

  if (terrain.length !== TEX_SIZE || regionMask.length !== TEX_SIZE) {
    throw new Error(`Unexpected binary size: terrain=${terrain.length}, region=${regionMask.length}`);
  }

  // 1. Fix overseas exclaves in region_mask.bin (e.g. French Guiana / Caribbean assigned to reg_fr)
  const euroIds = new Set([
    'reg_fr',
    'reg_de',
    'reg_it',
    'reg_es',
    'reg_uk',
    'reg_scand',
    'reg_east_eu',
  ]);
  const euroIdxs = new Set(Array.from(euroIds).map((id) => REGION_INDEX[id]).filter((i) => i !== undefined));

  let fixedCells = 0;
  for (let gy = 0; gy < TEX_H; gy++) {
    for (let gx = 0; gx < TEX_W; gx++) {
      const idx = gy * TEX_W + gx;
      if (terrain[idx] === 0) continue;
      const rIdx = regionMask[idx];
      if (rIdx === 255 || rIdx >= REGIONS.length) continue;

      const { lon, lat } = gridToLonLat(gx, gy, TEX_W, TEX_H);

      if (euroIdxs.has(rIdx)) {
        const regId = REGIONS[rIdx].id;
        // French Guiana & overseas Caribbean/Indian/Pacific exclaves
        if (regId === 'reg_fr') {
          let newReg: string | null = null;
          if (lon < -40 && lat < 10) newReg = 'reg_sa_n';
          else if (lon < -40 && lat >= 10 && lat < 30) newReg = 'reg_car';
          else if (lon < -40 && lat >= 30) newReg = 'reg_ca';
          else if (lon > 35 && lat < 0) newReg = 'reg_mg';
          else if (lon > 130 || lon < -120) newReg = 'reg_nz';
          if (newReg && REGION_INDEX[newReg] !== undefined) {
            regionMask[idx] = REGION_INDEX[newReg];
            fixedCells++;
            continue;
          }
        }
        // Generic anti-exclave guard for any European region far outside Europe
        if (lon < -35 || lon > 55 || lat < 22) {
          const nearest = getNearestRegionByLonLat(lon, lat);
          if (nearest !== regId && REGION_INDEX[nearest] !== undefined) {
            regionMask[idx] = REGION_INDEX[nearest];
            fixedCells++;
          }
        }
      }
    }
  }

  fs.writeFileSync(regionPath, regionMask);
  console.log(`[v3 Geo] Patched region_mask.bin: fixed ${fixedCells} overseas exclave cells.`);

  // Verify French Guiana & Caribbean cells are no longer reg_fr
  const checkCoords = [
    { gx: 118, gy: 73, expected: 'reg_car' },
    { gx: 126, gy: 84, expected: 'reg_sa_n' },
    { gx: 126, gy: 85, expected: 'reg_sa_n' },
  ];
  for (const c of checkCoords) {
    const tx = Math.min(TEX_W - 1, c.gx * 2 + 1);
    const ty = Math.min(TEX_H - 1, c.gy * 2 + 1);
    const rIdx = regionMask[ty * TEX_W + tx];
    const regId = rIdx < REGIONS.length ? REGIONS[rIdx].id : null;
    console.log(`  Check (${c.gx},${c.gy}) -> ${regId} (expected ${c.expected})`);
  }

  // 2. Bake deterministic ore_deposits.bin (720x360)
  const ore = new Uint8Array(TEX_SIZE);
  for (let gy = 0; gy < TEX_H; gy++) {
    for (let gx = 0; gx < TEX_W; gx++) {
      const idx = gy * TEX_W + gx;
      if (terrain[idx] === 0) continue; // no deep ocean ore in base layer
      const { lon, lat } = gridToLonLat(gx, gy, TEX_W, TEX_H);
      let maxVal = 0;
      for (const spot of ORE_HOTSPOTS) {
        const d = distDeg(lon, lat, spot.lon, spot.lat);
        if (d < spot.radiusDeg) {
          const t = 1 - d / spot.radiusDeg;
          const v = spot.intensity * (t * t * (3 - 2 * t)); // smoothstep
          if (v > maxVal) maxVal = v;
        }
      }
      // Subtle deterministic mountain mineralization bonus
      if (terrain[idx] === 3 && maxVal < 0.25) {
        const hash = Math.abs(Math.sin(gx * 12.9898 + gy * 78.233) * 43758.5453) % 1;
        maxVal = Math.max(maxVal, 0.14 + hash * 0.18);
      }
      ore[idx] = Math.min(255, Math.round(maxVal * 255));
    }
  }
  const orePath = path.join(MAP_DIR, 'ore_deposits.bin');
  fs.writeFileSync(orePath, ore);
  console.log(`[v3 Geo] Wrote ore_deposits.bin (${ore.length} bytes).`);

  // Ensure public/maps exists for README & raster generator
  fs.mkdirSync(MAPS_OUT_DIR, { recursive: true });
  const readme = `# EPSG:4326 Weltkarten-Layer (2:1 Equirectangular)

Alle Dateien in diesem Ordner nutzen die exakte Projektion **EPSG:4326 (Plate Carrée)** mit Seitenverhältnis **2:1** (\`gx = lon + 180\`, \`gy = 90 - lat\`).
Sie liegen dadurch mit 0,00° Abweichung exakt deckungsgleich unter \`countries-50m.json\` und unseren 360×180-Simulationszellen.

## Enthalten (100 % offline, DSGVO-konform, kein API-Key)
- \`relief.webp\` – Taktik-Relief (Dark Shaded Relief)
- \`satellite.webp\` – Satelliten-Biom-Ansicht
- \`night.webp\` – Nachtlichter (Städte & Küsten bei Nacht)

## Optionales 4K-Upgrade (Drop-In Public Domain / CC0)
Diese generierten WebP-Dateien können jederzeit 1:1 durch 4096×2048 WebP-Versionen der folgenden Public-Domain-Quellen ersetzt werden:
1. Natural Earth II / Gray Shaded Relief (\`GRAY_HR_SR_W\` / \`NE2_HR_LC_SR_W\`) -> \`relief.webp\`
2. NASA Blue Marble Next Generation -> \`satellite.webp\`
3. NASA Black Marble 2016 (Earth at Night) -> \`night.webp\`
`;
  fs.writeFileSync(path.join(MAPS_OUT_DIR, 'README.md'), readme, 'utf8');
  console.log('[v3 Geo] Wrote public/maps/README.md.');
}

main();
