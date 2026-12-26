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

  // Unidades. O peso em gramas (g) continua sendo a base do cálculo; q e u são o que a pessoa digita e vê.
  const plano = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const SECO = /\b(po|condensado|tablete|cremoso|ninho|soluvel|capsula|pao|bolo|biscoito|sorvete|picole|mousse|pudim|gelatina|barra)\b|^creme|^leite de coco em/
  const LIQ = /^(refrigerante|coca|pepsi|fanta|sprite|guarana|soda|suco|agua|cha|cafe|cappuccino|cerveja|chope|chopp|vinho|espumante|leite|achocolatado|bebida|isotonico|gatorade|powerade|energetico|red bull|monster|vitamina de|smoothie|limonada|mate|chimarrao|terere|kombucha|caipirinha|cachaca|vodka|whisky|uisque|gin|rum|licor|drink|oleo|azeite|shoyu|vinagre|caldo de cana|toddynho)\b|\b(suco|infusao)\b|^cana (aguardente|caldo)|^coco agua/
  const liquido = n => { const t = plano(n); return LIQ.test(t) && !SECO.test(t) }
  const dens = n => { const t = plano(n); return /^(oleo|azeite)\b/.test(t) ? .92 : /^leite\b/.test(t) ? 1.03 : 1 } // g por ml
  const UN = { g: 1, kg: 1000, ml: 1, L: 1000 }, porG = (n, u) => UN[u] * (u === 'ml' || u === 'L' ? dens(n) : 1)
  const paraG = (n, q, u) => { const x = num(q); return x == null ? null : +(x * porG(n, u)).toFixed(2) }
  const deG = (n, g, u) => +((num(g) || 0) / porG(n, u)).toFixed(u === 'kg' || u === 'L' ? 3 : 1)
  const medida = i => { const u = UN[i.u] ? i.u : liquido(i.n) || i.liq ? 'ml' : 'g'; return { u, q: i.u === u && i.q != null ? i.q : Math.round(deG(i.n, i.g, u) * 1000) / 1000 } }

  // Exercícios medidos por tempo: 's' (segundos) ou 'min'; o resto é por repetição
  const unidadeEx = (n, reps = '') => {
    const m = String(reps).match(/\d\s*(s|seg\w*|min\w*|["”])(?![a-z])/i); if (m) return /^min/i.test(m[1]) ? 'min' : 's'
    const t = plano(n)
    if (/\b(prancha|isometri\w*|wall sit|cadeirinha|hollow hold|superman hold|sustentacao|dead hang)\b/.test(t) && !/\b(dinamica|toque|alternando|sobe e desce)\b/.test(t)) return 's'
    return !/\bchao\b/.test(t) && /^(corrida|esteira|bicicleta|bike|eliptico|caminhada|transport|escada ergometrica|remo ergometro|spinning|cardio|natacao)\b/.test(t) ? 'min' : 'rep'
  }
  const soReps = t => String(t ?? '').replace(/(\d)\s*(?:s|seg\w*|min\w*|["”])(?![a-z])/gi, '$1').trim()
  const unDe = e => ['rep', 's', 'min'].includes(e?.un) ? e.un : unidadeEx(e?.n, e?.reps)
  const comUn = (reps, un) => soReps(reps) + (un === 's' ? ' s' : un === 'min' ? ' min' : '')

  // Resposta da IA -> item seguro. Se casar com a tabela, valem os números da tabela.
  function itemIA(r, porId) {
    if (!r || typeof r !== 'object') return null
    const n = String(r.nome || '').slice(0, 80).trim(); if (!n) return null
    const g = Math.min(3000, Math.max(1, Math.round(num(r.gramas) || 100)))
    const ml = num(r.ml), liq = ml > 0 && ml <= 5000 ? { u: 'ml', q: Math.round(ml), g: paraG(n, Math.round(ml), 'ml') } : {}
    const it = { n, g, ...liq, med: String(r.medida || '').slice(0, 60), conf: ['alta', 'media', 'baixa'].includes(r.confianca) ? r.confianca : 'media' }
    const t = porId.get(String(r.taco || ''))
    if (t) return { ...it, ref: t.n, src: t.id[0] === 't' ? 'taco' : t.id[0] === 'x' ? 'ref' : 'rotulo', v: valores(t) }
    const v = {}
    for (const [k] of NUT) { const x = num(r.por100?.[k]); if (x != null && x >= 0 && x <= (k === 'kcal' ? 902 : ['p', 'c', 'f', 'fib', 'sat'].includes(k) ? 100 : 40000)) v[k] = x }
    if (v.p == null || v.c == null || v.f == null) return null
    v.kcal ??= Math.round(4 * v.p + 4 * v.c + 9 * v.f)
    return { ...it, src: 'ia', v }
  }
  const valores = a => Object.fromEntries(NUT.map(([k]) => [k, a[k]]).filter(x => typeof x[1] === 'number'))

  // Ficha de treino a partir de texto solto: títulos de dia e linhas "exercício séries x repetições"
  const TIT = /^(treino|ficha|dia|s[eé]rie)\s*[:–-]?\s*([a-g]|[1-7])(?![a-zà-ú0-9])|^(segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo)(?![a-zà-ú])|^[a-g]\s*[:)–-]\s*[a-zà-ú]{3}/i
  const MUS = /^(peito|costas|dorsal|ombros?|deltoides?|b[ií]ceps|tr[ií]ceps|bra[cç]os?|pernas?|quadr[ií]ceps|posterior(es)?|gl[uú]teos?|panturrilhas?|abd[oô]m(en|inal|inais)|core|superior(es)?|inferior(es)?|full ?body|corpo (todo|inteiro)|cardio)([\s,/+&e]+|$)/i
  const NREP = '\\d{1,3}(?!\\d|\\s*kg)(?:(?:\\s*/\\s*\\d{1,3})+(?!\\d)|\\s*(?:-|–|a|à|até)\\s*\\d{1,3}(?!\\d|\\s*(?:kg|min|s|\"|”|\\\')))?|falha|m[aá]x(?:imo)?'
  const SR = new RegExp(`(\\d{1,2})\\s*(?:s[eé]ries?\\s*(?:de|x|×|com|-)?|[x×X*])\\s*(${NREP})`, 'i')
  const TAB = new RegExp(`^(.*?[a-zà-ú)°º])\\s*[|:–-]?\\s+(\\d{1,2})\\s*[|]?\\s+(${NREP})(?=\\s|$|[|]|s\\b|seg|min)`, 'i')
  const limpaNome = t => t.replace(/^(?:[\s\d.)º°•*|_–—-]+|[a-g][).]\s+)(?=[a-zà-ú(])/i, '').replace(/[\s:|.,;–—_-]+$/, '').replace(/\s+/g, ' ').trim()
  const letras = t => (t.match(/[a-zà-ú]/gi) || []).length
  function pausa(t) {
    let m = t.match(/(\d{1,2})\s*(?:min\w*|')\s*(\d{2})?/i); if (m) return +m[1] * 60 + (+m[2] || 0)
    m = t.match(/(\d{2,3})\s*(?:s{1,2}|seg\w*|"|”|'')(?![a-zà-ú])/i) || t.match(/(?:desc\w*|interv\w*|pausa)\D{0,6}(\d{2,3})/i); return m ? +m[1] : null
  }
  function fichaDeTexto(txt) {
    const ls = String(txt).split(/\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(l => letras(l) > 1 || SR.test(l)), dias = [], sobra = []
    const temTit = ls.some(l => TIT.test(l) && !SR.test(l)); let d, solta = null
    const larga = () => { if (solta) sobra.push(solta); solta = null }
    for (let l of ls) {
      const cola = SR.test(l) && l.match(/^((?:treino|ficha|dia)\s+[a-g1-7])[\s:–-]+(?=[a-zà-ú]{3})/i)
      if (cola) { larga(); dias.push(d = { nome: cola[1], ex: [] }); l = l.slice(cola[0].length) }
      let m = l.match(SR), nome, resto
      if (m) { nome = limpaNome(l.slice(0, m.index)); resto = l.slice(m.index + m[0].length); if (letras(nome) < 3) { const dep = limpaNome(resto.replace(/^\s*(?:rep\w*|repeti\w*)?\s*(?:de|-|–|:)?\s*/i, '')); if (solta) { nome = limpaNome(solta); solta = null } else if (letras(dep) > 3 && !/^(desc|interv|pausa|rep)/i.test(dep)) { nome = dep.replace(/\s*(?:desc\w*|interv\w*|pausa).*$|\s+\d+\s*(?:s|seg\w*|min\w*|kg)\b.*$/i, ''); } } }
      else if (!TIT.test(l) && (m = l.match(TAB)) && +m[2] > 0 && +m[2] <= 10) { nome = limpaNome(m[1]); resto = l.slice(m[0].length); m = [m[0], m[2], m[3]] }
      else {
        m = null
        if (TIT.test(l) || !temTit && MUS.test(l) && l.length < 40) { larga(); d = { nome: l.replace(/[\s:–-]+$/, '').slice(0, 60), ex: [] }; dias.push(d); continue }
      }
      if (m && letras(nome) > 2) {
        larga(); if (!d) dias.push(d = { nome: 'Treino A', ex: [] })
        let un = '', ate = ''; const tempo = unidadeEx(nome) !== 'rep', faixa = tempo && resto.match(/^\s*[-–]\s*\d{1,3}(?=\s*(?:s|seg|min))/i)
        if (faixa) { ate = faixa[0].replace(/\s/g, ''); resto = resto.slice(faixa[0].length) }
        const cola = resto.match(/^\s*(s|seg\w*|min\w*|"|”)(?![a-zà-ú])/i); if (cola) { un = cola[1]; resto = resto.slice(cola[0].length) }
        const nums = resto.match(/(?:^|\s)(\d{2,3})(?=\s*$)/)
        d.ex.push({ n: nome, series: +m[1], un: unidadeEx(nome, m[2] + un), reps: (m[2] + ate).replace(/\s+/g, '').replace(/^(\d+)(a|à|até|–)(\d+)$/i, '$1-$3').replace(/a|à|até|–/gi, (x, i, t) => /falha|m[aá]x/i.test(t) ? x : '-'), desc: pausa(resto) ?? (nums && +nums[1] >= 20 && +nums[1] <= 300 ? +nums[1] : 60), obs: '' })
      } else { larga(); if (!/^(exerc[ií]cios?|nome|aluno|data|objetivo|s[eé]ries|repeti)/i.test(l)) solta = l }
    }
    larga(); return { dias: dias.filter(x => x.ex.length), sobra }
  }

  const api = { liquido, dens, paraG, deG, medida, unidadeEx, soReps, unDe, comUn, fichaDeTexto, dia, deStr, somaDias, num, NUT, LIMITE, idade, ATIV, OBJ, metas, soma, norm, busca, itemIA, valores }
  if (typeof module !== 'undefined') module.exports = api; else root.C = api
})(globalThis)
