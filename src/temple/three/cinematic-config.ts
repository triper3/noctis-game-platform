import type { TempleSpatialLevel } from '../spatial-levels.ts';

export type CinematicQuality = 'low' | 'medium' | 'high';
export type SkyKind = 'daylight' | 'moonlight' | 'nebula';
export type AtmosphereKind = 'dust' | 'fireflies' | 'embers' | 'stardust';
export interface CinematicTheme {
  sky: SkyKind;
  atmosphere: AtmosphereKind;
  zenith: string;
  horizon: string;
  nebula: string;
  illumination: string;
  brightness: number;
  moon: number;
  cloud: number;
  water: boolean;
  mist: number;
}

/** Authored against the original room illustrations, rather than one recolored room. */
export const CINEMATIC_THEMES: Readonly<Record<TempleSpatialLevel['theme'], Readonly<CinematicTheme>>> = Object.freeze({
  moss: Object.freeze({ sky: 'daylight', atmosphere: 'dust', zenith: '#5790c9', horizon: '#c2d0df', nebula: '#c1dfe0', illumination: '#fff1cf', brightness: 1.02, moon: 0.28, cloud: 0.7, water: false, mist: 0.09 }),
  mural: Object.freeze({ sky: 'daylight', atmosphere: 'dust', zenith: '#8197b3', horizon: '#ecd6b2', nebula: '#f4d9ac', illumination: '#ffe4b2', brightness: 0.78, moon: 0, cloud: 0.5, water: false, mist: 0.07 }),
  mirror: Object.freeze({ sky: 'moonlight', atmosphere: 'stardust', zenith: '#0c203b', horizon: '#346b86', nebula: '#74b7b4', illumination: '#bbecff', brightness: 0.9, moon: 1, cloud: 0.3, water: false, mist: 0.13 }),
  balance: Object.freeze({ sky: 'moonlight', atmosphere: 'dust', zenith: '#21172b', horizon: '#715d54', nebula: '#c89867', illumination: '#ffe1a9', brightness: 0.55, moon: 0.5, cloud: 0.4, water: false, mist: 0.08 }),
  water: Object.freeze({ sky: 'moonlight', atmosphere: 'stardust', zenith: '#142e51', horizon: '#678dac', nebula: '#5d9cd1', illumination: '#d2edff', brightness: 0.95, moon: 1, cloud: 0.24, water: true, mist: 0.25 }),
  library: Object.freeze({ sky: 'moonlight', atmosphere: 'fireflies', zenith: '#132b2a', horizon: '#528377', nebula: '#a3d995', illumination: '#dfffc0', brightness: 0.66, moon: 0.75, cloud: 0.28, water: false, mist: 0.11 }),
  observatory: Object.freeze({ sky: 'nebula', atmosphere: 'stardust', zenith: '#060d2d', horizon: '#264787', nebula: '#709be6', illumination: '#c0d5ff', brightness: 1.22, moon: 0.1, cloud: 0, water: false, mist: 0.1 }),
  ritual: Object.freeze({ sky: 'nebula', atmosphere: 'embers', zenith: '#140d29', horizon: '#51304e', nebula: '#aa648e', illumination: '#ffc79f', brightness: 0.69, moon: 0.08, cloud: 0, water: false, mist: 0.2 }),
  oracle: Object.freeze({ sky: 'daylight', atmosphere: 'stardust', zenith: '#9db3c8', horizon: '#ede8d8', nebula: '#d4d6ec', illumination: '#ffefd2', brightness: 1.12, moon: 0, cloud: 0.75, water: false, mist: 0.16 }),
  heart: Object.freeze({ sky: 'nebula', atmosphere: 'stardust', zenith: '#0b0c35', horizon: '#62438e', nebula: '#c6a1ff', illumination: '#fff0d7', brightness: 1.52, moon: 0, cloud: 0, water: true, mist: 0.22 }),
});

export interface CinematicSource {
  emitterId: string;
  lightId: string;
  type: 'world-aperture';
  position: readonly [number, number, number];
  radius: number;
  color: string;
  intensity: number;
  range: number;
  occlusion: 'architecture-oculus';
  fallback: 'global-world-fill';
}

export interface CinematicConfig {
  theme: Readonly<CinematicTheme>;
  roofSource: CinematicSource;
  sources: readonly CinematicSource[];
  waterChannels: readonly { x: number; z: number; width: number; depth: number; y: number }[];
  skyRadius: number;
  seed: number;
}

export function getCinematicConfig(spatial: TempleSpatialLevel): CinematicConfig {
  const theme = CINEMATIC_THEMES[spatial.theme];
  const roofSource: CinematicSource = Object.freeze({
    emitterId: `room-${spatial.levelId}-oculus`, lightId: `room-${spatial.levelId}-oculus-light`,
    type: 'world-aperture', position: Object.freeze([0, Math.max(12, spatial.size.height), -2]) as readonly [number, number, number],
    radius: 2.2, color: theme.illumination, intensity: theme.sky === 'daylight' ? 185 : theme.sky === 'moonlight' ? 112 : 138,
    range: 25, occlusion: 'architecture-oculus', fallback: 'global-world-fill',
  });
  const waterWidth = 3;
  const waterChannels = theme.water ? [-1, 1].map(side => Object.freeze({
    // Keep the inner bank outside walk bounds; extend the far bank so a
    // standing eye can see actual water over the thick stone window sill.
    x: side * (spatial.size.width / 2 + 0.05 + waterWidth / 2), z: 0, width: waterWidth,
    depth: spatial.size.depth + 3, y: 0.02,
  })) : [];
  return Object.freeze({ theme, roofSource, sources: Object.freeze([roofSource]), waterChannels: Object.freeze(waterChannels), skyRadius: 64, seed: spatial.levelId * 1861 });
}

export function getCinematicBudget(quality: CinematicQuality, reducedMotion = false) {
  const budget = quality === 'high' ? { particles: 280, shafts: 3, waterfalls: 4, mist: 2 }
    : quality === 'medium' ? { particles: 156, shafts: 2, waterfalls: 2, mist: 2 }
      : { particles: 64, shafts: 1, waterfalls: 0, mist: 0 };
  return Object.freeze({ ...budget, particles: reducedMotion ? Math.min(40, budget.particles) : budget.particles, animationRate: reducedMotion ? 0 : 1 });
}

export function cinematicDelta(delta: number): number {
  return Number.isFinite(delta) && delta > 0 ? Math.min(0.05, delta) : 0;
}
