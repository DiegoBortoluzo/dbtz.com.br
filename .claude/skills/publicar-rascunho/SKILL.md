---
name: publicar-rascunho
description: Aprova um rascunho de artigo do blog gerado pelo agente diário de notícias de RH (pasta _rascunhos/) e o coloca no site, no índice do blog, no sitemap e no llms.txt. Use quando o Diego pedir para aprovar, publicar ou descartar um rascunho do blog.
---

# Publicar rascunho do blog

Os rascunhos ficam em `_rascunhos/<slug>/` (fora do git, então o `deploy.ps1` nunca os envia).
Cada um tem `index.html` (o artigo pronto) e `entradas.md` (os trechos para o índice, sitemap e llms.txt, mais as fontes e os pontos a revisar).

Argumento: o slug. Sem argumento, liste os rascunhos de `_rascunhos/` (título, data e "Pontos para revisar" de cada `entradas.md`) e pergunte qual.

## Aprovar

1. Leia `_rascunhos/<slug>/entradas.md` e mostre ao Diego os "Pontos para revisar". Se algum estiver em aberto, pergunte antes de seguir.
2. Confira que `blog/<slug>/` não existe. Mova `_rascunhos/<slug>/index.html` para `blog/<slug>/index.html` (o caminho tem a mesma profundidade, os links relativos `../../` continuam valendo).
3. **Linha do tempo dinâmica (obrigatória em toda publicação):** confira que o artigo tem a seção `id="prazos"` com `<ol class="linha-tempo" data-dinamica>`, itens `<li data-data="AAAA-MM-DD">` em ordem cronológica (pelo menos 3, com os marcos e prazos do tema), sem `class="feito"` fixo, e o `<script src="../../assets/blog.js"></script>` antes de `</body>`. Se faltar, crie a partir das fontes do `entradas.md` antes de seguir. No passo 8, confira que a próxima etapa aparece destacada com "faltam N dias".
3a. **SEO (obrigatório em toda publicação, é o que traz visitantes novos):** confira e corrija antes de seguir: `<title>` até 65 caracteres com a palavra-chave principal no início; `meta description` de 140 a 160 caracteres; palavra-chave no slug, no h1 e em pelo menos 2 h2; FAQ visível idêntico ao FAQPage, com perguntas no formato de busca real; JSON-LD com `articleSection`, `keywords` e `mentions` `Legislation` quando o tema for uma norma; pelo menos 2 links internos para ferramentas do site e para outros artigos; e acrescente nos artigos existentes relacionados um "Leia também" apontando para o novo (inclua esses arquivos no commit). Mostre ao Diego um resumo de SEO (palavra-chave, title e description com contagem, links internos) junto da simulação do deploy.
4. Atualize as datas para a data de hoje, se o rascunho for de outro dia: `article:published_time`, `datePublished`, `dateModified` e a data do `post-meta`.
5. `blog/index.html`:
   - card do `entradas.md` como primeiro item de `<div class="lista-posts">`;
   - item novo no início de `"blogPost"` do JSON-LD.
6. `sitemap.xml`: o `<url>` novo logo depois do `<url>` de `https://dbtz.com.br/blog/`; atualize o `<lastmod>` do `/blog/` para hoje.
7. `llms.txt`: a linha nova logo depois da linha "[Blog da dBtz]" (a lista fica do mais recente ao mais antigo). Confira que todos os artigos de `blog/*/` têm linha no `llms.txt` e `<url>` no `sitemap.xml`, e que nada em `robots.txt` bloqueia o caminho do artigo novo (deve manter `Allow: /blog/` e a linha `Sitemap:`). Inclua `robots.txt` no commit se mudar. Esses três arquivos são obrigatórios em toda publicação.
8. Abra o artigo no navegador do app (preview) e confira que carrega sem erro no console.
9. Commit só desses arquivos (`git add blog/<slug>/index.html blog/index.html sitemap.xml llms.txt robots.txt` e os artigos que ganharam "Leia também"), mensagem em português no padrão do repositório ("Adiciona artigo sobre ...").
10. Rode `.\deploy.ps1` (simulação) e mostre o que subiria. Só rode `.\deploy.ps1 -Enviar` depois de o Diego confirmar.
11. Apague a pasta `_rascunhos/<slug>/` e marque o tema como "publicado" em `_rascunhos/historico.md`.

## Descartar

Apague `_rascunhos/<slug>/` (confirme antes) e marque o tema como "descartado" em `_rascunhos/historico.md`, com o motivo, para o agente não sugerir de novo.
