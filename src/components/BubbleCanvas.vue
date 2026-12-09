<template>
  <div ref="stageRef" class="bubble-stage">
    <canvas
      ref="canvasRef"
      class="bubble-canvas"
      role="img"
      aria-label="Grafo animado del repositorio. Haz clic en un proyecto para abrirlo en GitHub y en VS Code."
    />
    <div class="bubble-stage__vignette" aria-hidden="true" />
    <Tooltip :commit="hoverCommit" :x="tooltip.x" :y="tooltip.y" />
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import Tooltip from './Tooltip.vue'
import { BubbleSprites, SPRITE_BASE_RADIUS, SPRITE_SIZE } from '../lib/bubbleSprites'
import { entryEase, exitProgress, nodePulse } from '../composables/useSimulation'
import { hsla } from '../lib/colors'
import { vscodeFolderUrl } from '../lib/externalLinks'

const props = defineProps({
  simulation: { type: Object, required: true },
  settings: { type: Object, required: true },
})

const stageRef = ref(null)
const canvasRef = ref(null)
const hoverCommit = shallowRef(null)
const tooltip = reactive({ x: 0, y: 0 })

const sprites = new BubbleSprites()
const stars = []

const MAX_CANVAS_PIXELS = 36_000_000

let canvas = null
let context = null
let resizeObserver = null
let animationFrame = 0
let running = false
let visible = true
let width = 0
let height = 0
let dpr = 1
let maxTexture = 0
let qualityScale = 1
let measuredFrames = 0
let measuredStart = 0
let lowWindows = 0
let highWindows = 0
let lastQualityChange = 0
let upscaleBlockedUntil = 0
let lastRender = 0
let hoveredId = null
const camera = { scale: 1, target: 1 }

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/**
 * Consulta una sola vez el tamaño máximo de textura que acepta la GPU. Se usa
 * para no crear un canvas que el navegador tenga que reescalar o descartar.
 */
function getMaxTextureSize() {
  if (maxTexture) return maxTexture
  try {
    const probe = document.createElement('canvas')
    const gl = probe.getContext('webgl2') || probe.getContext('webgl')
    maxTexture = Math.max(2048, Number(gl?.getParameter(gl.MAX_TEXTURE_SIZE)) || 8192)
    gl?.getExtension?.('WEBGL_lose_context')?.loseContext?.()
  } catch {
    maxTexture = 8192
  }
  return maxTexture
}

function computeDpr(cssWidth, cssHeight) {
  const requested = Number(props.settings.renderScale) || 2
  const device = window.devicePixelRatio || 1
  const base = Math.min(3, Math.max(requested, device))
  const quality = props.settings.adaptiveQuality === false ? 1 : qualityScale
  let next = base * quality

  const max = getMaxTextureSize()
  next = Math.min(next, max / cssWidth, max / cssHeight)
  next = Math.min(next, Math.sqrt(MAX_CANVAS_PIXELS / (cssWidth * cssHeight)))
  return Math.max(1, Math.min(3, next))
}

function updateCamera(now) {
  const marginSide = clamp(width * 0.035, 26, 80)
  const marginTop = clamp(height * 0.055, 28, 64)
  const marginBottom = clamp(height * 0.11, 52, 130)
  const speed = props.settings.speed || 1
  const reduced = props.simulation.reducedMotion.value

  let maxLeft = 1
  let maxRight = 1
  let maxUp = 1
  let maxDown = 1

  for (const node of props.simulation.nodes) {
    if (node.exiting) continue
    if (entryEase(node, now) < 0.05) continue
    const pulse = nodePulse(node, now, speed, reduced)
    const halo = node.radius * 2.8 * pulse
    const extra = node.type === 'root' ? 26 : node.type === 'branch' ? 18 : 4
    const radius = halo + extra
    maxLeft = Math.max(maxLeft, width / 2 - node.x + radius)
    maxRight = Math.max(maxRight, node.x - width / 2 + radius)
    maxUp = Math.max(maxUp, height / 2 - node.y + radius)
    maxDown = Math.max(maxDown, node.y - height / 2 + radius)
  }

  const scaleLeft = (width / 2 - marginSide) / maxLeft
  const scaleRight = (width / 2 - marginSide) / maxRight
  const scaleTop = (height / 2 - marginTop) / maxUp
  const scaleBottom = (height / 2 - marginBottom) / maxDown
  const target = clamp(Math.min(1.35, scaleLeft, scaleRight, scaleTop, scaleBottom), 0.22, 1.35)

  camera.target = target
  const smoothing = reduced ? 0.16 : 0.075
  camera.scale += (target - camera.scale) * smoothing
}

function applyCamera() {
  context.translate(width / 2, height / 2)
  context.scale(camera.scale, camera.scale)
  context.translate(-width / 2, -height / 2)
}

function screenToWorld(x, y) {
  return {
    x: (x - width / 2) / camera.scale + width / 2,
    y: (y - height / 2) / camera.scale + height / 2,
  }
}

function createStars() {
  stars.length = 0
  for (let index = 0; index < 190; index += 1) {
    const bright = index % 23 === 0
    stars.push({
      x: Math.random(),
      y: Math.random(),
      size: bright ? 1.5 + Math.random() * 0.8 : 0.5 + Math.random() * 0.9,
      alpha: bright ? 0.45 + Math.random() * 0.3 : 0.12 + Math.random() * 0.35,
      phase: Math.random() * Math.PI * 2,
      speed: 0.00025 + Math.random() * 0.0009,
    })
  }
}

function resize() {
  if (!canvas) return
  const nextWidth = Math.max(1, window.innerWidth)
  const nextHeight = Math.max(1, window.innerHeight)
  // La escala de render es un mínimo: nunca bajamos de la densidad real de la
  // pantalla. La calidad adaptativa puede reducirla si el equipo va lento, y
  // el tamaño de textura de la GPU marca el techo absoluto.
  const nextDpr = computeDpr(nextWidth, nextHeight)
  if (nextWidth === width && nextHeight === height && nextDpr === dpr) return

  width = nextWidth
  height = nextHeight
  dpr = nextDpr
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  canvas.style.width = `${width}px`
  canvas.style.height = `${height}px`
  context.setTransform(dpr, 0, 0, dpr, 0, 0)
  props.simulation.setViewport(width, height)
}

function resetAdaptive() {
  measuredFrames = 0
  measuredStart = 0
  lowWindows = 0
  highWindows = 0
  lastQualityChange = 0
  upscaleBlockedUntil = 0
}

/**
 * Mide los fotogramas realmente dibujados. Si el equipo no llega al objetivo
 * durante dos ventanas seguidas, baja la resolución interna en pasos de 0,25×.
 * Cuando sobra rendimiento, la recupera poco a poco para evitar oscilaciones.
 */
function updateAdaptive(now, targetFps) {
  if (props.settings.adaptiveQuality === false || document.hidden) return

  if (!measuredStart) {
    measuredStart = now
    measuredFrames = 0
    return
  }

  measuredFrames += 1
  const elapsed = now - measuredStart
  if (elapsed < 1200) return

  const fps = (measuredFrames * 1000) / elapsed
  measuredStart = now
  measuredFrames = 0

  if (now - lastQualityChange < 2500) return

  const low = targetFps * 0.72
  const high = targetFps * 0.92

  if (fps < low) {
    lowWindows += 1
    highWindows = 0
    if (lowWindows >= 2 && qualityScale > 0.5) {
      qualityScale = Math.max(0.5, qualityScale - 0.25)
      lowWindows = 0
      lastQualityChange = now
      // Tras un bajón, deja pasar un rato antes de intentar recuperar la
      // resolución. Así una escena exigente no provoca sube y baja continuos.
      upscaleBlockedUntil = now + 12_000
      resize()
    }
  } else if (fps > high && now > upscaleBlockedUntil) {
    highWindows += 1
    lowWindows = 0
    if (highWindows >= 4 && qualityScale < 1) {
      qualityScale = Math.min(1, qualityScale + 0.25)
      highWindows = 0
      lastQualityChange = now
      resize()
    }
  } else {
    lowWindows = 0
    highWindows = 0
  }
}

function drawStars(now, reduced) {
  context.globalCompositeOperation = 'source-over'
  context.fillStyle = '#cfd9ff'
  for (const star of stars) {
    const twinkle = reduced ? 1 : 0.55 + 0.45 * Math.sin(now * star.speed + star.phase)
    const alpha = star.alpha * twinkle
    if (alpha <= 0.01) continue
    context.globalAlpha = alpha
    const x = star.x * width
    const y = star.y * height
    context.fillRect(x, y, star.size, star.size)
  }
  context.globalAlpha = 1
}

function drawLinks(now) {
  const speed = props.settings.speed || 1
  const reduced = props.simulation.reducedMotion.value
  context.globalCompositeOperation = 'lighter'
  context.lineWidth = 1 / camera.scale
  context.lineCap = 'round'

  for (const link of props.simulation.links) {
    const source = link.a
    const target = link.b
    if (!source || !target) continue

    const entry = Math.min(entryEase(source, now), entryEase(target, now))
    if (entry <= 0.02) continue
    const exit = Math.max(exitProgress(source, now), exitProgress(target, now))
    const born = Math.min(1, Math.max(0, (now - link.bornAt) / 500))
    const retired = link.retiredAt
      ? 1 - Math.min(1, Math.max(0, (now - link.retiredAt) / 600))
      : 1
    const alpha = entry * (1 - exit) * born * retired
    if (alpha <= 0.01) continue

    if (!link.colorA) {
      link.colorA = hsla(source.hue, 90, 62, 1)
      link.colorB = hsla(target.hue, 90, 62, 1)
      link.phase = link.phase ?? Math.random() * Math.PI * 2
    }

    const dx = target.x - source.x
    const dy = target.y - source.y
    const length = Math.hypot(dx, dy) || 1
    const curveAmplitude = Math.min(9, 3 + length * 0.012) * (reduced ? 0.15 : 1)
    const curve = Math.sin((now / 1300) * speed + link.phase) * curveAmplitude
    const middleX = (source.x + target.x) / 2 - (dy / length) * curve
    const middleY = (source.y + target.y) / 2 + (dx / length) * curve

    const gradient = context.createLinearGradient(source.x, source.y, target.x, target.y)
    gradient.addColorStop(0, link.colorA)
    gradient.addColorStop(1, link.colorB)

    context.globalAlpha = alpha * 0.35
    context.strokeStyle = gradient
    context.beginPath()
    context.moveTo(source.x, source.y)
    context.quadraticCurveTo(middleX, middleY, target.x, target.y)
    context.stroke()
  }
  context.globalAlpha = 1
}

function drawHoverGlow(node, now, entry, alive, pulse, grow, brightness, reduced) {
  const breathe = reduced ? 1 : 1 + 0.05 * Math.sin(now / 240)
  const radius = node.radius * pulse * grow * 3.6 * breathe
  if (radius <= 0.5) return

  const gradient = context.createRadialGradient(node.x, node.y, 0, node.x, node.y, radius)
  gradient.addColorStop(0, hsla(node.hue, 95, 74, 0.75))
  gradient.addColorStop(0.3, hsla(node.hue, 92, 62, 0.32))
  gradient.addColorStop(0.68, hsla(node.hue, 90, 54, 0.08))
  gradient.addColorStop(1, hsla(node.hue, 90, 52, 0))

  context.globalAlpha =
    Math.min(1, 0.8 * Math.max(0.4, brightness)) * entry * alive
  context.fillStyle = gradient
  context.beginPath()
  context.arc(node.x, node.y, radius, 0, Math.PI * 2)
  context.fill()
}

function drawNodes(now) {
  const speed = props.settings.speed || 1
  const brightness = props.settings.glow ?? 1
  const reduced = props.simulation.reducedMotion.value

  context.globalCompositeOperation = 'lighter'
  for (const node of props.simulation.nodes) {
    const entry = entryEase(node, now)
    if (entry <= 0.01) continue
    const exit = exitProgress(node, now)
    const alive = 1 - exit
    if (alive <= 0.01) continue

    const hovered = hoveredId === node.id
    const pulse = nodePulse(node, now, speed, reduced)
    const grow = hovered ? 1.35 : 1
    const scale = entry * (0.18 + 0.82 * alive) * pulse * grow
    const size = SPRITE_SIZE * (node.radius / SPRITE_BASE_RADIUS) * scale
    const sprite = sprites.get(node.hue)
    const alpha = Math.min(1, entry * alive * brightness)

    if (hovered) {
      drawHoverGlow(node, now, entry, alive, pulse, grow, brightness, reduced)
    }

    context.globalAlpha = alpha
    context.drawImage(sprite, node.x - size / 2, node.y - size / 2, size, size)

    if (brightness > 1.04) {
      const outerSize = size * 1.32
      context.globalAlpha = Math.min(0.55, (brightness - 1) * 0.4 * entry * alive)
      context.drawImage(
        sprite,
        node.x - outerSize / 2,
        node.y - outerSize / 2,
        outerSize,
        outerSize,
      )
    }

    if (hovered) {
      const ringRadius = node.radius * pulse * grow * 1.48
      context.globalAlpha = 0.32 * alive
      context.strokeStyle = hsla(node.hue, 90, 76, 0.9)
      context.lineWidth = 1 / camera.scale
      context.beginPath()
      context.arc(node.x, node.y, ringRadius, 0, Math.PI * 2)
      context.stroke()
    }
  }
  context.globalAlpha = 1
}

function truncate(text, maxLength) {
  if (!text || text.length <= maxLength) return text
  return `${text.slice(0, maxLength - 1).trimEnd()}…`
}

function drawLabels(now) {
  if (props.settings.showLabels === false) return
  const speed = props.settings.speed || 1
  const reduced = props.simulation.reducedMotion.value
  const labelScale = props.simulation.viewport.nodeScale || 1
  context.globalCompositeOperation = 'source-over'
  context.textAlign = 'center'
  context.textBaseline = 'top'

  for (const node of props.simulation.nodes) {
    if (node.type !== 'root' && node.type !== 'branch') continue
    const entry = entryEase(node, now)
    const exit = exitProgress(node, now)
    const alpha = entry * (1 - exit)
    if (alpha <= 0.2) continue

    const root = node.type === 'root'
    if (!root && camera.scale < 0.55) continue
    const pulse = nodePulse(node, now, speed, reduced)
    const screenX = (node.x - width / 2) * camera.scale + width / 2
    const screenY =
      (node.y - height / 2) * camera.scale +
      height / 2 +
      node.radius * camera.scale * pulse +
      (root ? 16 : 12)
    const label = truncate(node.label, root ? 38 : 28)

    context.globalAlpha = alpha * (root ? 0.96 : 0.9)
    context.font = root
      ? `600 ${15 * labelScale}px Sora, sans-serif`
      : `500 ${12 * labelScale}px Sora, sans-serif`
    context.fillStyle = root
      ? 'rgba(232, 236, 255, 0.96)'
      : hsla(node.hue, 90, 86, 0.94)
    context.fillText(label, screenX, screenY)
  }

  context.globalAlpha = 1
}

function draw(now) {
  if (!context) return
  context.clearRect(0, 0, width, height)
  drawStars(now, props.simulation.reducedMotion.value)
  updateCamera(now)

  context.save()
  applyCamera()
  drawLinks(now)
  drawNodes(now)
  context.restore()

  drawLabels(now)

  if (hoverCommit.value?.exiting) clearHover()
}

function frame(now) {
  if (!running) return
  animationFrame = requestAnimationFrame(frame)
  if (!visible) return

  const fps = props.settings.fpsLimit === 30 ? 30 : 60
  const interval = 1000 / fps
  if (lastRender && now - lastRender < interval - 1.5) return
  lastRender = now

  props.simulation.update(now)
  draw(now)
  updateAdaptive(now, fps)
}

function start() {
  if (running || document.hidden) return
  running = true
  lastRender = 0
  resetAdaptive()
  props.simulation.resetClock(performance.now())
  animationFrame = requestAnimationFrame(frame)
}

function stop() {
  running = false
  if (animationFrame) cancelAnimationFrame(animationFrame)
  animationFrame = 0
}

function onVisibilityChange() {
  visible = !document.hidden
  if (visible) start()
  else stop()
}

function pointerPosition(event) {
  const rect = canvas.getBoundingClientRect()
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  }
}

function tooltipPosition(x, y) {
  const tooltipWidth = 336
  const tooltipHeight = 108
  let left = x + 18
  let top = y + 18
  if (left + tooltipWidth > width - 12) left = x - tooltipWidth - 16
  if (top + tooltipHeight > height - 12) top = y - tooltipHeight - 14
  return {
    x: Math.max(12, left),
    y: Math.max(12, top),
  }
}

function clearHover() {
  hoveredId = null
  hoverCommit.value = null
  if (canvas) canvas.style.cursor = 'default'
}

function onPointerMove(event) {
  if (!canvas) return
  const screen = pointerPosition(event)
  const world = screenToWorld(screen.x, screen.y)
  const node = props.simulation.hitTest(world.x, world.y, performance.now(), hoveredId)
  const nextId = node?.id ?? null

  if (nextId !== hoveredId) {
    hoveredId = nextId
    hoverCommit.value = node?.type === 'commit' ? node : null
    canvas.style.cursor = node ? 'pointer' : 'default'
  }

  if (node?.type === 'commit') {
    const position = tooltipPosition(screen.x, screen.y)
    tooltip.x = position.x
    tooltip.y = position.y
  }
}

function onPointerLeave() {
  clearHover()
}

function openUrl(url) {
  if (!url) return
  const popup = window.open(url, '_blank')
  if (popup) {
    try {
      popup.opener = null
    } catch {
      // El navegador puede aislar la ventana; no es un problema.
    }
    return
  }

  // Si window.open fue bloqueado, un enlace real con target="_blank" suele
  // seguir funcionando. En Lively abre el navegador predeterminado.
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.target = '_blank'
  anchor.rel = 'noopener noreferrer'
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
}

function onClick(event) {
  if (!canvas) return
  const screen = pointerPosition(event)
  const world = screenToWorld(screen.x, screen.y)
  const node = props.simulation.hitTest(world.x, world.y, performance.now(), hoveredId)
  if (!node) return
  event.preventDefault()
  event.stopPropagation()
  openUrl(node.url)

  // Las burbujas de proyecto guardan la carpeta local. Se abre además en
  // VS Code para pasar del repositorio al código con un solo clic.
  if (node.type === 'branch' && node.path) {
    openUrl(vscodeFolderUrl(node.path))
  }
}

watch(
  () => props.settings.renderScale,
  () => {
    resetAdaptive()
    resize()
  },
)

watch(
  () => props.settings.adaptiveQuality,
  (enabled) => {
    if (enabled === false) qualityScale = 1
    resetAdaptive()
    resize()
  },
)

onMounted(() => {
  canvas = canvasRef.value
  context = canvas.getContext('2d', { alpha: true })
  createStars()
  resize()
  resizeObserver = new ResizeObserver(resize)
  if (stageRef.value) resizeObserver.observe(stageRef.value)
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', onVisibilityChange)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerleave', onPointerLeave)
  canvas.addEventListener('click', onClick)
  visible = !document.hidden
  start()

  // Pequeña ayuda de depuración: solo existe si se abre con ?debug=1.
  if (new URLSearchParams(window.location.search).has('debug')) {
    window.__gitBubbles = {
      simulation: props.simulation,
      screenPosition(node) {
        return {
          x: (node.x - width / 2) * camera.scale + width / 2,
          y: (node.y - height / 2) * camera.scale + height / 2,
        }
      },
      get scale() {
        return camera.scale
      },
      get hovered() {
        return hoveredId
      },
      get quality() {
        return { scale: qualityScale, dpr, maxTexture: getMaxTextureSize() }
      },
      get size() {
        return { width, height }
      },
    }
  }
})

onBeforeUnmount(() => {
  stop()
  if (typeof window !== 'undefined') delete window.__gitBubbles
  resizeObserver?.disconnect()
  window.removeEventListener('resize', resize)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  if (canvas) {
    canvas.removeEventListener('pointermove', onPointerMove)
    canvas.removeEventListener('pointerleave', onPointerLeave)
    canvas.removeEventListener('click', onClick)
  }
})
</script>

<style scoped>
.bubble-stage {
  position: fixed;
  inset: 0;
  overflow: hidden;
  z-index: 0;
}

.bubble-canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
}

.bubble-stage__vignette {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse at 50% 46%, transparent 42%, rgba(3, 4, 11, 0.18) 72%, rgba(3, 4, 11, 0.62) 100%),
    linear-gradient(to bottom, rgba(3, 4, 11, 0.22), transparent 18%, transparent 78%, rgba(3, 4, 11, 0.38));
}

@media (prefers-reduced-motion: reduce) {
  .bubble-stage__vignette {
    transition: none;
  }
}
</style>
