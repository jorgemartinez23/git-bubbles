import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_SETTINGS,
  parseCustomRepoList,
  useSettings,
} from '../src/composables/useSettings.js'

const STORAGE_KEY = 'git-bubbles:settings:v1'

function installStorage() {
  const map = new Map()
  const storage = {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
  }
  globalThis.localStorage = storage
  return storage
}

function stored(storage) {
  const raw = storage.getItem(STORAGE_KEY)
  return raw ? JSON.parse(raw) : null
}

test('los ajustes nuevos tienen valores por defecto seguros', () => {
  assert.equal(DEFAULT_SETTINGS.adaptiveQuality, true)
  assert.equal(DEFAULT_SETTINGS.showHud, true)
  assert.equal(DEFAULT_SETTINGS.showLegend, true)
  assert.equal(DEFAULT_SETTINGS.showLabels, true)
  assert.equal(DEFAULT_SETTINGS.persistToken, true)
  assert.deepEqual(DEFAULT_SETTINGS.customRepos, [])
})

test('los proyectos añadidos se normalizan, deduplican y limitan a 24', () => {
  const storage = installStorage()
  const { settings, apply } = useSettings()
  const repos = [
    'https://github.com/Octocat/Hello-World.git',
    'octocat/hello-world',
    'no es un repo',
    'Acme/App',
    ...Array.from({ length: 30 }, (_, index) => `user${index}/repo${index}`),
  ]

  apply({ customRepos: repos })

  assert.equal(settings.customRepos[0], 'Octocat/Hello-World')
  assert.equal(settings.customRepos[1], 'Acme/App')
  assert.equal(
    settings.customRepos.filter((repo) => repo.toLowerCase() === 'octocat/hello-world')
      .length,
    1,
  )
  assert.equal(settings.customRepos.length, 24)
  assert.deepEqual(stored(storage).customRepos, settings.customRepos)
})

test('persistToken desactiva el token en disco pero lo mantiene en memoria', () => {
  const storage = installStorage()
  const { settings, apply } = useSettings()

  apply({ token: 'ghp_secreto', persistToken: true })
  assert.equal(stored(storage).token, 'ghp_secreto')

  apply({ persistToken: false })
  assert.equal(settings.token, 'ghp_secreto')
  assert.equal(stored(storage).token, '')

  apply({ token: 'ghp_otro' })
  assert.equal(settings.token, 'ghp_otro')
  assert.equal(stored(storage).token, '')
})

test('parseCustomRepoList acepta comas, espacios, punto y coma y URLs', () => {
  assert.deepEqual(
    parseCustomRepoList('octocat/Hello-World, vuejs/core; acme/app'),
    ['octocat/Hello-World', 'vuejs/core', 'acme/app'],
  )
  assert.deepEqual(
    parseCustomRepoList(
      'https://github.com/a/b https://github.com/c/d\nhttps://github.com/e/f.git',
    ),
    ['a/b', 'c/d', 'e/f'],
  )
  assert.deepEqual(parseCustomRepoList('   '), [])
  assert.deepEqual(parseCustomRepoList(['a/b', 'a/b', 'mal']), ['a/b'])
})

test('reset vuelve a los valores por defecto y borra el almacenamiento', () => {
  const storage = installStorage()
  const { settings, apply, reset } = useSettings()

  apply({ showHud: false, customRepos: ['a/b'], token: 'ghp_x' })
  assert.equal(settings.showHud, false)
  assert.ok(stored(storage))

  reset()

  assert.equal(settings.showHud, true)
  assert.deepEqual(settings.customRepos, [])
  assert.equal(settings.token, '')
  assert.equal(stored(storage), null)
})
