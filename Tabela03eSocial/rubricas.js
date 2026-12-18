/* Ferramentas dBtz · consulta da Tabela 03 e validação de rubricas (S-1010) do eSocial
 * Puro (sem DOM). Depende de dados.js (window.ESOCIAL_DADOS ou require) e de irrf.js (CSV).
 */
(function (root) {
  'use strict';
  const D = root.ESOCIAL_DADOS || (typeof require !== 'undefined' ? require('./dados.js') : null);
  const I = root.IRRF || (typeof require !== 'undefined' ? require('../assets/irrf.js') : null);

  const GRUPOS = [
    ['10', 'Salário e verbas salariais'], ['12', 'Adicionais'], ['13', 'PLR e bolsas'], ['14', 'Abonos'], ['16', 'Ajudas de custo e diárias'],
    ['17', 'Alimentação'], ['18', 'Alimentação e benefícios'], ['19', 'Juros e atualização'], ['25', 'Prêmios e direitos'], ['28', 'Quarentena'],
    ['29', 'Empréstimos, vestuário e outras utilidades'], ['35', 'Serviços e pró-labore'], ['40', 'Complementos e salário-maternidade'],
    ['50', '13º salário'], ['55', 'Adiantamentos'], ['60', 'Verbas rescisórias'], ['61', 'Indenizações'], ['69', 'Descontos rescisórios'],
    ['70', 'Proventos de inativos e pensionistas'], ['92', 'Descontos'], ['99', 'Bases de cálculo e informativas']
  ];
  const nomeGrupo = (c) => (GRUPOS.find(([p]) => c.startsWith(p)) || [, 'Outras'])[1];

  const TP_RUBR = { 1: 'Vencimento, provento ou pensão', 2: 'Desconto', 3: 'Informativa', 4: 'Informativa dedutora' };
  const COD_CP = {
    '00': 'Não é base de cálculo', '01': 'Não é base de cálculo em função de acordos internacionais de previdência social',
    11: 'Base de cálculo - Mensal', 12: 'Base de cálculo - 13º salário', 13: 'Exclusiva do empregador - Mensal', 14: 'Exclusiva do empregador - 13º salário',
    15: 'Exclusiva do segurado - Mensal', 16: 'Exclusiva do segurado - 13º salário',
    21: 'Salário-maternidade mensal, pago pelo empregador', 22: 'Salário-maternidade 13º salário, pago pelo empregador',
    25: 'Salário-maternidade mensal, pago pelo INSS', 26: 'Salário-maternidade 13º salário, pago pelo INSS',
    31: 'Contribuição descontada do segurado - Mensal', 32: 'Contribuição descontada do segurado - 13º salário', 34: 'Contribuição descontada - SEST', 35: 'Contribuição descontada - SENAT',
    51: 'Salário-família',
    91: 'Suspensão judicial - Mensal', 92: 'Suspensão judicial - 13º salário', 93: 'Suspensão judicial - Salário-maternidade', 94: 'Suspensão judicial - Salário-maternidade 13º salário',
    95: 'Suspensão judicial - Exclusiva do empregador - Mensal', 96: 'Suspensão judicial - Exclusiva do empregador - 13º salário',
    97: 'Suspensão judicial - Exclusiva do empregador - Salário-maternidade', 98: 'Suspensão judicial - Exclusiva do empregador - Salário-maternidade 13º salário'
  };
  const COD_FGTS = {
    '00': 'Não é base de cálculo do FGTS', 11: 'Base de cálculo do FGTS mensal', 12: 'Base de cálculo do FGTS 13º salário', 21: 'Base de cálculo do FGTS aviso prévio indenizado',
    31: 'Desconto eConsignado', 91: 'Incidência suspensa por decisão judicial - FGTS mensal', 92: 'Incidência suspensa por decisão judicial - FGTS 13º salário',
    93: 'Incidência suspensa por decisão judicial - FGTS aviso prévio indenizado'
  };

  const sem = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const vigenteEm = (r, dia) => (!r.i || r.i <= dia) && (!r.f || r.f >= dia);
  const hojeIso = () => new Date().toISOString().slice(0, 10);

  /** Busca por código ou palavras (todas precisam aparecer no nome ou na descrição). */
  function buscar(termo, filtros) {
    const f = filtros || {};
    const dia = f.data || hojeIso();
    const t = sem(termo || '').trim();
    const palavras = t.split(/[\s,;/-]+/).filter((p) => p && !['de', 'do', 'da', 'e', 'em', 'a', 'o'].includes(p)).map((p) => (p.length > 3 && p.endsWith('s') ? p.slice(0, -1) : p));
    return D.t03.filter((r) => {
      if (!f.encerradas && !vigenteEm(r, dia)) return false;
      if (f.grupo && !r.c.startsWith(f.grupo)) return false;
      if (f.exclusivaSegurado && !r.s) return false;
      if (!palavras.length) return true;
      if (/^\d{1,4}$/.test(t)) return r.c.startsWith(t);
      const alvo = sem(r.c + ' ' + r.n + ' ' + r.d);
      return palavras.every((p) => alvo.includes(p));
    }).map((r) => {
      const nome = sem(r.n);
      const tokens = nome.split(/[^a-z0-9]+/);
      const score = palavras.length && !/^\d/.test(t) ? palavras.reduce((a, p) => a + (tokens.includes(p) || tokens.includes(p + 's') ? 2 : nome.includes(p) ? 1 : 0), 0) : 0;
      return { ...r, grupo: nomeGrupo(r.c), vigente: vigenteEm(r, dia), score };
    }).sort((a, b) => b.score - a.score || (a.c < b.c ? -1 : a.c > b.c ? 1 : 0));
  }

  /** Natureza vigente na data (ou a mais recente, se nenhuma estiver vigente). */
  function natureza(codigo, dia) {
    const lst = D.t03.filter((r) => r.c === String(codigo));
    if (!lst.length) return null;
    return lst.find((r) => vigenteEm(r, dia || hojeIso())) || lst[lst.length - 1];
  }
  function codIrrf(codigo, dia) {
    const lst = D.t21.filter((r) => r.c === String(codigo));
    if (!lst.length) return null;
    return lst.find((r) => vigenteEm(r, dia || hojeIso())) || lst[lst.length - 1];
  }

  const dois = (v) => { const s = String(v == null ? '' : v).trim(); return /^\d$/.test(s) ? '0' + s : s; };
  const brData = (s) => s.split('-').reverse().join('/');

  /**
   * Valida uma rubrica conforme o leiaute do S-1010.
   * r = { natureza, tipo, codIncCP, codIncIRRF, codIncFGTS, inicio (AAAA-MM) }
   * Retorna { status: 'ok'|'alerta'|'erro', erros: [], alertas: [], nat }
   */
  function validar(r) {
    const erros = [], alertas = [];
    const dia = r.inicio ? r.inicio + '-01' : hojeIso();
    const natCod = String(r.natureza == null ? '' : r.natureza).trim();
    const nat = /^\d{4}$/.test(natCod) ? natureza(natCod, dia) : null;
    if (!natCod) erros.push('Natureza da rubrica não informada');
    else if (!nat) erros.push(`Natureza ${natCod} não existe na Tabela 03`);
    else if (!vigenteEm(nat, dia)) erros.push(nat.f && nat.f < dia ? `Natureza ${natCod} encerrada em ${brData(nat.f)}` : `Natureza ${natCod} só vale a partir de ${brData(nat.i)}`);

    const tp = String(r.tipo == null ? '' : r.tipo).trim();
    if (tp && !TP_RUBR[tp]) erros.push(`Tipo de rubrica ${tp} inválido (use 1, 2, 3 ou 4)`);
    if (natCod === '9253' && tp && tp !== '2') erros.push('Natureza 9253 exige tipo 2 (desconto)');

    const cp = dois(r.codIncCP);
    if (cp) {
      if (!COD_CP[+cp] && !COD_CP[cp]) erros.push(`Código de incidência de INSS ${cp} inválido`);
      else {
        if ((cp === '15' || cp === '16') && nat && !nat.s) erros.push(`Código de INSS ${cp} (exclusiva do segurado) não é aceito para a natureza ${natCod} (REGRA_VALIDA_CODINCCP_EXC_SEGURADO)`);
        if (+cp >= 91) alertas.push(`Código de INSS ${cp} exige processo informado no S-1070`);
      }
    }
    const ir = String(r.codIncIRRF == null ? '' : r.codIncIRRF).trim();
    if (ir) {
      const t = codIrrf(ir, dia);
      if (!t) erros.push(`Código de incidência de IRRF ${ir} não existe na Tabela 21`);
      else if (!vigenteEm(t, dia)) erros.push(t.f && t.f < dia ? `Código de IRRF ${ir} encerrado em ${brData(t.f)}` : `Código de IRRF ${ir} só vale a partir de ${brData(t.i)}`);
      else if (/^9\d$|^9\d{3}$/.test(ir)) alertas.push(`Código de IRRF ${ir} exige processo informado no S-1070`);
    }
    const fg = dois(r.codIncFGTS);
    if (fg) {
      if (!COD_FGTS[+fg] && !COD_FGTS[fg]) erros.push(`Código de incidência de FGTS ${fg} inválido`);
      else {
        if (fg === '31' && natCod !== '9253') erros.push('Código de FGTS 31 (eConsignado) é exclusivo da natureza 9253');
        if (+fg >= 91) alertas.push(`Código de FGTS ${fg} exige processo informado no S-1070`);
      }
    }
    if (natCod === '9253' && fg && fg !== '31') erros.push('Natureza 9253 exige código de FGTS 31');
    if (!cp || !ir || !fg) alertas.push('Faltam códigos de incidência (' + [!cp && 'INSS', !ir && 'IRRF', !fg && 'FGTS'].filter(Boolean).join(', ') + ')');

    return { status: erros.length ? 'erro' : alertas.length ? 'alerta' : 'ok', erros, alertas, nat };
  }

  // ---------- Lote CSV ----------
  const chave = (s) => sem(s).replace(/[^a-z0-9]/g, '');
  const COLUNAS = {
    codigo: ['codigorubrica', 'codigo', 'rubrica', 'codrubr', 'verba', 'rvcod'],
    descricao: ['descricao', 'nome', 'dscrubr', 'rvdesc'],
    natureza: ['natureza', 'naturezarubrica', 'natrubr', 'naturezaesocial'],
    tipo: ['tipo', 'tiporubrica', 'tprubr'],
    codIncCP: ['codinccp', 'incidenciainss', 'inccp', 'incidenciacp'],
    codIncIRRF: ['codincirrf', 'incidenciairrf', 'incirrf', 'incidenciair'],
    codIncFGTS: ['codincfgts', 'incidenciafgts', 'incfgts'],
    inicio: ['iniciovalidade', 'inivalid', 'inicio', 'validade']
  };
  function processarLote(texto) {
    const { linhas } = I.parseCSV(texto);
    if (!linhas.length) throw new Error('Arquivo vazio');
    const cab = linhas[0].map(chave);
    const idx = {};
    for (const [k, nomes] of Object.entries(COLUNAS)) {
      idx[k] = nomes.map((n) => cab.indexOf(n)).find((i) => i >= 0);
      if (idx[k] === undefined) idx[k] = -1;
    }
    if (idx.natureza < 0) throw new Error('Coluna "natureza" não encontrada. Baixe o modelo de layout e confira o cabeçalho.');
    const val = (l, k) => (idx[k] >= 0 ? String(l[idx[k]] == null ? '' : l[idx[k]]).trim() : '');
    const out = [];
    for (let i = 1; i < linhas.length; i++) {
      const l = linhas[i];
      const ini = val(l, 'inicio');
      const comp = ini ? I.competencia(ini) : '';
      const ent = { natureza: val(l, 'natureza'), tipo: val(l, 'tipo'), codIncCP: val(l, 'codIncCP'), codIncIRRF: val(l, 'codIncIRRF'), codIncFGTS: val(l, 'codIncFGTS'), inicio: comp };
      const v = validar(ent);
      if (ini && !comp) { v.erros.unshift('Início de validade inválido (use MM/AAAA)'); v.status = 'erro'; }
      out.push({ linha: i + 1, codigo: val(l, 'codigo'), descricao: val(l, 'descricao'), entrada: ent, ...v });
    }
    return { linhas: out };
  }

  const api = { DADOS: D, GRUPOS, nomeGrupo, TP_RUBR, COD_CP, COD_FGTS, buscar, natureza, codIrrf, validar, processarLote };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Rubricas = api;
})(typeof window !== 'undefined' ? window : globalThis);
