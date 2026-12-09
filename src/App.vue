<template>
  <div class="app">
    <BubbleCanvas :simulation="simulation" :settings="settings" />

    <Hud
      v-if="settings.showHud"
      :repo="github.repoFullName.value"
      :meta="hudMeta"
      :message="hudMessage"
      :detail="hudDetail"
      :hint="hudHint"
      :tone="hudTone"
    />

    <Legend v-if="settings.showLegend" :branches="legend" :title="legendTitle" />

    <button
      class="gear"
      :class="{ 'is-visible': controlsVisible || settingsOpen }"
      type="button"
      aria-label="Abrir ajustes"
      title="Ajustes"
      @click="openSettings"
      @focus="revealControls"
      @blur="scheduleHide"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="3.1" />
        <path
          d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 8.9 19.3a1.7 1.7 0 0 0-1.88.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.7 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.7 8.9a1.7 1.7 0 0 0-.34-1.88l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.7h.09A1.7 1.7 0 0 0 10.1 3.14V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.88-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.88V9c0 .7.42 1.33 1.06 1.6H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1.4z"
        />
      </svg>
    </button>

    <SettingsPanel
      :open="settingsOpen"
      :settings="settings"
      :defaults="defaults"
      :has-query-overrides="hasQueryOverrides"
      :error-message="settingsError"
      :added-errors="addedErrors"
      @close="closeSettings"
      @save="saveSettings"
      @reset="resetSettings"
    />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import BubbleCanvas from './components/BubbleCanvas.vue'
import Hud from './components/Hud.vue'
import Legend from './components/Legend.vue'
import SettingsPanel from './components/SettingsPanel.vue'
import { useGitHub } from './composables/useGitHub'
import { useAddedProjects } from './composables/useAddedProjects'
import { useSettings } from './composables/useSettings'
import { useSimulation } from './composables/useSimulation'
import { mergeAddedBranches } from './lib/addedProjects'

const { settings, apply, reset, hasQueryOverrides, defaults } = useSettings()

const settingsOpen = ref(false)
const controlsVisible = ref(false)
const nowTick = ref(Date.now())
let hideTimer = null
let clockTimer = null

function clearHideTimer() {
  if (hideTimer) {
    clearTimeout(hideTimer)
    hideTimer = null
  }
}

function scheduleHide() {
  clearHideTimer()
  if (settingsOpen.value) return
  hideTimer = setTimeout(() => {
    controlsVisible.value = false
  }, 3000)
}

function revealControls() {
  if (settingsOpen.value) return
  controlsVisible.value = true
  clearHideTimer()
  hideTimer = setTimeout(() => {
    controlsVisible.value = false
  }, 3000)
}

function openSettings() {
  clearHideTimer()
  settingsOpen.value = true
  controlsVisible.value = true
}

function closeSettings() {
  settingsOpen.value = false
  revealControls()
}

function saveSettings(values) {
  apply(values)
  closeSettings()
}

function resetSettings() {
  reset()
  closeSettings()
}

const github = useGitHub(settings, { onRepoNotFound: openSettings })
const added = useAddedProjects(settings)
const simulation = useSimulation(settings)
const legend = simulation.legend

// La instantánea visible es la de GitHub/local más los proyectos añadidos a
// mano. La caché base no se toca: así quitar un proyecto es inmediato.
const snapshot = computed(() =>
  mergeAddedBranches(github.snapshot.value, added.branches.value),
)

watch(
  snapshot,
  (next) => {
    if (next) simulation.syncSnapshot(next)
  },
  { immediate: true, flush: 'sync' },
)

function relativeTime(timestamp, now) {
  if (!timestamp) return 'hace un momento'
  const difference = Math.max(0, now - timestamp)
  if (difference < 60_000) return 'hace un momento'
  if (difference < 3_600_000) {
    const minutes = Math.floor(difference / 60_000)
    return `hace ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}`
  }
  if (difference < 86_400_000) {
    const hours = Math.floor(difference / 3_600_000)
    return `hace ${hours} ${hours === 1 ? 'hora' : 'horas'}`
  }
  const days = Math.floor(difference / 86_400_000)
  return `hace ${days} ${days === 1 ? 'día' : 'días'}`
}

const isProfile = computed(() => snapshot.value?.kind === 'profile')
const isProjects = computed(
  () => snapshot.value?.kind === 'projects' || isProfile.value,
)
const localMode = computed(() => settings.source === 'local')
const profileMode = computed(() => settings.source === 'profile')
const legendTitle = computed(() => (isProjects.value ? 'Proyectos' : 'Ramas'))
const addedErrors = computed(() => added.errors.value)

const snapshotStats = computed(() => {
  const branches = snapshot.value?.branches ?? []
  const seen = new Set()
  for (const branch of branches) {
    for (const commit of branch.commits ?? []) {
      if (commit.sha) seen.add(commit.sha)
    }
  }
  return { count: branches.length, commits: seen.size }
})

const hudMeta = computed(() => {
  const count = snapshotStats.value.count
  const commits = snapshotStats.value.commits
  const unit = isProjects.value
    ? count === 1
      ? 'proyecto'
      : 'proyectos'
    : count === 1
      ? 'rama'
      : 'ramas'
  const commitLabel = commits === 1 ? 'commit reciente' : 'commits recientes'
  return `${count} ${unit}, ${commits} ${commitLabel}.`
})

const hudTone = computed(() => {
  if (github.error.value) {
    const code = github.error.value.code
    return code === 404 ||
      code === 'partial' ||
      code === 'profile-empty' ||
      code === 'profile-public'
      ? 'warning'
      : 'error'
  }
  if (github.status.value === 'loading') return 'loading'
  if (github.fromCache.value) return 'cache'
  return 'ready'
})

const hudMessage = computed(() => {
  if (github.error.value) return github.error.value.message
  if (github.status.value === 'loading') {
    if (localMode.value) return 'Leyendo tus proyectos locales…'
    if (profileMode.value) return 'Leyendo tu perfil de GitHub…'
    return 'Conectando con GitHub…'
  }
  if (github.fromCache.value) {
    return `Datos en caché de ${relativeTime(github.lastUpdated.value, nowTick.value)}.`
  }
  if (github.lastUpdated.value) {
    if (isProfile.value) {
      return `Perfil actualizado ${relativeTime(github.lastUpdated.value, nowTick.value)}.`
    }
    return isProjects.value
      ? `Lista local generada ${relativeTime(github.lastUpdated.value, nowTick.value)}.`
      : `Actualizado ${relativeTime(github.lastUpdated.value, nowTick.value)}.`
  }
  if (isProfile.value) return 'Perfil de GitHub cargado.'
  return isProjects.value ? 'Proyectos locales cargados.' : 'Conectado a GitHub.'
})

const hudDetail = computed(() => {
  if (github.error.value) return github.error.value.detail
  if (github.status.value === 'loading') {
    if (localMode.value) {
      return 'Se muestra un grafo vacío mientras se lee projects.json.'
    }
    if (profileMode.value) {
      return 'Se muestra un perfil vacío mientras llega la información de GitHub.'
    }
    return 'Se muestra una vista de ejemplo mientras llega la información.'
  }
  return ''
})

const hudHint = computed(() =>
  isProjects.value
    ? 'Clic en un proyecto para abrirlo en GitHub y VS Code.'
    : 'Clic en una burbuja para abrirla.',
)

const settingsError = computed(() => {
  if (!settingsOpen.value) return ''
  return github.error.value?.message ?? ''
})

function onPointerMove() {
  revealControls()
}

onMounted(() => {
  window.addEventListener('pointermove', onPointerMove, { passive: true })
  clockTimer = setInterval(() => {
    nowTick.value = Date.now()
  }, 30_000)
})

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPointerMove)
  clearHideTimer()
  clearInterval(clockTimer)
})
</script>

<style scoped>
.app {
  position: relative;
  width: 100%;
  height: 100%;
}

.gear {
  position: fixed;
  top: clamp(18px, 3vw, 42px);
  right: clamp(18px, 3vw, 42px);
  z-index: 30;
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  padding: 0;
  border: 1px solid rgba(160, 170, 255, 0.14);
  border-radius: 999px;
  background: rgba(10, 12, 30, 0.36);
  color: #8d96c2;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.22);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  cursor: pointer;
  opacity: 0;
  transform: translateY(-6px) rotate(-18deg);
  pointer-events: none;
  transition:
    opacity 220ms ease,
    transform 260ms cubic-bezier(0.2, 0.75, 0.3, 1),
    color 180ms ease,
    border-color 180ms ease,
    background 180ms ease,
    box-shadow 180ms ease;
}

.gear.is-visible {
  opacity: 0.82;
  transform: translateY(0) rotate(0);
  pointer-events: auto;
}

.gear:hover {
  opacity: 1;
  border-color: rgba(160, 170, 255, 0.3);
  background: rgba(16, 19, 45, 0.58);
  color: #e8ecff;
  box-shadow:
    0 12px 36px rgba(0, 0, 0, 0.3),
    0 0 22px rgba(90, 242, 208, 0.08);
}

.gear:focus-visible {
  opacity: 1;
  transform: translateY(0) rotate(0);
  pointer-events: auto;
  outline: 2px solid rgba(90, 242, 208, 0.75);
  outline-offset: 3px;
}

.gear svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.35;
}

@media (prefers-reduced-motion: reduce) {
  .gear {
    transition: opacity 150ms linear;
  }
}

/* En pantallas táctiles no hay hover: el acceso a Ajustes debe verse siempre. */
@media (hover: none) {
  .gear {
    opacity: 0.82;
    transform: translateY(0) rotate(0);
    pointer-events: auto;
  }
}
</style>
