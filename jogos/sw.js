// Modelo do service worker: a versão e a lista de arquivos são preenchidas no build (vite.config.js).
const VERSAO = 'a4b5e9baf377'
const CACHE = `jogos-${VERSAO}`
const ARQUIVOS = ["/jogos/","/jogos/assets/index-Dj_ChXsJ.css","/jogos/assets/index-vR1SF8jz.js","/jogos/assets/pirulito-FCTS9gKs.m4a","/jogos/assets/sabonete-2nFg2pkI.m4a","/jogos/assets/troca-BPyUICOz.m4a","/jogos/apple-touch-icon.png","/jogos/icone-192.png","/jogos/icone-512.png","/jogos/manifest.json"]

// O proxy da HostGator pode devolver a cópia antiga de um endereço já visitado, e a página velha
// ficaria presa no celular. Com ?v=versão o endereço é sempre novo; guarda no endereço normal.
async function baixar(cache, url) {
  const r = await fetch(`${url}?v=${VERSAO}`, { cache: 'reload' })
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  await cache.put(url, r)
}

self.addEventListener('install', (e) => {
  // Tudo ou nada: se um arquivo falhar, a versão anterior continua valendo.
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(ARQUIVOS.map((u) => baixar(c, u))))
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', (e) => {
  // O domínio tem outros apps: só apaga caches deste.
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('jogos-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  const chave = e.request.mode === 'navigate' ? '/jogos/' : e.request
  e.respondWith(
    caches.open(CACHE)
      .then((c) => c.match(chave, { ignoreSearch: true }))
      .then((r) => r || fetch(e.request))
  )
})
