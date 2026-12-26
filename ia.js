// IA com a chave da própria pessoa: Claude (pago) ou Gemini (plano grátis). A chave fica só neste aparelho e vai direto para a empresa da IA.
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
  const GEM = ['gemini-3.8-flash', 'gemini-3.5-flash-lite'], prov = () => le('prov', 'claude')
  async function gemini({ messages, signal, onText, json, chave = le('chave') }) {
    const contents = []; let texto = ''
    for (const m of messages) {
      const parts = (typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content).map(c => c.type === 'image' ? { inlineData: { mimeType: c.source.media_type, data: c.source.data } } : { text: c.text })
      const role = m.role === 'assistant' ? 'model' : 'user', u = contents.at(-1); u?.role === role ? u.parts.push(...parts) : contents.push({ role, parts })
    }
    const corpo = JSON.stringify({ contents, generationConfig: { maxOutputTokens: 16000, ...(json ? { responseMimeType: 'application/json' } : {}) } })
    try {
      let r
      for (const m of GEM) { // o segundo modelo tem limite próprio: serve de reserva
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': chave }, body: corpo, signal })
        if (![404, 429, 500, 503].includes(r.status)) break
      }
      if (!r.ok) { const t = await r.text(); throw { code: /API_KEY|API key/i.test(t) || r.status === 401 || r.status === 403 ? 'chave_invalida' : r.status === 429 ? 'limite_gratis' : r.status >= 500 ? 'ocupada' : /location/i.test(t) ? 'regiao' : 'falhou' } }
      const rd = r.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '', fim = ''
      const linha = l => {
        if (!l.startsWith('data:')) return
        const j = JSON.parse(l.slice(5)), c = j.candidates?.[0]; if (j.promptFeedback?.blockReason) throw { code: 'refused' }
        const t = (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join(''); if (t) { texto += t; onText?.({ text: texto }) }
        fim = c?.finishReason || fim
      }
      for (;;) { const { value, done } = await rd.read(); buf += value || ''; const ls = buf.split(/\r?\n/); buf = done ? '' : ls.pop(); ls.forEach(linha); if (done) break }
      if (!texto || /SAFETY|PROHIBITED|BLOCKLIST/.test(fim)) throw { code: 'refused' }
      return { text: texto, fim }
    } catch (e) { throw { code: typeof e?.code === 'string' ? e.code : e?.name === 'AbortError' ? 'cancelled' : e instanceof TypeError ? 'sem_rede' : 'falhou', text: texto } }
  }
  const envia = o => prov() === 'gemini' ? gemini(o) : chama(o)
  const b64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(b) })
  const sample = (messages, o = {}) => envia({ messages, effort: 'low', ...o })
  sample.json = async (prompt, { images = [], signal } = {}) => {
    const fotos = await Promise.all(images.map(async b => ({ type: 'image', source: { type: 'base64', media_type: b.type || 'image/jpeg', data: await b64(b) } })))
    const r = await envia({ json: true, messages: [{ role: 'user', content: [...fotos, { type: 'text', text: prompt }] }], signal, effort: 'medium' })
    try { return JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1)) } catch { throw { code: 'invalid_json' } }
  }
  sample.limits = async () => ({ images: { maxCount: 10, mediaTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] } })
  return {
    MODELOS, sample, modelo, prov, nome: () => prov() === 'gemini' ? 'Gemini, plano grátis do Google' : 'Claude ' + MODELOS[modelo()].nome,
    saude: () => prov() !== 'gemini' || le('saude') === true, poeSaude: v => poe('saude', v), tem: () => !!le('chave'), gasto: () => { const g = le('gasto', {}); return g.mes === mes() ? g.usd : 0 },
    async liga(p, chave, m) { const messages = [{ role: 'user', content: 'Responda só: ok' }]; p === 'gemini' ? await gemini({ messages, chave }) : await chama({ messages, effort: 'low', max: 200, chave, m }); poe('prov', p); poe('chave', chave); if (p !== 'gemini') poe('modelo', m) },
    troca: m => poe('modelo', m), desliga: () => poe('chave', null)
  }
})()
