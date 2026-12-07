// One scene at local time t: world (set, props, characters, effects, lights) seen through the camera, plus film look and text.
import React, {useMemo} from 'react';
import {Actor} from './character';
import {drawEffects} from './effects';
import {D, Light, PI, Pt, RGB, Rng, clamp, css, easeInOut, linspace, shade, sin} from './lib';
import {Overlays} from './overlays';
import {Scene} from './world';

export const sceneDur = (sc: any) => clamp(Number(sc.duration ?? 4), 0.5, 30);

function cameraAt(keys: any[] | undefined, t: number): [number, number, number] {
  let ks = keys && keys.length ? [...keys] : [{time: 0, x: 0.5, y: 0.5, zoom: 1}, {time: 30, x: 0.5, y: 0.5, zoom: 1.12}];
  ks = ks.sort((a, b) => (a.time || 0) - (b.time || 0));
  const g = (k: any): [number, number, number] => [Number(k.x ?? 0.5), Number(k.y ?? 0.5), Number(k.zoom ?? 1)];
  if (t <= (ks[0].time || 0) || ks.length === 1) return g(ks[0]);
  for (let i = 0; i + 1 < ks.length; i++) {
    const a = ks[i], b = ks[i + 1], ta = a.time || 0, tb = b.time || 0;
    if (t < tb) {
      if (b.cut) return g(a);
      const u = easeInOut((t - ta) / Math.max(1e-3, tb - ta)), A = g(a), B = g(b);
      return [0, 1, 2].map((j) => A[j] + (B[j] - A[j]) * u) as [number, number, number];
    }
  }
  return g(ks[ks.length - 1]);
}

function cameraBox([x, y, z]: [number, number, number], t: number, W: number, H: number): number[] {
  z = clamp(z, 1, 3.5);
  x += (0.0025 * sin(t * 0.63)) / z;
  y += (0.002 * sin(t * 0.47 + 1)) / z;
  const vw = W / z, vh = H / z;
  const cx = clamp(x * W, vw / 2, W - vw / 2), cy = clamp(y * H, vh / 2, H - vh / 2);
  return [cx - vw / 2, cy - vh / 2, vw, vh];
}

function Lights({lights, id}: {lights: Light[]; id: string}) {
  return (
    <g>
      <defs>
        {lights.map(([, , , c, inten], i) => (
          <radialGradient key={i} id={`${id}L${i}`}>
            {[[0, 1], [0.25, 0.53], [0.5, 0.22], [0.75, 0.047], [1, 0]].map(([o, f]) => (
              <stop key={o} offset={o} stopColor={css(c, 1)} stopOpacity={clamp(f * inten, 0, 1)} />
            ))}
          </radialGradient>
        ))}
      </defs>
      {lights.map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={Math.max(2, r)} fill={`url(#${id}L${i})`} style={{mixBlendMode: 'plus-lighter'}} />
      ))}
    </g>
  );
}

function notebook(d: D, scene: Scene, sc: any, t: number, dur: number, color: RGB) {
  const lines: string[] = sc.notebook_lines || [];
  if (!lines.length || !scene.notebookRect) return;
  const [x0, y0] = scene.notebookRect, {W, H, U} = scene;
  const fs = U * 0.046 * (H > W ? 1.25 : 1), cw = fs * 0.46;
  const total = lines.reduce((a, l) => a + l.length, 0), cps = Math.max(10, total / Math.max(1, dur - 1.2));
  let tt = 0.4, pen: Pt | null = null;
  lines.forEach((line, i) => {
    const x = x0 + U * 0.07, y = y0 + U * 0.12 + i * fs * 1.45 + fs * 0.5;
    d.raw(
      <text x={x} y={y} fontFamily="Kalam" fontWeight={700} fontSize={fs} fill="rgb(60,50,60)" dominantBaseline="middle">
        {line.split('').map((ch, ci) => (
          <tspan key={ci} opacity={clamp((t - tt - ci / cps) / 0.18, 0, 1)}>{ch}</tspan>
        ))}
      </text>,
    );
    const n = Math.floor(clamp((t - tt) * cps, 0, line.length));
    if (n > 0) pen = [x + n * cw, y + fs * 0.35];
    tt += line.length / cps + 0.25;
  });
  if (pen) {
    let [px, py] = pen as Pt;
    px += sin(t * 25) * U * 0.004;
    const sx = W * 0.72, sy = H + U * 0.08, cx = px + U * 0.28, cy = py + U * 0.12;
    const pts = linspace(0, 1, 30).map((u) => {
      const a = (1 - u) ** 2, b = 2 * u * (1 - u);
      return [a * sx + b * cx + u * u * px, a * sy + b * cy + u * u * py] as Pt;
    });
    const w = U * 0.05, out = shade(color, 0.55);
    d.line([px, py + H * 0.01, px + U * 0.06, py - U * 0.09], [60, 50, 60], U * 0.009);
    d.line(pts, out, w + U * 0.008);
    d.line(pts, color, w);
    const r = U * 0.03;
    d.ellipse([px - r * 0.2, py - r * 0.3, px + r * 1.6, py + r * 1.5], color, out, U * 0.004);
  }
}

export function useScene(sc: any, si: number, W: number, H: number) {
  return useMemo(() => {
    const scene = new Scene(sc, W, H, si + 1);
    const actors = (sc.characters || []).map((c: any, i: number) => new Actor(c, scene, i));
    return {scene, actors};
  }, [sc, si, W, H]);
}

export function SceneFrame({sc, si, t, frame, W, H}: {sc: any; si: number; t: number; frame: number; W: number; H: number}) {
  const {scene, actors} = useScene(sc, si, W, H);
  const dur = sceneDur(sc), U = Math.min(W, H);
  const lights: Light[] = [...scene.lights];
  const [back, lb] = scene.drawProps(t, false);
  lights.push(...lb);
  const actorEls = actors.map((a: Actor) => {
    const [el, l] = a.draw(t, frame);
    lights.push(...l);
    return el;
  });
  const [front, lf] = scene.drawProps(t, true);
  lights.push(...lf);
  const fx = new D(`fx${si}_`);
  const {lights: fl, flash, shake} = drawEffects(fx, scene, sc.effects, t);
  lights.push(...fl);
  const nb = new D(`nb${si}_`);
  notebook(nb, scene, sc, t, dur, actors[0] ? actors[0].color : [232, 166, 90]);

  let [bx, by, bw, bh] = cameraBox(cameraAt(sc.camera, t), t, W, H);
  let amp = sc.hook_text && t < 0.35 ? U * 0.008 * (1 - t / 0.35) : 0;
  amp = Math.max(amp, U * shake);
  if (amp > 0) {
    const dx = amp * sin(t * 90), dy = amp * Math.cos(t * 75) * 0.56, ax = amp * 1.05, ay = (ax * bh) / bw;
    bx = clamp(bx + ax + dx, 0, W); by = clamp(by + ay + dy, 0, H);
    bw = Math.min(W - bx, bw - 2 * ax); bh = Math.min(H - by, bh - 2 * ay);
  }

  // dust specks drifting in the light (screen space)
  const dust: React.ReactNode[] = [];
  if (scene.dust) {
    const rng = new Rng(si + 3);
    for (let i = 0; i < 14; i++) {
      const x0 = rng.uniform(0, W), y0 = rng.uniform(0.1, 0.8) * H, sp = rng.uniform(0.004, 0.012), ph = rng.uniform(0.5, 1.5);
      const x = (((x0 + t * sp * W * 0.4 + sin(t * 0.7 + x0) * W * 0.01) % W) + W) % W;
      const y = (((y0 - t * sp * H * 0.3 + sin(t * 0.5 + y0) * H * 0.01) % H) + H) % H;
      const b = 0.5 + 0.5 * sin(t * ph + x0);
      dust.push(<circle key={i} cx={x} cy={y} r={U * 0.004 * (1 + b)} fill="rgb(255,225,180)" opacity={0.25 + 0.3 * b} />);
    }
  }
  const fogOff = ((t * W * 0.012 + si * 200) % W);
  const id = `s${si}`;

  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden', background: '#000'}}>
      <svg width={W} height={H} viewBox={`${bx} ${by} ${bw} ${bh}`} preserveAspectRatio="none" style={{position: 'absolute', inset: 0}}>
        {scene.background()}
        {back}
        {actorEls}
        {front}
        <g>{fx.els}</g>
        <g>{nb.els}</g>
        <Lights lights={lights} id={id} />
      </svg>
      {scene.fog > 0 ? (
        <svg width={W} height={H} style={{position: 'absolute', inset: 0, opacity: scene.fog * 0.55}}>
          <defs>
            <filter id={`${id}fog`} x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency={`${(1.6 / W).toFixed(5)} ${(7 / H).toFixed(5)}`} numOctaves={3} seed={11} />
              <feColorMatrix type="matrix" values="0 0 0 0 0.59  0 0 0 0 0.55  0 0 0 0 0.69  0 0 0 1.8 -0.55" />
            </filter>
            <linearGradient id={`${id}band`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0.62" stopColor="#fff" stopOpacity="0" />
              <stop offset="0.85" stopColor="#fff" stopOpacity="1" />
              <stop offset="1" stopColor="#fff" stopOpacity="0.2" />
            </linearGradient>
            <mask id={`${id}mask`}><rect width={W} height={H} fill={`url(#${id}band)`} /></mask>
          </defs>
          <g mask={`url(#${id}mask)`}>
            <rect x={-fogOff} y={0} width={W * 2} height={H} filter={`url(#${id}fog)`} />
          </g>
        </svg>
      ) : null}
      {dust.length ? <svg width={W} height={H} style={{position: 'absolute', inset: 0, mixBlendMode: 'screen'}}>{dust}</svg> : null}
      <Film W={W} H={H} frame={frame} />
      {flash > 0 ? <div style={{position: 'absolute', inset: 0, background: 'rgb(255,244,220)', opacity: flash * 0.85}} /> : null}
      <div style={{position: 'absolute', inset: 0}}>
        <Overlays sc={sc} t={t} dur={dur} W={W} H={H} />
      </div>
    </div>
  );
}

/** Paper texture, vignette and moving film grain. */
export function Film({W, H, frame}: {W: number; H: number; frame: number}) {
  const g = Math.floor(frame / 2) % 6;
  return (
    <>
      <svg width={W} height={H} style={{position: 'absolute', inset: 0, mixBlendMode: 'soft-light', opacity: 0.55}}>
        <filter id="paper" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency={(2.6 / Math.min(W, H)).toFixed(5)} numOctaves={4} seed={7} />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width={W} height={H} filter="url(#paper)" />
      </svg>
      <svg width={W} height={H} style={{position: 'absolute', inset: 0, mixBlendMode: 'overlay', opacity: 0.22}}>
        <filter id={`grain${g}`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={1} seed={g + 3} />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width={W} height={H} filter={`url(#grain${g})`} />
      </svg>
      <div style={{position: 'absolute', inset: 0,
        background: 'radial-gradient(ellipse 75% 65% at 50% 50%, rgba(0,0,0,0) 55%, rgba(5,3,15,0.55) 100%)'}} />
    </>
  );
}

export {PI};
