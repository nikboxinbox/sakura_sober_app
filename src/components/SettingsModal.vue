<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useSobrietyStore } from '../composables/useSobrietyStore'
import { isoToLocalInput, localInputToIso, plural } from '../lib/format'
import type { TimeOfDaySetting } from '../types'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const store = useSobrietyStore()

const startValue = ref('')
watch(
  () => props.open,
  (open) => {
    if (open) startValue.value = isoToLocalInput(store.state.startDate)
  },
)

function onStartChange(e: Event): void {
  const value = (e.target as HTMLInputElement).value
  if (value) store.setStartDate(localInputToIso(value))
}

const timeOptions: { value: TimeOfDaySetting; label: string }[] = [
  { value: 'auto', label: 'Авто' },
  { value: 'morning', label: 'Утро' },
  { value: 'day', label: 'День' },
  { value: 'sunset', label: 'Закат' },
  { value: 'night', label: 'Ночь' },
]

const simulateValue = ref(0)
watch(
  () => props.open,
  (open) => {
    if (open) simulateValue.value = store.state.simulateDay ?? Math.floor(store.realDays.value)
  },
)

function onSimulate(e: Event): void {
  const v = Number((e.target as HTMLInputElement).value)
  simulateValue.value = v
  store.setSimulateDay(v)
}

function backToReal(): void {
  simulateValue.value = Math.floor(store.realDays.value)
  store.setSimulateDay(null)
}

const confirmingReset = ref(false)
function onReset(): void {
  if (!confirmingReset.value) {
    confirmingReset.value = true
    return
  }
  confirmingReset.value = false
  store.reset()
}

const bestLabel = computed(() =>
  plural(store.state.bestStreakDays, ['день', 'дня', 'дней']),
)
</script>

<template>
  <Transition name="modal">
    <div v-if="open" class="overlay" @click.self="emit('close')">
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Настройки">
        <header class="sheet-head">
          <h2>Настройки</h2>
          <button class="close" aria-label="Закрыть" @click="emit('close')">×</button>
        </header>

        <section class="block">
          <label class="label" for="start-date">Дата и время начала</label>
          <input
            id="start-date"
            v-model="startValue"
            type="datetime-local"
            class="input"
            @change="onStartChange"
          />
        </section>

        <section class="block">
          <p class="label">Лучшая серия</p>
          <p class="best">{{ store.state.bestStreakDays }} {{ bestLabel }}</p>
        </section>

        <section class="block">
          <p class="label">Предпросмотр роста</p>
          <input
            type="range"
            class="range"
            min="0"
            max="365"
            step="1"
            :value="simulateValue"
            @input="onSimulate"
          />
          <div class="sim-row">
            <span class="sim-value">День {{ simulateValue }}</span>
            <button
              v-if="store.state.simulateDay !== null"
              class="link-btn"
              @click="backToReal"
            >
              К реальному счётчику
            </button>
          </div>
        </section>

        <section class="block">
          <p class="label">Время суток</p>
          <div class="segmented">
            <button
              v-for="opt in timeOptions"
              :key="opt.value"
              class="seg"
              :class="{ active: store.state.timeOverride === opt.value }"
              @click="store.setTimeOverride(opt.value)"
            >
              {{ opt.label }}
            </button>
          </div>
        </section>

        <section class="block reset">
          <p class="reset-hint">
            Споткнуться — не значит перечеркнуть пройденный путь. Посадим новое семя сегодня.
          </p>
          <button class="reset-btn" @click="onReset">
            {{ confirmingReset ? 'Точно начать заново?' : 'Начать заново' }}
          </button>
        </section>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.overlay {
  position: fixed;
  inset: 0;
  z-index: 50;
  background: rgba(40, 38, 52, 0.34);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.sheet {
  width: 100%;
  max-width: 480px;
  max-height: 88dvh;
  overflow-y: auto;
  background: rgba(250, 247, 243, 0.92);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-radius: 28px 28px 0 0;
  padding: 22px 24px calc(env(safe-area-inset-bottom, 0px) + 26px);
  color: #4a4a58;
}

.sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 18px;
}

.sheet-head h2 {
  font-size: 20px;
  font-weight: 300;
  letter-spacing: 0.02em;
}

.close {
  width: 36px;
  height: 36px;
  border: none;
  border-radius: 50%;
  background: rgba(74, 74, 88, 0.08);
  color: #4a4a58;
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
}

.block {
  padding: 14px 0;
  border-bottom: 1px solid rgba(74, 74, 88, 0.08);
}

.block:last-child {
  border-bottom: none;
}

.label {
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  opacity: 0.55;
  margin-bottom: 10px;
}

.input {
  width: 100%;
  padding: 12px 14px;
  border: 1px solid rgba(74, 74, 88, 0.14);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.7);
  font: inherit;
  font-size: 16px;
  color: #4a4a58;
}

.best {
  font-size: 22px;
  font-weight: 300;
}

.range {
  width: 100%;
  accent-color: #b9a8cc;
}

.sim-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 10px;
}

.sim-value {
  font-size: 14px;
  opacity: 0.7;
}

.link-btn {
  border: none;
  background: none;
  color: #8a76a8;
  font: inherit;
  font-size: 14px;
  cursor: pointer;
  padding: 0;
}

.segmented {
  display: flex;
  gap: 6px;
}

.seg {
  flex: 1;
  padding: 9px 0;
  border: 1px solid rgba(74, 74, 88, 0.12);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.5);
  font: inherit;
  font-size: 13px;
  color: #6a6a7a;
  cursor: pointer;
  transition: all 0.2s ease;
}

.seg.active {
  background: #b9a8cc;
  border-color: #b9a8cc;
  color: #fff;
}

.reset {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.reset-hint {
  font-size: 14px;
  line-height: 1.55;
  opacity: 0.7;
}

.reset-btn {
  padding: 13px 16px;
  border: 1px solid rgba(196, 120, 120, 0.3);
  border-radius: 14px;
  background: rgba(196, 120, 120, 0.08);
  color: #b06a6a;
  font: inherit;
  font-size: 15px;
  cursor: pointer;
  transition: background 0.2s ease;
}

.reset-btn:active {
  background: rgba(196, 120, 120, 0.16);
}

.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.28s ease;
}

.modal-enter-active .sheet,
.modal-leave-active .sheet {
  transition: transform 0.28s ease;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

.modal-enter-from .sheet,
.modal-leave-to .sheet {
  transform: translateY(24px);
}
</style>
