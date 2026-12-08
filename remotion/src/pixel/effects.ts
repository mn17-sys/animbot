// Pixel effects with the same timing as the storybook engine (so the Python soundtrack stays in sync).
// Explosions are drawn as stepped frames (15 fps): impact frame, fireball, ragged fire, smoke + debris.
import {bombSprite} from './figure';
import {Pal} from './palette';
import {Pix, Rnd, mixc} from './px';
import {PScene} from './world';

const arc = (x0: number, y0: number, x1: number, y1: number, u: number, hop: number) =>
  [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u - hop * 4 * u * (1 - u)];

function resolve(e: any, sc: PScene, kx = 'x', ky = 'y') {
  const x = Number(e[kx] != null && e[kx] >= 0 ? e[kx] : 0.5);
  const y = e[ky] == null || e[ky] < 0 ? sc.floorY(x) - 0.012 : Number(e[ky]);
  return [x, y];
}

/** One stepped explosion. R in pixels, age in seconds. */
function explosion(px: Pix, pal: Pal, x: number, y: number, R: number, age: number, seed: number) {
  if (age < 0 || age > 1.6) return;
  const f = Math.floor(age * 15); // stepped frames
  const a = f / 15;
  const rng = new Rnd(seed);
  // smoke puffs rise and fade (dithered)
  for (let i = 0; i < 7; i++) {
    const ang = rng.range(0, Math.PI * 2), dist = R * rng.range(0.3, 0.9);
    const born = 0.15 + rng.range(0, 0.15);
    if (a < born) continue;
    const k = (a - born) / (1.6 - born);
    const pxx = x + Math.cos(ang) * dist * (0.6 + k), pyy = y + Math.sin(ang) * dist * 0.4 - R * 0.9 * k - R * 0.2;
    const r = R * (0.3 + 0.35 * k) * rng.range(0.8, 1.2);
    const c = k < 0.3 ? pal.smoke[2] : k < 0.65 ? pal.smoke[1] : pal.smoke[0];
    px.circle(pxx, pyy, r, c, Math.max(0, 1 - k * 1.1));
  }
  if (f === 0) {
    // impact frame: a white star burst
    px.circle(x, y, R * 0.75, pal.warm[0]);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + 0.2;
      px.line(x, y, x + Math.cos(ang) * R * 1.3, y + Math.sin(ang) * R * 1.3, pal.warm[0], 2);
    }
  } else if (f <= 9) {
    const u = f / 9;
    const rr = R * (0.55 + 0.6 * Math.min(1, u * 2.2)) * (1 - 0.35 * Math.max(0, u - 0.55));
    // ragged layered fireball, hotter in the middle, cooling over time
    const layers = [pal.warm[4], pal.warm[3], pal.warm[2], pal.warm[1], pal.warm[0]];
    const start = Math.min(3, Math.floor(u * 4));
    for (let k = 0; k < layers.length - start; k++) {
      const r = rr * (1 - k * 0.19);
      const pts: number[][] = [];
      for (let j = 0; j < 12; j++) {
        const ang = (j / 12) * Math.PI * 2;
        const wob = 1 + 0.2 * Math.sin(j * 2.3 + seed + f * 0.7 + k);
        pts.push([x + Math.cos(ang) * r * wob, y + Math.sin(ang) * r * wob * 0.85 - R * 0.15 * u]);
      }
      px.poly(pts, layers[k], k === 0 && u > 0.6 ? 0.6 : 1);
    }
    // shock ring
    if (f <= 4) px.ring(x, y + R * 0.3, R * (0.6 + f * 0.45), R * (0.18 + f * 0.12), pal.warm[0]);
  }
  // debris: pixels thrown out with gravity
  if (a < 1.1) {
    for (let i = 0; i < 12; i++) {
      const ang = rng.range(Math.PI * 1.05, Math.PI * 1.95), sp = R * rng.range(1.6, 3.2);
      const dx = Math.cos(ang) * sp * a, dyy = Math.sin(ang) * sp * a + R * 2.6 * a * a;
      const c = i % 3 === 0 ? pal.warm[1] : i % 3 === 1 ? pal.ink : pal.warm[2];
      px.p(x + dx, y + dyy, c);
      if (i % 2) px.p(x + dx + 1, y + dyy, c);
    }
  }
}

export function drawEffects(px: Pix, sc: PScene, effects: any[] | undefined, t: number) {
  const {W, H, U, pal} = sc;
  let flash = 0, shake = 0, wash = 0;
  (effects || []).forEach((e, ei) => {
    const ty = e.type, s0 = Number(e.start || 0), s1 = Number(e.end || 0), size = Number(e.size || 0.2);
    const R = size * U * 0.55, seed = ei * 31 + 7;
    const boom = (x: number, y: number, at: number, R_ = R, sd = seed) => {
      const age = t - at;
      if (age >= 0 && age < 0.45) shake = Math.max(shake, (R_ / U) * 9 * (1 - age / 0.45));
      explosion(px, pal, x * W, y * H, R_, age, sd);
    };
    const lift = (size * U) / H * 0.25;
    if (ty === 'flash') {
      if (t >= s0 && t <= s1) flash = Math.max(flash, 1 - (t - s0) / Math.max(0.05, s1 - s0));
    } else if (ty === 'explosion') {
      const [x, y] = resolve(e, sc);
      boom(x, y - lift, s0);
    } else if (ty === 'bomb') {
      const [x0, y0] = resolve(e, sc), [x1, y1] = resolve(e, sc, 'to_x', 'to_y');
      if (t >= s0 && t < s1) {
        const u = (t - s0) / Math.max(0.05, s1 - s0), hop = 0.12 + Math.abs(x1 - x0) * 0.3;
        const [bx, by] = arc(x0, y0, x1, y1, u, hop);
        // motion trail (smear) from the last two frames
        for (let k = 2; k >= 1; k--) {
          const uu = Math.max(0, u - (k / 30) / Math.max(0.05, s1 - s0));
          const [tx, ty_] = arc(x0, y0, x1, y1, uu, hop);
          px.circle(tx * W, ty_ * H, 2.2 - k * 0.6, k === 2 ? pal.smoke[2] : pal.cream);
        }
        bombSprite(px, pal, bx * W, by * H, U * 0.022, t, x1 < x0);
      }
      if (e.explode !== false) boom(x1, y1 - lift, s1);
    } else if (ty === 'bounce_bomb') {
      const [x0, y0] = resolve(e, sc), [x1, y1] = resolve(e, sc, 'to_x', 'to_y');
      const n = Math.max(1, Number(e.bounces || 3));
      if (t >= s0 && t < s1) {
        const u = (t - s0) / Math.max(0.05, s1 - s0), k = Math.min(n - 1, Math.floor(u * n)), lu = u * n - k;
        const xa = x0 + ((x1 - x0) * k) / n, xb = x0 + ((x1 - x0) * (k + 1)) / n, ya = k === 0 ? y0 : y1;
        const [bx, by] = arc(xa, ya, xb, y1, lu, (k === 0 ? 0.14 : 0.09) * 0.7 ** k);
        // squash on contact
        const near = Math.min(lu, 1 - lu) < 0.06 && k > 0;
        bombSprite(px, pal, bx * W, by * H + (near ? 1 : 0), U * 0.022, t, x1 < x0);
      }
      for (let k = 1; k < n; k++) {
        const bt = s0 + ((s1 - s0) * k) / n, age = t - bt;
        if (age >= 0 && age < 0.3) {
          // stepped dust puff + landing spark
          const f = Math.floor(age * 15);
          const bxp = (x0 + ((x1 - x0) * k) / n) * W, byp = y1 * H + 2;
          px.ellipse(bxp - 3 - f, byp - 1 - f * 0.4, 2 + f * 0.4, 1.5, pal.smoke[3], 1 - f / 5);
          px.ellipse(bxp + 3 + f, byp - 1 - f * 0.4, 2 + f * 0.4, 1.5, pal.smoke[3], 1 - f / 5);
          if (f < 2) { px.line(bxp - 4, byp - 4, bxp - 2, byp - 2, pal.cream); px.line(bxp + 4, byp - 4, bxp + 2, byp - 2, pal.cream); }
        }
      }
      boom(x1, y1 - lift, s1);
    } else if (ty === 'mines') {
      const [x0, y0] = resolve(e, sc);
      const x1 = Number(e.to_x != null && e.to_x >= 0 ? e.to_x : x0 + 0.4), n = Number(e.count || 11);
      const rng = new Rnd(seed);
      for (let k = 0; k < n; k++) {
        const tx = x0 + ((x1 - x0) * (k + rng.range(-0.3, 0.3))) / Math.max(1, n - 1);
        const ty_ = sc.floorY(tx) + rng.range(0.0, 0.07), st = s0 + 0.06 * k;
        if (t < st) continue;
        if (e.explode && t >= s1 + 0.05 * k) { boom(tx, ty_, s1 + 0.05 * k, U * 0.05, seed + k); continue; }
        const u = Math.min(1, (t - st) / 0.35), [mx, my] = arc(x0, y0, tx, ty_, u, 0.1);
        const X = Math.round(mx * W), Y = Math.round(my * H);
        px.rect(X - 3, Y - 1, X + 4, Y + 1, pal.ink);
        px.rect(X - 2, Y - 3, X + 3, Y - 1, pal.ink);
        px.rect(X - 2, Y - 1, X + 3, Y, pal.stone[1]);
        px.rect(X - 1, Y - 2, X + 2, Y - 1, mixc(pal.red, pal.ink, 0.3));
        const on = u >= 1 && Math.floor((t - st) * 3 + k * 0.37) % 2 === 0;
        px.p(X, Y - 3, on ? pal.red : mixc(pal.red, pal.ink, 0.6));
        if (on) { px.p(X, Y - 4, mixc(pal.red, pal.cream, 0.4)); px.glow(X, Y - 3, 5, 4, pal.red, 0.45, 2); }
      }
    } else if (ty === 'mega_bomb') {
      const [x0, y0] = resolve(e, sc), [x1, y1] = resolve(e, sc, 'to_x', 'to_y');
      const land = s0 + (s1 - s0) * 0.55;
      if (t >= s0 && t < land) {
        const u = (t - s0) / Math.max(0.05, land - s0), [bx, by] = arc(x0, y0, x1, y1, u, 0.22);
        bombSprite(px, pal, bx * W, by * H, U * (0.04 + 0.03 * u), t, false);
      }
      const age = t - land;
      if (age >= 0 && age < 0.1) flash = Math.max(flash, 1);
      else if (age >= 0.1 && age < 0.45) flash = Math.max(flash, 1 - (age - 0.1) / 0.35);
      if (age >= 0 && age < 1.8) wash = Math.max(wash, age < 0.9 ? 0.55 : 0.55 * (1 - (age - 0.9) / 0.9));
      if (age >= 0 && age < 1.0) shake = Math.max(shake, 5 * (1 - age));
      // mushroom cloud
      if (age >= 0 && age < 2.4) mushroom(px, pal, x1 * W, sc.floorPx, R * 1.5, age);
      boom(x1, y1 - lift, land, R * 1.6, seed);
      for (let k = 0; k < 6; k++) {
        const cx = x1 + (k - 1.5) * 0.15;
        boom(cx, sc.floorY(cx) - 0.03, land + 0.25 + 0.16 * k, R * 0.55, seed + 11 * k);
      }
    }
  });
  return {flash, shake, wash};
}

function mushroom(px: Pix, pal: Pal, x: number, floor: number, R: number, age: number) {
  const f = Math.floor(age * 12) / 12;
  const rise = Math.min(1, f / 0.9);
  const topY = floor - R * (0.6 + 2.2 * rise);
  const fade = Math.max(0, 1 - Math.max(0, f - 1.4) / 1.0);
  const capR = R * (0.5 + 0.7 * rise);
  // stem
  const stemW = R * 0.28 * (0.7 + 0.3 * rise);
  px.rect(x - stemW, topY, x + stemW, floor, f < 0.6 ? pal.warm[2] : pal.smoke[2], fade);
  px.rect(x - stemW * 0.4, topY, x + stemW * 0.4, floor, f < 0.6 ? pal.warm[1] : pal.smoke[3], fade);
  // cap: lumpy circles cooling from fire to smoke
  const capCol = f < 0.5 ? pal.warm[1] : f < 1.0 ? pal.warm[2] : f < 1.4 ? pal.warm[3] : pal.smoke[1];
  const capCol2 = f < 0.5 ? pal.warm[0] : f < 1.0 ? pal.warm[1] : f < 1.4 ? pal.warm[2] : pal.smoke[2];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    px.circle(x + Math.cos(a) * capR * 0.6, topY + Math.sin(a) * capR * 0.3, capR * 0.5, capCol, fade);
  }
  px.ellipse(x, topY - capR * 0.1, capR * 0.6, capR * 0.4, capCol2, fade);
  // ground ring
  if (f < 1.2) px.ring(x, floor, R * (0.8 + 3 * f), R * (0.12 + 0.4 * f), pal.warm[0]);
}
