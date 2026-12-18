-- =====================================================================
-- Caminho do Bem · categorias e versículos (rode depois do setup.sql)
--
-- Para editar sem mexer no código:
--   * Novo versículo:  insert into versiculos (categoria, texto_parafraseado, referencia_original)
--                      values ('obediencia', 'Texto em linguagem de criança.', 'Livro 1:2');
--   * Tirar um da roda: update versiculos set ativo = false where id = 7;
-- O app sorteia um versículo da categoria a cada obrigação cumprida e evita
-- repetir o último que a criança viu naquela categoria.
-- Os textos são paráfrases infantis; a referência aponta o trecho original.
-- =====================================================================

insert into public.categorias (slug, nome, icone, ordem) values
  ('responsabilidade', 'Responsabilidade',  '🧹', 1),
  ('cuidado',          'Cuidado pessoal',   '🪥', 2),
  ('convivencia',      'Convivência',       '🤝', 3),
  ('obediencia',       'Obediência',        '👂', 4),
  ('gratidao',         'Gratidão e caráter','🙏', 5)
on conflict (slug) do update set nome = excluded.nome, icone = excluded.icone, ordem = excluded.ordem;

insert into public.versiculos (categoria, texto_parafraseado, referencia_original) values
  ('responsabilidade', 'Tudo o que você fizer, faça com vontade, como se estivesse fazendo para Jesus.', 'Colossenses 3:23'),
  ('responsabilidade', 'Olhe a formiguinha: ninguém precisa mandar, e ela faz o trabalho dela direitinho.', 'Provérbios 6:6-8'),
  ('responsabilidade', 'Quem cuida bem das coisas pequenas também vai saber cuidar das grandes.', 'Lucas 16:10'),
  ('responsabilidade', 'Deus gosta das coisas feitas com capricho e cada coisa no seu lugar.', '1 Coríntios 14:40'),

  ('cuidado', 'Deus fez você de um jeito maravilhoso! Por isso a gente cuida bem do nosso corpo.', 'Salmos 139:14'),
  ('cuidado', 'Seu corpo é um presente de Deus. Cuidar dele é um jeito de agradecer.', '1 Coríntios 6:19-20'),
  ('cuidado', 'Faça tudo sem reclamar e sem resmungar.', 'Filipenses 2:14'),
  ('cuidado', 'Deus quer que você esteja bem e cheio de saúde.', '3 João 1:2'),

  ('convivencia', 'Como é bom quando os irmãos vivem juntos em paz!', 'Salmos 133:1'),
  ('convivencia', 'Seja bondoso e carinhoso com os outros, e perdoe, assim como Deus perdoou você.', 'Efésios 4:32'),
  ('convivencia', 'Uma resposta calminha acalma a briga. Palavra brava deixa todo mundo mais bravo.', 'Provérbios 15:1'),
  ('convivencia', 'Vamos amar uns aos outros, porque o amor vem de Deus.', '1 João 4:7'),

  ('obediencia', 'Filho, obedeça ao papai e à mamãe, porque isso é o certo diante de Deus.', 'Efésios 6:1'),
  ('obediencia', 'Quando você obedece ao papai e à mamãe, Deus fica feliz.', 'Colossenses 3:20'),
  ('obediencia', 'Escute o que o papai ensina e não esqueça o que a mamãe fala.', 'Provérbios 1:8'),
  ('obediencia', 'Não basta só ouvir: o legal é fazer o que a gente ouviu.', 'Tiago 1:22'),

  ('gratidao', 'Agradeça a Deus em todas as situações.', '1 Tessalonicenses 5:18'),
  ('gratidao', 'Digam obrigado ao Senhor, porque Ele é bom e o amor dEle não acaba nunca!', 'Salmos 107:1'),
  ('gratidao', 'Quando a gente erra e pede desculpa, Deus perdoa e deixa o coração limpinho.', '1 João 1:9'),
  ('gratidao', 'O carinho de Deus é novinho todas as manhãs. Amanhã é um novo dia!', 'Lamentações 3:22-23');
