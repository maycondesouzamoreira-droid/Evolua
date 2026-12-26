// IA com a chave da própria pessoa. A chave fica só neste aparelho e vai direto para a Anthropic.
window.EVOLUA_IA = (() => {
  const le = (k, d) => { try { return JSON.parse(localStorage.getItem('ia.' + k)) ?? d } catch { return d } }, poe = (k, v) => v == null ? localStorage.removeItem('ia.' + k) : localStorage.setItem('ia.' + k, JSON.stringify(v))
  const MODELOS = { 'claude-haiku-5-5': { nome: 'Haiku 5.5, o mais barato', p: [.1, .5] }, 'claude-sonnet-5-6': { nome: 'Sonnet 5.6, intermediário', p: [2, 10] }, 'claude-opus-5-6': { nome: 'Opus 5.6, o mais avançado', p: [4, 20] } }
  const mes = () => new Date().toISOString().slice(0, 7), modelo = () => MODELOS[le('modelo')] ? le('modelo') : 'claude-haiku-5-5'
  let SDK
  const conta = (m, u) => {
    let [e, s] = MODELOS[m].p; const ent = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0)
    if (m === 'claude-haiku-5-5' && ent > 1e5) { e *= 5; s *= 5 }
    const g = le('gasto', {}); poe('gasto', { mes: mes(), usd: (g.mes === mes() ? g.usd : 0) + (ent * e + (u.output_tokens || 0) * s) / 1e6 })
  }
  function erro(e, texto) {
    const S = SDK, msg = String(e?.message || '')
    const code = e?.code && typeof e.code === 'string' ? e.code : S && e instanceof S.APIUserAbortError ? 'cancelled' : S && e instanceof S.APIConnectionError ? 'sem_rede' : e?.status === 401 || e?.status === 403 ? 'chave_invalida' : /credit balance|billing/i.test(msg) || e?.status === 402 ? 'sem_credito' : e?.status === 429 ? 'muitos_pedidos' : e?.status >= 500 ? 'ocupada' : !navigator.onLine ? 'sem_rede' : 'falhou'
    return { code, text: texto }
  }
  async function chama({ messages, signal, onText, effort, max = 16000, chave = le('chave'), m = modelo() }) {
    let texto = ''
    try {
      SDK ??= (await import('./ia-sdk.js')).default
      const c = new SDK({ apiKey: chave, dangerouslyAllowBrowser: true }), corpo = { model: m, max_tokens: max, messages, output_config: { effort } }
      const s = m === 'claude-haiku-5-5' ? c.messages.stream(corpo, { signal }) : c.beta.messages.stream({ ...corpo, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal })
      s.on('text', d => { texto += d; onText?.({ text: texto }) })
      const r = await s.finalMessage(); conta(m, r.usage)
      if (r.stop_reason === 'refusal') throw { code: 'refused' }
      return { text: r.content.filter(b => b.type === 'text').map(b => b.text).join(''), fim: r.stop_reason }
    } catch (e) { throw erro(e, texto) }
  }
  const b64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(b) })
  const sample = (messages, o = {}) => chama({ messages, ...o, effort: 'low' })
  sample.json = async (prompt, { images = [], signal } = {}) => {
    const fotos = await Promise.all(images.map(async b => ({ type: 'image', source: { type: 'base64', media_type: b.type || 'image/jpeg', data: await b64(b) } })))
    const r = await chama({ messages: [{ role: 'user', content: [...fotos, { type: 'text', text: prompt }] }], signal, effort: 'medium' })
    try { return JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1)) } catch { throw { code: 'invalid_json' } }
  }
  sample.limits = async () => ({ images: { maxCount: 10, mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] } })
  return {
    MODELOS, sample, modelo, tem: () => !!le('chave'), gasto: () => { const g = le('gasto', {}); return g.mes === mes() ? g.usd : 0 },
    async liga(chave, m) { await chama({ messages: [{ role: 'user', content: 'Responda só: ok' }], effort: 'low', max: 200, chave, m }); poe('chave', chave); poe('modelo', m) },
    troca: m => poe('modelo', m), desliga: () => poe('chave', null)
  }
})()
