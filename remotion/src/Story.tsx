// The whole video: scenes back to back with the hook cut, fades, dissolves, letterbox and soundtrack.
import React from 'react';
import {AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {clamp, easeInOut} from './lib';
import {FADE} from './overlays';
import {SceneFrame, sceneDur} from './SceneFrame';

export type StoryProps = {board: any; audio?: string; hd?: boolean};

export function sceneFrames(board: any, fps: number) {
  return (board?.scenes || []).map((s: any) => Math.floor(sceneDur(s) * fps));
}

const Defs = () => (
  <svg width={0} height={0} style={{position: 'absolute'}}>
    <defs>
      <radialGradient id="shadowGrad">
        <stop offset="0" stopColor="rgb(15,12,30)" stopOpacity="1" />
        <stop offset="1" stopColor="rgb(15,12,30)" stopOpacity="0" />
      </radialGradient>
      <filter id="speckle" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves={2} seed={5} result="n" />
        <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0 1" result="white" />
        <feColorMatrix in="n" type="matrix" values="0.25 0 0 0 0.8  0.25 0 0 0 0.8  0.25 0 0 0 0.8  0 0 0 0 1" result="grey" />
        <feBlend in="SourceGraphic" in2="grey" mode="multiply" result="m" />
        <feComposite in="m" in2="SourceGraphic" operator="in" />
      </filter>
    </defs>
  </svg>
);

export const Story: React.FC<StoryProps> = ({board, audio}) => {
  const frame = useCurrentFrame();
  const {fps, width: W, height: H} = useVideoConfig();
  const scenes = board?.scenes || [];
  const lens = sceneFrames(board, fps);
  let si = 0, start = 0;
  while (si < lens.length - 1 && frame >= start + lens[si]) start += lens[si++];
  const sc = scenes[si];
  if (!sc) return <AbsoluteFill style={{background: '#000'}} />;
  const t = (frame - start) / fps, dur = sceneDur(sc);
  const trans = sc.transition || 'fade';
  const afterHook = si > 0 && !!scenes[si - 1].hook_text;
  const next = scenes[si + 1];
  let opacity = 1, under: React.ReactNode = null, flash = 0;
  if (afterHook) {
    if (t < 0.1) flash = 0.22 * (1 - t / 0.1);
  } else if (trans === 'dissolve' && si > 0 && t < 0.6) {
    const prev = scenes[si - 1];
    under = <SceneFrame sc={prev} si={si - 1} t={sceneDur(prev) - 1 / fps} frame={frame} W={W} H={H} />;
    opacity = easeInOut(t / 0.6);
  } else if (si > 0 && trans !== 'cut' && trans !== 'dissolve' && t < FADE) {
    opacity = easeInOut(t / FADE);
  }
  if ((next ? next.transition || 'fade' : 'fade') === 'fade' && dur - t < FADE && !sc.hook_text) {
    opacity *= easeInOut((dur - t) / FADE);
  }
  const bar = W > H ? Math.floor(H * 0.055) : 0;
  return (
    <AbsoluteFill style={{background: '#000'}}>
      <Defs />
      {under}
      <AbsoluteFill style={{opacity: clamp(opacity, 0, 1)}}>
        <SceneFrame sc={sc} si={si} t={t} frame={frame} W={W} H={H} />
      </AbsoluteFill>
      {flash > 0 ? <AbsoluteFill style={{background: 'rgb(255,236,200)', opacity: flash}} /> : null}
      {bar ? (
        <>
          <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: bar, background: '#000'}} />
          <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: bar, background: '#000'}} />
        </>
      ) : null}
      {audio ? <Audio src={staticFile(audio)} /> : null}
    </AbsoluteFill>
  );
};
