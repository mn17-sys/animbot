// The rigged bean-shaped character: timed actions -> pose -> SVG. 1.0 = character height, origin at the feet.
import React from 'react';
import {D, Light, PI, Pt, RGB, Rng, clamp, cos, css, easeInOut, easeOutBack, hexRgb, rot, shade, sin} from './lib';
import type {Scene} from './world';

const HIP_Y = -0.37, THIGH = 0.19, SHIN = 0.19, LEG_W = 0.036, ARM_W = 0.032, UPPER_ARM = 0.15, FOREARM = 0.14;
const SHOULDER_Y = -0.61, BODY_C: Pt = [0, -0.53], BODY_R: Pt = [0.122, 0.175], HEAD_C: Pt = [0.012, -0.8], HEAD_R = 0.185;

export const EMOTIONS: Record<string, [number, number, string]> = {
  neutral: [0, 0, 'flat'], happy: [0.1, 0.02, 'smile'], joyful: [0.15, 0.03, 'open_smile'],
  worried: [0.45, 0.01, 'frown'], sad: [0.55, -0.005, 'frown'], determined: [-0.45, -0.005, 'flat'],
  angry: [-0.7, -0.01, 'frown'], surprised: [0.15, 0.035, 'o'], curious: [0.25, 0.02, 'small'],
  sleepy: [0, -0.01, 'flat'], skeptical: [-0.3, 0, 'side'],
};
export const GESTURES = new Set(['idle', 'walk', 'run', 'climb', 'reach', 'point', 'cheer', 'jump', 'wave', 'think', 'shrug',
  'write', 'talk', 'sit', 'sleep', 'look_around', 'surprised', 'sad', 'nod', 'dance', 'pick_up', 'knock', 'throw', 'laugh',
  'launch', 'zipline', 'fall']);
const AIR = new Set(['launch', 'zipline', 'fall']);
const MOVES = new Set(['walk', 'run', 'climb']);
const FACE_CAMERA = new Set(['cheer', 'wave', 'shrug', 'dance', 'surprised']);

type Pose = {
  lean: number; dy: number; sq: number; head_tilt: number; legs: number[][]; arms: number[][];
  look_y: number; eyes: string; mouth_open: number; spin?: number; pulley?: boolean; hide_held?: boolean;
};
const basePose = (): Pose => ({
  lean: 0, dy: 0, sq: 1, head_tilt: 0, legs: [[0, 0], [0, 0]], arms: [[0.15, 0.5], [-0.1, 0.3]],
  look_y: 0, eyes: 'open', mouth_open: 0,
});
function blend(a: Pose, b: Pose, w: number): Pose {
  if (w <= 0) return a;
  if (w >= 1) return b;
  const out: any = {};
  for (const k of Object.keys(a)) {
    const va: any = (a as any)[k], vb: any = (b as any)[k];
    if (Array.isArray(va)) out[k] = va.map((pa: number[], i: number) => pa.map((x, j) => x + (vb[i][j] - x) * w));
    else if (typeof va === 'number' && typeof vb === 'number') out[k] = va + (vb - va) * w;
    else out[k] = w > 0.5 ? vb : va;
  }
  for (const k of Object.keys(b)) if (!(k in out)) out[k] = w > 0.5 ? (b as any)[k] : undefined;
  return out;
}

function idlePose(t: number, seed: number) {
  const p = basePose();
  p.sq = 1 + 0.012 * sin(t * 2.3 + seed);
  p.lean = 0.015 * sin(t * 0.7 + seed);
  p.head_tilt = 0.03 * sin(t * 0.9 + seed * 2);
  p.arms[0][0] += 0.04 * sin(t * 1.1 + seed);
  p.arms[1][0] -= 0.03 * sin(t * 1.1 + seed);
  return p;
}
function walkPose(phase: number, t: number, run = false, climb = false) {
  const p = basePose(), amp = run ? 0.62 : 0.42, s = sin(phase), kn = run ? 1.3 : 0.95;
  p.legs[0] = [amp * s, kn * Math.max(0, cos(phase)) ** 1.4];
  p.legs[1] = [-amp * s, kn * Math.max(0, -cos(phase)) ** 1.4];
  if (climb) {
    p.legs[0][0] += 0.35 * Math.max(0, cos(phase));
    p.legs[1][0] += 0.35 * Math.max(0, -cos(phase));
  }
  p.dy = -(run ? 0.03 : 0.016) * cos(2 * phase);
  p.lean = run ? 0.14 : climb ? 0.1 : 0.05;
  const sw = run ? 0.6 : 0.32, el = run ? 0.6 : 0.2;
  p.arms[0] = [-sw * s + 0.1, 0.5 + el];
  p.arms[1] = [sw * s - 0.05, 0.4 + el];
  p.head_tilt = -0.02 * cos(2 * phase);
  return p;
}
function gesturePose(kind: string, lt: number, dur: number, t: number) {
  const p = basePose();
  const u = lt / Math.max(dur, 0.01);
  switch (kind) {
    case 'reach': case 'knock':
      p.arms[0] = kind === 'knock' ? [1.35, 0.6 + 0.5 * Math.abs(sin(t * 9))] : [1.45 + 0.05 * sin(t * 7), 0.15];
      p.lean = 0.09; p.dy = -0.008; break;
    case 'point': p.arms[0] = [1.75, 0]; p.lean = 0.03; break;
    case 'cheer':
      p.arms[0] = [2.35 + 0.12 * sin(t * 9), -0.25]; p.arms[1] = [-2.35 - 0.12 * sin(t * 9), 0.25];
      p.dy = -0.07 * Math.abs(sin(t * 6.5)); p.sq = 1 + 0.04 * sin(t * 13); p.legs = [[0.12, 0.2], [-0.12, 0.2]]; break;
    case 'jump':
      if (u < 0.25) {
        const k = u / 0.25;
        p.sq = 1 - 0.12 * k; p.dy = 0.03 * k; p.legs = [[0.35 * k, 0.7 * k], [0.35 * k, 0.7 * k]];
        p.arms = [[-0.5 * k, 0.3], [-0.6 * k, 0.3]];
      } else if (u < 0.8) {
        const k = (u - 0.25) / 0.55;
        p.dy = -0.45 * 4 * k * (1 - k); p.sq = 1.08 - 0.08 * k; p.arms = [[2.4, 0.3], [-2.4, 0.3]]; p.legs = [[0.3, 0.6], [-0.1, 0.4]];
      } else {
        const k = (u - 0.8) / 0.2;
        p.sq = 0.9 + 0.1 * k; p.dy = 0.025 * (1 - k); p.legs = [[0.3 * (1 - k), 0.6 * (1 - k)], [0.3 * (1 - k), 0.6 * (1 - k)]];
      }
      break;
    case 'wave': p.arms[0] = [2.3, -0.2 + 0.45 * sin(t * 11)]; p.head_tilt = 0.08; break;
    case 'think': p.arms = [[0.95, 2.35], [0.6, 1.6]]; p.head_tilt = -0.12; p.look_y = -0.6; break;
    case 'shrug': p.arms = [[0.75, 1.5], [-0.75, 1.5]]; p.dy = -0.015 * Math.min(1, lt / 0.4); p.head_tilt = 0.12; break;
    case 'write':
      p.arms[0] = [1.15 + 0.07 * sin(t * 15), 0.7 + 0.1 * sin(t * 11)]; p.head_tilt = 0.18; p.look_y = 0.7; p.lean = 0.08; break;
    case 'talk':
      p.arms[0] = [0.5 + 0.35 * Math.max(0, sin(t * 2.6)), 1]; p.mouth_open = Math.abs(sin(t * 11)) * (0.6 + 0.4 * sin(t * 3.1));
      p.head_tilt = 0.04 * sin(t * 2.2); break;
    case 'sit': p.legs = [[1.5, 1.45], [1.42, 1.38]]; p.dy = 0.19; p.arms = [[0.9, 0.5], [0.7, 0.5]]; p.lean = -0.03; break;
    case 'sleep': p.eyes = 'closed'; p.head_tilt = 0.25; p.sq = 0.97 + 0.02 * sin(t * 1.2); p.lean = 0.05; break;
    case 'look_around': p.look_y = 0.2 * sin(t * 1.5); p.head_tilt = 0.06 * sin(t * 2); break;
    case 'surprised': p.dy = -0.05 * sin(PI * Math.min(1, lt / 0.25)); p.arms = [[0.9, 0.2], [-0.9, 0.2]]; p.sq = 1.05; break;
    case 'sad': p.lean = 0.08; p.head_tilt = 0.22; p.look_y = 0.8; p.sq = 0.97; p.arms = [[0.05, 0.1], [-0.05, 0.1]]; break;
    case 'nod': p.head_tilt = 0.15 * Math.max(0, sin(t * 8)); break;
    case 'dance':
      p.dy = -0.04 * Math.abs(sin(t * 7)); p.lean = 0.12 * sin(t * 3.5);
      p.arms = [[2 + 0.6 * sin(t * 3.5), 0.6], [-2 + 0.6 * sin(t * 3.5), 0.6]];
      p.legs = [[0.3 * sin(t * 7), 0.4 * Math.max(0, sin(t * 7))], [-0.3 * sin(t * 7), 0.4 * Math.max(0, -sin(t * 7))]]; break;
    case 'throw':
      if (u < 0.4) {
        const k = easeInOut(u / 0.4);
        p.arms[0] = [0.2 - 2.5 * k, 0.4 + 0.6 * k]; p.lean = -0.1 * k; p.legs[0] = [0.25 * k, 0.1];
      } else if (u < 0.55) {
        const k = easeInOut((u - 0.4) / 0.15);
        p.arms[0] = [-2.3 + 4.3 * k, 1 - 0.9 * k]; p.lean = -0.1 + 0.25 * k; p.legs[0] = [0.25 + 0.15 * k, 0.1];
      } else {
        p.arms[0] = [2, 0.1]; p.lean = 0.15; p.legs[0] = [0.4, 0.1];
      }
      p.arms[1] = [-0.6, 0.6];
      p.hide_held = u > 0.48 && u < 0.92; break;
    case 'laugh':
      p.dy = -0.018 * Math.abs(sin(t * 13)); p.sq = 1 + 0.03 * sin(t * 26); p.head_tilt = -0.16; p.eyes = 'closed';
      p.mouth_open = 0.55 + 0.4 * Math.abs(sin(t * 13)); p.arms = [[0.55, 1.7], [0.45, 1.7]]; break;
    case 'pick_up': {
      const k = sin(PI * Math.min(1, u * 1.4));
      p.lean = 0.55 * k; p.legs = [[0.5 * k, 0.9 * k], [0.5 * k, 0.9 * k]]; p.dy = 0.05 * k; p.arms[0] = [0.6 + 0.5 * k, 0.1]; break;
    }
  }
  return p;
}
function easeWalk(u: number) {
  u = clamp(u, 0, 1);
  const a = 0.12;
  if (u < a) return (u * u) / (2 * a) / (1 - a);
  if (u > 1 - a) {
    const v = 1 - u;
    return 1 - (v * v) / (2 * a) / (1 - a);
  }
  return (u - a / 2) / (1 - a);
}

type YM = ['floor' | 'cable' | 'abs', number | null];
type Seg = {t0: number; t1: number; kind: string; x0: number; x1: number; face: number; emo: string; ym0: YM; ym1: YM};

export class Actor {
  idx: number; color: RGB; outline: RGB; size: number; holding: string; look: any; W: number; H: number;
  scene: Scene; seed: number; segs: Seg[] = [];

  constructor(spec: any, scene: Scene, idx: number) {
    this.idx = idx;
    this.scene = scene; this.W = scene.W; this.H = scene.H;
    this.color = hexRgb(spec.color || '#e8a65a');
    this.outline = shade(this.color, 0.55);
    this.size = clamp(Number(spec.size || 0.34), 0.08, 1.2) * scene.U;
    this.holding = spec.holding || 'none';
    this.look = {
      acc: new Set(spec.accessories || []),
      accent: spec.accent_color ? hexRgb(spec.accent_color) : [150, 42, 48],
      lens: spec.lens_color ? hexRgb(spec.lens_color) : [90, 230, 130],
      body: spec.body_color ? hexRgb(spec.body_color) : null,
    };
    this.seed = idx * 1.7 + 0.3;
    const faces: Record<string, number> = {left: -1, right: 1, camera: 0};
    let x = Number(spec.x ?? 0.5), face = faces[spec.face] ?? 1, emo = spec.emotion || 'neutral', t = 0;
    let ym: YM = ['floor', null];
    const acts = [...(spec.actions || [])].sort((a, b) => Number(a.start || 0) - Number(b.start || 0));
    for (const a of acts) {
      let kind = a.type || 'idle';
      if (!GESTURES.has(kind)) kind = 'idle';
      const s = Math.max(t, Number(a.start || 0)), e = Math.max(s + 0.2, Number(a.end ?? s + 1));
      if (s > t) this.segs.push({t0: t, t1: s, kind: 'idle', x0: x, x1: x, face, emo, ym0: ym, ym1: ym});
      const moving = MOVES.has(kind) || AIR.has(kind);
      const nx = a.to_x != null && a.to_x >= 0 && moving ? Number(a.to_x) : x;
      const ym0 = ym;
      if (kind === 'launch') ym = a.to_y != null && a.to_y >= 0 ? ['abs', Number(a.to_y)] : scene.hasCable() ? ['cable', null] : ['floor', null];
      else if (kind === 'zipline') ym = ['cable', null];
      else if (kind === 'fall') ym = ['floor', null];
      if (moving && Math.abs(nx - x) > 1e-3) face = nx > x ? 1 : -1;
      const f = a.face || (FACE_CAMERA.has(kind) ? 'camera' : null);
      if (f in faces) face = faces[f];
      emo = a.emotion || emo;
      this.segs.push({t0: s, t1: e, kind, x0: x, x1: nx, face, emo, ym0, ym1: ym});
      x = nx; t = e;
    }
    this.segs.push({t0: t, t1: 1e9, kind: 'idle', x0: x, x1: x, face, emo, ym0: ym, ym1: ym});
  }

  footY(xn: number, ym: YM) {
    if (ym[0] === 'abs') return ym[1] as number;
    if (ym[0] === 'cable') return this.scene.cableY(xn) + (0.9 * this.size) / this.H;
    return this.scene.floorY(xn);
  }
  airPose(kind: string, u: number, t: number) {
    const p = basePose();
    if (kind === 'launch') {
      p.legs = [[1, 1.7], [0.8, 1.5]]; p.arms = [[2.6, 0.3], [-2.6, 0.3]];
      p.spin = -2 * PI * easeInOut(Math.min(1, u * 1.15)); p.sq = 0.95;
    } else if (kind === 'zipline') {
      const sw = sin(t * 4);
      p.arms = [[3.08, 0], [3, 0]]; p.legs = [[0.35 + 0.25 * sw, 0.35], [0.15 + 0.25 * sw, 0.2]];
      p.lean = -0.08 + 0.05 * sw; p.pulley = true;
    } else {
      p.arms = [[2.5 + 0.4 * sin(t * 20), 0.4], [-2.5 - 0.4 * sin(t * 20), 0.4]]; p.legs = [[0.3, 0.5], [-0.2, 0.3]];
    }
    return p;
  }
  segAt(t: number): [number, Seg] {
    for (let i = 0; i < this.segs.length; i++) if (this.segs[i].t0 <= t && t < this.segs[i].t1) return [i, this.segs[i]];
    return [this.segs.length - 1, this.segs[this.segs.length - 1]];
  }
  poseIn(seg: Seg, t: number): [Pose, number] {
    const lt = t - seg.t0, dur = seg.t1 - seg.t0, kind = seg.kind;
    if (AIR.has(kind)) {
      const u = dur > 0 ? clamp(lt / dur, 0, 1) : 1;
      const ux = kind === 'zipline' ? easeInOut(u) : u;
      return [this.airPose(kind, u, t), seg.x0 + (seg.x1 - seg.x0) * ux];
    }
    if (MOVES.has(kind)) {
      const u = dur > 0 ? easeWalk(lt / dur) : 1;
      const x = seg.x0 + (seg.x1 - seg.x0) * u;
      const stride = kind === 'run' ? 1.05 : 0.75;
      let phase = ((Math.abs(x - seg.x0) * this.W) / this.size / stride) * 2 * PI;
      if (kind === 'climb') phase += ((Math.abs(this.scene.floorY(x) - this.scene.floorY(seg.x0)) * this.H) / this.size / stride) * 2 * PI * 0.8;
      const pose = walkPose(phase, t, kind === 'run', kind === 'climb');
      const moving = Math.abs(seg.x1 - seg.x0) > 1e-3;
      const env = moving ? Math.min(1, lt / 0.2, (dur - lt) / 0.2) : 0;
      return [blend(idlePose(t, this.seed), pose, easeInOut(env)), x];
    }
    const idle = idlePose(t, this.seed);
    if (kind === 'idle') return [idle, seg.x0];
    const g = gesturePose(kind, lt, dur, t);
    if (kind === 'jump') return [g, seg.x0];
    const rise = lt < 0.35 ? easeOutBack(lt / 0.35) : 1;
    const fall = dur - lt < 0.3 ? easeInOut((dur - lt) / 0.3) : 1;
    return [blend(idle, g, rise <= 1 ? Math.min(rise, fall) : rise * fall), seg.x0];
  }
  positionY(seg: Seg, t: number, x: number) {
    const y0 = this.footY(seg.x0, seg.ym0), y1 = this.footY(x, seg.ym1), dur = seg.t1 - seg.t0;
    const u = dur > 0 && dur < 1e8 ? clamp((t - seg.t0) / dur, 0, 1) : 1;
    if (seg.kind === 'launch') {
      const hop = 0.18 + Math.max(0, y0 - y1) * 0.4;
      return y0 + (y1 - y0) * u - hop * 4 * u * (1 - u);
    }
    if (seg.kind === 'fall') return y0 + (this.footY(x, ['floor', null]) - y0) * u * u;
    return seg.ym1[0] === seg.ym0[0] && seg.ym1[1] === seg.ym0[1] ? y1 : y0 + (y1 - y0) * u;
  }
  state(t: number) {
    const [i, seg] = this.segAt(t);
    const [pose, x] = this.poseIn(seg, t);
    const y = this.positionY(seg, t, x);
    const prev = i > 0 ? this.segs[i - 1].face : seg.face;
    let face = prev + (seg.face - prev) * easeInOut((t - seg.t0) / 0.25);
    if (seg.kind === 'look_around') face = sin((t - seg.t0) * 1.6) * 0.9;
    if (pose.eyes === 'open') {
      const bt = (t + this.seed * 3) % 3.7;
      if (bt < 0.13 || (Math.floor(t / 3.7 + this.seed) % 3 === 0 && bt > 0.25 && bt < 0.36)) pose.eyes = 'closed';
      else if (seg.emo === 'sleepy') pose.eyes = 'half';
    }
    return {pose, x, y, face, emo: seg.emo, kind: seg.kind};
  }

  draw(t: number, frame: number): [React.ReactNode, Light[]] {
    const {pose, x, y, face, emo, kind} = this.state(t);
    const S = this.size, fx = x * this.W, fy = y * this.H, floorPy = this.scene.floorY(x) * this.H;
    const d = new D(`a${this.idx}_`);
    const held = pose.hide_held ? 'none' : this.holding;
    const lights = drawFigure(d, fx, fy, S, pose, face, emo, this.color, this.outline, held, t,
      Math.floor(frame / 3) + this.idx * 97, this.look);
    let lift = kind !== 'sit' ? Math.max(0, -pose.dy) : 0;
    lift += Math.max(0, (floorPy - fy) / S) * 0.5;
    const shW = S * 0.36 * (1 - Math.min(0.6, lift * 2));
    const shA = 0.55 * (1 - Math.min(0.8, lift * 3));
    let L = lights;
    let body: React.ReactNode = d.els;
    if (pose.spin) {
      const deg = (pose.spin * 180) / PI * (face >= 0 ? 1 : -1);
      const cx = fx, cy = fy - S * 0.5;
      body = <g transform={`rotate(${deg.toFixed(2)} ${cx.toFixed(1)} ${cy.toFixed(1)})`}>{d.els}</g>;
      L = lights.map(([lx, ly, r, c, i]) => {
        const [rx, ry] = rot(lx, ly, cx, cy, (deg * PI) / 180);
        return [rx, ry, r, c, i] as Light;
      });
    }
    return [
      <g key={`actor${this.idx}`}>
        <ellipse cx={fx} cy={floorPy - S * 0.002} rx={shW * 0.6} ry={S * 0.03} fill="url(#shadowGrad)" opacity={shA} />
        <g filter="url(#speckle)">{body}</g>
      </g>,
      L,
    ];
  }
}

function limb(d: D, pts: Pt[], w: number, fill: RGB, outline: RGB, ow: number) {
  d.line(pts, outline, w + 2 * ow);
  d.line(pts, fill, w);
}

function drawFigure(d: D, ox: number, oy: number, S: number, pose: Pose, face: number, emo: string, color: RGB, outline: RGB,
  holding: string, t: number, boil: number, look: any): Light[] {
  const acc: Set<string> = look.acc;
  const bodyCol: RGB = look.body || color;
  const bodyOut = look.body ? shade(bodyCol, 0.55) : outline;
  const rng = new Rng(boil + 1);
  const jit = () => rng.normal(0, 0.0025);
  const side = face >= 0 ? 1 : -1;
  const ow = Math.max(1.5, S * 0.009), sq = pose.sq;
  const P = (x: number, y: number): Pt => [ox + x * S, oy + (y * sq + pose.dy) * S];
  const hip = P(0, HIP_Y), lean = pose.lean * side;
  const U = (x: number, y: number): Pt => {
    const [px, py] = P(x, y);
    return rot(px, py, hip[0], hip[1], lean);
  };
  const legs: Pt[][] = pose.legs.map(([th, kn], i) => {
    const hx = hip[0] + (i === 0 ? 0.028 : -0.028) * S * side * 0.5;
    const a1 = th * side, kx = hx + sin(a1) * THIGH * S, ky = hip[1] + cos(a1) * THIGH * S;
    const a2 = (th - kn) * side;
    return [[hx, hip[1]], [kx, ky], [kx + sin(a2) * SHIN * S, ky + cos(a2) * SHIN * S]];
  });
  const armPts = (i: number): Pt[] => {
    const [sh, el] = pose.arms[i];
    const [sx, sy] = U(0.035 * side * (i === 0 ? 1 : -0.6), SHOULDER_Y);
    const a1 = sh * side + lean, ex = sx + sin(a1) * UPPER_ARM * S, ey = sy + cos(a1) * UPPER_ARM * S;
    const a2 = (sh + el) * side + lean;
    return [[sx, sy], [ex, ey], [ex + sin(a2) * FOREARM * S, ey + cos(a2) * FOREARM * S]];
  };
  const front = armPts(0), back = armPts(1);
  limb(d, back, ARM_W * S, shade(color, 0.85), outline, ow);
  limb(d, legs[1], LEG_W * S, shade(bodyCol, 0.85), bodyOut, ow);
  limb(d, legs[0], LEG_W * S, bodyCol, bodyOut, ow);

  const [bx, by] = U(BODY_C[0] + jit(), BODY_C[1]);
  const neck = U(0, -0.66);
  let [hcx, hcy] = U(HEAD_C[0] * side + jit(), HEAD_C[1]);
  [hcx, hcy] = rot(hcx, hcy, neck[0], neck[1], pose.head_tilt * side);
  const brx = BODY_R[0] * S * (1 + jit()), bry = BODY_R[1] * S * sq, hr = HEAD_R * S * (1 + jit());
  const bodyPoly = (grow: number): Pt[] => {
    const pts: Pt[] = [];
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * 2 * PI, rx = brx * (1 + 0.12 * Math.max(0, sin(a))) + grow, ry = bry + grow;
      const x = cos(a) * rx + side * 0.012 * S * Math.max(0, sin(a));
      pts.push(rot(bx + x, by + sin(a) * ry, bx, by, lean));
    }
    return pts;
  };
  if (acc.has('pointy_ears')) {
    for (const sgn of [-1, 1]) {
      const far = sgn === -side && Math.abs(face) > 0.3, reach = far ? 1.45 : 1.85;
      const tip: Pt = [hcx + sgn * hr * reach, hcy - hr * 0.95];
      const b1: Pt = [hcx + sgn * hr * 0.55, hcy - hr * 0.85], b2: Pt = [hcx + sgn * hr * 0.85, hcy - hr * 0.1];
      d.polygon([b1, tip, b2], outline);
      d.polygon([[b1[0] + sgn * ow, b1[1] + ow], [tip[0] - sgn * ow * 2, tip[1] + ow], [b2[0], b2[1] - ow]], shade(color, 0.92));
      d.polygon([[b1[0] * 0.8 + tip[0] * 0.2, b1[1] * 0.8 + tip[1] * 0.2 + hr * 0.08], [tip[0] * 0.9 + b2[0] * 0.1, tip[1] + hr * 0.08], b2], shade(color, 0.72));
    }
  }
  if (acc.has('fur_tufts')) {
    const fur = shade(color, 1.12);
    for (const sgn of [-1, 1]) {
      const pts: Pt[] = [];
      for (let k = 0; k < 9; k++) {
        const a = ((sgn > 0 ? -20 + k * 12.5 : 200 - k * 12.5) * PI) / 180, r = hr * (k % 2 === 0 ? 1.28 : 1.02);
        pts.push([hcx + cos(a) * r, hcy + sin(a) * r]);
      }
      pts.push([hcx, hcy]);
      d.polygon(pts, outline);
      d.polygon(pts.map(([x, y]) => [hcx + (x - hcx) * 0.96, hcy + (y - hcy) * 0.96] as Pt), fur);
    }
  }
  d.polygon(bodyPoly(ow), bodyOut);
  d.circle(hcx, hcy, hr + ow, outline);
  d.polygon(bodyPoly(0), bodyCol);
  d.circle(hcx, hcy, hr, color);
  d.ellipse([bx - brx * 0.5 - side * brx * 0.2, by - bry * 0.7, bx + brx * 0.1 - side * brx * 0.2, by - bry * 0.1], shade(bodyCol, 1.06));
  if (acc.has('helmet')) {
    const ac: RGB = look.accent, hr2 = hr * 1.05, box = [hcx - hr2, hcy - hr2, hcx + hr2, hcy + hr2];
    d.chord(box, 192, 348, ac, shade(ac, 0.5), ow);
    const sx = hcx + face * hr * 0.35;
    d.chord([sx - hr * 0.2, hcy - hr2, sx + hr * 0.2, hcy + hr2 * 0.2], 180, 360, [70, 90, 160]);
    d.chord(box, 192, 348, null, shade(ac, 0.5), ow);
  }

  const ink: RGB = [48, 30, 26];
  const fxo = face * 0.075 * S, lookY = pose.look_y * 0.012 * S;
  const spacing = 0.042 * S * (1 - 0.35 * Math.abs(face));
  const ey = hcy - 0.005 * S + lookY, er = 0.0165 * S;
  const [browIn, browH, mouth] = EMOTIONS[emo] || EMOTIONS.neutral;
  const goggles = acc.has('goggles');
  const lights: Light[] = [];
  const lr = er * 2.7;
  if (goggles) d.line([hcx - hr, ey, hcx + hr, ey], [60, 50, 50], Math.max(2, S * 0.022));
  for (const sgn of [-1, 1]) {
    const ex = hcx + fxo + sgn * spacing * (goggles ? 1.35 : 1);
    if (goggles) {
      const lc: RGB = look.lens;
      d.circle(ex, ey, lr * 1.22, [70, 62, 66], ink, ow);
      d.circle(ex, ey, lr, shade(lc, 0.75));
      d.circle(ex, ey, lr * 0.7, lc);
      d.ellipse([ex - lr * 0.55, ey - lr * 0.6, ex - lr * 0.15, ey - lr * 0.2], shade(lc, 1.6));
      lights.push([ex, ey, S * 0.12, lc, 0.18]);
      const bh = ey - lr * 1.3 - 0.012 * S - browH * S, rise = browIn * 0.03 * S;
      d.line([ex - sgn * 0.024 * S, bh - rise, ex + sgn * 0.026 * S, bh + rise * 0.3], ink, Math.max(2, S * 0.014));
      continue;
    }
    if (pose.eyes === 'closed') d.arc([ex - er * 1.1, ey - er * 0.6, ex + er * 1.1, ey + er * 1.2], 200, 340, ink, Math.max(2, er * 0.7));
    else if (pose.eyes === 'half') d.chord([ex - er, ey - er, ex + er, ey + er], 0, 180, ink);
    else d.ellipse([ex - er, ey - er * 1.1, ex + er, ey + er * 1.1], ink);
    const bh = ey - 0.048 * S - browH * S, rise = browIn * 0.03 * S;
    d.line([ex - sgn * 0.022 * S, bh - rise, ex + sgn * 0.024 * S, bh + rise * 0.3], ink, Math.max(2, S * 0.012));
  }
  const mx = hcx + fxo * 1.15, my = hcy + 0.075 * S, mw = 0.035 * S, lw = Math.max(2, S * 0.01), mo = pose.mouth_open;
  if (acc.has('big_grin')) {
    const gw = mw * 2.3, gh = mw * (1.1 + 0.9 * mo), gx = hcx + fxo * 0.9;
    const box = [gx - gw, my - gh * 0.55, gx + gw, my + gh * 0.75];
    d.chord(box, 0, 180, [250, 246, 235], ink, lw);
    const mid = (box[1] + box[3]) / 2;
    d.line([gx - gw, mid, gx + gw, mid], ink, lw / 2);
    if (mo > 0.15) d.chord([gx - gw * 0.8, mid - gh * 0.1, gx + gw * 0.8, box[3] - gh * 0.1], 0, 180, [90, 30, 40]);
    for (let i = 1; i < 7; i++) {
      const tx = gx - gw + (2 * gw * i) / 7;
      d.line([tx, mid, tx, mid + gh * 0.55], ink, lw / 2);
    }
  } else if (mo > 0.15) d.ellipse([mx - mw * 0.5, my - mw * 0.3 * mo, mx + mw * 0.5, my + mw * 0.6 * mo], ink);
  else if (mouth === 'smile') d.arc([mx - mw, my - mw * 0.9, mx + mw, my + mw * 0.6], 25, 155, ink, lw);
  else if (mouth === 'open_smile') d.chord([mx - mw, my - mw * 0.6, mx + mw, my + mw * 0.9], 0, 180, ink);
  else if (mouth === 'frown') d.arc([mx - mw * 0.8, my, mx + mw * 0.8, my + mw * 1.2], 205, 335, ink, lw);
  else if (mouth === 'o') d.ellipse([mx - mw * 0.35, my - mw * 0.35, mx + mw * 0.35, my + mw * 0.5], ink);
  else if (mouth === 'small') d.line([mx - mw * 0.3, my, mx + mw * 0.3, my], ink, lw);
  else if (mouth === 'side') d.line([mx - mw * 0.5, my + mw * 0.1, mx + mw * 0.5, my - mw * 0.15], ink, lw);
  else d.line([mx - mw * 0.55, my, mx + mw * 0.55, my], ink, lw);

  limb(d, front, ARM_W * S, color, outline, ow);

  const [hx, hy] = front[2];
  if (pose.pulley) {
    const bxp = (front[2][0] + back[2][0]) / 2, byp = Math.min(front[2][1], back[2][1]), r = S * 0.04;
    d.ellipse([bxp - r, byp - r * 1.6, bxp + r, byp + r * 0.4], [110, 105, 110], ink, ow);
  }
  if (holding === 'bomb') {
    const r = S * 0.075, bx_ = hx + side * r * 0.4, by_ = hy - r * 0.6;
    d.circle(bx_, by_, r, [185, 45, 48], ink, ow);
    d.chord([bx_ - r, by_ - r * 0.25, bx_ + r, by_ + r * 0.25], 0, 359, [120, 30, 35]);
    d.ellipse([bx_ - r * 0.55, by_ - r * 0.7, bx_ - r * 0.1, by_ - r * 0.3], [235, 120, 110]);
    const fx_ = bx_ + r * 0.3, fy_ = by_ - r * 1.05;
    d.line([[bx_, by_ - r * 0.9], [fx_, fy_], [fx_ + r * 0.35, fy_ - r * 0.4]], [60, 50, 40], Math.max(2, S * 0.012));
    const sp = r * (0.35 + 0.15 * sin(t * 40)), sx_ = fx_ + r * 0.35, sy_ = fy_ - r * 0.4;
    d.polygon(Array.from({length: 10}, (_, i) => {
      const a = (i * PI) / 5, m = i % 2 === 0 ? 1 : 0.4;
      return [sx_ + sp * cos(a) * m, sy_ + sp * sin(a) * m] as Pt;
    }), [255, 220, 90]);
    lights.push([sx_, sy_, S * 0.4, [255, 180, 80], 0.45]);
  } else if (holding === 'lantern') {
    const swing = sin(t * 2.7) * 0.15, lx = hx + sin(swing) * S * 0.07, ly = hy + cos(swing) * S * 0.07;
    d.line([hx, hy, lx, ly - S * 0.03], ink, Math.max(1, S * 0.006));
    const w = S * 0.035, h = S * 0.055;
    d.rect([lx - w, ly - S * 0.03, lx + w, ly - S * 0.03 + h], [255, 226, 150], ink, ow);
    lights.push([lx, ly, S * 0.75, [255, 190, 100], 0.55 * (0.85 + 0.15 * sin(t * 17) * sin(t * 5.3))]);
  } else if (holding && holding !== 'none') {
    const cols: Record<string, RGB> = {book: [150, 60, 50], letter: [240, 230, 210], phone: [40, 40, 50], coin: [205, 125, 60],
      flower: [230, 90, 110], cup: [230, 230, 225], pen: [40, 40, 60]};
    const c = cols[holding];
    if (c) {
      const r = S * (holding === 'book' || holding === 'letter' ? 0.045 : 0.025);
      d.rect([hx - r, hy - r * 1.2, hx + r, hy + r * 0.6], c, ink, ow, r * 0.3);
    }
  }
  return lights;
}

export const actorColor = (a?: Actor) => (a ? a.color : [232, 166, 90]);
export {css};
