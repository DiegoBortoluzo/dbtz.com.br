# Vai dar Play? · piloto (clube Winner)

Estado do Supabase (projeto VaiDarPlay): já aplicado.
- Tabelas multi-clube (clube, local, quadras, eventos, observações), views públicas e regras de acesso.
- Função `fetch-weather` publicada e agendada a cada 30 min (clima Open-Meteo para as coordenadas da academia).
- Quadras 1 a 7 (saibro) cadastradas. O PIN de administrador é o que você já usava.

O que falta é só publicar o site:
1. Substitua o conteúdo da pasta `VaiDarPlay` (GitHub e hospedagem) pelos arquivos desta pasta e apague o `winner.zip` antigo. O `config.js` já vem preenchido (a anon key é pública por natureza).
2. Abra dbtz.com.br/VaiDarPlay/ e teste: atualizar uma quadra num celular e ver em outro.
3. QR Codes, um por quadra: https://dbtz.com.br/VaiDarPlay/quadra.html?c=q1 (até q7). O cadastro de beach tênis e pádel está em /VaiDarPlay/admin.html (pede o PIN) e mostra o link de cada quadra.
4. Ao migrar para vaidarplay.app.br, o site continua igual (links relativos); só os QR Codes impressos precisam apontar para o domínio novo, então só imprima depois de decidir o domínio.

Notas
- Chuva e clima vêm de modelo meteorológico (Open-Meteo, CC BY 4.0), não de sensor na quadra; a tela avisa isso. O uso gratuito é não comercial: ao cobrar, contrate o plano comercial ou troque de provedor (só a função fetch-weather muda).
- Dados de API e de sensores futuros usam a mesma tabela `observations`.
- Fotos nas atualizações ficaram para a fase 2 (exigem login, senão qualquer pessoa envia imagem pública).
- `setup.sql` é para banco novo (não preserva dados). O que está no ar foi aplicado por migração.
