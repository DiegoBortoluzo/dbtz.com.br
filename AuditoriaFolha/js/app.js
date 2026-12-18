/* Auditoria de Folha · interface */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = (v) => (v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (v) => (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
  const perFmt = (p) => p ? p.slice(4, 6) + '/' + p.slice(0, 4) : '';

  const CHAVE_CFG = 'dbtz-auditoria-folha-cfg-v1';
  const estado = { dados: {}, arquivos: {}, resultado: null, aba: 'inss' };

  // ---------- Configuração (salva no navegador, sem dados de funcionário) ----------
  function cfgPadrao() {
    return { ids: JSON.parse(JSON.stringify(Calc.IDS_PADRAO)), codigos: {}, codigos13: {}, tabelas: JSON.parse(JSON.stringify(Calc.TABELAS_PADRAO)), ids13valor: JSON.parse(JSON.stringify(Calc.IDS_13_VALOR)), afast: {}, media13: { ate: 11, divisor: 'meses' }, encargos: { regras: [] }, referencias: { feriados: [], salMinimo: '', atsPct: '' }, comparacao: { pct: 10, minimo: 50, ignorar: [] }, cadastro: {}, origens: { manuais: ['I'], rotinas: ['K', 'F', 'P', 'S', 'R'], sensiveis: [] }, idsRef: JSON.parse(JSON.stringify(Calc.IDS_REF)), idsEmpresa: JSON.parse(JSON.stringify(Calc.IDS_EMPRESA)) };
  }
  function carregarCfg() {
    try { const c = JSON.parse(localStorage.getItem(CHAVE_CFG)); if (c && c.tabelas) { c.codigos13 = c.codigos13 || {}; c.ids13valor = c.ids13valor || JSON.parse(JSON.stringify(Calc.IDS_13_VALOR)); c.afast = c.afast || {}; c.media13 = c.media13 || { ate: 11, divisor: 'meses' }; c.encargos = c.encargos || { regras: [] }; c.referencias = c.referencias || { feriados: [], salMinimo: '', atsPct: '' }; c.comparacao = c.comparacao || { pct: 10, minimo: 50, ignorar: [] }; c.cadastro = c.cadastro || {}; c.origens = c.origens || { manuais: ['I'], rotinas: ['K', 'F', 'P', 'S', 'R'], sensiveis: [] }; c.idsRef = { ...JSON.parse(JSON.stringify(Calc.IDS_REF)), ...(c.idsRef || {}) }; c.idsEmpresa = c.idsEmpresa || JSON.parse(JSON.stringify(Calc.IDS_EMPRESA)); return c; } } catch (e) { /* ignora */ }
    return cfgPadrao();
  }
  let cfg = carregarCfg();
  const salvarCfg = () => localStorage.setItem(CHAVE_CFG, JSON.stringify(cfg));

  // ---------- Arquivos ----------
  // Mapas de colunas ficam salvos por assinatura do cabeçalho (só os títulos, nenhum dado).
  cfg.mapas = cfg.mapas || {};

  // ZIP (pacote da rotina U_DBTZAUD) vira a lista de arquivos de dentro; o manifest.json fica em estado.pacote
  async function expandirZips(lista) {
    const saida = [];
    for (const file of lista) {
      if (!/\.zip$/i.test(file.name)) { saida.push(file); continue; }
      try {
        const buf = await file.arrayBuffer();
        if (!CSV.ehZip(buf)) throw new Error('não é um ZIP');
        for (const it of await CSV.lerZip(buf)) {
          if (/^manifest\.json$/i.test(it.nome)) {
            try { estado.pacote = { ...JSON.parse(CSV.decodificar(it.bytes)), arquivo: file.name }; } catch (e) { /* manifest opcional */ }
            continue;
          }
          saida.push({ name: it.nome, arrayBuffer: async () => it.bytes });
        }
      } catch (e) {
        estado.arquivos['?' + file.name] = { arquivo: file.name, erro: 'Falha ao abrir o ZIP: ' + e.message };
      }
    }
    return saida;
  }

  async function receberArquivos(lista) {
    for (const file of await expandirZips(lista)) {
      try {
        const r = await CSV.lerArquivo(file);
        if (r.esocial) {
          const atual = estado.dados.ESOCIAL || [];
          const chaveE = (x) => x.evento + '|' + x.perApur + '|' + x.indApuracao + '|' + x.cpf + '|' + x.matriculas.join(',');
          const vistos = new Set(atual.map(chaveE));
          for (const x of r.esocial) if (!vistos.has(chaveE(x))) { atual.push(x); vistos.add(chaveE(x)); }
          estado.dados.ESOCIAL = atual;
          const ae = estado.arquivos.ESOCIAL || { arquivos: 0 };
          estado.arquivos.ESOCIAL = { arquivos: ae.arquivos + 1, linhas: atual.length, faltando: [] };
          continue;
        }
        if (!r.tabela) { estado.arquivos['?' + file.name] = { arquivo: file.name, bruto: r.bruto, erro: 'Tabela não identificada. Clique em "Definir tabela".' }; continue; }
        aplicarArquivo(r.tabela, r.arquivo, r.bruto, null, r.identificadaPor);
      } catch (e) {
        registrarErro('ler ' + file.name, e);
        estado.arquivos['?' + file.name] = { arquivo: file.name, erro: 'Falha ao ler: ' + e.message };
      }
    }
    atualizarArquivos();
  }

  function aplicarArquivo(tabela, arquivo, bruto, mapa, por) {
    const sig = CSV.assinatura(tabela, bruto.cabecalho);
    const salvo = cfg.mapas[sig];
    // Mapa salvo prevalece; campos que ele não tem (ex.: incluídos numa versão nova) vêm do mapeamento automático
    mapa = mapa || (salvo ? { ...CSV.mapearAuto(tabela, bruto.cabecalho), ...salvo } : CSV.mapearAuto(tabela, bruto.cabecalho));
    const faltando = CSV.TABELAS[tabela].obrig.filter((c) => !(c in mapa) || mapa[c] < 0);
    const porDescricao = Object.keys(mapa).some((c) => (bruto.cabecalho[mapa[c]] || '').trim().toUpperCase().replace(/^.*\./, '') !== c);
    estado.dados[tabela] = CSV.construirRegistros(bruto, mapa);
    estado.arquivos[tabela] = { arquivo, bruto, mapa, faltando, linhas: bruto.linhas.length, porDescricao, mapaSalvo: !!salvo, por };
  }

  function atualizarArquivos() {
    const obrig = { SRC: 'SRC ou SRD', SRD: 'SRC ou SRD', SRV: 'obrigatória', SRA: 'obrigatória', SRF: 'opcional · férias', SR8: 'opcional · 13º', SR3: 'opcional · 13º' };
    let html = '';
    for (const [t, def] of Object.entries(CSV.TABELAS)) {
      const a = estado.arquivos[t];
      const cls = a ? (a.faltando.length ? 'erro' : 'ok') : '';
      html += `<div class="tab-item ${cls}"><b>${t}</b> · ${esc(def.nome)}
        <span class="obrig"> ${obrig[t] || 'opcional'}</span>
        <small>${a ? esc(a.arquivo) + ' · ' + a.linhas.toLocaleString('pt-BR') + ' linhas' : 'não carregada'}</small>
        ${a && a.faltando.length ? '<small>Faltam colunas: ' + esc(a.faltando.join(', ')) + '</small>' : ''}
        ${a && !a.faltando.length && a.porDescricao ? `<small>Colunas pela descrição${a.mapaSalvo ? ' (mapa salvo)' : ': confira'}</small>` : ''}
        ${a && a.bruto ? `<button class="link" data-colunas="${t}">Colunas</button>` : ''}</div>`;
    }
    const es = estado.arquivos.ESOCIAL;
    html += `<div class="tab-item ${es ? 'ok' : ''}"><b>eSocial</b> · Totalizadores S-5001/S-5003 <span class="obrig"> opcional</span><small>${es ? (es.arquivos ? es.arquivos + ' arquivo(s) · ' : 'exemplo fictício · ') + es.linhas + ' evento(s)' : 'não carregados (XMLs de retorno do eSocial)'}</small></div>`;
    const pk = estado.pacote;
    if (pk) {
      const tabs = Object.entries(pk.tabelas || {});
      const ausentes = tabs.filter(([, t]) => t.erro || (t.camposAusentes || []).length).map(([t, x]) => t + ': ' + (x.erro || 'sem ' + x.camposAusentes.join(', ')));
      // Restrições do usuário que gerou o pacote (Configurador do Protheus)
      const semAcesso = tabs.filter(([, t]) => (t.camposSemAcesso || []).length || t.registrosSemAcesso).map(([t, x]) => t + ': ' + [(x.camposSemAcesso || []).length ? 'campos ' + x.camposSemAcesso.join(', ') : '', x.registrosSemAcesso ? x.registrosSemAcesso.toLocaleString('pt-BR') + ' registro(s)' : ''].filter(Boolean).join(' e '));
      const fils = Array.isArray(pk.filiaisPermitidas) ? 'filiais ' + pk.filiaisPermitidas.join(', ') : '';
      const restr = [fils, pk.restricaoFuncionarios ? 'restrição de funcionários' : ''].filter(Boolean).join(' · ');
      const comp = (c) => String(c || '').replace(/^(\d{4})(\d{2})$/, '$2/$1');
      html += `<div class="tab-item ok"><b>Pacote</b> · ${esc(pk.nomeEmpresa || 'Empresa ' + (pk.empresa || ''))}
        <small>${esc(pk.arquivo)} · competência ${esc(comp(pk.competenciaDe))}${pk.competenciaAte && pk.competenciaAte !== pk.competenciaDe ? ' a ' + esc(comp(pk.competenciaAte)) : ''} · dados desde ${esc(comp(pk.janelaDe))}</small>
        <small>Gerado em ${esc(String(pk.gerado || '').replace('T', ' '))}${pk.usuario ? ' por ' + esc(pk.nomeUsuario || pk.usuario) : ''} · DBTZAUD ${esc(pk.versao || '')}</small>
        ${restr ? `<small>Acesso do usuário: ${esc(restr)}</small>` : ''}
        ${semAcesso.length ? `<small title="${esc(semAcesso.join(' | '))}">Sem acesso (fora do pacote): ${esc(semAcesso.join(' · '))}</small>` : ''}
        ${ausentes.length ? `<small title="${esc(ausentes.join(' | '))}">Campos/tabelas que não vieram: ${esc(ausentes.join(' · '))}</small>` : ''}</div>`;
    }
    for (const [k, a] of Object.entries(estado.arquivos)) {
      if (k === 'ESOCIAL') continue;
      if (k.startsWith('?')) html += `<div class="tab-item erro"><b>?</b> ${esc(a.arquivo)}<small title="${esc(a.erro)}">${esc(a.erro)}</small>${a.bruto ? `<button class="link" data-colunas="${esc(k)}">Definir tabela</button>` : ''}</div>`;
    }
    $('tabelas').innerHTML = html;

    const ok = (t) => estado.arquivos[t] && !estado.arquivos[t].faltando.length;
    const pronto = ok('SRV') && ok('SRA') && (ok('SRC') || ok('SRD'));
    $('secFiltros').hidden = !pronto;
    if (pronto) montarFiltros();
  }

  let opMov = null;
  function montarFiltros() {
    opMov = Calc.opcoesDoMovimento(estado.dados);
    const per = opMov.periodos.length ? opMov.periodos : [{ periodo: '', origem: '' }];
    $('fPeriodo').innerHTML = per.map((p) => `<option value="${esc(p.periodo)}">${p.periodo ? perFmt(p.periodo) + ' · ' + p.origem : '(sem período no movimento)'}</option>`).join('');
    $('fFilial').innerHTML = '<option value="">Todas</option>' + opMov.filiais.map((f) => `<option>${esc(f)}</option>`).join('');
    montarRoteiros(true);
  }

  function montarRoteiros(autoModo) {
    const rots = opMov.roteiros($('fPeriodo').value);
    $('fRoteiros').innerHTML = rots.length
      ? '<span style="font-size:12px;color:var(--muted);font-weight:600">Roteiros:</span>' + rots.map((r) => `<label class="chk"><input type="checkbox" value="${esc(r)}"> ${esc(r || '(vazio)')}</label>`).join('')
      : '';
    // Período só com 13º (roteiro 132) abre no modo 13º
    if (autoModo) $('fModo').value = rots.includes('132') && !rots.includes('FOL') ? '13' : 'mensal';
    marcarRoteirosDoModo();
    montarTabelas();
  }

  // Mensal → FOL; 13º → 132. Se o roteiro não existir e só houver um, marca esse.
  function marcarRoteirosDoModo() {
    const caixas = [...document.querySelectorAll('#fRoteiros input')];
    const alvo = $('fModo').value === '13' ? '132' : 'FOL';
    const existe = caixas.some((c) => c.value === alvo);
    caixas.forEach((c) => { c.checked = existe ? c.value === alvo : caixas.length === 1; });
  }

  function montarTabelas() {
    const ano = ($('fPeriodo').value || '').slice(0, 4);
    const chaves = Object.keys(cfg.tabelas).sort().reverse();
    $('fTabela').innerHTML = chaves.map((k) => `<option value="${esc(k)}" ${k === ano ? 'selected' : ''}>${esc(cfg.tabelas[k].descricao || k)}</option>`).join('');
  }

  // ---------- Auditoria ----------
  function auditar() {
    const roteiros = [...document.querySelectorAll('#fRoteiros input:checked')].map((i) => i.value);
    if ($('fRoteiros').children.length && !roteiros.length) { alert('Selecione ao menos um roteiro.'); return; }
    estado.resultado = Calc.auditar(estado.dados, {
      modo: $('fModo').value,
      periodo: $('fPeriodo').value,
      filial: $('fFilial').value,
      roteiros: $('fRoteiros').children.length ? roteiros : null,
      tabela: cfg.tabelas[$('fTabela').value],
      tolerancia: parseFloat($('fTolerancia').value) || 0,
      cfg
    });
    $('secResultado').hidden = false;
    const aba13 = document.querySelector('#abas [data-aba="valor13"]');
    aba13.hidden = estado.resultado.modo !== '13';
    const abaRef = document.querySelector('#abas [data-aba="referencias"]');
    abaRef.hidden = estado.resultado.modo === '13';
    document.querySelector('#abas [data-aba="esocial"]').hidden = !estado.resultado.resumo.esocial;
    if (!estado.resultado.resumo.esocial && estado.aba === 'esocial') document.querySelector('#abas [data-aba="inss"]').click();
    const abaCmp = document.querySelector('#abas [data-aba="comparacao"]');
    abaCmp.hidden = !estado.resultado.resumo.comparacao;
    if ((aba13.hidden && estado.aba === 'valor13') || (abaRef.hidden && estado.aba === 'referencias') || (abaCmp.hidden && estado.aba === 'comparacao')) document.querySelector('#abas [data-aba="inss"]').click();
    renderResumo();
    renderGuias();
    renderPercentuais();
    renderComparacao();
    renderLancamentos();
    renderCadastroVerbas();
    renderFeriasRescisoes();
    salvarHistorico();
    renderGrade();
    $('secResultado').scrollIntoView({ behavior: 'smooth' });
  }

  function renderResumo() {
    const { resumo, alertasGerais, funcionarios, papeis, modo } = estado.resultado;
    const suf = modo === '13' ? ' 13º' : '';
    const nomes = { inss: 'INSS' + suf, irrf: 'IRRF' + suf, fgts: 'FGTS' + suf };
    const rotPapel = { inss: 'INSS calculado', irrf: 'IRRF calculado', fgts: 'FGTS calculado', baseInss: 'Base INSS', baseIrrf: 'Base IRRF', baseFgts: 'Base FGTS', adiant: '1ª parcela (desconto na 2ª)', pago1a: '1ª parcela (pagamento)', pensao: 'Pensão alimentícia' };
    $('verbasUsadas').innerHTML = `<summary>Verbas identificadas na SRV${suf ? ' para o 13º' : ''} (confira antes de analisar)</summary><div class="papeis">`
      + Object.entries(papeis).map(([p, l]) => `<span>${esc(rotPapel[p] || p)}</span>${l.length ? `<span>${l.map((v) => esc(v.cod + ' ' + v.desc)).join(' · ')}</span>` : `<span class="${['inss', 'irrf', 'fgts'].includes(p) ? 'falta' : ''}">não encontrada</span>`}`).join('')
      + '</div>';
    let html = '';
    for (const imp of ['inss', 'irrf', 'fgts']) {
      const r = resumo[imp];
      html += `<div class="kpi ${r.div ? 'tem-div' : ''}"><h3>${nomes[imp]}</h3>
        <div class="linha"><span>Protheus</span><b>R$ ${brl(r.sistema)}</b></div>
        <div class="linha"><span>Recalculado</span><b>R$ ${brl(r.calculado)}</b></div>
        <div class="linha"><span>Diferença</span><b>R$ ${brl(r.dif)}</b></div>
        <div class="status"><span class="badge ok">${r.ok} ok</span>${r.div ? `<span class="badge div">${r.div} divergente(s)</span>` : ''}${r.atencao ? `<span class="badge atencao">${r.atencao} atenção</span>` : ''}</div></div>`;
    }
    if (resumo.empresa) {
      const r = resumo.empresa;
      html += `<div class="kpi ${r.div ? 'tem-div' : ''}"><h3>INSS empresa${suf} (patronal + RAT + terceiros)</h3>
        <div class="linha"><span>Protheus</span><b>R$ ${brl(r.sistema)}</b></div>
        <div class="linha"><span>Recalculado</span><b>R$ ${brl(r.calculado)}</b></div>
        <div class="linha"><span>Diferença</span><b>R$ ${brl(r.dif)}</b></div>
        <div class="status"><span class="badge ok">${r.ok} ok</span>${r.div ? `<span class="badge div">${r.div} divergente(s)</span>` : ''}</div></div>`;
    }
    if (resumo.referencias && resumo.referencias.itens) {
      const r = resumo.referencias;
      html += `<div class="kpi ${r.div ? 'tem-div' : ''}"><h3>Verbas por referência</h3>
        <div class="linha"><span>Lançamentos conferidos</span><b>${r.itens - r.nao}</b></div>
        <div class="linha"><span>Tipos</span><b style="font-weight:500;font-size:12px">${esc(r.tipos.join(', '))}</b></div>
        <div class="status"><span class="badge ok">${r.ok} ok</span>${r.div ? `<span class="badge div">${r.div} divergente(s)</span>` : ''}${r.atencao ? `<span class="badge atencao">${r.atencao} atenção</span>` : ''}${r.nao ? `<span class="badge nao">${r.nao} não conferido(s)</span>` : ''}</div></div>`;
    }
    if (resumo.esocial) {
      const r = resumo.esocial, t = r.totais;
      html += `<div class="kpi ${r.div ? 'tem-div' : ''}"><h3>Folha × eSocial (${esc(r.perApur)})</h3>
        <div class="linha"><span>Base INSS: folha × eSocial</span><b>R$ ${brl(t.baseInss.dif)}</b></div>
        <div class="linha"><span>INSS descontado: diferença</span><b>R$ ${brl(t.inssDesc.dif)}</b></div>
        <div class="linha"><span>Base FGTS: diferença</span><b>R$ ${brl(t.baseFgts.dif)}</b></div>
        <div class="status"><span class="badge ok">${r.ok} ok</span>${r.div ? `<span class="badge div">${r.div} divergente(s)</span>` : ''}${r.atencao ? `<span class="badge atencao">${r.atencao} sem evento</span>` : ''}${r.semFolha.length ? `<span class="badge atencao">${r.semFolha.length} só no eSocial</span>` : ''}</div></div>`;
    }
    if (resumo.cadastro) {
      const r = resumo.cadastro, cv = resumo.cadastroVerbas;
      html += `<div class="kpi ${r.div || (cv && cv.div) ? 'tem-div' : ''}"><h3>Cadastro e limites legais</h3>
        <div class="linha"><span>Funcionários com apontamento</span><b>${r.div + r.atencao}</b></div>
        ${cv && cv.temCodigos ? `<div class="linha"><span>Verbas com incidência ≠ eSocial</span><b>${cv.div}</b></div>` : ''}
        <div class="status"><span class="badge ok">${r.ok} ok</span>${r.atencao ? `<span class="badge atencao">${r.atencao} atenção</span>` : ''}${r.div ? `<span class="badge div">${r.div} divergente(s)</span>` : ''}</div></div>`;
    }
    if (resumo.lancamentos && resumo.lancamentos.temOrigem) {
      const r = resumo.lancamentos;
      html += `<div class="kpi ${r.div ? 'tem-div' : ''}"><h3>Lançamentos fora do cálculo</h3>
        <div class="linha"><span>Digitados (manuais)</span><b>${r.manuais}</b></div>
        <div class="linha"><span>Manuais em imposto/base</span><b>${r.sensiveisManuais}</b></div>
        <div class="linha"><span>Total fora do cálculo</span><b>${r.total}</b></div>
        <div class="status"><span class="badge ok">${r.ok} só calculado</span>${r.atencao ? `<span class="badge atencao">${r.atencao} atenção</span>` : ''}${r.div ? `<span class="badge div">${r.div} divergente(s)</span>` : ''}</div></div>`;
    }
    if (resumo.comparacao) {
      const r = resumo.comparacao;
      html += `<div class="kpi ${r.div ? 'tem-div' : ''}"><h3>Mudanças desde ${perFmt(r.perAnt)}</h3>
        <div class="linha"><span>Verbas novas / que saíram</span><b>${r.novas} / ${r.saiu}</b></div>
        <div class="linha"><span>Valores alterados (≥ ${r.pct}% e R$ ${brl(r.minimo)})</span><b>${r.valor}</b></div>
        <div class="linha"><span>Sem folha neste mês</span><b>${r.semFolha.length}</b></div>
        <div class="status"><span class="badge ok">${r.ok} sem mudança</span>${r.atencao ? `<span class="badge atencao">${r.atencao} com mudança</span>` : ''}${r.div ? `<span class="badge div">${r.div} líquido ≤ 0</span>` : ''}</div></div>`;
    }
    if (resumo.valor13) {
      const r = resumo.valor13;
      html += `<div class="kpi ${r.div ? 'tem-div' : ''}"><h3>Valor do 13º (salário × avos)</h3>
        <div class="linha"><span>Protheus</span><b>R$ ${brl(r.sistema)}</b></div>
        <div class="linha"><span>Recalculado</span><b>R$ ${brl(r.calculado)}</b></div>
        <div class="linha"><span>Diferença</span><b>R$ ${brl(r.dif)}</b></div>
        <div class="status"><span class="badge ok">${r.ok} ok</span>${r.div ? `<span class="badge div">${r.div} divergente(s)</span>` : ''}${r.atencao ? `<span class="badge atencao">${r.atencao} atenção</span>` : ''}</div></div>`;
    }
    const comAlerta = funcionarios.filter((f) => f.alertas.length).length;
    html += `<div class="kpi"><h3>Funcionários</h3>
      <div class="linha"><span>Com movimento</span><b>${funcionarios.length}</b></div>
      <div class="linha"><span>Com alertas cadastrais</span><b>${comAlerta}</b></div>
      <div class="linha"><span>Competência</span><b>${perFmt($('fPeriodo').value) || '-'}</b></div></div>`;
    $('resumo').innerHTML = html;

    $('alertasGerais').hidden = !alertasGerais.length;
    $('alertasGerais').innerHTML = alertasGerais.length ? '<h2 style="margin-bottom:10px">Avisos gerais</h2><ul class="alerta-lista">' + alertasGerais.map((a) => `<li>${esc(a)}</li>`).join('') + '</ul>' : '';
  }

  // ---------- Resumo em linhas (relatório, Excel e histórico) ----------
  function linhasResumo() {
    const r = estado.resultado.resumo, L = [];
    const add = (sec, o, rot) => { if (o) L.push({ secao: sec, sistema: o.sistema, calculado: o.calculado, dif: o.dif, ok: o.ok, atencao: o.atencao || 0, div: o.div || 0, rotulo: rot }); };
    add('INSS', r.inss); add('IRRF', r.irrf); add('FGTS', r.fgts); add('INSS empresa', r.empresa); add('Valor do 13º', r.valor13);
    if (r.referencias && r.referencias.itens) L.push({ secao: 'Verbas por referência (lançamentos)', ok: r.referencias.ok, atencao: r.referencias.atencao, div: r.referencias.div });
    if (r.comparacao) L.push({ secao: 'Mudanças desde ' + perFmt(r.comparacao.perAnt), ok: r.comparacao.ok, atencao: r.comparacao.atencao, div: r.comparacao.div });
    if (r.lancamentos && r.lancamentos.temOrigem) L.push({ secao: 'Lançamentos fora do cálculo', ok: r.lancamentos.ok, atencao: r.lancamentos.atencao, div: r.lancamentos.div });
    if (r.cadastro) L.push({ secao: 'Cadastro e limites legais', ok: r.cadastro.ok, atencao: r.cadastro.atencao, div: r.cadastro.div });
    if (r.esocial) L.push({ secao: 'Folha × eSocial', sistema: r.esocial.totais.baseInss.folha, calculado: r.esocial.totais.baseInss.esocial, dif: r.esocial.totais.baseInss.dif, ok: r.esocial.ok, atencao: r.esocial.atencao, div: r.esocial.div });
    if (r.cadastroVerbas && r.cadastroVerbas.temCodigos) L.push({ secao: 'Cadastro de verbas × eSocial (verbas)', ok: r.cadastroVerbas.verificadas - r.cadastroVerbas.div - r.cadastroVerbas.atencao, atencao: r.cadastroVerbas.atencao, div: r.cadastroVerbas.div });
    if (r.feriasRescisoes) L.push({ secao: 'Férias e rescisões', ok: '', atencao: r.feriasRescisoes.atencao, div: r.feriasRescisoes.div });
    return L;
  }
  const descricaoAuditoria = () => {
    const res = estado.resultado;
    return `${res.modo === '13' ? '13º salário' : 'Folha mensal'} · período ${perFmt($('fPeriodo').value)}${$('fFilial').value ? ' · filial ' + $('fFilial').value : ' · todas as filiais'} · roteiros ${[...document.querySelectorAll('#fRoteiros input:checked')].map((i) => i.value).join(', ') || 'todos'}`;
  };

  // ---------- Histórico de auditorias (só totais, sem dados de funcionários) ----------
  const CHAVE_HIST = 'dbtz-auditoria-folha-hist-v1';
  const lerHist = () => { try { return JSON.parse(localStorage.getItem(CHAVE_HIST)) || []; } catch (e) { return []; } };
  function salvarHistorico() {
    const res = estado.resultado, t = estado.totais;
    const reg = { quando: new Date().toISOString(), periodo: $('fPeriodo').value, modo: res.modo, filial: $('fFilial').value || '', roteiros: [...document.querySelectorAll('#fRoteiros input:checked')].map((i) => i.value).join(','),
      funcionarios: res.funcionarios.length, resumo: linhasResumo().map((x) => ({ secao: x.secao, dif: x.dif ?? null, ok: x.ok, atencao: x.atencao, div: x.div })),
      guia: t ? { dctfweb: t.total.mensal.dctfweb, dctfweb13: t.total.anual13.dctfweb, fgts: t.total.mensal.fgtsDigital + t.total.anual13.fgtsDigital } : null };
    const h = lerHist().filter((x) => !(x.periodo === reg.periodo && x.modo === reg.modo && x.filial === reg.filial && x.roteiros === reg.roteiros));
    h.push(reg); h.sort((a, b) => (b.periodo + b.modo).localeCompare(a.periodo + a.modo));
    localStorage.setItem(CHAVE_HIST, JSON.stringify(h.slice(0, 240)));
    renderHistorico();
  }
  function renderHistorico() {
    const h = lerHist(), el = $('cardHistorico');
    el.hidden = !h.length;
    if (!h.length) return;
    const tot = (x) => x.resumo.reduce((a, s) => ({ div: a.div + (+s.div || 0), at: a.at + (+s.atencao || 0) }), { div: 0, at: 0 });
    const dif = (x, sec) => { const s = x.resumo.find((y) => y.secao === sec); return s && s.dif !== null && s.dif !== undefined ? brl(s.dif) : '-'; };
    el.innerHTML = `<summary>Histórico de auditorias neste navegador (${h.length}) · só totais, sem dados de funcionários</summary>
      <div class="tabela-wrap"><table><thead><tr><th>Período</th><th>Modo</th><th>Filial</th><th>Roteiros</th><th class="n">Funcionários</th><th class="n">Dif. INSS</th><th class="n">Dif. IRRF</th><th class="n">Dif. FGTS</th><th class="n">DCTFWeb</th><th class="n">FGTS Digital</th><th class="n">Divergências</th><th class="n">Atenção</th><th>Auditado em</th></tr></thead><tbody>`
      + h.map((x) => { const t = tot(x); return `<tr><td>${perFmt(x.periodo)}</td><td>${x.modo === '13' ? '13º' : 'Mensal'}</td><td>${esc(x.filial || 'todas')}</td><td>${esc(x.roteiros)}</td><td class="n">${x.funcionarios}</td><td class="n">${dif(x, 'INSS')}</td><td class="n">${dif(x, 'IRRF')}</td><td class="n">${dif(x, 'FGTS')}</td><td class="n">${x.guia ? brl(x.modo === '13' ? x.guia.dctfweb13 : x.guia.dctfweb) : '-'}</td><td class="n">${x.guia ? brl(x.guia.fgts) : '-'}</td><td class="n">${t.div ? `<span class="badge div">${t.div}</span>` : '0'}</td><td class="n">${t.at}</td><td>${new Date(x.quando).toLocaleString('pt-BR')}</td></tr>`; }).join('')
      + '</tbody></table></div><p class="ajuda" style="margin-top:8px"><button class="link" id="btnLimparHist">Apagar o histórico</button></p>';
    $('btnLimparHist').onclick = () => { if (confirm('Apagar o histórico de auditorias deste navegador?')) { localStorage.removeItem(CHAVE_HIST); renderHistorico(); } };
  }

  // ---------- Excel (SpreadsheetML, abre no Excel com várias abas) ----------
  function baixar(nome, conteudo, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    a.download = nome; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function gerarExcel() {
    const xe = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const cel = (v) => {
      if (typeof v === 'number' && isFinite(v)) return `<Cell ss:StyleID="n"><Data ss:Type="Number">${v}</Data></Cell>`;
      const t = String(v ?? '');
      if (/^-?\d{1,3}(\.\d{3})*,\d{2}$|^-?\d+,\d{2}$/.test(t)) return `<Cell ss:StyleID="n"><Data ss:Type="Number">${t.replace(/\./g, '').replace(',', '.')}</Data></Cell>`;
      return `<Cell><Data ss:Type="String">${xe(t)}</Data></Cell>`;
    };
    const aba = (nome, cab, linhas) => `<Worksheet ss:Name="${xe(nome.slice(0, 31))}"><Table>` + `<Row>${cab.map((c) => `<Cell ss:StyleID="h"><Data ss:Type="String">${xe(c)}</Data></Cell>`).join('')}</Row>` + linhas.map((l) => `<Row>${l.map(cel).join('')}</Row>`).join('') + '</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>1</SplitHorizontal><TopRowBottomPane>1</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions></Worksheet>';
    const r = estado.resultado.resumo, abas = [];
    abas.push(aba('Resumo', ['Seção', 'Protheus', 'Recalculado', 'Diferença', 'OK', 'Atenção', 'Divergentes'], [[descricaoAuditoria(), '', '', '', '', '', '']].concat(linhasResumo().map((x) => [x.secao, x.sistema ?? '', x.calculado ?? '', x.dif ?? '', x.ok, x.atencao, x.div]))));
    const p = montarPlanilha(estado.resultado.funcionarios);
    abas.push(aba('Funcionarios', p.cab, p.linhas));
    const t = estado.totais;
    if (t) {
      const K = [['trabalhadores', 'Trabalhadores'], ['baseInss', 'Base de contribuição'], ['segurados', 'Segurados'], ['patronal', 'INSS empresa'], ['rat', 'RAT/FAP'], ['terceiros', 'Terceiros'], ['salFamilia', '(-) Salário-família'], ['salMaternidade', '(-) Salário-maternidade'], ['dctfweb', 'Total DCTFWeb'], ['fgts', 'FGTS'], ['fgtsResc', 'FGTS rescisório'], ['multaFgts', 'Multa 40%']];
      const fil = t.filiais.filter((x) => x.filial);
      const lin = [];
      for (const [g, gr] of [['mensal', 'Mensal'], ['anual13', '13º (anual)']]) for (const [k, rot] of K) lin.push([gr, rot].concat(fil.map((x) => x[g][k])).concat([t.total[g][k]]));
      abas.push(aba('Guias', ['Apuração', 'Item'].concat(fil.map((x) => 'Filial ' + x.filial)).concat(['Total']), lin));
    }
    if (estado.resultado.percentuais) abas.push(aba('Percentuais empresa', ['Filial', 'Centro de custo', 'Funcionários', '% empresa', '% RAT', '% terceiros', 'Fora do padrão'], estado.resultado.percentuais.map((g) => [g.filial, g.cc === '*' ? 'todos' : g.cc, g.n, g.praticado.patronal ?? '', g.praticado.rat ?? '', g.praticado.terceiros ?? '', g.divergentes])));
    if (r.cadastroVerbas && r.cadastroVerbas.itens.length) abas.push(aba('Verbas x eSocial', ['Verba', 'Descrição', 'Natureza', 'INSS', 'IR', 'FGTS', 'Cód CP', 'Cód IRRF', 'Cód FGTS', 'Lançamentos', 'Valor', 'Apontamentos'], r.cadastroVerbas.itens.map((i) => [i.pd, i.desc, i.natureza, i.inss ? 'Sim' : 'Não', i.ir ? 'Sim' : 'Não', i.fgts ? 'Sim' : 'Não', i.cp, i.irCod, i.fgCod, i.usos, i.valor, i.problemas.map((x) => x.texto).join(' | ')])));
    if (r.feriasRescisoes) {
      const fr = r.feriasRescisoes, d = (x) => x ? x.slice(6, 8) + '/' + x.slice(4, 6) + '/' + x.slice(0, 4) : '';
      if (fr.periodos.length) abas.push(aba('Prazo de ferias', ['Filial', 'Matrícula', 'Nome', 'Início período', 'Fim período', 'Dias', 'Concessão até', 'Programação', 'Situação'], fr.periodos.map((x) => [x.filial, x.mat, x.nome, d(x.inicio), d(x.fim), x.dias, d(x.limite), d(x.programacao), x.texto])));
      if (fr.rescisoes.length) abas.push(aba('Rescisoes', ['Filial', 'Matrícula', 'Nome', 'Período', 'Admissão', 'Desligamento', 'Pagamento', 'Aviso (dias)', 'Proventos', 'Apontamentos'], fr.rescisoes.map((x) => [x.filial, x.mat, x.nome, perFmt(x.periodo), d(x.admissao), d(x.demissao), d(x.dataPagto), x.avisoDias, x.liquido, x.itens.map((i) => i.texto).join(' | ') || 'OK'])));
      if (fr.ferias.length) abas.push(aba('Ferias do mes', ['Filial', 'Matrícula', 'Nome', 'Pagamento', 'Dias', 'Férias', '1/3', 'Abono', 'Apontamentos'], fr.ferias.map((x) => [x.filial, x.mat, x.nome, d(x.dataPagto), x.dias, x.base, x.terco, x.abono, x.itens.map((i) => i.texto).join(' | ') || 'OK'])));
    }
    if (r.lancamentos && r.lancamentos.porVerba.length) abas.push(aba('Lancamentos por verba', ['Verba', 'Descrição', 'Origem', 'Funcionários', 'Lançamentos', 'Valor', 'Situação'], r.lancamentos.porVerba.map((g) => [g.pd, g.desc, g.origem, g.funcionarios, g.n, g.valor, g.risco === 'div' ? 'Manual em imposto/base' : g.risco === 'atencao' ? 'Atenção' : 'Rotina'])));
    if (r.comparacao && r.comparacao.eventos.length) abas.push(aba('Mudancas coletivas', ['Verba', 'Descrição', 'Mudança', 'Funcionários', 'Antes', 'Agora', 'Diferença', 'Informativa'], r.comparacao.eventos.map((e) => [e.pd, e.desc, e.tipo, e.n, e.antes, e.agora, e.dif, e.ferias ? 'Sim' : ''])));
    const xml = '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="h"><Font ss:Bold="1"/><Interior ss:Color="#E8EEF7" ss:Pattern="Solid"/></Style><Style ss:ID="n"><NumberFormat ss:Format="#,##0.00"/></Style></Styles>' + abas.join('') + '</Workbook>';
    baixar(`auditoria_folha_${$('fPeriodo').value || 'periodo'}${estado.resultado.modo === '13' ? '_13' : ''}.xls`, xml, 'application/vnd.ms-excel');
  }

  // ---------- Relatório para imprimir / salvar em PDF ----------
  function gerarRelatorio() {
    const res = estado.resultado, r = res.resumo;
    const sec = (titulo, corpo) => corpo ? `<h2>${esc(titulo)}</h2>${corpo}` : '';
    const tabela = (cab, linhas) => linhas.length ? `<table><thead><tr>${cab.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((v) => `<td>${typeof v === 'number' ? brl(v) : esc(v ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '';
    let html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Auditoria de folha ${esc(perFmt($('fPeriodo').value))}</title><style>
      body{font:12px/1.4 system-ui,Segoe UI,Arial,sans-serif;color:#1f2937;margin:24px} h1{font-size:20px;margin:0} h2{font-size:15px;margin:22px 0 6px;border-bottom:1px solid #d1d5db;padding-bottom:3px}
      table{border-collapse:collapse;width:100%;margin:4px 0 10px} th,td{border:1px solid #e5e7eb;padding:3px 6px;text-align:left;vertical-align:top} th{background:#f3f4f6} td:nth-child(n+2){white-space:nowrap}
      .sub{color:#6b7280;margin:2px 0 14px} ul{margin:0;padding-left:16px} @media print{body{margin:10mm} h2{break-after:avoid} tr{break-inside:avoid}}
      </style></head><body><h1>Auditoria de folha de pagamento</h1><p class="sub">${esc(descricaoAuditoria())} · gerado em ${new Date().toLocaleString('pt-BR')} · ${res.funcionarios.length} funcionário(s) · dBtz Tecnologia</p>`;
    html += sec('Resumo', tabela(['Seção', 'Protheus', 'Recalculado', 'Diferença', 'OK', 'Atenção', 'Divergentes'], linhasResumo().map((x) => [x.secao, x.sistema ?? '', x.calculado ?? '', x.dif ?? '', x.ok, x.atencao, x.div])));
    if (estado.totais) {
      const t = estado.totais.total, g = res.modo === '13' ? t.anual13 : t.mensal;
      html += sec('Totais para conferência das guias', tabela(['Item', 'Valor'], [['Base de contribuição', g.baseInss], ['Segurados', g.segurados], ['INSS empresa', g.patronal], ['RAT/FAP', g.rat], ['Terceiros', g.terceiros], ['Total DCTFWeb', g.dctfweb], ['FGTS (FGTS Digital)', g.fgtsDigital]]));
    }
    if (r.alertasGerais || res.alertasGerais) { const ag = res.alertasGerais || []; if (ag.length) html += sec('Observações gerais', '<ul>' + ag.map((a) => `<li>${esc(a)}</li>`).join('') + '</ul>'); }
    const divs = (rot, get) => { const fs = res.funcionarios.filter((f) => { const o = get(f); return o && o.status && o.status !== 'ok'; }); return fs.length ? sec(rot + ` (${fs.length})`, tabela(['Filial', 'Matrícula', 'Nome', 'Protheus', 'Recalculado', 'Diferença', 'Status'], fs.map((f) => { const o = get(f); return [f.filial, f.mat, f.nome, o.sistema ?? '', o.valor ?? o.esperado ?? '', o.dif ?? (o.total ? o.total.dif : ''), ROTULO[o.status]]; }))) : ''; };
    html += divs('INSS divergente ou em atenção', (f) => f.inss) + divs('IRRF divergente ou em atenção', (f) => f.irrf) + divs('FGTS divergente ou em atenção', (f) => f.fgts);
    { const fs = res.funcionarios.filter((f) => f.empresa.status !== 'ok'); if (fs.length) html += sec(`INSS empresa (${fs.length})`, tabela(['Filial', 'Matrícula', 'Nome', 'Protheus', 'Recalculado', 'Diferença', 'Apontamento'], fs.map((f) => [f.filial, f.mat, f.nome, f.empresa.total.sistema, f.empresa.total.valor, f.empresa.total.dif, f.empresa.alertas.join(' / ')]))); }
    if (r.valor13) html += divs('Valor do 13º', (f) => f.valor13 && { ...f.valor13, valor: f.valor13.esperado });
    const listaF = (rot, get) => { const fs = res.funcionarios.filter((f) => { const o = get(f); return o && o.status && o.status !== 'ok'; }); return fs.length ? sec(rot + ` (${fs.length})`, tabela(['Filial', 'Matrícula', 'Nome', 'Apontamentos'], fs.map((f) => [f.filial, f.mat, f.nome, get(f).texto]))) : ''; };
    html += listaF('Verbas por referência', (f) => f.referencias && { status: f.referencias.status, texto: f.referencias.itens.filter((i) => i.status !== 'ok' && i.status !== 'nao').map((i) => `${i.rotulo} ${i.pd}: Protheus ${brl(i.valor)}, esperado ${i.esperado === null ? '-' : brl(i.esperado)} (${i.formula})`).join(' | ') });
    html += listaF('Cadastro e limites legais', (f) => f.cadastro && { status: f.cadastro.status, texto: f.cadastro.itens.map((i) => i.texto).join(' | ') });
    html += listaF('Lançamentos fora do cálculo', (f) => ({ status: f.lancamentos.status, texto: f.lancamentos.itens.filter((i) => i.risco !== 'nao').map((i) => `${i.origem} · ${i.pd} ${i.desc} R$ ${brl(i.valor)}`).join(' | ') }));
    html += listaF('Folha × eSocial', (f) => f.esocial && { status: f.esocial.status, texto: f.esocial.itens.map((i) => i.texto || `${i.rotulo}: folha ${brl(i.folha)} × eSocial ${brl(i.esocial)}`).join(' | ') });
    if (r.comparacao) { const ev = r.comparacao.eventos.filter((e) => e.n >= 2 && !e.ferias); if (ev.length) html += sec('Mudanças coletivas desde ' + perFmt(r.comparacao.perAnt), tabela(['Verba', 'Mudança', 'Funcionários', 'Antes', 'Agora', 'Diferença'], ev.map((e) => [e.pd + ' ' + e.desc, e.tipo, e.n, e.antes, e.agora, e.dif]))); }
    if (r.cadastroVerbas && r.cadastroVerbas.itens.length) html += sec('Cadastro de verbas × eSocial', tabela(['Verba', 'Folha INSS/IR/FGTS', 'eSocial CP/IRRF/FGTS', 'Valor', 'Apontamentos'], r.cadastroVerbas.itens.map((i) => [i.pd + ' ' + i.desc, [i.inss, i.ir, i.fgts].map((b) => (b ? 'S' : 'N')).join('/'), [i.cp, i.irCod, i.fgCod].join('/'), i.valor, i.problemas.map((x) => x.texto).join(' | ')])));
    if (r.feriasRescisoes) { const fr = r.feriasRescisoes, d = (x) => x ? x.slice(6, 8) + '/' + x.slice(4, 6) + '/' + x.slice(0, 4) : '';
      html += sec('Prazo de concessão das férias', tabela(['Matrícula', 'Nome', 'Período', 'Concessão até', 'Situação'], fr.periodos.map((x) => [x.mat, x.nome, d(x.inicio) + ' a ' + d(x.fim), d(x.limite), x.texto])));
      html += sec('Rescisões', tabela(['Matrícula', 'Nome', 'Desligamento', 'Pagamento', 'Proventos', 'Apontamentos'], fr.rescisoes.map((x) => [x.mat, x.nome, d(x.demissao), d(x.dataPagto), x.liquido, x.itens.map((i) => i.texto).join(' | ') || 'OK']))); }
    html += '<p class="sub" style="margin-top:20px">Ferramenta de apoio à conferência: não substitui a análise do profissional responsável.</p><script>window.onload=()=>setTimeout(()=>window.print(),300)<\/script></body></html>';
    const w = window.open('', '_blank');
    if (!w) { baixar(`relatorio_auditoria_${$('fPeriodo').value}.html`, html, 'text/html'); return; }
    w.document.open(); w.document.write(html); w.document.close();
  }

  // ---------- Reportar problema (pacote anonimizado para reproduzir o caso) ----------
  const VERSAO_APP = '2026.12.10';
  const EMAIL_SUPORTE = 'diego.bortoluzo@dbtz.com.br';
  const errosTecnicos = [];
  const registrarErro = (origem, e) => { errosTecnicos.push({ quando: new Date().toISOString(), origem, mensagem: String((e && e.message) || e), pilha: String((e && e.stack) || '').split('\n').slice(0, 6).join('\n') }); if (errosTecnicos.length > 30) errosTecnicos.shift(); };
  window.addEventListener('error', (ev) => registrarErro('janela', ev.error || ev.message));
  window.addEventListener('unhandledrejection', (ev) => registrarErro('promessa', ev.reason));

  const SENSIVEL = /NOME|NSOCIAL|APELIDO|CIC$|CPF|PIS|_RG|RGUF|RGORG|NUMCP|SERCP|UFCP|TITULO|ZONASEC|ENDERE|NUMENDE|COMPLEM|BAIRRO|MUNICIP|CODMUN|_CEP|TELEF|FONE|CELU|EMAIL|_MAE|_PAI|CONJUG|BCDEP|CTDEP|BCDPF|CTDPF|AGENC|HABILIT|RESERV|NATURAL|NACION|LOGR|PASSAP|PASSPOR|_RNE|NUMRIC|FOTO|BITMAP|CHAPA|RACACOR|DEFIFIS/;
  const NASCIMENTO = /_NASC$|DTNASC$/;
  const normMat = (x) => String(x ?? '').trim().replace(/^0+(?=.)/, '');
  function falsoValido(validar, base, tamanho) {
    for (let d = 0; d < 1000; d++) { const c = (base + String(d).padStart(3, '0')).slice(-tamanho).padStart(tamanho, '0'); if (validar(c)) return c; }
    return ''.padStart(tamanho, '0');
  }
  function montarReporte(opc) {
    const res = estado.resultado;
    const pedidos = opc.mats.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean).map((x) => { const p = x.split(/[-/|]/); return p.length > 1 ? { filial: p[0].trim(), mat: normMat(p[1]) } : { filial: null, mat: normMat(p[0]) }; });
    // Funcionários pedidos (pela SRA, ou pelo movimento quando não há cadastro)
    const achados = [];
    const todos = res ? res.funcionarios : [];
    for (const p of pedidos) {
      const f = todos.find((x) => normMat(x.mat) === p.mat && (p.filial === null || normMat(x.filial) === normMat(p.filial)));
      const sra = (estado.dados.SRA || []).find((r) => normMat(r.RA_MAT) === p.mat && (p.filial === null || normMat(r.RA_FILIAL) === normMat(p.filial)));
      if (f || sra) achados.push({ filial: normMat(f ? f.filial : sra.RA_FILIAL), mat: p.mat, f, cpfOrig: sra ? String(sra.RA_CIC ?? '').replace(/\D/g, '') : '' });
      else achados.push({ filial: p.filial, mat: p.mat, naoEncontrado: true });
    }
    const validos = achados.filter((a) => !a.naoEncontrado);
    const pseud = new Map(validos.map((a, i) => [a.filial + '|' + a.mat, opc.matReal ? a.mat : 'F' + String(i + 1).padStart(3, '0')]));
    const cpfFalso = new Map(validos.map((a, i) => [a.cpfOrig, a.cpfOrig && Calc.cpfValido(a.cpfOrig) ? falsoValido(Calc.cpfValido, '90000' + String(i + 1).padStart(3, '0'), 11) : a.cpfOrig ? 'CPF_INVALIDO_NO_ORIGINAL' : '']));
    let removidos = 0;
    const anon = (t, r) => {
      const pre = (CSV.TABELAS[t] || {}).prefixo || '';
      const o = {};
      for (const [k, v] of Object.entries(r)) {
        if (pre && !k.startsWith(pre)) { removidos++; continue; } // colunas extras (descrições livres) ficam de fora
        if (k === pre + 'MAT') { o[k] = pseud.get(normMat(r[pre + 'FILIAL']) + '|' + normMat(v)) ?? '?'; continue; }
        if (k === 'RA_CIC') { o[k] = cpfFalso.get(String(v).replace(/\D/g, '')) || ''; continue; }
        if (k === 'RA_PIS') { const pis = String(v).replace(/\D/g, ''); o[k] = !pis ? '' : Calc.pisValido(pis) ? falsoValido(Calc.pisValido, '12' + String(validos.findIndex((x) => x.filial + '|' + x.mat === normMat(r[pre + 'FILIAL']) + '|' + normMat(r[pre + 'MAT'])) + 1).padStart(5, '0'), 11) : 'PIS_INVALIDO_NO_ORIGINAL'; continue; }
        if (NASCIMENTO.test(k)) { const d = String(v).replace(/\D/g, ''); o[k] = d.length >= 6 ? (/^\d{8}$/.test(d) && +d.slice(0, 4) > 1900 ? d.slice(0, 6) + '01' : d.slice(4, 8) + d.slice(2, 4) + '01') : ''; continue; }
        if (SENSIVEL.test(k)) { removidos++; continue; }
        o[k] = v;
      }
      return o;
    };
    const doFunc = (t, r) => { const pre = CSV.TABELAS[t].prefixo; return pseud.has(normMat(r[pre + 'FILIAL']) + '|' + normMat(r[pre + 'MAT'])); };
    const dados = {};
    if (opc.movimento && validos.length) {
      for (const t of ['SRA', 'SRB', 'SRC', 'SRD', 'SRR', 'SRF', 'SR8', 'SR3']) { const rs = (estado.dados[t] || []).filter((r) => doFunc(t, r)).map((r) => anon(t, r)); if (rs.length) dados[t] = rs; }
      const cpfs = new Set(validos.map((a) => a.cpfOrig).filter(Boolean));
      const es = (estado.dados.ESOCIAL || []).filter((x) => cpfs.has(x.cpf)).map((x) => ({ ...x, cpf: cpfFalso.get(x.cpf) || '', matriculas: x.matriculas.map((m) => { const a = validos.find((v) => v.cpfOrig === x.cpf); return a ? pseud.get(a.filial + '|' + a.mat) : '?'; }) }));
      if (es.length) dados.ESOCIAL = es;
    }
    // Verbas: as usadas pelos funcionários do caso, ou a SRV inteira
    const usadas = new Set();
    for (const t of ['SRC', 'SRD', 'SRR']) for (const r of dados[t] || []) usadas.add(String(r[CSV.TABELAS[t].prefixo + 'PD'] ?? '').trim());
    const srv = (estado.dados.SRV || []).filter((r) => opc.srvInteira || usadas.has(String(r.RV_COD ?? '').trim())).map((r) => { const o = {}; for (const [k, v] of Object.entries(r)) if (k.startsWith('RV_')) o[k] = v; return o; });
    if (srv.length) dados.SRV = srv;
    // Resultado da auditoria dos funcionários do caso, sem nome e CPF
    const resultados = validos.filter((a) => a.f).map((a) => {
      const c = JSON.parse(JSON.stringify(a.f));
      delete c.nome; delete c.cpf; c.mat = pseud.get(a.filial + '|' + a.mat);
      return c;
    });
    const arquivos = Object.entries(estado.arquivos).map(([k, a]) => ({ tabela: k.startsWith('?') ? null : k, arquivo: a.arquivo ? String(a.arquivo).replace(/^.*[\\/]/, '') : undefined, linhas: a.linhas, faltando: a.faltando, porDescricao: a.porDescricao, por: a.por, erro: a.erro, cabecalho: a.bruto ? a.bruto.cabecalho : undefined, mapa: a.mapa }));
    const pacote = {
      tipo: 'reporte-auditoria-folha', versaoApp: VERSAO_APP, gerado: new Date().toISOString(), navegador: navigator.userAgent,
      categoria: opc.tipo, descricao: opc.texto, contato: opc.contato || undefined,
      contexto: { modo: $('fModo').value, periodo: $('fPeriodo').value, filial: $('fFilial').value, roteiros: [...document.querySelectorAll('#fRoteiros input:checked')].map((i) => i.value), tabela: $('fTabela').value, tolerancia: $('fTolerancia').value, aba: estado.aba },
      anonimizacao: { matriculas: opc.matReal ? 'reais' : 'substituídas por F001, F002…', removidos: 'nomes, CPF e PIS reais (trocados por números fictícios válidos), endereço, telefone, e-mail, documentos, dados bancários e colunas fora do dicionário', nascimento: 'só ano e mês (dia 01)', camposRemovidos: removidos },
      naoEncontradas: achados.filter((a) => a.naoEncontrado).map((a) => (a.filial ? a.filial + '-' : '') + a.mat),
      arquivos, parametros: cfg, resumo: res ? linhasResumo() : null, alertasGerais: res ? res.alertasGerais : null,
      errosTecnicos: errosTecnicos.slice(), resultados, dados
    };
    return pacote;
  }
  function abrirReporte(f) {
    $('repMats').value = f ? (f.filial ? String(f.filial).trim() + '-' : '') + normMat(f.mat) : $('repMats').value;
    if (f) $('repTipo').value = 'calculo';
    $('repPrevia').textContent = ''; $('repDetalhes').open = false;
    atualizarInfoReporte();
    $('dlgReportar').showModal();
  }
  const opcoesReporte = () => ({ tipo: $('repTipo').selectedOptions[0].text, texto: $('repTexto').value.trim(), contato: $('repContato').value.trim(), mats: $('repMats').value, movimento: $('repMovimento').checked, matReal: $('repMatReal').checked, srvInteira: $('repSRV').checked });
  function atualizarInfoReporte() {
    let info;
    try {
      const p = montarReporte(opcoesReporte());
      const n = Object.entries(p.dados).map(([t, l]) => `${t}: ${l.length}`).join(' · ');
      info = `${p.dados.SRA ? p.dados.SRA.length : p.resultados.length} funcionário(s) no caso (${p.resultados.length} no período auditado)${p.naoEncontradas.length ? ` · não encontrada(s): ${p.naoEncontradas.join(', ')}` : ''}${n ? ' · linhas: ' + n : ''}${p.errosTecnicos.length ? ` · ${p.errosTecnicos.length} erro(s) técnico(s) registrado(s)` : ''}`;
      if ($('repDetalhes').open) $('repPrevia').textContent = JSON.stringify(p, null, 2).slice(0, 60000);
    } catch (e) { registrarErro('montar reporte', e); info = 'Falha ao montar o reporte: ' + e.message; }
    $('repInfo').textContent = info;
  }
  function baixarReporte() {
    const o = opcoesReporte();
    if (!o.texto) { alert('Descreva o problema: o que aconteceu e o que era esperado.'); $('repTexto').focus(); return null; }
    const p = montarReporte(o);
    const nome = `reporte_auditoria_${p.contexto.periodo || 'sem_periodo'}_${p.gerado.slice(0, 19).replace(/\D/g, '')}.json`;
    baixar(nome, JSON.stringify(p, null, 2), 'application/json');
    return nome;
  }

  // ---------- Totais da competência (DCTFWeb / FGTS Digital) ----------
  const guiaInformada = {};
  function renderGuias() {
    const per = $('fPeriodo').value;
    if (!per) { $('cardGuias').hidden = true; return; }
    const t = Calc.totaisCompetencia(estado.dados, per, cfg, $('fFilial').value);
    estado.totais = t;
    const grupos = [['mensal', 'DCTFWeb mensal ' + perFmt(per)], ['anual13', 'DCTFWeb do 13º (anual) ' + per.slice(0, 4)]].filter(([g]) => t.total[g].trabalhadores);
    $('cardGuias').hidden = !grupos.length;
    if (!grupos.length) return;
    const LIN = [['trabalhadores', 'Trabalhadores', 'n'], ['baseInss', 'Base de contribuição'], ['segurados', 'Segurados (INSS descontado)'], ['patronal', 'INSS empresa'], ['rat', 'RAT/FAP (GILRAT)'], ['terceiros', 'Terceiros'], ['salFamilia', '(-) Salário-família', 'ded'], ['salMaternidade', '(-) Salário-maternidade', 'ded'], ['dctfweb', '= Total DCTFWeb', 'tot'], ['fgts', 'FGTS (FGTS Digital)', 'tot'], ['fgtsResc', 'FGTS rescisório (guia própria)', 'inf'], ['multaFgts', 'Multa 40% (informativo)', 'inf']];
    let html = '<h2 style="margin-bottom:6px">Totais da competência · para conferir com o eCAC e o FGTS Digital</h2><p class="ajuda">Soma de todos os roteiros do período na SRC/SRD (folha, 1ª parcela, 13º) e das rescisões da SRR que não estão no histórico. Férias da SRR não entram (já estão na folha). Informe os valores das guias para ver a diferença.</p>';
    for (const [g, titulo] of grupos) {
      const cols = t.filiais.filter((x) => x.filial && x[g].trabalhadores);
      html += `<h3>${esc(titulo)}</h3><div class="tabela-wrap"><table><thead><tr><th></th>${cols.length > 1 ? cols.map((c) => `<th class="n">Filial ${esc(c.filial)}</th>`).join('') : ''}<th class="n">Total</th></tr></thead><tbody>`;
      for (const [k, rot, tp] of LIN) {
        if (tp === 'inf' && !t.total[g][k]) continue;
        if (tp === 'ded' && !t.total[g][k]) continue;
        const fmtv = (v) => tp === 'n' ? String(v) : brl(v);
        html += `<tr${tp === 'tot' ? ' style="font-weight:700"' : ''}><td>${esc(rot)}</td>${cols.length > 1 ? cols.map((c) => `<td class="n">${fmtv(c[g][k])}</td>`).join('') : ''}<td class="n">${fmtv(t.total[g][k])}</td></tr>`;
      }
      html += '</tbody></table></div>';
      const gi = guiaInformada[per + g] || {};
      html += `<div class="grade-param dois" style="margin-top:10px;max-width:640px">
        <span>Valor no eCAC (DCTFWeb)</span><span><input data-guia="${g}|dctfweb" inputmode="decimal" value="${esc(gi.dctfweb || '')}" placeholder="0,00"> <b class="dif-guia" data-dif="${g}|dctfweb"></b></span>
        ${t.total[g].fgts ? `<span>Valor no FGTS Digital</span><span><input data-guia="${g}|fgts" inputmode="decimal" value="${esc(gi.fgts || '')}" placeholder="0,00"> <b class="dif-guia" data-dif="${g}|fgts"></b></span>` : ''}
      </div>`;
    }
    html += `<p class="ajuda" style="margin-top:8px">Roteiros somados: ${esc(t.roteiros.join(', '))}</p>`;
    $('cardGuias').innerHTML = html;
    atualizarDifGuias();
  }
  function atualizarDifGuias() {
    const per = $('fPeriodo').value, t = estado.totais;
    document.querySelectorAll('#cardGuias [data-guia]').forEach((i) => {
      const [g, k] = i.dataset.guia.split('|');
      (guiaInformada[per + g] = guiaInformada[per + g] || {})[k] = i.value;
      const alvo = document.querySelector(`[data-dif="${g}|${k}"]`);
      if (!i.value.trim()) { alvo.textContent = ''; return; }
      const inf = Calc.num(i.value), sis = k === 'dctfweb' ? t.total[g].dctfweb : t.total[g].fgtsDigital;
      const d = Calc.r2(sis - inf);
      alvo.textContent = Math.abs(d) <= 0.05 ? 'confere' : 'diferença R$ ' + brl(d) + (d > 0 ? ' (folha maior)' : ' (guia maior)');
      alvo.style.color = Math.abs(d) <= 0.05 ? 'var(--ok)' : 'var(--div)';
    });
  }

  function renderFeriasRescisoes() {
    const r = estado.resultado.resumo.feriasRescisoes, el = $('cardFerias');
    el.hidden = !r || (!r.ferias.length && !r.rescisoes.length && !r.periodos.length);
    if (el.hidden) return;
    const dmy = (d) => d ? d.slice(6, 8) + '/' + d.slice(4, 6) + '/' + d.slice(0, 4) : '-';
    const lista = (its) => its.length ? '<ul class="alerta-lista" style="margin:0">' + its.map((i) => `<li><span class="badge ${i.nivel}">${ROTULO[i.nivel]}</span> ${esc(i.texto)}</li>`).join('') + '</ul>' : '<span class="badge ok">OK</span>';
    let html = `<summary>Férias e rescisões: ${r.ferias.length} férias pagas no mês, ${r.rescisoes.length} rescisão(ões) no ano${r.temSRF ? `, ${r.periodos.length} período(s) aquisitivo(s) vencido(s) ou vencendo` : ''} ${r.div ? `<span class="badge div">${r.div} divergente(s)</span>` : ''} ${r.atencao ? `<span class="badge atencao">${r.atencao} atenção</span>` : ''}</summary>`;
    if (r.periodos.length) html += '<h3>Prazo de concessão das férias (SRF)</h3><div class="tabela-wrap"><table><thead><tr><th>Filial</th><th>Matrícula</th><th>Nome</th><th>Período aquisitivo</th><th class="n">Dias</th><th>Concessão até</th><th>Programação</th><th>Situação</th></tr></thead><tbody>'
      + r.periodos.map((p) => `<tr><td>${esc(p.filial)}</td><td>${esc(p.mat)}</td><td>${esc(p.nome)}</td><td>${dmy(p.inicio)} a ${dmy(p.fim)}</td><td class="n">${p.dias}</td><td>${dmy(p.limite)}</td><td>${dmy(p.programacao)}</td><td>${lista([{ nivel: p.nivel, texto: p.texto }])}</td></tr>`).join('') + '</tbody></table></div>';
    if (r.rescisoes.length) html += '<h3>Rescisões do ano</h3><div class="tabela-wrap"><table><thead><tr><th>Filial</th><th>Matrícula</th><th>Nome</th><th>Período</th><th>Admissão</th><th>Desligamento</th><th>Pagamento</th><th class="n">Aviso (dias)</th><th class="n">Proventos</th><th>Conferência</th></tr></thead><tbody>'
      + r.rescisoes.map((x) => `<tr><td>${esc(x.filial)}</td><td>${esc(x.mat)}</td><td>${esc(x.nome)}</td><td>${perFmt(x.periodo)}</td><td>${dmy(x.admissao)}</td><td>${dmy(x.demissao)}</td><td>${dmy(x.dataPagto)}</td><td class="n">${x.avisoDias || '-'}</td><td class="n">${brl(x.liquido)}</td><td>${lista(x.itens)}</td></tr>`).join('') + '</tbody></table></div>';
    if (r.ferias.length) html += `<h3>Férias pagas no mês</h3>${r.temSR8 ? '' : '<p class="ajuda">Sem SR8, o prazo de pagamento (2 dias antes do início) não é conferido.</p>'}<div class="tabela-wrap"><table><thead><tr><th>Filial</th><th>Matrícula</th><th>Nome</th><th>Pagamento</th><th class="n">Dias</th><th class="n">Férias</th><th class="n">1/3</th><th class="n">Abono</th><th>Conferência</th></tr></thead><tbody>`
      + r.ferias.map((x) => `<tr><td>${esc(x.filial)}</td><td>${esc(x.mat)}</td><td>${esc(x.nome)}</td><td>${dmy(x.dataPagto)}</td><td class="n">${x.dias || ''}</td><td class="n">${brl(x.base)}</td><td class="n">${brl(x.terco)}</td><td class="n">${x.abono ? brl(x.abono) : ''}</td><td>${lista(x.itens)}</td></tr>`).join('') + '</tbody></table></div>';
    el.innerHTML = html;
  }

  function renderCadastroVerbas() {
    const r = estado.resultado.resumo.cadastroVerbas, el = $('cardCadastroVerbas');
    el.hidden = !r || !r.temCodigos || !r.itens.length;
    if (el.hidden) return;
    const sn = (b) => (b ? 'Sim' : 'Não');
    el.innerHTML = `<summary>Cadastro de verbas × eSocial: ${r.div ? `<span class="badge div">${r.div} incidência(s) divergente(s)</span> ` : ''}${r.atencao ? `<span class="badge atencao">${r.atencao} atenção</span> ` : ''}${r.info ? `<span class="badge nao">${r.info} ponto(s) de natureza</span>` : ''} (${r.verificadas} verbas usadas conferidas)</summary>
      <p class="ajuda">Compara as incidências da verba na folha (INSS, IR, FGTS) com os códigos de incidência do eSocial (Cd.Inc.CP, Cd.Inc.IRRF, Cd.Inc.FGTS). Só entram verbas com lançamento nos arquivos carregados. A DCTFWeb e o FGTS Digital são gerados a partir do eSocial, então uma divergência aqui faz a guia diferir da folha.</p>
      <div class="tabela-wrap"><table><thead><tr><th>Verba</th><th>Natureza</th><th>Folha INSS/IR/FGTS</th><th>eSocial CP/IRRF/FGTS</th><th class="n">Lançamentos</th><th class="n">Valor</th><th>Situação</th></tr></thead><tbody>`
      + r.itens.map((i) => `<tr><td>${esc(i.pd)} ${esc(i.desc)}</td><td>${esc(i.natureza)}</td><td>${sn(i.inss)} / ${sn(i.ir)} / ${sn(i.fgts)}</td><td>${esc(i.cp || '-')} / ${esc(i.irCod || '-')} / ${esc(i.fgCod || '-')}</td><td class="n">${i.usos}</td><td class="n">${brl(i.valor)}</td><td><ul class="alerta-lista" style="margin:0">${i.problemas.map((x) => `<li><span class="badge ${x.nivel}">${x.nivel === 'nao' ? 'Natureza' : ROTULO[x.nivel]}</span> ${esc(x.texto)}</li>`).join('')}</ul></td></tr>`).join('')
      + '</tbody></table></div>';
  }

  function renderLancamentos() {
    const r = estado.resultado.resumo.lancamentos, el = $('cardLancamentos');
    el.hidden = !r || !r.temOrigem || !r.total;
    if (el.hidden) return;
    const ORI = Calc.ORIGENS_PADRAO;
    el.innerHTML = `<summary>Lançamentos fora do cálculo por verba e origem (${r.total} lançamento(s): ${Object.entries(r.porOrigem).map(([o, x]) => o + ' ' + x.n).join(', ')})</summary>
      <div class="tabela-wrap"><table><thead><tr><th>Verba</th><th>Origem</th><th class="n">Funcionários</th><th class="n">Lançamentos</th><th class="n">Valor</th><th>Situação</th></tr></thead><tbody>`
      + r.porVerba.map((g) => `<tr${g.risco === 'nao' ? ' style="opacity:.65"' : ''}><td>${esc(g.pd)} ${esc(g.desc)}</td><td>${esc(g.origem)} · ${esc(ORI[g.origem] || '?')}</td><td class="n">${g.funcionarios}</td><td class="n">${g.n}</td><td class="n">${brl(g.valor)}</td><td><span class="badge ${g.risco}">${g.risco === 'div' ? 'Manual em imposto/base' : g.risco === 'atencao' ? (g.manual ? 'Manual' : 'Imposto gerado fora do cálculo') : 'Rotina'}</span></td></tr>`).join('')
      + '</tbody></table></div><p class="ajuda" style="margin-top:8px">Os nomes das origens são os observados no Protheus; confira na sua base (campo RC_TIPO2). As origens manuais e de rotina são ajustáveis em Parâmetros.</p>';
  }

  function renderComparacao() {
    const r = estado.resultado.resumo.comparacao;
    const el = $('cardComparacao');
    el.hidden = !r;
    if (!r) return;
    const ev = r.eventos.filter((e) => e.n >= 2).sort((p, q) => (p.ferias - q.ferias) || q.n - p.n);
    const TIPO = { nova: 'Nova', saiu: 'Saiu', valor: 'Valor mudou' };
    el.innerHTML = `<summary>Mudanças desde ${perFmt(r.perAnt)}: verbas que mudaram para vários funcionários${r.semFolha.length ? ' e quem ficou sem folha' : ''}</summary>`
      + (ev.length ? '<div class="tabela-wrap"><table><thead><tr><th>Verba</th><th>Mudança</th><th class="n">Funcionários</th><th class="n">Antes</th><th class="n">Agora</th><th class="n">Diferença</th></tr></thead><tbody>'
        + ev.map((e) => `<tr${e.ferias ? ' style="opacity:.65"' : ''}><td>${esc(e.pd)} ${esc(e.desc)}${e.ferias ? ' <span class="badge nao">informativa</span>' : ''}</td><td>${TIPO[e.tipo]}</td><td class="n">${e.n}</td><td class="n">${brl(e.antes)}</td><td class="n">${brl(e.agora)}</td><td class="n">${brl(e.dif)}</td></tr>`).join('') + '</tbody></table></div>'
        : '<p class="ajuda">Nenhuma verba mudou para mais de um funcionário.</p>')
      + (r.semFolha.length ? '<h3>Sem folha neste mês</h3><ul class="alerta-lista">' + r.semFolha.map((x) => `<li>${x.grave ? '<span class="badge div">confira</span> ' : ''}Filial ${esc(x.filial)} · matrícula ${esc(x.mat)} ${esc(x.nome)}: ${esc(x.motivo)}${x.categoria ? ' (categoria eSocial ' + esc(x.categoria) + ')' : ''}</li>`).join('') + '</ul>' : '');
  }

  function renderPercentuais() {
    const lista = estado.resultado.percentuais || [];
    const pc = (v) => v === null || v === undefined || v === '' ? '-' : (+v).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
    const linhas = lista.filter((g) => g.cc !== '*' || lista.filter((x) => x.filial === g.filial).length > 2);
    $('cardPercentuais').innerHTML = `<summary>Percentuais de INSS empresa praticados na folha (conta reversa por filial e centro de custo)</summary>
      <div class="tabela-wrap"><table><thead><tr><th>Filial</th><th>Centro de custo</th><th class="n">Funcionários</th><th class="n">% empresa</th><th class="n">% RAT/FAP</th><th class="n">% terceiros</th><th>Parâmetro</th><th class="n">Fora do padrão</th></tr></thead><tbody>`
      + linhas.map((g) => `<tr${g.cc === '*' ? ' style="font-weight:700"' : ''}><td>${esc(g.filial)}</td><td>${g.cc === '*' ? 'todos' : esc(g.cc || '(sem CC)')}${g.ci ? ' · contrib. individual' : ''}</td><td class="n">${g.n}</td><td class="n">${pc(g.praticado.patronal)}</td><td class="n">${pc(g.praticado.rat)}</td><td class="n">${pc(g.praticado.terceiros)}</td><td>${g.parametro ? pc(g.parametro.patronal) + ' · ' + pc(g.parametro.rat) + ' · ' + pc(g.parametro.terceiros) : '<span style="color:var(--muted)">usa o praticado</span>'}</td><td class="n">${g.divergentes ? `<span class="badge div">${g.divergentes}</span>` : '0'}</td></tr>`).join('')
      + '</tbody></table></div><p class="ajuda" style="margin-top:8px">Percentual = valor do Protheus ÷ base de INSS do Protheus (0013+0014, e 0019+0020 no 13º). O RAT já vem ajustado pelo FAP. <button class="link" id="btnAdotarPct">Fixar os percentuais por filial em Parâmetros</button></p>';
    const b = $('btnAdotarPct');
    if (b) b.onclick = () => {
      const fil = lista.filter((g) => g.cc === '*' && !g.ci && g.praticado.patronal !== null);
      cfg.encargos = { regras: fil.map((g) => ({ filial: g.filial, cc: '*', patronal: g.praticado.patronal, rat: g.praticado.rat ?? 0, terceiros: g.praticado.terceiros ?? 0 })) };
      salvarCfg(); alert('Percentuais fixados: ' + fil.map((g) => `filial ${g.filial}: ${pc(g.praticado.patronal)} · ${pc(g.praticado.rat)} · ${pc(g.praticado.terceiros)}`).join('; ') + '. Edite em Parâmetros › INSS parte empresa.');
      auditar();
    };
  }

  const ROTULO = { ok: 'OK', div: 'Divergente', atencao: 'Atenção', nao: 'Não conferido' };

  function linhasFiltradas() {
    const busca = $('busca').value.trim().toUpperCase();
    const so = $('soDiv').checked;
    const aba = estado.aba;
    return estado.resultado.funcionarios.filter((f) => {
      if (busca && !(f.mat.includes(busca) || f.nome.toUpperCase().includes(busca))) return false;
      if (!so) return true;
      if (aba === 'alertas') return f.alertas.length > 0;
      if (aba === 'valor13') return f.valor13 && f.valor13.status !== 'ok';
      if (aba === 'empresa') return f.empresa.status !== 'ok';
      if (aba === 'esocial') return f.esocial && f.esocial.status !== 'ok';
      if (aba === 'cadastro') return f.cadastro && f.cadastro.status !== 'ok';
      if (aba === 'lancamentos') return f.lancamentos.status !== 'ok';
      if (aba === 'comparacao') return f.comparacao && f.comparacao.status !== 'ok';
      if (aba === 'referencias') return f.referencias && f.referencias.itens.some((i) => i.status !== 'ok');
      return f[aba].status !== 'ok';
    });
  }

  function renderGrade() {
    const aba = estado.aba;
    const lista = linhasFiltradas();
    let cab, linha;
    const difCls = (d) => d < 0 ? 'neg' : d > 0 ? 'pos' : '';
    if (aba === 'inss') {
      cab = ['Filial', 'Matrícula', 'Nome', 'Base recalculada|n', 'Base Protheus|n', 'INSS Protheus|n', 'INSS recalculado|n', 'Diferença|n', 'Status'];
      linha = (f) => [f.filial, f.mat, f.nome, brl(f.inss.base) + (f.inss.limitadoAoTeto ? ' (teto)' : ''), brl(f.inss.baseSistema), brl(f.inss.sistema), brl(f.inss.valor), [brl(f.inss.dif), difCls(f.inss.dif)], badge(f.inss.status)];
    } else if (aba === 'irrf') {
      cab = ['Filial', 'Matrícula', 'Nome', 'Rend. tributável|n', 'Dep.|n', 'Dedução|n', 'Base recalculada|n', 'Base Protheus|n', 'IRRF Protheus|n', 'IRRF recalculado|n', 'Diferença|n', 'Status'];
      linha = (f) => [f.filial, f.mat, f.nome, brl(f.irrf.rendTrib), f.dependentes, brl(f.irrf.deducao) + (f.irrf.usaSimplificado ? ' (simpl.)' : ''), brl(f.irrf.base), brl(f.irrf.baseSistema), brl(f.irrf.sistema), brl(f.irrf.valor), [brl(f.irrf.dif), difCls(f.irrf.dif)], badge(f.irrf.status)];
    } else if (aba === 'fgts') {
      cab = ['Filial', 'Matrícula', 'Nome', 'Base recalculada|n', 'Base Protheus|n', 'Alíq.|n', 'FGTS Protheus|n', 'FGTS recalculado|n', 'Diferença|n', 'Status'];
      linha = (f) => [f.filial, f.mat, f.nome, brl(f.fgts.base), brl(f.fgts.baseSistema), pct(f.fgts.aliq), brl(f.fgts.sistema), brl(f.fgts.valor), [brl(f.fgts.dif), difCls(f.fgts.dif)], badge(f.fgts.status)];
    } else if (aba === 'empresa') {
      const pc = (x) => x.pct.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
      cab = ['Filial', 'Matrícula', 'Nome', 'C. custo', 'Base recalculada|n', 'Empresa Protheus|n', 'Empresa recalc.|n', 'RAT Protheus|n', 'RAT recalc.|n', 'Terceiros Protheus|n', 'Terceiros recalc.|n', 'Diferença|n', '% usados', 'Status'];
      linha = (f) => { const e = f.empresa; return [f.filial, f.mat, f.nome, e.cc + (e.ci ? ' (CI)' : ''), brl(e.base), brl(e.patronal.sistema), brl(e.patronal.valor), brl(e.rat.sistema), brl(e.rat.valor), brl(e.terceiros.sistema), brl(e.terceiros.valor), [brl(e.total.dif), difCls(e.total.dif)], pc(e.patronal) + ' · ' + pc(e.rat) + ' · ' + pc(e.terceiros), badge(e.status)]; };
    } else if (aba === 'esocial') {
      cab = ['Filial', 'Matrícula', 'Nome', 'Base INSS folha|n', 'Base INSS eSocial|n', 'INSS folha|n', 'INSS eSocial|n', 'Base FGTS folha|n', 'Base FGTS eSocial|n', 'Status'];
      linha = (f) => { const e = f.esocial; if (!e) return [f.filial, f.mat, f.nome, '', '', '', '', '', '', ''];
        if (!e.itens.length || e.itens[0].texto) return [f.filial, f.mat, f.nome, { html: `<span style="color:var(--muted)">${esc(e.itens[0] ? e.itens[0].texto : '')}</span>` }, '', '', '', '', '', badge(e.status)];
        const g = (rot) => e.itens.find((i) => i.rotulo.startsWith(rot)) || {};
        const c = (it, k) => it.folha === undefined ? '' : (it.nivel === 'div' && k === 'esocial' ? [brl(it[k]), 'neg'] : brl(it[k]));
        const bi = g('Base INSS'), id = g('INSS desc'), bf = g('Base FGTS');
        return [f.filial, f.mat, f.nome, c(bi, 'folha'), c(bi, 'esocial'), c(id, 'folha'), c(id, 'esocial'), c(bf, 'folha'), c(bf, 'esocial'), badge(e.status)]; };
    } else if (aba === 'cadastro') {
      cab = ['Filial', 'Matrícula', 'Nome', 'Idade|n', 'Apontamentos', 'Status'];
      linha = (f) => { const c = f.cadastro || { itens: [], status: 'ok' };
        return [f.filial, f.mat, f.nome, c.idade ?? '', { html: c.itens.length ? '<ul class="alerta-lista" style="margin:0">' + c.itens.map((i) => `<li><span class="badge ${i.nivel}">${ROTULO[i.nivel]}</span> ${esc(i.texto)}</li>`).join('') + '</ul>' : '<span style="color:var(--muted)">nenhum</span>' }, badge(c.status)]; };
    } else if (aba === 'lancamentos') {
      const ORI = Calc.ORIGENS_PADRAO;
      cab = ['Filial', 'Matrícula', 'Nome', 'Lançamentos fora do cálculo', 'Total|n', 'Status'];
      linha = (f) => { const its = f.lancamentos.itens.filter((i) => i.risco !== 'nao'); const info = f.lancamentos.itens.length - its.length;
        return [f.filial, f.mat, f.nome, { html: its.map((i) => `<span class="badge ${i.risco}" title="${esc(ORI[i.origem] || 'origem ' + i.origem)}">${esc(i.origem)} · ${esc(i.pd)} ${esc(i.desc)} R$ ${brl(i.valor)}</span>`).join(' ') + (info ? ` <span class="badge nao">${info} de rotinas</span>` : '') || '<span style="color:var(--muted)">nenhum</span>' },
          brl(its.reduce((x, i) => x + i.valor, 0)), badge(f.lancamentos.status)]; };
    } else if (aba === 'comparacao') {
      cab = ['Filial', 'Matrícula', 'Nome', 'Líquido anterior|n', 'Líquido atual|n', 'Variação|n', 'Alterações', 'Status'];
      linha = (f) => { const c = f.comparacao; if (!c) return [f.filial, f.mat, f.nome, '', '', '', '', ''];
        const pesa = c.itens.filter((i) => !i.ferias), info = c.itens.length - pesa.length;
        const resumoTxt = pesa.slice(0, 3).map((i) => i.texto).join(' · ') + (pesa.length > 3 ? ` (+${pesa.length - 3})` : '');
        return [f.filial, f.mat, f.nome, c.liqAnt === null ? '-' : brl(c.liqAnt), brl(c.liquido), c.varLiq === null ? '' : [String(c.varLiq).replace('.', ',') + '%', difCls(c.varLiq)],
          { html: (c.notas.length ? `<small style="color:var(--muted)">${esc(c.notas[0])}</small><br>` : '') + esc(resumoTxt || (info ? '' : 'sem alterações')) + (info ? ` <span class="badge nao">${info} informativa(s)</span>` : '') }, badge(c.status)]; };
    } else if (aba === 'referencias') {
      cab = ['Filial', 'Matrícula', 'Nome', 'Salário ref.|n', 'Salário-hora|n', 'Verbas conferidas', 'Diferença|n', 'Status'];
      linha = (f) => { const r = f.referencias; if (!r) return [f.filial, f.mat, f.nome, '', '', '', '', { html: '<span class="badge atencao">Sem SRA</span>' }];
        const soma = r.itens.reduce((x, i) => x + (i.dif || 0), 0);
        return [f.filial, f.mat, f.nome, brl(r.salRef), r.horaBase.toLocaleString('pt-BR', { minimumFractionDigits: 4 }),
          { html: r.itens.map((i) => `<span class="badge ${i.status}" title="${esc(i.formula)}">${esc(i.rotulo)} ${esc(i.pd)}${i.ref ? ' · ' + brl(i.ref) : ''}</span>`).join(' ') || '<span style="color:var(--muted)">nenhuma</span>' },
          [brl(soma), difCls(soma)], badge(r.status)]; };
    } else if (aba === 'valor13') {
      cab = ['Filial', 'Matrícula', 'Nome', 'Salário ref.|n', 'Avos recalc.|n', 'Avos Protheus|n', '13º recalculado|n', '13º Protheus|n', 'Diferença|n', 'Médias recalc.|n', 'Médias Protheus|n', 'Status'];
      linha = (f) => { const v = f.valor13; if (!v) return [f.filial, f.mat, f.nome, '', '', '', '', '', '', '', '', { html: '<span class="badge atencao">Sem SRA</span>' }];
        return [f.filial, f.mat, f.nome, brl(v.salRef), v.avos + '/12', v.avosSistema === null ? '-' : v.avosSistema + '/12', brl(v.esperado), brl(v.sistema), [brl(v.dif), difCls(v.dif)], brl(v.media.calculada), brl(v.media.sistema), badge(v.status)]; };
    } else {
      cab = ['Filial', 'Matrícula', 'Nome', 'Alertas'];
      linha = (f) => [f.filial, f.mat, f.nome, { html: f.alertas.length ? '<ul class="alerta-lista">' + f.alertas.map((a) => `<li>${esc(a)}</li>`).join('') + '</ul>' : '<span class="badge ok">Sem alertas</span>' }];
    }
    const th = cab.map((c) => { const [t, cl] = c.split('|'); return `<th class="${cl || ''}">${esc(t)}</th>`; }).join('');
    const tds = (f) => linha(f).map((v, i) => {
      const n = (cab[i] || '').endsWith('|n') ? 'n' : '';
      if (v && v.html) return `<td>${v.html}</td>`;
      if (Array.isArray(v)) return `<td class="n ${v[1]}">${esc(v[0])}</td>`;
      return `<td class="${n}">${esc(v)}</td>`;
    }).join('');
    const idx = new Map(estado.resultado.funcionarios.map((f, i) => [f, i]));
    $('grade').innerHTML = `<thead><tr>${th}</tr></thead><tbody>${lista.map((f) => `<tr data-i="${idx.get(f)}">${tds(f)}</tr>`).join('')}</tbody>`;
    $('gradeVazia').hidden = lista.length > 0;
  }

  function badge(st) { return { html: `<span class="badge ${st}">${ROTULO[st]}</span>` }; }

  // ---------- Detalhe (memória de cálculo) ----------
  function abrirDetalhe(f) {
    const L = (rot, v, cls) => `<div class="linha ${cls || ''}"><span>${esc(rot)}</span><b>${esc(v)}</b></div>`;
    const tituloBox = (nome, o) => `<h4>${nome} <span class="badge ${o.status}">${ROTULO[o.status]}</span></h4>`;
    const inss = f.inss, ir = f.irrf, fg = f.fgts;
    let html = `<div class="det-cab"><div><h2>${esc(f.nome || '(sem cadastro na SRA)')}</h2><small>Filial ${esc(f.filial)} · Matrícula ${esc(f.mat)}${f.cpf ? ' · CPF ' + esc(f.cpf) : ''} · ${f.dependentes} dependente(s) IR${f.aprendiz ? ' · Aprendiz' : ''}</small></div></div>`;
    if (f.alertas.length) html += '<ul class="alerta-lista">' + f.alertas.map((a) => `<li>${esc(a)}</li>`).join('') + '</ul>';
    html += '<div class="det-grid">';
    html += `<div class="det-box">${tituloBox('INSS', inss)}${L('Base recalculada', brl(inss.base) + (inss.limitadoAoTeto ? ' (teto)' : ''))}${L('Base Protheus', brl(inss.baseSistema))}`
      + inss.detalhe.map((d) => L(`${brl(d.parte)} × ${pct(d.aliq)}`, brl(d.valor))).join('')
      + L('Recalculado', brl(inss.valor), 'total') + L('Protheus', brl(inss.sistema)) + (inss.inssFerias ? L('   dos quais INSS férias', brl(inss.inssFerias), 'sub') : '') + L('Diferença', brl(inss.dif)) + '</div>';
    const e = f.empresa;
    const pcs = (x) => x.pct.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '% (' + x.origem + ')';
    html += `<div class="det-box">${tituloBox('INSS empresa', e)}${L('Base (sem teto) recalculada', brl(e.base))}${L('Base Protheus', brl(e.baseSistema))}${L('Centro de custo', e.cc || '-')}`
      + ['patronal', 'rat', 'terceiros'].map((c) => L((c === 'patronal' ? 'Empresa ' : c === 'rat' ? 'RAT/FAP ' : 'Terceiros ') + pcs(e[c]), brl(e[c].valor) + ' · Protheus ' + brl(e[c].sistema))).join('')
      + (e.salFamilia ? L('Salário-família (dedução)', brl(e.salFamilia), 'sub') : '') + (e.salMaternidade ? L('Salário-maternidade (dedução)', brl(e.salMaternidade), 'sub') : '')
      + L('Recalculado', brl(e.total.valor), 'total') + L('Protheus', brl(e.total.sistema)) + L('Diferença', brl(e.total.dif)) + '</div>';
    html += `<div class="det-box">${tituloBox('IRRF', ir)}${L('Rendimento tributável', brl(ir.rendTrib))}${L('(-) INSS (Protheus)', brl(ir.inssDeduzido))}${L('(-) Dependentes', brl(ir.dedDep))}${ir.pensao ? L('(-) Pensão alimentícia', brl(ir.pensao)) : ''}${L('Dedução usada', brl(ir.deducao) + (ir.usaSimplificado ? ' (simplificado)' : ' (legal)'))}${L('Base recalculada', brl(ir.base))}${L('Base Protheus', brl(ir.baseSistema))}${L(`Tabela: ${pct(ir.aliq)} − ${brl(ir.parcela)}`, brl(ir.imposto))}${ir.reducao ? L('(-) Redução Lei 15.270', brl(ir.reducao)) : ''}`
      + L('Recalculado', brl(ir.valor), 'total') + L('Protheus', brl(ir.sistema)) + L('Diferença', brl(ir.dif)) + '</div>';
    html += `<div class="det-box">${tituloBox('FGTS', fg)}${fg.primeiraParcela !== undefined ? L('(-) 1ª parcela ' + fg.origemPrimeira, brl(fg.primeiraParcela)) + (fg.pagos ? fg.pagos.map((p) => L(`   ${perFmt(p.periodo)} ${p.roteiro} · ${p.pd} ${p.desc}`, brl(p.valor), 'sub')).join('') + L('Desconto lançado na 2ª parcela', brl(fg.descontoPrimeira), 'sub') : '') : ''}${L('Base recalculada', brl(fg.base))}${L('Base Protheus', brl(fg.baseSistema))}${L('Alíquota', pct(fg.aliq))}`
      + L('Recalculado', brl(fg.valor), 'total') + L('Protheus', brl(fg.sistema)) + L('Diferença', brl(fg.dif)) + '</div>';
    html += '</div>';
    if (f.valor13) html += detalheValor13(f.valor13, L, tituloBox);
    if (f.esocial && f.esocial.itens.length) {
      const e = f.esocial;
      html += `<h3>Folha × eSocial <span class="badge ${e.status}">${ROTULO[e.status]}</span></h3>` + (e.itens[0].texto ? `<p class="ajuda">${esc(e.itens[0].texto)}</p>` : '<div class="tabela-wrap"><table><thead><tr><th>Valor</th><th class="n">Folha (Protheus)</th><th class="n">eSocial</th><th class="n">Diferença</th><th>Status</th></tr></thead><tbody>' + e.itens.map((i) => `<tr><td>${esc(i.rotulo)}</td><td class="n">${brl(i.folha)}</td><td class="n">${brl(i.esocial)}</td><td class="n">${brl(i.dif)}</td><td><span class="badge ${i.nivel}">${ROTULO[i.nivel]}</span></td></tr>`).join('') + '</tbody></table></div>');
    }
    if (f.cadastro && f.cadastro.itens.length) {
      html += `<h3>Cadastro e limites legais <span class="badge ${f.cadastro.status}">${ROTULO[f.cadastro.status]}</span></h3><ul class="alerta-lista">` + f.cadastro.itens.map((i) => `<li><span class="badge ${i.nivel}">${ROTULO[i.nivel]}</span> ${esc(i.texto)}</li>`).join('') + '</ul>';
    }
    if (f.lancamentos.itens.length) {
      const ORI = Calc.ORIGENS_PADRAO;
      html += `<h3>Lançamentos fora do cálculo <span class="badge ${f.lancamentos.status}">${ROTULO[f.lancamentos.status]}</span></h3><div class="tabela-wrap"><table><thead><tr><th>Verba</th><th>Origem</th><th>Roteiro</th><th class="n">Ref.</th><th class="n">Valor</th><th>Situação</th></tr></thead><tbody>`
        + f.lancamentos.itens.map((i) => `<tr${i.risco === 'nao' ? ' style="opacity:.65"' : ''}><td>${esc(i.pd)} ${esc(i.desc)}</td><td>${esc(i.origem)} · ${esc(ORI[i.origem] || '?')}</td><td>${esc(i.roteiro)}</td><td class="n">${i.ref ? brl(i.ref) : ''}</td><td class="n">${brl(i.valor)}</td><td><span class="badge ${i.risco}">${i.risco === 'div' ? 'Manual em imposto/base' : i.risco === 'atencao' ? (i.manual ? 'Manual' : 'Imposto gerado fora do cálculo') : 'Rotina'}</span></td></tr>`).join('')
        + '</tbody></table></div>';
    }
    if (f.comparacao) {
      const c = f.comparacao;
      html += `<h3>Comparação com ${perFmt(c.perAnt)} <span class="badge ${c.status}">${ROTULO[c.status]}</span></h3>`
        + (c.notas.length ? `<p class="ajuda">${c.notas.map(esc).join(' · ')}</p>` : '')
        + (c.itens.length ? '<ul class="alerta-lista">' + c.itens.map((i) => `<li${i.ferias ? ' style="opacity:.65"' : ''}>${esc(i.texto)}${i.ferias ? ' (informativa)' : ''}</li>`).join('') + '</ul>' : '<p class="ajuda">Nenhuma alteração acima dos limites.</p>');
    }
    if (f.referencias && f.referencias.itens.length) {
      const r = f.referencias;
      html += `<h3>Verbas por referência <span class="badge ${r.status}">${ROTULO[r.status]}</span></h3><p class="ajuda">Salário de referência R$ ${brl(r.salRef)} (${esc(r.origemSal)}) · horas mensais ${r.hrsMes} · salário-hora R$ ${r.horaBase.toLocaleString('pt-BR', { minimumFractionDigits: 4 })}${r.integra ? ' (inclui R$ ' + brl(r.integra) + ' de adicionais que integram)' : ''} · mês com ${r.cal.uteis} dias úteis e ${r.cal.dsr} de DSR</p>`
        + (r.alertas.length ? '<ul class="alerta-lista">' + r.alertas.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>' : '')
        + '<div class="tabela-wrap"><table><thead><tr><th>Verba</th><th>Conferência</th><th class="n">Ref.</th><th class="n">Protheus</th><th class="n">Esperado</th><th class="n">Diferença</th><th>Cálculo</th><th>Status</th></tr></thead><tbody>'
        + r.itens.map((i) => `<tr><td>${esc(i.pd)} ${esc(i.desc)}</td><td>${esc(i.rotulo)}</td><td class="n">${i.ref ? brl(i.ref) : ''}</td><td class="n">${brl(i.valor)}</td><td class="n">${i.esperado === null ? '-' : brl(i.esperado)}</td><td class="n">${i.dif === undefined ? '' : brl(i.dif)}</td><td class="inc">${esc(i.formula)}</td><td><span class="badge ${i.status}">${ROTULO[i.status]}</span></td></tr>`).join('')
        + '</tbody></table></div>';
    }
    html += '<h3>Verbas no movimento (' + esc(f.origem || 'SRC') + ')</h3><div class="tabela-wrap"><table><thead><tr><th>Verba</th><th>Descrição</th><th>Tipo</th><th>Incide</th><th class="n">Horas/Ref.</th><th class="n">Valor</th><th>Uso na auditoria</th></tr></thead><tbody>';
    const tipos = { 1: 'Provento', 2: 'Desconto', 3: 'Base (prov.)', 4: 'Base (desc.)' };
    for (const m of f.memoria) {
      const inc = m.inc ? ['inss', 'irrf', 'fgts'].filter((k) => m.inc[k]).map((k) => k.toUpperCase()).join(' · ') : '';
      html += `<tr><td>${esc(m.pd)}</td><td>${esc(m.desc)}</td><td>${esc(tipos[m.tipo] || m.tipo)}</td><td class="inc">${esc(inc)}</td><td class="n">${m.horas ? brl(m.horas) : ''}</td><td class="n">${brl(m.valor)}</td><td class="inc">${esc(m.papel)}</td></tr>`;
    }
    html += '</tbody></table></div>';
    html += '<p style="margin-top:14px"><button class="btn ghost" id="btnReportarFunc">Reportar problema neste funcionário</button></p>';
    $('detalhe').innerHTML = html;
    $('btnReportarFunc').onclick = () => { $('dlgDetalhe').close(); abrirReporte(f); };
    $('dlgDetalhe').showModal();
  }

  function detalheValor13(v, L, tituloBox) {
    const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const dt = (d) => d ? d.slice(6, 8) + '/' + d.slice(4, 6) + '/' + d.slice(0, 4) : '-';
    const catNome = { M: 'mensalista', H: 'horista', D: 'diarista' }[v.categoria] || v.categoria;
    let h = '<h3>Valor do 13º</h3>';
    if (v.alertas.length) h += '<ul class="alerta-lista">' + v.alertas.map((a) => `<li>${esc(a)}</li>`).join('') + '</ul>';
    h += '<div class="det-grid">';
    h += `<div class="det-box">${tituloBox('Salário × avos', v)}${L('Salário de referência', brl(v.salRef))}${L('   origem', v.origemSal + ' · ' + catNome + (v.categoria === 'H' ? ' (salário-hora × ' + v.hrsMes + ' h)' : ''), 'sub')}${L('Admissão', dt(v.admissao))}${v.demissao ? L('Desligamento', dt(v.demissao)) : ''}${L('Avos recalculados', v.avos + '/12')}${L('Avos do Protheus', v.avosSistema === null ? '-' : v.avosSistema + '/12')}`
      + L('13º recalculado', brl(v.esperado), 'total') + L('Protheus', brl(v.sistema)) + L('Diferença', brl(v.dif)) + '</div>';
    const md = v.media;
    h += `<div class="det-box"><h4>Médias</h4>${L('Período', 'jan a ' + MES[md.ate - 1] + ' · ÷ ' + md.divisor)}`
      + (md.verbas.length ? md.verbas.map((x) => L(`${x.pd} ${x.desc}${x.unid === 'horas' ? ' (' + brl(x.horas) + ' h)' : ''}`, brl(x.media), 'sub')).join('') : L('Nenhuma verba com "Média 13º"', '-', 'sub'))
      + L('Média mensal', brl(md.mensal)) + L('Média × avos', brl(md.calculada), 'total') + L('Protheus', brl(md.sistema)) + L('Diferença', brl(md.dif)) + '</div>';
    if (v.outros.length) h += '<div class="det-box"><h4>Outras verbas do 13º (não conferidas)</h4>' + v.outros.map((o) => L(o.pd + ' ' + o.desc, brl(o.valor))).join('') + '</div>';
    h += '</div><div class="tabela-wrap"><table><thead><tr><th>Mês</th><th class="n">Dias no contrato</th><th class="n">Faltas</th><th class="n">Afastamento</th><th class="n">Trabalhados</th><th>Avo</th><th>Observação</th></tr></thead><tbody>';
    for (const m of v.meses) h += `<tr><td>${MES[m.m - 1]}</td><td class="n">${m.dias}</td><td class="n">${m.falta || ''}</td><td class="n">${m.afast || ''}</td><td class="n">${m.dias ? m.trab : ''}</td><td>${m.avo ? '<span class="badge ok">1/12</span>' : '<span class="badge atencao">—</span>'}</td><td class="inc">${esc(m.obs)}</td></tr>`;
    return h + '</tbody></table></div>';
  }

  // ---------- Exportação ----------
  function exportar() {
    const p = montarPlanilha(linhasFiltradas());
    baixar(`auditoria_folha_${$('fPeriodo').value || 'periodo'}_${estado.aba}.csv`, CSV.gerarCSV(p.cab, p.linhas), 'text/csv;charset=utf-8');
  }

  function montarPlanilha(fs) {
    const n = (v) => (v ?? 0).toFixed(2).replace('.', ',');
    const cab = ['Filial', 'Matricula', 'Nome',
      'Base INSS recalc', 'Base INSS Protheus', 'INSS Protheus', 'INSS recalc', 'Dif INSS', 'Status INSS',
      'Rend trib IR', 'Dependentes', 'Base IR recalc', 'Base IR Protheus', 'IRRF Protheus', 'IRRF recalc', 'Dif IRRF', 'Status IRRF',
      'Base FGTS recalc', 'Base FGTS Protheus', 'FGTS Protheus', 'FGTS recalc', 'Dif FGTS', 'Status FGTS', 'Alertas'];
    const linhas = fs.map((f) => [f.filial, f.mat, f.nome,
      n(f.inss.base), n(f.inss.baseSistema), n(f.inss.sistema), n(f.inss.valor), n(f.inss.dif), ROTULO[f.inss.status],
      n(f.irrf.rendTrib), f.dependentes, n(f.irrf.base), n(f.irrf.baseSistema), n(f.irrf.sistema), n(f.irrf.valor), n(f.irrf.dif), ROTULO[f.irrf.status],
      n(f.fgts.base), n(f.fgts.baseSistema), n(f.fgts.sistema), n(f.fgts.valor), n(f.fgts.dif), ROTULO[f.fgts.status], f.alertas.join(' | ')]);
    cab.splice(cab.length - 1, 0, 'Centro custo', 'Base empresa recalc', 'Empresa Protheus', 'Empresa recalc', 'RAT Protheus', 'RAT recalc', 'Terceiros Protheus', 'Terceiros recalc', 'Dif empresa', 'Status empresa');
    fs.forEach((f, i) => { const e = f.empresa; linhas[i].splice(linhas[i].length - 1, 0, e.cc, n(e.base), n(e.patronal.sistema), n(e.patronal.valor), n(e.rat.sistema), n(e.rat.valor), n(e.terceiros.sistema), n(e.terceiros.valor), n(e.total.dif), ROTULO[e.status]); });
    if (estado.resultado.resumo.esocial) {
      cab.splice(cab.length - 1, 0, 'Base INSS eSocial', 'INSS desc eSocial', 'Base FGTS eSocial', 'Status eSocial');
      fs.forEach((f, i) => { const e = f.esocial || { itens: [] }; const g = (rot) => (e.itens.find((x) => x.rotulo && x.rotulo.startsWith(rot)) || {}).esocial; linhas[i].splice(linhas[i].length - 1, 0, g('Base INSS') === undefined ? '' : n(g('Base INSS')), g('INSS desc') === undefined ? '' : n(g('INSS desc')), g('Base FGTS') === undefined ? '' : n(g('Base FGTS')), e.status ? ROTULO[e.status] : ''); });
    }
    cab.splice(cab.length - 1, 0, 'Apontamentos de cadastro', 'Status cadastro');
    fs.forEach((f, i) => { const c = f.cadastro; linhas[i].splice(linhas[i].length - 1, 0, c ? c.itens.map((x) => x.texto).join(' | ') : '', c ? ROTULO[c.status] : ''); });
    cab.splice(cab.length - 1, 0, 'Lancamentos fora do calculo', 'Status lancamentos');
    fs.forEach((f, i) => { linhas[i].splice(linhas[i].length - 1, 0, f.lancamentos.itens.map((x) => `${x.origem} ${x.pd} ${x.desc} ${n(x.valor)}`).join(' | '), ROTULO[f.lancamentos.status]); });
    if (estado.resultado.resumo.comparacao) {
      cab.splice(cab.length - 1, 0, 'Liquido mes anterior', 'Liquido atual', 'Mudancas desde mes anterior', 'Status comparacao');
      fs.forEach((f, i) => { const c = f.comparacao; linhas[i].splice(linhas[i].length - 1, 0, c && c.liqAnt !== null ? n(c.liqAnt) : '', c ? n(c.liquido) : '', c ? c.itens.map((x) => x.texto + (x.ferias ? ' (informativa)' : '')).join(' | ') : '', c ? ROTULO[c.status] : ''); });
    }
    if (estado.resultado.modo !== '13') {
      cab.splice(cab.length - 1, 0, 'Verbas por referencia', 'Status referencias');
      fs.forEach((f, i) => { const r = f.referencias; linhas[i].splice(linhas[i].length - 1, 0, r ? r.itens.map((x) => `${x.pd} ${x.rotulo}: ${n(x.valor)} x ${x.esperado === null ? '-' : n(x.esperado)} (${ROTULO[x.status]})`).join(' | ') : '', r ? ROTULO[r.status] : ''); });
    }
    if (estado.resultado.modo === '13') {
      cab.splice(cab.length - 1, 0, 'Salario ref 13', 'Avos recalc', 'Avos Protheus', '13 recalc', '13 Protheus', 'Dif 13', 'Medias recalc', 'Medias Protheus', 'Status valor 13');
      fs.forEach((f, i) => { const v = f.valor13; linhas[i].splice(linhas[i].length - 1, 0, ...(v ? [n(v.salRef), v.avos, v.avosSistema ?? '', n(v.esperado), n(v.sistema), n(v.dif), n(v.media.calculada), n(v.media.sistema), ROTULO[v.status]] : ['', '', '', '', '', '', '', '', ''])); });
    }
    return { cab, linhas };
  }

  // ---------- Mapeamento de colunas ----------
  let mapeando = null; // chave em estado.arquivos
  function abrirColunas(chave) {
    mapeando = chave;
    const a = estado.arquivos[chave];
    const atual = chave.startsWith('?') ? '' : chave;
    $('colArquivo').textContent = a.arquivo + ' · ' + a.bruto.linhas.length.toLocaleString('pt-BR') + ' linhas · ' + a.bruto.cabecalho.length + ' colunas';
    $('colTabela').innerHTML = (atual ? '' : '<option value="">Escolha a tabela…</option>') + Object.entries(CSV.TABELAS).map(([t, d]) => `<option value="${t}" ${t === atual ? 'selected' : ''}>${t} · ${esc(d.nome)}</option>`).join('');
    renderCampos(atual, a.mapa);
    $('dlgColunas').showModal();
  }
  function renderCampos(tabela, mapa) {
    const a = estado.arquivos[mapeando];
    if (!tabela) { $('colCampos').innerHTML = ''; return; }
    if (!mapa) { const sv = cfg.mapas[CSV.assinatura(tabela, a.bruto.cabecalho)]; mapa = sv ? { ...CSV.mapearAuto(tabela, a.bruto.cabecalho), ...sv } : CSV.mapearAuto(tabela, a.bruto.cabecalho); }
    const ex = a.bruto.linhas[0] || [];
    const opcoes = (sel) => '<option value="-1">(não usar)</option>' + a.bruto.cabecalho.map((h, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(h || '(sem título)')}${ex[i] ? ' · ex.: ' + esc(String(ex[i]).trim().slice(0, 24)) : ''}</option>`).join('');
    $('colCampos').innerHTML = '<span class="h">Campo Protheus</span><span class="h">Coluna do arquivo</span>'
      + CSV.TABELAS[tabela].campos.map(([c, ob]) => `<span>${c}${ob ? ' <b style="color:var(--div)">*</b>' : ''}</span><select data-campo="${c}">${opcoes(c in mapa ? mapa[c] : -1)}</select>`).join('');
  }
  function salvarColunas() {
    const tabela = $('colTabela').value;
    if (!tabela) { alert('Escolha a tabela.'); return; }
    const a = estado.arquivos[mapeando];
    const mapa = {};
    document.querySelectorAll('#colCampos select').forEach((s) => { mapa[s.dataset.campo] = +s.value; }); // -1 = "não usar" (fica salvo)
    const falta = CSV.TABELAS[tabela].obrig.filter((c) => !(mapa[c] >= 0));
    if (falta.length && !confirm('Campos obrigatórios sem coluna: ' + falta.join(', ') + '. Salvar mesmo assim?')) return;
    cfg.mapas[CSV.assinatura(tabela, a.bruto.cabecalho)] = mapa;
    salvarCfg();
    if (mapeando !== tabela) { delete estado.arquivos[mapeando]; delete estado.dados[mapeando]; }
    aplicarArquivo(tabela, a.arquivo, a.bruto, mapa, 'manual');
    $('dlgColunas').close();
    atualizarArquivos();
  }

  // ---------- Parâmetros ----------
  const PAPEIS = [['inss', 'INSS calculado'], ['irrf', 'IRRF calculado'], ['fgts', 'FGTS calculado'], ['baseInss', 'Base INSS'], ['baseIrrf', 'Base IRRF'], ['baseFgts', 'Base FGTS'], ['pensao', 'Pensão alimentícia']];
  function abrirParametros() {
    let h = '<span class="h">Papel</span><span class="h">Identificador (RV_CODFOL)</span><span class="h">Códigos de verba (RV_COD)</span>';
    for (const [p, rot] of PAPEIS) {
      const ids = p === 'pensao' ? '' : (cfg.ids[p] || []).join(', ');
      h += `<span>${rot}</span><input data-ids="${p}" value="${esc(ids)}" ${p === 'pensao' ? 'disabled placeholder="busca por descrição PENSAO ALIM."' : ''}><input data-cod="${p}" value="${esc((cfg.codigos[p] || []).join(', '))}" placeholder="opcional">`;
    }
    $('paramVerbas').innerHTML = h;
    const rot13 = { inss: 'INSS 13º', irrf: 'IRRF 13º', fgts: 'FGTS 13º', baseInss: 'Base INSS 13º', baseIrrf: 'Base IRRF 13º', baseFgts: 'Base FGTS 13º', adiant: '1ª parcela (desconto na 2ª)', pago1a: '1ª parcela paga (provento, 131/férias)' };
    $('paramVerbas13').innerHTML = '<span class="h">Papel</span><span class="h">Códigos de verba (RV_COD)</span>'
      + Calc.PAPEIS_13.map((p) => `<span>${rot13[p]}</span><input data-cod13="${p}" value="${esc((cfg.codigos13[p] || []).join(', '))}" placeholder="busca pela descrição">`).join('');
    const tabAtual = cfg.tabelas[$('fTabela').value] || Object.values(cfg.tabelas)[0];
    $('paramSimpl13').checked = !tabAtual || tabAtual.irrfSimplificado13 !== false;
    const rotV13 = { salario13: '13º 2ª parcela (avos nas horas)', dif13: 'Diferença de 2ª parcela', mediaValor: 'Média 13º por valor', mediaHoras: 'Média 13º por horas', faltasDias: 'Faltas do mês (dias)', faltasMesAnt: 'Faltas do mês anterior (dias)', salarioMes: 'Salário do mês (dias)' };
    $('paramValor13').innerHTML = '<span class="h">Papel</span><span class="h">Identificadores (RV_CODFOL)</span>'
      + Object.keys(Calc.IDS_13_VALOR).map((p) => `<span>${rotV13[p]}</span><input data-v13="${p}" value="${esc((cfg.ids13valor[p] || []).join(', '))}">`).join('');
    $('paramMediaAte').value = String(cfg.media13.ate || 11);
    $('paramMediaDiv').value = cfg.media13.divisor || 'meses';
    $('paramAfastDesconta').value = (cfg.afast.desconta || []).join(', ');
    $('paramAfastDesconta15').value = (cfg.afast.desconta15 || []).join(', ');
    $('paramAfastIgnora').value = (cfg.afast.ignora || []).join(', ');
    $('paramFeriados').value = (cfg.referencias.feriados || []).join(', ');
    $('paramSalMin').value = cfg.referencias.salMinimo || '';
    $('paramAtsPct').value = cfg.referencias.atsPct || '';
    const rotR = { salario: 'Salário do mês (dias/horas)', salarioMes: 'Salário mensal integral (base)', faltas: 'Faltas (dias)', atrasos: 'Atrasos (horas)', dsrHe: 'DSR sobre horas extras', periculosidade: 'Periculosidade', insalubridade: 'Insalubridade', ats: 'Adicional por tempo de serviço' };
    $('paramIdsRef').innerHTML = '<span class="h">Conferência</span><span class="h">Identificadores (RV_CODFOL); HE e adicional noturno vêm do campo "Hora Extra" e da descrição</span>'
      + Object.keys(Calc.IDS_REF).map((p) => `<span>${rotR[p]}</span><input data-ref="${p}" value="${esc((cfg.idsRef[p] || []).join(', '))}">`).join('');
    $('paramSfCota').value = cfg.cadastro.sfCota || '';
    $('paramSfLimite').value = cfg.cadastro.sfLimite || '';
    $('paramMargem').value = cfg.cadastro.margemConsig || '';
    $('paramOrigManuais').value = (cfg.origens.manuais || []).join(', ');
    $('paramOrigRotinas').value = (cfg.origens.rotinas || []).join(', ');
    $('paramOrigSensiveis').value = (cfg.origens.sensiveis || []).join(', ');
    $('paramCmpPct').value = cfg.comparacao.pct ?? '';
    $('paramCmpMin').value = cfg.comparacao.minimo ?? '';
    $('paramCmpIgnorar').value = (cfg.comparacao.ignorar || []).join(', ');
    $('paramEncargos').value = (cfg.encargos.regras || []).map((r) => [r.filial, r.cc, r.patronal, r.rat, r.terceiros].map((x) => String(x ?? '').replace('.', ',')).join(';')).join('\n');
    const rotE = { patronal: 'INSS empresa', terceiros: 'Terceiros (total)', rat: 'RAT/FAP', entidades: 'Terceiros por entidade (informativo)', salFamilia: 'Salário-família (dedução)', salMaternidade: 'Salário-maternidade (dedução)' };
    $('paramIdsEmpresa').innerHTML = '<span class="h">Papel</span><span class="h">Identificadores (RV_CODFOL)</span>'
      + Object.keys(Calc.IDS_EMPRESA).map((p) => `<span>${rotE[p]}</span><input data-emp="${p}" value="${esc((cfg.idsEmpresa[p] || []).join(', '))}">`).join('');
    $('paramTabelas').value = JSON.stringify(cfg.tabelas, null, 2);
    $('paramErro').textContent = '';
    $('dlgParametros').showModal();
  }
  function salvarParametros() {
    const lista = (v) => v.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
    let tabelas;
    try {
      tabelas = JSON.parse($('paramTabelas').value);
      for (const [k, t] of Object.entries(tabelas)) {
        if (!Array.isArray(t.inss) || !Array.isArray(t.irrf) || typeof t.fgts !== 'number') throw new Error(`Tabela ${k}: precisa de inss, irrf e fgts.`);
      }
    } catch (e) { $('paramErro').textContent = 'JSON inválido: ' + e.message; return; }
    for (const [p] of PAPEIS) {
      const i = document.querySelector(`[data-ids="${p}"]`);
      if (p !== 'pensao') cfg.ids[p] = lista(i.value).map((x) => x.padStart(4, '0'));
      cfg.codigos[p] = lista(document.querySelector(`[data-cod="${p}"]`).value);
    }
    for (const p of Calc.PAPEIS_13) cfg.codigos13[p] = lista(document.querySelector(`[data-cod13="${p}"]`).value);
    for (const t of Object.values(tabelas)) t.irrfSimplificado13 = $('paramSimpl13').checked;
    for (const p of Object.keys(Calc.IDS_13_VALOR)) cfg.ids13valor[p] = lista(document.querySelector(`[data-v13="${p}"]`).value).map((x) => x.padStart(4, '0'));
    cfg.media13 = { ate: +$('paramMediaAte').value, divisor: $('paramMediaDiv').value };
    const regras = [];
    for (const lin of $('paramEncargos').value.split(/\n/).map((x) => x.trim()).filter(Boolean)) {
      const p = lin.split(';').map((x) => x.trim());
      if (p.length < 5) { $('paramErro').textContent = 'Regra de INSS empresa inválida: "' + lin + '" (use filial;cc;%empresa;%rat;%terceiros).'; return; }
      regras.push({ filial: p[0] || '*', cc: p[1] || '*', patronal: Calc.num(p[2]), rat: Calc.num(p[3]), terceiros: Calc.num(p[4]) });
    }
    cfg.encargos = { regras };
    cfg.cadastro = { sfCota: Calc.num($('paramSfCota').value) || '', sfLimite: Calc.num($('paramSfLimite').value) || '', margemConsig: Calc.num($('paramMargem').value) || '' };
    cfg.origens = { manuais: lista($('paramOrigManuais').value).map((x) => x.toUpperCase()), rotinas: lista($('paramOrigRotinas').value).map((x) => x.toUpperCase()), sensiveis: lista($('paramOrigSensiveis').value) };
    cfg.comparacao = { pct: Calc.num($('paramCmpPct').value) || 10, minimo: $('paramCmpMin').value.trim() === '' ? 50 : Calc.num($('paramCmpMin').value), ignorar: lista($('paramCmpIgnorar').value) };
    cfg.referencias = { feriados: $('paramFeriados').value.split(/[,;\s]+/).map((x) => x.trim()).filter((x) => /^\d{1,2}\/\d{1,2}$/.test(x)), salMinimo: $('paramSalMin').value.trim(), atsPct: $('paramAtsPct').value.trim() };
    for (const p of Object.keys(Calc.IDS_REF)) cfg.idsRef[p] = lista(document.querySelector(`[data-ref="${p}"]`).value).map((x) => x.padStart(4, '0'));
    for (const p of Object.keys(Calc.IDS_EMPRESA)) cfg.idsEmpresa[p] = lista(document.querySelector(`[data-emp="${p}"]`).value).map((x) => x.padStart(4, '0'));
    cfg.afast = { desconta: lista($('paramAfastDesconta').value), desconta15: lista($('paramAfastDesconta15').value), ignora: lista($('paramAfastIgnora').value) };
    cfg.tabelas = tabelas;
    salvarCfg();
    $('dlgParametros').close();
    if (!$('secFiltros').hidden) montarTabelas();
    if (estado.resultado) auditar();
  }

  // ---------- Eventos ----------
  const dz = $('dropzone');
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('sobre'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('sobre'));
  dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('sobre'); receberArquivos(e.dataTransfer.files); });
  $('inputArquivos').addEventListener('change', (e) => { receberArquivos(e.target.files); e.target.value = ''; });

  $('btnExemplo').addEventListener('click', () => {
    const d = gerarExemplo(Calc, '202611');
    estado.dados = d; estado.arquivos = {}; estado.pacote = null;
    for (const t of ['SRA', 'SRB', 'SRC', 'SRD', 'SRR', 'SR8', 'SR3', 'SRV']) estado.arquivos[t] = { arquivo: 'exemplo fictício', linhas: d[t].length, faltando: [] };
    estado.arquivos.ESOCIAL = { arquivos: 0, linhas: d.ESOCIAL.length, faltando: [] };
    atualizarArquivos();
  });
  $('btnLimpar').addEventListener('click', () => {
    estado.dados = {}; estado.arquivos = {}; estado.resultado = null; estado.pacote = null;
    $('secResultado').hidden = true; atualizarArquivos();
  });
  $('fPeriodo').addEventListener('change', () => montarRoteiros(true));
  $('fModo').addEventListener('change', marcarRoteirosDoModo);
  $('btnAuditar').addEventListener('click', () => { try { auditar(); } catch (e) { registrarErro('auditar', e); console.error(e); alert('Ocorreu um erro na auditoria: ' + e.message + '\n\nUse "Reportar problema" para enviar os detalhes.'); } });
  $('abas').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    estado.aba = b.dataset.aba;
    document.querySelectorAll('#abas button').forEach((x) => x.classList.toggle('ativa', x === b));
    renderGrade();
  });
  $('busca').addEventListener('input', renderGrade);
  $('cardGuias').addEventListener('input', (e) => { if (e.target.dataset.guia) atualizarDifGuias(); });
  $('soDiv').addEventListener('change', renderGrade);
  $('grade').addEventListener('click', (e) => {
    const tr = e.target.closest('tbody tr'); if (!tr) return;
    abrirDetalhe(estado.resultado.funcionarios[+tr.dataset.i]);
  });
  $('btnExportar').addEventListener('click', exportar);
  $('btnExcel').addEventListener('click', gerarExcel);
  $('btnRelatorio').addEventListener('click', gerarRelatorio);
  $('tabelas').addEventListener('click', (e) => { const b = e.target.closest('[data-colunas]'); if (b) abrirColunas(b.dataset.colunas); });
  $('colTabela').addEventListener('change', () => renderCampos($('colTabela').value, null));
  $('btnSalvarColunas').addEventListener('click', salvarColunas);
  $('btnFecharColunas').addEventListener('click', () => $('dlgColunas').close());
  $('btnParametros').addEventListener('click', abrirParametros);
  $('btnReportar').addEventListener('click', () => abrirReporte(null));
  for (const id of ['repMats', 'repMovimento', 'repMatReal', 'repSRV']) $(id).addEventListener('change', atualizarInfoReporte);
  $('repDetalhes').addEventListener('toggle', atualizarInfoReporte);
  $('btnRepFechar').addEventListener('click', () => $('dlgReportar').close());
  $('btnRepBaixar').addEventListener('click', baixarReporte);
  $('btnRepEmail').addEventListener('click', () => {
    const nome = baixarReporte(); if (!nome) return;
    const o = opcoesReporte();
    const corpo = `Tipo: ${o.tipo}\nPeríodo: ${$('fPeriodo').value} (${$('fModo').value})\n\n${o.texto}\n\n>>> Anexe o arquivo ${nome} (baixado agora na pasta Downloads).\nEle não tem nomes, CPF, PIS, endereço nem dados bancários.`;
    location.href = `mailto:${EMAIL_SUPORTE}?subject=${encodeURIComponent('Auditoria de Folha - ' + o.tipo)}&body=${encodeURIComponent(corpo)}`;
  });
  $('btnSalvarParam').addEventListener('click', salvarParametros);
  $('btnFecharParam').addEventListener('click', () => $('dlgParametros').close());
  $('btnRestaurar').addEventListener('click', () => { if (confirm('Restaurar verbas e tabelas padrão?')) { cfg = cfgPadrao(); salvarCfg(); $('dlgParametros').close(); abrirParametros(); } });

  atualizarArquivos();
  renderHistorico();
})();
