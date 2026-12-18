/* Ferramentas dBtz · motor de cálculo de horas extras, adicional noturno e DSR (CLT)
 * Puro (sem DOM). Depende de irrf.js (window.IRRF ou require) para números e CSV.
 */
(function (root) {
  'use strict';
  const I = root.IRRF || (typeof require !== 'undefined' ? require('./irrf.js') : null);
  const r2 = I.r2;
  const pos = (v) => Math.max(0, +v || 0);

  // Salário mínimo nacional (base da insalubridade)
  const SALARIO_MINIMO = [['2026-01', 1621.00], ['2025-01', 1518.00], ['2024-01', 1412.00], ['2023-05', 1320.00]];
  const minimoEm = (comp) => (SALARIO_MINIMO.find(([d]) => comp >= d) || SALARIO_MINIMO[SALARIO_MINIMO.length - 1])[1];

  // Horas: aceita "10:30", "10h30", "10,5" ou número
  function horas(v) {
    if (typeof v === 'number') return v;
    const t = String(v == null ? '' : v).trim().toLowerCase();
    if (!t) return 0;
    const m = t.match(/^(\d+)\s*[:h]\s*(\d{1,2})?\s*(min)?$/);
    if (m) {
      const min = +(m[2] || 0);
      if (min >= 60) return NaN;
      return +m[1] + min / 60;
    }
    const n = I.num(t);
    return n;
  }
  const hhmm = (h) => { const tot = Math.round(h * 60); return Math.floor(tot / 60) + ':' + String(tot % 60).padStart(2, '0'); };

  // ---------- Feriados nacionais ----------
  function pascoa(ano) {
    const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
      g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
      l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mes = Math.floor((h + l - 7 * m + 114) / 31),
      dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(Date.UTC(ano, mes - 1, dia));
  }
  function feriadosNacionais(ano) {
    const f = [['01-01', 'Confraternização Universal'], ['04-21', 'Tiradentes'], ['05-01', 'Dia do Trabalho'], ['09-07', 'Independência'],
      ['10-12', 'Nossa Senhora Aparecida'], ['11-02', 'Finados'], ['11-15', 'Proclamação da República'], ['12-25', 'Natal']];
    if (ano >= 2024) f.push(['11-20', 'Dia Nacional de Zumbi e da Consciência Negra']);
    const sexta = new Date(pascoa(ano).getTime() - 2 * 86400000);
    f.push([sexta.toISOString().slice(5, 10), 'Sexta-feira da Paixão']);
    return f.map(([md, nome]) => ({ data: ano + '-' + md, nome })).sort((a, b) => (a.data < b.data ? -1 : 1));
  }

  /** Dias úteis e de repouso do mês. sabadoUtil: sábado conta como dia útil (padrão). */
  function calendario(comp, feriadosExtra, sabadoUtil) {
    const [ano, mes] = comp.split('-').map(Number);
    const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    const nac = feriadosNacionais(ano).filter((f) => f.data.slice(0, 7) === comp);
    const datasFer = new Set(nac.map((f) => f.data));
    let domingos = 0, feriados = 0, uteis = 0, sabados = 0;
    for (let d = 1; d <= ultimo; d++) {
      const dt = new Date(Date.UTC(ano, mes - 1, d));
      const iso = dt.toISOString().slice(0, 10), dow = dt.getUTCDay();
      if (dow === 0) domingos++;
      else if (datasFer.has(iso)) feriados++;
      else if (dow === 6 && !sabadoUtil) sabados++;
      else uteis++;
    }
    const extra = Math.max(0, Math.floor(+feriadosExtra || 0));
    feriados += extra; uteis -= extra;
    return { dias: ultimo, domingos, feriados, feriadosNacionais: nac, uteis, repouso: domingos + feriados, sabadosNaoUteis: sabadoUtil ? 0 : sabados };
  }

  /**
   * e = { competencia, salario, divisor, he50, he100, heOutroPerc, heOutroHoras, heNoturnas50, noturnas, noturnoPerc, horasReduzidas,
   *       periculosidade (bool), insalubridade (0|10|20|40), feriadosExtra, sabadoNaoUtil (bool) }
   * opcoes (diagnóstico) = { divisor, semDsr, semReducaoNoturna, semAdicionaisNaBase, sabadoNaoUtil, semFeriados }
   */
  function calcular(e, opcoes) {
    const op = opcoes || {};
    const comp = I.competencia(e.competencia);
    if (!comp) throw new Error('competência inválida');
    const salario = pos(e.salario);
    if (!salario) throw new Error('informe o salário');
    const divisor = op.divisor || pos(e.divisor) || 220;

    const peric = e.periculosidade ? salario * 0.30 : 0;
    const grau = [0, 10, 20, 40].includes(+e.insalubridade) ? +e.insalubridade : 0;
    const minimo = minimoEm(comp);
    const insal = minimo * grau / 100;
    const baseHora = salario + (op.semAdicionaisNaBase ? 0 : peric + insal);
    const vh = baseHora / divisor;

    const lH = (campo, nome) => { const h = horas(e[campo]); if (isNaN(h) || h < 0) throw new Error(nome + ' inválidas'); return h; };
    const h50 = lH('he50', 'horas extras 50%'), h100 = lH('he100', 'horas extras 100%'), hOut = lH('heOutroHoras', 'horas extras (outro %)');
    const hNotHe = lH('heNoturnas50', 'horas extras noturnas');
    const hNot = lH('noturnas', 'horas noturnas');
    const pOut = pos(e.heOutroPerc) / 100;
    const pNot = (e.noturnoPerc === undefined || e.noturnoPerc === null || e.noturnoPerc === '' ? 20 : pos(e.noturnoPerc)) / 100;
    const fatorRed = e.horasReduzidas || op.semReducaoNoturna ? 1 : 60 / 52.5; // hora noturna de 52min30s (art. 73, § 1º)

    const verbas = [];
    const V = (cod, desc, ref, valor, dsr) => { if (valor > 0.004) verbas.push({ cod, desc, ref, valor: r2(valor), dsr }); };
    V('peric', 'Adicional de periculosidade (30%)', '', peric, false);
    V('insal', `Adicional de insalubridade (${grau}% do mínimo)`, '', insal, false);
    V('he50', 'Horas extras 50%', hhmm(h50), h50 * vh * 1.5, true);
    V('he100', 'Horas extras 100%', hhmm(h100), h100 * vh * 2, true);
    if (pOut) V('heout', `Horas extras ${r2(pOut * 100)}%`, hhmm(hOut), hOut * vh * (1 + pOut), true);
    const hNotRed = hNot * fatorRed;
    V('noturno', `Adicional noturno (${r2(pNot * 100)}%)`, hhmm(hNotRed) + (fatorRed > 1 ? ' red.' : ''), hNotRed * vh * pNot, true);
    const hNotHeRed = hNotHe * fatorRed;
    V('henot', 'Horas extras noturnas 50%', hhmm(hNotHeRed) + (fatorRed > 1 ? ' red.' : ''), hNotHeRed * vh * (1 + pNot) * 1.5, true);

    const cal = calendario(comp, op.semFeriados ? 0 : e.feriadosExtra, !(e.sabadoNaoUtil || op.sabadoNaoUtil));
    const cal2 = op.semFeriados ? (() => { const c = calendario(comp, 0, !(e.sabadoNaoUtil || op.sabadoNaoUtil)); c.uteis += c.feriados; c.repouso -= c.feriados; c.feriados = 0; return c; })() : cal;
    const baseDsr = verbas.filter((v) => v.dsr).reduce((a, v) => a + v.valor, 0);
    // Súmula 172 do TST e Lei 605/1949: variáveis ÷ dias úteis × domingos e feriados
    const dsr = op.semDsr || !cal2.uteis ? 0 : baseDsr / cal2.uteis * cal2.repouso;
    V('dsr', 'DSR sobre horas extras e adicional noturno', `${cal2.repouso}/${cal2.uteis} dias`, dsr, false);

    const totalVariaveis = r2(verbas.filter((v) => v.cod !== 'peric' && v.cod !== 'insal').reduce((a, v) => a + v.valor, 0));
    const total = r2(verbas.reduce((a, v) => a + v.valor, 0));
    return {
      competencia: comp, salario: r2(salario), divisor, baseHora: r2(baseHora), valorHora: r2(vh), valorHoraExato: vh, minimo, grau,
      verbas, baseDsr: r2(baseDsr), dsr: r2(dsr), calendario: cal2, totalVariaveis, totalAdicionais: total, remuneracao: r2(salario + total),
      fgts: r2(total * 0.08), horasNoturnasReduzidas: hNotRed, fatorReducao: fatorRed
    };
  }

  function diagnosticar(e, informado, tol) {
    const t = tol == null ? 0.01 : tol;
    const bate = (op) => { try { return Math.abs(calcular(e, op).totalVariaveis - informado) <= t + 1e-9; } catch (_) { return false; } };
    if (bate({ semDsr: true })) return 'Bate sem o DSR sobre as horas extras (Súmula 172 do TST)';
    const div = pos(e.divisor) || 220;
    for (const d of [220, 200, 180, 150, 210]) if (d !== div && bate({ divisor: d })) return `Bate com divisor ${d} (o informado é ${div})`;
    if (horas(e.noturnas) || horas(e.heNoturnas50)) { if (bate({ semReducaoNoturna: true })) return 'Bate sem converter para hora noturna reduzida (52min30s)'; }
    if ((e.periculosidade || +e.insalubridade) && bate({ semAdicionaisNaBase: true })) return 'Bate sem integrar periculosidade/insalubridade ao valor da hora (Súmula 132 e OJ 47 do TST)';
    if (bate({ sabadoNaoUtil: true })) return 'Bate considerando o sábado como dia não útil no DSR';
    if (bate({ semFeriados: true })) return 'Bate sem os feriados no DSR';
    return '';
  }

  // ---------- Lote CSV ----------
  const chave = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const COLUNAS = {
    identificador: ['identificador', 'id', 'matricula', 'codigo', 'cpf'],
    nome: ['nome', 'funcionario', 'colaborador'],
    competencia: ['competencia', 'periodo', 'mesano'],
    salario: ['salario', 'salariobase'],
    divisor: ['divisor', 'jornadamensal', 'horasmes'],
    he50: ['he50', 'horasextras50', 'horasextra50'],
    he100: ['he100', 'horasextras100', 'horasextra100'],
    heOutroPerc: ['heoutroperc', 'heoutropercentual'],
    heOutroHoras: ['heoutrohoras'],
    heNoturnas50: ['henoturnas50', 'horasextrasnoturnas'],
    noturnas: ['noturnas', 'horasnoturnas'],
    noturnoPerc: ['noturnoperc', 'percentualnoturno'],
    periculosidade: ['periculosidade'],
    insalubridade: ['insalubridade', 'insalubridadegrau', 'grauinsalubridade'],
    feriadosExtra: ['feriadosextra', 'feriadoslocais', 'feriadosmunicipais'],
    informado: ['totalinformado', 'totalvariaveisinformado', 'informado']
  };
  const sim = (v) => /^(s|sim|1|x|true)$/.test(chave(v));

  function processarLote(texto, opcoes) {
    const tol = opcoes && opcoes.tolerancia != null ? opcoes.tolerancia : 0.01;
    const compPadrao = opcoes && opcoes.competencia;
    const { linhas } = I.parseCSV(texto);
    if (!linhas.length) throw new Error('Arquivo vazio');
    const cab = linhas[0].map(chave);
    const idx = {};
    for (const [k, nomes] of Object.entries(COLUNAS)) {
      idx[k] = nomes.map((n) => cab.indexOf(n)).find((i) => i >= 0);
      if (idx[k] === undefined) idx[k] = -1;
    }
    if (idx.salario < 0) throw new Error('Coluna "salario" não encontrada. Baixe o modelo de layout e confira o cabeçalho.');
    const val = (l, k) => (idx[k] >= 0 ? String(l[idx[k]] == null ? '' : l[idx[k]]).trim() : '');
    const out = [];
    for (let i = 1; i < linhas.length; i++) {
      const l = linhas[i];
      const item = { linha: i + 1, identificador: val(l, 'identificador'), nome: val(l, 'nome') };
      try {
        const numOpc = (k, nome) => { const s = val(l, k); if (!s) return null; const n = I.num(s); if (isNaN(n)) throw new Error(nome + ' inválido'); return n; };
        const comp = I.competencia(val(l, 'competencia') || compPadrao || '');
        if (!comp) throw new Error('competência inválida (use MM/AAAA)');
        const salario = numOpc('salario', 'salário');
        if (salario === null) throw new Error('salário vazio');
        const entrada = {
          competencia: comp, salario, divisor: numOpc('divisor', 'divisor') || 220,
          he50: val(l, 'he50'), he100: val(l, 'he100'), heOutroPerc: numOpc('heOutroPerc', 'percentual') || 0, heOutroHoras: val(l, 'heOutroHoras'),
          heNoturnas50: val(l, 'heNoturnas50'), noturnas: val(l, 'noturnas'), noturnoPerc: numOpc('noturnoPerc', 'percentual noturno'),
          periculosidade: sim(val(l, 'periculosidade')), insalubridade: numOpc('insalubridade', 'grau de insalubridade') || 0,
          feriadosExtra: numOpc('feriadosExtra', 'feriados') || 0
        };
        const r = calcular(entrada);
        const informado = numOpc('informado', 'total informado');
        Object.assign(item, { entrada, resultado: r, informado });
        if (informado === null) item.status = 'calculado';
        else {
          item.diferenca = r2(informado - r.totalVariaveis);
          item.status = Math.abs(item.diferenca) <= tol + 1e-9 ? 'ok' : 'divergente';
          if (item.status === 'divergente') item.diagnostico = diagnosticar(entrada, informado, tol);
        }
      } catch (err) { item.status = 'erro'; item.erro = err.message; }
      out.push(item);
    }
    return { linhas: out };
  }

  const api = { SALARIO_MINIMO, minimoEm, horas, hhmm, pascoa, feriadosNacionais, calendario, calcular, diagnosticar, processarLote };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HorasExtras = api;
})(typeof window !== 'undefined' ? window : globalThis);
