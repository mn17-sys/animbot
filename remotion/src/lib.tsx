// Shared helpers: maths, easing, colours, seeded random, and a tiny PIL-like SVG drawer.
import React from 'react';

export type RGB = [number, number, number] | number[];
export type Pt = [number, number];
export type Light = [number, number, number, RGB, number]; // x, y, radius, colour, intensity

export const INK: RGB = [62, 44, 40];
export const CREAM: RGB = [246, 236, 214];
export const WARM: RGB = [255, 196, 110];
export const GOLD: RGB = [240, 170, 70];

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const easeInOut = (t: number) => {
  t = clamp(t, 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeOutBack = (t: number, k = 1.6) => {
  t = clamp(t, 0, 1) - 1;
  return 1 + (k + 1) * t ** 3 + k * t ** 2;
};
export const sin = Math.sin, cos = Math.cos, PI = Math.PI;

export function hexRgb(v: string | undefined | null, def: RGB = [232, 166, 90]): RGB {
  if (!v) return def;
  let s = String(v).trim().replace('#', '');
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return def;
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
}
export function shade(c: RGB, f: number): RGB {
  if (f >= 1) return [0, 1, 2].map((i) => Math.round(c[i] + (255 - c[i]) * (f - 1)));
  return [0, 1, 2].map((i) => Math.round(c[i] * f));
}
export function mix(a: RGB, b: RGB, t: number): RGB {
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));
}
export const css = (c: RGB | undefined | null, a?: number) => {
  if (!c) return 'none';
  const alpha = a ?? (c.length > 3 ? c[3] / 255 : 1);
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha.toFixed(3)})`;
};
export const withA = (c: RGB, a255: number): RGB => [c[0], c[1], c[2], clamp(a255, 0, 255)];

/** Seeded random (mulberry32) with Python-ish helpers. */
export class Rng {
  s: number;
  constructor(seed: number) {
    this.s = (Math.floor(seed * 9973) ^ 0x9e3779b9) >>> 0;
    for (let i = 0; i < 4; i++) this.random();
  }
  random() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  uniform(a: number, b: number) {
    return a + (b - a) * this.random();
  }
  normal(mu = 0, sd = 1) {
    const u = Math.max(1e-9, this.random()), v = this.random();
    return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * PI * v);
  }
  choice<T>(xs: T[]): T {
    return xs[Math.floor(this.random() * xs.length) % xs.length];
  }
}

export const rot = (px: number, py: number, cx: number, cy: number, a: number): Pt => {
  const c = cos(a), s = sin(a), dx = px - cx, dy = py - cy;
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
};
export const linspace = (a: number, b: number, n: number) =>
  Array.from({length: n}, (_, i) => (n === 1 ? a : a + ((b - a) * i) / (n - 1)));
export const range = (a: number, b: number, step: number) => {
  const out: number[] = [];
  if (step > 0) for (let v = a; v < b; v += step) out.push(v);
  return out;
};

type Box = number[];
const f2 = (n: number) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : 0);
const ptsStr = (pts: Pt[]) => pts.map(([x, y]) => `${f2(x)},${f2(y)}`).join(' ');

/** A PIL.ImageDraw-like API that collects SVG elements (PIL angles: degrees, clockwise from 3 o'clock). */
export class D {
  els: React.ReactNode[] = [];
  k = 0;
  constructor(public prefix = 'd') {}
  private key() {
    return `${this.prefix}${this.k++}`;
  }
  raw(el: React.ReactElement) {
    this.els.push(React.cloneElement(el, {key: this.key()}));
  }
  polygon(pts: Pt[], fill?: RGB | null, outline?: RGB | null, width = 1) {
    this.els.push(
      <polygon key={this.key()} points={ptsStr(pts)} fill={css(fill)} stroke={outline ? css(outline) : 'none'}
        strokeWidth={outline ? width : 0} strokeLinejoin="round" />,
    );
  }
  line(pts: Pt[] | number[], fill: RGB, width = 1) {
    const P: Pt[] = typeof pts[0] === 'number'
      ? (() => {
          const a = pts as number[];
          const o: Pt[] = [];
          for (let i = 0; i + 1 < a.length; i += 2) o.push([a[i], a[i + 1]]);
          return o;
        })()
      : (pts as Pt[]);
    this.els.push(
      <polyline key={this.key()} points={ptsStr(P)} fill="none" stroke={css(fill)} strokeWidth={Math.max(0.5, width)}
        strokeLinecap="round" strokeLinejoin="round" />,
    );
  }
  rect(b: Box, fill?: RGB | null, outline?: RGB | null, width = 1, radius = 0) {
    const [x0, y0, x1, y1] = b;
    this.els.push(
      <rect key={this.key()} x={f2(Math.min(x0, x1))} y={f2(Math.min(y0, y1))} width={f2(Math.abs(x1 - x0))}
        height={f2(Math.abs(y1 - y0))} rx={radius} fill={css(fill)} stroke={outline ? css(outline) : 'none'}
        strokeWidth={outline ? width : 0} />,
    );
  }
  ellipse(b: Box, fill?: RGB | null, outline?: RGB | null, width = 1) {
    const [x0, y0, x1, y1] = b;
    this.els.push(
      <ellipse key={this.key()} cx={f2((x0 + x1) / 2)} cy={f2((y0 + y1) / 2)} rx={f2(Math.abs(x1 - x0) / 2)}
        ry={f2(Math.abs(y1 - y0) / 2)} fill={css(fill)} stroke={outline ? css(outline) : 'none'}
        strokeWidth={outline ? width : 0} />,
    );
  }
  circle(x: number, y: number, r: number, fill?: RGB | null, outline?: RGB | null, width = 1) {
    this.ellipse([x - r, y - r, x + r, y + r], fill, outline, width);
  }
  private arcPts(b: Box, a0: number, a1: number, n = 24): Pt[] {
    const [x0, y0, x1, y1] = b;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2;
    while (a1 < a0) a1 += 360;
    return linspace(a0, a1, n).map((d) => [cx + cos((d * PI) / 180) * rx, cy + sin((d * PI) / 180) * ry] as Pt);
  }
  arc(b: Box, a0: number, a1: number, fill: RGB, width = 1) {
    this.line(this.arcPts(b, a0, a1), fill, width);
  }
  chord(b: Box, a0: number, a1: number, fill?: RGB | null, outline?: RGB | null, width = 1) {
    this.polygon(this.arcPts(b, a0, a1), fill, outline, width);
  }
  pieslice(b: Box, a0: number, a1: number, fill?: RGB | null, outline?: RGB | null, width = 1) {
    const [x0, y0, x1, y1] = b;
    this.polygon([[(x0 + x1) / 2, (y0 + y1) / 2], ...this.arcPts(b, a0, a1)], fill, outline, width);
  }
  text(x: number, y: number, s: string, size: number, fill: RGB, anchor: 'start' | 'middle' = 'middle') {
    this.els.push(
      <text key={this.key()} x={f2(x)} y={f2(y)} fontSize={size} fontFamily="Kalam" fontWeight={700}
        textAnchor={anchor} dominantBaseline="middle" fill={css(fill)}>{s}</text>,
    );
  }
}
