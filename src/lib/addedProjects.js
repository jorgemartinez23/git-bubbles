import { branchHue } from './colors.js'

function branchKey(branch) {
  const value = String(branch?.fullName || branch?.name || '')
    .trim()
    .toLowerCase()
  return value
}

/**
 * Convierte un commit de la API de GitHub al formato que consume la
 * simulación. Igual que en useGitHub, pero sin depender de su estado.
 */
export function normalizeAddedCommit(commit, repoUrl) {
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

/**
 * Crea la "rama" (proyecto) que la simulación dibuja para un repositorio
 * añadido manualmente.
 */
export function createAddedBranch(repo, commits = []) {
  const fullName = String(repo?.full_name || repo?.fullName || '')
  const name = String(repo?.name || fullName.split('/')[1] || 'proyecto')
  const url = String(
    repo?.html_url || repo?.url || (fullName ? `https://github.com/${fullName}` : ''),
  )
  return {
    name,
    fullName,
    url,
    branch: String(repo?.default_branch || 'main'),
    description: String(repo?.description || ''),
    private: Boolean(repo?.private),
    fork: Boolean(repo?.fork),
    archived: Boolean(repo?.archived),
    pushedAt: String(repo?.pushed_at || ''),
    stars: Number(repo?.stargazers_count) || 0,
    project: true,
    added: true,
    commits: Array.isArray(commits) ? commits : [],
  }
}

/**
 * Añade las ramas manuales a una instantánea ya existente, sin duplicar
 * repositorios que ya forman parte de ella. En el modo perfil se crea una
 * estrella extra llamada «Añadidos» para que la leyenda y la física sigan
 * agrupando los proyectos igual que el resto.
 */
export function mergeAddedBranches(snapshot, addedBranches) {
  if (!snapshot) return snapshot
  if (!Array.isArray(addedBranches) || !addedBranches.length) return snapshot

  const base = Array.isArray(snapshot.branches) ? snapshot.branches : []
  const seen = new Set(base.map(branchKey).filter(Boolean))
  const fresh = []

  for (const branch of addedBranches) {
    const key = branchKey(branch)
    if (!key || seen.has(key)) continue
    seen.add(key)
    fresh.push(branch)
  }

  if (!fresh.length) return snapshot

  if (snapshot.kind !== 'profile') {
    const next = { ...snapshot, branches: [...base, ...fresh] }
    if (snapshot.meta) {
      next.meta = {
        ...snapshot.meta,
        added: fresh.length,
        selected: next.branches.length,
      }
    }
    return next
  }

  const groups = Array.isArray(snapshot.groups) ? [...snapshot.groups] : []

  if (!groups.length) {
    const next = {
      ...snapshot,
      branches: [
        ...base,
        ...fresh.map((branch) => ({
          ...branch,
          groupIndex: 0,
          groupSlot: 0,
          groupCount: fresh.length,
        })),
      ],
    }
    if (snapshot.meta) {
      next.meta = {
        ...snapshot.meta,
        added: fresh.length,
        selected: next.branches.length,
      }
    }
    return next
  }

  const groupIndex = groups.length
  groups.push({
    id: `added-${groupIndex + 1}`,
    index: groupIndex,
    label: 'Añadidos',
    count: fresh.length,
    hue: branchHue(groupIndex * 3 + 2),
  })

  const next = {
    ...snapshot,
    groups,
    branches: [
      ...base,
      ...fresh.map((branch, slot) => ({
        ...branch,
        groupIndex,
        groupSlot: slot,
        groupCount: fresh.length,
      })),
    ],
  }
  if (snapshot.meta) {
    next.meta = {
      ...snapshot.meta,
      added: fresh.length,
      selected: next.branches.length,
    }
  }
  return next
}
