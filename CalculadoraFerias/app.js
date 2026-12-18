/* Calculadora de Férias · interface */
(function () {
  'use strict';
  const F = window.Ferias, I = window.IRRF, U = window.UI;
  const { fmt, brl, esc, dataBR } = U;
  const $ = (id) => document.getElementById(id);
  const compBR = (c) => c.slice(5, 7) + '/' + c.slice(0, 4);

  const c = { ini: $('cIni'), dias: $('cDias'), abono: $('cAbono'), adiant: $('cAdiant'), dobro: $('cDobro'), sal: $('cSal'),
    medias: $('cMedias'), faltas: $('cFaltas'), dep: $('cDep'), pensao: $('cPensao'), informado: $('cInformado') };
  [c.sal, c.medias, c.pensao, c.informado].forEach(U.campoMoeda);

  function entrada() {
    return { inicio: c.ini.value, dias: +c.dias.value || 0, abono: c.abono.checked, adiantamento13: c.adiant.checked, dobro: c.dobro.checked,
      salario: U.lerMoeda(c.sal), medias: U.lerMoeda(c.medias), faltas: +c.faltas.value || 0, dependentes: +c.dep.value || 0, pensao: U.lerMoeda(c.pensao) };
  }
  function limpar(msg) {
    $('rValor').textContent = 'R$ 0,00'; $('rSub').textContent = msg;
    ['rStatus', 'rTrct', 'rCards', 'rAlertas', 'rPassos'].forEach((id) => ($(id).innerHTML = ''));
  }

  function calcular() {
    const e = entrada();
    // Com abono, o máximo de dias gozados cai para 2/3 do direito
    const direito = F.diasDireito(e.faltas);
    c.dias.max = e.abono ? direito - Math.floor(direito / 3) : direito;
    if (!e.inicio) return limpar('Preencha a data de início das férias');
    let r;
    try { r = F.calcular(e); } catch (err) { return limpar('Atenção: ' + err.message); }
    $('rValor').textContent = brl(r.liquido);
    $('rSub').textContent = `${r.dias} dias de férias${r.abonoDias ? ` + ${r.abonoDias} de abono` : ''} · de ${dataBR(r.inicio)} a ${dataBR(r.fim)}`;

    const infTxt = c.informado.value.trim();
    if (infTxt && !isNaN(I.num(infTxt))) {
      const inf = I.num(infTxt), dif = I.r2(inf - r.liquido);
      if (Math.abs(dif) <= 0.05) $('rStatus').innerHTML = `<div class="status ok">✔ Confere: o líquido do recibo (${brl(inf)}) está correto.</div>`;
      else {
        const diag = F.diagnosticar(e, inf, 0.05);
        $('rStatus').innerHTML = `<div class="status div">✖ Diferença de ${brl(Math.abs(dif))}: o recibo está ${dif > 0 ? 'maior' : 'menor'} (${brl(inf)}).${diag ? `<small>Causa provável: ${esc(diag)}.</small>` : '<small>Compare verba a verba com o detalhamento abaixo.</small>'}</div>`;
      }
    } else $('rStatus').innerHTML = '';

    let h = '<tr><th colspan="3">Proventos</th></tr>';
    h += r.proventos.map((p) => `<tr><td>${esc(p.desc)}</td><td class="ref">${esc(p.ref)}</td><td class="v">${fmt(p.valor)}</td></tr>`).join('');
    h += `<tr class="total"><td colspan="2">Total de proventos</td><td class="v">${fmt(r.totalProventos)}</td></tr>`;
    if (r.descontos.length) {
      h += '<tr><th colspan="3">Descontos</th></tr>';
      h += r.descontos.map((d) => `<tr class="desc"><td>${esc(d.desc)}</td><td class="ref">${esc(d.ref)}</td><td class="v">${fmt(d.valor)}</td></tr>`).join('');
      h += `<tr class="total"><td colspan="2">Total de descontos</td><td class="v">${fmt(r.totalDescontos)}</td></tr>`;
    }
    h += `<tr class="total"><td colspan="2">Líquido do recibo</td><td class="v">${fmt(r.liquido)}</td></tr>`;
    $('rTrct').innerHTML = h;

    $('rCards').innerHTML = `
      <div>Avisar o empregado até<b>${dataBR(r.comunicacao)}</b>30 dias antes (art. 135)</div>
      <div>Pagar até<b>${dataBR(r.pagamento)}</b>2 dias antes (art. 145)</div>
      <div>Férias<b>${dataBR(r.inicio)} a ${dataBR(r.fim)}</b>início numa ${r.diaSemanaInicio}</div>
      <div>Retorno ao trabalho<b>${dataBR(r.retorno)}</b></div>
      <div>FGTS sobre as férias<b>${brl(r.fgts)}</b>8% sobre férias + 1/3</div>`;
    $('rAlertas').innerHTML = r.avisos.map((a) => `<p>${esc(a)}</p>`).join('');

    const p = [];
    p.push(`Remuneração: salário + médias = <b>${brl(r.rem)}</b>; diária = ${brl(r.rem)} ÷ 30 = ${brl(r.diaria)}.`);
    p.push(`Direito a ${r.direito} dias (art. 130)${r.abonoDias ? `; abono de ${r.abonoDias} dias (1/3 do direito)` : ''}.`);
    p.push(`Férias: <code>${fmt(r.diaria)} × ${r.dias}${r.dobro ? ' × 2' : ''}</code>; 1/3 sobre esse valor.`);
    p.push(`Base tributável (férias + 1/3): <b>${brl(r.baseTributavel)}</b>${r.abonoDias ? '; abono e 1/3 do abono ficam fora (isentos)' : ''}.`);
    p.push(`INSS (${esc(r.inssTabela)}): ` + r.inss.detalhe.map((d) => `<code>${fmt(d.parte)} × ${U.pct(d.aliq)}</code>`).join(' + ') + ` = <b>${brl(r.inss.valor)}</b>.`);
    const ir = r.ir;
    p.push(`IRRF: base ${fmt(ir.bruto)} − ${ir.usaSimplificado ? 'desconto simplificado ' + fmt(ir.simplificado) : 'deduções legais ' + fmt(ir.legais)} = ${fmt(ir.base)}; imposto ${fmt(ir.imposto)}${ir.reducao ? ' − redução Lei 15.270 ' + fmt(ir.reducao) : ''} = <b>${brl(ir.irrf)}</b>.`);
    if (r.porMes.length > 1) p.push('Divisão por competência (INSS e FGTS): ' + r.porMes.map((m) => `${compBR(m.competencia)}: ${m.dias} dias, ${brl(m.valor)}`).join(' · ') + '.');
    $('rPassos').innerHTML = p.map((x) => `<li>${x}</li>`).join('');
  }

  $('form').addEventListener('input', calcular);
  $('form').addEventListener('change', calcular);

  const CHAVES = { ini: 'i', dias: 'n', abono: 'ab', adiant: 'ad', dobro: 'db', sal: 's', medias: 'm', faltas: 'fa', dep: 'dp', pensao: 'p', informado: 'li' };
  const MOEDAS = ['sal', 'medias', 'pensao', 'informado'];
  function preencher(v) {
    for (const [campo, k] of Object.entries(CHAVES)) {
      const el = c[campo];
      const val = v[k] == null ? '' : v[k];
      if (el.type === 'checkbox') el.checked = val === '1' || val === true;
      else if (MOEDAS.includes(campo)) el.value = val === '' ? '' : fmt(+val);
      else el.value = val === '' ? (campo === 'dias' ? 30 : campo === 'ini' ? '' : 0) : val;
    }
    calcular();
  }
  $('btnLimpar').addEventListener('click', () => { preencher({}); history.replaceState(null, '', location.pathname); });
  $('btnImprimir').addEventListener('click', () => { $('rMemoria').open = true; window.print(); });
  $('btnExemploCalc').addEventListener('click', () => { preencher({ i: '2026-12-14', n: 30, s: 6000, dp: 1 }); $('calculadora').scrollIntoView(); });
  $('btnLink').addEventListener('click', async () => {
    const q = new URLSearchParams();
    for (const [campo, k] of Object.entries(CHAVES)) {
      const el = c[campo];
      if (el.type === 'checkbox') { if (el.checked) q.set(k, '1'); }
      else if (el.value.trim()) q.set(k, MOEDAS.includes(campo) ? U.lerMoeda(el) : el.value);
    }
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
    try { lote = F.processarLote(texto, { tolerancia: Math.max(0, +$('lTol').value || 0) }); }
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
    const somaLiq = L.reduce((a, l) => a + (l.resultado ? l.resultado.liquido : 0), 0);
    $('loteArquivo').textContent = `Arquivo: ${loteNome} · ${L.length} linha(s)`;
    $('loteResumo').innerHTML = `<div><b>${L.length}</b><span>Recibos lidos</span></div><div class="ok"><b>${n('ok')}</b><span>Conferem</span></div>
      <div class="div"><b>${n('divergente')}</b><span>Divergentes · ${brl(somaDif)}</span></div><div class="err"><b>${n('erro')}</b><span>Com erro de leitura</span></div>
      <div><b>${brl(somaLiq)}</b><span>Líquido calculado (total)</span></div>`;
    const busca = $('loteBusca').value.trim().toLowerCase(), soDiv = $('loteSoDiv').checked;
    const vis = L.filter((l) => (!soDiv || l.status === 'divergente' || l.status === 'erro') && (!busca || (l.identificador + ' ' + l.nome).toLowerCase().includes(busca)));
    let h = '<thead><tr><th>Linha</th><th>Identificador</th><th>Nome</th><th>Início</th><th class="n">Dias</th><th class="n">Abono</th><th class="n">Férias + 1/3</th><th class="n">INSS</th><th class="n">IRRF</th><th class="n">Líquido calculado</th><th class="n">Líquido informado</th><th class="n">Diferença</th><th>Status</th><th>Causa provável</th><th></th></tr></thead><tbody>';
    for (const l of vis) {
      const r = l.resultado;
      h += `<tr><td>${l.linha}</td><td>${esc(l.identificador)}</td><td>${esc(l.nome)}</td>`;
      if (!r) h += `<td colspan="9">—</td><td><span class="tag erro">${ROT.erro}</span></td><td class="diag">${esc(l.erro)}</td><td></td></tr>`;
      else h += `<td>${dataBR(r.inicio)}</td><td class="n">${r.dias}</td><td class="n">${r.abonoDias || ''}</td><td class="n">${fmt(r.baseTributavel)}</td><td class="n">${fmt(r.inss.valor)}</td><td class="n">${fmt(r.ir.irrf)}</td><td class="n"><b>${fmt(r.liquido)}</b></td><td class="n">${l.informado == null ? '' : fmt(l.informado)}</td><td class="n">${l.diferenca == null ? '' : fmt(l.diferenca)}</td><td><span class="tag ${l.status}">${ROT[l.status]}</span></td><td class="diag">${esc(l.diagnostico || '')}</td><td><button type="button" class="link" data-ver="${l.linha}">Detalhar</button></td></tr>`;
    }
    $('loteGrade').innerHTML = vis.length ? h + '</tbody>' : '<tbody><tr><td style="padding:16px">Nenhuma linha neste filtro.</td></tr></tbody>';
  }
  $('loteGrade').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ver]');
    if (!b || !lote) return;
    const l = lote.linhas.find((x) => x.linha === +b.dataset.ver);
    if (!l || !l.resultado) return;
    const e = l.entrada;
    preencher({ i: l.resultado.inicio, n: e.dias, ab: e.abono, ad: e.adiantamento13, db: e.dobro, s: e.salario, m: e.medias || '', fa: e.faltas, dp: e.dependentes, p: e.pensao || '', li: l.informado == null ? '' : l.informado });
    $('rMemoria').open = true;
    $('calculadora').scrollIntoView();
  });
  U.dropzone($('dropzone'), $('inputCsv'), processar);
  $('lTol').addEventListener('change', () => { if (ultimoTexto) processar(ultimoTexto, loteNome); });
  $('loteBusca').addEventListener('input', desenhar);
  $('loteSoDiv').addEventListener('change', desenhar);

  $('btnExemploLote').addEventListener('click', () => {
    const cab = 'identificador;nome;inicio;dias;abono;salario;medias;dependentes;pensao_alimenticia;adiantamento_13;dobro;faltas;liquido_informado';
    const base = [
      ['000301', 'Ana (confere)', '14/12/2026', '30', 'N', '6.000,00', '', '1', '', 'N', 'N', '0'],
      ['000302', 'Bruno (IR e INSS sobre o abono)', '07/12/2026', '20', 'S', '7.500,00', '', '0', '', 'N', 'N', '0'],
      ['000303', 'Carla (sem as médias)', '04/01/2027', '30', 'N', '3.800,00', '650,00', '0', '', 'N', 'N', '0'],
      ['000304', 'Diego (abono sem 1/3)', '01/02/2027', '20', 'S', '5.200,00', '', '2', '', 'N', 'N', '0'],
      ['000305', 'Elisa (fracionada com faltas)', '08/03/2027', '14', 'N', '4.100,00', '', '0', '', 'S', 'N', '8'],
      ['000306', 'Fábio (abono maior que o permitido)', '12/04/2027', '30', 'S', '3.000,00', '', '0', '', 'N', 'N', '0']
    ];
    const ops = [null, { abonoTributado: true }, { semMedias: true }, { semTercoAbono: true }, null, null];
    const linhas = base.map((cols, i) => {
      const t = cols.join(';');
      try { const r = F.processarLote(cab + '\n' + t + ';').linhas[0]; return t + ';' + fmt(F.calcular(r.entrada, ops[i] || undefined).liquido); }
      catch (_) { return t + ';'; }
    });
    processar(cab + '\n' + linhas.join('\n'), 'exemplo-ficticio.csv');
    $('loteResultado').scrollIntoView({ block: 'start' });
  });

  $('btnExportar').addEventListener('click', () => {
    if (!lote) return;
    const { csvNum: n, csvTxt: q } = U;
    const out = [['linha', 'identificador', 'nome', 'inicio', 'fim', 'retorno', 'pagar_ate', 'dias', 'abono_dias', 'ferias', 'terco', 'abono', 'terco_abono', 'adiantamento_13', 'inss', 'irrf', 'pensao', 'liquido_calculado', 'liquido_informado', 'diferenca', 'fgts', 'status', 'causa_provavel']];
    const v = (r, cod) => { const p = r.proventos.find((x) => x.cod === cod); return p ? n(p.valor) : ''; };
    for (const l of lote.linhas) {
      const r = l.resultado;
      out.push(r ? [l.linha, q(l.identificador), q(l.nome), dataBR(r.inicio), dataBR(r.fim), dataBR(r.retorno), dataBR(r.pagamento), r.dias, r.abonoDias, v(r, 'ferias'), v(r, 'terco'), v(r, 'abono'), v(r, 'terco_abono'), v(r, 'adiant13'),
        n(r.inss.valor), n(r.ir.irrf), n(l.entrada.pensao), n(r.liquido), n(l.informado), n(l.diferenca), n(r.fgts), ROT[l.status], q(l.diagnostico || '')]
        : [l.linha, q(l.identificador), q(l.nome), '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ROT.erro, q(l.erro)]);
    }
    U.baixarCSV('conferencia-ferias-' + new Date().toISOString().slice(0, 10) + '.csv', out);
  });

  // ---------- Início ----------
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.has('s') || h.has('i')) preencher(Object.fromEntries(h.entries()));
  else calcular();
  window.addEventListener('hashchange', () => { const q = new URLSearchParams(location.hash.slice(1)); if (q.has('s') || q.has('i')) preencher(Object.fromEntries(q.entries())); });
})();
