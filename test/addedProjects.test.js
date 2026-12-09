import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createAddedBranch,
  mergeAddedBranches,
  normalizeAddedCommit,
} from '../src/lib/addedProjects.js'

test('normalizeAddedCommit conserva autor, fecha y URL del commit', () => {
  const commit = normalizeAddedCommit(
    {
      sha: 'abcdef1234567890',
      html_url: 'https://github.com/acme/app/commit/abcdef1234567890',
      commit: {
        message: 'Arregla el arranque\n\nDetalle largo',
        author: { name: 'Ada Lovelace', date: '2026-01-02T03:04:05Z' },
      },
    },
    'https://github.com/acme/app',
  )

  assert.deepEqual(commit, {
    sha: 'abcdef1234567890',
    shortSha: 'abcdef1',
    message: 'Arregla el arranque',
    author: 'Ada Lovelace',
    date: '2026-01-02T03:04:05Z',
    url: 'https://github.com/acme/app/commit/abcdef1234567890',
  })
})

test('normalizeAddedCommit usa valores de reserva', () => {
  const commit = normalizeAddedCommit({ sha: '1234567' }, 'https://github.com/acme/app')

  assert.equal(commit.message, '(sin mensaje)')
  assert.equal(commit.author, 'Autor desconocido')
  assert.equal(commit.url, 'https://github.com/acme/app/commit/1234567')
})

test('createAddedBranch traduce la respuesta de GitHub', () => {
  const branch = createAddedBranch(
    {
      full_name: 'acme/app',
      name: 'app',
      html_url: 'https://github.com/acme/app',
      default_branch: 'develop',
      description: 'Una app',
      private: true,
      fork: false,
      archived: true,
      pushed_at: '2026-02-03T04:05:06Z',
      stargazers_count: 12,
    },
    [{ sha: 'abc' }],
  )

  assert.equal(branch.name, 'app')
  assert.equal(branch.fullName, 'acme/app')
  assert.equal(branch.url, 'https://github.com/acme/app')
  assert.equal(branch.branch, 'develop')
  assert.equal(branch.description, 'Una app')
  assert.equal(branch.private, true)
  assert.equal(branch.fork, false)
  assert.equal(branch.archived, true)
  assert.equal(branch.pushedAt, '2026-02-03T04:05:06Z')
  assert.equal(branch.stars, 12)
  assert.equal(branch.project, true)
  assert.equal(branch.added, true)
  assert.deepEqual(branch.commits, [{ sha: 'abc' }])
})

test('createAddedBranch tolera datos incompletos', () => {
  const branch = createAddedBranch({ full_name: 'acme/app' })

  assert.equal(branch.name, 'app')
  assert.equal(branch.url, 'https://github.com/acme/app')
  assert.equal(branch.branch, 'main')
  assert.deepEqual(branch.commits, [])
})

test('mergeAddedBranches añade proyectos al modo local sin mutar el original', () => {
  const snapshot = {
    kind: 'projects',
    branches: [{ name: 'app', fullName: 'acme/app' }],
    meta: { selected: 1 },
  }
  const added = [
    { name: 'core', fullName: 'vuejs/core' },
    { name: 'docs', fullName: 'vuejs/docs' },
  ]

  const merged = mergeAddedBranches(snapshot, added)

  assert.equal(merged.branches.length, 3)
  assert.equal(merged.branches[2].fullName, 'vuejs/docs')
  assert.deepEqual(merged.meta, { selected: 3, added: 2 })
  assert.equal(snapshot.branches.length, 1)
  assert.equal(snapshot.meta.selected, 1)
})

test('mergeAddedBranches deduplica por nombre completo sin distinguir mayúsculas', () => {
  const snapshot = {
    kind: 'projects',
    branches: [{ name: 'App', fullName: 'Acme/App' }],
  }

  const merged = mergeAddedBranches(snapshot, [
    { name: 'App', fullName: 'acme/app' },
    { name: 'Otra', fullName: 'acme/otra' },
  ])

  assert.equal(merged.branches.length, 2)
  assert.equal(merged.branches[1].fullName, 'acme/otra')
})

test('mergeAddedBranches devuelve la instantánea intacta si no hay añadidos', () => {
  const snapshot = { kind: 'projects', branches: [{ name: 'app' }] }

  assert.equal(mergeAddedBranches(snapshot, []), snapshot)
  assert.equal(mergeAddedBranches(snapshot, null), snapshot)
  assert.equal(mergeAddedBranches(null, [{ name: 'app' }]), null)
})

test('mergeAddedBranches crea la estrella Añadidos en el modo perfil', () => {
  const snapshot = {
    kind: 'profile',
    groups: [
      { id: 'star-1', index: 0, label: 'Estrella 1–2', count: 2, hue: 320 },
    ],
    branches: [
      { name: 'app', fullName: 'acme/app', groupIndex: 0 },
      { name: 'web', fullName: 'acme/web', groupIndex: 0 },
    ],
    meta: { selected: 2 },
  }

  const merged = mergeAddedBranches(snapshot, [
    { name: 'core', fullName: 'vuejs/core' },
    { name: 'docs', fullName: 'vuejs/docs' },
  ])

  assert.equal(merged.groups.length, 2)
  assert.equal(merged.groups[1].label, 'Añadidos')
  assert.equal(merged.groups[1].count, 2)
  assert.equal(merged.branches.length, 4)
  assert.equal(merged.branches[2].groupIndex, 1)
  assert.equal(merged.branches[2].groupSlot, 0)
  assert.equal(merged.branches[3].groupSlot, 1)
  assert.equal(merged.branches[2].groupCount, 2)
  assert.equal(merged.meta.added, 2)
  assert.equal(merged.meta.selected, 4)
  assert.equal(snapshot.groups.length, 1)
})

test('mergeAddedBranches asigna el grupo 0 si el perfil aún no tiene estrellas', () => {
  const merged = mergeAddedBranches(
    { kind: 'profile', groups: [], branches: [] },
    [{ name: 'core', fullName: 'vuejs/core' }],
  )

  assert.equal(merged.groups.length, 0)
  assert.equal(merged.branches[0].groupIndex, 0)
  assert.equal(merged.branches[0].groupCount, 1)
})
