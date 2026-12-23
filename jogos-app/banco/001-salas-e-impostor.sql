-- Jogos — migração 1: salas (servem para qualquer jogo) e o Impostor com um celular por pessoa.
-- Mora no projeto Supabase CaminhoDoBem, no esquema "jogos", sem tocar nas tabelas da família.
-- Ninguém lê nem grava nas tabelas direto: tudo passa pelas funções public.jogos_*.
-- Cada celular recebe um token ao entrar, e só vê o que o jogador dele pode ver.

create schema if not exists jogos;
revoke all on schema jogos from public, anon, authenticated;

create table jogos.salas (
  id        uuid primary key default gen_random_uuid(),
  codigo    text not null unique,
  jogo      text not null,
  criada_em timestamptz not null default now()
);

create table jogos.participantes (
  id        uuid primary key default gen_random_uuid(),
  sala_id   uuid not null references jogos.salas on delete cascade,
  token     uuid not null unique default gen_random_uuid(),
  nome      text not null,
  emoji     text not null,
  pontos    int not null default 0,
  criado_em timestamptz not null default clock_timestamp(),
  visto_em  timestamptz not null default now()
);
create unique index participantes_nome_idx on jogos.participantes (sala_id, lower(nome));

create table jogos.impostor_palavras (
  palavra text primary key,
  tema    text not null
);

-- fase: dicas -> votar -> (chance) -> fim; "cancelada" se a rodada perde o impostor ou fica com menos de 3
create table jogos.impostor_rodadas (
  sala_id   uuid not null references jogos.salas on delete cascade,
  numero    int not null,
  fase      text not null default 'dicas' check (fase in ('dicas', 'votar', 'chance', 'fim', 'cancelada')),
  palavra   text not null,
  tema      text not null,
  ids       uuid[] not null,
  impostor  uuid not null,
  comeca    uuid not null,
  votos     jsonb not null default '{}',
  acusado   uuid,
  opcoes    text[],
  adivinhou boolean,
  primary key (sala_id, numero)
);

alter table jogos.salas             enable row level security;
alter table jogos.participantes     enable row level security;
alter table jogos.impostor_palavras enable row level security;
alter table jogos.impostor_rodadas  enable row level security;

-- ================================================= salas (qualquer jogo)

create function jogos.quem(p_token uuid) returns jogos.participantes
language plpgsql stable set search_path = '' as $$
declare p jogos.participantes;
begin
  select * into p from jogos.participantes where token = p_token;
  if p.id is null then raise exception 'Você não está mais nesta sala.'; end if;
  return p;
end $$;

-- Quem manda na sala: o mais antigo entre os que estão com o jogo aberto.
-- Se o celular de quem criou apagar, outro assume; quando ele volta, reassume.
create function jogos.anfitriao(p_sala uuid) returns uuid
language sql stable set search_path = '' as $$
  select id from jogos.participantes where sala_id = p_sala
   order by (visto_em > now() - interval '45 seconds') desc, criado_em, id limit 1
$$;

create function jogos.exigir_anfitriao(p jogos.participantes) returns void
language plpgsql stable set search_path = '' as $$
begin
  if jogos.anfitriao(p.sala_id) is distinct from p.id then
    raise exception 'Só quem comanda a sala pode fazer isso.';
  end if;
end $$;

create function jogos.novo_participante(p_sala uuid, p_nome text, p_emoji text) returns jsonb
language plpgsql set search_path = '' as $$
declare n text := trim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g')); p jogos.participantes;
begin
  if char_length(n) not between 1 and 12 then raise exception 'Escreva um nome de até 12 letras.'; end if;
  if char_length(coalesce(p_emoji, '')) not between 1 and 8 then raise exception 'Escolha um bicho.'; end if;
  if (select count(*) from jogos.participantes where sala_id = p_sala) >= 20 then raise exception 'A sala está cheia.'; end if;
  if exists (select 1 from jogos.participantes where sala_id = p_sala and lower(nome) = lower(n)) then
    raise exception 'Já tem alguém com esse nome na sala. Use outro.';
  end if;
  insert into jogos.participantes (sala_id, nome, emoji) values (p_sala, n, p_emoji) returning * into p;
  return jsonb_build_object('token', p.token, 'codigo', (select codigo from jogos.salas where id = p_sala));
end $$;

create function public.jogos_sala_criar(p_jogo text, p_nome text, p_emoji text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s uuid; c text;
begin
  if p_jogo not in ('impostor') then raise exception 'Jogo desconhecido.'; end if;
  -- Sala parada há 24 h some, com os nomes de quem jogou
  delete from jogos.salas x where x.criada_em < now() - interval '1 hour' and not exists (
    select 1 from jogos.participantes p where p.sala_id = x.id and p.visto_em > now() - interval '24 hours');
  if (select count(*) from jogos.salas where criada_em > now() - interval '1 hour') >= 200 then
    raise exception 'Muitas salas abertas agora. Tente mais tarde.';
  end if;
  loop
    c := lpad(floor(random() * 100000)::int::text, 5, '0');
    insert into jogos.salas (codigo, jogo) values (c, p_jogo) on conflict (codigo) do nothing returning id into s;
    exit when s is not null;
  end loop;
  return jogos.novo_participante(s, p_nome, p_emoji);
end $$;

create function public.jogos_sala_entrar(p_jogo text, p_codigo text, p_nome text, p_emoji text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s uuid;
begin
  select id into s from jogos.salas where codigo = trim(p_codigo) and jogo = p_jogo for update;
  if s is null then raise exception 'Não achei essa sala. Confira o código.'; end if;
  return jogos.novo_participante(s, p_nome, p_emoji);
end $$;

-- ================================================= Impostor

create function jogos.impostor_atual(p_sala uuid) returns jogos.impostor_rodadas
language sql stable set search_path = '' as $$
  select * from jogos.impostor_rodadas where sala_id = p_sala order by numero desc limit 1
$$;

create function jogos.impostor_finalizar(r jogos.impostor_rodadas, p_adivinhou boolean) returns void
language plpgsql set search_path = '' as $$
declare grupo boolean := r.acusado is not distinct from r.impostor and not p_adivinhou;
begin
  update jogos.impostor_rodadas set fase = 'fim', adivinhou = p_adivinhou where sala_id = r.sala_id and numero = r.numero;
  if grupo then
    update jogos.participantes set pontos = pontos + 1 where sala_id = r.sala_id and id = any(r.ids) and id <> r.impostor;
  else
    update jogos.participantes set pontos = pontos + 2 where id = r.impostor;
  end if;
end $$;

-- Conta os votos. Empate no primeiro lugar (ou nenhum voto) = ninguém acusado.
create function jogos.impostor_apurar(p_sala uuid) returns void
language plpgsql set search_path = '' as $$
declare r jogos.impostor_rodadas := jogos.impostor_atual(p_sala); mais int; alvo uuid;
begin
  select max(n) into mais from (select count(*) n from jsonb_each_text(r.votos) group by value) t;
  select case when count(*) = 1 then min(value)::uuid end into alvo
    from (select value from jsonb_each_text(r.votos) group by value having count(*) = mais) t;
  r.acusado := alvo;
  if alvo is not distinct from r.impostor then
    update jogos.impostor_rodadas set fase = 'chance', acusado = alvo, opcoes = (
        select array_agg(palavra order by random()) from (
          select r.palavra as palavra union all
          (select w.palavra from jogos.impostor_palavras w where w.tema = r.tema and w.palavra <> r.palavra order by random() limit 5)) o)
     where sala_id = p_sala and numero = r.numero;
  else
    update jogos.impostor_rodadas set acusado = alvo where sala_id = p_sala and numero = r.numero;
    perform jogos.impostor_finalizar(r, false);
  end if;
end $$;

create function jogos.impostor_todos_votaram(r jogos.impostor_rodadas) returns boolean
language sql immutable set search_path = '' as $$
  select not exists (select 1 from unnest(r.ids) i where not r.votos ? i::text)
$$;

-- O que este celular pode saber. A palavra e quem é o impostor só vão para todos no fim.
create function jogos.impostor_visao(p_token uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare p jogos.participantes := jogos.quem(p_token); r jogos.impostor_rodadas := jogos.impostor_atual(p.sala_id);
        dentro boolean; sou boolean; v jsonb;
begin
  v := jsonb_build_object(
    'codigo', (select codigo from jogos.salas where id = p.sala_id),
    'eu', p.id,
    'anfitriao', jogos.anfitriao(p.sala_id),
    'jogadores', (select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'emoji', x.emoji, 'pontos', x.pontos,
                    'online', x.visto_em > now() - interval '45 seconds') order by x.criado_em, x.id)
                    from jogos.participantes x where x.sala_id = p.sala_id));
  if r.numero is null then return v || jsonb_build_object('rodada', null); end if;
  dentro := p.id = any(r.ids);
  sou := p.id = r.impostor;
  return v || jsonb_build_object('rodada', jsonb_build_object(
      'numero', r.numero, 'fase', r.fase, 'tema', r.tema, 'ids', to_jsonb(r.ids), 'dentro', dentro, 'comeca', r.comeca,
      'sou_impostor', dentro and sou,
      'palavra', case when r.fase = 'fim' or (dentro and not sou) then r.palavra end,
      'votaram', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(r.votos) k),
      'meu_voto', r.votos ->> p.id::text,
      'acusado', case when r.fase in ('chance', 'fim') then r.acusado end,
      'opcoes', case when r.fase = 'chance' and sou then to_jsonb(r.opcoes) end)
    || case when r.fase = 'fim' then jsonb_build_object(
      'impostor', r.impostor, 'adivinhou', r.adivinhou, 'votos', r.votos,
      'grupo_venceu', r.acusado is not distinct from r.impostor and not r.adivinhou) else '{}'::jsonb end);
end $$;

create function public.jogos_impostor_estado(p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from jogos.participantes where token = p_token) then return jsonb_build_object('fora', true); end if;
  update jogos.participantes set visto_em = now() where token = p_token and visto_em < now() - interval '5 seconds';
  return jogos.impostor_visao(p_token);
end $$;

create function public.jogos_impostor_comecar(p_token uuid, p_tema text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare p jogos.participantes := jogos.quem(p_token); r jogos.impostor_rodadas; quem uuid[]; pal jogos.impostor_palavras;
begin
  perform jogos.exigir_anfitriao(p);
  perform 1 from jogos.salas where id = p.sala_id for update;
  r := jogos.impostor_atual(p.sala_id);
  if r.fase in ('dicas', 'votar', 'chance') then raise exception 'Já tem uma rodada em andamento.'; end if;
  select array_agg(id) into quem from jogos.participantes
   where sala_id = p.sala_id and visto_em > now() - interval '45 seconds';
  if coalesce(cardinality(quem), 0) < 3 then raise exception 'Precisa de 3 pessoas com o jogo aberto.'; end if;
  -- Primeiro as que ainda não saíram nesta sala
  select w.* into pal from jogos.impostor_palavras w
   where nullif(p_tema, '') is null or w.tema = p_tema
   order by exists (select 1 from jogos.impostor_rodadas x where x.sala_id = p.sala_id and x.palavra = w.palavra), random() limit 1;
  if pal.palavra is null then raise exception 'Tema desconhecido.'; end if;
  insert into jogos.impostor_rodadas (sala_id, numero, palavra, tema, ids, impostor, comeca)
  values (p.sala_id, coalesce(r.numero, 0) + 1, pal.palavra, pal.tema, quem,
          quem[1 + floor(random() * cardinality(quem))::int], quem[1 + floor(random() * cardinality(quem))::int]);
  return jogos.impostor_visao(p_token);
end $$;

-- Passo do anfitrião: dicas -> votar; votar -> apura com os votos que houver; chance -> conta como erro
create function public.jogos_impostor_avancar(p_token uuid, p_fase text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare p jogos.participantes := jogos.quem(p_token); r jogos.impostor_rodadas;
begin
  perform jogos.exigir_anfitriao(p);
  perform 1 from jogos.salas where id = p.sala_id for update;
  r := jogos.impostor_atual(p.sala_id);
  -- p_fase é a fase que ele via: toque repetido não pula duas
  if r.fase = p_fase then
    if r.fase = 'dicas' then
      update jogos.impostor_rodadas set fase = 'votar' where sala_id = r.sala_id and numero = r.numero;
    elsif r.fase = 'votar' then perform jogos.impostor_apurar(p.sala_id);
    elsif r.fase = 'chance' then perform jogos.impostor_finalizar(r, false);
    end if;
  end if;
  return jogos.impostor_visao(p_token);
end $$;

create function public.jogos_impostor_votar(p_token uuid, p_em uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare p jogos.participantes := jogos.quem(p_token); r jogos.impostor_rodadas;
begin
  perform 1 from jogos.salas where id = p.sala_id for update;
  r := jogos.impostor_atual(p.sala_id);
  if r.fase = 'votar' and p.id = any(r.ids) then
    if p_em = p.id or not p_em = any(r.ids) then raise exception 'Escolha outra pessoa da rodada.'; end if;
    r.votos := r.votos || jsonb_build_object(p.id::text, p_em);
    update jogos.impostor_rodadas set votos = r.votos where sala_id = r.sala_id and numero = r.numero;
    if jogos.impostor_todos_votaram(r) then perform jogos.impostor_apurar(p.sala_id); end if;
  end if;
  return jogos.impostor_visao(p_token);
end $$;

create function public.jogos_impostor_adivinhar(p_token uuid, p_palavra text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare p jogos.participantes := jogos.quem(p_token); r jogos.impostor_rodadas;
begin
  perform 1 from jogos.salas where id = p.sala_id for update;
  r := jogos.impostor_atual(p.sala_id);
  if r.fase = 'chance' and r.impostor = p.id then perform jogos.impostor_finalizar(r, p_palavra is not distinct from r.palavra); end if;
  return jogos.impostor_visao(p_token);
end $$;

-- ================================================= sair e remover

create function jogos.tirar(p jogos.participantes) returns void
language plpgsql set search_path = '' as $$
declare r jogos.impostor_rodadas;
begin
  perform 1 from jogos.salas where id = p.sala_id for update;
  r := jogos.impostor_atual(p.sala_id);
  delete from jogos.participantes where id = p.id;
  if not exists (select 1 from jogos.participantes where sala_id = p.sala_id) then
    delete from jogos.salas where id = p.sala_id;
    return;
  end if;
  if r.fase in ('dicas', 'votar', 'chance') and p.id = any(r.ids) then
    r.ids := array_remove(r.ids, p.id);
    if p.id = r.impostor or cardinality(r.ids) < 3 then r.fase := 'cancelada'; end if;
    if r.comeca = p.id then r.comeca := r.ids[1]; end if;
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into r.votos
      from jsonb_each(r.votos) where key <> p.id::text and value <> to_jsonb(p.id);
    update jogos.impostor_rodadas set ids = r.ids, fase = r.fase, comeca = r.comeca, votos = r.votos
     where sala_id = r.sala_id and numero = r.numero;
    if r.fase = 'votar' and jogos.impostor_todos_votaram(r) then perform jogos.impostor_apurar(p.sala_id); end if;
  end if;
end $$;

create function public.jogos_sala_sair(p_token uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare p jogos.participantes;
begin
  select * into p from jogos.participantes where token = p_token;
  if p.id is not null then perform jogos.tirar(p); end if;
end $$;

create function public.jogos_sala_remover(p_token uuid, p_participante uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare p jogos.participantes := jogos.quem(p_token); alvo jogos.participantes;
begin
  perform jogos.exigir_anfitriao(p);
  select * into alvo from jogos.participantes where id = p_participante and sala_id = p.sala_id;
  if alvo.id is not null then perform jogos.tirar(alvo); end if;
end $$;

-- ================================================= permissões
revoke execute on all functions in schema jogos from public, anon, authenticated;
revoke all on all tables in schema jogos from public, anon, authenticated;
revoke execute on function
  public.jogos_sala_criar(text, text, text), public.jogos_sala_entrar(text, text, text, text),
  public.jogos_sala_sair(uuid), public.jogos_sala_remover(uuid, uuid),
  public.jogos_impostor_estado(uuid), public.jogos_impostor_comecar(uuid, text), public.jogos_impostor_avancar(uuid, text),
  public.jogos_impostor_votar(uuid, uuid), public.jogos_impostor_adivinhar(uuid, text)
from public;
grant execute on function
  public.jogos_sala_criar(text, text, text), public.jogos_sala_entrar(text, text, text, text),
  public.jogos_sala_sair(uuid), public.jogos_sala_remover(uuid, uuid),
  public.jogos_impostor_estado(uuid), public.jogos_impostor_comecar(uuid, text), public.jogos_impostor_avancar(uuid, text),
  public.jogos_impostor_votar(uuid, uuid), public.jogos_impostor_adivinhar(uuid, text)
to anon, authenticated;

-- ================================================= palavras (as mesmas de src/impostor/palavras.js)
insert into jogos.impostor_palavras (tema, palavra)
select tema, trim(p) from (values
  ('bichos', 'Cachorro, Gato, Cavalo, Vaca, Galinha, Porco, Elefante, Leão, Girafa, Macaco, Cobra, Jacaré, Tartaruga, Sapo, Coelho, Papagaio, Pinguim, Tubarão, Baleia, Golfinho, Formiga, Abelha, Borboleta, Aranha, Coruja, Urso, Zebra, Rato, Pato, Capivara'),
  ('comidas', 'Pizza, Hambúrguer, Sorvete, Brigadeiro, Pipoca, Macarrão, Feijoada, Churrasco, Pão de queijo, Coxinha, Pastel, Bolo, Batata frita, Arroz, Ovo, Queijo, Banana, Melancia, Abacaxi, Morango, Uva, Milho, Cenoura, Chocolate, Cachorro-quente, Sopa, Salada, Pudim, Tapioca, Açaí'),
  ('lugares', 'Praia, Escola, Hospital, Cinema, Mercado, Igreja, Aeroporto, Zoológico, Parque, Restaurante, Farmácia, Padaria, Biblioteca, Circo, Estádio, Museu, Shopping, Banheiro, Cozinha, Piscina, Hotel, Rodoviária, Posto de gasolina, Academia, Teatro, Fazenda, Castelo, Elevador, Delegacia, Acampamento'),
  ('objetos', 'Chave, Celular, Televisão, Geladeira, Cadeira, Travesseiro, Tesoura, Escova de dentes, Guarda-chuva, Relógio, Óculos, Mochila, Espelho, Vassoura, Panela, Garfo, Lâmpada, Ventilador, Sabonete, Toalha, Lápis, Livro, Controle remoto, Chuveiro, Sofá, Martelo, Balde, Vela, Fogão, Carteira'),
  ('profissoes', 'Médico, Professor, Bombeiro, Policial, Dentista, Cozinheiro, Motorista, Piloto, Astronauta, Palhaço, Cantor, Pintor, Pedreiro, Veterinário, Carteiro, Garçom, Mágico, Fotógrafo, Cabeleireiro, Padeiro, Pescador, Juiz, Jardineiro, Ator, Mecânico, Costureira, Advogado, Eletricista, Fazendeiro, Salva-vidas'),
  ('brincadeiras', 'Futebol, Vôlei, Basquete, Natação, Tênis, Judô, Skate, Surfe, Bicicleta, Pega-pega, Esconde-esconde, Pular corda, Amarelinha, Pipa, Bola de gude, Cabo de guerra, Dominó, Xadrez, Quebra-cabeça, Videogame, Boliche, Queimada, Balanço, Escorregador, Cama elástica, Peteca, Pebolim, Patins, Pingue-pongue, Bambolê'),
  ('natureza', 'Árvore, Rio, Cachoeira, Fogueira, Lua, Sol, Estrela, Chuva, Arco-íris, Trovão, Montanha, Flor, Pedra, Areia, Rede de dormir, Barraca, Lanterna, Trator, Galinheiro, Horta, Poço, Porteira, Lago, Nuvem, Vento, Lama, Folha, Ninho, Caverna, Vulcão')
) v(tema, lista), unnest(string_to_array(lista, ',')) p;
