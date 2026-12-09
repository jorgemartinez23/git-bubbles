import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createEmptyProjectsSnapshot,
  projectsToSnapshot,
} from '../src/lib/projectsData.js'
import {
  buildProfileSnapshot,
  splitReposIntoStars,
} from '../src/lib/profileData.js'

test('createEmptyProjectsSnapshot crea una vista local vacía', () => {
  const snapshot = createEmptyProjectsSnapshot()

  assert.equal(snapshot.kind, 'projects')
  assert.equal(snapshot.source, 'local')
  assert.equal(snapshot.demo, true)
  assert.deepEqual(snapshot.branches, [])
  assert.equal(snapshot.repo.fullName, 'jorgemartinez23')
})

test('projectsToSnapshot respeta los límites y normaliza commits', () => {
  const snapshot = projectsToSnapshot(
    {
      generatedAt: '2026-03-04T05:06:07Z',
      profile: {
        owner: 'acme',
        name: 'Acme Studio',
        url: 'https://github.com/acme',
      },
      projects: [
        {
          name: 'app',
          fullName: 'acme/app',
          url: 'https://github.com/acme/app',
          path: 'C:\\proyectos\\app',
          branch: 'main',
          commits: [
            {
              sha: 'abcdef123456',
              message: 'Primera línea\nSegunda',
              author: 'Ada',
              date: '2026-01-01T00:00:00Z',
            },
            { sha: 'sin-url-12345', message: '' },
            { message: 'sin sha' },
          ],
        },
        {
          name: 'web',
          fullName: 'acme/web',
          commits: [{ sha: 'fedcba987654', message: 'Web' }],
        },
        {
          name: 'docs',
          fullName: 'acme/docs',
        },
      ],
    },
    { branchesMax: 2, commitsPerBranch: 1 },
  )

  assert.equal(snapshot.kind, 'projects')
  assert.equal(snapshot.repo.owner, 'acme')
  assert.equal(snapshot.repo.name, 'Acme Studio')
  assert.equal(snapshot.repo.url, 'https://github.com/acme')
  assert.equal(snapshot.branches.length, 2)
  assert.equal(snapshot.branches[0].name, 'app')
  assert.equal(snapshot.branches[0].path, 'C:\\proyectos\\app')
  assert.equal(snapshot.branches[0].commits.length, 1)
  assert.deepEqual(snapshot.branches[0].commits[0], {
    sha: 'abcdef123456',
    shortSha: 'abcdef1',
    message: 'Primera línea',
    author: 'Ada',
    date: '2026-01-01T00:00:00Z',
    url: 'https://github.com/acme/app/commit/abcdef123456',
  })
  assert.equal(snapshot.fetchedAt, Date.parse('2026-03-04T05:06:07Z'))
})

test('splitReposIntoStars reparte por el tamaño indicado', () => {
  const repos = Array.from({ length: 7 }, (_, index) => ({ id: index }))

  assert.deepEqual(splitReposIntoStars(repos, 3), [
    [repos[0], repos[1], repos[2]],
    [repos[3], repos[4], repos[5]],
    [repos[6]],
  ])
  assert.deepEqual(splitReposIntoStars([], 20), [])
})

test('buildProfileSnapshot agrupa proyectos, enlaza commits y conserva privados', () => {
  const repos = [
    {
      full_name: 'acme/app',
      name: 'app',
      html_url: 'https://github.com/acme/app',
      default_branch: 'main',
      private: true,
      pushed_at: '2026-01-01T00:00:00Z',
      stargazers_count: 5,
    },
    {
      full_name: 'acme/web',
      name: 'web',
      default_branch: 'develop',
      fork: true,
    },
    {
      full_name: 'acme/docs',
      name: 'docs',
    },
  ]

  const snapshot = buildProfileSnapshot({
    user: 'acme',
    profile: {
      login: 'acme',
      name: 'Acme',
      html_url: 'https://github.com/acme',
      public_repos: 3,
      followers: 9,
    },
    repos,
    commitsByRepo: { 'acme/app': [{ sha: 'abc' }] },
    reposPerStar: 2,
  })

  assert.equal(snapshot.kind, 'profile')
  assert.equal(snapshot.repo.name, 'Acme')
  assert.equal(snapshot.groups.length, 2)
  assert.equal(snapshot.groups[0].label, 'Estrella 1–2')
  assert.equal(snapshot.groups[1].label, 'Estrella 3')
  assert.equal(snapshot.branches.length, 3)
  assert.equal(snapshot.branches[0].private, true)
  assert.deepEqual(snapshot.branches[0].commits, [{ sha: 'abc' }])
  assert.equal(snapshot.branches[2].groupIndex, 1)
  assert.equal(snapshot.branches[2].groupSlot, 0)
  assert.equal(snapshot.profileInfo.followers, 9)
})
