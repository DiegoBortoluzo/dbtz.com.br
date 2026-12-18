/* Gera o calendário para assinatura (obrigacoes-trabalhistas.ics).
 * Uso: node CalendarioObrigacoes/gerar-ics.js [anoInicial] [anoFinal]
 * Rode de novo todo ano (ou quando mudar uma regra) e publique o arquivo.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const K = require('../assets/calendario.js');

const ano = new Date().getFullYear();
const ini = +process.argv[2] || ano;
const fim = +process.argv[3] || ini + 1;
const eventos = [];
for (let a = ini; a <= fim; a++) eventos.push(...K.eventos(a));
const saida = path.join(__dirname, 'obrigacoes-trabalhistas.ics');
fs.writeFileSync(saida, K.gerarICS(eventos));
console.log(`${eventos.length} prazos de ${ini} a ${fim} gravados em ${saida}`);
