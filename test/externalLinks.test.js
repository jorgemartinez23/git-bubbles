import test from 'node:test'
import assert from 'node:assert/strict'
import { vscodeFolderUrl } from '../src/lib/externalLinks.js'

test('vscodeFolderUrl convierte una ruta de Windows en una carpeta de VS Code', () => {
  assert.equal(
    vscodeFolderUrl('C:\\Users\\Jorge Martinez\\Documents\\GitHub\\Vue.js\\git-bubbles'),
    'vscode://file/C:/Users/Jorge%20Martinez/Documents/GitHub/Vue.js/git-bubbles/',
  )
})

test('vscodeFolderUrl normaliza barras y evita duplicar la barra final', () => {
  assert.equal(
    vscodeFolderUrl('C:/proyectos/app/'),
    'vscode://file/C:/proyectos/app/',
  )
})

test('vscodeFolderUrl escapa caracteres especiales y devuelve vacío sin ruta', () => {
  assert.equal(
    vscodeFolderUrl('C:\\proyectos\\100% listo#1'),
    'vscode://file/C:/proyectos/100%25%20listo%231/',
  )
  assert.equal(vscodeFolderUrl(''), '')
  assert.equal(vscodeFolderUrl(null), '')
})
