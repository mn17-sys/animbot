// Sets (painted backgrounds) and props, drawn as SVG in world pixels.
import React from 'react';
import {
  D, INK, Light, PI, Pt, RGB, Rng, WARM, clamp, cos, css, hexRgb, linspace, mix, range, rot, shade, sin,
} from './lib';

type PropFn = (d: D, x: number, y: number, s: number, t: number, c: RGB | null, spec: any, sc: Scene) => Light[];
const ow = (s: number) => Math.max(2, s * 0.018);

// ------------------------------------------------------------------ props
const p_big_clock: PropFn = (d, x, y, s, t, c, spec) => {
  const r = s / 2, face = c || [232, 196, 128];
  d.ellipse([x - r * 1.06, y - r * 1.06, x + r * 1.06, y + r * 1.06], shade(face, 0.45));
  d.ellipse([x - r, y - r, x + r, y + r], face, INK, ow(s) + 1);
  for (const rr of [0.62, 0.3]) d.ellipse([x - r * rr, y - r * rr, x + r * rr, y + r * rr], null, shade(face, 0.55), ow(s) / 2);
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * 2 * PI, r0 = r * (i % 5 === 0 ? 0.86 : 0.92);
    d.line([x + cos(a) * r0, y + sin(a) * r0, x + cos(a) * r * 0.97, y + sin(a) * r * 0.97], shade(face, 0.4), ow(s) / (i % 5 === 0 ? 1 : 2));
  }
  const speed = Number(spec.speed ?? 1), base = Number(spec.hour ?? 10.1);
  const m = (base % 1) * 2 * PI + t * 0.5 * speed, h = (base / 12) * 2 * PI + (t * 0.5 * speed) / 12;
  for (const [ang, ln, w] of [[h, 0.45, 2.2], [m, 0.72, 1.4]]) {
    const a = ang - PI / 2;
    d.line([x, y, x + cos(a) * r * ln, y + sin(a) * r * ln], [90, 70, 60], ow(s) * w);
  }
  d.circle(x, y, r * 0.04, [90, 70, 60]);
  return [[x, y, r * 1.25, [255, 190, 110], 0.5], [x, y, r * 2.2, [255, 170, 90], 0.18]];
};
const p_wall_clock: PropFn = (d, x, y, s, t, c, spec, sc) =>
  p_big_clock(d, x, y, s, t, c || [240, 232, 210], {...spec, speed: spec.speed ?? 4}, sc);
const p_pendulum: PropFn = (d, x, y, s, t, c, spec) => {
  d.rect([x - s * 0.04, y - s * 0.02, x + s * 0.04, y + s * 0.03], [80, 65, 50], INK);
  const period = Number(spec.period ?? 2), a = 0.22 * sin((t * 2 * PI) / period);
  const bx = x + sin(a) * s, by = y + cos(a) * s;
  d.line([x, y, bx, by], [110, 90, 60], Math.max(3, s * 0.022));
  const r = s * 0.11;
  d.circle(bx, by, r, c || [150, 130, 70], INK, ow(s));
  return [];
};
const p_gear: PropFn = (d, x, y, s, t, c, spec) => {
  const col = c || [128, 112, 80], r = s / 2, teeth = Math.max(8, Math.floor(s / 18));
  const rr_ = t * Number(spec.speed ?? 0.4) * (Math.floor(x) % 2 ? 1 : -1);
  const pts: Pt[] = [];
  for (let i = 0; i < teeth * 4; i++) {
    const a = rr_ + (i / (teeth * 4)) * 2 * PI, rr = [1, 2].includes(i % 4) ? r : r * 0.84;
    pts.push([x + cos(a) * rr, y + sin(a) * rr]);
  }
  d.polygon(pts, col, INK);
  d.ellipse([x - r * 0.62, y - r * 0.62, x + r * 0.62, y + r * 0.62], null, shade(col, 0.6), ow(s));
  for (let k = 0; k < 4; k++) {
    const a = rr_ + (k * PI) / 2;
    d.line([x, y, x + cos(a) * r * 0.62, y + sin(a) * r * 0.62], shade(col, 0.6), ow(s));
  }
  d.circle(x, y, r * 0.12, shade(col, 0.5));
  return [];
};
const p_table: PropFn = (d, x, y, s, t, c) => {
  const col = c || [112, 82, 58], w = s * 2.2;
  d.rect([x - w / 2, y - s, x + w / 2, y - s * 0.9], col, INK, ow(s));
  for (const lx of [x - w / 2 + s * 0.08, x + w / 2 - s * 0.14]) d.rect([lx, y - s * 0.9, lx + s * 0.06, y], shade(col, 0.8), INK, ow(s) / 2);
  return [];
};
const p_stool: PropFn = (d, x, y, s, t, c) => {
  const col = c || [112, 82, 58];
  d.rect([x - s * 0.5, y - s, x + s * 0.5, y - s * 0.86], col, INK, ow(s));
  for (const lx of [-0.42, 0.32]) d.rect([x + lx * s, y - s * 0.86, x + (lx + 0.1) * s, y], shade(col, 0.8), INK, 1);
  return [];
};
const p_chair: PropFn = (d, x, y, s, t, c) => {
  const col = c || [112, 82, 58];
  d.rect([x - s * 0.25, y - s * 0.5, x + s * 0.25, y - s * 0.44], col, INK, ow(s));
  d.rect([x + s * 0.2, y - s, x + s * 0.26, y - s * 0.44], col, INK, 1);
  for (const lx of [-0.22, 0.18]) d.rect([x + lx * s, y - s * 0.44, x + (lx + 0.05) * s, y], shade(col, 0.8), INK, 1);
  return [];
};
const p_lantern: PropFn = (d, x, y, s, t) => {
  const w = s * 0.32;
  d.rect([x - w, y - s * 0.8, x + w, y - s * 0.1], [255, 228, 160], INK, ow(s));
  d.rect([x - w * 1.2, y - s * 0.1, x + w * 1.2, y], [70, 60, 50], INK, 1);
  d.rect([x - w * 1.1, y - s * 0.9, x + w * 1.1, y - s * 0.8], [70, 60, 50], INK, 1);
  d.arc([x - w * 0.7, y - s * 1.15, x + w * 0.7, y - s * 0.75], 180, 360, INK, ow(s));
  const flick = 0.85 + 0.15 * sin(t * 13 + x) * sin(t * 4.1);
  return [[x, y - s * 0.45, s * 5.5, WARM, 0.6 * flick]];
};
const p_candle: PropFn = (d, x, y, s, t) => {
  const w = s * 0.16;
  d.rect([x - w, y - s * 0.7, x + w, y], [240, 230, 205], INK, 1);
  const fl = 1 + 0.15 * sin(t * 19 + x);
  d.ellipse([x - w * 0.6, y - s * (0.7 + 0.3 * fl), x + w * 0.6, y - s * 0.7], [255, 210, 110]);
  return [[x, y - s * 0.85, s * 6, WARM, 0.5 * (0.85 + 0.15 * sin(t * 11 + x))]];
};
const p_lamp: PropFn = (d, x, y, s, t, c) => {
  d.rect([x - s * 0.2, y - s * 0.05, x + s * 0.2, y], [60, 50, 45]);
  d.line([x, y, x, y - s * 0.7], [60, 50, 45], Math.max(2, s * 0.04));
  d.polygon([[x - s * 0.3, y - s * 0.6], [x - s * 0.15, y - s], [x + s * 0.15, y - s], [x + s * 0.3, y - s * 0.6]], c || [240, 200, 130], INK);
  return [[x, y - s * 0.7, s * 4.5, WARM, 0.6]];
};
const p_window: PropFn = (d, x, y, s, t, c) => {
  const col = c || [190, 205, 240], w = s * 0.28;
  d.pieslice([x - w, y - s * 0.3 - w, x + w, y - s * 0.3 + w], 180, 360, col, INK, ow(s));
  d.rect([x - w, y - s * 0.3, x + w, y + s * 0.5], col, INK, ow(s));
  d.rect([x - w + 2, y - s * 0.32, x + w - 2, y - s * 0.27], col);
  return [[x, y, s * 2.2, col, 0.35]];
};
const p_door: PropFn = (d, x, y, s, t, c) => {
  const col = c || [100, 70, 50], w = s * 0.25;
  d.rect([x - w, y - s, x + w, y], col, INK, ow(s));
  d.rect([x - w * 0.75, y - s * 0.9, x + w * 0.75, y - s * 0.55], null, shade(col, 0.7), ow(s));
  d.rect([x - w * 0.75, y - s * 0.45, x + w * 0.75, y - s * 0.1], null, shade(col, 0.7), ow(s));
  d.ellipse([x + w * 0.55, y - s * 0.52, x + w * 0.75, y - s * 0.46], [220, 180, 90]);
  return [];
};
const p_bookshelf: PropFn = (d, x, y, s, t, c) => {
  const col = c || [100, 72, 52], w = s * 0.4;
  d.rect([x - w, y - s, x + w, y], shade(col, 0.6), INK, ow(s));
  const rng = new Rng(Math.floor(x));
  for (let k = 0; k < 4; k++) {
    const sy = y - s + s * 0.04 + k * s * 0.24;
    let bx = x - w + s * 0.04;
    while (bx < x + w - s * 0.08) {
      const bw = s * rng.uniform(0.04, 0.07), bh = s * rng.uniform(0.14, 0.19);
      d.rect([bx, sy + s * 0.2 - bh, bx + bw, sy + s * 0.2], rng.choice([[150, 70, 60], [70, 100, 120], [180, 150, 90], [90, 120, 80], [120, 90, 140]]));
      bx += bw + 1;
    }
    d.rect([x - w, sy + s * 0.2, x + w, sy + s * 0.225], col);
  }
  return [];
};
const p_books: PropFn = (d, x, y, s) => {
  [[150, 70, 60], [70, 110, 130], [190, 160, 100]].forEach((col, i) => {
    const h = s / 3;
    d.rect([x - s * 0.6 + i * s * 0.05, y - h * (i + 1), x + s * 0.6 - i * s * 0.08, y - h * i], col, INK, 1);
  });
  return [];
};
const p_plant: PropFn = (d, x, y, s, t, c) => {
  d.polygon([[x - s * 0.22, y - s * 0.35], [x + s * 0.22, y - s * 0.35], [x + s * 0.17, y], [x - s * 0.17, y]], [170, 90, 60], INK);
  const col = c || [80, 130, 80];
  for (let k = 0; k < 6; k++) {
    const a = -PI / 2 + (k - 2.5) * 0.35 + 0.04 * sin(t * 1.3 + k);
    const ex = x + cos(a) * s * 0.65, ey = y - s * 0.35 + sin(a) * s * 0.65;
    d.line([x, y - s * 0.35, ex, ey], shade(col, 0.8), Math.max(2, s * 0.03));
    d.ellipse([ex - s * 0.09, ey - s * 0.05, ex + s * 0.09, ey + s * 0.05], col);
  }
  return [];
};
const p_box: PropFn = (d, x, y, s, t, c) => {
  const col = c || [170, 130, 85];
  d.rect([x - s * 0.55, y - s, x + s * 0.55, y], col, INK, ow(s));
  d.line([x - s * 0.55, y - s * 0.75, x + s * 0.55, y - s * 0.75], shade(col, 0.7), ow(s));
  return [];
};
const p_bed: PropFn = (d, x, y, s, t, c) => {
  const col = c || [120, 140, 190];
  d.rect([x - s * 1.2, y - s * 0.55, x + s * 1.2, y - s * 0.15], col, INK, ow(s));
  d.rect([x - s * 1.25, y - s, x - s * 1.1, y], [110, 80, 55], INK, 1);
  d.rect([x + s * 1.1, y - s * 0.75, x + s * 1.25, y], [110, 80, 55], INK, 1);
  d.ellipse([x - s * 1.08, y - s * 0.75, x - s * 0.55, y - s * 0.5], [235, 230, 220], INK);
  return [];
};
const p_sign: PropFn = (d, x, y, s, t, c, spec) => {
  const col = c || [190, 160, 110];
  d.rect([x - s * 0.04, y - s * 0.6, x + s * 0.04, y], [100, 75, 55]);
  d.rect([x - s * 0.55, y - s, x + s * 0.55, y - s * 0.55], col, INK, ow(s));
  const txt = String(spec.text || '').slice(0, 18);
  if (txt) d.text(x, y - s * 0.78, txt, s * 0.22, INK);
  return [];
};
const p_fence: PropFn = (d, x, y, s, t, c) => {
  const col = c || [120, 95, 70];
  for (let k = -3; k < 4; k++) {
    const px = x + k * s * 0.4;
    d.polygon([[px - s * 0.08, y], [px - s * 0.08, y - s * 0.85], [px, y - s], [px + s * 0.08, y - s * 0.85], [px + s * 0.08, y]], col, INK);
  }
  d.rect([x - s * 1.3, y - s * 0.7, x + s * 1.3, y - s * 0.6], shade(col, 0.85));
  return [];
};
const p_tree: PropFn = (d, x, y, s, t, c) => {
  const col = c || [58, 92, 78];
  d.polygon([[x - s * 0.05, y], [x - s * 0.035, y - s * 0.5], [x + s * 0.035, y - s * 0.5], [x + s * 0.05, y]], [80, 60, 50], INK);
  const sway = sin(t * 0.9 + x) * s * 0.012;
  for (const [ox, oy, r, f] of [[0, -0.72, 0.24, 1], [-0.17, -0.55, 0.19, 0.9], [0.17, -0.56, 0.2, 0.95], [0.02, -0.5, 0.18, 0.85]]) {
    const cx = x + ox * s + sway, cy = y + oy * s;
    d.circle(cx, cy, r * s, shade(col, f), shade(col, 0.6));
  }
  return [];
};
const p_bush: PropFn = (d, x, y, s, t, c) => {
  const col = c || [60, 95, 75];
  for (const [ox, r] of [[-0.35, 0.35], [0, 0.5], [0.35, 0.38]]) d.ellipse([x + ox * s - r * s, y - r * s * 1.6, x + ox * s + r * s, y], col, shade(col, 0.6));
  return [];
};
const p_house: PropFn = (d, x, y, s, t, c) => {
  const col = c || [120, 105, 130], w = s * 0.45;
  d.rect([x - w, y - s * 0.6, x + w, y], col, INK, ow(s));
  d.polygon([[x - w * 1.15, y - s * 0.58], [x, y - s], [x + w * 1.15, y - s * 0.58]], shade(col, 0.7), INK);
  const L: Light[] = [];
  for (const wx of [-0.5, 0.5]) {
    const cx = x + wx * w, cy = y - s * 0.35;
    d.rect([cx - s * 0.08, cy - s * 0.08, cx + s * 0.08, cy + s * 0.08], [255, 205, 120], INK);
    L.push([cx, cy, s * 0.5, WARM, 0.4]);
  }
  d.rect([x - s * 0.07, y - s * 0.22, x + s * 0.07, y], [80, 60, 50], INK);
  return L;
};
const p_tower: PropFn = (d, x, y, s, t, c) => {
  const col = c || [130, 120, 110], w = s * 0.075, cy = y - s * 0.72, cr = w * 0.85;
  d.rect([x - w, y - s * 0.8, x + w, y], col, INK, ow(s) / 2 + 1);
  for (let k = 0; k < 10; k++) {
    const ly = y - s * 0.05 - k * s * 0.07;
    d.line([x - w, ly, x + w, ly], shade(col, 0.8), 1);
  }
  d.rect([x - w * 1.15, y - s * 0.84, x + w * 1.15, y - s * 0.6], shade(col, 1.05), INK, ow(s) / 2 + 1);
  d.polygon([[x - w * 1.1, y - s * 0.84], [x, y - s], [x + w * 1.1, y - s * 0.84]], shade(col, 0.75), INK);
  d.circle(x, cy, cr, [250, 228, 170], INK, ow(s) / 2);
  d.rect([x - w * 0.22, y - s * 0.07, x + w * 0.22, y], [60, 50, 50]);
  const m = t * 0.4;
  for (const [ang, ln] of [[m / 12 + 5, 0.5], [m, 0.8]]) d.line([x, cy, x + sin(ang) * cr * ln, cy - cos(ang) * cr * ln], [80, 60, 50], Math.max(1, cr * 0.1));
  return [[x, cy, cr * 4.5, [255, 205, 130], 0.55]];
};
const p_mountain: PropFn = (d, x, y, s, t, c) => {
  d.polygon([[x - s * 1.4, y], [x - s * 0.3, y - s * 0.9], [x, y - s], [x + s * 0.4, y - s * 0.75], [x + s * 1.5, y]], c || [50, 54, 104]);
  return [];
};
const p_moon: PropFn = (d, x, y, s, t, c) => {
  d.circle(x, y, s / 2, c || [238, 236, 220]);
  return [[x, y, s * 3, [180, 190, 240], 0.35]];
};
const p_sun: PropFn = (d, x, y, s, t, c) => {
  d.circle(x, y, s / 2, c || [255, 220, 140]);
  return [[x, y, s * 3.5, [255, 200, 120], 0.5]];
};
const p_stars: PropFn = (d, x, y, s, t) => {
  const rng = new Rng(7);
  for (let i = 0; i < 40; i++) {
    const sx = x + rng.uniform(-1, 1) * s * 2, sy = y + rng.uniform(-1, 1) * s * 0.6;
    const b = 0.5 + 0.5 * sin(t * rng.uniform(1, 3) + rng.uniform(0, 6));
    const v = Math.round(170 + 85 * b);
    d.circle(sx, sy, s * 0.008 * (1 + b), [v, v, Math.min(255, v + 10)]);
  }
  return [];
};
const p_cloud: PropFn = (d, x, y, s, t, c) => {
  const col = c || [90, 92, 150];
  x += t * s * 0.05;
  for (const [ox, oy, r] of [[-0.35, 0.05, 0.22], [-0.1, -0.08, 0.3], [0.2, -0.04, 0.26], [0.42, 0.06, 0.18]])
    d.ellipse([x + (ox - r) * s, y + (oy - r * 0.8) * s, x + (ox + r) * s, y + (oy + r * 0.8) * s], col);
  return [];
};
const p_streetlamp: PropFn = (d, x, y, s) => {
  d.rect([x - s * 0.02, y - s, x + s * 0.02, y], [50, 48, 60]);
  d.polygon([[x - s * 0.08, y - s], [x + s * 0.08, y - s], [x + s * 0.05, y - s * 1.1], [x - s * 0.05, y - s * 1.1]], [255, 220, 150], INK);
  return [[x, y - s * 1.02, s * 0.9, WARM, 0.55]];
};
const p_coins: PropFn = (d, x, y, s, t, c, spec) => {
  const col = c || [200, 120, 70], n = Number(spec.count || 6), h = s / Math.max(1, n);
  for (let k = 0; k < n; k++) {
    const cy = y - k * h;
    d.ellipse([x - s * 0.5, cy - h * 1.2, x + s * 0.5, cy], shade(col, 0.9 + 0.1 * (k % 2)), shade(col, 0.55));
  }
  return [];
};
const p_cup: PropFn = (d, x, y, s, t, c) => {
  d.arc([x + s * 0.25, y - s * 0.8, x + s * 0.7, y - s * 0.3], 270, 90, INK, ow(s));
  d.rect([x - s * 0.4, y - s, x + s * 0.4, y], c || [90, 150, 160], INK, ow(s));
  return [];
};
const p_laptop: PropFn = (d, x, y, s) => {
  d.polygon([[x - s * 0.6, y], [x + s * 0.6, y], [x + s * 0.5, y - s * 0.08], [x - s * 0.5, y - s * 0.08]], [90, 90, 100], INK);
  d.rect([x - s * 0.45, y - s * 0.75, x + s * 0.45, y - s * 0.1], [170, 210, 240], INK, ow(s));
  return [[x, y - s * 0.4, s * 2, [150, 200, 255], 0.4]];
};
const p_picture: PropFn = (d, x, y, s, t, c) => {
  d.rect([x - s * 0.6, y - s / 2, x + s * 0.6, y + s / 2], [150, 110, 70], INK, ow(s));
  d.rect([x - s * 0.5, y - s * 0.4, x + s * 0.5, y + s * 0.4], c || [120, 150, 170]);
  d.polygon([[x - s * 0.5, y + s * 0.4], [x - s * 0.1, y - s * 0.1], [x + s * 0.2, y + s * 0.2], [x + s * 0.5, y - s * 0.05], [x + s * 0.5, y + s * 0.4]], [90, 120, 90]);
  return [];
};

// ---- game-ish props
const rotpts = (pts: Pt[], cx: number, cy: number, a: number) => pts.map(([x, y]) => rot(x, y, cx, cy, a));

const p_zipline: PropFn = (d, x, y, s, t, c, spec, sc) => {
  const x0 = Math.min(spec.x, spec.to_x ?? 1), x1 = Math.max(spec.x, spec.to_x ?? 1);
  const pts = linspace(x0, x1, 40).map((u) => [u * sc.W, sc.cableY(u) * sc.H] as Pt);
  const w = Math.max(2, sc.U * 0.007);
  d.line(pts, [30, 26, 40], w + 2);
  d.line(pts, [150, 160, 190], Math.max(1, w / 2));
  for (const ex of [spec.x, spec.to_x ?? 1]) {
    if (ex > 0.03 && ex < 0.97) {
      const px = ex * sc.W, py = sc.cableY(ex) * sc.H;
      d.rect([px - w * 2, py - w * 3, px + w * 2, sc.floorY(ex) * sc.H], [60, 54, 70], INK);
    }
  }
  const m = pts[20];
  return [[m[0], m[1], sc.U * 0.2, [140, 170, 255], 0.12]];
};
const p_walker: PropFn = (d, x, y, s, t, c, spec) => {
  const stone = c || [92, 88, 112], trim: RGB = [140, 112, 78];
  const ca = spec.collapse_at;
  let k = ca == null || ca < 0 ? 0 : clamp((t - ca) / 1.3, 0, 1);
  k = k * k * (3 - 2 * k);
  const ang = 0.75 * k, sink = s * 0.12 * k, bob = sin(t * 1.2) * s * 0.006 * (1 - k);
  const base = y + sink;
  const P = (pts: number[][]) => rotpts(pts.map(([px, py]) => [x + px * s, base + py * s + bob] as Pt), x, base, ang);
  const shapes: [number[][], RGB][] = [
    [[[-0.2, 0], [-0.2, -0.38], [-0.07, -0.38], [-0.07, 0]], shade(stone, 0.8)],
    [[[0.07, 0], [0.07, -0.38], [0.2, -0.38], [0.2, 0]], shade(stone, 0.8)],
    [[[-0.3, -0.36], [-0.34, -0.78], [0.34, -0.78], [0.3, -0.36]], stone],
    [[[-0.45, -0.8], [-0.3, -0.86], [-0.28, -0.7], [-0.44, -0.66]], trim],
    [[[0.45, -0.8], [0.3, -0.86], [0.28, -0.7], [0.44, -0.66]], trim],
    [[[-0.44, -0.68], [-0.48, -0.32], [-0.36, -0.3], [-0.33, -0.68]], shade(stone, 0.9)],
    [[[0.44, -0.68], [0.48, -0.32], [0.36, -0.3], [0.33, -0.68]], shade(stone, 0.9)],
    [[[-0.13, -0.78], [-0.12, -0.98], [0.12, -0.98], [0.13, -0.78]], shade(stone, 1.1)],
    [[[-0.32, -0.5], [0.32, -0.5], [0.3, -0.46], [-0.3, -0.46]], trim],
  ];
  for (const [pts, col] of shapes) d.polygon(P(pts), col, INK, ow(s) * 0.6);
  const pulse = (0.75 + 0.25 * sin(t * 3)) * (1 - k);
  const core = P([[0, -0.62]])[0], eye = P([[0, -0.88]])[0];
  const glow: RGB = [255, 170, 80];
  d.circle(core[0], core[1], s * 0.06, mix([60, 50, 50], glow, pulse), INK);
  d.rect([eye[0] - s * 0.07, eye[1] - s * 0.015, eye[0] + s * 0.07, eye[1] + s * 0.015], mix([50, 40, 40], glow, pulse));
  if (k > 0 && k < 1) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI, rr = s * (0.2 + 0.5 * k);
      const px = x + cos(a) * rr * (i % 2 ? 1 : -1), py = y - sin(a) * rr * 0.25;
      d.circle(px, py, s * 0.08 * (1 - k * 0.5), [120, 110, 130, 160 * (1 - k)]);
    }
  }
  return [[core[0], core[1], s * 0.5, glow, 0.5 * pulse], [eye[0], eye[1], s * 0.25, glow, 0.3 * pulse]];
};
const p_troopers: PropFn = (d, x, y, s, t, c, spec, sc) => {
  const col = c || [90, 120, 170], n = Number(spec.count || 3), speed = Number(spec.speed || -0.04);
  const die = spec.die_at, L: Light[] = [];
  const hasDie = die != null && die >= 0;
  for (let i = 0; i < n; i++) {
    const xn = x / sc.W + (i * 0.09 * (speed < 0 ? 1 : -1) * sc.U) / sc.W + speed * (hasDie ? Math.min(t, die) : t);
    const px = xn * sc.W, py = sc.floorY(xn) * sc.H;
    const dead = hasDie && t >= die + i * 0.05;
    const k = dead ? Math.min(1, (t - die - i * 0.05) / 0.35) : 0;
    const step = sin(t * 9 + i) * (1 - k), h = s;
    const ang = (speed < 0 ? -1 : 1) * -1.45 * k;
    const R = (P: Pt[]) => rotpts(P, px, py, ang);
    const al = 255 * (1 - 0.5 * k);
    for (const lg of [[[px - h * 0.05, py - h * 0.36], [px - h * 0.05 + step * h * 0.08, py]], [[px + h * 0.05, py - h * 0.36], [px + h * 0.05 - step * h * 0.08, py]]] as Pt[][])
      d.line(R(lg), [...shade(col, 0.6), al], Math.max(2, h * 0.07));
    d.polygon(R([[px - h * 0.12, py - h * 0.35], [px + h * 0.12, py - h * 0.35], [px + h * 0.1, py - h * 0.75], [px - h * 0.1, py - h * 0.75]]), [...col, al], INK);
    const [hx, hy] = R([[px, py - h * 0.86]])[0], r = h * 0.12;
    d.circle(hx, hy, r, [...shade(col, 0.8), al], INK);
    const vis: RGB = dead ? [60, 60, 70] : [120, 230, 255];
    d.rect([hx - r * 0.8, hy - r * 0.2, hx + r * 0.8, hy + r * 0.25], [...vis, al]);
    if (!dead) L.push([hx, hy, h * 0.3, vis, 0.25]);
  }
  return L;
};
const p_urn: PropFn = (d, x, y, s, t, c) => {
  const soul = c || [110, 230, 255], w = s * 0.32;
  d.rect([x - w * 0.9, y - s * 0.25, x + w * 0.9, y], [80, 74, 92], INK);
  d.rect([x - w * 1.05, y - s * 0.29, x + w * 1.05, y - s * 0.25], [100, 92, 110], INK);
  const by = y - s * 0.29;
  d.polygon([[x - w * 0.35, by], [x - w * 0.75, by - s * 0.25], [x - w * 0.6, by - s * 0.5], [x - w * 0.3, by - s * 0.6],
    [x + w * 0.3, by - s * 0.6], [x + w * 0.6, by - s * 0.5], [x + w * 0.75, by - s * 0.25], [x + w * 0.35, by]], [70, 120, 140], INK);
  d.line([x - w * 0.7, by - s * 0.3, x + w * 0.7, by - s * 0.3], [200, 170, 90], Math.max(2, s * 0.03));
  d.ellipse([x - w * 0.32, by - s * 0.66, x + w * 0.32, by - s * 0.56], soul, INK);
  const rng = new Rng(3);
  for (let i = 0; i < 7; i++) {
    const ph = (t * 0.35 + rng.random()) % 1;
    d.circle(x + sin(t * 2 + i * 1.7) * w * 0.4, by - s * 0.62 - ph * s * 0.7, s * 0.035 * (1 - ph * 0.5), [...soul, 220 * (1 - ph)]);
  }
  return [[x, by - s * 0.6, s * 1.4, soul, 0.45 + 0.1 * sin(t * 3)]];
};

export const PROPS: Record<string, [PropFn, 'floor' | 'center', number]> = {
  big_clock: [p_big_clock, 'center', 0.55], wall_clock: [p_wall_clock, 'center', 0.12], pendulum: [p_pendulum, 'center', 0.6],
  gear: [p_gear, 'center', 0.14], table: [p_table, 'floor', 0.13], stool: [p_stool, 'floor', 0.08], chair: [p_chair, 'floor', 0.25],
  lantern: [p_lantern, 'floor', 0.06], candle: [p_candle, 'floor', 0.05], lamp: [p_lamp, 'floor', 0.1],
  window: [p_window, 'center', 0.2], door: [p_door, 'floor', 0.42], bookshelf: [p_bookshelf, 'floor', 0.45],
  books: [p_books, 'floor', 0.05], plant: [p_plant, 'floor', 0.18], box: [p_box, 'floor', 0.1],
  bed: [p_bed, 'floor', 0.18], sign: [p_sign, 'floor', 0.2], fence: [p_fence, 'floor', 0.12],
  tree: [p_tree, 'floor', 0.5], bush: [p_bush, 'floor', 0.1], house: [p_house, 'floor', 0.4],
  tower: [p_tower, 'floor', 0.85], mountain: [p_mountain, 'floor', 0.35], moon: [p_moon, 'center', 0.06],
  sun: [p_sun, 'center', 0.1], stars: [p_stars, 'center', 0.5], cloud: [p_cloud, 'center', 0.15],
  streetlamp: [p_streetlamp, 'floor', 0.45], coins: [p_coins, 'floor', 0.06], cup: [p_cup, 'floor', 0.04],
  laptop: [p_laptop, 'floor', 0.07], picture: [p_picture, 'center', 0.14],
  zipline: [p_zipline, 'center', 0], walker: [p_walker, 'floor', 0.8], troopers: [p_troopers, 'floor', 0.13], urn: [p_urn, 'floor', 0.22],
};

// ------------------------------------------------------------------ sets
type Stops = [number, RGB][];

function skyline(d: D, W: number, H: number, baseY: number, col: RGB, win: RGB, seed: number, height: number, lit: number,
  lights: Light[] | null, scale = 1) {
  const rng = new Rng(seed), U = Math.min(W, H);
  let x = -20;
  while (x < W) {
    const bw = rng.uniform(0.07, 0.16) * U * scale, bh = rng.uniform(0.3, 1) * height * H, top = baseY - bh;
    d.rect([x, top, x + bw, baseY], col);
    if (rng.random() < 0.3) d.polygon([[x, top], [x + bw / 2, top - bh * 0.15], [x + bw, top]], col);
    const ww = Math.max(3, U * 0.0107 * scale);
    for (const wy of range(top + ww * 2, baseY - ww * 2, ww * 3))
      for (const wx of range(x + ww, x + bw - ww * 1.5, ww * 2.6))
        if (rng.random() < lit) {
          d.rect([wx, wy, wx + ww, wy + ww * 1.3], win);
          if (lights && rng.random() < 0.3) lights.push([wx, wy, ww * 5, [255, 190, 110], 0.25]);
        }
    x += bw + rng.uniform(0, 0.018) * U;
  }
}

export class Scene {
  W: number; H: number; U: number; set: string; seed: number; spec: any;
  floor = 0.82; stairs: [Pt, Pt] | null = null; fog = 0; dust = false;
  lights: Light[] = []; stops: Stops = []; bg: D; notebookRect: number[] | null = null; blobs: number[][] = [];
  placed: {fn: PropFn; x: number; y: number; s: number; col: RGB | null; p: any; front: boolean}[] = [];
  id: string;

  constructor(spec: any, W: number, H: number, seed: number) {
    this.spec = spec; this.W = W; this.H = H; this.U = Math.min(W, H);
    this.set = spec.set || 'interior'; this.seed = seed; this.id = `sc${seed}`;
    this.bg = new D(`bg${seed}_`);
    this.paint();
    (spec.props || []).forEach((p: any) => this.place(p));
  }
  hasCable() {
    return (this.spec.props || []).some((p: any) => p.kind === 'zipline');
  }
  cableY(x: number) {
    const z = (this.spec.props || []).find((p: any) => p.kind === 'zipline');
    if (!z) return this.floorY(x) - 0.3;
    const x0 = Number(z.x ?? 0), y0 = Number(z.y ?? 0.35), x1 = Number(z.to_x ?? 1);
    const y1 = z.to_y != null && z.to_y >= 0 ? Number(z.to_y) : y0;
    const u = x1 !== x0 ? clamp((x - x0) / (x1 - x0), 0, 1) : 0;
    return y0 + (y1 - y0) * u + 0.025 * 4 * u * (1 - u);
  }
  floorY(x: number) {
    if (this.stairs) {
      const [[x0, y0], [x1, y1]] = this.stairs;
      const u = clamp((x - x0) / (x1 - x0), 0, 1);
      return y0 + (y1 - y0) * u;
    }
    return this.floor;
  }

  private paint() {
    const {W, H} = this, s = this.set, d = this.bg, rng = new Rng(this.seed);
    if (s === 'night_city' || s === 'dusk_city') {
      const night = s === 'night_city';
      this.stops = night ? [[0, [22, 26, 66]], [0.6, [48, 52, 112]], [0.85, [70, 66, 130]]]
        : [[0, [34, 36, 96]], [0.45, [96, 78, 150]], [0.75, [196, 128, 150]], [0.86, [232, 168, 150]]];
      this.floor = 0.88;
      const gy = H * this.floor;
      const pts: Pt[] = [[0, gy], ...range(0, W + 40, 40).map((x) => [x, gy - H * (0.12 + 0.06 * sin((x / W) * 5 + this.seed))] as Pt), [W, gy]];
      d.polygon(pts, night ? [40, 44, 96] : [88, 70, 120]);
      skyline(d, W, H, gy, night ? [44, 46, 94] : [80, 62, 112], [150, 130, 110], this.seed, 0.22, 0.12, null, 0.8);
      skyline(d, W, H, gy, night ? [32, 32, 68] : [52, 40, 80], [255, 200, 110], this.seed + 1, 0.15, 0.3, this.lights);
      d.rect([0, gy, W, H], [26, 26, 52]);
      d.line([0, gy, W, gy], [120, 120, 170], Math.max(1, H / 400));
      this.fog = 0.25;
    } else if (['interior', 'workshop', 'interior_warm'].includes(s)) {
      const warm = s === 'interior_warm';
      const top: RGB = warm ? [150, 110, 90] : [62, 66, 134], bot: RGB = warm ? [110, 78, 70] : [44, 46, 104];
      this.stops = [[0, top], [0.82, bot], [1, shade(bot, 0.7)]];
      const pts: Pt[] = [[0, H * 0.75], ...range(0, W + 40, 40).map((x) => [x, H * (0.45 + 0.12 * sin((x / W) * 4 + this.seed) + 0.05 * sin((x / W) * 11))] as Pt), [W, H * 0.82], [0, H * 0.82]];
      d.polygon(pts, [...shade(bot, 0.85), 150]);
      for (let k = 0; k < 5; k++) {
        const y = H * (0.5 + k * 0.065);
        d.line([W * 0.35, y, W, y], [...shade(top, 1.15), 60], Math.max(1, H / 500));
      }
      this.floor = 0.82;
      const gy = H * this.floor;
      d.rect([0, gy, W, H], shade(bot, 0.75));
      d.line([0, gy, W, gy], [170, 165, 190, 200], Math.max(1, H / 350));
      if (s === 'workshop') d.rect([W * 0.42, 0, W, H * 0.055], [70, 58, 52], INK);
      this.fog = 0.55; this.dust = true;
    } else if (s === 'lane') {
      this.stops = [[0, [26, 20, 54]], [0.5, [62, 44, 96]], [0.8, [96, 62, 110]]];
      this.floor = 0.82;
      const gy = H * this.floor;
      skyline(d, W, H, gy, [46, 36, 78], [170, 130, 120], this.seed, 0.42, 0.1, null, 1);
      skyline(d, W, H, gy, [36, 28, 58], [255, 196, 120], this.seed + 5, 0.26, 0.28, this.lights, 1.3);
      d.rect([0, gy, W, H], [44, 36, 56]);
      d.rect([0, gy, W, gy + Math.max(3, H * 0.008)], [90, 80, 104]);
      for (let k = 0; k < 14; k++) {
        const yy = gy + (H - gy) * (k / 14) ** 1.4;
        d.line([0, yy, W, yy], [54, 46, 66], 1);
      }
      for (let k = 0; k <= Math.floor(W / (this.U * 0.08)); k++) {
        const xx = k * this.U * 0.08;
        d.line([xx, gy, xx + (xx - W / 2) * 0.6, H], [52, 44, 64], 1);
      }
      this.fog = 0.4;
    } else if (s === 'stairwell') {
      this.stops = [[0, [70, 64, 92]], [1, [88, 80, 104]]];
      const bh = this.U * 0.045;
      for (let row = 0; row <= Math.floor(H / bh); row++) {
        const y = row * bh;
        d.line([0, y, W, y], [60, 55, 80], Math.max(1, H / 500));
        for (const x of range(-(row % 2) * bh, W, bh * 2)) d.line([x, y, x, y + bh], [60, 55, 80], Math.max(1, H / 500));
      }
      const rise = Math.min(0.66, (0.37 * W) / H);
      this.stairs = [[0, 1], [1, 1 - rise]];
      const xstep = (this.U * 0.066) / W;
      const pts: Pt[] = [[0, H]];
      let x = 0, y = 1;
      while (x < 1.05) {
        pts.push([x * W, y * H], [(x + xstep) * W, y * H]);
        x += xstep; y -= rise * xstep;
        pts.push([x * W, y * H]);
      }
      pts.push([W, H]);
      d.polygon(pts, [118, 108, 128]);
      d.line(pts.slice(1, -1), [80, 72, 96], Math.max(1, H / 300));
      const [wy0, wy1] = H > W ? [0.36, 0.44] : [0.16, 0.28], [wx0, wx1] = H > W ? [0.1, 0.14] : [0.11, 0.13];
      this.lights.push([(W * (wx0 + wx1)) / 2, (H * (wy0 + wy1)) / 2, this.U * 0.25, [170, 180, 230], 0.3]);
      d.rect([W * wx0, H * wy0, W * wx1, H * wy1], [170, 185, 230], INK, 1, W * 0.01);
      this.fog = 0.15;
    } else if (s === 'notebook') {
      this.stops = [[0, [40, 42, 96]], [1, [30, 30, 70]]];
      const portrait = H > W;
      const [x0, x1, y0, y1] = portrait ? [W * 0.06, W * 0.94, H * 0.2, H * 0.8] : [W * 0.04, W * 0.92, H * 0.1, H * 0.95];
      const mid = portrait ? x1 : (x0 + x1) / 2;
      for (const side of portrait ? [0] : [0, 1]) {
        const [a, b] = side === 0 ? [x0, mid] : [mid, x1];
        const pts: Pt[] = [[a, y0 + H * 0.01], [b, y0], ...linspace(y0, y1, 30).map((yy) => [b + (side ? rng.uniform(-3, 3) : 0), yy] as Pt), [b, y1], [a, y1 + H * 0.01]];
        d.polygon(pts, [222, 210, 184], [150, 135, 110]);
        for (const ly of range(y0 + this.U * 0.2, y1 - this.U * 0.04, this.U * 0.075)) d.line([a + W * 0.02, ly, b - W * 0.02, ly], [205, 192, 168], 1);
      }
      if (!portrait) d.line([mid, y0, mid, y1], [120, 105, 85], Math.max(2, W / 400));
      this.notebookRect = [x0, y0, x1, y1];
    } else if (['night_field', 'day_field', 'forest_night'].includes(s)) {
      const day = s === 'day_field';
      this.stops = day ? [[0, [128, 162, 200]], [0.7, [214, 210, 196]]] : [[0, [22, 26, 66]], [0.75, [58, 60, 120]]];
      this.floor = 0.84;
      const gy = H * this.floor;
      const layers: [number, RGB][] = [[0.16, day ? [100, 130, 96] : [40, 46, 90]], [0.08, day ? [84, 120, 80] : [32, 40, 74]]];
      layers.forEach(([amp, col], li) => {
        d.polygon([[0, H], ...range(0, W + 40, 40).map((x) => [x, gy - H * amp * (0.5 + 0.5 * sin((x / W) * (3 + li * 2) + this.seed + li))] as Pt), [W, H]], col);
      });
      if (s === 'forest_night') {
        for (let k = 0; k < 26; k++) {
          const tx = rng.uniform(0, W), th = H * rng.uniform(0.3, 0.6);
          d.polygon([[tx - th * 0.18, gy], [tx, gy - th], [tx + th * 0.18, gy]], [26, 34, 58]);
        }
      }
      d.rect([0, gy, W, H], day ? [70, 104, 66] : [26, 34, 52]);
      this.fog = day ? 0.2 : 0.35;
    } else if (s === 'title') {
      this.stops = [[0, [26, 28, 78]], [1, [20, 22, 60]]];
      for (let k = 0; k < 7; k++) this.blobs.push([W * rng.uniform(0.2, 0.8), H * rng.uniform(0.3, 0.7), this.U * rng.uniform(0.25, 0.45)]);
    } else {
      this.stops = [[0, [40, 42, 96]], [1, [28, 28, 66]]];
    }
  }

  private place(p: any) {
    const entry = PROPS[p.kind];
    if (!entry) return;
    const [fn, anchor, dsize] = entry;
    const s = clamp(Number(p.size || dsize), 0.01, 1.2) * this.U;
    const xn = Number(p.x ?? 0.5), x = xn * this.W;
    let y = anchor === 'floor' && (p.y == null || p.y < 0) ? this.floorY(xn) * this.H : Number(p.y ?? 0.4) * this.H;
    if (p.on_table) {
      const tables = (this.spec.props || []).filter((q: any) => q.kind === 'table');
      if (tables.length) {
        const tb = tables.reduce((a: any, b: any) => (Math.abs(Number(b.x ?? 0.5) - xn) < Math.abs(Number(a.x ?? 0.5) - xn) ? b : a));
        const th = Number(tb.size || PROPS.table[2]);
        y = this.floorY(Number(tb.x ?? 0.5)) * this.H - th * this.U * 0.9;
      } else y -= 0.13 * this.U * 0.9;
    }
    this.placed.push({fn, x, y, s, col: p.color ? hexRgb(p.color) : null, p, front: !!p.front});
  }

  /** Background gradient, painted set and the static set lights. */
  background() {
    const {W, H, id} = this;
    return (
      <g>
        <defs>
          <linearGradient id={`${id}grad`} x1="0" y1="0" x2="0" y2="1">
            {this.stops.map(([o, c], i) => <stop key={i} offset={o} stopColor={css(c)} />)}
          </linearGradient>
          {this.blobs.length ? <filter id={`${id}blur`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={H * 0.04} /></filter> : null}
        </defs>
        <rect x={0} y={0} width={W} height={H} fill={`url(#${id}grad)`} />
        {this.blobs.length ? (
          <g filter={`url(#${id}blur)`} opacity={0.43}>
            {this.blobs.map(([cx, cy, r], i) => <ellipse key={i} cx={cx} cy={cy} rx={r * 1.4} ry={r} fill="rgb(46,50,128)" />)}
          </g>
        ) : null}
        {this.bg.els}
      </g>
    );
  }

  /** Props at time t (front=false: behind characters). */
  drawProps(t: number, front: boolean): [React.ReactNode, Light[]] {
    const d = new D(`p${this.seed}${front ? 'f' : 'b'}_`);
    const L: Light[] = [];
    for (const e of this.placed) if (e.front === front) L.push(...(e.fn(d, e.x, e.y, e.s, t, e.col, e.p, this) || []));
    return [<g key={front ? 'pf' : 'pb'}>{d.els}</g>, L];
  }
}
