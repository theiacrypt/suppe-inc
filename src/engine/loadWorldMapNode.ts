/**
 * Node-only synchronous loader for Suppe Inc. v4.0 baked world map assets.
 * NEVER import this file from browser/UI code — use `loadWorldMapAssets()` from `./worldGrid`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { hydrateHexLandMask, hydrateHexLandPyramid } from './hexGrid';
import {
  hydrateWorldGridFromBuffers,
  type CityPoint,
  type LoadedWorldAssets,
  type MapManifest,
  type TransportHubsData,
} from './worldGrid';

function readUint8(filePath: string): Uint8Array {
  const buf = fs.readFileSync(filePath);
  return new Uint8Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

function readInt8(filePath: string): Int8Array {
  const buf = fs.readFileSync(filePath);
  return new Int8Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

function readJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
}

export function loadWorldMapAssetsSync(
  mapDir: string = path.resolve(process.cwd(), 'public/map')
): LoadedWorldAssets {
  const temps720: Int8Array[] = [];
  for (let m = 1; m <= 12; m++) {
    const fileName = `temp_${String(m).padStart(2, '0')}.bin`;
    temps720.push(readInt8(path.join(mapDir, fileName)));
  }

  const orePath = path.join(mapDir, 'ore_deposits.bin');
  const landLod6Path = path.join(mapDir, 'land_lod6.bin');
  const landPyramidPath = path.join(mapDir, 'land_pyramid.bin');
  const countryPath = path.join(mapDir, 'country_mask.bin');
  const hexCoastPath = path.join(mapDir, 'hex_coast_lod6.bin');
  const hexBordersPath = path.join(mapDir, 'hex_borders_lod6.bin');
  const regionLod6RlePath = path.join(mapDir, 'region_lod6_rle.bin');
  const hexRegionLoopsPath = path.join(mapDir, 'hex_region_loops_lod6.bin');
  const microstatePath = path.join(mapDir, 'microstate_hexes.json');
  const landLod6 = fs.existsSync(landLod6Path) ? readUint8(landLod6Path) : undefined;
  const landPyramid = fs.existsSync(landPyramidPath) ? readUint8(landPyramidPath) : undefined;
  const country720 = fs.existsSync(countryPath) ? readUint8(countryPath) : undefined;
  const hexCoastLod6 = fs.existsSync(hexCoastPath) ? readUint8(hexCoastPath) : undefined;
  const hexBordersLod6 = fs.existsSync(hexBordersPath) ? readUint8(hexBordersPath) : undefined;
  const regionLod6Rle = fs.existsSync(regionLod6RlePath) ? readUint8(regionLod6RlePath) : undefined;
  const hexRegionLoopsLod6 = fs.existsSync(hexRegionLoopsPath) ? readUint8(hexRegionLoopsPath) : undefined;
  const microstateHexes = fs.existsSync(microstatePath)
    ? readJson<Record<string, string>>(microstatePath)
    : undefined;
  const assets: LoadedWorldAssets = {
    terrain720: readUint8(path.join(mapDir, 'terrain_mask.bin')),
    region720: readUint8(path.join(mapDir, 'region_mask.bin')),
    population720: readUint8(path.join(mapDir, 'population.bin')),
    wealth720: readUint8(path.join(mapDir, 'wealth.bin')),
    competition720: readUint8(path.join(mapDir, 'competition_base.bin')),
    authority720: readUint8(path.join(mapDir, 'authorities_base.bin')),
    underworld720: readUint8(path.join(mapDir, 'underworld_base.bin')),
    guru720: readUint8(path.join(mapDir, 'guru_resonance.bin')),
    ore720: fs.existsSync(orePath) ? readUint8(orePath) : undefined,
    landLod6,
    landPyramid,
    country720,
    hexCoastLod6,
    hexBordersLod6,
    regionLod6Rle,
    hexRegionLoopsLod6,
    microstateHexes,
    temps720,
    manifest: readJson<MapManifest>(path.join(mapDir, 'manifest.json')),
    cities: readJson<CityPoint[]>(path.join(mapDir, 'cities_lod.json')),
    hubs: readJson<TransportHubsData>(path.join(mapDir, 'transport_hubs.json')),
  };

  hydrateWorldGridFromBuffers(assets);
  if (landPyramid && hydrateHexLandPyramid(landPyramid)) {
    // Hydrated baked multi-LOD pyramid
  } else if (landLod6) {
    hydrateHexLandMask(landLod6);
  }
  return assets;
}
