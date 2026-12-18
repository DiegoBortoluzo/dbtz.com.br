/* Ferramentas dBtz · motor de cálculo do custo do funcionário para a empresa (CLT)
 * Puro (sem DOM). Depende de irrf.js (window.IRRF ou require) para números e CSV.
 */
(function (root) {
  'use strict';
  const I = root.IRRF || (typeof require !== 'undefined' ? require('./irrf.js') : null);
  const r2 = I.r2;
  const pos = (v) => Math.max(0, +v || 0);

  const REGIMES = {
    real: { nome: 'Lucro Real', cpp: true, rat: true, terceiros: true },
    presumido: { nome: 'Lucro Presumido', cpp: true, rat: true, terceiros: true },
    simples: { nome: 'Simples Nacional (Anexos I, II, III e V)', cpp: false, rat: false, terceiros: false },
    simples4: { nome: 'Simples Nacional (Anexo IV)', cpp: true, rat: true, terceiros: false }
  };

  /**
   * e = { salario, adicionais, regime, rat (1|2|3), fap (0,5–2), terceiros (%), divisor,
   *       vtCusto, refeicao, saude, outrosBeneficios, provisionarMulta (bool, padrão true) }
   * opcoes (diagnóstico) = { semProvisoes, semEncargosProvisoes, semMulta, regime, fap, terceiros }
   */
  function calcular(e, opcoes) {
    const op = opcoes || {};
    const salario = pos(e.salario);
    if (!salario) throw new Error('informe o salário');
    const regimeId = op.regime || e.regime || 'presumido';
    const reg = REGIMES[regimeId];
    if (!reg) throw new Error('regime tributário inválido');
    const rem = salario + pos(e.adicionais);

    const ratBase = [1, 2, 3].includes(+e.rat) ? +e.rat : 2;
    const fap = op.fap != null ? op.fap : (e.fap === '' || e.fap == null ? 1 : +e.fap);
    if (isNaN(fap) || fap < 0.5 || fap > 2) throw new Error('FAP deve ficar entre 0,5000 e 2,0000');
    const terc = op.terceiros != null ? op.terceiros : (e.terceiros === '' || e.terceiros == null ? 5.8 : pos(e.terceiros));
    const divisor = pos(e.divisor) || 220;

    const aliq = {
      cpp: reg.cpp ? 0.20 : 0,
      rat: reg.rat ? ratBase * fap / 100 : 0,
      terceiros: reg.terceiros ? terc / 100 : 0,
      fgts: 0.08
    };
    const aliqEncargos = aliq.cpp + aliq.rat + aliq.terceiros + aliq.fgts;

    const grupos = [];
    const G = (id, nome, itens) => { const lst = itens.filter((x) => x.valor > 0.004).map((x) => ({ ...x, valor: r2(x.valor) })); grupos.push({ id, nome, itens: lst, total: r2(lst.reduce((a, x) => a + x.valor, 0)) }); };

    G('rem', 'Remuneração', [{ desc: 'Salário', ref: '', valor: salario }, { desc: 'Adicionais fixos', ref: '', valor: pos(e.adicionais) }]);
    G('enc', 'Encargos mensais', [
      { desc: 'INSS patronal (CPP)', ref: '20%', valor: rem * aliq.cpp },
      { desc: 'RAT ajustado pelo FAP', ref: `${ratBase}% × ${fap.toLocaleString('pt-BR', { minimumFractionDigits: 4 })}`, valor: rem * aliq.rat },
      { desc: 'Terceiros (Sistema S, INCRA, salário-educação)', ref: `${String(r2(terc)).replace('.', ',')}%`, valor: rem * aliq.terceiros },
      { desc: 'FGTS', ref: '8%', valor: rem * aliq.fgts }
    ]);

    const prov13 = op.semProvisoes ? 0 : rem / 12;
    const provFer = op.semProvisoes ? 0 : rem / 12 * 4 / 3;
    const encProv = op.semProvisoes || op.semEncargosProvisoes ? 0 : (prov13 + provFer) * aliqEncargos;
    const fgtsTotal = rem * aliq.fgts + (op.semProvisoes || op.semEncargosProvisoes ? 0 : (prov13 + provFer) * aliq.fgts);
    const provisionarMulta = e.provisionarMulta !== false && !op.semMulta && !op.semProvisoes;
    const multa = provisionarMulta ? fgtsTotal * 0.40 : 0;
    G('prov', 'Provisões mensais', [
      { desc: '13º salário', ref: '1/12', valor: prov13 },
      { desc: 'Férias + 1/3', ref: '1/12 + 1/3', valor: provFer },
      { desc: 'Encargos sobre 13º e férias', ref: (aliqEncargos * 100).toFixed(2).replace('.', ',') + '%', valor: encProv },
      { desc: 'Multa de 40% do FGTS (provisão)', ref: '40% do FGTS', valor: multa }
    ]);

    const vtCusto = pos(e.vtCusto);
    const vtDesconto = Math.min(vtCusto, salario * 0.06);
    G('ben', 'Benefícios (parte da empresa)', [
      { desc: 'Vale-transporte', ref: vtCusto ? `custo ${r2(vtCusto).toFixed(2).replace('.', ',')} − 6%` : '', valor: vtCusto - vtDesconto },
      { desc: 'Vale-refeição / alimentação', ref: '', valor: pos(e.refeicao) },
      { desc: 'Plano de saúde / odonto', ref: '', valor: pos(e.saude) },
      { desc: 'Outros benefícios', ref: '', valor: pos(e.outrosBeneficios) }
    ]);

    const tot = (id) => grupos.find((g) => g.id === id).total;
    const total = r2(grupos.reduce((a, g) => a + g.total, 0));
    return {
      regime: regimeId, regimeNome: reg.nome, salario: r2(salario), remuneracao: r2(rem), aliq, aliqEncargos, fap, ratBase, terceiros: terc,
      grupos, encargos: tot('enc'), provisoes: tot('prov'), beneficios: tot('ben'),
      total, anual: r2(total * 12), multiplicador: total / salario, percentualSobreSalario: total / salario - 1,
      custoHora: r2(total / divisor), divisor, vtDesconto: r2(vtDesconto)
    };
  }

  /** Maior salário cujo custo total cabe no orçamento. */
  function salarioParaOrcamento(e, orcamento) {
    const alvo = pos(orcamento);
    if (!alvo) return null;
    const custo = (s) => calcular({ ...e, salario: s }).total;
    if (custo(0.01) > alvo) return null;
    let lo = 0.01, hi = alvo;
    while (custo(hi) <= alvo) hi *= 2;
    for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (custo(m) <= alvo) lo = m; else hi = m; }
    let s = Math.floor(lo * 100) / 100;
    while (custo(s + 0.01) <= alvo) s = r2(s + 0.01);
    while (s > 0.01 && custo(s) > alvo) s = r2(s - 0.01);
    return { salario: r2(s), resultado: calcular({ ...e, salario: s }) };
  }

  function diagnosticar(e, informado, tol) {
    const t = tol == null ? 0.01 : tol;
    const bate = (op) => { try { return Math.abs(calcular(e, op).total - informado) <= t + 1e-9; } catch (_) { return false; } };
    if (bate({ semProvisoes: true })) return 'Bate sem as provisões de 13º, férias e multa do FGTS';
    if (bate({ semMulta: true })) return 'Bate sem a provisão da multa de 40% do FGTS';
    if (bate({ semEncargosProvisoes: true })) return 'Bate sem os encargos sobre as provisões de 13º e férias';
    const reg = e.regime || 'presumido';
    for (const r of Object.keys(REGIMES)) if (r !== reg && r !== (reg === 'real' ? 'presumido' : reg === 'presumido' ? 'real' : '') && bate({ regime: r })) return `Bate com o regime ${REGIMES[r].nome}`;
    if (+e.fap !== 1 && bate({ fap: 1 })) return 'Bate com FAP 1,0000 (sem o ajuste do FAP no RAT)';
    for (const tc of [0, 5.8, 4.5, 3.3, 2.5]) if (tc !== +e.terceiros && bate({ terceiros: tc })) return `Bate com terceiros de ${String(tc).replace('.', ',')}%`;
    return '';
  }

  // ---------- Lote CSV ----------
  const chave = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const COLUNAS = {
    identificador: ['identificador', 'id', 'matricula', 'codigo', 'cpf'],
    nome: ['nome', 'funcionario', 'colaborador'],
    salario: ['salario', 'salariobase'],
    adicionais: ['adicionais', 'adicionaisfixos'],
    regime: ['regime', 'regimetributario'],
    rat: ['rat', 'sat', 'ratsat'],
    fap: ['fap'],
    terceiros: ['terceiros', 'outrasentidades'],
    vtCusto: ['valetransportecusto', 'vtcusto', 'valetransporte'],
    refeicao: ['valerefeicao', 'valealimentacao', 'vr'],
    saude: ['planosaude', 'planodesaude', 'saude'],
    outrosBeneficios: ['outrosbeneficios'],
    informado: ['custoinformado', 'custototalinformado', 'informado']
  };
  function regimeCSV(v) {
    const k = chave(v);
    if (!k) return '';
    if (k.includes('anexoiv') || k === 'simples4' || k === 'simplesiv' || k.endsWith('iv')) return 'simples4';
    if (k.startsWith('simples') || k === 'sn' || k === 'mei') return 'simples';
    if (k.includes('presumido') || k === 'lp') return 'presumido';
    if (k.includes('real') || k === 'lr') return 'real';
    return null;
  }

  function processarLote(texto, opcoes) {
    const tol = opcoes && opcoes.tolerancia != null ? opcoes.tolerancia : 0.01;
    const regPadrao = (opcoes && opcoes.regime) || 'presumido';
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
        const reg = regimeCSV(val(l, 'regime'));
        if (reg === null) throw new Error('regime inválido (use real, presumido, simples ou simples_anexo_iv)');
        const rat = numOpc('rat', 'RAT');
        if (rat !== null && ![1, 2, 3].includes(rat)) throw new Error('RAT deve ser 1, 2 ou 3');
        const fap = numOpc('fap', 'FAP'), terc = numOpc('terceiros', 'terceiros');
        const entrada = {
          salario, adicionais: numOpc('adicionais', 'adicionais') || 0, regime: reg || regPadrao, rat: rat || 2,
          fap: fap === null ? 1 : fap, terceiros: terc === null ? 5.8 : terc,
          vtCusto: numOpc('vtCusto', 'vale-transporte') || 0, refeicao: numOpc('refeicao', 'vale-refeição') || 0,
          saude: numOpc('saude', 'plano de saúde') || 0, outrosBeneficios: numOpc('outrosBeneficios', 'outros benefícios') || 0
        };
        const r = calcular(entrada);
        const informado = numOpc('informado', 'custo informado');
        Object.assign(item, { entrada, resultado: r, informado });
        if (informado === null) item.status = 'calculado';
        else {
          item.diferenca = r2(informado - r.total);
          item.status = Math.abs(item.diferenca) <= tol + 1e-9 ? 'ok' : 'divergente';
          if (item.status === 'divergente') item.diagnostico = diagnosticar(entrada, informado, tol);
        }
      } catch (err) { item.status = 'erro'; item.erro = err.message; }
      out.push(item);
    }
    return { linhas: out };
  }

  const api = { REGIMES, calcular, salarioParaOrcamento, diagnosticar, processarLote };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Custo = api;
})(typeof window !== 'undefined' ? window : globalThis);
