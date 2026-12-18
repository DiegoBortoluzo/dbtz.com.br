/* Calculadora IRRF · dBtz Tecnologia
 * Motor de cálculo puro (sem DOM). Funciona no navegador (window.IRRF) e no Node (module.exports).
 */
(function (root) {
  'use strict';

  // ---------- Tabelas legais ----------
  // IRRF: faixas [limite superior, alíquota, parcela a deduzir]; vigência pela competência (AAAA-MM).
  const TABELAS_IRRF = [
    {
      desde: '2026-01', ate: null,
      nome: '2026 · Lei 15.191/2025 + redução da Lei 15.270/2025',
      faixas: [[2428.80, 0, 0], [2826.65, 0.075, 182.16], [3751.05, 0.15, 394.16], [4664.68, 0.225, 675.49], [null, 0.275, 908.73]],
      dependente: 189.59, simplificado: 607.20,
      // Redução sobre o imposto: até 5.000,00 zera o imposto (limite 312,89);
      // de 5.000,01 a 7.350,00 reduz 978,62 − 0,133145 × rendimentos tributáveis.
      reducao: { ate: 5000.00, max: 312.89, parcialAte: 7350.00, a: 978.62, b: 0.133145 }
    },
    {
      desde: '2025-05', ate: '2025-12',
      nome: 'Maio a dez/2025 · MP 1.294/2025 e Lei 15.191/2025',
      faixas: [[2428.80, 0, 0], [2826.65, 0.075, 182.16], [3751.05, 0.15, 394.16], [4664.68, 0.225, 675.49], [null, 0.275, 908.73]],
      dependente: 189.59, simplificado: 607.20, reducao: null
    },
    {
      desde: '2024-02', ate: '2025-04',
      nome: 'Fev/2024 a abr/2025 · Lei 14.848/2024',
      faixas: [[2259.20, 0, 0], [2826.65, 0.075, 169.44], [3751.05, 0.15, 381.44], [4664.68, 0.225, 662.77], [null, 0.275, 896.00]],
      dependente: 189.59, simplificado: 564.80, reducao: null
    },
    {
      desde: '2023-05', ate: '2024-01',
      nome: 'Maio/2023 a jan/2024 · Lei 14.663/2023',
      faixas: [[2112.00, 0, 0], [2826.65, 0.075, 158.40], [3751.05, 0.15, 370.40], [4664.68, 0.225, 651.73], [null, 0.275, 884.96]],
      dependente: 189.59, simplificado: 528.00, reducao: null
    }
  ];

  // INSS do empregado: faixas progressivas [limite superior, alíquota]; a última é o teto.
  const TABELAS_INSS = [
    { desde: '2026-01', nome: '2026 · Portaria Interministerial MPS/MF 13/2026', faixas: [[1621.00, 0.075], [2902.84, 0.09], [4354.27, 0.12], [8475.55, 0.14]] },
    { desde: '2025-01', nome: '2025 · Portaria Interministerial MPS/MF 6/2025', faixas: [[1518.00, 0.075], [2793.88, 0.09], [4190.83, 0.12], [8157.41, 0.14]] },
    { desde: '2024-01', nome: '2024 · Portaria Interministerial MPS/MF 2/2024', faixas: [[1412.00, 0.075], [2666.68, 0.09], [4000.03, 0.12], [7786.02, 0.14]] },
    { desde: '2023-05', nome: 'Maio/2023 · Portaria Interministerial MPS/MF 27/2023', faixas: [[1320.00, 0.075], [2571.29, 0.09], [3856.94, 0.12], [7507.49, 0.14]] }
  ];

  const COMPETENCIA_MINIMA = '2023-05';
  const TIPOS = { mensal: 'Salário mensal', '13': '13º salário', ferias: 'Férias' };

  const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;

  function tabelaIRRF(comp) {
    return TABELAS_IRRF.find((t) => comp >= t.desde && (!t.ate || comp <= t.ate)) || null;
  }
  function tabelaINSS(comp) {
    return TABELAS_INSS.find((t) => comp >= t.desde) || null;
  }
  // Tabela imediatamente anterior (usada no diagnóstico de divergências)
  function tabelaAnterior(t) {
    const i = TABELAS_IRRF.indexOf(t);
    return i >= 0 ? TABELAS_IRRF[i + 1] || null : null;
  }

  function calcINSS(base, tab) {
    const faixas = tab.faixas;
    const teto = faixas[faixas.length - 1][0];
    const b = Math.max(0, Math.min(base, teto));
    let anterior = 0, total = 0;
    const detalhe = [];
    for (const [lim, aliq] of faixas) {
      if (b > anterior) {
        const parte = Math.min(b, lim) - anterior;
        total += parte * aliq;
        detalhe.push({ de: anterior, ate: lim, aliq, parte: r2(parte), valor: r2(parte * aliq) });
      }
      anterior = lim;
    }
    return { valor: r2(total), teto, limitado: base > teto, detalhe };
  }

  function faixaDe(base, tab) {
    for (let i = 0; i < tab.faixas.length; i++) {
      const f = tab.faixas[i];
      if (f[0] === null || base <= f[0]) return { indice: i, aliq: f[1], parcela: f[2] };
    }
    const u = tab.faixas[tab.faixas.length - 1];
    return { indice: tab.faixas.length - 1, aliq: u[1], parcela: u[2] };
  }

  function calcReducao(rend, imposto, tab) {
    const red = tab.reducao;
    if (!red || imposto <= 0) return 0;
    if (rend <= red.ate) return r2(Math.min(imposto, red.max));
    if (rend <= red.parcialAte) return r2(Math.min(imposto, Math.max(0, red.a - red.b * rend)));
    return 0;
  }

  // Normaliza competência: aceita AAAA-MM, MM/AAAA, AAAAMM, AAAA/MM, M/AAAA
  function competencia(v) {
    const t = String(v == null ? '' : v).trim();
    let m, ano, mes;
    if ((m = t.match(/^(\d{4})[-/.]?(\d{1,2})$/))) [ano, mes] = [m[1], +m[2]];
    else if ((m = t.match(/^(\d{1,2})[-/.](\d{4})$/))) [ano, mes] = [m[2], +m[1]];
    else if ((m = t.match(/^\d{1,2}\/(\d{1,2})\/(\d{4})$/))) [ano, mes] = [m[2], +m[1]];
    else return '';
    return mes >= 1 && mes <= 12 ? ano + '-' + String(mes).padStart(2, '0') : '';
  }

  /**
   * Calcula o IRRF retido na fonte.
   * e = { competencia, tipo ('mensal'|'13'|'ferias'), bruto, inss (null = calcular pela tabela),
   *       dependentes, pensao, previdencia, modo ('auto'|'simplificado'|'legal'), semReducao, tabela (opcional) }
   */
  function calcular(e) {
    const comp = competencia(e.competencia);
    if (!comp) throw new Error('Competência inválida');
    const tab = e.tabela || tabelaIRRF(comp);
    if (!tab) throw new Error('Competência fora das tabelas disponíveis (a partir de 05/2023)');
    const bruto = r2(Math.max(0, +e.bruto || 0));
    let inssCalc = null;
    let inss;
    if (e.inss === null || e.inss === undefined || e.inss === '') {
      const ti = tabelaINSS(comp);
      inssCalc = calcINSS(bruto, ti);
      inssCalc.tabela = ti.nome;
      inss = inssCalc.valor;
    } else inss = r2(Math.max(0, +e.inss || 0));
    const dependentes = Math.max(0, Math.floor(+e.dependentes || 0));
    const pensao = r2(Math.max(0, +e.pensao || 0));
    const previdencia = r2(Math.max(0, +e.previdencia || 0));

    const dedDep = r2(dependentes * tab.dependente);
    const legais = r2(inss + dedDep + pensao + previdencia);
    const modo = e.modo || 'auto';
    const simpl = tab.simplificado;
    const usaSimplificado = modo === 'simplificado' ? true : modo === 'legal' ? false : simpl > legais;
    const deducao = usaSimplificado ? simpl : legais;

    const montar = (ded) => {
      const base = r2(Math.max(0, bruto - ded));
      const f = faixaDe(base, tab);
      const imposto = r2(Math.max(0, base * f.aliq - f.parcela));
      return { base, faixa: f, imposto };
    };
    const esc = montar(deducao);
    const alt = montar(usaSimplificado ? legais : simpl);
    const reducao = e.semReducao ? 0 : calcReducao(bruto, esc.imposto, tab);
    const irrf = r2(esc.imposto - reducao);

    return {
      competencia: comp, tipo: TIPOS[e.tipo] ? e.tipo : 'mensal', tabela: tab,
      bruto, inss, inssCalc, dependentes, dedDep, pensao, previdencia,
      legais, simplificado: simpl, usaSimplificado, deducao: r2(deducao),
      base: esc.base, faixa: esc.faixa, aliq: esc.faixa.aliq, parcela: esc.faixa.parcela,
      imposto: esc.imposto, reducao, irrf,
      alternativa: { modo: usaSimplificado ? 'legal' : 'simplificado', base: alt.base, imposto: alt.imposto,
        irrf: r2(alt.imposto - (e.semReducao ? 0 : calcReducao(bruto, alt.imposto, tab))) },
      aliqEfetiva: bruto > 0 ? irrf / bruto : 0,
      liquido: r2(bruto - inss - pensao - previdencia - irrf)
    };
  }

  /**
   * Quando o IRRF informado diverge, testa hipóteses comuns e devolve a primeira que explica o valor.
   */
  function diagnosticar(e, informado, tolerancia) {
    const tol = tolerancia == null ? 0.01 : tolerancia;
    const bate = (r) => Math.abs(r.irrf - informado) <= tol + 1e-9;
    const base = calcular(e);
    const tentativas = [];
    tentativas.push([`Bate com ${base.usaSimplificado ? 'deduções legais' : 'desconto simplificado'} (em vez de ${base.usaSimplificado ? 'desconto simplificado' : 'deduções legais'})`,
      { ...e, modo: base.usaSimplificado ? 'legal' : 'simplificado' }]);
    if (base.tabela.reducao) tentativas.push(['Bate sem a redução da Lei 15.270/2025: o sistema não aplicou a redução', { ...e, semReducao: true }]);
    const ant = tabelaAnterior(base.tabela);
    if (ant) tentativas.push([`Bate com a tabela anterior (${ant.nome}): tabela desatualizada no sistema`, { ...e, tabela: ant }]);
    for (let d = 0; d <= 6; d++) {
      if (d !== base.dependentes) tentativas.push([`Bate com ${d} dependente(s) em vez de ${base.dependentes}`, { ...e, dependentes: d }]);
    }
    if (e.inss !== null && e.inss !== undefined && e.inss !== '') tentativas.push(['Bate com o INSS calculado pela tabela (o INSS informado parece diferente do correto)', { ...e, inss: null }]);
    for (const [msg, alt] of tentativas) {
      try { if (bate(calcular(alt))) return msg; } catch (_) { /* ignora */ }
    }
    return '';
  }

  // ---------- Números e CSV ----------
  function num(v) {
    if (typeof v === 'number') return v;
    let t = String(v == null ? '' : v).replace(/\s/g, '').replace(/^R\$/i, '');
    if (!t) return NaN;
    let neg = false;
    if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
    if (t.endsWith('-')) { neg = true; t = t.slice(0, -1); }
    if (t.startsWith('-')) { neg = true; t = t.slice(1); }
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if ((t.match(/\./g) || []).length > 1) t = t.replace(/\./g, '');
    if (!/^\d*\.?\d+$/.test(t)) return NaN;
    const n = parseFloat(t);
    return neg ? -n : n;
  }

  function parseCSV(texto) {
    texto = texto.replace(/^﻿/, '');
    const primeira = texto.split(/\r?\n/, 1)[0] || '';
    const sep = (primeira.match(/;/g) || []).length >= (primeira.match(/,/g) || []).length ? ';'
      : (primeira.match(/\t/g) || []).length ? '\t' : ',';
    const linhas = [];
    let campo = '', linha = [], aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (aspas) {
        if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
        else campo += c;
      } else if (c === '"') aspas = true;
      else if (c === sep) { linha.push(campo); campo = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && texto[i + 1] === '\n') i++;
        linha.push(campo); linhas.push(linha); linha = []; campo = '';
      } else campo += c;
    }
    if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
    return { sep, linhas: linhas.filter((l) => l.some((c) => c.trim() !== '')) };
  }

  const chaveCol = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const COLUNAS = {
    identificador: ['identificador', 'id', 'matricula', 'codigo', 'cpf'],
    nome: ['nome', 'funcionario', 'colaborador', 'descricao'],
    competencia: ['competencia', 'periodo', 'mesano', 'mes'],
    tipo: ['tipo', 'tipocalculo', 'tiporendimento'],
    rendimentos: ['rendimentostributaveis', 'rendimentos', 'bruto', 'salariobruto', 'rendimento', 'salario', 'baseirrf'],
    inss: ['inss', 'contribuicaoprevidenciaria', 'previdenciaoficial'],
    dependentes: ['dependentes', 'dependentesir', 'qtddependentes'],
    pensao: ['pensaoalimenticia', 'pensao'],
    previdencia: ['previdenciaprivada', 'previdenciacomplementar', 'funpresp'],
    informado: ['irrfinformado', 'irrf', 'irinformado', 'irrffolha', 'ir', 'impostoderenda']
  };

  function tipoDe(v) {
    const t = chaveCol(v);
    if (!t || /^(m|mensal|folha|salario|1)$/.test(t)) return 'mensal';
    if (/13|decimo|natal/.test(t)) return '13';
    if (/fer/.test(t)) return 'ferias';
    return null;
  }

  /** Lê o CSV do lote e calcula cada linha. Devolve { linhas: [...], erros: [...], colunas } */
  function processarLote(texto, opcoes) {
    const tol = opcoes && opcoes.tolerancia != null ? opcoes.tolerancia : 0.01;
    const compPadrao = opcoes && opcoes.competencia;
    const { linhas } = parseCSV(texto);
    if (!linhas.length) throw new Error('Arquivo vazio');
    const cab = linhas[0].map(chaveCol);
    const idx = {};
    for (const [k, nomes] of Object.entries(COLUNAS)) {
      idx[k] = nomes.map((n) => cab.indexOf(n)).find((i) => i >= 0);
      if (idx[k] === undefined) idx[k] = -1;
    }
    if (idx.rendimentos < 0) throw new Error('Coluna "rendimentos_tributaveis" não encontrada. Baixe o modelo de layout e confira o cabeçalho.');
    const val = (l, k) => (idx[k] >= 0 ? String(l[idx[k]] == null ? '' : l[idx[k]]).trim() : '');
    const saida = [];
    for (let i = 1; i < linhas.length; i++) {
      const l = linhas[i];
      const item = { linha: i + 1, identificador: val(l, 'identificador'), nome: val(l, 'nome') };
      try {
        const comp = competencia(val(l, 'competencia') || compPadrao || '');
        if (!comp) throw new Error('competência inválida (use MM/AAAA)');
        const tipo = tipoDe(val(l, 'tipo'));
        if (!tipo) throw new Error('tipo inválido (use MENSAL, 13 ou FERIAS)');
        const bruto = num(val(l, 'rendimentos'));
        if (isNaN(bruto)) throw new Error('rendimentos tributáveis inválidos');
        const numOpc = (k, nome) => { const s = val(l, k); if (!s) return null; const n = num(s); if (isNaN(n)) throw new Error(nome + ' inválido'); return n; };
        const entrada = {
          competencia: comp, tipo, bruto,
          inss: numOpc('inss', 'INSS'),
          dependentes: numOpc('dependentes', 'dependentes') || 0,
          pensao: numOpc('pensao', 'pensão') || 0,
          previdencia: numOpc('previdencia', 'previdência privada') || 0,
          modo: (opcoes && opcoes.modo) || 'auto'
        };
        const r = calcular(entrada);
        const informado = numOpc('informado', 'IRRF informado');
        item.entrada = entrada;
        item.resultado = r;
        item.informado = informado;
        if (informado === null) item.status = 'calculado';
        else {
          item.diferenca = r2(informado - r.irrf);
          item.status = Math.abs(item.diferenca) <= tol + 1e-9 ? 'ok' : 'divergente';
          if (item.status === 'divergente') item.diagnostico = diagnosticar(entrada, informado, tol);
        }
      } catch (err) {
        item.status = 'erro';
        item.erro = err.message;
      }
      saida.push(item);
    }
    return { linhas: saida, colunas: idx };
  }

  const LAYOUT = [
    { coluna: 'identificador', obrig: 'Não', formato: 'Texto', desc: 'Matrícula, CPF ou outro código para localizar a linha.' },
    { coluna: 'nome', obrig: 'Não', formato: 'Texto', desc: 'Nome do funcionário ou descrição.' },
    { coluna: 'competencia', obrig: 'Sim', formato: 'MM/AAAA', desc: 'Mês de pagamento: define a tabela aplicada (a partir de 05/2023). Também aceita AAAA-MM ou AAAAMM.' },
    { coluna: 'tipo', obrig: 'Não', formato: 'MENSAL, 13 ou FERIAS', desc: 'Tipo de rendimento. Vazio = MENSAL. 13º e férias têm tributação separada da folha do mês.' },
    { coluna: 'rendimentos_tributaveis', obrig: 'Sim', formato: 'Valor (1.234,56)', desc: 'Soma dos rendimentos sujeitos ao IR (salário, horas extras, adicionais etc.), antes das deduções.' },
    { coluna: 'inss', obrig: 'Não', formato: 'Valor', desc: 'INSS descontado. Vazio = calculado pela tabela progressiva da competência.' },
    { coluna: 'dependentes', obrig: 'Não', formato: 'Número inteiro', desc: 'Quantidade de dependentes para IR. Vazio = 0.' },
    { coluna: 'pensao_alimenticia', obrig: 'Não', formato: 'Valor', desc: 'Pensão alimentícia judicial descontada. Vazio = 0.' },
    { coluna: 'previdencia_privada', obrig: 'Não', formato: 'Valor', desc: 'Previdência complementar dedutível (PGBL, fundo de pensão, Funpresp). Vazio = 0.' },
    { coluna: 'irrf_informado', obrig: 'Não', formato: 'Valor', desc: 'IRRF calculado pela sua folha. Se preenchido, a linha é conferida e a diferença é apontada.' }
  ];

  const api = { TABELAS_IRRF, TABELAS_INSS, TIPOS, COMPETENCIA_MINIMA, LAYOUT, r2, num, competencia, tabelaIRRF, tabelaINSS, calcINSS, calcReducao, calcular, diagnosticar, parseCSV, processarLote };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.IRRF = api;
})(typeof window !== 'undefined' ? window : globalThis);
