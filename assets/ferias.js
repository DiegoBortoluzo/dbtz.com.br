/* Ferramentas dBtz · motor de cálculo de férias (CLT)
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
  const addDias = (d, n) => new Date(d.getTime() + n * 86400000);
  const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

  // Art. 130 da CLT: dias de férias conforme faltas injustificadas no período aquisitivo
  function diasDireito(faltas) {
    const f = Math.max(0, +faltas || 0);
    return f <= 5 ? 30 : f <= 14 ? 24 : f <= 23 ? 18 : f <= 32 ? 12 : 0;
  }

  /**
   * e = { inicio, dias, abono (bool), salario, medias, dependentes, pensao, adiantamento13 (bool), dobro (bool), faltas }
   * opcoes (diagnóstico) = { semMedias, abonoTributado, semTercoAbono, semAbonoNoTerco }
   */
  function calcular(e, opcoes) {
    const op = opcoes || {};
    const ini = dt(e.inicio);
    if (!ini) throw new Error('data de início inválida');
    const comp = iso(ini).slice(0, 7);
    if (comp < I.COMPETENCIA_MINIMA) throw new Error('início anterior a 05/2023 (tabelas não disponíveis)');
    const direito = diasDireito(e.faltas);
    if (!direito) throw new Error('mais de 32 faltas injustificadas: sem direito a férias neste período (art. 130)');
    const abonoDias = e.abono ? Math.floor(direito / 3) : 0;
    const dias = Math.floor(+e.dias || 0);
    if (dias < 5) throw new Error('o mínimo de dias de férias é 5 (art. 134, § 1º)');
    if (dias + abonoDias > direito) throw new Error(`dias de férias (${dias}) + abono (${abonoDias}) passam do direito de ${direito} dias`);
    const salario = Math.max(0, +e.salario || 0);
    const medias = op.semMedias ? 0 : Math.max(0, +e.medias || 0);
    const rem = salario + medias;
    const diaria = rem / 30;
    const fator = e.dobro ? 2 : 1;

    const proventos = [], descontos = [], avisos = [];
    const P = (cod, desc, ref, valor, trib) => { if (valor > 0.004) proventos.push({ cod, desc, ref, valor: r2(valor), trib }); };
    const D = (cod, desc, ref, valor) => { if (valor > 0.004) descontos.push({ cod, desc, ref, valor: r2(valor) }); };

    const vFerias = diaria * dias * fator;
    const vTerco = vFerias / 3;
    const vAbono = diaria * abonoDias;
    const vTercoAbono = op.semTercoAbono ? 0 : vAbono / 3;
    P('ferias', 'Férias' + (e.dobro ? ' em dobro (art. 137)' : ''), dias + ' dias', vFerias, true);
    P('terco', '1/3 constitucional sobre férias', '', vTerco, true);
    P('abono', 'Abono pecuniário (art. 143)', abonoDias + ' dias', vAbono, !!op.abonoTributado);
    P('terco_abono', '1/3 sobre o abono pecuniário', '', vTercoAbono, !!op.abonoTributado);
    const v13 = e.adiantamento13 ? rem / 2 : 0;
    P('adiant13', 'Adiantamento do 13º salário (1ª parcela)', '50%', v13, false);

    // Tributos: férias + 1/3 (abono e 1/3 do abono são isentos de INSS, IRRF e FGTS)
    const baseTrib = proventos.filter((p) => p.trib).reduce((a, p) => a + p.valor, 0);
    const ti = I.tabelaINSS(comp);
    const inss = I.calcINSS(baseTrib, ti);
    const pensao = Math.max(0, +e.pensao || 0);
    const ir = I.calcular({ competencia: comp, tipo: 'ferias', bruto: baseTrib, inss: inss.valor, dependentes: e.dependentes, pensao });
    D('inss', 'INSS sobre férias', '', inss.valor);
    D('irrf', 'IRRF sobre férias', '', ir.irrf);
    D('pensao', 'Pensão alimentícia', '', pensao);

    const totalProventos = r2(proventos.reduce((a, p) => a + p.valor, 0));
    const totalDescontos = r2(descontos.reduce((a, p) => a + p.valor, 0));

    // Datas
    const fim = addDias(ini, dias - 1);
    const retorno = addDias(fim, 1);
    const pagamento = addDias(ini, -2);
    const comunicacao = addDias(ini, -30);
    const dow = ini.getUTCDay();
    if (dow === 5 || dow === 6) avisos.push(`O início cai em ${DIAS_SEMANA[dow]}: as férias não podem começar nos 2 dias que antecedem feriado ou o repouso semanal (art. 134, § 3º).`);
    if (dias < 14) avisos.push('Férias fracionadas: um dos períodos precisa ter pelo menos 14 dias e os demais pelo menos 5 dias, em até 3 períodos (art. 134, § 1º).');
    if (direito < 30) avisos.push(`Por causa das faltas, o direito neste período é de ${direito} dias (art. 130).`);
    if (e.abono && op.abonoTributado) avisos.push('Simulação com o abono tributado.');

    // Divisão por mês (competências de INSS e FGTS quando as férias atravessam o mês)
    const porMes = [];
    for (let d = ini; d <= fim; d = addDias(d, 1)) {
      const k = iso(d).slice(0, 7);
      const it = porMes.find((x) => x.competencia === k) || (porMes.push({ competencia: k, dias: 0 }), porMes[porMes.length - 1]);
      it.dias++;
    }
    porMes.forEach((m) => { m.valor = r2((vFerias + vTerco) * m.dias / dias); });

    return {
      competencia: comp, direito, dias, abonoDias, rem: r2(rem), diaria: r2(diaria), dobro: !!e.dobro,
      proventos, descontos, totalProventos, totalDescontos, liquido: r2(totalProventos - totalDescontos),
      baseTributavel: r2(baseTrib), inss, inssTabela: ti.nome, ir, fgts: r2(baseTrib * 0.08), porMes,
      inicio: iso(ini), fim: iso(fim), retorno: iso(retorno), pagamento: iso(pagamento), comunicacao: iso(comunicacao),
      diaSemanaInicio: DIAS_SEMANA[dow], avisos
    };
  }

  function diagnosticar(e, informado, tol) {
    const t = tol == null ? 0.01 : tol;
    const bate = (op, alt) => { try { return Math.abs(calcular(alt || e, op).liquido - informado) <= t + 1e-9; } catch (_) { return false; } };
    if (+e.medias && bate({ semMedias: true })) return 'Bate sem as médias de variáveis na remuneração das férias';
    if (e.abono && bate({ abonoTributado: true })) return 'Bate com INSS e IRRF sobre o abono pecuniário, que é isento';
    if (e.abono && bate({ semTercoAbono: true })) return 'Bate sem o 1/3 sobre o abono pecuniário';
    if (bate(null, { ...e, adiantamento13: !e.adiantamento13 })) return e.adiantamento13 ? 'Bate sem o adiantamento do 13º' : 'Bate com o adiantamento do 13º junto com as férias';
    for (let d = 0; d <= 5; d++) if (d !== (+e.dependentes || 0) && bate(null, { ...e, dependentes: d })) return `Bate com ${d} dependente(s) para IR`;
    if (bate(null, { ...e, dobro: !e.dobro })) return e.dobro ? 'Bate com férias simples (não em dobro)' : 'Bate com férias em dobro';
    return '';
  }

  // ---------- Lote CSV ----------
  const chave = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const COLUNAS = {
    identificador: ['identificador', 'id', 'matricula', 'codigo', 'cpf'],
    nome: ['nome', 'funcionario', 'colaborador'],
    inicio: ['inicio', 'iniciodasferias', 'inicioferias', 'datainicio'],
    dias: ['dias', 'diasferias', 'diasdeferias'],
    abono: ['abono', 'abonopecuniario', 'vendeferias'],
    salario: ['salario', 'salariobase'],
    medias: ['medias', 'mediavariaveis', 'mediasvariaveis'],
    dependentes: ['dependentes', 'dependentesir'],
    pensao: ['pensaoalimenticia', 'pensao'],
    adiantamento13: ['adiantamento13', 'primeiraparcela13'],
    dobro: ['dobro', 'feriasdobro', 'emdobro'],
    faltas: ['faltas', 'faltasinjustificadas'],
    informado: ['liquidoinformado', 'liquido', 'valorliquido']
  };
  const sim = (v) => /^(s|sim|1|x|true|y|yes)$/.test(chave(v));

  function processarLote(texto, opcoes) {
    const tol = opcoes && opcoes.tolerancia != null ? opcoes.tolerancia : 0.01;
    const { linhas } = I.parseCSV(texto);
    if (!linhas.length) throw new Error('Arquivo vazio');
    const cab = linhas[0].map(chave);
    const idx = {};
    for (const [k, nomes] of Object.entries(COLUNAS)) {
      idx[k] = nomes.map((n) => cab.indexOf(n)).find((i) => i >= 0);
      if (idx[k] === undefined) idx[k] = -1;
    }
    for (const k of ['inicio', 'salario']) if (idx[k] < 0) throw new Error(`Coluna "${k}" não encontrada. Baixe o modelo de layout e confira o cabeçalho.`);
    const val = (l, k) => (idx[k] >= 0 ? String(l[idx[k]] == null ? '' : l[idx[k]]).trim() : '');
    const out = [];
    for (let i = 1; i < linhas.length; i++) {
      const l = linhas[i];
      const item = { linha: i + 1, identificador: val(l, 'identificador'), nome: val(l, 'nome') };
      try {
        const numOpc = (k, nome) => { const s = val(l, k); if (!s) return null; const n = I.num(s); if (isNaN(n)) throw new Error(nome + ' inválido'); return n; };
        const salario = numOpc('salario', 'salário');
        if (salario === null) throw new Error('salário vazio');
        const entrada = {
          inicio: val(l, 'inicio'), dias: numOpc('dias', 'dias') || 30, abono: sim(val(l, 'abono')), salario,
          medias: numOpc('medias', 'médias') || 0, dependentes: numOpc('dependentes', 'dependentes') || 0,
          pensao: numOpc('pensao', 'pensão') || 0, adiantamento13: sim(val(l, 'adiantamento13')), dobro: sim(val(l, 'dobro')),
          faltas: numOpc('faltas', 'faltas') || 0
        };
        const r = calcular(entrada);
        const informado = numOpc('informado', 'líquido informado');
        Object.assign(item, { entrada, resultado: r, informado });
        if (informado === null) item.status = 'calculado';
        else {
          item.diferenca = r2(informado - r.liquido);
          item.status = Math.abs(item.diferenca) <= tol + 1e-9 ? 'ok' : 'divergente';
          if (item.status === 'divergente') item.diagnostico = diagnosticar(entrada, informado, tol);
        }
      } catch (err) { item.status = 'erro'; item.erro = err.message; }
      out.push(item);
    }
    return { linhas: out };
  }

  const api = { dt, iso, diasDireito, calcular, diagnosticar, processarLote };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Ferias = api;
})(typeof window !== 'undefined' ? window : globalThis);
