/**
 * Unified Equirectangular Map Projection (v4.0)
 * Completely decoupled from simulation tickrate so future real-time/long-run
 * game modes can reuse the exact same world map stack and zoom constants.
 */

export const MAP_ZOOM_CONFIG = {
  min: 0.5,
  max: 36.0,
  cityTier1: 1.8,
  cityTier2: 3.0,
} as const;

/** Render texture resolution (0.5° x 0.5°, matches NASA POWER monthly grid) */
export const TEX_W = 720;
export const TEX_H = 360;
export const TEX_SIZE = TEX_W * TEX_H; // 259,200 texels

/** Fast simulation grid resolution (1.0° x 1.0° = 64,800 cells) */
export const SIM_W = 360;
export const SIM_H = 180;
export const SIM_SIZE = SIM_W * SIM_H; // 64,800 cells

/** Base world vector space for SVG / Canvas overlay (4:3 Web Mercator covering ±79.4° lat) */
export const WORLD_W = 1000;
export const WORLD_H = 750;
export const MERCATOR_MAX_LAT = 79.4;

/** Converts latitude (deg) to Web Mercator world Y coordinate (matches d3.geoMercator). */
export function latToMercatorY(
  lat: number,
  width: number = WORLD_W,
  height: number = WORLD_H
): number {
  const scale = width / (2 * Math.PI);
  const clampedLat = Math.max(-MERCATOR_MAX_LAT, Math.min(MERCATOR_MAX_LAT, lat));
  return height / 2 - scale * Math.log(Math.tan(Math.PI / 4 + (clampedLat * Math.PI) / 360));
}

/** Converts Web Mercator world Y coordinate back to latitude (deg). */
export function mercatorYToLat(
  wy: number,
  width: number = WORLD_W,
  height: number = WORLD_H
): number {
  const scale = width / (2 * Math.PI);
  const mercN = (height / 2 - wy) / scale;
  return (2 * Math.atan(Math.exp(mercN)) - Math.PI / 2) * (180 / Math.PI);
}

export function lonLatToNorm(lon: number, lat: number): { u: number; v: number } {
  const u = (lon + 180) / 360;
  const v = (90 - lat) / 180;
  return { u, v };
}

export function normToLonLat(u: number, v: number): { lon: number; lat: number } {
  const lon = u * 360 - 180;
  const lat = 90 - v * 180;
  return { lon, lat };
}

export function lonLatToGrid(
  lon: number,
  lat: number,
  cols: number = SIM_W,
  rows: number = SIM_H
): { gx: number; gy: number } {
  const { u, v } = lonLatToNorm(lon, lat);
  const gx = Math.max(0, Math.min(cols - 1, Math.floor(u * cols)));
  const gy = Math.max(0, Math.min(rows - 1, Math.floor(v * rows)));
  return { gx, gy };
}

export function gridToLonLat(
  gx: number,
  gy: number,
  cols: number = SIM_W,
  rows: number = SIM_H
): { lon: number; lat: number } {
  const u = (gx + 0.5) / cols;
  const v = (gy + 0.5) / rows;
  return normToLonLat(u, v);
}

export function lonLatToWorldPx(
  lon: number,
  lat: number,
  width: number = WORLD_W,
  height: number = WORLD_H
): { wx: number; wy: number } {
  const wx = ((lon + 180) / 360) * width;
  const wy = latToMercatorY(lat, width, height);
  return { wx, wy };
}

export function worldPxToLonLat(
  wx: number,
  wy: number,
  width: number = WORLD_W,
  height: number = WORLD_H
): { lon: number; lat: number } {
  const lon = (wx / width) * 360 - 180;
  const lat = mercatorYToLat(wy, width, height);
  return { lon, lat };
}

export function haversineKm(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number
): number {
  const R = 6371;
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) *
      Math.cos(lat2 * toRad) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/**
 * Computes interpolated great-circle polyline points in (lon, lat)
 * splitting cleanly across the antimeridian (±180°) when needed.
 */
export function greatCircleSegments(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number,
  steps = 24
): Array<Array<{ lon: number; lat: number }>> {
  const toRad = Math.PI / 180;
  const toDeg = 180 / Math.PI;
  const phi1 = lat1 * toRad;
  const lam1 = lon1 * toRad;
  const phi2 = lat2 * toRad;
  const lam2 = lon2 * toRad;

  const sinP1 = Math.sin(phi1);
  const cosP1 = Math.cos(phi1);
  const sinP2 = Math.sin(phi2);
  const cosP2 = Math.cos(phi2);
  const dLam = lam2 - lam1;

  const cosDelta = Math.max(
    -1,
    Math.min(1, sinP1 * sinP2 + cosP1 * cosP2 * Math.cos(dLam))
  );
  const delta = Math.acos(cosDelta);

  if (delta < 1e-4) {
    return [[{ lon: lon1, lat: lat1 }, { lon: lon2, lat: lat2 }]];
  }

  const sinDelta = Math.sin(delta);
  const segments: Array<Array<{ lon: number; lat: number }>> = [[]];

  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const A = Math.sin((1 - f) * delta) / sinDelta;
    const B = Math.sin(f * delta) / sinDelta;
    const x = A * cosP1 * Math.cos(lam1) + B * cosP2 * Math.cos(lam2);
    const y = A * cosP1 * Math.sin(lam1) + B * cosP2 * Math.sin(lam2);
    const z = A * sinP1 + B * sinP2;
    const lat = Math.atan2(z, Math.sqrt(x * x + y * y)) * toDeg;
    const lon = Math.atan2(y, x) * toDeg;

    const currentSeg = segments[segments.length - 1];
    if (currentSeg.length > 0) {
      const prev = currentSeg[currentSeg.length - 1];
      if (Math.abs(lon - prev.lon) > 180) {
        segments.push([{ lon, lat }]);
        continue;
      }
    }
    currentSeg.push({ lon, lat });
  }

  return segments.filter((s) => s.length >= 2);
}

/**
 * Dynamic vertical-fill minimum scale so the world map ALWAYS fills at least
 * 100% of the viewport height (zero black space above Arctic / below Antarctica).
 */
export function computeMinMapScale(
  viewportHeight: number,
  mapWorldHeight: number = WORLD_H
): number {
  return Math.max(0.01, viewportHeight) / Math.max(1, mapWorldHeight);
}

/** Wrap any world X coordinate seamlessly into [0, worldWidth). */
export function wrapWorldX(wx: number, worldWidth: number = WORLD_W): number {
  return ((wx % worldWidth) + worldWidth) % worldWidth;
}

/**
 * Computes the shortest horizontal destination X for a route from x1 to x2
 * on a horizontally wrapped cylindrical world (e.g. Japan <-> US West Coast).
 */
export function computeWrappedRouteTargetX(
  x1: number,
  x2: number,
  worldWidth: number = WORLD_W
): number {
  let dx = x2 - x1;
  if (dx > worldWidth / 2) dx -= worldWidth;
  if (dx < -worldWidth / 2) dx += worldWidth;
  return x1 + dx;
}

/**
 * Returns all integer horizontal copy indices k covering [0, viewportWidth],
 * always including at least -1, 0, +1 (and widening automatically on ultrawide).
 */
export function computeVisibleWorldCopies(
  viewportWidth: number,
  worldLeftPx: number,
  pxPerWorldUnit: number,
  worldWidth: number = WORLD_W
): number[] {
  const copyWidthPx = Math.max(1, worldWidth * pxPerWorldUnit);
  const rawMin = Math.floor(-worldLeftPx / copyWidthPx);
  const rawMax = Math.floor((viewportWidth - worldLeftPx) / copyWidthPx);
  const minK = Math.min(-1, rawMin - 1);
  const maxK = Math.max(1, rawMax + 1);
  const out: number[] = [];
  for (let k = minK; k <= maxK; k++) {
    out.push(k);
  }
  return out;
}

