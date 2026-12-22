<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { SKY, getPhase } from '../lib/theme'
import type { SkyPalette } from '../lib/theme'
import type { ConcreteTimeOfDay } from '../types'

const props = defineProps<{
  /** Дробный номер дня роста (непрерывный, без скачков). */
  day: number
  timeOfDay: ConcreteTimeOfDay
}>()
const emit = defineEmits<{ darkSky: [value: boolean] }>()

const canvasEl = ref<HTMLCanvasElement | null>(null)

/** Порог яркости неба, при котором светлый текст контрастнее тёмного. */
const SKY_LUM_THRESHOLD = 0.3
let lastDarkSky: boolean | null = null

function skyLuminance(rgb: RGB): number {
  const f = (v: number): number => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2])
}

/* ------------------------------------------------------------------ */
/*  Примитивы                                                          */
/* ------------------------------------------------------------------ */

type RGB = [number, number, number]

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v))
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
/** Сглаженный переход 0..1 между границами. */
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '')
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ]
}
function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
}
function rgbToCss(c: RGB, a = 1): string {
  return `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`
}

/** Детерминированный PRNG (mulberry32) с фиксированным seed. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SEED = 0x5a4b23

/* ------------------------------------------------------------------ */
/*  Небо (RGB-палитры для быстрой интерполяции)                        */
/* ------------------------------------------------------------------ */

interface SkyRgb {
  top: RGB
  mid: RGB
  horizon: RGB
  ground: RGB
  groundDeep: RGB
  glow: RGB
  star: RGB
}

function parseSky(p: SkyPalette): SkyRgb {
  return {
    top: hexToRgb(p.top),
    mid: hexToRgb(p.mid),
    horizon: hexToRgb(p.horizon),
    ground: hexToRgb(p.ground),
    groundDeep: hexToRgb(p.groundDeep),
    glow: hexToRgb(p.glow),
    star: hexToRgb(p.star),
  }
}

const SKY_RGB = {} as Record<ConcreteTimeOfDay, SkyRgb>
;(['morning', 'day', 'sunset', 'night'] as ConcreteTimeOfDay[]).forEach((k) => {
  SKY_RGB[k] = parseSky(SKY[k])
})

function mixSky(a: SkyRgb, b: SkyRgb, t: number): SkyRgb {
  return {
    top: mixRgb(a.top, b.top, t),
    mid: mixRgb(a.mid, b.mid, t),
    horizon: mixRgb(a.horizon, b.horizon, t),
    ground: mixRgb(a.ground, b.ground, t),
    groundDeep: mixRgb(a.groundDeep, b.groundDeep, t),
    glow: mixRgb(a.glow, b.glow, t),
    star: mixRgb(a.star, b.star, t),
  }
}

/* ------------------------------------------------------------------ */
/*  Типы топологии дерева                                              */
/* ------------------------------------------------------------------ */

interface Leaf {
  dx: number
  dy: number
  size: number
  rot: number
  tone: number // 0 — глубокая тень, 1 — светлая верхушка
  vary: number
  accent: number // вес тёплого акцента 0..1
  alpha: number
  phase: number
  amp: number
  color: string
}

interface Cluster {
  offX: number
  offY: number
  radius: number
  birthDay: number
  grow: number
  z: number
  leaves: Leaf[]
  baseColor: string
}

interface Branch {
  depth: number
  sx: number
  sy: number
  angle: number // 0 = вверх, положительный — вправо
  len: number
  thick: number
  birthDay: number
  lenGrow: number
  thickGrow: number
  curve: number
  phase: number
  amp: number
  isTrunk: boolean
  children: Branch[]
  clusters: Cluster[]
}

interface Root {
  angle: number
  len: number
  thick: number
  curve: number
  birthDay: number
}

interface Flower {
  x: number
  y: number
  size: number
  rot: number
}

interface Fruit {
  x: number
  y: number
  size: number
  rot: number
}

interface Star {
  x: number // доля ширины
  y: number // доля высоты
  r: number
  phase: number
  speed: number
}

interface EarlyLeaf {
  dx: number
  dy: number
  size: number
  rot: number
  birthDay: number
  fadeStart: number
  fadeEnd: number
  serrated: boolean
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  rot: number
  rotSpeed: number
  phase: number
  amp: number
  freq: number
  alpha: number
  fade: number
  color: string
}

/* ------------------------------------------------------------------ */
/*  Палитры листвы и коры (мягкие пастельные тона)                     */
/* ------------------------------------------------------------------ */

const BARK_YOUNG: RGB = [156, 164, 116] // нежно-оливковый молодой стебель
const BARK_MATURE: RGB = [124, 110, 98] // тёплый серо-коричневый / тауп

interface LeafPalette {
  light: RGB
  mid: RGB
  deep: RGB
}

/** Ключевые палитры листвы по фазам (интерполируются между днями). */
const FOLIAGE_KEYS: [number, LeafPalette][] = [
  [8, { light: [188, 212, 152], mid: [168, 192, 136], deep: [140, 166, 118] }],
  [31, { light: [184, 206, 146], mid: [158, 184, 126], deep: [132, 158, 108] }],
  [91, { light: [196, 214, 156], mid: [168, 190, 136], deep: [140, 164, 116] }],
  [151, { light: [150, 184, 126], mid: [124, 158, 106], deep: [100, 132, 88] }],
  [241, { light: [204, 190, 122], mid: [184, 166, 104], deep: [156, 140, 90] }],
  [331, { light: [176, 192, 142], mid: [150, 168, 120], deep: [124, 142, 102] }],
]

const ACCENT: RGB = [224, 172, 96] // янтарно-медовый акцент золотой фазы

function leafPaletteAt(day: number): LeafPalette {
  const first = FOLIAGE_KEYS[0]
  const last = FOLIAGE_KEYS[FOLIAGE_KEYS.length - 1]
  if (day <= first[0]) return first[1]
  if (day >= last[0]) return last[1]
  for (let i = 0; i < FOLIAGE_KEYS.length - 1; i++) {
    const [d0, p0] = FOLIAGE_KEYS[i]
    const [d1, p1] = FOLIAGE_KEYS[i + 1]
    if (day >= d0 && day <= d1) {
      const t = (day - d0) / (d1 - d0)
      return {
        light: mixRgb(p0.light, p1.light, t),
        mid: mixRgb(p0.mid, p1.mid, t),
        deep: mixRgb(p0.deep, p1.deep, t),
      }
    }
  }
  return last[1]
}

/** Доля тёплых акцентных листьев (плавно по дню). */
function accentAmount(day: number): number {
  if (day < 241) return 0
  if (day < 280) return 0.55 * smoothstep(241, 280, day)
  if (day < 331) return lerp(0.55, 0.15, smoothstep(280, 331, day))
  return 0.15
}

/** Доля распустившихся цветов (фаза bloom). */
function bloomAmount(day: number): number {
  const up = smoothstep(91, 108, day)
  const dn = 1 - smoothstep(140, 151, day)
  return Math.min(up, dn)
}

/** Доля созревших плодов (фаза fruit). */
function fruitAmount(day: number): number {
  const up = smoothstep(151, 170, day)
  const dn = 1 - smoothstep(228, 241, day)
  return Math.min(up, dn)
}

/** Мягкое благородное свечение зрелого дерева. */
function matureGlow(day: number): number {
  return smoothstep(331, 350, day)
}

/* ------------------------------------------------------------------ */
/*  Генерация зрелой топологии (один раз, детерминированно)            */
/* ------------------------------------------------------------------ */

const MAX_DEPTH = 4
/** Полуразмах ветвления (рад) по глубине родителя. */
const SPREADS = [0.55, 0.5, 0.45, 0.42, 0.4]
/** Множитель длины по глубине ребёнка. */
const LEN_BASE = [1, 1.1, 0.62, 0.6, 0.55]
/** Амплитуда покачивания по глубине. */
const SWAY_AMP = [0.01, 0.025, 0.04, 0.06, 0.08]

function childCount(depth: number, rand: () => number): number {
  switch (depth) {
    case 0:
      return 3
    case 1:
      return rand() < 0.35 ? 3 : 2
    case 2:
      return rand() < 0.5 ? 2 : 1
    case 3:
      return rand() < 0.4 ? 2 : 1
    default:
      return 0
  }
}

function birthForDepth(depth: number, rand: () => number): [number, number, number] {
  // birthDay, lenGrow, thickGrow
  switch (depth) {
    case 1:
      return [16 + rand() * 12, 45 + rand() * 15, 90 + rand() * 30]
    case 2:
      return [36 + rand() * 14, 40 + rand() * 14, 80 + rand() * 25]
    case 3:
      return [56 + rand() * 16, 36 + rand() * 12, 75 + rand() * 20]
    default:
      return [72 + rand() * 16, 34 + rand() * 12, 70 + rand() * 20]
  }
}

const allClusters: Cluster[] = []

function makeCluster(
  b: Branch,
  offX: number,
  offY: number,
  rand: () => number,
): Cluster {
  const radius = 0.16 + rand() * 0.1
  const nLeaves = 7 + Math.floor(rand() * 5)
  const leaves: Leaf[] = []
  for (let i = 0; i < nLeaves; i++) {
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(rand()) * radius
    const dx = Math.cos(a) * r
    const dy = Math.sin(a) * r * 0.8
    const size = radius * (0.16 + rand() * 0.12)
    const rot = rand() * Math.PI * 2
    // верхние листья светлее (dy > 0 — вверх)
    const tone = clamp(0.5 + (dy / radius) * 0.45 + (rand() - 0.5) * 0.25, 0, 1)
    leaves.push({
      dx,
      dy,
      size,
      rot,
      tone,
      vary: rand(),
      accent: rand(),
      alpha: 0.32 + rand() * 0.3,
      phase: rand() * Math.PI * 2,
      amp: 0.003 + rand() * 0.006,
      color: '',
    })
  }
  const cluster: Cluster = {
    offX,
    offY,
    radius,
    birthDay: b.birthDay + 4 + rand() * 6,
    grow: 28 + rand() * 22,
    z: rand(),
    leaves,
    baseColor: '',
  }
  allClusters.push(cluster)
  return cluster
}

function growBranch(b: Branch, rand: () => number): void {
  if (b.depth >= MAX_DEPTH) return
  const n = childCount(b.depth, rand)
  if (n === 0) return
  const spread = SPREADS[b.depth] ?? 0.4
  const ex = b.sx + Math.sin(b.angle) * b.len
  const ey = b.sy + Math.cos(b.angle) * b.len
  for (let i = 0; i < n; i++) {
    const frac = n === 1 ? 0 : (i / (n - 1)) * 2 - 1
    const off = frac * spread + (rand() - 0.5) * spread * 0.3
    // лёгкое «притяжение к вертикали» — крона стремится вверх
    const angle = b.angle * 0.65 + off
    const depth = b.depth + 1
    const len = b.len * (LEN_BASE[depth] ?? 0.55) * (0.9 + rand() * 0.2)
    // правило Леонардо: сумма площадей сечений ≈ const
    const thick = b.thick * Math.sqrt(1 / n) * (0.88 + rand() * 0.22)
    const [birth, lenGrow, thickGrow] = birthForDepth(depth, rand)
    const child: Branch = {
      depth,
      sx: ex,
      sy: ey,
      angle,
      len,
      thick,
      birthDay: birth,
      lenGrow,
      thickGrow,
      curve: (rand() - 0.5) * 0.5,
      phase: rand() * Math.PI * 2,
      amp: (SWAY_AMP[depth] ?? 0.03) * (0.6 + rand() * 0.7),
      isTrunk: false,
      children: [],
      clusters: [],
    }
    b.children.push(child)
    growBranch(child, rand)
  }
}

function attachClusters(b: Branch, rand: () => number): void {
  // кластер на кончике каждой ветви порядка ≥2
  if (b.depth >= 2) b.clusters.push(makeCluster(b, 0, 0, rand))
  // боковые кластеры для объёма кроны
  if (b.depth === 1 || b.depth === 2) {
    const n = b.depth === 1 ? 2 : 1
    for (let i = 0; i < n; i++) {
      const side = rand() < 0.5 ? -1 : 1
      const perp = side * (0.1 + rand() * 0.16)
      const along = (rand() - 0.5) * 0.18
      const offX = Math.sin(b.angle) * along + Math.cos(b.angle) * perp
      const offY = Math.cos(b.angle) * along - Math.sin(b.angle) * perp
      b.clusters.push(makeCluster(b, offX, offY, rand))
    }
  }
  for (const c of b.children) attachClusters(c, rand)
}

function generateTree(rand: () => number): Branch {
  const trunk: Branch = {
    depth: 0,
    sx: 0,
    sy: 0,
    angle: (rand() - 0.5) * 0.08,
    len: 0.3,
    thick: 0.07,
    birthDay: 1,
    lenGrow: 120,
    thickGrow: 340,
    curve: 0.05,
    phase: rand() * Math.PI * 2,
    amp: SWAY_AMP[0],
    isTrunk: true,
    children: [],
    clusters: [],
  }
  growBranch(trunk, rand)
  attachClusters(trunk, rand)
  // ранние листочки саженца у вершины ствола (фаза seedling)
  for (let i = 0; i < 3; i++) {
    trunk.clusters.push(
      makeCluster(trunk, (rand() - 0.5) * 0.1, trunk.len * (0.62 + rand() * 0.28), rand),
    )
  }
  return trunk
}

function generateRoots(rand: () => number): Root[] {
  const roots: Root[] = []
  // левый, центральный (почти вертикально вниз) и правый поверхностный корень
  const sides = [-1, 0, 1]
  for (const side of sides) {
    const angle =
      side === 0
        ? (rand() < 0.5 ? 2.9 : -2.9)
        : side * (2.3 + rand() * 0.4)
    roots.push({
      angle,
      len: 0.1 + rand() * 0.08,
      thick: 0.03 + rand() * 0.012,
      curve: (rand() - 0.5) * 0.5,
      birthDay: 38 + rand() * 28,
    })
  }
  return roots
}

function generateFlowers(rand: () => number): Flower[] {
  const flowers: Flower[] = []
  const n = 26
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(rand())
    flowers.push({
      x: Math.cos(a) * 0.5 * r,
      y: 0.5 + Math.sin(a) * 0.34 * r,
      size: 0.03 + rand() * 0.022,
      rot: rand() * Math.PI * 2,
    })
  }
  return flowers
}

function generateFruits(rand: () => number): Fruit[] {
  const fruits: Fruit[] = []
  const n = 14
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2
    const r = Math.sqrt(rand())
    fruits.push({
      x: Math.cos(a) * 0.42 * r,
      y: 0.42 + Math.sin(a) * 0.3 * r,
      size: 0.026 + rand() * 0.02,
      rot: rand() * Math.PI * 2,
    })
  }
  return fruits
}

function generateStars(rand: () => number): Star[] {
  const stars: Star[] = []
  const n = 5 + Math.floor(rand() * 5)
  for (let i = 0; i < n; i++) {
    stars.push({
      x: 0.08 + rand() * 0.84,
      y: 0.05 + rand() * 0.4,
      r: 0.5 + rand() * 1.1,
      phase: rand() * Math.PI * 2,
      speed: 0.4 + rand() * 0.9,
    })
  }
  return stars
}

const earlyLeaves: EarlyLeaf[] = [
  { dx: -0.035, dy: 0.005, size: 0.035, rot: -2.4, birthDay: 2, fadeStart: 9, fadeEnd: 14, serrated: false },
  { dx: 0.035, dy: 0.005, size: 0.035, rot: 2.4, birthDay: 2, fadeStart: 9, fadeEnd: 14, serrated: false },
  { dx: -0.05, dy: 0.03, size: 0.045, rot: -2.6, birthDay: 6, fadeStart: 20, fadeEnd: 30, serrated: true },
  { dx: 0.05, dy: 0.03, size: 0.045, rot: 2.6, birthDay: 6, fadeStart: 20, fadeEnd: 30, serrated: true },
]

// Детерминированная генерация (фиксированный seed → стабильная форма)
const rand = mulberry32(SEED)
const tree = generateTree(rand)
const roots = generateRoots(rand)
const flowers = generateFlowers(rand)
const fruits = generateFruits(rand)
const stars = generateStars(rand)

/* ------------------------------------------------------------------ */
/*  Состояние отрисовки                                                */
/* ------------------------------------------------------------------ */

let ctx: CanvasRenderingContext2D | null = null
let rafId = 0
let ro: ResizeObserver | null = null
let dpr = 1
let cssW = 0
let cssH = 0

let lastTs = 0
let t = 0

// кроссфейд неба
let skyA: SkyRgb = SKY_RGB[props.timeOfDay]
let skyB: SkyRgb = skyA
let skyBlend = 1
const SKY_FADE = 1.8 // сек

let nightness = props.timeOfDay === 'night' ? 1 : 0

let lastBuildDay = -1

// частицы (лепестки / листья)
const particles: Particle[] = []
let petalTimer = 0
let leafTimer = 0

// рабочий буфер кластеров на кадр
const clusterDraw: { c: Cluster; x: number; y: number; g: number }[] = []

watch(
  () => props.timeOfDay,
  (td) => {
    skyA = mixSky(skyA, skyB, skyBlend)
    skyB = SKY_RGB[td]
    skyBlend = 0
  },
)

function rebuildFoliage(day: number): void {
  const pal = leafPaletteAt(day)
  const amt = accentAmount(day)
  for (const cl of allClusters) {
    cl.baseColor = rgbToCss(pal.mid)
    for (const leaf of cl.leaves) {
      let c = mixRgb(pal.deep, pal.light, leaf.tone)
      c = mixRgb(c, pal.mid, leaf.vary * 0.5)
      c = mixRgb(c, ACCENT, leaf.accent * amt)
      leaf.color = rgbToCss(c)
    }
  }
}

/* ------------------------------------------------------------------ */
/*  Рендер-хелперы                                                     */
/* ------------------------------------------------------------------ */

function drawSky(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  sky: SkyRgb,
): void {
  const g = c.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, rgbToCss(sky.top))
  g.addColorStop(0.55, rgbToCss(sky.mid))
  g.addColorStop(1, rgbToCss(sky.horizon))
  c.fillStyle = g
  c.fillRect(0, 0, W, H)
}

function drawGround(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  horizonY: number,
  sky: SkyRgb,
): void {
  const g = c.createLinearGradient(0, horizonY, 0, H)
  g.addColorStop(0, rgbToCss(sky.ground))
  g.addColorStop(1, rgbToCss(sky.groundDeep))
  c.fillStyle = g
  c.beginPath()
  c.moveTo(0, horizonY + H * 0.015)
  c.quadraticCurveTo(W * 0.25, horizonY - H * 0.012, W * 0.5, horizonY + H * 0.006)
  c.quadraticCurveTo(W * 0.78, horizonY + H * 0.02, W, horizonY + H * 0.01)
  c.lineTo(W, H)
  c.lineTo(0, H)
  c.closePath()
  c.fill()
}

/** Тень-подложка у корневой шейки. */
function drawRootMound(
  c: CanvasRenderingContext2D,
  cx: number,
  horizonY: number,
  rx: number,
  ry: number,
  color: string,
): void {
  const g = c.createRadialGradient(cx, horizonY, 0, cx, horizonY, rx)
  g.addColorStop(0, color)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  c.fillStyle = g
  c.save()
  c.translate(cx, horizonY)
  c.scale(1, ry / rx)
  c.beginPath()
  c.arc(0, 0, rx, 0, Math.PI * 2)
  c.fill()
  c.restore()
}

/** Плавно сужающаяся изогнутая лента ветви (два квадратичных Безье). */
function strokeBranch(
  c: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  t0: number,
  t1: number,
  curve: number,
  color: string,
): void {
  const dx = ex - sx
  const dy = ey - sy
  const L = Math.hypot(dx, dy)
  if (L < 0.5) return
  const nx = -dy / L
  const ny = dx / L
  const mx = (sx + ex) / 2
  const my = (sy + ey) / 2
  const ctrlX = mx + nx * curve * L
  const ctrlY = my + ny * curve * L
  const hm = (t0 + t1) / 4
  c.beginPath()
  c.moveTo(sx + nx * (t0 / 2), sy + ny * (t0 / 2))
  c.quadraticCurveTo(ctrlX + nx * hm, ctrlY + ny * hm, ex + nx * (t1 / 2), ey + ny * (t1 / 2))
  c.lineTo(ex - nx * (t1 / 2), ey - ny * (t1 / 2))
  c.quadraticCurveTo(ctrlX - nx * hm, ctrlY - ny * hm, sx - nx * (t0 / 2), sy - ny * (t0 / 2))
  c.closePath()
  c.fillStyle = color
  c.fill()
}

function drawMoon(
  c: CanvasRenderingContext2D,
  mx: number,
  my: number,
  r: number,
  color: string,
  alpha: number,
): void {
  c.save()
  c.globalAlpha = alpha
  // мягкое гало
  const glow = c.createRadialGradient(mx, my, r * 0.4, mx, my, r * 2.2)
  glow.addColorStop(0, color)
  glow.addColorStop(1, 'rgba(0,0,0,0)')
  c.fillStyle = glow
  c.beginPath()
  c.arc(mx, my, r * 2.2, 0, Math.PI * 2)
  c.fill()
  // серп (две окружности с противоположной намоткой — ненулевое правило)
  c.fillStyle = color
  c.beginPath()
  c.arc(mx, my, r, 0, Math.PI * 2, true)
  c.arc(mx + r * 0.45, my - r * 0.12, r * 0.85, 0, Math.PI * 2, false)
  c.fill()
  c.restore()
}

function drawSeedSprout(
  c: CanvasRenderingContext2D,
  cx: number,
  horizonY: number,
  unitX: number,
  unitY: number,
  day: number,
): void {
  const a = 1 - smoothstep(1.5, 5, day)
  if (a <= 0) return
  c.save()
  c.globalAlpha = a
  const seedY = horizonY - unitY * 0.02
  // семя (миндаль, наполовину в земле)
  c.save()
  c.fillStyle = '#8a6a4f'
  c.translate(cx, seedY)
  c.rotate(-0.3)
  c.beginPath()
  c.ellipse(0, 0, unitX * 0.05, unitX * 0.028, 0, 0, Math.PI * 2)
  c.fill()
  c.restore()
  // белый корешок вниз
  const rootLen = smoothstep(0, 4, day) * unitY * 0.1
  c.strokeStyle = 'rgba(245,240,232,0.9)'
  c.lineWidth = Math.max(1, unitX * 0.012)
  c.beginPath()
  c.moveTo(cx, seedY)
  c.quadraticCurveTo(cx - unitX * 0.01, seedY + rootLen * 0.5, cx + unitX * 0.02, seedY + rootLen)
  c.stroke()
  c.restore()
}

function drawEarlyLeaves(
  c: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  unitX: number,
  unitY: number,
  day: number,
  t: number,
): void {
  for (const el of earlyLeaves) {
    const growA = smoothstep(el.birthDay, el.birthDay + 2, day)
    const fadeA = 1 - smoothstep(el.fadeStart, el.fadeEnd, day)
    const a = growA * fadeA
    if (a <= 0.002) continue
    const sx = tipX + el.dx * unitX
    const sy = tipY - el.dy * unitY
    const s = el.size * unitX * (0.4 + 0.6 * growA)
    c.save()
    c.translate(sx, sy)
    c.rotate(el.rot + Math.sin(t * 1.2 + el.dx) * 0.05)
    c.globalAlpha = a
    c.fillStyle = el.serrated ? '#a9c77e' : '#b6cd90'
    if (el.serrated) {
      c.beginPath()
      c.moveTo(0, -s)
      c.quadraticCurveTo(s * 0.8, -s * 0.3, s * 0.5, s * 0.5)
      c.quadraticCurveTo(0, s * 0.7, -s * 0.5, s * 0.5)
      c.quadraticCurveTo(-s * 0.8, -s * 0.3, 0, -s)
      c.fill()
    } else {
      c.beginPath()
      c.ellipse(0, 0, s, s * 0.7, 0, 0, Math.PI * 2)
      c.fill()
    }
    c.restore()
  }
}

/* ------------------------------------------------------------------ */
/*  Главный кадр                                                       */
/* ------------------------------------------------------------------ */

function frame(now: number): void {
  rafId = requestAnimationFrame(frame)
  if (!ctx) return
  if (!lastTs) lastTs = now
  const dt = clamp((now - lastTs) / 1000, 0, 0.05)
  lastTs = now
  t += dt

  const day = props.day
  const W = cssW
  const H = cssH
  if (W <= 0 || H <= 0) return

  // кроссфейд неба
  if (skyBlend < 1) skyBlend = Math.min(1, skyBlend + dt / SKY_FADE)
  const sky = skyBlend >= 1 ? skyB : mixSky(skyA, skyB, skyBlend)
  // Уведомляем об actual (уже интерполированном) небе: цвет текста должен
  // переключаться в точке пересечения контраста, а не в начале кроссфейда.
  const darkSky = skyLuminance(sky.top) < SKY_LUM_THRESHOLD
  if (darkSky !== lastDarkSky) {
    lastDarkSky = darkSky
    emit('darkSky', darkSky)
  }
  const nightTarget = props.timeOfDay === 'night' ? 1 : 0
  nightness += (nightTarget - nightness) * Math.min(1, dt * 2)

  // пересборка цветов листвы только при смене дня
  const dInt = Math.floor(day)
  if (dInt !== lastBuildDay) {
    lastBuildDay = dInt
    rebuildFoliage(day)
  }

  const cx = W / 2
  const horizonY = H * 0.72
  const unitX = Math.min(W * 0.42, H * 0.34)
  const unitY = H * 0.57

  const c = ctx
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.clearRect(0, 0, W, H)

  // небо
  drawSky(c, W, H, sky)

  // звёзды (ночь)
  if (nightness > 0.01) {
    for (const s of stars) {
      const tw = 0.4 + 0.6 * Math.sin(t * s.speed + s.phase)
      c.globalAlpha = tw * nightness * 0.9
      c.fillStyle = rgbToCss(sky.star)
      c.beginPath()
      c.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2)
      c.fill()
    }
    c.globalAlpha = 1
  }

  // луна (ночь)
  if (nightness > 0.01) {
    const mr = Math.min(W, H) * 0.055
    drawMoon(c, W * 0.78, H * 0.18, mr, rgbToCss(sky.star), nightness * 0.85)
  }

  // земля
  drawGround(c, W, H, horizonY, sky)

  // свечение зрелого дерева
  const glowA = lerp(0.06, 0.5, matureGlow(day))
  if (glowA > 0.01) {
    const gy = horizonY - unitY * 0.5
    const gr = unitY * 0.62
    const g = c.createRadialGradient(cx, gy, 0, cx, gy, gr)
    g.addColorStop(0, rgbToCss(sky.glow, glowA))
    g.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = g
    c.beginPath()
    c.arc(cx, gy, gr, 0, Math.PI * 2)
    c.fill()
  }

  // корневая шейка + поверхностные корни
  drawRootMound(c, cx, horizonY, unitX * 0.16, unitX * 0.05, rgbToCss(BARK_MATURE, 0.4))
  for (const r of roots) {
    const g = smoothstep(r.birthDay, r.birthDay + 40, day)
    if (g <= 0) continue
    const ex = cx + Math.sin(r.angle) * r.len * g * unitX
    const ey = horizonY - Math.cos(r.angle) * r.len * g * unitY
    strokeBranch(c, cx, horizonY, ex, ey, r.thick * unitX, r.thick * unitX * 0.15, r.curve, rgbToCss(BARK_MATURE))
  }

  // дерево (ветви + сбор кластеров)
  clusterDraw.length = 0
  const tip = drawBranches(c, tree, cx, horizonY, unitX, unitY, day)

  // листва (задние кластеры раньше)
  clusterDraw.sort((a, b) => a.c.z - b.c.z)
  for (const cd of clusterDraw) {
    const cl = cd.c
    const g = cd.g
    const r = cl.radius * g
    const rx = r * unitX
    const ry = r * unitY * 0.85
    // мягкая акварельная подложка
    c.globalAlpha = 0.14 * g
    c.fillStyle = cl.baseColor
    c.beginPath()
    c.ellipse(cd.x, cd.y, rx * 1.05, ry, 0, 0, Math.PI * 2)
    c.fill()
    // листья
    for (const leaf of cl.leaves) {
      const lx = cd.x + leaf.dx * g * unitX
      const ly = cd.y - leaf.dy * g * unitY
      const ls = leaf.size * g * unitX
      if (ls < 0.3) continue
      const swx = Math.sin(t * 1.1 + leaf.phase) * leaf.amp * unitX
      const swy = Math.cos(t * 0.9 + leaf.phase * 1.3) * leaf.amp * unitY * 0.5
      c.globalAlpha = clamp(leaf.alpha * g, 0, 1)
      c.fillStyle = leaf.color
      c.save()
      c.translate(lx + swx, ly + swy)
      c.rotate(leaf.rot)
      c.beginPath()
      c.ellipse(0, 0, ls, ls * 0.62, 0, 0, Math.PI * 2)
      c.fill()
      c.restore()
    }
  }
  c.globalAlpha = 1

  // цветы (bloom)
  const bloom = bloomAmount(day)
  if (bloom > 0.01) {
    c.globalAlpha = bloom * 0.85
    for (const f of flowers) {
      const fx = cx + f.x * unitX
      const fy = horizonY - f.y * unitY
      const s = f.size * unitX
      for (let k = 0; k < 5; k++) {
        const a = f.rot + k * ((Math.PI * 2) / 5)
        const px = fx + Math.cos(a) * s * 0.8
        const py = fy + Math.sin(a) * s * 0.8
        c.fillStyle = k % 2 ? '#ffffff' : '#f6cdd9'
        c.beginPath()
        c.ellipse(px, py, s * 0.42, s * 0.3, a, 0, Math.PI * 2)
        c.fill()
      }
      c.fillStyle = '#e8c86a'
      c.beginPath()
      c.arc(fx, fy, s * 0.22, 0, Math.PI * 2)
      c.fill()
    }
    c.globalAlpha = 1
  }

  // плоды (fruit)
  const fruit = fruitAmount(day)
  if (fruit > 0.01) {
    c.globalAlpha = fruit * 0.9
    for (const fr of fruits) {
      const fx = cx + fr.x * unitX
      const fy = horizonY - fr.y * unitY
      const s = fr.size * unitX
      c.fillStyle = '#e58a76'
      c.beginPath()
      c.ellipse(fx, fy, s * 0.5, s * 0.45, fr.rot, 0, Math.PI * 2)
      c.fill()
      c.fillStyle = 'rgba(255,255,255,0.5)'
      c.beginPath()
      c.ellipse(fx - s * 0.15, fy - s * 0.15, s * 0.12, s * 0.1, fr.rot, 0, Math.PI * 2)
      c.fill()
    }
    c.globalAlpha = 1
  }

  // семя / росток (первые дни)
  drawSeedSprout(c, cx, horizonY, unitX, unitY, day)
  if (tip) drawEarlyLeaves(c, tip.x, tip.y, unitX, unitY, day, t)

  // ночная вуаль поверх дерева (мягкое притемнение к ночи)
  if (nightness > 0.01) {
    const vy = horizonY - unitY * 0.5
    const vr = unitY * 0.78
    const v = c.createRadialGradient(cx, vy, vr * 0.2, cx, vy, vr)
    const dim = mixRgb([255, 255, 255], [168, 168, 190], nightness * 0.85)
    v.addColorStop(0, rgbToCss(dim))
    v.addColorStop(1, 'rgba(255,255,255,1)')
    c.globalCompositeOperation = 'multiply'
    c.fillStyle = v
    c.beginPath()
    c.arc(cx, vy, vr, 0, Math.PI * 2)
    c.fill()
    c.globalCompositeOperation = 'source-over'
  }

  // частицы в воздухе
  updateParticles(dt, day, cx, horizonY, unitX, unitY)
  for (const p of particles) {
    c.globalAlpha = clamp(p.alpha, 0, 1)
    c.fillStyle = p.color
    c.save()
    c.translate(p.x, p.y)
    c.rotate(p.rot)
    c.beginPath()
    c.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2)
    c.fill()
    c.restore()
  }
  c.globalAlpha = 1
}

function drawBranches(
  c: CanvasRenderingContext2D,
  b: Branch,
  px: number,
  py: number,
  unitX: number,
  unitY: number,
  day: number,
): { x: number; y: number } | null {
  const gLen = b.birthDay <= day ? smoothstep(b.birthDay, b.birthDay + b.lenGrow, day) : 0
  if (gLen <= 0) return null
  const gThick = b.birthDay <= day ? smoothstep(b.birthDay, b.birthDay + b.thickGrow, day) : 0
  const len = b.len * gLen
  const thick = b.thick * gThick
  if (len * unitY < 0.4) return null

  const sway =
    Math.sin(t * 0.85 + b.phase) * b.amp + Math.sin(t * 0.31 + b.phase * 1.7) * b.amp * 0.5
  const ang = b.angle + sway
  const ex = px + Math.sin(ang) * len * unitX
  const ey = py - Math.cos(ang) * len * unitY

  const ageF = smoothstep(b.birthDay, b.birthDay + 200, day)
  const bark = mixRgb(BARK_YOUNG, BARK_MATURE, ageF)
  // молодой ствол более изогнут, зрелый — прямее
  const curv = b.curve * (b.isTrunk ? 0.4 + gLen * 0.6 : 1)
  strokeBranch(
    c,
    px,
    py,
    ex,
    ey,
    thick * unitX,
    Math.max(thick * unitX * 0.1, 0.4),
    curv,
    rgbToCss(bark),
  )

  // кластеры, привязанные к этой ветви
  for (const cl of b.clusters) {
    const g = cl.birthDay <= day ? smoothstep(cl.birthDay, cl.birthDay + cl.grow, day) : 0
    if (g > 0.002) {
      clusterDraw.push({
        c: cl,
        x: ex + cl.offX * g * unitX,
        y: ey - cl.offY * g * unitY,
        g,
      })
    }
  }

  if (b.isTrunk) {
    for (const child of b.children) drawBranches(c, child, ex, ey, unitX, unitY, day)
    return { x: ex, y: ey }
  }
  for (const child of b.children) drawBranches(c, child, ex, ey, unitX, unitY, day)
  return null
}

function updateParticles(
  dt: number,
  day: number,
  cx: number,
  horizonY: number,
  unitX: number,
  unitY: number,
): void {
  const phaseId = getPhase(Math.floor(day)).id

  // спавн лепестков в фазе цветения
  if (phaseId === 'bloom') {
    petalTimer += dt
    if (petalTimer > 1.4 && particles.length < 16) {
      petalTimer = 0
      particles.push({
        x: cx + (Math.random() * 2 - 1) * unitX * 0.7,
        y: horizonY - unitY * (0.35 + Math.random() * 0.4),
        vx: (Math.random() * 2 - 1) * 8,
        vy: 12 + Math.random() * 10,
        size: 2.5 + Math.random() * 3,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() * 2 - 1) * 1.2,
        phase: Math.random() * Math.PI * 2,
        amp: 16 + Math.random() * 22,
        freq: 0.6 + Math.random() * 0.6,
        alpha: 0.75,
        fade: 0.02,
        color: Math.random() < 0.5 ? '#f6cdd9' : '#fff1f0',
      })
    }
  } else {
    petalTimer = 0
  }

  // спавн кружащихся листьев в золотой фазе
  if (phaseId === 'gold') {
    leafTimer += dt
    if (leafTimer > 1.5 && particles.length < 16) {
      leafTimer = 0
      particles.push({
        x: cx + (Math.random() * 2 - 1) * unitX * 0.7,
        y: horizonY - unitY * (0.35 + Math.random() * 0.4),
        vx: (Math.random() * 2 - 1) * 10,
        vy: 16 + Math.random() * 12,
        size: 3.5 + Math.random() * 3.5,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() * 2 - 1) * 2,
        phase: Math.random() * Math.PI * 2,
        amp: 28 + Math.random() * 34,
        freq: 0.5 + Math.random() * 0.5,
        alpha: 0.8,
        fade: 0.018,
        color: Math.random() < 0.5 ? '#dcae62' : '#e7c078',
      })
    }
  } else {
    leafTimer = 0
  }

  // движение и удаление
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]
    p.y += p.vy * dt
    p.x += p.vx * dt + Math.sin(t * p.freq + p.phase) * p.amp * dt
    p.rot += p.rotSpeed * dt
    p.alpha -= p.fade * dt
    if (p.y > horizonY + unitY * 0.15 || p.alpha <= 0) particles.splice(i, 1)
  }
}

/* ------------------------------------------------------------------ */
/*  Размер / жизненный цикл                                            */
/* ------------------------------------------------------------------ */

function resize(): void {
  const el = canvasEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  cssW = rect.width
  cssH = rect.height
  dpr = Math.min(window.devicePixelRatio || 1, 2.5)
  el.width = Math.max(1, Math.round(cssW * dpr))
  el.height = Math.max(1, Math.round(cssH * dpr))
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
}

onMounted(() => {
  const el = canvasEl.value
  if (!el) return
  ctx = el.getContext('2d')
  resize()
  rebuildFoliage(props.day)
  lastBuildDay = Math.floor(props.day)

  ro = new ResizeObserver(() => resize())
  ro.observe(el)

  lastTs = 0
  rafId = requestAnimationFrame(frame)
})

onUnmounted(() => {
  cancelAnimationFrame(rafId)
  if (ro) ro.disconnect()
  ro = null
  ctx = null
})
</script>

<template>
  <canvas ref="canvasEl" class="tree-canvas" aria-hidden="true"></canvas>
</template>

<style scoped>
.tree-canvas {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
