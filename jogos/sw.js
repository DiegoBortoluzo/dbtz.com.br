// Modelo do service worker: a versão e a lista de arquivos são preenchidas no build (vite.config.js).
const CACHE = 'jogos-ba7940396776'
const ARQUIVOS = ["/jogos/","/jogos/assets/index-B8lRFj7z.css","/jogos/assets/index-CKc8Crnk.js","/jogos/assets/pirulito-FCTS9gKs.m4a","/jogos/assets/sabonete-2nFg2pkI.m4a","/jogos/assets/troca-BPyUICOz.m4a","/jogos/apple-touch-icon.png","/jogos/icone-192.png","/jogos/icone-512.png","/jogos/manifest.json"]

self.addEventListener('install', (e) => {
  // Tudo ou nada: se um arquivo falhar, a versão anterior continua valendo.
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'reload' }))))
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
