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
- Impostor: temas e palavras em `src/impostor/palavras.js` (cada palavra só pode aparecer uma vez).
- Regras e motor: `src/estatua/engine/`, com testes em `teste/`.

## Regras que não podem quebrar

- Som + flash avisam; vibração é só reforço (não existe no iPhone).
- Nada de rede durante o jogo.
- Preto sobre branco/amarelo, com texto e ícone dizendo o estado (sol forte).
- O placar fica no `localStorage` do aparelho (`scores_AAAA-MM-DD`); não há sincronização.
