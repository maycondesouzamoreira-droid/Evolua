// Funciona sem internet: tenta a rede e, se ela falhar ou demorar, usa a última versão guardada
const C = 'evolua-4', BASE = ['./', 'app.js', 'calc.js', 'local.js', 'ia.js', 'ia-sdk.js', 'alimentos.json', 'icone-192.png', 'manifest.webmanifest']
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(BASE.map(u => new Request(u, { cache: 'no-cache' })))).then(() => skipWaiting())))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('evolua-') && k !== C).map(k => caches.delete(k)))).then(() => clients.claim())))
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET') return
  if (u.origin !== location.origin) {
    if (/^(fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net)$/.test(u.host)) e.respondWith(caches.open(C).then(async c => await c.match(r) || fetch(r).then(x => { if (x.ok || x.type === 'opaque') c.put(r, x.clone()); return x })))
    return
  }
  e.respondWith((async () => {
    const c = await caches.open(C), chave = r.mode === 'navigate' ? './' : r, guardado = await c.match(chave, { ignoreSearch: true })
    const rede = fetch(r.mode === 'navigate' ? r.url : r, { cache: 'no-cache' }).then(x => { if (x.ok) c.put(chave, x.clone()); return x })
    if (!guardado) return rede
    e.waitUntil(rede.catch(() => {}))
    return Promise.race([rede.then(x => x.ok ? x : guardado).catch(() => guardado), new Promise(ok => setTimeout(ok, 2500, guardado))])
  })())
})
