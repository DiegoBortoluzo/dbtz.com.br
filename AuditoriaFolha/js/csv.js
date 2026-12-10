/* Leitor de CSV exportado do Protheus.
 * Aceita cabeçalho com o nome do campo (RA_NOME) ou com a descrição do SX3 ("Nome"),
 * detecta codificação e separador, identifica a tabela e mapeia as colunas para os campos.
 */
(function (root) {
  'use strict';

  // Campos usados pela auditoria. [campo, obrigatório, apelidos (títulos usuais do SX3)]
  // Os apelidos são comparados sem acento, sem pontuação e sem diferenciar maiúsculas.
  const FIL = ['filial', 'fil', 'cod filial', 'codigo filial'];
  const MAT = ['matricula', 'mat', 'matr', 'matric'];
  const PD = ['verba', 'cod verba', 'codigo verba', 'cod da verba', 'prov desc', 'provento desconto', 'pd', 'codigo'];
  const VALOR = ['valor', 'vlr lancam', 'vlr lancamento', 'valor lancamento', 'vlr lanc', 'valor lancto', 'vlr lancto', 'vlr', 'valor verba', 'vl verba'];
  const HORAS = ['horas lanc', 'horas dias', 'horas', 'hrs', 'quantidade', 'qtde', 'qtd', 'referencia', 'ref', 'horas dias'];
  const PER = ['cod periodo', 'codigo periodo', 'periodo', 'competencia', 'per calculo', 'periodo calculo', 'periodo calc'];
  const ROT = ['roteiro', 'roteiro calculo', 'rot calculo', 'cod roteiro', 'roteiro calc'];
  const CC = ['centro custo', 'centro de custo', 'c custo', 'c de custo', 'ccusto', 'cc'];
  const DATA = ['data', 'data pagto', 'dt pagto', 'data pagamento', 'dt pagamento', 'data pgto', 'dt pgto'];

  const TABELAS = {
    SRA: { prefixo: 'RA_', nome: 'Funcionários', campos: [
      ['RA_FILIAL', true, FIL], ['RA_MAT', true, MAT], ['RA_NOME', false, ['nome', 'nome funcionario', 'nome completo']],
      ['RA_CIC', false, ['cpf', 'c p f', 'cic']], ['RA_DEPIR', false, ['dep i r', 'dep ir', 'dependentes ir', 'dep irrf', 'dependentes i r', 'qtd dep ir']],
      ['RA_SITFOLH', false, ['sit folha', 'situacao folha', 'situacao', 'sit folh', 'sit na folha']],
      ['RA_ADMISSA', false, ['data admissao', 'data admis', 'dt admissao', 'dt admis', 'admissao']],
      ['RA_DEMISSA', false, ['data demissao', 'dt demissao', 'demissao', 'dt demis']],
      ['RA_CATEFD', false, ['cat esocial', 'categoria esocial', 'categ esocial', 'cat e social', 'categoria trab', 'cat efd']],
      ['RA_CC', false, CC],
      ['RA_SALARIO', false, ['salario', 'salario base', 'salario atual', 'sal atual']],
      ['RA_CATFUNC', false, ['cat func', 'categoria func', 'categoria funcional', 'cat funcional']],
      ['RA_HRSMES', false, ['hrs mensais', 'horas mensais', 'hr mensais', 'hrs mes']],
      ['RA_PIS', false, ['p i s', 'pis', 'nis', 'pis pasep', 'nit']], ['RA_NASC', false, ['data nasc', 'dt nasc', 'data nascimento', 'dt nascimento', 'nascimento']], ['RA_DEPSF', false, ['dep sal fam', 'dep sal familia', 'dependentes sf']]] },
    SRB: { prefixo: 'RB_', nome: 'Dependentes', campos: [
      ['RB_FILIAL', true, FIL], ['RB_MAT', true, MAT], ['RB_NOME', false, ['nome', 'nome dependente']],
      ['RB_DTNASC', false, ['data nasc', 'dt nasc', 'data nascimento', 'nascimento']], ['RB_TIPSF', false, ['tipo dep sf', 'tipo sf', 'dep sal familia', 'tp dep sf']], ['RB_DTBAIXA', false, ['dt baixa', 'data baixa']], ['RB_GRAUPAR', false, ['grau parent', 'grau parentesco', 'parentesco']],
      ['RB_TIPIR', false, ['tipo ir', 'tipo i r', 'dep ir', 'dependente ir', 'tp dep ir', 'tipo dep ir', 'dep i r']]] },
    SRC: { prefixo: 'RC_', nome: 'Movimento mensal', campos: [
      ['RC_FILIAL', true, FIL], ['RC_MAT', true, MAT], ['RC_PD', true, PD], ['RC_VALOR', true, VALOR],
      ['RC_HORAS', false, HORAS], ['RC_PERIODO', false, PER], ['RC_ROTEIR', false, ROT], ['RC_DATA', false, DATA], ['RC_TIPO2', false, ['origem', 'origem lanc', 'origem lancamento', 'tipo lancamento']], ['RC_CC', false, CC]] },
    SRD: { prefixo: 'RD_', nome: 'Histórico de movimento', campos: [
      ['RD_FILIAL', true, FIL], ['RD_MAT', true, MAT], ['RD_PD', true, PD], ['RD_VALOR', true, VALOR],
      ['RD_HORAS', false, HORAS], ['RD_PERIODO', false, PER], ['RD_DATARQ', false, ['dt arq', 'data arq', 'ano mes ref', 'mes ano ref', 'data referencia', 'dt referencia', 'mes ano', 'ano mes', 'data arquivo', 'ref arquivo']],
      ['RD_ROTEIR', false, ROT], ['RD_DATPGT', false, DATA], ['RD_TIPO2', false, ['origem', 'origem lanc', 'origem lancamento', 'tipo lancamento']], ['RD_CC', false, CC]] },
    SRR: { prefixo: 'RR_', nome: 'Férias e rescisões', campos: [
      ['RR_FILIAL', true, FIL], ['RR_MAT', true, MAT], ['RR_PD', true, PD], ['RR_VALOR', true, VALOR],
      ['RR_HORAS', false, HORAS], ['RR_PERIODO', false, PER], ['RR_ROTEIR', false, ROT], ['RR_DATA', false, DATA], ['RR_TIPO3', false, ['referencia', 'tipo calculo', 'tp calculo']], ['RR_CC', false, CC]] },
    SRF: { prefixo: 'RF_', nome: 'Programação de férias', campos: [['RF_FILIAL', true, FIL], ['RF_MAT', true, MAT],
      ['RF_DATABAS', false, ['dt bas fer', 'data base ferias', 'dt base ferias', 'inicio periodo', 'data base']], ['RF_DATAFIM', false, ['dt fim per', 'data fim periodo', 'fim periodo', 'dt fim periodo']],
      ['RF_DFERVEN', false, ['dias f venc', 'dias ferias vencidas', 'dias venc']], ['RF_DFERPRO', false, ['d fer prop', 'dias ferias prop']], ['RF_DFERANT', false, ['d fer antec', 'dias ferias antecipadas']],
      ['RF_STATUS', false, ['situacao', 'status', 'situacao periodo']], ['RF_DATAINI', false, ['ini 1a prog', 'inicio 1a prog', 'inicio programacao', 'data programacao']]] },
    SR8: { prefixo: 'R8_', nome: 'Afastamentos e ausências', campos: [
      ['R8_FILIAL', true, FIL], ['R8_MAT', true, MAT],
      ['R8_DATAINI', true, ['data inicio', 'dt inicio', 'data ini', 'dt ini', 'inicio', 'dt inicial', 'data inicial', 'dt ini afast', 'inicio afast']],
      ['R8_DATAFIM', false, ['data fim', 'dt fim', 'data final', 'dt final', 'fim', 'termino', 'dt termino', 'fim afast']],
      ['R8_TIPOAFA', false, ['tipo afast', 'tp afast', 'tipo afastamento', 'cod afast', 'tipo ausencia', 'cod ausencia', 'tp ausencia', 'cod ausenc', 'tipo ausenc']],
      ['R8_TIPO', false, ['tipo', 'tipo afas', 'tp afas']],
      ['R8_DESC', false, ['descricao', 'desc ausencia', 'desc afast', 'descr afast', 'desc tipo', 'descricao ausencia', 'desc ausenc']],
      ['R8_DURACAO', false, ['duracao', 'dias', 'qtd dias', 'dias afast']]] },
    SR3: { prefixo: 'R3_', nome: 'Histórico salarial', campos: [
      ['R3_FILIAL', true, FIL], ['R3_MAT', true, MAT],
      ['R3_DATA', true, ['data', 'data aumento', 'dt aumento', 'data alteracao', 'dt alteracao', 'data alter', 'dt alter']],
      ['R3_SEQ', false, ['sequencia', 'seq']], ['R3_TIPO', false, ['tipo', 'tipo aumento', 'tp aumento', 'tipo alteracao']],
      ['R3_PD', false, ['verba', 'cod verba', 'codigo verba', 'pd']],
      ['R3_VALOR', true, ['valor', 'salario', 'novo salario', 'vlr salario', 'valor salario']]] },
    SRV: { prefixo: 'RV_', nome: 'Cadastro de verbas', campos: [
      ['RV_FILIAL', false, FIL], ['RV_COD', true, ['codigo', 'cod verba', 'codigo verba', 'verba', 'cod']],
      ['RV_DESC', false, ['descricao', 'desc verba', 'descricao verba', 'desc']],
      ['RV_TIPOCOD', true, ['tipo do cod', 'tipo codigo', 'tipo do codigo', 'tipo cod', 'tipo da verba']],
      ['RV_INSS', true, ['incide inss', 'inc inss', 'inss', 'incid inss']],
      ['RV_IR', true, ['incide ir', 'inc ir', 'incide irrf', 'inc irrf', 'ir', 'irrf', 'incid ir', 'imp renda']],
      ['RV_FGTS', true, ['incide fgts', 'inc fgts', 'fgts', 'incid fgts']],
      ['RV_REFFER', false, ['ref a ferias', 'ref ferias', 'referente ferias', 'ref a ferias']],
      ['RV_REF13', false, ['ref a 13o', 'ref a 13', 'ref 13o', 'referente 13o']],
      ['RV_MED13', false, ['media 13o', 'media 13', 'med 13o', 'media 13 salario', 'media 13o sal']],
      ['RV_TIPO', false, ['tipo verba', 'tipo de verba', 'unidade']],
      ['RV_PERC', false, ['percentual', 'perc']],
      ['RV_HE', false, ['hora extra', 'horas extras']], ['RV_DSRHE', false, ['dsr h extra', 'dsr hora extra', 'dsr he']],
      ['RV_EMPCONS', false, ['emp cons', 'emprestimo consignado', 'consignado']], ['RV_INCCP', false, ['cd inc cp', 'cod inc cp', 'incidencia cp', 'inc cp esocial']], ['RV_INCIRF', false, ['cd inc irrf', 'cod inc irrf', 'incidencia irrf', 'inc irrf esocial']],
      ['RV_INCFGT', false, ['cd inc fgts', 'cod inc fgts', 'incidencia fgts', 'inc fgts esocial']], ['RV_NATCONT', false, ['natureza']], ['RV_NATUREZ', false, ['natureza', 'natureza rubrica', 'nat rubrica']],
      ['RV_INCORP', false, ['incorp sal', 'incorpora salario', 'incorp salario']], ['RV_BASECAL', false, ['base calculo', 'base de calculo']],
      ['RV_CODFOL', false, ['id p calculo', 'id para calculo', 'id calculo', 'ident calculo', 'identificador', 'id calc', 'cod folha', 'codfol', 'ident calc', 'identific calculo', 'id de calculo']]] }
  };
  for (const def of Object.values(TABELAS)) def.obrig = def.campos.filter((c) => c[1]).map((c) => c[0]);

  // "Dep. I.R." → "dep i r"; "Matrícula" → "matricula"
  const normTitulo = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  // "SRA010.RA_MAT", "ra_mat" → "RA_MAT"; descrição fica vazia
  const nomeDeCampo = (h) => { const t = String(h || '').trim().toUpperCase().replace(/^.*\./, ''); return /^[A-Z][A-Z0-9]_[A-Z0-9_]+$/.test(t) ? t : ''; };

  function decodificar(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
    catch (e) { return new TextDecoder('windows-1252').decode(buf); }
  }

  function detectarSeparador(linha) {
    let melhor = ';', max = -1;
    for (const c of [';', ',', '\t', '|']) {
      let n = 0, aspas = false;
      for (const ch of linha) { if (ch === '"') aspas = !aspas; else if (ch === c && !aspas) n++; }
      if (n > max) { max = n; melhor = c; }
    }
    return melhor;
  }

  // Lê o texto em linhas/colunas brutas
  function lerBruto(texto) {
    texto = texto.replace(/^﻿/, '');
    const primeira = texto.slice(0, texto.indexOf('\n') > 0 ? texto.indexOf('\n') : undefined);
    const sep = detectarSeparador(primeira);
    const linhas = [];
    let campo = '', linha = [], aspas = false;
    for (let i = 0; i < texto.length; i++) {
      const ch = texto[i];
      if (aspas) {
        if (ch === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else aspas = false; }
        else campo += ch;
      } else if (ch === '"') aspas = true;
      else if (ch === sep) { linha.push(campo); campo = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && texto[i + 1] === '\n') i++;
        linha.push(campo); campo = '';
        if (linha.some((c) => c.trim() !== '')) linhas.push(linha);
        linha = [];
      } else campo += ch;
    }
    linha.push(campo);
    if (linha.some((c) => c.trim() !== '')) linhas.push(linha);
    const cabecalho = (linhas.shift() || []).map((h) => h.trim());
    return { separador: sep, cabecalho, linhas };
  }

  // XML "Planilha do Excel 2003" (SpreadsheetML) gerado pela Consulta Genérica do Protheus.
  // Linha 1 = nome da tabela (ex.: SRC), linha 2 em branco, linha 3 = títulos, depois os dados.
  // Os tipos vêm marcados: texto preserva zeros à esquerda, número usa ponto, data vem em ISO.
  function lerXML(texto) {
    const linhas = [];
    let tabelaNoArquivo = '';
    const reRow = /<Row\b[^>]*>([\s\S]*?)<\/Row>/g;
    const reCell = /<Cell\b([^>]*?)(?:\/>|>([\s\S]*?)<\/Cell>)/g;
    const reData = /<Data\b[^>]*ss:Type="(\w+)"[^>]*>(?:<!\[CDATA\[([\s\S]*?)\]\]>|([\s\S]*?))<\/Data>/;
    const ent = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
    let mr;
    while ((mr = reRow.exec(texto))) {
      const linha = [];
      let col = 0, mc;
      reCell.lastIndex = 0;
      while ((mc = reCell.exec(mr[1]))) {
        const idx = /ss:Index="(\d+)"/.exec(mc[1]);
        col = idx ? +idx[1] - 1 : col;
        let v = '';
        const md = mc[2] ? reData.exec(mc[2]) : null;
        if (md) {
          const tipo = md[1];
          v = md[2] !== undefined ? md[2] : ent(md[3] || '');
          if (tipo === 'DateTime') { const d = v.match(/^(\d{4})-(\d{2})-(\d{2})/); v = d ? d[1] + d[2] + d[3] : ''; }
        }
        linha[col] = v;
        col++;
      }
      for (let i = 0; i < linha.length; i++) if (linha[i] === undefined) linha[i] = '';
      linhas.push(linha);
    }
    // Cabeçalho = primeira linha com 3 ou mais células preenchidas; antes dela pode vir o nome da tabela
    let ini = linhas.findIndex((l) => l.filter((c) => String(c).trim()).length >= 3);
    if (ini < 0) ini = 0;
    for (const l of linhas.slice(0, ini)) { const t = String(l[0] || '').trim().toUpperCase(); if (/^SR[A-Z0-9]$/.test(t)) tabelaNoArquivo = t; }
    const cabecalho = (linhas[ini] || []).map((h) => String(h).replace(/\s+/g, ' ').trim());
    const dados = linhas.slice(ini + 1).filter((l) => l.some((c) => String(c).trim() !== ''));
    return { separador: 'xml', cabecalho, linhas: dados, tabelaNoArquivo };
  }

  // Compatível com a versão anterior: registros com os nomes de campo do cabeçalho
  function parse(texto) {
    const b = lerBruto(texto);
    const cab = b.cabecalho.map((h) => nomeDeCampo(h) || h.toUpperCase().replace(/\s+/g, '_'));
    return { separador: b.separador, colunas: cab, registros: b.linhas.map((l) => { const o = {}; cab.forEach((h, i) => { o[h] = (l[i] ?? '').trim(); }); return o; }) };
  }

  // Pontua cada tabela: nomes de campo valem muito; apelidos exclusivos ajudam; o nome do arquivo decide empates.
  function identificarTabela(cabecalho, nomeArquivo) {
    const campos = cabecalho.map(nomeDeCampo);
    let melhor = null, max = 0;
    for (const [t, def] of Object.entries(TABELAS)) {
      const n = campos.filter((c) => c.startsWith(def.prefixo)).length;
      if (n > max) { max = n; melhor = t; }
    }
    if (melhor) return { tabela: melhor, por: 'campos' };
    const arq = (nomeArquivo || '').toUpperCase().match(/SR[ABCDRFV38]/);
    if (arq) return { tabela: arq[0], por: 'arquivo' };
    for (const [t] of Object.entries(TABELAS)) {
      const m = mapearAuto(t, cabecalho);
      const n = Object.keys(m).length + TABELAS[t].obrig.filter((c) => c in m).length * 2;
      if (n > max) { max = n; melhor = t; }
    }
    return { tabela: melhor, por: melhor ? 'descricao' : '' };
  }

  // Mapa campo → índice da coluna: primeiro pelo nome do campo, depois pela descrição (apelidos)
  function mapearAuto(tabela, cabecalho) {
    const def = TABELAS[tabela];
    const mapa = {}, usadas = new Set();
    const norm = cabecalho.map(normTitulo), campos = cabecalho.map(nomeDeCampo);
    for (const [campo] of def.campos) {
      const i = campos.indexOf(campo);
      if (i >= 0) { mapa[campo] = i; usadas.add(i); }
    }
    for (const [campo, , apelidos] of def.campos) {
      if (campo in mapa) continue;
      for (const a of apelidos) {
        const i = norm.findIndex((n, j) => n === a && !usadas.has(j));
        if (i >= 0) { mapa[campo] = i; usadas.add(i); break; }
      }
    }
    return mapa;
  }

  // Monta os registros com os nomes de campo do Protheus a partir do mapa
  function construirRegistros(bruto, mapa) {
    const extras = bruto.cabecalho.map(nomeDeCampo);
    return bruto.linhas.map((l) => {
      const o = {};
      extras.forEach((c, i) => { if (c) o[c] = (l[i] ?? '').trim(); });
      for (const [campo, i] of Object.entries(mapa)) if (i !== null && i !== undefined && i >= 0) o[campo] = (l[i] ?? '').trim();
      return o;
    });
  }

  const assinatura = (tabela, cabecalho) => tabela + ':' + cabecalho.map(normTitulo).join('|');

  // ---------- Totalizadores do eSocial (S-5001 bases por trabalhador, S-5003 FGTS por trabalhador) ----------
  const blocos = (xml, nome) => { const re = new RegExp('<(?:[A-Za-z0-9_]+:)?' + nome + '(?![A-Za-z0-9_])[^>]*>([^]*?)</(?:[A-Za-z0-9_]+:)?' + nome + '>', 'g'); const r = []; let m; while ((m = re.exec(xml))) r.push(m[1]); return r; };
  const valorTag = (xml, nome) => { const b = blocos(xml, nome); return b.length ? b[0].replace(/<[^>]+>/g, '').trim() : ''; };
  const numX = (v) => { const t = String(v || '').trim(); return t ? +t.replace(',', '.') || 0 : 0; };
  function lerESocial(xml) {
    const regs = [];
    for (const ev of blocos(xml, 'evtBasesTrab')) {
      const r = { evento: 'S-5001', perApur: valorTag(ev, 'perApur'), indApuracao: valorTag(ev, 'indApuracao') || '1', cpf: valorTag(ev, 'cpfTrab').replace(/\D/g, ''), matriculas: blocos(ev, 'matricula').map((x) => x.trim()), bases: {}, base13: {}, descSeg: 0, cpSeg: 0 };
      for (const b of blocos(ev, 'infoBaseCS')) {
        const tp = valorTag(b, 'tpValor'), v = numX(valorTag(b, 'valor')), ind13 = valorTag(b, 'ind13');
        const alvo = ind13 === '1' ? r.base13 : r.bases; alvo[tp] = (alvo[tp] || 0) + v;
      }
      for (const b of blocos(ev, 'infoCpCalc')) { r.descSeg += numX(valorTag(b, 'vrDescSeg')); r.cpSeg += numX(valorTag(b, 'vrCpSeg')); }
      regs.push(r);
    }
    for (const ev of blocos(xml, 'evtBasesFGTS')) {
      const r = { evento: 'S-5003', perApur: valorTag(ev, 'perApur'), indApuracao: valorTag(ev, 'indApuracao') || '1', cpf: valorTag(ev, 'cpfTrab').replace(/\D/g, ''), matriculas: blocos(ev, 'matricula').map((x) => x.trim()), fgts: {}, deposito: 0 };
      for (const b of blocos(ev, 'basePerApur').concat(blocos(ev, 'infoBasePerApur'))) {
        const tp = valorTag(b, 'tpValor'); r.fgts[tp] = (r.fgts[tp] || 0) + numX(valorTag(b, 'remFGTS')); r.deposito += numX(valorTag(b, 'dpsFGTS'));
      }
      regs.push(r);
    }
    return regs;
  }

  // ---------- Pacote ZIP (rotina U_DBTZAUD do Protheus ou qualquer ZIP com os arquivos) ----------
  // Lê o diretório central do ZIP e descompacta com o DecompressionStream do navegador (deflate).
  const ehZip = (buf) => buf.byteLength >= 4 && new DataView(buf).getUint32(0, true) === 0x04034b50;
  async function lerZip(buf) {
    const dv = new DataView(buf);
    let fim = -1;
    for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { fim = i; break; }
    if (fim < 0) throw new Error('ZIP inválido ou incompleto');
    const total = dv.getUint16(fim + 10, true);
    let p = dv.getUint32(fim + 16, true);
    if (p === 0xffffffff) throw new Error('ZIP64 não suportado');
    const itens = [];
    for (let k = 0; k < total; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP com diretório corrompido');
      const flags = dv.getUint16(p + 8, true), metodo = dv.getUint16(p + 10, true), tam = dv.getUint32(p + 20, true);
      const nLen = dv.getUint16(p + 28, true), xLen = dv.getUint16(p + 30, true), cLen = dv.getUint16(p + 32, true), loc = dv.getUint32(p + 42, true);
      const nome = new TextDecoder(flags & 0x800 ? 'utf-8' : 'windows-1252').decode(new Uint8Array(buf, p + 46, nLen));
      p += 46 + nLen + xLen + cLen;
      if (nome.endsWith('/')) continue;
      if (flags & 1) throw new Error(nome + ': arquivo com senha');
      const ini = loc + 30 + dv.getUint16(loc + 26, true) + dv.getUint16(loc + 28, true);
      const dados = new Uint8Array(buf, ini, tam);
      let bytes;
      if (metodo === 0) bytes = dados.slice().buffer;
      else if (metodo === 8) bytes = await new Response(new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      else throw new Error(nome + ': compressão não suportada (método ' + metodo + ')');
      itens.push({ nome: nome.replace(/^.*[\\/]/, ''), bytes });
    }
    return itens;
  }

  async function lerArquivo(file) {
    const buf = await file.arrayBuffer();
    const texto = decodificar(buf);
    if (/<(?:\w+:)?evt(BasesTrab|BasesFGTS)\b/.test(texto)) return { arquivo: file.name, esocial: lerESocial(texto), formato: 'eSocial' };
    const ehXML = /^\s*(﻿)?<\?xml/i.test(texto.slice(0, 200));
    const bruto = ehXML ? lerXML(texto) : lerBruto(texto);
    // No XML, a 1ª linha já diz a tabela
    const id = bruto.tabelaNoArquivo && TABELAS[bruto.tabelaNoArquivo] ? { tabela: bruto.tabelaNoArquivo, por: 'xml' } : identificarTabela(bruto.cabecalho, file.name);
    return { arquivo: file.name, bruto, tabela: id.tabela, identificadaPor: id.por, formato: ehXML ? 'XML' : 'CSV' };
  }

  function gerarCSV(cabecalho, linhas) {
    const esc = (v) => {
      const t = v === null || v === undefined ? '' : String(v);
      return /[;"\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    return '﻿' + [cabecalho, ...linhas].map((l) => l.map(esc).join(';')).join('\r\n');
  }

  root.CSV = { ehZip, lerZip, decodificar, lerESocial, TABELAS, parse, lerBruto, lerXML, lerArquivo, identificarTabela, mapearAuto, construirRegistros, assinatura, normTitulo, gerarCSV };
})(typeof window !== 'undefined' ? window : globalThis);
