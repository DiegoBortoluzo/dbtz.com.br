/* Calculadora de Salário Líquido · interface */
(function () {
  'use strict';
  const L = window.Liquido, I = window.IRRF, U = window.UI;
  const { fmt, brl, esc } = U;
  const $ = (id) => document.getElementById(id);
  const hoje = new Date();
  const compAtual = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0');

  const c = { comp: $('cComp'), dep: $('cDep'), sal: $('cSal'), adic: $('cAdic'), vt: $('cVt'), saude: $('cSaude'), ref: $('cRef'),
    pensao: $('cPensao'), prev: $('cPrev'), adiant: $('cAdiant'), outros: $('cOutros'), informado: $('cInformado') };
  const MOEDAS = ['sal', 'adic', 'vt', 'saude', 'ref', 'pensao', 'prev', 'adiant', 'outros', 'informado'];
  MOEDAS.forEach((k) => U.campoMoeda(c[k]));
  U.campoMoeda($('iLiq'));

  function entrada() {
    return { competencia: c.comp.value || compAtual, dependentes: +c.dep.value || 0, salario: U.lerMoeda(c.sal), adicionais: U.lerMoeda(c.adic),
      vtCusto: U.lerMoeda(c.vt), saude: U.lerMoeda(c.saude), refeicao: U.lerMoeda(c.ref), pensao: U.lerMoeda(c.pensao),
      previdencia: U.lerMoeda(c.prev), adiantamento: U.lerMoeda(c.adiant), outros: U.lerMoeda(c.outros) };
  }

  function calcular() {
    const e = entrada();
    let r;
    try { r = L.calcular(e); } catch (err) { $('rValor').textContent = '—'; $('rSub').textContent = 'Atenção: ' + err.message; return; }
    $('rValor').textContent = brl(r.liquido);
    $('rSub').textContent = r.bruto > 0
      ? `Bruto de ${brl(r.bruto)} · INSS + IRRF = ${U.pct(r.pesoImpostos)} do bruto`
      : 'Preencha o salário bruto';

    const infTxt = c.informado.value.trim();
    if (infTxt && !isNaN(I.num(infTxt))) {
      const inf = I.num(infTxt), dif = I.r2(inf - r.liquido);
      if (Math.abs(dif) <= 0.05) $('rStatus').innerHTML = `<div class="status ok">✔ Confere: o líquido do holerite (${brl(inf)}) está correto.</div>`;
      else {
        const diag = L.diagnosticar(e, inf, 0.05);
        $('rStatus').innerHTML = `<div class="status div">✖ Diferença de ${brl(Math.abs(dif))}: o holerite está ${dif > 0 ? 'maior' : 'menor'} (${brl(inf)}).${diag ? `<small>Causa provável: ${esc(diag)}.</small>` : '<small>Compare desconto a desconto com o detalhamento abaixo.</small>'}</div>`;
      }
    } else $('rStatus').innerHTML = '';

    // Barra de composição do bruto
    if (r.bruto > 0) {
      const outros = r.totalDescontos - r.inss.valor - r.ir.irrf;
      const partes = [['b-liq', 'Líquido', Math.max(0, r.liquido)], ['b-inss', 'INSS', r.inss.valor], ['b-irrf', 'IRRF', r.ir.irrf], ['b-outros', 'Outros descontos', Math.max(0, outros)]];
      const tot = partes.reduce((a, p) => a + p[2], 0) || 1;
      $('rBarra').innerHTML = partes.map(([cl, , v]) => `<span class="${cl}" style="width:${(v / tot * 100).toFixed(2)}%"></span>`).join('');
      $('rLegenda').innerHTML = partes.filter((p) => p[2] > 0).map(([cl, n, v]) => `<span><i class="${cl}"></i>${n} ${U.pct(v / tot)}</span>`).join('');
    } else { $('rBarra').innerHTML = ''; $('rLegenda').innerHTML = ''; }

    let h = '<tr><th colspan="3">Proventos</th></tr>';
    h += `<tr><td>Salário</td><td class="ref"></td><td class="v">${fmt(r.salario)}</td></tr>`;
    if (r.adicionais) h += `<tr><td>Horas extras e adicionais</td><td class="ref"></td><td class="v">${fmt(r.adicionais)}</td></tr>`;
    h += `<tr class="total"><td colspan="2">Salário bruto</td><td class="v">${fmt(r.bruto)}</td></tr>`;
    if (r.descontos.length) {
      h += '<tr><th colspan="3">Descontos</th></tr>';
      h += r.descontos.map((d) => `<tr class="desc"><td>${esc(d.desc)}</td><td class="ref">${esc(d.ref)}</td><td class="v">${fmt(d.valor)}</td></tr>`).join('');
      h += `<tr class="total"><td colspan="2">Total de descontos</td><td class="v">${fmt(r.totalDescontos)}</td></tr>`;
    }
    h += `<tr class="total"><td colspan="2">Salário líquido</td><td class="v">${fmt(r.liquido)}</td></tr>`;
    $('rTrct').innerHTML = h;

    $('rCards').innerHTML = `
      <div>FGTS (pago pela empresa)<b>${brl(r.fgts)}</b>8% do bruto, não sai do salário</div>
      <div>Alíquota efetiva do IR<b>${U.pct(r.ir.aliqEfetiva)}</b>faixa de ${r.ir.aliq ? U.pct(r.ir.aliq) : 'isenção'}</div>
      <div>Dedução usada no IR<b>${r.ir.usaSimplificado ? 'Simplificado' : 'Deduções legais'}</b>${brl(r.ir.deducao)}</div>
      ${r.ir.reducao ? `<div>Redução Lei 15.270<b>${brl(r.ir.reducao)}</b>a menos de IR no mês</div>` : ''}`;

    const ir = r.ir, p = [];
    p.push(`INSS (${esc(r.inssTabela)}): ` + r.inss.detalhe.map((d) => `<code>${fmt(d.parte)} × ${U.pct(d.aliq)}</code>`).join(' + ') + ` = <b>${brl(r.inss.valor)}</b>${r.inss.limitado ? ' (limitado ao teto)' : ''}.`);
    p.push(`IRRF: ${fmt(ir.bruto)} − ${ir.usaSimplificado ? 'desconto simplificado ' + fmt(ir.simplificado) : 'deduções legais ' + fmt(ir.legais)} = base ${fmt(ir.base)}; ${ir.aliq ? `${fmt(ir.base)} × ${U.pct(ir.aliq)} − ${fmt(ir.parcela)} = ${fmt(ir.imposto)}` : 'faixa isenta'}${ir.reducao ? '; redução Lei 15.270 ' + fmt(ir.reducao) : ''} → <b>${brl(ir.irrf)}</b>.`);
    if (e.vtCusto) p.push(`Vale-transporte: menor entre 6% do salário (${fmt(r.salario * 0.06)}) e o custo (${fmt(e.vtCusto)}) = <b>${brl(r.vt)}</b>.`);
    p.push(`Líquido: <code>${fmt(r.bruto)} − ${fmt(r.totalDescontos)} = ${fmt(r.liquido)}</code>.`);
    $('rPassos').innerHTML = p.map((x) => `<li>${x}</li>`).join('');
  }

  $('form').addEventListener('input', calcular);
  $('form').addEventListener('change', calcular);

  // Cálculo inverso
  function inverso() {
    const alvo = U.lerMoeda($('iLiq'));
    if (!alvo) { $('iSaida').innerHTML = '<small style="color:var(--muted)">Informe o líquido desejado.</small>'; return; }
    const r = L.brutoParaLiquido(entrada(), alvo);
    if (!r) return;
    $('iSaida').innerHTML = `Para receber <b>${brl(alvo)}</b> líquidos é preciso um salário de <b>${brl(r.salario)}</b> (bruto total ${brl(r.resultado.bruto)}; INSS ${brl(r.resultado.inss.valor)}, IRRF ${brl(r.resultado.ir.irrf)}). <button type="button" class="link" id="btnUsar">Usar este salário</button>`;
    $('btnUsar').addEventListener('click', () => { c.sal.value = fmt(r.salario); calcular(); });
  }
  $('btnInverso').addEventListener('click', inverso);
  $('iLiq').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); inverso(); } });

  const CHAVES = { comp: 'c', dep: 'dp', sal: 's', adic: 'a', vt: 'vt', saude: 'ps', ref: 'vr', pensao: 'p', prev: 'pp', adiant: 'ad', outros: 'o', informado: 'li' };
  function preencher(v) {
    for (const [campo, k] of Object.entries(CHAVES)) {
      const el = c[campo], val = v[k] == null ? '' : v[k];
      if (MOEDAS.includes(campo)) el.value = val === '' || +val === 0 ? '' : fmt(+val);
      else el.value = val === '' ? (campo === 'comp' ? compAtual : 0) : val;
    }
    calcular();
  }
  $('btnLimpar').addEventListener('click', () => { preencher({}); $('iLiq').value = ''; history.replaceState(null, '', location.pathname); });
  $('btnImprimir').addEventListener('click', () => { $('rMemoria').open = true; window.print(); });
  $('btnExemploCalc').addEventListener('click', () => { preencher({ c: '2026-12', s: 6500, dp: 1, vt: 300, ps: 150 }); $('calculadora').scrollIntoView(); });
  $('btnLink').addEventListener('click', async () => {
    const q = new URLSearchParams();
    for (const [campo, k] of Object.entries(CHAVES)) { const el = c[campo]; if (el.value.trim() && el.value !== '0') q.set(k, MOEDAS.includes(campo) ? U.lerMoeda(el) : el.value); }
    history.replaceState(null, '', '#' + q.toString());
    try { await navigator.clipboard.writeText(location.href); $('btnLink').textContent = 'Link copiado ✔'; }
    catch (_) { $('btnLink').textContent = 'Link na barra de endereço'; }
    setTimeout(() => ($('btnLink').textContent = 'Copiar link do cálculo'), 2500);
  });

  // ---------- Lote ----------
  let lote = null, loteNome = '', ultimoTexto = null;
  const ROT = { ok: 'Confere', divergente: 'Divergente', erro: 'Erro na linha', calculado: 'Só cálculo' };
  function processar(texto, nome) {
    ultimoTexto = texto; loteNome = nome;
    $('loteResultado').hidden = false;
    try { lote = L.processarLote(texto, { tolerancia: Math.max(0, +$('lTol').value || 0), competencia: $('lComp').value }); }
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
    const somaDif = Ls.reduce((a, l) => a + (l.status === 'divergente' ? Math.abs(l.diferenca) : 0), 0);
    const soma = (f) => Ls.reduce((a, l) => a + (l.resultado ? f(l.resultado) : 0), 0);
    $('loteArquivo').textContent = `Arquivo: ${loteNome} · ${Ls.length} linha(s)`;
    $('loteResumo').innerHTML = `<div><b>${Ls.length}</b><span>Funcionários</span></div><div class="ok"><b>${n('ok')}</b><span>Conferem</span></div>
      <div class="div"><b>${n('divergente')}</b><span>Divergentes · ${brl(somaDif)}</span></div><div class="err"><b>${n('erro')}</b><span>Com erro de leitura</span></div>
      <div><b>${brl(soma((r) => r.bruto))}</b><span>Bruto (total)</span></div><div><b>${brl(soma((r) => r.liquido))}</b><span>Líquido calculado (total)</span></div>`;
    const busca = $('loteBusca').value.trim().toLowerCase(), soDiv = $('loteSoDiv').checked;
    const vis = Ls.filter((l) => (!soDiv || l.status === 'divergente' || l.status === 'erro') && (!busca || (l.identificador + ' ' + l.nome).toLowerCase().includes(busca)));
    let h = '<thead><tr><th>Linha</th><th>Identificador</th><th>Nome</th><th>Comp.</th><th class="n">Bruto</th><th class="n">INSS</th><th class="n">IRRF</th><th class="n">Outros descontos</th><th class="n">Líquido calculado</th><th class="n">Líquido informado</th><th class="n">Diferença</th><th>Status</th><th>Causa provável</th><th></th></tr></thead><tbody>';
    for (const l of vis) {
      const r = l.resultado;
      h += `<tr><td>${l.linha}</td><td>${esc(l.identificador)}</td><td>${esc(l.nome)}</td>`;
      if (!r) h += `<td colspan="8">—</td><td><span class="tag erro">${ROT.erro}</span></td><td class="diag">${esc(l.erro)}</td><td></td></tr>`;
      else h += `<td>${r.competencia.slice(5)}/${r.competencia.slice(0, 4)}</td><td class="n">${fmt(r.bruto)}</td><td class="n">${fmt(r.inss.valor)}</td><td class="n">${fmt(r.ir.irrf)}</td><td class="n">${fmt(r.totalDescontos - r.inss.valor - r.ir.irrf)}</td><td class="n"><b>${fmt(r.liquido)}</b></td><td class="n">${l.informado == null ? '' : fmt(l.informado)}</td><td class="n">${l.diferenca == null ? '' : fmt(l.diferenca)}</td><td><span class="tag ${l.status}">${ROT[l.status]}</span></td><td class="diag">${esc(l.diagnostico || '')}</td><td><button type="button" class="link" data-ver="${l.linha}">Detalhar</button></td></tr>`;
    }
    $('loteGrade').innerHTML = vis.length ? h + '</tbody>' : '<tbody><tr><td style="padding:16px">Nenhuma linha neste filtro.</td></tr></tbody>';
  }
  $('loteGrade').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ver]');
    if (!b || !lote) return;
    const l = lote.linhas.find((x) => x.linha === +b.dataset.ver);
    if (!l || !l.resultado) return;
    const e = l.entrada;
    preencher({ c: l.resultado.competencia, dp: e.dependentes, s: e.salario, a: e.adicionais, vt: e.vtCusto, ps: e.saude, vr: e.refeicao, p: e.pensao, pp: e.previdencia, ad: e.adiantamento, o: e.outros, li: l.informado == null ? '' : l.informado });
    $('rMemoria').open = true;
    $('calculadora').scrollIntoView();
  });
  U.dropzone($('dropzone'), $('inputCsv'), processar);
  ['lTol', 'lComp'].forEach((id) => $(id).addEventListener('change', () => { if (ultimoTexto) processar(ultimoTexto, loteNome); }));
  $('loteBusca').addEventListener('input', desenhar);
  $('loteSoDiv').addEventListener('change', desenhar);

  $('btnExemploLote').addEventListener('click', () => {
    const cab = 'identificador;nome;competencia;salario;adicionais;dependentes;pensao_alimenticia;previdencia_privada;vale_transporte_custo;plano_saude;vale_refeicao;adiantamento;outros_descontos;liquido_informado';
    const base = [
      ['000501', 'Ana (confere)', '12/2026', '6.500,00', '', '1', '', '', '300,00', '150,00', '', '', ''],
      ['000502', 'Bruno (sem a redução do IR)', '12/2026', '5.800,00', '', '0', '', '', '', '', '', '', ''],
      ['000503', 'Carla (VT sobre o bruto)', '12/2026', '3.200,00', '1.100,00', '0', '', '', '400,00', '', '', '', ''],
      ['000504', 'Diego (INSS de 2025)', '12/2026', '4.200,00', '', '0', '', '', '', '', '60,00', '1.680,00', ''],
      ['000505', 'Elisa (dependente a menos)', '12/2026', '11.000,00', '', '2', '', '400,00', '', '320,00', '', '', ''],
      ['000506', 'Fábio (competência inválida)', '13/2026', '2.000,00', '', '', '', '', '', '', '', '', '']
    ];
    const ops = [null, { semReducao: true }, { vtSobreBruto: true }, { inssAnterior: true }, null, null];
    const linhas = base.map((cols, i) => {
      const t = cols.join(';');
      try {
        const r = L.processarLote(cab + '\n' + t + ';').linhas[0];
        const ent = i === 4 ? { ...r.entrada, dependentes: 1 } : r.entrada;
        return t + ';' + fmt(L.calcular(ent, ops[i] || undefined).liquido);
      } catch (_) { return t + ';'; }
    });
    processar(cab + '\n' + linhas.join('\n'), 'exemplo-ficticio.csv');
    $('loteResultado').scrollIntoView({ block: 'start' });
  });

  $('btnExportar').addEventListener('click', () => {
    if (!lote) return;
    const { csvNum: n, csvTxt: q } = U;
    const out = [['linha', 'identificador', 'nome', 'competencia', 'bruto', 'inss', 'base_irrf', 'deducao_irrf', 'reducao_lei_15270', 'irrf', 'vale_transporte', 'outros_descontos', 'liquido_calculado', 'liquido_informado', 'diferenca', 'fgts', 'status', 'causa_provavel']];
    for (const l of lote.linhas) {
      const r = l.resultado;
      out.push(r ? [l.linha, q(l.identificador), q(l.nome), r.competencia.slice(5) + '/' + r.competencia.slice(0, 4), n(r.bruto), n(r.inss.valor), n(r.ir.base), r.ir.usaSimplificado ? 'Simplificado' : 'Legais', n(r.ir.reducao), n(r.ir.irrf), n(r.vt), n(r.totalDescontos - r.inss.valor - r.ir.irrf - r.vt), n(r.liquido), n(l.informado), n(l.diferenca), n(r.fgts), ROT[l.status], q(l.diagnostico || '')]
        : [l.linha, q(l.identificador), q(l.nome), '', '', '', '', '', '', '', '', '', '', '', '', '', ROT.erro, q(l.erro)]);
    }
    U.baixarCSV('conferencia-liquido-' + new Date().toISOString().slice(0, 10) + '.csv', out);
  });

  // ---------- Início ----------
  $('lComp').value = compAtual;
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.has('s')) preencher(Object.fromEntries(h.entries()));
  else { c.comp.value = compAtual; calcular(); }
  window.addEventListener('hashchange', () => { const q = new URLSearchParams(location.hash.slice(1)); if (q.has('s')) preencher(Object.fromEntries(q.entries())); });
})();
