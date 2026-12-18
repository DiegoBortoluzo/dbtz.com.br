/* Validador de CPF, PIS e CNPJ · interface */
(function () {
  'use strict';
  const D = window.Documentos, U = window.UI;
  const { esc } = U;
  const $ = (id) => document.getElementById(id);

  // ---------- Lista colada ----------
  let listaRes = [];
  function validarLista() {
    listaRes = D.validarLista($('lista').value);
    const ok = listaRes.filter((r) => r.valido).length, dup = listaRes.filter((r) => r.duplicado).length;
    $('listaResumo').innerHTML = listaRes.length ? `<div><b>${listaRes.length}</b><span>Informados</span></div><div class="ok"><b>${ok}</b><span>Válidos</span></div><div class="div"><b>${listaRes.length - ok}</b><span>Inválidos</span></div>${dup ? `<div class="err"><b>${dup}</b><span>Repetidos</span></div>` : ''}` : '';
    $('listaGrade').innerHTML = listaRes.length ? '<thead><tr><th>#</th><th>Informado</th><th>Tipo</th><th>Situação</th><th>Formatado / motivo</th></tr></thead><tbody>' +
      listaRes.map((r) => {
        const st = !r.valido ? '<span class="tag erro">Inválido</span>' : r.duplicado || r.aviso ? '<span class="tag alerta">Válido, com alerta</span>' : '<span class="tag ok">Válido</span>';
        const extra = [];
        if (r.valido && r.regiao) extra.push('emitido em ' + r.regiao);
        if (r.alfanumerico) extra.push('CNPJ alfanumérico');
        if (r.valido && r.matriz === true) extra.push('matriz');
        if (r.valido && r.matriz === false) extra.push('filial');
        if (r.ambos) extra.push('o número é válido como CPF e como PIS');
        if (r.aviso) extra.push(r.aviso);
        if (r.duplicado) extra.push('repetido (linha ' + r.duplicado + ')');
        const det = r.valido ? `<b>${esc(r.formatado)}</b>${extra.length ? '<br><small>' + esc(extra.join(' · ')) + '</small>' : ''}` : esc(r.motivo);
        return `<tr><td>${r.linha}</td><td class="doc">${esc(r.entrada)}</td><td>${esc(r.tipo)}</td><td>${st}</td><td>${det}</td></tr>`;
      }).join('') + '</tbody>' : '<tbody><tr><td style="padding:16px">Cole os documentos ao lado para validar.</td></tr></tbody>';
  }
  $('lista').addEventListener('input', validarLista);
  $('btnLimpar').addEventListener('click', () => { $('lista').value = ''; validarLista(); });
  $('btnExemplo').addEventListener('click', () => {
    $('lista').value = ['529.982.247-25', '529.982.247-24', '111.111.111-11', '1122233388', '52998224725', '120.34567.89-9', '11.222.333/0001-81', '12.ABC.345/01DE-35', '12.ABC.345/01DE-36'].join('\n');
    validarLista();
  });
  $('btnExportarLista').addEventListener('click', () => {
    if (!listaRes.length) return;
    const q = U.csvTxt;
    U.baixarCSV('validacao-documentos-' + new Date().toISOString().slice(0, 10) + '.csv', [['linha', 'informado', 'tipo', 'valido', 'formatado', 'motivo_ou_alerta'],
      ...listaRes.map((r) => [r.linha, q(r.entrada), q(r.tipo), r.valido ? 'Sim' : 'Não', q(r.valido ? r.formatado : ''), q(r.valido ? [r.aviso, r.duplicado ? 'repetido (linha ' + r.duplicado + ')' : ''].filter(Boolean).join(' | ') : r.motivo)])]);
  });

  // ---------- Lote CSV ----------
  let res = null, loteNome = '';
  const NIVEL = { ok: 'OK', alerta: 'Alerta', erro: 'Erro' };
  function processar(texto, nome) {
    loteNome = nome;
    $('loteResultado').hidden = false;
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
    const L = res.linhas, n = (s) => L.filter((x) => x.status === s).length;
    $('loteArquivo').textContent = `Arquivo: ${loteNome} · ${L.length} funcionário(s)`;
    $('loteResumo').innerHTML = `<div><b>${L.length}</b><span>Funcionários</span></div><div class="ok"><b>${n('ok')}</b><span>Sem problemas</span></div><div class="div"><b>${n('erro')}</b><span>Com erro</span></div><div class="err"><b>${n('alerta')}</b><span>Com alerta</span></div>`;
    const busca = $('loteBusca').value.trim().toLowerCase(), so = $('loteSoDiv').checked;
    const vis = L.filter((x) => (!so || x.status !== 'ok') && (!busca || (x.identificador + ' ' + x.nome).toLowerCase().includes(busca)));
    const doc = (d) => (!d || !d.entrada ? '' : d.valido ? esc(d.formatado) : `<span style="color:#b42318">${esc(d.entrada || '(vazio)')}</span>`);
    $('loteGrade').innerHTML = vis.length ? '<thead><tr><th>Linha</th><th>Matrícula</th><th>Nome</th><th>CPF</th><th>PIS/NIT</th><th>CNPJ</th><th class="n">Idade</th><th>Status</th><th>Ocorrências</th></tr></thead><tbody>' +
      vis.map((x) => `<tr><td>${x.linha}</td><td>${esc(x.identificador)}</td><td>${esc(x.nome)}</td><td class="doc">${doc(x.cpf)}</td><td class="doc">${doc(x.pis)}</td><td class="doc">${doc(x.cnpj)}</td><td class="n">${x.idade != null ? x.idade : ''}</td>
        <td><span class="tag ${x.status}">${NIVEL[x.status]}</span></td><td><ul class="val-erros">${x.erros.map((e) => `<li class="e">${esc(e)}</li>`).join('')}${x.alertas.map((a) => `<li class="a">${esc(a)}</li>`).join('')}</ul></td></tr>`).join('') + '</tbody>'
      : '<tbody><tr><td style="padding:16px">Nenhuma linha neste filtro.</td></tr></tbody>';
  }
  U.dropzone($('dropzone'), $('inputCsv'), processar);
  $('loteBusca').addEventListener('input', desenhar);
  $('loteSoDiv').addEventListener('change', desenhar);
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
    U.baixarCSV('conferencia-cadastro-' + new Date().toISOString().slice(0, 10) + '.csv', [['linha', 'matricula', 'nome', 'cpf', 'pis', 'cnpj', 'idade', 'status', 'erros', 'alertas'],
      ...res.linhas.map((x) => [x.linha, q(x.identificador), q(x.nome), f(x.cpf), f(x.pis), f(x.cnpj), x.idade != null ? x.idade : '', NIVEL[x.status], q(x.erros.join(' | ')), q(x.alertas.join(' | '))])]);
  });

  validarLista();
})();
