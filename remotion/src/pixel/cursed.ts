// Night-city sets inspired by an occult 1920s New York: neon brick street, gothic park, emerald garden.
// Original pixel art: generic signs (no real names or logos), procedural buildings, trees and statues.
import {Pal} from './palette';
import {Col, Pix, bayer, hash, mixc} from './px';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
type Ctx = {px: Pix; pal: Pal; fl: number; t: number; seed: number};
const X = (pal: Pal, k: string, def: Col) => (pal.x && pal.x[k]) || def;
/** layer x -> world x for a parallax factor f (f=1 moves with the world, 0 is fixed to the screen). */
const L = (px: Pix, f: number) => (lx: number) => lx + px.ox * (1 - f);

export function skyBands(px: Pix, cols: Col[], top: number, bottom: number) {
  const n = cols.length;
  for (let y = 0; y < px.H; y++) {
    const wy = y + px.oy;
    const u = clamp((wy - top) / (bottom - top), 0, 0.9999) * n;
    const i = Math.min(n - 1, Math.floor(u)), fr = u - Math.floor(u);
    const seam = fr > 0.75 ? (fr - 0.75) / 0.25 : 0;
    for (let x = 0; x < px.W; x++) px.data[y * px.W + x] = seam > 0 && bayer(x, y) < seam ? cols[Math.min(n - 1, i + 1)] : cols[i];
  }
}
function stars(c: Ctx, n: number, maxY: number) {
  for (let i = 0; i < n; i++) {
    const x = hash(i, 301) * c.px.W + c.px.ox, y = hash(i, 302) * maxY;
    if (Math.floor(c.t * 2 + i * 0.7) % 9 !== 0) c.px.p(x, y, i % 4 ? mixc(c.pal.cream, c.pal.sky[1], 0.5) : c.pal.cream);
  }
}

/** Distant art-deco towers: stepped setbacks, a spire, a few lit windows. */
function decoTowers(c: Ctx, f: number, base: number, salt: number, minH: number, maxH: number) {
  const {px, pal} = c, w2 = L(px, f);
  const lit = mixc(X(pal, 'window', pal.gold), pal.far, 0.45);
  for (let i = -2; i < 10; i++) {
    const lx = i * 24 + hash(i, salt) * 10, w = 12 + Math.floor(hash(i, salt + 1) * 10);
    const h = minH + hash(i, salt + 2) * (maxH - minH), x0 = w2(lx);
    let top = base - h, ww = w, xx = x0;
    px.rect(xx, top, xx + ww, base, pal.far);
    px.rect(xx, top, xx + 1, base, pal.far2);
    // setbacks
    for (let k = 0; k < 3; k++) {
      ww -= 4; xx += 2;
      if (ww < 3) break;
      px.rect(xx, top - 6, xx + ww, top, pal.far);
      px.rect(xx, top - 6, xx + 1, top, pal.far2);
      top -= 6;
    }
    if (hash(i, salt + 3) < 0.6) px.rect(xx + Math.floor(ww / 2), top - 10, xx + Math.floor(ww / 2) + 1, top, pal.far2);
    if (hash(i, salt + 4) < 0.3) px.p(xx + Math.floor(ww / 2), top - 11, pal.red); // aircraft light
    for (let y = Math.ceil(base - h + 3); y < base - 2; y += 4) for (let x = 2; x < w - 1; x += 3) {
      if (hash(i * 977 + y * 31 + x, salt + 5) < 0.14) px.p(x0 + x, y, lit);
    }
  }
}

/** Neon blade sign: vertical box with blocky glyph marks, flickering, plus its glow pool. */
function bladeSign(c: Ctx, x: number, y: number, h: number, col: Col, seed: number) {
  const {px, pal, t} = c;
  const on = !(Math.floor(t * 10 + seed * 7) % 37 === 0 || (seed % 3 === 0 && Math.floor(t * 10) % 23 === 0));
  px.rect(x - 1, y - 1, x + 6, y + h + 1, pal.ink);
  px.rect(x, y, x + 5, y + h, on ? mixc(col, pal.ink, 0.55) : pal.shadow);
  px.rect(x, y, x + 5, y + 1, on ? col : pal.shadow); px.rect(x, y + h - 1, x + 5, y + h, on ? col : pal.shadow);
  px.rect(x, y, x + 1, y + h, on ? col : pal.shadow); px.rect(x + 4, y, x + 5, y + h, on ? col : pal.shadow);
  for (let k = 0; k < Math.floor((h - 3) / 4); k++) {
    // glyph: 2-3 lit pixels per "letter"
    const gy = y + 2 + k * 4, g = hash(seed * 13 + k, 311);
    if (!on) continue;
    px.p(x + 2, gy, pal.cream); px.p(x + 2, gy + 1, g < 0.5 ? pal.cream : col); if (g > 0.3) px.p(x + 3, gy + (g > 0.6 ? 0 : 1), pal.cream);
  }
  px.rect(x + 2, y - 3, x + 3, y - 1, pal.ink); // bracket
  return on;
}

/** Row of brick walk-ups facing the camera (parallax f), with lit windows, fire escapes, awnings, neon. */
function brickRow(c: Ctx, f: number, base: number, salt: number, neon: boolean) {
  const {px, pal, t} = c, w2 = L(px, f);
  const brick = X(pal, 'brick', pal.mid2), brickD = X(pal, 'brickD', pal.mid), brickL = X(pal, 'brickL', pal.mid2);
  const win = X(pal, 'window', pal.gold), winD = X(pal, 'windowD', pal.shadow);
  const neons = [X(pal, 'neonA', pal.red), X(pal, 'neonB', pal.cyan), X(pal, 'neonC', pal.gold)];
  const glows: [number, number, Col][] = [];
  for (let b = -2; b < 9; b++) {
    const lx = b * 40, w = 40, x0 = Math.round(w2(lx));
    if (x0 > px.ox + px.W + 2 || x0 + w < px.ox - 2) continue;
    const stone = hash(b, salt) < 0.3;
    const face = stone ? pal.stone[1] : brick, faceD = stone ? pal.stone[0] : brickD, faceL = stone ? pal.stone[2] : brickL;
    const h = 78 + Math.floor(hash(b, salt + 1) * 34), top = base - h;
    px.rect(x0, top, x0 + w, base, face);
    // brick texture
    if (!stone) for (let y = top + 2; y < base; y += 3) for (let x = ((y / 3) % 2) * 3; x < w; x += 6) px.p(x0 + x, y, faceD);
    px.rect(x0, top, x0 + 1, base, faceL);
    px.rect(x0 + w - 1, top, x0 + w, base, pal.ink);
    // cornice
    px.rect(x0 - 1, top - 3, x0 + w + 1, top, pal.stone[2]);
    px.rect(x0 - 1, top - 1, x0 + w + 1, top, pal.ink);
    for (let x = 1; x < w; x += 3) px.p(x0 + x, top, pal.stone[1]);
    // windows: 3 columns x floors
    const cols = 3, gap = Math.floor((w - cols * 6) / (cols + 1));
    for (let fy = top + 6, row = 0; fy < base - 26; fy += 13, row++) for (let k = 0; k < cols; k++) {
      const wx = x0 + gap + k * (6 + gap), id = b * 131 + row * 7 + k;
      let on = hash(id, salt + 2) < 0.45;
      if (hash(id, salt + 3) < 0.04) on = Math.floor(t * 0.8 + id) % 3 !== 0; // someone flicking a light
      px.rect(wx - 1, fy - 1, wx + 7, fy + 9, pal.ink);
      px.rect(wx, fy, wx + 6, fy + 8, on ? win : winD);
      if (on) { px.rect(wx, fy, wx + 6, fy + 1, mixc(win, pal.cream, 0.5)); px.rect(wx + 3, fy, wx + 4, fy + 8, mixc(win, pal.ink, 0.35)); }
      else px.p(wx + 1, fy + 1, mixc(winD, pal.sky[3], 0.6));
      px.rect(wx - 1, fy + 9, wx + 7, fy + 10, pal.stone[2]); // sill
    }
    // fire escape
    if (!stone && hash(b, salt + 4) < 0.55) {
      const fx = x0 + w - 16;
      for (let fy = top + 15, k = 0; fy < base - 26; fy += 13, k++) {
        px.rect(fx - 2, fy, fx + 14, fy + 1, pal.ink);
        for (let r = 0; r < 16; r += 2) px.p(fx - 2 + r, fy - 2, pal.ink);
        px.rect(fx - 2, fy - 3, fx + 14, fy - 2, pal.ink);
        px.line(k % 2 ? fx : fx + 11, fy + 1, k % 2 ? fx + 11 : fx, fy + 12, pal.ink);
      }
    }
    // storefront: glass + striped awning
    const sy = base - 22;
    px.rect(x0 + 2, sy, x0 + w - 2, base, pal.ink);
    px.rect(x0 + 4, sy + 6, x0 + w - 4, base - 1, mixc(win, pal.ink, hash(b, salt + 5) < 0.6 ? 0.45 : 0.8));
    px.rect(x0 + 4, sy + 6, x0 + w - 4, sy + 7, mixc(win, pal.cream, 0.3));
    const aw = hash(b, salt + 6) < 0.5 ? neons[0] : pal.leaf[3];
    px.poly([[x0 + 1, sy + 7], [x0 + w - 1, sy + 7], [x0 + w - 3, sy], [x0 + 3, sy]], pal.ink);
    for (let x = x0 + 3; x < x0 + w - 3; x += 4) px.rect(x, sy + 1, x + 2, sy + 6, mixc(aw, pal.ink, 0.25));
    for (let x = x0 + 5; x < x0 + w - 3; x += 4) px.rect(x, sy + 1, x + 2, sy + 6, mixc(pal.cream, pal.ink, 0.35));
    // neon
    if (neon && hash(b, salt + 7) < 0.92) {
      const col = neons[(b + 400) % 2 === 0 ? 0 : hash(b, salt + 8) < 0.5 ? 1 : 2], sxn = x0 + (hash(b, salt + 9) < 0.5 ? 3 : w - 9);
      const sh = 20 + Math.floor(hash(b, salt + 10) * 14), syn = sy - sh - 6;
      if (bladeSign(c, sxn, syn, sh, col, b + salt)) glows.push([sxn + 2.5, syn + sh / 2, col]);
    }
    // marquee with chasing bulbs on one building in five
    if (neon && hash(b, salt + 11) < 0.2) {
      const my = sy - 10, mx0 = x0 + 4, mx1 = x0 + w - 4;
      px.rect(mx0 - 1, my - 1, mx1 + 1, my + 8, pal.ink);
      px.rect(mx0, my, mx1, my + 7, mixc(neons[2], pal.ink, 0.6));
      let k = 0;
      for (let x = mx0; x < mx1; x += 2) { px.p(x, my, (k + Math.floor(t * 10)) % 3 === 0 ? pal.cream : neons[2]); px.p(x, my + 6, (k + Math.floor(t * 10)) % 3 === 1 ? pal.cream : neons[2]); k++; }
      for (let x = mx0 + 3; x < mx1 - 3; x += 4) px.rect(x, my + 2, x + 2, my + 5, pal.ink); // letters (abstract)
      glows.push([(mx0 + mx1) / 2, my + 3, neons[2]]);
    }
  }
  return glows;
}

// ------------------------------------------------------------------ STREET
export function street(c: Ctx) {
  const {px, pal, fl, t} = c;
  skyBands(px, pal.sky, -20, fl - 70);
  stars(c, 24, 90);
  px.glow(px.ox + px.W * 0.55, fl - 80, 150, 70, X(pal, 'haze', pal.far2), 0.4, 4);
  decoTowers(c, 0.08, fl - 30, 401, 70, 135);
  decoTowers(c, 0.18, fl - 24, 451, 50, 95);
  const glows = brickRow(c, 0.45, fl - 14, 501, true);
  for (const [x, y, col] of glows) px.glow(x, y, 16, 20, col, 0.35, 3);
  // sidewalk + curb
  px.rect(px.ox - 2, fl - 14, px.ox + px.W + 2, fl - 3, pal.stone[1]);
  for (let x = Math.floor(px.ox / 12) * 12; x < px.ox + px.W + 12; x += 12) px.rect(x, fl - 14, x + 1, fl - 3, pal.stone[0]);
  px.rect(px.ox - 2, fl - 14, px.ox + px.W + 2, fl - 13, pal.stone[2]);
  px.rect(px.ox - 2, fl - 3, px.ox + px.W + 2, fl, pal.stone[2]);
  px.rect(px.ox - 2, fl - 1, px.ox + px.W + 2, fl, pal.ink);
  // wet road
  const g = pal.ground;
  for (let y = fl; y < px.oy + px.H + 2; y++) {
    const u = (y - fl) / (px.H - fl);
    px.rect(px.ox - 2, y, px.ox + px.W + 2, y + 1, u < 0.12 ? g[3] : u < 0.5 ? g[2] : u < 0.8 ? g[1] : g[0]);
  }
  // neon + window reflections: wobbly dithered streaks
  for (const [x, , col] of glows) {
    const sx = x - (x - px.ox) * 0 ; // same world x
    for (let y = fl + 2; y < fl + 34; y++) {
      const wob = Math.round(Math.sin(y * 0.9 + t * 3 + x) * 1.2);
      const d = 0.55 * (1 - (y - fl) / 34);
      for (let k = -1; k <= 1; k++) if (bayer(Math.round(sx + k + wob - px.ox), y - px.oy) < d * (k === 0 ? 1 : 0.5)) px.p(sx + k + wob, y, mixc(col, g[2], 0.35));
    }
  }
  // lane dashes
  for (let x = Math.floor(px.ox / 26) * 26 - 26; x < px.ox + px.W + 26; x += 26) px.rect(x, fl + 22, x + 12, fl + 24, mixc(pal.gold, g[2], 0.55));
  // manhole with steam
  const mx = 104 + Math.floor(px.ox / 140) * 140;
  for (const m of [mx - 140, mx, mx + 140]) {
    px.ellipse(m, fl + 12, 7, 2, pal.ink);
    px.ellipse(m, fl + 12, 5, 1.2, g[3]);
    for (let i = 0; i < 6; i++) {
      const ph = (t * 0.45 + i / 6) % 1;
      px.circle(m + Math.sin(t * 1.3 + i * 2) * 3 * ph, fl + 10 - ph * 60, 3 + ph * 9, mixc(pal.smoke[3], X(pal, 'haze', pal.far2), 0.4), 0.5 * (1 - ph));
    }
  }
}

// ------------------------------------------------------------------ PARK
function gnarled(px: Pix, x: number, y: number, ang: number, len: number, w: number, depth: number, col: Col, colL: Col, seed: number) {
  const x1 = x + Math.sin(ang) * len, y1 = y - Math.cos(ang) * len;
  const mx = (x + x1) / 2 + Math.cos(ang) * len * 0.18 * (hash(seed, 1) - 0.5) * 2, my = (y + y1) / 2;
  px.line(x, y, mx, my, col, Math.max(1, Math.round(w)));
  px.line(mx, my, x1, y1, col, Math.max(1, Math.round(w * 0.8)));
  if (w >= 3) px.line(x - 1, y, mx - 1, my, colL, 1);
  if (depth <= 0 || len < 4) return;
  const n = depth > 3 ? 2 : 2 + (hash(seed, 2) < 0.4 ? 1 : 0);
  for (let k = 0; k < n; k++) {
    const da = (k - (n - 1) / 2) * (0.7 + hash(seed * 3 + k, 3) * 0.5) + (hash(seed, 4) - 0.5) * 0.4;
    gnarled(px, x1, y1, ang + da, len * (0.62 + hash(seed * 7 + k, 5) * 0.2), w * 0.62, depth - 1, col, colL, seed * 5 + k + 1);
  }
}
function statue(px: Pix, pal: Pal, x: number, base: number) {
  px.rect(x - 7, base - 16, x + 7, base, pal.stone[1]);
  px.rect(x - 7, base - 16, x - 5, base, pal.stone[2]);
  px.rect(x - 8, base - 18, x + 8, base - 16, pal.stone[2]);
  px.poly([[x - 6, base - 18], [x + 6, base - 18], [x + 3, base - 34], [x - 3, base - 34]], pal.stone[1]); // robe
  px.poly([[x - 6, base - 18], [x - 1, base - 18], [x - 2, base - 34], [x - 3, base - 34]], pal.stone[2]);
  px.ellipse(x, base - 37, 3.5, 4, pal.stone[1]); // hooded head
  px.ellipse(x - 1, base - 38, 2, 3, pal.stone[2]);
  px.line(x + 3, base - 30, x + 8, base - 38, pal.stone[1], 2); // raised arm
}
function lampPost(c: Ctx, x: number, base: number, h: number) {
  const {px, pal, t} = c, occ = X(pal, 'occult', pal.leaf[4]);
  px.rect(x - 1, base - h, x + 1, base, pal.ink);
  px.rect(x - 2, base - 3, x + 2, base, pal.ink);
  px.rect(x - 3, base - h - 6, x + 3, base - h, pal.ink);
  const on = Math.floor(t * 9 + x) % 29 !== 0;
  px.rect(x - 2, base - h - 5, x + 2, base - h - 1, on ? occ : pal.leaf[1]);
  px.p(x, base - h - 7, pal.ink);
  if (on) px.glow(x, base - h - 3, 14, 14, occ, 0.4, 3);
}
export function park(c: Ctx) {
  const {px, pal, fl, t} = c;
  const dusk = X(pal, 'dusk', pal.sky[4]);
  skyBands(px, [pal.sky[0], pal.sky[1], mixc(pal.sky[2], dusk, 0.4), mixc(pal.sky[3], dusk, 0.6), dusk], -10, fl - 60);
  stars(c, 18, 80);
  // moon
  const mxp = px.ox * 0.95 + px.W * 0.22;
  px.glow(mxp, 52, 40, 40, pal.sun, 0.3, 4);
  px.circle(mxp, 52, 8, mixc(pal.sun, pal.cream, 0.4));
  px.circle(mxp + 3, 50, 7, mixc(pal.sky[1], dusk, 0.3));
  // far gothic skyline: spires + a rose window
  const w1 = L(px, 0.1);
  for (let i = -2; i < 9; i++) {
    const lx = w1(i * 30 + hash(i, 601) * 12), h = 50 + hash(i, 602) * 60, w = 10 + hash(i, 603) * 12, base = fl - 34;
    px.rect(lx, base - h, lx + w, base, pal.far);
    px.poly([[lx - 1, base - h], [lx + w + 1, base - h], [lx + w / 2, base - h - 18 - hash(i, 604) * 18]], pal.far);
    px.rect(lx, base - h, lx + 1, base, pal.far2);
    if (hash(i, 605) < 0.35) { px.circle(lx + w / 2, base - h + 10, 3, mixc(X(pal, 'window', pal.gold), pal.far, 0.35)); px.p(lx + w / 2, base - h + 10, pal.far); }
    for (let y = base - h + 18; y < base - 4; y += 6) if (hash(i * 53 + y, 606) < 0.25) px.rect(lx + 3, y, lx + 4, y + 3, mixc(X(pal, 'window', pal.gold), pal.far, 0.5));
  }
  // big dead tree (parallax 0.55)
  const w3 = L(px, 0.55);
  for (const tx of [30, 175, 320]) {
    const x = w3(tx), sd = Math.floor(tx);
    px.poly([[x - 7, fl - 30], [x + 7, fl - 30], [x + 4, fl - 70], [x - 3, fl - 70]], X(pal, 'bark', pal.ink));
    gnarled(px, x, fl - 66, -0.15 + Math.sin(t * 0.5 + tx) * 0.01, 26, 6, 5, X(pal, 'bark', pal.ink), X(pal, 'barkL', pal.mid), sd);
    gnarled(px, x - 2, fl - 58, -1.0, 18, 4, 4, X(pal, 'bark', pal.ink), X(pal, 'barkL', pal.mid), sd + 7);
    gnarled(px, x + 2, fl - 54, 1.05, 18, 4, 4, X(pal, 'bark', pal.ink), X(pal, 'barkL', pal.mid), sd + 13);
  }
  // stone bridge with balustrade and arches (parallax 0.75)
  const w4 = L(px, 0.75), deck = fl - 40, plaza = X(pal, 'plaza', pal.stone[3]), plazaD = X(pal, 'plazaD', pal.stone[2]);
  const bx0 = w4(-60), bx1 = w4(400);
  px.rect(bx0, deck, bx1, fl - 14, pal.stone[1]);
  px.rect(bx0, deck, bx1, deck + 2, pal.stone[2]);
  for (let a = -60; a < 400; a += 56) {
    const ax = w4(a + 28);
    px.ellipse(ax, fl - 14, 20, 18, pal.shadow);
    px.ellipse(ax, fl - 12, 18, 15, pal.ink);
    for (let k = -20; k <= 20; k += 4) px.p(ax + k, fl - 14 - Math.round(Math.sqrt(Math.max(0, 1 - (k / 20) ** 2)) * 18), pal.stone[2]);
  }
  px.rect(bx0, deck - 8, bx1, deck - 6, pal.stone[2]);
  for (let x = Math.floor((px.ox - 4) / 3) * 3; x < px.ox + px.W + 4; x += 3) {
    const xx = w4(Math.round(x - px.ox * 0.25) - ((Math.round(x - px.ox * 0.25)) % 3)) ;
    px.rect(xx, deck - 6, xx + 1, deck, pal.stone[1]);
  }
  for (let a = -60; a < 400; a += 56) { lampPost(c, w4(a), deck - 6, 14); }
  // statues on pedestals in the plaza
  const w5 = L(px, 0.9);
  for (const sx of [10, 120, 230]) statue(px, pal, w5(sx), fl - 6);
  // pale plaza with grass patches
  for (let y = fl - 14; y < px.oy + px.H + 2; y++) {
    const u = (y - fl + 14) / (px.H - fl + 14);
    px.rect(px.ox - 2, y, px.ox + px.W + 2, y + 1, u < 0.08 ? pal.stone[3] : u < 0.45 ? plaza : u < 0.75 ? plazaD : pal.stone[2]);
  }
  for (let i = -1; i < 6; i++) {
    const gx = Math.floor(px.ox / 60) * 60 + i * 60 + 20 + hash(i + Math.floor(px.ox / 60), 671) * 20;
    px.ellipse(gx, fl + 8, 12, 3, pal.leaf[1]);
    px.ellipse(gx - 1, fl + 7.5, 10, 2, pal.leaf[2]);
    px.rect(gx - 7, fl + 6, gx - 3, fl + 7, pal.leaf[3]);
  }
  // low mist
  for (let i = 0; i < 5; i++) {
    const mx = px.ox + ((hash(i, 681) * 200 + t * 4) % (px.W + 60)) - 30;
    px.ellipse(mx, fl - 12, 26, 4, mixc(plaza, pal.sky[3], 0.4), 0.35);
  }
}

// ------------------------------------------------------------------ GARDEN
function glowTree(c: Ctx, x: number, base: number, s: number, seed: number) {
  const {px, pal, t} = c;
  px.rect(x - 2, base - s * 0.5, x + 2, base, pal.ink);
  px.line(x, base - s * 0.45, x - s * 0.2, base - s * 0.7, pal.ink, 2);
  px.line(x, base - s * 0.45, x + s * 0.22, base - s * 0.75, pal.ink, 2);
  const blobs = 9, cy = base - s * 0.82;
  const pos = (i: number) => {
    const a = (i / blobs) * Math.PI * 2 + seed;
    return [x + Math.cos(a) * s * 0.3, cy + Math.sin(a) * s * 0.2 + Math.round(Math.sin(t * 1.2 + i) * 0.5), s * (0.18 + 0.1 * hash(seed * 11 + i, 701))];
  };
  // dark mass, mid body, lit tops (light comes from above: the emerald lamps)
  for (let i = 0; i < blobs; i++) { const [bx, by, r] = pos(i); px.circle(bx + 1, by + 1, r, pal.leaf[0]); }
  for (let i = 0; i < blobs; i++) { const [bx, by, r] = pos(i); px.circle(bx, by - 0.5, r * 0.88, pal.leaf[1]); }
  for (let i = 0; i < blobs; i++) { const [bx, by, r] = pos(i); px.circle(bx - 0.5, by - r * 0.3, r * 0.62, pal.leaf[2]); }
  for (let i = 0; i < blobs; i++) { const [bx, by, r] = pos(i); px.circle(bx - 1, by - r * 0.55, r * 0.3, pal.leaf[3]); }
  // leaf clusters: little 2px dark notches and bright specks
  for (let i = 0; i < 26; i++) {
    const lx = x + (hash(seed * 7 + i, 702) - 0.5) * s * 0.85, ly = cy + (hash(seed * 5 + i, 703) - 0.5) * s * 0.5;
    if (px.get(lx - px.ox, ly - px.oy) === pal.leaf[1] || px.get(lx - px.ox, ly - px.oy) === pal.leaf[2]) {
      px.p(lx, ly, i % 3 ? pal.leaf[0] : pal.leaf[4]); if (i % 3) px.p(lx + 1, ly, pal.leaf[0]);
    }
  }
}
function pillar(c: Ctx, x: number, base: number, h: number) {
  const {px, pal} = c;
  px.rect(x - 7, base - h, x + 7, base, pal.stone[1]);
  px.rect(x - 7, base - h, x - 4, base, pal.stone[2]);
  px.rect(x + 5, base - h, x + 7, base, pal.stone[0]);
  px.rect(x - 9, base - h - 4, x + 9, base - h, pal.stone[2]);
  px.rect(x - 9, base - h - 1, x + 9, base - h, pal.ink);
  px.rect(x - 9, base - 6, x + 9, base, pal.stone[2]);
  // carved band of abstract marks (not words)
  for (let y = base - h + 8; y < base - 12; y += 5) px.rect(x - 1, y, x + 1, y + 3, pal.stone[0]);
  px.circle(x, base - h + 4, 2, pal.stone[0]);
}
export function garden(c: Ctx) {
  const {px, pal, fl, t} = c, occ = X(pal, 'occult', pal.leaf[4]);
  skyBands(px, [pal.ink, mixc(pal.sky[0], pal.leaf[0], 0.5), mixc(pal.sky[1], pal.leaf[0], 0.5), mixc(pal.sky[2], pal.leaf[1], 0.45), mixc(pal.sky[3], pal.leaf[1], 0.5)], -10, fl - 50);
  stars(c, 14, 70);
  // searchlight beams sweeping from behind the spire
  const sx = px.ox * 0.92 + px.W * 0.5;
  for (const k of [0, 1]) {
    const a = (k ? 0.35 : -0.35) + Math.sin(t * 0.6 + k * 2) * 0.22, len = 220;
    const ex = sx + Math.sin(a) * len, ey = fl - 60 - Math.cos(a) * len;
    px.tintPoly([[sx - 1, fl - 60], [sx + 1, fl - 60], [ex + 7, ey], [ex - 7, ey]], occ, 0.12);
    px.tintPoly([[sx, fl - 60], [sx + 1, fl - 60], [ex + 2, ey], [ex - 2, ey]], occ, 0.12);
  }
  // spire
  px.rect(sx - 7, fl - 120, sx + 7, fl - 30, pal.far);
  px.poly([[sx - 8, fl - 120], [sx + 8, fl - 120], [sx, fl - 168]], pal.far);
  px.rect(sx - 7, fl - 120, sx - 5, fl - 30, pal.far2);
  for (let y = fl - 112; y < fl - 40; y += 8) px.rect(sx - 1, y, sx + 1, y + 4, mixc(occ, pal.far, 0.5));
  // pavilion (domed) glowing green
  const w2 = L(px, 0.35), pvx = w2(68);
  px.glow(pvx, fl - 40, 30, 22, occ, 0.35, 3);
  px.ellipse(pvx, fl - 52, 12, 8, pal.stone[1]);
  px.rect(pvx - 12, fl - 52, pvx + 12, fl - 30, pal.stone[1]);
  for (let k = -9; k <= 9; k += 6) px.rect(pvx + k - 1, fl - 48, pvx + k + 2, fl - 32, mixc(occ, pal.leaf[2], 0.3));
  px.rect(pvx - 14, fl - 32, pvx + 14, fl - 29, pal.stone[2]);
  // rows of glowing trees (two depths)
  const w3 = L(px, 0.45);
  for (let i = -2; i < 8; i++) glowTree(c, w3(i * 46 + 10), fl - 22, 54 + hash(i, 711) * 14, i + 3);
  px.glow(px.ox + px.W / 2, fl - 50, 90, 40, occ, 0.18, 3);
  const w4 = L(px, 0.7);
  for (let i = -2; i < 8; i++) if (hash(i, 721) < 0.6) glowTree(c, w4(i * 70 + 40), fl - 12, 72 + hash(i, 722) * 16, i + 17);
  // pillars
  const w5 = L(px, 0.85);
  for (let i = -1; i < 5; i++) pillar(c, w5(i * 90 + 6), fl - 12, 74);
  // hedges with a lit top edge
  px.rect(px.ox - 2, fl - 16, px.ox + px.W + 2, fl - 6, pal.leaf[1]);
  px.rect(px.ox - 2, fl - 16, px.ox + px.W + 2, fl - 15, pal.leaf[3]);
  for (let x = Math.floor(px.ox / 3) * 3; x < px.ox + px.W + 3; x += 3) if (hash(x, 731) < 0.5) px.p(x, fl - 17, pal.leaf[3]);
  px.rect(px.ox - 2, fl - 6, px.ox + px.W + 2, fl, pal.stone[2]);
  px.rect(px.ox - 2, fl - 1, px.ox + px.W + 2, fl, pal.ink);
  // stone path tiles
  for (let y = fl; y < px.oy + px.H + 2; y++) {
    const u = (y - fl) / (px.H - fl);
    px.rect(px.ox - 2, y, px.ox + px.W + 2, y + 1, u < 0.1 ? pal.stone[2] : u < 0.55 ? pal.stone[1] : pal.stone[0]);
  }
  for (let row = 0, y = fl + 6; y < px.oy + px.H; y += 9 + row * 2, row++) {
    px.rect(px.ox - 2, y, px.ox + px.W + 2, y + 1, pal.ink);
    const step = 16 + row * 4;
    for (let x = Math.floor(px.ox / step) * step + (row % 2) * (step / 2); x < px.ox + px.W + step; x += step) px.rect(x, y - 8 - row * 2, x + 1, y, pal.ink);
  }
  // low green fog drifting
  for (let i = 0; i < 6; i++) {
    const mx = px.ox + ((hash(i, 741) * 220 + t * 5 * (i % 2 ? 1 : -1)) % (px.W + 70)) - 35;
    px.ellipse(mx, fl + 2 + (i % 3) * 6, 30, 5, mixc(occ, pal.stone[1], 0.6), 0.3);
  }
}
