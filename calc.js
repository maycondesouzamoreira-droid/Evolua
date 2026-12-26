// Cálculos puros: metas, somas e datas. Sem DOM, para poder testar em Node.
(function (root) {
  const pad = n => String(n).padStart(2, '0')
  const dia = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
  const deStr = s => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d) }
  const somaDias = (s, n) => { const d = deStr(s); d.setDate(d.getDate() + n); return dia(d) }
  const num = v => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : null }

  const NUT = [
    ['kcal', 'Calorias', 'kcal'], ['p', 'Proteína', 'g'], ['c', 'Carboidrato', 'g'], ['f', 'Gordura', 'g'],
    ['fib', 'Fibra', 'g'], ['k', 'Potássio', 'mg'], ['ca', 'Cálcio', 'mg'], ['mg', 'Magnésio', 'mg'], ['fe', 'Ferro', 'mg'],
    ['zn', 'Zinco', 'mg'], ['pho', 'Fósforo', 'mg'], ['va', 'Vitamina A', 'µg'], ['vc', 'Vitamina C', 'mg'],
    ['b1', 'Vitamina B1', 'mg'], ['b2', 'Vitamina B2', 'mg'], ['b3', 'Vitamina B3', 'mg'], ['b6', 'Vitamina B6', 'mg'],
    ['na', 'Sódio', 'mg'], ['sat', 'Gordura saturada', 'g']]
  const LIMITE = { na: 1, sat: 1 } // aqui a meta é não passar

  function idade(nasc, hoje = dia()) {
    if (!/^\d{4}-\d\d-\d\d$/.test(nasc || '')) return null
    let i = +hoje.slice(0, 4) - +nasc.slice(0, 4)
    if (hoje.slice(5) < nasc.slice(5)) i--
    return i
  }

  const ATIV = { 1.2: 'Quase sempre sentado, sem treino', 1.375: 'Treino leve, 1 a 3 vezes por semana', 1.55: 'Treino moderado, 3 a 5 vezes por semana', 1.725: 'Treino pesado, 6 a 7 vezes por semana' }
  const OBJ = { perder: 'Perder gordura', manter: 'Manter o peso', ganhar: 'Ganhar massa' }

  // Mifflin-St Jeor + fator de atividade. Devolve null se faltar dado.
  function metas(p, hoje) {
    const peso = num(p.peso), alt = num(p.altura), id = idade(p.nasc, hoje)
    if (!peso || !alt || id == null) return null
    const fem = p.sexo === 'f', avisos = [], imc = peso / (alt / 100) ** 2
    const tmb = 10 * peso + 6.25 * alt - 5 * id + (fem ? -161 : 5)
    const gasto = tmb * (num(p.ativ) || 1.375)
    let obj = p.obj || 'manter'
    if (p.gest && fem) { avisos.push('Na gestação e na amamentação as necessidades mudam. Estas metas só mantêm o peso; use as que o seu médico ou nutricionista passar.'); obj = 'manter' }
    else if (id < 18) { avisos.push('Antes dos 18 anos, metas de dieta precisam de acompanhamento profissional.'); obj = 'manter' }
    else if (imc < 18.5 && obj === 'perder') { avisos.push('Seu peso já está abaixo da faixa usual para a altura, então o app não calcula déficit.'); obj = 'manter' }
    let kcal = gasto * (obj === 'perder' ? 0.82 : obj === 'ganhar' ? 1.1 : 1)
    const piso = Math.min(gasto, Math.max(tmb, fem ? 1200 : 1500))
    if (kcal < piso) { kcal = piso; avisos.push('A meta foi limitada para não ficar abaixo do seu gasto em repouso.') }
    // com IMC alto, a proteína usa um peso ajustado para não ficar exagerada
    const ref25 = 25 * (alt / 100) ** 2, pesoP = imc > 30 ? ref25 + 0.25 * (peso - ref25) : peso
    const auto = { kcal: Math.round(kcal / 10) * 10 }
    auto.p = Math.round(pesoP * ({ perder: 1.8, manter: 1.6, ganhar: 1.8 })[obj])
    auto.f = Math.round(Math.max(auto.kcal * 0.27 / 9, pesoP * 0.6))
    auto.c = Math.max(0, Math.round((auto.kcal - auto.p * 4 - auto.f * 9) / 4))
    const m = p.manual ? { ...auto, ...Object.fromEntries(['kcal', 'p', 'c', 'f'].map(k => [k, num(p.manual[k])]).filter(x => x[1] > 0)) } : auto
    // Referências diárias para adultos (DRI/IOM); sódio: limite da OMS
    Object.assign(m, {
      fib: fem ? (id > 50 ? 21 : 25) : (id > 50 ? 30 : 38), k: fem ? 2600 : 3400,
      ca: (fem ? id > 50 : id > 70) ? 1200 : 1000, mg: fem ? (id > 30 ? 320 : 310) : (id > 30 ? 420 : 400),
      fe: fem && id <= 50 ? 18 : 8, zn: fem ? 8 : 11, pho: 700, va: fem ? 700 : 900, vc: fem ? 75 : 90,
      b1: fem ? 1.1 : 1.2, b2: fem ? 1.1 : 1.3, b3: fem ? 14 : 16, b6: id > 50 ? (fem ? 1.5 : 1.7) : 1.3,
      na: 2000, sat: Math.round(m.kcal * 0.1 / 9)
    })
    return { m, auto, tmb: Math.round(tmb), gasto: Math.round(gasto), imc, avisos }
  }

  // Soma itens {g, v:{por 100 g}}. falta[k] = quantos itens não têm o valor (ausente não é zero).
  function soma(itens) {
    const t = {}, falta = {}
    for (const [k] of NUT) {
      t[k] = 0; falta[k] = 0
      for (const i of itens) { const v = i.v?.[k]; if (typeof v === 'number') t[k] += v * (num(i.g) || 0) / 100; else falta[k]++ }
    }
    return { t, falta, n: itens.length }
  }

  const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim()
  function busca(lista, q, max = 25) {
    const ts = norm(q).split(' ').filter(t => t && !['de', 'com', 'e', 'da', 'do'].includes(t))
    if (!ts.length) return []
    return lista.map(a => {
      const n = a._n ??= norm(a.n), ws = n.split(' ')
      let s = 0
      for (const t of ts) { const i = ws.findIndex(w => w.startsWith(t)); if (i < 0) return null; s += i * 2 + (ws[i] === t ? 0 : 1) }
      if (/\bcr[ua]\b/.test(n) && !ts.some(t => t.startsWith('cr'))) s += 1.5
      return [s + n.length / 100, a]
    }).filter(Boolean).sort((x, y) => x[0] - y[0]).slice(0, max).map(x => x[1])
  }

  // Resposta da IA -> item seguro. Se casar com a tabela, valem os números da tabela.
  function itemIA(r, porId) {
    if (!r || typeof r !== 'object') return null
    const n = String(r.nome || '').slice(0, 80).trim(); if (!n) return null
    const g = Math.min(3000, Math.max(1, Math.round(num(r.gramas) || 100)))
    const it = { n, g, med: String(r.medida || '').slice(0, 60), conf: ['alta', 'media', 'baixa'].includes(r.confianca) ? r.confianca : 'media' }
    const t = porId.get(String(r.taco || ''))
    if (t) return { ...it, ref: t.n, src: t.id[0] === 't' ? 'taco' : t.id[0] === 'x' ? 'ref' : 'rotulo', v: valores(t) }
    const v = {}
    for (const [k] of NUT) { const x = num(r.por100?.[k]); if (x != null && x >= 0 && x <= (k === 'kcal' ? 902 : ['p', 'c', 'f', 'fib', 'sat'].includes(k) ? 100 : 40000)) v[k] = x }
    if (v.p == null || v.c == null || v.f == null) return null
    v.kcal ??= Math.round(4 * v.p + 4 * v.c + 9 * v.f)
    return { ...it, src: 'ia', v }
  }
  const valores = a => Object.fromEntries(NUT.map(([k]) => [k, a[k]]).filter(x => typeof x[1] === 'number'))

  const api = { dia, deStr, somaDias, num, NUT, LIMITE, idade, ATIV, OBJ, metas, soma, norm, busca, itemIA, valores }
  if (typeof module !== 'undefined') module.exports = api; else root.C = api
})(globalThis)
