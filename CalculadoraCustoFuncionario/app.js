/* Calculadora de Custo do Funcionário · interface */
(function () {
  'use strict';
  const C = window.Custo, I = window.IRRF, U = window.UI;
  const { fmt, brl, esc } = U;
  const $ = (id) => document.getElementById(id);

  const c = { regime: $('cRegime'), sal: $('cSal'), adic: $('cAdic'), rat: $('cRat'), fap: $('cFap'), terc: $('cTerc'), div: $('cDiv'),
    vt: $('cVt'), ref: $('cRef'), saude: $('cSaude'), outros: $('cOutros'), multa: $('cMulta'), informado: $('cInformado') };
  const MOEDAS = ['sal', 'adic', 'vt', 'ref', 'saude', 'outros', 'informado'];
  MOEDAS.forEach((k) => U.campoMoeda(c[k]));
  U.campoMoeda($('iOrc'));
  const AJUDA = {
    presumido: 'Paga INSS patronal, RAT × FAP, terceiros e FGTS.',
    real: 'Paga INSS patronal, RAT × FAP, terceiros e FGTS.',
    simples: 'INSS patronal, RAT e terceiros já estão no DAS; a empresa recolhe o FGTS.',
    simples4: 'Paga INSS patronal e RAT × FAP à parte; não paga terceiros.'
  };

  function entrada() {
    return { regime: c.regime.value, salario: U.lerMoeda(c.sal), adicionais: U.lerMoeda(c.adic), rat: +c.rat.value,
      fap: I.num(c.fap.value || '1'), terceiros: I.num(c.terc.value || '0'), divisor: +c.div.value || 220,
      vtCusto: U.lerMoeda(c.vt), refeicao: U.lerMoeda(c.ref), saude: U.lerMoeda(c.saude), outrosBeneficios: U.lerMoeda(c.outros),
      provisionarMulta: c.multa.checked };
  }

  function calcular() {
    const reg = C.REGIMES[c.regime.value];
    $('cRegimeAjuda').textContent = AJUDA[c.regime.value];
    $('wRat').hidden = !reg.rat; $('wFap').hidden = !reg.rat; $('wTerc').hidden = !reg.terceiros;
    const e = entrada();
    const limpar = (msg) => { $('rValor').textContent = 'R$ 0,00'; $('rSub').textContent = msg; ['rStatus', 'rBarra', 'rLegenda', 'rTrct', 'rCards', 'rPassos'].forEach((id) => ($(id).innerHTML = '')); };
    if (!e.salario) return limpar('Preencha o salário');
    let r;
    try { r = C.calcular(e); } catch (err) { return limpar('Atenção: ' + err.message); }
    $('rValor').textContent = brl(r.total);
    $('rSub').textContent = `${r.multiplicador.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} vez o salário · ${brl(r.anual)} por ano · ${r.regimeNome}`;

    const infTxt = c.informado.value.trim();
    if (infTxt && !isNaN(I.num(infTxt))) {
      const inf = I.num(infTxt), dif = I.r2(inf - r.total);
      if (Math.abs(dif) <= 0.05) $('rStatus').innerHTML = `<div class="status ok">✔ Confere: o custo do relatório (${brl(inf)}) está correto.</div>`;
      else {
        const diag = C.diagnosticar(e, inf, 0.05);
        $('rStatus').innerHTML = `<div class="status div">✖ Diferença de ${brl(Math.abs(dif))}: o relatório está ${dif > 0 ? 'maior' : 'menor'} (${brl(inf)}).${diag ? `<small>Causa provável: ${esc(diag)}.</small>` : '<small>Compare grupo a grupo com o detalhamento abaixo.</small>'}</div>`;
      }
    } else $('rStatus').innerHTML = '';

    const partes = [['b-liq', 'Remuneração', r.remuneracao], ['b-inss', 'Encargos', r.encargos], ['b-irrf', 'Provisões', r.provisoes], ['b-outros', 'Benefícios', r.beneficios]];
    $('rBarra').innerHTML = partes.map(([cl, , v]) => `<span class="${cl}" style="width:${(v / r.total * 100).toFixed(2)}%"></span>`).join('');
    $('rLegenda').innerHTML = partes.filter((p) => p[2] > 0).map(([cl, n, v]) => `<span><i class="${cl}"></i>${n} ${U.pct(v / r.total)}</span>`).join('');

    let h = '';
    for (const g of r.grupos) {
      if (!g.itens.length) continue;
      h += `<tr><th colspan="3">${esc(g.nome)}</th></tr>` + g.itens.map((x) => `<tr><td>${esc(x.desc)}</td><td class="ref">${esc(x.ref)}</td><td class="v">${fmt(x.valor)}</td></tr>`).join('');
      if (g.itens.length > 1) h += `<tr class="total"><td colspan="2">Subtotal</td><td class="v">${fmt(g.total)}</td></tr>`;
    }
    h += `<tr class="total"><td colspan="2">Custo mensal total</td><td class="v">${fmt(r.total)}</td></tr>`;
    $('rTrct').innerHTML = h;

    $('rCards').innerHTML = `
      <div>Custo anual<b>${brl(r.anual)}</b>12 meses, já com 13º e férias</div>
      <div>Custo por hora<b>${brl(r.custoHora)}</b>${r.divisor} horas por mês</div>
      <div>Acima do salário<b>${U.pct(r.percentualSobreSalario)}</b>encargos, provisões e benefícios</div>
      <div>Encargos sobre a remuneração<b>${U.pct(r.aliqEncargos)}</b>${r.regimeNome}</div>`;

    const a = r.aliq, p = [];
    p.push(`Encargos: ${fmt(r.remuneracao)} × (${[a.cpp && 'INSS 20%', a.rat && `RAT ${U.pct(a.rat)}`, a.terceiros && `terceiros ${U.pct(a.terceiros)}`, 'FGTS 8%'].filter(Boolean).join(' + ')}) = <b>${brl(r.encargos)}</b>.`);
    p.push(`13º: ${fmt(r.remuneracao)} ÷ 12; férias + 1/3: ${fmt(r.remuneracao)} ÷ 12 × 4/3; encargos de ${U.pct(r.aliqEncargos)} sobre os dois.`);
    if (e.provisionarMulta) p.push('Multa do FGTS: 40% do FGTS do mês, incluindo o FGTS sobre 13º e férias.');
    if (e.vtCusto) p.push(`Vale-transporte: custo ${fmt(e.vtCusto)} − desconto do empregado ${fmt(r.vtDesconto)} (6% do salário, limitado ao custo).`);
    p.push(`Total: ${fmt(r.remuneracao)} + ${fmt(r.encargos)} + ${fmt(r.provisoes)} + ${fmt(r.beneficios)} = <b>${brl(r.total)}</b>.`);
    $('rPassos').innerHTML = p.map((x) => `<li>${x}</li>`).join('');
  }
  $('form').addEventListener('input', calcular);
  $('form').addEventListener('change', calcular);

  function inverso() {
    const orc = U.lerMoeda($('iOrc'));
    if (!orc) { $('iSaida').innerHTML = '<small style="color:var(--muted)">Informe o orçamento mensal.</small>'; return; }
    let r;
    try { r = C.salarioParaOrcamento(entrada(), orc); } catch (err) { $('iSaida').textContent = 'Atenção: ' + err.message; return; }
    if (!r) { $('iSaida').innerHTML = 'O orçamento não cobre nem os benefícios informados.'; return; }
    $('iSaida').innerHTML = `Com <b>${brl(orc)}</b> por mês dá para pagar um salário de até <b>${brl(r.salario)}</b> (custo ${brl(r.resultado.total)}). <button type="button" class="link" id="btnUsar">Usar este salário</button>`;
    $('btnUsar').addEventListener('click', () => { c.sal.value = fmt(r.salario); calcular(); });
  }
  $('btnInverso').addEventListener('click', inverso);
  $('iOrc').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); inverso(); } });

  const CHAVES = { regime: 'r', sal: 's', adic: 'a', rat: 'rat', fap: 'fap', terc: 't', div: 'h', vt: 'vt', ref: 'vr', saude: 'ps', outros: 'ob', multa: 'm', informado: 'ci' };
  const PADRAO = { regime: 'presumido', rat: '2', fap: '1,0000', terc: '5,8', div: '220' };
  function preencher(v) {
    for (const [campo, k] of Object.entries(CHAVES)) {
      const el = c[campo], val = v[k] == null ? '' : String(v[k]);
      if (campo === 'multa') el.checked = val !== '0';
      else if (MOEDAS.includes(campo)) el.value = val === '' || +val === 0 ? '' : fmt(+val);
      else if (campo === 'fap' && val) el.value = (+val).toLocaleString('pt-BR', { minimumFractionDigits: 4 });
      else if (campo === 'terc' && val) el.value = String(+val).replace('.', ',');
      else el.value = val === '' ? (PADRAO[campo] || '') : val;
    }
    calcular();
  }
  $('btnLimpar').addEventListener('click', () => { preencher({}); $('iOrc').value = ''; history.replaceState(null, '', location.pathname); });
  $('btnImprimir').addEventListener('click', () => { $('rMemoria').open = true; window.print(); });
  $('btnExemploCalc').addEventListener('click', () => { preencher({ r: 'presumido', s: 3000 }); $('calculadora').scrollIntoView(); });
  $('btnLink').addEventListener('click', async () => {
    const q = new URLSearchParams();
    for (const [campo, k] of Object.entries(CHAVES)) {
      const el = c[campo];
      if (campo === 'multa') { if (!el.checked) q.set(k, '0'); continue; }
      if (!el.value.trim() || el.value === (PADRAO[campo] || '')) continue;
      q.set(k, MOEDAS.includes(campo) ? U.lerMoeda(el) : campo === 'fap' || campo === 'terc' ? I.num(el.value) : el.value);
    }
    history.replaceState(null, '', '#' + q.toString());
    try { await navigator.clipboard.writeText(location.href); $('btnLink').textContent = 'Link copiado ✔'; }
    catch (_) { $('btnLink').textContent = 'Link na barra de endereço'; }
    setTimeout(() => ($('btnLink').textContent = 'Copiar link do cálculo'), 2500);
  });

  // ---------- Lote ----------
  let lote = null, loteNome = '', ultimoTexto = null;
  const ROT = { ok: 'Confere', divergente: 'Divergente', erro: 'Erro na linha', calculado: 'Só cálculo' };
  const REG_CURTO = { real: 'Real', presumido: 'Presumido', simples: 'Simples', simples4: 'Simples IV' };
  function processar(texto, nome) {
    ultimoTexto = texto; loteNome = nome;
    $('loteResultado').hidden = false;
    try { lote = C.processarLote(texto, { tolerancia: Math.max(0, +$('lTol').value || 0), regime: $('lRegime').value }); }
    catch (err) {
      lote = null; $('loteArquivo').textContent = nome;
      $('loteResumo').innerHTML = `<div class="err" style="grid-column:1/-1"><b>Não foi possível ler o arquivo</b><span>${esc(err.message)}</span></div>`;
      $('loteGrade').innerHTML = ''; return;
    }
    desenhar();
  }
  function desenhar() {
    if (!lote) return;
    const Ls = lote.linhas, n = (s) => Ls.filter((l) => l.status === s).length;
    const soma = (f) => Ls.reduce((a, l) => a + (l.resultado ? f(l.resultado) : 0), 0);
    const totSal = soma((r) => r.salario), totCusto = soma((r) => r.total);
    $('loteArquivo').textContent = `Arquivo: ${loteNome} · ${Ls.length} linha(s)`;
    $('loteResumo').innerHTML = `<div><b>${Ls.length}</b><span>Funcionários</span></div>
      <div><b>${brl(totSal)}</b><span>Salários (total)</span></div><div><b>${brl(totCusto)}</b><span>Custo mensal da equipe</span></div>
      <div><b>${brl(totCusto * 12)}</b><span>Custo anual da equipe</span></div>
      <div class="ok"><b>${n('ok')}</b><span>Conferem</span></div><div class="div"><b>${n('divergente')}</b><span>Divergentes</span></div>${n('erro') ? `<div class="err"><b>${n('erro')}</b><span>Com erro de leitura</span></div>` : ''}`;
    const busca = $('loteBusca').value.trim().toLowerCase(), soDiv = $('loteSoDiv').checked;
    const vis = Ls.filter((l) => (!soDiv || l.status === 'divergente' || l.status === 'erro') && (!busca || (l.identificador + ' ' + l.nome).toLowerCase().includes(busca)));
    let h = '<thead><tr><th>Linha</th><th>Identificador</th><th>Nome</th><th>Regime</th><th class="n">Salário</th><th class="n">Encargos</th><th class="n">Provisões</th><th class="n">Benefícios</th><th class="n">Custo calculado</th><th class="n">Custo informado</th><th class="n">Diferença</th><th>Status</th><th>Causa provável</th><th></th></tr></thead><tbody>';
    for (const l of vis) {
      const r = l.resultado;
      h += `<tr><td>${l.linha}</td><td>${esc(l.identificador)}</td><td>${esc(l.nome)}</td>`;
      if (!r) h += `<td colspan="8">—</td><td><span class="tag erro">${ROT.erro}</span></td><td class="diag">${esc(l.erro)}</td><td></td></tr>`;
      else h += `<td>${REG_CURTO[r.regime]}</td><td class="n">${fmt(r.remuneracao)}</td><td class="n">${fmt(r.encargos)}</td><td class="n">${fmt(r.provisoes)}</td><td class="n">${fmt(r.beneficios)}</td><td class="n"><b>${fmt(r.total)}</b></td><td class="n">${l.informado == null ? '' : fmt(l.informado)}</td><td class="n">${l.diferenca == null ? '' : fmt(l.diferenca)}</td><td><span class="tag ${l.status}">${ROT[l.status]}</span></td><td class="diag">${esc(l.diagnostico || '')}</td><td><button type="button" class="link" data-ver="${l.linha}">Detalhar</button></td></tr>`;
    }
    $('loteGrade').innerHTML = vis.length ? h + '</tbody>' : '<tbody><tr><td style="padding:16px">Nenhuma linha neste filtro.</td></tr></tbody>';
  }
  $('loteGrade').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ver]');
    if (!b || !lote) return;
    const l = lote.linhas.find((x) => x.linha === +b.dataset.ver);
    if (!l || !l.resultado) return;
    const e = l.entrada;
    preencher({ r: e.regime, s: e.salario, a: e.adicionais, rat: e.rat, fap: e.fap, t: e.terceiros, vt: e.vtCusto, vr: e.refeicao, ps: e.saude, ob: e.outrosBeneficios, ci: l.informado == null ? '' : l.informado });
    $('rMemoria').open = true;
    $('calculadora').scrollIntoView();
  });
  U.dropzone($('dropzone'), $('inputCsv'), processar);
  ['lTol', 'lRegime'].forEach((id) => $(id).addEventListener('change', () => { if (ultimoTexto) processar(ultimoTexto, loteNome); }));
  $('loteBusca').addEventListener('input', desenhar);
  $('loteSoDiv').addEventListener('change', desenhar);

  const CAB = 'identificador;nome;salario;adicionais;regime;rat;fap;terceiros;vale_transporte_custo;vale_refeicao;plano_saude;outros_beneficios;custo_informado';
  $('btnExemploLote').addEventListener('click', () => {
    const base = [
      ['000701', 'Ana (confere)', '3.000,00', '', 'presumido', '2', '1', '5,8', '', '', '', ''],
      ['000702', 'Bruno (sem provisões)', '4.500,00', '', 'real', '3', '1,2', '5,8', '300,00', '700,00', '', ''],
      ['000703', 'Carla (sem a multa do FGTS)', '2.800,00', '', 'presumido', '2', '1', '5,8', '220,00', '', '', ''],
      ['000704', 'Diego (FAP não aplicado)', '6.000,00', '1.800,00', 'real', '3', '1,5', '5,8', '', '', '450,00', ''],
      ['000705', 'Elisa (Simples)', '2.400,00', '', 'simples', '', '', '', '200,00', '500,00', '', ''],
      ['000706', 'Fábio (regime inválido)', '2.000,00', '', 'MEI-X', '', '', '', '', '', '', '']
    ];
    const ops = [null, { semProvisoes: true }, { semMulta: true }, { fap: 1 }, null, null];
    const linhas = base.map((cols, i) => {
      const t = cols.join(';');
      try {
        const r = C.processarLote(CAB + '\n' + t + ';').linhas[0];
        return t + ';' + (i === 4 ? '' : fmt(C.calcular(r.entrada, ops[i] || undefined).total));
      } catch (_) { return t + ';'; }
    });
    processar(CAB + '\n' + linhas.join('\n'), 'exemplo-ficticio.csv');
    $('loteResultado').scrollIntoView({ block: 'start' });
  });

  $('btnExportar').addEventListener('click', () => {
    if (!lote) return;
    const { csvNum: n, csvTxt: q } = U;
    const out = [['linha', 'identificador', 'nome', 'regime', 'remuneracao', 'encargos', 'provisoes', 'beneficios', 'custo_mensal', 'custo_anual', 'multiplicador', 'custo_informado', 'diferenca', 'status', 'causa_provavel']];
    for (const l of lote.linhas) {
      const r = l.resultado;
      out.push(r ? [l.linha, q(l.identificador), q(l.nome), q(r.regimeNome), n(r.remuneracao), n(r.encargos), n(r.provisoes), n(r.beneficios), n(r.total), n(r.anual), n(I.r2(r.multiplicador * 10000) / 10000), n(l.informado), n(l.diferenca), ROT[l.status], q(l.diagnostico || '')]
        : [l.linha, q(l.identificador), q(l.nome), '', '', '', '', '', '', '', '', '', '', ROT.erro, q(l.erro)]);
    }
    U.baixarCSV('custo-funcionarios-' + new Date().toISOString().slice(0, 10) + '.csv', out);
  });

  // ---------- Início ----------
  const lerHash = () => { const q = new URLSearchParams(location.hash.slice(1)); if (q.has('s')) { preencher(Object.fromEntries(q.entries())); return true; } return false; };
  if (!lerHash()) calcular();
  window.addEventListener('hashchange', lerHash);
})();
