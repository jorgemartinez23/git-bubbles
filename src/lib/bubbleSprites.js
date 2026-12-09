// SPRITE_SIZE es el tamaño lógico con el que se dibuja en el canvas.
// El sprite se rasteriza a mayor resolución para que las burbujas grandes
// (raíz y ramas) no se vean borrosas al escalarlas.
const SPRITE_SIZE = 192
const SPRITE_PIXELS = 512
const PIXEL_SCALE = SPRITE_PIXELS / SPRITE_SIZE
const BASE_RADIUS = 24
const HALF = SPRITE_PIXELS / 2
const TAU = Math.PI * 2
// El halo permanente se dibuja tenue. El brillo fuerte se reserva para la
// burbuja bajo el cursor, que se ilumina aparte en el bucle de dibujo.
const HALO_INTENSITY = 0.3

/**
 * Cada matiz se pre-renderiza una sola vez. El sprite incluye el halo aditivo
 * y el núcleo claro para que el bucle de dibujo solo tenga que escalarlo.
 */
export class BubbleSprites {
  constructor() {
    this.cache = new Map()
    this.hueStep = 8
    this.maxEntries = 48
  }

  keyFor(hue) {
    const normalized = ((hue % 360) + 360) % 360
    return Math.round(normalized / this.hueStep) * this.hueStep % 360
  }

  get(hue) {
    const key = this.keyFor(hue)
    const cached = this.cache.get(key)
    if (cached) return cached

    if (this.cache.size >= this.maxEntries) {
      const oldest = this.cache.keys().next().value
      this.cache.delete(oldest)
    }

    const sprite = this.render(key)
    this.cache.set(key, sprite)
    return sprite
  }

  render(hue) {
    const canvas = document.createElement('canvas')
    canvas.width = SPRITE_PIXELS
    canvas.height = SPRITE_PIXELS
    const context = canvas.getContext('2d')

    const haloRadius = BASE_RADIUS * 3.4 * PIXEL_SCALE
    const halo = context.createRadialGradient(HALF, HALF, 0, HALF, HALF, haloRadius)
    const haloAlpha = (value) => Math.min(1, value * HALO_INTENSITY)
    halo.addColorStop(0, `hsla(${hue}, 95%, 70%, ${haloAlpha(0.95)})`)
    halo.addColorStop(0.35, `hsla(${hue}, 90%, 55%, ${haloAlpha(0.35)})`)
    halo.addColorStop(0.72, `hsla(${hue}, 90%, 52%, ${haloAlpha(0.08)})`)
    halo.addColorStop(1, `hsla(${hue}, 90%, 52%, 0)`)
    context.fillStyle = halo
    context.fillRect(0, 0, SPRITE_PIXELS, SPRITE_PIXELS)

    const coreRadius = BASE_RADIUS * 0.55 * PIXEL_SCALE
    const core = context.createRadialGradient(HALF, HALF, 0, HALF, HALF, coreRadius)
    core.addColorStop(0, `hsla(${hue}, 100%, 96%, 1)`)
    core.addColorStop(0.45, `hsla(${hue}, 100%, 88%, 0.92)`)
    core.addColorStop(0.8, `hsla(${hue}, 100%, 82%, 0.38)`)
    core.addColorStop(1, `hsla(${hue}, 100%, 82%, 0)`)
    context.fillStyle = core
    context.beginPath()
    context.arc(HALF, HALF, coreRadius, 0, TAU)
    context.fill()

    return canvas
  }
}

export { BASE_RADIUS as SPRITE_BASE_RADIUS, SPRITE_SIZE }
