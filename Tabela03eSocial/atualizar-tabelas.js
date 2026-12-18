/* Atualiza a base da consulta a partir da página oficial de tabelas do eSocial.
 * 1) Baixe a página "tabelas.html" da versão vigente do leiaute S-1.3 no portal do eSocial
 *    (Documentação técnica > Leiautes do eSocial > versão vigente > Tabelas).
 * 2) Rode: node Tabela03eSocial/atualizar-tabelas.js caminho/para/tabelas.html "NT 06/2026 rev."
 * Gera Tabela03eSocial/dados.js e reescreve as tabelas estáticas do index.html (entre os marcadores).
 */
'use strict';
const fs = require('fs');
const path = require('path');

const [arq, versao] = process.argv.slice(2);
if (!arq) { console.error('Informe o caminho do tabelas.html'); process.exit(1); }
const h = fs.readFileSync(arq, 'utf8');
const limpa = (s) => s.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
function linhas(id, prox) {
  const ini = h.indexOf(`id="${id}"`), fim = h.indexOf(`id="${prox}"`);
  if (ini < 0 || fim < 0) throw new Error('Tabela ' + id + ' não encontrada');
  return [...h.slice(ini, fim).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)]
    .map((m) => [...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => limpa(x[1]))).filter((r) => r.length);
}
const data = (s) => (/^\d{2}\/\d{2}\/\d{4}$/.test(s) ? s.split('/').reverse().join('-') : null);

const t03 = linhas('03', '04').filter((r) => /^\d{4}$/.test(r[0]))
  .map((r) => ({ c: r[0], n: r[1], d: r[2], i: data(r[3]), f: data(r[4]), s: r[5] === 'Sim' }));
let grupo = '';
const t21 = [];
for (const r of linhas('21', '22')) {
  if (r.length === 1) { grupo = r[0].replace(/:$/, ''); continue; }
  if (!/^\d{1,6}$/.test(r[0])) continue;
  t21.push({ c: r[0], n: r[1], g: grupo, i: data(r[2]), f: data(r[3]) });
}
if (t03.length < 150 || t21.length < 50) throw new Error('Poucas linhas lidas: confira o arquivo');

const dir = __dirname;
const hoje = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(dir, 'dados.js'),
  `/* Tabelas do eSocial (leiaute S-1.3${versao ? ', ' + versao : ''}), extraídas de gov.br/esocial em ${hoje}.\n * Gerado por atualizar-tabelas.js: não edite à mão. */\n` +
  `(function (root) {\n  var d = ${JSON.stringify({ versao: versao || '', extraido: hoje, t03, t21 })};\n` +
  `  if (typeof module !== 'undefined' && module.exports) module.exports = d; else root.ESOCIAL_DADOS = d;\n})(typeof window !== 'undefined' ? window : globalThis);\n`);

// Tabelas estáticas no HTML (para quem lê sem JavaScript e para os buscadores)
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const br = (s) => (s ? s.split('-').reverse().join('/') : '—');
const htmlT03 = t03.map((r) => `<tr id="n${r.c}${r.f ? '-' + r.f.replace(/-/g, '') : ''}"${r.f ? ' class="encerrada"' : ''}><td>${r.c}</td><td><strong>${esc(r.n)}</strong><br><span>${esc(r.d)}</span></td><td>${br(r.i)}</td><td>${br(r.f)}</td><td class="c">${r.s ? 'Sim' : 'Não'}</td></tr>`).join('\n');
let g = '';
const htmlT21 = t21.map((r) => { const cab = r.g !== g ? `<tr class="grupo-tab"><td colspan="3">${esc(r.g || 'Geral')}</td></tr>\n` : ''; g = r.g; return cab + `<tr${r.f ? ' class="encerrada"' : ''}><td>${r.c}</td><td>${esc(r.n)}</td><td>${r.f ? 'até ' + br(r.f) : 'vigente'}</td></tr>`; }).join('\n');
const idx = path.join(dir, 'index.html');
let pg = fs.readFileSync(idx, 'utf8');
const troca = (nome, conteudo) => {
  const re = new RegExp(`(<!--${nome}:INICIO-->)[\\s\\S]*?(<!--${nome}:FIM-->)`);
  if (!re.test(pg)) throw new Error('Marcador ' + nome + ' não encontrado no index.html');
  pg = pg.replace(re, `$1\n${conteudo}\n$2`);
};
troca('T03', htmlT03); troca('T21', htmlT21);
pg = pg.replace(/(<span id="versaoTab">)[^<]*(<\/span>)/, `$1${versao ? 'S-1.3, ' + versao : 'S-1.3'}$2`);
fs.writeFileSync(idx, pg);
console.log(`Tabela 03: ${t03.length} linhas · Tabela 21: ${t21.length} linhas · ${versao || ''}`);
