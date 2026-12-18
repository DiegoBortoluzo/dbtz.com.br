/* Ferramentas dBtz · conferência de jornada a partir de marcações de ponto (CLT)
 * Puro (sem DOM). Depende de irrf.js (CSV) e horasextras.js (feriados nacionais).
 */
(function (root) {
  'use strict';
  const I = root.IRRF || (typeof require !== 'undefined' ? require('./irrf.js') : null);
  const H = root.HorasExtras || (typeof require !== 'undefined' ? require('./horasextras.js') : null);
  const DIA = 1440;

  /** "08:00", "8:00", "0800", "8h00" → minutos do dia; '' → null; inválido → NaN */
  function minutos(v) {
    const t = String(v == null ? '' : v).trim().toLowerCase();
    if (!t) return null;
    const m = t.match(/^(\d{1,2})\s*[:h]?\s*(\d{2})$/);
    if (!m) return NaN;
    const h = +m[1], mi = +m[2];
    return h > 23 || mi > 59 ? NaN : h * 60 + mi;
  }
  const hhmm = (min) => { const s = min < 0 ? '-' : ''; const a = Math.round(Math.abs(min)); return s + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0'); };
  function data(v) {
    const t = String(v == null ? '' : v).trim();
    let m;
    if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return valida(+m[3], +m[2], +m[1]);
    if ((m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return valida(+m[1], +m[2], +m[3]);
    return null;
  }
  function valida(a, mes, d) {
    const dt = new Date(Date.UTC(a, mes - 1, d));
    return dt.getUTCFullYear() === a && dt.getUTCMonth() === mes - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
  }
  const diaNum = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / 86400000);
  const ehFeriado = (() => { const c = {}; return (iso) => { const a = +iso.slice(0, 4); if (!c[a]) c[a] = new Set(H.feriadosNacionais(a).map((f) => f.data)); return c[a].has(iso); }; })();

  /** Minutos noturnos (22h–5h) dentro de [ini, fim) em minutos absolutos a partir da 0h do dia. */
  function noturnos(ini, fim) {
    let tot = 0;
    for (let base = -DIA; base < fim; base += DIA) {
      const a = Math.max(ini, base + 22 * 60), b = Math.min(fim, base + DIA + 5 * 60);
      if (b > a) tot += b - a;
    }
    return tot;
  }

  const PADRAO = { jornadaDia: 480, jornadaSemana: 2640, intervaloMin: 60, tolerancia: true, limiteDia: 600, interjornada: 660 };

  /**
   * Analisa um dia. marcas = minutos do dia em ordem de batida (entrada, saída, entrada, saída...).
   * Batidas menores que a anterior viram o dia seguinte (virada da meia-noite).
   */
  function analisarDia(marcas, cfg) {
    const c = { ...PADRAO, ...(cfg || {}) };
    const ms = marcas.filter((m) => m !== null);
    if (ms.some((m) => isNaN(m))) return { erro: 'marcação com horário inválido' };
    if (!ms.length) return { semMarcacao: true };
    if (ms.length % 2) return { erro: `número ímpar de marcações (${ms.length})` };
    const abs = [];
    let soma = 0;
    for (let k = 0; k < ms.length; k++) { let v = ms[k] + soma; if (k && v < abs[k - 1]) { soma += DIA; v += DIA; } abs.push(v); }
    if (abs[abs.length - 1] - abs[0] > DIA) return { erro: 'marcações somam mais de 24 horas' };
    let trab = 0, not = 0;
    const intervalos = [];
    for (let k = 0; k < abs.length; k += 2) {
      trab += abs[k + 1] - abs[k];
      not += noturnos(abs[k], abs[k + 1]);
      if (k + 2 < abs.length) intervalos.push(abs[k + 2] - abs[k + 1]);
    }
    const maiorIntervalo = intervalos.length ? Math.max(...intervalos) : 0;
    const intervaloExigido = trab > 360 ? c.intervaloMin : trab > 240 ? 15 : 0;
    const suprimido = Math.max(0, intervaloExigido - maiorIntervalo);
    const computado = trab + (c.reducaoNoturna === false ? 0 : not * 60 / 52.5 - not); // hora noturna reduzida (art. 73, § 1º)
    let saldo = computado - c.jornadaDia;
    if (c.tolerancia && Math.abs(saldo) <= 10) saldo = 0; // CLT, art. 58, § 1º
    return {
      inicio: abs[0], fim: abs[abs.length - 1], trabalhado: trab, computado, intervalos, maiorIntervalo, intervaloExigido, suprimido,
      noturnoRelogio: not, noturnoReduzido: not * 60 / 52.5, extra: Math.max(0, saldo), falta: Math.max(0, -saldo)
    };
  }

  /**
   * registros = [{ identificador, nome, data (AAAA-MM-DD), marcas: [min...], jornada (min, opcional) }]
   * Retorna dias com ocorrências e resumo por funcionário.
   */
  function analisar(registros, cfg) {
    const c = { ...PADRAO, ...(cfg || {}) };
    const porFunc = new Map();
    for (const r of registros) {
      const k = r.identificador || r.nome || '—';
      if (!porFunc.has(k)) porFunc.set(k, []);
      porFunc.get(k).push(r);
    }
    const dias = [], resumo = [];
    for (const [k, lst] of porFunc) {
      lst.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
      let anterior = null, consecutivos = 0, ultimoDia = null;
      const semanas = new Map();
      const tot = { identificador: lst[0].identificador, nome: lst[0].nome, dias: 0, trabalhado: 0, extra: 0, falta: 0, noturno: 0, suprimido: 0, ocorrencias: {} };
      const conta = (tipo) => { tot.ocorrencias[tipo] = (tot.ocorrencias[tipo] || 0) + 1; };
      for (const r of lst) {
        const cfgDia = { ...c, jornadaDia: r.jornada != null ? r.jornada : c.jornadaDia };
        const a = r.erroLeitura ? { erro: r.erroLeitura } : analisarDia(r.marcas, cfgDia);
        const d = { linha: r.linha, identificador: r.identificador, nome: r.nome, data: r.data, analise: a, ocorrencias: [], status: 'ok' };
        const oc = (tipo, nivel, texto) => { d.ocorrencias.push({ tipo, nivel, texto }); conta(tipo); if (nivel === 'infracao' || (nivel === 'alerta' && d.status === 'ok')) d.status = nivel; };
        if (a.erro) { d.status = 'erro'; d.ocorrencias.push({ tipo: 'erro', nivel: 'erro', texto: a.erro }); conta('erro'); dias.push(d); continue; }
        if (a.semMarcacao) { d.status = 'folga'; dias.push(d); anterior = null; consecutivos = 0; ultimoDia = r.data; continue; }
        const dn = diaNum(r.data);
        // Interjornada (art. 66)
        if (anterior) {
          const gap = (dn - anterior.dia) * DIA + a.inicio - anterior.fim;
          d.interjornada = gap;
          if (gap < c.interjornada) oc('interjornada', 'infracao', `Interjornada de ${hhmm(gap)} (mínimo ${hhmm(c.interjornada)}, CLT art. 66)`);
        }
        // Dias consecutivos sem folga (art. 67)
        consecutivos = ultimoDia && dn - diaNum(ultimoDia) === 1 && anterior ? consecutivos + 1 : 1;
        if (consecutivos >= 7) oc('folga', 'infracao', `${consecutivos}º dia seguido sem folga (CLT art. 67 e OJ 410 SDI-1 do TST)`);
        // Intervalo (art. 71)
        if (a.suprimido > 0) oc('intervalo', 'infracao', a.maiorIntervalo ? `Intervalo de ${hhmm(a.maiorIntervalo)} para jornada de ${hhmm(a.trabalhado)} (mínimo ${hhmm(a.intervaloExigido)}, CLT art. 71)` : `Sem intervalo em jornada de ${hhmm(a.trabalhado)} (mínimo ${hhmm(a.intervaloExigido)}, CLT art. 71)`);
        if (a.maiorIntervalo > 120) oc('intervalo-longo', 'alerta', `Intervalo de ${hhmm(a.maiorIntervalo)}, acima de 2 horas (exige acordo escrito, CLT art. 71)`);
        // Limite diário (art. 59)
        if (a.trabalhado > c.limiteDia) oc('limite', 'infracao', `Jornada de ${hhmm(a.trabalhado)}, acima de ${hhmm(c.limiteDia)} (até 2 horas extras por dia, CLT art. 59)`);
        // Domingo e feriado
        const dow = new Date(r.data + 'T00:00:00Z').getUTCDay();
        if (ehFeriado(r.data)) oc('feriado', 'alerta', 'Trabalho em feriado nacional (pagar em dobro ou compensar, Lei 605/1949)');
        else if (dow === 0) oc('domingo', 'alerta', 'Trabalho em domingo (confira a folga compensatória e a escala)');
        if (a.noturnoRelogio) oc('noturno', 'info', `${hhmm(a.noturnoRelogio)} no horário noturno = ${hhmm(a.noturnoReduzido)} reduzidas`);
        // Semana (seg–dom)
        const seg = dn - ((dow + 6) % 7);
        semanas.set(seg, (semanas.get(seg) || 0) + a.trabalhado);
        d.semana = seg;
        Object.assign(tot, { dias: tot.dias + 1, trabalhado: tot.trabalhado + a.computado, extra: tot.extra + a.extra, falta: tot.falta + a.falta, noturno: tot.noturno + a.noturnoReduzido, suprimido: tot.suprimido + a.suprimido });
        dias.push(d);
        anterior = { dia: dn, fim: a.fim };
        ultimoDia = r.data;
      }
      // Jornada semanal (CF art. 7º, XIII): alerta no último dia trabalhado da semana
      for (const [seg, min] of semanas) {
        if (min <= c.jornadaSemana) continue;
        const ult = dias.filter((d) => (d.identificador || d.nome || '—') === k && d.semana === seg).pop();
        if (ult) {
          ult.ocorrencias.push({ tipo: 'semana', nivel: 'alerta', texto: `Semana com ${hhmm(min)} trabalhadas (acima de ${hhmm(c.jornadaSemana)})` });
          tot.ocorrencias.semana = (tot.ocorrencias.semana || 0) + 1;
          if (ult.status === 'ok') ult.status = 'alerta';
        }
      }
      tot.infracoes = ['interjornada', 'intervalo', 'limite', 'folga'].reduce((a, t) => a + (tot.ocorrencias[t] || 0), 0);
      resumo.push(tot);
    }
    return { dias, resumo };
  }

  // ---------- CSV ----------
  const chave = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function processarLote(texto, cfg) {
    const { linhas } = I.parseCSV(texto);
    if (!linhas.length) throw new Error('Arquivo vazio');
    const cab = linhas[0].map(chave);
    const pos = (nomes) => { for (const n of nomes) { const i = cab.indexOf(n); if (i >= 0) return i; } return -1; };
    const iId = pos(['identificador', 'matricula', 'id', 'codigo', 'cpf']), iNome = pos(['nome', 'funcionario', 'colaborador']);
    const iData = pos(['data', 'dia', 'datamarcacao']), iJor = pos(['jornadaprevista', 'jornada', 'horasprevistas']);
    const iMarc = pos(['marcacoes', 'batidas', 'marcacao']);
    const colsMarca = [];
    for (let n = 1; n <= 6; n++) {
      const e = pos(['entrada' + n, 'e' + n]), s = pos(['saida' + n, 's' + n]);
      if (e >= 0) colsMarca.push(e);
      if (s >= 0) colsMarca.push(s);
    }
    if (iData < 0) throw new Error('Coluna "data" não encontrada. Baixe o modelo de layout e confira o cabeçalho.');
    if (iMarc < 0 && !colsMarca.length) throw new Error('Nenhuma coluna de marcação encontrada (entrada1, saida1… ou marcacoes).');
    const val = (l, i) => (i >= 0 ? String(l[i] == null ? '' : l[i]).trim() : '');
    const regs = [];
    for (let i = 1; i < linhas.length; i++) {
      const l = linhas[i];
      if (l.every((x) => !String(x || '').trim())) continue;
      const r = { linha: i + 1, identificador: val(l, iId), nome: val(l, iNome), data: data(val(l, iData)) };
      const brutas = iMarc >= 0 ? val(l, iMarc).split(/[\s|,]+/).filter(Boolean) : colsMarca.map((c) => val(l, c)).filter(Boolean);
      r.marcas = brutas.map(minutos);
      const jt = val(l, iJor);
      if (jt) { const j = minutos(jt.length <= 2 ? jt + ':00' : jt); if (isNaN(j) || j === null) r.erroLeitura = 'jornada prevista inválida'; else r.jornada = j; }
      if (!r.data) { r.erroLeitura = 'data inválida (use DD/MM/AAAA)'; r.data = '0000-00-00'; }
      else if (r.marcas.some((m) => isNaN(m))) r.erroLeitura = 'marcação com horário inválido (use HH:MM)';
      regs.push(r);
    }
    return analisar(regs, cfg);
  }

  const api = { PADRAO, minutos, hhmm, data, noturnos, analisarDia, analisar, processarLote };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Jornada = api;
})(typeof window !== 'undefined' ? window : globalThis);
