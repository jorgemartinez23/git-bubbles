import { hashString, seededUnit } from './colors'

const BRANCHES = [
  'main',
  'feat/luminous-core',
  'fix/canvas-bleed',
  'docs/readme',
]

const MESSAGES = [
  'Ajusta el brillo aditivo de los halos',
  'Corrige la repulsión en pantallas 4K',
  'Reduce el consumo del bucle de dibujo',
  'Añade animación de entrada a los nodos',
  'Evita recrear gradientes en cada frame',
  'Optimiza la cuadrícula espacial',
  'Mejora el contraste del HUD',
  'Suaviza la deriva de las burbujas',
  'Deduplica commits por SHA',
  'Añade caché con ETag para la API',
  'Documenta la instalación en Lively',
  'Recalcula el layout al cambiar de monitor',
  'Agrupa las ramas por color',
  'Pule el tooltip de los commits',
  'Añade límite opcional de 30 fps',
  'Revisa el anclaje de la raíz',
]

const AUTHORS = [
  'Ana Duarte',
  'Luis Prado',
  'Mira Chen',
  'David Okafor',
  'Sofía Ríos',
  'Iker Salas',
]

function encodeRef(ref) {
  return ref
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/')
}

function splitRepo(repo) {
  const clean = String(repo || 'vuejs/core')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '')
  const [owner, name] = clean.split('/')
  if (!owner || !name) return { owner: 'vuejs', name: 'core' }
  return { owner, name }
}

function fakeSha(random) {
  let sha = ''
  for (let i = 0; i < 40; i += 1) sha += Math.floor(random() * 16).toString(16)
  return sha
}

/**
 * Datos ficticios estables para arrancar sin red, para el modo demo y para
 * probar el diseño sin gastar cuota de la API de GitHub.
 */
export function createDemoSnapshot(repo = 'vuejs/core') {
  const { owner, name } = splitRepo(repo)
  const fullName = `${owner}/${name}`
  const repoUrl = `https://github.com/${fullName}`
  const random = seededUnit(hashString(fullName))
  const now = Date.now()

  const branches = BRANCHES.map((branchName, branchIndex) => {
    const commits = Array.from({ length: 12 }, (_, index) => {
      const sha = fakeSha(random)
      const date = new Date(now - (index * 7 + branchIndex * 3 + 1) * 3600 * 1000)
      return {
        sha,
        shortSha: sha.slice(0, 7),
        message: MESSAGES[(index + branchIndex * 3) % MESSAGES.length],
        author: AUTHORS[(index + branchIndex * 2) % AUTHORS.length],
        date: date.toISOString(),
        // En demo no inventamos commits inexistentes: el clic lleva al
        // historial real de la rama.
        url: `${repoUrl}/commits/${encodeRef(branchName)}`,
      }
    })
    return {
      name: branchName,
      url: `${repoUrl}/tree/${encodeRef(branchName)}`,
      commits,
    }
  })

  return {
    repo: { owner, name, fullName, url: repoUrl },
    branches,
    demo: true,
    fetchedAt: now,
  }
}
