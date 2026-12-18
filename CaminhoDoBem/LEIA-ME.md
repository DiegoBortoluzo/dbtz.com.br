# Caminho do Bem · obrigações e caráter

App da família (MVP): a criança marca as obrigações do dia, o app celebra com um versículo e a plantinha cresce com as estrelas. Nenhum prêmio é prometido dentro do app.

## Estado do Supabase (projeto CaminhoDoBem, sa-east-1)
- `setup.sql` e `versiculos.sql` já aplicados. Os dois servem para um banco novo.
- Para abrir vaga no plano grátis, o projeto **VaiDarPlay foi pausado** em 18/12/2026. Ele pode ser restaurado no painel do Supabase, mas aí um dos outros dois precisa ser pausado.

## Para usar
1. No painel do Supabase: Authentication > Users > Add user > crie o seu e-mail e senha, com "Auto confirm" marcado.
2. Ainda no painel, em Authentication > Sign In / Providers, desligue "Allow new users to sign up". O app não tem cadastro; assim ninguém cria conta pela URL.
3. Publique a pasta `CaminhoDoBem` (`deploy.ps1`, os `.sql` e `.md` não sobem).
4. Abra dbtz.com.br/CaminhoDoBem/ no aparelho da família, entre com o e-mail e a senha uma vez e preencha a tela "Vamos começar" (nome da família, seu PIN de 6 dígitos, nome e bichinho da criança). As 8 obrigações sugeridas são criadas nesse momento.
5. No celular/tablet, "Adicionar à tela inicial" deixa o app em tela cheia.

## Como funciona
- **Criança**: toca no bichinho e vê as obrigações do dia. As que não exigem aprovação valem estrela na hora e mostram um versículo da categoria (com botão 🔊 Ouvir). As que exigem ficam "esperando o papai ou a mamãe ver". Recusada vira "Amanhã é um novo dia".
- **Responsável**: segure o ícone redondo do topo (a casinha na tela "Quem é você?" ou o bichinho na tela da criança) por 2 segundos. Aparece só a palavra "PIN". Toque curto no bichinho apenas volta para "Quem é você?".
- Na área do responsável: fila para aprovar/recusar em um toque, decisões de hoje (dá para mudar), editar/criar/desligar obrigações, trocar o PIN, PIN opcional de 4 dígitos para a criança e desconectar o aparelho.
- A área do responsável trava sozinha após 3 minutos sem toque ou quando o app vai para segundo plano.

## Segurança
- O aparelho fica logado com a sua conta, mas nenhuma tabela aceita gravação direta: tudo passa por funções do banco. Aprovar exige um token que só é emitido com o PIN de 6 dígitos (validade de 15 min, renovada a cada uso). Testado: insert/update direto bloqueado, aprovação sem token bloqueada, hash do PIN não legível pela API.
- PINs ficam como hash bcrypt. 5 PINs errados bloqueiam por 5 minutos.
- A data do registro é sempre a de hoje em Brasília, definida pelo banco (não dá para marcar dia passado).

## Editar versículos (sem mexer no código)
Pelo SQL Editor do Supabase:
```sql
insert into versiculos (categoria, texto_parafraseado, referencia_original)
values ('obediencia', 'Texto em linguagem de criança.', 'Livro 1:2');
update versiculos set ativo = false where id = 7;   -- tira da roda
```
Categorias: `responsabilidade`, `cuidado`, `convivencia`, `obediencia`, `gratidao`. O sorteio evita repetir o último versículo que a criança viu na categoria.

## Fase 2 (schema já pronto)
- Irmãos: cada filho é um registro em `perfis` (tipo `crianca`). Falta a tela para cadastrar; por enquanto, um insert em `perfis` já faz o novo bichinho aparecer em "Quem é você?".
- Segundo responsável: outro perfil `pai` com o próprio PIN (o PIN de qualquer responsável abre a área) e/ou outra conta em `familia_contas`.
