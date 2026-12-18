// Blog dBtz: comportamentos compartilhados entre os artigos.

// Linha do tempo dinâmica (<ol class="linha-tempo" data-dinamica>):
// marca como concluídas as etapas já ocorridas e destaca a próxima com a contagem de dias.
// Itens com data-ultimo-dia (prazos) só contam como concluídos no dia seguinte; marcos, no próprio dia.
(function () {
  const hoje = new Date();
  const dia = d => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  const h = dia(hoje);
  const zero = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  document.querySelectorAll('ol.linha-tempo[data-dinamica]').forEach(ol => {
    let proximoMarcado = false;
    ol.querySelectorAll('li[data-data]').forEach(li => {
      const [a, m, d] = li.dataset.data.split('-').map(Number);
      const alvo = new Date(a, m - 1, d);
      const concluido = li.hasAttribute('data-ultimo-dia') ? h > dia(alvo) : h >= dia(alvo);
      li.classList.toggle('feito', concluido);
      li.classList.remove('proximo');
      li.querySelector('.selo-prazo')?.remove();
      if (!concluido && !proximoMarcado) {
        proximoMarcado = true;
        li.classList.add('proximo');
        const faltam = Math.round((alvo - zero) / 864e5);
        const selo = document.createElement('span');
        selo.className = 'selo-prazo';
        selo.textContent = faltam === 0 ? 'Hoje' : faltam === 1 ? 'Amanhã' : `Próxima etapa · faltam ${faltam} dias`;
        li.querySelector('b').append(selo);
      }
    });
  });
})();
