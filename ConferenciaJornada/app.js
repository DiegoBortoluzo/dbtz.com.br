/* Conferência de Jornada · interface */
(function () {
  'use strict';
  const J = window.Jornada, U = window.UI;
  const { esc } = U;
  const $ = (id) => document.getElementById(id);
  const hhmm = J.hhmm;
  const hoje = new Date();
  const hojeIso = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const dataBR = (iso) => iso.split('-').reverse().join('/');
  const NIVEL = { infracao: 'Infração', alerta: 'Alerta', ok: 'Sem problemas', erro: 'Erro na linha', folga: 'Folga' };
  const lista = (ocs) => (ocs.length ? `<ul class="oc">${ocs.map((o) => `<li class="${o.nivel}">${esc(o.texto)}</li>`).join('')}</ul>` : '');
  const minCampo = (el, padrao) => { const v = J.minutos(el.value); return v === null || isNaN(v) ? padrao : v; };

  // ---------- Um dia ----------
  $('dData').value = hojeIso;
  function conferirDia() {
    const marcas = $('dMarcas').value.trim().split(/[\s,;|]+/).filter(Boolean).map(J.minutos);
    const cfg = { intervaloMin: +$('cIntervalo').value, tolerancia: $('cTol').checked, jornadaDia: minCampo($('dJor'), 480) };
    const limpa = (msg) => { $('rValor').textContent = '00:00'; $('rSub').textContent = msg; $('rStatus').innerHTML = ''; $('rCards').innerHTML = ''; };
    if (!marcas.length) return limpa('Digite as marcações');
    const r = J.analisar([{ identificador: 'x', data: $('dData').value || hojeIso, marcas }], cfg).dias[0];
    const a = r.analise;
    if (a.erro) { limpa('Atenção: ' + a.erro); return; }
    const ocs = [...r.ocorrencias];
    const ant = J.minutos($('dAnt').value);
    let inter = null;
    if (ant !== null && !isNaN(ant)) {
      inter = 1440 - ant + a.inicio;
      if (inter < 660) ocs.unshift({ nivel: 'infracao', texto: `Interjornada de ${hhmm(inter)} (mínimo 11:00, CLT art. 66): ${hhmm(660 - inter)} a pagar como extra` });
    }
    $('rValor').textContent = hhmm(a.computado);
    $('rSub').textContent = `${hhmm(a.inicio % 1440)} às ${hhmm(a.fim % 1440)}${a.fim >= 1440 ? ' (dia seguinte)' : ''} · ${a.extra ? 'extra de ' + hhmm(a.extra) : a.falta ? 'faltam ' + hhmm(a.falta) : 'dentro da jornada'}`;
    const problemas = ocs.filter((o) => o.nivel !== 'info');
    $('rStatus').innerHTML = problemas.length
      ? `<div class="status div">✖ ${problemas.length} ponto(s) de atenção${lista(ocs)}</div>`
      : `<div class="status ok">✔ Nenhuma irregularidade nas regras conferidas.${lista(ocs)}</div>`;
    $('rCards').innerHTML = `
      <div>Intervalo<b>${a.intervalos.length ? hhmm(a.maiorIntervalo) : 'sem intervalo'}</b>${a.intervaloExigido ? 'mínimo ' + hhmm(a.intervaloExigido) : 'não obrigatório'}${a.suprimido ? ' · suprimido ' + hhmm(a.suprimido) : ''}</div>
      <div>Hora noturna<b>${a.noturnoRelogio ? hhmm(a.noturnoReduzido) : '—'}</b>${a.noturnoRelogio ? hhmm(a.noturnoRelogio) + ' de relógio, reduzidas' : 'nenhuma entre 22h e 5h'}</div>
      <div>Interjornada<b>${inter === null ? '—' : hhmm(inter)}</b>${inter === null ? 'informe a saída do dia anterior' : 'mínimo 11:00'}</div>
      <div>Relógio x computado<b>${hhmm(a.trabalhado)} → ${hhmm(a.computado)}</b>com a redução noturna</div>`;
  }
  ['dData', 'dJor', 'dMarcas', 'dAnt', 'cIntervalo', 'cTol'].forEach((id) => $(id).addEventListener(id.startsWith('c') && id !== 'cTol' ? 'change' : 'input', conferirDia));
  $('cTol').addEventListener('change', conferirDia);
  $('btnLimpar').addEventListener('click', () => { $('dMarcas').value = ''; $('dAnt').value = ''; $('dJor').value = '08:00'; $('dData').value = hojeIso; conferirDia(); });
  $('btnExemplo').addEventListener('click', () => { $('dData').value = '2026-12-20'; $('dMarcas').value = '06:00 12:30 13:00 17:15'; $('dAnt').value = '23:00'; $('dJor').value = '08:00'; conferirDia(); });

  // ---------- Lote ----------
  let res = null, loteNome = '', ultimoTexto = null, funcSel = '';
  const cfgLote = () => ({ jornadaDia: minCampo($('lJor'), 480), jornadaSemana: minCampo2($('lSem'), 2640), intervaloMin: +$('lInt').value, limiteDia: minCampo2($('lLim'), 600) });
  function minCampo2(el, padrao) { const m = String(el.value).trim().match(/^(\d{1,3}):(\d{2})$/); return m ? +m[1] * 60 + +m[2] : padrao; }
  function processar(texto, nome) {
    ultimoTexto = texto; loteNome = nome; funcSel = '';
    $('loteResultado').hidden = false;
    try { res = J.processarLote(texto, cfgLote()); }
    catch (err) {
      res = null; $('loteArquivo').textContent = nome;
      $('loteResumo').innerHTML = `<div class="err" style="grid-column:1/-1"><b>Não foi possível ler o arquivo</b><span>${esc(err.message)}</span></div>`;
      $('gradeFunc').innerHTML = ''; $('gradeDias').innerHTML = ''; return;
    }
    desenhar();
  }
  const chaveF = (x) => x.identificador || x.nome || '—';
  function desenhar() {
    if (!res) return;
    const D = res.dias, n = (s) => D.filter((d) => d.status === s).length;
    $('loteArquivo').textContent = `Arquivo: ${loteNome} · ${D.length} linha(s) · ${res.resumo.length} funcionário(s)`;
    const totInf = res.resumo.reduce((a, t) => a + t.infracoes, 0);
    $('loteResumo').innerHTML = `<div><b>${res.resumo.length}</b><span>Funcionários</span></div><div><b>${D.filter((d) => d.analise && d.analise.trabalhado != null).length}</b><span>Dias trabalhados</span></div>
      <div class="err"><b>${totInf}</b><span>Infrações</span></div><div class="div"><b>${n('alerta')}</b><span>Dias com alerta</span></div>
      <div class="ok"><b>${n('ok')}</b><span>Dias sem problemas</span></div>${n('erro') ? `<div class="err"><b>${n('erro')}</b><span>Linhas com erro</span></div>` : ''}`;
    const OC = (t, k) => t.ocorrencias[k] || '';
    $('gradeFunc').innerHTML = '<thead><tr><th>Identificador</th><th>Nome</th><th class="n">Dias</th><th class="n">Horas</th><th class="n">Extras</th><th class="n">Faltas</th><th class="n">Noturnas (red.)</th><th class="n">Intervalo suprimido</th><th class="n">Interjornada</th><th class="n">Intervalo</th><th class="n">Acima do limite</th><th class="n">7º dia</th><th class="n">Dom./feriado</th><th class="n">Semana &gt; limite</th><th></th></tr></thead><tbody>' +
      res.resumo.map((t) => `<tr${chaveF(t) === funcSel ? ' class="sel"' : ''}><td>${esc(t.identificador)}</td><td>${esc(t.nome)}</td><td class="n">${t.dias}</td><td class="n">${hhmm(t.trabalhado)}</td><td class="n">${hhmm(t.extra)}</td><td class="n">${hhmm(t.falta)}</td><td class="n">${hhmm(t.noturno)}</td><td class="n">${t.suprimido ? hhmm(t.suprimido) : ''}</td>
        <td class="n">${OC(t, 'interjornada')}</td><td class="n">${OC(t, 'intervalo')}</td><td class="n">${OC(t, 'limite')}</td><td class="n">${OC(t, 'folga')}</td><td class="n">${(t.ocorrencias.domingo || 0) + (t.ocorrencias.feriado || 0) || ''}</td><td class="n">${OC(t, 'semana')}</td>
        <td><button type="button" class="link" data-func="${esc(chaveF(t))}">${chaveF(t) === funcSel ? 'Ver todos' : 'Ver dias'}</button></td></tr>`).join('') + '</tbody>';
    const busca = $('loteBusca').value.trim().toLowerCase(), filtro = $('loteFiltro').value;
    const vis = D.filter((d) => (!funcSel || chaveF(d) === funcSel) && (!busca || (d.identificador + ' ' + d.nome).toLowerCase().includes(busca)) &&
      (!filtro || (filtro === 'infracao' ? d.status === 'infracao' : ['infracao', 'alerta', 'erro'].includes(d.status))));
    $('gradeDias').innerHTML = vis.length ? '<thead><tr><th>Linha</th><th>Funcionário</th><th>Data</th><th>Marcações</th><th class="n">Horas</th><th class="n">Extra</th><th class="n">Falta</th><th class="n">Intervalo</th><th class="n">Interjornada</th><th>Status</th><th>Ocorrências</th></tr></thead><tbody>' +
      vis.map((d) => {
        const a = d.analise || {};
        const dt = d.data !== '0000-00-00' ? `${dataBR(d.data)} <small>${SEM[new Date(d.data + 'T00:00:00Z').getUTCDay()]}</small>` : '—';
        const marc = a.inicio != null ? `${hhmm(a.inicio % 1440)}–${hhmm(a.fim % 1440)}` : '';
        return `<tr><td>${d.linha}</td><td>${esc(d.nome || d.identificador)}</td><td>${dt}</td><td class="marcas">${marc}</td><td class="n">${a.computado != null ? hhmm(a.computado) : ''}</td><td class="n">${a.extra ? hhmm(a.extra) : ''}</td><td class="n">${a.falta ? hhmm(a.falta) : ''}</td>
          <td class="n">${a.intervalos ? (a.intervalos.length ? hhmm(a.maiorIntervalo) : '—') : ''}</td><td class="n">${d.interjornada != null ? hhmm(d.interjornada) : ''}</td><td><span class="tag ${d.status}">${NIVEL[d.status]}</span></td><td class="diag">${lista(d.ocorrencias)}</td></tr>`;
      }).join('') + '</tbody>' : '<tbody><tr><td style="padding:16px">Nenhum dia neste filtro.</td></tr></tbody>';
  }
  $('gradeFunc').addEventListener('click', (ev) => { const b = ev.target.closest('[data-func]'); if (!b) return; funcSel = funcSel === b.dataset.func ? '' : b.dataset.func; desenhar(); });
  U.dropzone($('dropzone'), $('inputCsv'), processar);
  ['lJor', 'lSem', 'lInt', 'lLim'].forEach((id) => $(id).addEventListener('change', () => { if (ultimoTexto) processar(ultimoTexto, loteNome); }));
  $('loteBusca').addEventListener('input', desenhar);
  $('loteFiltro').addEventListener('change', desenhar);

  $('btnExemploLote').addEventListener('click', () => {
    const L = ['identificador;nome;data;entrada1;saida1;entrada2;saida2;jornada_prevista'];
    const add = (id, nome, data, m, j) => L.push([id, nome, data, ...m, j || ''].join(';'));
    // Ana: comercial, um dia com intervalo curto e um dia acima de 10h
    for (const [d, m] of [['14', ['08:00', '12:00', '13:00', '17:00']], ['15', ['08:03', '12:00', '13:00', '17:04']], ['16', ['08:00', '12:00', '12:30', '19:00']], ['17', ['08:00', '12:00', '13:00', '17:00']], ['18', ['08:00', '12:00', '13:00', '17:00']]]) add('000901', 'Ana', d + '/12/2026', m);
    add('000901', 'Ana', '19/12/2026', ['08:00', '12:00', '', ''], '04:00');
    // Bruno: troca de turno sem 11 horas de descanso e noturno
    add('000902', 'Bruno', '14/12/2026', ['22:00', '02:00', '03:00', '06:00'], '07:00');
    add('000902', 'Bruno', '15/12/2026', ['14:00', '18:00', '19:00', '23:00']);
    add('000902', 'Bruno', '16/12/2026', ['06:00', '10:00', '11:00', '15:00']);
    // Carla: 7 dias seguidos, com domingo e Natal
    for (let d = 19; d <= 25; d++) add('000903', 'Carla', d + '/12/2026', d === 20 || d === 25 ? ['08:00', '12:00', '', ''] : ['08:00', '12:00', '13:00', '17:00'], d === 20 || d === 25 ? '04:00' : '');
    // Diego: marcação ímpar
    add('000904', 'Diego', '16/12/2026', ['08:00', '12:00', '13:00', '']);
    processar(L.join('\n'), 'exemplo-ficticio.csv');
    $('loteResultado').scrollIntoView({ block: 'start' });
  });

  $('btnExportar').addEventListener('click', () => {
    if (!res) return;
    const q = U.csvTxt;
    const out = [['linha', 'identificador', 'nome', 'data', 'inicio', 'fim', 'horas', 'extra', 'falta', 'maior_intervalo', 'intervalo_suprimido', 'interjornada', 'noturno_reduzido', 'status', 'ocorrencias']];
    for (const d of res.dias) {
      const a = d.analise || {};
      const t = a.trabalhado != null;
      out.push([d.linha, q(d.identificador), q(d.nome), d.data !== '0000-00-00' ? dataBR(d.data) : '', t ? hhmm(a.inicio % 1440) : '', t ? hhmm(a.fim % 1440) : '', t ? hhmm(a.computado) : '', t ? hhmm(a.extra) : '', t ? hhmm(a.falta) : '',
        t ? hhmm(a.maiorIntervalo) : '', t ? hhmm(a.suprimido) : '', d.interjornada != null ? hhmm(d.interjornada) : '', t ? hhmm(a.noturnoReduzido) : '', NIVEL[d.status], q(d.ocorrencias.map((o) => o.texto).join(' | '))]);
    }
    U.baixarCSV('conferencia-jornada-' + new Date().toISOString().slice(0, 10) + '.csv', out);
  });

  conferirDia();
})();
