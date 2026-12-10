/* Auditoria de Folha · motor de cálculo (INSS, IRRF, FGTS)
 * Puro: não acessa DOM. Funciona no navegador (window.Calc) e no Node (module.exports).
 */
(function (root) {
  'use strict';

  // ---------- Tabelas legais (editáveis na tela "Parâmetros") ----------
  // INSS: faixas progressivas [limite superior, alíquota]; a última faixa é o teto.
  // IRRF: faixas [limite superior, alíquota, parcela a deduzir].
  const TABELAS_PADRAO = {
    '2026': {
      descricao: '2026 · Portaria MPS/MF 13/2026 e Lei 15.270/2025',
      inss: [[1621.00, 0.075], [2902.84, 0.09], [4354.27, 0.12], [8475.55, 0.14]],
      irrf: [[2428.80, 0, 0], [2826.65, 0.075, 182.16], [3751.05, 0.15, 394.16], [4664.68, 0.225, 675.49], [null, 0.275, 908.73]],
      irrfDependente: 189.59,
      irrfSimplificado: 607.20,
      // Redução Lei 15.270/2025, sobre os rendimentos tributáveis do mês
      irrfReducao: { ate: 5000.00, maxReducao: 312.89, parcialAte: 7350.00, a: 978.62, b: 0.133145 },
      irrfSimplificado13: true, // aplica o desconto simplificado também no IR do 13º (confirme com a Receita/TOTVS)
      fgts: 0.08, fgtsAprendiz: 0.02
    },
    '2025': {
      descricao: '2025 · a partir de maio/2025 (MP 1.294/2025)',
      inss: [[1518.00, 0.075], [2793.88, 0.09], [4190.83, 0.12], [8157.41, 0.14]],
      irrf: [[2428.80, 0, 0], [2826.65, 0.075, 182.16], [3751.05, 0.15, 394.16], [4664.68, 0.225, 675.49], [null, 0.275, 908.73]],
      irrfDependente: 189.59,
      irrfSimplificado: 607.20,
      irrfReducao: null,
      irrfSimplificado13: true,
      fgts: 0.08, fgtsAprendiz: 0.02
    }
  };

  // Identificadores de cálculo (RV_CODFOL) usados para achar as verbas calculadas pelo Protheus.
  // Confira com a SRV do cliente: a tela de parâmetros permite trocar ou informar códigos de verba.
  const IDS_PADRAO = {
    inss: ['0064'],      // INSS empregado
    irrf: ['0066'],      // Imposto de renda
    fgts: ['0018'],      // FGTS (depósito)
    baseInss: ['0013', '0014'],
    baseIrrf: ['0015'],
    baseFgts: ['0017'],
    inssFer: ['0065'],   // INSS férias: na folha do mês, INSS (0064) + INSS férias (0065) = INSS sobre salário + férias
    ferias: ['0072', '0073', '0077', '0078'],  // férias e 1/3 (mês e mês seguinte): IR das férias é à parte
    ferMesSeg: ['0073', '0078']  // férias do mês seguinte pagas no mês anterior: INSS/FGTS entram na competência seguinte
  };

  // Identificadores do 13º salário (confirmados na SRV de um cliente Protheus 12)
  const IDS_PADRAO_13 = {
    inss: ['0070'],              // INSS 13º
    irrf: ['0071'],              // IR 13º
    fgts: ['0109'],              // FGTS 13º
    baseInss: ['0019', '0020'],  // Base INSS 13º até o limite / acima do limite
    baseIrrf: ['0027'],          // Base IR 13º
    baseFgts: ['0108'],          // Base FGTS 13º
    adiant: ['0183'],            // Desconto da 1ª parcela na 2ª parcela
    pago1a: ['0022']             // 1ª parcela do 13º (provento)
  };

  const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;

  // ---------- Cálculos ----------
  function calcINSS(base, tab) {
    const faixas = tab.inss;
    const teto = faixas[faixas.length - 1][0];
    const b = Math.max(0, Math.min(base, teto));
    let anterior = 0, total = 0;
    const detalhe = [];
    for (const [lim, aliq] of faixas) {
      if (b > anterior) {
        const parte = Math.min(b, lim) - anterior;
        const v = parte * aliq;
        total += v;
        detalhe.push({ de: anterior, ate: lim, aliq, parte: r2(parte), valor: r2(v) });
      }
      anterior = lim;
    }
    return { base: r2(b), limitadoAoTeto: base > teto, valor: r2(total), detalhe };
  }

  function faixaIRRF(base, tab) {
    for (const f of tab.irrf) {
      if (f[0] === null || base <= f[0]) return f;
    }
    return tab.irrf[tab.irrf.length - 1];
  }

  /**
   * rendTrib: rendimentos tributáveis do mês (proventos com incidência de IR menos descontos que reduzem o rendimento)
   * inss: INSS descontado (dedução legal)
   * pensao: pensão alimentícia (dedução legal)
   * dependentes: quantidade de dependentes para IR
   */
  // forcar: 'simplificado' | 'legal' (usado no diagnóstico de divergências)
  function calcIRRF({ rendTrib, inss, pensao, dependentes, forcar }, tab) {
    const dedDep = r2((dependentes || 0) * tab.irrfDependente);
    const legais = r2((inss || 0) + (pensao || 0) + dedDep);
    const usaSimplificado = forcar === 'simplificado' ? !!tab.irrfSimplificado : forcar === 'legal' ? false : !!tab.irrfSimplificado && tab.irrfSimplificado > legais;
    const deducao = usaSimplificado ? tab.irrfSimplificado : legais;
    const base = r2(Math.max(0, rendTrib - deducao));
    const [, aliq, parcela] = faixaIRRF(base, tab);
    const imposto = r2(Math.max(0, base * aliq - parcela));

    let reducao = 0;
    const red = tab.irrfReducao;
    if (red && imposto > 0) {
      if (rendTrib <= red.ate) reducao = Math.min(imposto, red.maxReducao);
      else if (rendTrib <= red.parcialAte) reducao = Math.min(imposto, Math.max(0, red.a - red.b * rendTrib));
    }
    reducao = r2(reducao);
    return {
      rendTrib: r2(rendTrib), dedDep, legais, usaSimplificado, deducao: r2(deducao),
      base, aliq, parcela, imposto, reducao, valor: r2(imposto - reducao)
    };
  }

  function calcFGTS(base, aprendiz, tab) {
    const aliq = aprendiz ? tab.fgtsAprendiz : tab.fgts;
    return { base: r2(Math.max(0, base)), aliq, valor: r2(Math.max(0, base) * aliq) };
  }

  // ---------- Utilitários de dados ----------
  const s = (v) => (v === undefined || v === null ? '' : String(v).trim());
  // Exportações pela descrição do SX3 trazem combos como texto: "1-Provento", "S=Sim", "Sim", "01 - Matriz".
  const semAcento = (v) => s(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  // Código para cruzamento: tira a descrição ("01 - Matriz" → "01") e os zeros à esquerda de códigos numéricos
  // ("000004" e "4" são a mesma matrícula: CSVs salvos pelo Excel perdem os zeros).
  const cod = (v) => {
    const c = s(v).split(/\s+-\s+|\s*=\s*|(?<=^[0-9A-Za-z]{1,6})-(?=[A-Za-z])/)[0].trim();
    return /^\d+$/.test(c) ? c.replace(/^0+(?=\d)/, '') : c;
  };
  const sim = (v) => { const t = semAcento(v); const c = cod(t); return ['S', '1', 'SIM', 'T', 'TRUE', 'Y'].includes(c) || /^SIM\b/.test(t); };
  function tipoVerba(v) {
    const t = semAcento(v), c = cod(t);
    if (/^[1-4]$/.test(c)) return c;
    if (/BASE/.test(t)) return /DESC/.test(t) ? '4' : '3';
    if (/PROV/.test(t)) return '1';
    if (/DESC/.test(t)) return '2';
    return c;
  }
  function tipoDepIR(v) {
    const t = semAcento(v), c = cod(t);
    if (/^[1-4]$/.test(c)) return c;
    if (!t) return '';
    if (/NAO/.test(t)) return '4';
    if (/24/.test(t)) return '3';
    if (/21/.test(t)) return '2';
    return '1';
  }
  const situacao = (v) => { const t = semAcento(v); if (!t || /^NORMAL/.test(t)) return ''; return cod(t).charAt(0); };
  const digitos = (v) => (s(v).match(/^\s*(\d+)/) || [])[1] || '';

  function num(v) {
    if (typeof v === 'number') return v;
    let t = s(v).replace(/\s/g, '').replace(/^R\$/i, '');
    if (!t) return 0;
    let neg = false;
    if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
    if (t.endsWith('-')) { neg = true; t = t.slice(0, -1); }
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if ((t.match(/\./g) || []).length > 1) t = t.replace(/\./g, '');
    const n = parseFloat(t);
    if (isNaN(n)) return 0;
    return neg ? -n : n;
  }

  // Aceita AAAAMMDD, AAAA-MM-DD, DD/MM/AAAA. Retorna 'AAAAMMDD' ou ''.
  function data(v) {
    const t = s(v);
    if (!t) return '';
    let m;
    if ((m = t.match(/^(\d{4})(\d{2})(\d{2})$/))) return m[1] + m[2] + m[3];
    if ((m = t.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[1] + m[2] + m[3];
    if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/))) {
      const a = m[3].length === 2 ? '20' + m[3] : m[3];
      return a + m[2].padStart(2, '0') + m[1].padStart(2, '0');
    }
    return '';
  }

  // Período AAAAMM de uma linha de movimento (campo de período ou data)
  function periodoDe(row, pfx) {
    const p = s(row[pfx + '_PERIODO']);
    if (/^\d{6}$/.test(p)) return p;
    let m = p.match(/^(\d{1,2})\/(\d{4})$/); // MM/AAAA
    if (m) return m[2] + m[1].padStart(2, '0');
    const arq = s(row[pfx + '_DATARQ']); // SRD: ano/mês de referência (AAAAMM)
    if (/^\d{6}$/.test(arq)) return arq;
    m = arq.match(/^(\d{1,2})\/(\d{4})$/);
    if (m) return m[2] + m[1].padStart(2, '0');
    for (const c of ['_DATA', '_DATAPAG', '_DATPGT', '_DTREF']) {
      const d = data(row[pfx + c]);
      if (d) return d.slice(0, 6);
    }
    return '';
  }

  const chave = (fil, mat) => cod(fil) + '|' + cod(mat);

  // ---------- SRV ----------
  function indexarSRV(srv) {
    const porCodigo = new Map(); // RV_COD -> [verbas]
    for (const r of srv || []) {
      const v = {
        filial: cod(r.RV_FILIAL), cod: cod(r.RV_COD), desc: s(r.RV_DESC),
        tipo: tipoVerba(r.RV_TIPOCOD), inss: sim(r.RV_INSS), irrf: sim(r.RV_IR), fgts: sim(r.RV_FGTS),
        refFer: sim(r.RV_REFFER), ref13: sim(r.RV_REF13), med13: sim(r.RV_MED13),
        unid: semAcento(r.RV_TIPO).charAt(0), perc: num(r.RV_PERC),
        consignado: sim(r.RV_EMPCONS), incCP: s(r.RV_INCCP), incIR: s(r.RV_INCIRF), incFGTS: s(r.RV_INCFGT), natureza: [s(r.RV_NATUREZ), s(r.RV_NATCONT)].find((x) => /^\d{4}$/.test(x)) || '',
        he: sim(r.RV_HE), dsrHe: sim(r.RV_DSRHE), incorp: sim(r.RV_INCORP), baseCalc: s(r.RV_BASECAL),
        codfol: digitos(r.RV_CODFOL) ? digitos(r.RV_CODFOL).padStart(4, '0').replace(/^0000$/, '') : ''
      };
      if (!v.cod) continue;
      if (!porCodigo.has(v.cod)) porCodigo.set(v.cod, []);
      porCodigo.get(v.cod).push(v);
    }
    return {
      porCodigo,
      get(c, filial) {
        const lista = porCodigo.get(cod(c));
        if (!lista) return null;
        return lista.find((v) => v.filial === cod(filial)) || lista.find((v) => !v.filial) || lista[0];
      },
      todas() { return [...porCodigo.values()].map((l) => l[0]); }
    };
  }

  // 13º: busca por código informado; senão pelo identificador de cálculo; na falta, pela descrição da verba.
  // adiant = desconto da 1ª parcela na 2ª parcela; pago1a = provento da 1ª parcela (roteiro 131 ou junto com férias)
  const PAPEIS_13 = ['inss', 'irrf', 'fgts', 'baseInss', 'baseIrrf', 'baseFgts', 'adiant', 'pago1a'];
  const RX13 = /(^|[^0-9])13([^0-9%]|$)|D[EÉ]CIMO|NATAL/i;
  // Verbas de situações especiais que não são o cálculo normal da 2ª parcela
  const RX_ESPECIAL = /RRA|DIF|DISS|DEVOL|RESC|PROV|BX\.|BAIXA|COR\.|RECUP|TRANS|0[.,]5|CONTRAPA|PENS|DEDUT|OUTR|MOD/;
  function papelPorDescricao13(v) {
    const d = v.desc.toUpperCase();
    if (!RX13.test(d) || RX_ESPECIAL.test(d)) return null;
    const ehInss = /INSS|PREVID/.test(d), ehIr = /\bIR\b|IRRF|I\.R|IMP.*RENDA/.test(d), ehFgts = /FGTS/.test(d);
    if (/BASE/.test(d)) return ehInss ? 'baseInss' : ehIr ? 'baseIrrf' : ehFgts ? 'baseFgts' : null;
    if (ehFgts) return 'fgts';
    if (v.tipo === '2' && ehInss) return 'inss';
    if (v.tipo === '2' && ehIr) return 'irrf';
    if (/1[ªAa°º.]?\s*(PARC|PRC)|ADIANT|ADTO|PRIMEIRA/.test(d)) return v.tipo === '2' ? 'adiant' : v.tipo === '1' ? 'pago1a' : null;
    return null;
  }

  // Movimento do período: SRC (período aberto) ou SRD (histórico). Nunca soma os dois no mesmo período.
  function normalizarSRD(r) {
    const o = { RC_FILIAL: r.RD_FILIAL, RC_MAT: r.RD_MAT, RC_PD: r.RD_PD, RC_VALOR: r.RD_VALOR, RC_HORAS: r.RD_HORAS, RC_PERIODO: periodoDe(r, 'RD'), _origem: 'SRD' };
    if (r.RD_ROTEIR !== undefined) o.RC_ROTEIR = r.RD_ROTEIR;
    if (r.RD_TIPO2 !== undefined) o.RC_TIPO2 = r.RD_TIPO2;
    if (r.RD_CC !== undefined) o.RC_CC = r.RD_CC;
    return o;
  }
  function movimentoDoPeriodo(dados, periodo) {
    const src = dados.SRC || [], srd = dados.SRD || [];
    const srcNoPeriodo = !periodo || src.some((r) => periodoDe(r, 'RC') === periodo || !periodoDe(r, 'RC'));
    const srdNoPeriodo = periodo ? srd.filter((r) => periodoDe(r, 'RD') === periodo) : [];
    if (srcNoPeriodo && src.length) return { linhas: src, origem: 'SRC', ignoradas: srdNoPeriodo.length };
    return { linhas: srdNoPeriodo.map(normalizarSRD), origem: 'SRD', ignoradas: 0 };
  }

  function papeis13(srvIdx, cfg) {
    const papeis = {};
    const cods = cfg.codigos13 || {};
    const ids13 = cfg.ids13 || IDS_PADRAO_13;
    const todas = srvIdx.todas();
    for (const p of PAPEIS_13) {
      const manuais = (cods[p] || []).map(cod).filter(Boolean);
      papeis[p] = new Set(manuais);
      if (manuais.length) continue;
      const ids = new Set(ids13[p] || []);
      for (const v of todas) if (v.codfol && ids.has(v.codfol)) papeis[p].add(v.cod);
    }
    // Descrição: completa os papéis que ficaram vazios; para a 1ª parcela paga, soma componentes (ATS, insalubridade...)
    for (const v of todas) {
      const p = papelPorDescricao13(v);
      if (!p || (cods[p] || []).length) continue;
      if (p === 'pago1a' || !papeis[p].size || papeis[p].porDescricao) { papeis[p].add(v.cod); if (p !== 'pago1a') papeis[p].porDescricao = true; }
    }
    papeis.pensao = papeisDasVerbas(srvIdx, cfg).pensao;
    return papeis;
  }

  // Monta conjuntos de códigos de verba por papel: por RV_CODFOL e/ou códigos informados manualmente
  function papeisDasVerbas(srvIdx, cfg) {
    const papeis = {};
    for (const papel of Object.keys(IDS_PADRAO)) {
      const ids = new Set((cfg.ids && cfg.ids[papel]) || IDS_PADRAO[papel]);
      const manuais = (cfg.codigos && cfg.codigos[papel]) || [];
      const set = new Set(manuais.map(cod).filter(Boolean));
      if (!manuais.length) for (const v of srvIdx.todas()) if (v.codfol && ids.has(v.codfol)) set.add(v.cod);
      papeis[papel] = set;
    }
    papeis.pensao = new Set(((cfg.codigos && cfg.codigos.pensao) || []).map(cod).filter(Boolean));
    if (!papeis.pensao.size) {
      for (const v of srvIdx.todas()) if (v.tipo === '2' && /PENS/i.test(v.desc) && /ALIM|\bAL\b/i.test(v.desc)) papeis.pensao.add(v.cod);
    }
    return papeis;
  }

  // ---------- 13º: avos, salário de referência e médias ----------
  // IDs de cálculo (RV_CODFOL) usados na conferência do valor do 13º. Editáveis em Parâmetros.
  const IDS_13_VALOR = {
    salario13: ['0024'],          // 13º 2ª parcela (o Protheus grava os avos no campo de horas)
    dif13: ['0028'],              // diferença de 2ª parcela
    mediaValor: ['0123'], mediaHoras: ['0124'],
    faltasDias: ['0054', '0242'], // faltas do mês, em dias
    faltasMesAnt: ['0203'],       // faltas do mês anterior
    salarioMes: ['0031']          // salário do mês (dias pagos no campo de horas)
  };
  const DIA = 86400000;
  const diasNoMes = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate();
  const msDe = (d) => Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8));
  const amdDe = (ms) => { const d = new Date(ms); return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0'); };
  // Dias do intervalo [ini, fim] (AAAAMMDD; fim vazio = em aberto) dentro do mês m/a
  function diasNoMesDoIntervalo(ini, fim, a, m) {
    const i0 = Date.UTC(a, m - 1, 1), f0 = Date.UTC(a, m - 1, diasNoMes(a, m));
    const i = Math.max(msDe(ini), i0), f = Math.min(fim ? msDe(fim) : f0, f0);
    return f >= i ? Math.round((f - i) / DIA) + 1 : 0;
  }
  // Afastamento da SR8: 'desconta' (todos os dias), 'desconta15' (doença/acidente: os 15 primeiros dias são pagos
  // pela empresa e contam), 'ignora' (conta como trabalhado). '' = não classificado.
  function classificarAfast(codigo, desc, cfgAfast) {
    const c = cod(codigo);
    for (const k of ['desconta', 'desconta15', 'ignora']) if ((cfgAfast[k] || []).map(cod).includes(c)) return k;
    const d = semAcento(desc);
    if (!d) return '';
    if (/FERIAS|MATERN|PATERN|GALA|NOJO|CASAMENTO|OBITO|DOAC|ALISTA|JURI|ELEIT|ABONAD/.test(d)) return 'ignora';
    if (/DOEN|ACID|ENFERM|INCAPAC/.test(d)) return 'desconta15';
    if (/FALTA|SUSP|NAO\s*REMUN|SEM\s*VENC|MILITAR|GREVE|CARCER|PRIS|RECLUS/.test(d)) return 'desconta';
    return '';
  }

  // Monta, por funcionário e mês do ano, faltas, dias de salário e verbas de média (SRD; SRC nos meses fora da SRD)
  function prepararAno13(dados, srv, ano, cfg13) {
    const ids = cfg13.ids;
    const movAno = new Map(), mesesComFolha = new Set();
    const reg = (k, m) => {
      if (!movAno.has(k)) movAno.set(k, new Map());
      const mm = movAno.get(k);
      if (!mm.has(m)) mm.set(m, { faltas: 0, salDias: 0, salValor: 0, fol: false, med: new Map() });
      return mm.get(m);
    };
    const usar = (fil, mat, pd, valor, horas, p, rot) => {
      if (!p || p.slice(0, 4) !== ano) return;
      if (rot !== undefined && s(rot) && !/^FOL$/i.test(s(rot))) return;
      const m = +p.slice(4, 6), k = chave(fil, mat);
      const rec = reg(k, m);
      rec.fol = true; mesesComFolha.add(m);
      const v = srv.get(pd, fil);
      if (!v) return;
      const h = num(horas), val = num(valor);
      if (ids.faltasDias.includes(v.codfol)) rec.faltas += h;
      else if (ids.faltasMesAnt.includes(v.codfol) && m > 1) reg(k, m - 1).faltas += h;
      else if (ids.salarioMes.includes(v.codfol)) { rec.salDias += h; rec.salValor += val; }
      if (v.tipo === '1' && v.med13) {
        const a = rec.med.get(v.cod) || { valor: 0, horas: 0 };
        a.valor += val; a.horas += h; rec.med.set(v.cod, a);
      }
    };
    const periodosSRD = new Set();
    for (const r of dados.SRD || []) { const p = periodoDe(r, 'RD'); periodosSRD.add(p); usar(r.RD_FILIAL, r.RD_MAT, r.RD_PD, r.RD_VALOR, r.RD_HORAS, p, r.RD_ROTEIR); }
    for (const r of dados.SRC || []) { const p = periodoDe(r, 'RC'); if (!periodosSRD.has(p)) usar(r.RC_FILIAL, r.RC_MAT, r.RC_PD, r.RC_VALOR, r.RC_HORAS, p, r.RC_ROTEIR); }

    const sr8 = new Map();
    for (const r of dados.SR8 || []) {
      const ini = data(r.R8_DATAINI);
      if (!ini) continue;
      let fim = data(r.R8_DATAFIM);
      if (!fim && num(r.R8_DURACAO) > 0) fim = amdDe(msDe(ini) + (num(r.R8_DURACAO) - 1) * DIA);
      if (fim && fim < ano + '0101') continue;
      if (ini > ano + '1231') continue;
      const k = chave(r.R8_FILIAL, r.R8_MAT);
      if (!sr8.has(k)) sr8.set(k, []);
      const tipo = s(r.R8_TIPOAFA) || s(r.R8_TIPO);
      sr8.get(k).push({ ini, fim, tipo, desc: s(r.R8_DESC) || (/[A-Za-z]{4,}/.test(tipo) ? tipo : ''), classe: classificarAfast(tipo, s(r.R8_DESC) || tipo, cfg13.afast) });
    }
    const sr3 = new Map();
    for (const r of dados.SR3 || []) {
      const k = chave(r.R3_FILIAL, r.R3_MAT);
      if (!sr3.has(k)) sr3.set(k, []);
      sr3.get(k).push(r);
    }
    return { ano, movAno, mesesComFolha, sr8, sr3, temSR8: (dados.SR8 || []).length > 0, temSR3: (dados.SR3 || []).length > 0 };
  }

  function conferirValor13(f, filial, linhas, srv, prep, cfg13, tol) {
    const ids = cfg13.ids;
    const ano = prep.ano, a = +ano;
    const k = chave(filial, f.RA_MAT);
    const alertas = [];
    let incerto = false;
    const temId = (v, papel) => !!v && (ids[papel] || []).includes(v.codfol);
    const movF = prep.movAno.get(k) || new Map();

    // Salário de referência: SR3 (último valor até dezembro) ou salário atual da SRA
    const cat = cod(semAcento(f.RA_CATFUNC)).charAt(0);
    const hrsMes = num(f.RA_HRSMES) || 220;
    let salBase = num(f.RA_SALARIO), origemSal = 'SRA (salário atual)';
    const h3 = (prep.sr3.get(k) || []).filter((r) => data(r.R3_DATA) && data(r.R3_DATA) <= ano + '1231');
    if (h3.length) {
      const sal = h3.filter((r) => { const pd = s(r.R3_PD); return !pd || /^0+$/.test(pd); });
      const lista = (sal.length ? sal : h3).sort((x, y) => (data(x.R3_DATA) + s(x.R3_SEQ)).localeCompare(data(y.R3_DATA) + s(y.R3_SEQ)));
      const ult = lista[lista.length - 1];
      salBase = num(ult.R3_VALOR);
      const d = data(ult.R3_DATA);
      origemSal = `SR3 (${d.slice(6, 8)}/${d.slice(4, 6)}/${d.slice(0, 4)})`;
    }
    const salRef = r2(cat === 'H' ? salBase * hrsMes : cat === 'D' ? salBase * 30 : salBase);
    if (cat && !['M', 'H', 'D'].includes(cat)) { alertas.push(`Categoria funcional "${cat}": confira se o 13º se aplica e como é calculado.`); incerto = true; }
    if (!salRef) { alertas.push('Salário não informado na SRA (coluna Salário).'); incerto = true; }

    // Sem SR3: compara o salário do cadastro com o salário pago (30 dias) no último mês do ano com folha
    if (!h3.length && salRef) {
      const mesesSal = [...movF.entries()].filter(([, r]) => r.salDias >= 30).sort((x, y) => y[0] - x[0]);
      if (mesesSal.length) {
        const [m, r] = mesesSal[0];
        const pago = r2(r.salValor / r.salDias * 30 * (cat === 'H' ? 1 : 1));
        if (cat !== 'H' && Math.abs(pago - salRef) > 1) alertas.push(`Salário pago em ${String(m).padStart(2, '0')}/${ano} equivale a R$ ${pago.toFixed(2)} (30 dias), diferente do cadastro (R$ ${salRef.toFixed(2)}). Houve alteração salarial? Suba a SR3 para usar o histórico.`);
      }
    }

    // Avos: mês com 15 dias ou mais de trabalho dentro do contrato, descontando faltas e afastamentos
    const adm = data(f.RA_ADMISSA) || ano + '0101', dem = data(f.RA_DEMISSA);
    const ini = adm > ano + '0101' ? adm : ano + '0101';
    const fim = dem && dem < ano + '1231' ? dem : ano + '1231';
    const afast = prep.sr8.get(k) || [];
    const naoClass = new Set();
    const meses = [];
    let avos = 0;
    for (let m = 1; m <= 12; m++) {
      const dias = ini <= fim ? diasNoMesDoIntervalo(ini, fim, a, m) : 0;
      const mv = movF.get(m) || {};
      const obs = [];
      if (!dias) { meses.push({ m, dias: 0, falta: 0, afast: 0, trab: 0, avo: false, obs: m < +ini.slice(4, 6) || ini.slice(0, 4) > ano ? 'antes da admissão' : 'após o desligamento' }); continue; }
      const falta = Math.min(mv.faltas || 0, dias);
      let diasAfast = 0;
      for (const x of afast) {
        if (x.classe === 'ignora') continue;
        if (!x.classe) { if (diasNoMesDoIntervalo(x.ini, x.fim, a, m)) { naoClass.add(x.tipo || '(sem tipo)'); obs.push(`afastamento ${x.tipo || ''} não classificado`); } continue; }
        const iniDesc = x.classe === 'desconta15' ? amdDe(msDe(x.ini) + 15 * DIA) : x.ini;
        const n = x.fim && iniDesc > x.fim ? 0 : diasNoMesDoIntervalo(iniDesc, x.fim, a, m);
        if (n) { diasAfast += n; obs.push(`${n} dia(s) de afastamento ${x.tipo}${x.desc && x.desc !== x.tipo ? ' ' + x.desc : ''}`); }
      }
      if (falta) obs.push(`${falta} falta(s)`);
      const trab = Math.max(0, dias - falta - diasAfast);
      const avo = trab >= 15;
      if (avo) avos++;
      // Sem SR8: pistas de afastamento pela folha
      if (!prep.temSR8 && avo && prep.mesesComFolha.has(m)) {
        if (!mv.fol) { obs.push('sem folha no mês (afastamento?)'); incerto = true; }
        else if (mv.salDias && mv.salDias < 15 && dias >= 15) { obs.push(`salário pago com ${mv.salDias} dia(s) (afastamento?)`); incerto = true; }
      }
      meses.push({ m, dias, falta, afast: diasAfast, trab, avo, obs: obs.join('; ') });
    }
    if (naoClass.size) { alertas.push(`Afastamento(s) da SR8 sem classificação (${[...naoClass].join(', ')}): não descontaram avos. Classifique em Parâmetros › 13º.`); incerto = true; }

    // Valores do Protheus no roteiro do 13º
    let sistema = 0, avosSistema = null, mediaSistema = 0;
    const outros = [];
    for (const l of linhas) {
      const v = srv.get(l.RC_PD, filial);
      if (!v) continue;
      const val = num(l.RC_VALOR);
      if (temId(v, 'salario13')) { sistema += val; avosSistema = Math.max(avosSistema || 0, num(l.RC_HORAS)); }
      else if (temId(v, 'dif13')) sistema += val;
      else if (temId(v, 'mediaValor') || temId(v, 'mediaHoras')) mediaSistema += val;
      else if (v.tipo === '1' && (v.ref13 || RX13.test(v.desc))) outros.push({ pd: v.cod, desc: v.desc, valor: val, horas: num(l.RC_HORAS) });
    }

    // Médias: verbas com "Média 13º = Sim" pagas na folha de janeiro até o mês configurado
    const ate = cfg13.mediaAte;
    const somaVerbas = new Map();
    for (const [m, rec] of movF) {
      if (m > ate) continue;
      for (const [pd, x] of rec.med) { const t = somaVerbas.get(pd) || { valor: 0, horas: 0 }; t.valor += x.valor; t.horas += x.horas; somaVerbas.set(pd, t); }
    }
    // Divisor: meses do período com contrato e sem afastamento (faltas não tiram o mês da média)
    const divisor = cfg13.divisor === '12' ? 12 : Math.max(1, meses.filter((x) => x.m <= ate && x.dias >= 15 && x.dias - x.afast >= 15).length);
    const valorHora = salRef / (cat === 'H' ? hrsMes : hrsMes);
    const verbasMedia = [];
    let mediaMensal = 0;
    for (const [pd, t] of somaVerbas) {
      const v = srv.get(pd, filial);
      let media;
      if (v && v.unid === 'H' && t.horas) {
        const fator = v.perc ? (v.perc >= 100 ? v.perc / 100 : 1 + v.perc / 100) : 1;
        media = t.horas / divisor * valorHora * fator;
        verbasMedia.push({ pd, desc: v.desc, soma: r2(t.valor), horas: r2(t.horas), unid: 'horas', media: r2(media) });
      } else {
        media = t.valor / divisor;
        verbasMedia.push({ pd, desc: v ? v.desc : '', soma: r2(t.valor), horas: 0, unid: 'valor', media: r2(media) });
      }
      mediaMensal += media;
    }
    const media13 = r2(mediaMensal * avos / 12);

    const esperado = r2(salRef * avos / 12);
    const dif = r2(sistema - esperado);
    if (avosSistema !== null && avosSistema !== avos) alertas.push(`Avos: o Protheus considerou ${avosSistema}/12 e o recálculo deu ${avos}/12.`);
    if (avosSistema) {
      const salProtheus = r2(sistema / avosSistema * 12);
      if (salRef && Math.abs(salProtheus - salRef) > Math.max(tol, 0.05) * 12 / avosSistema + 0.01) alertas.push(`O valor do Protheus corresponde a salário de R$ ${salProtheus.toFixed(2)} (referência usada: R$ ${salRef.toFixed(2)}, ${origemSal}).`);
    }
    if (avosSistema === null) alertas.push('Verba do 13º (ID 0024) não encontrada no roteiro: valor do Protheus considerado zero.');
    const difMedia = r2(mediaSistema - media13);
    if (Math.abs(difMedia) > tol) alertas.push(`Médias: Protheus R$ ${mediaSistema.toFixed(2)}, recálculo R$ ${media13.toFixed(2)} (média de jan a ${String(ate).padStart(2, '0')}, ÷ ${divisor}). Regras de média variam: confira a configuração.`);

    const principalOk = Math.abs(dif) <= tol && (avosSistema === null || avosSistema === avos);
    const st = principalOk && Math.abs(difMedia) <= tol && !naoClass.size ? 'ok' : (!principalOk && !incerto ? 'div' : 'atencao');

    return {
      salRef, salBase, origemSal, categoria: cat || 'M', hrsMes, admissao: data(f.RA_ADMISSA), demissao: dem,
      avos, avosSistema, meses, esperado, sistema: r2(sistema), dif,
      media: { calculada: media13, mensal: r2(mediaMensal), sistema: r2(mediaSistema), dif: difMedia, divisor, ate, verbas: verbasMedia },
      outros, status: st, valor: esperado, alertas
    };
  }


  // ---------- INSS parte empresa e totais para DCTFWeb / FGTS Digital ----------
  // IDs de cálculo (RV_CODFOL). Editáveis em Parâmetros.
  const IDS_EMPRESA = {
    patronal: ['0148'], terceiros: ['0149'], rat: ['0150'],
    entidades: ['0184', '0185', '0186', '0187', '0188', '0189', '0190', '0191', '0192', '0193', '0200', '0201', '0204'],
    salFamilia: ['0034'], salMaternidade: ['0040', '0407']
  };
  const IDS_GUIA = {
    segurados: ['0064', '0065', '0070'], baseInss: ['0013', '0014', '0019', '0020'],
    fgts: ['0018', '0109'], fgtsResc: ['0119', '0214'], multaFgts: ['0120']
  };
  const ROT_EMP = { patronal: 'INSS empresa (Protheus)', terceiros: 'Terceiros (Protheus)', rat: 'RAT/FAP (Protheus)', entidades: 'Terceiros por entidade (informativo)', salFamilia: 'Salário-família (dedução na DCTFWeb)', salMaternidade: 'Salário-maternidade (dedução na DCTFWeb)' };
  const COMP_EMP = ['patronal', 'rat', 'terceiros'];

  function papelPorId(srv, mapaIds) {
    const m = new Map();
    for (const v of srv.todas()) for (const [p, ids] of Object.entries(mapaIds)) if (v.codfol && (ids || []).includes(v.codfol) && !m.has(v.cod)) m.set(v.cod, p);
    return m;
  }
  const pctDe = (v, base) => (base > 0 && v > 0 ? Math.round(v / base * 10000) / 100 : null); // em %, 2 casas
  function moda(lista) {
    const c = new Map();
    for (const x of lista) if (x !== null) c.set(x, (c.get(x) || 0) + 1);
    let m = null, n = 0;
    for (const [x, q] of c) if (q > n) { m = x; n = q; }
    return m;
  }
  // Regras informadas em Parâmetros: [{ filial, cc, patronal, rat, terceiros }] ('*' = qualquer). A mais específica vence.
  function regraDe(regras, filial, cc) {
    let melhor = null, pts = -1;
    for (const r of regras || []) {
      const rf = cod(r.filial || '*'), rc = cod(r.cc || '*');
      if ((rf !== '*' && rf !== filial) || (rc !== '*' && rc !== cc)) continue;
      const p = (rf !== '*' ? 2 : 0) + (rc !== '*' ? 1 : 0);
      if (p > pts) { pts = p; melhor = r; }
    }
    return melhor;
  }

  // Confere patronal, RAT e terceiros de cada funcionário e devolve os percentuais praticados por filial/centro de custo
  function aplicarEncargos(funcionarios, cfg, tol) {
    const regras = (cfg.encargos && cfg.encargos.regras) || [];
    const grupos = new Map();
    const chaveG = (f, comCC) => f.filial + '|' + (comCC ? f.cc : '*') + '|' + (f.ci ? 'CI' : '');
    const baseInf = (f) => f.empresaSis.base || f.baseEmp;
    for (const f of funcionarios) {
      for (const comCC of [true, false]) {
        const k = chaveG(f, comCC);
        if (!grupos.has(k)) grupos.set(k, { filial: f.filial, cc: comCC ? f.cc : '*', ci: f.ci, n: 0, patronal: [], rat: [], terceiros: [] });
        const g = grupos.get(k);
        g.n++;
        for (const c of COMP_EMP) g[c].push(pctDe(f.empresaSis[c], baseInf(f)));
      }
    }
    const praticado = new Map();
    for (const [k, g] of grupos) praticado.set(k, { patronal: moda(g.patronal), rat: moda(g.rat), terceiros: moda(g.terceiros) });

    for (const f of funcionarios) {
      const regra = regraDe(regras, f.filial, f.cc);
      const pg = praticado.get(chaveG(f, true)), pf = praticado.get(chaveG(f, false));
      const pct = {}, origem = {};
      for (const c of COMP_EMP) {
        if (regra && regra[c] !== undefined && regra[c] !== '' && regra[c] !== null) { pct[c] = +regra[c]; origem[c] = 'parâmetro'; }
        else if (pg[c] !== null) { pct[c] = pg[c]; origem[c] = 'praticado no CC'; }
        else if (pf[c] !== null) { pct[c] = pf[c]; origem[c] = 'praticado na filial'; }
        else { pct[c] = 0; origem[c] = 'sem percentual'; }
      }
      const base = f.baseEmp;
      const comp = {};
      let difTotal = 0, ok = true;
      const alertasEmp = [];
      for (const c of COMP_EMP) {
        const valor = r2(base * pct[c] / 100), sistema = r2(f.empresaSis[c]);
        const dif = r2(sistema - valor);
        comp[c] = { pct: pct[c], origem: origem[c], valor, sistema, dif, pctSistema: pctDe(sistema, baseInf(f)) };
        difTotal += dif;
        if (Math.abs(dif) > tol) ok = false;
        const nomeC = c === 'patronal' ? 'INSS empresa' : c === 'rat' ? 'RAT/FAP' : 'Terceiros', p2 = (x) => x.toFixed(2).replace('.', ',') + '%';
        if (comp[c].pctSistema !== null && Math.abs(comp[c].pctSistema - pct[c]) >= 0.01) alertasEmp.push(`${nomeC}: o Protheus aplicou ${p2(comp[c].pctSistema)} e o esperado é ${p2(pct[c])} (${origem[c]}).`);
        else if (comp[c].pctSistema === null && valor > tol) alertasEmp.push(`${nomeC}: sem lançamento no Protheus (esperado R$ ${valor.toFixed(2).replace('.', ',')} = ${p2(pct[c])} da base).`);
        else if (Math.abs(dif) > tol) alertasEmp.push(`${nomeC}: diferença de R$ ${dif.toFixed(2).replace('.', ',')} vem da base (Protheus R$ ${r2(baseInf(f)).toFixed(2).replace('.', ',')}, recalculada R$ ${base.toFixed(2).replace('.', ',')}).`);
      }
      f.empresa = {
        base, baseSistema: r2(f.empresaSis.base), cc: f.cc, ci: f.ci, ...comp,
        total: { valor: r2(COMP_EMP.reduce((a, c) => a + comp[c].valor, 0)), sistema: r2(COMP_EMP.reduce((a, c) => a + comp[c].sistema, 0)), dif: r2(difTotal) },
        salFamilia: r2(f.empresaSis.salFamilia), salMaternidade: r2(f.empresaSis.salMaternidade), entidades: r2(f.empresaSis.entidades),
        status: ok ? 'ok' : 'div', alertas: alertasEmp
      };
      if (!ok) for (const a of alertasEmp) f.alertas.push(a);
    }

    return [...grupos.values()].filter((g) => g.cc !== '*' || true).map((g) => {
      const p = praticado.get(g.filial + '|' + g.cc + '|' + (g.ci ? 'CI' : ''));
      const regra = regraDe(regras, g.filial, g.cc === '*' ? '' : g.cc);
      const variacoes = funcionarios.filter((f) => f.filial === g.filial && (g.cc === '*' || f.cc === g.cc) && !!f.ci === !!g.ci && f.empresa.status !== 'ok').length;
      return { filial: g.filial, cc: g.cc, ci: !!g.ci, n: g.n, praticado: p, parametro: regra ? { patronal: regra.patronal, rat: regra.rat, terceiros: regra.terceiros } : null, divergentes: variacoes };
    }).sort((a, b) => (a.filial + (a.cc === '*' ? '' : a.cc)).localeCompare(b.filial + (b.cc === '*' ? '' : b.cc)));
  }

  // Totais da competência por filial, de todos os roteiros (SRC/SRD) e das rescisões (SRR, exceto férias),
  // no formato das guias: DCTFWeb mensal, DCTFWeb do 13º (roteiro 132) e FGTS Digital.
  function totaisCompetencia(dados, periodo, cfg, filialFiltro) {
    const srv = indexarSRV(dados.SRV);
    const ids = { ...IDS_GUIA, ...IDS_EMPRESA, ...(cfg.idsEmpresa || {}), ...(cfg.idsGuia || {}) };
    const papel = papelPorId(srv, ids);
    const filiais = new Map();
    const novo = () => ({ segurados: 0, baseInss: 0, patronal: 0, rat: 0, terceiros: 0, entidades: 0, salFamilia: 0, salMaternidade: 0, fgts: 0, fgtsResc: 0, multaFgts: 0, trab: new Set() });
    const acc = (fil, grupo) => {
      const f = cod(fil);
      if (!filiais.has(f)) filiais.set(f, { mensal: novo(), anual13: novo() });
      return filiais.get(f)[grupo];
    };
    const roteirosUsados = new Set();
    const somar = (fil, mat, pd, valor, rot, origem) => {
      if (filialFiltro && cod(fil) !== filialFiltro) return;
      const grupo = /^132$/.test(s(rot)) ? 'anual13' : 'mensal';
      const a = acc(fil, grupo);
      a.trab.add(cod(mat));
      roteirosUsados.add(origem + ' ' + (s(rot) || '(sem roteiro)'));
      const p = papel.get(cod(pd));
      if (p) a[p] += num(valor);
    };
    // SRC tem prioridade sobre a SRD no mesmo período e roteiro (evita somar em dobro)
    const rotSRC = new Set((dados.SRC || []).filter((r) => periodoDe(r, 'RC') === periodo).map((r) => s(r.RC_ROTEIR)));
    for (const r of dados.SRC || []) if (periodoDe(r, 'RC') === periodo) somar(r.RC_FILIAL, r.RC_MAT, r.RC_PD, r.RC_VALOR, r.RC_ROTEIR, 'SRC');
    for (const r of dados.SRD || []) if (periodoDe(r, 'RD') === periodo && !rotSRC.has(s(r.RD_ROTEIR))) somar(r.RD_FILIAL, r.RD_MAT, r.RD_PD, r.RD_VALOR, r.RD_ROTEIR, 'SRD');
    const comMov = new Set();
    for (const r of dados.SRC || []) if (periodoDe(r, 'RC') === periodo) comMov.add(chave(r.RC_FILIAL, r.RC_MAT));
    for (const r of dados.SRD || []) if (periodoDe(r, 'RD') === periodo) comMov.add(chave(r.RD_FILIAL, r.RD_MAT));
    for (const r of dados.SRR || []) {
      if (periodoDe(r, 'RR') !== periodo) continue;
      if (/^FER/i.test(s(r.RR_ROTEIR)) || /^F$/i.test(s(r.RR_TIPO3))) continue; // férias já entram na folha do mês
      if (comMov.has(chave(r.RR_FILIAL, r.RR_MAT))) continue; // rescisão já integrada ao movimento (SRC/SRD)
      somar(r.RR_FILIAL, r.RR_MAT, r.RR_PD, r.RR_VALOR, r.RR_ROTEIR || 'RES', 'SRR');
    }
    const fechar = (a) => {
      const o = {};
      for (const k of Object.keys(a)) if (k !== 'trab') o[k] = r2(a[k]);
      o.trabalhadores = a.trab.size;
      o.dctfweb = r2(a.segurados + a.patronal + a.rat + a.terceiros - a.salFamilia - a.salMaternidade);
      o.fgtsDigital = r2(a.fgts);
      return o;
    };
    const linhas = [...filiais.entries()].sort().map(([filial, g]) => ({ filial, mensal: fechar(g.mensal), anual13: fechar(g.anual13) }));
    const total = { mensal: novo(), anual13: novo() };
    for (const [, g] of filiais) for (const grupo of ['mensal', 'anual13']) for (const k of Object.keys(g[grupo])) { if (k === 'trab') g[grupo].trab.forEach((x) => total[grupo].trab.add(x)); else total[grupo][k] += g[grupo][k]; }
    return { periodo, filiais: linhas, total: { mensal: fechar(total.mensal), anual13: fechar(total.anual13) }, roteiros: [...roteirosUsados].sort() };
  }

  // ---------- Verbas por referência (horas/dias × valor) ----------
  const IDS_REF = {
    salario: ['0031'], salarioMes: ['0318'], faltas: ['0054', '0242'], atrasos: ['0055', '0243'],
    dsrHe: ['0035'], periculosidade: ['0036'], insalubridade: ['0037', '0038', '0039'], ats: ['0005']
  };
  const SALARIO_MINIMO = { 2025: 1518.00, 2026: 1621.00 };

  // Feriados nacionais (Lei 662/49, 6.802/80, 14.759/23 e Sexta-feira Santa) + feriados informados (DD/MM)
  function pascoa(a) {
    const b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((c + 8) / 25), h = Math.floor((c - g + 1) / 3);
    const i = (19 * b + c - e - h + 15) % 30, k = Math.floor(d / 4), l = d % 4, m = (32 + 2 * f + 2 * k - i - l) % 7, n = Math.floor((b + 11 * i + 22 * m) / 451);
    const mes = Math.floor((i + m - 7 * n + 114) / 31), dia = ((i + m - 7 * n + 114) % 31) + 1;
    return Date.UTC(a, mes - 1, dia);
  }
  function feriadosDoAno(a, extras) {
    const lista = ['01/01', '21/04', '01/05', '07/09', '12/10', '02/11', '15/11', '20/11', '25/12'].concat(extras || []);
    const set = new Set(lista.map((x) => { const [d, m] = String(x).split('/'); return a + String(m).padStart(2, '0') + String(d).padStart(2, '0'); }));
    set.add(amdDe(pascoa(a) - 2 * DIA)); // Sexta-feira Santa
    return set;
  }
  // Dias úteis (segunda a sábado, exceto feriados) e dias de DSR (domingos + feriados) do mês
  function calendarioMes(periodo, extras) {
    const a = +periodo.slice(0, 4), m = +periodo.slice(4, 6);
    const fer = feriadosDoAno(a, extras);
    let uteis = 0, dsr = 0;
    for (let d = 1; d <= diasNoMes(a, m); d++) {
      const dt = Date.UTC(a, m - 1, d);
      if (new Date(dt).getUTCDay() === 0 || fer.has(amdDe(dt))) dsr++; else uteis++;
    }
    return { uteis, dsr };
  }

  // Classifica a verba para a conferência por referência
  function tipoReferencia(v, ids) {
    const d = semAcento(v.desc);
    const tem = (p) => (ids[p] || []).includes(v.codfol);
    if (tem('salario')) return 'salario';
    if (tem('faltas')) return 'faltas';
    if (tem('atrasos')) return 'atrasos';
    if (tem('dsrHe')) return 'dsrHe';
    if (v.tipo !== '1') return '';
    const especial = /13|FER|ABONO|MATERN|RESC|AVISO|DIF|SOBRE|S\/|ANT\b|MES ANT/.test(d);
    if (v.he || /H\.?\s*EXTRA|HORA\s*EXTRA|\bH\.?E\.?\s*\d/.test(d)) return especial ? '' : 'he';
    if (/NOTURN/.test(d) && v.unid === 'H') return especial ? '' : 'noturno';
    if (tem('periculosidade') || (/PERICUL/.test(d) && v.perc > 0 && v.perc < 100)) return especial ? '' : 'periculosidade';
    if (tem('insalubridade') || (/INSALUB/.test(d) && v.perc > 0 && v.perc < 100)) return especial ? '' : 'insalubridade';
    if (tem('ats') || /QUINQ|ANUENIO|BIENIO|TRIENIO|QUADRIEN|TEMPO\s*SERV|\bATS\b/.test(d)) return especial ? '' : 'ats';
    return '';
  }
  const ROT_REF = { salario: 'Salário', faltas: 'Faltas', atrasos: 'Atrasos', dsrHe: 'DSR s/ horas extras', he: 'Hora extra', noturno: 'Adicional noturno', periculosidade: 'Periculosidade', insalubridade: 'Insalubridade', ats: 'Adicional por tempo de serviço' };

  function conferirReferencias(f, filial, linhas, srv, ctx) {
    const { periodo, tol, ids, sr3, cal, salMinimo } = ctx;
    const k = chave(filial, f.RA_MAT);
    const cat = cod(semAcento(f.RA_CATFUNC)).charAt(0);
    const hrsMes = num(f.RA_HRSMES) || 220;
    const fimMes = periodo + String(diasNoMes(+periodo.slice(0, 4), +periodo.slice(4, 6))).padStart(2, '0');
    const alertas = [];

    // Salário contratual do mês: SR3 (vigente no mês) > verba "salário do mês" do Protheus (0318) > salário atual da SRA
    const vv = (l) => srv.get(l.RC_PD, filial);
    let salRef = 0, origemSal = '';
    const h3 = (sr3.get(k) || []).filter((r) => data(r.R3_DATA) && data(r.R3_DATA) <= fimMes);
    if (h3.length) {
      const sal = h3.filter((r) => { const pd = s(r.R3_PD); return !pd || /^0+$/.test(pd); });
      const ult = (sal.length ? sal : h3).sort((x, y) => (data(x.R3_DATA) + s(x.R3_SEQ)).localeCompare(data(y.R3_DATA) + s(y.R3_SEQ))).pop();
      salRef = num(ult.R3_VALOR); origemSal = 'SR3';
    }
    const salMesProtheus = linhas.filter((l) => { const v = vv(l); return v && (ids.salarioMes || []).includes(v.codfol); }).reduce((a, l) => a + num(l.RC_VALOR), 0);
    if (!salRef && salMesProtheus) { salRef = salMesProtheus; origemSal = 'salário do mês (Protheus)'; }
    if (!salRef) { salRef = num(f.RA_SALARIO); origemSal = 'SRA (salário atual)'; }
    if (cat === 'H' && origemSal !== 'salário do mês (Protheus)') salRef = salRef * hrsMes;
    if (cat === 'D' && origemSal !== 'salário do mês (Protheus)') salRef = salRef * 30;
    salRef = r2(salRef);

    // Dias de salário no mês e verbas que integram a hora (Incorp. Sal. = Sim), em valor de mês cheio
    const linhaSal = linhas.filter((l) => tipoReferencia(vv(l) || {}, ids) === 'salario');
    const diasSal = linhaSal.reduce((a, l) => a + num(l.RC_HORAS), 0);
    const fatorMes = diasSal > 0 && diasSal < 30 ? 30 / diasSal : 1;
    let integra = 0;
    for (const l of linhas) { const v = vv(l); if (v && v.tipo === '1' && v.incorp && tipoReferencia(v, ids) !== 'salario') integra += num(l.RC_VALOR) * fatorMes; }
    const horaBase = (salRef + integra) / hrsMes;

    // Soma das verbas que entram no DSR de horas extras
    let baseDsr = 0;
    const temFlagDsr = linhas.some((l) => { const v = vv(l); return v && v.dsrHe; });
    for (const l of linhas) { const v = vv(l); if (v && v.tipo === '1' && (temFlagDsr ? v.dsrHe : ['he', 'noturno'].includes(tipoReferencia(v, ids)))) baseDsr += num(l.RC_VALOR); }

    const itens = [];
    for (const l of linhas) {
      const v = vv(l);
      if (!v) continue;
      const tipo = tipoReferencia(v, ids);
      if (!tipo) continue;
      const ref = num(l.RC_HORAS), valor = num(l.RC_VALOR);
      let esperado = null, formula = '', incerto = false;
      const fx = (x, c = 2) => x.toFixed(c).replace('.', ',');
      if (tipo === 'salario') {
        if (ref > 31) { esperado = ref * (salRef / hrsMes); formula = `${fx(ref)} h × ${fx(salRef / hrsMes, 4)}`; }
        else { esperado = salRef / 30 * ref; formula = `${fx(salRef)} ÷ 30 × ${fx(ref, 0)} dia(s)`; }
        if (origemSal === 'SRA (salário atual)') incerto = true;
      } else if (tipo === 'faltas') {
        esperado = (salRef + integra) / 30 * ref; formula = `${fx(salRef + integra)} ÷ 30 × ${fx(ref, 0)} dia(s)`;
      } else if (tipo === 'atrasos' || tipo === 'he' || tipo === 'noturno') {
        let fator = 1;
        if (tipo === 'he') { const m = v.desc.match(/(\d{2,3})\s*%/); fator = v.perc > 100 ? v.perc / 100 : m ? 1 + +m[1] / 100 : v.perc > 0 && v.perc < 100 ? 1 + v.perc / 100 : 1.5; }
        if (tipo === 'noturno') fator = v.perc > 0 && v.perc < 100 ? v.perc / 100 : v.perc > 100 ? (v.perc - 100) / 100 : 0.2;
        esperado = ref * horaBase * fator; formula = `${fx(ref)} h × ${fx(horaBase, 4)} × ${fx(fator, 2)}`;
      } else if (tipo === 'dsrHe') {
        esperado = cal.uteis ? baseDsr / cal.uteis * cal.dsr : 0; formula = `${fx(baseDsr)} ÷ ${cal.uteis} dias úteis × ${cal.dsr} DSR`; incerto = true;
      } else if (tipo === 'periculosidade') {
        const p = v.perc > 0 && v.perc < 100 ? v.perc : 30;
        esperado = salRef * p / 100 / fatorMes; formula = `${fx(salRef)} × ${fx(p, 0)}%${fatorMes !== 1 ? ' × ' + diasSal + '/30' : ''}`;
      } else if (tipo === 'insalubridade') {
        const p = v.perc > 0 && v.perc < 100 ? v.perc : 20;
        const sobreMinimo = !/SALARIO\s*BASE/.test(semAcento(v.baseCalc)) || /MINIMO/.test(semAcento(v.baseCalc));
        const base = sobreMinimo ? salMinimo : salRef;
        esperado = base * p / 100 / fatorMes; formula = `${fx(base)} (${sobreMinimo ? 'salário mínimo' : 'salário'}) × ${fx(p, 0)}%${fatorMes !== 1 ? ' × ' + diasSal + '/30' : ''}`;
        incerto = sobreMinimo; // convenção pode usar piso
      } else if (tipo === 'ats') {
        esperado = null; // conferido pela conta reversa (percentual por período) após todos os funcionários
      }
      itens.push({ pd: v.cod, desc: v.desc, tipo, rotulo: ROT_REF[tipo], ref, valor: r2(valor), esperado: esperado === null ? null : r2(esperado), formula, incerto, anosCasa: tipo === 'ats' ? Math.floor((msDe(fimMes) - msDe(data(f.RA_ADMISSA) || fimMes)) / (365.25 * DIA)) : 0, baseAts: salRef / fatorMes });
    }
    for (const it of itens) {
      if (it.esperado === null) continue;
      it.dif = r2(it.valor - it.esperado);
      const tolItem = tol + 0.01 * Math.ceil((it.ref || 1) / 10);
      it.status = Math.abs(it.dif) <= tolItem ? 'ok' : it.incerto ? 'atencao' : 'div';
    }
    if (salMesProtheus && origemSal === 'SR3' && Math.abs(salMesProtheus - salRef) > 0.05) alertas.push(`Salário do mês no Protheus (R$ ${salMesProtheus.toFixed(2)}) difere da SR3 (R$ ${salRef.toFixed(2)}).`);
    return { salRef, origemSal, horaBase: Math.round(horaBase * 10000) / 10000, hrsMes, integra: r2(integra), diasSal, cal, itens, alertas };
  }

  // ATS: percentual por período (anuênio 1, biênio 2, triênio 3, quadriênio 4, quinquênio 5 anos) pela conta reversa
  function fecharATS(funcionarios, pctParam) {
    const per = (d) => /ANUENIO/.test(d) ? 1 : /BIENIO/.test(d) ? 2 : /TRIENIO/.test(d) ? 3 : /QUADRIEN/.test(d) ? 4 : /QUINQ/.test(d) ? 5 : 0;
    const grupos = new Map();
    const lista = [];
    for (const f of funcionarios) for (const it of (f.referencias ? f.referencias.itens : [])) {
      if (it.tipo !== 'ats') continue;
      const p = per(semAcento(it.desc));
      const n = p ? Math.floor(it.anosCasa / p) : 0;
      it.periodos = n; it.anosPeriodo = p;
      it.pctAplicado = it.baseAts > 0 ? Math.round(it.valor / it.baseAts * 10000) / 100 : null;
      if (n > 0 && it.pctAplicado !== null) { const g = grupos.get(it.pd) || []; g.push(Math.round(it.pctAplicado / n * 100) / 100); grupos.set(it.pd, g); }
      lista.push([f, it]);
    }
    for (const [f, it] of lista) {
      const amostra = grupos.get(it.pd) || [];
      const porPeriodo = pctParam > 0 ? pctParam : amostra.length >= 3 ? moda(amostra) : null;
      const origemPct = pctParam > 0 ? 'parâmetro' : 'praticado por período';
      if (it.periodos && porPeriodo === null) { it.esperado = null; it.status = 'nao'; it.formula = `${it.pctAplicado ?? '-'}% do salário em ${it.periodos} período(s) de ${it.anosPeriodo} ano(s); informe o % por período em Parâmetros para conferir`; continue; }
      if (!it.periodos || porPeriodo === null) { it.esperado = null; it.status = 'atencao'; it.formula = it.anosPeriodo ? `${it.anosCasa} ano(s) de casa: nenhum período completo` : `${it.pctAplicado ?? '-'}% do salário (período do adicional não identificado na descrição)`; continue; }
      const pct = porPeriodo * it.periodos;
      it.esperado = r2(it.baseAts * pct / 100);
      it.dif = r2(it.valor - it.esperado);
      it.formula = `${it.periodos} × ${porPeriodo.toFixed(2).replace('.', ',')}% (${origemPct}) = ${pct.toFixed(2).replace('.', ',')}% de ${it.baseAts.toFixed(2).replace('.', ',')}`;
      it.status = Math.abs(it.dif) <= 0.05 ? 'ok' : 'div';
    }
  }

  // ---------- Comparação com o mês anterior ----------
  const IDS_IMPOSTOS = ['0064', '0065', '0066', '0067', '0070', '0071'];
  function resumirMovimento(linhas, srv) {
    const por = new Map(); let prov = 0, desc = 0;
    for (const l of linhas) {
      const v = srv.get(l.RC_PD, l.RC_FILIAL);
      if (!v || (v.tipo !== '1' && v.tipo !== '2')) continue;
      const val = num(l.RC_VALOR);
      if (v.tipo === '1') prov += val; else desc += val;
      const it = por.get(v.cod) || { pd: v.cod, desc: v.desc, tipo: v.tipo, codfol: v.codfol, ferias: v.refFer || /FERIAS|\bFER\b|1\/3|\b13\s*O?\b|13O\b/.test(semAcento(v.desc)), valor: 0, ref: 0 };
      it.valor += val; it.ref += num(l.RC_HORAS);
      por.set(v.cod, it);
    }
    return { por, prov: r2(prov), desc: r2(desc), liquido: r2(prov - desc) };
  }

  function compararMeses(dados, srv, opcoes, sra, cfgCmp) {
    const per = opcoes.periodo;
    const a = +per.slice(0, 4), m = +per.slice(4, 6);
    const perAnt = m === 1 ? (a - 1) + '12' : a + String(m - 1).padStart(2, '0');
    const filtra = (p) => {
      const g = new Map();
      for (const r of movimentoDoPeriodo(dados, p).linhas) {
        if (opcoes.filial && cod(r.RC_FILIAL) !== opcoes.filial) continue;
        if (periodoDe(r, 'RC') && periodoDe(r, 'RC') !== p) continue;
        if (opcoes.roteiros && opcoes.roteiros.length && r.RC_ROTEIR !== undefined && !opcoes.roteiros.includes(s(r.RC_ROTEIR))) continue;
        const k = chave(r.RC_FILIAL, r.RC_MAT);
        if (!g.has(k)) g.set(k, []);
        g.get(k).push(r);
      }
      return g;
    };
    const atual = filtra(per), ant = filtra(perAnt);
    const pct = cfgCmp.pct > 0 ? cfgCmp.pct : 10, minimo = cfgCmp.minimo >= 0 ? cfgCmp.minimo : 50;
    const ignorar = new Set([...(cfgCmp.ignorar || []).map(cod), ...[...srv.todas()].filter((v) => IDS_IMPOSTOS.includes(v.codfol)).map((v) => v.cod)]);
    const fimMes = per + String(diasNoMes(a, m)).padStart(2, '0');
    const fx = (x) => x.toFixed(2).replace('.', ',');
    const relevante = (dif, base) => Math.abs(dif) >= minimo && (!base || Math.abs(dif) / Math.abs(base) * 100 >= pct);

    const porFunc = new Map();
    for (const [k, linhas] of atual) {
      const f = sra.get(k);
      const hoje = resumirMovimento(linhas, srv);
      const linhasAnt = ant.get(k);
      const itens = [];
      const adm = f ? data(f.RA_ADMISSA) : '', dem = f ? data(f.RA_DEMISSA) : '';
      const notas = [];
      if (adm && adm.slice(0, 6) === per) notas.push('Admitido no mês');
      if (dem && dem.slice(0, 6) === per) notas.push('Desligado no mês');
      if (!linhasAnt) {
        if (!notas.length) notas.push(`Sem folha em ${perAnt.slice(4)}/${perAnt.slice(0, 4)}`);
        porFunc.set(k, { perAnt, liqAnt: null, liquido: hoje.liquido, varLiq: null, itens, notas, status: hoje.liquido <= 0 ? 'div' : 'atencao' });
        if (hoje.liquido <= 0) itens.push({ tipo: 'liquido', texto: `Líquido ${hoje.liquido < 0 ? 'negativo' : 'zerado'}: R$ ${fx(hoje.liquido)}`, grave: true });
        continue;
      }
      const ontem = resumirMovimento(linhasAnt, srv);
      const temFerias = [...hoje.por.values(), ...ontem.por.values()].some((x) => x.ferias);
      const ehSalario = (it) => it.codfol === '0031';
      for (const it of hoje.por.values()) {
        if (ignorar.has(it.pd)) continue;
        const o = ontem.por.get(it.pd);
        if (!o) { if (Math.abs(it.valor) >= minimo) itens.push({ tipo: 'nova', pd: it.pd, desc: it.desc, antes: 0, agora: r2(it.valor), refAgora: it.ref, ferias: it.ferias, texto: `Verba nova: ${it.pd} ${it.desc} R$ ${fx(it.valor)}` }); continue; }
        const dif = it.valor - o.valor;
        if (relevante(dif, o.valor)) {
          const refTxt = Math.abs(it.ref - o.ref) > 0.001 ? ` · referência ${fx(o.ref)} → ${fx(it.ref)}` : '';
          itens.push({ tipo: 'valor', pd: it.pd, desc: it.desc, antes: r2(o.valor), agora: r2(it.valor), refAntes: o.ref, refAgora: it.ref, ferias: it.ferias || (temFerias && ehSalario(it) && Math.abs(it.ref - o.ref) > 0.001), texto: `${it.pd} ${it.desc}: R$ ${fx(o.valor)} → R$ ${fx(it.valor)} (${dif > 0 ? '+' : ''}${o.valor ? (dif / o.valor * 100).toFixed(1).replace('.', ',') + '%' : ''})${refTxt}` });
        }
      }
      for (const o of ontem.por.values()) {
        if (ignorar.has(o.pd) || hoje.por.has(o.pd)) continue;
        if (Math.abs(o.valor) >= minimo) itens.push({ tipo: 'saiu', pd: o.pd, desc: o.desc, antes: r2(o.valor), agora: 0, ferias: o.ferias, texto: `Verba deixou de ser paga: ${o.pd} ${o.desc} (era R$ ${fx(o.valor)})` });
      }
      const difLiq = hoje.liquido - ontem.liquido;
      const varLiq = ontem.liquido ? Math.round(difLiq / Math.abs(ontem.liquido) * 1000) / 10 : null;
      if (relevante(difLiq, ontem.liquido)) itens.push({ tipo: 'liquido', antes: ontem.liquido, agora: hoje.liquido, texto: `Líquido: R$ ${fx(ontem.liquido)} → R$ ${fx(hoje.liquido)} (${varLiq === null ? '' : (varLiq > 0 ? '+' : '') + String(varLiq).replace('.', ',') + '%'})` });
      if (hoje.liquido <= 0) itens.push({ tipo: 'liquido', texto: `Líquido ${hoje.liquido < 0 ? 'negativo' : 'zerado'}: R$ ${fx(hoje.liquido)}`, grave: true });
      const desligado = dem && dem.slice(0, 6) === per;
      if (desligado) { for (const i of itens) { i.ferias = true; i.grave = false; } notas.push('Verbas da rescisão aparecem como informativas (confira a rescisão à parte)'); }
      else if (temFerias) notas.push('Férias ou 13º em um dos meses: essas verbas aparecem como informativas');
      const pesa = itens.filter((i) => !i.ferias && !(temFerias && i.tipo === 'liquido' && !i.grave));
      porFunc.set(k, { perAnt, liqAnt: ontem.liquido, liquido: hoje.liquido, varLiq, itens, notas, status: itens.some((i) => i.grave) ? 'div' : pesa.length ? 'atencao' : 'ok' });
    }

    // Tinham folha no mês anterior e não têm neste; ativos (sem demissão) sem folha
    const semFolha = [];
    for (const [k, linhasAnt] of ant) {
      if (atual.has(k)) continue;
      const f = sra.get(k), dem = f ? data(f.RA_DEMISSA) : '';
      const [filial, mat] = k.split('|');
      semFolha.push({ filial, mat, nome: f ? s(f.RA_NOME) : '', motivo: dem && dem < per + '01' ? `desligado em ${dem.slice(6)}/${dem.slice(4, 6)}/${dem.slice(0, 4)}` : dem && dem <= fimMes ? `desligado no mês (${dem.slice(6)}/${dem.slice(4, 6)}): confira a rescisão` : 'tinha folha no mês anterior e não tem neste', grave: (!dem || dem > fimMes) && !/^[79]/.test(s(f && f.RA_CATEFD)), liqAnt: resumirMovimento(linhasAnt, srv).liquido });
    }
    for (const [k, f] of sra) {
      if (atual.has(k) || ant.has(k)) continue;
      if (opcoes.filial && cod(f.RA_FILIAL) !== opcoes.filial) continue;
      const adm = data(f.RA_ADMISSA), dem = data(f.RA_DEMISSA);
      if (!adm || adm > fimMes || (dem && dem < per + '01')) continue;
      const sit = semAcento(f.RA_SITFOLH);
      const [filial, mat] = k.split('|');
      semFolha.push({ filial, mat, nome: s(f.RA_NOME), motivo: sit === 'A' ? 'afastado (situação A) sem folha' : 'ativo no cadastro e sem folha nos dois meses', grave: sit !== 'A' && !/^[79]/.test(s(f.RA_CATEFD)), liqAnt: null, categoria: s(f.RA_CATEFD) });
    }
    const porVerba = new Map();
    for (const c of porFunc.values()) for (const i of c.itens) {
      if (!i.pd) continue;
      const kk = i.tipo + '|' + i.pd;
      const g = porVerba.get(kk) || { tipo: i.tipo, pd: i.pd, desc: i.desc, n: 0, antes: 0, agora: 0, ferias: i.ferias };
      g.n++; g.ferias = g.ferias && i.ferias; g.antes += i.antes || 0; g.agora += i.agora || 0; porVerba.set(kk, g);
    }
    const eventos = [...porVerba.values()].map((g) => ({ ...g, antes: r2(g.antes), agora: r2(g.agora), dif: r2(g.agora - g.antes) })).sort((x, y) => y.n - x.n || Math.abs(y.dif) - Math.abs(x.dif));
    return { perAnt, temAnterior: ant.size > 0, porFunc, semFolha, pct, minimo, eventos };
  }

  // ---------- Lançamentos fora do cálculo (origem RC_TIPO2 / RD_TIPO2 diferente de C) ----------
  const ORIGENS_PADRAO = {
    C: 'Calculado', I: 'Informado (digitado)', G: 'Gerado por outra rotina (fixos, plano de saúde, consignado, integrações)',
    K: 'Gerado pelo cálculo de férias', F: 'Férias de outro período', P: '1ª parcela do 13º', S: '2ª parcela do 13º', R: 'Rescisão', A: 'Autônomo', E: 'Importado'
  };
  const IDS_SENSIVEIS = ['0064', '0065', '0066', '0067', '0070', '0071', '0013', '0014', '0015', '0016', '0017', '0018', '0019', '0020', '0108', '0109', '0148', '0149', '0150'];

  function conferirOrigens(linhas, srv, cfgOrig, desligado) {
    const manuais = new Set((cfgOrig.manuais && cfgOrig.manuais.length ? cfgOrig.manuais : ['I']).map((x) => s(x).toUpperCase()));
    const rotinas = new Set((cfgOrig.rotinas && cfgOrig.rotinas.length ? cfgOrig.rotinas : ['K', 'F', 'P', 'S', 'R']).map((x) => s(x).toUpperCase()));
    const itens = [];
    for (const l of linhas) {
      const o = s(l.RC_TIPO2).toUpperCase();
      if (!o || o === 'C') continue;
      const v = srv.get(l.RC_PD, l.RC_FILIAL);
      const sensivel = !!v && (IDS_SENSIVEIS.includes(v.codfol) || v.tipo === '3' || v.tipo === '4' || (cfgOrig.sensiveis || []).map(cod).includes(v.cod));
      const manual = manuais.has(o);
      const imposto = !!v && ['0064', '0065', '0066', '0067', '0070', '0071'].includes(v.codfol);
      const rotinaPadrao = rotinas.has(o);
      // Informado: sempre aparece (divergente se mexe em imposto/base). Gerado por outra rotina: só imposto pede atenção. Rotinas padrão (férias, 13º): informativo.
      let risco = manual ? (sensivel ? 'div' : 'atencao') : !rotinaPadrao && imposto ? 'atencao' : 'nao';
      if (desligado && !manual) risco = 'nao';
      itens.push({ pd: v ? v.cod : cod(l.RC_PD), desc: v ? v.desc : '', tipo: v ? v.tipo : '', origem: o, valor: r2(num(l.RC_VALOR)), ref: num(l.RC_HORAS), roteiro: s(l.RC_ROTEIR), manual, sensivel, risco });
    }
    const status = itens.some((i) => i.risco === 'div') ? 'div' : itens.some((i) => i.risco === 'atencao') ? 'atencao' : 'ok';
    return { itens, status };
  }

  // ---------- Consistência do cadastro de verbas (SRV × códigos de incidência do eSocial) ----------
  const ESOC = {
    cp: (c) => /^(1[1-6]|2[1-6])$/.test(c),               // base de contribuição previdenciária
    irProv: (c) => /^1[1-9]$/.test(c),                     // rendimento tributável
    irDesc: (c) => /^(1[1-9]|4[1-9]|5[1-9])$/.test(c),     // tributável, dedução ou pensão
    fgts: (c) => /^(11|12|21)$/.test(c),
    suspenso: (c) => /^9[1-9]$/.test(c)
  };
  const dois = (x) => { const t = s(x).replace(/\D/g, ''); return t ? t.padStart(2, '0') : ''; };

  function conferirCadastroVerbas(dados, srv) {
    // uso de cada verba no movimento carregado (SRC, SRD e SRR)
    const uso = new Map();
    const add = (pd, fil, mat, valor) => { const k = cod(pd); const u = uso.get(k) || { n: 0, mats: new Set(), valor: 0 }; u.n++; u.mats.add(cod(fil) + '|' + cod(mat)); u.valor += num(valor); uso.set(k, u); };
    for (const r of dados.SRC || []) add(r.RC_PD, r.RC_FILIAL, r.RC_MAT, r.RC_VALOR);
    for (const r of dados.SRD || []) add(r.RD_PD, r.RD_FILIAL, r.RD_MAT, r.RD_VALOR);
    for (const r of dados.SRR || []) add(r.RR_PD, r.RR_FILIAL, r.RR_MAT, r.RR_VALOR);
    const itens = [];
    let temCodigos = false, verificadas = 0;
    for (const v of srv.todas()) {
      if (v.tipo !== '1' && v.tipo !== '2') continue;
      const u = uso.get(v.cod);
      if (!u) continue;
      const cp = dois(v.incCP), ir = dois(v.incIR), fg = dois(v.incFGTS);
      if (cp || ir || fg) temCodigos = true; else continue;
      verificadas++;
      const probs = [];
      const cmp = (rot, rv, codE, incide, campo) => {
        if (!codE) return;
        if (ESOC.suspenso(codE)) { probs.push({ nivel: 'atencao', texto: `${rot}: código eSocial ${codE} (incidência suspensa por processo); confira o processo.` }); return; }
        const e = incide(codE);
        if (rv && !e) probs.push({ nivel: 'div', texto: `${rot}: a verba incide na folha (${campo} = Sim) mas o código eSocial ${codE} não é base. ${rot === 'FGTS' ? 'O FGTS Digital' : rot === 'INSS' ? 'A DCTFWeb (contribuições)' : 'O IRRF declarado no eSocial/DCTFWeb'} não vai bater com a folha.${rot === 'IRRF' && v.tipo === '2' ? ' Em desconto que reduz a base, use o código de dedução (41 a 48, ex.: 46 previdência privada).' : ''}` });
        if (!rv && e) probs.push({ nivel: 'div', texto: `${rot}: o código eSocial ${codE} é base mas a verba não incide na folha (${campo} = Não).` });
      };
      cmp('INSS', v.inss, cp, ESOC.cp, 'INSS');
      cmp('IRRF', v.irrf, ir, v.tipo === '1' ? ESOC.irProv : ESOC.irDesc, 'IR');
      cmp('FGTS', v.fgts, fg, ESOC.fgts, 'FGTS');
      // pontos de natureza (para análise, não são erros de cálculo)
      const d = semAcento(v.desc), nat = s(v.natureza);
      if (v.tipo === '1' && /PREMIO|BONUS|GRATIFIC/.test(d) && (v.inss || v.fgts)) probs.push({ nivel: 'nao', texto: 'Prêmio/gratificação com incidência: prêmio por desempenho que cumpra o art. 457, §2º e §4º da CLT não integra a remuneração (sem INSS/FGTS). Confirme a natureza.' });
      if (v.tipo === '2' && /MULTA|AVARIA|DANO|PREJUIZO/.test(d)) probs.push({ nivel: 'nao', texto: 'Desconto de multa/dano: só é permitido com previsão em contrato/acordo ou em caso de dolo (art. 462, §1º da CLT). Guarde a autorização.' });
      if (v.tipo === '1' && /AJUDA DE CUSTO|DIARIA/.test(d) && (v.inss || v.fgts)) probs.push({ nivel: 'nao', texto: 'Ajuda de custo/diárias com incidência: desde a Reforma Trabalhista não integram a remuneração (art. 457, §2º).' });
      if (!probs.length) continue;
      itens.push({ pd: v.cod, desc: v.desc, tipo: v.tipo, natureza: nat, inss: v.inss, ir: v.irrf, fgts: v.fgts, cp, irCod: ir, fgCod: fg, usos: u.n, funcionarios: u.mats.size, valor: r2(u.valor),
        nivel: probs.some((p) => p.nivel === 'div') ? 'div' : probs.some((p) => p.nivel === 'atencao') ? 'atencao' : 'nao', problemas: probs });
    }
    const ordem = { div: 0, atencao: 1, nao: 2 };
    itens.sort((a, b) => ordem[a.nivel] - ordem[b.nivel] || b.valor - a.valor);
    return { temCodigos, verificadas, itens, div: itens.filter((i) => i.nivel === 'div').length, atencao: itens.filter((i) => i.nivel === 'atencao').length, info: itens.filter((i) => i.nivel === 'nao').length };
  }

  // ---------- Cadastro e limites legais (por funcionário) ----------
  const SAL_FAMILIA = { 2025: { cota: 65.00, limite: 1906.04 }, 2026: { cota: 67.54, limite: 1980.38 } };
  function cpfValido(v) {
    const c = s(v).replace(/\D/g, '');
    if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
    const dv = (n) => { let t = 0; for (let i = 0; i < n; i++) t += +c[i] * (n + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; };
    return dv(9) === +c[9] && dv(10) === +c[10];
  }
  function pisValido(v) {
    const c = s(v).replace(/\D/g, '');
    if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
    const p = [3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const t = p.reduce((a, w, i) => a + w * +c[i], 0), r = 11 - (t % 11);
    return (r >= 10 ? 0 : r) === +c[10];
  }
  const idadeEm = (nasc, ref) => { if (!nasc || !ref) return null; let a = +ref.slice(0, 4) - +nasc.slice(0, 4); if (ref.slice(4) < nasc.slice(4)) a--; return a; };
  const limiteSF = (t) => { const x = semAcento(t); return /NAO/.test(x) || !x ? 0 : /14/.test(x) ? 14 : /S\/?\s*LIM|SEM/.test(x) || /^[13]$/.test(cod(x)) ? 999 : /^2$/.test(cod(x)) ? 14 : 0; };

  function conferirCadastroFunc(fn, ra, deps, srv, tab, periodo, cfgCad, modo13) {
    const itens = [];
    const add = (nivel, texto) => itens.push({ nivel, texto });
    const ano = +periodo.slice(0, 4);
    const fimMes = periodo + String(diasNoMes(ano, +periodo.slice(4, 6))).padStart(2, '0');
    const cat = s(ra.RA_CATEFD), empregado = /^1/.test(cat), aprendiz = cat === '103';
    // Documentos (só quando a coluna veio no arquivo: o usuário pode não ter acesso ao campo)
    if (!('RA_CIC' in ra)) { /* sem a coluna */ } else if (!s(ra.RA_CIC)) add('div', 'CPF não informado.'); else if (!cpfValido(ra.RA_CIC)) add('div', 'CPF com dígito verificador inválido.');
    if (empregado && 'RA_PIS' in ra) { if (!s(ra.RA_PIS)) add('atencao', 'PIS/NIS não informado (o eSocial aceita só o CPF, mas o FGTS/abono usam o NIS).'); else if (!pisValido(ra.RA_PIS)) add('div', 'PIS/NIS com dígito verificador inválido.'); }
    // Idade
    const nasc = data(ra.RA_NASC), idade = idadeEm(nasc, fimMes);
    if (!nasc && 'RA_NASC' in ra) add('atencao', 'Data de nascimento não informada.');
    else {
      if (aprendiz && (idade < 14 || idade > 24)) add('div', `Aprendiz com ${idade} anos: o contrato de aprendizagem vale de 14 a 24 anos (sem limite só para pessoa com deficiência).`);
      if (!aprendiz && empregado && idade < 16) add('div', `Empregado com ${idade} anos: abaixo de 16 anos só é permitido como aprendiz (art. 7º, XXXIII da CF).`);
      if (aprendiz && fn.memoria.some((m) => m.tipo === '1' && /H.?s*EXTRA|HORAs*EXTRA|BANCO DE HORA/.test(semAcento(m.desc)))) add('div', 'Aprendiz com horas extras: a prorrogação da jornada do aprendiz é proibida (art. 432 da CLT).');
      if (idade < 18 && fn.memoria.some((m) => /NOTURN|PERICUL|INSALUB/.test(semAcento(m.desc)) && m.tipo === '1')) add('div', `Menor de 18 anos (${idade}) recebendo adicional noturno, periculosidade ou insalubridade: trabalho proibido (art. 7º, XXXIII da CF).`);
    }
    // Movimento após o desligamento
    const dem = data(ra.RA_DEMISSA);
    if (dem && dem < periodo + '01' && !modo13) add('div', `Desligado em ${dem.slice(6)}/${dem.slice(4, 6)}/${dem.slice(0, 4)} e com movimento neste período.`);
    // Salário abaixo do mínimo (proporcional à jornada)
    const hrs = num(ra.RA_HRSMES), salMin = (cfgCad.salMinimo > 0 ? cfgCad.salMinimo : tab.salarioMinimo || SALARIO_MINIMO[ano] || SALARIO_MINIMO[2026]);
    if (empregado && hrs > 0 && num(ra.RA_SALARIO) > 0) {
      const catF = cod(semAcento(ra.RA_CATFUNC)).charAt(0);
      const salMes = catF === 'H' ? num(ra.RA_SALARIO) * hrs : catF === 'D' ? num(ra.RA_SALARIO) * 30 : num(ra.RA_SALARIO);
      const minimo = r2(salMin * Math.min(hrs, 220) / 220);
      if (salMes + 0.01 < minimo) add('div', `Salário de R$ ${salMes.toFixed(2).replace('.', ',')} abaixo do mínimo proporcional à jornada (R$ ${minimo.toFixed(2).replace('.', ',')} para ${hrs} h/mês).`);
    }
    // Dependentes de IR fora da idade
    for (const d of deps) {
      if (data(d.RB_DTBAIXA)) continue;
      const t = tipoDepIR(d.RB_TIPIR), id = idadeEm(data(d.RB_DTNASC), ano + '0101');
      if (id === null) continue;
      if (t === '2' && id > 21) add('atencao', `Dependente de IR "até 21 anos" com ${id} anos em 01/01/${ano}: confira se ainda é dependente (ou se é universitário, até 24).`);
      if (t === '3' && id > 24) add('atencao', `Dependente de IR "até 24 anos" com ${id} anos em 01/01/${ano}: não é mais dependente.`);
    }
    if (!modo13) {
      // Salário-família
      const sf = cfgCad.salFamilia || SAL_FAMILIA[ano] || SAL_FAMILIA[2026];
      const elegiveis = deps.filter((d) => { if (data(d.RB_DTBAIXA)) return false; const lim = limiteSF(d.RB_TIPSF); if (!lim) return false; const id = idadeEm(data(d.RB_DTNASC), fimMes); return id !== null && id < lim; }).length;
      const pagoSF = fn.memoria.filter((m) => { const v = srv.get(m.pd, fn.filial); return v && (v.codfol === '0034' || /SAL.*FAMIL/.test(semAcento(v.desc))) && v.tipo === '1'; }).reduce((a, m) => a + m.valor, 0);
      const rem = fn.inss ? fn.inss.base : 0;
      const temDireito = empregado && rem > 0 && rem <= sf.limite && elegiveis > 0;
      const esperado = temDireito ? r2(elegiveis * sf.cota) : 0;
      if (pagoSF > 0 && !temDireito) add('div', `Salário-família de R$ ${pagoSF.toFixed(2).replace('.', ',')} pago sem direito (remuneração R$ ${rem.toFixed(2).replace('.', ',')}, limite R$ ${sf.limite.toFixed(2).replace('.', ',')}; ${elegiveis} dependente(s) elegível(is)).`);
      else if (pagoSF > 0 && Math.abs(pagoSF - esperado) > 0.05) add('atencao', `Salário-família pago R$ ${pagoSF.toFixed(2).replace('.', ',')}, esperado R$ ${esperado.toFixed(2).replace('.', ',')} (${elegiveis} × R$ ${sf.cota.toFixed(2).replace('.', ',')}); proporcional só no mês de admissão/desligamento.`);
      else if (!pagoSF && temDireito) add('atencao', `Possível salário-família não pago: remuneração R$ ${rem.toFixed(2).replace('.', ',')} e ${elegiveis} dependente(s) até 14 anos (esperado R$ ${esperado.toFixed(2).replace('.', ',')}). Confira a entrega da certidão/vacinação.`);
      // Consignado acima da margem
      const proventos = fn.memoria.filter((m) => m.tipo === '1').reduce((a, m) => a + m.valor, 0);
      const consig = fn.memoria.filter((m) => { const v = srv.get(m.pd, fn.filial); return v && v.tipo === '2' && (v.consignado || /CONSIG|EMPREST/.test(semAcento(v.desc))); }).reduce((a, m) => a + m.valor, 0);
      if (consig > 0) {
        const disponivel = proventos - (fn.inss ? fn.inss.sistema : 0) - (fn.irrf ? fn.irrf.sistema : 0);
        const pct = cfgCad.margemConsig > 0 ? cfgCad.margemConsig : 35;
        if (disponivel > 0 && consig > disponivel * pct / 100 + 0.05) add('atencao', `Consignado de R$ ${consig.toFixed(2).replace('.', ',')} = ${(consig / disponivel * 100).toFixed(1).replace('.', ',')}% da remuneração disponível (margem de ${pct}%).`);
      }
      // Vale-transporte acima de 6% do salário básico
      const vt = fn.memoria.filter((m) => m.tipo === '2' && /VALE\s*-?\s*TRANSP|\bV\.?\s?T\.?\b/.test(semAcento(m.desc))).reduce((a, m) => a + m.valor, 0);
      const salBase = fn.memoria.filter((m) => { const v = srv.get(m.pd, fn.filial); return v && v.codfol === '0031'; }).reduce((a, m) => a + m.valor, 0) || num(ra.RA_SALARIO);
      if (vt > 0 && salBase > 0 && vt > salBase * 0.06 + 0.05) add('div', `Desconto de vale-transporte de R$ ${vt.toFixed(2).replace('.', ',')} acima de 6% do salário básico (R$ ${(salBase * 0.06).toFixed(2).replace('.', ',')}).`);
    }
    return { itens, idade, status: itens.some((i) => i.nivel === 'div') ? 'div' : itens.some((i) => i.nivel === 'atencao') ? 'atencao' : 'ok' };
  }

  // ---------- Férias e rescisões (SRR e SRF) ----------
  const fxr = (x) => (+x).toFixed(2).replace('.', ',');
  const dmy = (d) => d ? d.slice(6, 8) + '/' + d.slice(4, 6) + '/' + d.slice(0, 4) : '';
  const somaMeses = (d, n) => { const a = +d.slice(0, 4), m = +d.slice(4, 6) - 1 + n, dia = +d.slice(6, 8); const aa = a + Math.floor(m / 12), mm = ((m % 12) + 12) % 12 + 1; return aa + String(mm).padStart(2, '0') + String(Math.min(dia, diasNoMes(aa, mm))).padStart(2, '0'); };
  const somaDias = (d, n) => amdDe(msDe(d) + n * DIA);
  // avos: meses completos a partir de "ini" até "fim" e fração final com 15 dias ou mais
  function avosEntre(ini, fim) {
    if (!ini || !fim || fim < ini) return 0;
    let n = 0, cur = ini;
    for (;;) { const prox = somaMeses(cur, 1); if (somaDias(prox, -1) <= fim) { n++; cur = prox; } else break; }
    const resto = Math.round((msDe(fim) - msDe(cur)) / DIA) + 1;
    return n + (resto >= 15 ? 1 : 0);
  }
  // avos do 13º no ano: mês do ano com 15 dias ou mais de contrato
  function avos13Ano(adm, fim) {
    const ano = fim.slice(0, 4); let n = 0;
    for (let m = 1; m <= +fim.slice(4, 6); m++) {
      const ini = ano + String(m).padStart(2, '0') + '01', ult = ano + String(m).padStart(2, '0') + String(diasNoMes(+ano, m)).padStart(2, '0');
      const a = adm > ini ? adm : ini, b = fim < ult ? fim : ult;
      if (b >= a && Math.round((msDe(b) - msDe(a)) / DIA) + 1 >= 15) n++;
    }
    return n;
  }
  const avosDe = (ref) => Math.floor(num(ref) + 1e-9);

  function conferirFeriasRescisoes(dados, srv, sra, periodo, opcoes) {
    const ano = periodo.slice(0, 4);
    const fimMes = periodo + String(diasNoMes(+ano, +periodo.slice(4, 6))).padStart(2, '0');
    const filOk = (f) => !opcoes.filial || cod(f) === opcoes.filial;
    const nomeDe = (fil, mat) => { const r = sra.get(chave(fil, mat)); return r ? s(r.RA_NOME) : ''; };
    const vv = (r) => srv.get(r.RR_PD, r.RR_FILIAL);
    const ferias = [], rescisoes = [], periodos = [];

    // Férias pagas no período (SRR roteiro FER): 1/3, abono e prazo
    const gF = new Map();
    for (const r of dados.SRR || []) {
      if (!filOk(r.RR_FILIAL) || periodoDe(r, 'RR') !== periodo) continue;
      if (!(/^FER/i.test(s(r.RR_ROTEIR)) || /^F$/i.test(s(r.RR_TIPO3)))) continue;
      const k = chave(r.RR_FILIAL, r.RR_MAT) + '|' + data(r.RR_DATA);
      if (!gF.has(k)) gF.set(k, []);
      gF.get(k).push(r);
    }
    const sr8Fer = new Map();
    for (const a of dados.SR8 || []) if (/FERIAS/.test(semAcento(a.R8_DESC)) || /^F/i.test(s(a.R8_TIPO))) { const k = chave(a.R8_FILIAL, a.R8_MAT); if (!sr8Fer.has(k)) sr8Fer.set(k, []); sr8Fer.get(k).push(data(a.R8_DATAINI)); }
    for (const [k, rs] of gF) {
      const [fil, mat, dtPag] = k.split('|');
      let base = 0, terco = 0, abono = 0, tercoAbono = 0, dias = 0, diasAbono = 0;
      for (const r of rs) {
        const v = vv(r); if (!v || v.tipo !== '1') continue;
        const d = semAcento(v.desc), val = num(r.RR_VALOR);
        const ehAbono = /ABONO/.test(d), ehTerco = /1\/3|TERCO/.test(d);
        if (ehAbono && ehTerco) tercoAbono += val; else if (ehAbono) { abono += val; diasAbono += num(r.RR_HORAS); }
        else if (ehTerco) terco += val;
        else if (/FER/.test(d)) { base += val; if (!/MED|DIF/.test(d)) dias += num(r.RR_HORAS); }
      }
      if (!base && !abono) continue;
      const itens = [];
      if (Math.abs(terco - base / 3) > 0.05 + base * 0.0005) itens.push({ nivel: 'div', texto: `1/3 de férias R$ ${fxr(terco)}; esperado R$ ${fxr(base / 3)} (1/3 de R$ ${fxr(base)}).` });
      if (abono && Math.abs(tercoAbono - abono / 3) > 0.05 + abono * 0.0005) itens.push({ nivel: 'div', texto: `1/3 do abono R$ ${fxr(tercoAbono)}; esperado R$ ${fxr(abono / 3)}.` });
      if (diasAbono > 10) itens.push({ nivel: 'div', texto: `Abono pecuniário de ${diasAbono} dias: o limite é 1/3 das férias (10 dias), art. 143 da CLT.` });
      const inicios = (sr8Fer.get(chave(fil, mat)) || []).filter((d) => d && d >= somaDias(dtPag, -5) && d <= somaDias(dtPag, 45)).sort();
      if (inicios.length && dtPag > somaDias(inicios[0], -2)) itens.push({ nivel: 'div', texto: `Férias pagas em ${dmy(dtPag)} para início em ${dmy(inicios[0])}: o pagamento deve ser feito até 2 dias antes (art. 145 da CLT).` });
      ferias.push({ filial: fil, mat, nome: nomeDe(fil, mat), dataPagto: dtPag, inicio: inicios[0] || '', dias, base: r2(base), terco: r2(terco), abono: r2(abono), diasAbono, itens, status: itens.length ? 'div' : 'ok' });
    }

    // Rescisões do ano até o período (SRR roteiro RES)
    const gR = new Map();
    for (const r of dados.SRR || []) {
      if (!filOk(r.RR_FILIAL) || !/^RES/i.test(s(r.RR_ROTEIR))) continue;
      const p = periodoDe(r, 'RR'); if (p.slice(0, 4) !== ano || p > periodo) continue;
      const k = chave(r.RR_FILIAL, r.RR_MAT) + '|' + p;
      if (!gR.has(k)) gR.set(k, []);
      gR.get(k).push(r);
    }
    const srfPor = new Map();
    for (const r of dados.SRF || []) { const k = chave(r.RF_FILIAL, r.RF_MAT); if (!srfPor.has(k)) srfPor.set(k, []); srfPor.get(k).push(r); }
    for (const [k, rs] of gR) {
      const [fil, mat, p] = k.split('|');
      const ra = sra.get(chave(fil, mat));
      const adm = ra ? data(ra.RA_ADMISSA) : '', dem = ra ? data(ra.RA_DEMISSA) : '';
      const itens = [];
      const pega = (ids, re) => rs.filter((r) => { const v = vv(r); return v && v.tipo === '1' && (ids.includes(v.codfol) || (re && re.test(semAcento(v.desc)))); });
      const dtPag = rs.map((r) => data(r.RR_DATA)).filter(Boolean).sort().pop() || '';
      if (!dem) itens.push({ nivel: 'atencao', texto: 'Data de demissão não informada na SRA: prazos e avos não conferidos.' });
      let avisoDias = 0;
      if (dem && adm) {
        // Prazo de pagamento: 10 dias corridos do término do contrato (art. 477, §6º)
        if (dtPag && dtPag > somaDias(dem, 10)) itens.push({ nivel: 'div', texto: `Rescisão paga em ${dmy(dtPag)}, mais de 10 dias após o desligamento (${dmy(dem)}): multa do art. 477, §8º.` });
        // Aviso prévio proporcional (Lei 12.506/2011)
        const anos = Math.floor((msDe(dem) - msDe(adm)) / (365.25 * DIA));
        const esperadoAviso = Math.min(90, 30 + 3 * anos);
        const av = pega(['0111'], /^AVISO PREVIO( INDENIZ)?\.?$/);
        avisoDias = av.reduce((a, r) => a + num(r.RR_HORAS), 0);
        if (av.length) {
          if (Math.abs(avisoDias - esperadoAviso) < 0.5) {} // ok
          else if (avisoDias < esperadoAviso && Math.abs(avisoDias - (esperadoAviso - 30)) < 0.5) itens.push({ nivel: 'atencao', texto: `Aviso prévio indenizado de ${avisoDias} dias; o total devido é ${esperadoAviso} (${anos} ano(s) completos). Correto se os 30 dias iniciais foram trabalhados.` });
          else itens.push({ nivel: 'div', texto: `Aviso prévio indenizado de ${avisoDias} dias; esperado ${esperadoAviso} (30 + 3 × ${anos} ano(s) completos, máximo 90).` });
        }
        // 13º proporcional e projeção do aviso
        const r13 = pega(['0114'], /^13O? SAL\.?\s*RESCIS/);
        if (r13.length) { const a = avosDe(r13[0].RR_HORAS), e = avos13Ano(adm, dem); if (a !== e) itens.push({ nivel: 'div', texto: `13º proporcional com ${a}/12; esperado ${e}/12 (meses de ${ano} com 15 dias ou mais até ${dmy(dem)}).` }); }
        const r13a = pega(['0115'], /13O? SAL\.?\s*A\.?\s*PREVIO/);
        if (r13a.length && avisoDias) { const a = avosDe(r13a[0].RR_HORAS), proj = somaDias(dem, avisoDias); const e = proj.slice(0, 4) === ano ? avos13Ano(adm, proj) - avos13Ano(adm, dem) : 12 - avos13Ano(adm, dem); if (a !== e) itens.push({ nivel: 'div', texto: `13º sobre o aviso com ${a}/12; esperado ${e}/12 (projeção de ${avisoDias} dias até ${dmy(proj)}).` }); }
        // Férias proporcionais (desde o início do período aquisitivo em aberto)
        const rFp = pega(['0087'], /^FERIAS PROPORC/);
        const abertos = (srfPor.get(chave(fil, mat)) || []).map((r) => data(r.RF_DATABAS)).filter((d) => d && d <= dem).sort();
        if (rFp.length && abertos.length) {
          const ini = abertos.filter((d) => somaDias(somaMeses(d, 12), -1) >= dem).pop() || abertos[abertos.length - 1];
          const a = avosDe(rFp[0].RR_HORAS), e = Math.min(12, avosEntre(ini, dem));
          if (a !== e) itens.push({ nivel: 'atencao', texto: `Férias proporcionais com ${a}/12; pela SRF (período desde ${dmy(ini)}) seriam ${e}/12. Faltas acima de 5 no período reduzem os dias (art. 130), confira.` });
        }
        // 1/3 sobre férias da rescisão
        let fer = 0, ter = 0;
        for (const r of rs) { const v = vv(r); if (!v || v.tipo !== '1') continue; const d = semAcento(v.desc); if (!/FER/.test(d) || /MED|DIF/.test(d)) continue; if (/1\/3|TERCO/.test(d)) ter += num(r.RR_VALOR); else fer += num(r.RR_VALOR); }
        if (fer && Math.abs(ter - fer / 3) > 0.05 + fer * 0.0005) itens.push({ nivel: 'atencao', texto: `1/3 das férias na rescisão R$ ${fxr(ter)}; 1/3 de R$ ${fxr(fer)} = R$ ${fxr(fer / 3)} (médias e diferenças podem entrar à parte).` });
      }
      const liquido = rs.reduce((a, r) => { const v = vv(r); return a + (v && v.tipo === '1' ? num(r.RR_VALOR) : 0); }, 0); // total bruto (o líquido da SRR zera com a verba de líquido pago)
      rescisoes.push({ filial: fil, mat, nome: ra ? s(ra.RA_NOME) : '', periodo: p, admissao: adm, demissao: dem, dataPagto: dtPag, avisoDias, liquido: r2(liquido), itens, status: itens.some((i) => i.nivel === 'div') ? 'div' : itens.length ? 'atencao' : 'ok' });
    }

    // Períodos aquisitivos (SRF): vencidos ou vencendo o prazo de concessão
    for (const r of dados.SRF || []) {
      if (!filOk(r.RF_FILIAL)) continue;
      const sit = semAcento(r.RF_STATUS);
      if (sit && !/ATIV|ABERT|PEND/.test(sit)) continue;
      const ra = sra.get(chave(r.RF_FILIAL, r.RF_MAT));
      const dem = ra ? data(ra.RA_DEMISSA) : '';
      if (dem && dem <= fimMes) continue;
      if (ra && s(ra.RA_CATEFD) && !/^1/.test(s(ra.RA_CATEFD))) continue; // só empregados (estagiário e contribuinte individual não têm férias CLT)
      const ini = data(r.RF_DATABAS), fim = data(r.RF_DATAFIM) || (ini ? somaDias(somaMeses(ini, 12), -1) : '');
      if (!fim || fim > fimMes) continue; // período ainda em aquisição
      const diasVenc = num(r.RF_DFERVEN) || 30, antec = num(r.RF_DFERANT);
      const limite = somaMeses(fim, 12);
      const prog = data(r.RF_DATAINI);
      const restante = Math.round((msDe(limite) - msDe(fimMes)) / DIA);
      let nivel = '', texto = '';
      if (limite <= fimMes) { nivel = 'div'; texto = `Período ${dmy(ini)} a ${dmy(fim)} com ${diasVenc - antec} dia(s) a gozar e prazo de concessão vencido em ${dmy(limite)}: férias em dobro (art. 137 da CLT).`; }
      else if (restante <= 90) { nivel = 'atencao'; texto = `Período ${dmy(ini)} a ${dmy(fim)}: o prazo de concessão vence em ${dmy(limite)} (${restante} dias)${prog ? `; programado para ${dmy(prog)}` : '; sem programação'}.`; }
      if (prog && prog > somaDias(limite, -1) && nivel !== 'div') { nivel = 'div'; texto = `Férias programadas para ${dmy(prog)}, depois do fim do prazo de concessão (${dmy(limite)}): pagamento em dobro.`; }
      if (nivel) periodos.push({ filial: cod(r.RF_FILIAL), mat: cod(r.RF_MAT), nome: ra ? s(ra.RA_NOME) : '', inicio: ini, fim, limite, programacao: prog, dias: diasVenc - antec, nivel, texto });
    }
    periodos.sort((a, b) => (a.nivel === 'div' ? 0 : 1) - (b.nivel === 'div' ? 0 : 1) || a.limite.localeCompare(b.limite));
    return { ferias, rescisoes, periodos, temSRF: (dados.SRF || []).length > 0, temSR8: (dados.SR8 || []).length > 0,
      div: ferias.filter((x) => x.status === 'div').length + rescisoes.filter((x) => x.status === 'div').length + periodos.filter((x) => x.nivel === 'div').length,
      atencao: rescisoes.filter((x) => x.status === 'atencao').length + periodos.filter((x) => x.nivel === 'atencao').length };
  }

  // ---------- Cruzamento com os totalizadores do eSocial (S-5001 / S-5003) ----------
  function conferirESocial(regs, funcionarios, sra, periodo, modo13, tol) {
    const per = modo13 ? periodo.slice(0, 4) : periodo.slice(0, 4) + '-' + periodo.slice(4, 6);
    const doPer = regs.filter((r) => r.perApur === per && (modo13 ? r.indApuracao === '2' || r.perApur.length === 4 : r.indApuracao !== '2'));
    const porCpf = new Map();
    for (const r of doPer) { const x = porCpf.get(r.cpf) || { s5001: [], s5003: [] }; (r.evento === 'S-5001' ? x.s5001 : x.s5003).push(r); porCpf.set(r.cpf, x); }
    const somaTp = (objs, campo, filtro) => objs.reduce((a, o) => a + Object.entries(o[campo] || {}).filter(([tp]) => filtro(tp)).reduce((b, [, v]) => b + v, 0), 0);
    const usados = new Set();
    const tot = { baseInss: [0, 0], inssDesc: [0, 0], baseFgts: [0, 0] };
    for (const f of funcionarios) {
      const ra = sra.get(chave(f.filial, f.mat));
      const cpf = ra ? s(ra.RA_CIC).replace(/\D/g, '') : '';
      const e = cpf ? porCpf.get(cpf) : null;
      if (!e) { f.esocial = { status: 'atencao', itens: [{ nivel: 'atencao', texto: cpf ? 'Sem totalizador do eSocial (S-5001/S-5003) para este CPF no período.' : 'Sem CPF: não dá para cruzar com o eSocial.' }] }; continue; }
      usados.add(cpf);
      const itens = [];
      const cmp = (rot, folha, esoc, chaveTot) => {
        if (chaveTot) { tot[chaveTot][0] += folha; tot[chaveTot][1] += esoc; }
        const d = r2(folha - esoc);
        itens.push({ rotulo: rot, folha: r2(folha), esocial: r2(esoc), dif: d, nivel: Math.abs(d) <= tol ? 'ok' : 'div' });
      };
      if (e.s5001.length) {
        const campoBase = modo13 ? 'base13' : 'bases';
        const baseE = somaTp(e.s5001, campoBase, (tp) => /^1[1-9]$/.test(tp)) + (modo13 ? somaTp(e.s5001, 'bases', (tp) => /^1[1-9]$/.test(tp)) : 0);
        cmp('Base INSS (sem teto)', f.empresaSis ? f.empresaSis.base : 0, baseE, 'baseInss');
        cmp('INSS descontado', f.inss.sistema, e.s5001.reduce((a, r) => a + r.descSeg, 0), 'inssDesc');
      }
      if (e.s5003.length) {
        const baseF = somaTp(e.s5003, 'fgts', (tp) => (modo13 ? /^12$/ : /^11$/).test(tp));
        cmp(modo13 ? 'Base FGTS do 13º' : 'Base FGTS mensal', f.fgts.baseSistema, baseF, 'baseFgts');
      }
      f.esocial = { status: itens.some((i) => i.nivel === 'div') ? 'div' : 'ok', itens, cpf };
    }
    const semFolha = [...porCpf.keys()].filter((c) => !usados.has(c)).map((c) => {
      const ra = [...sra.values()].find((x) => s(x.RA_CIC).replace(/\D/g, '') === c);
      return { cpf: c.slice(0, 3) + '.***.***-' + c.slice(9), mat: ra ? cod(ra.RA_MAT) : '', nome: ra ? s(ra.RA_NOME) : '' };
    });
    return { perApur: per, eventos: doPer.length, trabalhadores: porCpf.size, semFolha,
      totais: Object.fromEntries(Object.entries(tot).map(([k, [a, b]]) => [k, { folha: r2(a), esocial: r2(b), dif: r2(a - b) }])),
      div: funcionarios.filter((f) => f.esocial && f.esocial.status === 'div').length, atencao: funcionarios.filter((f) => f.esocial && f.esocial.status === 'atencao').length, ok: funcionarios.filter((f) => f.esocial && f.esocial.status === 'ok').length,
      periodosNoArquivo: [...new Set(regs.map((r) => r.perApur))].sort() };
  }

  // ---------- Auditoria ----------
  /**
   * dados: { SRA, SRB, SRC, SRR, SRV } (arrays de objetos com os nomes de campo do Protheus)
   * opcoes: { periodo:'AAAAMM', filial:''|cod, roteiros:[...]|null, tabela:{...}, tolerancia:0.05, cfg:{ids, codigos} }
   */
  function auditar(dados, opcoes) {
    const tab = opcoes.tabela;
    const tol = opcoes.tolerancia ?? 0.05;
    const cfg = opcoes.cfg || {};
    const srv = indexarSRV(dados.SRV);
    const modo13 = opcoes.modo === '13';
    const papeis = modo13 ? papeis13(srv, cfg) : papeisDasVerbas(srv, cfg);
    const alertasGerais = [];
    const papelEmp = papelPorId(srv, { ...IDS_EMPRESA, ...(cfg.idsEmpresa || {}) });

    for (const [papel, rot] of [['inss', 'INSS'], ['irrf', 'IRRF'], ['fgts', 'FGTS']]) {
      if (!papeis[papel].size) alertasGerais.push(`Nenhuma verba de ${rot}${modo13 ? ' do 13º' : ''} identificada na SRV. Ajuste em Parâmetros › ${modo13 ? 'Verbas do 13º' : 'Verbas'}.`);
    }
    if (modo13) {
      if (opcoes.roteiros && opcoes.roteiros.some((r) => /^FOL$/i.test(r))) alertasGerais.push('Modo 13º com o roteiro FOL marcado: o 13º tem INSS e IRRF próprios e não pode ser somado à folha mensal.');
      if (!papeis.adiant.size) alertasGerais.push('Verba de desconto da 1ª parcela do 13º não identificada: o FGTS recalculado considera o 13º integral. Informe o código em Parâmetros › Verbas do 13º.');
      if ((dados.SRD || []).length && !papeis.pago1a.size) alertasGerais.push('Verba de pagamento da 1ª parcela do 13º (provento) não identificada: o histórico da SRD não foi cruzado. Informe o código em Parâmetros › Verbas do 13º.');
      if (!(dados.SRD || []).length) alertasGerais.push('Sem SRD: a 1ª parcela considerada é só o desconto lançado na 2ª parcela. Suba a SRD do ano para conferir a 1ª parcela paga no roteiro 131 e junto com as férias.');
    }

    // 13º: 1ª parcela efetivamente paga no ano, por funcionário (SRD; SRR/SRC só para períodos que não estão na SRD)
    const pagos1a = new Map();
    if (modo13 && papeis.pago1a.size && opcoes.periodo) {
      const ano = opcoes.periodo.slice(0, 4);
      const periodosSRD = new Set((dados.SRD || []).map((r) => periodoDe(r, 'RD')));
      const add = (fil, mat, pd, valor, periodo, roteiro, origem) => {
        const k = chave(fil, mat);
        if (!pagos1a.has(k)) pagos1a.set(k, []);
        const v = srv.get(pd, fil);
        pagos1a.get(k).push({ pd: cod(pd), desc: v ? v.desc : '', valor: num(valor), periodo, roteiro: s(roteiro), origem });
      };
      for (const r of dados.SRD || []) {
        const p = periodoDe(r, 'RD');
        if (p.slice(0, 4) === ano && p <= opcoes.periodo && papeis.pago1a.has(cod(r.RD_PD))) add(r.RD_FILIAL, r.RD_MAT, r.RD_PD, r.RD_VALOR, p, r.RD_ROTEIR, 'SRD');
      }
      for (const r of dados.SRR || []) {
        const p = periodoDe(r, 'RR');
        if (p.slice(0, 4) === ano && p <= opcoes.periodo && !periodosSRD.has(p) && papeis.pago1a.has(cod(r.RR_PD))) add(r.RR_FILIAL, r.RR_MAT, r.RR_PD, r.RR_VALOR, p, r.RR_ROTEIR || 'SRR', 'SRR');
      }
      for (const r of dados.SRC || []) {
        const p = periodoDe(r, 'RC');
        if (p.slice(0, 4) === ano && !periodosSRD.has(p) && papeis.pago1a.has(cod(r.RC_PD))) add(r.RC_FILIAL, r.RC_MAT, r.RC_PD, r.RC_VALOR, p, r.RC_ROTEIR, 'SRC');
      }
    }

    // Funcionários
    const sra = new Map();
    for (const r of dados.SRA || []) sra.set(chave(r.RA_FILIAL, r.RA_MAT), r);

    // Dependentes de IR pela SRB (RB_TIPIR 1, 2 ou 3 = dependente de IR; 4 = não é)
    const depSRB = new Map();
    for (const r of dados.SRB || []) {
      const tipo = tipoDepIR(r.RB_TIPIR);
      if (tipo && tipo !== '4') {
        const k = chave(r.RB_FILIAL, r.RB_MAT);
        depSRB.set(k, (depSRB.get(k) || 0) + 1);
      }
    }

    // SRR do período (férias/rescisão) e do período anterior (férias do "mês seguinte" pagas antes)
    const anterior = (p) => { if (!p) return ''; const a = +p.slice(0, 4), m = +p.slice(4, 6); return m === 1 ? (a - 1) + '12' : a + String(m - 1).padStart(2, '0'); };
    const perAnt = anterior(opcoes.periodo);
    const srrPeriodo = new Map(), srrAnterior = new Map();
    for (const r of dados.SRR || []) {
      const p = periodoDe(r, 'RR');
      const destino = !opcoes.periodo || p === opcoes.periodo ? srrPeriodo : p === perAnt ? srrAnterior : null;
      if (!destino) continue;
      const k = chave(r.RR_FILIAL, r.RR_MAT);
      if (!destino.has(k)) destino.set(k, []);
      destino.get(k).push(r);
    }
    const ehMesSeguinte = (v) => (papeis.ferMesSeg && papeis.ferMesSeg.has(v.cod)) || (v.refFer && v.tipo === '1' && /M\.?\s*SEG|MES\s*SEG/i.test(v.desc));

    // Agrupa SRC por funcionário
    const grupos = new Map();
    const verbasSemSRV = new Map();
    const mov = movimentoDoPeriodo(dados, opcoes.periodo);
    if (mov.origem === 'SRD') alertasGerais.unshift(`Período ${opcoes.periodo.slice(4, 6)}/${opcoes.periodo.slice(0, 4)} auditado a partir do histórico (SRD).`);
    if (mov.ignoradas) alertasGerais.push(`A SRD também tem ${mov.ignoradas} lançamento(s) deste período; foi usada a SRC (período aberto) para não somar em dobro.`);
    for (const r of mov.linhas) {
      if (opcoes.filial && cod(r.RC_FILIAL) !== opcoes.filial) continue;
      if (opcoes.periodo && periodoDe(r, 'RC') && periodoDe(r, 'RC') !== opcoes.periodo) continue;
      if (opcoes.roteiros && opcoes.roteiros.length && r.RC_ROTEIR !== undefined && !opcoes.roteiros.includes(s(r.RC_ROTEIR))) continue;
      const k = chave(r.RC_FILIAL, r.RC_MAT);
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(r);
    }

    // 13º: conferência do valor (avos, salário, médias)
    let prep13 = null, cfg13 = null;
    if (modo13 && opcoes.periodo) {
      const m13 = cfg.media13 || {};
      cfg13 = { ids: { ...IDS_13_VALOR, ...(cfg.ids13valor || {}) }, afast: cfg.afast || {}, mediaAte: +m13.ate || 11, divisor: m13.divisor || 'meses' };
      prep13 = prepararAno13(dados, srv, opcoes.periodo.slice(0, 4), cfg13);
      if (!prep13.temSR8) alertasGerais.push('Valor do 13º: sem SR8, os avos descontam só as faltas lançadas na folha. Afastamentos são apenas sinalizados (mês sem folha ou salário com menos de 15 dias).');
      if (!prep13.temSR3) alertasGerais.push('Valor do 13º: sem SR3, o salário de referência é o salário atual do cadastro (SRA).');
    }

    let ctxRef = null;
    if (!modo13 && opcoes.periodo) {
      const sr3 = new Map();
      for (const r of dados.SR3 || []) { const k = chave(r.R3_FILIAL, r.R3_MAT); if (!sr3.has(k)) sr3.set(k, []); sr3.get(k).push(r); }
      const ano = +opcoes.periodo.slice(0, 4);
      ctxRef = { periodo: opcoes.periodo, tol, ids: { ...IDS_REF, ...(cfg.idsRef || {}) }, sr3, cal: calendarioMes(opcoes.periodo, (cfg.referencias && cfg.referencias.feriados) || []), salMinimo: (cfg.referencias && +cfg.referencias.salMinimo) || tab.salarioMinimo || SALARIO_MINIMO[ano] || SALARIO_MINIMO[2026] };
    }

    const cmp = !modo13 && opcoes.periodo ? compararMeses(dados, srv, opcoes, sra, cfg.comparacao || {}) : null;
    if (cmp && !cmp.temAnterior) alertasGerais.push(`Comparação com o mês anterior: não há movimento de ${cmp.perAnt.slice(4)}/${cmp.perAnt.slice(0, 4)} nos arquivos (suba a SRD com o histórico).`);

    const funcionarios = [];
    for (const [k, linhas] of grupos) {
      const [filial, mat] = k.split('|');
      const f = sra.get(k);
      const alertas = [];
      if (!f) alertas.push('Matrícula com movimento (SRC/SRD) sem cadastro na SRA.');

      const acc = {
        inssBase: 0, irRend: 0, fgtsBase: 0, pensao: 0,
        adiant: 0, adiantFgts: 0, sisInss: 0, sisIrrf: 0, sisFgts: 0, sisBaseInss: 0, sisBaseIrrf: 0, sisBaseFgts: 0,
        proventos: 0, descontos: 0, sisInssFer: 0, ferias: 0, cc: '', empBaseSis: 0, inss13: 0,
        emp: { patronal: 0, terceiros: 0, rat: 0, entidades: 0, salFamilia: 0, salMaternidade: 0 }
      };
      const memoria = [];

      // Folha mensal: verbas de férias (por identificador ou por aparecerem na SRR de férias do mês) têm IR à parte
      const srrFunc = !modo13 ? (srrPeriodo.get(k) || []) : [];
      const srrFerias = srrFunc.filter((r) => /^FER/i.test(s(r.RR_ROTEIR)) || /^F$/i.test(s(r.RR_TIPO3)));
      const srrOutros = srrFunc.filter((r) => !srrFerias.includes(r));
      const feriasPd = new Set(!modo13 && papeis.ferias ? papeis.ferias : []);
      for (const r of srrFerias) { const vv = srv.get(r.RR_PD, filial); if (vv && vv.tipo === '1') feriasPd.add(cod(r.RR_PD)); }

      for (const l of linhas) {
        const pd = cod(l.RC_PD);
        const valor = num(l.RC_VALOR);
        const v = srv.get(pd, filial);
        const item = { pd, desc: v ? v.desc : '(sem SRV)', tipo: v ? v.tipo : '', valor, horas: num(l.RC_HORAS), papel: '', inc: v ? { inss: v.inss, irrf: v.irrf, fgts: v.fgts } : null };
        memoria.push(item);
        if (!v) { verbasSemSRV.set(pd, (verbasSemSRV.get(pd) || 0) + 1); continue; }
        if (!acc.cc && s(l.RC_CC)) acc.cc = cod(l.RC_CC);
        if (IDS_GUIA.baseInss.includes(v.codfol)) acc.empBaseSis += valor;
        const pe = papelEmp.get(pd);
        if (pe) {
          acc.emp[pe] += valor; item.papel = ROT_EMP[pe];
          if (pe !== 'salFamilia' && pe !== 'salMaternidade') continue;
        }

        if (papeis.inss.has(pd)) { acc.sisInss += valor; item.papel = 'INSS calculado'; continue; }
        if (!modo13 && papeis.inssFer && papeis.inssFer.has(pd)) { acc.sisInssFer += valor; item.papel = 'INSS férias (somado ao INSS)'; continue; }
        if (papeis.irrf.has(pd)) {
          acc.sisIrrf += valor; item.papel = 'IRRF calculado';
          // Origem do lançamento (RC/RD_TIPO2): C = calculado. Outra origem (I informado, G gerado, K importado...) = IR não saiu do cálculo
          const ori = s(l.RC_TIPO2).trim().toUpperCase().charAt(0);
          if (ori && ori !== 'C') { acc.irOrigem = ori; item.papel = 'IRRF lançado (origem ' + ori + ', não calculado)'; }
          continue;
        }
        if (papeis.fgts.has(pd)) { acc.sisFgts += valor; item.papel = 'FGTS calculado'; continue; }
        if (papeis.baseInss.has(pd)) { acc.sisBaseInss += valor; item.papel = 'Base INSS (sistema)'; continue; }
        if (papeis.baseIrrf.has(pd)) { acc.sisBaseIrrf += valor; item.papel = 'Base IRRF (sistema)'; continue; }
        if (papeis.baseFgts.has(pd)) { acc.sisBaseFgts += valor; item.papel = 'Base FGTS (sistema)'; continue; }
        // Desconto da 1ª parcela: segue as incidências da SRV (no Protheus costuma ter FGTS = Sim, o que já abate da base)
        if (papeis.adiant && papeis.adiant.has(pd)) { acc.adiant += valor; if (v.fgts) acc.adiantFgts += valor; item.papel = '1ª parcela (desconto)'; }

        // Folha mensal: verbas de 13º (ex.: 1ª parcela paga com as férias) têm INSS/IR/FGTS próprios, fora das bases do mês
        if (!modo13 && (v.ref13 || ['0022', '0024'].includes(v.codfol) || papelPorDescricao13(v) === 'pago1a')) {
          item.papel = '13º salário (conferido à parte)';
          if (v.tipo === '1') acc.proventos += valor; else if (v.tipo === '2') acc.descontos += valor;
          if (v.inss) acc.inss13 += v.tipo === '1' ? valor : v.tipo === '2' ? -valor : 0; // entra na base patronal do mês
          continue;
        }

        if (v.tipo === '1') {
          acc.proventos += valor;
          const ehFerias = !modo13 && (feriasPd.has(pd) || v.refFer);
          if (ehFerias) { acc.ferias += valor; item.papel = 'Férias (IR à parte)'; }
          if (v.inss) acc.inssBase += valor;
          if (v.irrf && !ehFerias) acc.irRend += valor;
          if (v.fgts) acc.fgtsBase += valor;
        } else if (v.tipo === '2') {
          acc.descontos += valor;
          if (papeis.pensao.has(pd)) { acc.pensao += valor; item.papel = 'Pensão (dedução IR)'; }
          else if (v.irrf && !(!modo13 && v.refFer)) acc.irRend -= valor; // descontos de férias (ex.: férias pagas no mês anterior) ficam com o IR das férias
          if (v.inss) acc.inssBase -= valor;
          if (v.fgts) acc.fgtsBase -= valor;
        }
        // tipos 3/4 (bases/informativas) não entram na soma
      }

      // Férias "mês seguinte" pagas no mês anterior (SRR): entram na base de INSS e FGTS desta competência
      // Se a folha já trouxe essas férias (com a compensação "férias pagas no mês anterior", ID 0164), não soma de novo.
      const jaNaFolha = memoria.some((m) => { const vv = srv.get(m.pd, filial); return vv && (vv.codfol === '0164' || /PAGAS?\s*MES\s*ANT/i.test(vv.desc)); });
      if (!modo13 && !jaNaFolha) {
        for (const r of srrAnterior.get(k) || []) {
          const vv = srv.get(r.RR_PD, filial);
          if (!vv || !ehMesSeguinte(vv)) continue;
          const valor = num(r.RR_VALOR);
          acc.inssBase += valor; acc.fgtsBase += valor; acc.ferias += valor;
          memoria.push({ pd: cod(r.RR_PD), desc: vv.desc + ' (SRR ' + perAnt.slice(4, 6) + '/' + perAnt.slice(0, 4) + ')', tipo: vv.tipo, valor, horas: 0, papel: 'Férias do mês pagas antes: entra na base INSS/FGTS', inc: { inss: true, irrf: false, fgts: true } });
        }
      }

      // Férias no mês: já tratadas (INSS sobre salário + férias; IR das férias à parte). Rescisão no mês: só sinaliza.
      if (srrFerias.length || acc.ferias) alertas.push(`Férias no mês (R$ ${r2(acc.ferias).toFixed(2).replace('.', ',')} na folha): INSS conferido sobre salário + férias (INSS + INSS férias); IR das férias fica fora da base da folha.`);
      const temSRR = srrOutros.length > 0;
      if (temSRR) alertas.push(`Possui ${srrOutros.length} lançamento(s) de rescisão/outros na SRR no período: confira manualmente.`);

      // Dependentes
      const depSRA = f ? Math.round(num(f.RA_DEPIR)) : 0;
      const depB = depSRB.get(k) || 0;
      if (f && (dados.SRB || []).length && depSRA !== depB) alertas.push(`RA_DEPIR = ${depSRA}, mas a SRB tem ${depB} dependente(s) de IR.`);

      // Situação
      if (f) {
        const sit = situacao(f.RA_SITFOLH);
        const dem = data(f.RA_DEMISSA);
        if (sit === 'D' || (dem && opcoes.periodo && dem.slice(0, 6) < opcoes.periodo)) {
          alertas.push(`Funcionário demitido${dem ? ' em ' + dem.slice(6, 8) + '/' + dem.slice(4, 6) + '/' + dem.slice(0, 4) : ''} com movimento no período.`);
        }
      }

      const aprendiz = f && digitos(f.RA_CATEFD) === '103';
      const inss = calcINSS(acc.inssBase, tab);
      // 13º: IR em separado (tributação exclusiva), com a redução da Lei 15.270 sobre o valor do 13º
      const tabIr = modo13 && tab.irrfSimplificado13 === false ? { ...tab, irrfSimplificado: 0 } : tab;
      const irrf = calcIRRF({ rendTrib: acc.irRend, inss: acc.sisInss, pensao: acc.pensao, dependentes: depSRA }, tabIr);
      // 13º: o FGTS da 1ª parcela já foi depositado no mês do pagamento; na 2ª parcela incide sobre o restante
      // Com SRD, abate o que foi de fato pago de 1ª parcela no ano (131 e/ou férias); sem SRD, o desconto lançado na 2ª parcela.
      let abatido = acc.adiant, pagos = null, origemAbat = 'desconto na 2ª parcela';
      const fmtR = (v) => 'R$ ' + v.toFixed(2).replace('.', ',');
      if (modo13 && pagos1a.size) {
        pagos = pagos1a.get(k) || [];
        const pago = r2(pagos.reduce((a, p) => a + p.valor, 0));
        const lista = pagos.map((p) => `${p.periodo.slice(4, 6)}/${p.periodo.slice(0, 4)} ${p.roteiro || ''} verba ${p.pd} ${fmtR(p.valor)}`.replace(/\s+/g, ' ')).join('; ');
        if (Math.abs(pago - acc.adiant) > tol) {
          alertas.push(`1ª parcela paga no ano: ${fmtR(pago)}${lista ? ' (' + lista + ')' : ''}, mas o desconto na 2ª parcela é ${fmtR(r2(acc.adiant))}.`);
        }
        // Mesma verba de 1ª parcela paga em mais de um período (ex.: nas férias e de novo no 131)
        const porVerba = {};
        for (const p of pagos) (porVerba[p.pd] = porVerba[p.pd] || new Set()).add(p.periodo + p.roteiro);
        if (Object.values(porVerba).some((st) => st.size > 1)) alertas.push(`1ª parcela paga em mais de um momento no ano (${lista}). Confira se não houve pagamento em dobro.`);
        if (pago > 0) { abatido = pago; origemAbat = 'paga no ano (histórico)'; }
      }
      // Parte da 1ª parcela que ainda precisa sair da base (a que já saiu pela incidência de FGTS do desconto não conta de novo)
      const abaterExtra = modo13 ? abatido - acc.adiantFgts : 0;
      const fgts = calcFGTS(acc.fgtsBase - abaterExtra, aprendiz, tab);
      if (modo13) { fgts.primeiraParcela = r2(abatido); fgts.origemPrimeira = origemAbat; fgts.descontoPrimeira = r2(acc.adiant); fgts.jaNaBase = r2(acc.adiantFgts); fgts.pagos = pagos; }

      const status = (sis, calc) => {
        const d = r2(sis - calc);
        if (Math.abs(d) <= tol) return 'ok';
        return temSRR ? 'atencao' : 'div';
      };

      // Diagnóstico do IRRF divergente: testa hipóteses e diz qual reproduz o valor do Protheus
      let diagIR = '';
      const irNaoCalculado = !!acc.irOrigem && Math.abs(acc.sisIrrf - irrf.valor) > tol;
      if (irNaoCalculado) alertas.push(`IRRF: a verba de IR no Protheus tem origem "${acc.irOrigem}" (não "C" = calculado) e o mês não tem base de IR gravada; o valor foi lançado ou gerado fora do cálculo. Confira a rotina que gerou o lançamento.`);
      if (!irNaoCalculado && Math.abs(acc.sisIrrf - irrf.valor) > tol) {
        const base = { rendTrib: acc.irRend, inss: acc.sisInss, pensao: acc.pensao, dependentes: depSRA };
        const bate = (o, t) => Math.abs(calcIRRF({ ...base, ...o }, t || tabIr).valor - acc.sisIrrf) <= tol;
        const fmtR = (v) => 'R$ ' + v.toFixed(2).replace('.', ',');
        if (!irrf.usaSimplificado && tabIr.irrfSimplificado && bate({ forcar: 'simplificado' })) {
          diagIR = `O Protheus usou o desconto simplificado (${fmtR(tabIr.irrfSimplificado)}), mas as deduções legais (${fmtR(irrf.legais)}) eram mais vantajosas: IR retido a maior em ${fmtR(r2(acc.sisIrrf - irrf.valor))}.`;
        } else if (irrf.usaSimplificado && bate({ forcar: 'legal' })) {
          diagIR = `O Protheus usou as deduções legais (${fmtR(irrf.legais)}), mas o desconto simplificado era mais vantajoso.`;
        } else if (tabIr.irrfReducao && bate({}, { ...tabIr, irrfReducao: null })) {
          diagIR = 'O valor do Protheus corresponde ao cálculo sem a redução da Lei 15.270/2025.';
        } else {
          for (let d = 0; d <= 6; d++) if (d !== depSRA && (bate({ dependentes: d }) || bate({ dependentes: d, forcar: 'simplificado' }) || bate({ dependentes: d, forcar: 'legal' }))) { diagIR = `O valor do Protheus corresponde a ${d} dependente(s) de IR (cadastro atual: ${depSRA}). Verifique se houve alteração de dependentes.`; break; }
        }
        if (diagIR) alertas.push('IRRF: ' + diagIR);
      }

      funcionarios.push({
        filial, mat,
        nome: f ? s(f.RA_NOME) : '',
        origem: mov.origem,
        cpf: f ? s(f.RA_CIC) : '',
        aprendiz, dependentes: depSRA,
        proventos: r2(acc.proventos), descontos: r2(acc.descontos),
        inss: { ...inss, sistema: r2(acc.sisInss + acc.sisInssFer), inssFerias: r2(acc.sisInssFer), baseSistema: r2(acc.sisBaseInss), dif: r2(acc.sisInss + acc.sisInssFer - inss.valor), status: status(acc.sisInss + acc.sisInssFer, inss.valor) },
        irrf: { ...irrf, pensao: r2(acc.pensao), inssDeduzido: r2(acc.sisInss), sistema: r2(acc.sisIrrf), baseSistema: r2(acc.sisBaseIrrf), dif: r2(acc.sisIrrf - irrf.valor), status: irNaoCalculado ? 'atencao' : status(acc.sisIrrf, irrf.valor), origemLanc: acc.irOrigem || '' },
        fgts: { ...fgts, sistema: r2(acc.sisFgts), baseSistema: r2(acc.sisBaseFgts), dif: r2(acc.sisFgts - fgts.valor), status: status(acc.sisFgts, fgts.valor) },
        alertas, memoria,
        cc: acc.cc || (f ? cod(f.RA_CC) : ''), ci: !!f && /^7/.test(digitos(f.RA_CATEFD)), baseEmp: r2(Math.max(0, acc.inssBase + acc.inss13)),
        empresaSis: { ...acc.emp, base: r2(acc.empBaseSis) },
        valor13: prep13 && f ? conferirValor13(f, filial, linhas, srv, prep13, cfg13, tol) : null,
        referencias: ctxRef && f ? conferirReferencias(f, filial, linhas, srv, ctxRef) : null,
        comparacao: cmp && cmp.temAnterior ? cmp.porFunc.get(k) || null : null,
        lancamentos: conferirOrigens(linhas, srv, cfg.origens || {}, !!(f && opcoes.periodo && data(f.RA_DEMISSA).slice(0, 6) === opcoes.periodo))
      });
    }

    for (const [pd, n] of verbasSemSRV) alertasGerais.push(`Verba ${pd} aparece em ${n} lançamento(s) da SRC e não existe na SRV (ignorada no cálculo).`);

    funcionarios.sort((a, b) => (a.filial + a.mat).localeCompare(b.filial + b.mat));
    const percentuais = aplicarEncargos(funcionarios, cfg, tol);
    if (opcoes.periodo) {
      const srbPor = new Map();
      for (const d of dados.SRB || []) { const kk = chave(d.RB_FILIAL, d.RB_MAT); if (!srbPor.has(kk)) srbPor.set(kk, []); srbPor.get(kk).push(d); }
      const cfgCad = cfg.cadastro || {};
      for (const f of funcionarios) {
        const ra = sra.get(chave(f.filial, f.mat));
        f.cadastro = ra ? conferirCadastroFunc(f, ra, srbPor.get(chave(f.filial, f.mat)) || [], srv, tab, opcoes.periodo, { salMinimo: +cfgCad.salMinimo || (cfg.referencias && +cfg.referencias.salMinimo) || 0, margemConsig: +cfgCad.margemConsig || 0, salFamilia: cfgCad.sfCota > 0 && cfgCad.sfLimite > 0 ? { cota: +cfgCad.sfCota, limite: +cfgCad.sfLimite } : null }, modo13) : { itens: [{ nivel: 'atencao', texto: 'Sem cadastro na SRA.' }], status: 'atencao' };
      }
    }
    if (ctxRef) {
      fecharATS(funcionarios, cfg.referencias ? num(cfg.referencias.atsPct) : 0);
      for (const f of funcionarios) if (f.referencias) {
        const its = f.referencias.itens;
        f.referencias.status = its.some((i) => i.status === 'div') ? 'div' : its.some((i) => i.status === 'atencao') ? 'atencao' : 'ok'; // 'nao' (não conferido) não pesa
        for (const i of its) if (i.status === 'div') f.alertas.push(`${i.rotulo} (${i.pd}): Protheus R$ ${i.valor.toFixed(2).replace('.', ',')}, esperado R$ ${(i.esperado ?? 0).toFixed(2).replace('.', ',')} (${i.formula}).`);
      }
    }

    const tot = (imp, campo) => r2(funcionarios.reduce((a, f) => a + f[imp][campo], 0));
    const cont = (imp, st) => funcionarios.filter((f) => f[imp].status === st).length;
    const resumo = {};
    for (const imp of ['inss', 'irrf', 'fgts']) {
      resumo[imp] = { sistema: tot(imp, 'sistema'), calculado: tot(imp, 'valor'), dif: tot(imp, 'dif'), div: cont(imp, 'div'), atencao: cont(imp, 'atencao'), ok: cont(imp, 'ok') };
    }

    {
      const t = (c) => r2(funcionarios.reduce((a, f) => a + f.empresa.total[c], 0));
      resumo.empresa = { sistema: t('sistema'), calculado: t('valor'), dif: t('dif'), div: funcionarios.filter((f) => f.empresa.status === 'div').length, atencao: 0, ok: funcionarios.filter((f) => f.empresa.status === 'ok').length };
    }
    if (ctxRef) {
      const its = funcionarios.flatMap((f) => (f.referencias ? f.referencias.itens : []));
      resumo.referencias = { itens: its.length, ok: its.filter((i) => i.status === 'ok').length, div: its.filter((i) => i.status === 'div').length, atencao: its.filter((i) => i.status === 'atencao').length, nao: its.filter((i) => i.status === 'nao').length, cal: ctxRef.cal, salMinimo: ctxRef.salMinimo,
        tipos: [...new Set(its.map((i) => i.rotulo))] };
    }
    {
      const todos = funcionarios.flatMap((f) => f.lancamentos.itens.map((i) => ({ ...i, filial: f.filial, mat: f.mat })));
      const temOrigem = (dados.SRC || []).concat(dados.SRD || []).some((x) => s(x.RC_TIPO2 || x.RD_TIPO2));
      if (!temOrigem) alertasGerais.push('Lançamentos fora do cálculo: a coluna Origem (RC_TIPO2/RD_TIPO2) não veio nos arquivos; inclua-a na exportação para ver os lançamentos informados.');
      const porVerba = new Map();
      for (const i of todos) {
        const kk = i.origem + '|' + i.pd;
        const g = porVerba.get(kk) || { origem: i.origem, pd: i.pd, desc: i.desc, tipo: i.tipo, sensivel: i.sensivel, manual: i.manual, risco: i.risco, n: 0, mats: new Set(), valor: 0 };
        g.n++; g.mats.add(i.filial + '|' + i.mat); g.valor += i.valor;
        if (i.risco === 'div' || (i.risco === 'atencao' && g.risco === 'nao')) g.risco = i.risco;
        porVerba.set(kk, g);
      }
      const porOrigem = {};
      for (const i of todos) { const p = porOrigem[i.origem] || (porOrigem[i.origem] = { n: 0, valor: 0 }); p.n++; p.valor = r2(p.valor + i.valor); }
      const ordem = { div: 0, atencao: 1, nao: 2 };
      resumo.lancamentos = { temOrigem, total: todos.length, manuais: todos.filter((i) => i.manual).length, sensiveisManuais: todos.filter((i) => i.risco === 'div').length, porOrigem,
        porVerba: [...porVerba.values()].map((g) => ({ ...g, funcionarios: g.mats.size, mats: undefined, valor: r2(g.valor) })).sort((x, y) => ordem[x.risco] - ordem[y.risco] || y.n - x.n),
        div: funcionarios.filter((f) => f.lancamentos.status === 'div').length, atencao: funcionarios.filter((f) => f.lancamentos.status === 'atencao').length, ok: funcionarios.filter((f) => f.lancamentos.status === 'ok').length };
    }
    resumo.cadastroVerbas = conferirCadastroVerbas(dados, srv);
    if ((dados.ESOCIAL || []).length && opcoes.periodo) resumo.esocial = conferirESocial(dados.ESOCIAL, funcionarios, sra, opcoes.periodo, modo13, Math.max(tol, 0.05));
    if (!modo13 && opcoes.periodo && ((dados.SRR || []).length || (dados.SRF || []).length)) resumo.feriasRescisoes = conferirFeriasRescisoes(dados, srv, sra, opcoes.periodo, opcoes);
    if (funcionarios.length && funcionarios[0].cadastro) resumo.cadastro = { div: funcionarios.filter((f) => f.cadastro.status === 'div').length, atencao: funcionarios.filter((f) => f.cadastro.status === 'atencao').length, ok: funcionarios.filter((f) => f.cadastro.status === 'ok').length };
    if (cmp && cmp.temAnterior) {
      const fs2 = funcionarios.filter((f) => f.comparacao);
      resumo.comparacao = { perAnt: cmp.perAnt, pct: cmp.pct, minimo: cmp.minimo, ok: fs2.filter((f) => f.comparacao.status === 'ok').length, atencao: fs2.filter((f) => f.comparacao.status === 'atencao').length, div: fs2.filter((f) => f.comparacao.status === 'div').length,
        semFolha: cmp.semFolha, eventos: cmp.eventos, novas: fs2.reduce((a, f) => a + f.comparacao.itens.filter((i) => i.tipo === 'nova' && !i.ferias).length, 0), saiu: fs2.reduce((a, f) => a + f.comparacao.itens.filter((i) => i.tipo === 'saiu' && !i.ferias).length, 0), valor: fs2.reduce((a, f) => a + f.comparacao.itens.filter((i) => i.tipo === 'valor' && !i.ferias).length, 0) };
    }
    if (prep13) {
      const com = funcionarios.filter((f) => f.valor13);
      const t = (c) => r2(com.reduce((a, f) => a + f.valor13[c], 0));
      resumo.valor13 = { sistema: t('sistema'), calculado: t('esperado'), dif: t('dif'), div: com.filter((f) => f.valor13.status === 'div').length, atencao: com.filter((f) => f.valor13.status === 'atencao').length, ok: com.filter((f) => f.valor13.status === 'ok').length };
    }

    const papeisLista = {};
    for (const [p, set] of Object.entries(papeis)) papeisLista[p] = [...set].sort().map((c) => { const v = srv.get(c); return { cod: c, desc: v ? v.desc : '' }; });

    return { funcionarios, resumo, alertasGerais, percentuais, papeis: papeisLista, modo: modo13 ? '13' : 'mensal', total: funcionarios.length };
  }

  // Lista períodos (com a origem), filiais e roteiros existentes na SRC e na SRD (para os filtros)
  function opcoesDoMovimento(dados) {
    const periodos = new Map(), filiais = new Set(), roteiros = new Map();
    const reg = (p, fil, rot, origem) => {
      if (p && !periodos.has(p)) periodos.set(p, origem);
      filiais.add(cod(fil));
      if (rot !== undefined) { const k = p + '|' + s(rot); roteiros.set(k, s(rot)); }
    };
    for (const r of dados.SRC || []) reg(periodoDe(r, 'RC'), r.RC_FILIAL, r.RC_ROTEIR, 'SRC');
    for (const r of dados.SRD || []) reg(periodoDe(r, 'RD'), r.RD_FILIAL, r.RD_ROTEIR, 'SRD');
    const rotPorPeriodo = {};
    for (const k of roteiros.keys()) { const [p, r] = k.split('|'); (rotPorPeriodo[p] = rotPorPeriodo[p] || new Set()).add(r); }
    return {
      periodos: [...periodos.keys()].sort().reverse().map((p) => ({ periodo: p, origem: periodos.get(p) })),
      filiais: [...filiais].sort(),
      roteiros: (p) => [...(rotPorPeriodo[p] || [])].sort()
    };
  }

  const Calc = { SAL_FAMILIA, cpfValido, pisValido, ORIGENS_PADRAO, IDS_REF, calendarioMes, feriadosDoAno, IDS_EMPRESA, IDS_GUIA, totaisCompetencia, IDS_13_VALOR, classificarAfast, cod, sim, tipoVerba, tipoDepIR, situacao, TABELAS_PADRAO, IDS_PADRAO, IDS_PADRAO_13, PAPEIS_13, papelPorDescricao13, calcINSS, calcIRRF, calcFGTS, auditar, opcoesDoMovimento, indexarSRV, num, data, periodoDe, r2 };
  if (typeof module !== 'undefined' && module.exports) module.exports = Calc;
  else root.Calc = Calc;
})(typeof window !== 'undefined' ? window : globalThis);
