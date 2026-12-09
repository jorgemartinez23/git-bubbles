import test from 'node:test'
import assert from 'node:assert/strict'

// Lively define `window` (WebView2) y llama al listener incluso antes de que
// Vue monte la app. Reproducimos ese contrato en Node antes de importar el
// módulo para comprobar la cola de arranque y la fusión de la lista.
const storage = new Map()
globalThis.localStorage = {
  getItem: (key) => (storage.has(key) ? storage.get(key) : null),
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
}
globalThis.window = {
  location: { search: '' },
  livelyPropertyListener: null,
}

const { useSettings } = await import('../src/composables/useSettings.js?lively')

test('Lively puede enviar valores antes de crear los ajustes', () => {
  window.livelyPropertyListener('showHud', false)
  window.livelyPropertyListener('renderScale', 3)
  window.livelyPropertyListener('source', 1)

  const { settings } = useSettings()

  assert.equal(settings.showHud, false)
  assert.equal(settings.renderScale, 3)
  assert.equal(settings.source, 'profile')
})

test('source acepta índices y texto de Lively', () => {
  const { settings } = useSettings()

  window.livelyPropertyListener('source', 2)
  assert.equal(settings.source, 'github')

  window.livelyPropertyListener('source', 'Perfil de GitHub')
  assert.equal(settings.source, 'profile')

  window.livelyPropertyListener('source', 0)
  assert.equal(settings.source, 'local')
})

test('customRepos se aplica y un valor vacío no borra la lista', () => {
  const { settings } = useSettings()

  window.livelyPropertyListener('customRepos', 'octocat/Hello-World, vuejs/core')
  assert.deepEqual(settings.customRepos, ['octocat/Hello-World', 'vuejs/core'])

  // Lively reenvía el cuadro de texto vacío al cargar: no debe vaciar lo que
  // el usuario guardó desde el panel.
  window.livelyPropertyListener('customRepos', '')
  assert.deepEqual(settings.customRepos, ['octocat/Hello-World', 'vuejs/core'])

  window.livelyPropertyListener('customRepos', 'otro/repo; acme/app')
  assert.deepEqual(settings.customRepos, ['otro/repo', 'acme/app'])

  window.livelyPropertyListener('customRepos', '   ')
  assert.deepEqual(settings.customRepos, ['otro/repo', 'acme/app'])
})

test('los booleanos de Lively se normalizan', () => {
  const { settings } = useSettings()

  window.livelyPropertyListener('showLegend', false)
  window.livelyPropertyListener('showLabels', 0)
  window.livelyPropertyListener('adaptiveQuality', false)
  window.livelyPropertyListener('persistToken', 'no')

  assert.equal(settings.showLegend, false)
  assert.equal(settings.showLabels, false)
  assert.equal(settings.adaptiveQuality, false)
  assert.equal(settings.persistToken, false)
})
