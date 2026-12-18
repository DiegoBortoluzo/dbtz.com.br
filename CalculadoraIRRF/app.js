/* Calculadora IRRF · interface */
(function () {
  'use strict';
  const I = window.IRRF;
  const $ = (id) => document.getElementById(id);
  const fmt = (v) => (v == null || isNaN(v) ? '' : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const brl = (v) => 'R$ ' + fmt(v);
  const pct = (v) => (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const compBR = (c) => c ? c.slice(5, 7) + '/' + c.slice(0, 4) : '';
  const hoje = new Date();
  const compAtual = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0');

  // ---------- Calculadora ----------
  const campos = { comp: $('cComp'), bruto: $('cBruto'), inss: $('cInss'), inssAuto: $('cInssAuto'), dep: $('cDep'), pensao: $('cPensao'), prev: $('cPrev'), modo: $('cModo'), informado: $('cInformado') };
  const moedas = [campos.bruto, campos.inss, campos.pensao, campos.prev, campos.informado];
  const tipoSel = () => (document.querySelector('input[name=tipo]:checked') || {}).value || 'mensal';
  const lerMoeda = (el) => { const n = I.num(el.value); return isNaN(n) ? 0 : n; };

  moedas.forEach((el) => el.addEventListener('blur', () => { if (el.value.trim()) { const n = I.num(el.value); if (!isNaN(n)) el.value = fmt(n); } }));

  function entrada() {
    return {
      competencia: campos.comp.value || compAtual,
      tipo: tipoSel(),
      bruto: lerMoeda(campos.bruto),
      inss: campos.inssAuto.checked ? null : lerMoeda(campos.inss),
      dependentes: +campos.dep.value || 0,
      pensao: lerMoeda(campos.pensao),
      previdencia: lerMoeda(campos.prev),
      modo: campos.modo.value
    };
  }

  function linha(rot, val, cls) { return `<tr class="${cls || ''}"><td>${rot}</td><td>${val}</td></tr>`; }

  function calcular() {
    const e = entrada();
    const tipoNome = { mensal: 'IRRF a reter no mês', '13': 'IRRF do 13º salário', ferias: 'IRRF das férias' }[e.tipo];
    $('rRotulo').textContent = tipoNome;
    $('ajudaBruto').textContent = e.tipo === '13'
      ? 'Valor integral do 13º salário (1ª + 2ª parcela, com médias), antes dos descontos.'
      : e.tipo === 'ferias' ? 'Férias + 1/3 constitucional (sem abono pecuniário, que é isento).'
      : 'Salário e demais verbas sujeitas ao IR no mês (horas extras, adicionais, comissões…), antes dos descontos.';
    let r;
    try { r = I.calcular(e); } catch (err) {
      $('rValor').textContent = '—'; $('rEfetiva').textContent = err.message;
      ['rStatus', 'rLinhas', 'rComparativo', 'rPassos'].forEach((id) => ($(id).innerHTML = '')); $('rTabela').textContent = '';
      return;
    }
    if (campos.inssAuto.checked) campos.inss.value = fmt(r.inss);
    $('rValor').textContent = brl(r.irrf);
    $('rEfetiva').textContent = r.bruto > 0
      ? `Alíquota efetiva: ${pct(r.aliqEfetiva)} · alíquota da faixa: ${r.aliq ? pct(r.aliq) : 'isento'}`
      : 'Preencha os rendimentos tributáveis';

    // Conferência
    const infTxt = campos.informado.value.trim();
    if (infTxt && !isNaN(I.num(infTxt))) {
      const inf = I.num(infTxt);
      const dif = I.r2(inf - r.irrf);
      if (Math.abs(dif) <= 0.01) $('rStatus').innerHTML = `<div class="status ok">✔ Confere: o IRRF da folha (${brl(inf)}) está correto.</div>`;
      else {
        const diag = I.diagnosticar(e, inf, 0.01);
        $('rStatus').innerHTML = `<div class="status div">✖ Diferença de ${brl(Math.abs(dif))}: a folha reteve ${dif > 0 ? 'a mais' : 'a menos'} (${brl(inf)}).${diag ? `<small>Causa provável: ${esc(diag)}.</small>` : '<small>Confira se os rendimentos tributáveis e as deduções informadas são os mesmos usados pela folha.</small>'}</div>`;
      }
    } else $('rStatus').innerHTML = '';

    const t = r.tabela;
    let h = linha('Rendimentos tributáveis', brl(r.bruto));
    if (r.usaSimplificado) {
      h += linha('(−) Desconto simplificado', brl(r.simplificado));
    } else {
      h += linha(`(−) INSS${r.inssCalc ? ' (tabela)' : ''}`, brl(r.inss), 'sub');
      if (r.dependentes) h += linha(`(−) ${r.dependentes} dependente(s) × ${fmt(t.dependente)}`, brl(r.dedDep), 'sub');
      if (r.pensao) h += linha('(−) Pensão alimentícia', brl(r.pensao), 'sub');
      if (r.previdencia) h += linha('(−) Previdência privada', brl(r.previdencia), 'sub');
      h += linha('(−) Deduções legais', brl(r.legais));
    }
    h += linha('= Base de cálculo', brl(r.base));
    h += linha(r.aliq ? `Imposto pela tabela (${pct(r.aliq)} − ${fmt(r.parcela)})` : 'Imposto pela tabela (faixa isenta)', brl(r.imposto));
    if (t.reducao) h += linha('(−) Redução Lei 15.270/2025', brl(r.reducao), 'red');
    h += linha(tipoNome, brl(r.irrf), 'total');
    h += linha('Líquido estimado (rendimentos − INSS − pensão − previdência − IRRF)', brl(r.liquido), 'sub');
    $('rLinhas').innerHTML = h;

    const a = r.alternativa;
    const card = (nome, ded, irrf, usado) => `<div class="${usado ? 'usado' : ''}">${nome}${usado ? ' · usado' : ''}<b>${brl(irrf)}</b>dedução de ${brl(ded)}</div>`;
    $('rComparativo').innerHTML = r.usaSimplificado
      ? card('Desconto simplificado', r.simplificado, r.irrf, true) + card('Deduções legais', r.legais, a.irrf, false)
      : card('Deduções legais', r.legais, r.irrf, true) + card('Desconto simplificado', r.simplificado, a.irrf, false);

    // Memória de cálculo
    const p = [];
    if (r.inssCalc) {
      p.push(`INSS pela tabela progressiva (${esc(r.inssCalc.tabela)}): ` + r.inssCalc.detalhe.map((d) => `<code>${fmt(d.parte)} × ${pct(d.aliq)} = ${fmt(d.valor)}</code>`).join(' + ') + ` = <b>${brl(r.inss)}</b>${r.inssCalc.limitado ? ' (limitado ao teto)' : ''}.`);
    } else p.push(`INSS informado: <b>${brl(r.inss)}</b>.`);
    p.push(`Deduções legais: <code>${fmt(r.inss)} + ${r.dependentes} × ${fmt(t.dependente)} + ${fmt(r.pensao)} + ${fmt(r.previdencia)} = ${fmt(r.legais)}</code>.`);
    p.push(campos.modo.value === 'auto'
      ? `Desconto simplificado de ${brl(r.simplificado)} ${r.usaSimplificado ? 'é maior que' : 'não supera'} as deduções legais: usa-se ${r.usaSimplificado ? 'o simplificado' : 'as deduções legais'}.`
      : `Forma de dedução forçada: ${r.usaSimplificado ? 'desconto simplificado' : 'deduções legais'}.`);
    p.push(`Base de cálculo: <code>${fmt(r.bruto)} − ${fmt(r.deducao)} = ${fmt(r.base)}</code>.`);
    p.push(r.aliq ? `Faixa ${r.faixa.indice + 1}: <code>${fmt(r.base)} × ${pct(r.aliq)} − ${fmt(r.parcela)} = ${fmt(r.imposto)}</code>.` : 'Base na faixa isenta: imposto zero.');
    if (t.reducao) {
      const red = t.reducao;
      p.push(r.bruto <= red.ate
        ? `Rendimentos até ${brl(red.ate)}: redução de até ${brl(red.max)}, limitada ao imposto = <b>${brl(r.reducao)}</b>.`
        : r.bruto <= red.parcialAte
          ? `Redução parcial: <code>${fmt(red.a)} − ${String(red.b).replace('.', ',')} × ${fmt(r.bruto)}</code>, limitada ao imposto = <b>${brl(r.reducao)}</b>.`
          : `Rendimentos acima de ${brl(red.parcialAte)}: sem redução.`);
    }
    p.push(`${tipoNome}: <b>${brl(r.irrf)}</b>.`);
    $('rPassos').innerHTML = p.map((x) => `<li>${x}</li>`).join('');
    $('rTabela').textContent = `Competência ${compBR(r.competencia)} · tabela: ${t.nome}.`;
  }

  function aoMudar() { calcular(); }
  document.getElementById('form').addEventListener('input', aoMudar);
  document.getElementById('form').addEventListener('change', aoMudar);
  campos.inssAuto.addEventListener('change', () => {
    campos.inss.disabled = campos.inssAuto.checked;
    if (!campos.inssAuto.checked) campos.inss.focus();
    calcular();
  });
  document.querySelectorAll('[data-dep]').forEach((b) => b.addEventListener('click', () => {
    campos.dep.value = Math.max(0, (+campos.dep.value || 0) + +b.dataset.dep);
    calcular();
  }));

  function preencher(v) {
    campos.comp.value = v.c || compAtual;
    const tr = document.querySelector(`input[name=tipo][value="${v.t || 'mensal'}"]`);
    if (tr) tr.checked = true;
    campos.bruto.value = v.b ? fmt(+v.b) : '';
    const auto = v.i === undefined || v.i === '' || v.i === null;
    campos.inssAuto.checked = auto; campos.inss.disabled = auto;
    campos.inss.value = auto ? '' : fmt(+v.i);
    campos.dep.value = +v.d || 0;
    campos.pensao.value = +v.p ? fmt(+v.p) : '';
    campos.prev.value = +v.pp ? fmt(+v.pp) : '';
    campos.modo.value = ['auto', 'simplificado', 'legal'].includes(v.m) ? v.m : 'auto';
    campos.informado.value = v.f !== undefined && v.f !== '' && v.f !== null ? fmt(+v.f) : '';
    calcular();
  }

  $('btnLimpar').addEventListener('click', () => { preencher({}); history.replaceState(null, '', location.pathname); campos.bruto.focus(); });
  $('btnImprimir').addEventListener('click', () => { $('rMemoria').open = true; window.print(); });
  $('btnExemploCalc').addEventListener('click', () => {
    preencher({ c: '2026-12', t: 'mensal', b: 6500, d: 1 });
    document.getElementById('calculadora').scrollIntoView();
  });
  $('btnLink').addEventListener('click', async () => {
    const e = entrada();
    const q = new URLSearchParams({ c: e.competencia, t: e.tipo, b: e.bruto, d: e.dependentes, m: e.modo });
    if (e.inss !== null) q.set('i', e.inss);
    if (e.pensao) q.set('p', e.pensao);
    if (e.previdencia) q.set('pp', e.previdencia);
    if (campos.informado.value.trim()) q.set('f', lerMoeda(campos.informado));
    const url = location.origin + location.pathname + '#' + q.toString();
    history.replaceState(null, '', '#' + q.toString());
    try { await navigator.clipboard.writeText(url); $('btnLink').textContent = 'Link copiado ✔'; }
    catch (_) { $('btnLink').textContent = 'Link na barra de endereço'; }
    setTimeout(() => ($('btnLink').textContent = 'Copiar link do cálculo'), 2500);
  });

  // ---------- Lote ----------
  let lote = null, loteNome = '';
  const ROT_STATUS = { ok: 'Confere', divergente: 'Divergente', erro: 'Erro na linha', calculado: 'Só cálculo' };

  let ultimoTexto = null;
  function processar(texto, nome) {
    loteNome = nome;
    ultimoTexto = texto;
    const tol = Math.max(0, +$('lTol').value || 0);
    try {
      lote = I.processarLote(texto, { tolerancia: tol, modo: $('lModo').value, competencia: $('lComp').value });
    } catch (err) {
      lote = null;
      $('loteResultado').hidden = false;
      $('loteArquivo').textContent = nome;
      $('loteResumo').innerHTML = `<div class="err" style="grid-column:1/-1"><b>Não foi possível ler o arquivo</b><span>${esc(err.message)}</span></div>`;
      $('loteGrade').innerHTML = '';
      return;
    }
    desenharLote();
  }

  function desenharLote() {
    if (!lote) return;
    const L = lote.linhas;
    const cont = (s) => L.filter((l) => l.status === s).length;
    const somaDif = L.reduce((a, l) => a + (l.status === 'divergente' ? Math.abs(l.diferenca) : 0), 0);
    const somaIr = L.reduce((a, l) => a + (l.resultado ? l.resultado.irrf : 0), 0);
    $('loteResultado').hidden = false;
    $('loteArquivo').textContent = `Arquivo: ${loteNome} · ${L.length} linha(s)`;
    $('loteResumo').innerHTML = `
      <div><b>${L.length}</b><span>Linhas lidas</span></div>
      <div class="ok"><b>${cont('ok')}</b><span>Conferem</span></div>
      <div class="div"><b>${cont('divergente')}</b><span>Divergentes · ${brl(somaDif)}</span></div>
      <div class="err"><b>${cont('erro')}</b><span>Com erro de leitura</span></div>
      <div><b>${brl(somaIr)}</b><span>IRRF calculado (total)</span></div>`;
    const busca = $('loteBusca').value.trim().toLowerCase();
    const soDiv = $('loteSoDiv').checked;
    const vis = L.filter((l) => (!soDiv || l.status === 'divergente' || l.status === 'erro')
      && (!busca || (l.identificador + ' ' + l.nome).toLowerCase().includes(busca)));
    let h = `<thead><tr><th>Linha</th><th>Identificador</th><th>Nome</th><th>Comp.</th><th>Tipo</th><th class="n">Rendimentos</th><th class="n">INSS</th><th>Dedução</th><th class="n">Base</th><th class="n">Imposto</th><th class="n">Redução</th><th class="n">IRRF calculado</th><th class="n">IRRF informado</th><th class="n">Diferença</th><th>Status</th><th>Causa provável</th><th></th></tr></thead><tbody>`;
    for (const l of vis) {
      const r = l.resultado;
      h += `<tr><td>${l.linha}</td><td>${esc(l.identificador)}</td><td>${esc(l.nome)}</td>`;
      if (!r) h += `<td colspan="11">—</td><td><span class="tag erro">${ROT_STATUS.erro}</span></td><td class="diag">${esc(l.erro)}</td><td></td></tr>`;
      else h += `<td>${compBR(r.competencia)}</td><td>${esc(I.TIPOS[r.tipo])}</td><td class="n">${fmt(r.bruto)}</td><td class="n">${fmt(r.inss)}</td><td>${r.usaSimplificado ? 'Simplificado' : 'Legais'}</td><td class="n">${fmt(r.base)}</td><td class="n">${fmt(r.imposto)}</td><td class="n">${fmt(r.reducao)}</td><td class="n"><b>${fmt(r.irrf)}</b></td><td class="n">${l.informado == null ? '' : fmt(l.informado)}</td><td class="n">${l.diferenca == null ? '' : fmt(l.diferenca)}</td><td><span class="tag ${l.status}">${ROT_STATUS[l.status]}</span></td><td class="diag">${esc(l.diagnostico || '')}</td><td><button type="button" class="link" data-ver="${l.linha}">Detalhar</button></td></tr>`;
    }
    h += '</tbody>';
    $('loteGrade').innerHTML = vis.length ? h : '<tbody><tr><td style="padding:16px">Nenhuma linha neste filtro.</td></tr></tbody>';
  }

  $('loteGrade').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-ver]');
    if (!b || !lote) return;
    const l = lote.linhas.find((x) => x.linha === +b.dataset.ver);
    if (!l || !l.entrada) return;
    const e = l.entrada;
    preencher({ c: I.competencia(e.competencia), t: e.tipo, b: e.bruto, i: e.inss === null ? '' : e.inss, d: e.dependentes, p: e.pensao, pp: e.previdencia, m: e.modo, f: l.informado == null ? '' : l.informado });
    $('rMemoria').open = true;
    document.getElementById('calculadora').scrollIntoView();
  });

  function lerArquivo(arq) {
    if (!arq) return;
    const fr = new FileReader();
    fr.onload = () => {
      let txt = fr.result;
      // Arquivos salvos pelo Excel em ANSI: relê como Windows-1252 se vier com caracteres inválidos
      if (txt.includes('�')) {
        const fr2 = new FileReader();
        fr2.onload = () => processar(fr2.result, arq.name);
        fr2.readAsText(arq, 'windows-1252');
      } else processar(txt, arq.name);
    };
    fr.readAsText(arq, 'utf-8');
  }

  const dz = $('dropzone');
  $('inputCsv').addEventListener('change', (e) => { lerArquivo(e.target.files[0]); e.target.value = ''; });
  ['dragenter', 'dragover'].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.add('sobre'); }));
  ['dragleave', 'drop'].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.remove('sobre'); }));
  dz.addEventListener('drop', (e) => lerArquivo(e.dataTransfer.files[0]));

  ['lTol', 'lModo', 'lComp'].forEach((id) => $(id).addEventListener('change', () => { if (ultimoTexto) processar(ultimoTexto, loteNome); }));
  $('loteBusca').addEventListener('input', desenharLote);
  $('loteSoDiv').addEventListener('change', desenharLote);

  $('btnExemploLote').addEventListener('click', () => {
    const c = '12/2026';
    const ex = [
      'identificador;nome;competencia;tipo;rendimentos_tributaveis;inss;dependentes;pensao_alimenticia;previdencia_privada;irrf_informado',
      `000101;Ana (isenta pela redução);${c};MENSAL;4.800,00;;0;;;0,00`,
      `000102;Bruno (sem a redução aplicada);${c};MENSAL;6.500,00;;1;;;630,97`,
      `000103;Carla (confere);${c};MENSAL;12.000,00;;2;;500,00;1.877,77`,
      `000104;Diego (dependente a mais na folha);${c};MENSAL;9.500,00;;1;;;1.327,77`,
      `000105;Elisa (13º salário);${c};13;9.000,00;;0;;;1.294,55`,
      `000106;Fábio (INSS informado diferente);${c};MENSAL;5.800,00;500,00;0;;;311,17`,
      `000107;Gabi (valor inválido);${c};MENSAL;abc;;0;;;`
    ].join('\n');
    processar(ex, 'exemplo-ficticio.csv');
    $('loteResultado').scrollIntoView({ block: 'start' });
  });

  $('btnExportar').addEventListener('click', () => {
    if (!lote) return;
    const n = (v) => (v == null || isNaN(v) ? '' : fmt(v).replace(/\./g, ''));
    const q = (s) => { s = String(s == null ? '' : s); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const cab = ['linha', 'identificador', 'nome', 'competencia', 'tipo', 'rendimentos_tributaveis', 'inss', 'dependentes', 'pensao_alimenticia', 'previdencia_privada', 'deducao_usada', 'valor_deducao', 'base_calculo', 'aliquota', 'parcela_deduzir', 'imposto_tabela', 'reducao_lei_15270', 'irrf_calculado', 'irrf_informado', 'diferenca', 'status', 'causa_provavel'];
    const linhas = [cab.join(';')];
    for (const l of lote.linhas) {
      const r = l.resultado;
      linhas.push([l.linha, q(l.identificador), q(l.nome),
        r ? compBR(r.competencia) : '', r ? I.TIPOS[r.tipo] : '', r ? n(r.bruto) : '', r ? n(r.inss) : '', r ? r.dependentes : '',
        r ? n(r.pensao) : '', r ? n(r.previdencia) : '', r ? (r.usaSimplificado ? 'Simplificado' : 'Legais') : '', r ? n(r.deducao) : '',
        r ? n(r.base) : '', r ? n(r.aliq * 100) : '', r ? n(r.parcela) : '', r ? n(r.imposto) : '', r ? n(r.reducao) : '', r ? n(r.irrf) : '',
        n(l.informado), n(l.diferenca), ROT_STATUS[l.status], q(l.diagnostico || l.erro || '')].join(';'));
    }
    const blob = new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'conferencia-irrf-' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  // ---------- Início ----------
  campos.comp.value = compAtual;
  campos.comp.max = compAtual.slice(0, 4) + '-12';
  $('lComp').value = compAtual;
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.has('b')) preencher(Object.fromEntries(h.entries()));
  else calcular();
  window.addEventListener('hashchange', () => { const q = new URLSearchParams(location.hash.slice(1)); if (q.has('b')) preencher(Object.fromEntries(q.entries())); });
})();
