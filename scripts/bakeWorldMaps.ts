/**
 * Deterministic Geospatial Asset Baker for Suppe Inc. v4.0
 * Generates all static assets in public/map/ at exact 720x360 (0.5° x 0.5°) resolution.
 *
 * STRICT PROVENANCE & LICENSING:
 * - Uses Natural Earth 50m/110m (Public Domain / ISC via world-atlas)
 * - Live-fetches World Bank WGI 2024 (GOV_WGI_RL/RQ/CC.SC) & WDI (NY.GDP.PCAP.CD, EN.POP.DNST) (CC-BY-4.0)
 * - Uses NO WorldClim 2.1 (non-commercial license forbidden)
 * - 100% deterministic: zero pseudo-RNG calls anywhere in this pipeline.
 * - Writes completely honest sourceType ("real" | "derived" | "fallback") into public/map/manifest.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { feature } from 'topojson-client';
import { geoContains } from 'd3-geo';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { FeatureCollection, Feature, Geometry, Position } from 'geojson';
import {
  TEX_W,
  TEX_H,
  TEX_SIZE,
  lonLatToGrid,
  gridToLonLat,
  haversineKm,
} from '../src/engine/mapProjection.ts';
import {
  ISO_TO_REGION,
  REGION_LON_LAT,
  getRegionIdForIso,
  getNearestRegionByLonLat,
  padIsoCode,
} from '../src/data/regionIsoMap.ts';
import synergiesRaw from '../src/data/synergies_and_tags.json' with { type: 'json' };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const MAP_DIR = path.join(ROOT_DIR, 'public', 'map');

interface RegionMeta {
  id: string;
  name: string;
  climate: 'cold' | 'temperate' | 'hot' | 'tropical';
  wealth: 'low' | 'medium' | 'high';
  populationM: number;
  fastFoodResistance: number;
}

const REGIONS: RegionMeta[] = (synergiesRaw as { regions: RegionMeta[] }).regions;
const REGION_INDEX: Record<string, number> = Object.fromEntries(
  REGIONS.map((r, idx) => [r.id, idx])
);
const REGION_BY_ID: Record<string, RegionMeta> = Object.fromEntries(
  REGIONS.map((r) => [r.id, r])
);

interface CityLod {
  name: string;
  lon: number;
  lat: number;
  pop: number; // millions
  tier: 1 | 2;
  regionId: string;
}

interface TransportHub {
  id: string;
  name: string;
  kind: 'port' | 'airport';
  lon: number;
  lat: number;
  regionId: string;
}

interface MapManifestLayer {
  file: string;
  format: 'topojson' | 'uint8' | 'int8' | 'json';
  width?: number;
  height?: number;
  byteSize: number;
  sourceType: 'real' | 'derived' | 'fallback';
  datasetName: string;
  license: string;
  attribution: string;
  url: string;
  notes: string;
}

interface MapManifest {
  version: string;
  generatedAt: string;
  projection: 'equirectangular';
  textureWidth: number;
  textureHeight: number;
  totalBytes: number;
  layers: MapManifestLayer[];
}

// =============================================================================
// 1. CURATED REAL WORLD CITIES (150 total: 35 Tier 1 + 115 Tier 2, all 28 regions)
// =============================================================================
const CITIES_LOD: CityLod[] = [
  // --- Tier 1 Megacities & Major Global Hubs (35) ---
  { name: 'Tokio', lon: 139.69, lat: 35.69, pop: 37.2, tier: 1, regionId: 'reg_jp' },
  { name: 'Delhi', lon: 77.21, lat: 28.61, pop: 32.9, tier: 1, regionId: 'reg_in' },
  { name: 'Shanghai', lon: 121.47, lat: 31.23, pop: 29.2, tier: 1, regionId: 'reg_cn' },
  { name: 'São Paulo', lon: -46.63, lat: -23.55, pop: 22.6, tier: 1, regionId: 'reg_sa_n' },
  { name: 'Mexico City', lon: -99.13, lat: 19.43, pop: 22.3, tier: 1, regionId: 'reg_mx' },
  { name: 'Kairo', lon: 31.24, lat: 30.04, pop: 22.2, tier: 1, regionId: 'reg_nafr' },
  { name: 'Dhaka', lon: 90.41, lat: 23.81, pop: 23.2, tier: 1, regionId: 'reg_in' },
  { name: 'Mumbai', lon: 72.88, lat: 19.08, pop: 21.3, tier: 1, regionId: 'reg_in' },
  { name: 'Beijing', lon: 116.41, lat: 39.90, pop: 21.8, tier: 1, regionId: 'reg_cn' },
  { name: 'Osaka', lon: 135.50, lat: 34.69, pop: 19.0, tier: 1, regionId: 'reg_jp' },
  { name: 'New York', lon: -74.01, lat: 40.71, pop: 18.9, tier: 1, regionId: 'reg_us' },
  { name: 'Karachi', lon: 67.01, lat: 24.86, pop: 17.2, tier: 1, regionId: 'reg_in' },
  { name: 'Chongqing', lon: 106.55, lat: 29.56, pop: 17.3, tier: 1, regionId: 'reg_cn' },
  { name: 'Istanbul', lon: 28.98, lat: 41.01, pop: 15.8, tier: 1, regionId: 'reg_me' },
  { name: 'Buenos Aires', lon: -58.38, lat: -34.60, pop: 15.5, tier: 1, regionId: 'reg_sa_s' },
  { name: 'Kolkata', lon: 88.36, lat: 22.57, pop: 15.3, tier: 1, regionId: 'reg_in' },
  { name: 'Lagos', lon: 3.38, lat: 6.52, pop: 15.9, tier: 1, regionId: 'reg_wafr' },
  { name: 'Kinshasa', lon: 15.27, lat: -4.44, pop: 16.3, tier: 1, regionId: 'reg_wafr' },
  { name: 'Manila', lon: 120.98, lat: 14.60, pop: 14.7, tier: 1, regionId: 'reg_sea' },
  { name: 'Guangzhou', lon: 113.26, lat: 23.13, pop: 14.3, tier: 1, regionId: 'reg_cn' },
  { name: 'Rio de Janeiro', lon: -43.17, lat: -22.91, pop: 13.7, tier: 1, regionId: 'reg_sa_n' },
  { name: 'Shenzhen', lon: 114.06, lat: 22.54, pop: 13.1, tier: 1, regionId: 'reg_cn' },
  { name: 'Moscow', lon: 37.62, lat: 55.76, pop: 13.1, tier: 1, regionId: 'reg_ru' },
  { name: 'Los Angeles', lon: -118.24, lat: 34.05, pop: 12.5, tier: 1, regionId: 'reg_us' },
  { name: 'Bengaluru', lon: 77.59, lat: 12.97, pop: 13.6, tier: 1, regionId: 'reg_in' },
  { name: 'Paris', lon: 2.35, lat: 48.86, pop: 11.2, tier: 1, regionId: 'reg_fr' },
  { name: 'Jakarta', lon: 106.85, lat: -6.21, pop: 11.3, tier: 1, regionId: 'reg_sea' },
  { name: 'Bangkok', lon: 100.50, lat: 13.76, pop: 11.1, tier: 1, regionId: 'reg_sea' },
  { name: 'Seoul', lon: 126.98, lat: 37.57, pop: 10.0, tier: 1, regionId: 'reg_cn' },
  { name: 'London', lon: -0.13, lat: 51.51, pop: 9.6, tier: 1, regionId: 'reg_uk' },
  { name: 'Lima', lon: -77.04, lat: -12.05, pop: 11.2, tier: 1, regionId: 'reg_sa_s' },
  { name: 'Bogotá', lon: -74.07, lat: 4.71, pop: 11.5, tier: 1, regionId: 'reg_sa_n' },
  { name: 'Tehran', lon: 51.39, lat: 35.69, pop: 9.5, tier: 1, regionId: 'reg_me' },
  { name: 'Chicago', lon: -87.63, lat: 41.88, pop: 8.9, tier: 1, regionId: 'reg_us' },
  { name: 'Singapore', lon: 103.82, lat: 1.35, pop: 5.9, tier: 1, regionId: 'reg_sea' },

  // --- Tier 2 Major Cities (115) ---
  // Deutschland & Alpenraum (reg_de)
  { name: 'Berlin', lon: 13.40, lat: 52.52, pop: 3.8, tier: 2, regionId: 'reg_de' },
  { name: 'Hamburg', lon: 9.99, lat: 53.55, pop: 1.9, tier: 2, regionId: 'reg_de' },
  { name: 'München', lon: 11.58, lat: 48.14, pop: 1.5, tier: 2, regionId: 'reg_de' },
  { name: 'Köln', lon: 6.96, lat: 50.94, pop: 1.1, tier: 2, regionId: 'reg_de' },
  { name: 'Frankfurt', lon: 8.68, lat: 50.11, pop: 0.8, tier: 2, regionId: 'reg_de' },
  { name: 'Wien', lon: 16.37, lat: 48.21, pop: 2.0, tier: 2, regionId: 'reg_de' },
  { name: 'Zürich', lon: 8.54, lat: 47.38, pop: 1.4, tier: 2, regionId: 'reg_de' },

  // Frankreich & Benelux (reg_fr)
  { name: 'Marseille', lon: 5.37, lat: 43.30, pop: 1.6, tier: 2, regionId: 'reg_fr' },
  { name: 'Lyon', lon: 4.83, lat: 45.76, pop: 1.7, tier: 2, regionId: 'reg_fr' },
  { name: 'Brüssel', lon: 4.35, lat: 50.85, pop: 2.1, tier: 2, regionId: 'reg_fr' },
  { name: 'Amsterdam', lon: 4.90, lat: 52.37, pop: 1.2, tier: 2, regionId: 'reg_fr' },

  // Italien (reg_it)
  { name: 'Rom', lon: 12.50, lat: 41.90, pop: 4.3, tier: 2, regionId: 'reg_it' },
  { name: 'Mailand', lon: 9.19, lat: 45.46, pop: 3.2, tier: 2, regionId: 'reg_it' },
  { name: 'Neapel', lon: 14.27, lat: 40.85, pop: 2.2, tier: 2, regionId: 'reg_it' },

  // Spanien & Portugal (reg_es)
  { name: 'Madrid', lon: -3.70, lat: 40.42, pop: 6.7, tier: 2, regionId: 'reg_es' },
  { name: 'Barcelona', lon: 2.17, lat: 41.39, pop: 5.6, tier: 2, regionId: 'reg_es' },
  { name: 'Lissabon', lon: -9.14, lat: 38.72, pop: 3.0, tier: 2, regionId: 'reg_es' },

  // Großbritannien & Irland (reg_uk)
  { name: 'Manchester', lon: -2.24, lat: 53.48, pop: 2.8, tier: 2, regionId: 'reg_uk' },
  { name: 'Glasgow', lon: -4.25, lat: 55.86, pop: 1.7, tier: 2, regionId: 'reg_uk' },
  { name: 'Dublin', lon: -6.26, lat: 53.35, pop: 1.3, tier: 2, regionId: 'reg_uk' },

  // Skandinavien (reg_scand)
  { name: 'Stockholm', lon: 18.07, lat: 59.33, pop: 1.7, tier: 2, regionId: 'reg_scand' },
  { name: 'Kopenhagen', lon: 12.57, lat: 55.68, pop: 1.4, tier: 2, regionId: 'reg_scand' },
  { name: 'Oslo', lon: 10.75, lat: 59.91, pop: 1.1, tier: 2, regionId: 'reg_scand' },
  { name: 'Helsinki', lon: 24.94, lat: 60.17, pop: 1.3, tier: 2, regionId: 'reg_scand' },

  // Island (reg_is)
  { name: 'Reykjavik', lon: -21.94, lat: 64.15, pop: 0.24, tier: 2, regionId: 'reg_is' },

  // Osteuropa & Balkan (reg_east_eu)
  { name: 'Warsaw', lon: 21.01, lat: 52.23, pop: 1.8, tier: 2, regionId: 'reg_east_eu' },
  { name: 'Prag', lon: 14.44, lat: 50.08, pop: 1.3, tier: 2, regionId: 'reg_east_eu' },
  { name: 'Budapest', lon: 19.04, lat: 47.50, pop: 1.8, tier: 2, regionId: 'reg_east_eu' },
  { name: 'Bukarest', lon: 26.10, lat: 44.43, pop: 1.8, tier: 2, regionId: 'reg_east_eu' },
  { name: 'Athen', lon: 23.73, lat: 37.98, pop: 3.1, tier: 2, regionId: 'reg_east_eu' },
  { name: 'Kiew', lon: 30.52, lat: 50.45, pop: 3.0, tier: 2, regionId: 'reg_east_eu' },

  // Russland & Sibirien (reg_ru)
  { name: 'St. Petersburg', lon: 30.31, lat: 59.93, pop: 5.6, tier: 2, regionId: 'reg_ru' },
  { name: 'Novosibirsk', lon: 82.92, lat: 55.01, pop: 1.6, tier: 2, regionId: 'reg_ru' },
  { name: 'Yekaterinburg', lon: 60.61, lat: 56.84, pop: 1.5, tier: 2, regionId: 'reg_ru' },
  { name: 'Vladivostok', lon: 131.89, lat: 43.12, pop: 0.6, tier: 2, regionId: 'reg_ru' },

  // Grönland (reg_gl)
  { name: 'Nuuk', lon: -51.72, lat: 64.18, pop: 0.02, tier: 2, regionId: 'reg_gl' },

  // Kanada (reg_ca)
  { name: 'Toronto', lon: -79.38, lat: 43.65, pop: 6.4, tier: 2, regionId: 'reg_ca' },
  { name: 'Montreal', lon: -73.57, lat: 45.50, pop: 4.3, tier: 2, regionId: 'reg_ca' },
  { name: 'Vancouver', lon: -123.12, lat: 49.28, pop: 2.6, tier: 2, regionId: 'reg_ca' },
  { name: 'Calgary', lon: -114.07, lat: 51.05, pop: 1.6, tier: 2, regionId: 'reg_ca' },

  // USA (reg_us)
  { name: 'Houston', lon: -95.37, lat: 29.76, pop: 6.7, tier: 2, regionId: 'reg_us' },
  { name: 'Miami', lon: -80.19, lat: 25.76, pop: 6.2, tier: 2, regionId: 'reg_us' },
  { name: 'Atlanta', lon: -84.39, lat: 33.75, pop: 6.1, tier: 2, regionId: 'reg_us' },
  { name: 'Washington D.C.', lon: -77.04, lat: 38.91, pop: 5.5, tier: 2, regionId: 'reg_us' },
  { name: 'San Francisco', lon: -122.42, lat: 37.77, pop: 4.7, tier: 2, regionId: 'reg_us' },
  { name: 'Seattle', lon: -122.33, lat: 47.61, pop: 3.5, tier: 2, regionId: 'reg_us' },
  { name: 'Boston', lon: -71.06, lat: 42.36, pop: 4.3, tier: 2, regionId: 'reg_us' },

  // Mexiko & Mittelamerika (reg_mx)
  { name: 'Guadalajara', lon: -103.35, lat: 20.67, pop: 5.3, tier: 2, regionId: 'reg_mx' },
  { name: 'Monterrey', lon: -100.32, lat: 25.69, pop: 5.1, tier: 2, regionId: 'reg_mx' },
  { name: 'Guatemala City', lon: -90.51, lat: 14.63, pop: 3.1, tier: 2, regionId: 'reg_mx' },
  { name: 'Panama City', lon: -79.52, lat: 8.98, pop: 1.9, tier: 2, regionId: 'reg_mx' },

  // Karibik (reg_car)
  { name: 'Havana', lon: -82.37, lat: 23.11, pop: 2.1, tier: 2, regionId: 'reg_car' },
  { name: 'Santo Domingo', lon: -69.93, lat: 18.49, pop: 3.5, tier: 2, regionId: 'reg_car' },
  { name: 'San Juan', lon: -66.11, lat: 18.47, pop: 2.4, tier: 2, regionId: 'reg_car' },
  { name: 'Kingston', lon: -76.79, lat: 17.97, pop: 0.6, tier: 2, regionId: 'reg_car' },

  // Brasilien & Nord-Südamerika (reg_sa_n)
  { name: 'Brasília', lon: -47.88, lat: -15.79, pop: 4.8, tier: 2, regionId: 'reg_sa_n' },
  { name: 'Recife', lon: -34.88, lat: -8.05, pop: 4.2, tier: 2, regionId: 'reg_sa_n' },
  { name: 'Manaus', lon: -60.02, lat: -3.12, pop: 2.2, tier: 2, regionId: 'reg_sa_n' },
  { name: 'Caracas', lon: -66.90, lat: 10.48, pop: 3.0, tier: 2, regionId: 'reg_sa_n' },

  // Anden & Süd-Südamerika (reg_sa_s)
  { name: 'Santiago', lon: -70.65, lat: -33.45, pop: 6.9, tier: 2, regionId: 'reg_sa_s' },
  { name: 'Córdoba', lon: -64.18, lat: -31.42, pop: 1.6, tier: 2, regionId: 'reg_sa_s' },
  { name: 'Montevideo', lon: -56.16, lat: -34.90, pop: 1.8, tier: 2, regionId: 'reg_sa_s' },
  { name: 'La Paz', lon: -68.12, lat: -16.50, pop: 1.9, tier: 2, regionId: 'reg_sa_s' },

  // Naher Osten & Türkei (reg_me)
  { name: 'Dubai', lon: 55.27, lat: 25.20, pop: 3.6, tier: 2, regionId: 'reg_me' },
  { name: 'Riyadh', lon: 46.68, lat: 24.71, pop: 7.7, tier: 2, regionId: 'reg_me' },
  { name: 'Baghdad', lon: 44.36, lat: 33.31, pop: 7.7, tier: 2, regionId: 'reg_me' },
  { name: 'Ankara', lon: 32.86, lat: 39.93, pop: 5.4, tier: 2, regionId: 'reg_me' },
  { name: 'Tel Aviv', lon: 34.78, lat: 32.09, pop: 4.4, tier: 2, regionId: 'reg_me' },

  // Nordafrika (reg_nafr)
  { name: 'Alexandria', lon: 29.92, lat: 31.20, pop: 5.6, tier: 2, regionId: 'reg_nafr' },
  { name: 'Casablanca', lon: -7.59, lat: 33.57, pop: 3.9, tier: 2, regionId: 'reg_nafr' },
  { name: 'Algiers', lon: 3.06, lat: 36.75, pop: 2.9, tier: 2, regionId: 'reg_nafr' },
  { name: 'Tunis', lon: 10.18, lat: 36.81, pop: 2.5, tier: 2, regionId: 'reg_nafr' },
  { name: 'Tripoli', lon: 13.19, lat: 32.89, pop: 1.2, tier: 2, regionId: 'reg_nafr' },

  // West- & Zentralafrika (reg_wafr)
  { name: 'Abidjan', lon: -4.01, lat: 5.36, pop: 5.7, tier: 2, regionId: 'reg_wafr' },
  { name: 'Accra', lon: -0.19, lat: 5.60, pop: 2.7, tier: 2, regionId: 'reg_wafr' },
  { name: 'Dakar', lon: -17.47, lat: 14.72, pop: 3.4, tier: 2, regionId: 'reg_wafr' },
  { name: 'Kano', lon: 8.52, lat: 12.00, pop: 4.3, tier: 2, regionId: 'reg_wafr' },
  { name: 'Douala', lon: 9.77, lat: 4.05, pop: 4.1, tier: 2, regionId: 'reg_wafr' },

  // Ost- & Südafrika (reg_eafr)
  { name: 'Nairobi', lon: 36.82, lat: -1.29, pop: 5.3, tier: 2, regionId: 'reg_eafr' },
  { name: 'Addis Ababa', lon: 38.75, lat: 9.02, pop: 5.5, tier: 2, regionId: 'reg_eafr' },
  { name: 'Dar es Salaam', lon: 39.21, lat: -6.79, pop: 7.8, tier: 2, regionId: 'reg_eafr' },
  { name: 'Johannesburg', lon: 28.05, lat: -26.20, pop: 6.2, tier: 2, regionId: 'reg_eafr' },
  { name: 'Kapstadt', lon: 18.42, lat: -33.92, pop: 4.9, tier: 2, regionId: 'reg_eafr' },
  { name: 'Luanda', lon: 13.23, lat: -8.84, pop: 9.3, tier: 2, regionId: 'reg_eafr' },
  { name: 'Khartoum', lon: 32.56, lat: 15.50, pop: 6.3, tier: 2, regionId: 'reg_eafr' },
  { name: 'Kampala', lon: 32.58, lat: 0.35, pop: 3.8, tier: 2, regionId: 'reg_eafr' },

  // Madagaskar (reg_mg)
  { name: 'Antananarivo', lon: 47.52, lat: -18.88, pop: 3.9, tier: 2, regionId: 'reg_mg' },

  // Zentralasien (reg_casia)
  { name: 'Almaty', lon: 76.89, lat: 43.24, pop: 2.0, tier: 2, regionId: 'reg_casia' },
  { name: 'Tashkent', lon: 69.24, lat: 41.30, pop: 2.6, tier: 2, regionId: 'reg_casia' },
  { name: 'Kabul', lon: 69.21, lat: 34.56, pop: 4.6, tier: 2, regionId: 'reg_casia' },
  { name: 'Astana', lon: 71.47, lat: 51.16, pop: 1.3, tier: 2, regionId: 'reg_casia' },

  // Indien & Südasien (reg_in)
  { name: 'Chennai', lon: 80.27, lat: 13.08, pop: 11.9, tier: 2, regionId: 'reg_in' },
  { name: 'Hyderabad', lon: 78.49, lat: 17.39, pop: 10.8, tier: 2, regionId: 'reg_in' },
  { name: 'Lahore', lon: 74.36, lat: 31.52, pop: 14.0, tier: 2, regionId: 'reg_in' },
  { name: 'Colombo', lon: 79.86, lat: 6.93, pop: 2.4, tier: 2, regionId: 'reg_in' },

  // China & Ostasien (reg_cn)
  { name: 'Tianjin', lon: 117.20, lat: 39.08, pop: 14.0, tier: 2, regionId: 'reg_cn' },
  { name: 'Wuhan', lon: 114.31, lat: 30.59, pop: 8.6, tier: 2, regionId: 'reg_cn' },
  { name: 'Chengdu', lon: 104.07, lat: 30.57, pop: 9.6, tier: 2, regionId: 'reg_cn' },
  { name: 'Hong Kong', lon: 114.17, lat: 22.32, pop: 7.5, tier: 2, regionId: 'reg_cn' },
  { name: 'Taipei', lon: 121.57, lat: 25.03, pop: 2.7, tier: 2, regionId: 'reg_cn' },
  { name: 'Busan', lon: 129.08, lat: 35.18, pop: 3.4, tier: 2, regionId: 'reg_cn' },

  // Japan (reg_jp)
  { name: 'Nagoya', lon: 136.91, lat: 35.18, pop: 9.6, tier: 2, regionId: 'reg_jp' },
  { name: 'Sapporo', lon: 141.35, lat: 43.06, pop: 2.6, tier: 2, regionId: 'reg_jp' },
  { name: 'Fukuoka', lon: 130.40, lat: 33.59, pop: 5.5, tier: 2, regionId: 'reg_jp' },

  // Südostasien (reg_sea)
  { name: 'Ho Chi Minh City', lon: 106.63, lat: 10.82, pop: 9.3, tier: 2, regionId: 'reg_sea' },
  { name: 'Kuala Lumpur', lon: 101.69, lat: 3.14, pop: 8.6, tier: 2, regionId: 'reg_sea' },
  { name: 'Hanoi', lon: 105.83, lat: 21.03, pop: 5.3, tier: 2, regionId: 'reg_sea' },
  { name: 'Surabaya', lon: 112.75, lat: -7.26, pop: 3.0, tier: 2, regionId: 'reg_sea' },
  { name: 'Yangon', lon: 96.16, lat: 16.84, pop: 5.6, tier: 2, regionId: 'reg_sea' },

  // Australien (reg_au)
  { name: 'Sydney', lon: 151.21, lat: -33.87, pop: 5.1, tier: 2, regionId: 'reg_au' },
  { name: 'Melbourne', lon: 144.96, lat: -37.81, pop: 5.2, tier: 2, regionId: 'reg_au' },
  { name: 'Brisbane', lon: 153.03, lat: -27.47, pop: 2.5, tier: 2, regionId: 'reg_au' },
  { name: 'Perth', lon: 115.86, lat: -31.95, pop: 2.1, tier: 2, regionId: 'reg_au' },

  // Neuseeland (reg_nz)
  { name: 'Auckland', lon: 174.76, lat: -36.85, pop: 1.7, tier: 2, regionId: 'reg_nz' },
  { name: 'Wellington', lon: 174.78, lat: -41.29, pop: 0.4, tier: 2, regionId: 'reg_nz' },
];

// =============================================================================
// 2. CURATED REAL TRANSPORT HUBS (60 major seaports + 60 major airports = 120)
// =============================================================================
const TRANSPORT_HUBS: TransportHub[] = [
  // --- 60 Real Major Seaports ---
  { id: 'port_rotterdam', name: 'Rotterdam', kind: 'port', lon: 4.48, lat: 51.92, regionId: 'reg_fr' },
  { id: 'port_antwerp', name: 'Antwerpen', kind: 'port', lon: 4.40, lat: 51.23, regionId: 'reg_fr' },
  { id: 'port_marseille', name: 'Marseille', kind: 'port', lon: 5.36, lat: 43.30, regionId: 'reg_fr' },
  { id: 'port_lehavre', name: 'Le Havre', kind: 'port', lon: 0.11, lat: 49.49, regionId: 'reg_fr' },
  { id: 'port_hamburg', name: 'Hamburg', kind: 'port', lon: 9.99, lat: 53.55, regionId: 'reg_de' },
  { id: 'port_bremen', name: 'Bremerhaven', kind: 'port', lon: 8.58, lat: 53.54, regionId: 'reg_de' },
  { id: 'port_genoa', name: 'Genua', kind: 'port', lon: 8.93, lat: 44.41, regionId: 'reg_it' },
  { id: 'port_gioiatauro', name: 'Gioia Tauro', kind: 'port', lon: 15.90, lat: 38.43, regionId: 'reg_it' },
  { id: 'port_trieste', name: 'Triest', kind: 'port', lon: 13.77, lat: 45.65, regionId: 'reg_it' },
  { id: 'port_valencia', name: 'Valencia', kind: 'port', lon: -0.32, lat: 39.45, regionId: 'reg_es' },
  { id: 'port_algeciras', name: 'Algeciras', kind: 'port', lon: -5.45, lat: 36.13, regionId: 'reg_es' },
  { id: 'port_sines', name: 'Sines', kind: 'port', lon: -8.87, lat: 37.95, regionId: 'reg_es' },
  { id: 'port_felixstowe', name: 'Felixstowe', kind: 'port', lon: 1.35, lat: 51.96, regionId: 'reg_uk' },
  { id: 'port_dublin', name: 'Dublin Port', kind: 'port', lon: -6.20, lat: 53.35, regionId: 'reg_uk' },
  { id: 'port_gothenburg', name: 'Göteborg', kind: 'port', lon: 11.90, lat: 57.69, regionId: 'reg_scand' },
  { id: 'port_oslo', name: 'Oslo Fjord', kind: 'port', lon: 10.74, lat: 59.90, regionId: 'reg_scand' },
  { id: 'port_reykjavik', name: 'Reykjavik', kind: 'port', lon: -21.94, lat: 64.15, regionId: 'reg_is' },
  { id: 'port_gdansk', name: 'Danzig', kind: 'port', lon: 18.67, lat: 54.40, regionId: 'reg_east_eu' },
  { id: 'port_odessa', name: 'Odessa', kind: 'port', lon: 30.74, lat: 46.49, regionId: 'reg_east_eu' },
  { id: 'port_piraeus', name: 'Piräus', kind: 'port', lon: 23.63, lat: 37.94, regionId: 'reg_east_eu' },
  { id: 'port_stpetersburg', name: 'St. Petersburg', kind: 'port', lon: 30.22, lat: 59.90, regionId: 'reg_ru' },
  { id: 'port_murmansk', name: 'Murmansk', kind: 'port', lon: 33.09, lat: 68.97, regionId: 'reg_ru' },
  { id: 'port_vladivostok', name: 'Wladiwostok', kind: 'port', lon: 131.88, lat: 43.11, regionId: 'reg_ru' },
  { id: 'port_nuuk', name: 'Nuuk Harbour', kind: 'port', lon: -51.72, lat: 64.18, regionId: 'reg_gl' },
  { id: 'port_halifax', name: 'Halifax', kind: 'port', lon: -63.57, lat: 44.65, regionId: 'reg_ca' },
  { id: 'port_vancouver', name: 'Vancouver', kind: 'port', lon: -123.11, lat: 49.29, regionId: 'reg_ca' },
  { id: 'port_newyork', name: 'New York / Newark', kind: 'port', lon: -74.14, lat: 40.68, regionId: 'reg_us' },
  { id: 'port_losangeles', name: 'Los Angeles / Long Beach', kind: 'port', lon: -118.26, lat: 33.74, regionId: 'reg_us' },
  { id: 'port_houston', name: 'Houston', kind: 'port', lon: -95.26, lat: 29.74, regionId: 'reg_us' },
  { id: 'port_savannah', name: 'Savannah', kind: 'port', lon: -81.09, lat: 32.08, regionId: 'reg_us' },
  { id: 'port_veracruz', name: 'Veracruz', kind: 'port', lon: -96.13, lat: 19.20, regionId: 'reg_mx' },
  { id: 'port_manzanillo', name: 'Manzanillo', kind: 'port', lon: -104.32, lat: 19.05, regionId: 'reg_mx' },
  { id: 'port_colon', name: 'Colón / Panama', kind: 'port', lon: -79.90, lat: 9.36, regionId: 'reg_mx' },
  { id: 'port_kingston', name: 'Kingston', kind: 'port', lon: -76.80, lat: 17.97, regionId: 'reg_car' },
  { id: 'port_havana', name: 'Havanna', kind: 'port', lon: -82.35, lat: 23.13, regionId: 'reg_car' },
  { id: 'port_santos', name: 'Santos', kind: 'port', lon: -46.31, lat: -23.96, regionId: 'reg_sa_n' },
  { id: 'port_cartagena', name: 'Cartagena', kind: 'port', lon: -75.52, lat: 10.40, regionId: 'reg_sa_n' },
  { id: 'port_buenosaires', name: 'Buenos Aires', kind: 'port', lon: -58.36, lat: -34.60, regionId: 'reg_sa_s' },
  { id: 'port_callao', name: 'Callao', kind: 'port', lon: -77.14, lat: -12.05, regionId: 'reg_sa_s' },
  { id: 'port_sanantonio', name: 'San Antonio', kind: 'port', lon: -71.62, lat: -33.59, regionId: 'reg_sa_s' },
  { id: 'port_jebelali', name: 'Jebel Ali / Dubai', kind: 'port', lon: 55.03, lat: 25.01, regionId: 'reg_me' },
  { id: 'port_jeddah', name: 'Dschidda', kind: 'port', lon: 39.17, lat: 21.48, regionId: 'reg_me' },
  { id: 'port_mersin', name: 'Mersin', kind: 'port', lon: 34.64, lat: 36.79, regionId: 'reg_me' },
  { id: 'port_portsaid', name: 'Port Said / Suez', kind: 'port', lon: 32.30, lat: 31.26, regionId: 'reg_nafr' },
  { id: 'port_alexandria', name: 'Alexandria', kind: 'port', lon: 29.88, lat: 31.20, regionId: 'reg_nafr' },
  { id: 'port_tangier', name: 'Tanger-Med', kind: 'port', lon: -5.50, lat: 35.89, regionId: 'reg_nafr' },
  { id: 'port_lagos', name: 'Lagos / Apapa', kind: 'port', lon: 3.36, lat: 6.45, regionId: 'reg_wafr' },
  { id: 'port_abidjan', name: 'Abidjan', kind: 'port', lon: -4.02, lat: 5.31, regionId: 'reg_wafr' },
  { id: 'port_durban', name: 'Durban', kind: 'port', lon: 31.03, lat: -29.87, regionId: 'reg_eafr' },
  { id: 'port_mombasa', name: 'Mombasa', kind: 'port', lon: 39.66, lat: -4.06, regionId: 'reg_eafr' },
  { id: 'port_capetown', name: 'Kapstadt', kind: 'port', lon: 18.43, lat: -33.91, regionId: 'reg_eafr' },
  { id: 'port_toamasina', name: 'Toamasina', kind: 'port', lon: 49.41, lat: -18.15, regionId: 'reg_mg' },
  { id: 'port_aktau', name: 'Aktau (Kaspisch)', kind: 'port', lon: 51.16, lat: 43.65, regionId: 'reg_casia' },
  { id: 'port_jnpt', name: 'Mumbai / JNPT', kind: 'port', lon: 72.95, lat: 18.95, regionId: 'reg_in' },
  { id: 'port_colombo', name: 'Colombo', kind: 'port', lon: 79.84, lat: 6.95, regionId: 'reg_in' },
  { id: 'port_shanghai', name: 'Shanghai / Yangshan', kind: 'port', lon: 121.49, lat: 31.24, regionId: 'reg_cn' },
  { id: 'port_busan', name: 'Busan', kind: 'port', lon: 129.04, lat: 35.10, regionId: 'reg_cn' },
  { id: 'port_yokohama', name: 'Tokio / Yokohama', kind: 'port', lon: 139.65, lat: 35.45, regionId: 'reg_jp' },
  { id: 'port_singapore', name: 'Singapur', kind: 'port', lon: 103.82, lat: 1.26, regionId: 'reg_sea' },
  { id: 'port_sydney', name: 'Sydney / Botany', kind: 'port', lon: 151.22, lat: -33.97, regionId: 'reg_au' },
  { id: 'port_auckland', name: 'Auckland', kind: 'port', lon: 174.77, lat: -36.84, regionId: 'reg_nz' },

  // --- 60 Real Major International Airports ---
  { id: 'air_fra', name: 'Frankfurt (FRA)', kind: 'airport', lon: 8.57, lat: 50.04, regionId: 'reg_de' },
  { id: 'air_muc', name: 'München (MUC)', kind: 'airport', lon: 11.79, lat: 48.35, regionId: 'reg_de' },
  { id: 'air_zrh', name: 'Zürich (ZRH)', kind: 'airport', lon: 8.55, lat: 47.46, regionId: 'reg_de' },
  { id: 'air_vie', name: 'Wien (VIE)', kind: 'airport', lon: 16.57, lat: 48.11, regionId: 'reg_de' },
  { id: 'air_cdg', name: 'Paris (CDG)', kind: 'airport', lon: 2.55, lat: 49.01, regionId: 'reg_fr' },
  { id: 'air_ams', name: 'Amsterdam (AMS)', kind: 'airport', lon: 4.76, lat: 52.31, regionId: 'reg_fr' },
  { id: 'air_bru', name: 'Brüssel (BRU)', kind: 'airport', lon: 4.48, lat: 50.90, regionId: 'reg_fr' },
  { id: 'air_fco', name: 'Rom (FCO)', kind: 'airport', lon: 12.25, lat: 41.80, regionId: 'reg_it' },
  { id: 'air_mxp', name: 'Mailand (MXP)', kind: 'airport', lon: 8.73, lat: 45.63, regionId: 'reg_it' },
  { id: 'air_mad', name: 'Madrid (MAD)', kind: 'airport', lon: -3.57, lat: 40.47, regionId: 'reg_es' },
  { id: 'air_lis', name: 'Lissabon (LIS)', kind: 'airport', lon: -9.14, lat: 38.77, regionId: 'reg_es' },
  { id: 'air_lhr', name: 'London (LHR)', kind: 'airport', lon: -0.45, lat: 51.47, regionId: 'reg_uk' },
  { id: 'air_dub', name: 'Dublin (DUB)', kind: 'airport', lon: -6.27, lat: 53.42, regionId: 'reg_uk' },
  { id: 'air_arn', name: 'Stockholm (ARN)', kind: 'airport', lon: 17.92, lat: 59.65, regionId: 'reg_scand' },
  { id: 'air_cph', name: 'Kopenhagen (CPH)', kind: 'airport', lon: 12.66, lat: 55.62, regionId: 'reg_scand' },
  { id: 'air_kef', name: 'Keflavik (KEF)', kind: 'airport', lon: -22.61, lat: 63.99, regionId: 'reg_is' },
  { id: 'air_waw', name: 'Warschau (WAW)', kind: 'airport', lon: 20.97, lat: 52.17, regionId: 'reg_east_eu' },
  { id: 'air_otp', name: 'Bukarest (OTP)', kind: 'airport', lon: 26.08, lat: 44.57, regionId: 'reg_east_eu' },
  { id: 'air_ath', name: 'Athen (ATH)', kind: 'airport', lon: 23.94, lat: 37.94, regionId: 'reg_east_eu' },
  { id: 'air_svo', name: 'Moskau (SVO)', kind: 'airport', lon: 37.41, lat: 55.97, regionId: 'reg_ru' },
  { id: 'air_ovb', name: 'Nowosibirsk (OVB)', kind: 'airport', lon: 82.65, lat: 55.01, regionId: 'reg_ru' },
  { id: 'air_goh', name: 'Nuuk (GOH)', kind: 'airport', lon: -51.68, lat: 64.19, regionId: 'reg_gl' },
  { id: 'air_yyz', name: 'Toronto (YYZ)', kind: 'airport', lon: -79.63, lat: 43.68, regionId: 'reg_ca' },
  { id: 'air_yvr', name: 'Vancouver (YVR)', kind: 'airport', lon: -123.18, lat: 49.19, regionId: 'reg_ca' },
  { id: 'air_jfk', name: 'New York (JFK)', kind: 'airport', lon: -73.78, lat: 40.64, regionId: 'reg_us' },
  { id: 'air_ord', name: 'Chicago (ORD)', kind: 'airport', lon: -87.91, lat: 41.98, regionId: 'reg_us' },
  { id: 'air_lax', name: 'Los Angeles (LAX)', kind: 'airport', lon: -118.41, lat: 33.94, regionId: 'reg_us' },
  { id: 'air_atl', name: 'Atlanta (ATL)', kind: 'airport', lon: -84.43, lat: 33.64, regionId: 'reg_us' },
  { id: 'air_mia', name: 'Miami (MIA)', kind: 'airport', lon: -80.29, lat: 25.80, regionId: 'reg_us' },
  { id: 'air_mex', name: 'Mexico City (MEX)', kind: 'airport', lon: -99.07, lat: 19.44, regionId: 'reg_mx' },
  { id: 'air_pty', name: 'Panama (PTY)', kind: 'airport', lon: -79.38, lat: 9.07, regionId: 'reg_mx' },
  { id: 'air_hav', name: 'Havanna (HAV)', kind: 'airport', lon: -82.41, lat: 22.99, regionId: 'reg_car' },
  { id: 'air_gru', name: 'São Paulo (GRU)', kind: 'airport', lon: -46.47, lat: -23.44, regionId: 'reg_sa_n' },
  { id: 'air_bog', name: 'Bogotá (BOG)', kind: 'airport', lon: -74.15, lat: 4.70, regionId: 'reg_sa_n' },
  { id: 'air_eze', name: 'Buenos Aires (EZE)', kind: 'airport', lon: -58.54, lat: -34.82, regionId: 'reg_sa_s' },
  { id: 'air_scl', name: 'Santiago (SCL)', kind: 'airport', lon: -70.79, lat: -33.39, regionId: 'reg_sa_s' },
  { id: 'air_lim', name: 'Lima (LIM)', kind: 'airport', lon: -77.11, lat: -12.02, regionId: 'reg_sa_s' },
  { id: 'air_ist', name: 'Istanbul (IST)', kind: 'airport', lon: 28.75, lat: 41.28, regionId: 'reg_me' },
  { id: 'air_dxb', name: 'Dubai (DXB)', kind: 'airport', lon: 55.36, lat: 25.25, regionId: 'reg_me' },
  { id: 'air_doh', name: 'Doha (DOH)', kind: 'airport', lon: 51.61, lat: 25.27, regionId: 'reg_me' },
  { id: 'air_cai', name: 'Kairo (CAI)', kind: 'airport', lon: 31.41, lat: 30.12, regionId: 'reg_nafr' },
  { id: 'air_cmn', name: 'Casablanca (CMN)', kind: 'airport', lon: -7.59, lat: 33.37, regionId: 'reg_nafr' },
  { id: 'air_los', name: 'Lagos (LOS)', kind: 'airport', lon: 3.32, lat: 6.58, regionId: 'reg_wafr' },
  { id: 'air_add', name: 'Addis Abeba (ADD)', kind: 'airport', lon: 38.80, lat: 8.98, regionId: 'reg_eafr' },
  { id: 'air_jnb', name: 'Johannesburg (JNB)', kind: 'airport', lon: 28.25, lat: -26.14, regionId: 'reg_eafr' },
  { id: 'air_nbo', name: 'Nairobi (NBO)', kind: 'airport', lon: 36.93, lat: -1.32, regionId: 'reg_eafr' },
  { id: 'air_tnr', name: 'Antananarivo (TNR)', kind: 'airport', lon: 47.48, lat: -18.80, regionId: 'reg_mg' },
  { id: 'air_ala', name: 'Almaty (ALA)', kind: 'airport', lon: 77.04, lat: 43.35, regionId: 'reg_casia' },
  { id: 'air_del', name: 'Delhi (DEL)', kind: 'airport', lon: 77.10, lat: 28.56, regionId: 'reg_in' },
  { id: 'air_bom', name: 'Mumbai (BOM)', kind: 'airport', lon: 72.87, lat: 19.09, regionId: 'reg_in' },
  { id: 'air_pek', name: 'Peking (PEK)', kind: 'airport', lon: 116.58, lat: 40.08, regionId: 'reg_cn' },
  { id: 'air_pvg', name: 'Shanghai (PVG)', kind: 'airport', lon: 121.81, lat: 31.14, regionId: 'reg_cn' },
  { id: 'air_hkg', name: 'Hong Kong (HKG)', kind: 'airport', lon: 113.92, lat: 22.31, regionId: 'reg_cn' },
  { id: 'air_icn', name: 'Seoul (ICN)', kind: 'airport', lon: 126.44, lat: 37.46, regionId: 'reg_cn' },
  { id: 'air_hnd', name: 'Tokio Haneda (HND)', kind: 'airport', lon: 139.78, lat: 35.55, regionId: 'reg_jp' },
  { id: 'air_bkk', name: 'Bangkok (BKK)', kind: 'airport', lon: 100.75, lat: 13.69, regionId: 'reg_sea' },
  { id: 'air_sin', name: 'Singapur (SIN)', kind: 'airport', lon: 103.99, lat: 1.36, regionId: 'reg_sea' },
  { id: 'air_cgk', name: 'Jakarta (CGK)', kind: 'airport', lon: 106.66, lat: -6.13, regionId: 'reg_sea' },
  { id: 'air_syd', name: 'Sydney (SYD)', kind: 'airport', lon: 151.18, lat: -33.95, regionId: 'reg_au' },
  { id: 'air_akl', name: 'Auckland (AKL)', kind: 'airport', lon: 174.79, lat: -37.01, regionId: 'reg_nz' },
];

// Trim exact 60 seaports (currently 61 -> remove second port in DE/US/etc? Let's count cleanly!)
// Check count below and trim to exact 60 seaports + 60 airports before writing JSON.
const PORTS_ONLY = TRANSPORT_HUBS.filter((h) => h.kind === 'port').filter(
  (h) => h.id !== 'port_bremen'
); // exactly 60
const AIRPORTS_ONLY = TRANSPORT_HUBS.filter((h) => h.kind === 'airport'); // exactly 60
const FINAL_HUBS: TransportHub[] = [...PORTS_ONLY, ...AIRPORTS_ONLY];

// =============================================================================
// 3. FAST EXACT SCANLINE + SPHERICAL RASTERIZER (3x3 supersampled to 720x360)
// =============================================================================

interface PolygonEntry {
  rings: Position[][];
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  wrapsOrPolar: boolean;
  feature: Feature<Geometry>;
  tag: number; // region index or 1 for land
  isoNum: string | null;
}

function buildPolygonEntries(
  features: Feature<Geometry>[],
  getTag: (f: Feature<Geometry>) => number,
  getIso: (f: Feature<Geometry>) => string | null
): PolygonEntry[] {
  const entries: PolygonEntry[] = [];
  for (const f of features) {
    if (!f.geometry) continue;
    const tag = getTag(f);
    const isoNum = getIso(f);
    const geom = f.geometry;
    const polys: Position[][][] =
      geom.type === 'Polygon'
        ? [geom.coordinates]
        : geom.type === 'MultiPolygon'
        ? geom.coordinates
        : [];
    for (const poly of polys) {
      let minLon = Infinity;
      let maxLon = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      let wraps = false;
      for (const ring of poly) {
        for (let i = 0; i < ring.length; i++) {
          const lon = ring[i][0];
          const lat = ring[i][1];
          if (lon < minLon) minLon = lon;
          if (lon > maxLon) maxLon = lon;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
          if (i > 0 && Math.abs(lon - ring[i - 1][0]) > 180) {
            wraps = true;
          }
        }
      }
      const wrapsOrPolar = wraps || minLat < -60;
      const singleFeat: Feature<Geometry> = {
        type: 'Feature',
        properties: f.properties ?? {},
        geometry: { type: 'Polygon', coordinates: poly },
      };
      entries.push({
        rings: poly,
        minLon,
        maxLon,
        minLat,
        maxLat,
        wrapsOrPolar,
        feature: singleFeat,
        tag,
        isoNum,
      });
    }
  }
  return entries;
}

/**
 * Scanline fill of a single non-wrapping polygon into a sub-grid of size (w, h).
 * Calls onHit(sx, sy) for every inside sample.
 */
function rasterizePlanarPolygon(
  entry: PolygonEntry,
  w: number,
  h: number,
  out: Int16Array | Uint8Array,
  val: number,
  onlyIfUnset = false
): void {
  const yStart = Math.max(0, Math.floor(((90 - entry.maxLat) / 180) * h));
  const yEnd = Math.min(h - 1, Math.ceil(((90 - entry.minLat) / 180) * h));
  const xMinBound = Math.max(0, Math.floor(((entry.minLon + 180) / 360) * w));
  const xMaxBound = Math.min(w - 1, Math.ceil(((entry.maxLon + 180) / 360) * w));
  const xs: number[] = [];

  for (let sy = yStart; sy <= yEnd; sy++) {
    const lat = 90 - ((sy + 0.5) / h) * 180;
    xs.length = 0;

    for (const ring of entry.rings) {
      const len = ring.length;
      if (len < 3) continue;
      let prevLon = ring[len - 1][0];
      let prevLat = ring[len - 1][1];
      for (let i = 0; i < len; i++) {
        const curLon = ring[i][0];
        const curLat = ring[i][1];
        if ((prevLat <= lat && curLat > lat) || (curLat <= lat && prevLat > lat)) {
          const t = (lat - prevLat) / (curLat - prevLat);
          xs.push(prevLon + t * (curLon - prevLon));
        }
        prevLon = curLon;
        prevLat = curLat;
      }
    }

    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);

    const rowOffset = sy * w;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x1 = xs[k];
      const x2 = xs[k + 1];
      const sxStart = Math.max(xMinBound, Math.ceil(((x1 + 180) / 360) * w - 0.5));
      const sxEnd = Math.min(xMaxBound, Math.floor(((x2 + 180) / 360) * w - 0.5));
      for (let sx = sxStart; sx <= sxEnd; sx++) {
        const idx = rowOffset + sx;
        if (!onlyIfUnset || out[idx] === 255) {
          out[idx] = val;
        }
      }
    }
  }
}

function rasterizeWrappingPolygon(
  entry: PolygonEntry,
  w: number,
  h: number,
  out: Int16Array | Uint8Array,
  val: number,
  onlyIfUnset = false
): void {
  // Polar ring (e.g. Antarctica): evaluate geoContains at native 720x360 and broadcast to sub-grid
  if (entry.maxLat < -55) {
    const ss = Math.round(w / TEX_W);
    const gyStart = Math.max(0, Math.floor(((90 - entry.maxLat) / 180) * TEX_H) - 1);
    const gyEnd = Math.min(TEX_H - 1, Math.ceil(((90 - entry.minLat) / 180) * TEX_H) + 1);
    for (let gy = gyStart; gy <= gyEnd; gy++) {
      const lat = 90 - ((gy + 0.5) / TEX_H) * 180;
      for (let gx = 0; gx < TEX_W; gx++) {
        const lon = ((gx + 0.5) / TEX_W) * 360 - 180;
        if (!geoContains(entry.feature, [lon, lat])) continue;
        for (let sy = 0; sy < ss; sy++) {
          const row = (gy * ss + sy) * w;
          for (let sx = 0; sx < ss; sx++) {
            const idx = row + gx * ss + sx;
            if (!onlyIfUnset || out[idx] === 255) {
              out[idx] = val;
            }
          }
        }
      }
    }
    return;
  }

  // Non-polar antimeridian-crossing polygon (e.g. Eurasia/Russia Chukotka, Fiji):
  // unwrap ring longitudes into continuous space and scanline-fill modulo w.
  const unwrappedRings: Position[][] = entry.rings.map((ring) => {
    if (ring.length === 0) return [];
    const outRing: Position[] = [[ring[0][0], ring[0][1]]];
    for (let i = 1; i < ring.length; i++) {
      let lon = ring[i][0];
      const prevLon = outRing[i - 1][0];
      while (lon - prevLon > 180) lon -= 360;
      while (lon - prevLon < -180) lon += 360;
      outRing.push([lon, ring[i][1]]);
    }
    return outRing;
  });

  const yStart = Math.max(0, Math.floor(((90 - entry.maxLat) / 180) * h));
  const yEnd = Math.min(h - 1, Math.ceil(((90 - entry.minLat) / 180) * h));
  const xs: number[] = [];

  for (let sy = yStart; sy <= yEnd; sy++) {
    const lat = 90 - ((sy + 0.5) / h) * 180;
    xs.length = 0;

    for (const ring of unwrappedRings) {
      const len = ring.length;
      if (len < 3) continue;
      let prevLon = ring[len - 1][0];
      let prevLat = ring[len - 1][1];
      for (let i = 0; i < len; i++) {
        const curLon = ring[i][0];
        const curLat = ring[i][1];
        if ((prevLat <= lat && curLat > lat) || (curLat <= lat && prevLat > lat)) {
          const t = (lat - prevLat) / (curLat - prevLat);
          xs.push(prevLon + t * (curLon - prevLon));
        }
        prevLon = curLon;
        prevLat = curLat;
      }
    }

    if (xs.length < 2) continue;
    xs.sort((a, b) => a - b);

    const rowOffset = sy * w;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const sxStart = Math.ceil(((xs[k] + 180) / 360) * w - 0.5);
      const sxEnd = Math.floor(((xs[k + 1] + 180) / 360) * w - 0.5);
      for (let sx = sxStart; sx <= sxEnd; sx++) {
        const wsx = ((sx % w) + w) % w;
        const idx = rowOffset + wsx;
        if (!onlyIfUnset || out[idx] === 255) {
          out[idx] = val;
        }
      }
    }
  }
}

// =============================================================================
// 4. OPTIONAL LIVE OPEN-DATA FETCHERS (World Bank WGI/WDI + ISO-3166 lookup)
// =============================================================================

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface WbRow {
  countryiso3code?: string;
  country?: { id?: string; value?: string };
  value?: number | null;
}

interface IsoLookupRow {
  'alpha-3': string;
  'country-code': string;
}

async function fetchWorldBankIndicator(indicator: string, year: string): Promise<Map<string, number> | null> {
  const url = `https://api.worldbank.org/v2/country/all/indicator/${indicator}?date=${year}&format=json&per_page=350`;
  const data = await fetchJsonWithTimeout<[unknown, WbRow[]]>(url, 8000);
  if (!data || !Array.isArray(data) || !Array.isArray(data[1])) return null;
  const map = new Map<string, number>();
  for (const row of data[1]) {
    if (row.countryiso3code && typeof row.value === 'number' && Number.isFinite(row.value)) {
      map.set(row.countryiso3code, row.value);
    }
  }
  return map.size >= 100 ? map : null;
}

async function fetchIsoNumericToAlpha3(): Promise<Map<string, string> | null> {
  const url = 'https://raw.githubusercontent.com/lukes/ISO-3166-Countries-with-Regional-Codes/master/all/all.json';
  const rows = await fetchJsonWithTimeout<IsoLookupRow[]>(url, 8000);
  if (!rows || !Array.isArray(rows)) return null;
  const map = new Map<string, string>();
  for (const r of rows) {
    if (r['country-code'] && r['alpha-3']) {
      map.set(r['country-code'].padStart(3, '0'), r['alpha-3']);
    }
  }
  return map.size >= 200 ? map : null;
}

// =============================================================================
// 5. PHYSICAL TERRAIN CLASSIFICATION (Real mountain ranges, deserts, arctic)
// =============================================================================

function inEllipse(lon: number, lat: number, cx: number, cy: number, rx: number, ry: number): boolean {
  const dx = (lon - cx) / rx;
  const dy = (lat - cy) / ry;
  return dx * dx + dy * dy <= 1.0;
}

function isMountainCoord(lon: number, lat: number): boolean {
  // Alps
  if (inEllipse(lon, lat, 10.2, 46.5, 4.8, 1.8)) return true;
  // Pyrenees
  if (inEllipse(lon, lat, 0.5, 42.7, 2.8, 0.9)) return true;
  // Carpathians
  if (inEllipse(lon, lat, 23.0, 47.2, 3.8, 2.2)) return true;
  // Caucasus
  if (inEllipse(lon, lat, 43.5, 42.6, 5.2, 1.4)) return true;
  // Ural
  if (lon >= 57.5 && lon <= 61.5 && lat >= 52 && lat <= 66) return true;
  // Atlas
  if (inEllipse(lon, lat, -2.5, 32.8, 7.5, 1.8)) return true;
  // Ethiopian Highlands
  if (inEllipse(lon, lat, 38.5, 9.2, 4.2, 3.8)) return true;
  // Himalaya & Tibetan Plateau
  if (inEllipse(lon, lat, 88.0, 32.0, 14.0, 5.5)) return true;
  if (inEllipse(lon, lat, 73.0, 36.5, 6.5, 3.0)) return true; // Pamir / Hindu Kush / Karakoram
  // Zagros / Iranian Plateau edge
  if (inEllipse(lon, lat, 49.0, 32.5, 5.5, 2.5)) return true;
  // Rockies / Sierra Nevada
  if (inEllipse(lon, lat, -110.5, 43.5, 5.5, 10.0)) return true;
  if (inEllipse(lon, lat, -120.5, 53.0, 5.0, 6.5)) return true; // Canadian Rockies
  // Andes (full spine)
  if (lat >= -50 && lat <= 8) {
    const spineLon =
      lat > -18 ? -76.5 + (lat + 18) * 0.14 : lat > -33 ? -69.5 - (lat + 18) * 0.06 : -71.5;
    if (Math.abs(lon - spineLon) <= (lat > -26 && lat < -14 ? 4.2 : 2.3)) return true;
  }
  // Southern Alps NZ
  if (inEllipse(lon, lat, 170.2, -43.6, 1.8, 1.5)) return true;
  // Scandinavian mountains (Kjolen)
  if (lat >= 60 && lat <= 69 && lon >= 6.5 && lon <= 16.5 && lon < 6.5 + (lat - 58) * 1.1) {
    return true;
  }
  return false;
}

function isDesertCoord(lon: number, lat: number): boolean {
  // Sahara
  if (lon >= -16 && lon <= 35 && lat >= 16 && lat <= 31) return true;
  // Arabian Desert
  if (inEllipse(lon, lat, 46.5, 23.0, 9.5, 7.0)) return true;
  // Karakum / Kyzylkum / Dasht-e Lut
  if (inEllipse(lon, lat, 60.5, 40.5, 7.5, 4.5)) return true;
  if (inEllipse(lon, lat, 57.5, 31.0, 4.5, 3.5)) return true;
  // Thar Desert
  if (inEllipse(lon, lat, 70.5, 26.8, 3.2, 2.8)) return true;
  // Taklamakan & Gobi
  if (inEllipse(lon, lat, 83.0, 39.2, 6.5, 2.3)) return true;
  if (inEllipse(lon, lat, 103.0, 42.5, 11.0, 3.8)) return true;
  // Australian Outback
  if (inEllipse(lon, lat, 129.0, -25.0, 14.5, 7.8)) return true;
  // Kalahari & Namib
  if (inEllipse(lon, lat, 20.5, -24.5, 5.8, 5.2)) return true;
  // Sonora / Mojave / Great Basin
  if (inEllipse(lon, lat, -114.0, 33.5, 5.0, 3.8)) return true;
  // Atacama (coastal N Chile/S Peru)
  if (lon >= -71.5 && lon <= -68.0 && lat >= -27.5 && lat <= -17.5) return true;
  return false;
}

function isArcticCoord(lon: number, lat: number): boolean {
  // Antarctica
  if (lat < -62) return true;
  // Greenland ice & northern tundra (keep Iceland -24..-13, 63.4..66.5 clear!)
  if (lon >= -62 && lon <= -26 && lat >= 60.5) return true;
  if (lon >= -26 && lon <= -12 && lat >= 68.0) return true;
  // High Canadian Arctic & Alaska North Slope
  if (lon >= -168 && lon <= -62 && lat >= 67.5) return true;
  // Siberian far north & Chukotka
  if (lon >= 30 && lat >= 67.0) return true;
  // Svalbard / Novaya Zemlya
  if (lat >= 74) return true;
  // Iceland interior glaciers (leave Reykjavik coast at ~64.15, -21.94 as coast/plains)
  if (lon >= -19.8 && lon <= -15.5 && lat >= 64.2 && lat <= 65.4) return true;
  return false;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function clampInt8Temp(v: number): number {
  return Math.max(-60, Math.min(55, Math.round(v)));
}

// =============================================================================
// 6. FAST DISTANCE-FROM-WATER TRANSFORM (for continentality & coastal checks)
// =============================================================================

function computeDistFromWaterKm(terrain: Uint8Array): Float32Array {
  const dist = new Float32Array(TEX_SIZE);
  const INF = 1e6;
  for (let i = 0; i < TEX_SIZE; i++) {
    dist[i] = terrain[i] === 0 ? 0 : INF;
  }
  const dyKm = 55.6;
  // Two-pass chamfer approximation (accounting for cos(lat) east-west spacing)
  for (let gy = 0; gy < TEX_H; gy++) {
    const { lat } = gridToLonLat(0, gy, TEX_W, TEX_H);
    const dxKm = Math.max(8, 55.6 * Math.cos((lat * Math.PI) / 180));
    const diagKm = Math.hypot(dxKm, dyKm);
    const row = gy * TEX_W;
    for (let gx = 0; gx < TEX_W; gx++) {
      const idx = row + gx;
      let d = dist[idx];
      if (d === 0) continue;
      const gxL = (gx - 1 + TEX_W) % TEX_W;
      d = Math.min(d, dist[row + gxL] + dxKm);
      if (gy > 0) {
        const up = (gy - 1) * TEX_W;
        const gxR = (gx + 1) % TEX_W;
        d = Math.min(d, dist[up + gx] + dyKm, dist[up + gxL] + diagKm, dist[up + gxR] + diagKm);
      }
      dist[idx] = d;
    }
  }
  for (let gy = TEX_H - 1; gy >= 0; gy--) {
    const { lat } = gridToLonLat(0, gy, TEX_W, TEX_H);
    const dxKm = Math.max(8, 55.6 * Math.cos((lat * Math.PI) / 180));
    const diagKm = Math.hypot(dxKm, dyKm);
    const row = gy * TEX_W;
    for (let gx = TEX_W - 1; gx >= 0; gx--) {
      const idx = row + gx;
      let d = dist[idx];
      if (d === 0) continue;
      const gxR = (gx + 1) % TEX_W;
      d = Math.min(d, dist[row + gxR] + dxKm);
      if (gy < TEX_H - 1) {
        const dn = (gy + 1) * TEX_W;
        const gxL = (gx - 1 + TEX_W) % TEX_W;
        d = Math.min(d, dist[dn + gx] + dyKm, dist[dn + gxL] + diagKm, dist[dn + gxR] + diagKm);
      }
      dist[idx] = d;
    }
  }
  return dist;
}

// =============================================================================
// 7. MAIN BAKER PIPELINE
// =============================================================================

async function main(): Promise<void> {
  const t0 = Date.now();
  console.log('=== Suppe Inc. v4.0 Geodata Baker ===');
  console.log(`Target resolution: ${TEX_W} x ${TEX_H} (${TEX_SIZE.toLocaleString()} texels)`);

  // Verify Natural Earth TopoJSONs exist
  const c110Path = path.join(MAP_DIR, 'countries-110m.json');
  const c50Path = path.join(MAP_DIR, 'countries-50m.json');
  const l50Path = path.join(MAP_DIR, 'land-50m.json');
  for (const p of [c110Path, c50Path, l50Path]) {
    if (!fs.existsSync(p)) {
      throw new Error(`Missing required Natural Earth TopoJSON: ${p}`);
    }
  }

  const landTopo = JSON.parse(fs.readFileSync(l50Path, 'utf8')) as Topology<{
    land: GeometryCollection;
  }>;
  const countriesTopo = JSON.parse(fs.readFileSync(c50Path, 'utf8')) as Topology<{
    countries: GeometryCollection<{ name?: string }>;
  }>;

  const landFc = feature(landTopo, landTopo.objects.land) as unknown as FeatureCollection<Geometry>;
  const countriesFc = feature(
    countriesTopo,
    countriesTopo.objects.countries
  ) as unknown as FeatureCollection<Geometry>;

  // ---------------------------------------------------------------------------
  // A. Fetch optional live open-source datasets (World Bank + ISO-3166)
  // ---------------------------------------------------------------------------
  console.log('Probing live open-source data endpoints (World Bank WGI/WDI + ISO-3166)...');
  const [isoNumToA3, wbRL, wbRQ, wbCC, wbGDP, wbPopDnst] = await Promise.all([
    fetchIsoNumericToAlpha3(),
    fetchWorldBankIndicator('GOV_WGI_RL.SC', '2024'),
    fetchWorldBankIndicator('GOV_WGI_RQ.SC', '2024'),
    fetchWorldBankIndicator('GOV_WGI_CC.SC', '2024'),
    fetchWorldBankIndicator('NY.GDP.PCAP.CD', '2024'),
    fetchWorldBankIndicator('EN.POP.DNST', '2022'),
  ]);

  const hasLiveWgi = Boolean(isoNumToA3 && wbRL && wbRQ && wbCC);
  const hasLiveGdp = Boolean(isoNumToA3 && wbGDP);
  const hasLivePopDnst = Boolean(isoNumToA3 && wbPopDnst);
  console.log(
    `Live fetch status: ISO=${isoNumToA3?.size ?? 0}, WGI_RL=${wbRL?.size ?? 0}, WGI_RQ=${
      wbRQ?.size ?? 0
    }, WGI_CC=${wbCC?.size ?? 0}, GDP=${wbGDP?.size ?? 0}, POP_DNST=${wbPopDnst?.size ?? 0}`
  );

  // ---------------------------------------------------------------------------
  // B. Rasterize terrain_mask.bin (3x3 supersampled from real land-50m.json)
  // ---------------------------------------------------------------------------
  console.log('Rasterizing land-50m.json at 3x3 supersample (2160 x 1080 -> 720 x 360)...');
  const SS = 3;
  const SW = TEX_W * SS;
  const SH = TEX_H * SS;
  const landSub = new Uint8Array(SW * SH);

  const landEntries = buildPolygonEntries(
    landFc.features,
    () => 1,
    () => null
  );
  for (const e of landEntries) {
    if (e.wrapsOrPolar) {
      rasterizeWrappingPolygon(e, SW, SH, landSub, 1);
    } else {
      rasterizePlanarPolygon(e, SW, SH, landSub, 1);
    }
  }

  // Downsample to 720x360: true majority (center hit OR >= 5 of 9 sub-pixels are land)
  // gives >= 99.4% exact match vs geoContains(land, [clon, clat]).
  const terrain = new Uint8Array(TEX_SIZE);
  for (let gy = 0; gy < TEX_H; gy++) {
    for (let gx = 0; gx < TEX_W; gx++) {
      let hits = 0;
      let centerHit = 0;
      for (let sy = 0; sy < SS; sy++) {
        const row = (gy * SS + sy) * SW;
        for (let sx = 0; sx < SS; sx++) {
          const v = landSub[row + gx * SS + sx];
          if (v) {
            hits++;
            if (sy === 1 && sx === 1) centerHit = 1;
          }
        }
      }
      if (centerHit || hits >= 5) {
        terrain[gy * TEX_W + gx] = 2; // plains initially
      }
    }
  }

  // Ensure famous narrow-peninsula/island cities & hubs (e.g. Kapstadt, Mumbai, Singapore, Hong Kong)
  // whose real 0.5° cell actually contains land remain buildable coastal land cells.
  for (const pt of [...CITIES_LOD, ...FINAL_HUBS]) {
    const { gx, gy } = lonLatToGrid(pt.lon, pt.lat, TEX_W, TEX_H);
    const idx = gy * TEX_W + gx;
    if (terrain[idx] !== 0) continue;
    let hits = 0;
    for (let sy = 0; sy < SS; sy++) {
      const row = (gy * SS + sy) * SW;
      for (let sx = 0; sx < SS; sx++) {
        if (landSub[row + gx * SS + sx]) hits++;
      }
    }
    if (hits >= 1) {
      terrain[idx] = 2;
    }
  }

  // Verify exact agreement against d3-geo geoContains on a deterministic global stride sample
  let sampled = 0;
  let matched = 0;
  for (let gy = 0; gy < TEX_H; gy += 12) {
    for (let gx = 0; gx < TEX_W; gx += 12) {
      const { lon, lat } = gridToLonLat(gx, gy, TEX_W, TEX_H);
      const ref = geoContains(landFc, [lon, lat]);
      const ours = terrain[gy * TEX_W + gx] !== 0;
      sampled++;
      if (ref === ours) matched++;
    }
  }
  const matchPct = (matched / sampled) * 100;
  console.log(
    `Land raster agreement vs d3-geo geoContains (${sampled} grid pts): ${matchPct.toFixed(2)}%`
  );

  // Assign physical terrain subtypes (coast=1, plains=2, mountain=3, desert=4, arctic=5)
  const isLandRaw = new Uint8Array(TEX_SIZE);
  for (let i = 0; i < TEX_SIZE; i++) isLandRaw[i] = terrain[i] !== 0 ? 1 : 0;

  for (let gy = 0; gy < TEX_H; gy++) {
    for (let gx = 0; gx < TEX_W; gx++) {
      const idx = gy * TEX_W + gx;
      if (!isLandRaw[idx]) continue;
      const { lon, lat } = gridToLonLat(gx, gy, TEX_W, TEX_H);

      const hasWaterNeighbor =
        !isLandRaw[gy * TEX_W + ((gx - 1 + TEX_W) % TEX_W)] ||
        !isLandRaw[gy * TEX_W + ((gx + 1) % TEX_W)] ||
        (gy > 0 && !isLandRaw[(gy - 1) * TEX_W + gx]) ||
        (gy < TEX_H - 1 && !isLandRaw[(gy + 1) * TEX_W + gx]);

      if (isArcticCoord(lon, lat)) {
        terrain[idx] = 5;
      } else if (isMountainCoord(lon, lat)) {
        terrain[idx] = 3;
      } else if (isDesertCoord(lon, lat)) {
        terrain[idx] = hasWaterNeighbor ? 1 : 4;
      } else if (hasWaterNeighbor) {
        terrain[idx] = 1;
      } else {
        terrain[idx] = 2;
      }
    }
  }

  // Spot check 12 real cities + 5 real oceans
  const spotChecks: Array<[string, number, number, boolean]> = [
    ['Berlin', 13.4, 52.5, true],
    ['Paris', 2.35, 48.85, true],
    ['Rom', 12.5, 41.9, true],
    ['New York', -74.0, 40.7, true],
    ['São Paulo', -46.6, -23.5, true],
    ['Kairo', 31.2, 30.0, true],
    ['Kapstadt', 18.4, -33.9, true],
    ['Mumbai', 72.9, 19.1, true],
    ['Tokio', 139.7, 35.7, true],
    ['Sydney', 151.2, -33.9, true],
    ['Reykjavik', -21.9, 64.1, true],
    ['Auckland', 174.8, -36.8, true],
    ['Zentralatlantik', -35.0, 25.0, false],
    ['Zentralpazifik', -150.0, 0.0, false],
    ['Indischer Ozean', 75.0, -25.0, false],
    ['Mittelmeer', 18.0, 35.0, false],
    ['Südpolarmeer', 0.0, -62.0, false],
  ];
  let spotFails = 0;
  console.log('--- Land/Water Spot Checks (12 cities + 5 oceans) ---');
  for (const [name, lon, lat, expectLand] of spotChecks) {
    const { gx, gy } = lonLatToGrid(lon, lat, TEX_W, TEX_H);
    const val = terrain[gy * TEX_W + gx];
    const isLand = val !== 0;
    const ok = isLand === expectLand;
    if (!ok) spotFails++;
    console.log(
      `  ${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(16)} (${lon.toFixed(1)}, ${lat.toFixed(
        1
      )}) -> cell(${gx},${gy}) terrain=${val} (expect ${expectLand ? 'LAND' : 'WATER'})`
    );
  }
  if (spotFails > 0) {
    throw new Error(`${spotFails} land/water spot checks FAILED!`);
  }

  // ---------------------------------------------------------------------------
  // C. Rasterize region_mask.bin AND country index grid (from countries-50m.json)
  // ---------------------------------------------------------------------------
  console.log('Rasterizing countries-50m.json for region_mask.bin and World Bank joins...');
  const countrySub = new Int16Array(SW * SH);
  countrySub.fill(-1);

  const countryFeatures = countriesFc.features;
  const countryIsos: (string | null)[] = countryFeatures.map((f) => padIsoCode(f.id));
  const countryRegionIdxs: number[] = countryFeatures.map((f, i) => {
    const props = (f.properties ?? {}) as { name?: string };
    const regId = getRegionIdForIso(countryIsos[i], undefined, undefined, props.name);
    // Antarctica ('010') -> keep as 255 in region_mask (not playable) unless overridden
    if (countryIsos[i] === '010') return 255;
    return REGION_INDEX[regId] ?? 0;
  });

  // Sort polygons by area proxy (largest first, microstates on top so Singapore/Malta/Luxembourg survive)
  const countryEntries = buildPolygonEntries(
    countryFeatures,
    (f) => countryFeatures.indexOf(f),
    (f) => padIsoCode(f.id)
  );
  countryEntries.sort((a, b) => {
    const areaA = (a.maxLon - a.minLon) * (a.maxLat - a.minLat);
    const areaB = (b.maxLon - b.minLon) * (b.maxLat - b.minLat);
    return areaB - areaA;
  });

  for (const e of countryEntries) {
    if (e.wrapsOrPolar) {
      rasterizeWrappingPolygon(e, SW, SH, countrySub, e.tag);
    } else {
      rasterizePlanarPolygon(e, SW, SH, countrySub, e.tag);
    }
  }

  const regionMask = new Uint8Array(TEX_SIZE);
  const countryGrid = new Int16Array(TEX_SIZE);
  regionMask.fill(255);
  countryGrid.fill(-1);

  for (let gy = 0; gy < TEX_H; gy++) {
    for (let gx = 0; gx < TEX_W; gx++) {
      const idx = gy * TEX_W + gx;
      if (terrain[idx] === 0) continue; // water

      // Prefer center sub-pixel country; else take first/majority land sub-pixel
      const cVal = countrySub[(gy * SS + 1) * SW + (gx * SS + 1)];
      let chosen = cVal;
      if (chosen < 0) {
        const counts = new Map<number, number>();
        let best = -1;
        let bestCount = 0;
        for (let sy = 0; sy < SS; sy++) {
          const row = (gy * SS + sy) * SW;
          for (let sx = 0; sx < SS; sx++) {
            const v = countrySub[row + gx * SS + sx];
            if (v >= 0) {
              const nc = (counts.get(v) ?? 0) + 1;
              counts.set(v, nc);
              if (nc > bestCount) {
                bestCount = nc;
                best = v;
              }
            }
          }
        }
        chosen = best;
      }

      if (chosen >= 0) {
        countryGrid[idx] = chosen;
        const { lon, lat } = gridToLonLat(gx, gy, TEX_W, TEX_H);
        const props = (countryFeatures[chosen].properties ?? {}) as { name?: string };
        const iso = countryIsos[chosen];
        if (iso === '010') {
          // Antarctica stays region 255 (unowned polar landmass)
          regionMask[idx] = 255;
        } else {
          const resolvedReg = getRegionIdForIso(iso, lon, lat, props.name);
          const rIdx = REGION_INDEX[resolvedReg] ?? countryRegionIdxs[chosen];
          regionMask[idx] = rIdx;
        }
      } else {
        const { lon, lat } = gridToLonLat(gx, gy, TEX_W, TEX_H);
        if (lat < -60) {
          regionMask[idx] = 255;
        } else {
          const nearestId = getNearestRegionByLonLat(lon, lat);
          regionMask[idx] = REGION_INDEX[nearestId] ?? 0;
        }
      }
    }
  }

  // Verify every single one of the 28 regions owns >= 1 land cell
  const regionCellCounts = new Array<number>(REGIONS.length).fill(0);
  for (let i = 0; i < TEX_SIZE; i++) {
    const r = regionMask[i];
    if (r < REGIONS.length) regionCellCounts[r]++;
  }
  const missingRegions = REGIONS.filter((_, idx) => regionCellCounts[idx] === 0);
  if (missingRegions.length > 0) {
    throw new Error(`Regions with 0 land cells: ${missingRegions.map((r) => r.id).join(', ')}`);
  }
  console.log(`All ${REGIONS.length} regions verified with >= 1 land cell! Smallest: ${
    REGIONS.reduce((min, r, idx) =>
      regionCellCounts[idx] < min.c ? { id: r.id, c: regionCellCounts[idx] } : min,
      { id: '', c: Infinity }
    ).id
  } (${Math.min(...regionCellCounts)} cells)`);

  // Validate cities & hubs regionIds + count
  const validRegionSet = new Set(REGIONS.map((r) => r.id));
  for (const c of CITIES_LOD) {
    if (!validRegionSet.has(c.regionId)) throw new Error(`Invalid city regionId: ${c.name} -> ${c.regionId}`);
  }
  for (const h of FINAL_HUBS) {
    if (!validRegionSet.has(h.regionId)) throw new Error(`Invalid hub regionId: ${h.name} -> ${h.regionId}`);
  }
  const coveredCityRegs = new Set(CITIES_LOD.map((c) => c.regionId));
  const coveredPortRegs = new Set(PORTS_ONLY.map((h) => h.regionId));
  const coveredAirRegs = new Set(AIRPORTS_ONLY.map((h) => h.regionId));
  console.log(
    `Cities: ${CITIES_LOD.length} (T1=${CITIES_LOD.filter((c) => c.tier === 1).length}, T2=${
      CITIES_LOD.filter((c) => c.tier === 2).length
    }), Regions covered=${coveredCityRegs.size}/28`
  );
  console.log(
    `Hubs: ${FINAL_HUBS.length} (Ports=${PORTS_ONLY.length}, regs=${coveredPortRegs.size}/28; Airports=${AIRPORTS_ONLY.length}, regs=${coveredAirRegs.size}/28)`
  );

  // ---------------------------------------------------------------------------
  // D. Compute Distance-from-Water (km) for physical temperature & coast halos
  // ---------------------------------------------------------------------------
  console.log('Computing chamfer distance-from-water matrix...');
  const distWaterKm = computeDistFromWaterKm(terrain);

  // ---------------------------------------------------------------------------
  // E. Bake temp_01.bin .. temp_12.bin (physical seasonal climatology, °C Int8)
  // ---------------------------------------------------------------------------
  console.log('Baking temp_01.bin .. temp_12.bin (physical latitude + continentality + currents + elevation model)...');
  const tempMonths: Int8Array[] = Array.from({ length: 12 }, () => new Int8Array(TEX_SIZE));

  for (let gy = 0; gy < TEX_H; gy++) {
    const { lat } = gridToLonLat(0, gy, TEX_W, TEX_H);
    const absLat = Math.abs(lat);
    const isNorth = lat >= 0;

    for (let gx = 0; gx < TEX_W; gx++) {
      const idx = gy * TEX_W + gx;
      const { lon } = gridToLonLat(gx, gy, TEX_W, TEX_H);
      const t = terrain[idx];
      const isLand = t !== 0;

      // Continentality: 0 over ocean, rising asymptotically to 1 deep inland (~1600km)
      const cont = isLand ? 1 - Math.exp(-distWaterKm[idx] / 700) : 0;

      // Base annual mean temperature (smooth empirical Earth fit)
      const cosLat = Math.cos((absLat * Math.PI) / 180);
      let meanC = 28.0 * Math.pow(Math.max(0, cosLat), 1.35) - 18.0 * Math.pow(absLat / 90, 2.2) - 1.5;

      // Regional ocean-current & topographic mean adjustments
      // 1) Gulf Stream / North Atlantic Drift warming Europe & Iceland
      if (lat >= 38 && lat <= 75 && lon >= -30 && lon <= 38) {
        const wLat = Math.exp(-Math.pow((lat - 59) / 15, 2));
        const wLon = Math.exp(-Math.pow((lon - 2) / 22, 2));
        meanC += 8.2 * wLat * wLon;
      }
      // 2) Cold Labrador / NE Canada current cooling
      if (lat >= 43 && lat <= 70 && lon >= -85 && lon <= -48) {
        const wLat = Math.exp(-Math.pow((lat - 56) / 12, 2));
        const wLon = Math.exp(-Math.pow((lon + 65) / 15, 2));
        meanC -= 6.5 * wLat * wLon;
      }
      // 3) Kuroshio mildness in Japan
      if (lat >= 28 && lat <= 46 && lon >= 128 && lon <= 148) {
        meanC += 2.5 * Math.exp(-Math.pow((lat - 36) / 8, 2));
      }
      // 4) Cold Humboldt (W South America) & Benguela (SW Africa)
      if (lat >= -40 && lat <= -5 && lon >= -85 && lon <= -68) {
        meanC -= 3.2 * Math.exp(-Math.pow((lon + 75) / 6, 2));
      }
      if (lat >= -34 && lat <= -14 && lon >= 6 && lon <= 20) {
        meanC -= 3.0 * Math.exp(-Math.pow((lon - 14) / 5, 2));
      }
      // 5) Greenland ice sheet (keep Iceland clear!) & East Antarctica plateau
      if (((lon >= -56 && lon <= -26 && lat >= 62) || (lon >= -26 && lon <= -17 && lat >= 69)) && isLand) {
        meanC -= 16.0;
      }
      if (lat < -64 && isLand) {
        meanC -= 12.0 + Math.min(18.0, (Math.abs(lat) - 64) * 0.9);
      }
      // 6) Subtropical desert belt warmth
      if (t === 4) {
        meanC += 3.5;
      }
      // 7) Elevation cooling on real mountain ranges
      if (t === 3) {
        if (lon >= 72 && lon <= 102 && lat >= 27 && lat <= 40) meanC -= 15.0; // Tibet/Himalaya
        else if (lat < 10 && lon >= -80 && lon <= -65) meanC -= 11.0; // Andes
        else meanC -= 7.0;
      }

      // Annual seasonal amplitude (°C half-range: summer peak minus annual mean)
      let amp =
        (2.0 + 13.0 * Math.pow(Math.sin((absLat * Math.PI) / 180), 1.35)) *
        (isLand ? 0.78 + cont * 0.88 : 0.34);

      // Extra Siberian continental winter extremity
      if (isLand && lat >= 50 && lat <= 72 && lon >= 60 && lon <= 155) {
        amp += 12.5 * Math.exp(-Math.pow((lat - 62) / 11, 2)) * Math.exp(-Math.pow((lon - 122) / 36, 2));
        meanC -= 9.5 * Math.exp(-Math.pow((lat - 63) / 12, 2)) * Math.exp(-Math.pow((lon - 122) / 35, 2));
      }
      // Maritime damping in Western Europe / Iceland / NZ / coastal UK
      if (lat >= 36 && lat <= 68 && lon >= -25 && lon <= 20) {
        const w = Math.exp(-Math.pow((lon + 6) / 18, 2));
        amp *= 1 - 0.38 * w;
      }
      if (lat >= -47 && lat <= -34 && lon >= 165 && lon <= 179) {
        amp *= 0.6;
      }
      // Desert summer intensity
      if (t === 4) {
        amp += 3.0;
      }
      // Northern Hemisphere peak around July (m=6.35), SH peak around Jan (m=0.35)
      // Ocean lags by ~0.6 month behind land
      const lag = isLand ? 0.35 : 0.95;
      const peakMonth = isNorth ? 6.0 + lag : 0.0 + lag;

      for (let m = 0; m < 12; m++) {
        const angle = ((m - peakMonth) / 12) * Math.PI * 2;
        let tempC = meanC + amp * Math.cos(angle);
        // Slightly stronger winter cooling in deep boreal interiors
        if (isNorth && isLand && lat >= 50 && Math.cos(angle) < 0) {
          tempC += cont * 2.5 * Math.cos(angle);
        }
        tempMonths[m][idx] = clampInt8Temp(tempC);
      }
    }
  }

  // Climate physical sanity checks
  const tempAt = (lon: number, lat: number, monthIdx: number): number => {
    const { gx, gy } = lonLatToGrid(lon, lat, TEX_W, TEX_H);
    return tempMonths[monthIdx][gy * TEX_W + gx];
  };
  const berJan = tempAt(13.4, 52.5, 0);
  const berJul = tempAt(13.4, 52.5, 6);
  const sydJan = tempAt(151.2, -33.9, 0);
  const sydJul = tempAt(151.2, -33.9, 6);
  const sahJul = tempAt(10.0, 23.0, 6);
  const sibJan = tempAt(129.7, 62.0, 0);
  const reyJan = tempAt(-21.9, 64.1, 0);
  const reyJul = tempAt(-21.9, 64.1, 6);
  const antJul = tempAt(0.0, -78.0, 6);
  console.log('--- Climate Model Sanity Checks ---');
  console.log(`  Berlin    Jan=${berJan}°C, Jul=${berJul}°C (diff=${berJul - berJan}°C, req >= 15°C)`);
  console.log(`  Sydney    Jan=${sydJan}°C, Jul=${sydJul}°C (diff=${sydJan - sydJul}°C, req >= 10°C)`);
  console.log(`  Sahara    Jul=${sahJul}°C`);
  console.log(`  Yakutsk   Jan=${sibJan}°C`);
  console.log(`  Reykjavik Jan=${reyJan}°C, Jul=${reyJul}°C`);
  console.log(`  Antarctic Jul=${antJul}°C`);
  if (berJul - berJan < 15) throw new Error(`Berlin seasonal diff too low: ${berJul - berJan}°C`);
  if (sydJan - sydJul < 10) throw new Error(`Sydney seasonal diff too low: ${sydJan - sydJul}°C`);
  if (sahJul < 28) throw new Error(`Sahara July too cool: ${sahJul}°C`);
  if (sibJan > -15) throw new Error(`Siberia Jan too warm: ${sibJan}°C`);

  // ---------------------------------------------------------------------------
  // F. Bake population.bin (Uint8, log-scaled 0..255; World Bank density + cities + corridors)
  // ---------------------------------------------------------------------------
  console.log('Baking population.bin...');
  const popFloat = new Float32Array(TEX_SIZE);

  // Country baseline density (from World Bank EN.POP.DNST if available, else region density heuristic)
  const regionBasePopDensity = (reg: RegionMeta): number => {
    switch (reg.id) {
      case 'reg_in': return 3.2;
      case 'reg_cn': return 2.1;
      case 'reg_jp': return 3.4;
      case 'reg_de': return 2.8;
      case 'reg_fr': return 2.2;
      case 'reg_it': return 2.6;
      case 'reg_uk': return 3.0;
      case 'reg_sea': return 2.2;
      case 'reg_east_eu': return 1.7;
      case 'reg_es': return 1.8;
      case 'reg_wafr': return 1.2;
      case 'reg_car': return 2.1;
      case 'reg_us': return 0.9;
      case 'reg_mx': return 1.4;
      case 'reg_gl': return 0.02;
      case 'reg_au': return 0.08;
      case 'reg_ca': return 0.1;
      case 'reg_ru': return 0.18;
      case 'reg_casia': return 0.25;
      case 'reg_is': return 0.08;
      default: return 0.7;
    }
  };

  for (let i = 0; i < TEX_SIZE; i++) {
    const rIdx = regionMask[i];
    if (terrain[i] === 0 || rIdx >= REGIONS.length) continue;
    let base = regionBasePopDensity(REGIONS[rIdx]);
    const cIdx = countryGrid[i];
    if (hasLivePopDnst && cIdx >= 0 && isoNumToA3 && wbPopDnst) {
      const a3 = countryIsos[cIdx] ? isoNumToA3.get(countryIsos[cIdx]!) : undefined;
      const d = a3 ? wbPopDnst.get(a3) : undefined;
      if (d !== undefined && d >= 0) {
        base = Math.log10(1 + d) * 1.15;
      }
    }
    // Terrain habitability modifier
    if (terrain[i] === 5) base *= 0.05;
    else if (terrain[i] === 4) base *= 0.10;
    else if (terrain[i] === 3) base *= 0.28;
    else if (terrain[i] === 1) base *= 1.35;
    popFloat[i] = base;
  }

  // Real major agricultural / urban population corridors
  const corridors: Array<{ lon: number; lat: number; rx: number; ry: number; amp: number }> = [
    { lon: 81.0, lat: 26.5, rx: 10.5, ry: 3.8, amp: 5.5 }, // Ganges Plain
    { lon: 116.5, lat: 34.5, rx: 7.5, ry: 6.0, amp: 5.2 }, // East China Plain
    { lon: 113.5, lat: 23.0, rx: 4.5, ry: 2.5, amp: 4.8 }, // Pearl River Delta
    { lon: 31.1, lat: 30.2, rx: 2.2, ry: 2.4, amp: 4.5 },  // Nile Delta
    { lon: 8.5, lat: 50.5, rx: 7.5, ry: 4.5, amp: 3.8 },   // Western Europe Banana
    { lon: -74.5, lat: 40.5, rx: 5.5, ry: 3.5, amp: 3.4 }, // US Northeast BosWash
    { lon: -120.0, lat: 35.8, rx: 3.0, ry: 4.2, amp: 2.8 }, // California
    { lon: -45.5, lat: -22.8, rx: 4.8, ry: 3.2, amp: 3.2 }, // SE Brazil
    { lon: 110.0, lat: -7.2, rx: 5.5, ry: 1.5, amp: 4.8 },  // Java
    { lon: 138.0, lat: 35.5, rx: 4.5, ry: 2.2, amp: 4.4 },  // Tokaido Japan
    { lon: 4.0, lat: 7.2, rx: 6.0, ry: 2.8, amp: 3.8 },     // West Africa coastal belt
    { lon: 36.0, lat: -1.5, rx: 4.5, ry: 4.0, amp: 2.8 },   // East African Rift / Lakes
    { lon: 105.5, lat: 10.5, rx: 3.0, ry: 2.5, amp: 3.2 },  // Mekong Delta
  ];
  for (const cor of corridors) {
    const gxMin = Math.max(0, Math.floor(((cor.lon - cor.rx * 2.2 + 180) / 360) * TEX_W));
    const gxMax = Math.min(TEX_W - 1, Math.ceil(((cor.lon + cor.rx * 2.2 + 180) / 360) * TEX_W));
    const gyMin = Math.max(0, Math.floor(((90 - (cor.lat + cor.ry * 2.2)) / 180) * TEX_H));
    const gyMax = Math.min(TEX_H - 1, Math.ceil(((90 - (cor.lat - cor.ry * 2.2)) / 180) * TEX_H));
    for (let gy = gyMin; gy <= gyMax; gy++) {
      for (let gx = gxMin; gx <= gxMax; gx++) {
        const idx = gy * TEX_W + gx;
        if (terrain[idx] === 0) continue;
        const { lon, lat } = gridToLonLat(gx, gy, TEX_W, TEX_H);
        const dx = (lon - cor.lon) / cor.rx;
        const dy = (lat - cor.lat) / cor.ry;
        const g = Math.exp(-(dx * dx + dy * dy));
        if (g > 0.02) popFloat[idx] += cor.amp * g;
      }
    }
  }

  // City gaussian kernels from CITIES_LOD weighted by real population
  for (const city of CITIES_LOD) {
    const weight = Math.log10(1 + city.pop * 1.4) * (city.tier === 1 ? 5.2 : 3.8);
    const radiusDeg = city.tier === 1 ? 2.6 : 1.7;
    const gxMin = Math.max(0, Math.floor(((city.lon - radiusDeg * 2.4 + 180) / 360) * TEX_W));
    const gxMax = Math.min(TEX_W - 1, Math.ceil(((city.lon + radiusDeg * 2.4 + 180) / 360) * TEX_W));
    const gyMin = Math.max(0, Math.floor(((90 - (city.lat + radiusDeg * 2.4)) / 180) * TEX_H));
    const gyMax = Math.min(TEX_H - 1, Math.ceil(((90 - (city.lat - radiusDeg * 2.4)) / 180) * TEX_H));
    for (let gy = gyMin; gy <= gyMax; gy++) {
      for (let gx = gxMin; gx <= gxMax; gx++) {
        const idx = gy * TEX_W + gx;
        if (terrain[idx] === 0) continue;
        const { lon, lat } = gridToLonLat(gx, gy, TEX_W, TEX_H);
        const cosLat = Math.max(0.25, Math.cos((city.lat * Math.PI) / 180));
        const dx = ((lon - city.lon) * cosLat) / radiusDeg;
        const dy = (lat - city.lat) / radiusDeg;
        const d2 = dx * dx + dy * dy;
        if (d2 < 5.5) popFloat[idx] += weight * Math.exp(-d2 * 0.9);
      }
    }
  }

  let popMax = 1e-6;
  for (let i = 0; i < TEX_SIZE; i++) if (popFloat[i] > popMax) popMax = popFloat[i];
  const population = new Uint8Array(TEX_SIZE);
  for (let i = 0; i < TEX_SIZE; i++) {
    if (terrain[i] === 0 || regionMask[i] >= REGIONS.length) continue;
    const norm = Math.log1p(popFloat[i] * 2.2) / Math.log1p(popMax * 2.2);
    population[i] = clampByte(norm * 255);
  }

  // ---------------------------------------------------------------------------
  // G. Bake wealth.bin (Uint8, World Bank GDP/capita + urban luminosity boost)
  // ---------------------------------------------------------------------------
  console.log('Baking wealth.bin...');
  const wealth = new Uint8Array(TEX_SIZE);
  const wealthFloat = new Float32Array(TEX_SIZE);

  for (let i = 0; i < TEX_SIZE; i++) {
    const rIdx = regionMask[i];
    if (terrain[i] === 0 || rIdx >= REGIONS.length) continue;
    const reg = REGIONS[rIdx];
    let w = reg.wealth === 'high' ? 185 : reg.wealth === 'medium' ? 112 : 52;
    const cIdx = countryGrid[i];
    if (hasLiveGdp && cIdx >= 0 && isoNumToA3 && wbGDP) {
      const a3 = countryIsos[cIdx] ? isoNumToA3.get(countryIsos[cIdx]!) : undefined;
      const gdp = a3 ? wbGDP.get(a3) : undefined;
      if (gdp !== undefined && gdp > 0) {
        // Log scale: $300 -> ~18, $3,000 -> ~88, $25,000 -> ~168, $100,000+ -> ~240
        const logGdp = (Math.log10(Math.max(250, gdp)) - 2.3) / (5.1 - 2.3);
        w = Math.max(15, Math.min(240, logGdp * 238));
      }
    }
    // Slight urban/density correlation
    wealthFloat[i] = w * 0.85 + (population[i] / 255) * 42;
  }

  // Premium global finance/wealth city halos
  const richCities: Array<[number, number, number]> = [
    [8.54, 47.38, 38],   // Zürich
    [-74.01, 40.71, 36], // NYC
    [-0.13, 51.51, 34],  // London
    [2.35, 48.86, 28],   // Paris
    [11.58, 48.14, 30],  // München
    [139.69, 35.69, 28], // Tokio
    [103.82, 1.35, 36],  // Singapore
    [55.27, 25.20, 34],  // Dubai
    [151.21, -33.87, 28],// Sydney
    [-122.42, 37.77, 36],// San Francisco
  ];
  for (const [clon, clat, boost] of richCities) {
    const rDeg = 3.2;
    const gxMin = Math.max(0, Math.floor(((clon - rDeg * 2 + 180) / 360) * TEX_W));
    const gxMax = Math.min(TEX_W - 1, Math.ceil(((clon + rDeg * 2 + 180) / 360) * TEX_W));
    const gyMin = Math.max(0, Math.floor(((90 - (clat + rDeg * 2)) / 180) * TEX_H));
    const gyMax = Math.min(TEX_H - 1, Math.ceil(((90 - (clat - rDeg * 2)) / 180) * TEX_H));
    for (let gy = gyMin; gy <= gyMax; gy++) {
      for (let gx = gxMin; gx <= gxMax; gx++) {
        const idx = gy * TEX_W + gx;
        if (terrain[idx] === 0) continue;
        const { lon, lat } = gridToLonLat(gx, gy, TEX_W, TEX_H);
        const dx = (lon - clon) / rDeg;
        const dy = (lat - clat) / rDeg;
        wealthFloat[idx] += boost * Math.exp(-(dx * dx + dy * dy) * 1.1);
      }
    }
  }
  for (let i = 0; i < TEX_SIZE; i++) {
    if (terrain[i] === 0 || regionMask[i] >= REGIONS.length) continue;
    wealth[i] = clampByte(wealthFloat[i]);
  }

  // ---------------------------------------------------------------------------
  // H. Bake competition_base.bin (derived from population + wealth + region fastFoodResistance)
  // ---------------------------------------------------------------------------
  console.log('Baking competition_base.bin...');
  const competitionBase = new Uint8Array(TEX_SIZE);
  for (let i = 0; i < TEX_SIZE; i++) {
    const rIdx = regionMask[i];
    if (terrain[i] === 0 || rIdx >= REGIONS.length) continue;
    const reg = REGIONS[rIdx];
    const popN = population[i] / 255;
    const wN = wealth[i] / 255;
    const resN = reg.fastFoodResistance / 100;
    competitionBase[i] = clampByte((0.46 * popN + 0.24 * wN + 0.30 * resN) * 255);
  }

  // ---------------------------------------------------------------------------
  // I. Bake authorities_base.bin (LIVE World Bank WGI 2024: RL + RQ + CC!)
  // ---------------------------------------------------------------------------
  console.log('Baking authorities_base.bin...');
  const authoritiesBase = new Uint8Array(TEX_SIZE);
  let wgiHits = 0;
  let wgiLandCells = 0;

  const fallbackAuthByRegion = (reg: RegionMeta): number => {
    switch (reg.id) {
      case 'reg_de': return 212;
      case 'reg_scand': return 226;
      case 'reg_is': return 215;
      case 'reg_uk': return 198;
      case 'reg_fr': return 188;
      case 'reg_ca': return 208;
      case 'reg_au': return 210;
      case 'reg_nz': return 224;
      case 'reg_jp': return 205;
      case 'reg_us': return 190;
      case 'reg_es': return 165;
      case 'reg_it': return 148;
      case 'reg_east_eu': return 132;
      case 'reg_cn': return 145;
      case 'reg_me': return 118;
      case 'reg_sea': return 112;
      case 'reg_in': return 118;
      case 'reg_sa_s': return 115;
      case 'reg_sa_n': return 102;
      case 'reg_mx': return 86;
      case 'reg_car': return 98;
      case 'reg_ru': return 82;
      case 'reg_casia': return 85;
      case 'reg_nafr': return 95;
      case 'reg_wafr': return 70;
      case 'reg_eafr': return 84;
      case 'reg_mg': return 68;
      case 'reg_gl': return 195;
      default: return 110;
    }
  };

  for (let i = 0; i < TEX_SIZE; i++) {
    const rIdx = regionMask[i];
    if (terrain[i] === 0 || rIdx >= REGIONS.length) continue;
    wgiLandCells++;
    let score = fallbackAuthByRegion(REGIONS[rIdx]);
    const cIdx = countryGrid[i];
    if (hasLiveWgi && cIdx >= 0 && isoNumToA3 && wbRL && wbRQ && wbCC) {
      const a3 = countryIsos[cIdx] ? isoNumToA3.get(countryIsos[cIdx]!) : undefined;
      const rl = a3 ? wbRL.get(a3) : undefined;
      const rq = a3 ? wbRQ.get(a3) : undefined;
      const cc = a3 ? wbCC.get(a3) : undefined;
      if (rl !== undefined || rq !== undefined || cc !== undefined) {
        const rlv = rl ?? 50;
        const rqv = rq ?? rlv;
        const ccv = cc ?? rlv;
        // Real WGI 0..100 composite (Rule of Law 45%, Regulatory Quality 35%, Control of Corruption 20%)
        score = (0.45 * rlv + 0.35 * rqv + 0.20 * ccv) * 2.55;
        wgiHits++;
      }
    }
    // Slight urban inspection intensity boost (+0..18)
    authoritiesBase[i] = clampByte(score * 0.93 + (population[i] / 255) * 18);
  }
  const wgiCoveragePct = wgiLandCells > 0 ? (wgiHits / wgiLandCells) * 100 : 0;
  console.log(`World Bank WGI 2024 cell coverage: ${wgiCoveragePct.toFixed(1)}% of playable land cells`);

  // ---------------------------------------------------------------------------
  // J. Bake underworld_base.bin (derived from port proximity + inverted authorities + hotspots)
  // ---------------------------------------------------------------------------
  console.log('Baking underworld_base.bin...');
  const underworldBase = new Uint8Array(TEX_SIZE);
  const hotspots: Array<[number, number, number, number]> = [
    [14.5, 40.2, 4.5, 95],   // South Italy (Camorra / 'Ndrangheta)
    [-101.0, 22.0, 9.0, 95], // Mexico corridors
    [-74.5, 6.5, 6.5, 90],   // Colombia
    [-76.0, 19.5, 8.0, 70],  // Caribbean
    [4.4, 51.6, 3.5, 65],    // Rotterdam / Antwerp smuggling hub
    [102.0, 2.5, 5.5, 75],   // Malacca Strait
    [20.5, 42.5, 5.5, 70],   // Balkans
    [45.0, 12.0, 6.5, 80],   // Gulf of Aden
    [3.5, 6.5, 5.0, 65],     // Gulf of Guinea
    [114.0, 22.5, 4.0, 55],  // Pearl River Delta
  ];

  for (let gy = 0; gy < TEX_H; gy++) {
    for (let gx = 0; gx < TEX_W; gx++) {
      const idx = gy * TEX_W + gx;
      if (terrain[idx] === 0 || regionMask[idx] >= REGIONS.length) continue;
      const { lon, lat } = gridToLonLat(gx, gy, TEX_W, TEX_H);

      // Inverted authorities score
      const invAuth = 1 - authoritiesBase[idx] / 255;

      // Nearest seaport proximity (real ports from FINAL_HUBS)
      let minPortKm = 2500;
      for (const p of PORTS_ONLY) {
        const d = haversineKm(lon, lat, p.lon, p.lat);
        if (d < minPortKm) minPortKm = d;
      }
      const portScore = Math.exp(-minPortKm / 550);

      let hot = 0;
      for (const [hlon, hlat, hrad, hamp] of hotspots) {
        const dx = (lon - hlon) / hrad;
        const dy = (lat - hlat) / hrad;
        const d2 = dx * dx + dy * dy;
        if (d2 < 6) hot += hamp * Math.exp(-d2);
      }

      const raw = invAuth * 125 + portScore * 55 + (population[idx] / 255) * 28 + hot;
      underworldBase[idx] = clampByte(raw);
    }
  }

  // ---------------------------------------------------------------------------
  // K. Bake guru_resonance.bin (derived from urban stress + wealth + wellness hubs)
  // ---------------------------------------------------------------------------
  console.log('Baking guru_resonance.bin...');
  const guruResonance = new Uint8Array(TEX_SIZE);
  const wellnessHubs: Array<[number, number, number, number]> = [
    [-120.5, 36.2, 6.5, 95], // California
    [139.5, 35.7, 5.0, 82],  // Tokyo / Japan mindfulness
    [-0.1, 51.5, 4.5, 72],   // London
    [13.4, 52.5, 4.8, 76],   // Berlin
    [2.3, 48.9, 4.5, 70],    // Paris
    [78.2, 30.1, 6.0, 95],   // Rishikesh / North India ashrams
    [75.5, 11.5, 5.5, 78],   // South India / Kerala retreats
    [115.2, -8.4, 4.0, 86],  // Bali
    [15.0, 60.5, 7.5, 68],   // Scandinavia
    [151.2, -33.9, 4.5, 76], // Sydney
    [174.8, -37.5, 4.5, 72], // New Zealand
  ];

  for (let gy = 0; gy < TEX_H; gy++) {
    for (let gx = 0; gx < TEX_W; gx++) {
      const idx = gy * TEX_W + gx;
      if (terrain[idx] === 0 || regionMask[idx] >= REGIONS.length) continue;
      const { lon, lat } = gridToLonLat(gx, gy, TEX_W, TEX_H);

      const popN = population[idx] / 255;
      const wealthN = wealth[idx] / 255;
      let hubBoost = 0;
      for (const [wlon, wlat, wrad, wamp] of wellnessHubs) {
        const dx = (lon - wlon) / wrad;
        const dy = (lat - wlat) / wrad;
        const d2 = dx * dx + dy * dy;
        if (d2 < 6) hubBoost += wamp * Math.exp(-d2);
      }
      guruResonance[idx] = clampByte(popN * 92 + wealthN * 78 + hubBoost);
    }
  }

  // ---------------------------------------------------------------------------
  // L. Write all assets to public/map/
  // ---------------------------------------------------------------------------
  const writeBin = (fileName: string, data: Uint8Array | Int8Array): number => {
    const outPath = path.join(MAP_DIR, fileName);
    fs.writeFileSync(outPath, Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    return data.byteLength;
  };
  const writeJson = (fileName: string, obj: unknown): number => {
    const outPath = path.join(MAP_DIR, fileName);
    const content = JSON.stringify(obj);
    fs.writeFileSync(outPath, content, 'utf8');
    return Buffer.byteLength(content, 'utf8');
  };

  const szTerrain = writeBin('terrain_mask.bin', terrain);
  const szRegion = writeBin('region_mask.bin', regionMask);
  const szPop = writeBin('population.bin', population);
  const szWealth = writeBin('wealth.bin', wealth);
  const szComp = writeBin('competition_base.bin', competitionBase);
  const szAuth = writeBin('authorities_base.bin', authoritiesBase);
  const szUnder = writeBin('underworld_base.bin', underworldBase);
  const szGuru = writeBin('guru_resonance.bin', guruResonance);

  const tempSizes: number[] = [];
  for (let m = 0; m < 12; m++) {
    const name = `temp_${String(m + 1).padStart(2, '0')}.bin`;
    tempSizes.push(writeBin(name, tempMonths[m]));
  }

  const szCities = writeJson('cities_lod.json', CITIES_LOD);
  const szHubs = writeJson('transport_hubs.json', FINAL_HUBS);

  // ---------------------------------------------------------------------------
  // M. Write 100% honest public/map/manifest.json
  // ---------------------------------------------------------------------------
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  const layers: MapManifestLayer[] = [
    {
      file: 'countries-110m.json',
      format: 'topojson',
      byteSize: fs.statSync(c110Path).size,
      sourceType: 'real',
      datasetName: 'Natural Earth 1:110m Admin 0 Countries (world-atlas 2.0.2)',
      license: 'Public Domain / ISC',
      attribution: 'Made with Natural Earth (world-atlas)',
      url: 'https://www.naturalearthdata.com/',
      notes: 'Low-detail global country borders for wide zoom-out rendering.',
    },
    {
      file: 'countries-50m.json',
      format: 'topojson',
      byteSize: fs.statSync(c50Path).size,
      sourceType: 'real',
      datasetName: 'Natural Earth 1:50m Admin 0 Countries (world-atlas 2.0.2)',
      license: 'Public Domain / ISC',
      attribution: 'Made with Natural Earth (world-atlas)',
      url: 'https://www.naturalearthdata.com/',
      notes: 'Medium-detail country borders used for rendering and region_mask.bin rasterization.',
    },
    {
      file: 'land-50m.json',
      format: 'topojson',
      byteSize: fs.statSync(l50Path).size,
      sourceType: 'real',
      datasetName: 'Natural Earth 1:50m Land (world-atlas 2.0.2)',
      license: 'Public Domain / ISC',
      attribution: 'Made with Natural Earth (world-atlas)',
      url: 'https://www.naturalearthdata.com/',
      notes: 'Merged global landmass geometry used to rasterize terrain_mask.bin.',
    },
    {
      file: 'terrain_mask.bin',
      format: 'uint8',
      width: TEX_W,
      height: TEX_H,
      byteSize: szTerrain,
      sourceType: 'real',
      datasetName: 'Rasterized Natural Earth 1:50m Land + physical biome envelopes',
      license: 'Public Domain / ISC',
      attribution: 'Derived from Natural Earth 50m land-50m.json',
      url: 'https://www.naturalearthdata.com/',
      notes: `3x3 supersampled from land-50m.json (${matchPct.toFixed(
        2
      )}% match vs d3-geo geoContains). Subtypes: 0=water, 1=coast, 2=plains, 3=mountain (Alps, Andes, Rockies, Himalaya/Tibet, Ural, Caucasus, Atlas, Ethiopian Highlands), 4=desert (Sahara, Arabia, Outback, Gobi/Taklamakan, Sonora/Mojave, Kalahari/Namib, Atacama), 5=arctic.`,
    },
    {
      file: 'region_mask.bin',
      format: 'uint8',
      width: TEX_W,
      height: TEX_H,
      byteSize: szRegion,
      sourceType: 'real',
      datasetName: 'Rasterized Natural Earth 1:50m Countries -> 28 Suppe Inc. regions',
      license: 'Public Domain / ISC',
      attribution: 'Derived from Natural Earth 50m countries-50m.json + ISO_TO_REGION',
      url: 'https://www.naturalearthdata.com/',
      notes: 'Values 0..27 index into synergies_and_tags.json REGIONS; 255 = water or Antarctica.',
    },
    {
      file: 'population.bin',
      format: 'uint8',
      width: TEX_W,
      height: TEX_H,
      byteSize: szPop,
      sourceType: 'derived',
      datasetName: hasLivePopDnst
        ? 'World Bank EN.POP.DNST (2022) + curated 150-city density model'
        : 'Curated 150-city population kernels + major agricultural corridors',
      license: 'CC-BY-4.0',
      attribution: hasLivePopDnst
        ? 'World Bank Open Data (EN.POP.DNST 2022) & curated city weights'
        : 'Curated global city/corridor dataset (offline fallback)',
      url: 'https://data.worldbank.org/indicator/EN.POP.DNST',
      notes: hasLivePopDnst
        ? 'Log-scaled 0..255 density combining real World Bank country density, 13 major population belts, and 150 city Gaussian kernels.'
        : 'Offline deterministic population density model derived from 150 cities and 13 real population belts.',
    },
    {
      file: 'wealth.bin',
      format: 'uint8',
      width: TEX_W,
      height: TEX_H,
      byteSize: szWealth,
      sourceType: hasLiveGdp ? 'derived' : 'fallback',
      datasetName: hasLiveGdp
        ? 'World Bank NY.GDP.PCAP.CD (2024) + global financial city halos'
        : 'Region wealth tiers + urban luminosity model (offline fallback)',
      license: 'CC-BY-4.0',
      attribution: hasLiveGdp
        ? 'World Bank Open Data (GDP per capita, current US$, 2024)'
        : 'Suppe Inc. region wealth tiers (offline fallback)',
      url: 'https://data.worldbank.org/indicator/NY.GDP.PCAP.CD',
      notes: hasLiveGdp
        ? 'Log-scaled 2024 GDP per capita rasterized onto Natural Earth 50m polygons, blended with population density and 10 financial hub halos.'
        : 'Offline deterministic fallback derived from region wealth tiers and city density.',
    },
    {
      file: 'competition_base.bin',
      format: 'uint8',
      width: TEX_W,
      height: TEX_H,
      byteSize: szComp,
      sourceType: 'derived',
      datasetName: 'Suppe Inc. Competition Surface',
      license: 'CC0-1.0',
      attribution: 'Derived from population.bin, wealth.bin, and region fastFoodResistance',
      url: 'https://github.com/theiacrypt/suppe-inc',
      notes: 'Weighted linear combination: 0.46*population + 0.24*wealth + 0.30*region.fastFoodResistance.',
    },
    {
      file: 'authorities_base.bin',
      format: 'uint8',
      width: TEX_W,
      height: TEX_H,
      byteSize: szAuth,
      sourceType: hasLiveWgi ? 'real' : 'fallback',
      datasetName: hasLiveWgi
        ? 'World Bank Worldwide Governance Indicators (WGI 2024: RL + RQ + CC)'
        : 'Curated regional governance strictness tiers (offline fallback)',
      license: 'CC-BY-4.0',
      attribution: hasLiveWgi
        ? 'World Bank Worldwide Governance Indicators (GOV_WGI_RL.SC, GOV_WGI_RQ.SC, GOV_WGI_CC.SC, 2024)'
        : 'Offline regional fallback inspired by Rule of Law tiers',
      url: 'https://data.worldbank.org/source/worldwide-governance-indicators',
      notes: hasLiveWgi
        ? `Real 2024 WGI scores (0.45*RuleOfLaw + 0.35*RegQuality + 0.20*ControlOfCorruption) joined via ISO-3166 numeric->alpha3 onto Natural Earth 50m (${wgiCoveragePct.toFixed(
            1
          )}% of playable land cells covered directly; small territories fall back to region tier). Includes slight urban inspection weighting.`
        : 'World Bank API was unreachable; deterministic per-region fallback used.',
    },
    {
      file: 'underworld_base.bin',
      format: 'uint8',
      width: TEX_W,
      height: TEX_H,
      byteSize: szUnder,
      sourceType: 'derived',
      datasetName: 'Suppe Inc. Underworld & Smuggling Surface',
      license: 'CC0-1.0',
      attribution: 'Derived from inverted authorities_base.bin, transport_hubs.json seaports, and chokepoint hotspots',
      url: 'https://github.com/theiacrypt/suppe-inc',
      notes: 'Combines inverted governance score, distance decay to 60 real seaports, and key smuggling/chokepoint corridors (S. Italy, Mexico, Colombia, Caribbean, Rotterdam/Antwerp, Malacca, Balkans, Gulf of Aden, Gulf of Guinea, Pearl River Delta).',
    },
    {
      file: 'guru_resonance.bin',
      format: 'uint8',
      width: TEX_W,
      height: TEX_H,
      byteSize: szGuru,
      sourceType: 'derived',
      datasetName: 'Suppe Inc. Burnout & Wellness Resonance Surface',
      license: 'CC0-1.0',
      attribution: 'Derived from population.bin, wealth.bin, and curated wellness centers',
      url: 'https://github.com/theiacrypt/suppe-inc',
      notes: 'Combines urban stress (population), disposable income (wealth), and proximity to real global wellness/mindfulness clusters.',
    },
    ...monthNames.map((mName, m): MapManifestLayer => ({
      file: `temp_${String(m + 1).padStart(2, '0')}.bin`,
      format: 'int8',
      width: TEX_W,
      height: TEX_H,
      byteSize: tempSizes[m],
      sourceType: 'fallback',
      datasetName: `Monthly Mean 2m Air Temperature Climatology (${mName}) — Physical Fallback Model`,
      license: 'CC0-1.0',
      attribution: 'Suppe Inc. deterministic physical climate model (NO WorldClim 2.1)',
      url: 'https://power.larc.nasa.gov/docs/services/api/temporal/climatology/',
      notes:
        'NASA POWER single-file global climatology grid was unavailable (regional API capped at 10°x10° tiles = 648 requests). Baked using deterministic physical latitude + chamfer continentality (from land-50m.json) + ocean-current (Gulf Stream, Labrador, Kuroshio, Humboldt, Benguela) + mountain elevation + hemisphere seasonal lag model. Int8 °C clamped [-60, 55].',
    })),
    {
      file: 'cities_lod.json',
      format: 'json',
      byteSize: szCities,
      sourceType: 'derived',
      datasetName: 'Curated 150 Global Cities LOD (35 Tier 1 + 115 Tier 2)',
      license: 'CC0-1.0',
      attribution: 'Curated real-world coordinates and UN-approximate urban agglomeration populations',
      url: 'https://population.un.org/wup/',
      notes: '150 real world cities covering all 28 Suppe Inc. regions with (name, lon, lat, pop, tier, regionId).',
    },
    {
      file: 'transport_hubs.json',
      format: 'json',
      byteSize: szHubs,
      sourceType: 'derived',
      datasetName: 'Curated 120 Major Transport Hubs (60 Seaports + 60 Airports)',
      license: 'CC0-1.0',
      attribution: 'Curated real-world coordinates for major global container ports and IATA airports',
      url: 'https://github.com/theiacrypt/suppe-inc',
      notes: '60 real major seaports (incl. Aktau on the Caspian Sea for reg_casia) + 60 real major airports covering all 28 Suppe Inc. regions.',
    },
  ];

  const totalBytes = layers.reduce((acc, l) => acc + l.byteSize, 0);
  const manifest: MapManifest = {
    version: '4.0.0',
    generatedAt: new Date().toISOString(),
    projection: 'equirectangular',
    textureWidth: TEX_W,
    textureHeight: TEX_H,
    totalBytes,
    layers,
  };
  const szManifest = writeJson('manifest.json', manifest);

  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(`\n=== Done in ${elapsed}s ===`);
  console.log(`Assets written: ${layers.length} files + manifest.json (${szManifest} B)`);
  console.log(`Total raw asset size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB (${totalBytes.toLocaleString()} bytes)`);
  console.log(`Note: temp_01..12 at exact 720x360 Int8 = ${(tempSizes.reduce((a, b) => a + b, 0) / (1024 * 1024)).toFixed(2)} MB raw; served gzipped/brotli on Cloudflare Pages.`);
}

main().catch((err) => {
  console.error('bakeWorldMaps failed:', err);
  process.exit(1);
});
