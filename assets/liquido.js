/* Ferramentas dBtz · motor de cálculo do salário líquido (CLT)
 * Puro (sem DOM). Depende de irrf.js (window.IRRF ou require).
 */
(function (root) {
  'use strict';
  const I = root.IRRF || (typeof require !== 'undefined' ? require('./irrf.js') : null);
  const r2 = I.r2;
  const pos = (v) => Math.max(0, +v || 0);

  /**
   * e = { competencia, salario, adicionais, dependentes, pensao, previdencia, vtCusto, saude, refeicao, adiantamento, outros }
   * opcoes (diagnóstico) = { semReducao, modoIR ('auto'|'simplificado'|'legal'), vtSobreBruto, inssAnterior }
   */
  function calcular(e, opcoes) {
    const op = opcoes || {};
    const comp = I.competencia(e.competencia);
    if (!comp) throw new Error('competência inválida');
    if (comp < I.COMPETENCIA_MINIMA) throw new Error('competência anterior a 05/2023 (tabelas não disponíveis)');
    const salario = pos(e.salario), adicionais = pos(e.adicionais);
    const bruto = salario + adicionais;

    let ti = I.tabelaINSS(comp);
    if (op.inssAnterior) ti = I.TABELAS_INSS[I.TABELAS_INSS.indexOf(ti) + 1] || ti;
    const inss = I.calcINSS(bruto, ti);
    const ir = I.calcular({ competencia: comp, tipo: 'mensal', bruto, inss: inss.valor, dependentes: e.dependentes,
      pensao: e.pensao, previdencia: e.previdencia, modo: op.modoIR || 'auto', semReducao: !!op.semReducao });

    // Vale-transporte: até 6% do salário básico, limitado ao custo do benefício (Lei 7.418/1985 e Decreto 10.854/2021)
    const vtCusto = pos(e.vtCusto);
    const vt = vtCusto ? Math.min(vtCusto, (op.vtSobreBruto ? bruto : salario) * 0.06) : 0;

    const descontos = [];
    const D = (cod, desc, ref, valor) => { if (valor > 0.004) descontos.push({ cod, desc, ref, valor: r2(valor) }); };
    D('inss', 'INSS', ti.nome.split(' ·')[0], inss.valor);
    D('irrf', 'IRRF', ir.aliq ? I.r2(ir.aliq * 100) + '%' : 'isento', ir.irrf);
    D('pensao', 'Pensão alimentícia', '', pos(e.pensao));
    D('prev', 'Previdência privada', '', pos(e.previdencia));
    D('vt', 'Vale-transporte', vt < vtCusto ? '6% do salário' : 'custo do benefício', vt);
    D('saude', 'Plano de saúde / odontológico', '', pos(e.saude));
    D('refeicao', 'Vale-refeição / alimentação', '', pos(e.refeicao));
    D('adiant', 'Adiantamento salarial (vale)', '', pos(e.adiantamento));
    D('outros', 'Outros descontos', '', pos(e.outros));
    const totalDescontos = r2(descontos.reduce((a, d) => a + d.valor, 0));
    const liquido = r2(bruto - totalDescontos);

    return {
      competencia: comp, salario: r2(salario), adicionais: r2(adicionais), bruto: r2(bruto), inss, inssTabela: ti.nome, ir,
      vt: r2(vt), descontos, totalDescontos, liquido, fgts: r2(bruto * 0.08),
      // Líquido "de bolso" antes de adiantamento (que já foi recebido no mês)
      recebidoNoMes: r2(liquido + pos(e.adiantamento)),
      pesoImpostos: bruto > 0 ? (inss.valor + ir.irrf) / bruto : 0
    };
  }

  /** Cálculo inverso: salário bruto necessário para chegar ao líquido desejado (mantendo os demais campos). */
  function brutoParaLiquido(e, liquidoDesejado) {
    const alvo = pos(liquidoDesejado);
    if (!alvo) return null;
    const liq = (s) => calcular({ ...e, salario: s }).liquido;
    let lo = 0, hi = Math.max(1000, alvo * 3);
    while (liq(hi) < alvo && hi < 1e7) hi *= 2;
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      if (liq(mid) < alvo) lo = mid; else hi = mid;
    }
    // Menor valor em centavos cujo líquido alcança o desejado
    let s = Math.ceil(hi * 100) / 100;
    while (s - 0.01 > 0 && liq(s - 0.01) >= alvo) s = r2(s - 0.01);
    return { salario: r2(s), resultado: calcular({ ...e, salario: s }) };
  }

  function diagnosticar(e, informado, tol) {
    const t = tol == null ? 0.01 : tol;
    const bate = (op, alt) => { try { return Math.abs(calcular(alt || e, op).liquido - informado) <= t + 1e-9; } catch (_) { return false; } };
    if (bate({ semReducao: true })) return 'Bate sem a redução do IR da Lei 15.270/2025';
    const base = calcular(e);
    const outro = base.ir.usaSimplificado ? 'legal' : 'simplificado';
    if (bate({ modoIR: outro })) return `Bate com ${outro === 'legal' ? 'deduções legais' : 'desconto simplificado'} no IR (o mais vantajoso é ${outro === 'legal' ? 'o simplificado' : 'deduções legais'})`;
    if (+e.vtCusto && bate({ vtSobreBruto: true })) return 'Bate com o vale-transporte de 6% sobre o bruto (o correto é sobre o salário básico)';
    if (bate({ inssAnterior: true })) return 'Bate com a tabela de INSS do ano anterior';
    for (let d = 0; d <= 5; d++) if (d !== (+e.dependentes || 0) && bate(null, { ...e, dependentes: d })) return `Bate com ${d} dependente(s) para IR`;
    if (+e.vtCusto && bate(null, { ...e, vtCusto: 0 })) return 'Bate sem o desconto do vale-transporte';
    return '';
  }

  // ---------- Lote CSV ----------
  const chave = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const COLUNAS = {
    identificador: ['identificador', 'id', 'matricula', 'codigo', 'cpf'],
    nome: ['nome', 'funcionario', 'colaborador'],
    competencia: ['competencia', 'periodo', 'mesano'],
    salario: ['salario', 'salariobase', 'salariobruto'],
    adicionais: ['adicionais', 'horasextras', 'outrosproventos', 'variaveis'],
    dependentes: ['dependentes', 'dependentesir'],
    pensao: ['pensaoalimenticia', 'pensao'],
    previdencia: ['previdenciaprivada', 'previdenciacomplementar'],
    vtCusto: ['valetransportecusto', 'custovaletransporte', 'valetransporte', 'vt'],
    saude: ['planosaude', 'planodesaude', 'saude'],
    refeicao: ['valerefeicao', 'valealimentacao', 'refeicao'],
    adiantamento: ['adiantamento', 'adiantamentosalarial', 'vale'],
    outros: ['outrosdescontos', 'descontos'],
    informado: ['liquidoinformado', 'liquido', 'valorliquido']
  };

  function processarLote(texto, opcoes) {
    const tol = opcoes && opcoes.tolerancia != null ? opcoes.tolerancia : 0.01;
    const compPadrao = opcoes && opcoes.competencia;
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
        const comp = I.competencia(val(l, 'competencia') || compPadrao || '');
        if (!comp) throw new Error('competência inválida (use MM/AAAA)');
        const entrada = { competencia: comp, salario };
        for (const k of ['adicionais', 'dependentes', 'pensao', 'previdencia', 'vtCusto', 'saude', 'refeicao', 'adiantamento', 'outros']) entrada[k] = numOpc(k, k) || 0;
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

  const api = { calcular, brutoParaLiquido, diagnosticar, processarLote };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Liquido = api;
})(typeof window !== 'undefined' ? window : globalThis);
