/**
 * Convierte una ruta local de Windows en una URL del manejador de VS Code.
 * El formato oficial para abrir una carpeta es:
 *   vscode://file/C:/ruta/a/la/carpeta/
 */
export function vscodeFolderUrl(path) {
  const value = String(path || '').trim()
  if (!value) return ''

  const normalized = value.replace(/\\/g, '/').replace(/\/+$/, '')
  if (!normalized) return ''

  // Se codifica cada segmento para que espacios, "#", "?" y "%" no rompan la
  // URL. El segmento de la unidad ("C:") se conserva tal cual.
  const encoded = normalized
    .split('/')
    .map((segment, index) => {
      if (index === 0 && /^[A-Za-z]:$/.test(segment)) return segment
      return encodeURIComponent(segment)
    })
    .join('/')
  return `vscode://file/${encoded}/`
}
