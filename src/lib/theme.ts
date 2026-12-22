import type { ConcreteTimeOfDay } from '../types'

/** Пастельная палитра неба и земли для каждого времени суток. */
export interface SkyPalette {
  /** Верх неба. */
  top: string
  /** Середина неба. */
  mid: string
  /** Горизонт (самый светлый/тёплый тон у земли). */
  horizon: string
  /** Поверхность холма/земли. */
  ground: string
  /** Глубокий слой земли у корней. */
  groundDeep: string
  /** Мягкое свечение атмосферы (подсветка кроны). */
  glow: string
  /** Цвет звёзд (используется ночью). */
  star: string
}

export const SKY: Record<ConcreteTimeOfDay, SkyPalette> = {
  morning: {
    top: '#e9dcf4',
    mid: '#f5dce7',
    horizon: '#fce1d0',
    ground: '#dccbb8',
    groundDeep: '#c8b39b',
    glow: '#fff0e4',
    star: '#ffffff',
  },
  day: {
    top: '#b7d4ee',
    mid: '#cfe3f2',
    horizon: '#f3e7d4',
    ground: '#c4d4ae',
    groundDeep: '#a8bc92',
    glow: '#fbf6e8',
    star: '#ffffff',
  },
  sunset: {
    top: '#d8afcb',
    mid: '#f0c0ac',
    horizon: '#f7cfa6',
    ground: '#d9b79a',
    groundDeep: '#c29e80',
    glow: '#ffe4c4',
    star: '#ffffff',
  },
  night: {
    top: '#2e3258',
    mid: '#3b4068',
    horizon: '#565c88',
    ground: '#4a4a66',
    groundDeep: '#3b3b52',
    glow: '#8a93c9',
    star: '#f2f0ff',
  },
}

/** Биологическая фаза роста дерева. */
export interface GrowthPhase {
  id: string
  label: string
  /** Начальный день (включительно). */
  from: number
  /** Конечный день (не включительно; Infinity для последней). */
  to: number
}

export const PHASES: GrowthPhase[] = [
  { id: 'seed', label: 'Покой и пробуждение', from: 0, to: 1 },
  { id: 'sprout', label: 'Проросток', from: 1, to: 8 },
  { id: 'seedling', label: 'Ювенильный саженец', from: 8, to: 31 },
  { id: 'crown', label: 'Формирование кроны', from: 31, to: 91 },
  { id: 'bloom', label: 'Первое цветение', from: 91, to: 151 },
  { id: 'fruit', label: 'Плодоношение', from: 151, to: 241 },
  { id: 'gold', label: 'Золотая мудрость', from: 241, to: 331 },
  { id: 'mature', label: 'Зрелое дерево', from: 331, to: Infinity },
]

/** Возвращает фазу роста для заданного дня. */
export function getPhase(day: number): GrowthPhase {
  const d = Math.max(0, Math.floor(day))
  for (const p of PHASES) {
    if (d >= p.from && d < p.to) return p
  }
  return PHASES[PHASES.length - 1]
}

/** Определяет время суток по системному времени. */
export function getTimeOfDay(date: Date): ConcreteTimeOfDay {
  const h = date.getHours()
  if (h >= 5 && h < 9) return 'morning'
  if (h >= 9 && h < 17) return 'day'
  if (h >= 17 && h < 21) return 'sunset'
  return 'night'
}
