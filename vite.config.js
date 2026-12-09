import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Lively abre los fondos web con file:// dentro de WebView2. En ese contexto
// Chrome bloquea los scripts, las hojas de estilo y las fuentes externas por
// CORS, así que el build deja un único index.html autocontenido.
function inlineBuildPlugin() {
  return {
    name: 'git-bubbles-inline-build',
    apply: 'build',
    enforce: 'post',
    closeBundle() {
      const dist = resolve(process.cwd(), 'dist')
      const htmlPath = resolve(dist, 'index.html')
      if (!existsSync(htmlPath)) return

      let html = readFileSync(htmlPath, 'utf8')
      let script = ''

      html = html.replace(
        /<script\b[^>]*\bsrc="([^"]+)"[^>]*><\/script>/gi,
        (_, src) => {
          script = readFileSync(resolve(dist, src.replace(/^\.?\//, '')), 'utf8')
          return ''
        },
      )

      html = html.replace(
        /<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/gi,
        (_, href) => {
          const css = readFileSync(resolve(dist, href.replace(/^\.?\//, '')), 'utf8')
          return `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`
        },
      )

      if (script) {
        const inlineScript = script.replace(/<\/script/gi, '<\\/script')
        // Usar una función evita que los "$attrs", "$props", etc. del bundle
        // se interpreten como patrones especiales de String.replace.
        html = html.replace('</body>', () => `  <script>${inlineScript}</script>\n  </body>`)
      }

      writeFileSync(htmlPath, html, 'utf8')
      rmSync(resolve(dist, 'assets'), { recursive: true, force: true })
    },
  }
}

// Rutas relativas: imprescindible para cargar dist/ desde el disco con Lively.
export default defineConfig({
  base: './',
  plugins: [vue(), inlineBuildPlugin()],
  build: {
    target: 'es2020',
    assetsInlineLimit: 102400,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      output: {
        format: 'iife',
      },
    },
  },
})
