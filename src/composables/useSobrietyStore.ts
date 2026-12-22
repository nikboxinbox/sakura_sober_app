import { computed, reactive } from 'vue'
import type { ConcreteTimeOfDay, SobrietyState, TimeOfDaySetting } from '../types'
import { getPhase, getTimeOfDay } from '../lib/theme'
import type { GrowthPhase } from '../lib/theme'

const STORAGE_KEY = 'sakura.sobriety.v1'
const MS_PER_DAY = 86_400_000

function load(): SobrietyState {
  const fallback: SobrietyState = {
    startDate: new Date().toISOString(),
    bestStreakDays: 0,
    simulateDay: null,
    timeOverride: 'auto',
    now: Date.now(),
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<SobrietyState>
    return {
      startDate:
        typeof parsed.startDate === 'string' ? parsed.startDate : fallback.startDate,
      bestStreakDays:
        typeof parsed.bestStreakDays === 'number' ? parsed.bestStreakDays : 0,
      simulateDay:
        typeof parsed.simulateDay === 'number' ? parsed.simulateDay : null,
      timeOverride: (parsed.timeOverride as TimeOfDaySetting) ?? 'auto',
      now: Date.now(),
    }
  } catch {
    return fallback
  }
}

const state = reactive<SobrietyState>(load())

function persist(): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        startDate: state.startDate,
        bestStreakDays: state.bestStreakDays,
        simulateDay: state.simulateDay,
        timeOverride: state.timeOverride,
      }),
    )
  } catch {
    /* приватный режим или недоступно хранилище — молча игнорируем */
  }
}

export function useSobrietyStore() {
  const elapsedMs = computed(() =>
    Math.max(0, state.now - new Date(state.startDate).getTime()),
  )
  const totalDays = computed(() => elapsedMs.value / MS_PER_DAY)
  const realDays = computed(() => Math.floor(totalDays.value))
  const displayDays = computed(() =>
    state.simulateDay === null ? totalDays.value : state.simulateDay,
  )
  const phase = computed<GrowthPhase>(() => getPhase(Math.floor(displayDays.value)))
  const concreteTimeOfDay = computed<ConcreteTimeOfDay>(() =>
    state.timeOverride === 'auto'
      ? getTimeOfDay(new Date(state.now))
      : (state.timeOverride as ConcreteTimeOfDay),
  )

  function tick(): void {
    state.now = Date.now()
  }

  function setStartDate(iso: string): void {
    const t = new Date(iso).getTime()
    if (!iso || Number.isNaN(t)) return
    state.startDate = new Date(iso).toISOString()
    persist()
  }

  function reset(): void {
    if (realDays.value > state.bestStreakDays) {
      state.bestStreakDays = realDays.value
    }
    state.startDate = new Date().toISOString()
    state.simulateDay = null
    persist()
  }

  function setSimulateDay(day: number | null): void {
    state.simulateDay = day
  }

  function setTimeOverride(t: TimeOfDaySetting): void {
    state.timeOverride = t
    persist()
  }

  return {
    state,
    elapsedMs,
    totalDays,
    realDays,
    displayDays,
    phase,
    concreteTimeOfDay,
    tick,
    setStartDate,
    reset,
    setSimulateDay,
    setTimeOverride,
  }
}
