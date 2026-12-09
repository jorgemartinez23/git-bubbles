import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import embeddedProjectsSnapshot from '../data/projects-snapshot.json'
import { createDemoSnapshot } from '../lib/demoData'
import { buildProfileSnapshot, createEmptyProfileSnapshot } from '../lib/profileData'
import { createEmptyProjectsSnapshot, projectsToSnapshot } from '../lib/projectsData'
import { normalizeRepo, normalizeUser } from './useSettings'

const API_BASE = 'https://api.github.com'
const CACHE_VERSION = 4
const CACHE_PREFIX = 'git-bubbles:cache:v4:'
const LOW_RATE_THRESHOLD = 5
const DEFAULT_REPO = 'jorgemartinez23/jorgemartinez23'
const DEFAULT_PROFILE = 'jorgemartinez23'
const PROFILE_PAGE_SIZE = 100

class GitHubError extends Error {
  constructor(message, { status = 0, kind = 'api', reset = null } = {}) {
    super(message)
    this.name = 'GitHubError'
    this.status = status
    this.kind = kind
    this.reset = reset
  }
}

function encodeRef(ref) {
  return String(ref)
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/')
}

function repoParts(settings) {
  const fullName = normalizeRepo(settings.repo) || DEFAULT_REPO
  const [owner, name] = fullName.split('/')
  return { fullName: `${owner}/${name}`, owner, name }
}

function normalizeCommit(commit, repoUrl) {
  const sha = String(commit?.sha ?? '')
  const message = String(commit?.commit?.message ?? '')
    .split('\n')[0]
    .trim()
  return {
    sha,
    shortSha: sha.slice(0, 7),
    message: message || '(sin mensaje)',
    author: commit?.commit?.author?.name || commit?.author?.login || 'Autor desconocido',
    date: commit?.commit?.author?.date || commit?.commit?.committer?.date || '',
    url: commit?.html_url || `${repoUrl}/commit/${sha}`,
  }
}

function makeSnapshot(settings, branches) {
  const { fullName, owner, name } = repoParts(settings)
  return {
    repo: {
      owner,
      name,
      fullName,
      url: `https://github.com/${fullName}`,
    },
    branches,
    fetchedAt: Date.now(),
  }
}

function cacheKey(settings) {
  const source = settings.source || 'local'
  const scope =
    source === 'profile'
      ? `profile:${(normalizeUser(settings.profileUser) || DEFAULT_PROFILE).toLowerCase()}:${settings.profileMaxRepos}:${settings.reposPerStar}:${settings.includeForks ? 'forks' : 'noforks'}`
      : `${source}:${String(settings.repo).toLowerCase()}`
  return `${CACHE_PREFIX}${scope}:${settings.branchesMax}:${settings.commitsPerBranch}:${settings.token ? 'auth' : 'anon'}`
}

function makePlaceholder(settings) {
  if (settings.source === 'local') return createEmptyProjectsSnapshot()
  if (settings.source === 'profile') {
    return createEmptyProfileSnapshot(
      normalizeUser(settings.profileUser) || DEFAULT_PROFILE,
    )
  }
  return createDemoSnapshot(settings.repo)
}

function readCache(settings) {
  try {
    const raw = localStorage.getItem(cacheKey(settings))
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || parsed.version !== CACHE_VERSION) return null
    if (!parsed.data || !Array.isArray(parsed.data.branches)) return null
    const expectedScope =
      settings.source === 'profile'
        ? normalizeUser(settings.profileUser) || DEFAULT_PROFILE
        : settings.repo
    if (
      String(parsed.data.repo?.fullName ?? '').toLowerCase() !==
      String(expectedScope).toLowerCase()
    ) {
      return null
    }
    return {
      savedAt: Number(parsed.savedAt) || 0,
      data: parsed.data,
      etags: parsed.etags && typeof parsed.etags === 'object' ? parsed.etags : {},
      rate: parsed.rate && typeof parsed.rate === 'object' ? parsed.rate : {},
      repoList: Array.isArray(parsed.repoList) ? parsed.repoList : [],
      commits: parsed.commits && typeof parsed.commits === 'object' ? parsed.commits : {},
    }
  } catch {
    return null
  }
}

function writeCache(settings, payload) {
  try {
    localStorage.setItem(
      cacheKey(settings),
      JSON.stringify({
        version: CACHE_VERSION,
        savedAt: Date.now(),
        ...payload,
      }),
    )
  } catch {
    // La caché es una mejora, no un requisito: si no cabe, seguimos en memoria.
  }
}

function formatResetTime(reset) {
  if (!reset) return ''
  try {
    return new Intl.DateTimeFormat('es', {
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(reset * 1000))
  } catch {
    return ''
  }
}

export function useGitHub(settings, { onRepoNotFound } = {}) {
  const snapshot = shallowRef(null)
  const status = ref('loading') // loading | ready | demo
  const error = ref(null)
  const fromCache = ref(false)
  const lastUpdated = ref(0)
  const demo = ref(false)
  const refreshing = ref(false)
  const rate = reactive({ remaining: null, reset: null })

  const repoFullName = computed(() => snapshot.value?.repo?.fullName || settings.repo)

  const branchCount = computed(() => snapshot.value?.branches?.length ?? 0)

  const commitCount = computed(() => {
    const seen = new Set()
    for (const branch of snapshot.value?.branches ?? []) {
      for (const commit of branch.commits ?? []) {
        if (commit.sha) seen.add(commit.sha)
      }
    }
    return seen.size
  })

  let cacheState = settings.source === 'local' ? null : readCache(settings)
  let timer = null
  let abortController = null
  let inFlight = false
  let pendingRefresh = false
  let requestGeneration = 0
  let lastAttempt = 0
  let reloadTimer = null
  let disposed = false

  const initialCached = cacheState
  if (initialCached) {
    snapshot.value = initialCached.data
    fromCache.value = true
    lastUpdated.value = initialCached.savedAt
    status.value = 'ready'
    restoreRate(initialCached.rate)
  } else {
    const demoData = makePlaceholder(settings)
    snapshot.value = demoData
    demo.value = true
    lastUpdated.value = demoData.fetchedAt
    status.value = 'loading'
  }

  function restoreRate(data) {
    const remaining = Number.isFinite(data?.remaining) ? data.remaining : null
    const reset = Number.isFinite(data?.reset) ? data.reset : null
    if (remaining === 0 && (!reset || reset * 1000 <= Date.now())) {
      rate.remaining = null
      rate.reset = null
      return
    }
    rate.remaining = remaining
    rate.reset = reset
  }

  function rateExhausted() {
    if (rate.remaining === 0 && rate.reset && rate.reset * 1000 <= Date.now()) {
      rate.remaining = null
      rate.reset = null
      return false
    }
    return rate.remaining === 0
  }

  function updateRate(headers) {
    const remainingRaw = headers.get('x-ratelimit-remaining')
    const resetRaw = headers.get('x-ratelimit-reset')
    if (remainingRaw === null && resetRaw === null) return

    const remaining = remainingRaw === null ? null : Number.parseInt(remainingRaw, 10)
    const reset = resetRaw === null ? null : Number.parseInt(resetRaw, 10)

    if (Number.isFinite(reset) && reset) {
      if (!rate.reset || reset > rate.reset) {
        rate.reset = reset
        rate.remaining = Number.isFinite(remaining) ? remaining : rate.remaining
      } else if (reset === rate.reset && Number.isFinite(remaining)) {
        rate.remaining =
          rate.remaining === null ? remaining : Math.min(rate.remaining, remaining)
      }
    } else if (Number.isFinite(remaining)) {
      rate.remaining =
        rate.remaining === null ? remaining : Math.min(rate.remaining, remaining)
    }
  }

  async function githubFetch(path, { etag = null, signal } = {}) {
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
      throw new GitHubError('No se pudo conectar con GitHub.', { kind: 'network' })
    }

    updateRate(response.headers)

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
      const apiMessage = String(body?.message ?? '')
      if (response.status === 404) {
        throw new GitHubError('Recurso no encontrado.', { status: 404, kind: 'notfound' })
      }
      if (response.status === 401) {
        throw new GitHubError('Token no autorizado.', { status: 401, kind: 'unauthorized' })
      }
      if (
        response.status === 429 ||
        (response.status === 403 &&
          (rate.remaining === 0 || /rate limit/i.test(apiMessage)))
      ) {
        throw new GitHubError('Límite de la API agotado.', {
          status: response.status,
          kind: 'rate',
          reset: rate.reset,
        })
      }
      if (response.status === 403) {
        throw new GitHubError('Petición rechazada.', {
          status: 403,
          kind: 'forbidden',
        })
      }
      throw new GitHubError(apiMessage || `Error ${response.status}.`, {
        status: response.status,
        kind: 'api',
      })
    }

    return { notModified: false, data: body, etag: response.headers.get('etag') }
  }

  function fallbackDetail() {
    if (demo.value) {
      return settings.source === 'profile'
        ? 'La vista del perfil queda vacía.'
        : 'Se muestra el modo demo.'
    }
    if (fromCache.value) return 'Se mantiene la última copia guardada en caché.'
    return 'Se mantiene la última información cargada.'
  }

  function describeError(cause) {
    const detail = fallbackDetail()
    const profileMode = settings.source === 'profile'
    const { fullName } = profileMode
      ? { fullName: normalizeUser(settings.profileUser) || DEFAULT_PROFILE }
      : repoParts(settings)

    if (cause.kind === 'network') {
      return {
        code: 'network',
        message: 'No se pudo conectar con GitHub.',
        detail: `${detail} Revisa la conexión y vuelve a intentarlo.`,
      }
    }
    if (cause.kind === 'notfound') {
      return {
        code: 404,
        message: profileMode
          ? `No existe el perfil github.com/${fullName}.`
          : `No existe github.com/${fullName}.`,
        detail: profileMode
          ? `${detail} Revisa el nombre de usuario en Ajustes.`
          : `${detail} Revisa el propietario y el nombre, o el token si el repositorio es privado.`,
      }
    }
    if (cause.kind === 'unauthorized') {
      return {
        code: 401,
        message: 'El token de GitHub no es válido o ha caducado.',
        detail: `${detail} Corrige el token en Ajustes.`,
      }
    }
    if (cause.kind === 'rate') {
      const resetLabel = formatResetTime(cause.reset || rate.reset)
      const when = resetLabel ? `La cuota se renueva a las ${resetLabel}.` : 'La cuota se renovará pronto.'
      return {
        code: cause.status || 403,
        message: 'GitHub agotó el límite de peticiones.',
        detail: `${detail} ${when} Añade un token en Ajustes para ampliar la cuota.`,
      }
    }
    if (cause.kind === 'forbidden') {
      return {
        code: 403,
        message: 'GitHub rechazó la consulta (403).',
        detail: profileMode
          ? `${detail} Comprueba que el token tenga el permiso repo para leer los repositorios privados.`
          : `${detail} Comprueba que el token tenga permiso de lectura sobre el repositorio.`,
      }
    }
    return {
      code: cause.status || 0,
      message: `GitHub respondió con un error${cause.status ? ` ${cause.status}` : ''}.`,
      detail: `${detail} Se reintentará automáticamente.`,
    }
  }

  function describeLocalError(cause) {
    if (cause?.kind === 'local-empty') {
      return {
        code: 'local',
        message: 'No hay proyectos en projects.json.',
        detail:
          'Añade repositorios a tu carpeta local y ejecuta npm run snapshot, o cambia la fuente a GitHub en Ajustes.',
      }
    }
    if (cause?.kind === 'local-missing') {
      return {
        code: 'local',
        message: 'No se encontró projects.json.',
        detail:
          'Ejecuta npm run snapshot para leer tus proyectos locales, o cambia la fuente a GitHub en Ajustes.',
      }
    }
    return {
      code: 'local',
      message: 'No se pudieron leer los proyectos locales.',
      detail:
        'Comprueba que public/projects.json existe y vuelve a generar la lista con npm run snapshot.',
    }
  }

  async function refreshLocal() {
    if (disposed) return
    if (inFlight) {
      pendingRefresh = true
      return
    }

    inFlight = true
    refreshing.value = true
    lastAttempt = Date.now()
    const generation = ++requestGeneration
    const controller = new AbortController()
    abortController = controller

    try {
      // La instantánea va dentro del bundle: así Lively puede abrir dist/index.html
      // con file:// sin que WebView2 bloquee la petición de projects.json por CORS.
      const payload = embeddedProjectsSnapshot

      if (!Array.isArray(payload?.projects) || !payload.projects.length) {
        throw new GitHubError('projects.json no contiene proyectos.', { kind: 'local-empty' })
      }

      if (generation !== requestGeneration || controller.signal.aborted) return

      const nextSnapshot = projectsToSnapshot(payload, settings)
      snapshot.value = nextSnapshot
      demo.value = false
      fromCache.value = false
      status.value = 'ready'
      lastUpdated.value = nextSnapshot.fetchedAt
      error.value = null
      schedule()
    } catch (cause) {
      if (cause?.name === 'AbortError') return
      if (generation !== requestGeneration) return

      error.value = describeLocalError(cause)
      if (demo.value) status.value = 'demo'
      else status.value = 'ready'
      schedule()
    } finally {
      if (generation === requestGeneration) {
        inFlight = false
        refreshing.value = false
      }
      if (abortController === controller) abortController = null

      if (pendingRefresh && !disposed && generation === requestGeneration) {
        pendingRefresh = false
        refresh()
      }
    }
  }

  async function refreshProfile() {
    if (disposed) return
    if (inFlight) {
      pendingRefresh = true
      return
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      error.value = describeError(new GitHubError('Sin conexión.', { kind: 'network' }))
      if (demo.value) status.value = 'demo'
      schedule(2 * 60_000)
      return
    }

    inFlight = true
    refreshing.value = true
    lastAttempt = Date.now()
    const generation = ++requestGeneration
    const controller = new AbortController()
    abortController = controller
    const user = normalizeUser(settings.profileUser) || DEFAULT_PROFILE
    const cached = readCache(settings)
    if (cached) cacheState = cached

    const etags = {
      profile: cached?.etags?.profile ?? null,
      repos: cached?.etags?.repos ?? null,
    }
    let profile = cached?.data?.profileInfo ?? null
    let repoList = cached?.repoList ?? []
    const commitCache = { ...(cached?.commits ?? {}) }
    const nextCommitCache = {}
    let partialFailures = 0
    let firstFailure = null
    let rateBlocked = false

    try {
      // 1. Ficha pública del usuario (nombre, avatar). Si falla no impide
      // mostrar los repositorios.
      try {
        let response = await githubFetch(`/users/${encodeURIComponent(user)}`, {
          etag: etags.profile,
          signal: controller.signal,
        })
        if (response.notModified && !profile) {
          response = await githubFetch(`/users/${encodeURIComponent(user)}`, {
            signal: controller.signal,
          })
        }
        if (!response.notModified) profile = response.data
        etags.profile = response.etag
      } catch (cause) {
        if (cause?.name === 'AbortError') throw cause
        if (cause.kind === 'notfound' || cause.kind === 'unauthorized') throw cause
        partialFailures += 1
        firstFailure = firstFailure || cause
      }

      // 2. Lista de repositorios. Con token se incluyen los privados del
      // usuario autenticado; sin token GitHub solo devuelve los públicos.
      let repoApiList = null
      try {
        const path = `/users/${encodeURIComponent(
          user,
        )}/repos?per_page=${PROFILE_PAGE_SIZE}&sort=pushed&direction=desc&type=owner`
        let response = await githubFetch(path, {
          etag: etags.repos,
          signal: controller.signal,
        })
        if (response.notModified && !repoList.length) {
          response = await githubFetch(path, { signal: controller.signal })
        }
        if (response.notModified) {
          repoApiList = repoList
        } else {
          repoApiList = Array.isArray(response.data) ? response.data : []
          repoList = repoApiList
        }
        etags.repos = response.etag
      } catch (cause) {
        if (cause?.name === 'AbortError') throw cause
        if (cause.kind === 'notfound' || cause.kind === 'unauthorized') throw cause
        if (!repoList.length) throw cause
        partialFailures += 1
        firstFailure = firstFailure || cause
        repoApiList = repoList
      }

      // 3. Filtros: sin forks (salvo que se pidan), sin archivados y sin el
      // repositorio especial usuario/usuario (README del perfil).
      const profileRepo = `${user}/${user}`.toLowerCase()
      const filtered = (Array.isArray(repoApiList) ? repoApiList : []).filter((repo) => {
        if (!repo || typeof repo !== 'object') return false
        const fullName = String(repo.full_name || '').toLowerCase()
        if (!fullName || fullName === profileRepo) return false
        if (repo.fork && !settings.includeForks) return false
        if (repo.archived) return false
        return true
      })
      filtered.sort(
        (a, b) => (Date.parse(b.pushed_at) || 0) - (Date.parse(a.pushed_at) || 0),
      )
      const selected = filtered.slice(0, Math.max(1, settings.profileMaxRepos))

      // 4. Commits de cada repositorio. Si pushed_at no cambió se reutiliza la
      // copia guardada y no se consume cuota.
      const commitsByRepo = {}
      async function loadRepoCommits(repo) {
        const fullName = String(repo.full_name || '')
        const repoUrl = String(
          repo.html_url || (fullName ? `https://github.com/${fullName}` : ''),
        )
        const entry = commitCache[fullName]
        if (
          entry &&
          Array.isArray(entry.list) &&
          repo.pushed_at &&
          entry.pushedAt === repo.pushed_at
        ) {
          nextCommitCache[fullName] = entry
          return entry.list.slice(0, settings.commitsPerBranch)
        }

        try {
          let response = await githubFetch(
            `/repos/${encodeRef(fullName)}/commits?sha=${encodeURIComponent(
              repo.default_branch || 'main',
            )}&per_page=${settings.commitsPerBranch}`,
            { etag: entry?.etag ?? null, signal: controller.signal },
          )
          if (response.notModified && !entry?.list?.length) {
            response = await githubFetch(
              `/repos/${encodeRef(fullName)}/commits?sha=${encodeURIComponent(
                repo.default_branch || 'main',
              )}&per_page=${settings.commitsPerBranch}`,
              { signal: controller.signal },
            )
          }
          if (response.notModified) {
            const list = entry?.list?.slice(0, settings.commitsPerBranch) ?? []
            nextCommitCache[fullName] = {
              pushedAt: repo.pushed_at || entry?.pushedAt || '',
              etag: response.etag || entry?.etag || null,
              list,
            }
            return list
          }

          const list = Array.isArray(response.data)
            ? response.data
                .slice(0, settings.commitsPerBranch)
                .map((commit) => normalizeCommit(commit, repoUrl))
            : []
          nextCommitCache[fullName] = {
            pushedAt: repo.pushed_at || '',
            etag: response.etag || null,
            list,
          }
          return list
        } catch (cause) {
          if (cause?.name === 'AbortError') throw cause
          partialFailures += 1
          firstFailure = firstFailure || cause
          const fallback = entry?.list?.slice(0, settings.commitsPerBranch) ?? []
          nextCommitCache[fullName] = {
            pushedAt: repo.pushed_at || entry?.pushedAt || '',
            etag: entry?.etag || null,
            list: fallback,
          }
          return fallback
        }
      }

      if (rateExhausted()) {
        rateBlocked = true
        for (const repo of selected) {
          const fullName = String(repo.full_name || '')
          commitsByRepo[fullName] =
            commitCache[fullName]?.list?.slice(0, settings.commitsPerBranch) ?? []
        }
      } else {
        const results = await Promise.allSettled(
          selected.map((repo) => loadRepoCommits(repo)),
        )
        results.forEach((result, index) => {
          const fullName = String(selected[index].full_name || '')
          commitsByRepo[fullName] =
            result.status === 'fulfilled' ? result.value : []
        })
      }

      if (generation !== requestGeneration || controller.signal.aborted) return

      const nextSnapshot = buildProfileSnapshot({
        user,
        profile,
        repos: selected,
        commitsByRepo,
        reposPerStar: settings.reposPerStar,
      })
      nextSnapshot.meta = {
        total: Array.isArray(repoApiList) ? repoApiList.length : 0,
        filtered: filtered.length,
        selected: selected.length,
        excluded: Math.max(
          0,
          (Array.isArray(repoApiList) ? repoApiList.length : 0) - filtered.length,
        ),
        stars: nextSnapshot.groups.length,
        privateCount: selected.filter((repo) => repo.private).length,
        publicCount: selected.filter((repo) => !repo.private).length,
        hasToken: Boolean(settings.token),
        rateBlocked,
      }

      snapshot.value = nextSnapshot
      demo.value = false
      fromCache.value = false
      status.value = 'ready'
      lastUpdated.value = nextSnapshot.fetchedAt
      cacheState = {
        etags,
        data: nextSnapshot,
        savedAt: lastUpdated.value,
        repoList,
        commits: nextCommitCache,
      }
      writeCache(settings, {
        data: nextSnapshot,
        etags,
        repoList,
        commits: nextCommitCache,
        rate: { remaining: rate.remaining, reset: rate.reset },
      })

      if (rateBlocked || firstFailure?.kind === 'rate') {
        error.value = describeError(
          new GitHubError('Límite de la API agotado.', {
            kind: 'rate',
            status: firstFailure?.status || 403,
            reset: rate.reset || firstFailure?.reset,
          }),
        )
      } else if (!selected.length) {
        error.value = {
          code: 'profile-empty',
          message: settings.token
            ? 'No hay repositorios para mostrar.'
            : 'No hay repositorios públicos para mostrar.',
          detail: settings.token
            ? 'Revisa los filtros de Ajustes: se excluyen forks, archivados y el repositorio de perfil usuario/usuario.'
            : 'Añadí un token con permiso repo para incluir tus repositorios privados.',
        }
      } else if (partialFailures > 0) {
        error.value = {
          code: 'partial',
          message: `No se pudo actualizar ${partialFailures} ${
            partialFailures === 1 ? 'repositorio' : 'repositorios'
          }.`,
          detail: 'Se mantiene la última información conocida de esos repositorios.',
        }
      } else {
        error.value = null
      }

      schedule()
    } catch (cause) {
      if (cause?.name === 'AbortError') return
      if (generation !== requestGeneration) return

      const failure = describeError(cause)
      error.value = failure
      if (demo.value) status.value = 'demo'
      else status.value = 'ready'
      if (failure.code === 404) onRepoNotFound?.()
      schedule()
    } finally {
      if (generation === requestGeneration) {
        inFlight = false
        refreshing.value = false
      }
      if (abortController === controller) abortController = null

      if (pendingRefresh && !disposed && generation === requestGeneration) {
        pendingRefresh = false
        refresh()
      }
    }
  }

  function useCachedSnapshot(cached) {
    if (!cached) return false
    cacheState = cached
    snapshot.value = cached.data
    fromCache.value = true
    demo.value = false
    lastUpdated.value = cached.savedAt
    status.value = 'ready'
    restoreRate(cached.rate)
    return true
  }

  function showDemo() {
    const demoData = makePlaceholder(settings)
    snapshot.value = demoData
    demo.value = true
    fromCache.value = false
    lastUpdated.value = demoData.fetchedAt
    status.value = 'demo'
  }

  function schedule(delay = applyRateDelay()) {
    if (disposed) return
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      refresh()
    }, Math.max(10_000, delay))
  }

  function applyRateDelay() {
    const base = Math.max(1, settings.refreshMinutes) * 60_000
    if (settings.source === 'local') return base
    if (
      rate.remaining !== null &&
      rate.remaining <= LOW_RATE_THRESHOLD &&
      rate.reset &&
      rate.reset * 1000 > Date.now()
    ) {
      return Math.max(base, rate.reset * 1000 - Date.now() + 45_000)
    }
    return base
  }

  async function refresh() {
    if (disposed) return
    if (settings.source === 'local') {
      await refreshLocal()
      return
    }
    if (settings.source === 'profile') {
      await refreshProfile()
      return
    }
    if (inFlight) {
      pendingRefresh = true
      return
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const failure = describeError(
        new GitHubError('Sin conexión.', { kind: 'network' }),
      )
      error.value = failure
      if (demo.value) status.value = 'demo'
      schedule(2 * 60_000)
      return
    }

    inFlight = true
    refreshing.value = true
    lastAttempt = Date.now()
    const generation = ++requestGeneration
    const controller = new AbortController()
    abortController = controller
    const { owner, name, fullName } = repoParts(settings)
    const repoUrl = `https://github.com/${fullName}`
    const cached = readCache(settings)
    if (cached) cacheState = cached

    let branchFailures = 0
    let firstCommitFailure = null
    let rateBlocked = false
    const etags = {
      branches: cached?.etags?.branches ?? null,
      commits: { ...(cached?.etags?.commits ?? {}) },
    }

    try {
      let branchesResponse = await githubFetch(
        `/repos/${owner}/${name}/branches?per_page=${settings.branchesMax}`,
        { etag: etags.branches, signal: controller.signal },
      )

      let branchApiList = branchesResponse.notModified ? null : branchesResponse.data
      if (branchesResponse.notModified) {
        etags.branches = branchesResponse.etag
        if (!cached?.data?.branches?.length) {
          branchesResponse = await githubFetch(
            `/repos/${owner}/${name}/branches?per_page=${settings.branchesMax}`,
            { signal: controller.signal },
          )
          branchApiList = branchesResponse.data
        }
      } else {
        etags.branches = branchesResponse.etag
      }

      const branchDefinitions = branchApiList
        ? branchApiList
            .slice(0, settings.branchesMax)
            .map((branch) => ({
              name: branch.name,
              url: `${repoUrl}/tree/${encodeRef(branch.name)}`,
              commits: [],
            }))
        : (cached?.data?.branches ?? []).map((branch) => ({
            name: branch.name,
            url: branch.url || `${repoUrl}/tree/${encodeRef(branch.name)}`,
            commits: [],
          }))

      const currentByName = new Map(
        (snapshot.value?.branches ?? []).map((branch) => [branch.name, branch]),
      )
      const cachedByName = new Map(
        (cached?.data?.branches ?? []).map((branch) => [branch.name, branch]),
      )

      async function loadCommits(branch) {
        const cachedBranch = cachedByName.get(branch.name)
        const currentBranch = currentByName.get(branch.name)
        const fallback = cachedBranch || currentBranch
        const branchEtag = etags.commits[branch.name]

        try {
          let response = await githubFetch(
            `/repos/${owner}/${name}/commits?sha=${encodeURIComponent(
              branch.name,
            )}&per_page=${settings.commitsPerBranch}`,
            { etag: branchEtag, signal: controller.signal },
          )

          if (response.notModified) {
            etags.commits[branch.name] = response.etag
            if (!cachedBranch?.commits?.length) {
              response = await githubFetch(
                `/repos/${owner}/${name}/commits?sha=${encodeURIComponent(
                  branch.name,
                )}&per_page=${settings.commitsPerBranch}`,
                { signal: controller.signal },
              )
            }
          }

          if (response.notModified) {
            return fallback?.commits?.slice(0, settings.commitsPerBranch) ?? []
          }

          etags.commits[branch.name] = response.etag
          const commits = Array.isArray(response.data)
            ? response.data
                .slice(0, settings.commitsPerBranch)
                .map((commit) => normalizeCommit(commit, repoUrl))
            : []
          return commits
        } catch (cause) {
          if (cause?.name === 'AbortError') throw cause
          branchFailures += 1
          if (!firstCommitFailure) firstCommitFailure = cause
          return fallback?.commits?.slice(0, settings.commitsPerBranch) ?? []
        }
      }

      if (rateExhausted()) {
        rateBlocked = true
        for (const branch of branchDefinitions) {
          const fallback =
            cachedByName.get(branch.name) || currentByName.get(branch.name)
          branch.commits = fallback?.commits?.slice(0, settings.commitsPerBranch) ?? []
        }
      } else {
        const results = await Promise.allSettled(
          branchDefinitions.map((branch) => loadCommits(branch)),
        )
        results.forEach((result, index) => {
          if (result.status === 'fulfilled') {
            branchDefinitions[index].commits = result.value
          }
        })
      }

      if (generation !== requestGeneration || controller.signal.aborted) return

      const nextSnapshot = makeSnapshot(settings, branchDefinitions)
      snapshot.value = nextSnapshot
      demo.value = false
      fromCache.value = false
      status.value = 'ready'
      lastUpdated.value = Date.now()
      cacheState = { etags, data: nextSnapshot, savedAt: lastUpdated.value }
      writeCache(settings, {
        data: nextSnapshot,
        etags,
        rate: { remaining: rate.remaining, reset: rate.reset },
      })

      if (rateBlocked || firstCommitFailure?.kind === 'rate') {
        error.value = describeError(
          new GitHubError('Límite de la API agotado.', {
            kind: 'rate',
            status: firstCommitFailure?.status || 403,
            reset: rate.reset || firstCommitFailure?.reset,
          }),
        )
      } else if (branchFailures > 0) {
        error.value = {
          code: firstCommitFailure?.status || 0,
          message: `No se pudo actualizar la actividad de ${branchFailures} ${
            branchFailures === 1 ? 'rama' : 'ramas'
          }.`,
          detail: 'Se mantiene la última actividad conocida de esas ramas.',
        }
      } else {
        error.value = null
      }

      schedule()
    } catch (cause) {
      if (cause?.name === 'AbortError') return
      if (generation !== requestGeneration) return

      const failure = describeError(cause)
      error.value = failure
      if (demo.value) {
        status.value = 'demo'
      } else {
        status.value = 'ready'
      }

      if (failure.code === 404) {
        onRepoNotFound?.()
      }
      schedule()
    } finally {
      if (generation === requestGeneration) {
        inFlight = false
        refreshing.value = false
      }
      if (abortController === controller) abortController = null

      if (pendingRefresh && !disposed && generation === requestGeneration) {
        pendingRefresh = false
        refresh()
      }
    }
  }

  function reloadForSettings() {
    requestGeneration += 1
    abortController?.abort()
    abortController = null
    inFlight = false
    refreshing.value = false
    pendingRefresh = false
    if (timer) {
      clearTimeout(timer)
      timer = null
    }

    const cached = settings.source === 'local' ? null : readCache(settings)
    error.value = null
    if (cached) {
      useCachedSnapshot(cached)
    } else {
      showDemo()
      status.value = 'loading'
    }

    if (reloadTimer) clearTimeout(reloadTimer)
    reloadTimer = setTimeout(() => {
      reloadTimer = null
      refresh()
    }, 450)
  }

  watch(
    () => [
      settings.source,
      settings.repo,
      settings.profileUser,
      settings.token,
      settings.branchesMax,
      settings.commitsPerBranch,
      settings.profileMaxRepos,
      settings.reposPerStar,
      settings.includeForks,
    ],
    (next, previous) => {
      if (!previous) return
      if (next.every((value, index) => value === previous[index])) return
      reloadForSettings()
    },
  )

  watch(
    () => settings.refreshMinutes,
    () => {
      if (!inFlight) schedule()
    },
  )

  function onOnline() {
    if (!inFlight) refresh()
  }

  function onOffline() {
    if (settings.source === 'local') return
    const detail = fallbackDetail()
    error.value = {
      code: 'offline',
      message: 'Sin conexión a internet.',
      detail: `${detail} Se reintentará cuando vuelva la conexión.`,
    }
    if (demo.value) status.value = 'demo'
  }

  function onVisibilityChange() {
    if (document.visibilityState !== 'visible') return
    const interval = Math.max(1, settings.refreshMinutes) * 60_000
    if (!inFlight && Date.now() - lastAttempt > interval) refresh()
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    document.addEventListener('visibilitychange', onVisibilityChange)
  }

  // Primera carga: la caché ya se muestra; ahora se revalida con ETag.
  refresh()

  onScopeDispose(() => {
    disposed = true
    requestGeneration += 1
    if (timer) clearTimeout(timer)
    if (reloadTimer) clearTimeout(reloadTimer)
    abortController?.abort()
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  })

  return {
    snapshot,
    status,
    error,
    fromCache,
    lastUpdated,
    demo,
    refreshing,
    rate,
    repoFullName,
    branchCount,
    commitCount,
  }
}
