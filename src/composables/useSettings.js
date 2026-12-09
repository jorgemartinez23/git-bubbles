import { computed, reactive } from 'vue'

const STORAGE_KEY = 'git-bubbles:settings:v1'

export const DEFAULT_SETTINGS = Object.freeze({
  source: 'local',
  repo: 'jorgemartinez23/jorgemartinez23',
  profileUser: 'jorgemartinez23',
  token: '',
  branchesMax: 12,
  commitsPerBranch: 14,
  profileMaxRepos: 40,
  reposPerStar: 20,
  includeForks: false,
  refreshMinutes: 10,
  fpsLimit: 60,
  renderScale: 2,
  adaptiveQuality: true,
  glow: 1,
  speed: 1,
  showHud: true,
  showLegend: true,
  showLabels: true,
  persistToken: true,
  customRepos: [],
})

export const SETTING_SOURCES = Object.freeze(['local', 'profile', 'github'])

const QUERY_TO_SETTING = {
  source: 'source',
  repo: 'repo',
  profile: 'profileUser',
  token: 'token',
  branches: 'branchesMax',
  commits: 'commitsPerBranch',
  maxRepos: 'profileMaxRepos',
  perStar: 'reposPerStar',
  forks: 'includeForks',
  refresh: 'refreshMinutes',
  fps: 'fpsLimit',
  scale: 'renderScale',
  adaptive: 'adaptiveQuality',
  glow: 'glow',
  speed: 'speed',
  hud: 'showHud',
  legend: 'showLegend',
  labels: 'showLabels',
  rememberToken: 'persistToken',
}

const LIVELY_TO_SETTING = {
  source: 'source',
  repo: 'repo',
  profileUser: 'profileUser',
  token: 'token',
  branches: 'branchesMax',
  commits: 'commitsPerBranch',
  maxRepos: 'profileMaxRepos',
  perStar: 'reposPerStar',
  includeForks: 'includeForks',
  refresh: 'refreshMinutes',
  speed: 'speed',
  glow: 'glow',
  fps: 'fpsLimit',
  renderScale: 'renderScale',
  adaptiveQuality: 'adaptiveQuality',
  showHud: 'showHud',
  showLegend: 'showLegend',
  showLabels: 'showLabels',
  persistToken: 'persistToken',
  customRepos: 'customRepos',
}

let livelyHandler = null
const livelyQueue = []

// Lively puede llamar al listener antes de que Vue monte la aplicación.
// Instalamos el receptor en cuanto se importa el módulo y guardamos los
// valores iniciales hasta que la composición esté lista.
if (typeof window !== 'undefined') {
  window.livelyPropertyListener = (name, value) => {
    if (livelyHandler) livelyHandler(name, value)
    else livelyQueue.push([name, value])
  }
}

export function normalizeRepo(value) {
  let repo = String(value ?? '')
    .trim()
    .replace(/^git@github\.com:/i, '')
    .replace(/^https?:\/\/(?:www\.)?github\.com\//i, '')
    .replace(/^(?:www\.)?github\.com\//i, '')
    .replace(/[?#].*$/, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '')
  const parts = repo.split('/').filter(Boolean)
  repo = parts.slice(0, 2).join('/')
  return repo
}

export function isValidRepo(value) {
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(String(value ?? ''))
}

export function normalizeUser(value) {
  return String(value ?? '')
    .trim()
    .replace(/^@+/, '')
    .replace(/^https?:\/\/(?:www\.)?github\.com\//i, '')
    .replace(/^(?:www\.)?github\.com\//i, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/g, '')
    .split('/')[0]
    .trim()
}

export function isValidUser(value) {
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(String(value ?? ''))
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.min(max, Math.max(min, number))
}

function clampInt(value, min, max, fallback) {
  return Math.round(clampNumber(value, min, max, fallback))
}

function cleanToken(value) {
  return String(value ?? '')
    .trim()
    .replace(/^Bearer\s+/i, '')
}

function toBoolean(value, fallback = false) {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  const text = String(value ?? '').trim().toLowerCase()
  if (['true', '1', 'yes', 'si', 'sí', 'on'].includes(text)) return true
  if (['false', '0', 'no', 'off', ''].includes(text)) return false
  return fallback
}

function sanitizeSource(value, fallback = 'local') {
  const source = String(value ?? '').trim().toLowerCase()
  if (SETTING_SOURCES.includes(source)) return source
  return SETTING_SOURCES.includes(fallback) ? fallback : 'local'
}

/**
 * Los proyectos añadidos a mano se guardan como una lista de `usuario/repo`.
 * Se normalizan, se descartan duplicados y se limita el total para que un
 * valor manipulado no pueda llenar el almacenamiento local.
 */
function sanitizeCustomRepos(value, fallback = []) {
  const source = Array.isArray(value) ? value : Array.isArray(fallback) ? fallback : []
  const seen = new Set()
  const repos = []

  for (const item of source) {
    const repo = normalizeRepo(item)
    if (!isValidRepo(repo)) continue
    const key = repo.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    repos.push(repo)
    if (repos.length >= 24) break
  }

  return repos
}

/**
 * Lively solo ofrece cuadros de texto de una línea, así que la lista de
 * proyectos añadidos llega como `usuario/repo, usuario/repo`. También
 * aceptamos saltos de línea, punto y coma y URLs completas.
 */
export function parseCustomRepoList(value) {
  if (Array.isArray(value)) return sanitizeCustomRepos(value)
  const text = String(value ?? '').trim()
  if (!text) return []
  return sanitizeCustomRepos(text.split(/[\s,;|]+/).filter(Boolean))
}

function sanitize(input, fallback = DEFAULT_SETTINGS) {
  const repo = normalizeRepo(input.repo)
  const profileUser = normalizeUser(input.profileUser)
  const token = cleanToken(input.token)
  const fps = clampNumber(input.fpsLimit, 30, 60, fallback.fpsLimit)
  return {
    source: sanitizeSource(input.source, fallback.source),
    repo: isValidRepo(repo) ? repo : fallback.repo,
    profileUser: isValidUser(profileUser) ? profileUser : fallback.profileUser,
    token,
    branchesMax: clampInt(input.branchesMax, 1, 12, fallback.branchesMax),
    commitsPerBranch: clampInt(input.commitsPerBranch, 1, 40, fallback.commitsPerBranch),
    profileMaxRepos: clampInt(input.profileMaxRepos, 1, 60, fallback.profileMaxRepos),
    reposPerStar: clampInt(input.reposPerStar, 5, 30, fallback.reposPerStar),
    includeForks: toBoolean(input.includeForks, fallback.includeForks),
    refreshMinutes: clampInt(input.refreshMinutes, 1, 120, fallback.refreshMinutes),
    fpsLimit: fps <= 45 ? 30 : 60,
    renderScale: Math.round(clampNumber(input.renderScale, 1, 3, fallback.renderScale) * 4) / 4,
    adaptiveQuality: toBoolean(input.adaptiveQuality, fallback.adaptiveQuality),
    glow: clampNumber(input.glow, 0.4, 2, fallback.glow),
    speed: clampNumber(input.speed, 0.25, 2, fallback.speed),
    showHud: toBoolean(input.showHud, fallback.showHud),
    showLegend: toBoolean(input.showLegend, fallback.showLegend),
    showLabels: toBoolean(input.showLabels, fallback.showLabels),
    persistToken: toBoolean(input.persistToken, fallback.persistToken),
    customRepos: sanitizeCustomRepos(input.customRepos, fallback.customRepos),
  }
}

function readStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeStored(settings) {
  try {
    // El token se queda en este equipo. No se envía a ningún sitio salvo a
    // la API de GitHub mediante la cabecera Authorization. Si el usuario
    // desactiva «Guardar el token», solo vive en memoria durante la sesión.
    const payload = settings.persistToken
      ? settings
      : { ...settings, token: '' }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // localStorage puede estar desactivado (modo privado o política del navegador).
  }
}

function parseQuery() {
  const patch = {}
  const locked = new Set()
  if (typeof window === 'undefined') return { patch, locked }

  const params = new URLSearchParams(window.location.search)
  for (const [queryName, settingName] of Object.entries(QUERY_TO_SETTING)) {
    if (!params.has(queryName)) continue
    const raw = params.get(queryName)?.trim() ?? ''
    if (!raw) continue

    if (
      settingName === 'repo' ||
      settingName === 'token' ||
      settingName === 'source' ||
      settingName === 'profileUser' ||
      settingName === 'includeForks' ||
      settingName === 'showHud' ||
      settingName === 'showLegend' ||
      settingName === 'showLabels' ||
      settingName === 'adaptiveQuality' ||
      settingName === 'persistToken'
    ) {
      patch[settingName] = raw
    } else {
      const number = Number(raw)
      if (Number.isFinite(number)) patch[settingName] = number
      else continue
    }
    locked.add(settingName)
  }
  return { patch, locked }
}

export function useSettings() {
  const stored = readStored()
  // Migración desde la versión de un solo repositorio: al estrenar la fuente
  // local mostramos todos los proyectos detectados, sin perder el token.
  const migrated =
    stored && !Object.prototype.hasOwnProperty.call(stored, 'source')
      ? { ...stored, source: 'local', branchesMax: 12 }
      : stored
  const local = sanitize({ ...DEFAULT_SETTINGS, ...migrated }, DEFAULT_SETTINGS)
  const { patch: queryPatch, locked } = parseQuery()
  const settings = reactive(sanitize({ ...local, ...queryPatch }, local))

  const hasQueryOverrides = computed(() => locked.size > 0)

  function apply(patch, { persist = true, respectLocks = false } = {}) {
    const nextPatch = { ...patch }
    if (respectLocks) {
      for (const key of locked) delete nextPatch[key]
    }
    const next = sanitize({ ...settings, ...nextPatch }, settings)
    Object.assign(settings, next)
    if (persist) writeStored(next)
  }

  function reset() {
    Object.assign(settings, { ...DEFAULT_SETTINGS })
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      // Sin almacenamiento disponible: los valores siguen en memoria.
    }
  }

  function handleLively(name, value) {
    const key = LIVELY_TO_SETTING[name]
    if (!key) return

    // Los desplegables de Lively envían el índice de la opción. También
    // aceptamos el texto para que funcione con LivelyProperties editados.
    if (key === 'source') {
      const raw = String(value ?? '').trim().toLowerCase()
      let source = 'local'
      if (value === 1 || raw === '1' || raw === 'profile' || raw.includes('perfil')) {
        source = 'profile'
      } else if (
        value === 2 ||
        raw === '2' ||
        raw === 'github' ||
        raw.includes('repositorio')
      ) {
        source = 'github'
      }
      apply({ source }, { persist: false, respectLocks: true })
      return
    }

    if (key === 'customRepos') {
      const list = parseCustomRepoList(value)
      // Lively envía el valor vacío del cuadro de texto al cargar. Ignorarlo
      // evita que borre la lista gestionada desde el panel de Ajustes.
      if (!list.length) return
      // Lively tiene prioridad sobre lo guardado, pero un valor vacío nunca
      // borra la lista del panel. Lo persistimos para que el panel y Lively
      // compartan la misma lista la próxima vez.
      apply({ customRepos: list }, { respectLocks: true })
      return
    }

    apply({ [key]: value }, { persist: false, respectLocks: true })
  }

  livelyHandler = handleLively
  while (livelyQueue.length) {
    const [name, value] = livelyQueue.shift()
    handleLively(name, value)
  }

  return {
    settings,
    apply,
    reset,
    hasQueryOverrides,
    defaults: DEFAULT_SETTINGS,
  }
}
