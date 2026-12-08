// Pixel sets (parallax backgrounds) and props. World coords are 0..1 of the canvas, like the storybook engine.
import {Pal} from './palette';
import {garden, park, street} from './cursed';
import {Col, Pix, bayer, hash, lighten, mixc} from './px';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// Map every storybook set onto a pixel set family.
const FAMILY: Record<string, string> = {
  lane: 'lane', night_city: 'lane', dusk_city: 'lane', stairwell: 'lane',
  day_field: 'field', night_field: 'field', forest_night: 'forest',
  interior: 'room', interior_warm: 'room', workshop: 'room', notebook: 'room',
  title: 'dark', dark: 'dark',
  apple_street: 'street', apple_park: 'park', apple_garden: 'garden',
};
const FLOORS: Record<string, number> = {street: 0.82, park: 0.82, garden: 0.82, lane: 0.82, field: 0.84, forest: 0.84, room: 0.82, dark: 0.84};

export class PScene {
  spec: any; W: number; H: number; U: number; set: string; family: string; floor: number; pal: Pal; seed: number;

  constructor(spec: any, W: number, H: number, pal: Pal, seed: number) {
    this.spec = spec; this.W = W; this.H = H; this.U = Math.min(W, H); this.pal = pal; this.seed = seed;
    this.set = spec.set || 'lane';
    this.family = FAMILY[this.set] || 'lane';
    this.floor = FLOORS[this.family];
  }
  // --- the interface the shared Actor timing code needs
  hasCable() { return (this.spec.props || []).some((p: any) => p.kind === 'zipline'); }
  cableY(x: number) {
    const z = (this.spec.props || []).find((p: any) => p.kind === 'zipline');
    if (!z) return this.floorY(x) - 0.3;
    const x0 = Number(z.x ?? 0), y0 = Number(z.y ?? 0.35), x1 = Number(z.to_x ?? 1);
    const y1 = z.to_y != null && z.to_y >= 0 ? Number(z.to_y) : y0;
    const u = x1 !== x0 ? clamp((x - x0) / (x1 - x0), 0, 1) : 0;
    return y0 + (y1 - y0) * u + 0.025 * 4 * u * (1 - u);
  }
  floorY(_x: number) { return this.floor; }
  /** Colour + amount that characters are tinted by so they sit in the scene's light. */
  get ambient(): [Col, number] | null {
    if (this.family === 'street' || this.family === 'park') return [this.pal.shadow, 0.14];
    if (this.family === 'garden') return [this.pal.leaf[1], 0.16];
    return null;
  }
  get floorPx() { return Math.round(this.floor * this.H); }

  // ------------------------------------------------------------------ backgrounds
  background(px: Pix, t: number) {
    const f = this.family;
    const ctx = {px, pal: this.pal, fl: this.floorPx, t, seed: this.seed};
    if (f === 'street') return street(ctx);
    if (f === 'park') return park(ctx);
    if (f === 'garden') return garden(ctx);
    if (f === 'dark') return this.bgDark(px, t);
    if (f === 'room') return this.bgRoom(px, t);
    this.bgOutdoor(px, t, f);
  }

  private sky(px: Pix, top: number, bottom: number) {
    // flat colour bands with a narrow dithered seam between them (like hand-placed pixel skies)
    const {sky} = this.pal, n = sky.length;
    for (let y = 0; y < px.H; y++) {
      const wy = y + px.oy;
      const u = clamp((wy - top) / (bottom - top), 0, 0.9999) * n;
      const i = Math.min(n - 1, Math.floor(u)), fr = u - Math.floor(u);
      const seam = fr > 0.78 ? (fr - 0.78) / 0.22 : 0;
      for (let x = 0; x < px.W; x++) px.data[y * px.W + x] = seam > 0 && bayer(x, y) < seam ? sky[Math.min(n - 1, i + 1)] : sky[i];
    }
  }

  private bgOutdoor(px: Pix, t: number, fam: string) {
    const {pal, W, H} = this, fl = this.floorPx, ox = px.ox;
    this.sky(px, -H * 0.05, fl - 6);
    // low sun with hard bands
    const sunX = W * 0.68 - ox * 0.05, sunY = H * 0.5;
    px.glow(sunX + ox, sunY, W * 0.5, W * 0.5, pal.sun, 0.45, 4);
    px.circle(sunX + ox, sunY, W * 0.11, mixc(pal.sun, pal.sky[4], 0.35));
    px.circle(sunX + ox, sunY, W * 0.085, pal.sun);
    // slow clouds: flat pixel bands
    for (let i = 0; i < 4; i++) {
      const cw = 26 + hash(i, 3) * 30, cy = H * (0.18 + 0.1 * i + 0.03 * hash(i, 4));
      const cx = ((hash(i, 5) * 260 + t * (2 + i)) % (W + cw * 2)) - cw + ox * 0.1;
      const c = mixc(pal.sky[Math.min(4, i + 1)], pal.sun, 0.35);
      px.rect(cx + ox * 0.9, cy, cx + ox * 0.9 + cw, cy + 2, c);
      px.rect(cx + ox * 0.9 + cw * 0.2, cy - 2, cx + ox * 0.9 + cw * 0.75, cy, c);
    }
    if (fam === 'lane') {
      // far ruined skyline (parallax 0.15)
      this.layer(px, 0.15, (wx, put) => {
        const b = Math.floor(wx / 9), h = 30 + hash(b, 11) * 46, broken = hash(b, 12) < 0.4;
        let top = fl - 34 - h;
        if (broken) top += Math.floor(((wx % 9) / 9) * 10 * hash(b, 13));
        put(top, fl - 20, this.pal.far, (y) => (y - top) % 6 === 2 && (wx % 3) === 1 && hash(b * 31 + y, 2) < 0.5 ? this.pal.far2 : 0);
      });
      // mid: overgrown overpass + pines (parallax 0.45)
      this.overpass(px, 0.45, fl, t);
    } else {
      // rolling hills
      this.layer(px, 0.15, (wx, put) => {
        const top = fl - 40 - 10 * Math.sin(wx * 0.05) - 6 * Math.sin(wx * 0.13 + 1);
        put(top, fl, this.pal.far);
      });
    }
    this.pines(px, fam === 'forest' ? 0.55 : 0.6, fl, t, fam === 'forest' ? 0.75 : 0.35);
    this.ground(px, t, fam);
  }

  /** Run a column painter for a parallax layer: put(top, bottom, colour, detail?) fills that column. */
  private layer(px: Pix, f: number, fn: (wx: number, put: (top: number, bot: number, c: Col, det?: (y: number) => Col) => void) => void) {
    for (let sx = 0; sx < px.W; sx++) {
      const wx = Math.floor(sx + px.ox * f) + 1000;
      fn(wx, (top, bot, c, det) => {
        for (let wy = Math.max(Math.round(top), px.oy); wy < Math.min(Math.round(bot), px.oy + px.H); wy++) {
          const d = det ? det(wy) : 0;
          px.data[(wy - px.oy) * px.W + sx] = d || c;
        }
      });
    }
  }

  private overpass(px: Pix, f: number, fl: number, t: number) {
    const {pal} = this, deckTop = fl - 74, deckBot = fl - 64;
    const shift = -px.ox * f; // layer -> screen
    const S = (wx: number) => wx + shift + px.ox; // world-in-layer x -> world x for Pix calls
    // deck
    px.rect(S(-40), deckTop, S(400), deckBot, pal.stone[1]);
    px.rect(S(-40), deckTop, S(400), deckTop + 2, pal.stone[2]);
    px.rect(S(-40), deckBot - 2, S(400), deckBot, pal.stone[0]);
    // railing
    for (let x = -40; x < 400; x += 6) px.rect(S(x), deckTop - 5, S(x + 1), deckTop, pal.stone[0]);
    px.rect(S(-40), deckTop - 6, S(400), deckTop - 5, pal.stone[1]);
    // pillars
    for (const x of [8, 78, 148, 218]) {
      px.rect(S(x), deckBot, S(x + 12), fl - 18, pal.stone[1]);
      px.rect(S(x), deckBot, S(x + 3), fl - 18, pal.stone[2]);
      px.rect(S(x + 9), deckBot, S(x + 12), fl - 18, pal.stone[0]);
    }
    // moss drips and hanging vines on the deck edge (sway a pixel)
    for (let x = -40; x < 400; x += 2) {
      const h = hash(x, 21);
      if (h < 0.45) {
        const len = 2 + Math.floor(hash(x, 22) * (h < 0.12 ? 22 : 7));
        const sway = len > 10 ? Math.round(Math.sin(t * 1.6 + x * 0.3) * (len / 14)) : 0;
        for (let k = 0; k < len; k++) {
          const sw = Math.round((sway * k) / len);
          px.p(Math.round(S(x)) + sw, deckBot + k, k < 2 ? pal.leaf[3] : k % 5 === 4 ? pal.leaf[3] : pal.leaf[2]);
        }
      }
      if (hash(x, 23) < 0.6) px.p(Math.round(S(x)), deckTop - 1 - Math.floor(hash(x, 24) * 3), pal.leaf[2 + (x % 2)]);
    }
  }

  private pines(px: Pix, f: number, fl: number, t: number, density: number) {
    const {pal} = this;
    const shift = -px.ox * f;
    for (let i = -2; i < 14; i++) {
      if (hash(i, 31 + this.seed) > density) continue;
      const bx = i * 26 + hash(i, 32) * 14 + shift + px.ox, h = 46 + hash(i, 33) * 40, w = 13 + hash(i, 34) * 8;
      const base = fl - 14;
      px.rect(bx - 1, base - 10, bx + 2, base + 2, pal.mid);
      const tiers = 5;
      for (let k = 0; k < tiers; k++) {
        const u0 = k / tiers, yb = base - 6 - u0 * h, yt = yb - h / tiers - 6;
        const hw = w * (1 - u0 * 0.75);
        const sway = Math.round(Math.sin(t * 1.1 + i) * 0.6 * u0);
        px.poly([[bx - hw + sway, yb], [bx + hw + sway, yb], [bx + sway, yt]], pal.leaf[1]);
        px.poly([[bx - hw + sway, yb], [bx + sway, yb], [bx + sway, yt]], pal.leaf[2]);
        // lit edge
        px.line(bx - hw + sway + 1, yb - 1, bx + sway, yt + 1, pal.leaf[3]);
      }
    }
  }

  private ground(px: Pix, t: number, fam: string) {
    const {pal, H} = this, fl = this.floorPx;
    const g = pal.ground;
    if (fam === 'lane') {
      // grass verge behind the road
      px.rect(px.ox - 2, fl - 16, px.ox + px.W + 2, fl - 4, pal.leaf[1]);
      for (let sx = 0; sx < px.W; sx++) {
        const wx = sx + px.ox;
        const hh = Math.floor(hash(Math.floor(wx), 41) * 6);
        for (let k = 0; k < hh; k++) px.p(wx, fl - 16 - k, k === hh - 1 ? pal.leaf[3] : pal.leaf[2]);
      }
      // curb
      px.rect(px.ox - 2, fl - 4, px.ox + px.W + 2, fl, pal.stone[2]);
      px.rect(px.ox - 2, fl - 1, px.ox + px.W + 2, fl, pal.stone[1]);
      // road
      for (let y = fl; y < H + 4; y++) {
        const u = (y - fl) / (H - fl);
        px.rect(px.ox - 2, y, px.ox + px.W + 2, y + 1, u < 0.15 ? g[2] : u < 0.55 ? g[1] : g[0]);
      }
      // dashed lane marking and cracks with weeds
      for (let x = Math.floor(px.ox / 22) * 22 - 22; x < px.ox + px.W + 22; x += 22) {
        px.rect(x, fl + 20, x + 11, fl + 22, mixc(g[3], pal.cream, 0.25));
        const cx = x + Math.floor(hash(x, 51) * 18), cy = fl + 8 + Math.floor(hash(x, 52) * 24);
        px.line(cx, cy, cx + 4, cy + 2, g[0]);
        px.line(cx + 4, cy + 2, cx + 6, cy + 1, g[0]);
        if (hash(x, 53) < 0.6) { px.p(cx + 3, cy, pal.leaf[2]); px.p(cx + 2, cy - 1, pal.leaf[3]); px.p(cx + 4, cy - 1, pal.leaf[2]); }
      }
    } else {
      for (let y = fl - 3; y < H + 4; y++) {
        const u = (y - fl) / (H - fl);
        px.rect(px.ox - 2, y, px.ox + px.W + 2, y + 1, u < 0.08 ? pal.leaf[3] : u < 0.35 ? pal.leaf[2] : u < 0.7 ? pal.leaf[1] : pal.leaf[0]);
      }
      for (let sx = 0; sx < px.W; sx++) {
        const wx = sx + px.ox;
        if (hash(Math.floor(wx), 61) < 0.5) px.p(wx, fl - 4, pal.leaf[3]);
        if (hash(Math.floor(wx), 62) < 0.08) { px.p(wx, fl - 5, pal.leaf[4]); px.p(wx, fl - 6, pal.leaf[4]); }
      }
    }
    // drifting spores
    for (let i = 0; i < 14; i++) {
      const ph = (t * 0.06 + hash(i, 71)) % 1;
      const x = px.ox + ((hash(i, 72) * px.W + Math.sin(t * 0.8 + i) * 4 + t * 3) % px.W);
      const y = fl - 10 - ph * 120;
      if (Math.floor(t * 6 + i) % 5 !== 0) px.p(x, y, mixc(pal.sun, pal.cream, 0.5));
    }
  }

  /** Foreground grass that sits in front of everything (parallax 1.25). */
  foreground(px: Pix, t: number) {
    if (this.family === 'dark' || this.family === 'room' || this.family === 'street') return;
    const {pal, H} = this;
    for (let i = -1; i < 9; i++) {
      if (hash(i, 81) < 0.5) continue;
      const bx = Math.round(i * 24 + hash(i, 82) * 12 - px.ox * 0.25 + px.ox);
      const n = 3 + Math.floor(hash(i, 84) * 3);
      for (let k = 0; k < n; k++) {
        // a fern leaf: a tilted blade 3px wide at the base
        const hgt = 10 + hash(i * 7 + k, 83) * 12, lean = (k - (n - 1) / 2) * 3;
        const sway = Math.round(Math.sin(t * 1.8 + i + k * 0.7) * 1.2);
        const x0 = bx + k * 3 - n, tipx = x0 + lean + sway, tipy = H - hgt;
        px.poly([[x0 - 1, H], [x0 + 2, H], [tipx + 0.5, tipy]], k % 2 ? pal.leaf[0] : pal.ink);
        px.line(x0, H - 2, tipx, tipy + 1, k % 2 ? pal.leaf[1] : pal.leaf[0]);
      }
    }
  }

  private bgDark(px: Pix, t: number) {
    const {pal} = this;
    px.clear(pal.ink);
    for (let i = 0; i < 40; i++) {
      const x = hash(i, 91) * px.W + px.ox, y = hash(i, 92) * px.H * 0.8;
      if (Math.floor(t * 3 + i) % 7 !== 0) px.p(x, y, pal.smoke[1 + (i % 2)]);
    }
    px.rect(px.ox, this.floorPx, px.ox + px.W, px.H, pal.shadow);
  }
  private bgRoom(px: Pix, _t: number) {
    const {pal, H} = this, fl = this.floorPx;
    px.clear(pal.mid);
    for (let x = Math.floor(px.ox / 12) * 12; x < px.ox + px.W + 12; x += 12) px.rect(x, 0, x + 1, fl, pal.mid2);
    px.rect(px.ox, fl - 6, px.ox + px.W, fl, pal.stone[0]);
    for (let y = fl; y < H; y++) px.rect(px.ox, y, px.ox + px.W, y + 1, y - fl < 3 ? pal.ground[3] : pal.ground[2]);
    for (let x = Math.floor(px.ox / 16) * 16; x < px.ox + px.W + 16; x += 16) px.rect(x, fl, x + 1, H, pal.ground[1]);
  }

  // ------------------------------------------------------------------ props
  drawProps(px: Pix, t: number, front: boolean) {
    for (const p of this.spec.props || []) {
      if (!!p.front !== front) continue;
      const fn = PROPS[p.kind];
      if (fn) fn(px, this, p, t);
    }
  }
  /** Light pools for props (drawn after everything so they tint characters too). */
  propLights(px: Pix, t: number) {
    for (const p of this.spec.props || []) {
      const fn = LIGHTS[p.kind];
      if (fn) fn(px, this, p, t);
    }
  }
}

type PropFn = (px: Pix, sc: PScene, p: any, t: number) => void;
const X = (sc: PScene, p: any, k = 'x') => Number(p[k] ?? 0.5) * sc.W;
const baseY = (sc: PScene, p: any) => (p.y == null || p.y < 0 ? sc.floorPx : Number(p.y) * sc.H);
const sizePx = (sc: PScene, p: any, def: number) => Number(p.size > 0 ? p.size : def) * sc.U;

function streetlamp(px: Pix, sc: PScene, p: any, t: number) {
  const {pal} = sc, x = Math.round(X(sc, p)), y = baseY(sc, p), h = Math.round(sizePx(sc, p, 0.45) * 0.62 + 30);
  px.rect(x - 1, y - h, x + 2, y, pal.ink);
  px.rect(x, y - h, x + 1, y, pal.stone[1]);
  px.rect(x - 3, y - 3, x + 4, y, pal.ink);
  // arm + head
  px.rect(x, y - h, x + 10, y - h + 2, pal.ink);
  px.poly([[x + 5, y - h + 5], [x + 8, y - h - 1], [x + 13, y - h - 1], [x + 16, y - h + 5]], pal.ink);
  px.rect(x + 7, y - h, x + 14, y - h + 2, pal.stone[1]);
  const on = flicker(t, x) ? pal.gold : mixc(pal.gold, pal.ink, 0.5);
  px.rect(x + 7, y - h + 3, x + 15, y - h + 6, on);
  px.rect(x + 8, y - h + 5, x + 14, y - h + 6, flicker(t, x) ? pal.cream : on);
  // vine wrapped up the pole
  for (let k = 0; k < h - 6; k += 1) {
    const vx = x + Math.round(Math.sin(k * 0.45) * 1.6);
    if (k % 3 !== 0) px.p(vx, y - k, k % 7 === 0 ? pal.leaf[4] : pal.leaf[2]);
  }
}
const flicker = (t: number, s: number) => !(Math.floor(t * 12 + s) % 41 === 0 || Math.floor(t * 12 + s) % 53 === 0);
function streetlampLight(px: Pix, sc: PScene, p: any, t: number) {
  const x = Math.round(X(sc, p)), y = baseY(sc, p), h = Math.round(sizePx(sc, p, 0.45) * 0.62 + 30);
  if (!flicker(t, x)) return;
  px.glow(x + 11, y - h + 6, 16, 16, sc.pal.gold, 0.45, 3);
  px.glow(x + 11, y - 1, 24, 6, sc.pal.gold, 0.4, 2);
}

function walker(px: Pix, sc: PScene, p: any, t: number) {
  const {pal} = sc, s = sizePx(sc, p, 0.8) * 0.95, x = X(sc, p), y = baseY(sc, p);
  const ca = p.collapse_at;
  let k = ca == null || ca < 0 ? 0 : clamp((t - ca) / 1.1, 0, 1);
  k = k * k;
  const ang = 0.9 * k, sink = s * 0.15 * k, bob = Math.round(Math.sin(t * 1.4) * (1 - k));
  const base = y + sink;
  const R = (pts: number[][]) => pts.map(([a, b]) => {
    const ax = a * s, by = b * s + bob;
    return [x + ax * Math.cos(ang) - by * Math.sin(ang), base + ax * Math.sin(ang) + by * Math.cos(ang)];
  });
  const st = pal.stone;
  // legs
  px.poly(R([[-0.22, 0], [-0.2, -0.4], [-0.07, -0.4], [-0.08, 0]]), st[0]);
  px.poly(R([[0.08, 0], [0.07, -0.4], [0.2, -0.4], [0.22, 0]]), st[0]);
  px.poly(R([[-0.18, -0.02], [-0.17, -0.38], [-0.12, -0.38], [-0.13, -0.02]]), st[1]);
  // torso
  px.poly(R([[-0.32, -0.36], [-0.36, -0.8], [0.36, -0.8], [0.32, -0.36]]), st[1]);
  px.poly(R([[-0.32, -0.36], [-0.36, -0.8], [-0.2, -0.8], [-0.18, -0.36]]), st[2]);
  px.poly(R([[0.22, -0.36], [0.24, -0.8], [0.36, -0.8], [0.32, -0.36]]), st[0]);
  // shoulders + arms
  px.poly(R([[-0.5, -0.82], [-0.3, -0.88], [-0.28, -0.68], [-0.48, -0.64]]), pal.mid2);
  px.poly(R([[0.5, -0.82], [0.3, -0.88], [0.28, -0.68], [0.48, -0.64]]), pal.mid2);
  px.poly(R([[-0.48, -0.66], [-0.52, -0.3], [-0.38, -0.28], [-0.35, -0.66]]), st[1]);
  px.poly(R([[0.48, -0.66], [0.52, -0.3], [0.38, -0.28], [0.35, -0.66]]), st[0]);
  // head
  px.poly(R([[-0.14, -0.8], [-0.13, -1.0], [0.13, -1.0], [0.14, -0.8]]), st[2]);
  px.poly(R([[0.06, -0.8], [0.07, -1.0], [0.13, -1.0], [0.14, -0.8]]), st[1]);
  // trim band
  px.poly(R([[-0.33, -0.52], [0.33, -0.52], [0.33, -0.47], [-0.33, -0.47]]), mixc(pal.gold, pal.stone[0], 0.45));
  // moss on top
  for (let i = -6; i <= 6; i++) {
    const [mx, my] = R([[i * 0.05, -0.8]])[0];
    if (hash(i, 7) < 0.7) { px.p(mx, my, pal.leaf[3]); if (hash(i, 8) < 0.4) px.p(mx, my + 1, pal.leaf[2]); }
  }
  const pulse = (Math.sin(t * 3) > -0.2 ? 1 : 0.6) * (1 - k);
  const [cx, cy] = R([[0, -0.62]])[0], [ex, ey] = R([[0, -0.9]])[0];
  px.circle(cx, cy, Math.max(2, s * 0.055), pal.ink);
  px.circle(cx, cy, Math.max(1.5, s * 0.04), pulse > 0.5 ? pal.warm[1] : mixc(pal.warm[3], pal.ink, 0.5));
  px.rect(ex - s * 0.08, ey - 1, ex + s * 0.08, ey + 1, pulse > 0.5 ? pal.warm[2] : pal.ink);
  // HP bar (stat scenes): drawn above the head
  // collapse dust
  if (k > 0 && k < 1) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI, rr = s * (0.25 + 0.6 * k);
      const pxx = x + Math.cos(a) * rr * (i % 2 ? 1 : -1), pyy = y - Math.sin(a) * rr * 0.22;
      px.circle(pxx, pyy, s * 0.07 * (1 - k * 0.6), k < 0.5 ? pal.smoke[2] : pal.smoke[1], 1 - k * 0.6);
    }
  }
}
function walkerLight(px: Pix, sc: PScene, p: any, t: number) {
  const ca = p.collapse_at;
  if (ca != null && ca >= 0 && t > ca) return;
  const s = sizePx(sc, p, 0.8) * 0.95, x = X(sc, p), y = baseY(sc, p);
  px.glow(x, y - s * 0.62, s * 0.3, s * 0.3, sc.pal.warm[2], 0.35, 2);
}

function troopers(px: Pix, sc: PScene, p: any, t: number) {
  const {pal} = sc, n = Number(p.count || 3), speed = Number(p.speed || -0.04);
  const die = p.die_at, hasDie = die != null && die >= 0;
  const h = Math.max(12, Math.round(sizePx(sc, p, 0.13) * 0.75));
  const body = p.color ? mixc(colHex(p.color), pal.stone[1], 0.2) : pal.stone[2];
  const tq = Math.floor(t * 10) / 10; // stepped walk cycle
  for (let i = 0; i < n; i++) {
    const xn = Number(p.x ?? 0.8) + (i * 0.09 * (speed < 0 ? 1 : -1)) + speed * (hasDie ? Math.min(t, die) : t);
    const x = Math.round(xn * sc.W), y = sc.floorPx;
    const dead = hasDie && t >= die + i * 0.05;
    const dk = dead ? (t - die - i * 0.05) : 0;
    if (dead && dk > 0.9) continue; // gone
    if (dead && dk > 0.5 && Math.floor(dk * 20) % 2 === 0) continue; // blink out
    const dir = speed < 0 ? -1 : 1;
    if (dead) {
      // knocked flat
      px.rect(x - h * 0.45, y - 4, x + h * 0.45, y - 1, body);
      px.rect(x - h * 0.45, y - 1, x + h * 0.45, y, pal.ink);
      px.rect(x + dir * h * 0.3, y - 5, x + dir * h * 0.3 + 3, y - 2, pal.smoke[1]);
      continue;
    }
    const step = Math.floor(tq * 4 + i) % 2;
    // legs (2-frame walk)
    px.rect(x - 3, y - 4, x - 1, y, pal.ink);
    px.rect(x + 1, y - 4, x + 3, y, pal.ink);
    if (step) px.rect(x - 4, y - 1, x - 2, y, pal.ink); else px.rect(x + 2, y - 1, x + 4, y, pal.ink);
    const by = y - 4 - (step ? 1 : 0);
    // body
    px.rect(x - 4, by - h * 0.45, x + 4, by, pal.ink);
    px.rect(x - 3, by - h * 0.45 + 1, x + 3, by - 1, body);
    px.rect(x + 1, by - h * 0.45 + 1, x + 3, by - 1, mixc(body, pal.shadow, 0.4));
    // head + visor
    const hy = by - h * 0.45;
    px.rect(x - 3, hy - 6, x + 4, hy, pal.ink);
    px.rect(x - 2, hy - 5, x + 3, hy, mixc(body, pal.shadow, 0.2));
    px.rect(dir < 0 ? x - 3 : x, hy - 4, dir < 0 ? x + 1 : x + 4, hy - 2, pal.cyan);
    // rifle
    px.rect(dir < 0 ? x - 8 : x + 3, by - h * 0.3, dir < 0 ? x - 2 : x + 9, by - h * 0.3 + 2, pal.ink);
  }
}

function zipline(px: Pix, sc: PScene, p: any, _t: number) {
  const {pal} = sc, x0 = Math.min(p.x ?? 0, p.to_x ?? 1), x1 = Math.max(p.x ?? 0, p.to_x ?? 1);
  let prev: number[] | null = null;
  for (let i = 0; i <= 60; i++) {
    const u = x0 + ((x1 - x0) * i) / 60, X_ = u * sc.W, Y = sc.cableY(u) * sc.H;
    if (prev) { px.line(prev[0], prev[1], X_, Y, pal.ink); px.line(prev[0], prev[1] - 1, X_, Y - 1, pal.stone[3]); }
    prev = [X_, Y];
  }
  for (const ex of [p.x ?? 0, p.to_x ?? 1]) {
    if (ex > 0.03 && ex < 0.97) {
      const X_ = ex * sc.W, Y = sc.cableY(ex) * sc.H;
      px.rect(X_ - 2, Y - 3, X_ + 2, sc.floorPx, pal.ink);
      px.rect(X_ - 1, Y - 2, X_ + 1, sc.floorPx, pal.stone[1]);
    }
  }
}

function urn(px: Pix, sc: PScene, p: any, t: number) {
  const {pal} = sc, s = sizePx(sc, p, 0.22) * 0.9, x = X(sc, p), y = baseY(sc, p), w = s * 0.32;
  px.rect(x - w * 0.9, y - s * 0.25, x + w * 0.9, y, pal.ink);
  px.rect(x - w * 0.9 + 1, y - s * 0.25 + 1, x + w * 0.9 - 1, y, pal.stone[1]);
  px.rect(x - w * 0.9 + 1, y - s * 0.25 + 1, x - w * 0.5, y, pal.stone[2]);
  px.rect(x - w * 1.05, y - s * 0.3, x + w * 1.05, y - s * 0.25, pal.stone[2]);
  const by = y - s * 0.3;
  const vase = [[x - w * 0.35, by], [x - w * 0.75, by - s * 0.22], [x - w * 0.6, by - s * 0.48], [x - w * 0.3, by - s * 0.58],
    [x + w * 0.3, by - s * 0.58], [x + w * 0.6, by - s * 0.48], [x + w * 0.75, by - s * 0.22], [x + w * 0.35, by]];
  px.poly(vase.map(([a, b]) => [a + (a < x ? -1 : 1), b + (b < by - 1 ? -1 : 0)]), pal.ink);
  px.poly(vase, mixc(pal.cyan, pal.stone[0], 0.55));
  px.poly(vase.filter((_, i) => i < 4).concat([[x - w * 0.1, by - s * 0.58], [x - w * 0.1, by]]), mixc(pal.cyan, pal.stone[1], 0.35));
  px.rect(x - w * 0.7, by - s * 0.3, x + w * 0.7, by - s * 0.27, pal.gold);
  px.ellipse(x, by - s * 0.6, w * 0.32, 2, pal.cyan);
  for (let i = 0; i < 7; i++) {
    const ph = (t * 0.4 + hash(i, 3)) % 1;
    if (Math.floor((t * 8 + i)) % 3 === 0) continue;
    px.p(x + Math.sin(t * 2 + i * 1.7) * w * 0.4, by - s * 0.62 - ph * s * 0.8, ph < 0.5 ? pal.cream : pal.cyan);
  }
}
function urnLight(px: Pix, sc: PScene, p: any, _t: number) {
  const s = sizePx(sc, p, 0.22) * 0.9, x = X(sc, p), y = baseY(sc, p);
  px.glow(x, y - s * 0.9, s * 0.9, s * 0.9, sc.pal.cyan, 0.3, 3);
}

// simple generic props so other storyboards still have scenery
function tree(px: Pix, sc: PScene, p: any, t: number) {
  const {pal} = sc, s = sizePx(sc, p, 0.5), x = X(sc, p), y = baseY(sc, p);
  px.rect(x - 2, y - s * 0.4, x + 2, y, pal.mid);
  for (let k = 0; k < 4; k++) {
    const yb = y - s * 0.3 - k * s * 0.17, hw = s * 0.3 * (1 - k * 0.2), sw = Math.round(Math.sin(t + k) * 0.5 * k);
    px.poly([[x - hw + sw, yb], [x + hw + sw, yb], [x + sw, yb - s * 0.28]], pal.leaf[1]);
    px.poly([[x - hw + sw, yb], [x + sw, yb], [x + sw, yb - s * 0.28]], pal.leaf[2]);
  }
}
function box(px: Pix, sc: PScene, p: any) {
  const {pal} = sc, s = sizePx(sc, p, 0.1), x = X(sc, p), y = baseY(sc, p);
  px.rect(x - s / 2, y - s, x + s / 2, y, pal.ink);
  px.rect(x - s / 2 + 1, y - s + 1, x + s / 2 - 1, y - 1, mixc(pal.warm[3], pal.mid, 0.5));
  px.line(x - s / 2 + 1, y - s + 1, x + s / 2 - 2, y - 2, pal.ink);
}
function bush(px: Pix, sc: PScene, p: any) {
  const {pal} = sc, s = sizePx(sc, p, 0.1), x = X(sc, p), y = baseY(sc, p);
  px.ellipse(x, y - s * 0.35, s * 0.6, s * 0.4, pal.leaf[1]);
  px.ellipse(x - s * 0.15, y - s * 0.45, s * 0.35, s * 0.25, pal.leaf[2]);
  px.p(x - s * 0.25, y - s * 0.6, pal.leaf[4]);
}
function sign(px: Pix, sc: PScene, p: any) {
  const {pal} = sc, s = sizePx(sc, p, 0.2), x = X(sc, p), y = baseY(sc, p);
  px.rect(x - 1, y - s, x + 1, y, pal.ink);
  px.poly([[x, y - s - 9], [x + 8, y - s + 4], [x - 8, y - s + 4]], pal.ink);
  px.poly([[x, y - s - 7], [x + 6, y - s + 3], [x - 6, y - s + 3]], pal.red);
  px.rect(x, y - s - 3, x + 1, y - s + 1, pal.cream);
}
function fence(px: Pix, sc: PScene, p: any) {
  const {pal} = sc, s = sizePx(sc, p, 0.12), x = X(sc, p), y = baseY(sc, p);
  for (let i = -3; i <= 3; i++) px.rect(x + i * 5, y - s, x + i * 5 + 1, y, pal.stone[1]);
  px.rect(x - 16, y - s * 0.8, x + 17, y - s * 0.8 + 1, pal.stone[2]);
  px.rect(x - 16, y - s * 0.4, x + 17, y - s * 0.4 + 1, pal.stone[2]);
}
function moon(px: Pix, sc: PScene, p: any) {
  const x = X(sc, p), y = Number(p.y ?? 0.15) * sc.H;
  px.circle(x, y, 6, sc.pal.cream);
  px.circle(x + 2, y - 1, 5, sc.pal.sky[1]);
}

const colHex = (h: string): Col => {
  const s = String(h).replace('#', '');
  const r = parseInt(s.slice(0, 2), 16), g = parseInt(s.slice(2, 4), 16), b = parseInt(s.slice(4, 6), 16);
  return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
};
export {colHex};

const PROPS: Record<string, PropFn> = {
  streetlamp, walker, troopers, zipline, urn, tree, box, bush, sign, fence, moon,
  lamp: streetlamp, plant: bush, tower: walker,
};
const LIGHTS: Record<string, PropFn> = {streetlamp: streetlampLight, lamp: streetlampLight, walker: walkerLight, urn: urnLight};
export {lighten};
