// Modelo do service worker: a versão e a lista de arquivos são preenchidas no build (vite.config.js).
const CACHE = 'jogos-3b96b03f12ad'
const ARQUIVOS = ["/jogos/","/jogos/assets/index-BKy5_RYG.css","/jogos/assets/index-D7ah05lg.js","/jogos/assets/pirulito-lento-Bjgcidvu.wav","/jogos/assets/pirulito-normal-BiJt5Imk.wav","/jogos/assets/pirulito-rapido-VxhfN731.wav","/jogos/assets/pirulito-turbo-KAxbkUJW.wav","/jogos/assets/sabonete-lento-DIUw5EiW.wav","/jogos/assets/sabonete-normal-BENEoRLt.wav","/jogos/assets/sabonete-rapido-Brq7VEI0.wav","/jogos/assets/sabonete-turbo-EuW3yulr.wav","/jogos/assets/troca-lento-CMRCslma.wav","/jogos/assets/troca-normal-CKzs3ybg.wav","/jogos/assets/troca-rapido-31I1XR6K.wav","/jogos/assets/troca-turbo-DJenIM0w.wav","/jogos/apple-touch-icon.png","/jogos/icone-192.png","/jogos/icone-512.png","/jogos/manifest.json"]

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
