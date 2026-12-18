/* Ferramentas dBtz · calendário de obrigações trabalhistas e previdenciárias
 * Puro (sem DOM). Depende de horasextras.js (feriados nacionais e Páscoa).
 */
(function (root) {
  'use strict';
  const H = root.HorasExtras || (typeof require !== 'undefined' ? require('./horasextras.js') : null);
  const DIA = 86400000;
  const d = (a, m, dia) => new Date(Date.UTC(a, m - 1, dia));
  const iso = (dt) => dt.toISOString().slice(0, 10);
  const add = (dt, n) => new Date(dt.getTime() + n * DIA);
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const compTxt = (a, m) => `${String(m).padStart(2, '0')}/${a}`;

  const cacheFer = {};
  function feriados(ano) {
    if (!cacheFer[ano]) {
      const nac = H.feriadosNacionais(ano).map((f) => f.data);
      const p = H.pascoa(ano);
      cacheFer[ano] = { nacionais: new Set(nac), bancarios: new Set([...nac, iso(add(p, -48)), iso(add(p, -47))]) }; // + Carnaval
    }
    return cacheFer[ano];
  }
  /** Dia útil fiscal/bancário: segunda a sexta, sem feriados nacionais nem Carnaval. */
  const util = (dt) => { const w = dt.getUTCDay(); return w !== 0 && w !== 6 && !feriados(dt.getUTCFullYear()).bancarios.has(iso(dt)); };
  const antecipa = (dt) => { while (!util(dt)) dt = add(dt, -1); return dt; };
  const posterga = (dt) => { while (!util(dt)) dt = add(dt, 1); return dt; };
  const ultimoUtil = (a, m) => antecipa(d(a, m + 1, 0));
  /** 5º dia útil para salário: sábado conta; domingos e feriados nacionais não. */
  function quintoDiaUtilSalario(a, m) {
    let dt = d(a, m, 1), n = 0;
    for (;;) {
      if (dt.getUTCDay() !== 0 && !feriados(a).nacionais.has(iso(dt))) n++;
      if (n === 5) return dt;
      dt = add(dt, 1);
    }
  }

  const CATEGORIAS = {
    pagamento: { nome: 'Pagamento ao empregado', cor: '#009490' },
    esocial: { nome: 'eSocial', cor: '#0b3366' },
    recolhimento: { nome: 'Recolhimentos (DARF e FGTS)', cor: '#b42318' },
    declaracao: { nome: 'Declarações (DCTFWeb)', cor: '#c9a227' }
  };

  /** Eventos com vencimento no ano informado (competências do ano anterior incluídas quando vencem nele). */
  function eventos(ano) {
    const out = [];
    const E = (dt, cat, titulo, descricao, base) => { if (dt.getUTCFullYear() === ano) out.push({ data: iso(dt), categoria: cat, titulo, descricao, base }); };
    for (let k = 0; k <= 12; k++) {
      // competência (ca, cm) vence no mês seguinte (va, vm)
      const ca = k === 0 ? ano - 1 : ano, cm = k === 0 ? 12 : k;
      const va = cm === 12 ? ca + 1 : ca, vm = cm === 12 ? 1 : cm + 1;
      const comp = compTxt(ca, cm);
      E(quintoDiaUtilSalario(va, vm), 'pagamento', `Pagamento dos salários de ${comp}`,
        `Prazo para pagar os salários da competência ${comp}: até o 5º dia útil do mês seguinte (sábado conta como dia útil; domingos e feriados, não).`, 'CLT, art. 459, § 1º');
      E(posterga(d(va, vm, 15)), 'esocial', `eSocial: folha e fechamento de ${comp}`,
        `Envio dos eventos periódicos da competência ${comp} (S-1200, S-1210 e S-1299). Se o dia 15 não for útil, o prazo passa para o primeiro dia útil seguinte.`, 'Manual de Orientação do eSocial');
      E(antecipa(d(va, vm, 20)), 'recolhimento', `FGTS Digital de ${comp}`,
        `Pagamento da guia do FGTS Digital da competência ${comp}${cm === 12 ? ', incluindo o FGTS do 13º salário' : ''}. Se o dia 20 não for útil, o vencimento é antecipado.`, 'Lei 8.036/1990, art. 15 (Lei 14.438/2022)');
      E(antecipa(d(va, vm, 20)), 'recolhimento', `DARF da DCTFWeb de ${comp} (INSS e IRRF)`,
        `Pagamento das contribuições previdenciárias e do IRRF sobre salários da competência ${comp}, pelo DARF emitido na DCTFWeb. Se o dia 20 não for útil, o vencimento é antecipado.`, 'Lei 8.212/1991, art. 30; Lei 11.196/2005, art. 70');
      E(ultimoUtil(va, vm), 'declaracao', `DCTFWeb de ${comp}`,
        `Transmissão da DCTFWeb mensal da competência ${comp}: até o último dia útil do mês seguinte.`, 'IN RFB 2.237/2024');
    }
    // 13º salário
    E(antecipa(d(ano, 11, 30)), 'pagamento', '13º salário: 1ª parcela', 'Prazo para pagar a 1ª parcela do 13º salário (metade, sem descontos), se não foi paga nas férias.', 'Lei 4.749/1965, art. 2º');
    E(antecipa(d(ano, 12, 20)), 'pagamento', '13º salário: 2ª parcela', 'Prazo para pagar a 2ª parcela do 13º salário, já com os descontos de INSS e IRRF.', 'Lei 4.749/1965, art. 1º');
    E(antecipa(d(ano, 12, 20)), 'esocial', `eSocial: folha anual do 13º de ${ano}`, `Envio da folha do 13º salário (S-1200 e S-1299 de período anual) de ${ano}.`, 'Manual de Orientação do eSocial');
    E(antecipa(d(ano, 12, 20)), 'declaracao', `DCTFWeb anual (13º) de ${ano}`, `Transmissão da DCTFWeb do 13º salário de ${ano}. Confira a data na agenda tributária da Receita Federal.`, 'IN RFB 2.237/2024');
    E(antecipa(d(ano, 12, 20)), 'recolhimento', `DARF do 13º de ${ano} (INSS e IRRF)`, `Pagamento das contribuições previdenciárias e do IRRF sobre o 13º salário de ${ano}.`, 'Lei 8.212/1991, art. 30, § 1º');
    // Informe de rendimentos
    E(ultimoUtil(ano, 2), 'pagamento', `Comprovante de rendimentos de ${ano - 1}`, `Entrega do comprovante de rendimentos pagos e de IRRF de ${ano - 1} aos empregados.`, 'IN RFB 2.060/2021');

    return out.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  }

  function proximos(hojeIso, n, cats) {
    const a = +hojeIso.slice(0, 4);
    return [...eventos(a), ...eventos(a + 1)].filter((e) => e.data >= hojeIso && (!cats || cats.includes(e.categoria))).slice(0, n || 6);
  }

  // ---------- iCalendar (RFC 5545) ----------
  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  function dobra(linha) {
    const out = []; let s = linha;
    while (s.length > 60) { out.push(s.slice(0, 60)); s = " " + s.slice(60); }
    out.push(s);
    return out.join('\r\n');
  }
  function gerarICS(lista, opcoes) {
    const op = opcoes || {};
    const agora = (op.agora || new Date()).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dBtz Tecnologia//Calendario de Obrigacoes Trabalhistas//PT-BR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'X-WR-CALNAME:' + esc(op.nome || 'Obrigações trabalhistas (dBtz)'), 'X-WR-TIMEZONE:America/Sao_Paulo', 'REFRESH-INTERVAL;VALUE=DURATION:P1W', 'X-PUBLISHED-TTL:P1W'];
    for (const e of lista) {
      const ini = e.data.replace(/-/g, ''), fim = iso(add(new Date(e.data + 'T00:00:00Z'), 1)).replace(/-/g, '');
      const uid = (e.titulo.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 40)) + '-' + ini + '@dbtz.com.br';
      L.push('BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + agora, 'DTSTART;VALUE=DATE:' + ini, 'DTEND;VALUE=DATE:' + fim,
        'SUMMARY:' + esc(e.titulo), 'DESCRIPTION:' + esc(e.descricao + '\nBase legal: ' + e.base + '\nCalendário: https://dbtz.com.br/CalendarioObrigacoes/'),
        'CATEGORIES:' + esc(CATEGORIAS[e.categoria].nome), 'TRANSP:TRANSPARENT',
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc(e.titulo), 'TRIGGER:-P2D', 'END:VALARM', 'END:VEVENT');
    }
    L.push('END:VCALENDAR');
    return L.map(dobra).join('\r\n') + '\r\n';
  }

  const api = { CATEGORIAS, MESES, util, antecipa, posterga, ultimoUtil, quintoDiaUtilSalario, eventos, proximos, gerarICS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calendario = api;
})(typeof window !== 'undefined' ? window : globalThis);
