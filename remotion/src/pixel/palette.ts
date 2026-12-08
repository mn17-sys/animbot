// Limited palettes (about 16 colours each). A storyboard picks one with "palette".
import {Col, col} from './px';

export type Pal = {
  name: string;
  ink: Col; // darkest: outlines, shadows
  shadow: Col; // cool shadow tint for shading
  sky: Col[]; // top -> horizon
  sun: Col; far: Col; far2: Col; // distant silhouettes
  mid: Col; mid2: Col; // mid layer (concrete, trunks)
  leaf: Col[]; // dark -> light greens
  ground: Col[]; // road: dark -> light
  stone: Col[]; // structures: dark -> light
  warm: Col[]; // fire ramp: white-hot -> red
  smoke: Col[]; // dark -> light
  cream: Col; gold: Col; cyan: Col; red: Col;
  x?: Record<string, Col>; // extra named colours some sets use
};

const P = (o: Record<string, any>, name: string): Pal => {
  const out: any = {name};
  for (const [k, v] of Object.entries(o)) {
    if (k === 'x') continue;
    out[k] = Array.isArray(v) ? v.map(col) : col(v);
  }
  if ((o as any).x) out.x = Object.fromEntries(Object.entries((o as any).x).map(([k, v]) => [k, col(v as string)]));
  return out as Pal;
};

export const PALETTES: Record<string, Pal> = {
  // overgrown dusk: plum shadows, moss greens, mustard sky
  moss: P({
    ink: '#1c1220', shadow: '#2f1e33',
    sky: ['#6b5a3a', '#8f7a3f', '#b49a48', '#d2b55a', '#e6cf7c'],
    sun: '#f4e6a8', far: '#9c8546', far2: '#7d6b3e',
    mid: '#4a3a44', mid2: '#5e4c50',
    leaf: ['#1f2a1c', '#2e4224', '#456a2c', '#6c8f34', '#9cb446'],
    ground: ['#2a1f2c', '#3c2f3c', '#54454c', '#6f6262'],
    stone: ['#3a3446', '#565266', '#7a7a8a', '#a8a8b0'],
    warm: ['#fff6d8', '#ffd86a', '#f39a38', '#c8502c', '#7a2a26'],
    smoke: ['#2c2230', '#4a3e48', '#6e6266', '#958a84'],
    cream: '#f2e8cc', gold: '#f2c24e', cyan: '#7fe0d8', red: '#d2463c',
  }, 'moss'),
  // apple: occult 1920s city at night (brick, neon, emerald light, teal haze)
  apple: P({
    ink: '#0d0b16', shadow: '#1d1930',
    sky: ['#10142a', '#171e38', '#1f2a46', '#283852', '#34485e'],
    sun: '#a8d0d0', far: '#121729', far2: '#26344a',
    mid: '#2e1e26', mid2: '#4a2a2c',
    leaf: ['#0c1c18', '#123a2a', '#1a5c38', '#38904a', '#86e070'],
    ground: ['#101019', '#191a28', '#242838', '#363c50'],
    stone: ['#26263a', '#40405a', '#666880', '#a6a6ba'],
    warm: ['#fff6d8', '#ffd86a', '#f39a38', '#c8502c', '#7a2a26'],
    smoke: ['#1a1824', '#33303e', '#4e4a58', '#6e6a76'],
    cream: '#f2e6c8', gold: '#ffc45a', cyan: '#6ee6f0', red: '#e8404c',
    x: {
      brick: '#4a2a2c', brickD: '#331c22', brickL: '#6a3a34', window: '#ffc864', windowD: '#1a2036',
      neonA: '#ff3e6c', neonB: '#5ef0ff', neonC: '#ffb03a', occult: '#7dff86', haze: '#5a8494',
      dusk: '#5a3e66', plaza: '#a4a2ba', plazaD: '#7e7c98', bark: '#221a26', barkL: '#3a2c38',
    },
  }, 'apple'),
  // ember: rust night with orange light
  ember: P({
    ink: '#160e12', shadow: '#2a1418',
    sky: ['#1f1420', '#36202a', '#5a2c2c', '#8a4030', '#c26a3a'],
    sun: '#ffd27a', far: '#4a2a2c', far2: '#3a2026',
    mid: '#3a2428', mid2: '#523034',
    leaf: ['#1a1a16', '#2a2c1e', '#40402a', '#5e5a34', '#8a7c40'],
    ground: ['#1e1418', '#2e2024', '#46323a', '#5e4a4c'],
    stone: ['#2e2630', '#4a3e48', '#6a5e62', '#948480'],
    warm: ['#fff6d8', '#ffd86a', '#f39a38', '#c8502c', '#7a2a26'],
    smoke: ['#20161a', '#3e3034', '#625256', '#8a7a78'],
    cream: '#f6e6c8', gold: '#ffc04a', cyan: '#8ae0e0', red: '#e04a38',
  }, 'ember'),
  // pocket: four greens, handheld-console mood (for flashbacks)
  pocket: P({
    ink: '#0f2a1a', shadow: '#2d4f2c',
    sky: ['#8bac0f', '#9bbc0f', '#9bbc0f', '#acc81e', '#bcd43a'],
    sun: '#e0f0a0', far: '#6e9a24', far2: '#5a8a20',
    mid: '#306230', mid2: '#3f7238',
    leaf: ['#0f380f', '#1f4a1a', '#306230', '#4f7a2a', '#8bac0f'],
    ground: ['#0f380f', '#1f4a1a', '#306230', '#4f7a2a'],
    stone: ['#0f380f', '#306230', '#5f8a2a', '#8bac0f'],
    warm: ['#e0f0a0', '#bcd43a', '#8bac0f', '#306230', '#0f380f'],
    smoke: ['#0f380f', '#306230', '#5f8a2a', '#8bac0f'],
    cream: '#e0f0a0', gold: '#e0f0a0', cyan: '#bcd43a', red: '#306230',
  }, 'pocket'),
};

export const palette = (name?: string) => PALETTES[name || 'moss'] || PALETTES.moss;
