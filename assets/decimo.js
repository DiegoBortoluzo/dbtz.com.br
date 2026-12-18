/* Ferramentas DBTZ · motor de cálculo do 13º salário (Lei 4.090/1962 e Lei 4.749/1965)
 * Puro (sem DOM). Depende de irrf.js (window.IRRF ou require).
 */
(function (root) {
  'use strict';
  const I = root.IRRF || (typeof require !== 'undefined' ? require('./irrf.js') : null);
  const r2 = I.r2;

  function dt(v) {
    const t = String(v == null ? '' : v).trim();
    let m, a, mes, dia;
    if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)) || (m = t.match(/^(\d{4})(\d{2})(\d{2})$/))) [a, mes, dia] = [+m[1], +m[2], +m[3]];
    else if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) [a, mes, dia] = [+m[3], +m[2], +m[1]];
    else return null;
    const d = new Date(Date.UTC(a, mes - 1, dia));
    return d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia ? d : null;
  }
  const iso = (d) => d.toISOString().slice(0, 10);
  const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

  // Último dia útil (seg a sex) até a data limite
  function diaUtilAte(ano, mes, dia) {
    let d = new Date(Date.UTC(ano, mes - 1, dia));
    while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d = new Date(d.getTime() - 86400000);
    return d;
  }

  // Avos do ano: meses com 15 dias ou mais de trabalho, a partir da admissão
  function avosAno(ano, admissao) {
    const adm = dt(admissao);
    if (!adm || adm.getUTCFullYear() < ano) return 12;
    if (adm.getUTCFullYear() > ano) return 0;
    const mesAdm = adm.getUTCMonth();
    const ultimo = new Date(Date.UTC(ano, mesAdm + 1, 0)).getUTCDate();
    const diasNoMes = ultimo - adm.getUTCDate() + 1;
    return 12 - mesAdm - 1 + (diasNoMes >= 15 ? 1 : 0);
  }

  /**
   * e = { ano, admissao, salario, medias, mesesAfastado, dependentes, pensao, primeiraParcela (null = 50%), mediasPrimeira }
   * opcoes (diagnóstico) = { semMedias, semReducao, avosAjuste }
   */
  function calcular(e, opcoes) {
    const op = opcoes || {};
    const ano = Math.floor(+e.ano || 0);
    if (ano < 2023) throw new Error('ano inválido (a partir de 2023)');
    const comp = ano + '-12';
    const salario = Math.max(0, +e.salario || 0);
    const medias = op.semMedias ? 0 : Math.max(0, +e.medias || 0);
    const rem = salario + medias;
    let avos = avosAno(ano, e.admissao) - Math.max(0, Math.floor(+e.mesesAfastado || 0)) + (op.avosAjuste || 0);
    avos = Math.max(0, Math.min(12, avos));
    if (e.admissao && !dt(e.admissao)) throw new Error('data de admissão inválida');

    const total = rem / 12 * avos;
    // 1ª parcela: metade do salário do mês anterior, proporcional aos avos (sem descontos)
    const primeiraCalc = (salario + (e.mediasPrimeira === false ? 0 : medias)) / 12 * avos / 2;
    const temPrimeira = e.primeiraParcela !== null && e.primeiraParcela !== undefined && e.primeiraParcela !== '';
    const primeira = r2(temPrimeira ? Math.max(0, +e.primeiraParcela || 0) : primeiraCalc);

    const ti = I.tabelaINSS(comp);
    const inss = I.calcINSS(total, ti);
    const pensao = Math.max(0, +e.pensao || 0);
    const ir = I.calcular({ competencia: comp, tipo: '13', bruto: total, inss: inss.valor, dependentes: e.dependentes, pensao, semReducao: !!op.semReducao });

    const proventos = [], descontos = [];
    const P = (cod, desc, ref, valor) => { if (valor > 0.004) proventos.push({ cod, desc, ref, valor: r2(valor) }); };
    const D = (cod, desc, ref, valor) => { if (valor > 0.004) descontos.push({ cod, desc, ref, valor: r2(valor) }); };
    P('d13', '13º salário', avos + '/12', total);
    D('adiant', 'Adiantamento (1ª parcela)', '', primeira);
    D('inss', 'INSS sobre 13º', '', inss.valor);
    D('irrf', 'IRRF sobre 13º (tributação exclusiva)', '', ir.irrf);
    D('pensao', 'Pensão alimentícia', '', pensao);
    const totalDescontos = r2(descontos.reduce((a, d) => a + d.valor, 0));
    const segunda = r2(r2(total) - totalDescontos);

    const prazo1 = diaUtilAte(ano, 11, 30), prazo2 = diaUtilAte(ano, 12, 20);
    const avisos = [];
    if (primeira > r2(total)) avisos.push('A 1ª parcela informada é maior que o 13º do ano: a diferença é descontada na 2ª parcela.');
    if (segunda < 0) avisos.push('A 2ª parcela ficou negativa: os descontos superam o saldo do 13º.');
    if (medias) avisos.push('Com variáveis, as médias costumam ser apuradas até novembro; a diferença das médias de dezembro é acertada até 10 de janeiro (Decreto 57.155/1965, art. 2º, parágrafo único).');

    return {
      ano, avos, rem: r2(rem), total: r2(total), primeira, primeiraCalculada: r2(primeiraCalc), segunda,
      inss, inssTabela: ti.nome, ir, pensao, proventos, descontos, totalDescontos,
      liquidoTotal: r2(primeira + segunda), fgts1: r2(primeira * 0.08), fgts2: r2((r2(total) - primeira) * 0.08), fgts: r2(total * 0.08),
      prazo1: iso(prazo1), prazo2: iso(prazo2), dia1: DIAS_SEMANA[prazo1.getUTCDay()], dia2: DIAS_SEMANA[prazo2.getUTCDay()], avisos
    };
  }

  function diagnosticar(e, informado, tol) {
    const t = tol == null ? 0.01 : tol;
    const bate = (op, alt) => { try { return Math.abs(calcular(alt || e, op).segunda - informado) <= t + 1e-9; } catch (_) { return false; } };
    if (bate({ semReducao: true })) return 'Bate sem a redução da Lei 15.270/2025, que também vale para o 13º';
    if (+e.medias && bate({ semMedias: true })) return 'Bate sem as médias de variáveis no 13º';
    if (bate({ avosAjuste: -1 })) return 'Bate com 1 avo a menos (confira admissão, faltas e afastamentos)';
    if (bate({ avosAjuste: 1 })) return 'Bate com 1 avo a mais (confira admissão, faltas e afastamentos)';
    for (let d = 0; d <= 5; d++) if (d !== (+e.dependentes || 0) && bate(null, { ...e, dependentes: d })) return `Bate com ${d} dependente(s) para IR`;
    const temPrimeira = e.primeiraParcela !== null && e.primeiraParcela !== undefined && e.primeiraParcela !== '';
    if (temPrimeira && bate(null, { ...e, primeiraParcela: null })) return 'Bate com a 1ª parcela de 50% calculada (a 1ª parcela informada difere)';
    try {
      const r = calcular(e), dif = r2(informado - r.segunda);
      if (Math.abs(Math.abs(dif) - r.ir.irrf) <= t) return 'A diferença é igual ao IRRF calculado: confira se o IR do 13º foi retido';
    } catch (_) { /* ignora */ }
    return '';
  }

  // ---------- Lote CSV ----------
  const chave = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const COLUNAS = {
    identificador: ['identificador', 'id', 'matricula', 'codigo', 'cpf'],
    nome: ['nome', 'funcionario', 'colaborador'],
    ano: ['ano', 'anobase', 'exercicio'],
    admissao: ['admissao', 'dataadmissao'],
    salario: ['salario', 'salariobase'],
    medias: ['medias', 'mediavariaveis', 'mediasvariaveis'],
    mesesAfastado: ['mesesafastado', 'mesesdescontar', 'avosdescontar', 'afastamentos'],
    dependentes: ['dependentes', 'dependentesir'],
    pensao: ['pensaoalimenticia', 'pensao'],
    primeiraParcela: ['primeiraparcela', '1parcela', 'adiantamento', 'adiantamento13'],
    informado: ['liquidoinformado', 'liquido2parcela', 'liquidosegundaparcela', 'liquido']
  };

  function processarLote(texto, opcoes) {
    const tol = opcoes && opcoes.tolerancia != null ? opcoes.tolerancia : 0.01;
    const anoPadrao = opcoes && opcoes.ano;
    const { linhas } = I.parseCSV(texto);
    if (!linhas.length) throw new Error('Arquivo vazio');
    const cab = linhas[0].map(chave);
    const idx = {};
    for (const [k, nomes] of Object.entries(COLUNAS)) {
      idx[k] = nomes.map((n) => cab.indexOf(n)).find((i) => i >= 0);
      if (idx[k] === undefined) idx[k] = -1;
    }
    if (idx.salario < 0) throw new Error('Coluna "salario" não encontrada. Baixe o modelo de layout e confira o cabeçalho.');
    const val = (l, k) => (idx[k] >= 0 ? String(l[idx[k]] == null ? '' : l[idx[k]]).trim() : '');
    const out = [];
    for (let i = 1; i < linhas.length; i++) {
      const l = linhas[i];
      const item = { linha: i + 1, identificador: val(l, 'identificador'), nome: val(l, 'nome') };
      try {
        const numOpc = (k, nome) => { const s = val(l, k); if (!s) return null; const n = I.num(s); if (isNaN(n)) throw new Error(nome + ' inválido'); return n; };
        const salario = numOpc('salario', 'salário');
        if (salario === null) throw new Error('salário vazio');
        const adm = val(l, 'admissao');
        if (adm && !dt(adm)) throw new Error('data de admissão inválida');
        const entrada = {
          ano: numOpc('ano', 'ano') || anoPadrao, admissao: adm, salario, medias: numOpc('medias', 'médias') || 0,
          mesesAfastado: numOpc('mesesAfastado', 'meses afastado') || 0, dependentes: numOpc('dependentes', 'dependentes') || 0,
          pensao: numOpc('pensao', 'pensão') || 0, primeiraParcela: numOpc('primeiraParcela', '1ª parcela')
        };
        const r = calcular(entrada);
        const informado = numOpc('informado', 'líquido informado');
        Object.assign(item, { entrada, resultado: r, informado });
        if (informado === null) item.status = 'calculado';
        else {
          item.diferenca = r2(informado - r.segunda);
          item.status = Math.abs(item.diferenca) <= tol + 1e-9 ? 'ok' : 'divergente';
          if (item.status === 'divergente') item.diagnostico = diagnosticar(entrada, informado, tol);
        }
      } catch (err) { item.status = 'erro'; item.erro = err.message; }
      out.push(item);
    }
    return { linhas: out };
  }

  const api = { dt, iso, avosAno, diaUtilAte, calcular, diagnosticar, processarLote };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Decimo = api;
})(typeof window !== 'undefined' ? window : globalThis);
