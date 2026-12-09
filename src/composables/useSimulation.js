import { onScopeDispose, reactive, ref, shallowRef } from 'vue'
import { ROOT_HUE, branchHue, hashString, normalizeHue } from '../lib/colors'

const ROOT_RADIUS = 46
const BRANCH_RADIUS = 25
const ENTRY_MS = 900
const EXIT_MS = 600
const REPULSION = 900
const SPRING = 0.006
const GRAVITY = 0.0011
const DAMPING = 0.93
const MAX_ACCEL = 2.8
const MAX_SPEED = 18
const FIXED_STEP = 1000 / 60
const GRID_THRESHOLD = 150
const GRID_CELL = 140

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function easeOutCubic(t) {
  const inverse = 1 - t
  return 1 - inverse * inverse * inverse
}

export function entryProgress(node, now) {
  return clamp((now - node.appearAt) / ENTRY_MS, 0, 1)
}

export function entryEase(node, now) {
  return easeOutCubic(entryProgress(node, now))
}

export function exitProgress(node, now) {
  if (!node.exiting) return 0
  return clamp((now - node.exitAt) / EXIT_MS, 0, 1)
}

export function nodePulse(node, now, speed = 1, reduced = false) {
  const amplitude = reduced ? 0.035 : 0.08
  return 1 + Math.sin((now / 700) * speed + node.phase) * amplitude
}

function commitRadius(index, count) {
  const ratio = count <= 1 ? 0 : index / (count - 1)
  return Math.max(7, 12 - ratio * 5)
}

function variationHue(base, id, spread = 12) {
  const unit = (hashString(id) % 1000) / 999
  return normalizeHue(base + (unit * 2 - 1) * spread)
}

function restForPair(a, b) {
  if (a.type === 'group' || b.type === 'group') return 124
  if (a.type === 'root' || b.type === 'root') return 172
  if (a.type === 'branch' || b.type === 'branch') return 26
  const unit = (hashString(`${a.id}|${b.id}`) % 1000) / 999
  return 21 + unit * 7
}

function pairKey(aId, bId) {
  return aId < bId ? `${aId}|${bId}` : `${bId}|${aId}`
}

export function useSimulation(settings) {
  const nodes = []
  const links = []
  const nodeById = new Map()
  const linkById = new Map()
  const stats = reactive({ branches: 0, commits: 0, maxDepth: 0 })
  const legend = shallowRef([])
  const reducedMotion = ref(false)

  const viewport = {
    width: 0,
    height: 0,
    centerX: 0,
    centerY: 0,
    restScale: 1,
    nodeScale: 1,
  }

  const grid = {
    cell: GRID_CELL,
    columns: 0,
    rows: 0,
    buckets: [],
  }

  let lastTime = 0
  let accumulator = 0
  let currentRepo = ''
  let disposed = false

  if (typeof window !== 'undefined') {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    reducedMotion.value = query.matches
    const onChange = (event) => {
      reducedMotion.value = event.matches
    }
    if (query.addEventListener) query.addEventListener('change', onChange)
    else if (query.addListener) query.addListener(onChange)
    onScopeDispose(() => {
      if (query.removeEventListener) query.removeEventListener('change', onChange)
      else if (query.removeListener) query.removeListener(onChange)
    })
  }

  function setViewport(width, height) {
    const previousCenterX = viewport.centerX
    const previousCenterY = viewport.centerY
    viewport.width = Math.max(1, width)
    viewport.height = Math.max(1, height)
    viewport.centerX = viewport.width / 2
    viewport.centerY = viewport.height / 2
    const area = viewport.width * viewport.height
    viewport.restScale = clamp(Math.sqrt(area / (1920 * 1080)), 0.62, 1.35)
    viewport.nodeScale = clamp(Math.sqrt(area / (1920 * 1080)), 0.82, 1.75)

    if (previousCenterX && nodes.length) {
      const deltaX = viewport.centerX - previousCenterX
      const deltaY = viewport.centerY - previousCenterY
      if (deltaX || deltaY) {
        for (const node of nodes) {
          node.x += deltaX
          node.y += deltaY
        }
      }
    }
    for (const node of nodes) {
      if (node.baseRadius) node.radius = node.baseRadius * viewport.nodeScale
    }
  }

  setViewport(
    typeof window === 'undefined' ? 1920 : window.innerWidth,
    typeof window === 'undefined' ? 1080 : window.innerHeight,
  )

  function createNode(definition, now, ordinal) {
    const idSeed = hashString(definition.id)
    const angle = ((idSeed % 360) / 360) * Math.PI * 2 + ordinal * 0.618
    const dispersion = definition.type === 'root' ? 0 : 14 + (idSeed % 97)
    const isRoot = definition.type === 'root'
    return {
      ...definition,
      radius: definition.radius * viewport.nodeScale,
      baseRadius: definition.radius,
      x: viewport.centerX + (isRoot ? 0 : Math.cos(angle) * dispersion),
      y: viewport.centerY + (isRoot ? 0 : Math.sin(angle) * dispersion),
      vx: isRoot ? 0 : Math.cos(angle) * (0.4 + ((idSeed >> 8) % 100) / 100),
      vy: isRoot ? 0 : Math.sin(angle) * (0.4 + ((idSeed >> 16) % 100) / 100),
      ax: 0,
      ay: 0,
      phase: ((idSeed >> 4) % 1000) / 1000 * Math.PI * 2,
      appearAt: now + (isRoot ? 0 : Math.min(760, ordinal * 24)),
      exiting: false,
      exitAt: 0,
    }
  }

  function clearAll() {
    nodes.length = 0
    links.length = 0
    nodeById.clear()
    linkById.clear()
  }

  function syncSnapshot(snapshot, now = performance.now()) {
    if (disposed || !snapshot?.repo) return

    if (currentRepo && snapshot.repo.fullName !== currentRepo) {
      clearAll()
    }
    currentRepo = snapshot.repo.fullName

    const desiredNodes = new Map()
    const desiredLinks = new Map()

    desiredNodes.set('root', {
      id: 'root',
      type: 'root',
      label: snapshot.repo.fullName,
      url: snapshot.repo.url,
      hue: ROOT_HUE,
      radius: ROOT_RADIUS,
      message: '',
      author: '',
      date: '',
      sha: '',
      branch: '',
    })

    let ordinal = 0
    const uniqueCommits = new Set()
    const groupList = Array.isArray(snapshot.groups) ? snapshot.groups : []
    const multiStar = groupList.length > 1
    const allBranches = snapshot.branches ?? []
    const totalBranches = Math.max(1, allBranches.length)

    function groupNodeId(groupIndex) {
      const safeIndex =
        groupIndex >= 0 && groupIndex < groupList.length ? groupIndex : 0
      return `group:${groupList[safeIndex]?.id ?? safeIndex}`
    }

    if (multiStar) {
      groupList.forEach((group, groupIndex) => {
        const groupId = groupNodeId(groupIndex)
        desiredNodes.set(groupId, {
          id: groupId,
          type: 'group',
          label: group.label || `Estrella ${groupIndex + 1}`,
          url: snapshot.repo.url,
          hue: group.hue ?? branchHue(groupIndex + 2),
          radius: 20,
          message: '',
          author: '',
          date: '',
          sha: '',
          branch: '',
          groupIndex,
          sectorAngle: -Math.PI / 2 + (groupIndex / groupList.length) * Math.PI * 2,
          radialFactor: 0.55,
          depth: 0,
        })

        desiredLinks.set(pairKey('root', groupId), {
          key: pairKey('root', groupId),
          aId: 'root',
          bId: groupId,
          baseRest: 124,
        })
      })
    }

    allBranches.forEach((branch, branchIndex) => {
      const hue = branchHue(branchIndex)
      const branchKey = branch.fullName || branch.name
      const branchId = `branch:${branchKey}`
      const rawGroupIndex = Number.isInteger(branch.groupIndex) ? branch.groupIndex : 0
      const groupIndex =
        rawGroupIndex >= 0 && rawGroupIndex < groupList.length ? rawGroupIndex : 0
      const parentId = multiStar ? groupNodeId(groupIndex) : 'root'

      let sectorAngle
      if (multiStar) {
        const group = groupList[groupIndex]
        const sectorBase =
          -Math.PI / 2 + (groupIndex / groupList.length) * Math.PI * 2
        const sectorSpan = ((Math.PI * 2) / groupList.length) * 0.58
        const size = Math.max(1, group?.count || branch.groupCount || 1)
        const slot = Number.isInteger(branch.groupSlot) ? branch.groupSlot : 0
        const offset = size <= 1 ? 0 : (slot / (size - 1) - 0.5) * sectorSpan
        sectorAngle = sectorBase + offset
      } else {
        sectorAngle = -Math.PI / 2 + (branchIndex / totalBranches) * Math.PI * 2
      }

      desiredNodes.set(branchId, {
        id: branchId,
        type: 'branch',
        label: branch.name,
        url: branch.url,
        path: branch.path || '',
        hue,
        radius: BRANCH_RADIUS,
        message: '',
        author: '',
        date: '',
        sha: '',
        branch: branch.name,
        branchIndex,
        groupIndex,
        sectorAngle,
        depth: 0,
      })

      desiredLinks.set(pairKey(parentId, branchId), {
        key: pairKey(parentId, branchId),
        aId: parentId,
        bId: branchId,
        baseRest: multiStar ? 124 : 172,
      })

      let previousId = branchId
      const commits = branch.commits ?? []
      commits.forEach((commit, commitIndex) => {
        const commitId = `commit:${commit.sha || `${branchKey}:${commitIndex}`}`
        uniqueCommits.add(commitId)

        if (!desiredNodes.has(commitId)) {
          desiredNodes.set(commitId, {
            id: commitId,
            type: 'commit',
            label: '',
            url: commit.url,
            path: branch.path || '',
            hue: variationHue(hue, commitId),
            radius: commitRadius(commitIndex, commits.length),
            message: commit.message,
            author: commit.author,
            date: commit.date,
            sha: commit.sha,
            branch: branch.name,
            shortSha: commit.shortSha,
            branchIndex,
            groupIndex,
            sectorAngle,
            depth: commitIndex + 1,
          })
        }

        const first = nodeById.get(previousId) ?? desiredNodes.get(previousId)
        const second = nodeById.get(commitId) ?? desiredNodes.get(commitId)
        const baseRest = restForPair(first, second)
        desiredLinks.set(pairKey(previousId, commitId), {
          key: pairKey(previousId, commitId),
          aId: previousId,
          bId: commitId,
          baseRest,
        })
        previousId = commitId
      })
    })

    // Nodos nuevos: nacen cerca del centro y la física los reparte.
    const existingIds = new Set()
    for (const [id, definition] of desiredNodes) {
      existingIds.add(id)
      const existing = nodeById.get(id)
      if (existing) {
        existing.label = definition.label
        existing.url = definition.url
        existing.path = definition.path
        existing.message = definition.message
        existing.author = definition.author
        existing.date = definition.date
        existing.sha = definition.sha
        existing.branch = definition.branch
        existing.shortSha = definition.shortSha
        existing.baseRadius = definition.radius
        existing.radius = definition.radius * viewport.nodeScale
        if (existing.branchIndex === undefined) existing.branchIndex = definition.branchIndex
        if (existing.depth === undefined) existing.depth = definition.depth
        if (definition.sectorAngle !== undefined) {
          existing.sectorAngle = definition.sectorAngle
        }
        if (definition.groupIndex !== undefined) {
          existing.groupIndex = definition.groupIndex
        }
        if (definition.radialFactor !== undefined) {
          existing.radialFactor = definition.radialFactor
        }
        if (existing.exiting) {
          existing.exiting = false
          existing.exitAt = 0
        }
        if (existing.type !== definition.type) {
          existing.type = definition.type
          existing.hue = definition.hue
        }
        continue
      }

      const node = createNode(definition, now, ordinal)
      ordinal += 1
      nodes.push(node)
      nodeById.set(id, node)
    }

    // Los que ya no están en la nueva foto se despiden suavemente.
    for (const node of nodes) {
      if (!existingIds.has(node.id) && !node.exiting) {
        node.exiting = true
        node.exitAt = now
      }
    }

    for (const link of links) link.found = false
    for (const definition of desiredLinks.values()) {
      const source = nodeById.get(definition.aId)
      const target = nodeById.get(definition.bId)
      if (!source || !target) continue
      const existing = linkById.get(definition.key)
      if (existing) {
        existing.found = true
        existing.retiredAt = 0
        existing.baseRest = definition.baseRest
      } else {
        const link = {
          ...definition,
          a: source,
          b: target,
          phase: Math.random() * Math.PI * 2,
          bornAt: now,
          retiredAt: 0,
          found: true,
        }
        links.push(link)
        linkById.set(definition.key, link)
      }
    }
    for (const link of links) {
      if (!link.found && !link.retiredAt) link.retiredAt = now
    }

    stats.branches = allBranches.length
    stats.commits = uniqueCommits.size
    stats.maxDepth = Math.max(
      1,
      ...allBranches.map((branch) => branch.commits?.length ?? 0),
    )

    const branchEntries = allBranches.map((branch, index) => ({
      name: branch.name,
      hue: branchHue(index),
      url: branch.url,
      groupIndex: Number.isInteger(branch.groupIndex) ? branch.groupIndex : 0,
    }))

    if (multiStar) {
      const items = []
      groupList.forEach((group, groupIndex) => {
        const grouped = branchEntries.filter(
          (entry) => entry.groupIndex === groupIndex,
        )
        if (!grouped.length) return
        items.push({
          name: group.label || `Estrella ${groupIndex + 1}`,
          hue: group.hue ?? branchHue(groupIndex + 2),
          heading: true,
        })
        for (const entry of grouped) {
          items.push({ name: entry.name, hue: entry.hue, url: entry.url })
        }
      })
      legend.value = items
    } else {
      legend.value = branchEntries
    }
  }

  function ensureGrid() {
    const columns = Math.max(1, Math.ceil(viewport.width / grid.cell) + 1)
    const rows = Math.max(1, Math.ceil(viewport.height / grid.cell) + 1)
    if (grid.columns !== columns || grid.rows !== rows) {
      grid.columns = columns
      grid.rows = rows
      grid.buckets = Array.from({ length: columns * rows }, () => [])
    } else {
      for (const bucket of grid.buckets) bucket.length = 0
    }
  }

  function applyRepulsion(a, b) {
    let dx = b.x - a.x
    let dy = b.y - a.y
    let distanceSquared = dx * dx + dy * dy
    if (distanceSquared < 1) {
      dx = (Math.random() - 0.5) * 2
      dy = (Math.random() - 0.5) * 2
      distanceSquared = dx * dx + dy * dy + 1
    }
    const distance = Math.sqrt(distanceSquared)
    // Dentro de una misma cadena la repulsión se atenúa: la longitud de los
    // enlaces ya decide la separación y así las ramas no se enroscan.
    const sameBranch =
      a.branchIndex !== undefined && a.branchIndex === b.branchIndex
    const force = (REPULSION * (sameBranch ? 0.28 : 1)) / (distanceSquared + 40)
    const fx = (dx / distance) * force
    const fy = (dy / distance) * force
    a.ax -= fx
    a.ay -= fy
    b.ax += fx
    b.ay += fy
  }

  function applyRepulsionAll() {
    const count = nodes.length
    if (count > GRID_THRESHOLD) {
      ensureGrid()
      for (let index = 0; index < count; index += 1) {
        const node = nodes[index]
        const column = clamp(Math.floor(node.x / grid.cell), 0, grid.columns - 1)
        const row = clamp(Math.floor(node.y / grid.cell), 0, grid.rows - 1)
        grid.buckets[row * grid.columns + column].push(index)
      }

      for (let index = 0; index < count; index += 1) {
        const node = nodes[index]
        const column = clamp(Math.floor(node.x / grid.cell), 0, grid.columns - 1)
        const row = clamp(Math.floor(node.y / grid.cell), 0, grid.rows - 1)
        for (let rowOffset = -1; rowOffset <= 1; rowOffset += 1) {
          const neighbourRow = row + rowOffset
          if (neighbourRow < 0 || neighbourRow >= grid.rows) continue
          for (let columnOffset = -1; columnOffset <= 1; columnOffset += 1) {
            const neighbourColumn = column + columnOffset
            if (neighbourColumn < 0 || neighbourColumn >= grid.columns) continue
            const bucket = grid.buckets[neighbourRow * grid.columns + neighbourColumn]
            for (const otherIndex of bucket) {
              if (otherIndex > index) applyRepulsion(node, nodes[otherIndex])
            }
          }
        }
      }
      return
    }

    for (let first = 0; first < count; first += 1) {
      for (let second = first + 1; second < count; second += 1) {
        applyRepulsion(nodes[first], nodes[second])
      }
    }
  }

  function step(now) {
    const count = nodes.length
    if (!count) return

    for (const node of nodes) {
      node.ax = 0
      node.ay = 0
    }

    applyRepulsionAll()

    const restScale = viewport.restScale
    for (const link of links) {
      const source = link.a
      const target = link.b
      if (!source || !target) continue
      const dx = target.x - source.x
      const dy = target.y - source.y
      const distance = Math.hypot(dx, dy) || 0.001
      const restLength = link.baseRest * restScale
      const force = (distance - restLength) * SPRING
      const fx = (dx / distance) * force
      const fy = (dy / distance) * force
      source.ax += fx
      source.ay += fy
      target.ax -= fx
      target.ay -= fy
    }

    const speed = settings.speed || 1
    const driftAmplitude = reducedMotion.value ? 0.0125 : 0.05
    const limitX = viewport.width * 0.46
    const limitY = viewport.height * 0.44
    const maxDepth = Math.max(1, stats.maxDepth)
    // La galaxia es elíptica: aprovecha el ancho extra de las pantallas
    // panorámicas sin salirse por arriba ni por abajo.
    const armX = viewport.width * 0.34
    const armY = viewport.height * 0.34
    const baseX = armX * 0.42
    const baseY = armY * 0.42

    for (const node of nodes) {
      node.ax += (viewport.centerX - node.x) * GRAVITY
      node.ay += (viewport.centerY - node.y) * GRAVITY

      // Cada rama ocupa un sector y sus commits se enroscan en espiral hacia
      // fuera. En los perfiles con muchas estrellas, las ramas de cada
      // estrella comparten un sector más estrecho para que se lean como
      // constelaciones separadas. La fuerza es suave: la deriva y la
      // repulsión conservan el movimiento orgánico.
      if (node.sectorAngle !== undefined) {
        const progress = clamp((node.depth || 0) / maxDepth, 0, 1)
        const desiredAngle = node.sectorAngle + progress * 0.9
        const radialFactor = node.radialFactor ?? 1
        const targetX =
          viewport.centerX +
          Math.cos(desiredAngle) *
            (baseX + (armX - baseX) * progress) *
            radialFactor
        const targetY =
          viewport.centerY +
          Math.sin(desiredAngle) *
            (baseY + (armY - baseY) * progress) *
            radialFactor
        const sectorStrength =
          node.type === 'group' ? 0.006 : node.type === 'branch' ? 0.005 : 0.0042
        node.ax += (targetX - node.x) * sectorStrength
        node.ay += (targetY - node.y) * sectorStrength
      }

      node.ax += Math.sin((now / 1900) * speed + node.phase) * driftAmplitude
      node.ay += Math.cos((now / 2300) * speed + node.phase * 1.3) * driftAmplitude

      const offsetX = node.x - viewport.centerX
      const offsetY = node.y - viewport.centerY
      const overflowX = Math.abs(offsetX) - limitX
      const overflowY = Math.abs(offsetY) - limitY
      if (overflowX > 0) node.ax -= Math.sign(offsetX) * overflowX * 0.018
      if (overflowY > 0) node.ay -= Math.sign(offsetY) * overflowY * 0.018

      const acceleration = Math.hypot(node.ax, node.ay)
      if (acceleration > MAX_ACCEL) {
        const factor = MAX_ACCEL / acceleration
        node.ax *= factor
        node.ay *= factor
      }

      node.vx = (node.vx + node.ax) * DAMPING
      node.vy = (node.vy + node.ay) * DAMPING

      if (node.type === 'root') {
        node.vx *= 0.5
        node.vy *= 0.5
      }

      const velocity = Math.hypot(node.vx, node.vy)
      if (velocity > MAX_SPEED) {
        const factor = MAX_SPEED / velocity
        node.vx *= factor
        node.vy *= factor
      }

      node.x += node.vx
      node.y += node.vy
    }
  }

  function prune(now) {
    for (let index = nodes.length - 1; index >= 0; index -= 1) {
      const node = nodes[index]
      if (node.exiting && now - node.exitAt >= EXIT_MS) {
        nodeById.delete(node.id)
        nodes.splice(index, 1)
      }
    }
    for (let index = links.length - 1; index >= 0; index -= 1) {
      const link = links[index]
      const missing = !nodeById.has(link.aId) || !nodeById.has(link.bId)
      const retired = link.retiredAt && now - link.retiredAt >= EXIT_MS
      if (missing || retired) {
        linkById.delete(link.key)
        links.splice(index, 1)
      }
    }
  }

  function update(now = performance.now()) {
    if (disposed) return
    if (!lastTime) lastTime = now
    const delta = Math.min(100, Math.max(0, now - lastTime))
    lastTime = now
    accumulator += delta

    let steps = 0
    while (accumulator >= FIXED_STEP && steps < 4) {
      step(now)
      accumulator -= FIXED_STEP
      steps += 1
    }
    if (steps === 4) accumulator = 0
    prune(now)
  }

  function resetClock(now = performance.now()) {
    lastTime = now
    accumulator = 0
  }

  function hitTest(x, y, now, hoveredId = null) {
    for (let index = nodes.length - 1; index >= 0; index -= 1) {
      const node = nodes[index]
      if (node.exiting) continue
      if (entryProgress(node, now) < 0.18) continue
      const pulse = nodePulse(node, now, settings.speed || 1, reducedMotion.value)
      const grow = node.id === hoveredId ? 1.35 : 1
      const radius = node.radius * pulse * grow
      if (Math.hypot(x - node.x, y - node.y) < radius * 1.8 + 6) return node
    }
    return null
  }

  onScopeDispose(() => {
    disposed = true
    clearAll()
  })

  return {
    nodes,
    links,
    stats,
    legend,
    reducedMotion,
    viewport,
    setViewport,
    syncSnapshot,
    update,
    resetClock,
    hitTest,
  }
}
