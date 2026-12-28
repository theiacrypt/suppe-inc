/**
 * Procedural Unified-Palette 64×64 Pixel-Art Building Sprite Generator (Suppe Inc. v5.0)
 *
 * Uses built-in `node:zlib` (zero extra npm dependencies) to write crisp,
 * exact 64×64 RGBA PNG sprites with transparent backgrounds:
 *   - 22 Base Building Sprites: public/buildings/<tierKey>.png
 *   - 28 Reactive Overlay Layers: public/buildings/overlays/<overlayId>.png
 *       (7 Rezept + 4 Infrastruktur + 4 Specials + 6 Roles + 7 Modules)
 *
 * Visual style:
 *   - Unified 32-color Suppe Inc. pixel palette
 *   - Crisp 1px dark-ink outline (#0f172a)
 *   - Consistent 3/4 isometric view, warm top-left key light / cool bottom-right shadow
 *   - Ground footprint sits cleanly at y = 38..58 inside pointy-top hex tile
 *   - Roof/tower extends up into y = 8..40 for crisp 2.5D pop-out depth
 *
 * Run with: npx tsx scripts/generateBuildingSprites.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const W = 64;
const H = 64;

// ─── Unified 32-Color Suppe Inc. Pixel Palette ─────────────────────────────
const P = {
  // Ink & Neutrals
  ink: '#0f172a',
  shadow: '#1e293b',
  slateD: '#334155',
  slateM: '#64748b',
  slateL: '#94a3b8',
  slateHi: '#cbd5e1',
  cream: '#f8fafc',
  warmWall: '#efe4d0',
  warmWallD: '#c9b79c',
  woodD: '#5b3a29',
  woodM: '#8c5a3c',
  woodL: '#b97f54',
  // Warm Gastro & Soup Accent
  amberD: '#b45309',
  amberM: '#f59e0b',
  amberL: '#fcd34d',
  redD: '#991b1b',
  redM: '#dc2626',
  redL: '#f87171',
  orangeM: '#ea580c',
  orangeL: '#fb923c',
  // Cool / Tech / Cold
  cyanD: '#0e7490',
  cyanM: '#06b6d4',
  cyanL: '#67e8f9',
  blueD: '#1e40af',
  blueM: '#3b82f6',
  blueL: '#93c5fd',
  // Nature / Bio / Military
  greenD: '#166534',
  greenM: '#10b981',
  greenL: '#6ee7b7',
  oliveD: '#3f6212',
  oliveM: '#65a30d',
  oliveL: '#a3e635',
  // Mystic / Media
  purpleD: '#6b21a8',
  purpleM: '#a855f7',
  purpleL: '#d8b4fe',
  pinkM: '#ec4899',
  pinkL: '#f9a8d4',
  glass: '#bae6fd',
  gold: '#fde047',
} as const;

type RGBA = readonly [number, number, number, number];

function hexToRgba(hex: string, alpha = 255): RGBA {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return [r, g, b, alpha];
}

// ─── Minimal PNG Encoder (node:zlib + CRC32) ────────────────────────────────
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Buffer {
  const typeBytes = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const combined = new Uint8Array(typeBytes.length + data.length);
  combined.set(typeBytes, 0);
  combined.set(data, typeBytes.length);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBytes, Buffer.from(data), crcBuf]);
}

function encodePngRgba(pixels: Uint8Array, w = W, h = H): Buffer {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0; // filter type 0 (None)
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', new Uint8Array(0)),
  ]);
}

// ─── Crisp Pixel Canvas Helpers ────────────────────────────────────────────
class PixelCanvas {
  data: Uint8Array;
  constructor() {
    this.data = new Uint8Array(W * H * 4);
  }

  set(x: number, y: number, hex: string, alpha = 255): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= W || iy < 0 || iy >= H) return;
    const [r, g, b, a] = hexToRgba(hex, alpha);
    const i = (iy * W + ix) * 4;
    if (a === 255 || this.data[i + 3] === 0) {
      this.data[i] = r;
      this.data[i + 1] = g;
      this.data[i + 2] = b;
      this.data[i + 3] = a;
    } else {
      const f = a / 255;
      const inv = 1 - f;
      this.data[i] = Math.round(r * f + this.data[i] * inv);
      this.data[i + 1] = Math.round(g * f + this.data[i + 1] * inv);
      this.data[i + 2] = Math.round(b * f + this.data[i + 2] * inv);
      this.data[i + 3] = Math.min(255, Math.round(a + this.data[i + 3] * inv));
    }
  }

  rect(x: number, y: number, w: number, h: number, hex: string, alpha = 255): void {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.set(x + dx, y + dy, hex, alpha);
      }
    }
  }

  outlineRect(x: number, y: number, w: number, h: number, fillHex: string, edgeHex: string = P.ink): void {
    this.rect(x, y, w, h, fillHex);
    for (let dx = 0; dx < w; dx++) {
      this.set(x + dx, y, edgeHex);
      this.set(x + dx, y + h - 1, edgeHex);
    }
    for (let dy = 0; dy < h; dy++) {
      this.set(x, y + dy, edgeHex);
      this.set(x + w - 1, y + dy, edgeHex);
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, hex: string, alpha = 255): void {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const sx = ix0 < ix1 ? 1 : -1;
    const dy = -Math.abs(iy1 - iy0);
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      this.set(ix0, iy0, hex, alpha);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  circle(cx: number, cy: number, r: number, hex: string, alpha = 255): void {
    const r2 = r * r;
    for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) {
      for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
        if (dx * dx + dy * dy <= r2) {
          this.set(cx + dx, cy + dy, hex, alpha);
        }
      }
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, hex: string, alpha = 255): void {
    for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) {
      for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
        const nx = dx / Math.max(0.5, rx);
        const ny = dy / Math.max(0.5, ry);
        if (nx * nx + ny * ny <= 1) {
          this.set(cx + dx, cy + dy, hex, alpha);
        }
      }
    }
  }

  /** Draw a 3/4 isometric rectangular prism with top, left (lit), and right (shaded) faces. */
  isoBox(
    cx: number,
    baseY: number,
    hw: number,
    hd: number,
    height: number,
    topHex: string,
    leftHex: string,
    rightHex: string
  ): void {
    // Ground diamond center = (cx, baseY - hd)
    const cy = baseY - hd;
    const topY = cy - height;

    // Fill left face
    this.fillPoly(
      [
        [cx - hw, topY],
        [cx, topY + hd],
        [cx, baseY],
        [cx - hw, baseY - hd],
      ],
      leftHex
    );
    // Fill right face
    this.fillPoly(
      [
        [cx, topY + hd],
        [cx + hw, topY],
        [cx + hw, baseY - hd],
        [cx, baseY],
      ],
      rightHex
    );
    // Fill top face
    this.fillPoly(
      [
        [cx, topY - hd],
        [cx + hw, topY],
        [cx, topY + hd],
        [cx - hw, topY],
      ],
      topHex
    );
    // Crisp interior highlight ridge
    this.line(cx - hw + 1, topY, cx, topY + hd - 1, P.cream, 70);
  }

  fillPoly(pts: Array<[number, number]>, hex: string, alpha = 255): void {
    let minY = H;
    let maxY = 0;
    for (const [, y] of pts) {
      if (y < minY) minY = Math.floor(y);
      if (y > maxY) maxY = Math.ceil(y);
    }
    minY = Math.max(0, minY);
    maxY = Math.min(H - 1, maxY);
    for (let y = minY; y <= maxY; y++) {
      const hits: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[(i + 1) % pts.length];
        if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
          hits.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
        }
      }
      hits.sort((a, b) => a - b);
      for (let i = 0; i + 1 < hits.length; i += 2) {
        const xa = Math.max(0, Math.round(hits[i]));
        const xb = Math.min(W - 1, Math.round(hits[i + 1]));
        for (let x = xa; x <= xb; x++) {
          this.set(x, y, hex, alpha);
        }
      }
    }
  }

  /** Ground shadow oval placed cleanly beneath buildings */
  shadow(cx = 32, cy = 53, rx = 18, ry = 6): void {
    this.ellipse(cx, cy, rx, ry, P.ink, 95);
  }

  /** Adds a crisp 1px dark-ink outline around all opaque pixels */
  applyOutline(outlineHex = P.ink): void {
    const src = new Uint8Array(this.data);
    const [or, og, ob] = hexToRgba(outlineHex);
    const isOpaque = (x: number, y: number) => {
      if (x < 0 || x >= W || y < 0 || y >= H) return false;
      return src[(y * W + x) * 4 + 3] > 180;
    };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (src[i + 3] > 180) continue;
        if (
          isOpaque(x - 1, y) ||
          isOpaque(x + 1, y) ||
          isOpaque(x, y - 1) ||
          isOpaque(x, y + 1)
        ) {
          this.data[i] = or;
          this.data[i + 1] = og;
          this.data[i + 2] = ob;
          this.data[i + 3] = 255;
        }
      }
    }
  }

  /** Adds warm soup pot icon / window details */
  soupPot(cx: number, cy: number, brothHex: string = P.amberL): void {
    this.ellipse(cx, cy + 2, 4, 2, P.slateD);
    this.rect(cx - 4, cy - 1, 8, 3, P.slateM);
    this.ellipse(cx, cy - 1, 4, 2, brothHex);
  }

  save(outPath: string): void {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, encodePngRgba(this.data));
  }
}

// ─── 22 Base Building Sprite Drawers (64×64, unified style) ────────────────

function drawBaseBuildings(outDir: string): string[] {
  const created: string[] = [];
  const make = (name: string, fn: (c: PixelCanvas) => void, addShadow = true, rx = 18, ry = 6) => {
    const c = new PixelCanvas();
    if (addShadow) c.shadow(32, 53, rx, ry);
    fn(c);
    c.applyOutline(P.ink);
    c.save(path.join(outDir, `${name}.png`));
    created.push(name);
  };

  // 1. Suppenstand (charming striped wooden kiosk with bubbling soup pot)
  make('stand', (c) => {
    c.isoBox(32, 53, 13, 6, 9, P.woodL, P.woodM, P.woodD);
    // Support posts
    c.rect(20, 31, 2, 16, P.woodD);
    c.rect(42, 31, 2, 16, P.woodD);
    c.rect(31, 35, 2, 17, P.woodD);
    // Counter soup pot
    c.soupPot(28, 41, P.amberL);
    c.soupPot(37, 41, P.orangeL);
    // Striped amber/cream awning
    for (let x = 18; x <= 45; x++) {
      const stripe = Math.floor((x - 18) / 4) % 2 === 0;
      const col = stripe ? P.amberM : P.cream;
      const colD = stripe ? P.amberD : P.warmWallD;
      c.rect(x, 26, 1, 7, col);
      c.rect(x, 33, 1, 2, colD);
    }
    c.fillPoly(
      [
        [32, 20],
        [46, 26],
        [32, 31],
        [18, 26],
      ],
      P.amberM
    );
    for (let i = 0; i < 6; i++) {
      c.line(20 + i * 4, 26, 32 + (i - 2) * 2, 22 + (i % 2), P.cream);
    }
    // Small roof sign
    c.rect(27, 17, 10, 4, P.woodD);
    c.rect(28, 18, 8, 2, P.gold);
  }, true, 16, 5);

  // 2. Dreirad (cargo soup trike with umbrella)
  make('dreirad', (c) => {
    // Wheels
    c.circle(23, 50, 4, P.slateD);
    c.circle(23, 50, 2, P.slateL);
    c.circle(40, 49, 4, P.slateD);
    c.circle(40, 49, 2, P.slateL);
    // Frame & cargo box
    c.line(23, 50, 35, 46, P.slateM);
    c.isoBox(33, 47, 11, 5, 8, P.amberL, P.amberM, P.amberD);
    c.soupPot(32, 38, P.cream);
    // Handlebars & seat
    c.rect(21, 41, 3, 2, P.woodD);
    c.line(24, 42, 25, 47, P.slateL);
    // Umbrella pole & red/cream canopy
    c.rect(34, 23, 2, 16, P.slateHi);
    c.fillPoly(
      [
        [35, 19],
        [49, 27],
        [35, 31],
        [21, 27],
      ],
      P.redM
    );
    c.fillPoly(
      [
        [35, 19],
        [42, 23],
        [35, 31],
        [28, 23],
      ],
      P.cream
    );
  }, true, 15, 5);

  // 3. Food-Truck (retro rounded soup van with serving hatch)
  make('foodtruck', (c) => {
    c.isoBox(33, 51, 16, 7, 13, P.cream, P.amberM, P.amberD);
    // Cab front
    c.isoBox(21, 52, 6, 4, 8, P.slateHi, P.redM, P.redD);
    c.rect(17, 42, 6, 4, P.glass);
    // Serving window on side
    c.rect(29, 38, 12, 6, P.shadow);
    c.rect(30, 39, 10, 4, P.glass, 180);
    // Awning flap
    c.rect(28, 35, 14, 3, P.redM);
    // Roof vent & giant bowl mascot
    c.soupPot(36, 28, P.orangeL);
    // Wheels
    c.circle(23, 52, 4, P.slateD);
    c.circle(23, 52, 2, P.slateHi);
    c.circle(42, 50, 4, P.slateD);
    c.circle(42, 50, 2, P.slateHi);
  }, true, 19, 6);

  // 4. Eck-Bistro (cozy European corner building with terrace & striped awning)
  make('bistro', (c) => {
    c.isoBox(32, 54, 15, 7, 19, P.redD, P.warmWall, P.warmWallD);
    // Pitched slate roof
    c.fillPoly(
      [
        [32, 16],
        [48, 27],
        [32, 34],
        [16, 27],
      ],
      P.slateD
    );
    c.line(32, 16, 32, 34, P.slateM);
    // Windows upper floor
    c.rect(22, 34, 4, 5, P.glass);
    c.rect(28, 37, 4, 5, P.glass);
    c.rect(38, 36, 4, 5, P.blueL, 180);
    // Red/cream awning lower floor
    c.fillPoly(
      [
        [18, 41],
        [32, 47],
        [32, 50],
        [18, 44],
      ],
      P.redM
    );
    c.fillPoly(
      [
        [32, 47],
        [46, 41],
        [46, 44],
        [32, 50],
      ],
      P.redD
    );
    // Glowing shop door
    c.rect(23, 45, 5, 7, P.amberL);
    // Chimney
    c.rect(38, 17, 4, 7, P.woodD);
    // Little café umbrella in front
    c.ellipse(17, 51, 4, 2, P.amberM);
  }, true, 19, 6);

  // 5. Suppen-Diner (chrome retro American diner with glowing neon sign)
  make('diner', (c) => {
    c.isoBox(32, 53, 18, 8, 12, P.slateHi, P.slateL, P.slateM);
    // Teal/amber trim stripe
    c.line(14, 41, 32, 49, P.redM);
    c.line(14, 42, 32, 50, P.amberL);
    c.line(32, 49, 50, 41, P.redD);
    c.line(32, 50, 50, 42, P.amberM);
    // Curved chrome roof sheen
    c.fillPoly(
      [
        [32, 27],
        [49, 34],
        [32, 41],
        [15, 34],
      ],
      P.cream
    );
    // Wide diner windows
    c.rect(18, 40, 10, 5, P.amberL);
    c.rect(36, 40, 10, 5, P.glass);
    // Iconic rooftop neon pylon
    c.rect(29, 13, 3, 19, P.slateM);
    c.outlineRect(24, 10, 16, 8, P.redM);
    c.rect(26, 12, 12, 4, P.gold);
  }, true, 21, 7);

  // 6. Flagship (prestigious multi-story glass & gold restaurant tower)
  make('flagship', (c) => {
    c.isoBox(32, 55, 17, 8, 22, P.slateD, P.warmWall, P.warmWallD);
    // Upper recessed glass pavilion
    c.isoBox(32, 34, 13, 6, 11, P.amberM, P.cyanM, P.cyanD);
    // Golden crown trim
    c.line(15, 33, 32, 41, P.gold);
    c.line(32, 41, 49, 33, P.amberM);
    c.line(19, 23, 32, 29, P.gold);
    // Glass facade columns
    for (const wx of [20, 26, 36, 42]) {
      c.rect(wx, 37, 3, 11, P.glass);
    }
    // Grand entrance arch
    c.rect(29, 46, 6, 8, P.amberL);
    // Golden rooftop emblem (bowl + star)
    c.soupPot(32, 14, P.gold);
  }, true, 20, 7);

  // 7. Drive-Thru (futuristic dual-lane arch pavilion)
  make('drivethru', (c) => {
    // Asphalt pad
    c.fillPoly(
      [
        [32, 39],
        [54, 49],
        [32, 58],
        [10, 49],
      ],
      P.slateD
    );
    // Drive lane stripes
    c.line(16, 49, 30, 43, P.amberL);
    c.line(34, 54, 48, 48, P.amberL);
    // Main booth
    c.isoBox(32, 48, 12, 5, 12, P.amberM, P.cream, P.slateHi);
    // Sweeping canopy wings
    c.fillPoly(
      [
        [32, 22],
        [52, 31],
        [32, 39],
        [12, 31],
      ],
      P.redM
    );
    c.fillPoly(
      [
        [32, 24],
        [48, 31],
        [32, 37],
        [16, 31],
      ],
      P.amberM
    );
    // Support pillars
    c.rect(15, 31, 3, 16, P.slateM);
    c.rect(46, 31, 3, 16, P.slateM);
    c.rect(26, 37, 12, 4, P.glass);
    c.soupPot(32, 19, P.gold);
  }, true, 22, 7);

  // 8. Mega-Kuppel (monumental glass & gold geodesic soup dome)
  make('megakuppel', (c) => {
    // Monumental podium
    c.isoBox(32, 56, 21, 9, 6, P.slateHi, P.slateM, P.slateD);
    // Geodesic dome
    c.ellipse(32, 42, 19, 17, P.cyanD);
    c.ellipse(31, 40, 17, 15, P.cyanM);
    c.ellipse(27, 34, 11, 9, P.glass);
    // Golden geodesic ribs
    c.ellipse(32, 43, 19, 6, P.amberM, 180);
    c.line(32, 23, 32, 50, P.gold);
    c.line(20, 32, 44, 48, P.gold, 190);
    c.line(44, 32, 20, 48, P.gold, 190);
    // Entrance portal
    c.outlineRect(27, 46, 10, 9, P.amberM);
    c.rect(29, 48, 6, 6, P.gold);
    // Glowing spire
    c.rect(31, 13, 2, 12, P.gold);
    c.circle(32, 12, 3, P.amberL);
  }, true, 23, 8);

  // 9. Zentralküche (regional logistics hub with silos & loading bay)
  make('zentralkueche', (c) => {
    c.isoBox(34, 54, 16, 7, 14, P.slateL, P.slateHi, P.slateM);
    // Twin stainless soup silos
    c.rect(16, 26, 8, 22, P.slateHi);
    c.rect(20, 26, 4, 22, P.slateM);
    c.ellipse(20, 26, 4, 2, P.cream);
    c.rect(24, 23, 8, 21, P.slateHi);
    c.rect(28, 23, 4, 21, P.slateM);
    c.ellipse(28, 23, 4, 2, P.cream);
    // Loading dock doors
    c.rect(33, 44, 6, 7, P.shadow);
    c.rect(41, 41, 6, 7, P.shadow);
    c.rect(34, 45, 4, 4, P.amberM);
    // Amber hub stripe
    c.line(18, 39, 34, 47, P.amberM);
    c.line(34, 47, 50, 39, P.amberD);
    // Small chimney
    c.rect(42, 21, 3, 14, P.slateD);
  }, true, 21, 7);

  // 10. Großküche (massive automated industrial mega-hub)
  make('grosskueche', (c) => {
    c.isoBox(33, 55, 21, 9, 17, P.slateM, P.slateHi, P.slateD);
    // Sawtooth industrial roof ridges
    for (let i = 0; i < 3; i++) {
      const rx = 20 + i * 7;
      c.fillPoly(
        [
          [rx, 30 - i],
          [rx + 6, 26 - i],
          [rx + 6, 34 - i],
        ],
        P.cyanL
      );
    }
    // Giant copper/steel tanks
    c.rect(12, 28, 8, 22, P.amberM);
    c.ellipse(16, 28, 4, 2, P.gold);
    // Tall smokestacks
    c.rect(41, 12, 4, 24, P.slateD);
    c.rect(42, 12, 2, 24, P.slateM);
    c.rect(41, 15, 4, 3, P.redM);
    c.rect(47, 15, 4, 22, P.slateD);
    c.rect(47, 18, 4, 3, P.amberM);
    // Bays
    c.rect(24, 46, 7, 7, P.shadow);
    c.rect(33, 46, 7, 7, P.shadow);
    c.rect(42, 43, 6, 7, P.amberL);
  }, true, 23, 8);

  // 11. Tarn-Waschsalon (unassuming pastel laundromat with secret back door)
  make('waschsalon', (c) => {
    c.isoBox(32, 53, 14, 7, 14, P.blueL, P.cream, P.slateHi);
    // Classic washing machine porthole windows
    for (const wx of [22, 27]) {
      c.circle(wx, 44, 3, P.slateM);
      c.circle(wx, 44, 2, P.cyanL);
    }
    // Awning
    c.rect(18, 36, 14, 3, P.blueM);
    // Neon roof sign
    c.outlineRect(22, 22, 20, 7, P.pinkM);
    c.rect(24, 24, 16, 3, P.cyanL);
    // Secret glowing red side door
    c.rect(38, 44, 5, 7, P.redD);
    c.set(42, 47, P.gold);
    c.circle(40, 41, 2, P.redL);
  }, true, 18, 6);

  // 12. Feldküche (military olive soup tent & trailer)
  make('feldkueche', (c) => {
    c.fillPoly(
      [
        [32, 26],
        [49, 39],
        [32, 51],
        [15, 39],
      ],
      P.oliveM
    );
    c.isoBox(32, 53, 14, 6, 9, P.oliveM, P.oliveL, P.oliveD);
    c.rect(26, 44, 5, 7, P.shadow);
    c.rect(36, 20, 3, 14, P.slateD);
    // White cross / ration emblem
    c.rect(21, 35, 5, 2, P.cream);
    c.rect(23, 33, 2, 6, P.cream);
  }, true, 19, 6);

  // 13. Kaserne (reinforced military mess hall)
  make('kaserne', (c) => {
    c.isoBox(32, 54, 17, 8, 16, P.oliveD, P.oliveM, P.shadow);
    c.rect(19, 41, 10, 4, P.shadow);
    c.rect(35, 41, 10, 4, P.shadow);
    // Watchtower corner
    c.isoBox(43, 38, 6, 3, 12, P.oliveL, P.oliveM, P.oliveD);
    c.rect(40, 22, 6, 3, P.amberL);
    // Flag
    c.rect(20, 18, 2, 18, P.slateHi);
    c.rect(22, 19, 7, 4, P.oliveL);
  }, true, 21, 7);

  // 14. Bunker-Hub (heavy concrete underground silo entrance)
  make('bunker', (c) => {
    c.isoBox(32, 55, 19, 9, 10, P.slateM, P.slateL, P.slateD);
    // Sloped armored dome
    c.ellipse(32, 42, 16, 8, P.slateD);
    c.ellipse(32, 40, 12, 6, P.slateM);
    // Heavy blast doors
    c.outlineRect(26, 45, 12, 9, P.shadow);
    c.rect(28, 46, 8, 2, P.amberM);
    c.rect(28, 50, 8, 2, P.amberM);
    // Radar dish on top
    c.rect(31, 24, 2, 12, P.slateHi);
    c.line(25, 22, 39, 28, P.oliveL);
    c.circle(32, 23, 2, P.redL);
  }, true, 21, 7);

  // 15. Tempel-Filiale (serene violet-and-gold wellness soup pagoda)
  make('tempel', (c) => {
    c.isoBox(32, 55, 16, 7, 10, P.warmWall, P.cream, P.warmWallD);
    // Tier 1 pagoda roof
    c.fillPoly(
      [
        [32, 31],
        [52, 41],
        [32, 47],
        [12, 41],
      ],
      P.purpleM
    );
    // Tier 2 sanctuary
    c.isoBox(32, 35, 10, 4, 9, P.purpleL, P.cream, P.warmWallD);
    // Top roof
    c.fillPoly(
      [
        [32, 17],
        [46, 26],
        [32, 31],
        [18, 26],
      ],
      P.purpleD
    );
    // Golden lotus spire
    c.rect(31, 10, 2, 8, P.gold);
    c.circle(32, 9, 2, P.amberL);
    c.rect(29, 46, 6, 7, P.gold);
  }, true, 21, 7);

  // 16. Weltraumbahnhof (launch pad + sleek soup rocket)
  make('startplatz', (c) => {
    c.isoBox(32, 55, 19, 8, 5, P.slateM, P.slateL, P.slateD);
    // Launch gantry tower
    c.rect(19, 20, 4, 30, P.redM);
    c.line(19, 24, 29, 28, P.slateHi);
    c.line(19, 34, 29, 36, P.slateHi);
    // White sleek rocket
    c.rect(30, 18, 7, 29, P.cream);
    c.rect(34, 18, 3, 29, P.slateHi);
    // Nosecone
    c.fillPoly(
      [
        [33.5, 9],
        [37, 18],
        [30, 18],
      ],
      P.amberM
    );
    // Fins
    c.fillPoly(
      [
        [30, 39],
        [25, 48],
        [30, 47],
      ],
      P.cyanM
    );
    c.fillPoly(
      [
        [37, 39],
        [42, 48],
        [37, 47],
      ],
      P.cyanD
    );
    // Flame glow
    c.circle(33, 49, 3, P.orangeL);
  }, true, 22, 7);

  // 17. Orbital-Satellit (floating cyan/gold solar satellite — no ground shadow)
  make('satellit', (c) => {
    // Solar wings
    c.outlineRect(8, 28, 16, 10, P.blueM);
    c.outlineRect(40, 28, 16, 10, P.blueM);
    c.line(13, 28, 13, 38, P.cyanL);
    c.line(18, 28, 18, 38, P.cyanL);
    c.line(45, 28, 45, 38, P.cyanL);
    c.line(50, 28, 50, 38, P.cyanL);
    // Main golden bus
    c.isoBox(32, 39, 7, 4, 10, P.gold, P.amberM, P.amberD);
    // Dish & signal pulse
    c.ellipse(32, 45, 5, 3, P.cream);
    c.circle(32, 47, 2, P.cyanL);
    c.line(25, 53, 39, 53, P.cyanL, 180);
  }, false);

  // 18. Suppen-Träger (naval aircraft-style soup carrier vessel)
  make('traeger', (c) => {
    c.ellipse(32, 52, 22, 6, P.blueD, 160);
    // Hull
    c.fillPoly(
      [
        [10, 44],
        [52, 41],
        [56, 46],
        [48, 51],
        [14, 51],
      ],
      P.slateD
    );
    // Flight deck
    c.fillPoly(
      [
        [8, 40],
        [48, 36],
        [56, 41],
        [16, 45],
      ],
      P.slateM
    );
    c.line(12, 42, 50, 39, P.amberL);
    // Island tower
    c.isoBox(40, 38, 6, 3, 12, P.slateHi, P.slateL, P.slateD);
    c.soupPot(24, 38, P.orangeL);
  }, false);

  // 19. Mond-Kantine (sci-fi pressurized lunar dome cafeteria)
  make('mondkantine', (c) => {
    c.isoBox(32, 54, 18, 8, 6, P.slateHi, P.slateL, P.slateM);
    c.ellipse(32, 42, 16, 12, P.cream);
    c.ellipse(30, 38, 12, 8, P.cyanL);
    c.ellipse(32, 44, 16, 4, P.amberM);
    c.rect(28, 46, 8, 6, P.gold);
    // Small moon flag
    c.rect(47, 25, 2, 18, P.slateHi);
    c.rect(49, 26, 6, 4, P.amberM);
  }, true, 21, 7);

  // 20. Spreng-Tagebau (open-pit stepped mining crater with crane)
  make('spreng_tagebau', (c) => {
    c.ellipse(32, 48, 22, 9, P.woodD);
    c.ellipse(32, 49, 16, 6, P.shadow);
    c.ellipse(32, 50, 10, 4, P.ink);
    // Ore crystals
    c.rect(28, 47, 3, 3, P.amberL);
    c.rect(35, 48, 3, 2, P.cyanL);
    // Excavator crane
    c.isoBox(42, 44, 6, 3, 7, P.gold, P.amberM, P.amberD);
    c.line(40, 36, 28, 30, P.amberL);
    c.line(28, 30, 28, 41, P.slateHi);
    // Little TNT hut
    c.isoBox(18, 44, 5, 3, 6, P.redM, P.redL, P.redD);
  }, true, 22, 7);

  // 21. Suppen-Hochofen (glowing molten blast furnace foundry)
  make('hochofen', (c) => {
    c.isoBox(32, 55, 16, 7, 13, P.slateD, P.slateM, P.shadow);
    c.rect(22, 18, 12, 28, P.slateM);
    c.rect(28, 18, 6, 28, P.slateD);
    c.ellipse(28, 18, 6, 2, P.slateHi);
    // Molten orange core glow
    c.rect(25, 34, 6, 8, P.orangeM);
    c.rect(26, 36, 4, 5, P.gold);
    // Side pipe & stack
    c.rect(38, 12, 5, 34, P.woodD);
    c.rect(39, 12, 3, 34, P.orangeM);
  }, true, 20, 7);

  // 22. Rüstungsschmiede (armored steel foundry with gantry)
  make('ruestungsschmiede', (c) => {
    c.isoBox(32, 55, 19, 8, 16, P.slateD, P.slateM, P.shadow);
    // Sawtooth steel roof
    c.fillPoly(
      [
        [15, 34],
        [32, 24],
        [49, 34],
        [32, 42],
      ],
      P.slateD
    );
    // Hazard stripes & glowing door
    c.rect(25, 45, 14, 8, P.shadow);
    c.rect(27, 47, 10, 5, P.amberM);
    c.line(27, 49, 37, 49, P.ink);
    // Twin cannon/pipe barrels on roof
    c.rect(20, 17, 4, 15, P.oliveD);
    c.rect(40, 17, 4, 15, P.oliveD);
    c.circle(32, 27, 4, P.gold);
  }, true, 21, 7);

  return created;
}

// ─── 28 Reactive 64×64 Overlay Layers (transparent pixel-crisp layers) ─────

function drawOverlays(outDir: string): string[] {
  const created: string[] = [];
  const make = (name: string, fn: (c: PixelCanvas) => void, outline = true) => {
    const c = new PixelCanvas();
    fn(c);
    if (outline) c.applyOutline(P.ink);
    c.save(path.join(outDir, `${name}.png`));
    created.push(name);
  };

  // ── Skill-Tree 1: Rezept (top-center / chimney aroma & steam puffs) ──
  make('rezept_hot', (c) => {
    c.circle(29, 13, 3, P.cream, 220);
    c.circle(34, 9, 4, P.cream, 215);
    c.circle(39, 12, 2, P.amberL, 210);
  }, false);

  make('rezept_cold', (c) => {
    c.circle(28, 13, 3, P.cyanL, 220);
    c.circle(34, 9, 3, P.glass, 225);
    // Tiny snowflake cross
    c.line(40, 11, 44, 11, P.cyanL);
    c.line(42, 9, 42, 13, P.cyanL);
  }, false);

  make('rezept_dual', (c) => {
    c.circle(27, 11, 3, P.amberL, 225);
    c.circle(31, 8, 3, P.cream, 220);
    c.circle(37, 11, 3, P.cyanL, 225);
    c.circle(41, 8, 2, P.glass, 220);
  }, false);

  make('rezept_gourmet', (c) => {
    // Golden floating star badge top-right
    c.rect(45, 13, 7, 7, P.amberM);
    c.rect(47, 11, 3, 11, P.gold);
    c.rect(43, 15, 11, 3, P.gold);
  });

  make('rezept_bio', (c) => {
    c.circle(21, 18, 3, P.greenL, 220);
    c.circle(24, 12, 2, P.greenM, 215);
    c.circle(18, 11, 2, P.greenL, 200);
  }, false);

  make('rezept_pyro', (c) => {
    c.circle(33, 11, 4, P.orangeM, 230);
    c.circle(33, 9, 2, P.gold, 240);
    c.circle(28, 13, 2, P.redL, 220);
    c.circle(38, 12, 2, P.orangeL, 220);
  }, false);

  make('rezept_addict', (c) => {
    c.circle(26, 9, 2, P.pinkL, 210);
    c.circle(32, 6, 3, P.purpleL, 215);
    c.circle(38, 9, 2, P.pinkM, 215);
  }, false);

  // ── Skill-Tree 2: Infrastruktur (rooftop hardware) ──
  make('infra_cooling', (c) => {
    // Silver chiller box on left edge
    c.outlineRect(12, 31, 8, 7, P.slateHi);
    c.rect(14, 33, 4, 3, P.cyanM);
  });

  make('infra_franchise', (c) => {
    // Golden pennant flag on left mast
    c.rect(12, 16, 2, 18, P.slateHi);
    c.fillPoly(
      [
        [14, 16],
        [24, 19],
        [14, 23],
      ],
      P.amberM
    );
    c.set(17, 19, P.gold);
  });

  make('infra_tech', (c) => {
    // Glowing cyan antenna right side
    c.rect(49, 19, 2, 14, P.slateHi);
    c.circle(50, 18, 3, P.cyanM);
    c.set(50, 18, P.cream);
  });

  make('infra_orbit', (c) => {
    // White parabolic dish upper-left
    c.ellipse(15, 22, 5, 3, P.cream);
    c.line(15, 25, 17, 30, P.slateM);
    c.circle(15, 20, 1, P.cyanL);
  });

  // ── Skill-Tree 3: Specials ──
  make('special_media', (c) => {
    // Pink/gold neon sign top-center-right
    c.rect(43, 21, 10, 6, P.pinkM);
    c.rect(45, 23, 6, 2, P.gold);
  });

  make('special_mafia', (c) => {
    // Red glowing alley lantern bottom-right
    c.rect(49, 41, 4, 6, P.redM);
    c.rect(50, 42, 2, 4, P.orangeL);
  });

  make('special_guru', (c) => {
    // Violet serene pennant right-bottom
    c.rect(49, 29, 2, 14, P.gold);
    c.fillPoly(
      [
        [51, 29],
        [58, 32],
        [51, 35],
      ],
      P.purpleM
    );
  });

  make('special_military', (c) => {
    // Olive sandbag barricade bottom-left
    c.rect(11, 48, 8, 4, P.oliveM);
    c.rect(13, 46, 5, 3, P.oliveL);
  });

  // ── Facility Specialization Role Overlays (distinct silhouettes & crests!) ──
  make('role_sekten_hq', (c) => {
    // Radiant violet/gold lotus halo behind spire
    c.ellipse(32, 53, 24, 8, P.purpleM, 95);
    c.rect(28, 3, 8, 5, P.purpleD);
    c.circle(32, 5, 3, P.gold);
  }, false);

  make('role_schatten_waschkueche', (c) => {
    // Crimson stealth awning crest + shadow ring
    c.ellipse(32, 53, 22, 7, P.redM, 85);
    c.rect(44, 34, 8, 6, P.redD);
    c.rect(46, 36, 4, 2, P.gold);
  });

  make('role_gourmet_flaggschiff', (c) => {
    // Golden crown crest + warm floor glow
    c.ellipse(32, 53, 22, 7, P.amberM, 85);
    c.rect(26, 4, 12, 4, P.gold);
    c.rect(26, 2, 2, 3, P.amberL);
    c.rect(31, 1, 2, 4, P.amberL);
    c.rect(36, 2, 2, 3, P.amberL);
  });

  make('role_versuchskueche', (c) => {
    // Emerald lab flask badge left-bottom
    c.ellipse(32, 53, 21, 7, P.greenM, 80);
    c.rect(11, 38, 6, 6, P.greenM);
    c.rect(13, 35, 2, 3, P.cream);
    c.set(14, 41, P.greenL);
  });

  make('role_pr_zentrale', (c) => {
    // Pink broadcast ring + megaphone emblem
    c.ellipse(32, 53, 22, 7, P.pinkM, 80);
    c.rect(46, 10, 9, 6, P.pinkM);
    c.rect(48, 12, 5, 2, P.cream);
  });

  make('role_militaer_depot', (c) => {
    // Olive armored perimeter crest
    c.ellipse(32, 53, 23, 7, P.oliveM, 85);
    c.rect(10, 44, 6, 7, P.oliveD);
    c.rect(11, 45, 4, 3, P.oliveL);
  });

  // ── Installed Facility Module Overlays (compact corner props around base) ──
  make('mod_kuehl_puffer', (c) => {
    c.rect(8, 43, 6, 7, P.cyanM);
    c.rect(9, 44, 4, 2, P.glass);
  });

  make('mod_allwetter_zelt', (c) => {
    c.fillPoly(
      [
        [10, 39],
        [18, 36],
        [18, 41],
        [10, 43],
      ],
      P.orangeM
    );
    c.line(10, 40, 18, 37, P.cream);
  });

  make('mod_vip_terminal', (c) => {
    c.rect(48, 45, 5, 7, P.amberM);
    c.rect(49, 46, 3, 3, P.gold);
  });

  make('mod_solar_kessel', (c) => {
    c.fillPoly(
      [
        [45, 47],
        [56, 44],
        [58, 49],
        [47, 52],
      ],
      P.blueM
    );
    c.line(48, 47, 55, 45, P.cyanL);
    c.line(51, 45, 53, 50, P.cyanL);
  });

  make('mod_meditationsecke', (c) => {
    c.ellipse(15, 52, 5, 3, P.purpleM);
    c.circle(15, 49, 2, P.purpleL);
  });

  make('mod_hinterzimmer_safe', (c) => {
    c.rect(46, 49, 7, 6, P.slateD);
    c.rect(47, 50, 5, 4, P.slateL);
    c.set(50, 52, P.redL);
  });

  make('mod_hub_turbo_flotte', (c) => {
    // Mini blue delivery van parked in front-right
    c.rect(46, 48, 10, 5, P.blueM);
    c.rect(52, 46, 4, 4, P.blueL);
    c.circle(48, 53, 2, P.ink);
    c.circle(54, 53, 2, P.ink);
  });

  return created;
}

function main() {
  const baseOut = path.resolve(process.cwd(), 'public/buildings');
  const overlayOut = path.resolve(process.cwd(), 'public/buildings/overlays');
  const bases = drawBaseBuildings(baseOut);
  const overlays = drawOverlays(overlayOut);
  console.log(
    `Generated ${bases.length} base 64×64 PNGs in public/buildings/ and ${overlays.length} reactive 64×64 overlays in public/buildings/overlays/.`
  );
}

main();
