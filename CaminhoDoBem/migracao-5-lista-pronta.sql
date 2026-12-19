-- Caminho do Bem — migração 5: lista pronta de atividades sugeridas, por faixa de idade.
-- Para editar ou acrescentar sugestões: insert/update em public.sugestoes (sem mexer no código).
-- faixa: 'todas', '3-5', '6-8' ou '9-12'.

create table if not exists public.sugestoes (
  id              bigint generated always as identity primary key,
  faixa           text not null check (faixa in ('todas', '3-5', '6-8', '9-12')),
  nome            text not null check (char_length(nome) between 1 and 80),
  descricao       text check (descricao is null or char_length(descricao) <= 200),
  categoria       text not null references public.categorias,
  icone           text not null default '⭐',
  exige_aprovacao boolean not null default false,
  ordem           int not null default 0,
  ativo           boolean not null default true
);
alter table public.sugestoes enable row level security;
revoke all on public.sugestoes from anon, authenticated;
grant select on public.sugestoes to authenticated;
create policy sugestoes_le on public.sugestoes for select to authenticated using (ativo);

-- Nome normalizado (sem acento e minúsculo) para achar atividade já cadastrada
create or replace function privado.nome_chave(t text) returns text
language sql immutable set search_path = '' as $$
  select lower(translate(trim(t), 'ÀÁÂÃÉÊÍÓÔÕÚÇàáâãéêíóôõúç', 'AAAAEEIOOOUCaaaaeeiooouc'))
$$;

insert into public.sugestoes (faixa, nome, descricao, categoria, icone, exige_aprovacao, ordem) values
  -- Todas as idades
  ('todas', 'Escovar os dentes',                 'Escovar todos os dentinhos, de manhã e antes de dormir.',              'cuidado',          '🪥', false, 10),
  ('todas', 'Lavar as mãos antes de comer',      'Lavar bem as mãos com sabonete antes de cada refeição.',               'cuidado',          '🧼', false, 11),
  ('todas', 'Colocar a roupa suja no cesto',     'Tirar a roupa e colocar no cesto, não no chão.',                       'responsabilidade', '🧺', false, 12),
  ('todas', 'Agradecer pela comida',             'Agradecer a Deus e a quem fez a comida.',                              'gratidao',         '🙏', true,  13),
  ('todas', 'Não reclamar da comida',            'Comer o que foi servido sem reclamar.',                                'gratidao',         '🍽️', true,  14),
  ('todas', 'Orar antes de dormir',              'Conversar com Deus e agradecer pelo dia.',                             'gratidao',         '🌙', false, 15),
  ('todas', 'Dizer "por favor" e "obrigado"',    'Pedir com "por favor" e agradecer com "obrigado".',                    'convivencia',      '💬', true,  16),
  ('todas', 'Falar sem gritar',                  'Falar com voz calma, mesmo quando estiver bravo.',                     'convivencia',      '🤫', true,  17),
  ('todas', 'Falar com gentileza, sem brigar',   'Falar com carinho, sem gritar e sem brigar.',                          'convivencia',      '🤝', true,  18),
  ('todas', 'Pedir desculpa quando errar',       'Quando errar, dizer: me desculpa.',                                    'gratidao',         '💛', true,  19),
  ('todas', 'Dizer a verdade',                   'Contar a verdade, mesmo quando fez algo errado.',                      'obediencia',       '🗣️', true,  20),
  ('todas', 'Ajudar alguém sem precisar pedir',  'Ver que alguém precisa de ajuda e ajudar.',                            'convivencia',      '🤲', true,  21),
  ('todas', 'Dividir com o irmão',               'Emprestar os brinquedos e dividir o lanche.',                          'convivencia',      '🧩', true,  22),
  ('todas', 'Esperar a vez de falar',            'Esperar a pessoa terminar de falar, sem interromper.',                 'convivencia',      '✋', true,  23),
  ('todas', 'Cumprimentar as pessoas',           'Dizer bom dia, boa tarde, boa noite e tchau.',                         'convivencia',      '👋', true,  24),
  ('todas', 'Beber água',                        'Beber água várias vezes durante o dia.',                               'cuidado',          '💧', false, 25),
  ('todas', 'Fazer o que foi pedido na primeira vez', 'Quando o papai ou a mamãe pedir, fazer logo, sem precisar pedir de novo.', 'obediencia', '👂', true, 26),

  -- 3 a 5 anos: rotina e visual
  ('3-5', 'Guardar os brinquedos',               'Guardar os brinquedos na caixa depois de brincar.',                    'responsabilidade', '🧸', false, 30),
  ('3-5', 'Lavar as mãos depois do banheiro',    'Lavar as mãos sempre que usar o banheiro.',                            'cuidado',          '🫧', false, 31),
  ('3-5', 'Fazer xixi e cocô no pinico',         'Avisar quando der vontade e usar o pinico ou o vaso.',                 'cuidado',          '🚽', true,  32),
  ('3-5', 'Comer sentado à mesa',                'Ficar sentado na mesa até terminar de comer.',                         'obediencia',       '🪑', true,  33),
  ('3-5', 'Experimentar a comida sem birra',     'Provar um pouquinho de tudo, sem fazer birra.',                        'obediencia',       '🥦', true,  34),
  ('3-5', 'Vestir o pijama',                     'Colocar o pijama na hora de dormir.',                                  'responsabilidade', '👕', false, 35),
  ('3-5', 'Ir para a cama no horário',           'Ir para a cama quando chegar a hora combinada.',                       'obediencia',       '😴', true,  36),
  ('3-5', 'Calçar os sapatos sozinho',           'Colocar os sapatos sem ajuda.',                                        'responsabilidade', '👟', false, 37),
  ('3-5', 'Não chorar à toa',                    'Quando ficar chateado, falar o que sente em vez de chorar.',           'obediencia',       '😭', true,  38),
  ('3-5', 'Pedir ajuda com calma',               'Quando precisar de ajuda, pedir sem gritar e sem chorar.',             'convivencia',      '🙋', true,  39),
  ('3-5', 'Tomar banho sem reclamar',            'Ir para o banho quando chamarem, sem reclamar.',                       'cuidado',          '🛁', false, 40),

  -- 6 a 8 anos: responsabilidade e autonomia
  ('6-8', 'Fazer a lição antes das telas',       'Terminar a lição de casa antes de TV, celular ou videogame.',          'responsabilidade', '📚', true,  50),
  ('6-8', 'Arrumar a cama',                      'Arrumar a cama logo que acordar.',                                     'responsabilidade', '🛏️', false, 51),
  ('6-8', 'Tomar banho sozinho',                 'Tomar banho sem ajuda e se secar direitinho.',                         'cuidado',          '🚿', false, 52),
  ('6-8', 'Separar a roupa do dia seguinte',     'Deixar o uniforme ou a roupa de amanhã separada.',                     'responsabilidade', '👔', false, 53),
  ('6-8', 'Arrumar a mochila da escola',         'Conferir o material e deixar a mochila pronta.',                       'responsabilidade', '🎒', false, 54),
  ('6-8', 'Tirar o prato da mesa',               'Levar o próprio prato para a pia depois de comer.',                    'responsabilidade', '🍽️', false, 55),
  ('6-8', 'Cuidar do animal de estimação',       'Dar comida e água para o bichinho de casa.',                           'responsabilidade', '🐶', false, 56),
  ('6-8', 'Comer sozinho',                       'Comer sem precisar de ajuda.',                                         'cuidado',          '🥄', false, 57),
  ('6-8', 'Ajudar a pôr a mesa',                 'Colocar pratos, copos e talheres na mesa.',                            'responsabilidade', '🍴', false, 58),
  ('6-8', 'Desligar a tela na hora combinada',   'Desligar TV, celular ou videogame quando acabar o tempo, sem reclamar.', 'obediencia',     '📺', true,  59),
  ('6-8', 'Ler um livro',                        'Ler um livro por 15 minutos.',                                         'responsabilidade', '📖', false, 60),
  ('6-8', 'Ler um versículo da Bíblia',          'Ler um versículo e contar o que aprendeu.',                            'gratidao',         '📜', false, 61),
  ('6-8', 'Guardar o tênis e a mochila',         'Chegar em casa e guardar o tênis e a mochila no lugar.',               'responsabilidade', '👟', false, 62),

  -- 9 a 12 anos: mais autonomia
  ('9-12', 'Arrumar o quarto',                   'Deixar o quarto em ordem: chão livre, roupas e livros no lugar.',      'responsabilidade', '🧹', true,  70),
  ('9-12', 'Lavar o próprio copo e prato',       'Lavar a louça que usou no lanche.',                                    'responsabilidade', '🧽', false, 71),
  ('9-12', 'Estudar para a prova',               'Estudar um pouco todo dia antes das provas.',                          'responsabilidade', '📝', true,  72),
  ('9-12', 'Ajudar o irmão mais novo',           'Ajudar o irmão com paciência, sem brigar.',                            'convivencia',      '🧒', true,  73),
  ('9-12', 'Levar o lixo para fora',             'Juntar o lixo e levar para fora.',                                     'responsabilidade', '🗑️', false, 74),
  ('9-12', 'Dobrar e guardar a roupa',           'Dobrar a roupa limpa e guardar no armário.',                           'responsabilidade', '👕', false, 75),
  ('9-12', 'Cumprir o tempo de tela',            'Respeitar o tempo de tela combinado sem precisar avisar.',             'obediencia',       '⏱️', true,  76),
  ('9-12', 'Fazer um elogio a alguém da família','Dizer algo bom para alguém da família.',                               'convivencia',      '🌟', false, 77);

-- Responsável adiciona sugestões ao cadastro da família e liga às crianças escolhidas.
-- Se a família já tem uma atividade com o mesmo nome, só faz o vínculo.
create or replace function public.adicionar_sugestoes(p_token text, p_ids bigint[], p_perfis uuid[])
returns int language plpgsql volatile security definer set search_path = '' as $$
declare f uuid; s public.sugestoes; ob uuid; novas int := 0;
begin
  perform privado.admin(p_token);
  f := privado.minha_familia();
  for s in select * from public.sugestoes where id = any(p_ids) and ativo order by ordem loop
    select id into ob from public.obrigacoes
     where familia_id = f and privado.nome_chave(nome) = privado.nome_chave(s.nome) limit 1;
    if ob is null then
      insert into public.obrigacoes (familia_id, nome, descricao, categoria, icone, exige_aprovacao, ordem)
      values (f, s.nome, s.descricao, s.categoria, s.icone, s.exige_aprovacao,
              coalesce((select max(ordem) + 1 from public.obrigacoes where familia_id = f), 1))
      returning id into ob;
      novas := novas + 1;
    end if;
    insert into public.obrigacao_perfis (obrigacao_id, perfil_id)
    select ob, p.id from public.perfis p
     where p.id = any(coalesce(p_perfis, '{}')) and p.familia_id = f and p.tipo = 'crianca'
    on conflict do nothing;
  end loop;
  return novas;
end $$;

revoke execute on function public.adicionar_sugestoes(text, bigint[], uuid[]) from public, anon;
grant execute on function public.adicionar_sugestoes(text, bigint[], uuid[]) to authenticated;
revoke execute on function privado.nome_chave(text) from public, anon, authenticated;
