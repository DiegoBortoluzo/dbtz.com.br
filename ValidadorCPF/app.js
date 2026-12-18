/* Validador de CPF, PIS e CNPJ · interface */
(function () {
  'use strict';
  const D = window.Documentos, U = window.UI;
  const { esc } = U;
  const $ = (id) => document.getElementById(id);

  // ---------- Situação cadastral do CNPJ (dados abertos da Receita, via BrasilAPI) ----------
  // Só o número do CNPJ é enviado, e só quando o usuário pede. CPF e PIS nunca saem do navegador.
  const API_CNPJ = 'https://brasilapi.com.br/api/cnpj/v1/';
  const cnpjCache = new Map(); // número -> { estado: 'ok' | 'nao' | 'erro', situacao, data, motivo, razao, municipio, uf }
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const dataBR = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s.split('-').reverse().join('/') : '');

  async function consultarCnpj(num) {
    for (let t = 1; t <= 4; t++) {
      let r;
      try { r = await fetch(API_CNPJ + encodeURIComponent(num)); } catch (e) { await espera(1500 * t); continue; }
      if (r.ok) {
        const d = await r.json();
        return { estado: 'ok', situacao: (d.descricao_situacao_cadastral || '').toUpperCase(), data: dataBR(d.data_situacao_cadastral),
          motivo: d.descricao_motivo_situacao_cadastral && d.descricao_motivo_situacao_cadastral !== 'SEM MOTIVO' ? d.descricao_motivo_situacao_cadastral : '',
          razao: d.razao_social || '', municipio: d.municipio || '', uf: d.uf || '' };
      }
      if (r.status === 404 || r.status === 400) return { estado: 'nao' };
      if (r.status === 429 || r.status >= 500) { await espera(3000 * t); continue; }
      return { estado: 'erro' };
    }
    return { estado: 'erro' };
  }

  // Alerta a mostrar para um CNPJ já consultado (vazio quando está ativo ou ainda não foi consultado)
  function alertaCnpj(num) {
    const c = cnpjCache.get(num);
    if (!c) return '';
    if (c.estado === 'nao') return 'CNPJ não encontrado na base pública da Receita (a base é atualizada mensalmente; um CNPJ aberto há poucos dias pode ainda não constar)';
    if (c.estado === 'ok' && c.situacao !== 'ATIVA') return `CNPJ ${c.situacao || 'sem situação'} na Receita${c.data ? ' desde ' + c.data : ''}${c.motivo ? ' (' + c.motivo.toLowerCase() + ')' : ''}`;
    return '';
  }
  function htmlCnpj(num) {
    const c = cnpjCache.get(num);
    if (!c) return '';
    if (c.estado === 'erro') return '<br><small class="rf rf-erro">Receita: sem resposta da consulta</small>';
    if (c.estado === 'nao') return '<br><small class="rf rf-alerta">Receita: não encontrado na base pública</small>';
    const cls = c.situacao === 'ATIVA' ? 'rf-ok' : 'rf-alerta';
    return `<br><small class="rf ${cls}">Receita: <b>${esc(c.situacao)}</b>${c.situacao !== 'ATIVA' && c.data ? ' desde ' + esc(c.data) : ''} · ${esc(c.razao)}${c.municipio ? ' · ' + esc(c.municipio) + '/' + esc(c.uf) : ''}</small>`;
  }
  const colunasCnpj = (num) => {
    const c = num && cnpjCache.get(num), q = U.csvTxt;
    if (!c) return ['', '', ''];
    if (c.estado === 'nao') return [q('NÃO ENCONTRADO'), '', ''];
    if (c.estado === 'erro') return [q('SEM RESPOSTA'), '', ''];
    return [q(c.situacao), c.data, q(c.razao)];
  };

  async function consultarCnpjs(numeros, btn, status, redesenhar) {
    if (btn._ctl) { btn._ctl.parar = true; return; }
    const todos = [...new Set(numeros)];
    if (!todos.length) { status.textContent = 'Nenhum CNPJ válido para consultar.'; return; }
    const fila = todos.filter((n) => !cnpjCache.has(n) || cnpjCache.get(n).estado === 'erro');
    const ctl = btn._ctl = { parar: false }, rotulo = btn.textContent;
    btn.textContent = 'Parar consulta';
    let feitos = todos.length - fila.length;
    for (const n of fila) {
      if (ctl.parar) break;
      status.textContent = `Consultando CNPJ ${feitos + 1} de ${todos.length}…`;
      cnpjCache.set(n, await consultarCnpj(n));
      feitos++;
      redesenhar();
      await espera(350);
    }
    btn._ctl = null; btn.textContent = rotulo;
    const semResp = todos.filter((n) => cnpjCache.get(n) && cnpjCache.get(n).estado === 'erro').length;
    const irreg = todos.filter((n) => alertaCnpj(n)).length;
    status.textContent = (ctl.parar ? `Consulta interrompida em ${feitos} de ${todos.length} CNPJ(s).` : `Consulta concluída: ${todos.length} CNPJ(s), ${irreg} fora da situação ATIVA ou não encontrado(s).`) +
      (semResp ? ` ${semResp} ficaram sem resposta; clique de novo para tentar.` : '') + ' Fonte: dados abertos da Receita Federal, via BrasilAPI.';
    redesenhar();
  }

  // ---------- Lista colada ----------
  let listaRes = [];
  const ehCnpj = (r) => r.valido && r.tipo === 'CNPJ';
  function validarLista() {
    listaRes = D.validarLista($('lista').value);
    const ok = listaRes.filter((r) => r.valido).length, dup = listaRes.filter((r) => r.duplicado).length;
    const irreg = listaRes.filter((r) => ehCnpj(r) && alertaCnpj(r.numero)).length;
    $('listaResumo').innerHTML = listaRes.length ? `<div><b>${listaRes.length}</b><span>Informados</span></div><div class="ok"><b>${ok}</b><span>Válidos</span></div><div class="div"><b>${listaRes.length - ok}</b><span>Inválidos</span></div>${dup ? `<div class="err"><b>${dup}</b><span>Repetidos</span></div>` : ''}${irreg ? `<div class="err"><b>${irreg}</b><span>CNPJ com alerta na Receita</span></div>` : ''}` : '';
    $('listaGrade').innerHTML = listaRes.length ? '<thead><tr><th>#</th><th>Informado</th><th>Tipo</th><th>Situação</th><th>Formatado / motivo</th></tr></thead><tbody>' +
      listaRes.map((r) => {
        const rf = ehCnpj(r) ? alertaCnpj(r.numero) : '';
        const st = !r.valido ? '<span class="tag erro">Inválido</span>' : r.duplicado || r.aviso || rf ? '<span class="tag alerta">Válido, com alerta</span>' : '<span class="tag ok">Válido</span>';
        const extra = [];
        if (r.valido && r.regiao) extra.push('emitido em ' + r.regiao);
        if (r.alfanumerico) extra.push('CNPJ alfanumérico');
        if (r.valido && r.matriz === true) extra.push('matriz');
        if (r.valido && r.matriz === false) extra.push('filial');
        if (r.ambos) extra.push('o número é válido como CPF e como PIS');
        if (r.aviso) extra.push(r.aviso);
        if (r.duplicado) extra.push('repetido (linha ' + r.duplicado + ')');
        const det = r.valido ? `<b>${esc(r.formatado)}</b>${extra.length ? '<br><small>' + esc(extra.join(' · ')) + '</small>' : ''}${ehCnpj(r) ? htmlCnpj(r.numero) : ''}` : esc(r.motivo);
        return `<tr><td>${r.linha}</td><td class="doc">${esc(r.entrada)}</td><td>${esc(r.tipo)}</td><td>${st}</td><td>${det}</td></tr>`;
      }).join('') + '</tbody>' : '<tbody><tr><td style="padding:16px">Cole os documentos ao lado para validar.</td></tr></tbody>';
  }
  $('lista').addEventListener('input', validarLista);
  $('btnLimpar').addEventListener('click', () => { $('lista').value = ''; validarLista(); });
  $('btnExemplo').addEventListener('click', () => {
    $('lista').value = ['529.982.247-25', '529.982.247-24', '111.111.111-11', '1122233388', '52998224725', '120.34567.89-9', '11.222.333/0001-81', '12.ABC.345/01DE-35', '12.ABC.345/01DE-36'].join('\n');
    validarLista();
  });
  $('btnConsultarLista').addEventListener('click', () => {
    consultarCnpjs(listaRes.filter(ehCnpj).map((r) => r.numero), $('btnConsultarLista'), $('listaConsulta'), validarLista);
  });
  $('btnExportarLista').addEventListener('click', () => {
    if (!listaRes.length) return;
    const q = U.csvTxt;
    U.baixarCSV('validacao-documentos-' + new Date().toISOString().slice(0, 10) + '.csv', [['linha', 'informado', 'tipo', 'valido', 'formatado', 'motivo_ou_alerta', 'situacao_receita', 'data_situacao', 'razao_social'],
      ...listaRes.map((r) => [r.linha, q(r.entrada), q(r.tipo), r.valido ? 'Sim' : 'Não', q(r.valido ? r.formatado : ''),
        q(r.valido ? [r.aviso, r.duplicado ? 'repetido (linha ' + r.duplicado + ')' : '', ehCnpj(r) ? alertaCnpj(r.numero) : ''].filter(Boolean).join(' | ') : r.motivo),
        ...colunasCnpj(ehCnpj(r) ? r.numero : '')])]);
  });

  // ---------- Lote CSV ----------
  let res = null, loteNome = '';
  const NIVEL = { ok: 'OK', alerta: 'Alerta', erro: 'Erro' };
  const numCnpj = (x) => (x.cnpj && x.cnpj.valido ? x.cnpj.numero : '');
  const alertasLote = (x) => { const a = numCnpj(x) && alertaCnpj(numCnpj(x)); return a ? [...x.alertas, a] : x.alertas; };
  const statusLote = (x) => (x.status === 'ok' && alertasLote(x).length ? 'alerta' : x.status);
  function processar(texto, nome) {
    loteNome = nome;
    $('loteResultado').hidden = false;
    $('loteConsulta').textContent = '';
    try { res = D.processarLote(texto); }
    catch (err) {
      res = null; $('loteArquivo').textContent = nome;
      $('loteResumo').innerHTML = `<div class="err" style="grid-column:1/-1"><b>Não foi possível ler o arquivo</b><span>${esc(err.message)}</span></div>`;
      $('loteGrade').innerHTML = ''; return;
    }
    desenhar();
  }
  function desenhar() {
    if (!res) return;
    const L = res.linhas, n = (s) => L.filter((x) => statusLote(x) === s).length;
    $('loteArquivo').textContent = `Arquivo: ${loteNome} · ${L.length} funcionário(s)`;
    $('loteResumo').innerHTML = `<div><b>${L.length}</b><span>Funcionários</span></div><div class="ok"><b>${n('ok')}</b><span>Sem problemas</span></div><div class="div"><b>${n('erro')}</b><span>Com erro</span></div><div class="err"><b>${n('alerta')}</b><span>Com alerta</span></div>`;
    $('btnConsultarLote').hidden = !L.some(numCnpj);
    const busca = $('loteBusca').value.trim().toLowerCase(), so = $('loteSoDiv').checked;
    const vis = L.filter((x) => (!so || statusLote(x) !== 'ok') && (!busca || (x.identificador + ' ' + x.nome).toLowerCase().includes(busca)));
    const doc = (d) => (!d || !d.entrada ? '' : d.valido ? esc(d.formatado) : `<span style="color:#b42318">${esc(d.entrada || '(vazio)')}</span>`);
    $('loteGrade').innerHTML = vis.length ? '<thead><tr><th>Linha</th><th>Matrícula</th><th>Nome</th><th>CPF</th><th>PIS/NIT</th><th>CNPJ</th><th class="n">Idade</th><th>Status</th><th>Ocorrências</th></tr></thead><tbody>' +
      vis.map((x) => `<tr><td>${x.linha}</td><td>${esc(x.identificador)}</td><td>${esc(x.nome)}</td><td class="doc">${doc(x.cpf)}</td><td class="doc">${doc(x.pis)}</td><td class="doc">${doc(x.cnpj)}${numCnpj(x) ? htmlCnpj(numCnpj(x)) : ''}</td><td class="n">${x.idade != null ? x.idade : ''}</td>
        <td><span class="tag ${statusLote(x)}">${NIVEL[statusLote(x)]}</span></td><td><ul class="val-erros">${x.erros.map((e) => `<li class="e">${esc(e)}</li>`).join('')}${alertasLote(x).map((a) => `<li class="a">${esc(a)}</li>`).join('')}</ul></td></tr>`).join('') + '</tbody>'
      : '<tbody><tr><td style="padding:16px">Nenhuma linha neste filtro.</td></tr></tbody>';
  }
  U.dropzone($('dropzone'), $('inputCsv'), processar);
  $('loteBusca').addEventListener('input', desenhar);
  $('loteSoDiv').addEventListener('change', desenhar);
  $('btnConsultarLote').addEventListener('click', () => {
    if (res) consultarCnpjs(res.linhas.map(numCnpj).filter(Boolean), $('btnConsultarLote'), $('loteConsulta'), desenhar);
  });
  $('btnExemploLote').addEventListener('click', () => {
    processar(['matricula;nome;cpf;pis;data_nascimento;cnpj',
      '000101;Ana;123.456.789-09;120.34567.89-9;15/03/1985;11.222.333/0001-81',
      '000102;Bruno;987.654.321-00;170.98765.43-9;02/11/1992;11.222.333/0001-81',
      '000103;Carla;1122233388;128.12345.67-7;28/07/2001;12.ABC.345/01DE-35',
      '000104;Diego;123.456.789-09;;10/05/1990;11.222.333/0001-81',
      '000105;Elisa;529.982.247-24;200.11122.23-9;31/02/1988;11.222.333/0001-81',
      '000106;Fábio;224.538.225-00;224.53822.50-0;20/09/2010;11.222.333/0001-82',
      '000107;Gabi;111.111.111-11;120.34567.89-8;01/08/2009;'].join('\n'), 'exemplo-ficticio.csv');
    $('loteResultado').scrollIntoView({ block: 'start' });
  });
  $('btnExportar').addEventListener('click', () => {
    if (!res) return;
    const q = U.csvTxt, f = (d) => (d ? q(d.valido ? d.formatado : d.entrada) : '');
    U.baixarCSV('conferencia-cadastro-' + new Date().toISOString().slice(0, 10) + '.csv', [['linha', 'matricula', 'nome', 'cpf', 'pis', 'cnpj', 'idade', 'status', 'erros', 'alertas', 'cnpj_situacao_receita', 'cnpj_data_situacao', 'cnpj_razao_social'],
      ...res.linhas.map((x) => [x.linha, q(x.identificador), q(x.nome), f(x.cpf), f(x.pis), f(x.cnpj), x.idade != null ? x.idade : '', NIVEL[statusLote(x)], q(x.erros.join(' | ')), q(alertasLote(x).join(' | ')), ...colunasCnpj(numCnpj(x))])]);
  });

  validarLista();
})();
