// Scene effects: bombs, bouncing bombs, mines, explosions, mega bomb, flash. Returns lights, flash and shake.
import {D, INK, Light, PI, Pt, RGB, Rng, cos, sin} from './lib';
import type {Scene} from './world';

const FIRE: RGB[] = [[255, 248, 210], [255, 214, 110], [255, 150, 60], [220, 80, 40]];
const ease = (u: number) => u * u * (3 - 2 * u);

function bomb(d: D, x: number, y: number, r: number, t: number, a: number): Light[] {
  d.circle(x, y, r, [200, 50, 50], INK, Math.max(1, r * 0.12));
  const bx = cos(a + 1.2), by = sin(a + 1.2);
  d.line([x - by * r * 0.95, y + bx * r * 0.95, x + by * r * 0.95, y - bx * r * 0.95], [240, 200, 90], Math.max(1, r * 0.25));
  d.ellipse([x - r * 0.55, y - r * 0.6, x - r * 0.15, y - r * 0.25], [255, 140, 130]);
  const fx = x + cos(a - 1.3) * r * 1.15, fy = y + sin(a - 1.3) * r * 1.15;
  d.line([x + cos(a - 1.3) * r * 0.8, y + sin(a - 1.3) * r * 0.8, fx, fy], [80, 60, 50], Math.max(1, r * 0.15));
  d.circle(fx, fy, r * (0.3 + 0.15 * sin(t * 40)), [255, 230, 120]);
  return [[fx, fy, r * 2.5, [255, 200, 100], 0.45], [x, y, r * 3, [255, 120, 90], 0.15]];
}

function explosion(d: D, x: number, y: number, R: number, age: number, seed: number): Light[] {
  const life = 0.9;
  if (age < 0 || age > life * 1.6) return [];
  const u = Math.min(1, age / life), rng = new Rng(seed), L: Light[] = [];
  for (let i = 0; i < 9; i++) {
    const a = rng.uniform(0, 2 * PI), dist = R * (0.3 + 0.9 * ease(Math.min(1, age / 1.2))) * rng.uniform(0.5, 1);
    const px = x + cos(a) * dist, py = y + sin(a) * dist * 0.6 - R * 0.6 * age;
    const pr = R * (0.25 + 0.35 * Math.min(1, age / 0.8)) * rng.uniform(0.7, 1.2);
    const al = 200 * Math.max(0, 1 - age / (life * 1.6));
    if (al > 0) d.circle(px, py, pr, [70, 60, 80, al]);
  }
  if (u < 1) {
    [...FIRE].reverse().forEach((col, k) => {
      const rr = R * (0.25 + 0.9 * ease(Math.min(1, u * 2.2))) * (1 - 0.18 * k) * (1 - 0.6 * Math.max(0, u - 0.5));
      const al = 255 * (1 - u) ** (0.6 + 0.2 * k);
      const pts: Pt[] = Array.from({length: 14}, (_, j) => [
        x + cos((j / 14) * 2 * PI) * rr * (1 + 0.12 * sin(j * 2.7 + seed + k)),
        y + sin((j / 14) * 2 * PI) * rr * (1 + 0.12 * cos(j * 3.1 + seed)),
      ]);
      d.polygon(pts, [...col, al]);
    });
    const rr = R * (0.3 + 1.6 * ease(u));
    d.ellipse([x - rr, y - rr * 0.55, x + rr, y + rr * 0.55], null, [255, 230, 170, 200 * (1 - u)], Math.max(1, R * 0.06 * (1 - u)));
    for (let i = 0; i < 12; i++) {
      const a = rng.uniform(0, 2 * PI), sp = rng.uniform(0.8, 1.8) * R;
      d.circle(x + cos(a) * sp * ease(u) * 1.4, y + sin(a) * sp * ease(u) * 1.1 + R * 0.8 * u * u, R * 0.04 * (1 - u), [255, 230, 150, 255 * (1 - u)]);
    }
    L.push([x, y, R * 3.2 * (1 - 0.4 * u), [255, 170, 80], 1.1 * (1 - u)]);
  }
  return L;
}

const arc = (x0: number, y0: number, x1: number, y1: number, u: number, hop: number): Pt =>
  [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - hop * 4 * u * (1 - u)];

function resolve(e: any, sc: Scene, kx = 'x', ky = 'y'): Pt {
  const x = Number(e[kx] != null && e[kx] >= 0 ? e[kx] : 0.5);
  const y = e[ky] == null || e[ky] < 0 ? sc.floorY(x) - 0.012 : Number(e[ky]);
  return [x, y];
}

export function drawEffects(d: D, sc: Scene, effects: any[] | undefined, t: number): {lights: Light[]; flash: number; shake: number} {
  const {W, H, U} = sc;
  const lights: Light[] = [];
  let flash = 0, shake = 0;
  (effects || []).forEach((e, ei) => {
    const ty = e.type, s0 = Number(e.start || 0), s1 = Number(e.end || 0), size = Number(e.size || 0.2);
    const R = size * U, seed = ei * 31 + 7;
    const boom = (x: number, y: number, at: number, R_ = R, sd = seed) => {
      const age = t - at;
      if (age >= 0 && age < 0.45) shake = Math.max(shake, (R_ / U) * 0.06 * (1 - age / 0.45));
      lights.push(...explosion(d, x * W, y * H, R_, age, sd));
    };
    const lift = (size * U) / H * 0.3;
    if (ty === 'flash') {
      if (t >= s0 && t <= s1) flash = Math.max(flash, 1 - (t - s0) / Math.max(0.05, s1 - s0));
    } else if (ty === 'explosion') {
      const [x, y] = resolve(e, sc);
      boom(x, y - lift, s0);
    } else if (ty === 'bomb') {
      const [x0, y0] = resolve(e, sc), [x1, y1] = resolve(e, sc, 'to_x', 'to_y');
      if (t >= s0 && t < s1) {
        const [bx, by] = arc(x0, y0, x1, y1, (t - s0) / Math.max(0.05, s1 - s0), 0.12 + Math.abs(x1 - x0) * 0.3);
        lights.push(...bomb(d, bx * W, by * H, U * 0.03, t, t * 12));
      }
      if (e.explode !== false) boom(x1, y1 - lift, s1);
    } else if (ty === 'bounce_bomb') {
      const [x0, y0] = resolve(e, sc), [x1, y1] = resolve(e, sc, 'to_x', 'to_y');
      const n = Math.max(1, Number(e.bounces || 3));
      if (t >= s0 && t < s1) {
        const u = (t - s0) / Math.max(0.05, s1 - s0), k = Math.min(n - 1, Math.floor(u * n)), lu = u * n - k;
        const xa = x0 + ((x1 - x0) * k) / n, xb = x0 + ((x1 - x0) * (k + 1)) / n, ya = k === 0 ? y0 : y1;
        const [bx, by] = arc(xa, ya, xb, y1, lu, (k === 0 ? 0.14 : 0.09) * 0.7 ** k);
        lights.push(...bomb(d, bx * W, by * H, U * 0.03, t, t * 14));
      }
      for (let k = 1; k < n; k++) {
        const bt = s0 + ((s1 - s0) * k) / n;
        if (t - bt >= 0 && t - bt < 0.3) {
          const px = (x0 + ((x1 - x0) * k) / n) * W, pr = U * 0.03 * (1 + (t - bt) * 4);
          d.ellipse([px - pr, y1 * H - pr * 0.4, px + pr, y1 * H + pr * 0.2], [120, 110, 130, 160 * (1 - (t - bt) / 0.3)]);
        }
      }
      boom(x1, y1 - lift, s1);
    } else if (ty === 'mines') {
      const [x0, y0] = resolve(e, sc);
      const x1 = Number(e.to_x != null && e.to_x >= 0 ? e.to_x : x0 + 0.4), n = Number(e.count || 11);
      const rng = new Rng(seed);
      for (let k = 0; k < n; k++) {
        const tx = x0 + ((x1 - x0) * (k + rng.uniform(-0.3, 0.3))) / Math.max(1, n - 1);
        const ty_ = sc.floorY(tx) - 0.006 - rng.uniform(0, 0.04), st = s0 + 0.06 * k;
        if (t < st) continue;
        if (e.explode && t >= s1 + 0.05 * k) {
          boom(tx, ty_, s1 + 0.05 * k, U * 0.09, seed + k);
          continue;
        }
        const u = Math.min(1, (t - st) / 0.35), [mx, my] = arc(x0, y0, tx, ty_, u, 0.1);
        const r = U * 0.018, px = mx * W, py = my * H;
        d.ellipse([px - r * 1.3, py - r * 0.6, px + r * 1.3, py + r * 0.6], [60, 50, 70], INK);
        d.ellipse([px - r * 0.8, py - r * 0.9, px + r * 0.8, py + r * 0.3], [150, 50, 50], INK);
        const on = u >= 1 && sin((t - st) * 8 + k) > 0.2;
        d.ellipse([px - r * 0.3, py - r * 0.75, px + r * 0.3, py - r * 0.15], on ? [255, 70, 60] : [110, 40, 40]);
        if (on) lights.push([px, py - r * 0.4, r * 4, [255, 80, 60], 0.35]);
      }
    } else if (ty === 'mega_bomb') {
      const [x0, y0] = resolve(e, sc), [x1, y1] = resolve(e, sc, 'to_x', 'to_y');
      const land = s0 + (s1 - s0) * 0.55;
      if (t >= s0 && t < land) {
        const u = (t - s0) / Math.max(0.05, land - s0), [bx, by] = arc(x0, y0, x1, y1, u, 0.22);
        lights.push(...bomb(d, bx * W, by * H, U * (0.05 + 0.03 * u), t, t * 6));
      }
      const age = t - land;
      if (age >= 0 && age < 0.12) flash = Math.max(flash, 1);
      else if (age >= 0.12 && age < 0.5) flash = Math.max(flash, 1 - (age - 0.12) / 0.38);
      boom(x1, y1 - lift, land, R * 1.6, seed);
      if (age >= 0 && age < 0.9) shake = Math.max(shake, 0.05 * (1 - age / 0.9));
      for (let k = 0; k < 6; k++) {
        const cx = x1 + (k - 1.5) * 0.15;
        boom(cx, sc.floorY(cx) - 0.03, land + 0.25 + 0.16 * k, R * 0.55, seed + 11 * k);
      }
    }
  });
  return {lights, flash, shake};
}
