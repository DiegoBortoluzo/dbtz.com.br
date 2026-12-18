/* Consulta da Tabela 03 do eSocial · interface */
(function () {
  'use strict';
  const R = window.Rubricas, U = window.UI;
  const { esc } = U;
  const $ = (id) => document.getElementById(id);
  const brData = (s) => (s ? s.split('-').reverse().join('/') : '');

  $('bGrupo').innerHTML += R.GRUPOS.map(([p, n]) => `<option value="${p}">${p}xx · ${esc(n)}</option>`).join('');

  function destacar(txt, termo) {
    const ps = String(termo || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[\s,;/-]+/).filter((p) => p.length > 2 && !/^\d+$/.test(p));
    const chars = [...String(txt)];
    if (!ps.length) return esc(txt);
    // marca os trechos no texto original, comparando caractere a caractere sem acentos
    const semAc = chars.map((ch) => ch.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().slice(0, 1) || ch).join('');
    const marcas = new Array(chars.length).fill(false);
    for (const p of ps) { const raiz = p.length > 3 && p.endsWith('s') ? p.slice(0, -1) : p; let i = semAc.indexOf(raiz); while (i >= 0) { for (let k = i; k < i + raiz.length; k++) marcas[k] = true; i = semAc.indexOf(raiz, i + 1); } }
    let out = '', aberto = false;
    for (let k = 0; k < chars.length; k++) { if (marcas[k] && !aberto) { out += '<mark>'; aberto = true; } if (!marcas[k] && aberto) { out += '</mark>'; aberto = false; } out += esc(chars[k]); }
    return out + (aberto ? '</mark>' : '');
  }

  const LIMITE = 60;
  function consultar() {
    const termo = $('bTermo').value;
    const lst = R.buscar(termo, { grupo: $('bGrupo').value, encerradas: $('bEnc').checked, exclusivaSegurado: $('bSeg').checked });
    $('bContagem').textContent = lst.length ? `${lst.length} natureza(s)${lst.length > LIMITE ? ` · mostrando as ${LIMITE} primeiras, refine a busca` : ''}` : '';
    $('bResultado').innerHTML = lst.length ? lst.slice(0, LIMITE).map((r) => `
      <div class="nat"><div class="cod"><a href="#n${r.c}${r.f ? '-' + r.f.replace(/-/g, '') : ''}" title="Ver na tabela completa">${r.c}</a></div>
        <div><h3>${destacar(r.n, termo)} ${r.vigente ? '' : `<span class="tag enc">encerrada em ${brData(r.f)}</span>`}</h3>
        <p>${destacar(r.d, termo)}</p>
        <div class="meta"><span>Grupo: <b>${esc(r.grupo)}</b></span><span>Vigência: <b>${brData(r.i)}${r.f ? ' a ' + brData(r.f) : ' em diante'}</b></span><span>INSS 15/16: <b>${r.s ? 'aceita' : 'não aceita'}</b></span></div></div></div>`).join('')
      : '<p>Nenhuma natureza encontrada. Tente outra palavra ou inclua as encerradas.</p>';
  }
  ['bTermo', 'bGrupo', 'bEnc', 'bSeg'].forEach((id) => $(id).addEventListener(id === 'bTermo' ? 'input' : 'change', () => { consultar(); salvarHash(); }));
  function salvarHash() {
    const q = new URLSearchParams();
    if ($('bTermo').value.trim()) q.set('q', $('bTermo').value.trim());
    if ($('bGrupo').value) q.set('g', $('bGrupo').value);
    history.replaceState(null, '', q.toString() ? '#' + q.toString() : location.pathname);
  }

  // ---------- Lote ----------
  let lote = null, loteNome = '';
  const ROT = { ok: 'Sem problemas', alerta: 'Alerta', erro: 'Erro' };
  const TAG = { ok: 'ok', alerta: 'calculado', erro: 'erro' };
  function processar(texto, nome) {
    loteNome = nome;
    $('loteResultado').hidden = false;
    try { lote = R.processarLote(texto); }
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
    $('loteArquivo').textContent = `Arquivo: ${loteNome} · ${Ls.length} rubrica(s)`;
    $('loteResumo').innerHTML = `<div><b>${Ls.length}</b><span>Rubricas</span></div><div class="ok"><b>${n('ok')}</b><span>Sem problemas</span></div>
      <div class="div"><b>${n('alerta')}</b><span>Com alerta</span></div><div class="err"><b>${n('erro')}</b><span>Com erro</span></div>`;
    const busca = $('loteBusca').value.trim().toLowerCase(), so = $('loteSoDiv').checked;
    const vis = Ls.filter((l) => (!so || l.status !== 'ok') && (!busca || (l.codigo + ' ' + l.descricao + ' ' + l.entrada.natureza).toLowerCase().includes(busca)));
    let h = '<thead><tr><th>Linha</th><th>Rubrica</th><th>Descrição</th><th>Natureza</th><th>Tipo</th><th>INSS</th><th>IRRF</th><th>FGTS</th><th>Status</th><th>Apontamentos</th></tr></thead><tbody>';
    for (const l of vis) {
      const e = l.entrada;
      const ap = [...l.erros.map((x) => `<li class="e">${esc(x)}</li>`), ...l.alertas.map((x) => `<li class="a">${esc(x)}</li>`)].join('');
      h += `<tr><td>${l.linha}</td><td>${esc(l.codigo)}</td><td>${esc(l.descricao)}</td><td title="${esc(l.nat ? l.nat.n : '')}">${esc(e.natureza)}${l.nat ? `<br><small>${esc(l.nat.n)}</small>` : ''}</td><td>${esc(e.tipo)}</td><td>${esc(e.codIncCP)}</td><td>${esc(e.codIncIRRF)}</td><td>${esc(e.codIncFGTS)}</td>
        <td><span class="tag ${TAG[l.status]}">${ROT[l.status]}</span></td><td class="diag">${ap ? `<ul class="val-erros">${ap}</ul>` : ''}</td></tr>`;
    }
    $('loteGrade').innerHTML = vis.length ? h + '</tbody>' : '<tbody><tr><td style="padding:16px">Nenhuma linha neste filtro.</td></tr></tbody>';
  }
  U.dropzone($('dropzone'), $('inputCsv'), processar);
  $('loteBusca').addEventListener('input', desenhar);
  $('loteSoDiv').addEventListener('change', desenhar);

  $('btnExemploLote').addEventListener('click', () => {
    const t = ['codigo_rubrica;descricao;natureza;tipo;cod_inc_cp;cod_inc_irrf;cod_inc_fgts;inicio_validade',
      '001;Salário mensal;1000;1;11;11;11;',
      '010;Horas extras 50%;1003;1;11;11;11;',
      '020;DSR sobre horas extras;1002;1;11;11;11;',
      '030;Terço de férias;1017;1;15;13;00;',
      '040;Salário base com INSS do segurado;1000;1;15;11;11;',
      '050;Desconto eConsignado;9253;2;00;9;00;',
      '060;Plano de saúde;9219;2;00;9;00;',
      '070;Vale-transporte (desconto);9216;2;00;9;00;',
      '080;Adicional noturno;1205;1;11;11;11;',
      '090;Verba com natureza inexistente;1999;1;11;11;11;'].join('\n');
    processar(t, 'exemplo-ficticio.csv');
    $('loteResultado').scrollIntoView({ block: 'start' });
  });
  $('btnExportar').addEventListener('click', () => {
    if (!lote) return;
    const q = U.csvTxt;
    const out = [['linha', 'codigo_rubrica', 'descricao', 'natureza', 'nome_natureza', 'tipo', 'cod_inc_cp', 'cod_inc_irrf', 'cod_inc_fgts', 'status', 'erros', 'alertas']];
    for (const l of lote.linhas) {
      const e = l.entrada;
      out.push([l.linha, q(l.codigo), q(l.descricao), q(e.natureza), q(l.nat ? l.nat.n : ''), q(e.tipo), q(e.codIncCP), q(e.codIncIRRF), q(e.codIncFGTS), ROT[l.status], q(l.erros.join(' | ')), q(l.alertas.join(' | '))]);
    }
    U.baixarCSV('validacao-rubricas-' + new Date().toISOString().slice(0, 10) + '.csv', out);
  });

  // ---------- Início ----------
  const h0 = new URLSearchParams(location.hash.slice(1));
  if (h0.has('q')) $('bTermo').value = h0.get('q');
  if (h0.has('g')) $('bGrupo').value = h0.get('g');
  consultar();
})();
