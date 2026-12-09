import { execFileSync, spawn, spawnSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const projectRoot = resolve(__dirname, '..')
const zipPath = join(projectRoot, 'dist', 'Git-Bubbles.zip')

function fail(message) {
  console.error(`[install] ${message}`)
  process.exit(1)
}

if (!existsSync(zipPath)) {
  fail('No existe dist/Git-Bubbles.zip. Ejecuta "npm run build" primero.')
}

const packageJson = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8'))
const installId = `git-bubbles-${packageJson.version}`
const localAppData = process.env.LOCALAPPDATA || ''
if (!localAppData) fail('No se encontró la variable LOCALAPPDATA.')

function findLivelyDataDirs() {
  const candidates = []
  const normal = join(localAppData, 'Lively Wallpaper')
  if (existsSync(join(normal, 'Settings.json'))) candidates.push(normal)

  const packages = join(localAppData, 'Packages')
  if (existsSync(packages)) {
    for (const entry of readdirSync(packages)) {
      if (!/^12030rocksdanister\.LivelyWallpaper_/i.test(entry)) continue
      const candidate = join(
        packages,
        entry,
        'LocalCache',
        'Local',
        'Lively Wallpaper',
      )
      if (existsSync(join(candidate, 'Settings.json'))) candidates.push(candidate)
    }
  }
  return candidates
}

function newestFirst(a, b) {
  return statSync(join(b, 'Settings.json')).mtimeMs - statSync(join(a, 'Settings.json')).mtimeMs
}

function extractZip(source, destination) {
  mkdirSync(destination, { recursive: true })
  try {
    execFileSync('tar', ['-xf', source, '-C', destination], { stdio: 'ignore' })
    return
  } catch {
    // En Windows antiguos sin tar se usa Expand-Archive.
  }
  const quotedSource = source.replace(/'/g, "''")
  const quotedDestination = destination.replace(/'/g, "''")
  execFileSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Expand-Archive -LiteralPath '${quotedSource}' -DestinationPath '${quotedDestination}' -Force`,
    ],
    { stdio: 'ignore' },
  )
}

function livelyProcessPath() {
  const result = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      "(Get-Process Lively -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Path)",
    ],
    { encoding: 'utf8' },
  )
  return result.stdout.trim()
}

function livelyInstallPath() {
  const result = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      "(Get-AppxPackage 12030rocksdanister.LivelyWallpaper | Select-Object -First 1 -ExpandProperty InstallLocation)",
    ],
    { encoding: 'utf8' },
  )
  const location = result.stdout.trim()
  if (!location) return ''
  return join(location, 'Build', 'Lively.exe')
}

const dataDirs = findLivelyDataDirs().sort(newestFirst)
if (!dataDirs.length) {
  fail('No se encontró la carpeta de datos de Lively. Abre Lively al menos una vez.')
}

const dataDir = dataDirs[0]
const settingsPath = join(dataDir, 'Settings.json')
const settings = JSON.parse(readFileSync(settingsPath, 'utf8'))
const logicalWallpaperDir = settings.WallpaperDir || join(dataDir, 'Library')

// Settings.json guarda la ruta lógica (%LOCALAPPDATA%\Lively Wallpaper\...).
// En la instalación MSIX los archivos viven bajo LocalCache\Local.
const logicalBase = join(localAppData, 'Lively Wallpaper')
const physicalBase = logicalWallpaperDir.startsWith(logicalBase)
  ? join(dataDir, logicalWallpaperDir.slice(logicalBase.length).replace(/^[\\/]+/, ''))
  : logicalWallpaperDir

const installDir = join(physicalBase, 'wallpapers', installId)
const logicalInstallDir = join(logicalWallpaperDir, 'wallpapers', installId)

const tempDir = join(tmpdir(), `${installId}-${process.pid}`)
try {
  rmSync(tempDir, { recursive: true, force: true })
  extractZip(zipPath, tempDir)
  if (!existsSync(join(tempDir, 'LivelyInfo.json'))) {
    fail('El ZIP no contiene LivelyInfo.json.')
  }
  mkdirSync(installDir, { recursive: true })
  cpSync(tempDir, installDir, { recursive: true, force: true })
} finally {
  rmSync(tempDir, { recursive: true, force: true })
}

// Lively guarda en SaveData\wptmp las entradas añadidas como URL. Si alguna
// vez se añadió Git-Bubbles.zip por error, queda ahí como página web y puede
// volver a aplicarse al reiniciar. Se elimina junto con la URL precargada.
function cleanBadWebEntries() {
  const saveData = join(physicalBase, 'SaveData', 'wptmp')
  if (!existsSync(saveData)) return

  for (const entry of readdirSync(saveData)) {
    const folder = join(saveData, entry)
    const infoPath = join(folder, 'LivelyInfo.json')
    if (!existsSync(infoPath)) continue
    try {
      const info = JSON.parse(readFileSync(infoPath, 'utf8'))
      const title = String(info.Title || '')
      const target = String(info.FileName || '')
      if (info.Type !== 3) continue
      if (!/Git-Bubbles\.zip/i.test(title) && !/Git-Bubbles\.zip/i.test(target)) {
        continue
      }
      rmSync(folder, { recursive: true, force: true })
      console.log(`[install] Entrada negra eliminada: ${title || target}`)
    } catch {
      // Una entrada ilegible no debe impedir la instalación.
    }
  }

  try {
    const current = JSON.parse(readFileSync(settingsPath, 'utf8'))
    if (current.SavedURL && /Git-Bubbles\.zip/i.test(current.SavedURL)) {
      current.SavedURL = ''
      writeFileSync(settingsPath, JSON.stringify(current, null, 4))
      console.log('[install] URL vieja del ZIP limpiada del diálogo de Lively.')
    }
  } catch {
    // Si Lively está escribiendo los ajustes, se conserva el archivo actual.
  }
}

cleanBadWebEntries()

const runningExe = livelyProcessPath()
const exe = runningExe || livelyInstallPath()
if (!exe || !existsSync(exe)) {
  fail('No se encontró Lively.exe. Abre Lively y vuelve a ejecutar el instalador.')
}

console.log(`[install] Proyecto copiado en: ${installDir}`)
console.log(`[install] Ruta lógica de Lively: ${logicalInstallDir}`)
console.log('[install] Aplicando el fondo...')

if (runningExe) {
  const result = spawnSync(exe, ['setwp', '--file', logicalInstallDir], {
    stdio: 'inherit',
  })
  if (result.status !== 0) {
    fail(`Lively devolvió el código ${result.status}. Abre Lively y aplica la tarjeta "Git Bubbles".`)
  }
} else {
  // Si Lively estaba cerrado, se inicia en segundo plano y se le envía el
  // comando; el proceso queda vivo como bandeja del sistema.
  const child = spawn(exe, ['setwp', '--file', logicalInstallDir], {
    detached: true,
    stdio: 'ignore',
  })
  child.unref()
  console.log('[install] Lively se está iniciando; espera unos segundos a que aparezca el fondo.')
}

console.log('[install] Listo. La tarjeta correcta se llama "Git Bubbles".')
console.log('[install] No uses "Agregar fondo" con el campo de URL: eso añade el ZIP como página web y deja la pantalla negra.')
