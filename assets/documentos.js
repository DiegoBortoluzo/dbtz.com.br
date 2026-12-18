/* Ferramentas dBtz · validação de CPF, PIS/PASEP/NIT e CNPJ (inclusive alfanumérico)
 * Puro (sem DOM). Depende de irrf.js (CSV).
 */
(function (root) {
  'use strict';
  const I = root.IRRF || (typeof require !== 'undefined' ? require('./irrf.js') : null);

  const soDig = (s) => String(s == null ? '' : s).replace(/\D/g, '');
  const repetido = (s) => /^(.)\1+$/.test(s);
  const mod11 = (nums, pesos) => { const r = nums.reduce((a, n, i) => a + n * pesos[i], 0) % 11; return r < 2 ? 0 : 11 - r; };

  function cpf(v) {
    const d = soDig(v);
    if (!d) return { valido: false, motivo: 'vazio' };
    if (d.length !== 11) return { valido: false, motivo: `tem ${d.length} dígitos (o CPF tem 11)` };
    if (repetido(d)) return { valido: false, motivo: 'todos os dígitos iguais' };
    const n = [...d].map(Number);
    const d1 = mod11(n.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = mod11([...n.slice(0, 9), d1], [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]);
    if (d1 !== n[9] || d2 !== n[10]) return { valido: false, motivo: `dígitos verificadores não conferem (deveriam ser ${d1}${d2})` };
    return { valido: true, numero: d, formatado: `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`, regiao: REGIAO_FISCAL[n[8]] };
  }

  // PIS/PASEP/NIT/NIS: pesos 3,2,9,8,7,6,5,4,3,2; DV = 11 - resto (10 ou 11 viram 0)
  function pis(v) {
    const d = soDig(v);
    if (!d) return { valido: false, motivo: 'vazio' };
    if (d.length !== 11) return { valido: false, motivo: `tem ${d.length} dígitos (o PIS/NIT tem 11)` };
    if (repetido(d)) return { valido: false, motivo: 'todos os dígitos iguais' };
    const n = [...d].map(Number);
    const r = 11 - (n.slice(0, 10).reduce((a, x, i) => a + x * [3, 2, 9, 8, 7, 6, 5, 4, 3, 2][i], 0) % 11);
    const dv = r >= 10 ? 0 : r;
    if (dv !== n[10]) return { valido: false, motivo: `dígito verificador não confere (deveria ser ${dv})` };
    return { valido: true, numero: d, formatado: `${d.slice(0, 3)}.${d.slice(3, 8)}.${d.slice(8, 10)}-${d.slice(10)}` };
  }

  // CNPJ numérico e alfanumérico (IN RFB 2.229/2024): valor do caractere = código ASCII − 48
  function cnpj(v) {
    const s = String(v == null ? '' : v).toUpperCase().replace(/[.\-/\s]/g, '');
    if (!s) return { valido: false, motivo: 'vazio' };
    if (!/^[0-9A-Z]{12}\d{2}$/.test(s)) return { valido: false, motivo: s.length !== 14 ? `tem ${s.length} caracteres (o CNPJ tem 14)` : 'caracteres inválidos (os 12 primeiros podem ser letras ou números; os 2 últimos, só números)' };
    if (repetido(s)) return { valido: false, motivo: 'todos os caracteres iguais' };
    const n = [...s].map((c) => c.charCodeAt(0) - 48);
    const d1 = mod11(n.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    const d2 = mod11([...n.slice(0, 12), d1], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
    if (d1 !== n[12] || d2 !== n[13]) return { valido: false, motivo: `dígitos verificadores não conferem (deveriam ser ${d1}${d2})` };
    return { valido: true, numero: s, formatado: `${s.slice(0, 2)}.${s.slice(2, 5)}.${s.slice(5, 8)}/${s.slice(8, 12)}-${s.slice(12)}`, alfanumerico: /[A-Z]/.test(s), matriz: s.slice(8, 12) === '0001' };
  }

  const REGIAO_FISCAL = ['RS', 'DF, GO, MS, MT e TO', 'AC, AM, AP, PA, RO e RR', 'CE, MA e PI', 'AL, PB, PE e RN', 'BA e SE', 'MG', 'ES e RJ', 'SP', 'PR e SC'];

  /** Identifica o documento pelo formato e valida. 11 dígitos: testa CPF e PIS. */
  function identificar(v) {
    const bruto = String(v == null ? '' : v).trim();
    if (!bruto) return null;
    const alnum = bruto.toUpperCase().replace(/[.\-/\s]/g, '');
    if (alnum.length === 14) return { tipo: 'CNPJ', entrada: bruto, ...cnpj(alnum) };
    const d = soDig(bruto);
    if (d.length === 11 || d.length === 10 || d.length === 9) {
      const c = cpf(d), p = pis(d);
      if (c.valido && p.valido) return { tipo: 'CPF ou PIS', entrada: bruto, valido: true, numero: d, formatado: c.formatado + ' / ' + p.formatado, ambos: true };
      if (c.valido) return { tipo: 'CPF', entrada: bruto, ...c };
      if (p.valido) return { tipo: 'PIS/NIT', entrada: bruto, ...p };
      if (d.length === 11 && /^[12]/.test(d) && /\./.test(bruto) && /^\d{3}\.\d{5}\./.test(bruto)) return { tipo: 'PIS/NIT', entrada: bruto, ...p };
      const zeros = d.length < 11 ? cpf(d.padStart(11, '0')) : null;
      if (zeros && zeros.valido) return { tipo: 'CPF', entrada: bruto, ...zeros, aviso: 'zeros à esquerda faltando (comum quando o Excel converte o CPF em número)' };
      return { tipo: 'CPF', entrada: bruto, ...c };
    }
    return { tipo: '?', entrada: bruto, valido: false, motivo: `formato não reconhecido (${d.length} dígitos)` };
  }

  /** Lista colada: um documento por linha (ou separados por ; , espaço). */
  function validarLista(texto) {
    const itens = String(texto || '').split(/[\r\n;,\t]+/).map((s) => s.trim()).filter(Boolean);
    const vistos = new Map();
    return itens.map((s, i) => {
      const r = identificar(s);
      if (r && r.valido) {
        const k = r.numero;
        if (vistos.has(k)) r.duplicado = vistos.get(k);
        else vistos.set(k, i + 1);
      }
      return { linha: i + 1, ...r };
    });
  }

  // ---------- CSV de funcionários ----------
  const chave = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function dataNasc(v) {
    const t = String(v || '').trim();
    if (!t) return { vazio: true };
    const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/) || t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return { erro: 'data de nascimento inválida' };
    const [a, mes, d] = t.includes('/') ? [+m[3], +m[2], +m[1]] : [+m[1], +m[2], +m[3]];
    const dt = new Date(Date.UTC(a, mes - 1, d));
    if (dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== d) return { erro: 'data de nascimento inexistente' };
    const hoje = new Date();
    let idade = hoje.getUTCFullYear() - a - (hoje.getUTCMonth() + 1 < mes || (hoje.getUTCMonth() + 1 === mes && hoje.getUTCDate() < d) ? 1 : 0);
    if (idade < 14) return { erro: `idade de ${idade} anos (menor de 14 não pode ter vínculo de emprego)` };
    if (idade > 100) return { erro: `idade de ${idade} anos: confira a data` };
    return { idade, menor: idade < 18 };
  }

  function processarLote(texto) {
    const { linhas } = I.parseCSV(texto);
    if (!linhas.length) throw new Error('Arquivo vazio');
    const cab = linhas[0].map(chave);
    const pos = (nomes) => { for (const n of nomes) { const i = cab.indexOf(n); if (i >= 0) return i; } return -1; };
    const ix = { id: pos(['identificador', 'matricula', 'id', 'codigo']), nome: pos(['nome', 'funcionario', 'colaborador']), cpf: pos(['cpf']),
      pis: pos(['pis', 'pispasep', 'nit', 'nis', 'pasep']), nasc: pos(['datanascimento', 'nascimento', 'dtnascimento', 'datadenascimento']), cnpj: pos(['cnpj', 'cnpjempregador']) };
    if (ix.cpf < 0 && ix.pis < 0 && ix.cnpj < 0) throw new Error('Nenhuma coluna "cpf", "pis" ou "cnpj" encontrada. Baixe o modelo de layout e confira o cabeçalho.');
    const val = (l, i) => (i >= 0 ? String(l[i] == null ? '' : l[i]).trim() : '');
    const out = [], porCpf = new Map(), porPis = new Map();
    for (let i = 1; i < linhas.length; i++) {
      const l = linhas[i];
      if (l.every((x) => !String(x || '').trim())) continue;
      const item = { linha: i + 1, identificador: val(l, ix.id), nome: val(l, ix.nome), erros: [], alertas: [] };
      if (ix.cpf >= 0) {
        const bruto = val(l, ix.cpf);
        let r = cpf(bruto);
        if (!r.valido && bruto && soDig(bruto).length < 11) { const z = cpf(soDig(bruto).padStart(11, '0')); if (z.valido) { r = z; item.alertas.push('CPF sem os zeros à esquerda (o Excel costuma cortar)'); } }
        item.cpf = { entrada: bruto, ...r };
        if (!bruto) item.erros.push('CPF vazio');
        else if (!r.valido) item.erros.push('CPF inválido: ' + r.motivo);
        else { if (porCpf.has(r.numero)) item.erros.push(`CPF repetido (também na linha ${porCpf.get(r.numero)})`); else porCpf.set(r.numero, item.linha); }
      }
      if (ix.pis >= 0) {
        const bruto = val(l, ix.pis);
        const r = pis(bruto);
        item.pis = { entrada: bruto, ...r };
        if (bruto && !r.valido) item.erros.push('PIS/NIT inválido: ' + r.motivo);
        else if (r.valido) {
          if (porPis.has(r.numero)) item.erros.push(`PIS/NIT repetido (também na linha ${porPis.get(r.numero)})`); else porPis.set(r.numero, item.linha);
          if (item.cpf && item.cpf.valido && item.cpf.numero === r.numero) item.erros.push('PIS/NIT igual ao CPF');
        }
      }
      if (ix.cnpj >= 0) {
        const bruto = val(l, ix.cnpj);
        if (bruto) { const r = cnpj(bruto); item.cnpj = { entrada: bruto, ...r }; if (!r.valido) item.erros.push('CNPJ inválido: ' + r.motivo); }
      }
      if (ix.nome >= 0 && !item.nome) item.alertas.push('nome vazio');
      if (ix.nasc >= 0) {
        const n = dataNasc(val(l, ix.nasc));
        if (n.erro) item.erros.push(n.erro);
        else if (n.menor) item.alertas.push(`menor de 18 anos (${n.idade}): confira as restrições de jornada e atividade`);
        item.idade = n.idade;
      }
      item.status = item.erros.length ? 'erro' : item.alertas.length ? 'alerta' : 'ok';
      out.push(item);
    }
    return { linhas: out };
  }

  const api = { cpf, pis, cnpj, identificar, validarLista, dataNasc, processarLote, REGIAO_FISCAL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Documentos = api;
})(typeof window !== 'undefined' ? window : globalThis);
