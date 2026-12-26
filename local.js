// Banco de dados no próprio aparelho (IndexedDB), com a mesma interface que o app usa no Claude
{
  window.EVOLUA_LOCAL = true
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
  const mem = new Map(), ouvintes = new Set(); let idb, marcado = false
  const canal = 'BroadcastChannel' in window ? new BroadcastChannel('evolua') : null
  const avisa = () => { if (!marcado) { marcado = true; setTimeout(() => { marcado = false; ouvintes.forEach(f => f()) }) } }
  async function carrega() {
    const s = idb.transaction('docs').objectStore('docs'), [ks, vs] = await Promise.all([req(s.getAllKeys()), req(s.getAll())])
    mem.clear(); ks.forEach((k, i) => mem.set(k, vs[i]))
  }
  const muda = (path, val) => new Promise((ok, no) => {
    const t = idb.transaction('docs', 'readwrite'), s = t.objectStore('docs')
    val === undefined ? s.delete(path) : s.put(val, path)
    t.oncomplete = () => { val === undefined ? mem.delete(path) : mem.set(path, val); avisa(); canal?.postMessage(1); ok() }
    t.onerror = t.onabort = () => no(t.error?.name === 'QuotaExceededError' ? { code: 'quota_exceeded' } : t.error)
  })
  const foto = p => ({ id: p.split('/').pop(), exists: mem.has(p), data: () => mem.has(p) ? structuredClone(mem.get(p)) : undefined, metadata: { fromCache: false } })
  const vivo = (le, f) => { let on = true; const g = () => on && f(le()); ouvintes.add(g); setTimeout(g); return () => { on = false; ouvintes.delete(g) } }
  const doc = p => ({ get: async () => foto(p), set: v => muda(p, structuredClone(v)), delete: () => muda(p), onSnapshot: f => vivo(() => foto(p), f) })
  const col = (p, o = { w: [] }) => {
    const le = () => {
      const n = p.split('/').length + 1
      let docs = [...mem.keys()].filter(k => k.startsWith(p + '/') && k.split('/').length === n).filter(k => o.w.every(([c, op, v]) => op === '>=' && mem.get(k)[c] >= v)).sort()
      if (o.ord) { const [c, d] = o.ord, s = d === 'desc' ? -1 : 1; docs.sort((a, b) => { const x = mem.get(a)[c], y = mem.get(b)[c]; return x < y ? -s : x > y ? s : 0 }) }
      docs = docs.slice(0, o.lim ?? Infinity).map(foto); return { docs, empty: !docs.length, metadata: { fromCache: false } }
    }
    return { where: (c, op, v) => col(p, { ...o, w: [...o.w, [c, op, v]] }), orderBy: (c, d) => col(p, { ...o, ord: [c, d] }), limit: n => col(p, { ...o, lim: n }), get: async () => le(), onSnapshot: f => vivo(le, f) }
  }
  const pronto = (async () => {
    const a = indexedDB.open('evolua', 1); a.onupgradeneeded = () => a.result.createObjectStore('docs')
    idb = await req(a); await carrega(); canal && (canal.onmessage = () => carrega().then(avisa)); navigator.storage?.persist?.().catch(() => {})
    return { doc, collection: p => col(p) }
  })()
  window.claude = { use: n => n === 'db' ? pronto : Promise.resolve(n === 'sample' ? window.EVOLUA_IA.sample : null) }
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.EVOLUA_INSTALAR = e; dispatchEvent(new Event('evolua-instalar')) })
  addEventListener('appinstalled', () => { window.EVOLUA_INSTALAR = null; dispatchEvent(new Event('evolua-instalar')) })
  navigator.serviceWorker?.register('sw.js').catch(() => {})
}
