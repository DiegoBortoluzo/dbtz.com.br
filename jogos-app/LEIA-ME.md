# Jogos (dbtz.com.br/jogos)

PWA offline para brincar ao ar livre. React + Vite + Tailwind 3.

- `jogos-app/`: código-fonte (não vai para o servidor).
- `jogos/`: gerado pelo build e publicado. Não editar à mão.

## Publicar

    .\jogos-app\build.ps1      # testa, gera jogos/
    git add jogos-app jogos    # e commit
    .\deploy.ps1               # simulação; -Enviar publica

## Onde mexer

- Jogo novo: uma entrada em `src/hub/jogos.js` e a tela em `src/hub/telas.js`. Para pontuar, use `registrarRodada` de `src/comum/placar.js`.
- Modo do Estátua (tempos, rodadas, textos): `src/estatua/modos/index.js`.
- Sabonete e Pirulito: velocidades em `src/sabonete/Sabonete.jsx`, sorteio em `narrador.js`; falas em `audio/`, com os cortes em `falas.js`.
- Roleta: `src/roleta/`; a lista de nomes fica em `jogos_roleta` no `localStorage`.
- Impostor: temas e palavras em `src/impostor/palavras.js` (cada palavra só pode aparecer uma vez). No modo de um celular por pessoa quem sorteia é o banco: palavra nova precisa entrar também em `jogos.impostor_palavras`.
- Regras e motor: `src/estatua/engine/`, com testes em `teste/`.

## Regras que não podem quebrar

- Som + flash avisam; vibração é só reforço (não existe no iPhone).
- Nada de rede durante o jogo, a não ser nos modos com um celular por pessoa.
- Preto sobre branco/amarelo, com texto e ícone dizendo o estado (sol forte).
- O placar fica no `localStorage` do aparelho (`scores_AAAA-MM-DD`); não há sincronização.

## Jogos em rede (um celular por pessoa)

- Banco: projeto Supabase **CaminhoDoBem**, esquema `jogos`, separado das tabelas da família. Migrações em `banco/`.
- As tabelas não são acessíveis pela API. O app só chama as funções `public.jogos_*`, e cada celular recebe apenas o que o jogador dele pode ver.
- `jogos.salas` e `jogos.participantes` servem para qualquer jogo. Jogo novo: tabelas `jogos.<jogo>_*`, funções `public.jogos_<jogo>_*`, e o nome dele na lista de `jogos_sala_criar`.
- No app: `src/comum/SalaEmRede.jsx` cuida de entrar, convidar, listar e sair; o jogo recebe `sala` (de `useSala.js`), com o estado e as ações.
- Aperte o Botão: a ordem usa a hora do toque no relógio do servidor (`src/comum/relogio.js`), não a hora em que o aviso chegou.
- Sala parada há 24 horas é apagada, com os nomes, quando alguém cria outra.
- Teste contra o banco de verdade: `node teste/banco-impostor.mjs` e `node teste/banco-botao.mjs`.
