/* Calculadora de Horas Extras, DSR e Adicional Noturno · interface */
(function () {
  'use strict';
  const H = window.HorasExtras, I = window.IRRF, U = window.UI;
  const { fmt, brl, esc } = U;
  const $ = (id) => document.getElementById(id);
  const hoje = new Date();
  const compAtual = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0');
  const mesesNome = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const compTxt = (c) => mesesNome[+c.slice(5) - 1] + '/' + c.slice(0, 4);

  const c = { comp: $('cComp'), sal: $('cSal'), div: $('cDiv'), divOutro: $('cDivOutro'), insal: $('cInsal'), peric: $('cPeric'),
    he50: $('cHe50'), he100: $('cHe100'), outroPerc: $('cOutroPerc'), outroHoras: $('cOutroHoras'), not: $('cNot'), red: $('cRed'),
    notPerc: $('cNotPerc'), heNot: $('cHeNot'), fer: $('cFer'), sab: $('cSab'), informado: $('cInformado') };
  U.campoMoeda(c.sal); U.campoMoeda(c.informado);

  const divisor = () => (c.div.value === 'outro' ? +c.divOutro.value || 220 : +c.div.value);
  function entrada() {
    return { competencia: c.comp.value || compAtual, salario: U.lerMoeda(c.sal), divisor: divisor(), insalubridade: +c.insal.value,
      periculosidade: c.peric.checked, he50: c.he50.value, he100: c.he100.value, heOutroPerc: +c.outroPerc.value || 0,
      heOutroHoras: c.outroHoras.value, noturnas: c.not.value, horasReduzidas: c.red.checked, noturnoPerc: c.notPerc.value,
      heNoturnas50: c.heNot.value, feriadosExtra: +c.fer.value || 0, sabadoNaoUtil: c.sab.checked };
  }

  function calcular() {
    $('wDivOutro').hidden = c.div.value !== 'outro';
    const e = entrada();
    const limpar = (msg) => { $('rValor').textContent = 'R$ 0,00'; $('rSub').textContent = msg; ['rStatus', 'rTrct', 'rCards', 'rPassos'].forEach((id) => ($(id).innerHTML = '')); };
    if (!e.salario) return limpar('Preencha o salário');
    let r;
    try { r = H.calcular(e); } catch (err) { return limpar('Atenção: ' + err.message); }
    $('rValor').textContent = brl(r.totalVariaveis);
    $('rSub').textContent = `Valor da hora ${brl(r.valorHora)} · ${compTxt(r.competencia)}: ${r.calendario.uteis} dias úteis, ${r.calendario.repouso} domingos e feriados`;

    const infTxt = c.informado.value.trim();
    if (infTxt && !isNaN(I.num(infTxt))) {
      const inf = I.num(infTxt), dif = I.r2(inf - r.totalVariaveis);
      if (Math.abs(dif) <= 0.05) $('rStatus').innerHTML = `<div class="status ok">✔ Confere: o total da folha (${brl(inf)}) está correto.</div>`;
      else {
        const diag = H.diagnosticar(e, inf, 0.05);
        $('rStatus').innerHTML = `<div class="status div">✖ Diferença de ${brl(Math.abs(dif))}: a folha está ${dif > 0 ? 'maior' : 'menor'} (${brl(inf)}).${diag ? `<small>Causa provável: ${esc(diag)}.</small>` : '<small>Compare verba a verba com o detalhamento abaixo.</small>'}</div>`;
      }
    } else $('rStatus').innerHTML = '';

    const fixos = r.verbas.filter((v) => v.cod === 'peric' || v.cod === 'insal');
    const varis = r.verbas.filter((v) => !(v.cod === 'peric' || v.cod === 'insal'));
    const linha = (v) => `<tr><td>${esc(v.desc)}</td><td class="ref">${esc(v.ref)}</td><td class="v">${fmt(v.valor)}</td></tr>`;
    let h = '';
    if (fixos.length) h += '<tr><th colspan="3">Adicionais fixos (entram no valor da hora)</th></tr>' + fixos.map(linha).join('');
    h += '<tr><th colspan="3">Horas extras, noturno e DSR</th></tr>' + (varis.length ? varis.map(linha).join('') : '<tr><td colspan="3">Nenhuma hora informada.</td></tr>');
    h += `<tr class="total"><td colspan="2">Total de variáveis</td><td class="v">${fmt(r.totalVariaveis)}</td></tr>`;
    h += `<tr class="total"><td colspan="2">Remuneração do mês (salário + adicionais)</td><td class="v">${fmt(r.remuneracao)}</td></tr>`;
    $('rTrct').innerHTML = h;

    const fer = r.calendario.feriadosNacionais.map((f) => `${f.data.slice(8)}/${f.data.slice(5, 7)} ${f.nome}`).join('; ');
    $('rCards').innerHTML = `
      <div>Valor da hora normal<b>${brl(r.valorHora)}</b>${fmt(r.baseHora)} ÷ ${r.divisor}</div>
      <div>Calendário do DSR<b>${r.calendario.uteis} úteis · ${r.calendario.repouso} repouso</b>${r.calendario.domingos} domingos e ${r.calendario.feriados} feriado(s)</div>
      <div>FGTS sobre os adicionais<b>${brl(r.fgts)}</b>8% depositado pela empresa</div>
      <div>Feriados nacionais no mês<b>${r.calendario.feriadosNacionais.length}</b>${esc(fer || 'nenhum')}</div>`;

    const p = [];
    p.push(`Valor da hora: (salário ${fmt(r.salario)}${r.baseHora !== r.salario ? ' + adicionais ' + fmt(r.baseHora - r.salario) : ''}) ÷ ${r.divisor} = <b>${brl(r.valorHora)}</b>.`);
    if (r.grau) p.push(`Insalubridade: salário mínimo ${fmt(r.minimo)} × ${r.grau}% = ${fmt(r.minimo * r.grau / 100)}.`);
    if (r.fatorReducao > 1 && (H.horas(e.noturnas) || H.horas(e.heNoturnas50))) p.push(`Hora noturna reduzida: horas de relógio × 60 ÷ 52,5 (1h de relógio = 1h08min34s noturna).`);
    for (const v of varis) if (v.cod !== 'dsr') p.push(`${esc(v.desc)}: ${esc(v.ref)} → <b>${brl(v.valor)}</b>.`);
    if (r.dsr) p.push(`DSR: ${fmt(r.baseDsr)} ÷ ${r.calendario.uteis} dias úteis × ${r.calendario.repouso} domingos e feriados = <b>${brl(r.dsr)}</b>.`);
    $('rPassos').innerHTML = p.map((x) => `<li>${x}</li>`).join('');
  }
  $('form').addEventListener('input', calcular);
  $('form').addEventListener('change', calcular);

  const CHAVES = { comp: 'c', sal: 's', div: 'd', divOutro: 'do', insal: 'ins', peric: 'pe', he50: 'h50', he100: 'h100', outroPerc: 'op', outroHoras: 'oh',
    not: 'n', red: 'nr', notPerc: 'np', heNot: 'hn', fer: 'f', sab: 'sb', informado: 'ti' };
  const CHECK = ['peric', 'red', 'sab'], PADRAO = { div: '220', divOutro: '220', insal: '0', notPerc: '20', fer: '0' };
  function preencher(v) {
    for (const [campo, k] of Object.entries(CHAVES)) {
      const el = c[campo], val = v[k] == null ? '' : String(v[k]);
      if (CHECK.includes(campo)) el.checked = val === '1';
      else if (campo === 'sal' || campo === 'informado') el.value = val === '' || +val === 0 ? '' : fmt(+val);
      else if (campo === 'comp') el.value = val || compAtual;
      else if (campo === 'div' && val && !['220', '200', '180', '150'].includes(val)) { el.value = 'outro'; c.divOutro.value = val; }
      else el.value = val === '' ? (PADRAO[campo] || '') : val;
    }
    calcular();
  }
  $('btnLimpar').addEventListener('click', () => { preencher({}); history.replaceState(null, '', location.pathname); });
  $('btnImprimir').addEventListener('click', () => { $('rMemoria').open = true; window.print(); });
  $('btnExemploCalc').addEventListener('click', () => { preencher({ c: '2026-12', s: 3300, h50: '10:00' }); $('calculadora').scrollIntoView(); });
  $('btnLink').addEventListener('click', async () => {
    const q = new URLSearchParams();
    for (const [campo, k] of Object.entries(CHAVES)) {
      const el = c[campo];
      if (CHECK.includes(campo)) { if (el.checked) q.set(k, '1'); continue; }
      if (campo === 'div') { q.set(k, String(divisor())); continue; }
      if (campo === 'divOutro') continue;
      if (el.value.trim() && el.value !== (PADRAO[campo] || '')) q.set(k, campo === 'sal' || campo === 'informado' ? U.lerMoeda(el) : el.value);
    }
    history.replaceState(null, '', '#' + q.toString());
    try { await navigator.clipboard.writeText(location.href); $('btnLink').textContent = 'Link copiado ✔'; }
    catch (_) { $('btnLink').textContent = 'Link na barra de endereço'; }
    setTimeout(() => ($('btnLink').textContent = 'Copiar link do cálculo'), 2500);
  });

  // ---------- Lote ----------
  let lote = null, loteNome = '', ultimoTexto = null;
  const ROT = { ok: 'Confere', divergente: 'Divergente', erro: 'Erro na linha', calculado: 'Só cálculo' };
  const valorVerba = (r, cods) => r.verbas.filter((v) => cods.includes(v.cod)).reduce((a, v) => a + v.valor, 0);
  function processar(texto, nome) {
    ultimoTexto = texto; loteNome = nome;
    $('loteResultado').hidden = false;
    try { lote = H.processarLote(texto, { tolerancia: Math.max(0, +$('lTol').value || 0), competencia: $('lComp').value }); }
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
      <div><b>${brl(soma((r) => r.dsr))}</b><span>DSR (total)</span></div><div><b>${brl(soma((r) => r.totalVariaveis))}</b><span>Variáveis calculadas (total)</span></div>`;
    const busca = $('loteBusca').value.trim().toLowerCase(), soDiv = $('loteSoDiv').checked;
    const vis = Ls.filter((l) => (!soDiv || l.status === 'divergente' || l.status === 'erro') && (!busca || (l.identificador + ' ' + l.nome).toLowerCase().includes(busca)));
    let h = '<thead><tr><th>Linha</th><th>Identificador</th><th>Nome</th><th>Comp.</th><th class="n">Valor hora</th><th class="n">Horas extras</th><th class="n">Noturno</th><th class="n">DSR</th><th class="n">Total calculado</th><th class="n">Total informado</th><th class="n">Diferença</th><th>Status</th><th>Causa provável</th><th></th></tr></thead><tbody>';
    for (const l of vis) {
      const r = l.resultado;
      h += `<tr><td>${l.linha}</td><td>${esc(l.identificador)}</td><td>${esc(l.nome)}</td>`;
      if (!r) h += `<td colspan="8">—</td><td><span class="tag erro">${ROT.erro}</span></td><td class="diag">${esc(l.erro)}</td><td></td></tr>`;
      else h += `<td>${r.competencia.slice(5)}/${r.competencia.slice(0, 4)}</td><td class="n">${fmt(r.valorHora)}</td><td class="n">${fmt(valorVerba(r, ['he50', 'he100', 'heout', 'henot']))}</td><td class="n">${fmt(valorVerba(r, ['noturno']))}</td><td class="n">${fmt(r.dsr)}</td><td class="n"><b>${fmt(r.totalVariaveis)}</b></td><td class="n">${l.informado == null ? '' : fmt(l.informado)}</td><td class="n">${l.diferenca == null ? '' : fmt(l.diferenca)}</td><td><span class="tag ${l.status}">${ROT[l.status]}</span></td><td class="diag">${esc(l.diagnostico || '')}</td><td><button type="button" class="link" data-ver="${l.linha}">Detalhar</button></td></tr>`;
    }
    $('loteGrade').innerHTML = vis.length ? h + '</tbody>' : '<tbody><tr><td style="padding:16px">Nenhuma linha neste filtro.</td></tr></tbody>';
  }
  $('loteGrade').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ver]');
    if (!b || !lote) return;
    const l = lote.linhas.find((x) => x.linha === +b.dataset.ver);
    if (!l || !l.resultado) return;
    const e = l.entrada;
    preencher({ c: l.resultado.competencia, s: e.salario, d: e.divisor, ins: e.insalubridade, pe: e.periculosidade ? '1' : '', h50: e.he50, h100: e.he100,
      op: e.heOutroPerc || '', oh: e.heOutroHoras, n: e.noturnas, np: e.noturnoPerc == null ? '' : e.noturnoPerc, hn: e.heNoturnas50, f: e.feriadosExtra,
      ti: l.informado == null ? '' : l.informado });
    $('rMemoria').open = true;
    $('calculadora').scrollIntoView();
  });
  U.dropzone($('dropzone'), $('inputCsv'), processar);
  ['lTol', 'lComp'].forEach((id) => $(id).addEventListener('change', () => { if (ultimoTexto) processar(ultimoTexto, loteNome); }));
  $('loteBusca').addEventListener('input', desenhar);
  $('loteSoDiv').addEventListener('change', desenhar);

  const CAB = 'identificador;nome;competencia;salario;divisor;he50;he100;he_outro_perc;he_outro_horas;noturnas;noturno_perc;he_noturnas50;periculosidade;insalubridade;feriados_extra;total_informado';
  $('btnExemploLote').addEventListener('click', () => {
    const base = [
      ['000601', 'Ana (confere)', '12/2026', '3.300,00', '220', '10:00', '', '', '', '', '', '', 'N', '0', '0'],
      ['000602', 'Bruno (sem DSR)', '12/2026', '2.800,00', '220', '12:30', '8:00', '', '', '', '', '', 'N', '0', '0'],
      ['000603', 'Carla (divisor 200)', '12/2026', '4.000,00', '220', '6:00', '', '', '', '', '', '', 'N', '0', '0'],
      ['000604', 'Diego (noturno sem redução)', '12/2026', '2.600,00', '220', '', '', '', '', '70:00', '20', '', 'N', '0', '0'],
      ['000605', 'Elisa (periculosidade fora da hora)', '12/2026', '3.500,00', '220', '15:00', '', '', '', '', '', '', 'S', '0', '0'],
      ['000606', 'Fábio (horas inválidas)', '12/2026', '2.000,00', '220', '7:75', '', '', '', '', '', '', 'N', '0', '0']
    ];
    const ops = [null, { semDsr: true }, { divisor: 200 }, { semReducaoNoturna: true }, { semAdicionaisNaBase: true }, null];
    const linhas = base.map((cols, i) => {
      const t = cols.join(';');
      try {
        const r = H.processarLote(CAB + '\n' + t + ';').linhas[0];
        return t + ';' + fmt(H.calcular(r.entrada, ops[i] || undefined).totalVariaveis);
      } catch (_) { return t + ';'; }
    });
    processar(CAB + '\n' + linhas.join('\n'), 'exemplo-ficticio.csv');
    $('loteResultado').scrollIntoView({ block: 'start' });
  });

  $('btnExportar').addEventListener('click', () => {
    if (!lote) return;
    const { csvNum: n, csvTxt: q } = U;
    const out = [['linha', 'identificador', 'nome', 'competencia', 'valor_hora', 'horas_extras', 'adicional_noturno', 'dias_uteis', 'domingos_feriados', 'dsr', 'total_calculado', 'total_informado', 'diferenca', 'status', 'causa_provavel']];
    for (const l of lote.linhas) {
      const r = l.resultado;
      out.push(r ? [l.linha, q(l.identificador), q(l.nome), r.competencia.slice(5) + '/' + r.competencia.slice(0, 4), n(r.valorHora), n(valorVerba(r, ['he50', 'he100', 'heout', 'henot'])), n(valorVerba(r, ['noturno'])), r.calendario.uteis, r.calendario.repouso, n(r.dsr), n(r.totalVariaveis), n(l.informado), n(l.diferenca), ROT[l.status], q(l.diagnostico || '')]
        : [l.linha, q(l.identificador), q(l.nome), '', '', '', '', '', '', '', '', '', '', ROT.erro, q(l.erro)]);
    }
    U.baixarCSV('conferencia-horas-extras-' + new Date().toISOString().slice(0, 10) + '.csv', out);
  });

  // ---------- Início ----------
  $('lComp').value = compAtual;
  const lerHash = () => { const q = new URLSearchParams(location.hash.slice(1)); if (q.has('s')) { preencher(Object.fromEntries(q.entries())); return true; } return false; };
  if (!lerHash()) { c.comp.value = compAtual; calcular(); }
  window.addEventListener('hashchange', lerHash);
})();
