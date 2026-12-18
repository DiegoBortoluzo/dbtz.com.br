/* Calculadora de Rescisão · interface */
(function () {
  'use strict';
  const R = window.Rescisao, I = window.IRRF, U = window.UI;
  const { fmt, brl, esc, dataBR } = U;
  const $ = (id) => document.getElementById(id);

  const c = {
    tipo: $('cTipo'), adm: $('cAdm'), desl: $('cDesl'), aviso: $('cAviso'), termo: $('cTermo'), sal: $('cSal'), medias: $('cMedias'),
    vari: $('cVar'), venc: $('cVenc'), dobro: $('cDobro'), faltas: $('cFaltas'), dep: $('cDep'), adiant: $('cAdiant'),
    fgts: $('cFgts'), outros: $('cOutros'), informado: $('cInformado')
  };
  [c.sal, c.medias, c.vari, c.adiant, c.fgts, c.outros, c.informado].forEach(U.campoMoeda);
  c.tipo.innerHTML = Object.entries(R.TIPOS).map(([k, t]) => `<option value="${k}">${esc(t.nome)}</option>`).join('');

  const OPCOES_AVISO = {
    empregador: ['indenizado', 'trabalhado'],
    acordo: ['indenizado', 'trabalhado'],
    empregado: ['trabalhado', 'dispensado', 'descontado']
  };
  function ajustarCampos() {
    const T = R.TIPOS[c.tipo.value];
    const ops = OPCOES_AVISO[T.aviso];
    $('wAviso').hidden = !ops;
    if (ops) {
      const atual = c.aviso.value;
      c.aviso.innerHTML = ops.map((o) => `<option value="${o}">${R.AVISOS[o]}</option>`).join('');
      if (ops.includes(atual)) c.aviso.value = atual;
    }
    $('wTermo').hidden = !(T.art479 || c.tipo.value === 'antecipada_empregado');
  }

  const opcNum = (el) => (el.value.trim() === '' ? null : U.lerMoeda(el));
  function entrada() {
    return {
      tipo: c.tipo.value, admissao: c.adm.value, desligamento: c.desl.value, aviso: $('wAviso').hidden ? '' : c.aviso.value,
      terminoPrevisto: c.termo.value, salario: U.lerMoeda(c.sal), medias: U.lerMoeda(c.medias), variaveis: U.lerMoeda(c.vari),
      feriasVencidas: +c.venc.value || 0, feriasDobro: +c.dobro.value || 0, faltas: +c.faltas.value || 0, dependentes: +c.dep.value || 0,
      adiantamento13: U.lerMoeda(c.adiant), saldoFgts: opcNum(c.fgts), outrosDescontos: U.lerMoeda(c.outros)
    };
  }

  function limparResultado(msg) {
    $('rValor').textContent = 'R$ 0,00';
    $('rSub').textContent = msg;
    ['rStatus', 'rTrct', 'rCards', 'rAlertas', 'rPassos'].forEach((id) => ($(id).innerHTML = ''));
  }

  function calcular() {
    ajustarCampos();
    const e = entrada();
    if (!e.admissao || !e.desligamento) return limparResultado('Preencha as datas de admissão e desligamento');
    let r;
    try { r = R.calcular(e); } catch (err) { return limparResultado('Atenção: ' + err.message); }
    $('rValor').textContent = brl(r.liquido);
    $('rSub').textContent = `${r.tipoNome} · ${r.anos} ano(s) completo(s) de casa`;

    const infTxt = c.informado.value.trim();
    if (infTxt && !isNaN(I.num(infTxt))) {
      const inf = I.num(infTxt), dif = I.r2(inf - r.liquido);
      if (Math.abs(dif) <= 0.05) $('rStatus').innerHTML = `<div class="status ok">✔ Confere: o líquido do TRCT (${brl(inf)}) está correto.</div>`;
      else {
        const diag = R.diagnosticar(e, inf, 0.05);
        $('rStatus').innerHTML = `<div class="status div">✖ Diferença de ${brl(Math.abs(dif))}: o TRCT está ${dif > 0 ? 'maior' : 'menor'} (${brl(inf)}).${diag ? `<small>Causa provável: ${esc(diag)}.</small>` : '<small>Compare verba a verba com o detalhamento abaixo.</small>'}</div>`;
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
    h += `<tr class="total"><td colspan="2">Líquido a receber</td><td class="v">${fmt(r.liquido)}</td></tr>`;
    $('rTrct').innerHTML = h;

    $('rCards').innerHTML = `
      <div>Multa do FGTS${r.multaPerc ? ' (' + r.multaPerc * 100 + '%)' : ''}<b>${r.multaPerc ? brl(r.multaFgts) : 'Não há'}</b>${r.multaPerc ? (r.saldoFgtsEstimado ? 'saldo estimado' : 'sobre saldo informado') : ''}</div>
      <div>FGTS do mês rescisório<b>${brl(r.fgtsMes)}</b>depósito de 8%</div>
      <div>Saque do FGTS<b>${r.saque ? 'Sim' : 'Não'}</b>${esc(r.saque || 'saldo fica na conta')}</div>
      <div>Seguro-desemprego<b>${r.seguro ? 'Pode ter direito' : 'Não'}</b>${r.seguro ? 'conforme tempo de trabalho' : ''}</div>
      <div>Prazo de pagamento<b>${dataBR(r.prazoPagamento)}</b>10 dias (art. 477)</div>`;
    $('rAlertas').innerHTML = r.avisos.map((a) => `<p>${esc(a)}</p>`).join('');

    const p = [];
    p.push(`Remuneração para aviso, férias e 13º: salário + médias = <b>${brl(r.rem)}</b>.`);
    p.push(`Tempo de casa: ${r.anos} ano(s) completo(s) entre ${dataBR(r.admissao)} e ${dataBR(r.desligamento)}.`);
    p.push(`Saldo de salário: ${r.diasSaldo} dia(s) no mês da saída (mês comercial de 30 dias).`);
    if (r.diasAviso) p.push(`Aviso prévio: ${r.diasAviso} dias (${r.avisoNome.toLowerCase()}); ${r.diasIndenizados} dia(s) indenizado(s).`);
    p.push(r.projecao !== r.desligamento ? `Projeção do aviso indenizado: a saída passa a contar em <b>${dataBR(r.projecao)}</b> para 13º e férias.` : 'Sem projeção de aviso indenizado.');
    const a13 = Object.entries(r.avos13).filter(([ano]) => +ano >= +r.desligamento.slice(0, 4)).map(([ano, v]) => `${ano}: ${Math.min(12, v)}/12`).join(', ');
    p.push(`13º proporcional: ${a13 || 'não devido'} (mês com 15 dias ou mais conta 1/12).`);
    p.push(`Férias proporcionais: período aquisitivo desde ${dataBR(r.inicioAquisitivo)}, ${r.avosFerias}/12, direito a ${r.diasDireitoFerias} dias pelas faltas (art. 130).`);
    p.push(`INSS: ${brl(r.inssMensal)} sobre saldo e verbas do mês; ${brl(r.inss13)} sobre o 13º.`);
    p.push(`IRRF: ${brl(r.irMensal.irrf)} sobre saldo e verbas do mês; ${brl(r.ir13 ? r.ir13.irrf : 0)} sobre o 13º (tributação exclusiva, com a redução da Lei 15.270 quando aplicável).`);
    if (r.multaPerc) p.push(`Multa do FGTS: (${fmt(r.saldoFgts)} + ${fmt(r.fgtsMes)}) × ${r.multaPerc * 100}% = <b>${brl(r.multaFgts)}</b>, recolhida pela empresa na guia do FGTS Digital.`);
    $('rPassos').innerHTML = p.map((x) => `<li>${x}</li>`).join('');
  }

  const form = $('form');
  form.addEventListener('input', calcular);
  form.addEventListener('change', calcular);

  const CHAVES = { tipo: 'tp', adm: 'a', desl: 'd', aviso: 'av', termo: 'tm', sal: 's', medias: 'm', vari: 'v', venc: 'fv', dobro: 'fd', faltas: 'fa', dep: 'dp', adiant: 'ad', fgts: 'fg', outros: 'o', informado: 'li' };
  const MOEDAS = ['sal', 'medias', 'vari', 'adiant', 'fgts', 'outros', 'informado'];
  function preencher(v) {
    for (const [campo, k] of Object.entries(CHAVES)) {
      const el = c[campo];
      let val = v[k] == null ? '' : v[k];
      if (MOEDAS.includes(campo) && val !== '') val = fmt(+val);
      if (el.type === 'number' && val === '') val = '0';
      if (campo === 'tipo' && !R.TIPOS[val]) val = 'sem_justa';
      el.value = val;
      if (campo === 'tipo') ajustarCampos();
    }
    calcular();
  }

  $('btnLimpar').addEventListener('click', () => { preencher({}); history.replaceState(null, '', location.pathname); });
  $('btnImprimir').addEventListener('click', () => { $('rMemoria').open = true; window.print(); });
  $('btnLink').addEventListener('click', async () => {
    const q = new URLSearchParams();
    for (const [campo, k] of Object.entries(CHAVES)) {
      const el = c[campo];
      if (!el.value.trim() || el.closest('[hidden]')) continue;
      q.set(k, MOEDAS.includes(campo) ? U.lerMoeda(el) : el.value);
    }
    history.replaceState(null, '', '#' + q.toString());
    const url = location.origin + location.pathname + '#' + q.toString();
    try { await navigator.clipboard.writeText(url); $('btnLink').textContent = 'Link copiado ✔'; }
    catch (_) { $('btnLink').textContent = 'Link na barra de endereço'; }
    setTimeout(() => ($('btnLink').textContent = 'Copiar link do cálculo'), 2500);
  });

  // ---------- Lote ----------
  let lote = null, loteNome = '', ultimoTexto = null;
  const ROT = { ok: 'Confere', divergente: 'Divergente', erro: 'Erro na linha', calculado: 'Só cálculo' };

  function processar(texto, nome) {
    ultimoTexto = texto; loteNome = nome;
    $('loteResultado').hidden = false;
    try { lote = R.processarLote(texto, { tolerancia: Math.max(0, +$('lTol').value || 0) }); }
    catch (err) {
      lote = null;
      $('loteArquivo').textContent = nome;
      $('loteResumo').innerHTML = `<div class="err" style="grid-column:1/-1"><b>Não foi possível ler o arquivo</b><span>${esc(err.message)}</span></div>`;
      $('loteGrade').innerHTML = '';
      return;
    }
    desenhar();
  }

  function desenhar() {
    if (!lote) return;
    const L = lote.linhas;
    const n = (s) => L.filter((l) => l.status === s).length;
    const somaDif = L.reduce((a, l) => a + (l.status === 'divergente' ? Math.abs(l.diferenca) : 0), 0);
    const somaLiq = L.reduce((a, l) => a + (l.resultado ? l.resultado.liquido : 0), 0);
    $('loteArquivo').textContent = `Arquivo: ${loteNome} · ${L.length} linha(s)`;
    $('loteResumo').innerHTML = `
      <div><b>${L.length}</b><span>Rescisões lidas</span></div>
      <div class="ok"><b>${n('ok')}</b><span>Conferem</span></div>
      <div class="div"><b>${n('divergente')}</b><span>Divergentes · ${brl(somaDif)}</span></div>
      <div class="err"><b>${n('erro')}</b><span>Com erro de leitura</span></div>
      <div><b>${brl(somaLiq)}</b><span>Líquido calculado (total)</span></div>`;
    const busca = $('loteBusca').value.trim().toLowerCase(), soDiv = $('loteSoDiv').checked;
    const vis = L.filter((l) => (!soDiv || l.status === 'divergente' || l.status === 'erro') && (!busca || (l.identificador + ' ' + l.nome).toLowerCase().includes(busca)));
    let h = '<thead><tr><th>Linha</th><th>Identificador</th><th>Nome</th><th>Tipo</th><th>Admissão</th><th>Desligamento</th><th class="n">Aviso (dias)</th><th class="n">Proventos</th><th class="n">Descontos</th><th class="n">Líquido calculado</th><th class="n">Líquido informado</th><th class="n">Diferença</th><th class="n">Multa FGTS</th><th>Status</th><th>Causa provável</th><th></th></tr></thead><tbody>';
    for (const l of vis) {
      const r = l.resultado;
      h += `<tr><td>${l.linha}</td><td>${esc(l.identificador)}</td><td>${esc(l.nome)}</td>`;
      if (!r) h += `<td colspan="10">—</td><td><span class="tag erro">${ROT.erro}</span></td><td class="diag">${esc(l.erro)}</td><td></td></tr>`;
      else h += `<td>${esc(r.tipoNome)}</td><td>${dataBR(r.admissao)}</td><td>${dataBR(r.desligamento)}</td><td class="n">${r.diasAviso || ''}</td><td class="n">${fmt(r.totalProventos)}</td><td class="n">${fmt(r.totalDescontos)}</td><td class="n"><b>${fmt(r.liquido)}</b></td><td class="n">${l.informado == null ? '' : fmt(l.informado)}</td><td class="n">${l.diferenca == null ? '' : fmt(l.diferenca)}</td><td class="n">${r.multaPerc ? fmt(r.multaFgts) : ''}</td><td><span class="tag ${l.status}">${ROT[l.status]}</span></td><td class="diag">${esc(l.diagnostico || '')}</td><td><button type="button" class="link" data-ver="${l.linha}">Detalhar</button></td></tr>`;
    }
    $('loteGrade').innerHTML = vis.length ? h + '</tbody>' : '<tbody><tr><td style="padding:16px">Nenhuma linha neste filtro.</td></tr></tbody>';
  }

  $('loteGrade').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ver]');
    if (!b || !lote) return;
    const l = lote.linhas.find((x) => x.linha === +b.dataset.ver);
    if (!l || !l.resultado) return;
    const e = l.entrada, r = l.resultado;
    preencher({ tp: e.tipo, a: r.admissao, d: r.desligamento, av: r.aviso, tm: e.terminoPrevisto ? R.iso(R.dt(e.terminoPrevisto)) : '', s: e.salario, m: e.medias || '', v: e.variaveis || '',
      fv: e.feriasVencidas, fd: e.feriasDobro, fa: e.faltas, dp: e.dependentes, ad: e.adiantamento13 || '', fg: e.saldoFgts == null ? '' : e.saldoFgts, o: e.outrosDescontos || '', li: l.informado == null ? '' : l.informado });
    $('rMemoria').open = true;
    $('calculadora').scrollIntoView();
  });

  U.dropzone($('dropzone'), $('inputCsv'), processar);
  $('lTol').addEventListener('change', () => { if (ultimoTexto) processar(ultimoTexto, loteNome); });
  $('loteBusca').addEventListener('input', desenhar);
  $('loteSoDiv').addEventListener('change', desenhar);

  $('btnExemploLote').addEventListener('click', () => {
    // Valores informados montados para mostrar cada tipo de divergência
    const base = [
      ['000201', 'Ana (confere)', '10/03/2021', '15/12/2026', 'SEM_JUSTA', 'INDENIZADO', '4.000,00', '', '', '0', '0', '0', '1', '2.000,00', '', '', ''],
      ['000202', 'Bruno (aviso sem proporcionalidade)', '10/03/2021', '15/12/2026', 'SEM_JUSTA', 'INDENIZADO', '4.000,00', '', '', '0', '0', '0', '1', '2.000,00', '', '', ''],
      ['000203', 'Carla (pedido, aviso descontado)', '10/03/2021', '15/12/2026', 'PEDIDO', 'DESCONTADO', '4.000,00', '', '', '0', '0', '0', '0', '', '', '', ''],
      ['000204', 'Diego (acordo)', '01/01/2020', '30/06/2026', 'ACORDO', 'INDENIZADO', '8.000,00', '', '', '1', '0', '0', '0', '', '40.000,00', '', ''],
      ['000205', 'Elisa (art. 479)', '01/10/2026', '14/11/2026', 'ANTECIPADA_EMPREGADOR', '', '3.000,00', '', '', '0', '0', '0', '0', '', '', '', '29/11/2026'],
      ['000206', 'Fábio (sem projeção do aviso)', '05/02/2019', '20/11/2026', 'SEM_JUSTA', 'INDENIZADO', '6.500,00', '500,00', '', '0', '0', '3', '2', '3.250,00', '', '150,00', ''],
      ['000207', 'Gabi (data inválida)', '31/02/2024', '', 'SEM_JUSTA', '', '2.500,00', '', '', '', '', '', '', '', '', '', '']
    ];
    const cab = 'identificador;nome;admissao;desligamento;tipo;aviso;salario;medias;variaveis_mes;ferias_vencidas;ferias_vencidas_dobro;faltas;dependentes;adiantamento_13;saldo_fgts;outros_descontos;termino_previsto;liquido_informado';
    const preparar = (cols, op) => {
      const t = cols.join(';');
      try {
        const r = R.processarLote(cab + '\n' + t).linhas[0];
        const liq = op ? R.calcular(r.entrada, op).liquido : r.resultado.liquido;
        return t + ';' + fmt(liq);
      } catch (_) { return t + ';'; }
    };
    const linhas = [
      preparar(base[0]), preparar(base[1], { avisoSemProporcional: true }), preparar(base[2]), preparar(base[3]),
      preparar(base[4]), preparar(base[5], { semProjecao: true }), base[6].join(';') + ';'
    ];
    processar(cab + '\n' + linhas.join('\n'), 'exemplo-ficticio.csv');
    $('loteResultado').scrollIntoView({ block: 'start' });
  });

  $('btnExportar').addEventListener('click', () => {
    if (!lote) return;
    const { csvNum: n, csvTxt: q } = U;
    const out = [['linha', 'identificador', 'nome', 'tipo', 'admissao', 'desligamento', 'aviso', 'dias_aviso', 'dias_indenizados', 'data_projetada', 'total_proventos', 'total_descontos', 'liquido_calculado', 'liquido_informado', 'diferenca', 'fgts_mes', 'saldo_fgts', 'multa_fgts', 'prazo_pagamento', 'status', 'causa_provavel', 'verbas']];
    for (const l of lote.linhas) {
      const r = l.resultado;
      out.push([l.linha, q(l.identificador), q(l.nome), r ? q(r.tipoNome) : '', r ? dataBR(r.admissao) : '', r ? dataBR(r.desligamento) : '', r ? r.avisoNome : '',
        r ? r.diasAviso : '', r ? r.diasIndenizados : '', r ? dataBR(r.projecao) : '', r ? n(r.totalProventos) : '', r ? n(r.totalDescontos) : '', r ? n(r.liquido) : '',
        n(l.informado), n(l.diferenca), r ? n(r.fgtsMes) : '', r ? n(r.saldoFgts) : '', r ? n(r.multaFgts) : '', r ? dataBR(r.prazoPagamento) : '', ROT[l.status],
        q(l.diagnostico || l.erro || ''), r ? q([...r.proventos.map((p) => `+${p.desc} ${fmt(p.valor)}`), ...r.descontos.map((d) => `-${d.desc} ${fmt(d.valor)}`)].join(' | ')) : '']);
    }
    U.baixarCSV('conferencia-rescisao-' + new Date().toISOString().slice(0, 10) + '.csv', out);
  });

  // ---------- Início ----------
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.has('s') || h.has('a')) preencher(Object.fromEntries(h.entries()));
  else { c.tipo.value = 'sem_justa'; ajustarCampos(); calcular(); }
  window.addEventListener('hashchange', () => { const q = new URLSearchParams(location.hash.slice(1)); if (q.has('s') || q.has('a')) preencher(Object.fromEntries(q.entries())); });
})();
