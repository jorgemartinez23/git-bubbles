// Paleta compartida por el canvas, la leyenda y el HUD.
export const ACCENT = '#5af2d0'
export const ROOT_HUE = 168

// La raíz usa el turquesa del acento; las ramas empiezan por magenta para
// que el nodo central nunca se confunda con una rama.
export const BRANCH_HUES = [320, 205, 42, 270, 10, 130, 168, 90, 225, 300, 55, 345]

export function branchHue(index) {
  return BRANCH_HUES[((index % BRANCH_HUES.length) + BRANCH_HUES.length) % BRANCH_HUES.length]
}

export function normalizeHue(hue) {
  return ((hue % 360) + 360) % 360
}

export function hueVariation(baseHue, spread = 12) {
  return normalizeHue(baseHue + (Math.random() * 2 - 1) * spread)
}

export function hsla(hue, saturation, lightness, alpha = 1) {
  return `hsla(${normalizeHue(hue).toFixed(1)}, ${saturation}%, ${lightness}%, ${alpha})`
}

export function branchColor(hue, alpha = 1) {
  return hsla(hue, 90, 62, alpha)
}

export function hashString(value) {
  let hash = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export function seededUnit(seed) {
  let state = seed >>> 0
  return () => {
    state += 0x6d2b79f5
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
