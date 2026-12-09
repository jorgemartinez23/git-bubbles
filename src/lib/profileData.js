import { branchHue } from './colors.js'

const DEFAULT_USER = 'jorgemartinez23'

export function createEmptyProfileSnapshot(user = DEFAULT_USER) {
  const handle = String(user || DEFAULT_USER)
  return {
    kind: 'profile',
    source: 'profile',
    demo: true,
    repo: {
      owner: handle,
      name: handle,
      fullName: handle,
      url: `https://github.com/${handle}`,
    },
    groups: [],
    branches: [],
    profileInfo: null,
    fetchedAt: Date.now(),
  }
}

/**
 * Reparte los repositorios en estrellas consecutivas. El tamaño es
 * configurable: con 20 por estrella, la segunda aparece al superar los 20.
 */
export function splitReposIntoStars(repos, reposPerStar) {
  const list = Array.isArray(repos) ? repos : []
  const size = Math.max(1, Math.round(Number(reposPerStar) || 20))
  const stars = []
  for (let index = 0; index < list.length; index += size) {
    stars.push(list.slice(index, index + size))
  }
  return stars
}

function starLabel(index, count) {
  const start = index + 1
  const end = index + count
  return start === end ? `Estrella ${start}` : `Estrella ${start}–${end}`
}

/**
 * Convierte la respuesta de la API de GitHub en el snapshot que consume la
 * simulación. Cada repositorio se dibuja como una rama y cada estrella como
 * un centro intermedio que agrupa sus proyectos.
 */
export function buildProfileSnapshot({
  user = DEFAULT_USER,
  profile = null,
  repos = [],
  commitsByRepo = {},
  reposPerStar = 20,
} = {}) {
  const handle = String(user || DEFAULT_USER)
  const stars = splitReposIntoStars(repos, reposPerStar)
  const groups = []
  const branches = []
  let offset = 0

  stars.forEach((star, groupIndex) => {
    groups.push({
      id: `star-${groupIndex + 1}`,
      index: groupIndex,
      label: starLabel(offset, star.length),
      count: star.length,
      hue: branchHue(groupIndex * 3 + 2),
    })

    star.forEach((repo, slot) => {
      const fullName = String(repo.full_name || repo.name || '')
      const name = String(repo.name || fullName.split('/')[1] || 'proyecto')
      const repoUrl = String(
        repo.html_url || (fullName ? `https://github.com/${fullName}` : ''),
      )
      branches.push({
        name,
        fullName,
        url: repoUrl,
        branch: String(repo.default_branch || 'main'),
        description: String(repo.description || ''),
        private: Boolean(repo.private),
        fork: Boolean(repo.fork),
        archived: Boolean(repo.archived),
        pushedAt: String(repo.pushed_at || ''),
        stars: Number(repo.stargazers_count) || 0,
        project: true,
        groupIndex,
        groupSlot: slot,
        groupCount: star.length,
        commits: commitsByRepo[fullName] ?? [],
      })
    })

    offset += star.length
  })

  return {
    kind: 'profile',
    source: 'profile',
    demo: false,
    repo: {
      owner: handle,
      name: String(profile?.name || handle),
      fullName: handle,
      url: String(profile?.html_url || `https://github.com/${handle}`),
    },
    profileInfo: profile
      ? {
          login: String(profile.login || handle),
          name: String(profile.name || ''),
          avatarUrl: String(profile.avatar_url || ''),
          publicRepos: Number(profile.public_repos) || 0,
          followers: Number(profile.followers) || 0,
        }
      : null,
    groups,
    branches,
    fetchedAt: Date.now(),
  }
}
