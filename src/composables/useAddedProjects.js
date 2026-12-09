import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { createAddedBranch, normalizeAddedCommit } from '../lib/addedProjects'
import { isValidRepo, normalizeRepo } from './useSettings'

const API_BASE = 'https://api.github.com'
const CACHE_VERSION = 1
const CACHE_PREFIX = 'git-bubbles:added-projects:v1'
const MAX_ADDED = 24

function normalizeAddedRepos(value) {
  const list = Array.isArray(value) ? value : []
  const seen = new Set()
  const repos = []

  for (const item of list) {
    const fullName = normalizeRepo(item)
    if (!isValidRepo(fullName)) continue
    const key = fullName.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    repos.push(fullName)
    if (repos.length >= MAX_ADDED) break
  }
  return repos
}

function encodeRef(ref) {
  return String(ref)
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/')
}

function cacheKey() {
  return CACHE_PREFIX
}

function readCache() {
  try {
    const raw = localStorage.getItem(cacheKey())
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || parsed.version !== CACHE_VERSION) return {}
    return parsed.repos && typeof parsed.repos === 'object' ? parsed.repos : {}
  } catch {
    return {}
  }
}

function writeCache(repos) {
  try {
    localStorage.setItem(
      cacheKey(),
      JSON.stringify({ version: CACHE_VERSION, savedAt: Date.now(), repos }),
    )
  } catch {
    // La caché es una mejora: si no cabe, seguimos sin ella.
  }
}

function requestError(response, body) {
  if (response.status === 404) {
    return 'No existe o el token no tiene acceso a este repositorio.'
  }
  if (response.status === 401) return 'El token de GitHub no es válido.'
  if (response.status === 403) {
    const apiMessage = String(body?.message || '')
    return /rate limit/i.test(apiMessage)
      ? 'GitHub agotó el límite de peticiones.'
      : 'GitHub rechazó la petición (permisos insuficientes).'
  }
  return `GitHub respondió con un error ${response.status}.`
}

export function useAddedProjects(settings) {
  const branches = shallowRef([])
  const loading = ref(false)
  const errors = ref([])

  let disposed = false
  let generation = 0
  let controller = null
  let timer = null
  let cache = readCache()

  const repos = computed(() => {
    if (settings.source !== 'local' && settings.source !== 'profile') return []
    return normalizeAddedRepos(settings.customRepos)
  })

  async function request(path, { etag = null, signal } = {}) {
    const headers = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    }
    if (settings.token) headers.Authorization = `Bearer ${settings.token}`
    if (etag) headers['If-None-Match'] = etag

    let response
    try {
      response = await fetch(`${API_BASE}${path}`, { headers, signal })
    } catch (cause) {
      if (cause?.name === 'AbortError') throw cause
      throw Object.assign(new Error('No se pudo conectar con GitHub.'), {
        kind: 'network',
      })
    }

    if (response.status === 304) {
      return { notModified: true, etag: etag || response.headers.get('etag') }
    }

    let body = null
    try {
      body = await response.json()
    } catch {
      body = null
    }

    if (!response.ok) {
      throw Object.assign(new Error(requestError(response, body)), {
        kind: response.status === 403 ? 'rate-or-forbidden' : 'api',
        status: response.status,
      })
    }

    return { notModified: false, data: body, etag: response.headers.get('etag') }
  }

  function cachedBranch(fullName) {
    const entry = cache[fullName.toLowerCase()]
    if (!entry?.info) return null
    return createAddedBranch(entry.info, entry.commits || [])
  }

  async function loadRepo(fullName, signal) {
    const key = fullName.toLowerCase()
    const entry = cache[key] || null
    let info = entry?.info || null
    let repoEtag = entry?.etag || null
    let commits = Array.isArray(entry?.commits) ? entry.commits : []
    let commitsEtag = entry?.commitsEtag || null

    try {
      let response = await request(`/repos/${encodeRef(fullName)}`, {
        etag: repoEtag,
        signal,
      })
      if (response.notModified && !info) {
        response = await request(`/repos/${encodeRef(fullName)}`, { signal })
      }
      if (!response.notModified && response.data) info = response.data
      repoEtag = response.etag
    } catch (cause) {
      if (cause?.name === 'AbortError') throw cause
      if (!info) {
        return {
          branch: null,
          error: { repo: fullName, message: cause.message },
        }
      }
      // Si hay una copia guardada, seguimos con ella aunque la red falle.
    }

    const branchName = String(info?.default_branch || 'main')
    const pushedAt = String(info?.pushed_at || '')
    const canReuse =
      Array.isArray(entry?.commits) &&
      entry.commits.length > 0 &&
      (!pushedAt || entry.pushedAt === pushedAt)

    if (!canReuse) {
      try {
        const path = `/repos/${encodeRef(
          fullName,
        )}/commits?sha=${encodeURIComponent(branchName)}&per_page=${
          settings.commitsPerBranch
        }`
        let response = await request(path, { etag: commitsEtag, signal })
        if (response.notModified && !commits.length) {
          response = await request(path, { signal })
        }
        if (!response.notModified) {
          const repoUrl = info?.html_url || `https://github.com/${fullName}`
          commits = Array.isArray(response.data)
            ? response.data
                .slice(0, settings.commitsPerBranch)
                .map((commit) => normalizeAddedCommit(commit, repoUrl))
            : []
        }
        commitsEtag = response.etag
      } catch (cause) {
        if (cause?.name === 'AbortError') throw cause
        // Sin commits pero con datos del repositorio, la burbuja sigue siendo útil.
        if (!commits.length) {
          return {
            branch: createAddedBranch(info, []),
            entry: {
              savedAt: Date.now(),
              pushedAt,
              info,
              etag: repoEtag,
              commitsEtag,
              commits: [],
            },
            key,
            error: { repo: fullName, message: cause.message },
          }
        }
      }
    }

    return {
      branch: createAddedBranch(info, commits),
      entry: {
        savedAt: Date.now(),
        pushedAt,
        info,
        etag: repoEtag,
        commitsEtag,
        commits,
      },
      key,
    }
  }

  async function run() {
    if (disposed) return

    const list = repos.value
    const current = ++generation
    controller?.abort()
    const nextController = new AbortController()
    controller = nextController

    if (!list.length) {
      branches.value = []
      errors.value = []
      loading.value = false
      if (Object.keys(cache).length) {
        cache = {}
        writeCache({})
      }
      schedule()
      return
    }

    // Mostrar de inmediato lo que ya está guardado en el equipo.
    const byKey = new Map()
    for (const fullName of list) {
      const branch = cachedBranch(fullName)
      if (branch) byKey.set(fullName.toLowerCase(), branch)
    }
    branches.value = list
      .map((fullName) => byKey.get(fullName.toLowerCase()))
      .filter(Boolean)

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      errors.value = []
      loading.value = false
      return
    }

    loading.value = true
    const nextErrors = []
    // Conserva las copias guardadas: si GitHub falla, la próxima carga sin
    // conexión debe seguir mostrando estos proyectos.
    const nextCache = {}
    for (const fullName of list) {
      const key = fullName.toLowerCase()
      if (cache[key]) nextCache[key] = cache[key]
    }

    try {
      const results = await Promise.allSettled(
        list.map((fullName) => loadRepo(fullName, nextController.signal)),
      )
      if (disposed || current !== generation) return

      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          if (result.reason?.name === 'AbortError') return
          nextErrors.push({
            repo: list[index],
            message: result.reason?.message || 'No se pudo cargar.',
          })
          return
        }
        const value = result.value
        if (!value) return
        if (value.branch) byKey.set(list[index].toLowerCase(), value.branch)
        if (value.entry) nextCache[value.key] = value.entry
        if (value.error) nextErrors.push(value.error)
      })

      cache = nextCache
      writeCache(nextCache)
      branches.value = list
        .map((fullName) => byKey.get(fullName.toLowerCase()))
        .filter(Boolean)
      errors.value = nextErrors
    } finally {
      if (current === generation && !disposed) {
        loading.value = false
        schedule()
      }
    }
  }

  function schedule() {
    if (disposed) return
    if (timer) clearTimeout(timer)
    const delay =
      Math.max(1, Number(settings.refreshMinutes) || 10) * 60_000
    timer = setTimeout(run, delay)
  }

  function onOnline() {
    run()
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', onOnline)
  }

  watch(repos, run, { immediate: true })
  watch(
    () => [settings.token, settings.commitsPerBranch, settings.refreshMinutes],
    run,
  )

  onScopeDispose(() => {
    disposed = true
    generation += 1
    if (timer) clearTimeout(timer)
    controller?.abort()
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', onOnline)
    }
  })

  return { branches, loading, errors, repos }
}
