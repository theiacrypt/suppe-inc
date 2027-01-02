import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  geoMercator,
  geoGraticule,
  geoPath,
  type GeoPermissibleObjects,
  type GeoProjection,
} from 'd3-geo';
import type { FeatureCollection, Geometry, MultiLineString } from 'geojson';
import { feature, mesh } from 'topojson-client';
import type { GeometryCollection, Topology } from 'topojson-specification';
import {
  Activity,
  AlertTriangle,
  Anchor,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Crown,
  Gauge,
  Globe2,
  Hammer,
  Layers,
  Loader2,
  MapPin,
  Minus,
  MousePointer,
  Navigation,
  Plus,
  Radio,
  RefreshCw,
  Rocket,
  ShieldAlert,
  Sparkles,
  Store,
  Thermometer,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  FACILITY_TIER_LABELS,
  FACILITY_TIER_MAP,
  REGIONS,
  REGION_MAP,
  getFacilityRoleForTierKey,
} from '../data';
import { FACILITY_SPEC_MAP } from '../data/facilityUpgrades';
import { REGION_LON_LAT } from '../data/regionIsoMap';
import {
  getFacilityCatchmentKm,
  getFacilityLonLat,
  isHubRole,
} from '../engine/economy';
import { computeBuildPreviewAtCell, findBestFreeHexInCoarseHex } from '../engine/expansion';
import { getDiscoveredDomains } from '../engine/gearEngine';
import {
  HEX_LOD_CONFIGS,
  HEX_MAX_LOD,
  buildHexPolygonPoints,
  chooseHexLod,
  findNearestLandHexLod6,
  getClusterBoundRadius,
  getFacilityHexRadius,
  getHexBiomeColor,
  getHexCountryId,
  getHexRegionIndexLod6,
  getParentHex,
  getVisibleHexBounds,
  hexDistanceWrapped,
  hexSpiral,
  hexToLonLat,
  hexToWorldPx,
  hexToWorldPxRaw,
  isHexLand,
  isHexLandMaskHydrated,
  isHexRegionLod6Hydrated,
  lonLatToHex,
  sampleHexCell,
  sampleHexCellInto,
  traceClusterHalfEdges,
  traceClusterPolygon,
  traceHexCountryBorderEdges,
  traceHexSetBoundaryPath,
  worldPxToHex,
  type HexCellSample,
} from '../engine/hexGrid';
import {
  MAP_ZOOM_CONFIG,
  TEX_H,
  TEX_SIZE,
  TEX_W,
  WORLD_H,
  WORLD_W,
  computeMinMapScale,
  computeVisibleWorldCopies,
  computeWrappedRouteTargetX,
  greatCircleSegments,
  gridToLonLat,
  haversineKm,
  lonLatToGrid,
  lonLatToWorldPx,
  worldPxToLonLat,
  wrapWorldX,
} from '../engine/mapProjection';
export { computeMinMapScale, computeWrappedRouteTargetX };

import {
  canBuildOnCell,
  getCellIndex,
  getCellSeasonalTempC,
  getCellTerrainInfo,
  getNearestRegionId,
  getRegionIdAtCell,
  getSeasonInfo,
  getTexSeasonalTempC,
  getWorldGrid,
  loadWorldMapAssets,
  type CityPoint,
  type LoadedWorldAssets,
  type TransportHubPoint,
} from '../engine/worldGrid';
import {
  drawReactiveBuildingOnHex,
  preloadCoreBuildingSprites,
  resolveGlobalBuildingVisuals,
  setBuildingSpriteLoadListener,
} from './BuildingHexRenderer';
import { DraggableBottomSheet } from './DraggableBottomSheet';
import { FacilityInspectorDrawer } from './FacilityInspectorDrawer';
import {
  buildSpatialStrokeChunks,
  clipClosedLoopToRect,
  computeTileZoomBucket,
  hasIntersectingStrokeChunk,
  simplifyClosedLoop,
  simplifyLoops,
  sortPendingTilesCenterOut,
  type PendingTileRequest,
  type SpatialStrokeChunk,
  type WorldPolyLoop,
} from '../utils/mapPerf';

const SQRT3_HALF = Math.sqrt(3) * 0.5;
const BADGE_WIDTH_CACHE = new Map<string, number>();

function addScreenHexToPath(path: Path2D, sx: number, sy: number, rPx: number): void {
  const dx = SQRT3_HALF * rPx;
  const dy = 0.5 * rPx;
  path.moveTo(sx, sy - rPx);
  path.lineTo(sx + dx, sy - dy);
  path.lineTo(sx + dx, sy + dy);
  path.lineTo(sx, sy + rPx);
  path.lineTo(sx - dx, sy + dy);
  path.lineTo(sx - dx, sy - dy);
  path.closePath();
}

const REGION_DISPLAY_SHORT: Record<string, string> = {
  reg_me: 'Nahost',
  reg_wafr: 'Westafrika',
  reg_eafr: 'Ostafrika',
  reg_nafr: 'Nordafrika',
  reg_weu: 'Westeuropa',
  reg_eeu: 'Osteuropa',
  reg_neu: 'Nordeuropa',
  reg_seu: 'Südeuropa',
  reg_ca: 'Zentralasien',
  reg_sea: 'Südostasien',
  reg_sa_n: 'Nord-Südamerika',
  reg_sa_s: 'Süd-Südamerika',
  reg_us_e: 'US-Ostküste',
  reg_us_w: 'US-Westküste',
  reg_au: 'Australien',
  reg_car: 'Karibik',
};

function getRegionShortLabel(regionId: string, fullName: string): string {
  if (REGION_DISPLAY_SHORT[regionId]) return REGION_DISPLAY_SHORT[regionId];
  if (fullName.length <= 16) return fullName;
  const cleaned = fullName.replace(/\s*&\s*.*$/, '').replace(/-$/, '');
  return cleaned || fullName;
}
import {
  HEATMAP_META,
  type BuildPreview,
  type DomainId,
  type FacilityModuleId,
  type FacilityRole,
  type FacilitySpecializationId,
  type FacilityTier,
  type GameState,
  type HeatmapId,
  type HexLodLevel,
  type PlacedFacility,
  type RegionData,
  type RegionState,
  type RouteType,
  type TerrainType,
} from '../types/game';

export interface WorldMapProps {
  state: GameState;
  selectedRegionId: string | null;
  onSelectRegion: (regionId: string | null) => void;
  onBuildFacility: (
    gx: number,
    gy: number,
    tierKey: string,
    exactLonLat?: { lon: number; lat: number }
  ) => void;
  onSelectTier: (tierKey: string | null) => void;
  onSetRegionPrice?: (regionId: string, multiplier: number, commit?: boolean) => void;
  onClaimMilestone: (regionId: string) => void;
  onConfirmHq?: (
    gx: number,
    gy: number,
    exactLonLat?: { lon: number; lat: number }
  ) => void;
  onExecuteCoup?: (regionId: string) => void;
  isHqSelection?: boolean;
  selectedFacilityId?: string | null;
  onSelectFacility?: (facilityId: string | null) => void;
  onUpgradeFacility?: (facilityId: string) => void;
  onBulkUpgradeFacilities?: (regionId: string, tierKey: string) => void;
  onDemolishFacility?: (facilityId: string) => void;
  onRenameFacility?: (facilityId: string, name: string) => void;
  onAssignSpecialization?: (facilityId: string, specId: FacilitySpecializationId) => void;
  onInstallModule?: (facilityId: string, moduleId: FacilityModuleId) => void;
  onRemoveModule?: (facilityId: string, moduleId: FacilityModuleId) => void;
  /** False when covered by another full view (e.g. Upgrades overlay) so chrome, drawers & timers pause cleanly. */
  isActive?: boolean;
  /** False when another view, modal, tour, or drawer owns global Escape shortcuts. */
  keyboardEnabled?: boolean;
}

interface CameraState {
  centerWx: number;
  centerWy: number;
  pxPerWorld: number;
}

interface GridCoord {
  gx: number;
  gy: number;
  lon: number;
  lat: number;
}

interface CityLodEntry extends CityPoint {
  tier: 1 | 2;
  wx: number;
  wy: number;
}

type HexCoastLoop = WorldPolyLoop;

/** Decodes baked LOD-6 hex loops/polylines (`hex_coast_lod6.bin` / `hex_borders_lod6.bin`) with bounding boxes for fast culling. */
function decodeHexCoastLod6Loops(bytes: Uint8Array, minPts = 3): HexCoastLoop[] {
  const loops: HexCoastLoop[] = [];
  if (bytes.byteLength < 4) return loops;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 0;
  const loopCount = view.getUint32(off, true);
  off += 4;
  for (let i = 0; i < loopCount; i++) {
    if (off + 4 > view.byteLength) break;
    const ptCount = view.getUint32(off, true);
    off += 4;
    if (off + ptCount * 4 > view.byteLength) break;
    if (ptCount < minPts) {
      off += ptCount * 4;
      continue;
    }
    const coords = new Float32Array(ptCount * 2);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let j = 0; j < ptCount; j++) {
      const qx = view.getUint16(off, true);
      const qy = view.getUint16(off + 2, true);
      off += 4;
      const x = (qx / 65535) * WORLD_W;
      const y = (qy / 65535) * WORLD_H;
      coords[j * 2] = x;
      coords[j * 2 + 1] = y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    loops.push({ minX, minY, maxX, maxY, coords });
  }
  return loops;
}

/**
 * Builds a Path2D of closed coastline loops clipped strictly to `[minWx, maxWx, minWy, maxWy]`
 * via Sutherland-Hodgman (preserves exact even-odd fill parity while shrinking 50k-vertex continents to ~40 vertices per tile!).
 */
function buildClippedHexCoastPath2D(
  loops: ReadonlyArray<HexCoastLoop>,
  minWx: number,
  maxWx: number,
  minWy: number,
  maxWy: number
): Path2D {
  const path = new Path2D();
  const isUnbounded = !Number.isFinite(minWx) || !Number.isFinite(maxWx);
  const offsets =
    isUnbounded
      ? [0]
      : minWx < 0 && maxWx > WORLD_W
      ? [-WORLD_W, 0, WORLD_W]
      : minWx < 0
      ? [-WORLD_W, 0]
      : maxWx > WORLD_W
      ? [0, WORLD_W]
      : [0];
  for (let oi = 0; oi < offsets.length; oi++) {
    const ox = offsets[oi];
    const qMin = isUnbounded ? -Infinity : minWx - ox;
    const qMax = isUnbounded ? Infinity : maxWx - ox;
    for (let i = 0; i < loops.length; i++) {
      const lp = loops[i];
      if (lp.maxX < qMin || lp.minX > qMax || lp.maxY < minWy || lp.minY > maxWy) {
        continue;
      }
      if (
        isUnbounded ||
        (lp.minX >= qMin && lp.maxX <= qMax && lp.minY >= minWy && lp.maxY <= maxWy)
      ) {
        const c = lp.coords;
        path.moveTo(c[0] + ox, c[1]);
        for (let j = 2; j < c.length; j += 2) {
          path.lineTo(c[j] + ox, c[j + 1]);
        }
        path.closePath();
      } else {
        const clipped = clipClosedLoopToRect(lp.coords, qMin, qMax, minWy, maxWy);
        if (!clipped) continue;
        path.moveTo(clipped[0] + ox, clipped[1]);
        for (let j = 2; j < clipped.length; j += 2) {
          path.lineTo(clipped[j] + ox, clipped[j + 1]);
        }
        path.closePath();
      }
    }
  }
  return path;
}

/** Builds a Path2D containing only spatial stroke chunks intersecting the visible rect (O(chunks) instead of 50k vertices per tile!). */
function buildVisibleStrokeChunksPath2D(
  chunks: ReadonlyArray<SpatialStrokeChunk>,
  minWx: number,
  maxWx: number,
  minWy: number,
  maxWy: number,
  wrapHoriz = true
): Path2D | null {
  const path = new Path2D();
  let added = false;
  const offsets =
    !wrapHoriz
      ? [0]
      : minWx < 0 && maxWx > WORLD_W
      ? [-WORLD_W, 0, WORLD_W]
      : minWx < 0
      ? [-WORLD_W, 0]
      : maxWx > WORLD_W
      ? [0, WORLD_W]
      : [0];
  for (let oi = 0; oi < offsets.length; oi++) {
    const ox = offsets[oi];
    const qMin = minWx - ox;
    const qMax = maxWx - ox;
    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      if (ch.maxX < qMin || ch.minX > qMax || ch.maxY < minWy || ch.minY > maxWy) {
        continue;
      }
      const c = ch.coords;
      path.moveTo(c[0] + ox, c[1]);
      for (let j = 2; j < c.length; j += 2) {
        path.lineTo(c[j] + ox, c[j + 1]);
      }
      added = true;
    }
  }
  return added ? path : null;
}

interface HexRegionPathEntry {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  path: Path2D;
  simplePath: Path2D;
}

/**
 * Decodes `hex_region_loops_lod6.bin` into per-region Path2Ds + simplified overview Path2Ds + bounding boxes.
 * Binary layout: Uint32 regionCount | per region: Uint16 regionIdx, Uint32 loopCount |
 * per loop: Uint32 ptCount, ptCount * (Uint16 qx, Uint16 qy).
 */
function decodeHexRegionLoopsLod6(bytes: Uint8Array): Map<number, HexRegionPathEntry> {
  const map = new Map<number, HexRegionPathEntry>();
  if (bytes.byteLength < 4) return map;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 0;
  const regionCount = view.getUint32(off, true);
  off += 4;

  for (let i = 0; i < regionCount; i++) {
    if (off + 6 > view.byteLength) break;
    const ri = view.getUint16(off, true);
    const loopCount = view.getUint32(off + 2, true);
    off += 6;

    const path = new Path2D();
    const simplePath = new Path2D();
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let hasLoop = false;

    for (let l = 0; l < loopCount; l++) {
      if (off + 4 > view.byteLength) break;
      const ptCount = view.getUint32(off, true);
      off += 4;
      if (off + ptCount * 4 > view.byteLength) break;
      if (ptCount < 3) {
        off += ptCount * 4;
        continue;
      }
      const loopCoords = new Float32Array(ptCount * 2);
      let lMinX = Infinity;
      let lMinY = Infinity;
      let lMaxX = -Infinity;
      let lMaxY = -Infinity;
      for (let p = 0; p < ptCount; p++) {
        const qx = view.getUint16(off, true);
        const qy = view.getUint16(off + 2, true);
        off += 4;
        const x = (qx / 65535) * WORLD_W;
        const y = (qy / 65535) * WORLD_H;
        loopCoords[p * 2] = x;
        loopCoords[p * 2 + 1] = y;
        if (x < lMinX) lMinX = x;
        if (x > lMaxX) lMaxX = x;
        if (y < lMinY) lMinY = y;
        if (y > lMaxY) lMaxY = y;
        if (p === 0) path.moveTo(x, y);
        else path.lineTo(x, y);
      }
      path.closePath();
      if (lMinX < minX) minX = lMinX;
      if (lMaxX > maxX) maxX = lMaxX;
      if (lMinY < minY) minY = lMinY;
      if (lMaxY > maxY) maxY = lMaxY;
      if (lMaxX - lMinX >= 0.1 || lMaxY - lMinY >= 0.1) {
        const simp = simplifyClosedLoop(loopCoords, 0.08);
        if (simp.length >= 6) {
          simplePath.moveTo(simp[0], simp[1]);
          for (let j = 2; j < simp.length; j += 2) {
            simplePath.lineTo(simp[j], simp[j + 1]);
          }
          simplePath.closePath();
        }
      }
      hasLoop = true;
    }

    if (hasLoop) {
      map.set(ri, { minX, minY, maxX, maxY, path, simplePath });
    }
  }
  return map;
}

interface MapVectorBundle {
  landPath2D: Path2D;
  hexCoastLoops: HexCoastLoop[];
  hexCoastLoopsLod0: HexCoastLoop[];
  hexCoastLoopsLod1: HexCoastLoop[];
  hexCoastChunksLod0: SpatialStrokeChunk[];
  hexCoastChunksLod1: SpatialStrokeChunk[];
  hexCoastChunksLod2: SpatialStrokeChunk[];
  hexBorderLoops: HexCoastLoop[];
  hexBorderChunksLod0: SpatialStrokeChunk[];
  hexBorderChunksLod1: SpatialStrokeChunk[];
  hexBorderChunksLod2: SpatialStrokeChunk[];
  hexCoastFullPath2D: Path2D | null;
  hexBorderFullPath2D: Path2D | null;
  regionHexPaths: Map<number, HexRegionPathEntry>;
  bordersPath2D: Path2D;
  graticulePath2D: Path2D;
  equatorPath2D: Path2D;
  minimapLandPathD: string;
  cities: CityLodEntry[];
  portsByRegion: Map<string, TransportHubPoint[]>;
  airportsByRegion: Map<string, TransportHubPoint[]>;
  assets: LoadedWorldAssets;
}

type CountriesTopology = Topology<{
  countries: GeometryCollection<{ name?: string }>;
  land: GeometryCollection;
}>;

type LandTopology = Topology<{
  land: GeometryCollection;
}>;

type MapLayerMode = HeatmapId | 'clean';

const DRAG_THRESHOLD_PX = 5;
const TOUCH_DRAG_THRESHOLD_PX = 10;
const PIN_HIT_RADIUS_PX = 14;
const TOUCH_PIN_HIT_RADIUS_PX = 24;
const MINIMAP_W = 176;
const MINIMAP_H = Math.round(MINIMAP_W * (WORLD_H / WORLD_W));
const WORLD_CACHE_W = 2560;
const WORLD_CACHE_W_COMPACT = 1280;
const MAX_ZOOM_MULT = 140;
const MAX_PX_PER_WORLD_FLOOR = 260;

const NUM_INT = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
const NUM_DEC1 = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const NUM_DEC2 = new Intl.NumberFormat('de-DE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const EUR_FMT = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function kmToWorldPx(km: number): number {
  return (km / 111.32) * (WORLD_W / 360);
}

function formatEur(value: number): string {
  return `${EUR_FMT.format(Math.round(value))} €`;
}

function formatSignedEur(value: number): string {
  const rounded = Math.round(value);
  const prefix = rounded > 0 ? '+' : '';
  return `${prefix}${EUR_FMT.format(rounded)} €`;
}

function formatLonLat(lon: number, lat: number): string {
  const latStr = `${NUM_DEC2.format(Math.abs(lat))}° ${lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${NUM_DEC2.format(Math.abs(lon))}° ${lon >= 0 ? 'O' : 'W'}`;
  return `${latStr} · ${lonStr}`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

// Unified Web Mercator projection mathematically identical to lonLatToWorldPx()
const WORLD_PROJECTION: GeoProjection = geoMercator()
  .scale(WORLD_W / (2 * Math.PI))
  .translate([WORLD_W / 2, WORLD_H / 2])
  .clipExtent([
    [0, 0],
    [WORLD_W, WORLD_H],
  ]);

const MINIMAP_PROJECTION: GeoProjection = geoMercator()
  .scale(MINIMAP_W / (2 * Math.PI))
  .translate([MINIMAP_W / 2, MINIMAP_H / 2])
  .clipExtent([
    [0, 0],
    [MINIMAP_W, MINIMAP_H],
  ]);

function buildWorldPath2D(projection: GeoProjection, object: GeoPermissibleObjects): Path2D {
  const p2d = new Path2D();
  const pathGen = geoPath(projection, p2d as unknown as CanvasRenderingContext2D);
  pathGen(object);
  return p2d;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} für ${url}`);
  return (await res.json()) as T;
}

// Module-level cache: fetched strictly ONCE at runtime, ZERO static JSON bundle bloat!
let cachedMapBundle: MapVectorBundle | null = null;
let inflightMapBundlePromise: Promise<MapVectorBundle> | null = null;

function loadMapBundle(): Promise<MapVectorBundle> {
  if (cachedMapBundle) return Promise.resolve(cachedMapBundle);
  if (inflightMapBundlePromise) return inflightMapBundlePromise;

  inflightMapBundlePromise = (async () => {
    // Load lightweight minimap topology and baked binary worldGrid layers in parallel ONCE
    const [countries110Topo, assets] = await Promise.all([
      fetchJson<CountriesTopology>('/map/countries-110m.json'),
      loadWorldMapAssets('/map'),
    ]);

    const hexCoastLoops =
      assets.hexCoastLod6 && assets.hexCoastLod6.byteLength >= 4
        ? decodeHexCoastLod6Loops(assets.hexCoastLod6, 3)
        : [];
    const hexBorderLoops =
      assets.hexBordersLod6 && assets.hexBordersLod6.byteLength >= 4
        ? decodeHexCoastLod6Loops(assets.hexBordersLod6, 2)
        : [];

    // Only fetch heavy 50m TopoJSON fallbacks (1.27 MB) if baked binary hex loops are absent
    let landPath2D = new Path2D();
    let bordersPath2D = new Path2D();
    if (hexCoastLoops.length === 0 || hexBorderLoops.length === 0) {
      const [countriesTopo, landTopo] = await Promise.all([
        hexBorderLoops.length === 0
          ? fetchJson<CountriesTopology>('/map/countries-50m.json')
          : Promise.resolve(null),
        hexCoastLoops.length === 0
          ? fetchJson<LandTopology>('/map/land-50m.json')
          : Promise.resolve(null),
      ]);
      if (landTopo) {
        const landFeature = feature(
          landTopo,
          landTopo.objects.land
        ) as unknown as FeatureCollection<Geometry>;
        landPath2D = buildWorldPath2D(WORLD_PROJECTION, landFeature);
      }
      if (countriesTopo) {
        const internalBorders: MultiLineString = mesh(
          countriesTopo,
          countriesTopo.objects.countries,
          (a, b) => a !== b
        );
        bordersPath2D = buildWorldPath2D(WORLD_PROJECTION, internalBorders);
      }
    }

    // Build multi-LOD simplified loops & 40-vertex spatial stroke chunks ONCE
    // (cuts per-tile & hover geometry from ~50,000 vertices down to ~40-200 vertices!)
    const hexCoastLoopsLod0 =
      hexCoastLoops.length > 0 ? simplifyLoops(hexCoastLoops, 0.45, true, 0.35) : [];
    const hexCoastLoopsLod1 =
      hexCoastLoops.length > 0 ? simplifyLoops(hexCoastLoops, 0.14, true, 0.12) : [];
    const hexBorderLoopsLod0 =
      hexBorderLoops.length > 0 ? simplifyLoops(hexBorderLoops, 0.45, false, 0.35) : [];
    const hexBorderLoopsLod1 =
      hexBorderLoops.length > 0 ? simplifyLoops(hexBorderLoops, 0.14, false, 0.12) : [];

    const hexCoastChunksLod0 = buildSpatialStrokeChunks(hexCoastLoopsLod0, true, 40);
    const hexCoastChunksLod1 = buildSpatialStrokeChunks(hexCoastLoopsLod1, true, 40);
    const hexCoastChunksLod2 = buildSpatialStrokeChunks(hexCoastLoops, true, 40);

    const hexBorderChunksLod0 = buildSpatialStrokeChunks(hexBorderLoopsLod0, false, 40);
    const hexBorderChunksLod1 = buildSpatialStrokeChunks(hexBorderLoopsLod1, false, 40);
    const hexBorderChunksLod2 = buildSpatialStrokeChunks(hexBorderLoops, false, 40);

    const hexCoastFullPath2D =
      hexCoastLoopsLod0.length > 0
        ? buildClippedHexCoastPath2D(hexCoastLoopsLod0, -Infinity, Infinity, -Infinity, Infinity)
        : null;
    const hexBorderFullPath2D =
      hexBorderChunksLod0.length > 0
        ? buildVisibleStrokeChunksPath2D(
            hexBorderChunksLod0,
            -Infinity,
            Infinity,
            -Infinity,
            Infinity,
            false
          )
        : null;

    // Graticule & Equator Path2Ds
    const graticuleGeo = geoGraticule().step([30, 15])();
    const graticulePath2D = buildWorldPath2D(WORLD_PROJECTION, graticuleGeo);

    const equatorPath2D = new Path2D();
    equatorPath2D.moveTo(0, WORLD_H / 2);
    equatorPath2D.lineTo(WORLD_W, WORLD_H / 2);

    // Minimap silhouette from countries-110m.json
    const mmLand = feature(countries110Topo, countries110Topo.objects.land);
    const minimapLandPathD = geoPath(MINIMAP_PROJECTION)(mmLand) ?? '';

    // Sort cities so Tier 1 megacities & highest population win collision culling
    const cities: CityLodEntry[] = assets.cities
      .map((c) => {
        const { wx, wy } = lonLatToWorldPx(c.lon, c.lat, WORLD_W, WORLD_H);
        const tier: 1 | 2 = c.tier <= 1 ? 1 : 2;
        return { ...c, tier, wx, wy };
      })
      .sort((a, b) => (a.tier !== b.tier ? a.tier - b.tier : b.pop - a.pop));

    // Group real ports & airports by regionId for great-circle route anchoring
    const portsByRegion = new Map<string, TransportHubPoint[]>();
    const airportsByRegion = new Map<string, TransportHubPoint[]>();
    for (const hub of assets.hubs) {
      const target = hub.kind === 'port' ? portsByRegion : airportsByRegion;
      const list = target.get(hub.regionId);
      if (list) list.push(hub);
      else target.set(hub.regionId, [hub]);
    }

    const regionHexPaths =
      assets.hexRegionLoopsLod6 && assets.hexRegionLoopsLod6.byteLength >= 4
        ? decodeHexRegionLoopsLod6(assets.hexRegionLoopsLod6)
        : new Map<number, HexRegionPathEntry>();

    const bundle: MapVectorBundle = {
      landPath2D,
      hexCoastLoops,
      hexCoastLoopsLod0,
      hexCoastLoopsLod1,
      hexCoastChunksLod0,
      hexCoastChunksLod1,
      hexCoastChunksLod2,
      hexBorderLoops,
      hexBorderChunksLod0,
      hexBorderChunksLod1,
      hexBorderChunksLod2,
      hexCoastFullPath2D,
      hexBorderFullPath2D,
      regionHexPaths,
      bordersPath2D,
      graticulePath2D,
      equatorPath2D,
      minimapLandPathD,
      cities,
      portsByRegion,
      airportsByRegion,
      assets,
    };

    cachedMapBundle = bundle;
    return bundle;
  })().catch((err) => {
    inflightMapBundlePromise = null;
    throw err;
  });

  return inflightMapBundlePromise;
}

function getTexIndexFromLonLat(lon: number, lat: number): { tx: number; ty: number; idx: number } {
  const tx = clamp(Math.floor(((lon + 180) / 360) * TEX_W), 0, TEX_W - 1);
  const ty = clamp(Math.floor(((90 - lat) / 180) * TEX_H), 0, TEX_H - 1);
  return { tx, ty, idx: ty * TEX_W + tx };
}

const BASE_LAYER_ITEMS: Array<{ id: HeatmapId; label: string; hint: string }> = [
  { id: 'climate', label: 'Klima', hint: 'Monatlich gleitende Temperaturen' },
  { id: 'wealth', label: 'Städte & Mieten', hint: 'Kaufkraft & Standortkosten' },
  { id: 'logistics', label: 'Versorgung & Verderb', hint: 'Lieferwege & Frische' },
];

const DOMAIN_LAYER_ITEMS: Array<{
  id: HeatmapId;
  domain: DomainId;
  label: string;
  hint: string;
}> = [
  { id: 'underworld', domain: 'mafia', label: 'Unterwelt', hint: 'Schattenmärkte & Häfen' },
  { id: 'ecosystem', domain: 'biologie', label: 'Ökosystem', hint: 'Lebensräume & Wärme' },
  { id: 'military', domain: 'militaer', label: 'Militär', hint: 'Stützpunkte & Engpässe' },
  { id: 'burnout', domain: 'guru', label: 'Resonanz', hint: 'Offenheit für Gemeinschaften' },
  { id: 'orbital', domain: 'raumfahrt', label: 'Orbital', hint: 'Startzonen am Äquator' },
  { id: 'ore', domain: 'explosiv', label: 'Rohstoffe', hint: 'Eisen, Lithium & Seltene Erden' },
];

const HEATMAP_LEGEND_GRADIENTS: Record<HeatmapId, string> = {
  terrain:
    'linear-gradient(90deg, #0b1c30 0%, #3d5649 25%, #2b4536 45%, #8a6539 65%, #5b5550 82%, #86a3b8 100%)',
  population:
    'linear-gradient(90deg, #16202e 0%, #0f766e 38%, #d97706 72%, #fef08a 100%)',
  climate:
    'linear-gradient(90deg, #1e3a8a 0%, #38bdf8 26%, #14b8a6 46%, #a3e635 64%, #f59e0b 82%, #dc2626 100%)',
  wealth:
    'linear-gradient(90deg, #1e293b 0%, #2563eb 36%, #10b981 68%, #fbbf24 100%)',
  competition:
    'linear-gradient(90deg, #14532d 0%, #ca8a04 48%, #dc2626 100%)',
  authority:
    'linear-gradient(90deg, #1e3a3a 0%, #d97706 52%, #e11d48 100%)',
  coverage:
    'linear-gradient(90deg, #15803d 0%, #14b8a6 40%, #eab308 70%, #ef4444 100%)',
  logistics:
    'linear-gradient(90deg, #15803d 0%, #84cc16 32%, #f59e0b 65%, #dc2626 100%)',
  underworld:
    'linear-gradient(90deg, #1e1b24 0%, #7f1d1d 48%, #ef4444 100%)',
  ecosystem:
    'linear-gradient(90deg, #112218 0%, #15803d 48%, #a3e635 100%)',
  military:
    'linear-gradient(90deg, #161d14 0%, #4d7c0f 50%, #bef264 100%)',
  burnout:
    'linear-gradient(90deg, #191426 0%, #7e22ce 52%, #e9d5ff 100%)',
  orbital:
    'linear-gradient(90deg, #0b1930 0%, #0891b2 55%, #67e8f9 100%)',
  ore:
    'linear-gradient(90deg, #1c1917 0%, #854d0e 45%, #facc15 100%)',
};

const ROLE_META: Record<
  FacilityRole,
  {
    label: string;
    short: string;
    color: string;
    stroke: string;
    badgeClass: string;
  }
> = {
  retail: {
    label: 'Filiale',
    short: 'Filiale',
    color: '#f59e0b',
    stroke: '#fef3c7',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
  hub: {
    label: 'Produktions-Hub',
    short: 'Hub',
    color: '#ea580c',
    stroke: '#fed7aa',
    badgeClass: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  },
  launder: {
    label: 'Geldwäsche',
    short: 'Wäsche',
    color: '#ef4444',
    stroke: '#fecaca',
    badgeClass: 'bg-red-500/20 text-red-300 border-red-500/40',
  },
  temple: {
    label: 'Tempel',
    short: 'Tempel',
    color: '#a855f7',
    stroke: '#f3e8ff',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  },
  military: {
    label: 'Militär',
    short: 'Militär',
    color: '#84cc16',
    stroke: '#ecfccb',
    badgeClass: 'bg-lime-500/20 text-lime-300 border-lime-500/40',
  },
  spaceport: {
    label: 'Weltraumbahnhof',
    short: 'Startplatz',
    color: '#06b6d4',
    stroke: '#cffafe',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  },
  satellite: {
    label: 'Satellit',
    short: 'Satellit',
    color: '#22d3ee',
    stroke: '#ecfeff',
    badgeClass: 'bg-cyan-400/20 text-cyan-200 border-cyan-400/40',
  },
  carrier: {
    label: 'Suppen-Träger',
    short: 'Träger',
    color: '#38bdf8',
    stroke: '#e0f2fe',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  },
  mine: {
    label: 'Spreng-Tagebau',
    short: 'Mine',
    color: '#eab308',
    stroke: '#fef9c3',
    badgeClass: 'bg-yellow-500/20 text-yellow-200 border-yellow-500/40',
  },
  smelter: {
    label: 'Suppen-Hochofen',
    short: 'Hochofen',
    color: '#f97316',
    stroke: '#ffedd5',
    badgeClass: 'bg-orange-500/20 text-orange-200 border-orange-500/40',
  },
  armory: {
    label: 'Rüstungsschmiede',
    short: 'Schmiede',
    color: '#b91c1c',
    stroke: '#fecaca',
    badgeClass: 'bg-red-700/20 text-red-200 border-red-500/40',
  },
};

const ROUTE_STYLE: Record<
  RouteType,
  { color: string; strokeWidth: number; dashArray?: string; animClass: string }
> = {
  land: { color: '#f59e0b', strokeWidth: 1.45, animClass: '' },
  sea: {
    color: '#38bdf8',
    strokeWidth: 1.35,
    dashArray: '5 4',
    animClass: 'route-flow-slow',
  },
  air: {
    color: '#e2e8f0',
    strokeWidth: 1.2,
    dashArray: '2.5 4',
    animClass: 'route-flow',
  },
  ant: {
    color: '#10b981',
    strokeWidth: 1.4,
    dashArray: '1.5 3',
    animClass: 'route-flow-fast',
  },
  military: {
    color: '#84cc16',
    strokeWidth: 1.55,
    dashArray: '7 3',
    animClass: 'route-flow',
  },
  rocket: {
    color: '#22d3ee',
    strokeWidth: 1.9,
    dashArray: '9 4',
    animClass: 'route-flow-fast',
  },
};

type RGB = [number, number, number];

const RAMP_POP: Array<[number, RGB]> = [
  [0.0, [22, 32, 46]],
  [0.25, [18, 72, 78]],
  [0.52, [15, 118, 110]],
  [0.75, [217, 119, 6]],
  [1.0, [254, 240, 138]],
];

const RAMP_CLIMATE: Array<[number, RGB]> = [
  [0.0, [30, 58, 138]], // -25 C
  [0.25, [56, 189, 248]], // -9 C
  [0.45, [20, 184, 166]], // +4 C
  [0.64, [163, 230, 53]], // +17 C
  [0.82, [245, 158, 11]], // +28 C
  [1.0, [220, 38, 38]], // +40 C
];

const RAMP_WEALTH: Array<[number, RGB]> = [
  [0.0, [30, 41, 59]],
  [0.35, [37, 99, 235]],
  [0.68, [16, 185, 129]],
  [1.0, [251, 191, 36]],
];

const RAMP_COMP: Array<[number, RGB]> = [
  [0.0, [20, 83, 45]],
  [0.48, [202, 138, 4]],
  [0.8, [234, 88, 12]],
  [1.0, [220, 38, 38]],
];

const RAMP_AUTH: Array<[number, RGB]> = [
  [0.0, [30, 58, 58]],
  [0.45, [161, 98, 7]],
  [0.76, [217, 119, 6]],
  [1.0, [225, 29, 72]],
];

const RAMP_LOGISTICS: Array<[number, RGB]> = [
  [0.0, [21, 128, 61]],
  [0.25, [132, 204, 22]],
  [0.55, [245, 158, 11]],
  [1.0, [220, 38, 38]],
];

const RAMP_UNDERWORLD: Array<[number, RGB]> = [
  [0.0, [28, 24, 34]],
  [0.45, [127, 29, 29]],
  [0.8, [220, 38, 38]],
  [1.0, [252, 165, 165]],
];

const RAMP_ECO: Array<[number, RGB]> = [
  [0.0, [17, 34, 24]],
  [0.45, [21, 128, 61]],
  [0.82, [132, 204, 22]],
  [1.0, [217, 249, 157]],
];

const RAMP_MIL: Array<[number, RGB]> = [
  [0.0, [22, 29, 20]],
  [0.45, [77, 124, 15]],
  [0.8, [163, 230, 53]],
  [1.0, [236, 252, 203]],
];

const RAMP_BURNOUT: Array<[number, RGB]> = [
  [0.0, [25, 20, 38]],
  [0.45, [107, 33, 168]],
  [0.78, [192, 132, 252]],
  [1.0, [243, 232, 255]],
];

const RAMP_ORBITAL: Array<[number, RGB]> = [
  [0.0, [11, 25, 48]],
  [0.45, [8, 145, 178]],
  [0.82, [34, 211, 238]],
  [1.0, [207, 250, 254]],
];

const OPERATIONAL_HEATMAPS = new Set<MapLayerMode>([
  'coverage',
  'logistics',
  'ecosystem',
  'military',
  'orbital',
]);

const RAMP_LUT_CACHE = new WeakMap<Array<[number, RGB]>, string[]>();
const RAMP_LUT_STEPS = 32;

function getRampLut(ramp: Array<[number, RGB]>): string[] {
  let lut = RAMP_LUT_CACHE.get(ramp);
  if (lut) return lut;
  lut = new Array<string>(RAMP_LUT_STEPS);
  for (let s = 0; s < RAMP_LUT_STEPS; s++) {
    const t = s / (RAMP_LUT_STEPS - 1);
    let i = 0;
    while (i < ramp.length - 2 && t > ramp[i + 1][0]) i++;
    const [t0, c0] = ramp[i];
    const [t1, c1] = ramp[i + 1];
    const f = (t - t0) / (t1 - t0 || 1);
    const r = Math.round(c0[0] + (c1[0] - c0[0]) * f);
    const g = Math.round(c0[1] + (c1[1] - c0[1]) * f);
    const b = Math.round(c0[2] + (c1[2] - c0[2]) * f);
    lut[s] = `rgb(${r},${g},${b})`;
  }
  RAMP_LUT_CACHE.set(ramp, lut);
  return lut;
}

function sampleRampCss(ramp: Array<[number, RGB]>, tRaw: number): string {
  const t = tRaw <= 0 ? 0 : tRaw >= 1 ? 1 : tRaw;
  const idx = Math.round(t * (RAMP_LUT_STEPS - 1));
  return getRampLut(ramp)[idx];
}

function getHexTerrainColor(terrain: TerrainType): string {
  switch (terrain) {
    case 1:
      return '#3d5649';
    case 2:
      return '#2b4536';
    case 3:
      return '#605852';
    case 4:
      return '#8a6539';
    case 5:
      return '#86a3b8';
    default:
      return '#2b4238';
  }
}

function blendHexColorWithAmber(color: string, blend: number): string {
  let r = 47;
  let g = 93;
  let b = 66;
  if (color.startsWith('#') && color.length === 7) {
    r = parseInt(color.slice(1, 3), 16);
    g = parseInt(color.slice(3, 5), 16);
    b = parseInt(color.slice(5, 7), 16);
  } else if (color.startsWith('rgb(')) {
    const parts = color.slice(4, -1).split(',');
    r = Number(parts[0]) || r;
    g = Number(parts[1]) || g;
    b = Number(parts[2]) || b;
  }
  return `rgb(${Math.round(r * (1 - blend) + 245 * blend)},${Math.round(
    g * (1 - blend) + 158 * blend
  )},${Math.round(b * (1 - blend) + 11 * blend)})`;
}

function getHexLayerColor(
  layer: MapLayerMode,
  cell: HexCellSample,
  regionShare: number,
  regionCompBonus: number,
  fastFoodBreakShift: number
): string | null {
  if (layer === 'clean') {
    const base = getHexBiomeColor(cell.biome, cell.toneJitter);
    if (regionShare > 1) {
      const blend = clamp((regionShare / 100) * 0.44 + 0.08, 0.08, 0.48);
      return blendHexColorWithAmber(base, blend);
    }
    return base;
  }
  switch (layer) {
    case 'terrain':
      return getHexTerrainColor(cell.terrain);
    case 'population':
      return sampleRampCss(RAMP_POP, cell.pop / 100);
    case 'climate':
      return sampleRampCss(RAMP_CLIMATE, (cell.tempC + 25) / 65);
    case 'wealth':
      return sampleRampCss(RAMP_WEALTH, cell.wealth / 100);
    case 'competition':
      return sampleRampCss(
        RAMP_COMP,
        clamp(cell.comp + regionCompBonus - fastFoodBreakShift, 0, 100) / 100
      );
    case 'authority':
      return sampleRampCss(RAMP_AUTH, cell.auth / 100);
    case 'underworld':
      return sampleRampCss(RAMP_UNDERWORLD, cell.uw / 100);
    case 'burnout':
      return sampleRampCss(RAMP_BURNOUT, cell.burnout / 100);
    case 'ore': {
      const v = clamp(cell.ore / 100, 0, 1);
      return `rgb(${Math.round(28 + v * 222)},${Math.round(25 + v * 179)},${Math.round(
        23 + v * 12
      )})`;
    }
    default:
      return null;
  }
}

function getFacilityLod6Hex(fac: PlacedFacility): { col: number; row: number } {
  if (
    typeof fac.hexCol === 'number' &&
    Number.isFinite(fac.hexCol) &&
    typeof fac.hexRow === 'number' &&
    Number.isFinite(fac.hexRow)
  ) {
    return { col: fac.hexCol, row: fac.hexRow };
  }
  const ll = getFacilityLonLat(fac);
  return lonLatToHex(ll.lon, ll.lat, HEX_MAX_LOD);
}

const HEX_CATCHMENT_PATH_CACHE = new Map<string, { fillD: string; strokeD: string }>();
const MAX_CATCHMENT_CACHE_ENTRIES = 1800;

/**
 * Builds (and caches) an SVG path string tracing the outer boundary of a hexagonal catchment disk
 * centered on (centerCol, centerRow) on the given LOD. Antimeridian-safe via local col unwrapping.
 */
function buildHexCatchmentSvgPath(
  centerCol: number,
  centerRow: number,
  radiusHex: number,
  lod: HexLodLevel,
  hexR: number,
  landOnly: boolean
): { fillD: string; strokeD: string } {
  const maskReady = isHexLandMaskHydrated();
  const cacheKey = `${lod}|${maskReady ? 1 : 0}|${landOnly ? 1 : 0}|${centerCol},${centerRow}|${radiusHex}`;
  const cached = HEX_CATCHMENT_PATH_CACHE.get(cacheKey);
  if (cached) {
    // Touch for simple LRU eviction order
    HEX_CATCHMENT_PATH_CACHE.delete(cacheKey);
    HEX_CATCHMENT_PATH_CACHE.set(cacheKey, cached);
    return cached;
  }

  const spiral = hexSpiral(centerCol, centerRow, radiusHex, lod);
  const cells =
    landOnly && maskReady
      ? spiral.filter((c) => isHexLand(c.col, c.row, lod))
      : spiral;
  if (cells.length === 0) {
    const empty = { fillD: '', strokeD: '' };
    HEX_CATCHMENT_PATH_CACHE.set(cacheKey, empty);
    return empty;
  }

  const cfg = HEX_LOD_CONFIGS[lod];
  const halfCols = cfg.cols >> 1;
  const memberKeys = new Set<string>();
  const unwrappedCells: Array<{ col: number; row: number }> = new Array(cells.length);
  const fillSegs: string[] = [];

  for (let i = 0; i < cells.length; i++) {
    const { col, row } = cells[i];
    memberKeys.add(`${col},${row}`);
    let uCol = col;
    if (uCol - centerCol > halfCols) uCol -= cfg.cols;
    else if (uCol - centerCol < -halfCols) uCol += cfg.cols;
    unwrappedCells[i] = { col: uCol, row };

    const { wx, wy } = hexToWorldPxRaw(uCol, row, lod);
    const pts = buildHexPolygonPoints(wx, wy, hexR * 1.008);
    fillSegs.push(
      `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}` +
        `L${pts[1].x.toFixed(2)},${pts[1].y.toFixed(2)}` +
        `L${pts[2].x.toFixed(2)},${pts[2].y.toFixed(2)}` +
        `L${pts[3].x.toFixed(2)},${pts[3].y.toFixed(2)}` +
        `L${pts[4].x.toFixed(2)},${pts[4].y.toFixed(2)}` +
        `L${pts[5].x.toFixed(2)},${pts[5].y.toFixed(2)}Z`
    );
  }

  const strokeSegs: string[] = [];
  const collector = {
    moveTo(x: number, y: number) {
      strokeSegs.push(`M${x.toFixed(2)},${y.toFixed(2)}`);
    },
    lineTo(x: number, y: number) {
      strokeSegs.push(`L${x.toFixed(2)},${y.toFixed(2)}`);
    },
  };
  traceHexSetBoundaryPath(collector, memberKeys, unwrappedCells, lod, hexR);
  const result = { fillD: fillSegs.join(''), strokeD: strokeSegs.join('') };
  if (HEX_CATCHMENT_PATH_CACHE.size >= MAX_CATCHMENT_CACHE_ENTRIES) {
    const oldestKey = HEX_CATCHMENT_PATH_CACHE.keys().next().value;
    if (oldestKey !== undefined) HEX_CATCHMENT_PATH_CACHE.delete(oldestKey);
  }
  HEX_CATCHMENT_PATH_CACHE.set(cacheKey, result);
  return result;
}

/** Converts a real-world catchment radius in km to a fixed LOD-6 hex ring count at the given latitude (zoom-independent!). */
function kmToLod6HexRadius(catchmentKm: number, latDeg: number): number {
  const hexKmAtLat =
    (HEX_LOD_CONFIGS[HEX_MAX_LOD].hexW *
      40075.016686 *
      Math.max(0.18, Math.cos((latDeg * Math.PI) / 180))) /
    WORLD_W;
  return clamp(Math.round(catchmentKm / Math.max(4, hexKmAtLat)), 1, 10);
}

interface TerrainCache {
  canvas: HTMLCanvasElement;
  mapBundle: MapVectorBundle;
  key: string;
  mode: 'world' | 'viewport';
  worldX0: number;
  worldY0: number;
  worldW: number;
  worldH: number;
  pxPerWorld: number;
  cacheW: number;
  cacheH: number;
  dpr: number;
}

function getPriceSentiment(mult: number): { label: string; colorClass: string } {
  if (mult < 0.85) return { label: 'Kampfpreis', colorClass: 'text-emerald-300' };
  if (mult <= 1.08) return { label: 'Marktgerecht', colorClass: 'text-amber-300' };
  if (mult <= 1.32) return { label: 'Premium', colorClass: 'text-orange-300' };
  return { label: 'Luxus / Risiko', colorClass: 'text-rose-300' };
}

function getTierIcon(role: FacilityRole) {
  switch (role) {
    case 'hub':
      return <Building2 className="h-3.5 w-3.5" />;
    case 'launder':
      return <ShieldAlert className="h-3.5 w-3.5" />;
    case 'temple':
      return <Sparkles className="h-3.5 w-3.5" />;
    case 'military':
      return <Crosshair className="h-3.5 w-3.5" />;
    case 'spaceport':
      return <Rocket className="h-3.5 w-3.5" />;
    case 'satellite':
      return <Radio className="h-3.5 w-3.5" />;
    case 'carrier':
      return <Anchor className="h-3.5 w-3.5" />;
    default:
      return <Store className="h-3.5 w-3.5" />;
  }
}

function getRegionTotalFacilities(
  rs: RegionState | undefined,
  placed: PlacedFacility[],
  regionId: string
): number {
  const fromPlaced = placed.filter((f) => f.regionId === regionId).length;
  if (fromPlaced > 0) return fromPlaced;
  if (!rs) return 0;
  return rs.facilities.reduce((sum, f) => sum + f.count, 0);
}

const REGION_ANCHOR_CACHE = new Map<
  string,
  { wx: number; wy: number; lon: number; lat: number }
>();

function getRegionWorldAnchor(regionId: string): { wx: number; wy: number; lon: number; lat: number } {
  const cached = REGION_ANCHOR_CACHE.get(regionId);
  if (cached) return cached;
  const ll = REGION_LON_LAT[regionId] ?? { lon: 10.5, lat: 50.8 };
  const p = lonLatToWorldPx(ll.lon, ll.lat, WORLD_W, WORLD_H);
  const entry = { ...p, ...ll };
  REGION_ANCHOR_CACHE.set(regionId, entry);
  return entry;
}

function findClosestPair<T extends { lon: number; lat: number }>(
  aList: T[],
  bList: T[]
): [T, T] | null {
  if (aList.length === 0 || bList.length === 0) return null;
  let bestA = aList[0];
  let bestB = bList[0];
  let bestD = Infinity;
  for (const a of aList) {
    for (const b of bList) {
      const d = haversineKm(a.lon, a.lat, b.lon, b.lat);
      if (d < bestD) {
        bestD = d;
        bestA = a;
        bestB = b;
      }
    }
  }
  return [bestA, bestB];
}

function segmentsToSvgPath(segments: Array<Array<{ lon: number; lat: number }>>): string[] {
  const flat: Array<{ lon: number; lat: number }> = [];
  for (const seg of segments) {
    for (const pt of seg) flat.push(pt);
  }
  if (flat.length < 2) return [];
  let prevWx = lonLatToWorldPx(flat[0].lon, flat[0].lat, WORLD_W, WORLD_H).wx;
  const parts: string[] = [];
  for (let idx = 0; idx < flat.length; idx++) {
    const raw = lonLatToWorldPx(flat[idx].lon, flat[idx].lat, WORLD_W, WORLD_H);
    const wx = idx === 0 ? raw.wx : computeWrappedRouteTargetX(prevWx, raw.wx, WORLD_W);
    prevWx = wx;
    parts.push(`${idx === 0 ? 'M' : 'L'} ${wx.toFixed(1)} ${raw.wy.toFixed(1)}`);
  }
  return [parts.join(' ')];
}

/** Note: Facility markers and clusters are rendered in screen-space on Canvas (BuildingHexRenderer). */

export const WorldMap: React.FC<WorldMapProps> = ({
  state,
  selectedRegionId,
  onSelectRegion,
  onBuildFacility,
  onSelectTier,
  onSetRegionPrice,
  onClaimMilestone,
  onConfirmHq,
  onExecuteCoup,
  isHqSelection = false,
  selectedFacilityId,
  onSelectFacility,
  onUpgradeFacility,
  onBulkUpgradeFacilities,
  onDemolishFacility,
  onRenameFacility,
  onAssignSpecialization,
  onInstallModule,
  onRemoveModule,
  isActive = true,
  keyboardEnabled = true,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const viewportRectRef = useRef<{ left: number; top: number; width: number; height: number }>({
    left: 0,
    top: 0,
    width: 1000,
    height: 500,
  });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const tooltipClientRef = useRef<{ x: number; y: number } | null>(null);
  const terrainCacheRef = useRef<TerrainCache | null>(null);
  const terrainTileCacheRef = useRef<{
    mapBundle: MapVectorBundle | null;
    key: string;
    zoomBucket: number;
    dpr: number;
    tiles: Map<string, HTMLCanvasElement>;
    freeList: HTMLCanvasElement[];
  }>({ mapBundle: null, key: '', zoomBucket: -999, dpr: 1, tiles: new Map(), freeList: [] });
  const tileRenderRafRef = useRef<number | null>(null);
  const hexCountryBorderCacheRef = useRef<{
    mapBundle: MapVectorBundle | null;
    maskHydrated: boolean;
    paths: Map<HexLodLevel, Path2D>;
  }>({ mapBundle: null, maskHydrated: false, paths: new Map() });
  const minimapRef = useRef<SVGSVGElement | null>(null);
  const [spriteRevision, setSpriteRevision] = useState(0);
  const animPhaseRef = useRef(0);
  const overlayDrawFnRef = useRef<(() => void) | null>(null);
  const visibleSpriteCountRef = useRef(0);
  const overlayCoastClipCacheRef = useRef<{
    mapBundle: MapVectorBundle | null;
    key: string;
    path: Path2D;
  } | null>(null);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);

  useEffect(() => {
    setBuildingSpriteLoadListener(() => setSpriteRevision((r) => r + 1));
    preloadCoreBuildingSprites();
    return () => {
      setBuildingSpriteLoadListener(null);
    };
  }, []);

  // Release GPU backing stores on unmount to prevent mobile browser WebKit/Blink OOM
  useEffect(() => {
    const tilePool = terrainTileCacheRef.current;
    return () => {
      if (tileRenderRafRef.current !== null) {
        cancelAnimationFrame(tileRenderRafRef.current);
        tileRenderRafRef.current = null;
      }
      for (const c of tilePool.tiles.values()) {
        c.width = 0;
        c.height = 0;
      }
      tilePool.tiles.clear();
      for (const c of tilePool.freeList) {
        c.width = 0;
        c.height = 0;
      }
      tilePool.freeList.length = 0;
      if (terrainCacheRef.current) {
        terrainCacheRef.current.canvas.width = 0;
        terrainCacheRef.current.canvas.height = 0;
        terrainCacheRef.current = null;
      }
    };
  }, []);

  const [mapBundle, setMapBundle] = useState<MapVectorBundle | null>(cachedMapBundle);
  const [mapLoadError, setMapLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 1000, h: 500 });
  const [camera, setCamera] = useState<CameraState>({
    centerWx: WORLD_W / 2,
    centerWy: WORLD_H / 2,
    pxPerWorld: 0,
  });
  const [isDragging, setIsDragging] = useState(false);

  // Clean v3.0 EPSG:4326 base map + single top-left "Ebenen" popover
  const [heatmapOpacity] = useState(0.68);
  const [activeHeatmap, setActiveHeatmap] = useState<MapLayerMode>('clean');
  const [heatmapOpen, setHeatmapOpen] = useState(false);
  const [showRoutes, setShowRoutes] = useState(true);

  // Spatial cursor & selection (tooltip screen coordinates updated via DOM ref — zero React re-renders per mouse pixel!)
  const [hoverCoord, setHoverCoord] = useState<{
    gx: number;
    gy: number;
    lon: number;
    lat: number;
    hexKey: string;
  } | null>(null);
  const [hoveredRegionId, setHoveredRegionId] = useState<string | null>(null);
  const [hoveredFacilityId, setHoveredFacilityId] = useState<string | null>(null);
  const [hoveredHex, setHoveredHex] = useState<{
    col: number;
    row: number;
    lod: HexLodLevel;
  } | null>(null);
  const [selectedCell, setSelectedCell] = useState<GridCoord | null>(null);
  const [internalSelectedFacilityId, setInternalSelectedFacilityId] = useState<string | null>(null);
  const [buildBarOpen, setBuildBarOpen] = useState<boolean>(false);
  const [locationDetailsOpen, setLocationDetailsOpen] = useState<boolean>(false);

  const effectiveSelectedFacilityId =
    selectedFacilityId !== undefined ? selectedFacilityId : internalSelectedFacilityId;

  const setSelectedFacility = useCallback(
    (facilityId: string | null) => {
      if (onSelectFacility) onSelectFacility(facilityId);
      setInternalSelectedFacilityId(facilityId);
    },
    [onSelectFacility]
  );

  const gestureLayerRef = useRef<HTMLDivElement | null>(null);
  const pendingCameraRef = useRef<CameraState | null>(null);
  const pendingTransformRef = useRef<string>('');
  const gestureRafRef = useRef<number | null>(null);
  const wheelRafRef = useRef<number | null>(null);
  const wheelCommitTimerRef = useRef<number | null>(null);
  const wheelGestureRef = useRef<{
    basePx: number;
    baseLeft: number;
    baseTop: number;
    targetPx: number;
    tx: number;
    ty: number;
    targetCamera: CameraState;
  } | null>(null);
  const hoverRafRef = useRef<number | null>(null);
  const pendingHoverEventRef = useRef<{
    clientX: number;
    clientY: number;
    pointerType: string;
  } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startCenterWx: number;
    startCenterWy: number;
    startPxPerWorld: number;
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    startCenterWx: WORLD_W / 2,
    startCenterWy: WORLD_H / 2,
    startPxPerWorld: 1,
  });

  const minimapDragRef = useRef(false);
  const wasPinchingRef = useRef(false);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    active: boolean;
    initialDist: number;
    initialPxPerWorld: number;
    anchorWorldX: number;
    anchorWorldY: number;
    anchorScreenOffsetX: number;
    anchorScreenOffsetY: number;
    startMidX: number;
    startMidY: number;
  }>({
    active: false,
    initialDist: 1,
    initialPxPerWorld: 1,
    anchorWorldX: WORLD_W / 2,
    anchorWorldY: WORLD_H / 2,
    anchorScreenOffsetX: 0,
    anchorScreenOffsetY: 0,
    startMidX: 0,
    startMidY: 0,
  });

  // Cancel any pending rAF gesture/wheel/hover callbacks on unmount
  useEffect(() => {
    return () => {
      if (gestureRafRef.current !== null) {
        cancelAnimationFrame(gestureRafRef.current);
        gestureRafRef.current = null;
      }
      if (wheelRafRef.current !== null) {
        cancelAnimationFrame(wheelRafRef.current);
        wheelRafRef.current = null;
      }
      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
        wheelCommitTimerRef.current = null;
      }
      if (hoverRafRef.current !== null) {
        cancelAnimationFrame(hoverRafRef.current);
        hoverRafRef.current = null;
      }
    };
  }, []);

  // Load Natural Earth TopoJSON + 720x360 binary layers asynchronously once
  useEffect(() => {
    if (cachedMapBundle) {
      setMapBundle(cachedMapBundle);
      setMapLoadError(null);
      return;
    }
    let cancelled = false;
    setMapLoadError(null);
    loadMapBundle()
      .then((bundle) => {
        if (!cancelled) setMapBundle(bundle);
      })
      .catch((err) => {
        if (!cancelled) {
          setMapLoadError(
            err instanceof Error ? err.message : 'Kartendaten konnten nicht geladen werden.'
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  const grid = useMemo(() => getWorldGrid(), [mapBundle]);
  const gridW = grid.width;
  const gridH = grid.height;

  const placedFacilities: PlacedFacility[] = state.placedFacilities ?? [];
  const facilityById = useMemo(() => {
    const map = new Map<string, PlacedFacility>();
    for (const f of placedFacilities) map.set(f.id, f);
    return map;
  }, [placedFacilities]);

  // Stable visual/spatial signature so daily economy ticks that only update profit/portions
  // NEVER force recomputing world coordinates, hex clusters, minimap markers, or Canvas overlays!
  const facilityVisualSig = useMemo(() => {
    if (placedFacilities.length === 0) return '';
    const parts = new Array<string>(placedFacilities.length);
    for (let i = 0; i < placedFacilities.length; i++) {
      const f = placedFacilities[i];
      const isAlert = f.supplyRatio < 0.9 || f.dailySpoilageRate > 0.25 ? 1 : 0;
      const highOverlap = f.cannibalizationPct > 25 ? 1 : 0;
      const sightBucket = f.sightingScore > 45 ? 2 : f.sightingScore > 0 ? 1 : 0;
      const modsKey = f.installedModules && f.installedModules.length > 0 ? f.installedModules.join(',') : '';
      parts[i] = `${f.id}:${f.hexCol ?? f.gx}:${f.hexRow ?? f.gy}:${f.tierKey}:${f.role}:${f.specialization ?? ''}:${modsKey}:${isAlert}${highOverlap}${sightBucket}`;
    }
    return parts.join('|');
  }, [placedFacilities]);

  const placedFacilitiesRef = useRef(placedFacilities);
  placedFacilitiesRef.current = placedFacilities;

  const { precomputedFacilities, precomputedFacilityById } = useMemo(() => {
    const cur = placedFacilitiesRef.current;
    const list: Array<{
      fac: PlacedFacility;
      col6: number;
      row6: number;
      lon: number;
      lat: number;
      wx: number;
      wy: number;
      km: number;
      padWorld: number;
      isAlert: boolean;
      highOverlap: boolean;
      sightingScore: number;
      isHub: boolean;
    }> = new Array(cur.length);
    const byId = new Map<string, (typeof list)[number]>();
    for (let i = 0; i < cur.length; i++) {
      const fac = cur[i];
      const h6 = getFacilityLod6Hex(fac);
      const ll = getFacilityLonLat(fac);
      const pt = lonLatToWorldPx(ll.lon, ll.lat, WORLD_W, WORLD_H);
      const km = getFacilityCatchmentKm(fac.tierKey, fac.role);
      const padWorld = Math.max(8, kmToWorldPx(km) * 1.45);
      const entry = {
        fac,
        col6: h6.col,
        row6: h6.row,
        lon: ll.lon,
        lat: ll.lat,
        wx: pt.wx,
        wy: pt.wy,
        km,
        padWorld,
        isAlert: fac.supplyRatio < 0.9 || fac.dailySpoilageRate > 0.25,
        highOverlap: fac.cannibalizationPct > 25,
        sightingScore: fac.sightingScore,
        isHub: isHubRole(fac.role),
      };
      list[i] = entry;
      byId.set(fac.id, entry);
    }
    return { precomputedFacilities: list, precomputedFacilityById: byId };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facilityVisualSig]);

  const selectedFacility = effectiveSelectedFacilityId
    ? facilityById.get(effectiveSelectedFacilityId) ?? null
    : null;

  const seasonInfo = useMemo(() => getSeasonInfo(state.day), [state.day]);
  const discoveredDomains = useMemo(() => getDiscoveredDomains(state), [state]);
  const visibleDomainLayers = useMemo(
    () => DOMAIN_LAYER_ITEMS.filter((item) => discoveredDomains.includes(item.domain)),
    [discoveredDomains]
  );

  // If a domain layer is no longer discovered (e.g. new run), fall back to clean map
  useEffect(() => {
    const domItem = DOMAIN_LAYER_ITEMS.find((d) => d.id === activeHeatmap);
    if (domItem && !discoveredDomains.includes(domItem.domain)) {
      setActiveHeatmap('clean');
    }
  }, [activeHeatmap, discoveredDomains]);

  const unlockedTiers: FacilityTier[] = state.mods.unlockedFacilityTiers;
  const isSelectMode = !isHqSelection && state.selectedFacilityTierKey === null;

  const activeTierKey: string | null = useMemo(() => {
    if (isHqSelection) return unlockedTiers[0]?.key ?? 'stand';
    if (state.selectedFacilityTierKey === null) return null;
    if (unlockedTiers.some((t) => t.key === state.selectedFacilityTierKey)) {
      return state.selectedFacilityTierKey;
    }
    return unlockedTiers[0]?.key ?? null;
  }, [isHqSelection, state.selectedFacilityTierKey, unlockedTiers]);

  const activeTier: FacilityTier | null = useMemo(() => {
    if (!activeTierKey) return null;
    return (
      unlockedTiers.find((t) => t.key === activeTierKey) ??
      FACILITY_TIER_MAP[activeTierKey] ??
      FACILITY_TIER_MAP['stand'] ?? {
        key: 'stand',
        buildCostEur: 180,
        capacity: 120,
        upkeepEur: 15,
        reachRadius: 2,
        role: 'retail' as FacilityRole,
      }
    );
  }, [unlockedTiers, activeTierKey]);

  const activeRole: FacilityRole = isHqSelection
    ? 'retail'
    : activeTier
    ? activeTier.role ?? getFacilityRoleForTierKey(activeTier.key)
    : 'retail';

  // Clear transient hover, popover, expanded mobile sheet & active drag state whenever the map leaves foreground
  useEffect(() => {
    if (isActive) return;
    if (hoverRafRef.current !== null) {
      cancelAnimationFrame(hoverRafRef.current);
      hoverRafRef.current = null;
    }
    pendingHoverEventRef.current = null;
    tooltipClientRef.current = null;
    dragRef.current.active = false;
    dragRef.current.moved = false;
    minimapDragRef.current = false;
    pinchRef.current.active = false;
    pointersRef.current.clear();
    setIsDragging(false);
    setHeatmapOpen(false);
    setMobileSheetExpanded(false);
    setHoverCoord(null);
    setHoveredHex(null);
    setHoveredRegionId(null);
    setHoveredFacilityId(null);
  }, [isActive]);

  // Escape returns to Select/Inspect mode (or closes inspector) strictly when map owns keyboard
  useEffect(() => {
    if (!keyboardEnabled) return undefined;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (!isHqSelection && state.selectedFacilityTierKey !== null) {
        onSelectTier(null);
      } else if (effectiveSelectedFacilityId) {
        setSelectedFacility(null);
        onSelectRegion(null);
        setSelectedCell(null);
        setMobileSheetExpanded(false);
      } else if (selectedRegionId || selectedCell) {
        onSelectRegion(null);
        setSelectedCell(null);
        setMobileSheetExpanded(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    keyboardEnabled,
    isHqSelection,
    state.selectedFacilityTierKey,
    onSelectTier,
    effectiveSelectedFacilityId,
    setSelectedFacility,
    onSelectRegion,
    selectedRegionId,
    selectedCell,
  ]);

  // Measure viewport via ResizeObserver
  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        viewportRectRef.current = {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        };
        setViewportSize((prev) =>
          Math.abs(prev.w - rect.width) < 0.5 && Math.abs(prev.h - rect.height) < 0.5
            ? prev
            : { w: rect.width, h: rect.height }
        );
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Isotropic viewport-independent camera metrics (ZERO distortion on panel/window resize!)
  const minPxPerWorld = computeMinMapScale(viewportSize.h, WORLD_H);
  const maxPxPerWorld = Math.max(minPxPerWorld * MAX_ZOOM_MULT, MAX_PX_PER_WORLD_FLOOR);
  const pxPerWorld = clamp(
    camera.pxPerWorld > 0 ? camera.pxPerWorld : minPxPerWorld,
    minPxPerWorld,
    maxPxPerWorld
  );
  const zoomFactor = pxPerWorld / Math.max(0.0001, minPxPerWorld);

  // LOD tiers driven by viewport-independent zoomFactor
  const lod =
    zoomFactor < MAP_ZOOM_CONFIG.cityTier1
      ? 'macro'
      : zoomFactor < MAP_ZOOM_CONFIG.cityTier2
      ? 'cities'
      : 'detail';

  // Detect compact / coarse-pointer mobile devices to keep VRAM strictly below mobile Safari/WebView limits
  const isMobileViewport = viewportSize.w < 768;
  const isCompactDevice =
    viewportSize.w < 900 ||
    (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches));

  // Active 3-LOD exact upright Pointy-Top hex hierarchy level (1 / 49 / 2401) for current zoom scale
  const hexLodSel = useMemo(() => chooseHexLod(pxPerWorld), [pxPerWorld]);
  const hexLod = hexLodSel.lod;

  // Unified facility grouping directly on the active 3-LOD upright hexLod (stable across daily profit ticks!)
  const hexFacilityGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        col: number;
        row: number;
        lod: HexLodLevel;
        wx: number;
        wy: number;
        facilities: PlacedFacility[];
        dominantRole: FacilityRole;
        hasAlert: boolean;
        allWater: boolean;
      }
    >();
    const roleCountsByKey = new Map<string, Map<FacilityRole, number>>();
    for (let i = 0; i < precomputedFacilities.length; i++) {
      const pf = precomputedFacilities[i];
      const fac = pf.fac;
      const p =
        hexLod === HEX_MAX_LOD
          ? { col: pf.col6, row: pf.row6 }
          : getParentHex(pf.col6, pf.row6, HEX_MAX_LOD, hexLod);
      const key = `${p.col},${p.row}`;
      const existing = map.get(key);
      const isWaterFac = fac.role === 'carrier' || fac.role === 'satellite';
      if (existing) {
        existing.facilities.push(fac);
        if (pf.isAlert) existing.hasAlert = true;
        if (!isWaterFac) existing.allWater = false;
        let rc = roleCountsByKey.get(key);
        if (!rc) {
          rc = new Map<FacilityRole, number>();
          rc.set(existing.facilities[0].role, 1);
          roleCountsByKey.set(key, rc);
        }
        const nextC = (rc.get(fac.role) ?? 0) + 1;
        rc.set(fac.role, nextC);
        const domC = rc.get(existing.dominantRole) ?? 0;
        if (nextC > domC) existing.dominantRole = fac.role;
      } else {
        const pos = hexToWorldPx(p.col, p.row, hexLod);
        map.set(key, {
          col: p.col,
          row: p.row,
          lod: hexLod,
          wx: pos.wx,
          wy: pos.wy,
          facilities: [fac],
          dominantRole: fac.role,
          hasAlert: pf.isAlert,
          allWater: isWaterFac,
        });
      }
    }
    return map;
  }, [precomputedFacilities, hexLod]);

  const copyWidthPx = Math.max(1, WORLD_W * pxPerWorld);
  const rawWorldLeftPx = viewportSize.w / 2 - camera.centerWx * pxPerWorld;
  const worldLeftPx = ((rawWorldLeftPx % copyWidthPx) + copyWidthPx) % copyWidthPx;
  const worldHeightPx = WORLD_H * pxPerWorld;
  const worldTopPx = clamp(
    viewportSize.h / 2 - camera.centerWy * pxPerWorld,
    viewportSize.h - worldHeightPx,
    0
  );
  const effectiveCenterWy = (viewportSize.h / 2 - worldTopPx) / pxPerWorld;

  const panBleedX = isCompactDevice
    ? Math.min(96, Math.max(48, Math.round(viewportSize.w * 0.14)))
    : Math.min(144, Math.max(80, Math.round(viewportSize.w * 0.14)));
  const panBleedY = isCompactDevice
    ? Math.min(96, Math.max(48, Math.round(viewportSize.h * 0.14)))
    : Math.min(136, Math.max(80, Math.round(viewportSize.h * 0.14)));

  // Zero-React-re-render steam/overlay animation timer ONLY when active, zoomed into LOD 2 with <= 80 visible sprites
  useEffect(() => {
    if (!isActive || hexLod < HEX_MAX_LOD || precomputedFacilities.length === 0 || isDragging) {
      return;
    }
    const id = window.setInterval(() => {
      if (visibleSpriteCountRef.current === 0 || visibleSpriteCountRef.current > 80) return;
      animPhaseRef.current = (animPhaseRef.current + 0.4) % 1000;
      overlayDrawFnRef.current?.();
    }, isCompactDevice ? 750 : 450);
    return () => window.clearInterval(id);
  }, [isActive, hexLod, precomputedFacilities.length, isDragging, isCompactDevice]);

  const visibleCopies = useMemo(
    () => computeVisibleWorldCopies(viewportSize.w, worldLeftPx, pxPerWorld, WORLD_W),
    [viewportSize.w, worldLeftPx, pxPerWorld]
  );
  const paddedCopies = useMemo(
    () =>
      computeVisibleWorldCopies(
        viewportSize.w + panBleedX * 2,
        worldLeftPx + panBleedX,
        pxPerWorld,
        WORLD_W
      ),
    [viewportSize.w, panBleedX, worldLeftPx, pxPerWorld]
  );

  // Dynamic viewBox derived strictly from isotropic pxPerWorld (scaleX === scaleY === pxPerWorld), padded for zero-lag drag bleed
  const paddedViewBoxStr = useMemo(() => {
    const vx = (-panBleedX - worldLeftPx) / pxPerWorld;
    const vy = (-panBleedY - worldTopPx) / pxPerWorld;
    const vw = (viewportSize.w + panBleedX * 2) / pxPerWorld;
    const vh = (viewportSize.h + panBleedY * 2) / pxPerWorld;
    return `${vx.toFixed(4)} ${vy.toFixed(4)} ${vw.toFixed(4)} ${vh.toFixed(4)}`;
  }, [worldLeftPx, worldTopPx, pxPerWorld, viewportSize.w, viewportSize.h, panBleedX, panBleedY]);

  const projRef = useRef({
    camera,
    viewportSize,
    minPxPerWorld,
    maxPxPerWorld,
    pxPerWorld,
    worldLeftPx,
    worldTopPx,
    effectiveCenterWy,
    visibleCopies,
    hexLod,
    panBleedX,
    panBleedY,
  });
  projRef.current = {
    camera,
    viewportSize,
    minPxPerWorld,
    maxPxPerWorld,
    pxPerWorld,
    worldLeftPx,
    worldTopPx,
    effectiveCenterWy,
    visibleCopies,
    hexLod,
    panBleedX,
    panBleedY,
  };

  const clampCamera = useCallback(
    (centerWx: number, centerWy: number, nextPxRaw: number): CameraState => {
      const { viewportSize: vs, minPxPerWorld: minPx, maxPxPerWorld: maxPx } = projRef.current;
      const clampedPx = clamp(nextPxRaw > 0 ? nextPxRaw : minPx, minPx, maxPx);
      const halfWorldH = vs.h / (2 * clampedPx);
      const minCenterWy = Math.min(WORLD_H / 2, halfWorldH);
      const maxCenterWy = Math.max(WORLD_H / 2, WORLD_H - halfWorldH);
      return {
        centerWx: wrapWorldX(centerWx, WORLD_W),
        centerWy: clamp(centerWy, minCenterWy, maxCenterWy),
        pxPerWorld: clampedPx,
      };
    },
    []
  );

  // Re-clamp camera whenever viewport resizes (preserves exact world center & scale!)
  useLayoutEffect(() => {
    setCamera((prev) => clampCamera(prev.centerWx, prev.centerWy, prev.pxPerWorld));
  }, [viewportSize.w, viewportSize.h, clampCamera]);

  const clientToWorld = useCallback((clientX: number, clientY: number): { wx: number; wy: number } => {
    const el = viewportRef.current;
    if (!el) return { wx: WORLD_W / 2, wy: WORLD_H / 2 };
    const rect = el.getBoundingClientRect();
    const { pxPerWorld: p, worldLeftPx: left, worldTopPx: top } = projRef.current;
    return {
      wx: (clientX - rect.left - left) / p,
      wy: (clientY - rect.top - top) / p,
    };
  }, []);

  const clearPendingWheelGesture = useCallback(() => {
    if (wheelCommitTimerRef.current !== null) {
      window.clearTimeout(wheelCommitTimerRef.current);
      wheelCommitTimerRef.current = null;
    }
    if (wheelRafRef.current !== null) {
      cancelAnimationFrame(wheelRafRef.current);
      wheelRafRef.current = null;
    }
    wheelGestureRef.current = null;
  }, []);

  const zoomAtWorldPoint = useCallback(
    (factor: number, worldX: number, worldY: number) => {
      clearPendingWheelGesture();
      setCamera((prev) => {
        const { minPxPerWorld: minPx, maxPxPerWorld: maxPx, effectiveCenterWy: curCy } =
          projRef.current;
        const curPx = clamp(prev.pxPerWorld > 0 ? prev.pxPerWorld : minPx, minPx, maxPx);
        const dxWorld = computeWrappedRouteTargetX(prev.centerWx, worldX, WORLD_W) - prev.centerWx;
        const screenOffsetX = dxWorld * curPx;
        const screenOffsetY = (worldY - curCy) * curPx;
        const nextPx = clamp(curPx * factor, minPx, maxPx);
        const nextCenterWx = wrapWorldX(worldX - screenOffsetX / nextPx, WORLD_W);
        const nextCenterWy = worldY - screenOffsetY / nextPx;
        return clampCamera(nextCenterWx, nextCenterWy, nextPx);
      });
    },
    [clampCamera, clearPendingWheelGesture]
  );

  const resetCamera = useCallback(() => {
    clearPendingWheelGesture();
    const { minPxPerWorld: minPx } = projRef.current;
    setCamera(clampCamera(WORLD_W / 2, WORLD_H / 2, minPx));
  }, [clampCamera, clearPendingWheelGesture]);

  const centerCameraOnWorld = useCallback(
    (worldX: number, worldY: number, minZoomFactor?: number) => {
      clearPendingWheelGesture();
      setCamera((prev) => {
        const { minPxPerWorld: minPx, maxPxPerWorld: maxPx } = projRef.current;
        const curPx = clamp(prev.pxPerWorld > 0 ? prev.pxPerWorld : minPx, minPx, maxPx);
        const nextPx = minZoomFactor ? Math.max(curPx, minPx * minZoomFactor) : curPx;
        return clampCamera(worldX, worldY, nextPx);
      });
    },
    [clampCamera, clearPendingWheelGesture]
  );

  const findHitFacility = useCallback(
    (clientX: number, clientY: number, hitRadiusPx = PIN_HIT_RADIUS_PX): PlacedFacility | null => {
      const el = viewportRef.current;
      if (!el || hexFacilityGroups.size === 0) return null;
      const rect = el.getBoundingClientRect();
      const sxClick = clientX - rect.left;
      const syClick = clientY - rect.top;
      const {
        pxPerWorld: p,
        worldLeftPx: left,
        worldTopPx: top,
        visibleCopies: copies,
        hexLod: activeLod,
      } = projRef.current;

      const cursorWx = wrapWorldX((sxClick - left) / p, WORLD_W);
      const cursorWy = (syClick - top) / p;
      const cursorHex = worldPxToHex(cursorWx, cursorWy, activeLod);
      const screenHexW = HEX_LOD_CONFIGS[activeLod].hexW * p;
      const ringR = Math.min(3, Math.max(1, Math.ceil(hitRadiusPx / Math.max(10, screenHexW))));
      const candidates = hexSpiral(cursorHex.col, cursorHex.row, ringR, activeLod);

      let best: PlacedFacility | null = null;
      let bestDist = hitRadiusPx;

      for (let i = 0; i < candidates.length; i++) {
        const h = candidates[i];
        const group = hexFacilityGroups.get(`${h.col},${h.row}`);
        if (!group) continue;
        const facs = group.facilities;
        for (let j = 0; j < facs.length; j++) {
          const fac = facs[j];
          const pf = precomputedFacilityById.get(fac.id);
          if (!pf) continue;
          const sy = top + pf.wy * p;
          if (Math.abs(sy - syClick) > bestDist) continue;
          for (let c = 0; c < copies.length; c++) {
            const sx = left + (copies[c] * WORLD_W + pf.wx) * p;
            const dist = Math.hypot(sx - sxClick, sy - syClick);
            if (dist < bestDist) {
              bestDist = dist;
              best = fac;
            }
          }
        }
      }
      return best;
    },
    [hexFacilityGroups, precomputedFacilityById]
  );

  const jumpToFacility = useCallback(
    (facilityId: string) => {
      const fac = facilityById.get(facilityId);
      if (!fac) return;
      setSelectedFacility(fac.id);
      const ll = getFacilityLonLat(fac);
      const pt = lonLatToWorldPx(ll.lon, ll.lat, WORLD_W, WORLD_H);
      centerCameraOnWorld(pt.wx, pt.wy, MAP_ZOOM_CONFIG.cityTier1 + 0.35);
    },
    [facilityById, setSelectedFacility, centerCameraOnWorld]
  );

  const commitPendingWheel = useCallback(() => {
    if (wheelCommitTimerRef.current !== null) {
      window.clearTimeout(wheelCommitTimerRef.current);
      wheelCommitTimerRef.current = null;
    }
    if (wheelRafRef.current !== null) {
      cancelAnimationFrame(wheelRafRef.current);
      wheelRafRef.current = null;
    }
    const wg = wheelGestureRef.current;
    if (!wg) return;
    wheelGestureRef.current = null;
    const committed = wg.targetCamera;
    setCamera((prev) => {
      if (
        prev.centerWx === committed.centerWx &&
        prev.centerWy === committed.centerWy &&
        prev.pxPerWorld === committed.pxPerWorld
      ) {
        if (gestureLayerRef.current) gestureLayerRef.current.style.transform = '';
        return prev;
      }
      return committed;
    });
  }, []);

  // Native non-passive wheel listener: GPU-composited instant zoom preview with debounced camera commit (zero React lag while scrolling!)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = el.getBoundingClientRect();
      viewportRectRef.current = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
      const sxCursor = e.clientX - rect.left;
      const syCursor = e.clientY - rect.top;
      const delta = clamp(e.deltaY, -120, 120);
      const factor = Math.exp(-delta * (e.ctrlKey ? 0.0085 : 0.0024));

      const {
        minPxPerWorld: minPx,
        maxPxPerWorld: maxPx,
        pxPerWorld: committedPx,
        worldLeftPx: committedLeft,
        worldTopPx: committedTop,
        viewportSize: vs,
        panBleedX: bx,
        panBleedY: by,
      } = projRef.current;

      let wg = wheelGestureRef.current;
      if (!wg) {
        wg = {
          basePx: committedPx,
          baseLeft: committedLeft,
          baseTop: committedTop,
          targetPx: committedPx,
          tx: 0,
          ty: 0,
          targetCamera: projRef.current.camera,
        };
        wheelGestureRef.current = wg;
      }

      const nextPx = clamp(wg.targetPx * factor, minPx, maxPx);
      if (Math.abs(nextPx - wg.targetPx) < 1e-6) return;

      const prevVisScale = wg.targetPx / Math.max(0.0001, wg.basePx);
      const nextVisScale = nextPx / Math.max(0.0001, wg.basePx);
      const sxBase = (sxCursor - wg.tx) / prevVisScale;
      const syBase = (syCursor - wg.ty) / prevVisScale;
      const nextTx = sxCursor - sxBase * nextVisScale;
      const nextTy = syCursor - syBase * nextVisScale;

      const nextWorldLeft = nextTx + wg.baseLeft * nextVisScale;
      const nextWorldTop = nextTy + wg.baseTop * nextVisScale;
      const rawCenterWx = (vs.w / 2 - nextWorldLeft) / nextPx;
      const rawCenterWy = (vs.h / 2 - nextWorldTop) / nextPx;
      const clampedNext = clampCamera(rawCenterWx, rawCenterWy, nextPx);

      const clampedWorldTop = clamp(
        vs.h / 2 - clampedNext.centerWy * nextPx,
        vs.h - WORLD_H * nextPx,
        0
      );
      const clampedTy = clampedWorldTop - wg.baseTop * nextVisScale;

      wg.targetPx = nextPx;
      wg.tx = nextTx;
      wg.ty = clampedTy;
      wg.targetCamera = clampedNext;

      const leftEdge = nextTx - bx * nextVisScale;
      const rightEdge = nextTx + (vs.w + bx) * nextVisScale;
      const topEdge = clampedTy - by * nextVisScale;
      const bottomEdge = clampedTy + (vs.h + by) * nextVisScale;

      const hitLodChange = chooseHexLod(nextPx).lod !== chooseHexLod(wg.basePx).lod;
      const exceedsPreviewBounds =
        nextVisScale < 0.62 ||
        nextVisScale > 1.75 ||
        leftEdge > -4 ||
        rightEdge < vs.w + 4 ||
        topEdge > -4 ||
        bottomEdge < vs.h + 4;

      if (exceedsPreviewBounds || (hitLodChange && (nextVisScale < 0.78 || nextVisScale > 1.32))) {
        commitPendingWheel();
        return;
      }

      if (wheelRafRef.current === null) {
        wheelRafRef.current = requestAnimationFrame(() => {
          wheelRafRef.current = null;
          const active = wheelGestureRef.current;
          if (active && gestureLayerRef.current) {
            const visScale = active.targetPx / Math.max(0.0001, active.basePx);
            gestureLayerRef.current.style.transform = `translate3d(${active.tx}px, ${active.ty}px, 0) scale(${visScale})`;
          }
        });
      }

      if (wheelCommitTimerRef.current !== null) {
        window.clearTimeout(wheelCommitTimerRef.current);
      }
      wheelCommitTimerRef.current = window.setTimeout(() => {
        wheelCommitTimerRef.current = null;
        commitPendingWheel();
      }, 85);
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [clampCamera, commitPendingWheel]);

  const hasRegionHexPathsReady = Boolean(mapBundle && mapBundle.regionHexPaths.size > 0);

  // Compact signatures so offscreen terrain/heatmap regenerates ONLY when real data changes
  const regionShareSig = useMemo(() => {
    if (activeHeatmap !== 'clean' && activeHeatmap !== 'coverage' && activeHeatmap !== 'competition') {
      return '';
    }
    return REGIONS.map((r) => {
      const rs = state.regions[r.id];
      const share = rs?.marketShare ?? 0;
      const thresh = share > 1.5 ? 2 : share > 1 ? 1 : 0;
      return `${thresh}:${Math.round(share / 5)}:${Math.round((rs?.dynamicCompetitionBonus ?? 0) / 5)}`;
    }).join('|');
  }, [activeHeatmap, state.regions]);

  const hasHotTag = (state.mods.activeTags['kalt_geeignet'] ?? 0) > 0;
  const hasRocketTech = state.unlockedNodes.includes('inf_raum_raketen');
  const hasAntTech = state.unlockedNodes.includes('inf_bio_ameisenstrassen');


  // Compact terrain invalidation key so pan/zoom/daily ticks reuse the cached terrain bitmap
  const terrainFacilitySig = useMemo(() => {
    if (
      activeHeatmap !== 'coverage' &&
      activeHeatmap !== 'logistics' &&
      activeHeatmap !== 'orbital' &&
      activeHeatmap !== 'military'
    ) {
      return '';
    }
    return placedFacilities
      .map((f) => {
        const h6 = getFacilityLod6Hex(f);
        return `${f.role}:${f.tierKey}:${h6.col},${h6.row}`;
      })
      .join(';');
  }, [activeHeatmap, placedFacilities]);

  const terrainDataKey = useMemo(() => {
    const parts: string[] = [activeHeatmap, String(seasonInfo.monthIndex)];
    if (activeHeatmap !== 'clean') {
      parts.push(heatmapOpacity.toFixed(2));
    }
    if (
      (activeHeatmap === 'clean' && !hasRegionHexPathsReady) ||
      activeHeatmap === 'coverage' ||
      activeHeatmap === 'competition'
    ) {
      parts.push(regionShareSig);
    }
    if (activeHeatmap === 'competition') {
      parts.push(String(Math.round((state.mods.fastFoodBreak ?? 0) * 100)));
    }
    if (
      activeHeatmap === 'coverage' ||
      activeHeatmap === 'logistics' ||
      activeHeatmap === 'orbital' ||
      activeHeatmap === 'military'
    ) {
      parts.push(terrainFacilitySig);
    }
    if (activeHeatmap === 'logistics') {
      parts.push(
        String(Math.round(state.physics.shelfLifeDays * 10)),
        state.physics.temp,
        String(Math.round((state.mods.expansionSpeed ?? 0) * 100)),
        String(Math.round((state.mods.spoilageReduction ?? 0) * 100)),
        hasHotTag ? '1' : '0',
        hasRocketTech ? '1' : '0',
        hasAntTech ? '1' : '0'
      );
    }
    return parts.join('|');
  }, [
    activeHeatmap,
    hasRegionHexPathsReady,
    seasonInfo.monthIndex,
    heatmapOpacity,
    regionShareSig,
    terrainFacilitySig,
    state.mods.fastFoodBreak,
    state.physics.shelfLifeDays,
    state.physics.temp,
    state.mods.expansionSpeed,
    state.mods.spoilageReduction,
    hasHotTag,
    hasRocketTech,
    hasAntTech,
  ]);

  const terrainCacheKey = `lod${hexLod}|${isHexLandMaskHydrated() ? '1' : '0'}|${isHexRegionLod6Hydrated() ? '1' : '0'}|${terrainDataKey}`;

  // Latest inputs read only on terrain cache rebuild (never triggers effect on unrelated daily ticks)
  const terrainInputsRef = useRef({
    state,
    placedFacilities,
    hasHotTag,
    hasRocketTech,
    hasAntTech,
    seasonMonthIndex: seasonInfo.monthIndex,
    activeHeatmap,
    heatmapOpacity,
    hexLod,
  });
  terrainInputsRef.current = {
    state,
    placedFacilities,
    hasHotTag,
    hasRocketTech,
    hasAntTech,
    seasonMonthIndex: seasonInfo.monthIndex,
    activeHeatmap,
    heatmapOpacity,
    hexLod,
  };

  // LAYER 1+2: Cached Static Hex Terrain Layer (world overview cache on LOD 0, progressive center-out LRU tile cache on LOD 1/2)
  useLayoutEffect(() => {
    if (tileRenderRafRef.current !== null) {
      cancelAnimationFrame(tileRenderRafRef.current);
      tileRenderRafRef.current = null;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, isCompactDevice ? 1.5 : 2);
    const paddedW = viewportSize.w + panBleedX * 2;
    const paddedH = viewportSize.h + panBleedY * 2;
    const maxCanvasSide = isCompactDevice ? 2560 : 4096;
    const canvasDpr = Math.min(dpr, maxCanvasSide / Math.max(1, paddedW, paddedH));
    const targetW = Math.max(1, Math.round(paddedW * canvasDpr));
    const targetH = Math.max(1, Math.round(paddedH * canvasDpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.setTransform(canvasDpr, 0, 0, canvasDpr, panBleedX * canvasDpr, panBleedY * canvasDpr);

    // ─── Deep Calm Strategy Ocean Gradient (covers full bleed area!) ───
    const oceanGrad = ctx.createLinearGradient(0, -panBleedY, 0, viewportSize.h + panBleedY);
    oceanGrad.addColorStop(0, '#060d1a');
    oceanGrad.addColorStop(0.5, '#0c1729');
    oceanGrad.addColorStop(1, '#060d1a');
    ctx.fillStyle = oceanGrad;
    ctx.fillRect(-panBleedX, -panBleedY, paddedW, paddedH);

    if (!mapBundle) return;

    const {
      state: curState,
      placedFacilities: curFacilities,
      hasHotTag: curHasHotTag,
      hasRocketTech: curHasRocketTech,
      hasAntTech: curHasAntTech,
      seasonMonthIndex: monthIdx,
      activeHeatmap: curHeatmap,
      heatmapOpacity: curOpacity,
      hexLod: curHexLod,
    } = terrainInputsRef.current;

    const cfg6 = HEX_LOD_CONFIGS[HEX_MAX_LOD];
    const cfg = HEX_LOD_CONFIGS[curHexLod];
    const hexR = cfg.hexR;
    const maskHydrated = isHexLandMaskHydrated();
    const regionLod6Hydrated = isHexRegionLod6Hydrated();
    const hasRegionHexPaths = mapBundle.regionHexPaths.size > 0;
    const isOperationalLayer = OPERATIONAL_HEATMAPS.has(curHeatmap);
    const hasLod6Borders = mapBundle.hexBorderLoops.length > 0;
    const hasLod6Coast = mapBundle.hexCoastLoops.length > 0;
    const country720 =
      !hasLod6Borders &&
      mapBundle.assets.country720 &&
      mapBundle.assets.country720.length >= TEX_SIZE
        ? mapBundle.assets.country720
        : undefined;

    if (
      hexCountryBorderCacheRef.current.mapBundle !== mapBundle ||
      hexCountryBorderCacheRef.current.maskHydrated !== maskHydrated
    ) {
      hexCountryBorderCacheRef.current = { mapBundle, maskHydrated, paths: new Map() };
    }

    // Full-world bitmap cache on LOD 0 overview (CSS width <= 2800px covers all of LOD 0 even on Retina); compact-VRAM LRU Tile Cache on LOD 1/2!
    const worldCacheW = isCompactDevice ? WORLD_CACHE_W_COMPACT : WORLD_CACHE_W;
    const worldCacheH = Math.round(worldCacheW * (WORLD_H / WORLD_W));
    const useWorldMode = curHexLod === 0 && WORLD_W * pxPerWorld <= 2800;

    // Reusable scratch sample object (zero heap allocation inside hex loop!)
    const sampleScratch: HexCellSample = {
      col: 0,
      row: 0,
      lod: HEX_MAX_LOD,
      lon: 0,
      lat: 0,
      isLand: false,
      isCoast: false,
      terrain: 0,
      biome: 'ocean',
      regionId: null,
      pop: 0,
      wealth: 0,
      comp: 0,
      auth: 0,
      uw: 0,
      burnout: 0,
      ore: 0,
      tempC: 12,
      toneJitter: 0,
    };

    const regShareArr = new Float32Array(REGIONS.length);
    const regCompBonusArr = new Float32Array(REGIONS.length);
    for (let ri = 0; ri < REGIONS.length; ri++) {
      const rs = curState.regions[REGIONS[ri].id];
      regShareArr[ri] = rs ? rs.marketShare : 0;
      regCompBonusArr[ri] = rs ? rs.dynamicCompetitionBonus ?? 0 : 0;
    }
    const ffBreakShift = curState.mods.fastFoodBreak * 0.45;
    const region720 = mapBundle.assets.region720;

    // Precompute facility LOD-6 positions & spatial buckets for O(1) operational heatmaps (even at 1,100+ facilities!)
    const retailHexEntries: Array<{ col: number; row: number; radKm: number }> = [];
    const supplyHexEntries: Array<{ col: number; row: number }> = [];
    const satHexEntries: Array<{ col: number; row: number; radKm: number }> = [];
    const milHexEntries: Array<{ col: number; row: number; radKm: number }> = [];
    const RETAIL_BUCKET_SPAN = 32; // 32 LOD-6 hexes (~415 km > max 290 km retail catchment)
    const retailBucketsX = Math.ceil(cfg6.cols / RETAIL_BUCKET_SPAN);
    const retailBucketMap = new Map<number, Array<{ col: number; row: number; radKm: number }>>();

    if (isOperationalLayer || curHeatmap === 'military' || curHeatmap === 'orbital') {
      for (let i = 0; i < curFacilities.length; i++) {
        const fac = curFacilities[i];
        const h6 = getFacilityLod6Hex(fac);
        if (fac.role === 'satellite') {
          satHexEntries.push({ col: h6.col, row: h6.row, radKm: 1400 });
          continue;
        }
        if (
          isHubRole(fac.role) ||
          fac.role === 'carrier' ||
          fac.role === 'spaceport' ||
          fac.tierKey === 'zentralkueche'
        ) {
          supplyHexEntries.push({ col: h6.col, row: h6.row });
        } else {
          const entry = {
            col: h6.col,
            row: h6.row,
            radKm: getFacilityCatchmentKm(fac.tierKey, fac.role),
          };
          retailHexEntries.push(entry);
          if (curHeatmap === 'coverage') {
            const bx = Math.floor(h6.col / RETAIL_BUCKET_SPAN) % retailBucketsX;
            const by = Math.floor(h6.row / RETAIL_BUCKET_SPAN);
            const bKey = by * retailBucketsX + bx;
            const list = retailBucketMap.get(bKey);
            if (list) list.push(entry);
            else retailBucketMap.set(bKey, [entry]);
          }
        }
        if (
          fac.tierKey === 'bunker' ||
          fac.tierKey === 'kaserne' ||
          fac.tierKey === 'ruestungsschmiede'
        ) {
          milHexEntries.push({ col: h6.col, row: h6.row, radKm: 950 });
        }
      }
      if (supplyHexEntries.length === 0 && curFacilities.length > 0) {
        const h6 = getFacilityLod6Hex(curFacilities[0]);
        supplyHexEntries.push({ col: h6.col, row: h6.row });
      }
    }

    const shelfDays = Math.max(0.5, curState.physics.shelfLifeDays);
    const speedBonus = clamp(1 - (curState.mods.expansionSpeed ?? 0) * 0.3, 0.45, 1.2);
    const spoilageRed = clamp(1 - (curState.mods.spoilageReduction ?? 0) * 0.5, 0.2, 1.15);
    const landFillAlpha = curHeatmap === 'clean' ? 0.96 : Math.max(0.84, curOpacity);

    const computeLandFillColor = (
      sampleCol6: number,
      sampleRow6: number,
      cell: HexCellSample,
      regShare: number,
      regCompBonus: number
    ): string | null => {
      if (curHeatmap === 'coverage') {
        let hitCount = 0;
        if (retailHexEntries.length > 48) {
          const cBx = Math.floor(sampleCol6 / RETAIL_BUCKET_SPAN);
          const cBy = Math.floor(sampleRow6 / RETAIL_BUCKET_SPAN);
          for (let dy = -1; dy <= 1 && hitCount < 3; dy++) {
            const by = cBy + dy;
            if (by < 0) continue;
            for (let dx = -1; dx <= 1 && hitCount < 3; dx++) {
              const bx = ((cBx + dx) % retailBucketsX + retailBucketsX) % retailBucketsX;
              const list = retailBucketMap.get(by * retailBucketsX + bx);
              if (!list) continue;
              for (let f = 0; f < list.length; f++) {
                const entry = list[f];
                const dKm =
                  hexDistanceWrapped(sampleCol6, sampleRow6, entry.col, entry.row, HEX_MAX_LOD) *
                  cfg6.approxKm;
                if (dKm <= entry.radKm) {
                  hitCount++;
                  if (hitCount >= 3) break;
                }
              }
            }
          }
        } else {
          for (let f = 0; f < retailHexEntries.length; f++) {
            const entry = retailHexEntries[f];
            const dKm =
              hexDistanceWrapped(sampleCol6, sampleRow6, entry.col, entry.row, HEX_MAX_LOD) *
              cfg6.approxKm;
            if (dKm <= entry.radKm) {
              hitCount++;
              if (hitCount >= 3) break;
            }
          }
        }
        if (hitCount >= 2) {
          const f = Math.round(clamp((hitCount - 1) / 2, 0, 1) * 4) / 4;
          return `rgb(${Math.round(234 + 5 * f)},${Math.round(179 - 125 * f)},${Math.round(
            8 + 60 * f
          )})`;
        }
        if (hitCount === 1 || regShare > 1.5) {
          const f = Math.round(clamp(Math.max(hitCount === 1 ? 0.5 : 0, regShare / 100), 0, 1) * 15) / 15;
          return `rgb(${Math.round(20 - 8 * f)},${Math.round(122 + 64 * f)},${Math.round(
            84 + 86 * f
          )})`;
        }
        const p = Math.round((cell.pop / 100) * 15) / 15;
        return `rgb(${Math.round(18 + p * 22)},${Math.round(52 + p * 112)},${Math.round(
          34 + p * 32
        )})`;
      }
      if (curHeatmap === 'ecosystem') {
        const popNorm = cell.pop / 100;
        const warmth = clamp((cell.tempC + 5) / 30, 0.05, 1.0);
        const coastBonus = cell.isCoast ? 0.08 : 0;
        return sampleRampCss(
          RAMP_ECO,
          clamp(popNorm * 0.72 + warmth * 0.28 + coastBonus, 0, 1)
        );
      }
      if (curHeatmap === 'orbital') {
        let v = clamp(1 - Math.abs(cell.lat) / 72, 0.05, 0.92);
        for (let s = 0; s < satHexEntries.length; s++) {
          const dKm =
            hexDistanceWrapped(
              sampleCol6,
              sampleRow6,
              satHexEntries[s].col,
              satHexEntries[s].row,
              HEX_MAX_LOD
            ) * cfg6.approxKm;
          if (dKm <= satHexEntries[s].radKm) {
            v = Math.min(1, v + 0.55 * (1 - dKm / (satHexEntries[s].radKm + cfg6.approxKm)));
          }
        }
        return sampleRampCss(RAMP_ORBITAL, v);
      }
      if (curHeatmap === 'military') {
        let v = clamp((cell.auth * 0.55 + cell.comp * 0.35) / 100, 0, 1);
        for (let m = 0; m < milHexEntries.length; m++) {
          const dKm =
            hexDistanceWrapped(
              sampleCol6,
              sampleRow6,
              milHexEntries[m].col,
              milHexEntries[m].row,
              HEX_MAX_LOD
            ) * cfg6.approxKm;
          if (dKm <= milHexEntries[m].radKm) {
            v = Math.min(1, v + 0.5 * (1 - dKm / (milHexEntries[m].radKm + cfg6.approxKm)));
          }
        }
        return sampleRampCss(RAMP_MIL, v);
      }
      if (curHeatmap === 'logistics') {
        if (supplyHexEntries.length === 0) return 'rgb(34,46,62)';
        let bestHexDist = Infinity;
        for (let s = 0; s < supplyHexEntries.length; s++) {
          const d = hexDistanceWrapped(
            sampleCol6,
            sampleRow6,
            supplyHexEntries[s].col,
            supplyHexEntries[s].row,
            HEX_MAX_LOD
          );
          if (d < bestHexDist) bestHexDist = d;
        }
        const distKm = bestHexDist * cfg6.approxKm;
        const landSpeedMult =
          cell.terrain === 1
            ? 1.05
            : cell.terrain === 3
            ? 0.6
            : cell.terrain === 4
            ? 0.72
            : cell.terrain === 5
            ? 0.52
            : 1.0;
        const speedDiv = curHasRocketTech
          ? 1850
          : curHasAntTech
          ? 950
          : 620 * landSpeedMult;
        const days = clamp((0.4 + distKm / speedDiv) * speedBonus, 0.3, 12);
        const heatMult =
          cell.tempC > 26 && curState.physics.temp === 'hot' && !curHasHotTag
            ? 1.85
            : cell.tempC > 28
            ? 1.25
            : 1.0;
        const rawSp =
          days > shelfDays
            ? Math.min(0.95, 0.08 + ((days - shelfDays) / shelfDays) * 0.52)
            : Math.min(0.08, days * 0.014);
        const spPct = clamp(rawSp * heatMult * spoilageRed * 100, 0, 100);
        return sampleRampCss(RAMP_LOGISTICS, spPct / 70);
      }
      return getHexLayerColor(curHeatmap, cell, regShare, regCompBonus, ffBreakShift);
    };

    const renderTerrainRect = (
      offCtx: CanvasRenderingContext2D,
      cacheW: number,
      cacheH: number,
      worldX0: number,
      worldY0: number,
      worldW: number,
      worldH: number,
      scaleX: number,
      scaleY: number,
      invPx: number,
      worldOverview: boolean
    ) => {
      offCtx.setTransform(1, 0, 0, 1, 0, 0);
      offCtx.clearRect(0, 0, cacheW, cacheH);
      offCtx.setTransform(scaleX, 0, 0, scaleY, -worldX0 * scaleX, -worldY0 * scaleY);

      const landBorderLineW = clamp(0.65 * invPx, 0.008, 0.78);
      const coastInvPx = worldOverview
        ? 1 / Math.max(0.01, Math.min(scaleX, pxPerWorld * dpr))
        : invPx;
      const coastGlowW = clamp(4.2 * coastInvPx, 0.04, 6.0);
      const coastLineW = worldOverview
        ? Math.max(1.1, clamp(1.55 * coastInvPx, 0.015, 2.1))
        : clamp(1.55 * invPx, 0.015, 2.1);

      // Sparse, ultra-subtle ocean hex grid edges
      {
        const oceanGridPath = new Path2D();
        const oceanBounds = getVisibleHexBounds(
          -worldX0 * scaleX,
          -worldY0 * scaleY,
          cacheW,
          cacheH,
          scaleX,
          curHexLod
        );
        for (let row = oceanBounds.rowMin; row <= oceanBounds.rowMax; row++) {
          for (let col = oceanBounds.colMin; col <= oceanBounds.colMax; col++) {
            const { wx, wy } = hexToWorldPxRaw(col, row, curHexLod);
            traceClusterHalfEdges(oceanGridPath, wx, wy, curHexLod);
          }
        }
        offCtx.strokeStyle = 'rgba(56, 189, 248, 0.045)';
        offCtx.lineWidth = clamp(0.65 * invPx, 0.008, 0.72);
        offCtx.stroke(oceanGridPath);
      }

      const kMin = worldOverview ? 0 : Math.floor(worldX0 / WORLD_W);
      const kMax = worldOverview ? 0 : Math.floor((worldX0 + worldW - 0.0001) / WORLD_W);

      for (let k = kMin; k <= kMax; k++) {
        offCtx.save();
        offCtx.translate(k * WORLD_W, 0);

        const copyMinWx = worldOverview ? 0 : worldX0 - k * WORLD_W;
        const copyMaxWx = worldOverview ? WORLD_W : worldX0 + worldW - k * WORLD_W;
        const coastPad = coastGlowW * 2.5;

        // Ocean orbital cones (batched Path2D outside land clip)
        if (curHeatmap === 'orbital' && satHexEntries.length > 0) {
          const orbitalOceanPath = new Path2D();
          const oBounds = getVisibleHexBounds(
            -copyMinWx * scaleX,
            -worldY0 * scaleY,
            (copyMaxWx - copyMinWx) * scaleX,
            cacheH,
            scaleX,
            curHexLod
          );
          const ocMin = Math.max(-1, oBounds.colMin);
          const ocMax = Math.min(cfg.cols, oBounds.colMax);
          for (let row = oBounds.rowMin; row <= oBounds.rowMax; row++) {
            for (let col = ocMin; col <= ocMax; col++) {
              if (maskHydrated && isHexLand(col, row, curHexLod)) continue;
              const { wx: ox, wy: oy } = hexToWorldPxRaw(col, row, curHexLod);
              const h6 =
                curHexLod === HEX_MAX_LOD
                  ? { col, row }
                  : worldPxToHex(wrapWorldX(ox, WORLD_W), oy, HEX_MAX_LOD);
              let inOrbital = false;
              for (let s = 0; s < satHexEntries.length; s++) {
                const dKm =
                  hexDistanceWrapped(
                    h6.col,
                    h6.row,
                    satHexEntries[s].col,
                    satHexEntries[s].row,
                    HEX_MAX_LOD
                  ) * cfg6.approxKm;
                if (dKm <= satHexEntries[s].radKm) {
                  inOrbital = true;
                  break;
                }
              }
              if (inOrbital) {
                traceClusterPolygon(orbitalOceanPath, ox, oy, curHexLod, 1.008);
              }
            }
          }
          offCtx.fillStyle = 'rgba(56, 189, 248, 0.24)';
          offCtx.fill(orbitalOceanPath);
        }

        const activeCoastLoops =
          curHexLod === 0
            ? mapBundle.hexCoastLoopsLod0
            : curHexLod === 1
            ? mapBundle.hexCoastLoopsLod1
            : mapBundle.hexCoastLoops;
        const activeCoastChunks =
          curHexLod === 0
            ? mapBundle.hexCoastChunksLod0
            : curHexLod === 1
            ? mapBundle.hexCoastChunksLod1
            : mapBundle.hexCoastChunksLod2;
        const activeBorderChunks =
          curHexLod === 0
            ? mapBundle.hexBorderChunksLod0
            : curHexLod === 1
            ? mapBundle.hexBorderChunksLod1
            : mapBundle.hexBorderChunksLod2;

        const tileHasCoast =
          !hasLod6Coast ||
          worldOverview ||
          hasIntersectingStrokeChunk(
            activeCoastChunks,
            copyMinWx - coastPad,
            copyMaxWx + coastPad,
            worldY0 - coastPad,
            worldY0 + worldH + coastPad,
            WORLD_W
          );

        // On LOD 2, land hexes ARE exact LOD-6 coastline cells — clipping is 100% redundant!
        // On pure inland/ocean tiles without coast chunks, clipping is also unnecessary.
        const needsCoastClip = curHexLod < HEX_MAX_LOD && tileHasCoast;

        if (needsCoastClip) {
          const clipCoastPath = hasLod6Coast
            ? worldOverview && mapBundle.hexCoastFullPath2D
              ? mapBundle.hexCoastFullPath2D
              : buildClippedHexCoastPath2D(
                  activeCoastLoops,
                  copyMinWx - coastPad,
                  copyMaxWx + coastPad,
                  worldY0 - coastPad,
                  worldY0 + worldH + coastPad
                )
            : mapBundle.landPath2D;
          offCtx.save();
          offCtx.clip(clipCoastPath, 'evenodd');
        }

        const landBorderPath = new Path2D();
        const hexCountryBorderPath = !hasLod6Borders && country720 ? new Path2D() : null;
        const fillBuckets = new Map<string, Path2D>();

        const bounds = getVisibleHexBounds(
          -copyMinWx * scaleX,
          -worldY0 * scaleY,
          (copyMaxWx - copyMinWx) * scaleX,
          cacheH,
          scaleX,
          curHexLod
        );
        const cMin = Math.max(-1, bounds.colMin);
        const cMax = Math.min(cfg.cols, bounds.colMax);
        const coarseLandSearchR =
          curHexLod === HEX_MAX_LOD ? 0 : Math.ceil(cfg.hexR / cfg6.hexW) + 4;

        for (let row = bounds.rowMin; row <= bounds.rowMax; row++) {
          for (let col = cMin; col <= cMax; col++) {
            if (maskHydrated && !isHexLand(col, row, curHexLod)) continue;

            const { wx: cx, wy: cy } = hexToWorldPxRaw(col, row, curHexLod);
            let sampleCol6 = col;
            let sampleRow6 = row;
            if (curHexLod !== HEX_MAX_LOD) {
              const c6 = worldPxToHex(wrapWorldX(cx, WORLD_W), cy, HEX_MAX_LOD);
              sampleCol6 = c6.col;
              sampleRow6 = c6.row;
              if (maskHydrated && !isHexLand(sampleCol6, sampleRow6, HEX_MAX_LOD)) {
                const found = findNearestLandHexLod6(sampleCol6, sampleRow6, coarseLandSearchR);
                if (found) {
                  sampleCol6 = found.col;
                  sampleRow6 = found.row;
                }
              }
            }

            const cell = sampleHexCellInto(
              sampleScratch,
              sampleCol6,
              sampleRow6,
              HEX_MAX_LOD,
              mapBundle.assets,
              monthIdx
            );
            let ri = 255;
            if (curHeatmap !== 'clean' || !hasRegionHexPaths) {
              if (regionLod6Hydrated) {
                ri = getHexRegionIndexLod6(sampleCol6, sampleRow6);
              } else {
                const tx = clamp(Math.floor(((cell.lon + 180) / 360) * TEX_W), 0, TEX_W - 1);
                const ty = clamp(Math.floor(((90 - cell.lat) / 180) * TEX_H), 0, TEX_H - 1);
                ri = region720[ty * TEX_W + tx];
              }
            }
            const regShare =
              curHeatmap === 'clean' && hasRegionHexPaths
                ? 0
                : ri < REGIONS.length
                ? regShareArr[ri]
                : 0;
            const regCompBonus = ri < REGIONS.length ? regCompBonusArr[ri] : 0;

            const fillCol = computeLandFillColor(
              sampleCol6,
              sampleRow6,
              cell,
              regShare,
              regCompBonus
            );
            if (fillCol) {
              let bucket = fillBuckets.get(fillCol);
              if (!bucket) {
                bucket = new Path2D();
                fillBuckets.set(fillCol, bucket);
              }
              traceClusterPolygon(bucket, cx, cy, curHexLod, 1.008);
            }

            traceClusterHalfEdges(landBorderPath, cx, cy, curHexLod);

            if (curHexLod === HEX_MAX_LOD && hexCountryBorderPath && country720) {
              const countryId = getHexCountryId(col, row, HEX_MAX_LOD, country720);
              if (countryId !== 0) {
                traceHexCountryBorderEdges(
                  hexCountryBorderPath,
                  col,
                  row,
                  HEX_MAX_LOD,
                  hexR,
                  cx,
                  cy,
                  countryId,
                  country720
                );
              }
            }
          }
        }

        // Batched hex fills: 1 ctx.fill() per unique color bucket
        offCtx.save();
        offCtx.globalAlpha = landFillAlpha;
        for (const [color, path] of fillBuckets) {
          offCtx.fillStyle = color;
          offCtx.fill(path);
        }
        offCtx.restore();

        // Single batched stroke for inner land hex edges
        offCtx.strokeStyle =
          curHeatmap === 'clean' ? 'rgba(226, 232, 240, 0.14)' : 'rgba(226, 232, 240, 0.18)';
        offCtx.lineWidth = landBorderLineW;
        offCtx.stroke(landBorderPath);

        // Inherited LOD-6 hexagonal country borders (2-pass halo + crisp core, spatially chunked!)
        {
          const borderInvPx = worldOverview
            ? 1 / Math.max(0.01, Math.min(scaleX, pxPerWorld * dpr))
            : invPx;
          const borderGlowW = clamp(3.6 * borderInvPx, 0.035, 5.2);
          const borderLineW = worldOverview
            ? Math.max(1.1, clamp(1.45 * borderInvPx, 0.015, 1.95))
            : clamp(1.45 * invPx, 0.015, 1.95);
          const activeBorderPath = hasLod6Borders
            ? worldOverview && mapBundle.hexBorderFullPath2D
              ? mapBundle.hexBorderFullPath2D
              : buildVisibleStrokeChunksPath2D(
                  activeBorderChunks,
                  copyMinWx - coastPad,
                  copyMaxWx + coastPad,
                  worldY0 - coastPad,
                  worldY0 + worldH + coastPad,
                  true
                )
            : hexCountryBorderPath ?? mapBundle.bordersPath2D;

          if (activeBorderPath) {
            offCtx.save();
            offCtx.lineCap = 'butt';
            offCtx.lineJoin = 'bevel';
            offCtx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
            offCtx.lineWidth = borderGlowW;
            offCtx.stroke(activeBorderPath);
            offCtx.strokeStyle =
              curHeatmap === 'clean' ? 'rgba(241, 245, 249, 0.92)' : 'rgba(248, 250, 252, 0.9)';
            offCtx.lineWidth = borderLineW;
            offCtx.stroke(activeBorderPath);
            offCtx.restore();
          }
        }

        if (needsCoastClip) {
          offCtx.restore(); // End coastline clip
        }

        // Crisp coastline contour (spatially chunked — zero work on pure inland/ocean tiles!)
        if (tileHasCoast) {
          const strokeCoastPath = hasLod6Coast
            ? worldOverview && mapBundle.hexCoastFullPath2D
              ? mapBundle.hexCoastFullPath2D
              : buildVisibleStrokeChunksPath2D(
                  activeCoastChunks,
                  copyMinWx - coastPad,
                  copyMaxWx + coastPad,
                  worldY0 - coastPad,
                  worldY0 + worldH + coastPad,
                  true
                )
            : mapBundle.landPath2D;
          if (strokeCoastPath) {
            offCtx.save();
            offCtx.lineCap = 'butt';
            offCtx.lineJoin = 'bevel';
            offCtx.strokeStyle =
              curHeatmap === 'orbital' ? 'rgba(56, 189, 248, 0.28)' : 'rgba(125, 211, 252, 0.22)';
            offCtx.lineWidth = coastGlowW;
            offCtx.stroke(strokeCoastPath);
            offCtx.strokeStyle = curHeatmap === 'clean' ? '#93c5fd' : '#bae6fd';
            offCtx.lineWidth = coastLineW;
            offCtx.stroke(strokeCoastPath);
            offCtx.restore();
          }
        }

        // Subtle Graticule & Equator
        offCtx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
        offCtx.lineWidth = clamp(0.6 * invPx, 0.04, 1.2);
        offCtx.stroke(mapBundle.graticulePath2D);

        offCtx.save();
        offCtx.strokeStyle =
          curHeatmap === 'orbital' ? 'rgba(103, 232, 249, 0.55)' : 'rgba(251, 191, 36, 0.24)';
        offCtx.lineWidth = clamp((curHeatmap === 'orbital' ? 1.1 : 0.8) * invPx, 0.06, 1.6);
        offCtx.setLineDash([4 * invPx, 4 * invPx]);
        offCtx.stroke(mapBundle.equatorPath2D);
        offCtx.restore();

        offCtx.restore();
      }
    };

    const drawRegionMarketOverlay = (clipRect?: { x: number; y: number; w: number; h: number }) => {
      if (curHeatmap !== 'clean' || !hasRegionHexPaths) return;
      const curRegions = curState.regions;
      const activeShareEntries: Array<{ entry: HexRegionPathEntry; alpha: number }> = [];
      for (let ri = 0; ri < REGIONS.length; ri++) {
        const rs = curRegions[REGIONS[ri].id];
        const share = rs ? rs.marketShare : 0;
        if (share <= 1) continue;
        const entry = mapBundle.regionHexPaths.get(ri);
        if (!entry) continue;
        const alpha = clamp((share / 100) * 0.34 + 0.06, 0.06, 0.38);
        activeShareEntries.push({ entry, alpha });
      }
      if (activeShareEntries.length === 0) return;

      const visMinWy = Math.max(0, (-panBleedY - worldTopPx) / pxPerWorld);
      const visMaxWy = Math.min(WORLD_H, (viewportSize.h + panBleedY - worldTopPx) / pxPerWorld);
      const overlayCoastLoops =
        curHexLod === 0
          ? mapBundle.hexCoastLoopsLod0
          : curHexLod === 1
          ? mapBundle.hexCoastLoopsLod1
          : mapBundle.hexCoastLoops;
      const shouldClipToCoast = curHexLod < HEX_MAX_LOD && hasLod6Coast;

      ctx.save();
      if (clipRect) {
        ctx.beginPath();
        ctx.rect(clipRect.x, clipRect.y, clipRect.w, clipRect.h);
        ctx.clip();
      }
      for (const k of paddedCopies) {
        const kOffsetPx = k * copyWidthPx;
        const copyMinWx = (-panBleedX - worldLeftPx - kOffsetPx) / pxPerWorld;
        const copyMaxWx = (viewportSize.w + panBleedX - worldLeftPx - kOffsetPx) / pxPerWorld;
        ctx.save();
        ctx.translate(worldLeftPx + kOffsetPx, worldTopPx);
        ctx.scale(pxPerWorld, pxPerWorld);
        if (shouldClipToCoast) {
          const coastClipPath =
            useWorldMode && mapBundle.hexCoastFullPath2D
              ? mapBundle.hexCoastFullPath2D
              : buildClippedHexCoastPath2D(
                  overlayCoastLoops,
                  copyMinWx - 2,
                  copyMaxWx + 2,
                  visMinWy - 2,
                  visMaxWy + 2
                );
          ctx.clip(coastClipPath, 'evenodd');
        }
        for (let i = 0; i < activeShareEntries.length; i++) {
          const { entry, alpha } = activeShareEntries[i];
          if (
            entry.maxX < copyMinWx ||
            entry.minX > copyMaxWx ||
            entry.maxY < visMinWy ||
            entry.minY > visMaxWy
          ) {
            continue;
          }
          ctx.fillStyle = `rgba(245, 158, 11, ${alpha.toFixed(3)})`;
          // Always use exact LOD-6 region contour so overlay aligns cleanly with rendered borders & coastlines
          ctx.fill(entry.path, 'evenodd');
        }
        ctx.restore();
      }
      ctx.restore();
    };

    ctx.imageSmoothingEnabled = true;

    if (useWorldMode) {
      const existingCache = terrainCacheRef.current;
      let activeCache: TerrainCache | null = null;
      if (
        existingCache &&
        existingCache.mode === 'world' &&
        existingCache.mapBundle === mapBundle &&
        existingCache.key === terrainCacheKey &&
        existingCache.cacheW === worldCacheW &&
        existingCache.cacheH === worldCacheH
      ) {
        activeCache = existingCache;
      }

      if (!activeCache) {
        const offCanvas = existingCache ? existingCache.canvas : document.createElement('canvas');
        if (offCanvas.width !== worldCacheW || offCanvas.height !== worldCacheH) {
          offCanvas.width = worldCacheW;
          offCanvas.height = worldCacheH;
        }
        const offCtx = offCanvas.getContext('2d');
        if (offCtx) {
          const scaleX = worldCacheW / WORLD_W;
          const scaleY = worldCacheH / WORLD_H;
          renderTerrainRect(
            offCtx,
            worldCacheW,
            worldCacheH,
            0,
            0,
            WORLD_W,
            WORLD_H,
            scaleX,
            scaleY,
            1 / Math.max(0.01, scaleX),
            true
          );
        }
        activeCache = {
          canvas: offCanvas,
          mapBundle,
          key: terrainCacheKey,
          mode: 'world',
          worldX0: 0,
          worldY0: 0,
          worldW: WORLD_W,
          worldH: WORLD_H,
          pxPerWorld,
          cacheW: worldCacheW,
          cacheH: worldCacheH,
          dpr: canvasDpr,
        };
        terrainCacheRef.current = activeCache;
      }

      for (const k of paddedCopies) {
        ctx.drawImage(
          activeCache.canvas,
          worldLeftPx + k * copyWidthPx,
          worldTopPx,
          copyWidthPx,
          worldHeightPx
        );
      }
      drawRegionMarketOverlay();
    } else {
      // ─── Strictly Bounded VRAM LRU Tile Cache for LOD 1/2 with Coarse Zoom Buckets & Progressive Center-Out Rendering ───
      const TERRAIN_TILE_SIZE = 512;
      const MAX_TERRAIN_TILES = isCompactDevice ? 16 : 36;
      const ZOOM_BUCKET_STEP = 1.85;
      const zoomBucket = computeTileZoomBucket(pxPerWorld, ZOOM_BUCKET_STEP);
      const tileDpr = Math.min(dpr, isCompactDevice ? 1.0 : 1.5);
      const tileCanvasPx = Math.round(TERRAIN_TILE_SIZE * tileDpr);
      const targetTilePxPerWorld = Math.pow(ZOOM_BUCKET_STEP, zoomBucket);
      const tilesPerWorldX = Math.max(1, Math.round(WORLD_W / (TERRAIN_TILE_SIZE / targetTilePxPerWorld)));
      const tileWorldSpan = WORLD_W / tilesPerWorldX;
      const tileScale = tileCanvasPx / tileWorldSpan;
      const tileInvPx = 1 / Math.max(0.01, TERRAIN_TILE_SIZE / tileWorldSpan);

      const tilePool = terrainTileCacheRef.current;
      if (
        tilePool.mapBundle !== mapBundle ||
        tilePool.key !== terrainCacheKey ||
        tilePool.zoomBucket !== zoomBucket ||
        tilePool.dpr !== tileDpr
      ) {
        // Recycle active tile canvases into freeList (and free excess GPU buffers immediately!)
        for (const c of tilePool.tiles.values()) {
          if (tilePool.freeList.length < MAX_TERRAIN_TILES) {
            tilePool.freeList.push(c);
          } else {
            c.width = 0;
            c.height = 0;
          }
        }
        tilePool.tiles.clear();
        tilePool.mapBundle = mapBundle;
        tilePool.key = terrainCacheKey;
        tilePool.zoomBucket = zoomBucket;
        tilePool.dpr = tileDpr;
      }

      // Draw cached world overview underneath as instant zero-flash placeholder for any not-yet-rendered tiles
      const overviewFallback = terrainCacheRef.current;
      if (
        overviewFallback &&
        overviewFallback.mode === 'world' &&
        overviewFallback.mapBundle === mapBundle &&
        overviewFallback.key.endsWith(`|${terrainDataKey}`)
      ) {
        for (const k of paddedCopies) {
          ctx.drawImage(
            overviewFallback.canvas,
            worldLeftPx + k * copyWidthPx,
            worldTopPx,
            copyWidthPx,
            worldHeightPx
          );
        }
      }

      const visMinWy = Math.max(0, (-panBleedY - worldTopPx) / pxPerWorld);
      const visMaxWy = Math.min(WORLD_H, (viewportSize.h + panBleedY - worldTopPx) / pxPerWorld);
      const tyMin = Math.max(0, Math.floor(visMinWy / tileWorldSpan));
      const tyMax = Math.floor(Math.max(0, visMaxWy - 0.0001) / tileWorldSpan);

      interface PendingTileJob extends PendingTileRequest {
        tileKey: string;
        tileY0: number;
        tileDrawH: number;
        srcH: number;
        kOffsets: number[];
      }
      const missingJobs = new Map<string, PendingTileJob>();
      const vpCenterX = viewportSize.w * 0.5;
      const vpCenterY = viewportSize.h * 0.5;

      for (const k of paddedCopies) {
        const kOffsetPx = k * copyWidthPx;
        const copyMinWx = Math.max(0, (-panBleedX - worldLeftPx - kOffsetPx) / pxPerWorld);
        const copyMaxWx = Math.min(WORLD_W, (viewportSize.w + panBleedX - worldLeftPx - kOffsetPx) / pxPerWorld);
        if (copyMaxWx <= copyMinWx) continue;

        const txMin = Math.max(0, Math.floor(copyMinWx / tileWorldSpan));
        const txMax = Math.min(tilesPerWorldX - 1, Math.floor(Math.max(0, copyMaxWx - 0.0001) / tileWorldSpan));

        for (let ty = tyMin; ty <= tyMax; ty++) {
          const tileY0 = ty * tileWorldSpan;
          if (tileY0 >= WORLD_H) continue;
          const tileDrawH = Math.min(tileWorldSpan, WORLD_H - tileY0);
          const srcH = Math.round((tileDrawH / tileWorldSpan) * tileCanvasPx);
          const dy = worldTopPx + tileY0 * pxPerWorld;
          const dh = tileDrawH * pxPerWorld + 0.5;

          for (let tx = txMin; tx <= txMax; tx++) {
            const tileKey = `${tx},${ty}`;
            const dx = worldLeftPx + kOffsetPx + tx * tileWorldSpan * pxPerWorld;
            const dw = tileWorldSpan * pxPerWorld + 0.5;
            const cachedTile = tilePool.tiles.get(tileKey);
            if (cachedTile) {
              // LRU touch & immediate blit
              tilePool.tiles.delete(tileKey);
              tilePool.tiles.set(tileKey, cachedTile);
              // Clear overview fallback slot with ocean gradient before blitting crisp tile
              ctx.fillStyle = oceanGrad;
              ctx.fillRect(dx, dy, dw, dh);
              ctx.drawImage(cachedTile, 0, 0, tileCanvasPx, srcH, dx, dy, dw, dh);
            } else {
              const inVp =
                dx + dw >= 0 && dx <= viewportSize.w && dy + dh >= 0 && dy <= viewportSize.h;
              const cxPx = dx + dw * 0.5 - vpCenterX;
              const cyPx = dy + dh * 0.5 - vpCenterY;
              const distSq = cxPx * cxPx + cyPx * cyPx;
              const existingJob = missingJobs.get(tileKey);
              if (existingJob) {
                existingJob.kOffsets.push(kOffsetPx);
                if (inVp) existingJob.inViewport = true;
                if (distSq < existingJob.distSq) existingJob.distSq = distSq;
              } else {
                missingJobs.set(tileKey, {
                  tx,
                  ty,
                  tileKey,
                  tileY0,
                  tileDrawH,
                  srcH,
                  kOffsets: [kOffsetPx],
                  inViewport: inVp,
                  distSq,
                });
              }
            }
          }
        }
      }

      const renderAndBlitJob = (job: PendingTileJob, withOverlayClip: boolean) => {
        let tileCanvas = tilePool.tiles.get(job.tileKey);
        if (!tileCanvas) {
          if (tilePool.freeList.length > 0) {
            tileCanvas = tilePool.freeList.pop();
          } else if (tilePool.tiles.size >= MAX_TERRAIN_TILES) {
            const oldestKey = tilePool.tiles.keys().next().value;
            if (oldestKey !== undefined) {
              tileCanvas = tilePool.tiles.get(oldestKey);
              tilePool.tiles.delete(oldestKey);
            }
          }
          if (!tileCanvas) {
            tileCanvas = document.createElement('canvas');
          }
          if (tileCanvas.width !== tileCanvasPx || tileCanvas.height !== tileCanvasPx) {
            tileCanvas.width = tileCanvasPx;
            tileCanvas.height = tileCanvasPx;
          }
          const tileCtx = tileCanvas.getContext('2d');
          if (tileCtx) {
            renderTerrainRect(
              tileCtx,
              tileCanvasPx,
              tileCanvasPx,
              job.tx * tileWorldSpan,
              job.tileY0,
              tileWorldSpan,
              tileWorldSpan,
              tileScale,
              tileScale,
              tileInvPx,
              false
            );
          }
          tilePool.tiles.set(job.tileKey, tileCanvas);
        }

        const dy = worldTopPx + job.tileY0 * pxPerWorld;
        const dh = job.tileDrawH * pxPerWorld + 0.5;
        const dw = tileWorldSpan * pxPerWorld + 0.5;
        for (let oi = 0; oi < job.kOffsets.length; oi++) {
          const dx = worldLeftPx + job.kOffsets[oi] + job.tx * tileWorldSpan * pxPerWorld;
          ctx.fillStyle = oceanGrad;
          ctx.fillRect(dx, dy, dw, dh);
          ctx.drawImage(tileCanvas, 0, 0, tileCanvasPx, job.srcH, dx, dy, dw, dh);
          if (withOverlayClip) {
            drawRegionMarketOverlay({ x: dx, y: dy, w: dw, h: dh });
          }
        }
      };

      if (missingJobs.size > 0) {
        const orderedJobs = sortPendingTilesCenterOut(Array.from(missingJobs.values()));
        const syncBudgetMs = 10;
        const tStart = performance.now();
        let nextIdx = 0;
        while (nextIdx < orderedJobs.length) {
          renderAndBlitJob(orderedJobs[nextIdx], false);
          nextIdx++;
          if (performance.now() - tStart >= syncBudgetMs) break;
        }
        drawRegionMarketOverlay();

        if (nextIdx < orderedJobs.length) {
          const pumpRemainingTiles = () => {
            tileRenderRafRef.current = null;
            if (
              tilePool.mapBundle !== mapBundle ||
              tilePool.key !== terrainCacheKey ||
              tilePool.zoomBucket !== zoomBucket ||
              tilePool.dpr !== tileDpr
            ) {
              return;
            }
            ctx.setTransform(canvasDpr, 0, 0, canvasDpr, panBleedX * canvasDpr, panBleedY * canvasDpr);
            ctx.imageSmoothingEnabled = true;
            const frameStart = performance.now();
            const frameBudgetMs = 8;
            while (nextIdx < orderedJobs.length) {
              renderAndBlitJob(orderedJobs[nextIdx], true);
              nextIdx++;
              if (performance.now() - frameStart >= frameBudgetMs) break;
            }
            if (nextIdx < orderedJobs.length) {
              tileRenderRafRef.current = requestAnimationFrame(pumpRemainingTiles);
            }
          };
          tileRenderRafRef.current = requestAnimationFrame(pumpRemainingTiles);
        }
      } else {
        drawRegionMarketOverlay();
      }
    }

    return () => {
      if (tileRenderRafRef.current !== null) {
        cancelAnimationFrame(tileRenderRafRef.current);
        tileRenderRafRef.current = null;
      }
    };
  }, [
    mapBundle,
    terrainCacheKey,
    terrainDataKey,
    regionShareSig,
    viewportSize.w,
    viewportSize.h,
    panBleedX,
    panBleedY,
    worldLeftPx,
    worldTopPx,
    copyWidthPx,
    worldHeightPx,
    pxPerWorld,
    paddedCopies,
    isCompactDevice,
  ]);

  const supplyLinesSig = useMemo(() => {
    if (precomputedFacilities.length === 0) return `lod${hexLod}`;
    const parts: string[] = [`lod${hexLod}`];
    for (let i = 0; i < precomputedFacilities.length; i++) {
      const f = precomputedFacilities[i].fac;
      if (f.hubId) {
        parts.push(`${f.id}:${f.hubId}:${f.supplyRatio < 0.9 ? 1 : 0}`);
      }
    }
    return parts.join('|');
  }, [precomputedFacilities, hexLod]);
  const supplyInputsRef = useRef({ precomputedFacilities, precomputedFacilityById, hexLod });
  supplyInputsRef.current = { precomputedFacilities, precomputedFacilityById, hexLod };

  // Precomputed hex-to-hex Hub-to-Retail supply polylines with LOD deduplication (1 line per unique hex pair per LOD!)
  const { facilitySupplyLines, supplyLinesByEntityId } = useMemo(() => {
    const {
      precomputedFacilities: curFacs,
      precomputedFacilityById: curById,
      hexLod: curHexLod,
    } = supplyInputsRef.current;
    type SupplyLineEntry = {
      facIds: Set<string>;
      hubIds: Set<string>;
      pts: Float32Array;
      minWx: number;
      maxWx: number;
      minWy: number;
      maxWy: number;
      undersupplied: boolean;
    };
    const lines: SupplyLineEntry[] = [];
    const byHexEdge = new Map<string, SupplyLineEntry>();
    const byEntity = new Map<string, SupplyLineEntry[]>();

    const indexLine = (entityId: string, entry: SupplyLineEntry) => {
      const arr = byEntity.get(entityId);
      if (!arr) {
        byEntity.set(entityId, [entry]);
      } else if (!arr.includes(entry)) {
        arr.push(entry);
      }
    };

    for (let fIdx = 0; fIdx < curFacs.length; fIdx++) {
      const pf = curFacs[fIdx];
      const fac = pf.fac;
      if (!fac.hubId) continue;
      const hubPf = curById.get(fac.hubId);
      if (!hubPf) continue;

      const hubHex = worldPxToHex(wrapWorldX(hubPf.wx, WORLD_W), hubPf.wy, curHexLod);
      const facHex = worldPxToHex(wrapWorldX(pf.wx, WORLD_W), pf.wy, curHexLod);
      // Skip self-loops inside the same coarse hex tile
      if (hubHex.col === facHex.col && hubHex.row === facHex.row) continue;

      const edgeKey = `${hubHex.col},${hubHex.row}->${facHex.col},${facHex.row}`;
      const isUndersupplied = fac.supplyRatio < 0.9;
      const existing = byHexEdge.get(edgeKey);
      if (existing) {
        existing.facIds.add(fac.id);
        existing.hubIds.add(hubPf.fac.id);
        if (isUndersupplied) existing.undersupplied = true;
        indexLine(fac.id, existing);
        indexLine(hubPf.fac.id, existing);
        continue;
      }

      const hubCenter = hexToWorldPx(hubHex.col, hubHex.row, curHexLod);
      const facCenter = hexToWorldPx(facHex.col, facHex.row, curHexLod);
      const wrappedFacWx = computeWrappedRouteTargetX(hubCenter.wx, facCenter.wx, WORLD_W);
      const dx = wrappedFacWx - hubCenter.wx;
      const dy = facCenter.wy - hubCenter.wy;

      let pts: Float32Array;
      let minWx: number;
      let maxWx: number;
      let minWy: number;
      let maxWy: number;

      // Fast 2-point straight segment between hex centers for local connections (< 40 world px)
      if (dx * dx + dy * dy < 1600) {
        pts = new Float32Array(4);
        pts[0] = hubCenter.wx;
        pts[1] = hubCenter.wy;
        pts[2] = wrappedFacWx;
        pts[3] = facCenter.wy;
        minWx = hubCenter.wx < wrappedFacWx ? hubCenter.wx : wrappedFacWx;
        maxWx = hubCenter.wx > wrappedFacWx ? hubCenter.wx : wrappedFacWx;
        minWy = hubCenter.wy < facCenter.wy ? hubCenter.wy : facCenter.wy;
        maxWy = hubCenter.wy > facCenter.wy ? hubCenter.wy : facCenter.wy;
      } else {
        const hubLL = worldPxToLonLat(hubCenter.wx, hubCenter.wy, WORLD_W, WORLD_H);
        const facLL = worldPxToLonLat(facCenter.wx, facCenter.wy, WORLD_W, WORLD_H);
        const segs = greatCircleSegments(hubLL.lon, hubLL.lat, facLL.lon, facLL.lat, 8);
        const flat: Array<{ lon: number; lat: number }> = [];
        for (const seg of segs) {
          for (const pt of seg) flat.push(pt);
        }
        if (flat.length < 2) continue;
        pts = new Float32Array(flat.length * 2);
        const first = lonLatToWorldPx(flat[0].lon, flat[0].lat, WORLD_W, WORLD_H);
        let prevWx = first.wx;
        minWx = first.wx;
        maxWx = first.wx;
        minWy = first.wy;
        maxWy = first.wy;
        pts[0] = hubCenter.wx;
        pts[1] = hubCenter.wy;
        for (let i = 1; i < flat.length - 1; i++) {
          const raw = lonLatToWorldPx(flat[i].lon, flat[i].lat, WORLD_W, WORLD_H);
          const wx = computeWrappedRouteTargetX(prevWx, raw.wx, WORLD_W);
          prevWx = wx;
          pts[i * 2] = wx;
          pts[i * 2 + 1] = raw.wy;
          if (wx < minWx) minWx = wx;
          if (wx > maxWx) maxWx = wx;
          if (raw.wy < minWy) minWy = raw.wy;
          if (raw.wy > maxWy) maxWy = raw.wy;
        }
        const lastIdx = flat.length - 1;
        pts[lastIdx * 2] = wrappedFacWx;
        pts[lastIdx * 2 + 1] = facCenter.wy;
        if (wrappedFacWx < minWx) minWx = wrappedFacWx;
        if (wrappedFacWx > maxWx) maxWx = wrappedFacWx;
        if (facCenter.wy < minWy) minWy = facCenter.wy;
        if (facCenter.wy > maxWy) maxWy = facCenter.wy;
      }

      const entry: SupplyLineEntry = {
        facIds: new Set([fac.id]),
        hubIds: new Set([hubPf.fac.id]),
        pts,
        minWx,
        maxWx,
        minWy,
        maxWy,
        undersupplied: isUndersupplied,
      };
      byHexEdge.set(edgeKey, entry);
      lines.push(entry);
      indexLine(fac.id, entry);
      indexLine(hubPf.fac.id, entry);
    }
    return { facilitySupplyLines: lines, supplyLinesByEntityId: byEntity };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supplyLinesSig]);

  const buildingRenderState = useMemo(
    () => ({
      physics: state.physics,
      mods: state.mods,
      unlockedNodes: state.unlockedNodes,
    }),
    [state.physics, state.mods, state.unlockedNodes]
  );

  // LAYER 3: Dynamic Facility, Supply-Line & Cluster Overlay Canvas (strictly decoupled from mouse hover & React animation ticks!)
  useLayoutEffect(() => {
    const drawOverlay = () => {
      const overlayCanvas = overlayCanvasRef.current;
      if (!overlayCanvas) return;
      const ctx = overlayCanvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, isCompactDevice ? 1.5 : 2);
      const paddedW = viewportSize.w + panBleedX * 2;
      const paddedH = viewportSize.h + panBleedY * 2;
      const maxCanvasSide = isCompactDevice ? 2560 : 4096;
      const canvasDpr = Math.min(dpr, maxCanvasSide / Math.max(1, paddedW, paddedH));
      const targetW = Math.max(1, Math.round(paddedW * canvasDpr));
      const targetH = Math.max(1, Math.round(paddedH * canvasDpr));
      if (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH) {
        overlayCanvas.width = targetW;
        overlayCanvas.height = targetH;
      }

      ctx.setTransform(canvasDpr, 0, 0, canvasDpr, panBleedX * canvasDpr, panBleedY * canvasDpr);
      ctx.clearRect(-panBleedX, -panBleedY, paddedW, paddedH);

      const hasCoastLoops = Boolean(mapBundle && mapBundle.hexCoastLoops.length > 0);
      const shouldDrawSupplyLines = showRoutes && lod !== 'macro' && facilitySupplyLines.length > 0;
      if (hexFacilityGroups.size === 0 && !shouldDrawSupplyLines) {
        visibleSpriteCountRef.current = 0;
        return;
      }

      const cfg = HEX_LOD_CONFIGS[hexLod];
      const screenHexW = cfg.hexW * pxPerWorld;
      const screenHexR = cfg.hexR * pxPerWorld;
      const clusterBoundR = getClusterBoundRadius(hexLod);
      const cullPad = Math.max(56, clusterBoundR * pxPerWorld * 1.25);

      const minCullX = -panBleedX - cullPad;
      const maxCullX = viewportSize.w + panBleedX + cullPad;
      const minCullY = -panBleedY - cullPad;
      const maxCullY = viewportSize.h + panBleedY + cullPad;
      const spriteHexW = Math.max(28, screenHexW);
      const plateScale = Math.max(15 / Math.max(0.001, screenHexR), 0.95);

      interface PlateCmd {
        sx: number;
        sy: number;
        wx: number;
        wy: number;
        scale: number;
        fillColor: string;
        strokeColor: string;
        lineWidth: number;
        fillAlpha: number;
        strokeAlpha: number;
      }
      interface BadgeCmd {
        sx: number;
        sy: number;
        count: number;
        badgeColor: string;
      }
      interface SpriteCmd {
        sx: number;
        sy: number;
        fac: PlacedFacility;
        isSelectedFac: boolean;
        isAlert: boolean;
      }

      const drawBatchedPlates = (plates: PlateCmd[]) => {
        if (plates.length === 0) return;
        const groups = new Map<
          string,
          {
            path: Path2D;
            fillColor: string;
            strokeColor: string;
            lineWidth: number;
            fillAlpha: number;
            strokeAlpha: number;
          }
        >();
        for (let i = 0; i < plates.length; i++) {
          const p = plates[i];
          const key = `${p.fillColor}|${p.strokeColor}|${p.lineWidth.toFixed(2)}|${p.fillAlpha}|${p.strokeAlpha}`;
          let bucket = groups.get(key);
          if (!bucket) {
            bucket = {
              path: new Path2D(),
              fillColor: p.fillColor,
              strokeColor: p.strokeColor,
              lineWidth: p.lineWidth,
              fillAlpha: p.fillAlpha,
              strokeAlpha: p.strokeAlpha,
            };
            groups.set(key, bucket);
          }
          addScreenHexToPath(bucket.path, p.sx, p.sy, screenHexR * p.scale);
        }
        for (const b of groups.values()) {
          ctx.globalAlpha = b.fillAlpha;
          ctx.fillStyle = b.fillColor;
          ctx.fill(b.path);
          ctx.globalAlpha = b.strokeAlpha;
          ctx.strokeStyle = b.strokeColor;
          ctx.lineWidth = b.lineWidth;
          ctx.stroke(b.path);
        }
        ctx.globalAlpha = 1;
      };

      ctx.save();
      // Pass 0: Batched, viewport-culled Hub-to-Retail supply lines (hover line highlight rendered on LAYER 4)
      if (shouldDrawSupplyLines) {
        const visMinWy = (-panBleedY - worldTopPx) / pxPerWorld;
        const visMaxWy = (viewportSize.h + panBleedY - worldTopPx) / pxPerWorld;
        const focusId = effectiveSelectedFacilityId;
        const denseNetwork = facilitySupplyLines.length > 180;
        const normalPath = new Path2D();
        const alertPath = new Path2D();
        const focusPath = new Path2D();
        let normalCount = 0;
        let hasAlert = false;
        let hasFocus = false;

        for (const k of paddedCopies) {
          const kOffsetPx = k * WORLD_W * pxPerWorld;
          const copyMinWx = (-panBleedX - worldLeftPx - kOffsetPx) / pxPerWorld;
          const copyMaxWx = (viewportSize.w + panBleedX - worldLeftPx - kOffsetPx) / pxPerWorld;

          for (let i = 0; i < facilitySupplyLines.length; i++) {
            const line = facilitySupplyLines[i];
            if (
              line.maxWx < copyMinWx ||
              line.minWx > copyMaxWx ||
              line.maxWy < visMinWy ||
              line.minWy > visMaxWy
            ) {
              continue;
            }
            const isFocusedLine =
              focusId !== null && (line.facIds.has(focusId) || line.hubIds.has(focusId));
            if (
              denseNetwork &&
              isCompactDevice &&
              lod === 'cities' &&
              !line.undersupplied &&
              !isFocusedLine &&
              i % 2 === 1
            ) {
              continue;
            }
            const target = isFocusedLine
              ? focusPath
              : line.undersupplied
              ? alertPath
              : normalPath;
            if (isFocusedLine) hasFocus = true;
            else if (line.undersupplied) hasAlert = true;
            else normalCount += 1;

            const pts = line.pts;
            target.moveTo(
              worldLeftPx + kOffsetPx + pts[0] * pxPerWorld,
              worldTopPx + pts[1] * pxPerWorld
            );
            for (let p = 2; p < pts.length; p += 2) {
              target.lineTo(
                worldLeftPx + kOffsetPx + pts[p] * pxPerWorld,
                worldTopPx + pts[p + 1] * pxPerWorld
              );
            }
          }
        }

        ctx.save();
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'bevel';
        if (normalCount > 0) {
          ctx.strokeStyle = '#f59e0b';
          const useFastSolid = normalCount > 120;
          ctx.globalAlpha = focusId && denseNetwork
            ? 0.22
            : useFastSolid
            ? lod === 'detail'
              ? 0.36
              : 0.26
            : lod === 'detail'
            ? 0.58
            : 0.4;
          ctx.lineWidth = useFastSolid ? 0.9 : 1.05;
          ctx.setLineDash(useFastSolid ? [] : [3, 3]);
          ctx.stroke(normalPath);
        }
        if (hasAlert) {
          ctx.strokeStyle = '#ef4444';
          ctx.globalAlpha = lod === 'detail' ? 0.88 : 0.68;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 3]);
          ctx.stroke(alertPath);
        }
        if (hasFocus) {
          ctx.strokeStyle = '#fde68a';
          ctx.globalAlpha = 0.95;
          ctx.lineWidth = 2.0;
          ctx.setLineDash([5, 3]);
          ctx.stroke(focusPath);
        }
        ctx.restore();
      }

      const overlayCoastLoops =
        mapBundle && hasCoastLoops
          ? hexLod === 0
            ? mapBundle.hexCoastLoopsLod0
            : mapBundle.hexCoastLoopsLod1
          : null;

      // Resolve global skill-tree / recipe visuals ONCE for all visible sprites
      const globalVis = resolveGlobalBuildingVisuals(buildingRenderState);
      let totalVisibleSprites = 0;

      for (const k of paddedCopies) {
        const kOffsetPx = k * WORLD_W * pxPerWorld;
        const clippedPlates: PlateCmd[] = [];
        const unclippedPlates: PlateCmd[] = [];
        const sprites: SpriteCmd[] = [];
        const badges: BadgeCmd[] = [];

        // Collect all visible facilities & clusters
        for (const group of hexFacilityGroups.values()) {
          const sx = worldLeftPx + kOffsetPx + group.wx * pxPerWorld;
          const sy = worldTopPx + group.wy * pxPerWorld;
          if (sx < minCullX || sx > maxCullX || sy < minCullY || sy > maxCullY) continue;

          const count = group.facilities.length;
          if (count === 1) {
            const fac = group.facilities[0];
            const isSelectedFac = effectiveSelectedFacilityId === fac.id;
            const roleMeta = ROLE_META[fac.role] ?? ROLE_META.retail;
            const specDef =
              fac.specialization && fac.specialization !== 'none'
                ? FACILITY_SPEC_MAP[fac.specialization]
                : null;

            if (isSelectedFac || specDef) {
              const useClip =
                hexLod < HEX_MAX_LOD &&
                hasCoastLoops &&
                fac.role !== 'carrier' &&
                fac.role !== 'satellite';
              const cmd: PlateCmd = {
                sx,
                sy,
                wx: group.wx,
                wy: group.wy,
                scale: plateScale,
                fillColor: isSelectedFac
                  ? 'rgba(251, 191, 36, 0.22)'
                  : `${specDef?.color ?? roleMeta.color}24`,
                strokeColor: isSelectedFac
                  ? '#fbbf24'
                  : specDef?.color ?? roleMeta.stroke,
                lineWidth: (isSelectedFac ? 2.2 : 1.1) * (useClip ? 1.6 : 1),
                fillAlpha: 1,
                strokeAlpha: 1,
              };
              if (useClip) clippedPlates.push(cmd);
              else unclippedPlates.push(cmd);
            }
            sprites.push({ sx, sy, fac, isSelectedFac, isAlert: group.hasAlert });
          } else {
            const domMeta = ROLE_META[group.dominantRole] ?? ROLE_META.retail;
            const badgeColor = group.hasAlert ? '#ef4444' : domMeta.color;
            const useClip = hexLod < HEX_MAX_LOD && !group.allWater && hasCoastLoops;
            const cmd: PlateCmd = {
              sx,
              sy,
              wx: group.wx,
              wy: group.wy,
              scale: 0.98,
              fillColor: domMeta.color,
              strokeColor: badgeColor,
              lineWidth: useClip ? 2.6 : 1.6,
              fillAlpha: 0.24,
              strokeAlpha: 0.85,
            };
            if (useClip) clippedPlates.push(cmd);
            else unclippedPlates.push(cmd);
            badges.push({ sx, sy, count, badgeColor });
          }
        }

        totalVisibleSprites += sprites.length;

        // Pass A: Land-clipped facility plates (reuses cached coast Path2D)
        if (clippedPlates.length > 0 && overlayCoastLoops) {
          let plateCoastClip: Path2D;
          if (hexLod === 0 && mapBundle?.hexCoastFullPath2D) {
            plateCoastClip = mapBundle.hexCoastFullPath2D;
          } else {
            let pMinWx = Infinity;
            let pMaxWx = -Infinity;
            let pMinWy = Infinity;
            let pMaxWy = -Infinity;
            for (let i = 0; i < clippedPlates.length; i++) {
              const p = clippedPlates[i];
              const r = clusterBoundR * p.scale + 2;
              if (p.wx - r < pMinWx) pMinWx = p.wx - r;
              if (p.wx + r > pMaxWx) pMaxWx = p.wx + r;
              if (p.wy - r < pMinWy) pMinWy = p.wy - r;
              if (p.wy + r > pMaxWy) pMaxWy = p.wy + r;
            }
            const qMinX = Math.floor(pMinWx / 16) * 16;
            const qMaxX = Math.ceil(pMaxWx / 16) * 16;
            const qMinY = Math.max(0, Math.floor(pMinWy / 16) * 16);
            const qMaxY = Math.min(WORLD_H, Math.ceil(pMaxWy / 16) * 16);
            const clipKey = `${hexLod}|${qMinX},${qMaxX},${qMinY},${qMaxY}`;
            const cachedClip = overlayCoastClipCacheRef.current;
            if (cachedClip && cachedClip.mapBundle === mapBundle && cachedClip.key === clipKey) {
              plateCoastClip = cachedClip.path;
            } else {
              plateCoastClip = buildClippedHexCoastPath2D(
                overlayCoastLoops,
                qMinX,
                qMaxX,
                qMinY,
                qMaxY
              );
              overlayCoastClipCacheRef.current = {
                mapBundle,
                key: clipKey,
                path: plateCoastClip,
              };
            }
          }
          ctx.save();
          ctx.translate(worldLeftPx + kOffsetPx, worldTopPx);
          ctx.scale(pxPerWorld, pxPerWorld);
          ctx.clip(plateCoastClip, 'evenodd');
          ctx.setTransform(canvasDpr, 0, 0, canvasDpr, panBleedX * canvasDpr, panBleedY * canvasDpr);
          drawBatchedPlates(clippedPlates);
          ctx.restore();
        }

        // Pass B: unclipped plates (carrier/satellite or LOD 2)
        drawBatchedPlates(unclippedPlates);

        // Pass C: crisp pixel-art building sprites (1 drawImage composite per building!) + batched alert dots
        if (sprites.length > 0) {
          ctx.imageSmoothingEnabled = false;
          const animateSprites = hexLod === HEX_MAX_LOD && sprites.length <= 80;
          const curPhase = animPhaseRef.current;
          const alertDotsPath = new Path2D();
          let hasAlertDots = false;
          const dotOffX = spriteHexW * 0.27;
          const dotOffY = spriteHexW * 0.23;
          const dotR = Math.max(3.2, Math.min(4.5, spriteHexW * 0.085));

          for (let i = 0; i < sprites.length; i++) {
            const s = sprites[i];
            drawReactiveBuildingOnHex(
              ctx,
              s.sx,
              s.sy,
              spriteHexW,
              s.fac,
              buildingRenderState,
              curPhase,
              s.isSelectedFac,
              globalVis,
              animateSprites
            );
            if (s.isAlert) {
              const ax = s.sx + dotOffX;
              const ay = s.sy - dotOffY;
              alertDotsPath.moveTo(ax + dotR, ay);
              alertDotsPath.arc(ax, ay, dotR, 0, Math.PI * 2);
              hasAlertDots = true;
            }
          }

          if (hasAlertDots) {
            ctx.fillStyle = '#ef4444';
            ctx.fill(alertDotsPath);
            ctx.strokeStyle = '#fef2f2';
            ctx.lineWidth = 1.25;
            ctx.stroke(alertDotsPath);
          }
        }

        // Pass D: compact, screen-space-merged cluster pill badges ×N (zero pill-on-pill overlap!)
        if (badges.length > 0) {
          const isMacroBadge = lod === 'macro' || hexLod < HEX_MAX_LOD;
          ctx.font = isMacroBadge
            ? 'bold 9.5px ui-sans-serif, system-ui, -apple-system, sans-serif'
            : 'bold 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const ph = isMacroBadge ? 14 : 18;
          const minPadW = isMacroBadge ? 18 : 28;
          const padX = isMacroBadge ? 7 : 12;
          const radius = ph / 2;

          // Merge colliding cluster badges into the largest cluster so pills never pile up
          const sortedBadges = [...badges].sort((a, b) => b.count - a.count);
          const mergedBadges: Array<{
            sx: number;
            sy: number;
            count: number;
            badgeColor: string;
            pw: number;
          }> = [];
          for (let i = 0; i < sortedBadges.length; i++) {
            const b = sortedBadges[i];
            const probeLabel = `×${b.count}`;
            let tw = BADGE_WIDTH_CACHE.get(probeLabel);
            if (tw === undefined) {
              tw = ctx.measureText(probeLabel).width;
              if (BADGE_WIDTH_CACHE.size > 512) BADGE_WIDTH_CACHE.clear();
              BADGE_WIDTH_CACHE.set(probeLabel, tw);
            }
            const pw = Math.max(minPadW, tw + padX);
            let target: (typeof mergedBadges)[number] | null = null;
            for (let j = 0; j < mergedBadges.length; j++) {
              const m = mergedBadges[j];
              const gapX = (pw + m.pw) / 2 + 2;
              const gapY = ph + 2;
              if (Math.abs(b.sx - m.sx) < gapX && Math.abs(b.sy - m.sy) < gapY) {
                target = m;
                break;
              }
            }
            if (target) {
              target.count += b.count;
              const nextLabel = `×${target.count}`;
              let ntw = BADGE_WIDTH_CACHE.get(nextLabel);
              if (ntw === undefined) {
                ntw = ctx.measureText(nextLabel).width;
                if (BADGE_WIDTH_CACHE.size > 512) BADGE_WIDTH_CACHE.clear();
                BADGE_WIDTH_CACHE.set(nextLabel, ntw);
              }
              target.pw = Math.max(minPadW, ntw + padX);
              if (b.badgeColor === '#ef4444') target.badgeColor = '#ef4444';
            } else {
              mergedBadges.push({ sx: b.sx, sy: b.sy, count: b.count, badgeColor: b.badgeColor, pw });
            }
          }

          const hasRoundRect = typeof ctx.roundRect === 'function';
          for (let i = 0; i < mergedBadges.length; i++) {
            const b = mergedBadges[i];
            const label = `×${b.count}`;
            const pw = b.pw;
            const px = b.sx - pw / 2;
            const py = b.sy - ph / 2;

            ctx.beginPath();
            if (hasRoundRect) {
              ctx.roundRect(px, py, pw, ph, radius);
            } else {
              ctx.rect(px, py, pw, ph);
            }
            ctx.globalAlpha = isMacroBadge ? 0.16 : 0.28;
            ctx.strokeStyle = b.badgeColor;
            ctx.lineWidth = isMacroBadge ? 2.5 : 4.5;
            ctx.stroke();
            ctx.globalAlpha = 1;

            ctx.fillStyle = 'rgba(11, 16, 25, 0.92)';
            ctx.fill();
            ctx.lineWidth = isMacroBadge ? 1.05 : 1.45;
            ctx.strokeStyle = b.badgeColor;
            ctx.stroke();

            ctx.fillStyle = '#f8fafc';
            ctx.fillText(label, b.sx, b.sy + 0.5);
          }
        }
      }
      visibleSpriteCountRef.current = totalVisibleSprites;
      ctx.restore();
    };

    overlayDrawFnRef.current = drawOverlay;
    drawOverlay();
    return () => {
      if (overlayDrawFnRef.current === drawOverlay) {
        overlayDrawFnRef.current = null;
      }
    };
  }, [
    viewportSize.w,
    viewportSize.h,
    panBleedX,
    panBleedY,
    worldLeftPx,
    worldTopPx,
    pxPerWorld,
    paddedCopies,
    hexLod,
    hexFacilityGroups,
    spriteRevision,
    effectiveSelectedFacilityId,
    buildingRenderState,
    showRoutes,
    lod,
    facilitySupplyLines,
    isCompactDevice,
    mapBundle,
  ]);

  // LAYER 4: Ultra-Light Dedicated Hover & Selection Hex Canvas (<0.2ms per hover — never touches terrain or facilities!)
  useLayoutEffect(() => {
    const hoverCanvas = hoverCanvasRef.current;
    if (!hoverCanvas) return;
    const ctx = hoverCanvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, isCompactDevice ? 1.0 : 1.25);
    const paddedW = viewportSize.w + panBleedX * 2;
    const paddedH = viewportSize.h + panBleedY * 2;
    const maxCanvasSide = isCompactDevice ? 2048 : 3072;
    const canvasDpr = Math.min(dpr, maxCanvasSide / Math.max(1, paddedW, paddedH));
    const targetW = Math.max(1, Math.round(paddedW * canvasDpr));
    const targetH = Math.max(1, Math.round(paddedH * canvasDpr));
    if (hoverCanvas.width !== targetW || hoverCanvas.height !== targetH) {
      hoverCanvas.width = targetW;
      hoverCanvas.height = targetH;
    }

    ctx.setTransform(canvasDpr, 0, 0, canvasDpr, panBleedX * canvasDpr, panBleedY * canvasDpr);
    ctx.clearRect(-panBleedX, -panBleedY, paddedW, paddedH);

    const selCoord = !effectiveSelectedFacilityId
      ? selectedCell ??
        (selectedRegionId && REGION_LON_LAT[selectedRegionId]
          ? { lon: REGION_LON_LAT[selectedRegionId].lon, lat: REGION_LON_LAT[selectedRegionId].lat }
          : null)
      : null;
    const hasHovered = Boolean(!isDragging && hoveredHex && hoveredHex.lod === hexLod);
    const hoveredFacEntry =
      !isDragging && hoveredFacilityId && hoveredFacilityId !== effectiveSelectedFacilityId
        ? precomputedFacilityById.get(hoveredFacilityId) ?? null
        : null;
    if (!selCoord && !hasHovered && !hoveredFacEntry) return;

    // Draw hovered facility supply lines directly on LAYER 4 (O(1) lookup, zero LAYER 3 redraw!)
    if (hoveredFacEntry && showRoutes && lod !== 'macro') {
      const hoveredLines = supplyLinesByEntityId.get(hoveredFacEntry.fac.id);
      if (hoveredLines && hoveredLines.length > 0) {
        const focusPath = new Path2D();
        for (const k of paddedCopies) {
          const kOffsetPx = k * WORLD_W * pxPerWorld;
          for (let i = 0; i < hoveredLines.length; i++) {
            const pts = hoveredLines[i].pts;
            focusPath.moveTo(
              worldLeftPx + kOffsetPx + pts[0] * pxPerWorld,
              worldTopPx + pts[1] * pxPerWorld
            );
            for (let p = 2; p < pts.length; p += 2) {
              focusPath.lineTo(
                worldLeftPx + kOffsetPx + pts[p] * pxPerWorld,
                worldTopPx + pts[p + 1] * pxPerWorld
              );
            }
          }
        }
        ctx.save();
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'bevel';
        ctx.strokeStyle = '#fde68a';
        ctx.globalAlpha = 0.95;
        ctx.lineWidth = 2.0;
        ctx.setLineDash([5, 3]);
        ctx.stroke(focusPath);
        ctx.restore();
      }
    }

    const hasCoastLoops = Boolean(mapBundle && mapBundle.hexCoastLoops.length > 0);
    const clipLoops =
      mapBundle && hasCoastLoops
        ? hexLod === 0
          ? mapBundle.hexCoastLoopsLod0
          : mapBundle.hexCoastLoopsLod1
        : null;
    const clipChunks =
      mapBundle && hasCoastLoops
        ? hexLod === 0
          ? mapBundle.hexCoastChunksLod0
          : mapBundle.hexCoastChunksLod1
        : null;
    const clusterBoundR = getClusterBoundRadius(hexLod);
    const screenHexR = HEX_LOD_CONFIGS[hexLod].hexR * pxPerWorld;
    const cullPad = Math.max(56, clusterBoundR * pxPerWorld * 1.25);
    const minCullX = -panBleedX - cullPad;
    const maxCullX = viewportSize.w + panBleedX + cullPad;
    const minCullY = -panBleedY - cullPad;
    const maxCullY = viewportSize.h + panBleedY + cullPad;

    const drawSingleHex = (
      wx: number,
      wy: number,
      kOffsetPx: number,
      fillColor: string,
      strokeColor: string,
      lineWidthPx: number,
      wantClip: boolean,
      scale = 1
    ) => {
      const sx = worldLeftPx + kOffsetPx + wx * pxPerWorld;
      const sy = worldTopPx + wy * pxPerWorld;
      if (sx < minCullX || sx > maxCullX || sy < minCullY || sy > maxCullY) return;

      const padW = clusterBoundR * scale + 1.5;
      const touchesCoast =
        wantClip &&
        clipLoops !== null &&
        clipChunks !== null &&
        hasIntersectingStrokeChunk(
          clipChunks,
          wx - padW,
          wx + padW,
          Math.max(0, wy - padW),
          Math.min(WORLD_H, wy + padW),
          WORLD_W
        );

      ctx.save();
      if (touchesCoast && clipLoops) {
        const hexClip = buildClippedHexCoastPath2D(
          clipLoops,
          wx - padW,
          wx + padW,
          Math.max(0, wy - padW),
          Math.min(WORLD_H, wy + padW)
        );
        ctx.translate(worldLeftPx + kOffsetPx, worldTopPx);
        ctx.scale(pxPerWorld, pxPerWorld);
        ctx.clip(hexClip, 'evenodd');
        ctx.setTransform(canvasDpr, 0, 0, canvasDpr, panBleedX * canvasDpr, panBleedY * canvasDpr);
      }
      const hexPath = new Path2D();
      addScreenHexToPath(hexPath, sx, sy, screenHexR * scale);
      ctx.fillStyle = fillColor;
      ctx.fill(hexPath);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = touchesCoast ? lineWidthPx * 1.7 : lineWidthPx;
      ctx.stroke(hexPath);
      ctx.restore();
    };

    const selHex = selCoord ? lonLatToHex(selCoord.lon, selCoord.lat, hexLod) : null;
    const selPos = selHex ? hexToWorldPx(selHex.col, selHex.row, hexLod) : null;
    const selIsLand =
      selHex && isHexLandMaskHydrated() ? isHexLand(selHex.col, selHex.row, hexLod) : true;

    const hovHex = hasHovered && hoveredHex ? hoveredHex : null;
    const hovPos = hovHex ? hexToWorldPx(hovHex.col, hovHex.row, hexLod) : null;
    const allowWaterHover = activeRole === 'carrier' || activeRole === 'satellite';
    let hovFill = 'rgba(251, 191, 36, 0.14)';
    let hovStroke = '#fbbf24';
    let hovShouldDraw = false;
    if (hovHex) {
      const hGroup = hexFacilityGroups.get(`${hovHex.col},${hovHex.row}`);
      const isOccupied =
        !isSelectMode &&
        activeRole !== 'satellite' &&
        Boolean(hGroup && hGroup.facilities.length > 0);
      const isLandHex = isHexLandMaskHydrated()
        ? isHexLand(hovHex.col, hovHex.row, hexLod)
        : true;
      const hoverTerrain =
        activeRole === 'carrier' && mapBundle
          ? (() => {
              const ll = hexToLonLat(hovHex.col, hovHex.row, hexLod);
              return mapBundle.assets.terrain720[getTexIndexFromLonLat(ll.lon, ll.lat).idx];
            })()
          : 0;
      const hexValid =
        activeRole === 'satellite'
          ? true
          : activeRole === 'carrier'
          ? !isLandHex || hoverTerrain === 1
          : isLandHex;
      const canPlaceHere = hexValid && !isOccupied;
      hovStroke = isSelectMode ? '#fbbf24' : canPlaceHere ? '#34d399' : '#f87171';
      hovFill = isSelectMode
        ? 'rgba(251, 191, 36, 0.14)'
        : canPlaceHere
        ? 'rgba(16, 185, 129, 0.22)'
        : 'rgba(239, 68, 68, 0.22)';
      hovShouldDraw = isLandHex || allowWaterHover;
    }

    const hovFacHex = hoveredFacEntry
      ? hexLod === HEX_MAX_LOD
        ? { col: hoveredFacEntry.col6, row: hoveredFacEntry.row6 }
        : getParentHex(hoveredFacEntry.col6, hoveredFacEntry.row6, HEX_MAX_LOD, hexLod)
      : null;
    const hovFacPos = hovFacHex ? hexToWorldPx(hovFacHex.col, hovFacHex.row, hexLod) : null;
    const hovFacPlateScale = Math.max(15 / Math.max(0.001, screenHexR), 0.95);

    for (const k of paddedCopies) {
      const kOffsetPx = k * WORLD_W * pxPerWorld;
      if (selPos && selIsLand) {
        drawSingleHex(
          selPos.wx,
          selPos.wy,
          kOffsetPx,
          'rgba(245, 158, 11, 0.24)',
          '#fbbf24',
          2.0,
          hexLod < HEX_MAX_LOD
        );
      }
      if (hovFacPos && hoveredFacEntry) {
        drawSingleHex(
          hovFacPos.wx,
          hovFacPos.wy,
          kOffsetPx,
          'rgba(254, 243, 199, 0.14)',
          '#fef3c7',
          1.5,
          hexLod < HEX_MAX_LOD &&
            hoveredFacEntry.fac.role !== 'carrier' &&
            hoveredFacEntry.fac.role !== 'satellite',
          hovFacPlateScale
        );
      }
      if (hovPos && hovShouldDraw) {
        drawSingleHex(
          hovPos.wx,
          hovPos.wy,
          kOffsetPx,
          hovFill,
          hovStroke,
          isSelectMode ? 1.6 : 1.9,
          hexLod < HEX_MAX_LOD && !allowWaterHover
        );
      }
    }
  }, [
    viewportSize.w,
    viewportSize.h,
    panBleedX,
    panBleedY,
    worldLeftPx,
    worldTopPx,
    pxPerWorld,
    paddedCopies,
    hexLod,
    hexFacilityGroups,
    precomputedFacilityById,
    supplyLinesByEntityId,
    showRoutes,
    lod,
    effectiveSelectedFacilityId,
    hoveredFacilityId,
    selectedCell,
    selectedRegionId,
    hoveredHex,
    isDragging,
    isSelectMode,
    activeRole,
    isCompactDevice,
    mapBundle,
  ]);

  // Sync fallback selectedCell ONLY when selectedRegionId changes externally
  const lastClickedRegionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedRegionId) {
      lastClickedRegionRef.current = null;
      return;
    }
    if (lastClickedRegionRef.current === selectedRegionId) return;
    lastClickedRegionRef.current = selectedRegionId;
    const ll = REGION_LON_LAT[selectedRegionId];
    if (ll) {
      const g = lonLatToGrid(ll.lon, ll.lat, gridW, gridH);
      setSelectedCell({ gx: g.gx, gy: g.gy, lon: round2(ll.lon), lat: round2(ll.lat) });
    }
  }, [selectedRegionId, gridW, gridH]);

  // Resolve region ID accurately from canonical LOD-6 region mask (100% flush with visual borders)
  const resolveRegionAtWorld = useCallback(
    (wx: number, wy: number, allowNearestFallback: boolean): string | null => {
      const wrappedWx = wrapWorldX(wx, WORLD_W);
      const { lon, lat } = worldPxToLonLat(wrappedWx, wy, WORLD_W, WORLD_H);
      if (isHexRegionLod6Hydrated()) {
        const h6 = worldPxToHex(wrappedWx, wy, HEX_MAX_LOD);
        const ri = getHexRegionIndexLod6(h6.col, h6.row);
        if (ri < REGIONS.length) return REGIONS[ri].id;
        if (!allowNearestFallback) return null;
      } else if (mapBundle) {
        if (mapBundle.assets.microstateHexes) {
          const h6 = worldPxToHex(wrappedWx, wy, HEX_MAX_LOD);
          const microId = mapBundle.assets.microstateHexes[`${h6.col},${h6.row}`];
          if (microId) return microId;
        }
        const { idx } = getTexIndexFromLonLat(lon, lat);
        const ri = mapBundle.assets.region720[idx];
        if (ri < REGIONS.length) return REGIONS[ri].id;
        // On water or Antarctica
        if (!allowNearestFallback) return null;
      }
      const { gx, gy } = lonLatToGrid(lon, lat, gridW, gridH);
      const wrappedGx = ((gx % gridW) + gridW) % gridW;
      const exact = getRegionIdAtCell(wrappedGx, gy);
      if (exact) return exact;
      return allowNearestFallback ? getNearestRegionId(wrappedGx, gy) : null;
    },
    [mapBundle, gridW, gridH]
  );

  // Clear GPU gesture transform synchronously AFTER canvases/SVG paint the committed camera (zero flicker!)
  useLayoutEffect(() => {
    if (gestureLayerRef.current) {
      gestureLayerRef.current.style.transform = '';
    }
  }, [camera]);

  // Pointer handlers on main viewport
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (wheelGestureRef.current) {
      commitPendingWheel();
    }
    const downRect = e.currentTarget.getBoundingClientRect();
    viewportRectRef.current = {
      left: downRect.left,
      top: downRect.top,
      width: downRect.width,
      height: downRect.height,
    };
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if unavailable
      }
      // If a drag was already in flight with pending delta, commit its visual base first
      if (pendingCameraRef.current) {
        if (gestureRafRef.current !== null) {
          cancelAnimationFrame(gestureRafRef.current);
          gestureRafRef.current = null;
        }
        const committed = pendingCameraRef.current;
        pendingCameraRef.current = null;
        if (gestureLayerRef.current) gestureLayerRef.current.style.transform = '';
        setCamera(committed);
      }
      const rect = e.currentTarget.getBoundingClientRect();
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const midWorld = clientToWorld(midX, midY);
      const startMidX = midX - rect.left;
      const startMidY = midY - rect.top;
      pinchRef.current = {
        active: true,
        initialDist: dist,
        initialPxPerWorld: pxPerWorld,
        anchorWorldX: midWorld.wx,
        anchorWorldY: midWorld.wy,
        anchorScreenOffsetX: startMidX - viewportSize.w / 2,
        anchorScreenOffsetY: startMidY - viewportSize.h / 2,
        startMidX,
        startMidY,
      };
      wasPinchingRef.current = true;
      dragRef.current.active = false;
      setIsDragging(false);
      return;
    }

    wasPinchingRef.current = false;

    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startCenterWx: camera.centerWx,
      startCenterWy: effectiveCenterWy,
      startPxPerWorld: pxPerWorld,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // 2-finger pinch zoom: GPU-accelerated transform during gesture, zero React re-renders!
    if (pinchRef.current.active && pointersRef.current.size >= 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
      const factor = dist / pinchRef.current.initialDist;
      const nextPx = clamp(
        pinchRef.current.initialPxPerWorld * factor,
        projRef.current.minPxPerWorld,
        projRef.current.maxPxPerWorld
      );
      const {
        anchorWorldX,
        anchorWorldY,
        anchorScreenOffsetX,
        anchorScreenOffsetY,
        initialPxPerWorld,
        startMidX,
        startMidY,
      } = pinchRef.current;
      const nextCenterWx = wrapWorldX(anchorWorldX - anchorScreenOffsetX / nextPx, WORLD_W);
      const nextCenterWy = anchorWorldY - anchorScreenOffsetY / nextPx;
      const clampedNext = clampCamera(nextCenterWx, nextCenterWy, nextPx);
      const visScale = nextPx / Math.max(0.0001, initialPxPerWorld);
      const tx = startMidX * (1 - visScale);
      const ty = startMidY * (1 - visScale);
      const { panBleedX: bx, panBleedY: by, viewportSize: vs } = projRef.current;
      const leftEdge = tx - bx * visScale;
      const rightEdge = tx + (vs.w + bx) * visScale;
      const topEdge = ty - by * visScale;
      const bottomEdge = ty + (vs.h + by) * visScale;
      if (
        nextPx !== initialPxPerWorld &&
        (visScale < 0.76 ||
          leftEdge > -8 ||
          rightEdge < vs.w + 8 ||
          topEdge > -8 ||
          bottomEdge < vs.h + 8)
      ) {
        if (gestureRafRef.current !== null) {
          cancelAnimationFrame(gestureRafRef.current);
          gestureRafRef.current = null;
        }
        pinchRef.current.initialDist = dist;
        pinchRef.current.initialPxPerWorld = clampedNext.pxPerWorld;
        pendingCameraRef.current = null;
        setCamera(clampedNext);
        return;
      }

      pendingCameraRef.current = clampedNext;
      pendingTransformRef.current = `translate3d(${tx}px, ${ty}px, 0) scale(${visScale})`;
      if (gestureRafRef.current === null) {
        gestureRafRef.current = requestAnimationFrame(() => {
          gestureRafRef.current = null;
          if (gestureLayerRef.current && pinchRef.current.active) {
            gestureLayerRef.current.style.transform = pendingTransformRef.current;
          }
        });
      }
      return;
    }

    // Skip expensive hover lookups during active dragging; update tooltip directly via DOM transform & coalesce hit-testing per frame
    if (!dragRef.current.active) {
      if (e.pointerType !== 'touch') {
        tooltipClientRef.current = { x: e.clientX, y: e.clientY };
        const tip = tooltipRef.current;
        if (tip) {
          const rect = viewportRectRef.current;
          const x = e.clientX - rect.left + 14;
          const y = e.clientY - rect.top + 14;
          const clampedX = x + 206 > rect.width ? Math.max(8, x - 218) : x;
          const clampedY = y + 96 > rect.height ? Math.max(8, y - 108) : y;
          tip.style.transform = `translate3d(${clampedX}px, ${clampedY}px, 0)`;
        }
      }

      pendingHoverEventRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        pointerType: e.pointerType,
      };
      if (hoverRafRef.current === null) {
        hoverRafRef.current = requestAnimationFrame(() => {
          hoverRafRef.current = null;
          const ev = pendingHoverEventRef.current;
          pendingHoverEventRef.current = null;
          if (!ev || dragRef.current.active || pinchRef.current.active) return;

          const rect = viewportRectRef.current;
          const { pxPerWorld: p, worldLeftPx: left, worldTopPx: top, hexLod: activeLod } =
            projRef.current;
          const wx = (ev.clientX - rect.left - left) / p;
          const wy = (ev.clientY - rect.top - top) / p;

          if (wy >= 0 && wy <= WORLD_H) {
            const wrappedWx = wrapWorldX(wx, WORLD_W);
            if (ev.pointerType !== 'touch') {
              const hovHex = worldPxToHex(wrappedWx, wy, activeLod);
              const hexKey = `${activeLod}:${hovHex.col},${hovHex.row}`;
              setHoveredHex((prev) =>
                prev && prev.col === hovHex.col && prev.row === hovHex.row && prev.lod === activeLod
                  ? prev
                  : { col: hovHex.col, row: hovHex.row, lod: activeLod }
              );
              setHoverCoord((prev) => {
                if (prev && prev.hexKey === hexKey) return prev;
                const { lon, lat } = worldPxToLonLat(wrappedWx, wy, WORLD_W, WORLD_H);
                const fineLon = round2(lon);
                const fineLat = round2(lat);
                const rawCell = lonLatToGrid(fineLon, fineLat, gridW, gridH);
                const gx = ((rawCell.gx % gridW) + gridW) % gridW;
                const gy = rawCell.gy;
                return { gx, gy, lon: fineLon, lat: fineLat, hexKey };
              });
              if (!isHqSelection) {
                const hovGroup = hexFacilityGroups.get(`${hovHex.col},${hovHex.row}`);
                if (hovGroup && hovGroup.facilities.length === 1) {
                  const nextId = hovGroup.facilities[0].id;
                  setHoveredFacilityId((prev) => (prev === nextId ? prev : nextId));
                } else if (activeLod >= HEX_MAX_LOD - 1) {
                  const hit = findHitFacility(ev.clientX, ev.clientY);
                  const nextId = hit?.id ?? null;
                  setHoveredFacilityId((prev) => (prev === nextId ? prev : nextId));
                } else {
                  setHoveredFacilityId((prev) => (prev === null ? prev : null));
                }
              } else {
                setHoveredFacilityId((prev) => (prev === null ? prev : null));
              }
            }
            const hovReg = resolveRegionAtWorld(wrappedWx, wy, false);
            setHoveredRegionId((prev) => (prev === hovReg ? prev : hovReg));
          } else {
            setHoverCoord(null);
            setHoveredHex(null);
            setHoveredRegionId((prev) => (prev === null ? prev : null));
            setHoveredFacilityId((prev) => (prev === null ? prev : null));
          }
        });
      }
      return;
    }

    const dxPx = e.clientX - dragRef.current.startX;
    const dyPx = e.clientY - dragRef.current.startY;
    const dragThreshold =
      e.pointerType === 'touch' ? TOUCH_DRAG_THRESHOLD_PX : DRAG_THRESHOLD_PX;
    if (!dragRef.current.moved && Math.hypot(dxPx, dyPx) > dragThreshold) {
      dragRef.current.moved = true;
      setIsDragging(true);
      setHoveredFacilityId(null);
      setHoveredHex(null);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if unavailable
      }
    }

    if (dragRef.current.moved) {
      const startPx = dragRef.current.startPxPerWorld;
      const nextCenterWx = wrapWorldX(dragRef.current.startCenterWx - dxPx / startPx, WORLD_W);
      const nextCenterWy = dragRef.current.startCenterWy - dyPx / startPx;
      const clampedNext = clampCamera(nextCenterWx, nextCenterWy, startPx);
      const visDy = (dragRef.current.startCenterWy - clampedNext.centerWy) * startPx;
      const { panBleedX: bx, panBleedY: by } = projRef.current;
      const cameraMoved =
        clampedNext.centerWx !== dragRef.current.startCenterWx ||
        clampedNext.centerWy !== dragRef.current.startCenterWy;

      // Seamless re-anchor before the drag can reveal the canvas edge (zero black borders, 60/120fps!)
      if (cameraMoved && (Math.abs(dxPx) >= bx * 0.9 || Math.abs(visDy) >= by * 0.9)) {
        if (gestureRafRef.current !== null) {
          cancelAnimationFrame(gestureRafRef.current);
          gestureRafRef.current = null;
        }
        dragRef.current.startX = e.clientX;
        dragRef.current.startY = e.clientY;
        dragRef.current.startCenterWx = clampedNext.centerWx;
        dragRef.current.startCenterWy = clampedNext.centerWy;
        pendingCameraRef.current = null;
        setCamera(clampedNext);
        return;
      }

      pendingCameraRef.current = clampedNext;
      pendingTransformRef.current = `translate3d(${dxPx}px, ${visDy}px, 0)`;
      if (gestureRafRef.current === null) {
        gestureRafRef.current = requestAnimationFrame(() => {
          gestureRafRef.current = null;
          if (gestureLayerRef.current && dragRef.current.moved) {
            gestureLayerRef.current.style.transform = pendingTransformRef.current;
          }
        });
      }
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
    if (pointersRef.current.size < 2) {
      pinchRef.current.active = false;
    }

    const wasMoved = dragRef.current.moved;
    const wasActive = dragRef.current.active;
    const wasPinching = wasPinchingRef.current;
    if (pointersRef.current.size === 0) {
      dragRef.current.active = false;
      dragRef.current.moved = false;
      wasPinchingRef.current = false;
      setIsDragging(false);

      if (gestureRafRef.current !== null) {
        cancelAnimationFrame(gestureRafRef.current);
        gestureRafRef.current = null;
      }
      if (pendingCameraRef.current) {
        const committed = pendingCameraRef.current;
        pendingCameraRef.current = null;
        setCamera((prev) => {
          if (
            prev.centerWx === committed.centerWx &&
            prev.centerWy === committed.centerWy &&
            prev.pxPerWorld === committed.pxPerWorld
          ) {
            if (gestureLayerRef.current) gestureLayerRef.current.style.transform = '';
            return prev;
          }
          return committed;
        });
      } else if (gestureLayerRef.current && gestureLayerRef.current.style.transform) {
        gestureLayerRef.current.style.transform = '';
      }
    }

    // Crisp hex-aware click selection if below drag threshold and NOT releasing a 2-finger pinch!
    if (wasActive && !wasMoved && !wasPinching && e.type === 'pointerup') {
      const { wx, wy } = clientToWorld(e.clientX, e.clientY);
      if (wy < 0 || wy > WORLD_H) return;
      setHeatmapOpen(false);

      const isTouch = e.pointerType === 'touch';
      const hitRadius = isTouch ? TOUCH_PIN_HIT_RADIUS_PX : PIN_HIT_RADIUS_PX;
      const wrappedWx = wrapWorldX(wx, WORLD_W);
      const activeLod = projRef.current.hexLod;
      const clicked = worldPxToHex(wrappedWx, wy, activeLod);
      const clickedGroup = hexFacilityGroups.get(`${clicked.col},${clicked.row}`);

      if (!isHqSelection && clickedGroup) {
        if (clickedGroup.facilities.length === 1) {
          const fac = clickedGroup.facilities[0];
          setSelectedFacility(fac.id);
          lastClickedRegionRef.current = fac.regionId;
          onSelectRegion(fac.regionId);
          return;
        }
        if (clickedGroup.facilities.length >= 2) {
          // Cluster click: smoothly zoom in centered on the cluster hex to split it!
          setCamera((prev) =>
            clampCamera(clickedGroup.wx, clickedGroup.wy, prev.pxPerWorld * 2.2)
          );
          return;
        }
      }

      // Generous screen-space hit-test (24px radius on touch, 14px on mouse) so tall sprites & mobile taps hit reliably
      if (!isHqSelection && (activeLod >= HEX_MAX_LOD - 1 || (isTouch && isSelectMode))) {
        const hit = findHitFacility(e.clientX, e.clientY, hitRadius);
        if (hit) {
          setSelectedFacility(hit.id);
          lastClickedRegionRef.current = hit.regionId;
          onSelectRegion(hit.regionId);
          return;
        }
      }

      if (effectiveSelectedFacilityId) {
        setSelectedFacility(null);
      }

      let targetLon: number;
      let targetLat: number;
      let targetGx: number;
      let targetGy: number;

      if (activeLod < HEX_MAX_LOD && (isHqSelection || isSelectMode)) {
        // Coarse HQ/select mode: never snap a coastal land-containing hexagon to an ocean center!
        const click6 = worldPxToHex(wrappedWx, wy, HEX_MAX_LOD);
        if (isHexLandMaskHydrated() && isHexLand(click6.col, click6.row, HEX_MAX_LOD)) {
          const snapped = hexToLonLat(click6.col, click6.row, HEX_MAX_LOD);
          targetLon = snapped.lon;
          targetLat = snapped.lat;
          const rawCell = lonLatToGrid(targetLon, targetLat, gridW, gridH);
          targetGx = ((rawCell.gx % gridW) + gridW) % gridW;
          targetGy = rawCell.gy;
        } else if (isHexLandMaskHydrated() && isHexLand(clicked.col, clicked.row, activeLod)) {
          const bestChild = findBestFreeHexInCoarseHex(
            state,
            clicked.col,
            clicked.row,
            activeLod,
            'retail'
          );
          if (bestChild) {
            targetLon = bestChild.lon;
            targetLat = bestChild.lat;
            targetGx = bestChild.gx;
            targetGy = bestChild.gy;
          } else {
            const snapped = hexToLonLat(clicked.col, clicked.row, activeLod);
            targetLon = snapped.lon;
            targetLat = snapped.lat;
            const rawCell = lonLatToGrid(targetLon, targetLat, gridW, gridH);
            targetGx = ((rawCell.gx % gridW) + gridW) % gridW;
            targetGy = rawCell.gy;
          }
        } else {
          const snapped = hexToLonLat(clicked.col, clicked.row, activeLod);
          targetLon = snapped.lon;
          targetLat = snapped.lat;
          const rawCell = lonLatToGrid(targetLon, targetLat, gridW, gridH);
          targetGx = ((rawCell.gx % gridW) + gridW) % gridW;
          targetGy = rawCell.gy;
        }
      } else if (!isHqSelection && !isSelectMode && activeLod < HEX_MAX_LOD) {
        // Coarse build mode: automatically pick the best free child LOD-6 hex inside clicked hex
        const bestChild = findBestFreeHexInCoarseHex(
          state,
          clicked.col,
          clicked.row,
          activeLod,
          activeRole
        );
        if (bestChild) {
          targetLon = bestChild.lon;
          targetLat = bestChild.lat;
          targetGx = bestChild.gx;
          targetGy = bestChild.gy;
        } else {
          const snapped = hexToLonLat(clicked.col, clicked.row, activeLod);
          targetLon = snapped.lon;
          targetLat = snapped.lat;
          const rawCell = lonLatToGrid(targetLon, targetLat, gridW, gridH);
          targetGx = ((rawCell.gx % gridW) + gridW) % gridW;
          targetGy = rawCell.gy;
        }
      } else {
        const snapped = hexToLonLat(clicked.col, clicked.row, activeLod);
        targetLon = snapped.lon;
        targetLat = snapped.lat;
        const rawCell = lonLatToGrid(targetLon, targetLat, gridW, gridH);
        targetGx = ((rawCell.gx % gridW) + gridW) % gridW;
        targetGy = rawCell.gy;
      }

      setSelectedCell({ gx: targetGx, gy: targetGy, lon: targetLon, lat: targetLat });
      const targetWorld = lonLatToWorldPx(targetLon, targetLat, WORLD_W, WORLD_H);
      const resolvedRegion = resolveRegionAtWorld(targetWorld.wx, targetWorld.wy, !isHqSelection);
      lastClickedRegionRef.current = resolvedRegion;
      onSelectRegion(resolvedRegion);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const { wx, wy } = clientToWorld(e.clientX, e.clientY);
    if (wy < 0 || wy > WORLD_H) return;
    zoomAtWorldPoint(1.8, wx, wy);
  };

  // Interactive Minimap jump / drag
  const jumpMinimapFromEvent = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const svg = minimapRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const nx = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      const ny = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
      centerCameraOnWorld(nx * WORLD_W, ny * WORLD_H);
    },
    [centerCameraOnWorld]
  );

  // Sample rich geographic stats from 720x360 texture when ready, falling back to sim grid
  const samplePointMetrics = useCallback(
    (gx: number, gy: number, exactLonLat?: { lon: number; lat: number }) => {
      const { lon, lat } = exactLonLat ?? gridToLonLat(gx, gy, gridW, gridH);
      const idx = getCellIndex(gx, gy);
      let terrain = grid.terrain[idx] as TerrainType;
      let tempC = getCellSeasonalTempC(idx, state.day);
      let popPct = Math.round(grid.population[idx] * 100);
      let rentMult = grid.wealthPrice[idx];
      let controlPct = Math.round(grid.authorityControl[idx]);
      let compPct = Math.round(grid.baseCompetition[idx]);

      if (mapBundle) {
        const { idx: tIdx } = getTexIndexFromLonLat(lon, lat);
        const a = mapBundle.assets;
        const maskT = a.terrain720[tIdx];
        if (maskT <= 5) terrain = maskT as TerrainType;
        tempC = getTexSeasonalTempC(tIdx, state.day);
        popPct = Math.round((a.population720[tIdx] / 255) * 100);
        rentMult = 0.35 + (a.wealth720[tIdx] / 255) * 1.45;
        controlPct = Math.round((a.authority720[tIdx] / 255) * 100);
        compPct = Math.round((a.competition720[tIdx] / 255) * 100);
      }

      if (isHexLandMaskHydrated()) {
        const h6 = lonLatToHex(lon, lat, HEX_MAX_LOD);
        const hexLand = isHexLand(h6.col, h6.row, HEX_MAX_LOD);
        if (hexLand && terrain === 0) terrain = 1;
        else if (!hexLand && terrain !== 0) terrain = 0;
      }

      const terrainInfo = getCellTerrainInfo(terrain);
      return {
        lon,
        lat,
        terrain,
        terrainLabel: terrainInfo.label,
        tempC,
        popPct,
        rentMult,
        controlPct,
        compPct,
      };
    },
    [mapBundle, grid, gridW, gridH, state.day]
  );

  // Hover tooltip derived details
  const hoverDetails = useMemo(() => {
    if (!hoverCoord || isDragging) return null;
    const { wx, wy } = lonLatToWorldPx(hoverCoord.lon, hoverCoord.lat, WORLD_W, WORLD_H);
    const exactLL = { lon: hoverCoord.lon, lat: hoverCoord.lat };
    const metrics = samplePointMetrics(hoverCoord.gx, hoverCoord.gy, exactLL);
    const regId = resolveRegionAtWorld(wx, wy, false);
    const regName = regId ? REGION_MAP[regId]?.name ?? regId : 'Offener Ozean';
    const check = canBuildOnCell(
      hoverCoord.gx,
      hoverCoord.gy,
      activeRole,
      state.unlockedNodes,
      exactLL
    );
    const terrainValid = isSelectMode
      ? true
      : activeRole === 'satellite'
      ? true
      : activeRole === 'carrier'
      ? metrics.terrain === 0 || metrics.terrain === 1
      : check.valid && metrics.terrain !== 0;
    return {
      ...hoverCoord,
      wx,
      wy,
      ...metrics,
      regId,
      regName,
      valid: terrainValid,
    };
  }, [
    hoverCoord,
    isDragging,
    samplePointMetrics,
    resolveRegionAtWorld,
    activeRole,
    state.unlockedNodes,
    isSelectMode,
  ]);

  // Selected cell & region details
  const selectedRegion: RegionData | null = selectedRegionId
    ? REGION_MAP[selectedRegionId] ?? null
    : null;
  const selectedRegionState: RegionState | undefined = selectedRegionId
    ? state.regions[selectedRegionId]
    : undefined;

  const activeCell: GridCoord | null = useMemo(() => {
    if (selectedCell) return selectedCell;
    if (selectedRegion) {
      const ll = REGION_LON_LAT[selectedRegion.id];
      if (ll) {
        const g = lonLatToGrid(ll.lon, ll.lat, gridW, gridH);
        return { gx: g.gx, gy: g.gy, lon: round2(ll.lon), lat: round2(ll.lat) };
      }
    }
    return null;
  }, [selectedCell, selectedRegion, gridW, gridH]);

  const activeCellInfo = useMemo(() => {
    if (!activeCell) return null;
    const exactLL = { lon: activeCell.lon, lat: activeCell.lat };
    const metrics = samplePointMetrics(activeCell.gx, activeCell.gy, exactLL);
    const hqCheck = canBuildOnCell(
      activeCell.gx,
      activeCell.gy,
      'retail',
      state.unlockedNodes,
      exactLL
    );
    const hqValid = hqCheck.valid && metrics.terrain !== 0;
    return {
      gx: activeCell.gx,
      gy: activeCell.gy,
      ...metrics,
      hqValid,
      hqReason: !hqValid ? 'Auf offenem Wasser kann kein Hauptsitz gegründet werden.' : hqCheck.reason,
    };
  }, [activeCell, samplePointMetrics, state.unlockedNodes]);

  // Live cell-level build preview from expansion engine (fine lon/lat!)
  const buildPreview: BuildPreview | null = useMemo(() => {
    if (isHqSelection || isSelectMode || !activeCell || !activeTierKey || unlockedTiers.length === 0) {
      return null;
    }
    try {
      return computeBuildPreviewAtCell(state, activeCell.gx, activeCell.gy, activeTierKey, {
        lon: activeCell.lon,
        lat: activeCell.lat,
      });
    } catch {
      return null;
    }
  }, [isHqSelection, isSelectMode, activeCell, state, activeTierKey, unlockedTiers.length]);

  const activeRegionFacilities = useMemo(() => {
    if (!selectedRegionId) return [];
    return placedFacilities.filter((f) => f.regionId === selectedRegionId);
  }, [placedFacilities, selectedRegionId]);

  const routeTopologySig = useMemo(() => {
    const regPresence = new Map<string, number>();
    for (let i = 0; i < precomputedFacilities.length; i++) {
      const f = precomputedFacilities[i].fac;
      if (f.role === 'satellite') continue;
      const cur = regPresence.get(f.regionId) ?? 0;
      if (cur < 4) regPresence.set(f.regionId, cur + 1);
    }
    const parts: string[] = [];
    for (let i = 0; i < REGIONS.length; i++) {
      const rId = REGIONS[i].id;
      const rs = state.regions[rId];
      if (rs && rs.connectedFromId && rs.activeRouteType) {
        const fromCnt = regPresence.get(rs.connectedFromId) ?? 0;
        const toCnt = regPresence.get(rId) ?? 0;
        parts.push(`${rId}:${rs.connectedFromId}:${rs.activeRouteType}:${rs.isBlocked ? 1 : 0}:${fromCnt},${toCnt}`);
      }
    }
    return parts.join('|');
  }, [state.regions, precomputedFacilities]);
  const routeInputsRef = useRef({ regions: state.regions, precomputedFacilities });
  routeInputsRef.current = { regions: state.regions, precomputedFacilities };

  // Real Great-Circle Trade Routes anchored to transport_hubs.json (ports/airports) & exact facility coordinates (O(R) with pre-grouped regions!)
  const regionRoutes = useMemo(() => {
    const { regions: curRegions, precomputedFacilities: curFacs } = routeInputsRef.current;
    const facsByRegion = new Map<string, Array<{ lon: number; lat: number }>>();
    for (let i = 0; i < curFacs.length; i++) {
      const pf = curFacs[i];
      if (pf.fac.role === 'satellite') continue;
      const arr = facsByRegion.get(pf.fac.regionId);
      const pt = { lon: pf.lon, lat: pf.lat };
      if (arr) arr.push(pt);
      else facsByRegion.set(pf.fac.regionId, [pt]);
    }

    const pickClosestCandidates = (
      pts: Array<{ lon: number; lat: number }>,
      target: { lon: number; lat: number },
      limit = 8
    ): Array<{ lon: number; lat: number }> => {
      if (pts.length <= limit) return pts;
      return pts
        .map((p) => {
          let dLon = p.lon - target.lon;
          if (dLon > 180) dLon -= 360;
          else if (dLon < -180) dLon += 360;
          const dLat = p.lat - target.lat;
          return { p, d2: dLon * dLon + dLat * dLat };
        })
        .sort((a, b) => a.d2 - b.d2)
        .slice(0, limit)
        .map((x) => x.p);
    };

    const out: Array<{ id: string; paths: string[]; routeType: RouteType; isBlocked: boolean }> = [];
    for (const r of REGIONS) {
      const rs = curRegions[r.id];
      if (!rs || !rs.connectedFromId || !rs.activeRouteType) continue;
      const fromId = rs.connectedFromId;
      const toId = r.id;
      if (fromId === toId) continue;

      let fromLonLat = REGION_LON_LAT[fromId];
      let toLonLat = REGION_LON_LAT[toId];
      if (!fromLonLat || !toLonLat) continue;

      if (mapBundle && rs.activeRouteType === 'sea') {
        const pair = findClosestPair(
          mapBundle.portsByRegion.get(fromId) ?? [],
          mapBundle.portsByRegion.get(toId) ?? []
        );
        if (pair) {
          fromLonLat = { lon: pair[0].lon, lat: pair[0].lat };
          toLonLat = { lon: pair[1].lon, lat: pair[1].lat };
        }
      } else if (
        mapBundle &&
        (rs.activeRouteType === 'air' || rs.activeRouteType === 'rocket')
      ) {
        const pair = findClosestPair(
          mapBundle.airportsByRegion.get(fromId) ?? [],
          mapBundle.airportsByRegion.get(toId) ?? []
        );
        if (pair) {
          fromLonLat = { lon: pair[0].lon, lat: pair[0].lat };
          toLonLat = { lon: pair[1].lon, lat: pair[1].lat };
        }
      } else {
        // land / ant / military: anchor to nearest placed facilities at exact lon/lat (narrowed to <= 8 candidates per side)
        const rawFrom = facsByRegion.get(fromId);
        const rawTo = facsByRegion.get(toId);
        if (rawFrom && rawFrom.length > 0 && rawTo && rawTo.length > 0) {
          const fromCands = pickClosestCandidates(rawFrom, toLonLat, 8);
          const toCands = pickClosestCandidates(rawTo, fromLonLat, 8);
          const pair = findClosestPair(fromCands, toCands);
          if (pair) {
            fromLonLat = pair[0];
            toLonLat = pair[1];
          }
        }
      }

      const segs = greatCircleSegments(fromLonLat.lon, fromLonLat.lat, toLonLat.lon, toLonLat.lat, 24);
      out.push({
        id: `${fromId}->${toId}`,
        paths: segmentsToSvgPath(segs),
        routeType: rs.activeRouteType,
        isBlocked: rs.isBlocked,
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeTopologySig, mapBundle]);

  // Viewport-culled & STRICTLY capped SVG catchment footprints (decoupled from hover so mousemove never scans all N facilities!)
  const baseCatchmentEntries = useMemo(() => {
    const visMinWy = (-panBleedY - worldTopPx) / pxPerWorld;
    const visMaxWy = (viewportSize.h + panBleedY - worldTopPx) / pxPerWorld;
    const maxAlertPriority = isCompactDevice ? 8 : 16;
    const maxTotalFootprints = isCompactDevice ? 14 : 28;

    type CatchmentEntry = {
      fac: PlacedFacility;
      col6: number;
      row6: number;
      lon: number;
      lat: number;
      wx: number;
      wy: number;
      km: number;
      padWorld: number;
      isHub: boolean;
      highOverlap: boolean;
      sightingScore: number;
      isFocused: boolean;
    };

    const satellites: CatchmentEntry[] = [];
    const focused: CatchmentEntry[] = [];
    const alertPriority: Array<{ entry: CatchmentEntry; distSq: number }> = [];
    const backgroundRetail: Array<{ entry: CatchmentEntry; distSq: number }> = [];

    for (let i = 0; i < precomputedFacilities.length; i++) {
      const pf = precomputedFacilities[i];
      if (pf.wy + pf.padWorld < visMinWy || pf.wy - pf.padWorld > visMaxWy) continue;

      let inAnyCopy = false;
      for (let c = 0; c < paddedCopies.length; c++) {
        const kOffsetPx = paddedCopies[c] * copyWidthPx;
        const copyMinWx = (-panBleedX - worldLeftPx - kOffsetPx) / pxPerWorld;
        const copyMaxWx = (viewportSize.w + panBleedX - worldLeftPx - kOffsetPx) / pxPerWorld;
        if (pf.wx + pf.padWorld >= copyMinWx && pf.wx - pf.padWorld <= copyMaxWx) {
          inAnyCopy = true;
          break;
        }
      }
      if (!inAnyCopy) continue;

      const isSelected = effectiveSelectedFacilityId === pf.fac.id;
      const entry: CatchmentEntry = {
        fac: pf.fac,
        col6: pf.col6,
        row6: pf.row6,
        lon: pf.lon,
        lat: pf.lat,
        wx: pf.wx,
        wy: pf.wy,
        km: pf.km,
        padWorld: pf.padWorld,
        isHub: pf.isHub,
        highOverlap: pf.highOverlap,
        sightingScore: pf.sightingScore,
        isFocused: isSelected,
      };

      if (pf.fac.role === 'satellite') {
        if (satellites.length < 18) satellites.push(entry);
        continue;
      }

      if (pf.isHub && !isSelected) continue;
      if (!pf.isHub && lod !== 'detail' && !isSelected) continue;

      if (isSelected) {
        focused.push(entry);
      } else {
        const dx = computeWrappedRouteTargetX(camera.centerWx, pf.wx, WORLD_W) - camera.centerWx;
        const dy = pf.wy - effectiveCenterWy;
        const distSq = dx * dx + dy * dy;
        if (pf.highOverlap || pf.sightingScore > 0) {
          alertPriority.push({ entry, distSq });
        } else {
          backgroundRetail.push({ entry, distSq });
        }
      }
    }

    if (alertPriority.length > maxAlertPriority) {
      alertPriority.sort((a, b) => a.distSq - b.distSq);
      alertPriority.length = maxAlertPriority;
    }

    const remainingSlots = Math.max(0, maxTotalFootprints - focused.length - alertPriority.length);
    if (backgroundRetail.length > remainingSlots) {
      backgroundRetail.sort((a, b) => a.distSq - b.distSq);
      backgroundRetail.length = remainingSlots;
    }

    const footprints: CatchmentEntry[] = [
      ...focused,
      ...alertPriority.map((a) => a.entry),
      ...backgroundRetail.map((b) => b.entry),
    ];

    return { satellites, footprints };
  }, [
    precomputedFacilities,
    panBleedX,
    panBleedY,
    worldLeftPx,
    worldTopPx,
    viewportSize.w,
    viewportSize.h,
    pxPerWorld,
    paddedCopies,
    copyWidthPx,
    effectiveSelectedFacilityId,
    lod,
    isCompactDevice,
    camera.centerWx,
    effectiveCenterWy,
  ]);

  // O(1) hover footprint injection without re-scanning all N facilities on mousemove!
  const visibleCatchmentEntries = useMemo(() => {
    if (!hoveredFacilityId) return baseCatchmentEntries;
    const pf = precomputedFacilityById.get(hoveredFacilityId);
    if (!pf || pf.fac.role === 'satellite') return baseCatchmentEntries;
    let foundIdx = -1;
    for (let i = 0; i < baseCatchmentEntries.footprints.length; i++) {
      if (baseCatchmentEntries.footprints[i].fac.id === hoveredFacilityId) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx >= 0) {
      const existing = baseCatchmentEntries.footprints[foundIdx];
      if (existing.isFocused) return baseCatchmentEntries;
      const next = baseCatchmentEntries.footprints.slice();
      next[foundIdx] = { ...existing, isFocused: true };
      return { satellites: baseCatchmentEntries.satellites, footprints: next };
    }
    return {
      satellites: baseCatchmentEntries.satellites,
      footprints: [
        {
          fac: pf.fac,
          col6: pf.col6,
          row6: pf.row6,
          lon: pf.lon,
          lat: pf.lat,
          wx: pf.wx,
          wy: pf.wy,
          km: pf.km,
          padWorld: pf.padWorld,
          isHub: pf.isHub,
          highOverlap: pf.highOverlap,
          sightingScore: pf.sightingScore,
          isFocused: true,
        },
        ...baseCatchmentEntries.footprints,
      ],
    };
  }, [baseCatchmentEntries, hoveredFacilityId, precomputedFacilityById]);

  const alertPulseCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < visibleCatchmentEntries.footprints.length; i++) {
      if (visibleCatchmentEntries.footprints[i].sightingScore > 0) count += 1;
    }
    return count;
  }, [visibleCatchmentEntries.footprints]);

  // Deduplicated desktop minimap markers (stable across daily profit ticks!)
  const minimapMarkers = useMemo(() => {
    if (isMobileViewport || precomputedFacilities.length === 0) return [];
    const buckets = new Map<number, { wx: number; wy: number; color: string; priority: number }>();
    for (let i = 0; i < precomputedFacilities.length; i++) {
      const pf = precomputedFacilities[i];
      const f = pf.fac;
      const pt = lonLatToWorldPx(pf.lon, pf.lat, MINIMAP_W, MINIMAP_H);
      const qx = Math.floor(pt.wx / 2);
      const qy = Math.floor(pt.wy / 2);
      const key = qy * 128 + qx;
      const prio = pf.isHub ? 3 : f.role !== 'retail' ? 2 : 1;
      const prev = buckets.get(key);
      if (!prev || prio > prev.priority) {
        const roleMeta = ROLE_META[f.role] ?? ROLE_META.retail;
        buckets.set(key, { wx: pt.wx, wy: pt.wy, color: roleMeta.color, priority: prio });
      }
    }
    return Array.from(buckets.values());
  }, [isMobileViewport, precomputedFacilities]);

  // Prioritize selected, HQ, and active regions once per meaningful change (never re-sort 239 regions on mouse hover!)
  const orderedRegions = useMemo(() => {
    return REGIONS.slice().sort((a, b) => {
      const score = (rId: string) =>
        (rId === selectedRegionId ? 100 : 0) +
        (rId === state.hqRegionId ? 80 : 0) +
        ((state.regions[rId]?.marketShare ?? 0) > 0 ? 40 : 0);
      return score(b.id) - score(a.id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRegionId, state.hqRegionId, regionShareSig]);

  // Memoized collision-culled macro region labels (avoids cluster badges & never overlaps!)
  const visibleMacroLabels = useMemo(() => {
    if (!mapBundle || lod !== 'macro') return [];
    const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const clusterBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    for (const k of visibleCopies) {
      const kOffsetPx = k * WORLD_W * pxPerWorld;
      for (const group of hexFacilityGroups.values()) {
        if (group.facilities.length < 2) continue;
        const bx = worldLeftPx + kOffsetPx + group.wx * pxPerWorld;
        const by = worldTopPx + group.wy * pxPerWorld;
        if (bx < -40 || bx > viewportSize.w + 40 || by < -30 || by > viewportSize.h + 30) continue;
        clusterBoxes.push({ x1: bx - 12, y1: by - 9, x2: bx + 12, y2: by + 9 });
      }
    }
    const hitsAny = (
      boxes: Array<{ x1: number; y1: number; x2: number; y2: number }>,
      x1: number,
      y1: number,
      x2: number,
      y2: number
    ) => {
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        if (x1 < b.x2 && x2 > b.x1 && y1 < b.y2 && y2 > b.y1) return b;
      }
      return null;
    };
    const out: Array<{
      key: string;
      regionId: string;
      sx: number;
      topY: number;
      shortName: string;
      isHq: boolean;
      isBlocked: boolean;
      isSel: boolean;
      share: number;
    }> = [];
    for (const k of visibleCopies) {
      const kOffsetPx = k * WORLD_W * pxPerWorld;
      for (const region of orderedRegions) {
        const rs = state.regions[region.id];
        const share = rs?.marketShare ?? 0;
        const isHq = state.hqRegionId === region.id;
        const isBlocked = Boolean(rs?.isBlocked);
        const isSel = selectedRegionId === region.id;
        const anchor = getRegionWorldAnchor(region.id);
        const sx = worldLeftPx + kOffsetPx + anchor.wx * pxPerWorld;
        const sy = worldTopPx + anchor.wy * pxPerWorld;
        if (sx < -60 || sx > viewportSize.w + 60 || sy < -30 || sy > viewportSize.h + 30) {
          continue;
        }
        const showShare = share > 0;
        const shortName = getRegionShortLabel(region.id, region.name);
        const labelW = Math.max(36, shortName.length * 5.8 + 8);
        const labelH = showShare ? 22 : 12;
        let topY = sy - (showShare ? 11 : 2);
        let x1 = sx - labelW / 2 - 2;
        let x2 = sx + labelW / 2 + 2;
        let y1 = topY - labelH / 2 - 1;
        let y2 = topY + labelH / 2 + 1;

        // If a label lands on a ×N cluster pill, nudge it cleanly above the pill
        const hitCluster = hitsAny(clusterBoxes, x1, y1, x2, y2);
        if (hitCluster) {
          topY = hitCluster.y1 - labelH / 2 - 2;
          y1 = topY - labelH / 2 - 1;
          y2 = topY + labelH / 2 + 1;
        }

        const isPriority = isSel || isHq;
        if (
          !isPriority &&
          (hitsAny(placedBoxes, x1, y1, x2, y2) !== null ||
            hitsAny(clusterBoxes, x1, y1, x2, y2) !== null)
        ) {
          continue;
        }
        placedBoxes.push({ x1, y1, x2, y2 });
        out.push({
          key: `mlbl-${k}-${region.id}`,
          regionId: region.id,
          sx,
          topY,
          shortName,
          isHq,
          isBlocked,
          isSel,
          share,
        });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mapBundle,
    lod,
    visibleCopies,
    orderedRegions,
    hexFacilityGroups,
    pxPerWorld,
    worldLeftPx,
    worldTopPx,
    viewportSize.w,
    viewportSize.h,
    selectedRegionId,
    state.hqRegionId,
    regionShareSig,
  ]);

  // Zoom-dependent Cities LOD with screen-space bounding-box collision culling
  const visibleCities = useMemo(() => {
    if (!mapBundle || zoomFactor < MAP_ZOOM_CONFIG.cityTier1) return [];
    const maxTier = zoomFactor >= MAP_ZOOM_CONFIG.cityTier2 ? 2 : 1;
    const boxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const placed: Array<{ name: string; sx: number; sy: number; tier: 1 | 2 }> = [];

    for (const k of visibleCopies) {
      const kOffsetPx = k * WORLD_W * pxPerWorld;
      for (const city of mapBundle.cities) {
        if (city.tier > maxTier) continue;
        const sx = worldLeftPx + kOffsetPx + city.wx * pxPerWorld;
        const sy = worldTopPx + city.wy * pxPerWorld;
        // Viewport frustum cull
        if (sx < -60 || sx > viewportSize.w + 60 || sy < -24 || sy > viewportSize.h + 24) continue;

        const labelW = Math.max(28, city.name.length * (city.tier === 1 ? 6.2 : 5.5) + 12);
        const labelH = city.tier === 1 ? 16 : 14;
        const x1 = sx - labelW / 2 - 4;
        const x2 = sx + labelW / 2 + 4;
        const y1 = sy - labelH - 4;
        const y2 = sy + 6;

        let collides = false;
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i];
          if (x1 < b.x2 && x2 > b.x1 && y1 < b.y2 && y2 > b.y1) {
            collides = true;
            break;
          }
        }
        if (collides) continue;

        boxes.push({ x1, y1, x2, y2 });
        placed.push({ name: `${city.name}`, sx, sy, tier: city.tier });
      }
    }
    return placed;
  }, [mapBundle, zoomFactor, worldLeftPx, worldTopPx, pxPerWorld, viewportSize.w, viewportSize.h, visibleCopies]);

  // Active heatmap metadata (null when on clean default map)
  const activeHeatmapMeta =
    activeHeatmap === 'clean'
      ? null
      : HEATMAP_META.find((h) => h.id === activeHeatmap) ?? null;
  const activeLayerLabel =
    activeHeatmap === 'clean'
      ? 'Ebenen'
      : BASE_LAYER_ITEMS.find((b) => b.id === activeHeatmap)?.label ??
        DOMAIN_LAYER_ITEMS.find((d) => d.id === activeHeatmap)?.label ??
        activeHeatmapMeta?.short ??
        'Ebenen';

  // Minimap live viewport rect (wrapped seamlessly)
  const minimapViewport = useMemo(() => {
    const rawVx = ((-worldLeftPx / pxPerWorld) / WORLD_W) * MINIMAP_W;
    const vx = wrapWorldX(rawVx, MINIMAP_W);
    const vy = ((-worldTopPx / pxPerWorld) / WORLD_H) * MINIMAP_H;
    const vw = ((viewportSize.w / pxPerWorld) / WORLD_W) * MINIMAP_W;
    const vh = ((viewportSize.h / pxPerWorld) / WORLD_H) * MINIMAP_H;
    return {
      x: vx,
      y: clamp(vy, 0, MINIMAP_H),
      w: clamp(vw, 4, MINIMAP_W),
      h: clamp(vh, 3, MINIMAP_H),
    };
  }, [worldLeftPx, worldTopPx, pxPerWorld, viewportSize.w, viewportSize.h]);

  const catchmentKm = activeTier
    ? getFacilityCatchmentKm(activeTier.key, activeRole)
    : 0;

  const canBuildAtSelected = Boolean(
    !isHqSelection &&
      !isSelectMode &&
      activeTierKey &&
      selectedRegionId &&
      activeCell &&
      buildPreview &&
      buildPreview.terrainValid &&
      buildPreview.canAfford
  );

  const canConfirmHqHere = Boolean(
    isHqSelection &&
      selectedRegionId &&
      activeCell &&
      activeCellInfo?.hqValid &&
      onConfirmHq
  );

  // Initial tooltip screen position (live pixel updates applied directly to tooltipRef.style.transform on pointermove!)
  const tooltipPos = useMemo(() => {
    if (!hoverDetails || !tooltipClientRef.current) return null;
    const rect = viewportRectRef.current;
    const x = tooltipClientRef.current.x - rect.left + 14;
    const y = tooltipClientRef.current.y - rect.top + 14;
    const clampedX = x + 206 > rect.width ? Math.max(8, x - 218) : x;
    const clampedY = y + 96 > rect.height ? Math.max(8, y - 108) : y;
    return { left: clampedX, top: clampedY };
  }, [hoverDetails]);

  const panelOpen = Boolean(selectedFacility || activeCell || selectedRegion);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#060a12] text-slate-100 select-none">
      {/* Main Interactive Map Viewport (ALWAYS 100% width; floating inspector overlays it!) */}
      <div
        ref={viewportRef}
        data-tour="world-map"
        aria-hidden={!isActive}
        className={`canvas-zoom-surface relative isolate z-0 h-full w-full overflow-hidden bg-[#060d1a] ${
          !isActive
            ? 'pointer-events-none'
            : isDragging
            ? 'cursor-grabbing'
            : hoveredFacilityId && !isHqSelection
            ? 'cursor-pointer'
            : isSelectMode
            ? 'cursor-grab'
            : 'cursor-crosshair'
        }`}
        onPointerEnter={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          viewportRectRef.current = {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          };
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onDoubleClick={handleDoubleClick}
        onContextMenu={(e) => {
          if (!isHqSelection && state.selectedFacilityTierKey !== null) {
            e.preventDefault();
            onSelectTier(null);
          }
        }}
        onPointerLeave={() => {
          if (hoverRafRef.current !== null) {
            cancelAnimationFrame(hoverRafRef.current);
            hoverRafRef.current = null;
          }
          pendingHoverEventRef.current = null;
          tooltipClientRef.current = null;
          if (!isDragging) {
            setHoverCoord(null);
            setHoveredHex(null);
            setHoveredRegionId(null);
            setHoveredFacilityId(null);
          }
        }}
      >
        {/* GPU-composited gesture layer: translates/scales smoothly during drag, wheel & pinch with zero React re-renders */}
        <div
          ref={gestureLayerRef}
          className="pointer-events-none absolute inset-0"
          style={{ willChange: 'transform', transformOrigin: '0 0' }}
        >
        {/* Static Cached Hex Terrain Layer (overscanned by panBleedX/Y for zero black borders during pan) */}
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute block"
          style={{
            left: `${-panBleedX}px`,
            top: `${-panBleedY}px`,
            width: `${viewportSize.w + panBleedX * 2}px`,
            height: `${viewportSize.h + panBleedY * 2}px`,
          }}
        />

        {/* Dynamic Facility & Cluster Overlay Canvas (decoupled from static terrain & hover, overscanned identically) */}
        <canvas
          ref={overlayCanvasRef}
          className="pointer-events-none absolute block"
          style={{
            left: `${-panBleedX}px`,
            top: `${-panBleedY}px`,
            width: `${viewportSize.w + panBleedX * 2}px`,
            height: `${viewportSize.h + panBleedY * 2}px`,
          }}
        />

        {/* Ultra-Light Dedicated Hover & Selection Hex Canvas (<0.2ms per hover) */}
        <canvas
          ref={hoverCanvasRef}
          className="pointer-events-none absolute block"
          style={{
            left: `${-panBleedX}px`,
            top: `${-panBleedY}px`,
            width: `${viewportSize.w + panBleedX * 2}px`,
            height: `${viewportSize.h + panBleedY * 2}px`,
          }}
        />

        {/* Crisp SVG Interactive Overlay (Routes, Cones, Catchments, Facility Pins, Reticle) — strict 1:1 isotropic aspect */}
        <svg
          width={viewportSize.w + panBleedX * 2}
          height={viewportSize.h + panBleedY * 2}
          viewBox={paddedViewBoxStr}
          preserveAspectRatio="xMidYMid meet"
          className="pointer-events-none absolute block"
          style={{
            left: `${-panBleedX}px`,
            top: `${-panBleedY}px`,
            width: `${viewportSize.w + panBleedX * 2}px`,
            height: `${viewportSize.h + panBleedY * 2}px`,
          }}
        >
          <defs>
            <radialGradient id="wm4-sat-cone" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.32" />
              <stop offset="70%" stopColor="#06b6d4" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#06b6d4" stopOpacity="0" />
            </radialGradient>
          </defs>

          {paddedCopies.map((k) => {
            const kOffsetPx = k * copyWidthPx;
            const copyMinWx = (-panBleedX - worldLeftPx - kOffsetPx) / pxPerWorld;
            const copyMaxWx = (viewportSize.w + panBleedX - worldLeftPx - kOffsetPx) / pxPerWorld;
            return (
            <g key={`copy-${k}`} transform={`translate(${k * WORLD_W}, 0)`}>
              {/* Subtle Equator Label */}
              <text
                x={10}
                y={WORLD_H / 2 - 4}
                fill={activeHeatmap === 'orbital' ? '#67e8f9' : '#fbbf24'}
                fillOpacity={activeHeatmap === 'orbital' ? 0.72 : 0.42}
                fontSize={clamp(6.8 / Math.pow(zoomFactor, 0.35), 2.5, 6.8)}
                letterSpacing="0.14em"
                fontWeight={600}
                className="uppercase"
              >
                Äquator
              </text>

              {/* Fixed LOD-6 Hex Satellite Coverage Zones (frustum-culled per copy) */}
              {visibleCatchmentEntries.satellites.map(({ fac: sat, col6, row6, lat, wx, km, padWorld }) => {
                if (wx + padWorld < copyMinWx || wx - padWorld > copyMaxWx) return null;
                const rHex6 = kmToLod6HexRadius(km, lat);
                const { fillD, strokeD } = buildHexCatchmentSvgPath(
                  col6,
                  row6,
                  rHex6,
                  HEX_MAX_LOD,
                  HEX_LOD_CONFIGS[HEX_MAX_LOD].hexR,
                  false
                );
                if (!fillD) return null;
                return (
                  <g key={`cone-${sat.id}`}>
                    <path d={fillD} fill="#22d3ee" fillOpacity={0.14} />
                    <path
                      d={strokeD}
                      fill="none"
                      stroke="#22d3ee"
                      strokeOpacity={lod === 'detail' ? 0.72 : 0.42}
                      strokeWidth={1.0}
                      strokeDasharray="4 3"
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                );
              })}

              {/* Fixed LOD-6 Hex Catchment Footprint Zones & Hub Logistics Zones (strictly frustum-culled & capped!) */}
              {visibleCatchmentEntries.footprints.map(({ fac, col6, row6, lat, wx, km, padWorld, isHub, highOverlap, sightingScore, isFocused }) => {
                if (wx + padWorld < copyMinWx || wx - padWorld > copyMaxWx) return null;
                const rHex6 = kmToLod6HexRadius(km, lat);
                const roleMeta = ROLE_META[fac.role] ?? ROLE_META.retail;
                const { fillD, strokeD } = buildHexCatchmentSvgPath(
                  col6,
                  row6,
                  rHex6,
                  HEX_MAX_LOD,
                  HEX_LOD_CONFIGS[HEX_MAX_LOD].hexR,
                  !isHub
                );
                if (!fillD) return null;

                if (isHub) {
                  return (
                    <g key={`hub-reach-${fac.id}`}>
                      <path d={fillD} fill={roleMeta.color} fillOpacity={0.1} />
                      <path
                        d={strokeD}
                        fill="none"
                        stroke={roleMeta.color}
                        strokeOpacity={0.78}
                        strokeWidth={1.3}
                        strokeDasharray="7 5"
                        vectorEffect="non-scaling-stroke"
                      />
                    </g>
                  );
                }

                const alertStrokeD =
                  sightingScore > 0
                    ? buildHexCatchmentSvgPath(
                        col6,
                        row6,
                        Math.min(11, rHex6 + (sightingScore > 45 ? 1 : 0)),
                        HEX_MAX_LOD,
                        HEX_LOD_CONFIGS[HEX_MAX_LOD].hexR,
                        true
                      ).strokeD
                    : '';
                return (
                  <g key={`fp-${fac.id}`}>
                    <path
                      d={fillD}
                      fill={highOverlap ? '#ef4444' : roleMeta.color}
                      fillOpacity={isFocused ? 0.22 : highOverlap ? 0.16 : 0.13}
                    />
                    <path
                      d={strokeD}
                      fill="none"
                      stroke={highOverlap ? '#ef4444' : roleMeta.color}
                      strokeOpacity={isFocused ? 0.9 : highOverlap ? 0.68 : 0.45}
                      strokeWidth={isFocused ? 1.35 : highOverlap ? 1.15 : 0.85}
                      strokeDasharray={highOverlap ? '3 2' : undefined}
                      vectorEffect="non-scaling-stroke"
                    />
                    {alertStrokeD && (
                      <path
                        d={alertStrokeD}
                        fill="none"
                        stroke={sightingScore > 45 ? '#ef4444' : '#84cc16'}
                        strokeWidth={1.4}
                        strokeOpacity={0.82}
                        vectorEffect="non-scaling-stroke"
                        className={alertPulseCount <= 6 ? 'animate-pulse' : undefined}
                      />
                    )}
                  </g>
                );
              })}

              {/* Animated Great-Circle Trade Routes anchored to real ports/airports (Macro view only; Hub-to-Retail supply lines render on Canvas!) */}
              {showRoutes && lod === 'macro' && (
                <g>
                  {regionRoutes.map((route) => {
                    const st = ROUTE_STYLE[route.routeType];
                    return route.paths.map((d, segIdx) => (
                      <path
                        key={`${route.id}-${segIdx}`}
                        d={d}
                        fill="none"
                        stroke={route.isBlocked ? '#38bdf8' : st.color}
                        strokeOpacity={0.62}
                        strokeWidth={st.strokeWidth}
                        strokeDasharray={st.dashArray}
                        className={isDragging || regionRoutes.length > 90 ? undefined : st.animClass}
                        vectorEffect="non-scaling-stroke"
                      />
                    ));
                  })}
                </g>
              )}

              {/* Build Catchment Preview (near build zoom / hub dashed); coast-clipped hex highlights render on overlayCanvasRef */}
              {!isDragging && hoveredHex && hoveredHex.lod === hexLod && !isSelectMode && !hoveredFacilityId && activeTier && (hexLod >= 1 || isHubRole(activeRole)) && catchmentKm > 0 && (() => {
                const hp = hexToWorldPx(hoveredHex.col, hoveredHex.row, hexLod);
                const hGroup = hexFacilityGroups.get(`${hoveredHex.col},${hoveredHex.row}`);
                const isOccupied =
                  activeRole !== 'satellite' && Boolean(hGroup && hGroup.facilities.length > 0);
                const isLandHex = isHexLandMaskHydrated()
                  ? isHexLand(hoveredHex.col, hoveredHex.row, hexLod)
                  : true;
                const hexValid =
                  activeRole === 'satellite'
                    ? true
                    : activeRole === 'carrier'
                    ? !isLandHex || Boolean(hoverDetails && hoverDetails.terrain === 1)
                    : isLandHex;
                const canPlaceHere = hexValid && !isOccupied;
                const wX = wrapWorldX(hp.wx, WORLD_W);
                const h6 = worldPxToHex(wX, hp.wy, HEX_MAX_LOD);
                const lat = worldPxToLonLat(wX, hp.wy, WORLD_W, WORLD_H).lat;
                const rHex6 = kmToLod6HexRadius(catchmentKm, lat);
                const previewCatchment = buildHexCatchmentSvgPath(
                  h6.col,
                  h6.row,
                  rHex6,
                  HEX_MAX_LOD,
                  HEX_LOD_CONFIGS[HEX_MAX_LOD].hexR,
                  activeRole !== 'satellite' && !isHubRole(activeRole)
                );
                if (!previewCatchment.fillD) return null;
                return (
                  <g>
                    <path
                      d={previewCatchment.fillD}
                      fill={
                        canPlaceHere
                          ? isHubRole(activeRole)
                            ? '#ea580c'
                            : '#10b981'
                          : '#ef4444'
                      }
                      fillOpacity={isHubRole(activeRole) ? 0.1 : 0.18}
                    />
                    <path
                      d={previewCatchment.strokeD}
                      fill="none"
                      stroke={
                        canPlaceHere
                          ? isHubRole(activeRole)
                            ? '#fb923c'
                            : '#34d399'
                          : '#f87171'
                      }
                      strokeWidth={1.35}
                      strokeDasharray={isHubRole(activeRole) ? '7 5' : '4 3'}
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                );
              })()}
            </g>
            );
          })}
        </svg>

        {/* Crisp Screen-Space HTML Label Layer (Macro Regions / Cluster Counts / Collision-Culled Cities) */}
        {mapBundle && (
          <div className="pointer-events-none absolute inset-0">
            {/* Macro Region Labels (memoized, collision-culled, tiled across copies) */}
            {lod === 'macro' &&
              visibleMacroLabels.map((lbl) => {
                const showShare = lbl.share > 0;
                const isHov = hoveredRegionId === lbl.regionId;
                return (
                  <div
                    key={lbl.key}
                    className="absolute -translate-x-1/2 -translate-y-1/2 text-center leading-none"
                    style={{ left: `${lbl.sx}px`, top: `${lbl.topY}px` }}
                  >
                    <span
                      className={`inline-flex items-center justify-center gap-0.5 text-[10px] font-bold whitespace-nowrap ${
                        lbl.isSel
                          ? 'text-amber-100'
                          : lbl.isHq || showShare || isHov
                          ? 'text-amber-200/95'
                          : 'text-slate-200/72'
                      }`}
                    >
                      {lbl.isHq && (
                        <Crown
                          className="h-2.5 w-2.5 shrink-0 text-amber-400"
                          aria-label="Hauptquartier"
                        />
                      )}
                      {lbl.isBlocked && (
                        <ShieldAlert
                          className="h-2.5 w-2.5 shrink-0 text-sky-400"
                          aria-label="Blockiert"
                        />
                      )}
                      {lbl.shortName}
                    </span>
                    {showShare && (
                      <div className="mt-0.5 text-[9px] font-extrabold text-amber-400">
                        {Math.round(lbl.share)}%
                      </div>
                    )}
                  </div>
                );
              })}

            {/* Zoom-dependent Cities LOD (Tier 1 >= 1.8x, Tier 1+2 >= 3.0x, zero overlap) */}
            {visibleCities.map((city, idx) => (
              <div
                key={`city-${idx}-${city.name}`}
                className="absolute -translate-x-1/2 -translate-y-full flex flex-col items-center"
                style={{ left: `${city.sx}px`, top: `${city.sy}px` }}
              >
                <span
                  className={`whitespace-nowrap px-1 leading-tight ${
                    city.tier === 1
                      ? 'text-[10.5px] font-bold text-slate-100'
                      : 'text-[9.5px] font-medium text-slate-300/90'
                  }`}
                >
                  {city.name}
                </span>
                <span
                  className={`mt-0.5 block rounded-full border border-slate-950/90 ${
                    city.tier === 1 ? 'h-1.5 w-1.5 bg-amber-300/90' : 'h-1 w-1 bg-slate-200/80'
                  }`}
                />
              </div>
            ))}
          </div>
        )}
        </div>

        {/* Loading Overlay (first runtime fetch only; cached globally thereafter) */}
        {isActive && !mapBundle && !mapLoadError && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-[#060d1a]/55">
            <div className="flex items-center gap-3  border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-brass)]" />
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                Weltkarte wird geladen…
              </span>
            </div>
          </div>
        )}

        {/* Error Overlay with Retry */}
        {isActive && !mapBundle && mapLoadError && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060d1a]/80 px-4">
            <div className="w-full max-w-sm  border border-red-500/40 bg-[#0d121d]/95 p-5 text-center">
              <AlertTriangle className="mx-auto h-6 w-6 text-red-400" />
              <p className="mt-2 text-sm font-bold text-[var(--text-primary)]">
                Weltkarte konnte nicht geladen werden
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{mapLoadError}</p>
              <button
                type="button"
                onClick={() => setLoadAttempt((n) => n + 1)}
                className="mt-4 inline-flex items-center gap-1.5  bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Erneut versuchen
              </button>
            </div>
          </div>
        )}

        {/* HQ Selection Top Banner */}
        {isActive && isHqSelection && (
          <div className="pointer-events-none absolute top-14 left-1/2 z-30 w-[calc(100%-24px)] max-w-sm -translate-x-1/2 lg:top-3 lg:max-w-xs">
            <div className="pointer-events-auto flex items-center gap-2.5  border border-amber-400/45 bg-[#0d121d]/96 px-3.5 py-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center  border border-amber-400/40 bg-[var(--accent-brass-soft)] text-[var(--accent-brass)]">
                <Crown className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold tracking-tight text-[var(--accent-brass)] sm:text-sm">
                  Wähle deinen Startort auf der Karte
                </p>
                <p className="text-[11px] text-[var(--text-primary)]/85">
                  Dein erster Suppenstand ist kostenlos.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Top-Left Minimal Opt-In "Ebenen" Button, Hex-LOD Pill & Popover */}
        {isActive && (
        <div
          className="absolute top-3 left-3 z-30"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHeatmapOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5  border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                heatmapOpen || activeHeatmap !== 'clean'
                  ? 'border-amber-400/65 bg-[var(--bg-surface)]/95 text-[var(--accent-brass)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--text-primary)] hover:border-[var(--accent-brass)]'
              }`}
            >
              <Layers className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
              <span>{activeLayerLabel}</span>
              {heatmapOpen ? (
                <ChevronUp className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              )}
            </button>

            <div
              className="pointer-events-none hidden items-center gap-1.5  border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-2.5 py-2 text-[11px] font-semibold text-[var(--text-primary)] sm:inline-flex"
              title="Aktive Hex-Auflösung (exakte aufrechte 1 / 49 / 2.401 Gruppierung)"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              <span className="font-bold text-[var(--accent-brass)]">Stufe {hexLod + 1}/{HEX_MAX_LOD + 1}</span>
              <span className="text-[var(--text-muted)]">·</span>
              <span className="text-[var(--text-primary)]">{HEX_LOD_CONFIGS[hexLod].label}</span>
              <span className="text-[10px] text-[var(--text-secondary)]">
                ({HEX_LOD_CONFIGS[hexLod].fineCount === 1
                  ? '1 Hex'
                  : `${HEX_LOD_CONFIGS[hexLod].fineCount.toLocaleString('de-DE')} Hexe`}{' '}
                · ~{HEX_LOD_CONFIGS[hexLod].approxKm} km)
              </span>
            </div>
          </div>

          {heatmapOpen && (
            <div className="mt-2 w-[256px] max-w-[calc(100vw-24px)]  border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-2.5 space-y-2">
              {/* Standard / Clean Map */}
              <button
                type="button"
                onClick={() => {
                  setActiveHeatmap('clean');
                  setHeatmapOpen(false);
                }}
                className={`flex w-full items-center justify-between  border px-2.5 py-2 text-left text-xs font-semibold transition cursor-pointer ${
                  activeHeatmap === 'clean'
                    ? 'border-amber-400/65 bg-amber-500/18 text-amber-100'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span>Standardkarte</span>
                <span className="text-[10px] font-medium text-[var(--text-secondary)]">
                  {seasonInfo.monthName}
                </span>
              </button>

              {/* 3 Base Layers + Abdeckung */}
              <div className="space-y-1">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Ansichten
                </div>
                {BASE_LAYER_ITEMS.map((item) => {
                  const active = activeHeatmap === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveHeatmap(item.id)}
                      className={`flex w-full flex-col  border px-2.5 py-1.5 text-left transition cursor-pointer ${
                        active
                          ? 'border-amber-400/65 bg-amber-500/18 text-amber-100'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)]/55 text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <span className="text-xs font-semibold">{item.label}</span>
                      <span className="text-[10px] text-[var(--text-secondary)]">{item.hint}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setActiveHeatmap('coverage')}
                  className={`flex w-full items-center justify-between  border px-2.5 py-1.5 text-left text-xs font-medium transition cursor-pointer ${
                    activeHeatmap === 'coverage'
                      ? 'border-amber-400/65 bg-amber-500/18 text-amber-100'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)]/55 text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <span>Abdeckung</span>
                  <span className="text-[10px] text-[var(--text-muted)]">Überschneidung</span>
                </button>
              </div>

              {/* Discovered-Only Domain Layers (NO spoiler locks!) */}
              {visibleDomainLayers.length > 0 && (
                <div className="space-y-1 border-t border-[var(--border-subtle)] pt-2">
                  <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Entdeckte Zweige
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {visibleDomainLayers.map((item) => {
                      const active = activeHeatmap === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          title={item.hint}
                          onClick={() => setActiveHeatmap(item.id)}
                          className={` border px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                            active
                              ? 'border-amber-400/65 bg-[var(--accent-brass-soft)] text-amber-100'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Compact Scale Legend when an analytical layer is active */}
              {activeHeatmap !== 'clean' && activeHeatmapMeta && (
                <div className=" border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2.5 py-2">
                  <div
                    className="h-1.5 w-full rounded-full"
                    style={{ background: HEATMAP_LEGEND_GRADIENTS[activeHeatmap] }}
                  />
                  <div className="mt-1 flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
                    <span>{activeHeatmapMeta.legendLow}</span>
                    <span>{activeHeatmapMeta.legendHigh}</span>
                  </div>
                </div>
              )}

              {/* Route toggle */}
              <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 text-[10px] text-[var(--text-secondary)]">
                <button
                  type="button"
                  onClick={() => setShowRoutes((v) => !v)}
                  className={`flex items-center gap-1 rounded-md border px-2 py-1 font-semibold transition cursor-pointer ${
                    showRoutes
                      ? 'border-amber-500/40 bg-[var(--accent-brass-soft)] text-[var(--accent-brass)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-secondary)]'
                  }`}
                >
                  <Navigation className="h-3 w-3" />
                  Routen {showRoutes ? 'an' : 'aus'}
                </button>
                <span className="truncate">{seasonInfo.seasonLabel}</span>
              </div>
            </div>
          )}
        </div>
        )}

        {/* Floating Hover Tooltip (Desktop — positioned via DOM transform ref, zero React re-renders per pixel) */}
        {isActive && hoverDetails && tooltipPos && (
          <div
            ref={tooltipRef}
            className="pointer-events-none absolute left-0 top-0 z-30 w-[204px]  border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
            style={{
              transform: `translate3d(${tooltipPos.left}px, ${tooltipPos.top}px, 0)`,
              willChange: 'transform',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[11px] font-bold text-[var(--text-primary)]">
                {hoverDetails.regName}
              </span>
            </div>
            <div className="mt-0.5 text-[9.5px] text-[var(--text-secondary)]">
              {formatLonLat(hoverDetails.lon, hoverDetails.lat)}
            </div>
            <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-[var(--text-primary)]">
              <span className="text-[var(--text-secondary)]">Landschaft:</span>
              <span className="text-right font-medium truncate">{hoverDetails.terrainLabel}</span>
              <span className="text-[var(--text-secondary)]">Temp.:</span>
              <span className="text-right font-medium text-[var(--accent-brass)]">
                {NUM_DEC1.format(hoverDetails.tempC)} °C
              </span>
              <span className="text-[var(--text-secondary)]">Dichte:</span>
              <span className="text-right font-medium">{hoverDetails.popPct} %</span>
            </div>
            {!isSelectMode && !hoverDetails.valid && (
              <div className="mt-1.5 rounded border border-red-500/40 bg-red-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-red-300">
                Gesperrt für {ROLE_META[activeRole].label}
              </div>
            )}
          </div>
        )}

        {/* Top-Right Compact Zoom Controls (smoothly clears floating inspector; no zoom % readout) */}
        {isActive && (
        <div
          className={`absolute top-3 z-20 flex items-center gap-1  border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-1 transition-[right] duration-200 ${
            panelOpen ? 'right-3 md:right-[348px]' : 'right-3'
          }`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => zoomAtWorldPoint(1 / 1.35, WORLD_W / 2, WORLD_H / 2)}
            className="flex h-7 w-7 items-center justify-center  text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--accent-brass)] cursor-pointer"
            title="Herauszoomen"
            aria-label="Herauszoomen"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zoomAtWorldPoint(1.35, WORLD_W / 2, WORLD_H / 2)}
            className="flex h-7 w-7 items-center justify-center  text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--accent-brass)] cursor-pointer"
            title="Hineinzoomen"
            aria-label="Hineinzoomen"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetCamera}
            className="ml-0.5  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2 py-1 text-[10px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--accent-brass)] hover:text-[var(--accent-brass)] cursor-pointer"
            title="Ansicht zentrieren"
          >
            Zentrieren
          </button>
        </div>
        )}

        {/* Bottom-Right Interactive Minimap (skipped completely on mobile viewports; deduplicated markers on desktop!) */}
        {isActive && !isMobileViewport && mapBundle && (
          <div
            className={`absolute bottom-3 z-20 hidden overflow-hidden  border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-1 transition-[right] duration-200 md:block ${
              panelOpen ? 'right-[348px]' : 'right-3'
            }`}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <svg
              ref={minimapRef}
              width={MINIMAP_W}
              height={MINIMAP_H}
              viewBox={`0 0 ${MINIMAP_W} ${MINIMAP_H}`}
              className="block cursor-pointer  bg-[#07111e]"
              onPointerDown={(e) => {
                minimapDragRef.current = true;
                e.currentTarget.setPointerCapture?.(e.pointerId);
                jumpMinimapFromEvent(e);
              }}
              onPointerMove={(e) => {
                if (!minimapDragRef.current) return;
                jumpMinimapFromEvent(e);
              }}
              onPointerUp={(e) => {
                minimapDragRef.current = false;
                e.currentTarget.releasePointerCapture?.(e.pointerId);
              }}
            >
              <path
                d={mapBundle.minimapLandPathD}
                fill="#223045"
                stroke="#475569"
                strokeWidth={0.55}
              />
              {minimapMarkers.map((m, idx) => (
                <circle
                  key={`mmf-${idx}`}
                  cx={m.wx}
                  cy={m.wy}
                  r={1.6}
                  fill={m.color}
                />
              ))}
              {state.hqRegionId && REGION_LON_LAT[state.hqRegionId] && (() => {
                const ll = REGION_LON_LAT[state.hqRegionId];
                const pt = lonLatToWorldPx(ll.lon, ll.lat, MINIMAP_W, MINIMAP_H);
                return (
                  <circle
                    cx={pt.wx}
                    cy={pt.wy}
                    r={3}
                    fill="none"
                    stroke="#fef08a"
                    strokeWidth={1.1}
                  />
                );
              })()}
              {/* Live Draggable Viewport Rectangle */}
              <rect
                x={minimapViewport.x}
                y={minimapViewport.y}
                width={minimapViewport.w}
                height={minimapViewport.h}
                fill="rgba(245,158,11,0.12)"
                stroke="#fbbf24"
                strokeWidth={1.3}
                rx={1.5}
              />
            </svg>
          </div>
        )}

        {/* Bottom-Left Collapsible Build Bar (Hidden in HQ Selection Mode or when inactive) */}
        {isActive && !isHqSelection && unlockedTiers.length > 0 && (() => {
          const isBuildExpanded = buildBarOpen || !isSelectMode;
          if (!isBuildExpanded) {
            return (
              <div
                data-tour="build-bar"
                className="absolute bottom-3 left-3 z-20"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setBuildBarOpen(true)}
                  className="inline-flex h-10 items-center gap-2  border border-[var(--accent-brass)] bg-[var(--bg-surface)]/95 px-3.5 text-xs font-bold text-amber-100 shadow-lg shadow-black/45 backdrop-blur-md transition hover:border-amber-400 hover:bg-[#151d2d] cursor-pointer"
                  title="Bauleiste öffnen"
                >
                  <Hammer className="h-4 w-4 text-[var(--accent-brass)]" />
                  <span>Bauen</span>
                </button>
              </div>
            );
          }

          return (
            <div
              data-tour="build-bar"
              className="absolute bottom-3 left-3 z-20 flex max-w-[calc(100%-24px)] items-stretch gap-1.5 overflow-x-auto  border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 p-1.5 shadow-xl shadow-black/45 md:max-w-[calc(100%-206px)]"
              onPointerDown={(e) => e.stopPropagation()}
            >
              {/* Collapse / Select Mode Button */}
              <button
                type="button"
                data-tour="build-bar-select"
                onClick={() => {
                  onSelectTier(null);
                  setBuildBarOpen(false);
                }}
                className={`flex min-w-[76px] shrink-0 flex-col items-center justify-center gap-1  border px-2 py-1.5 text-center transition cursor-pointer ${
                  isSelectMode
                    ? 'border-amber-400/85 bg-amber-500/22 text-amber-100'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] text-[var(--text-primary)] hover:border-[var(--accent-brass)] hover:text-[var(--text-primary)]'
                }`}
                title="Bauleiste schließen (Auswählen & Inspizieren)"
              >
                {isSelectMode ? (
                  <X className="h-4 w-4 text-[var(--accent-brass)]" />
                ) : (
                  <MousePointer className="h-4 w-4 text-[var(--text-secondary)]" />
                )}
                <span className="text-[10.5px] font-bold leading-none">
                  {isSelectMode ? 'Schließen' : 'Auswählen'}
                </span>
              </button>

              <div className="my-1 w-px shrink-0 bg-[var(--bg-surface-hover)]" />

              {unlockedTiers.map((tier) => {
                const role: FacilityRole = tier.role ?? getFacilityRoleForTierKey(tier.key);
                const roleMeta = ROLE_META[role] ?? ROLE_META.retail;
                const selected = !isSelectMode && tier.key === activeTierKey;
                const isDirty = role === 'launder';
                const canAfford = isDirty
                  ? (state.domainSystems?.mafia?.dirtyEur ?? 0) >= tier.buildCostEur ||
                    state.eur >= tier.buildCostEur
                  : state.eur >= tier.buildCostEur;
                return (
                  <button
                    key={tier.key}
                    type="button"
                    onClick={() => onSelectTier(selected ? null : tier.key)}
                    className={`flex min-w-[116px] shrink-0 flex-col justify-between  border px-2.5 py-1.5 text-left transition cursor-pointer ${
                      selected
                        ? 'border-amber-400/80 bg-[var(--accent-brass-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1 text-[11px] font-bold text-[var(--text-primary)]">
                        <span className={selected ? 'text-[var(--accent-brass)]' : 'text-[var(--text-secondary)]'}>
                          {getTierIcon(role)}
                        </span>
                        <span className="max-w-[88px] truncate">
                          {FACILITY_TIER_LABELS[tier.key] ?? tier.key}
                        </span>
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1">
                      <span
                        className={`rounded border px-1 py-px text-[9px] font-semibold ${roleMeta.badgeClass}`}
                      >
                        {roleMeta.short}
                      </span>
                      <span className="text-[9px] text-[var(--text-secondary)]">
                        Kap. {NUM_INT.format(tier.capacity)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[10px]">
                      <span
                        className={`font-bold ${
                          !canAfford
                            ? 'text-red-400'
                            : isDirty
                            ? 'text-[var(--status-danger)]'
                            : 'text-[var(--accent-brass)]'
                        }`}
                      >
                        {EUR_FMT.format(tier.buildCostEur)} {isDirty ? 'Schatten-€' : '€'}
                      </span>
                      <span className="text-[9px] text-[var(--text-muted)]">-{tier.upkeepEur} €/T</span>
                    </div>
                  </button>
                );
              })}
            </div>
          );
        })()}
      </div>

      {/* Facility Inspector Drawer (replaces Region Panel cleanly when a pin is selected; hidden outside map view) */}
      {isActive && selectedFacility && (
        <FacilityInspectorDrawer
          state={state}
          facility={selectedFacility}
          onClose={() => {
            setSelectedFacility(null);
            onSelectRegion(null);
            setSelectedCell(null);
            setMobileSheetExpanded(false);
          }}
          onJumpToFacility={jumpToFacility}
          onUpgradeFacility={onUpgradeFacility}
          onBulkUpgradeFacilities={onBulkUpgradeFacilities}
          onDemolishFacility={(id) => {
            onDemolishFacility?.(id);
            setSelectedFacility(null);
            onSelectRegion(null);
            setSelectedCell(null);
            setMobileSheetExpanded(false);
          }}
          onRenameFacility={onRenameFacility}
          onAssignSpecialization={onAssignSpecialization}
          onInstallModule={onInstallModule}
          onRemoveModule={onRemoveModule}
        />
      )}

      {/* Floating Region Inspector Overlay (Draggable Bottom-Sheet <768px & Floating Card md+; hidden outside map view) */}
      {isActive && !selectedFacility && (activeCell || selectedRegion) && (() => {
        const regionSheetResetKey = selectedRegion?.id ?? (activeCell ? `${activeCell.gx},${activeCell.gy}` : 'none');
        const regionSheetContent = (
          <>
          <div className="shrink-0 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-4 py-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-[var(--accent-brass)]">
                <Globe2 className="h-3.5 w-3.5" />
                <span>{isHqSelection ? 'Startort' : 'Standort'}</span>
              </div>
              <h2 className="mt-0.5 truncate text-sm font-black text-[var(--text-primary)]">
                {selectedRegion
                  ? selectedRegion.name
                  : activeCell
                  ? 'Offener Ozean'
                  : 'Standort wählen'}
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setLocationDetailsOpen((prev) => {
                    const next = !prev;
                    setMobileSheetExpanded(next);
                    return next;
                  });
                }}
                className={`inline-flex items-center gap-1  border px-2 py-1 text-[10px] font-semibold transition cursor-pointer ${
                  locationDetailsOpen
                    ? 'border-amber-500/55 bg-[var(--accent-brass-soft)] text-[var(--accent-brass)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface-hover)] text-[var(--text-primary)] hover:text-[var(--text-primary)]'
                }`}
                aria-expanded={locationDetailsOpen}
              >
                {locationDetailsOpen ? (
                  <>
                    <ChevronUp className="h-3 w-3" />
                    Kompakt
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3 w-3" />
                    Details
                  </>
                )}
              </button>
              {(selectedRegion || activeCell) && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectRegion(null);
                    setSelectedCell(null);
                    setMobileSheetExpanded(false);
                  }}
                  className=" border border-[var(--border-subtle)] bg-[var(--bg-surface-hover)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  title="Schließen"
                  aria-label="Standortpanel schließen"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain touch-pan-y p-3.5 pb-14 md:pb-6">
            {/* Empty state guard */}
            {!activeCell && !selectedRegion && (
              <div className=" border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-5 text-center">
                <MapPin className="mx-auto h-7 w-7 text-[var(--accent-brass)]/70" />
                <p className="mt-2 text-xs font-semibold text-[var(--text-primary)]">
                  Kein Standort ausgewählt
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  Tippe auf einen beliebigen Ort auf der Weltkarte, um Klima, Kaufkraft,
                  Versorgung und Baukosten zu prüfen.
                </p>
              </div>
            )}

            {/* Active Location Summary: Plain-language chips by default, raw values in Details */}
            {activeCellInfo && (!buildPreview || locationDetailsOpen) && (() => {
              const climateChip =
                activeCellInfo.tempC <= 8
                  ? { label: 'Kaltes Klima · hohe Nachfrage', cls: 'border-sky-500/35 bg-sky-500/10 text-sky-200' }
                  : activeCellInfo.tempC <= 18
                  ? { label: 'Gemäßigtes Klima · gute Nachfrage', cls: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200' }
                  : activeCellInfo.tempC <= 26
                  ? { label: 'Warmes Klima · solide Nachfrage', cls: 'border-amber-500/35 bg-[var(--accent-brass-soft)] text-[var(--accent-brass)]' }
                  : { label: 'Heißes Klima · eher kühl servieren', cls: 'border-orange-500/35 bg-orange-500/10 text-orange-200' };
              const wealthChip =
                activeCellInfo.rentMult >= 1.35
                  ? 'Sehr hohe Kaufkraft'
                  : activeCellInfo.rentMult >= 1.05
                  ? 'Gute Kaufkraft'
                  : activeCellInfo.rentMult >= 0.75
                  ? 'Mittlere Kaufkraft'
                  : 'Günstige Lage';
              return (
                <div className=" border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-primary)]">
                      <Crosshair className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
                      <span>{activeCellInfo.terrainLabel}</span>
                    </div>
                    {locationDetailsOpen && (
                      <span className="rounded bg-[var(--bg-surface-hover)] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--accent-brass)]">
                        {formatLonLat(activeCellInfo.lon, activeCellInfo.lat)}
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span className={`rounded-md border px-2 py-0.5 text-[10.5px] font-medium ${climateChip.cls}`}>
                      {climateChip.label}
                    </span>
                    <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-hover)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-primary)]">
                      {wealthChip}
                    </span>
                  </div>
                  {locationDetailsOpen && (
                    <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-[var(--border-subtle)] pt-2.5 text-center">
                      <div className=" bg-[var(--bg-surface-recessed)] px-1.5 py-1.5">
                        <div className="flex items-center justify-center gap-0.5 text-[9px] text-[var(--text-secondary)]">
                          <Thermometer className="h-2.5 w-2.5 text-[var(--accent-brass)]" />
                          Temp.
                        </div>
                        <div className="mt-0.5 text-[11px] font-bold text-[var(--text-primary)]">
                          {NUM_DEC1.format(activeCellInfo.tempC)} °C
                        </div>
                      </div>
                      <div className=" bg-[var(--bg-surface-recessed)] px-1.5 py-1.5">
                        <div className="flex items-center justify-center gap-0.5 text-[9px] text-[var(--text-secondary)]">
                          <Users className="h-2.5 w-2.5 text-teal-400" />
                          Dichte
                        </div>
                        <div className="mt-0.5 text-[11px] font-bold text-[var(--text-primary)]">
                          {activeCellInfo.popPct} %
                        </div>
                      </div>
                      <div className=" bg-[var(--bg-surface-recessed)] px-1.5 py-1.5">
                        <div className="flex items-center justify-center gap-0.5 text-[9px] text-[var(--text-secondary)]">
                          <Wallet className="h-2.5 w-2.5 text-[var(--status-success)]" />
                          Miete
                        </div>
                        <div className="mt-0.5 text-[11px] font-bold text-[var(--text-primary)]">
                          {activeCellInfo.rentMult.toFixed(2)}×
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* HQ SELECTION MODE */}
            {isHqSelection && activeCellInfo && (
              <div className="space-y-3  border border-amber-500/40 bg-amber-950/20 p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--text-primary)]">Aufsicht</span>
                  <span className="text-right font-bold text-[var(--accent-brass)]">
                    {activeCellInfo.controlPct >= 75
                      ? 'Streng (Aktenordner griffbereit)'
                      : activeCellInfo.controlPct >= 45
                      ? 'Moderat (routiniert)'
                      : 'Locker (viel Freiraum)'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--text-primary)]">Festkost-Szene</span>
                  <span className="text-right font-bold text-orange-300">
                    {activeCellInfo.compPct >= 65
                      ? 'Hart umkämpft'
                      : activeCellInfo.compPct >= 35
                      ? 'Lebhaft'
                      : 'Offenes Feld'}
                  </span>
                </div>
                {selectedRegion && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-primary)]">Region-Bevölkerung</span>
                    <span className="font-bold text-[var(--text-primary)]">
                      {NUM_INT.format(selectedRegion.populationM)} Mio.
                    </span>
                  </div>
                )}

                {!activeCellInfo.hqValid && (
                  <div className="flex items-start gap-2  border border-red-500/40 bg-red-950/40 p-2 text-[11px] text-red-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                    <span>
                      {activeCellInfo.hqReason ??
                        'Auf Wasser kann kein Hauptsitz gegründet werden.'}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={!canConfirmHqHere}
                  onClick={() => {
                    if (activeCell && onConfirmHq) {
                      onConfirmHq(activeCell.gx, activeCell.gy, {
                        lon: activeCell.lon,
                        lat: activeCell.lat,
                      });
                    }
                  }}
                  className={`flex w-full items-center justify-center gap-2  px-4 py-2.5 text-xs font-extrabold transition ${
                    canConfirmHqHere
                      ? 'cursor-pointer bg-amber-500 text-slate-950 hover:bg-amber-400'
                      : 'cursor-not-allowed border border-[var(--border-subtle)] bg-[var(--bg-surface-hover)] text-[var(--text-muted)]'
                  }`}
                >
                  <Crown className="h-4 w-4" />
                  Hauptsitz gründen
                </button>
              </div>
            )}

            {/* GAMEPLAY MODE: Region Metrics + Price Slider + Build Preview */}
            {!isHqSelection && selectedRegion && selectedRegionState && (
              <>
                {/* Live Build Preview Card */}
                {buildPreview && (
                  <div className="space-y-2.5  border border-amber-500/35 bg-[#121622] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--accent-brass)]">
                          {getTierIcon(buildPreview.role ?? activeRole)}
                          <span className="truncate">
                            {FACILITY_TIER_LABELS[buildPreview.tier.key] ?? buildPreview.tier.key}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5">
                          <span
                            className={`rounded border px-1 py-px text-[9px] font-semibold ${
                              (ROLE_META[buildPreview.role ?? activeRole] ?? ROLE_META.retail)
                                .badgeClass
                            }`}
                          >
                            {(ROLE_META[buildPreview.role ?? activeRole] ?? ROLE_META.retail).label}
                          </span>
                          <span
                            className={`rounded px-1.5 py-px text-[9px] font-bold ${
                              buildPreview.terrainValid
                                ? 'bg-emerald-500/15 text-[var(--status-success)]'
                                : 'bg-red-500/20 text-red-300'
                            }`}
                          >
                            {buildPreview.terrainValid ? 'Bebaubar' : 'Gesperrt'}
                          </span>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-[9px] text-[var(--text-secondary)]">Baukosten</div>
                        <div
                          className={`text-xs font-extrabold ${
                            buildPreview.payWithDirtyCash
                              ? 'text-[var(--status-danger)]'
                              : buildPreview.canAfford
                              ? 'text-[var(--accent-brass)]'
                              : 'text-red-400'
                          }`}
                        >
                          {formatEur(buildPreview.buildCostEur)}
                          {buildPreview.payWithDirtyCash ? ' (Sch.)' : ''}
                        </div>
                      </div>
                    </div>

                    {/* 2–3 Plain-Language Location Chips */}
                    {(() => {
                      const climateChip =
                        buildPreview.localTempC <= 8
                          ? { label: 'Kaltes Klima · hohe Nachfrage', cls: 'border-sky-500/35 bg-sky-500/10 text-sky-200' }
                          : buildPreview.localTempC <= 18
                          ? { label: 'Gemäßigtes Klima · gute Nachfrage', cls: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200' }
                          : buildPreview.localTempC <= 26
                          ? { label: 'Warmes Klima · solide Nachfrage', cls: 'border-amber-500/35 bg-[var(--accent-brass-soft)] text-[var(--accent-brass)]' }
                          : { label: 'Heißes Klima · eher kühl servieren', cls: 'border-orange-500/35 bg-orange-500/10 text-orange-200' };
                      const wealthChip =
                        buildPreview.localRentMult >= 1.35
                          ? 'Sehr hohe Kaufkraft'
                          : buildPreview.localRentMult >= 1.05
                          ? 'Gute Kaufkraft'
                          : buildPreview.localRentMult >= 0.75
                          ? 'Mittlere Kaufkraft'
                          : 'Günstige Lage';
                      const overlapChip =
                        buildPreview.cannibalizationPct <= 8
                          ? { label: 'Kaum eigene Konkurrenz', cls: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' }
                          : buildPreview.cannibalizationPct <= 25
                          ? { label: 'Leichte Überschneidung', cls: 'border-amber-500/30 bg-[var(--accent-brass-soft)] text-[var(--accent-brass)]' }
                          : { label: 'Nah an eigener Filiale', cls: 'border-orange-500/35 bg-orange-500/12 text-orange-200' };
                      return (
                        <div className="flex flex-wrap gap-1.5">
                          <span className={`rounded-md border px-2 py-0.5 text-[10.5px] font-medium ${climateChip.cls}`}>
                            {climateChip.label}
                          </span>
                          <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-hover)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-primary)]">
                            {wealthChip}
                          </span>
                          {buildPreview.terrainValid && (
                            <span className={`rounded-md border px-2 py-0.5 text-[10.5px] font-medium ${overlapChip.cls}`}>
                              {overlapChip.label}
                            </span>
                          )}
                        </div>
                      );
                    })()}

                    {/* Prominent Expected Daily Profit (only when location is buildable) */}
                    {buildPreview.terrainValid ? (
                      <div className="flex items-center justify-between  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3 py-2.5">
                        <span className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-primary)]">
                          {buildPreview.estimatedDailyProfitEur >= 0 ? (
                            <TrendingUp className="h-4 w-4 text-[var(--status-success)]" />
                          ) : (
                            <TrendingDown className="h-4 w-4 text-red-400" />
                          )}
                          Erwarteter Gewinn
                        </span>
                        <span
                          className={`text-base font-black tabular-nums ${
                            buildPreview.estimatedDailyProfitEur >= 0
                              ? 'text-[var(--status-success)]'
                              : 'text-red-400'
                          }`}
                        >
                          {formatSignedEur(buildPreview.estimatedDailyProfitEur)}/Tag
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                        <span>Standort nicht baubar</span>
                        <span className="font-bold text-[var(--text-muted)]">—</span>
                      </div>
                    )}

                    {/* Detailed Numeric Breakdown (collapsed by default behind Details button) */}
                    {locationDetailsOpen && (
                      <div className="grid grid-cols-2 gap-1.5 border-t border-[var(--border-subtle)] pt-2.5 text-[10px]">
                        <div className="flex justify-between rounded bg-[var(--bg-surface-recessed)] px-2 py-1">
                          <span className="text-[var(--text-secondary)]">Landschaft</span>
                          <span className="max-w-[74px] truncate font-semibold text-[var(--text-primary)]">
                            {buildPreview.terrainLabel}
                          </span>
                        </div>
                        <div className="flex justify-between rounded bg-[var(--bg-surface-recessed)] px-2 py-1">
                          <span className="text-[var(--text-secondary)]">Temp.</span>
                          <span className="font-semibold text-[var(--accent-brass)]">
                            {NUM_DEC1.format(buildPreview.localTempC)} °C
                          </span>
                        </div>
                        <div className="flex justify-between rounded bg-[var(--bg-surface-recessed)] px-2 py-1">
                          <span className="text-[var(--text-secondary)]">Preisniveau</span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {buildPreview.localRentMult.toFixed(2)}×
                          </span>
                        </div>
                        <div className="flex justify-between rounded bg-[var(--bg-surface-recessed)] px-2 py-1">
                          <span className="text-[var(--text-secondary)]">Kontrolle</span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {Math.round(buildPreview.localControlPct)} %
                          </span>
                        </div>
                        {buildPreview.terrainValid && (
                          <>
                            <div className="flex justify-between rounded bg-[var(--bg-surface-recessed)] px-2 py-1">
                              <span className="text-[var(--text-secondary)]">Versorgung</span>
                              <span
                                className={`font-bold ${
                                  buildPreview.hubSupplyRatio < 0.9 ? 'text-red-400' : 'text-[var(--status-success)]'
                                }`}
                              >
                                {Math.round(buildPreview.hubSupplyRatio * 100)} %
                              </span>
                            </div>
                            <div className="flex justify-between rounded bg-[var(--bg-surface-recessed)] px-2 py-1">
                              <span className="text-[var(--text-secondary)]">Überschneid.</span>
                              <span
                                className={`font-bold ${
                                  buildPreview.cannibalizationPct > 25
                                    ? 'text-orange-400'
                                    : 'text-[var(--text-primary)]'
                                }`}
                              >
                                {Math.round(buildPreview.cannibalizationPct)} %
                              </span>
                            </div>
                            <div className="flex justify-between rounded bg-[var(--bg-surface-recessed)] px-2 py-1">
                              <span className="text-[var(--text-secondary)]">Verderb</span>
                              <span
                                className={`font-bold ${
                                  buildPreview.spoilagePct > 20 ? 'text-red-400' : 'text-[var(--status-success)]'
                                }`}
                              >
                                {Math.round(buildPreview.spoilagePct)} %
                              </span>
                            </div>
                            <div className="flex justify-between rounded bg-[var(--bg-surface-recessed)] px-2 py-1">
                              <span className="text-[var(--text-secondary)]">Lieferzeit</span>
                              <span className="font-semibold text-[var(--text-primary)]">
                                {NUM_DEC1.format(buildPreview.deliveryDays)} T.
                              </span>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {/* Warnings */}
                    {buildPreview.warnings.length > 0 && (
                      <div className="space-y-1">
                        {buildPreview.warnings.map((w, idx) => (
                          <div
                            key={idx}
                            className="flex items-start gap-1.5  border border-amber-500/35 bg-amber-950/30 px-2 py-1 text-[10px] leading-snug text-[var(--accent-brass)]"
                          >
                            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-[var(--accent-brass)]" />
                            <span>{w}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Fine-placement zoom shortcut on coarser LODs */}
                    {hexLod < HEX_MAX_LOD && activeCell && (
                      <button
                        type="button"
                        onClick={() => {
                          const sp = lonLatToWorldPx(
                            activeCell.lon,
                            activeCell.lat,
                            WORLD_W,
                            WORLD_H
                          );
                          setCamera(
                            clampCamera(
                              sp.wx,
                              sp.wy,
                              Math.max(projRef.current.maxPxPerWorld * 0.92, 260)
                            )
                          );
                        }}
                        className="flex w-full items-center justify-center gap-1.5  border border-[var(--accent-brass)]/70 bg-amber-500/12 px-3 py-1.5 text-[11px] font-bold text-[var(--accent-brass)] transition hover:bg-amber-500/22 cursor-pointer"
                      >
                        <Crosshair className="h-3.5 w-3.5" />
                        Für Feinplatzierung zoomen
                      </button>
                    )}

                    {/* Build Action */}
                    <button
                      type="button"
                      disabled={!canBuildAtSelected}
                      onClick={() => {
                        if (activeCell && activeTierKey) {
                          onBuildFacility(activeCell.gx, activeCell.gy, activeTierKey, {
                            lon: activeCell.lon,
                            lat: activeCell.lat,
                          });
                        }
                      }}
                      className={`flex w-full items-center justify-center gap-1.5  px-4 py-2.5 text-xs font-extrabold transition ${
                        canBuildAtSelected
                          ? 'cursor-pointer bg-amber-500 text-slate-950 hover:bg-amber-400'
                          : 'cursor-not-allowed border border-[var(--border-subtle)] bg-[var(--bg-surface-hover)] text-[var(--text-muted)]'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Hier bauen
                    </button>
                  </div>
                )}

                {/* Quick Build Picker when a hex is selected in Inspect mode */}
                {!buildPreview && activeCell && unlockedTiers.length > 0 && (
                  <div className="space-y-2  border border-amber-500/35 bg-[#121622] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-[var(--accent-brass)]">Hier bauen</span>
                      <span className="text-[10px] text-[var(--text-secondary)]">Filiale wählen</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {unlockedTiers.map((tier) => {
                        const role: FacilityRole = tier.role ?? getFacilityRoleForTierKey(tier.key);
                        return (
                          <button
                            key={tier.key}
                            type="button"
                            onClick={() => onSelectTier(tier.key)}
                            className="flex items-center gap-1.5  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2 py-2 text-left transition hover:border-[var(--accent-brass)] hover:bg-[var(--accent-brass-soft)] cursor-pointer"
                          >
                            <span className="shrink-0 text-[var(--accent-brass)]">{getTierIcon(role)}</span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[10px] font-bold text-[var(--text-primary)]">
                                {FACILITY_TIER_LABELS[tier.key] ?? tier.key}
                              </span>
                              <span className="block text-[9px] font-semibold text-[var(--accent-brass)]/90">
                                {formatEur(tier.buildCostEur)}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2.5  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[var(--text-primary)]">Region-Status</span>
                    <div className="flex items-center gap-1">
                      {state.hqRegionId === selectedRegion.id && (
                        <span className="inline-flex items-center gap-0.5 rounded border border-amber-400/50 bg-[var(--accent-brass-soft)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--accent-brass)]">
                          <Crown className="h-2.5 w-2.5" /> HQ
                        </span>
                      )}
                      {selectedRegionState.isBlocked && (
                        <span className="rounded border border-sky-400/50 bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-200">
                          Blockiert ({selectedRegionState.blockadeDaysLeft} T.)
                        </span>
                      )}
                    </div>
                  </div>

                  {(() => {
                    const sealedUntil =
                      state.governance?.probation?.sealedRegionsUntilDay?.[selectedRegion.id] ?? 0;
                    const sealDaysLeft = sealedUntil > state.day ? sealedUntil - state.day : 0;
                    const hotspot = (state.equilibrium?.oversight?.hotspotRegions ?? []).find(
                      (h) => h.regionId === selectedRegion.id && (h.weightedScore >= 1.0 || h.streakDays > 0)
                    );
                    if (sealDaysLeft === 0 && !hotspot) return null;
                    return (
                      <div className="space-y-1">
                        {sealDaysLeft > 0 && (
                          <div className=" border border-red-500/55 bg-red-950/45 px-2.5 py-1.5 text-[10px] font-semibold text-red-200">
                            Behördlich versiegelt · noch {sealDaysLeft} T.
                          </div>
                        )}
                        {hotspot && (
                          <div
                            className={` border px-2.5 py-1.5 text-[10px] font-semibold ${
                              hotspot.weightedScore >= 3.0
                                ? 'border-red-500/50 bg-red-950/40 text-red-200'
                                : 'border-[var(--accent-brass)]/70 bg-amber-950/35 text-[var(--accent-brass)]'
                            }`}
                          >
                            {locationDetailsOpen
                              ? `Prüfungs-Schwerpunkt: Last ${hotspot.weightedScore.toFixed(1).replace('.', ',')}/3,0 · Quorum ${hotspot.streakDays}/5 T. (${hotspot.citedCount} Standorte)`
                              : 'Erhöhte Aufmerksamkeit der Behörden in dieser Region'}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Market Share Progress */}
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[var(--text-secondary)]">Marktanteil</span>
                      <span className="font-bold text-[var(--accent-brass)]">
                        {NUM_DEC1.format(selectedRegionState.marketShare)} %
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface-hover)]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all"
                        style={{ width: `${clamp(selectedRegionState.marketShare, 0, 100)}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <div className=" bg-[var(--bg-surface-recessed)] px-2 py-1.5">
                      <div className="text-[9px] text-[var(--text-secondary)]">Standorte</div>
                      <div className="font-bold text-[var(--text-primary)]">
                        {getRegionTotalFacilities(
                          selectedRegionState,
                          placedFacilities,
                          selectedRegion.id
                        )}
                      </div>
                    </div>
                    <div className=" bg-[var(--bg-surface-recessed)] px-2 py-1.5">
                      <div className="text-[9px] text-[var(--text-secondary)]">Tagesprofit</div>
                      <div
                        className={`font-bold ${
                          selectedRegionState.dailyProfitEur >= 0
                            ? 'text-[var(--status-success)]'
                            : 'text-red-400'
                        }`}
                      >
                        {formatSignedEur(selectedRegionState.dailyProfitEur)}
                      </div>
                    </div>
                    {locationDetailsOpen && (
                      <>
                        <div className=" bg-[var(--bg-surface-recessed)] px-2 py-1.5">
                          <div className="text-[9px] text-[var(--text-secondary)]">Versorgung</div>
                          <div
                            className={`font-bold ${
                              (selectedRegionState.hubSupplyRatio ?? 1) < 0.9
                                ? 'text-red-400'
                                : 'text-[var(--status-success)]'
                            }`}
                          >
                            {Math.round((selectedRegionState.hubSupplyRatio ?? 1) * 100)} %
                          </div>
                        </div>
                        <div className=" bg-[var(--bg-surface-recessed)] px-2 py-1.5">
                          <div className="text-[9px] text-[var(--text-secondary)]">Überschneidung</div>
                          <div
                            className={`font-bold ${
                              (selectedRegionState.cannibalizationPct ?? 0) > 25
                                ? 'text-orange-400'
                                : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {Math.round(selectedRegionState.cannibalizationPct ?? 0)} %
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Regional Price Multiplier Slider (0.70x - 1.60x) */}
                  {(() => {
                    const mult = selectedRegionState.priceMultiplier ?? 1.0;
                    const sentiment = getPriceSentiment(mult);
                    return (
                      <div
                        data-tour="region-price"
                        className=" border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2.5 py-2"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                            <Gauge className="h-3 w-3 text-[var(--accent-brass)]" />
                            Regions-Preis
                          </span>
                          <span className={`font-mono font-bold ${sentiment.colorClass}`}>
                            {mult.toFixed(2)}× · {sentiment.label}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.7}
                          max={1.6}
                          step={0.05}
                          value={mult}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            onSetRegionPrice?.(selectedRegion.id, val, false);
                          }}
                          onMouseUp={(e) => {
                            const val = parseFloat((e.target as HTMLInputElement).value);
                            onSetRegionPrice?.(selectedRegion.id, val, true);
                          }}
                          onTouchEnd={(e) => {
                            const val = parseFloat((e.target as HTMLInputElement).value);
                            onSetRegionPrice?.(selectedRegion.id, val, true);
                          }}
                          className="mt-1.5 h-1.5 w-full cursor-pointer appearance-none  bg-[var(--bg-surface-hover)] accent-amber-500"
                        />
                        <div className="mt-0.5 flex justify-between text-[9px] text-[var(--text-muted)]">
                          <span>0,70×</span>
                          <span>1,00×</span>
                          <span>1,60×</span>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Secret Regional Coup Button (ONLY visible once spc_exp_putsch unlocked!) */}
                  {state.unlockedNodes.includes('spc_exp_putsch') &&
                    selectedRegionState.regimeStatus !== 'coup' &&
                    onExecuteCoup && (
                      <button
                        type="button"
                        onClick={() => onExecuteCoup(selectedRegion.id)}
                        className="flex w-full items-center justify-center gap-1.5  border border-red-500/70 bg-red-600/20 px-3 py-2 text-xs font-bold text-red-200 transition hover:bg-red-600 hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Regierung stürzen (Suppen-Protektorat)
                      </button>
                    )}

                  {selectedRegionState.regimeStatus === 'coup' && (
                    <div className=" border border-red-500/45 bg-red-950/40 px-2.5 py-1.5 text-[10px] font-bold text-red-200">
                      Suppen-Protektorat aktiv · 0 % Steuer/Miete/Kontrolle
                    </div>
                  )}

                  {selectedRegionState.regimeStatus === 'embargo' && (
                    <div className=" border border-[var(--accent-brass)]/70 bg-amber-950/40 px-2.5 py-1.5 text-[10px] font-semibold text-[var(--accent-brass)]">
                      Handelsembargo aktiv ({selectedRegionState.embargoDaysLeft ?? 0} Tage)
                    </div>
                  )}

                  {/* Milestone Claim Button */}
                  {selectedRegionState.milestoneClaimable && (
                    <button
                      type="button"
                      onClick={() => onClaimMilestone(selectedRegion.id)}
                      className="flex w-full items-center justify-center gap-1.5  border border-[var(--accent-brass)] bg-[var(--accent-brass-soft)] px-3 py-2 text-xs font-bold text-[var(--accent-brass)] transition hover:bg-amber-500 hover:text-slate-950 cursor-pointer"
                    >
                      <Trophy className="h-3.5 w-3.5" />
                      Regions-Meilenstein einfordern
                    </button>
                  )}
                </div>

                {/* Regional Placed Facilities List */}
                {activeRegionFacilities.length > 0 && (
                  <div className=" border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] p-3">
                    <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-[var(--text-primary)]">
                      <span className="flex items-center gap-1">
                        <Activity className="h-3.5 w-3.5 text-[var(--accent-brass)]" />
                        Standorte ({activeRegionFacilities.length})
                      </span>
                    </div>
                    <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                      {activeRegionFacilities.slice(0, 20).map((f) => {
                        const rm = ROLE_META[f.role] ?? ROLE_META.retail;
                        const customName = state.facilityNames?.[f.id];
                        const specDef =
                          f.specialization && f.specialization !== 'none'
                            ? FACILITY_SPEC_MAP[f.specialization]
                            : null;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              jumpToFacility(f.id);
                            }}
                            className="flex w-full items-center justify-between gap-2  border border-[var(--border-subtle)] bg-[var(--bg-surface-recessed)] px-2 py-1.5 text-left transition hover:border-amber-500/40 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 text-[10px] font-bold text-[var(--text-primary)]">
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: specDef?.color ?? rm.color }}
                                />
                                <span className="truncate">
                                  {customName || FACILITY_TIER_LABELS[f.tierKey] || f.tierKey}
                                </span>
                              </div>
                              <div className="text-[9px] text-[var(--text-muted)]">
                                Vers. {Math.round(f.supplyRatio * 100)} %
                                {specDef ? ` · ${specDef.shortLabel}` : ''}
                                {f.sightingScore > 0
                                  ? ` · Ratten ${Math.round(f.sightingScore)}`
                                  : ''}
                              </div>
                            </div>
                            <span
                              className={`shrink-0 text-[10px] font-bold ${
                                f.dailyProfitEur >= 0 ? 'text-[var(--status-success)]' : 'text-red-400'
                              }`}
                            >
                              {formatSignedEur(f.dailyProfitEur)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
          </>
        );

        return (
          <>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 md:hidden">
              <DraggableBottomSheet
                compactRatio={0.4}
                expandedRatio={0.85}
                alwaysExpandable
                resetKey={regionSheetResetKey}
                expanded={mobileSheetExpanded}
                onExpandedChange={(next) => {
                  setMobileSheetExpanded(next);
                  setLocationDetailsOpen(next);
                }}
                className="pointer-events-auto"
              >
                {regionSheetContent}
              </DraggableBottomSheet>
            </div>
            <aside
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              className="hidden md:flex md:absolute md:right-3 md:top-3 md:bottom-3 md:z-30 md:w-[320px] md:flex-col md:overflow-hidden md:border md:border-[var(--border-subtle)] md:bg-[var(--bg-surface)] md:text-[var(--text-primary)] md:shadow-2xl"
            >
              {regionSheetContent}
            </aside>
          </>
        );
      })()}
    </div>
  );
};

export default WorldMap;
