// Gera um novo sorteio: cada família recebe uma criança, de forma aleatória.
// Uso:  node sorteio/gerar.js
// Saída: sorteio/dados.js (cifrado, pode ir para o site)
//        sorteio/links.txt (os links de cada família, NÃO vai para o git)
// Ninguém vê o resultado: só quem abre o link da família descobre o nome.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const BASE = 'https://dbtz.com.br/sorteio/';

const familias = [
    'Osmar e Ilda',
    'Diego e Karol',
    'Osmair e Katia',
    'Felipe e Laura',
    'Lucas e Lauane',
    'Fabiano e Erika',
];
const criancas = ['Miguel', 'Leonardo', 'Rafael', 'Davi', 'Lorena', 'Elisa'];

// Embaralha (Fisher–Yates com aleatoriedade criptográfica)
const sorteadas = [...criancas];
for (let i = sorteadas.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [sorteadas[i], sorteadas[j]] = [sorteadas[j], sorteadas[i]];
}

const sha = (s) => crypto.createHash('sha256').update(s).digest();
const dados = {};
const links = [];

familias.forEach((familia, i) => {
    const token = crypto.randomBytes(16).toString('base64url');
    const id = sha('id:' + token).toString('hex');
    const key = sha('key:' + token);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const texto = JSON.stringify({ familia, crianca: sorteadas[i] });
    const ct = Buffer.concat([cipher.update(texto, 'utf8'), cipher.final(), cipher.getAuthTag()]);
    dados[id] = { iv: iv.toString('base64url'), ct: ct.toString('base64url') };
    links.push(`${familia}: ${BASE}#${token}`);
});

// Ordena pelo id para a ordem do arquivo não denunciar nada
const ordenado = Object.fromEntries(Object.entries(dados).sort(([a], [b]) => a.localeCompare(b)));
const agora = new Date().toISOString();

fs.writeFileSync(path.join(__dirname, 'dados.js'),
    `// Sorteio gerado em ${agora}. Conteúdo cifrado: só abre com o link de cada família.\n` +
    `window.SORTEIO = ${JSON.stringify(ordenado, null, 2)};\n`);
fs.writeFileSync(path.join(__dirname, 'links.txt'),
    `Sorteio gerado em ${agora}\n\n` + links.join('\n') + '\n');

console.log('Sorteio gerado. Links em sorteio/links.txt');
