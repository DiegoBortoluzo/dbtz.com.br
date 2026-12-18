/* Calendário de Obrigações Trabalhistas · interface */
(function () {
  'use strict';
  const K = window.Calendario, U = window.UI;
  const { esc } = U;
  const $ = (id) => document.getElementById(id);
  const URL_ICS = 'https://dbtz.com.br/CalendarioObrigacoes/obrigacoes-trabalhistas.ics';
  const agora = new Date();
  const hoje = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;
  const anoAtual = agora.getFullYear();
  const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const dtObj = (s) => new Date(s + 'T00:00:00Z');
  const dataBR = (s) => s.slice(8) + '/' + s.slice(5, 7);
  const diasAte = (s) => Math.round((dtObj(s) - dtObj(hoje)) / 86400000);
  const quando = (n) => (n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`);
  const gcal = (e) => {
    const ini = e.data.replace(/-/g, ''), fim = new Date(dtObj(e.data).getTime() + 86400000).toISOString().slice(0, 10).replace(/-/g, '');
    const q = new URLSearchParams({ action: 'TEMPLATE', text: e.titulo, dates: ini + '/' + fim, details: e.descricao + '\nBase legal: ' + e.base + '\nhttps://dbtz.com.br/CalendarioObrigacoes/' });
    return 'https://calendar.google.com/calendar/render?' + q.toString();
  };

  // Filtros
  const anos = [anoAtual, anoAtual + 1];
  if (anoAtual > 2026) anos.unshift(anoAtual - 1);
  $('fAno').innerHTML = anos.map((a) => `<option value="${a}"${a === (agora.getMonth() === 11 && agora.getDate() > 20 ? anoAtual + 1 : anoAtual) ? ' selected' : ''}>${a}</option>`).join('');
  $('fMes').innerHTML += K.MESES.map((m, i) => `<option value="${String(i + 1).padStart(2, '0')}">${m}</option>`).join('');
  $('fCats').innerHTML = Object.entries(K.CATEGORIAS).map(([id, c]) => `<label><input type="checkbox" value="${id}" checked><i style="background:${c.cor}"></i>${c.nome}</label>`).join('');
  const cats = () => [...$('fCats').querySelectorAll('input:checked')].map((x) => x.value);

  function proximos() {
    $('hojeTxt').textContent = `A partir de hoje, ${hoje.split('-').reverse().join('/')}.`;
    const lista = K.proximos(hoje, 8, cats());
    $('listaProximos').innerHTML = lista.map((e) => {
      const n = diasAte(e.data);
      return `<div class="p" style="border-left-color:${K.CATEGORIAS[e.categoria].cor}"><span>${SEM[dtObj(e.data).getUTCDay()]}, ${dataBR(e.data)} · <span class="em">${quando(n)}</span></span><b>${esc(e.titulo)}</b><span>${esc(K.CATEGORIAS[e.categoria].nome)}</span></div>`;
    }).join('') || '<p>Nenhum prazo nos filtros escolhidos.</p>';
  }

  let filtrados = [];
  function desenhar() {
    const ano = +$('fAno').value, mes = $('fMes').value, cs = cats(), passados = $('fPassados').checked;
    filtrados = K.eventos(ano).filter((e) => cs.includes(e.categoria) && (!mes || e.data.slice(5, 7) === mes));
    const vis = filtrados.filter((e) => passados || e.data >= hoje);
    const porMes = {};
    for (const e of vis) (porMes[e.data.slice(5, 7)] = porMes[e.data.slice(5, 7)] || []).push(e);
    let h = '';
    for (const [m, lst] of Object.entries(porMes)) {
      h += `<div class="mes-cal"><h3>${K.MESES[+m - 1]} de ${ano}</h3>`;
      h += lst.map((e) => `<div class="ev${e.data < hoje ? ' passado' : ''}"><div class="dt">${dataBR(e.data)}<small>${SEM[dtObj(e.data).getUTCDay()]}</small></div>
        <div><div class="tt"><span class="cor" style="background:${K.CATEGORIAS[e.categoria].cor}"></span>${esc(e.titulo)}</div><p>${esc(e.descricao)}</p><p class="base">Base legal: ${esc(e.base)}</p></div>
        <a class="add" href="${esc(gcal(e))}" target="_blank" rel="noopener">+ Google Agenda</a></div>`).join('');
      h += '</div>';
    }
    const ocultos = filtrados.length - vis.length;
    $('listaCal').innerHTML = (h || '<p style="margin-top:16px">Nenhum prazo nos filtros escolhidos.</p>') +
      (ocultos ? `<p class="aviso" style="margin-top:14px">${ocultos} prazo(s) que já passaram estão ocultos. Marque "Mostrar prazos que já passaram" para vê-los.</p>` : '');
  }
  function tudo() { proximos(); desenhar(); }
  ['fAno', 'fMes', 'fPassados'].forEach((id) => $(id).addEventListener('change', desenhar));
  $('fCats').addEventListener('change', tudo);

  $('btnIcs').addEventListener('click', () => {
    if (!filtrados.length) return;
    const ics = K.gerarICS(filtrados);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    a.download = `obrigacoes-trabalhistas-${$('fAno').value}${$('fMes').value ? '-' + $('fMes').value : ''}.ics`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('btnImprimir').addEventListener('click', () => window.print());
  $('btnCopiarUrl').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(URL_ICS); $('btnCopiarUrl').textContent = 'Endereço copiado ✔'; }
    catch (_) { $('btnCopiarUrl').textContent = 'Selecione e copie o endereço acima'; }
    setTimeout(() => ($('btnCopiarUrl').textContent = 'Copiar endereço'), 2500);
  });

  tudo();
})();
