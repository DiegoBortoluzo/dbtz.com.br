/* Gera uma folha fictícia (nomes e valores inventados) para demonstrar a auditoria.
 * Alguns erros são plantados de propósito para aparecerem como divergência. */
(function (root) {
  'use strict';

  function gerarExemplo(Calc, periodo) {
    periodo = periodo || '202611';
    const tab = Calc.TABELAS_PADRAO[periodo.slice(0, 4)] || Calc.TABELAS_PADRAO['2026'];
    const fil = '01';
    const fmt = (v) => v.toFixed(2).replace('.', ',');

    const SRV = [
      ['0001', 'SALARIO MENSAL', '1', 'S', 'S', 'S', '0031'],
      ['0010', 'HORA EXTRA 50%', '1', 'S', 'S', 'S', ''],
      ['0011', 'DSR S/ HORAS EXTRAS', '1', 'S', 'S', 'S', '0035'],
      ['0040', 'PERICULOSIDADE', '1', 'S', 'S', 'S', '0036'],
      ['0102', 'FALTAS (DIAS)', '2', 'S', 'S', 'S', '0054'],
      ['0020', 'ADICIONAL NOTURNO', '1', 'S', 'S', 'S', ''],
      ['0030', 'AUXILIO CRECHE', '1', 'N', 'N', 'N', ''],
      ['0101', 'ATRASOS (HORAS)', '2', 'S', 'S', 'S', '0055'],
      ['0110', 'VALE TRANSPORTE', '2', 'N', 'N', 'N', ''],
      ['0120', 'PLANO DE SAUDE', '2', 'N', 'N', 'N', ''],
      ['0130', 'PENSAO ALIMENTICIA', '2', 'N', 'S', 'N', ''],
      ['0401', 'INSS', '2', 'N', 'N', 'N', '0064'],
      ['0402', 'IMPOSTO DE RENDA', '2', 'N', 'N', 'N', '0066'],
      ['0701', 'BASE INSS ATE LIMITE', '3', 'N', 'N', 'N', '0013'],
      ['0702', 'BASE IRRF', '3', 'N', 'N', 'N', '0015'],
      ['0705', 'BASE INSS ACIMA LIMITE', '3', 'N', 'N', 'N', '0014'],
      ['0815', 'INSS EMPRESA', '3', 'N', 'N', 'N', '0148'],
      ['0816', 'TERCEIROS', '3', 'N', 'N', 'N', '0149'],
      ['0817', 'ACIDENTE DE TRABALHO', '3', 'N', 'N', 'N', '0150'],
      ['0703', 'BASE FGTS', '3', 'N', 'N', 'N', '0017'],
      ['0704', 'FGTS DEPOSITO', '3', 'N', 'N', 'N', '0018'],
      ['0201', '13 SALARIO INTEGRAL', '1', 'S', 'S', 'S', '0024'],
      ['0205', '1A PARCELA 13 SALARIO', '1', 'N', 'N', 'S', ''],
      ['0206', '1A PARC 13 SALARIO FERIAS', '1', 'N', 'N', 'S', ''],
      ['0202', 'MEDIA 13 SALARIO VALOR', '1', 'S', 'S', 'S', '0123'],
      ['0210', '1A PARCELA 13 SALARIO', '2', 'N', 'N', 'N', ''],
      ['0230', 'PENSAO ALIMENTICIA 13 SALARIO', '2', 'N', 'S', 'N', ''],
      ['0411', 'INSS 13 SALARIO', '2', 'N', 'N', 'N', ''],
      ['0412', 'IR 13 SALARIO', '2', 'N', 'N', 'N', ''],
      ['0711', 'BASE INSS 13 SALARIO', '3', 'N', 'N', 'N', ''],
      ['0712', 'BASE IR 13 SALARIO', '3', 'N', 'N', 'N', ''],
      ['0713', 'BASE FGTS 13 SALARIO', '3', 'N', 'N', 'N', ''],
      ['0714', 'FGTS 13 SALARIO', '3', 'N', 'N', 'N', '']
    ].map(([cod, desc, tipo, inss, ir, fgts, codfol]) => ({ RV_FILIAL: '', RV_COD: cod, RV_DESC: desc, RV_TIPOCOD: tipo, RV_INSS: inss, RV_IR: ir, RV_FGTS: fgts, RV_CODFOL: codfol,
      RV_MED13: ['0010', '0011'].includes(cod) ? 'S' : 'N', RV_TIPO: ['0102', '0001'].includes(cod) ? 'D' : ['0010', '0020', '0101'].includes(cod) ? 'H' : 'V',
      RV_PERC: cod === '0010' ? '150' : cod === '0020' ? '20' : cod === '0040' ? '30' : '100', RV_HE: cod === '0010' ? 'S' : 'N', RV_DSRHE: ['0010', '0020'].includes(cod) ? 'S' : 'N', RV_INCORP: cod === '0040' ? 'S' : 'N', RV_REF13: /^02/.test(cod) ? 'S' : 'N' }));

    const nomes = ['ANA PAULA SOUZA', 'BRUNO LIMA', 'CARLA MENDES', 'DANIEL ROCHA', 'EDUARDA ALVES', 'FABIO NUNES', 'GABRIELA COSTA', 'HEITOR RAMOS',
      'ISABELA PINTO', 'JOAO VICTOR DIAS', 'KARINA MOURA', 'LUCAS TEIXEIRA', 'MARIANA FREITAS', 'NICOLAS BARROS', 'OLIVIA CARDOSO', 'PEDRO HENRIQUE MELO',
      'RAFAELA GOMES', 'SAMUEL VIEIRA', 'TATIANE REIS', 'VINICIUS ARAUJO', 'WAGNER CAMPOS', 'YASMIN LOPES'];
    const salarios = [1621, 1850, 2200, 2650, 3100, 3480, 3950, 4300, 4720, 5000, 5300, 5900, 6400, 7100, 7800, 8600, 9900, 12500, 15800, 2400, 1750, 980];
    // CPF/PIS fictícios com dígito válido (erro plantado: i = 13 com CPF inválido)
    const cpfDe = (n) => { const b = String(100000000 + n * 7919).slice(0, 9).split('').map(Number); for (const t of [10, 11]) { const sm = b.reduce((a, d, k) => a + d * (t - k), 0); const rr = (sm * 10) % 11; b.push(rr === 10 ? 0 : rr); } return b.join(''); };
    const pisDe = (n) => { const b = String(1200000000 + n * 104729).slice(0, 10).split('').map(Number); const p = [3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const rr = 11 - (b.reduce((a, d, k) => a + d * p[k], 0) % 11); b.push(rr >= 10 ? 0 : rr); return b.join(''); };
    const ESOCIAL = [];
    const deps = [0, 1, 0, 2, 0, 1, 0, 0, 3, 0, 1, 0, 2, 0, 0, 1, 0, 2, 1, 0, 0, 0];

    const SRA = [], SRB = [], SRC = [], SRD = [], SRR = [], SR8 = [], SR3 = [];
    const ano = periodo.slice(0, 4), mesFinal = +periodo.slice(4, 6);
    const ccDe = {}; // matrícula -> centro de custo (os 6 últimos funcionários ficam no CC 2001, área operacional)
    const hist = (mat, pd, valor, per, rot, horas, origem) => SRD.push({ RD_FILIAL: fil, RD_MAT: mat, RD_PD: pd, RD_TIPO2: origem || 'C', RD_TIPO1: horas ? 'H' : 'V', RD_HORAS: fmt(horas || 0), RD_VALOR: fmt(valor), RD_DATARQ: per, RD_DATPGT: per + '05', RD_ROTEIR: rot, RD_CC: ccDe[mat] || '1001' });
    let seed = 7;
    const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;

    nomes.forEach((nome, i) => {
      const mat = String(1001 + i).padStart(6, '0');
      const cc = i >= 10 && i <= 15 ? '2001' : '1001';
      ccDe[mat] = cc;
      const sal = salarios[i];
      const aprendiz = i === 21;
      // erro plantado: RA_DEPIR diferente da SRB
      const depSRA = i === 12 ? 1 : deps[i];
      // i = 4: admitido em 15/03 do ano; i = 1: horista (salário-hora × horas mensais); i = 6: aumento em setembro
      const admissao = i === 4 ? ano + '0315' : '20230301';
      const mesAdm = i === 4 ? 3 : 1;
      const horista = i === 1;
      SRA.push({ RA_FILIAL: fil, RA_MAT: mat, RA_NOME: nome, RA_CIC: i === 13 ? '12345678900' : cpfDe(i), RA_PIS: pisDe(i), RA_NASC: aprendiz ? '20070615' : String(1975 + (i * 7) % 25) + '0' + (1 + i % 9) + '15', RA_ADMISSA: admissao, RA_DEMISSA: '', RA_SITFOLH: '', RA_DEPIR: String(depSRA),
        RA_SALARIO: horista ? (sal / 220).toFixed(4).replace('.', ',') : fmt(sal), RA_CATFUNC: horista ? 'H' : 'M', RA_HRSMES: aprendiz ? '120' : '220', RA_CATEFD: aprendiz ? '103' : '101' });
      const salAntigo = i === 6 ? Calc.r2(sal / 1.1) : sal;
      SR3.push({ R3_FILIAL: fil, R3_MAT: mat, R3_DATA: admissao, R3_SEQ: '1', R3_TIPO: '001', R3_PD: '000', R3_VALOR: horista ? (sal / 220).toFixed(4).replace('.', ',') : fmt(salAntigo) });
      if (i === 6) SR3.push({ R3_FILIAL: fil, R3_MAT: mat, R3_DATA: ano + '0901', R3_SEQ: '1', R3_TIPO: '002', R3_PD: '000', R3_VALOR: fmt(sal) });
      // Afastamentos: i = 5 doença de 10/05 a 31/07 (15 primeiros dias pagos pela empresa); i = 7 tipo sem classificação
      if (i === 5) SR8.push({ R8_FILIAL: fil, R8_MAT: mat, R8_DATAINI: ano + '0510', R8_DATAFIM: ano + '0731', R8_TIPOAFA: 'O1', R8_DESC: 'AUXILIO DOENCA' });
      if (i === 7) SR8.push({ R8_FILIAL: fil, R8_MAT: mat, R8_DATAINI: ano + '0811', R8_DATAFIM: ano + '0813', R8_TIPOAFA: '099', R8_DESC: '' });
      for (let d = 0; d < deps[i]; d++) SRB.push({ RB_FILIAL: fil, RB_MAT: mat, RB_COD: String(d + 1).padStart(2, '0'), RB_NOME: 'DEPENDENTE ' + (d + 1) + ' DE ' + nome.split(' ')[0], RB_DTNASC: i === 3 && d === 1 ? '20020310' : '20150101', RB_TIPIR: '2', RB_TIPSF: '2', RB_GRAUPAR: 'F' }); // i = 3: dependente de IR com 23 anos

      const temHE = (rnd() < 0.45 || i === 8 || i === 9) && !aprendiz; // aprendiz não faz hora extra (art. 432 da CLT)
      // Horas extras: horas × (salário + periculosidade) ÷ 220 × 1,5. Erro plantado: i = 9 pago a 40%
      const peric = i === 12 ? Calc.r2(sal * 0.3) : 0;
      const hHE = temHE ? 4 + Math.floor(rnd() * 12) : 0;
      const he = Calc.r2(hHE * (sal + peric) / 220 * (i === 9 ? 1.4 : 1.5));
      let somaMed = 0, mesesMed = 0;
      let ultimo = null;
      for (let m = mesAdm; m <= mesFinal; m++) {
      const mm = String(m).padStart(2, '0');
      if (i === 5 && (m === 6 || m === 7)) continue; // afastado pelo INSS: sem folha
      const salMes = i === 6 && m < 9 ? salAntigo : sal;
      const lanc = [['0001', salMes, 30]];
      if (peric) lanc.push(['0040', peric, 0]);
      const noturno = i % 5 === 3 ? Calc.r2(20 * sal / 220 * 0.2) : 0;
      const cal = Calc.calendarioMes(ano + mm, []);
      const dsr = Calc.r2((he + noturno) / cal.uteis * cal.dsr * (i === 13 ? 0.8 : 1)); // i = 13: DSR a menor
      if (temHE) lanc.push(['0010', he, hHE]);
      if (temHE || noturno) lanc.push(['0011', dsr, 0]);
      if (m <= 11 && (temHE || noturno)) { somaMed += he + dsr; mesesMed++; }
      if (i === 3 && m === 4) lanc.push(['0102', Calc.r2(salMes / 30 * 20), 20]); // 20 faltas em abril: perde o avo
      if (noturno) lanc.push(['0020', noturno, 20]);
      if (i % 4 === 1) lanc.push(['0030', 350, 0]);
      if (i % 6 === 2) lanc.push(['0101', Calc.r2(8 * sal / 220), 8]);
      if (sal < 4000) lanc.push(['0110', Math.round(sal * 0.06 * 100) / 100, 0]);
      lanc.push(['0120', (180 + (i % 3) * 60) * (i === 17 && m === mesFinal ? 3 : 1), 0]); // i = 17: plano de saúde triplicou no último mês
      if (i === 15) lanc.push(['0130', Math.round(sal * 0.2 * 100) / 100, 0]);

      const v = (c) => lanc.filter((l) => l[0] === c).reduce((a, l) => a + l[1], 0);
      const prov = ['0001', '0010', '0011', '0020', '0040'].reduce((a, c) => a + v(c), 0);
      const baseInss = prov - v('0101') - v('0102');
      let inss = Calc.calcINSS(baseInss, tab).valor;
      if (i === 6) inss = Calc.calcINSS(baseInss, Calc.TABELAS_PADRAO['2025']).valor; // erro: tabela antiga
      const rend = prov - v('0101') - v('0102');
      let ir = Calc.calcIRRF({ rendTrib: rend, inss, pensao: v('0130'), dependentes: deps[i] }, tab).valor;
      if (i === 17) ir = Calc.calcIRRF({ rendTrib: rend, inss, pensao: 0, dependentes: 0 }, tab).valor; // erro: ignorou dependentes
      let fgts = Calc.calcFGTS(rend, aprendiz, tab).valor;
      if (i === 8) fgts = Calc.r2((rend - v('0011')) * 0.08); // erro: DSR fora da base
      // Parte empresa: 20% + RAT ajustado 1% (centro de custo 2001: 2%) + terceiros 5,8%. Erro plantado: i = 11 com RAT de 1% no CC 2001
      const ratPct = cc === '2001' && i !== 11 ? 0.02 : 0.01;
      lanc.push(['0815', Calc.r2(baseInss * 0.2), 0], ['0816', Calc.r2(baseInss * 0.058), 0], ['0817', Calc.r2(baseInss * ratPct), 0], ['0705', Math.max(0, Calc.r2(baseInss - tab.inss[tab.inss.length - 1][0])), 0]);
      lanc.push(['0401', inss, 0], ['0402', ir, 0], ['0701', Math.min(baseInss, tab.inss[tab.inss.length - 1][0]), 0], ['0702', Math.max(0, rend - inss), 0], ['0703', rend, 0], ['0704', fgts, 0]);

      for (const [pd, valor, horas] of lanc) {
        if (!valor) continue;
        // Origem: plano de saúde gerado por rotina (G); erros plantados no último mês: i = 18 com IR digitado (I) e i = 10 com desconto digitado
        const origem = m === mesFinal && ((i === 18 && pd === '0402') || (i === 10 && pd === '0120')) ? 'I' : pd === '0120' ? 'G' : 'C';
        hist(mat, pd, valor, ano + mm, 'FOL', horas, origem); // meses fechados: histórico (SRD)
      }
      ultimo = { v };
      // Totalizadores do eSocial do último mês (S-5001/S-5003). Erros plantados: i = 15 com base INSS a menor no eSocial; i = 4 sem evento
      if (m === mesFinal && i !== 4) {
        const cpf = i === 13 ? '12345678900' : cpfDe(i), perE = ano + '-' + mm;
        ESOCIAL.push({ evento: 'S-5001', perApur: perE, indApuracao: '1', cpf, matriculas: [mat], bases: { 11: Calc.r2(baseInss - (i === 15 ? 350 : 0)) }, base13: {}, descSeg: inss, cpSeg: inss });
        ESOCIAL.push({ evento: 'S-5003', perApur: perE, indApuracao: '1', cpf, matriculas: [mat], fgts: { 11: Calc.r2(rend) }, deposito: fgts });
      }
      }
      const v = ultimo.v;

      // 1ª parcela do 13º: no roteiro 131 (novembro) ou junto com as férias durante o ano
      const adiant = Calc.r2(sal / 2);
      const feriasMes = { 2: '06', 5: '07', 7: '03' }[i];
      if (feriasMes) hist(mat, '0206', adiant, periodo.slice(0, 4) + feriasMes, 'FER');
      if (!feriasMes || i === 7) hist(mat, '0205', adiant, periodo, '131'); // i = 7: erro, pago de novo no 131

      // 13º salário · 2ª parcela (roteiro 132, período seguinte)
      const per13 = String(+periodo + 1), dt13 = per13 + '18';
      // Avos pagos pelo "Protheus": i = 3 recebeu 12/12 mesmo com 20 faltas em abril (erro); i = 6 com o salário antigo (erro)
      const avosP = i === 4 ? 10 : i === 5 ? 10 : 12;
      const sal13 = Calc.r2((i === 6 ? salAntigo : sal) * avosP / 12);
      let media = mesesMed ? Calc.r2(somaMed / mesesMed * avosP / 12) : 0;
      if (i === 8) media = Calc.r2(media * 0.8); // erro: média sem o DSR // erro: média sem o DSR
      const total13 = sal13 + media;
      const pens13 = i === 15 ? Calc.r2(total13 * 0.2) : 0;
      let inss13 = Calc.calcINSS(total13, tab).valor;
      if (i === 10) inss13 = Calc.calcINSS(total13 + sal, tab).valor - Calc.calcINSS(sal, tab).valor; // erro: somou ao salário do mês
      let ir13 = Calc.calcIRRF({ rendTrib: total13, inss: inss13, pensao: pens13, dependentes: deps[i] }, tab).valor;
      if (i === 9) ir13 = Calc.calcIRRF({ rendTrib: total13, inss: inss13, pensao: pens13, dependentes: deps[i] }, { ...tab, irrfReducao: null }).valor; // erro: sem a redução
      let fgts13 = Calc.calcFGTS(total13 - adiant, aprendiz, tab).valor;
      if (i === 14) fgts13 = Calc.calcFGTS(total13, aprendiz, tab).valor; // erro: não abateu a 1ª parcela
      const l13 = [['0201', sal13, avosP], ['0202', Calc.r2(media)], ['0210', adiant], ['0230', pens13], ['0411', inss13], ['0412', ir13],
        ['0711', Math.min(total13, tab.inss[tab.inss.length - 1][0])], ['0712', Calc.r2(total13 - inss13)], ['0713', Calc.r2(total13 - adiant)], ['0714', fgts13]];
      for (const [pd, valor, horas] of l13) {
        if (!valor) continue;
        SRC.push({ RC_FILIAL: fil, RC_MAT: mat, RC_PD: pd, RC_TIPO1: 'V', RC_HORAS: fmt(horas || 0), RC_VALOR: fmt(valor), RC_DATA: dt13, RC_PERIODO: per13, RC_ROTEIR: '132', RC_CC: '1001' });
      }
    });

    // Matrícula sem SRA e um funcionário com férias no mês
    hist('009999', '0001', 2500, periodo, 'FOL');
    SRR.push({ RR_FILIAL: fil, RR_MAT: '001004', RR_PD: '0001', RR_VALOR: '3500,00', RR_DATA: periodo + '05', RR_PERIODO: periodo, RR_TIPO3: 'F' });

    return { SRA, SRB, SRC, SRD, SRR, SR8, SR3, SRF: [], SRV, ESOCIAL };
  }

  root.gerarExemplo = gerarExemplo;
})(typeof window !== 'undefined' ? window : globalThis);
