/**
 * Pure geometry simplification, spatial chunking, rectangle polygon clipping,
 * and tile-scheduling helpers for smooth 60fps WorldMap rendering.
 */

export interface WorldPolyLoop {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  coords: Float32Array; // interleaved [x0, y0, x1, y1, ...]
}

export interface SpatialStrokeChunk {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  coords: Float32Array; // interleaved open polyline [x0, y0, x1, y1, ...]
}

/** Perpendicular squared distance from point (px, py) to segment (ax, ay)-(bx, by). */
function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    const ex = px - ax;
    const ey = py - ay;
    return ex * ex + ey * ey;
  }
  let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  const ex = px - projX;
  const ey = py - projY;
  return ex * ex + ey * ey;
}

/**
 * Iterative (stack-safe) Douglas-Peucker simplification for an open polyline
 * stored as interleaved Float32Array `[x0, y0, x1, y1, ...]`.
 */
export function simplifyOpenPolyline(coords: Float32Array, tolerance: number): Float32Array {
  const n = coords.length >> 1;
  if (n <= 2 || tolerance <= 0) return coords;

  const tolSq = tolerance * tolerance;
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;

  const stackStart: number[] = [0];
  const stackEnd: number[] = [n - 1];

  while (stackStart.length > 0) {
    const s = stackStart.pop()!;
    const e = stackEnd.pop()!;
    if (e - s <= 1) continue;

    const ax = coords[s * 2];
    const ay = coords[s * 2 + 1];
    const bx = coords[e * 2];
    const by = coords[e * 2 + 1];

    let maxDistSq = -1;
    let maxIdx = -1;
    for (let i = s + 1; i < e; i++) {
      const dSq = pointToSegmentDistSq(coords[i * 2], coords[i * 2 + 1], ax, ay, bx, by);
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        maxIdx = i;
      }
    }

    if (maxDistSq > tolSq && maxIdx !== -1) {
      keep[maxIdx] = 1;
      stackStart.push(s, maxIdx);
      stackEnd.push(maxIdx, e);
    }
  }

  let keptCount = 0;
  for (let i = 0; i < n; i++) {
    if (keep[i]) keptCount++;
  }
  if (keptCount === n) return coords;

  const out = new Float32Array(keptCount * 2);
  let w = 0;
  for (let i = 0; i < n; i++) {
    if (keep[i]) {
      out[w++] = coords[i * 2];
      out[w++] = coords[i * 2 + 1];
    }
  }
  return out;
}

/**
 * Simplifies a closed polygon loop symmetrically by splitting at the vertex
 * farthest from vertex 0 and running Douglas-Peucker on both halves.
 */
export function simplifyClosedLoop(coords: Float32Array, tolerance: number): Float32Array {
  const n = coords.length >> 1;
  if (n <= 4 || tolerance <= 0) return coords;

  const x0 = coords[0];
  const y0 = coords[1];
  let splitIdx = n >> 1;
  let maxDistSq = -1;
  for (let i = 1; i < n; i++) {
    const dx = coords[i * 2] - x0;
    const dy = coords[i * 2 + 1] - y0;
    const dSq = dx * dx + dy * dy;
    if (dSq > maxDistSq) {
      maxDistSq = dSq;
      splitIdx = i;
    }
  }

  // First half: [0 .. splitIdx]
  const firstLen = splitIdx + 1;
  const first = new Float32Array(firstLen * 2);
  first.set(coords.subarray(0, firstLen * 2));
  const simpFirst = simplifyOpenPolyline(first, tolerance);

  // Second half: [splitIdx .. n-1, 0]
  const secondLen = n - splitIdx + 1;
  const second = new Float32Array(secondLen * 2);
  second.set(coords.subarray(splitIdx * 2, n * 2));
  second[(secondLen - 1) * 2] = x0;
  second[(secondLen - 1) * 2 + 1] = y0;
  const simpSecond = simplifyOpenPolyline(second, tolerance);

  const fPts = simpFirst.length >> 1;
  const sPts = simpSecond.length >> 1;
  // Drop duplicated split vertex and closing vertex 0
  const totalPts = Math.max(3, fPts + Math.max(0, sPts - 2));
  if (fPts + sPts - 2 < 3) {
    // Preserve at least a valid triangle
    const tri = new Float32Array(6);
    tri[0] = coords[0];
    tri[1] = coords[1];
    tri[2] = coords[splitIdx * 2];
    tri[3] = coords[splitIdx * 2 + 1];
    const third = Math.min(n - 1, Math.max(1, splitIdx >> 1));
    tri[4] = coords[third * 2];
    tri[5] = coords[third * 2 + 1];
    return tri;
  }

  const out = new Float32Array(totalPts * 2);
  out.set(simpFirst, 0);
  if (sPts > 2) {
    out.set(simpSecond.subarray(2, (sPts - 1) * 2), fPts * 2);
  }
  return out;
}

/**
 * Simplifies an array of loops or open polylines, optionally discarding
 * sub-pixel micro-features smaller than `minSpan`.
 */
export function simplifyLoops(
  loops: ReadonlyArray<WorldPolyLoop>,
  tolerance: number,
  isClosed: boolean,
  minSpan = 0
): WorldPolyLoop[] {
  const out: WorldPolyLoop[] = [];
  for (let i = 0; i < loops.length; i++) {
    const lp = loops[i];
    if (minSpan > 0 && lp.maxX - lp.minX < minSpan && lp.maxY - lp.minY < minSpan) {
      continue;
    }
    const simplified = isClosed
      ? simplifyClosedLoop(lp.coords, tolerance)
      : simplifyOpenPolyline(lp.coords, tolerance);
    if (simplified.length < (isClosed ? 6 : 4)) continue;
    out.push({
      minX: lp.minX,
      minY: lp.minY,
      maxX: lp.maxX,
      maxY: lp.maxY,
      coords: simplified,
    });
  }
  return out;
}

/**
 * Splits long loops or polylines into small spatial chunks (e.g. 40 vertices each)
 * with tight per-chunk AABBs so tile/viewport strokes skip 99% of offscreen vertices
 * even inside giant continental loops like Eurasia+Africa.
 */
export function buildSpatialStrokeChunks(
  loops: ReadonlyArray<WorldPolyLoop>,
  isClosed: boolean,
  maxVertsPerChunk = 40
): SpatialStrokeChunk[] {
  const chunks: SpatialStrokeChunk[] = [];
  const step = Math.max(2, maxVertsPerChunk - 1);

  for (let i = 0; i < loops.length; i++) {
    const lp = loops[i];
    const c = lp.coords;
    const n = c.length >> 1;
    if (n < 2) continue;

    const totalSegVerts = isClosed ? n + 1 : n;
    if (totalSegVerts <= maxVertsPerChunk) {
      if (!isClosed) {
        chunks.push({
          minX: lp.minX,
          minY: lp.minY,
          maxX: lp.maxX,
          maxY: lp.maxY,
          coords: c,
        });
      } else {
        const closed = new Float32Array((n + 1) * 2);
        closed.set(c);
        closed[n * 2] = c[0];
        closed[n * 2 + 1] = c[1];
        chunks.push({
          minX: lp.minX,
          minY: lp.minY,
          maxX: lp.maxX,
          maxY: lp.maxY,
          coords: closed,
        });
      }
      continue;
    }

    for (let start = 0; start < totalSegVerts - 1; start += step) {
      const end = Math.min(totalSegVerts - 1, start + step);
      const count = end - start + 1;
      const buf = new Float32Array(count * 2);
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      for (let k = 0; k < count; k++) {
        const srcIdx = (start + k) % n;
        const x = c[srcIdx * 2];
        const y = c[srcIdx * 2 + 1];
        buf[k * 2] = x;
        buf[k * 2 + 1] = y;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }

      chunks.push({ minX, minY, maxX, maxY, coords: buf });
    }
  }

  return chunks;
}

/** Fast test: returns true if ANY spatial chunk intersects the world rect (wrap-aware). */
export function hasIntersectingStrokeChunk(
  chunks: ReadonlyArray<SpatialStrokeChunk>,
  minWx: number,
  maxWx: number,
  minWy: number,
  maxWy: number,
  worldW: number
): boolean {
  const offsets =
    minWx < 0 && maxWx > worldW
      ? [-worldW, 0, worldW]
      : minWx < 0
      ? [-worldW, 0]
      : maxWx > worldW
      ? [0, worldW]
      : [0];
  for (let oi = 0; oi < offsets.length; oi++) {
    const ox = offsets[oi];
    const qMin = minWx - ox;
    const qMax = maxWx - ox;
    for (let i = 0; i < chunks.length; i++) {
      const ch = chunks[i];
      if (ch.maxX >= qMin && ch.minX <= qMax && ch.maxY >= minWy && ch.minY <= maxWy) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Sutherland-Hodgman polygon clipping of a closed interleaved `[x0, y0, ...]` loop
 * against an axis-aligned rectangle `[minX, maxX, minY, maxY]`.
 * Preserves exact even-odd fill parity for every point strictly inside the rectangle!
 */
export function clipClosedLoopToRect(
  coords: Float32Array,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): number[] | null {
  const n = coords.length >> 1;
  if (n < 3) return null;

  let cur: number[] = new Array(coords.length);
  for (let i = 0; i < coords.length; i++) cur[i] = coords[i];

  // 4 half-plane clip passes: 0=left(x>=minX), 1=right(x<=maxX), 2=top(y>=minY), 3=bottom(y<=maxY)
  for (let edge = 0; edge < 4; edge++) {
    const len = cur.length;
    if (len < 6) return null;
    const next: number[] = [];

    let sx = cur[len - 2];
    let sy = cur[len - 1];
    let sIn =
      edge === 0
        ? sx >= minX
        : edge === 1
        ? sx <= maxX
        : edge === 2
        ? sy >= minY
        : sy <= maxY;

    for (let i = 0; i < len; i += 2) {
      const ex = cur[i];
      const ey = cur[i + 1];
      const eIn =
        edge === 0
          ? ex >= minX
          : edge === 1
          ? ex <= maxX
          : edge === 2
          ? ey >= minY
          : ey <= maxY;

      if (eIn !== sIn) {
        let ix: number;
        let iy: number;
        if (edge === 0) {
          const t = (minX - sx) / (ex - sx || 1e-12);
          ix = minX;
          iy = sy + t * (ey - sy);
        } else if (edge === 1) {
          const t = (maxX - sx) / (ex - sx || 1e-12);
          ix = maxX;
          iy = sy + t * (ey - sy);
        } else if (edge === 2) {
          const t = (minY - sy) / (ey - sy || 1e-12);
          ix = sx + t * (ex - sx);
          iy = minY;
        } else {
          const t = (maxY - sy) / (ey - sy || 1e-12);
          ix = sx + t * (ex - sx);
          iy = maxY;
        }
        next.push(ix, iy);
      }
      if (eIn) {
        next.push(ex, ey);
      }
      sx = ex;
      sy = ey;
      sIn = eIn;
    }

    cur = next;
  }

  return cur.length >= 6 ? cur : null;
}

/**
 * Computes a coarse zoom bucket index so wheel scrolling does not wipe the
 * terrain tile cache on every notch (default step = 1.85× per bucket).
 */
export function computeTileZoomBucket(pxPerWorld: number, bucketStep = 1.85): number {
  return Math.round(Math.log(Math.max(0.1, pxPerWorld)) / Math.log(bucketStep));
}

export interface PendingTileRequest {
  tx: number;
  ty: number;
  inViewport: boolean;
  distSq: number;
}

/**
 * Orders missing terrain tiles so visible viewport tiles closest to screen
 * center render first, followed by pan-bleed margin tiles.
 */
export function sortPendingTilesCenterOut<T extends PendingTileRequest>(tiles: T[]): T[] {
  return tiles.sort((a, b) => {
    if (a.inViewport !== b.inViewport) return a.inViewport ? -1 : 1;
    return a.distSq - b.distSq;
  });
}
