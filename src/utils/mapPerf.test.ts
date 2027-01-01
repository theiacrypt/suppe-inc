import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSpatialStrokeChunks,
  clipClosedLoopToRect,
  computeTileZoomBucket,
  hasIntersectingStrokeChunk,
  simplifyClosedLoop,
  simplifyLoops,
  simplifyOpenPolyline,
  sortPendingTilesCenterOut,
  type WorldPolyLoop,
} from './mapPerf';

/** Standard ray-casting even-odd point-in-polygon check for unit testing clipClosedLoopToRect. */
function isPointInPolygonEvenOdd(px: number, py: number, coords: ArrayLike<number>): boolean {
  let inside = false;
  const n = coords.length >> 1;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = coords[i * 2];
    const yi = coords[i * 2 + 1];
    const xj = coords[j * 2];
    const yj = coords[j * 2 + 1];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

test('simplifyOpenPolyline preserves endpoints and removes collinear interior points', () => {
  const line = new Float32Array([0, 0, 1, 0.01, 2, -0.01, 3, 0, 4, 5, 5, 5, 6, 5]);
  const simp = simplifyOpenPolyline(line, 0.1);
  assert.equal(simp.length, 8); // (0,0), (3,0), (4,5), (6,5)
  assert.equal(simp[0], 0);
  assert.equal(simp[1], 0);
  assert.equal(simp[simp.length - 2], 6);
  assert.equal(simp[simp.length - 1], 5);
});

test('simplifyClosedLoop drastically reduces dense circle while keeping valid closed polygon', () => {
  const count = 200;
  const circle = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    circle[i * 2] = 50 + Math.cos(a) * 10;
    circle[i * 2 + 1] = 50 + Math.sin(a) * 10;
  }
  const simp = simplifyClosedLoop(circle, 0.25);
  assert.ok(simp.length >= 16 && simp.length < 80, `expected compact loop, got ${simp.length / 2} pts`);
  // Center must still be inside
  assert.equal(isPointInPolygonEvenOdd(50, 50, simp), true);
  assert.equal(isPointInPolygonEvenOdd(65, 50, simp), false);
});

test('simplifyLoops drops micro-islands below minSpan', () => {
  const loops: WorldPolyLoop[] = [
    { minX: 0, minY: 0, maxX: 0.2, maxY: 0.2, coords: new Float32Array([0, 0, 0.2, 0, 0.1, 0.2]) },
    { minX: 10, minY: 10, maxX: 20, maxY: 20, coords: new Float32Array([10, 10, 20, 10, 20, 20, 10, 20]) },
  ];
  const out = simplifyLoops(loops, 0.2, true, 0.5);
  assert.equal(out.length, 1);
  assert.equal(out[0].minX, 10);
});

test('buildSpatialStrokeChunks splits giant closed loop into small overlapping chunks', () => {
  const n = 200;
  const coords = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    coords[i * 2] = i * 2;
    coords[i * 2 + 1] = Math.sin(i * 0.1) * 5;
  }
  const loop: WorldPolyLoop = { minX: 0, minY: -5, maxX: 398, maxY: 5, coords };
  const chunks = buildSpatialStrokeChunks([loop], true, 40);
  assert.ok(chunks.length >= 5);
  // Querying near x=10 should only intersect 1-2 chunks, not all of them
  const hitting = chunks.filter((ch) => ch.maxX >= 5 && ch.minX <= 15);
  assert.ok(hitting.length <= 2, `expected <= 2 chunks near x=10, got ${hitting.length}`);
  assert.equal(hasIntersectingStrokeChunk(chunks, 5, 15, -10, 10, 1000), true);
  assert.equal(hasIntersectingStrokeChunk(chunks, 600, 700, -10, 10, 1000), false);
});

test('clipClosedLoopToRect preserves exact even-odd parity for non-convex C-shaped continent', () => {
  // Large C-shaped non-convex polygon spanning [0..100, 0..100]
  const poly = new Float32Array([
    10, 10, 90, 10, 90, 30, 35, 30, 35, 70, 90, 70, 90, 90, 10, 90,
  ]);
  // Clip to a sub-tile [25..65, 20..80]
  const clipped = clipClosedLoopToRect(poly, 25, 65, 20, 80);
  assert.ok(clipped !== null && clipped.length >= 6);

  // Verify parity matches original at a grid of interior test points
  for (let y = 22; y <= 78; y += 7) {
    for (let x = 27; x <= 63; x += 6) {
      const expected = isPointInPolygonEvenOdd(x, y, poly);
      const actual = isPointInPolygonEvenOdd(x, y, clipped);
      assert.equal(actual, expected, `parity mismatch at (${x}, ${y})`);
    }
  }
});

test('clipClosedLoopToRect returns null when polygon is completely outside rect', () => {
  const poly = new Float32Array([0, 0, 10, 0, 10, 10, 0, 10]);
  assert.equal(clipClosedLoopToRect(poly, 50, 60, 50, 60), null);
});

test('computeTileZoomBucket is stable across small wheel steps', () => {
  const b1 = computeTileZoomBucket(10.0);
  const b2 = computeTileZoomBucket(11.5);
  const b3 = computeTileZoomBucket(22.0);
  assert.equal(b1, b2);
  assert.notEqual(b1, b3);
});

test('sortPendingTilesCenterOut prioritizes in-viewport tiles closest to center', () => {
  const sorted = sortPendingTilesCenterOut([
    { tx: 0, ty: 0, inViewport: false, distSq: 1 },
    { tx: 3, ty: 3, inViewport: true, distSq: 12 },
    { tx: 2, ty: 2, inViewport: true, distSq: 2 },
    { tx: 4, ty: 4, inViewport: false, distSq: 0.5 },
  ]);
  assert.deepEqual(
    sorted.map((t) => `${t.tx},${t.ty}`),
    ['2,2', '3,3', '4,4', '0,0']
  );
});
