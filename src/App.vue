<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import TreeCanvas from './components/TreeCanvas.vue'
import SettingsModal from './components/SettingsModal.vue'
import { useSobrietyStore } from './composables/useSobrietyStore'
import { daysLabel, elapsedLabel } from './lib/format'
import { phrases } from './data/phrases'

const store = useSobrietyStore()

let timer: number | undefined
onMounted(() => {
  store.tick()
  timer = window.setInterval(() => store.tick(), 1000)
})
onUnmounted(() => window.clearInterval(timer))

const isMenuOpen = ref(false)

const daysText = computed(() => daysLabel(store.displayDays.value))
const isPreview = computed(() => store.state.simulateDay !== null)
const subText = computed(() =>
  isPreview.value ? 'Предпросмотр' : elapsedLabel(store.elapsedMs.value),
)
const phaseText = computed(() => store.phase.value.label)

// Цвет текста следует за реально отрисовываемым небом (кроссфейд в TreeCanvas),
// а не за целевым режимом: иначе светлый текст оказывается на светлом небе.
const isNight = ref(store.concreteTimeOfDay.value === 'night')

// Фраза дня: зависит от номера дня, мягкий тап листает дальше.
const phraseOffset = ref(0)
const phrase = computed(
  () => phrases[(Math.floor(store.realDays.value) + phraseOffset.value) % phrases.length],
)
function nextPhrase(): void {
  phraseOffset.value = (phraseOffset.value + 1) % phrases.length
}
</script>

<template>
  <main class="screen" :class="{ night: isNight }">
    <TreeCanvas
      class="canvas"
      :day="store.displayDays.value"
      :time-of-day="store.concreteTimeOfDay.value"
      @dark-sky="isNight = $event"
    />

    <header class="header">
      <h1 class="days">{{ daysText }}</h1>
      <p class="sub">{{ subText }}</p>
      <p class="phase">Фаза: {{ phaseText }}</p>
    </header>

    <button class="menu-btn" aria-label="Настройки" @click="isMenuOpen = true">
      <span></span><span></span><span></span>
    </button>

    <footer class="phrase" @click="nextPhrase">
      <p>{{ phrase }}</p>
    </footer>

    <SettingsModal :open="isMenuOpen" @close="isMenuOpen = false" />
  </main>
</template>

<style scoped>
.screen {
  position: relative;
  width: 100vw;
  height: 100dvh;
  overflow: hidden;
  color: var(--text-light);
}

.screen.night {
  color: var(--text-dark);
}

.canvas {
  position: absolute;
  inset: 0;
}

.header {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  padding: calc(env(safe-area-inset-top, 0px) + 28px) 24px 0;
  text-align: center;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.days {
  font-size: clamp(40px, 14vw, 58px);
  font-weight: 200;
  letter-spacing: 0.01em;
  line-height: 1.05;
}

.sub {
  font-size: 15px;
  font-weight: 300;
  opacity: 0.82;
  letter-spacing: 0.02em;
}

.phase {
  font-size: 14px;
  font-weight: 300;
  opacity: 0.66;
  letter-spacing: 0.04em;
}

.menu-btn {
  position: absolute;
  top: calc(env(safe-area-inset-top, 0px) + 16px);
  right: 16px;
  width: 44px;
  height: 44px;
  border: none;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.22);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  cursor: pointer;
  transition: background 0.3s ease;
}

.menu-btn span {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.7;
}

.menu-btn:active {
  background: rgba(255, 255, 255, 0.4);
}

.phrase {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 0 32px calc(env(safe-area-inset-bottom, 0px) + 46px);
  text-align: center;
  cursor: pointer;
}

.phrase p {
  font-size: 16px;
  font-weight: 300;
  line-height: 1.55;
  letter-spacing: 0.01em;
  opacity: 0.92;
  max-width: 360px;
  margin: 0 auto;
  transition: opacity 0.25s ease;
}

.phrase:active p {
  opacity: 0.6;
}
</style>
