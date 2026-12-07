// Paleta y geometría de la chapa-medalla: forma por dificultad (lados),
// metal por tier (paleta estilo League of Legends) y cinta de tela común.
// Sin imágenes: todo SVG.
import type { AchievementTier } from '@/domain/achievements'

export type MedalShape = 'rect' | 'penta' | 'hexa' | 'octa' | 'circle'

// El dominio actual tiene un solo eje de dificultad (el tier), así que la
// forma viaja con el metal. El componente acepta `shape` por si más adelante
// el catálogo separa dificultad de nivel.
export const SHAPE_BY_TIER: Record<AchievementTier, MedalShape> = {
  iron: 'rect',
  bronze: 'penta',
  silver: 'hexa',
  gold: 'octa',
  platinum: 'circle',
}

export interface MetalPalette {
  d: string
  m: string
  l: string
  hi: string
  f1: string
  f2: string
}

export const MEDAL_METALS: Record<AchievementTier, MetalPalette> = {
  iron: { d: '#26262a', m: '#55565a', l: '#8b8b8e', hi: '#adadb0', f1: '#1c1c1e', f2: '#060607' },
  bronze: { d: '#5f2a0d', m: '#cc6a2c', l: '#f2a35e', hi: '#ffd3a2', f1: '#2c1e16', f2: '#0d0805' },
  silver: { d: '#5c6875', m: '#b3c0ce', l: '#f0f5fb', hi: '#ffffff', f1: '#26303a', f2: '#0a0f14' },
  gold: { d: '#7a5207', m: '#e2b52c', l: '#ffe37c', hi: '#fff9c8', f1: '#2b2717', f2: '#0c0a04' },
  platinum: { d: '#0d3f39', m: '#2f8f81', l: '#6fd6c5', hi: '#b4ece3', f1: '#122321', f2: '#030b0a' },
}

export const LOCKED_METAL: MetalPalette = {
  d: '#23262a',
  m: '#4c5158',
  l: '#5f646b',
  hi: '#6a6f76',
  f1: '#1a1e22',
  f2: '#07080a',
}

export const SHAPE_PATHS: Record<MedalShape, string> = {
  rect: 'M32 6 L36 2 H114 L118 6 V100 L112 114 H38 L32 100 Z',
  penta: 'M75 120 L21.7 81.3 L42.1 15.1 L107.9 15.1 L128.3 81.3 Z',
  hexa: 'M75 118 L26.5 90 L26.5 34 L75 6 L123.5 34 L123.5 90 Z',
  octa: 'M75 117 L36.1 101.4 L20.5 64 L36.1 26.6 L75 11 L113.9 26.6 L129.5 64 L113.9 101.4 Z',
  circle: 'M75 8 A54 54 0 1 0 75 116 A54 54 0 1 0 75 8 Z',
}

// Borde superior/inferior por forma, para anclar el tope y la cinta.
export const SHAPE_TOP: Record<MedalShape, number> = {
  rect: 4,
  penta: 15,
  hexa: 8,
  octa: 9,
  circle: 8,
}

export const SHAPE_BOTTOM: Record<MedalShape, number> = {
  rect: 114,
  penta: 120,
  hexa: 118,
  octa: 117,
  circle: 116,
}

export interface RibbonPalette {
  base: string
  light: string
  dark: string
  stripe: string
}

export const RIBBON_DEFAULT: RibbonPalette = {
  base: '#7a241c',
  light: '#c06050',
  dark: '#2a0b09',
  stripe: '#d9b384',
}

// Las variantes cosméticas (F95.1) re-tiñen la cinta, no el metal.
export const RIBBON_BY_VARIANT: Record<string, RibbonPalette> = {
  polished: { base: '#7a241c', light: '#c06050', dark: '#2a0b09', stripe: '#eef3f8' },
  radiant: { base: '#7a241c', light: '#c06050', dark: '#2a0b09', stripe: '#ffe9a8' },
  onyx: { base: '#2a2224', light: '#5a4a4c', dark: '#120d0e', stripe: '#8a8a90' },
}

export const LOCKED_RIBBON: RibbonPalette = {
  base: '#2e2f32',
  light: '#4a4c50',
  dark: '#141517',
  stripe: '#3a3c40',
}
