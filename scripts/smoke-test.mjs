import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const require = createRequire(import.meta.url)
const dist = resolve(process.cwd(), 'dist')
const htmlPath = join(dist, 'index.html')

if (!existsSync(htmlPath)) {
  console.error('[smoke] No existe dist/index.html. Ejecuta "npm run build" primero.')
  process.exit(1)
}

function loadPlaywright() {
  const candidates = [process.env.PLAYWRIGHT_MODULE, 'playwright'].filter(Boolean)
  for (const candidate of candidates) {
    try {
      return require(candidate)
    } catch {
      // Probamos el siguiente candidato.
    }
  }
  return null
}

const playwright = loadPlaywright()
if (!playwright) {
  console.log(
    '[smoke] Playwright no está instalado; prueba omitida. Instálalo con "npm i -D playwright" o define PLAYWRIGHT_MODULE.',
  )
  process.exit(0)
}

async function launch(chromium) {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true })
  } catch {
    return chromium.launch({ headless: true })
  }
}

const { chromium } = playwright
const browser = await launch(chromium)
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  colorScheme: 'dark',
})
const page = await context.newPage()
const errors = []

page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`)
})
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`))

try {
  await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' })
  await page.waitForTimeout(1800)

  const canvas = await page.evaluate(() => {
    const element = document.querySelector('.bubble-canvas')
    return element
      ? {
          width: element.width,
          height: element.height,
          cssWidth: element.clientWidth,
          cssHeight: element.clientHeight,
        }
      : null
  })

  assert.ok(canvas, 'No se encontró el canvas.')
  assert.ok(canvas.width >= canvas.cssWidth * 2 - 2, 'El canvas no se renderiza al menos a 2×.')
  assert.ok(canvas.height >= canvas.cssHeight * 2 - 2, 'El canvas no se renderiza al menos a 2×.')

  await page.locator('.gear').click({ force: true })
  await page.waitForSelector('#settings-add-repo', { state: 'visible' })

  for (const selector of [
    '#settings-adaptive',
    '#settings-show-hud',
    '#settings-show-legend',
    '#settings-show-labels',
    '#settings-add-repo',
  ]) {
    assert.equal(await page.locator(selector).count(), 1, `Falta el control ${selector}.`)
  }

  await page.selectOption('#settings-source', 'profile')
  await page.waitForSelector('#settings-token', { state: 'visible' })
  assert.equal(await page.locator('#settings-persist-token').count(), 1)

  await page.fill('#settings-token', 'ghp_smoke_test')
  await page.getByRole('button', { name: 'Borrar token', exact: true }).click()
  assert.equal(await page.inputValue('#settings-token'), '')

  await page.selectOption('#settings-source', 'local')
  await page.uncheck('#settings-show-hud')
  await page.uncheck('#settings-show-legend')
  await page.uncheck('#settings-show-labels')
  await page.locator('.settings__save').click()
  await page.waitForTimeout(400)

  assert.equal(await page.locator('.hud').count(), 0, 'El HUD sigue visible tras desactivarlo.')
  assert.equal(await page.locator('.legend').count(), 0, 'La leyenda sigue visible tras desactivarla.')

  const stored = await page.evaluate(() => {
    const raw = localStorage.getItem('git-bubbles:settings:v1')
    return raw ? JSON.parse(raw) : null
  })
  assert.equal(stored?.showHud, false)
  assert.equal(stored?.showLegend, false)
  assert.equal(stored?.showLabels, false)
  assert.equal(stored?.adaptiveQuality, true)

  await page.locator('.gear').click({ force: true })
  await page.waitForSelector('#settings-add-repo', { state: 'visible' })
  await page.fill('#settings-add-repo', 'octocat/Hello-World')
  await page.getByRole('button', { name: 'Añadir', exact: true }).click()
  await page.waitForSelector('.added-repos__item', { state: 'visible' })
  assert.equal(await page.locator('.added-repos__remove').count(), 1)
  await page.locator('.added-repos__remove').click()
  assert.equal(await page.locator('.added-repos__item').count(), 0)

  await page.locator('.settings__cancel').click()
  await page.waitForTimeout(200)

  assert.deepEqual(errors, [], `Errores en la página:\n${errors.join('\n')}`)

  // Un token guardado en modo local debe seguir siendo visible y borrable.
  const localContext = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    colorScheme: 'dark',
  })
  await localContext.addInitScript(() => {
    localStorage.setItem(
      'git-bubbles:settings:v1',
      JSON.stringify({ source: 'local', token: 'ghp_local_saved', persistToken: true }),
    )
  })
  const localPage = await localContext.newPage()
  try {
    await localPage.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' })
    await localPage.waitForTimeout(1200)
    await localPage.locator('.gear').click({ force: true })
    await localPage.waitForSelector('#settings-token', { state: 'visible' })
    assert.equal(await localPage.inputValue('#settings-token'), 'ghp_local_saved')
    assert.equal(await localPage.inputValue('#settings-source'), 'local')
    await localPage.getByRole('button', { name: 'Borrar token', exact: true }).click()
    assert.equal(await localPage.locator('#settings-token').count(), 0)
    await localPage.locator('.settings__save').click()
    await localPage.waitForTimeout(300)
    const localStored = await localPage.evaluate(() =>
      JSON.parse(localStorage.getItem('git-bubbles:settings:v1')),
    )
    assert.equal(localStored.token, '')
  } finally {
    await localContext.close()
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        canvas,
        checks: [
          'canvas a 2×',
          'controles nuevos en Ajustes',
          'gestión del token',
          'token guardado visible y borrable en modo local',
          'modo limpio persistido',
          'añadir y quitar proyecto',
          'sin errores de consola',
        ],
      },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
}
