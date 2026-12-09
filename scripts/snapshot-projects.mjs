import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const projectRoot = resolve(__dirname, '..')
const outputFile = join(projectRoot, 'public', 'projects.json')
// Copia que Vite incrusta en el bundle: imprescindible para que la versión
// compilada funcione desde file:// dentro de Lively.
const embeddedOutputFile = join(projectRoot, 'src', 'data', 'projects-snapshot.json')

function writeSnapshot(payload) {
  const contents = `${JSON.stringify(payload, null, 2)}\n`
  writeFileSync(outputFile, contents, 'utf8')
  mkdirSync(dirname(embeddedOutputFile), { recursive: true })
  writeFileSync(embeddedOutputFile, contents, 'utf8')
}
const fallbackRoot = resolve(projectRoot, '..', '..')
const projectsRoot = process.env.GIT_BUBBLES_PROJECTS
  ? resolve(process.env.GIT_BUBBLES_PROJECTS)
  : fallbackRoot
const commitLimit = Math.max(1, Number(process.env.GIT_BUBBLES_COMMITS) || 20)

function git(cwd, args) {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true,
  }).trim()
}

function parseGitHubRemote(remote) {
  const value = String(remote || '').trim()
  const match = value.match(/github\.com[/:]([^/]+)\/([^/]+?)(?:\.git)?\/?$/i)
  if (!match) return null
  return {
    owner: match[1],
    repo: match[2].replace(/\.git$/i, ''),
  }
}

function readDescription(directory) {
  try {
    const packageFile = join(directory, 'package.json')
    if (!existsSync(packageFile)) return ''
    const parsed = JSON.parse(readFileSync(packageFile, 'utf8'))
    return typeof parsed.description === 'string' ? parsed.description.trim() : ''
  } catch {
    return ''
  }
}

function readProject(directory, folder) {
  const gitDir = join(directory, '.git')
  if (!existsSync(gitDir)) return null

  let remote = ''
  try {
    remote = git(directory, ['remote', 'get-url', 'origin'])
  } catch {
    remote = ''
  }

  let branch = ''
  try {
    branch = git(directory, ['branch', '--show-current'])
  } catch {
    branch = ''
  }
  if (!branch) {
    try {
      branch = git(directory, ['rev-parse', '--abbrev-ref', 'HEAD'])
    } catch {
      branch = 'HEAD'
    }
  }

  const parsedRemote = parseGitHubRemote(remote)
  const fullName = parsedRemote ? `${parsedRemote.owner}/${parsedRemote.repo}` : ''
  const repoUrl = fullName ? `https://github.com/${fullName}` : ''

  let commits = []
  try {
    const raw = git(directory, [
      'log',
      `-n`,
      String(commitLimit),
      '--pretty=format:%H%x1f%s%x1f%an%x1f%aI%x1e',
      branch || 'HEAD',
    ])
    commits = raw
      .split('\x1e')
      .map((record) => record.trim())
      .filter(Boolean)
      .map((record) => {
        const [sha, message, author, date] = record.split('\x1f')
        return {
          sha,
          shortSha: sha.slice(0, 7),
          message: message || '(sin mensaje)',
          author: author || 'Autor desconocido',
          date: date || '',
          url: repoUrl ? `${repoUrl}/commit/${sha}` : '',
        }
      })
  } catch {
    commits = []
  }

  return {
    name: folder,
    repo: parsedRemote?.repo || folder,
    fullName: fullName || folder,
    owner: parsedRemote?.owner || '',
    url: repoUrl,
    path: directory,
    branch: branch || 'HEAD',
    description: readDescription(directory),
    lastCommitDate: commits[0]?.date || '',
    commits,
  }
}

function findProjects(root) {
  if (!existsSync(root)) return []
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => readProject(join(root, entry.name), entry.name))
    .filter(Boolean)
    .sort((a, b) => String(b.lastCommitDate).localeCompare(String(a.lastCommitDate)))
}

let projects = findProjects(projectsRoot)

if (!projects.length) {
  console.warn(`[git-bubbles] No se encontraron repositorios Git en ${projectsRoot}.`)
  console.warn('[git-bubbles] Define GIT_BUBBLES_PROJECTS o ejecuta el comando desde una carpeta con proyectos.')
  if (existsSync(outputFile)) {
    console.warn('[git-bubbles] Se conserva public/projects.json existente.')
    mkdirSync(dirname(embeddedOutputFile), { recursive: true })
    writeFileSync(embeddedOutputFile, readFileSync(outputFile, 'utf8'), 'utf8')
  } else {
    writeSnapshot({
      version: 1,
      generatedAt: new Date().toISOString(),
      profile: { owner: '', name: 'Git Bubbles', url: '' },
      projects: [],
    })
  }
  process.exit(0)
}

const owners = new Map()
for (const project of projects) {
  if (project.owner) owners.set(project.owner, (owners.get(project.owner) || 0) + 1)
}
const owner = [...owners.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || ''

let profileName = owner || 'Git Bubbles'
try {
  const configuredName = execFileSync('git', ['config', '--global', 'user.name'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true,
  }).trim()
  if (configuredName) profileName = configuredName
} catch {
  // Sin nombre global: se usa el propietario del remoto.
}
if (owner === 'jorgemartinez23') profileName = 'Jorge Martinez'

const payload = {
  version: 1,
  generatedAt: new Date().toISOString(),
  profile: {
    owner,
    name: profileName,
    url: owner ? `https://github.com/${owner}` : '',
  },
  projects,
}

writeSnapshot(payload)

const totalCommits = projects.reduce((sum, project) => sum + project.commits.length, 0)
console.log(
  `[git-bubbles] ${projects.length} proyectos y ${totalCommits} commits guardados en public/projects.json y src/data/projects-snapshot.json`,
)
console.log(`[git-bubbles] Origen: ${projectsRoot}`)
