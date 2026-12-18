/* Ferramentas dBtz · motor de cálculo da rescisão do contrato de trabalho (CLT)
 * Puro (sem DOM). Depende de irrf.js (window.IRRF ou require).
 */
(function (root) {
  'use strict';
  const I = root.IRRF || (typeof require !== 'undefined' ? require('./irrf.js') : null);
  const r2 = I.r2;

  // ---------- Datas (UTC, sem fuso) ----------
  function dt(v) {
    if (v instanceof Date) return v;
    const t = String(v == null ? '' : v).trim();
    let m, a, mes, dia;
    if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)) || (m = t.match(/^(\d{4})(\d{2})(\d{2})$/))) [a, mes, dia] = [+m[1], +m[2], +m[3]];
    else if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) [a, mes, dia] = [+m[3], +m[2], +m[1]];
    else return null;
    const d = new Date(Date.UTC(a, mes - 1, dia));
    // Rejeita datas inexistentes (ex.: 31/02), que o Date.UTC empurraria para o mês seguinte
    return d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia ? d : null;
  }
  const iso = (d) => d.toISOString().slice(0, 10);
  const addDias = (d, n) => new Date(d.getTime() + n * 86400000);
  const diasEntre = (a, b) => Math.round((b - a) / 86400000); // b - a
  const ultimoDiaMes = (d) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  function addMeses(d, n) {
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + n, dia = d.getUTCDate();
    const ult = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(dia, ult)));
  }
  // Anos completos entre a e b
  function anosCompletos(a, b) {
    let n = 0;
    while (addMeses(a, 12 * (n + 1)) <= b) n++;
    return n;
  }
  // Avos entre início e fim (inclusive): meses completos + fração de 15 dias ou mais
  function avosPeriodo(ini, fim) {
    if (fim < ini) return 0;
    let m = 0;
    while (addDias(addMeses(ini, m + 1), -1) <= fim) m++;
    const resto = diasEntre(addMeses(ini, m), fim) + 1;
    return m + (resto >= 15 ? 1 : 0);
  }
  // Avos do 13º por ano civil: mês com 15 dias ou mais de trabalho
  function avos13(adm, fim) {
    const porAno = {};
    let d = new Date(Date.UTC(adm.getUTCFullYear(), adm.getUTCMonth(), 1));
    while (d <= fim) {
      const iniMes = d, fimMes = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
      const a = adm > iniMes ? adm : iniMes, b = fim < fimMes ? fim : fimMes;
      const dias = diasEntre(a, b) + 1;
      const ano = d.getUTCFullYear();
      if (!(ano in porAno)) porAno[ano] = 0;
      if (dias >= 15) porAno[ano]++;
      d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
    }
    return porAno;
  }

  // ---------- Regras por tipo de rescisão ----------
  const TIPOS = {
    sem_justa: { nome: 'Dispensa sem justa causa', aviso: 'empregador', multa: 0.40, ferProp: true, d13Prop: true, saque: 'Saque integral do FGTS', seguro: true },
    pedido: { nome: 'Pedido de demissão', aviso: 'empregado', multa: 0, ferProp: true, d13Prop: true, saque: '', seguro: false },
    justa_causa: { nome: 'Dispensa por justa causa', aviso: null, multa: 0, ferProp: false, d13Prop: false, saque: '', seguro: false },
    acordo: { nome: 'Acordo entre empregado e empresa (art. 484-A)', aviso: 'acordo', multa: 0.20, ferProp: true, d13Prop: true, saque: 'Saque de até 80% do FGTS', seguro: false },
    termino: { nome: 'Término do contrato de experiência ou prazo determinado', aviso: null, multa: 0, ferProp: true, d13Prop: true, saque: 'Saque integral do FGTS', seguro: false, prazo: true },
    antecipada_empregador: { nome: 'Término antecipado do contrato a prazo pela empresa (art. 479)', aviso: null, multa: 0.40, ferProp: true, d13Prop: true, saque: 'Saque integral do FGTS', seguro: true, prazo: true, art479: true },
    antecipada_empregado: { nome: 'Término antecipado do contrato a prazo pelo empregado (art. 480)', aviso: null, multa: 0, ferProp: true, d13Prop: true, saque: '', seguro: false, prazo: true }
  };
  const AVISOS = { indenizado: 'Indenizado', trabalhado: 'Trabalhado', dispensado: 'Dispensado pela empresa', descontado: 'Não cumprido (descontado)', nenhum: 'Não se aplica' };

  // Art. 130 da CLT: dias de férias conforme faltas injustificadas no período aquisitivo
  function diasFerias(faltas) {
    const f = Math.max(0, +faltas || 0);
    return f <= 5 ? 30 : f <= 14 ? 24 : f <= 23 ? 18 : f <= 32 ? 12 : 0;
  }

  /**
   * e = { admissao, desligamento, tipo, aviso, salario, medias, variaveis, feriasVencidas, feriasDobro, faltas,
   *       dependentes, adiantamento13, saldoFgts, outrosDescontos, terminoPrevisto }
   * opcoes (diagnóstico) = { avisoSemProporcional, semProjecao }
   */
  function calcular(e, opcoes) {
    const op = opcoes || {};
    const adm = dt(e.admissao), desl = dt(e.desligamento);
    if (!adm) throw new Error('data de admissão inválida');
    if (!desl) throw new Error('data de desligamento inválida');
    if (desl < adm) throw new Error('desligamento anterior à admissão');
    const tipo = TIPOS[e.tipo] ? e.tipo : 'sem_justa';
    const T = TIPOS[tipo];
    const salario = Math.max(0, +e.salario || 0);
    const medias = Math.max(0, +e.medias || 0);
    const rem = salario + medias; // remuneração para aviso, férias e 13º
    const variaveis = Math.max(0, +e.variaveis || 0);
    const comp = iso(desl).slice(0, 7);
    if (comp < I.COMPETENCIA_MINIMA) throw new Error('desligamento anterior a 05/2023 (tabelas não disponíveis)');

    const proventos = [], descontos = [], avisos = [];
    const P = (cod, desc, ref, valor, inc) => { if (valor > 0.004) proventos.push({ cod, desc, ref, valor: r2(valor), inc }); };
    const D = (cod, desc, ref, valor) => { if (valor > 0.004) descontos.push({ cod, desc, ref, valor: r2(valor) }); };

    // Saldo de salário: dias do mês até o desligamento (mês comercial de 30 dias)
    const diaDesl = desl.getUTCDate();
    const inicioMes = new Date(Date.UTC(desl.getUTCFullYear(), desl.getUTCMonth(), 1));
    const iniSaldo = adm > inicioMes ? adm : inicioMes;
    let diasSaldo = diaDesl === ultimoDiaMes(desl) && iniSaldo.getUTCDate() === 1 ? 30 : Math.min(30, diasEntre(iniSaldo, desl) + 1);
    const saldo = salario / 30 * diasSaldo;
    P('saldo', 'Saldo de salário', diasSaldo + ' dias', saldo, 'mensal');
    P('variaveis', 'Horas extras, adicionais e outras verbas do mês', '', variaveis, 'mensal');

    // Aviso prévio
    const anos = anosCompletos(adm, desl);
    let aviso = e.aviso || '';
    let diasAviso = 0, diasIndenizados = 0, diasDescontados = 0;
    if (T.aviso === 'empregador') {
      if (!['indenizado', 'trabalhado'].includes(aviso)) aviso = 'indenizado';
      diasAviso = op.avisoSemProporcional ? 30 : Math.min(90, 30 + 3 * anos);
      // Trabalhado: cumpre 30 dias; os dias da proporcionalidade (Lei 12.506/2011) são indenizados
      diasIndenizados = aviso === 'indenizado' ? diasAviso : diasAviso - 30;
    } else if (T.aviso === 'acordo') {
      if (!['indenizado', 'trabalhado'].includes(aviso)) aviso = 'indenizado';
      diasAviso = op.avisoSemProporcional ? 30 : Math.min(90, 30 + 3 * anos);
      diasIndenizados = aviso === 'indenizado' ? Math.floor(diasAviso / 2) : 0;
    } else if (T.aviso === 'empregado') {
      if (!['trabalhado', 'dispensado', 'descontado'].includes(aviso)) aviso = 'trabalhado';
      diasAviso = 30;
      if (aviso === 'descontado') diasDescontados = 30;
    } else aviso = 'nenhum';
    if (diasIndenizados > 0) P('aviso', 'Aviso prévio indenizado' + (T.aviso === 'acordo' ? ' (metade, art. 484-A)' : ''), diasIndenizados + ' dias', rem / 30 * diasIndenizados, 'indenizado');
    if (diasDescontados) D('aviso', 'Aviso prévio não cumprido pelo empregado (art. 487, § 2º)', '30 dias', salario);

    // Projeção do aviso indenizado no tempo de serviço (art. 487, § 1º)
    const proj = op.semProjecao ? desl : addDias(desl, diasIndenizados);

    // Art. 479: indenização de metade dos dias restantes do contrato a prazo
    let diasRestantes = 0;
    if (T.prazo) {
      const termo = dt(e.terminoPrevisto);
      if (T.art479 || tipo === 'antecipada_empregado') {
        if (!termo) throw new Error('informe o término previsto do contrato a prazo');
        diasRestantes = Math.max(0, diasEntre(desl, termo));
      }
      if (T.art479) P('art479', 'Indenização art. 479 da CLT (metade dos dias restantes)', diasRestantes + ' dias ÷ 2', salario / 30 * diasRestantes / 2, 'indenizado');
      if (tipo === 'antecipada_empregado') avisos.push('Art. 480: o empregado pode ter que indenizar prejuízos da empresa, limitados ao valor que receberia pelo art. 479. Informe em "outros descontos", se houver.');
    }

    // 13º proporcional
    const avosAno = T.d13Prop ? avos13(adm, proj) : {};
    const anoDesl = desl.getUTCFullYear();
    let total13 = 0;
    for (const [ano, avos] of Object.entries(avosAno)) {
      if (+ano < anoDesl || !avos) continue; // anos anteriores já foram pagos em dezembro
      const v = rem / 12 * Math.min(12, avos);
      total13 += v;
      P('d13_' + ano, `13º salário proporcional${+ano > anoDesl ? ' (' + ano + ', projeção do aviso)' : ''}`, Math.min(12, avos) + '/12', v, '13');
    }
    const adiant13 = Math.max(0, +e.adiantamento13 || 0);
    D('adiant13', 'Adiantamento do 13º salário (1ª parcela)', '', Math.min(adiant13, total13 || adiant13));

    // Férias
    const dirDias = diasFerias(e.faltas);
    const nVenc = Math.max(0, Math.floor(+e.feriasVencidas || 0));
    const nDobro = Math.max(0, Math.floor(+e.feriasDobro || 0));
    let ferias = 0;
    if (nVenc) { P('fer_venc', 'Férias vencidas', nVenc + ' período(s)', rem * nVenc, 'ferias'); ferias += rem * nVenc; }
    if (nDobro) { P('fer_dobro', 'Férias vencidas em dobro (art. 137)', nDobro + ' período(s)', rem * 2 * nDobro, 'ferias'); ferias += rem * 2 * nDobro; }
    let avosFer = 0, iniAquis = adm;
    if (T.ferProp) {
      iniAquis = addMeses(adm, 12 * anos);
      avosFer = avosPeriodo(iniAquis, proj);
      if (avosFer > 12) { // período completado durante a projeção do aviso
        P('fer_proj', 'Férias do período completado na projeção do aviso', '12/12', rem, 'ferias');
        ferias += rem; avosFer -= 12;
      }
      const vProp = rem / 30 * dirDias * avosFer / 12;
      P('fer_prop', 'Férias proporcionais', avosFer + '/12' + (dirDias < 30 ? ` · ${dirDias} dias (faltas)` : ''), vProp, 'ferias');
      ferias += vProp;
    } else if (tipo === 'justa_causa') avisos.push('Justa causa: sem 13º proporcional, férias proporcionais, aviso prévio e multa do FGTS (Súmula 171 do TST). Férias vencidas continuam devidas.');
    P('fer_terco', '1/3 constitucional sobre férias', '', ferias / 3, 'ferias');

    // Tributos
    const baseMensal = saldo + variaveis;
    const ti = I.tabelaINSS(comp);
    const inssMensal = I.calcINSS(baseMensal, ti).valor;
    const inss13 = total13 > 0 ? I.calcINSS(total13, ti).valor : 0;
    const dep = Math.max(0, Math.floor(+e.dependentes || 0));
    const irMensal = I.calcular({ competencia: comp, tipo: 'mensal', bruto: baseMensal, inss: inssMensal, dependentes: dep });
    const ir13 = total13 > 0 ? I.calcular({ competencia: comp, tipo: '13', bruto: total13, inss: inss13, dependentes: dep }) : null;
    D('inss', 'INSS sobre saldo de salário e verbas do mês', '', inssMensal);
    D('inss13', 'INSS sobre 13º salário', '', inss13);
    D('irrf', 'IRRF sobre saldo de salário e verbas do mês', '', irMensal.irrf);
    D('irrf13', 'IRRF sobre 13º salário', '', ir13 ? ir13.irrf : 0);
    D('outros', 'Outros descontos', '', Math.max(0, +e.outrosDescontos || 0));

    const totalProventos = r2(proventos.reduce((a, p) => a + p.valor, 0));
    const totalDescontos = r2(descontos.reduce((a, p) => a + p.valor, 0));

    // FGTS: depósito do mês rescisório e multa
    const baseFgts = saldo + variaveis + (diasIndenizados ? rem / 30 * diasIndenizados : 0) + total13;
    const fgtsMes = r2(baseFgts * 0.08);
    const mesesContrato = avosPeriodo(adm, desl);
    const saldoInformado = e.saldoFgts !== null && e.saldoFgts !== undefined && e.saldoFgts !== '' && !isNaN(+e.saldoFgts);
    const saldoFgts = saldoInformado ? +e.saldoFgts : r2(rem * 0.08 * mesesContrato * 13 / 12);
    const multaFgts = r2((saldoFgts + fgtsMes) * T.multa);

    if (!saldoInformado && T.multa) avisos.push('Saldo do FGTS estimado (8% da remuneração por mês de contrato, com 13º, sem juros e correção). Informe o saldo do extrato para o valor exato da multa.');
    if (aviso === 'trabalhado' && diasIndenizados > 0) avisos.push(`Aviso trabalhado: o empregado cumpre 30 dias e os ${diasIndenizados} dias da proporcionalidade (Lei 12.506/2011) são indenizados.`);
    const prazoPagamento = iso(addDias(desl, 10));

    return {
      tipo, tipoNome: T.nome, aviso, avisoNome: AVISOS[aviso], competencia: comp,
      admissao: iso(adm), desligamento: iso(desl), projecao: iso(proj), anos, diasAviso, diasIndenizados, diasSaldo,
      rem: r2(rem), avosFerias: avosFer, inicioAquisitivo: iso(iniAquis), diasDireitoFerias: dirDias, avos13: avosAno, total13: r2(total13),
      proventos, descontos, totalProventos, totalDescontos, liquido: r2(totalProventos - totalDescontos),
      inssMensal, inss13, irMensal, ir13, fgtsMes, saldoFgts: r2(saldoFgts), saldoFgtsEstimado: !saldoInformado, multaPerc: T.multa, multaFgts,
      saque: T.saque, seguro: T.seguro, prazoPagamento, avisos
    };
  }

  // Testa hipóteses comuns quando o líquido informado diverge
  function diagnosticar(e, informado, tol) {
    const t = tol == null ? 0.01 : tol;
    const bate = (op, alt) => { try { return Math.abs(calcular(alt || e, op).liquido - informado) <= t + 1e-9; } catch (_) { return false; } };
    if (bate({ avisoSemProporcional: true })) return 'Bate com aviso prévio de 30 dias, sem a proporcionalidade da Lei 12.506/2011';
    if (bate({ semProjecao: true })) return 'Bate sem projetar o aviso indenizado nos avos de 13º e férias (art. 487, § 1º)';
    if (bate({ avisoSemProporcional: true, semProjecao: true })) return 'Bate com aviso de 30 dias e sem projeção do aviso nos avos';
    if (+e.adiantamento13 && bate(null, { ...e, adiantamento13: 0 })) return 'Bate sem descontar o adiantamento do 13º';
    if (+e.medias && bate(null, { ...e, medias: 0 })) return 'Bate sem as médias de variáveis nos reflexos (aviso, férias e 13º)';
    for (let d = 0; d <= 5; d++) if (d !== (+e.dependentes || 0) && bate(null, { ...e, dependentes: d })) return `Bate com ${d} dependente(s) para IR`;
    for (const tp of Object.keys(TIPOS)) if (tp !== e.tipo && bate(null, { ...e, tipo: tp })) return `Bate se o tipo de rescisão for "${TIPOS[tp].nome}"`;
    return '';
  }

  // ---------- Lote CSV ----------
  const chave = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const COLUNAS = {
    identificador: ['identificador', 'id', 'matricula', 'codigo', 'cpf'],
    nome: ['nome', 'funcionario', 'colaborador'],
    admissao: ['admissao', 'dataadmissao'],
    desligamento: ['desligamento', 'datadesligamento', 'demissao', 'afastamento', 'dataafastamento'],
    tipo: ['tipo', 'tiporescisao', 'motivo'],
    aviso: ['aviso', 'avisoprevio'],
    salario: ['salario', 'salariobase'],
    medias: ['medias', 'mediavariaveis', 'mediasvariaveis'],
    variaveis: ['variaveismes', 'variaveis', 'outrosproventos'],
    feriasVencidas: ['feriasvencidas'],
    feriasDobro: ['feriasvencidasdobro', 'feriasdobro'],
    faltas: ['faltas', 'faltasinjustificadas'],
    dependentes: ['dependentes', 'dependentesir'],
    adiantamento13: ['adiantamento13', 'primeiraparcela13', 'adiantamentodecimo'],
    saldoFgts: ['saldofgts'],
    outrosDescontos: ['outrosdescontos', 'descontos'],
    terminoPrevisto: ['terminoprevisto', 'terminocontrato', 'fimcontrato'],
    informado: ['liquidoinformado', 'liquido', 'valorliquido']
  };
  function tipoDe(v) {
    const t = chave(v);
    if (!t) return 'sem_justa';
    if (TIPOS[t]) return t;
    const map = [
      [/antecipadaempregador|479/, 'antecipada_empregador'], [/antecipadaempregado|480/, 'antecipada_empregado'],
      [/semjusta|dispensasem|^sj$|^1$/, 'sem_justa'], [/pedido|^pd$|^2$/, 'pedido'], [/justa/, 'justa_causa'],
      [/acordo|484/, 'acordo'], [/termino|experiencia|prazo/, 'termino']
    ];
    const f = map.find(([rx]) => rx.test(t));
    return f ? f[1] : null;
  }
  function avisoDe(v) {
    const t = chave(v);
    if (!t) return '';
    if (/inden/.test(t)) return 'indenizado';
    if (/trab/.test(t)) return 'trabalhado';
    if (/dispens/.test(t)) return 'dispensado';
    if (/desc|naocumpr/.test(t)) return 'descontado';
    return null;
  }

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
    for (const k of ['admissao', 'desligamento', 'salario']) if (idx[k] < 0) throw new Error(`Coluna "${k}" não encontrada. Baixe o modelo de layout e confira o cabeçalho.`);
    const val = (l, k) => (idx[k] >= 0 ? String(l[idx[k]] == null ? '' : l[idx[k]]).trim() : '');
    const out = [];
    for (let i = 1; i < linhas.length; i++) {
      const l = linhas[i];
      const item = { linha: i + 1, identificador: val(l, 'identificador'), nome: val(l, 'nome') };
      try {
        const numOpc = (k, nome) => { const s = val(l, k); if (!s) return null; const n = I.num(s); if (isNaN(n)) throw new Error(nome + ' inválido'); return n; };
        const tipo = tipoDe(val(l, 'tipo'));
        if (!tipo) throw new Error('tipo de rescisão inválido');
        const aviso = avisoDe(val(l, 'aviso'));
        if (aviso === null) throw new Error('aviso prévio inválido');
        const salario = numOpc('salario', 'salário');
        if (salario === null) throw new Error('salário vazio');
        const entrada = {
          admissao: val(l, 'admissao'), desligamento: val(l, 'desligamento'), tipo, aviso, salario,
          medias: numOpc('medias', 'médias') || 0, variaveis: numOpc('variaveis', 'variáveis do mês') || 0,
          feriasVencidas: numOpc('feriasVencidas', 'férias vencidas') || 0, feriasDobro: numOpc('feriasDobro', 'férias em dobro') || 0,
          faltas: numOpc('faltas', 'faltas') || 0, dependentes: numOpc('dependentes', 'dependentes') || 0,
          adiantamento13: numOpc('adiantamento13', 'adiantamento do 13º') || 0, saldoFgts: numOpc('saldoFgts', 'saldo do FGTS'),
          outrosDescontos: numOpc('outrosDescontos', 'outros descontos') || 0, terminoPrevisto: val(l, 'terminoPrevisto')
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

  const api = { TIPOS, AVISOS, dt, iso, anosCompletos, avosPeriodo, avos13, diasFerias, calcular, diagnosticar, processarLote };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Rescisao = api;
})(typeof window !== 'undefined' ? window : globalThis);
