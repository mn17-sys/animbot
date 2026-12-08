// Chibi pixel character. Timing/poses come from the shared Actor (same actions as the storybook engine);
// this file only decides how a pose looks in pixels: big head, short legs, 1px outline, 2-tone shading.
import {Actor, EMOTIONS} from '../character';
import {Pal} from './palette';
import {Col, Pix, mixc} from './px';
import {PScene, colHex} from './world';

const sin = Math.sin, cos = Math.cos;

// proportions in units of character height S, feet at y=0
const HIP_Y = -0.22, THIGH = 0.115, SHIN = 0.115, LEG_W = 0.1;
const SHOULDER_Y = -0.43, UPPER = 0.12, FORE = 0.11, ARM_W = 0.08;
const BODY_C = [0, -0.33], BODY_R = [0.17, 0.15];
const HEAD_C = [0, -0.665], HEAD_R = [0.27, 0.235];

export function bombSprite(px: Pix, pal: Pal, x: number, y: number, r: number, t: number, flip = false) {
  x = Math.round(x); y = Math.round(y); r = Math.max(2, Math.round(r));
  px.circle(x, y, r + 1, pal.ink);
  px.circle(x, y, r, pal.red);
  px.circle(x + 1, y + 1, r - 1, mixc(pal.red, pal.shadow, 0.45));
  px.circle(x - 0.5, y - 0.5, Math.max(1, r - 1.5), pal.red);
  px.rect(x - r, y - 1, x + r, y + 1, pal.gold); // band
  px.p(x - Math.ceil(r / 2), y - Math.ceil(r / 2), pal.cream); // glint
  const fx = x + (flip ? -1 : 1) * Math.ceil(r * 0.7), fy = y - r - 1;
  px.p(fx, fy, pal.ink); px.p(fx + (flip ? -1 : 1), fy - 1, pal.ink);
  const sparkOn = Math.floor(t * 20) % 2 === 0;
  const sx = fx + (flip ? -2 : 2), sy = fy - 2;
  px.p(sx, sy, sparkOn ? pal.cream : pal.warm[1]);
  if (sparkOn) { px.p(sx + 1, sy, pal.warm[1]); px.p(sx - 1, sy, pal.warm[1]); px.p(sx, sy - 1, pal.warm[1]); px.p(sx, sy + 1, pal.warm[2]); }
  else { px.p(sx + 1, sy - 1, pal.warm[2]); px.p(sx - 1, sy + 1, pal.warm[2]); }
  return [sx, sy];
}

export class PixelActor {
  actor: Actor; spec: any; sc: PScene; pal: Pal; S: number; idx: number;
  skin: Col; body: Col; accent: Col; lens: Col; acc: Set<string>; holding: string;

  constructor(spec: any, sc: PScene, idx: number) {
    this.spec = spec; this.sc = sc; this.pal = sc.pal; this.idx = idx;
    this.actor = new Actor(spec, sc as any, idx);
    // a chibi reads smaller than the storybook bean at the same 'size'
    this.S = Math.max(14, Math.round(Number(spec.size || 0.34) * sc.U * 0.95));
    this.skin = spec.color ? colHex(spec.color) : colHex('#e8a65a');
    this.body = spec.body_color ? colHex(spec.body_color) : mixc(this.skin, this.pal.shadow, 0.35);
    this.accent = spec.accent_color ? colHex(spec.accent_color) : this.pal.red;
    this.lens = spec.lens_color ? colHex(spec.lens_color) : this.pal.cyan;
    this.acc = new Set(spec.accessories || []);
    this.holding = spec.holding || 'none';
  }

  /** Draw onto px. Poses step at 12 fps (on twos/threes); position stays on the 30 fps pixel grid. */
  draw(px: Pix, t: number) {
    const tq = Math.floor(t * 12 + 1e-6) / 12;
    const st = this.actor.state(tq), live = this.actor.state(t);
    const {pose, face, emo, kind} = st;
    const S = this.S, pal = this.pal;
    const fx = Math.round(live.x * this.sc.W), fy = Math.round(live.y * this.sc.H);
    const floorPx = this.sc.floorPx;
    // ground shadow (dithered)
    const lift = Math.max(0, floorPx - fy);
    if (lift < S) px.ellipse(fx, floorPx, S * 0.26 * (1 - lift / (S * 1.6)), 2, pal.ink, 0.55);

    const LW = Math.ceil(S * 1.5) + 10, LH = Math.ceil(S * 1.45) + 10;
    const L = new Pix(LW, LH);
    const ox = Math.floor(LW / 2), oy = LH - 4;
    const hand = this.figure(L, ox, oy, pose, face, emo, t, kind);
    const amb = this.sc.ambient;
    if (amb) for (let i = 0; i < L.data.length; i++) if (L.data[i]) L.data[i] = mixc(L.data[i], amb[0], amb[1]);
    L.outline(pal.ink);
    const side = face >= 0 ? 1 : -1;
    const angle = pose.spin ? pose.spin * side : 0;
    px.blit(L, fx - ox, fy - oy, angle ? {angle, cx: ox, cy: oy - S * 0.5} : {});

    // smear frames on the fast part of a throw: a streak of the arm's colour, no outline
    if (kind === 'throw') {
      const [, seg] = this.actor.segAt(t);
      const u = (t - seg.t0) / Math.max(0.01, seg.t1 - seg.t0);
      if (u > 0.38 && u < 0.62) {
        const R = S * 0.3, cx = fx + side * S * 0.05, cy = fy - S * 0.5;
        for (let a = -2.2; a < 0.3; a += 0.08) {
          const k = (a + 2.2) / 2.5;
          if (k < (u - 0.38) * 2.2 || k > (u - 0.3) * 3.5) continue;
          const xx = cx + side * sin(a + 1.6) * R, yy = cy - cos(a + 1.6) * R;
          px.p(xx, yy, mixc(this.skin, pal.cream, 0.5)); px.p(xx, yy + 1, mixc(this.body, pal.cream, 0.3));
        }
      }
    }
    return {hand: [hand[0] + fx - ox, hand[1] + fy - oy], x: fx, y: fy};
  }

  private figure(L: Pix, ox: number, oy: number, pose: any, face: number, emo: string, t: number, kind: string): number[] {
    const S = this.S, pal = this.pal, acc = this.acc;
    const side = face >= 0 ? 1 : -1, af = Math.abs(face);
    const sq = pose.sq, dy = pose.dy;
    const P = (x: number, y: number) => [ox + x * S, oy + (y * sq + dy) * S];
    const hip = P(0, HIP_Y), lean = pose.lean * side;
    const U = (x: number, y: number) => {
      const [px_, py_] = P(x, y);
      const dx = px_ - hip[0], dyy = py_ - hip[1];
      return [hip[0] + dx * cos(lean) - dyy * sin(lean), hip[1] + dx * sin(lean) + dyy * cos(lean)];
    };
    const skinD = mixc(this.skin, pal.shadow, 0.4), bodyD = mixc(this.body, pal.shadow, 0.45);
    const pants = mixc(this.body, pal.ink, 0.45), boot = mixc(pal.mid, pal.ink, 0.3);

    // legs
    pose.legs.forEach(([th, kn]: number[], i: number) => {
      const hx = hip[0] + (i === 0 ? 0.05 : -0.05) * S * (af < 0.4 ? (i === 0 ? 1 : 1) : side);
      const a1 = th * side, kx = hx + sin(a1) * THIGH * S, ky = hip[1] + cos(a1) * THIGH * S;
      const a2 = (th - kn) * side, fx = kx + sin(a2) * SHIN * S, fy = ky + cos(a2) * SHIN * S;
      const c = i === 0 ? pants : mixc(pants, pal.ink, 0.3);
      L.limb([[hx, hip[1]], [kx, ky], [fx, fy]], Math.max(2, LEG_W * S), c);
      // boot
      const bw = Math.max(2, S * 0.07);
      L.rect(fx - bw + side * 1, fy - Math.max(1, S * 0.04), fx + bw + side * 2, fy + 1, i === 0 ? boot : mixc(boot, pal.ink, 0.3));
    });

    const arm = (i: number) => {
      const [sh, el] = pose.arms[i];
      const [sx, sy] = U((i === 0 ? 0.11 : -0.1) * (af < 0.4 ? 1 : side), SHOULDER_Y);
      const a1 = sh * side + lean, ex = sx + sin(a1) * UPPER * S, ey = sy + cos(a1) * UPPER * S;
      const a2 = (sh + el) * side + lean;
      return [[sx, sy], [ex, ey], [ex + sin(a2) * FORE * S, ey + cos(a2) * FORE * S]];
    };
    const drawArm = (pts: number[][], back: boolean) => {
      L.limb(pts.slice(0, 2), Math.max(2, ARM_W * S), back ? bodyD : this.body);
      L.limb(pts.slice(1), Math.max(2, ARM_W * S * 0.9), back ? skinD : this.skin);
      L.circle(pts[2][0], pts[2][1], Math.max(1.5, S * 0.05), back ? skinD : this.skin);
    };
    const front = arm(0), back = arm(1);
    drawArm(back, true);

    // body: shaded egg + strap + belt
    const [bx, by] = U(BODY_C[0], BODY_C[1]);
    L.ellipse(bx, by, BODY_R[0] * S, BODY_R[1] * S, bodyD);
    L.ellipse(bx - S * 0.025, by - S * 0.02, BODY_R[0] * S * 0.86, BODY_R[1] * S * 0.86, this.body);
    L.rect(bx - BODY_R[0] * S * 0.95, by + S * 0.05, bx + BODY_R[0] * S * 0.95, by + S * 0.05 + Math.max(1, S * 0.035), mixc(this.accent, pal.ink, 0.35));
    L.line(bx - S * 0.12 * side, by - S * 0.12, bx + S * 0.1 * side, by + S * 0.05, mixc(this.accent, pal.ink, 0.15), Math.max(1, Math.round(S * 0.03)));

    // head
    const [hx, hy] = U(HEAD_C[0] + 0.012 * face, HEAD_C[1]);
    const tilt = pose.head_tilt * side;
    const hrx = HEAD_R[0] * S, hry = HEAD_R[1] * S;
    const fs = face * S * 0.075; // face features shift toward facing
    const ear = (dir: number, behind: boolean) => {
      if (!acc.has('pointy_ears')) return;
      const ex0 = hx + dir * hrx * 0.82, ey0 = hy - hry * 0.05 + tilt * dir * S * 0.05;
      const len = S * 0.24 * (behind && af > 0.4 ? 0.7 : 1), droop = S * (0.04 + 0.02 * sin(t * 2 + dir));
      const tip = [ex0 + dir * len, ey0 - S * 0.06 - droop * 0.2];
      L.poly([[ex0, ey0 - S * 0.08], tip, [ex0 + dir * len * 0.2, ey0 + S * 0.07]], behind ? skinD : this.skin);
      L.poly([[ex0 + dir * S * 0.03, ey0 - S * 0.03], [tip[0] - dir * S * 0.07, tip[1] + S * 0.015], [ex0 + dir * S * 0.05, ey0 + S * 0.03]], mixc(this.accent, this.skin, 0.55));
    };
    // far ear first
    ear(af > 0.4 ? -side : -1, af > 0.4);
    if (af <= 0.4) ear(1, false);
    L.ellipse(hx, hy, hrx, hry, skinD);
    L.ellipse(hx - S * 0.03 + fs * 0.2, hy - S * 0.025, hrx * 0.9, hry * 0.88, this.skin);
    if (af > 0.4) ear(side, false);
    // fur tufts (cheeks + top)
    if (acc.has('fur_tufts')) {
      const fur = pal.cream, furD = mixc(pal.cream, pal.shadow, 0.35);
      for (const dir of [-1, 1]) {
        const cx = hx + dir * hrx * 0.78 + fs * 0.3, cy = hy + hry * 0.4;
        for (let k = 0; k < 3; k++) {
          L.poly([[cx, cy - S * 0.05], [cx + dir * S * (0.09 + 0.02 * k), cy + S * (0.0 + 0.04 * k)], [cx - dir * S * 0.01, cy + S * 0.06]], k === 1 ? furD : fur);
        }
      }
    }
    // helmet: leather cap with a strap of goggles
    const brow = hy - hry * 0.4;
    if (acc.has('helmet')) {
      const capC = mixc(this.accent, pal.mid, 0.25), capD = mixc(capC, pal.ink, 0.4), capL = mixc(capC, pal.cream, 0.25);
      L.ellipse(hx + fs * 0.15, hy - hry * 0.58, hrx * 1.0, hry * 0.56, capD);
      L.ellipse(hx + fs * 0.15 - S * 0.02, hy - hry * 0.64, hrx * 0.9, hry * 0.48, capC);
      L.rect(hx - hrx * 0.98, hy - hry * 0.5, hx + hrx * 0.98, hy - hry * 0.36, capD);
      L.ellipse(hx - hrx * 0.4 + fs * 0.1, hy - hry * 0.88, hrx * 0.22, hry * 0.1, capL);
      // a little fuse sticking out of the top: he is a bomb guy
      const tx = hx + fs * 0.1, ty = hy - hry * 1.05;
      L.line(tx, ty, tx + S * 0.04, ty - S * 0.07, pal.ink, 1);
    } else if (acc.has('fur_tufts')) {
      for (let k = -2; k <= 2; k++) L.poly([[hx + k * S * 0.05 - S * 0.04, hy - hry * 0.8], [hx + k * S * 0.06, hy - hry * 1.15], [hx + k * S * 0.05 + S * 0.04, hy - hry * 0.8]], pal.cream);
    }
    if (acc.has('goggles')) {
      const gy = brow - S * 0.035;
      L.rect(hx - hrx * 0.98, gy - S * 0.015, hx + hrx * 0.98, gy + S * 0.02, pal.ink);
      for (const dir of [-1, 1]) {
        const gx = hx + fs * 1.05 + dir * S * 0.085 * (1 - 0.35 * af);
        L.circle(gx, gy, Math.max(2, S * 0.062), pal.ink);
        L.circle(gx, gy, Math.max(1.5, S * 0.045), this.lens);
        L.p(gx - Math.max(1, S * 0.02), gy - Math.max(1, S * 0.02), pal.cream);
      }
    }

    // eyes
    const eyeY = hy + hry * 0.05, ink = pal.ink;
    const er = Math.max(1, Math.round(S * 0.03));
    const [browK, , mouthKind] = EMOTIONS[emo] || EMOTIONS.neutral;
    const eyes = pose.eyes;
    for (const dir of [-1, 1]) {
      const ex = Math.round(hx + fs * 1.15 + dir * S * 0.09 * (1 - 0.3 * af) + (dir === side ? 0 : -side * S * 0.01 * af));
      const ey = Math.round(eyeY + pose.look_y * S * 0.02);
      if (eyes === 'closed') {
        for (let k = -er; k <= er; k++) L.p(ex + k, ey - (er - Math.abs(k)) + 1, ink);
      } else if (eyes === 'half') {
        L.rect(ex - er, ey, ex + er + 1, ey + 1, ink);
      } else {
        L.rect(ex - er + 1, ey - er, ex + er, ey + er + 1, ink);
        if (S > 40) L.p(ex - er + 1, ey - er, pal.cream);
      }
      // brows: browK>0 worried (inner end up), <0 angry (inner end down)
      if (Math.abs(browK) > 0.2) {
        const by0 = ey - er - Math.max(2, S * 0.04);
        const inner = ex - dir * er * 1.5, outer = ex + dir * er * 1.5;
        const dyIn = browK > 0 ? -Math.max(1, S * 0.02) : Math.max(1, S * 0.02);
        L.line(outer, by0, inner, by0 + dyIn, ink);
      }
    }
    // mouth
    const mx = Math.round(hx + fs * 1.2), my = Math.round(hy + hry * 0.45);
    const mw = Math.max(2, Math.round(S * (acc.has('big_grin') ? 0.11 : 0.07)));
    const open = pose.mouth_open || 0;
    if (open > 0.25 || mouthKind === 'open_smile' || (acc.has('big_grin') && (mouthKind === 'smile' || mouthKind === 'flat'))) {
      const h = Math.max(2, Math.round(S * (0.03 + 0.06 * Math.max(open, mouthKind === 'open_smile' ? 0.45 : 0.2))));
      L.poly([[mx - mw, my - 1], [mx + mw + 1, my - 1], [mx + mw * 0.6, my + h], [mx - mw * 0.6, my + h]], ink);
      if (acc.has('big_grin')) L.rect(mx - mw + 1, my - 1, mx + mw, my + Math.max(0, Math.round(h * 0.35)), pal.cream);
      if (h > 3) L.rect(mx - mw * 0.35, my + h - 1, mx + mw * 0.35, my + h, mixc(this.accent, pal.cream, 0.3));
    } else if (mouthKind === 'smile') {
      L.line(mx - mw, my - 1, mx - mw + 1, my, ink); L.line(mx - mw + 1, my, mx + mw - 1, my, ink); L.line(mx + mw - 1, my, mx + mw, my - 1, ink);
    } else if (mouthKind === 'frown') {
      L.line(mx - mw, my + 1, mx - mw + 1, my, ink); L.line(mx - mw + 1, my, mx + mw - 1, my, ink); L.line(mx + mw - 1, my, mx + mw, my + 1, ink);
    } else if (mouthKind === 'o') {
      L.ellipse(mx, my + 1, Math.max(1.5, mw * 0.5), Math.max(1.5, mw * 0.6), ink);
    } else if (mouthKind === 'side') {
      L.line(mx - mw, my + 1, mx + mw, my - 1, ink);
    } else {
      L.line(mx - mw * 0.6, my, mx + mw * 0.6, my, ink);
    }
    // cheek blush when happy
    if (mouthKind === 'open_smile' || mouthKind === 'smile' || open > 0.3) {
      for (const dir of [-1, 1]) L.p(hx + fs + dir * S * 0.16, my - 1, mixc(this.accent, this.skin, 0.4));
    }

    // front arm and held thing
    drawArm(front, false);
    const h = front[2];
    if (pose.pulley) {
      // handle in the hands, strap up to a wheel riding the cable
      const top = h[1] - S * 0.34;
      L.rect(h[0] - S * 0.1, h[1] - 1, h[0] + S * 0.1, h[1] + 1, pal.stone[1]);
      L.line(h[0], h[1], h[0], top, pal.stone[0], 1);
      L.circle(h[0], top, Math.max(2, S * 0.045), pal.stone[2]);
      L.p(h[0], top, pal.ink);
    }
    if (!pose.hide_held && this.holding === 'bomb') bombSprite(L, pal, h[0] + side * S * 0.04, h[1] - S * 0.02, S * 0.075, t, side < 0);
    else if (!pose.hide_held && this.holding === 'lantern') {
      L.rect(h[0] - 2, h[1], h[0] + 3, h[1] + 6, pal.ink);
      L.rect(h[0] - 1, h[1] + 1, h[0] + 2, h[1] + 5, pal.gold);
    }
    return h;
  }
}
