/* Calculadora de 13º salário · interface */
(function () {
  'use strict';
  const D = window.Decimo, I = window.IRRF, U = window.UI;
  const { fmt, brl, esc, dataBR } = U;
  const $ = (id) => document.getElementById(id);
  const anoAtual = new Date().getFullYear();

  const c = { ano: $('cAno'), adm: $('cAdm'), sal: $('cSal'), medias: $('cMedias'), afast: $('cAfast'), dep: $('cDep'),
    pensao: $('cPensao'), prim: $('cPrim'), informado: $('cInformado') };
  [c.sal, c.medias, c.pensao, c.prim, c.informado].forEach(U.campoMoeda);

  function entrada() {
    return { ano: +c.ano.value || anoAtual, admissao: c.adm.value, salario: U.lerMoeda(c.sal), medias: U.lerMoeda(c.medias),
      mesesAfastado: +c.afast.value || 0, dependentes: +c.dep.value || 0, pensao: U.lerMoeda(c.pensao),
      primeiraParcela: c.prim.value.trim() === '' ? null : U.lerMoeda(c.prim) };
  }
  function limpar(msg) {
    $('rValor').textContent = 'R$ 0,00'; $('rSub').textContent = msg;
    ['rStatus', 'rTrct', 'rCards', 'rAlertas', 'rPassos'].forEach((id) => ($(id).innerHTML = ''));
  }

  function calcular() {
    const e = entrada();
    let r;
    try { r = D.calcular(e); } catch (err) { return limpar('Atenção: ' + err.message); }
    $('rValor').textContent = brl(r.segunda);
    $('rSub').textContent = `13º de ${r.ano} · ${r.avos}/12 · total líquido no ano: ${brl(r.liquidoTotal)}`;

    const infTxt = c.informado.value.trim();
    if (infTxt && !isNaN(I.num(infTxt))) {
      const inf = I.num(infTxt), dif = I.r2(inf - r.segunda);
      if (Math.abs(dif) <= 0.05) $('rStatus').innerHTML = `<div class="status ok">✔ Confere: o líquido da 2ª parcela (${brl(inf)}) está correto.</div>`;
      else {
        const diag = D.diagnosticar(e, inf, 0.05);
        $('rStatus').innerHTML = `<div class="status div">✖ Diferença de ${brl(Math.abs(dif))}: a folha está ${dif > 0 ? 'maior' : 'menor'} (${brl(inf)}).${diag ? `<small>Causa provável: ${esc(diag)}.</small>` : '<small>Compare verba a verba com o detalhamento abaixo.</small>'}</div>`;
      }
    } else $('rStatus').innerHTML = '';

    $('rCards').innerHTML = `
      <div>1ª parcela<b>${brl(r.primeira)}</b>pagar até ${dataBR(r.prazo1)} (${r.dia1}), sem descontos</div>
      <div>2ª parcela<b>${brl(r.segunda)}</b>pagar até ${dataBR(r.prazo2)} (${r.dia2})</div>
      <div>13º bruto<b>${brl(r.total)}</b>${r.avos}/12 de ${brl(r.rem)}</div>
      <div>FGTS<b>${brl(r.fgts)}</b>${brl(r.fgts1)} na 1ª + ${brl(r.fgts2)} na 2ª</div>`;

    let h = '<tr><th colspan="3">2ª parcela · proventos</th></tr>';
    h += r.proventos.map((p) => `<tr><td>${esc(p.desc)}</td><td class="ref">${esc(p.ref)}</td><td class="v">${fmt(p.valor)}</td></tr>`).join('');
    h += '<tr><th colspan="3">Descontos</th></tr>';
    h += r.descontos.map((d) => `<tr class="desc"><td>${esc(d.desc)}</td><td class="ref">${esc(d.ref)}</td><td class="v">${fmt(d.valor)}</td></tr>`).join('');
    h += `<tr class="total"><td colspan="2">Total de descontos</td><td class="v">${fmt(r.totalDescontos)}</td></tr>`;
    h += `<tr class="total"><td colspan="2">Líquido da 2ª parcela</td><td class="v">${fmt(r.segunda)}</td></tr>`;
    $('rTrct').innerHTML = h;
    $('rAlertas').innerHTML = r.avisos.map((a) => `<p>${esc(a)}</p>`).join('');

    const ir = r.ir, p = [];
    p.push(`Avos: ${r.avos}/12${e.admissao ? ` (admissão em ${dataBR(e.admissao)}; o mês conta com 15 dias ou mais)` : ''}${e.mesesAfastado ? `, com ${e.mesesAfastado} mês(es) descontado(s)` : ''}.`);
    p.push(`13º integral: <code>${fmt(r.rem)} ÷ 12 × ${r.avos} = ${fmt(r.total)}</code>.`);
    p.push(`1ª parcela: ${e.primeiraParcela === null ? `metade = <b>${brl(r.primeira)}</b>` : `informada = <b>${brl(r.primeira)}</b> (50% calculado seria ${brl(r.primeiraCalculada)})`}.`);
    p.push(`INSS (${esc(r.inssTabela)}): ` + r.inss.detalhe.map((d) => `<code>${fmt(d.parte)} × ${U.pct(d.aliq)}</code>`).join(' + ') + ` = <b>${brl(r.inss.valor)}</b>.`);
    p.push(`IRRF: ${fmt(ir.bruto)} − ${ir.usaSimplificado ? 'desconto simplificado ' + fmt(ir.simplificado) : 'deduções legais ' + fmt(ir.legais)} = base ${fmt(ir.base)}; imposto ${fmt(ir.imposto)}${ir.reducao ? ' − redução Lei 15.270 ' + fmt(ir.reducao) : ''} = <b>${brl(ir.irrf)}</b>.`);
    p.push(`2ª parcela: <code>${fmt(r.total)} − ${fmt(r.primeira)} − ${fmt(r.inss.valor)} − ${fmt(ir.irrf)}${r.pensao ? ' − ' + fmt(r.pensao) : ''} = ${fmt(r.segunda)}</code>.`);
    $('rPassos').innerHTML = p.map((x) => `<li>${x}</li>`).join('');
  }

  $('form').addEventListener('input', calcular);
  $('form').addEventListener('change', calcular);

  const CHAVES = { ano: 'y', adm: 'a', sal: 's', medias: 'm', afast: 'af', dep: 'dp', pensao: 'p', prim: 'pp', informado: 'li' };
  const MOEDAS = ['sal', 'medias', 'pensao', 'prim', 'informado'];
  function preencher(v) {
    for (const [campo, k] of Object.entries(CHAVES)) {
      const el = c[campo], val = v[k] == null ? '' : v[k];
      if (MOEDAS.includes(campo)) el.value = val === '' ? '' : fmt(+val);
      else el.value = val === '' ? (campo === 'ano' ? anoAtual : campo === 'adm' ? '' : 0) : val;
    }
    calcular();
  }
  $('btnLimpar').addEventListener('click', () => { preencher({}); history.replaceState(null, '', location.pathname); });
  $('btnImprimir').addEventListener('click', () => { $('rMemoria').open = true; window.print(); });
  $('btnExemploCalc').addEventListener('click', () => { preencher({ y: 2026, s: 6000, dp: 1 }); $('calculadora').scrollIntoView(); });
  $('btnLink').addEventListener('click', async () => {
    const q = new URLSearchParams();
    for (const [campo, k] of Object.entries(CHAVES)) { const el = c[campo]; if (el.value.trim()) q.set(k, MOEDAS.includes(campo) ? U.lerMoeda(el) : el.value); }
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
    try { lote = D.processarLote(texto, { tolerancia: Math.max(0, +$('lTol').value || 0), ano: +$('lAno').value || anoAtual }); }
    catch (err) {
      lote = null; $('loteArquivo').textContent = nome;
      $('loteResumo').innerHTML = `<div class="err" style="grid-column:1/-1"><b>Não foi possível ler o arquivo</b><span>${esc(err.message)}</span></div>`;
      $('loteGrade').innerHTML = ''; return;
    }
    desenhar();
  }
  function desenhar() {
    if (!lote) return;
    const L = lote.linhas, n = (s) => L.filter((l) => l.status === s).length;
    const somaDif = L.reduce((a, l) => a + (l.status === 'divergente' ? Math.abs(l.diferenca) : 0), 0);
    const soma = (f) => L.reduce((a, l) => a + (l.resultado ? f(l.resultado) : 0), 0);
    $('loteArquivo').textContent = `Arquivo: ${loteNome} · ${L.length} linha(s)`;
    $('loteResumo').innerHTML = `<div><b>${L.length}</b><span>Funcionários</span></div><div class="ok"><b>${n('ok')}</b><span>Conferem</span></div>
      <div class="div"><b>${n('divergente')}</b><span>Divergentes · ${brl(somaDif)}</span></div><div class="err"><b>${n('erro')}</b><span>Com erro de leitura</span></div>
      <div><b>${brl(soma((r) => r.total))}</b><span>13º bruto (total)</span></div><div><b>${brl(soma((r) => r.ir.irrf))}</b><span>IRRF do 13º (total)</span></div>`;
    const busca = $('loteBusca').value.trim().toLowerCase(), soDiv = $('loteSoDiv').checked;
    const vis = L.filter((l) => (!soDiv || l.status === 'divergente' || l.status === 'erro') && (!busca || (l.identificador + ' ' + l.nome).toLowerCase().includes(busca)));
    let h = '<thead><tr><th>Linha</th><th>Identificador</th><th>Nome</th><th class="n">Ano</th><th class="n">Avos</th><th class="n">13º bruto</th><th class="n">1ª parcela</th><th class="n">INSS</th><th class="n">IRRF</th><th class="n">2ª parcela calculada</th><th class="n">2ª parcela informada</th><th class="n">Diferença</th><th>Status</th><th>Causa provável</th><th></th></tr></thead><tbody>';
    for (const l of vis) {
      const r = l.resultado;
      h += `<tr><td>${l.linha}</td><td>${esc(l.identificador)}</td><td>${esc(l.nome)}</td>`;
      if (!r) h += `<td colspan="9">—</td><td><span class="tag erro">${ROT.erro}</span></td><td class="diag">${esc(l.erro)}</td><td></td></tr>`;
      else h += `<td class="n">${r.ano}</td><td class="n">${r.avos}/12</td><td class="n">${fmt(r.total)}</td><td class="n">${fmt(r.primeira)}</td><td class="n">${fmt(r.inss.valor)}</td><td class="n">${fmt(r.ir.irrf)}</td><td class="n"><b>${fmt(r.segunda)}</b></td><td class="n">${l.informado == null ? '' : fmt(l.informado)}</td><td class="n">${l.diferenca == null ? '' : fmt(l.diferenca)}</td><td><span class="tag ${l.status}">${ROT[l.status]}</span></td><td class="diag">${esc(l.diagnostico || '')}</td><td><button type="button" class="link" data-ver="${l.linha}">Detalhar</button></td></tr>`;
    }
    $('loteGrade').innerHTML = vis.length ? h + '</tbody>' : '<tbody><tr><td style="padding:16px">Nenhuma linha neste filtro.</td></tr></tbody>';
  }
  $('loteGrade').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ver]');
    if (!b || !lote) return;
    const l = lote.linhas.find((x) => x.linha === +b.dataset.ver);
    if (!l || !l.resultado) return;
    const e = l.entrada;
    const adm = e.admissao ? D.iso(D.dt(e.admissao)) : '';
    preencher({ y: l.resultado.ano, a: adm, s: e.salario, m: e.medias || '', af: e.mesesAfastado, dp: e.dependentes, p: e.pensao || '', pp: e.primeiraParcela == null ? '' : e.primeiraParcela, li: l.informado == null ? '' : l.informado });
    $('rMemoria').open = true;
    $('calculadora').scrollIntoView();
  });
  U.dropzone($('dropzone'), $('inputCsv'), processar);
  ['lTol', 'lAno'].forEach((id) => $(id).addEventListener('change', () => { if (ultimoTexto) processar(ultimoTexto, loteNome); }));
  $('loteBusca').addEventListener('input', desenhar);
  $('loteSoDiv').addEventListener('change', desenhar);

  $('btnExemploLote').addEventListener('click', () => {
    const cab = 'identificador;nome;ano;admissao;salario;medias;meses_afastado;dependentes;pensao_alimenticia;primeira_parcela;liquido_informado';
    const base = [
      ['000401', 'Ana (confere)', '2026', '', '6.000,00', '', '0', '1', '', ''],
      ['000402', 'Bruno (sem a redução da Lei 15.270)', '2026', '', '6.200,00', '', '0', '0', '', ''],
      ['000403', 'Carla (admitida no ano, 1 avo a mais)', '2026', '10/04/2026', '3.000,00', '300,00', '0', '0', '', ''],
      ['000404', 'Diego (médias fora do 13º)', '2026', '', '4.800,00', '900,00', '0', '2', '', ''],
      ['000405', 'Elisa (isenta, 13º até R$ 5 mil)', '2026', '', '4.900,00', '', '0', '0', '', ''],
      ['000406', 'Fábio (salário inválido)', '2026', '', 'abc', '', '', '', '', '']
    ];
    const ops = [null, { semReducao: true }, { avosAjuste: 1 }, { semMedias: true }, null, null];
    const linhas = base.map((cols, i) => {
      const t = cols.join(';');
      try { const r = D.processarLote(cab + '\n' + t + ';').linhas[0]; return t + ';' + fmt(D.calcular(r.entrada, ops[i] || undefined).segunda); }
      catch (_) { return t + ';'; }
    });
    processar(cab + '\n' + linhas.join('\n'), 'exemplo-ficticio.csv');
    $('loteResultado').scrollIntoView({ block: 'start' });
  });

  $('btnExportar').addEventListener('click', () => {
    if (!lote) return;
    const { csvNum: n, csvTxt: q } = U;
    const out = [['linha', 'identificador', 'nome', 'ano', 'avos', 'remuneracao', 'decimo_bruto', 'primeira_parcela', 'inss', 'base_irrf', 'reducao_lei_15270', 'irrf', 'pensao', 'segunda_parcela_calculada', 'segunda_parcela_informada', 'diferenca', 'fgts', 'status', 'causa_provavel']];
    for (const l of lote.linhas) {
      const r = l.resultado;
      out.push(r ? [l.linha, q(l.identificador), q(l.nome), r.ano, r.avos, n(r.rem), n(r.total), n(r.primeira), n(r.inss.valor), n(r.ir.base), n(r.ir.reducao), n(r.ir.irrf), n(r.pensao), n(r.segunda), n(l.informado), n(l.diferenca), n(r.fgts), ROT[l.status], q(l.diagnostico || '')]
        : [l.linha, q(l.identificador), q(l.nome), '', '', '', '', '', '', '', '', '', '', '', '', '', '', ROT.erro, q(l.erro)]);
    }
    U.baixarCSV('conferencia-13-' + new Date().toISOString().slice(0, 10) + '.csv', out);
  });

  // ---------- Início ----------
  $('lAno').value = anoAtual;
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.has('s')) preencher(Object.fromEntries(h.entries()));
  else { c.ano.value = anoAtual; calcular(); }
  window.addEventListener('hashchange', () => { const q = new URLSearchParams(location.hash.slice(1)); if (q.has('s')) preencher(Object.fromEntries(q.entries())); });
})();
