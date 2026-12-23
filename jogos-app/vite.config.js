import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { ROTAS } from './src/hub/jogos.js'

const BASE = '/jogos/'

// Emite uma cópia do index.html por rota (o Apache da hospedagem não precisa de rewrite)
// e o sw.js com a lista exata de arquivos do build para o cache offline.
function rotasEOffline() {
  return {
    name: 'rotas-e-offline',
    enforce: 'post',
    generateBundle(_, bundle) {
      const html = bundle['index.html'].source
      const hash = createHash('sha256')
      const arquivos = [BASE]
      hash.update(html)
      for (const nome of Object.keys(bundle).sort()) {
        if (nome === 'index.html') continue
        arquivos.push(BASE + nome)
        hash.update(nome)
      }
      for (const nome of readdirSync('public').sort()) {
        arquivos.push(BASE + nome)
        hash.update(readFileSync(`public/${nome}`))
      }
      const modelo = readFileSync('src/sw.js', 'utf8')
      hash.update(modelo)
      const sw = modelo
        .replace('__VERSAO__', hash.digest('hex').slice(0, 12))
        .replace('__ARQUIVOS__', JSON.stringify(arquivos))
      if (/__[A-Z]+__/.test(sw)) this.error('sw.js: marcador sem preencher, o offline não funcionaria')
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: sw })
      for (const rota of ROTAS) {
        this.emitFile({ type: 'asset', fileName: `${rota}/index.html`, source: html })
      }
    },
  }
}

export default defineConfig({
  base: BASE,
  plugins: [react(), rotasEOffline()],
  // Celulares antigos também jogam: transpila a sintaxe moderna
  build: { target: ['es2019', 'safari13', 'chrome80'], modulePreload: false },
})
