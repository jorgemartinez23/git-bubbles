/**
 * Convierte el snapshot generado por scripts/snapshot-projects.mjs al mismo
 * formato que usa el resto de la aplicación (repo + ramas + commits).
 *
 * Cada proyecto local se representa como una "rama": la burbuja del proyecto
 * abre su repositorio y su cadena de commits muestra la actividad reciente.
 */
export function createEmptyProjectsSnapshot() {
  return {
    kind: 'projects',
    source: 'local',
    demo: true,
    repo: {
      owner: 'jorgemartinez23',
      name: 'Jorge Martinez',
      fullName: 'jorgemartinez23',
      url: 'https://github.com/jorgemartinez23',
    },
    branches: [],
    fetchedAt: Date.now(),
  }
}

export function projectsToSnapshot(payload, settings = {}) {
  const branchesMax = Number.isFinite(settings.branchesMax)
    ? Math.max(1, Math.round(settings.branchesMax))
    : 12
  const commitsPerBranch = Number.isFinite(settings.commitsPerBranch)
    ? Math.max(1, Math.round(settings.commitsPerBranch))
    : 14
  const projects = (Array.isArray(payload?.projects) ? payload.projects : []).slice(
    0,
    branchesMax,
  )
  const profile = payload?.profile && typeof payload.profile === 'object' ? payload.profile : {}
  const firstOwner = projects.find((project) => project?.owner)?.owner || ''
  const owner = String(profile.owner || firstOwner || 'jorgemartinez23')
  const displayName = String(profile.name || owner)

  const branches = projects
    .filter((project) => project && typeof project === 'object')
    .map((project) => {
      const fullName = String(project.fullName || project.name || '')
      const repoUrl = String(project.url || (fullName ? `https://github.com/${fullName}` : ''))
      const commits = Array.isArray(project.commits)
        ? project.commits
            .filter((commit) => commit && commit.sha)
            .slice(0, commitsPerBranch)
            .map((commit) => ({
              sha: String(commit.sha),
              shortSha: String(commit.shortSha || commit.sha).slice(0, 7),
              message: String(commit.message || '(sin mensaje)').split('\n')[0].trim(),
              author: String(commit.author || 'Autor desconocido'),
              date: String(commit.date || ''),
              url: String(commit.url || (repoUrl ? `${repoUrl}/commit/${commit.sha}` : '')),
            }))
        : []

      return {
        name: String(project.name || fullName || 'proyecto'),
        url: repoUrl,
        path: String(project.path || ''),
        branch: String(project.branch || ''),
        description: String(project.description || ''),
        project: true,
        commits,
      }
    })

  const generatedAt = Date.parse(payload?.generatedAt)

  return {
    kind: 'projects',
    source: 'local',
    repo: {
      owner,
      name: displayName,
      fullName: owner,
      url: String(profile.url || (owner ? `https://github.com/${owner}` : '')),
    },
    branches,
    fetchedAt: Number.isFinite(generatedAt) ? generatedAt : Date.now(),
  }
}
