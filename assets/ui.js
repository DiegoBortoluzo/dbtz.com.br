/* Ferramentas DBTZ · utilitários de interface compartilhados */
(function (root) {
  'use strict';
  const fmt = (v) => (v == null || isNaN(v) ? '' : Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const brl = (v) => 'R$ ' + fmt(v);
  const pct = (v) => (v * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // 'AAAA-MM-DD' -> 'DD/MM/AAAA'
  const dataBR = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '');

  // Campo de moeda: formata ao sair do campo
  function campoMoeda(el) {
    el.addEventListener('blur', () => {
      if (!el.value.trim()) return;
      const n = root.IRRF.num(el.value);
      if (!isNaN(n)) el.value = fmt(n);
    });
  }
  const lerMoeda = (el) => { const n = root.IRRF.num(el.value); return isNaN(n) ? 0 : n; };

  // Lê arquivo de texto; se vier em ANSI (Excel), relê como Windows-1252
  function lerArquivo(arq, cb) {
    if (!arq) return;
    const fr = new FileReader();
    fr.onload = () => {
      if (String(fr.result).includes('�')) {
        const fr2 = new FileReader();
        fr2.onload = () => cb(fr2.result, arq.name);
        fr2.readAsText(arq, 'windows-1252');
      } else cb(fr.result, arq.name);
    };
    fr.readAsText(arq, 'utf-8');
  }

  // Liga uma área de arrastar e soltar a um input de arquivo
  function dropzone(dz, input, cb) {
    input.addEventListener('change', (e) => { lerArquivo(e.target.files[0], cb); e.target.value = ''; });
    ['dragenter', 'dragover'].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.add('sobre'); }));
    ['dragleave', 'drop'].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.remove('sobre'); }));
    dz.addEventListener('drop', (e) => lerArquivo(e.dataTransfer.files[0], cb));
  }

  // Valor para CSV brasileiro (sem separador de milhar, vírgula decimal)
  const csvNum = (v) => (v == null || v === '' || isNaN(v) ? '' : fmt(v).replace(/\./g, ''));
  const csvTxt = (s) => { s = String(s == null ? '' : s); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  function baixarCSV(nome, linhas) {
    const blob = new Blob(['﻿' + linhas.map((l) => l.join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  root.UI = { fmt, brl, pct, esc, dataBR, campoMoeda, lerMoeda, lerArquivo, dropzone, csvNum, csvTxt, baixarCSV };
})(window);
