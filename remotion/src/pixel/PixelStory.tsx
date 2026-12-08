// Pixel-art style: every frame is drawn on a tiny canvas (135x240) and scaled up with square pixels.
// Same storyboard JSON and timing as the storybook style; text is a pixel font snapped to the pixel grid.
import React, {useLayoutEffect, useRef} from 'react';
import {AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {drawEffects} from './effects';
import {PixelActor} from './figure';
import {Pal, palette} from './palette';
import {Pix, Rnd, bayer, rgbOf} from './px';
import {PScene} from './world';

export type PixelProps = {board: any; audio?: string; hd?: boolean};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const sceneDur = (sc: any) => clamp(Number(sc.duration ?? 4), 0.5, 30);
export function pixelSceneFrames(board: any, fps: number) {
  return (board?.scenes || []).map((s: any) => Math.floor(sceneDur(s) * fps));
}
const ease = (u: number) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };

function cameraAt(keys: any[] | undefined, t: number): [number, number, number] {
  let ks = keys && keys.length ? [...keys] : [{time: 0, x: 0.5, y: 0.5, zoom: 1}];
  ks = ks.sort((a, b) => (a.time || 0) - (b.time || 0));
  const g = (k: any): [number, number, number] => [Number(k.x ?? 0.5), Number(k.y ?? 0.5), Number(k.zoom ?? 1)];
  if (t <= (ks[0].time || 0) || ks.length === 1) return g(ks[0]);
  for (let i = 0; i + 1 < ks.length; i++) {
    const a = ks[i], b = ks[i + 1], ta = a.time || 0, tb = b.time || 0;
    if (t < tb) {
      if (b.cut) return g(a);
      const u = ease((t - ta) / Math.max(1e-3, tb - ta)), A = g(a), B = g(b);
      return [0, 1, 2].map((j) => A[j] + (B[j] - A[j]) * u) as [number, number, number];
    }
  }
  return g(ks[ks.length - 1]);
}

/** Render one scene at time t into px. Returns screen flash amount. */
function renderScene(px: Pix, sc: any, si: number, t: number, pal: Pal, fps: number) {
  const scene = new PScene(sc, px.W, px.H, pal, si + 1);
  const [cx] = cameraAt(sc.camera, t);
  // pixel art doesn't zoom smoothly; the camera only pans (whole pixels)
  let ox = Math.round((cx - 0.5) * px.W * 0.9);
  let oy = 0;
  // effects first on a scratch pass to learn the shake amount (cheap: just timing)
  const probe = new Pix(1, 1);
  const fxInfo = drawEffects(probe, scene, sc.effects, t);
  let shake = fxInfo.shake;
  if (sc.hook_text && t < 0.4) shake = Math.max(shake, 4 * (1 - t / 0.4));
  if (shake > 0.4) {
    const r = new Rnd(Math.floor(t * fps / 2) + si * 101);
    ox += Math.round(r.range(-1, 1) * shake);
    oy += Math.round(r.range(-1, 1) * shake * 0.7);
  }
  px.ox = ox; px.oy = oy;
  scene.background(px, t);
  scene.drawProps(px, t, false);
  const actors = (sc.characters || []).map((c: any, i: number) => new PixelActor(c, scene, i));
  actors.forEach((a: PixelActor) => a.draw(px, t));
  const fx = drawEffects(px, scene, sc.effects, t);
  scene.drawProps(px, t, true);
  scene.propLights(px, t);
  // explosion light on the whole scene
  scene.foreground(px, t);
  stat(px, sc, t, scene);
  px.ox = 0; px.oy = 0;
  if (fx.wash > 0) px.wash(pal.warm[2], fx.wash);
  return fx.flash;
}

/** Stat scenes get an in-world HP bar above the walker (if any) or under the text. */
function stat(px: Pix, sc: any, t: number, scene: PScene) {
  const st = sc.stat;
  if (!st || !st.show) return;
  const k = statK(st, t);
  const walker = (sc.props || []).find((p: any) => p.kind === 'walker' || p.kind === 'tower');
  const frm = Number(st.from ?? 0), to = Number(st.to ?? 0), v = frm + (to - frm) * k;
  const frac = clamp(Math.max(frm, to) > 0 ? v / Math.max(frm, to) : 0, 0, 1);
  if (!walker) return;
  const s = Number(walker.size > 0 ? walker.size : 0.8) * scene.U * 0.95;
  const x = Number(walker.x ?? 0.5) * scene.W, y = scene.floorPx - s * 1.08;
  const ca = walker.collapse_at;
  if (ca != null && ca >= 0 && t > ca + 0.6) return;
  const w = Math.round(s * 0.7), pal = scene.pal;
  px.rect(x - w / 2 - 1, y - 1, x + w / 2 + 1, y + 4, pal.ink);
  px.rect(x - w / 2, y, x + w / 2, y + 3, pal.shadow);
  const fill = Math.round(w * frac);
  const blink = frac < 0.3 && Math.floor(t * 8) % 2 === 0;
  px.rect(x - w / 2, y, x - w / 2 + fill, y + 3, blink ? pal.cream : frac < 0.3 ? pal.red : pal.leaf[3]);
  px.rect(x - w / 2, y, x - w / 2 + fill, y + 1, blink ? pal.cream : frac < 0.3 ? pal.warm[2] : pal.leaf[4]);
}
function statK(st: any, t: number) {
  const c0 = Number(st.count_start ?? 0.3), c1 = Number(st.count_end ?? 1.6);
  // stepped count: HP drops in chunks, like a game
  const k = clamp((t - c0) / Math.max(0.1, c1 - c0), 0, 1);
  return Math.floor((1 - (1 - k) ** 2) * 20) / 20;
}
function statText(st: any, t: number) {
  const k = statK(st, t);
  const frm = Number(st.from ?? 0), to = Number(st.to ?? 0), v = frm + (to - frm) * k;
  const dec = clamp(Math.round(Number(st.decimals ?? 1)), 0, 3);
  let txt = v.toFixed(dec);
  if ((frm < 0 || to < 0 || st.sign) && v >= 0) txt = '+' + txt;
  return txt + (st.suffix || '');
}

// ------------------------------------------------------------------ text (pixel font, grid-snapped)
const FONT = 'Pixelify Sans';
const hex = (c: number) => { const [r, g, b] = rgbOf(c); return `rgb(${r},${g},${b})`; };
function hardOutline(px: number, c: string) {
  const o: string[] = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (dx || dy) o.push(`${dx * px}px ${dy * px}px 0 ${c}`);
  o.push(`0 ${2 * px}px 0 ${c}`, `${px}px ${2 * px}px 0 ${c}`, `-${px}px ${2 * px}px 0 ${c}`);
  return o.join(',');
}
/** Typewriter: whole characters appear (no fades: it's pixel text). */
const typed = (text: string, t: number, t0: number, cps: number) => text.slice(0, Math.max(0, Math.floor((t - t0) * cps)));

function TextLayer({sc, t, dur, W, H, s, pal}: {sc: any; t: number; dur: number; W: number; H: number; s: number; pal: Pal}) {
  const portrait = H > W;
  const ink = hex(pal.ink), cream = hex(pal.cream), gold = hex(pal.gold);
  const snap = (v: number) => Math.round(v / s) * s;
  if (sc.hook_text) {
    const emph = new Set(String(sc.hook_emphasis || '').split(/\s+/).map((w) => w.replace(/[^\w]/g, '').toLowerCase()).filter(Boolean));
    const words = String(sc.hook_text).split(/\s+/);
    const size = s * (portrait ? 13 : 11);
    return (
      <div style={{position: 'absolute', left: 0, right: 0, top: snap(H * (portrait ? 0.085 : 0.07)), display: 'flex', justifyContent: 'center'}}>
        <div style={{width: snap(W * 0.9), textAlign: 'center', fontFamily: FONT, fontWeight: 700, fontSize: size, lineHeight: 1.05, color: cream}}>
          {words.map((w, i) => {
            const at = 0.04 + i * 0.07; // words slam in one by one, within the first half second
            if (t < at) return <span key={i} style={{visibility: 'hidden'}}>{w} </span>;
            const f = Math.floor((t - at) * 30);
            const lift = f === 0 ? -2 * s : f === 1 ? s : 0; // 2-frame bounce, in whole pixels
            const hot = emph.has(w.replace(/[^\w]/g, '').toLowerCase());
            return (
              <React.Fragment key={i}>
                <span style={{display: 'inline-block', transform: `translateY(${lift}px)`, color: hot ? gold : cream, textShadow: hardOutline(s, ink)}}>{w}</span>{' '}
              </React.Fragment>
            );
          })}
        </div>
      </div>
    );
  }
  const items: React.ReactNode[] = [];
  const out = dur - t < 0.12; // last frames: text blinks off
  if (out) return null;
  const top = snap(H * (portrait ? 0.06 : 0.07));
  if (sc.label) {
    items.push(<div key="l" style={{fontFamily: FONT, fontSize: s * 6, color: cream, textShadow: hardOutline(s, ink), marginBottom: s * 2}}>{sc.label}</div>);
  }
  if (sc.caption) {
    const txt = typed(sc.caption, t, 0.25, 34);
    const done = txt.length >= sc.caption.length;
    items.push(
      <div key="c" style={{position: 'relative', background: hex(pal.ink), padding: `${s * 3}px ${s * 4}px ${s * 3}px`, width: snap(W * (portrait ? 0.86 : 0.6)),
        boxShadow: `0 0 0 ${s}px ${hex(pal.stone[3])}, 0 0 0 ${2 * s}px ${ink}, ${s}px ${3 * s}px 0 ${2 * s}px ${ink}`}}>
        <div style={{fontFamily: FONT, fontSize: s * 7, lineHeight: 1.15, color: cream, minHeight: s * 8}}>
          {/* reserve full width so wrapping doesn't jump while typing */}
          <span>{txt}</span><span style={{visibility: 'hidden'}}>{sc.caption.slice(txt.length)}</span>
        </div>
        {done && Math.floor(t * 3) % 2 === 0 ? (
          <div style={{position: 'absolute', right: s * 3, bottom: s * 2, width: 0, height: 0,
            borderLeft: `${s * 2}px solid transparent`, borderRight: `${s * 2}px solid transparent`, borderTop: `${s * 2}px solid ${gold}`}} />
        ) : null}
      </div>,
    );
  }
  if (sc.headline) {
    const t0 = sc.caption ? 0.25 + sc.caption.length / 34 + 0.15 : 0.3;
    const words = String(sc.headline).split(/\s+/);
    items.push(
      <div key="h" style={{fontFamily: FONT, fontWeight: 700, fontSize: s * 11, lineHeight: 1.05, color: gold, textAlign: 'center',
        width: snap(W * 0.92), marginTop: s * 6, textShadow: hardOutline(s, ink)}}>
        {words.map((w, i) => {
          const at = t0 + i * 0.12;
          if (t < at) return <span key={i} style={{visibility: 'hidden'}}>{w} </span>;
          const f = Math.floor((t - at) * 30);
          return <React.Fragment key={i}><span style={{display: 'inline-block', transform: `translateY(${f === 0 ? -2 * s : f === 1 ? s : 0}px)`}}>{w}</span>{' '}</React.Fragment>;
        })}
      </div>,
    );
  }
  const st = sc.stat;
  if (st && st.show && t > 0.2) {
    items.push(
      <div key="s" style={{display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: s * 5}}>
        <div style={{fontFamily: FONT, fontWeight: 700, fontSize: s * 18, lineHeight: 1, color: st.highlight ? gold : cream, textShadow: hardOutline(s, ink)}}>{statText(st, t)}</div>
        {st.sub && t > 0.6 ? <div style={{fontFamily: FONT, fontSize: s * 6, color: cream, marginTop: s * 2, textShadow: hardOutline(s, ink)}}>{st.sub}</div> : null}
      </div>,
    );
  }
  if (sc.title_text) {
    items.push(
      <div key="tt" style={{marginTop: snap(H * 0.22), fontFamily: FONT, fontWeight: 700, fontSize: s * 14, color: gold, textAlign: 'center', textShadow: hardOutline(s, ink)}}>
        {sc.title_text}
        {sc.subtitle ? <div style={{fontSize: s * 6, color: cream, fontWeight: 400, marginTop: s * 3}}>{sc.subtitle}</div> : null}
      </div>,
    );
  }
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top, display: 'flex', flexDirection: 'column', alignItems: 'center'}}>{items}</div>
  );
}

// ------------------------------------------------------------------ composition
export const PixelStory: React.FC<PixelProps> = ({board, audio}) => {
  const frame = useCurrentFrame();
  const {fps, width: W, height: H} = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null);
  const landscape = W > H;
  const PW = landscape ? 240 : 135, PH = landscape ? 135 : 240;
  const s = W / PW;
  const pal = palette(board?.palette);
  const scenes = board?.scenes || [];
  const lens = pixelSceneFrames(board, fps);
  let si = 0, start = 0;
  while (si < lens.length - 1 && frame >= start + lens[si]) start += lens[si++];
  const sc = scenes[si];
  const t = sc ? (frame - start) / fps : 0, dur = sc ? sceneDur(sc) : 1;

  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv || !sc) return;
    const px = new Pix(PW, PH, pal.ink);
    let flash = renderScene(px, sc, si, t, pal, fps);
    const trans = sc.transition || 'fade';
    const afterHook = si > 0 && !!scenes[si - 1].hook_text;
    // hook boom: two white impact frames on frame 1
    if (sc.hook_text && t < 2 / fps) flash = Math.max(flash, 1);
    if (afterHook && t < 3 / fps) flash = Math.max(flash, 0.6);
    else if (!afterHook && si > 0 && trans === 'dissolve' && t < 0.5) {
      const prev = new Pix(PW, PH, pal.ink);
      renderScene(prev, scenes[si - 1], si - 1, sceneDur(scenes[si - 1]) - 1 / fps, pal, fps);
      const k = Math.floor(ease(t / 0.5) * 8) / 8; // stepped dither dissolve
      const cur = px.data.slice();
      px.data.set(prev.data);
      px.dissolve({data: cur} as any, k);
    } else if (!afterHook && si > 0 && trans === 'fade' && t < 0.4) {
      px.dissolve(pal.ink, 1 - Math.floor(ease(t / 0.4) * 6) / 6);
    }
    const next = scenes[si + 1];
    if (next && (next.transition || 'fade') === 'fade' && dur - t < 0.4 && !sc.hook_text) {
      px.dissolve(pal.ink, Math.floor(ease(1 - (dur - t) / 0.4) * 6) / 6);
    }
    if (!next && dur - t < 0.5) px.dissolve(pal.ink, Math.floor(ease(1 - (dur - t) / 0.5) * 6) / 6);
    if (flash > 0) px.dissolve(pal.warm[0], Math.min(1, flash));
    const ctx = cv.getContext('2d')!;
    const img = new ImageData(new Uint8ClampedArray(px.data.buffer.slice(0) as ArrayBuffer), PW, PH);
    ctx.putImageData(img, 0, 0);
  });

  if (!sc) return <AbsoluteFill style={{background: '#000'}} />;
  return (
    <AbsoluteFill style={{background: '#000'}}>
      <canvas ref={ref} width={PW} height={PH} style={{width: W, height: H, imageRendering: 'pixelated'}} />
      <TextLayer sc={sc} t={t} dur={dur} W={W} H={H} s={s} pal={pal} />
      {audio ? <Audio src={staticFile(audio)} /> : null}
    </AbsoluteFill>
  );
};
export {bayer};
