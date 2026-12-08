// A tiny pixel canvas: hard-edged shapes only (no anti-aliasing), ordered dithering, outlines.
// Everything is drawn at low resolution and scaled up with crisp square pixels.

export type Col = number; // packed ABGR (ImageData byte order on little-endian)

export function col(hex: string): Col {
  let s = hex.replace('#', '');
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  const r = parseInt(s.slice(0, 2), 16), g = parseInt(s.slice(2, 4), 16), b = parseInt(s.slice(4, 6), 16);
  return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
}
export const rgbOf = (c: Col): [number, number, number] => [c & 255, (c >>> 8) & 255, (c >>> 16) & 255];
export const pack = (r: number, g: number, b: number): Col =>
  (0xff000000 | (clampB(b) << 16) | (clampB(g) << 8) | clampB(r)) >>> 0;
const clampB = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
export function mixc(a: Col, b: Col, t: number): Col {
  const [r1, g1, b1] = rgbOf(a), [r2, g2, b2] = rgbOf(b);
  return pack(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}
/** Darken toward a shadow colour (keeps the palette feeling cohesive instead of going grey). */
export const shadeTo = (c: Col, shadow: Col, t: number) => mixc(c, shadow, t);
export const lighten = (c: Col, t: number) => mixc(c, 0xffffffff >>> 0, t);

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const bayer = (x: number, y: number) => BAYER4[((y & 3) << 2) | (x & 3)];

export class Pix {
  W: number; H: number; data: Uint32Array;
  ox = 0; oy = 0; // world offset (camera): world x -> screen x - ox

  constructor(W: number, H: number, fill: Col = 0) {
    this.W = W; this.H = H; this.data = new Uint32Array(W * H);
    if (fill) this.data.fill(fill);
  }
  clear(c: Col = 0) { this.data.fill(c); }

  /** Set one pixel in screen space. */
  sp(x: number, y: number, c: Col) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return;
    this.data[y * this.W + x] = c;
  }
  get(x: number, y: number): Col {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.W || y >= this.H) return 0;
    return this.data[y * this.W + x];
  }
  /** Set a pixel in world space (camera offset applied). */
  p(x: number, y: number, c: Col) { this.sp(x - this.ox, y - this.oy, c); }

  private span(y: number, x0: number, x1: number, c: Col, dither = 1, pat?: Col) {
    // world-space horizontal span [x0, x1] inclusive, rounded
    const sy = Math.floor(y - this.oy);
    if (sy < 0 || sy >= this.H) return;
    let a = Math.round(x0 - this.ox), b = Math.round(x1 - this.ox);
    if (a > b) [a, b] = [b, a];
    a = Math.max(0, a); b = Math.min(this.W - 1, b);
    const row = sy * this.W;
    if (dither >= 1) {
      for (let x = a; x <= b; x++) this.data[row + x] = c;
    } else {
      for (let x = a; x <= b; x++) {
        if (bayer(x, sy) < dither) this.data[row + x] = c;
        else if (pat) this.data[row + x] = pat;
      }
    }
  }

  rect(x0: number, y0: number, x1: number, y1: number, c: Col, dither = 1) {
    const ya = Math.round(Math.min(y0, y1)), yb = Math.round(Math.max(y0, y1));
    for (let y = ya; y < yb; y++) this.span(y, Math.min(x0, x1), Math.max(x0, x1) - 1, c, dither);
  }
  /** Filled ellipse, centre + radii (pixel-art friendly: symmetric, no AA). */
  ellipse(cx: number, cy: number, rx: number, ry: number, c: Col, dither = 1) {
    if (rx < 0.5 || ry < 0.5) { if (rx > 0 && ry > 0) this.p(Math.round(cx), Math.round(cy), c); return; }
    const y0 = Math.ceil(cy - ry - 0.5), y1 = Math.floor(cy + ry - 0.5);
    for (let y = y0; y <= y1; y++) {
      const dy = (y + 0.5 - cy) / ry;
      const k = 1 - dy * dy;
      if (k < 0) continue;
      const hw = rx * Math.sqrt(k);
      this.span(y, Math.round(cx - hw), Math.round(cx + hw) - 1, c, dither);
    }
  }
  circle(cx: number, cy: number, r: number, c: Col, dither = 1) { this.ellipse(cx, cy, r, r, c, dither); }
  /** Ring outline of an ellipse (1px). */
  ring(cx: number, cy: number, rx: number, ry: number, c: Col) {
    const n = Math.max(12, Math.ceil((rx + ry) * 3));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      this.p(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), c);
    }
  }
  /** Tint pixels inside a polygon toward c (light beams, colour pools). */
  tintPoly(pts: number[][], c: Col, amt: number) {
    const tmp = new Pix(this.W, this.H);
    tmp.ox = this.ox; tmp.oy = this.oy;
    tmp.poly(pts, 1);
    for (let i = 0; i < this.data.length; i++) if (tmp.data[i]) this.data[i] = mixc(this.data[i], c, amt);
  }
  /** Even-odd scanline polygon fill. */
  poly(pts: number[][], c: Col, dither = 1) {
    if (pts.length < 3) return;
    let ymin = Infinity, ymax = -Infinity;
    for (const [, y] of pts) { ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
    for (let y = Math.floor(ymin); y <= Math.ceil(ymax); y++) {
      const sy = y + 0.5, xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
        if ((y1 <= sy && y2 > sy) || (y2 <= sy && y1 > sy)) xs.push(x1 + ((sy - y1) / (y2 - y1)) * (x2 - x1));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = Math.round(xs[i]), b = Math.round(xs[i + 1]) - 1;
        if (b >= a) this.span(y, a, b, c, dither);
      }
    }
  }
  /** Bresenham line; w>1 stamps squares. */
  line(x0: number, y0: number, x1: number, y1: number, c: Col, w = 1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    const h = Math.floor((w - 1) / 2), h2 = w - 1 - h;
    for (let guard = 0; guard < 2000; guard++) {
      if (w <= 1) this.p(x0, y0, c);
      else for (let yy = -h; yy <= h2; yy++) for (let xx = -h; xx <= h2; xx++) this.p(x0 + xx, y0 + yy, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  /** Thick limb: round-ish capsule along a polyline. */
  limb(pts: number[][], w: number, c: Col) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
      for (let k = 0; k <= n; k++) {
        const u = k / n;
        this.circle(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, w / 2, c);
      }
    }
  }

  /** Dithered light pool: tints existing pixels toward `c` in hard bands. */
  glow(cx: number, cy: number, rx: number, ry: number, c: Col, strength: number, bands = 3) {
    if (strength <= 0) return;
    const x0 = Math.floor(cx - rx - this.ox), x1 = Math.ceil(cx + rx - this.ox);
    const y0 = Math.floor(cy - ry - this.oy), y1 = Math.ceil(cy + ry - this.oy);
    for (let y = Math.max(0, y0); y <= Math.min(this.H - 1, y1); y++) {
      for (let x = Math.max(0, x0); x <= Math.min(this.W - 1, x1); x++) {
        const dx = (x + this.ox - cx) / rx, dy = (y + this.oy - cy) / ry;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d >= 1) continue;
        const v = (1 - d) * bands + (bayer(x, y) - 0.5) * 0.9;
        const step = Math.max(0, Math.floor(v)) / bands;
        if (step <= 0) continue;
        const i = y * this.W + x;
        this.data[i] = mixc(this.data[i], c, Math.min(1, step * strength));
      }
    }
  }
  /** Tint the whole screen toward a colour (hard dither, used for colour washes). */
  wash(c: Col, amount: number) {
    if (amount <= 0) return;
    // flat colour wash, quantised to a few steps so it still feels hand-picked
    const a = Math.round(Math.min(1, amount) * 4) / 4;
    for (let i = 0; i < this.data.length; i++) this.data[i] = mixc(this.data[i], c, a);
  }
  /** Dither-dissolve: replace pixels with `c` where bayer < amount. */
  dissolve(c: Col | Pix, amount: number) {
    if (amount <= 0) return;
    for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) {
      if (bayer(x, y) < amount) {
        const i = y * this.W + x;
        this.data[i] = typeof c === 'number' ? c : c.data[i];
      }
    }
  }

  /** Outline every opaque region with a 1px border (4-neighbourhood). Layer pixels with alpha 0 are empty. */
  outline(c: Col) {
    const {W, H, data} = this;
    const src = data.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (src[i] !== 0) continue;
      if ((x > 0 && src[i - 1]) || (x < W - 1 && src[i + 1]) || (y > 0 && src[i - W]) || (y < H - 1 && src[i + W])) data[i] = c;
    }
  }
  /** Copy a transparent layer onto this one at screen (dx, dy); optional mirror and rotation (nearest neighbour). */
  blit(src: Pix, dx: number, dy: number, opts: {flip?: boolean; angle?: number; cx?: number; cy?: number; dim?: number} = {}) {
    dx = Math.round(dx - this.ox); dy = Math.round(dy - this.oy);
    const a = opts.angle || 0;
    if (!a) {
      for (let y = 0; y < src.H; y++) {
        const ty = dy + y;
        if (ty < 0 || ty >= this.H) continue;
        for (let x = 0; x < src.W; x++) {
          const v = src.data[y * src.W + (opts.flip ? src.W - 1 - x : x)];
          if (!v) continue;
          const tx = dx + x;
          if (tx < 0 || tx >= this.W) continue;
          this.data[ty * this.W + tx] = v;
        }
      }
      return;
    }
    const cx = opts.cx ?? src.W / 2, cy = opts.cy ?? src.H / 2;
    const ca = Math.cos(-a), sa = Math.sin(-a), R = Math.ceil(Math.hypot(src.W, src.H));
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const sx = Math.round(cx + x * ca - y * sa - 0.0001), sy = Math.round(cy + x * sa + y * ca - 0.0001);
      if (sx < 0 || sy < 0 || sx >= src.W || sy >= src.H) continue;
      const v = src.data[sy * src.W + (opts.flip ? src.W - 1 - sx : sx)];
      if (!v) continue;
      const tx = dx + Math.round(cx) + x, ty = dy + Math.round(cy) + y;
      if (tx < 0 || ty < 0 || tx >= this.W || ty >= this.H) continue;
      this.data[ty * this.W + tx] = v;
    }
  }
}

export class Rnd {
  s: number;
  constructor(seed: number) { this.s = (seed * 2654435761) >>> 0 || 1; }
  next() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
}
/** Stable hash -> [0,1) for procedural scenery. */
export function hash(i: number, salt = 0) {
  let h = (Math.imul(i | 0, 374761393) + Math.imul(salt | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
