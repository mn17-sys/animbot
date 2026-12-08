import {loadFont} from '@remotion/fonts';
import React from 'react';
import {Composition, staticFile} from 'remotion';
import demo from '../../stories/ziggs_deadlock.json';
import pixelDemo from '../../stories/ziggs_deadlock_pixel.json';
import {PixelStory, PixelProps, pixelSceneFrames} from './pixel/PixelStory';
import {Story, StoryProps, sceneFrames} from './Story';

loadFont({family: 'Kalam', url: staticFile('Kalam-Bold.ttf'), weight: '700'});
loadFont({family: 'Kalam', url: staticFile('Kalam-Regular.ttf'), weight: '400'});
loadFont({family: 'Pixelify Sans', url: staticFile('pixelify-sans-latin-400-normal.woff2'), weight: '400'});
loadFont({family: 'Pixelify Sans', url: staticFile('pixelify-sans-latin-700-normal.woff2'), weight: '700'});

const meta = (frames: (b: any, fps: number) => number[]) => ({props}: {props: any}) => {
  const fps = Number(props.board?.fps || 30);
  const landscape = props.board?.format === 'landscape';
  const [w, h] = props.hd === false ? [720, 1280] : [1080, 1920];
  const total = frames(props.board, fps).reduce((a: number, b: number) => a + b, 0);
  return {durationInFrames: Math.max(1, total), fps, width: landscape ? h : w, height: landscape ? w : h};
};

export const Root: React.FC = () => (
  <>
  <Composition
    id="Story"
    component={Story as any}
    durationInFrames={300}
    fps={30}
    width={1080}
    height={1920}
    defaultProps={{board: demo, audio: '', hd: true} as StoryProps}
    calculateMetadata={({props}) => {
      const p = props as StoryProps;
      const fps = Number(p.board?.fps || 30);
      const landscape = p.board?.format === 'landscape';
      const [w, h] = p.hd === false ? [720, 1280] : [1080, 1920];
      const total = sceneFrames(p.board, fps).reduce((a: number, b: number) => a + b, 0);
      return {durationInFrames: Math.max(1, total), fps, width: landscape ? h : w, height: landscape ? w : h};
    }}
  />

  <Composition
    id="PixelStory"
    component={PixelStory as any}
    durationInFrames={300}
    fps={30}
    width={1080}
    height={1920}
    defaultProps={{board: pixelDemo, audio: '', hd: true} as PixelProps}
    calculateMetadata={meta(pixelSceneFrames)}
  />
  </>
);
