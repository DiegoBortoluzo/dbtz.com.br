-- Aperte o Botão: ordem de quem apertou primeiro. Só a rodada atual fica guardada.
create table jogos.botao_rodadas (
  sala_id uuid primary key references jogos.salas on delete cascade,
  numero  int not null,
  abre_em timestamptz not null
);

create table jogos.botao_toques (
  participante_id uuid primary key references jogos.participantes on delete cascade,
  sala_id         uuid not null references jogos.salas on delete cascade,
  em              timestamptz not null
);
create index botao_toques_sala_idx on jogos.botao_toques (sala_id);

alter table jogos.botao_rodadas enable row level security;
alter table jogos.botao_toques  enable row level security;
revoke all on jogos.botao_rodadas, jogos.botao_toques from public, anon, authenticated;

create function jogos.ms(t timestamptz) returns double precision
language sql immutable set search_path = '' as $$ select extract(epoch from t)::double precision * 1000 $$;

-- "agora" é a hora do servidor: o celular acerta o relógio por ela
create function jogos.botao_visao(p_token uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare p jogos.participantes := jogos.quem(p_token);
begin
  return jsonb_build_object(
    'codigo', (select codigo from jogos.salas where id = p.sala_id),
    'eu', p.id,
    'anfitriao', jogos.anfitriao(p.sala_id),
    'jogadores', (select jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'emoji', x.emoji,
                    'online', x.visto_em > now() - interval '45 seconds') order by x.criado_em, x.id)
                    from jogos.participantes x where x.sala_id = p.sala_id),
    'rodada', (select jsonb_build_object('numero', r.numero, 'abre_em', jogos.ms(r.abre_em),
                 'toques', (select coalesce(jsonb_agg(jsonb_build_object('id', t.participante_id, 'em', jogos.ms(t.em)) order by t.em, t.participante_id), '[]'::jsonb)
                              from jogos.botao_toques t where t.sala_id = p.sala_id))
                 from jogos.botao_rodadas r where r.sala_id = p.sala_id),
    'agora', jogos.ms(clock_timestamp()));
end $$;

create function public.jogos_botao_estado(p_token uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not exists (select 1 from jogos.participantes where token = p_token) then return jsonb_build_object('fora', true); end if;
  update jogos.participantes set visto_em = now() where token = p_token and visto_em < now() - interval '5 seconds';
  return jogos.botao_visao(p_token);
end $$;

-- p_numero é a rodada que ele via (0 = nenhuma): toque repetido não abre duas.
-- O botão abre 4 s depois, para todos os celulares ficarem sabendo antes.
create function public.jogos_botao_comecar(p_token uuid, p_numero int) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare p jogos.participantes := jogos.quem(p_token);
begin
  perform jogos.exigir_anfitriao(p);
  perform 1 from jogos.salas where id = p.sala_id for update;
  if coalesce((select numero from jogos.botao_rodadas where sala_id = p.sala_id), 0) = p_numero then
    delete from jogos.botao_toques where sala_id = p.sala_id;
    insert into jogos.botao_rodadas (sala_id, numero, abre_em) values (p.sala_id, 1, clock_timestamp() + interval '4 seconds')
    on conflict (sala_id) do update set numero = botao_rodadas.numero + 1, abre_em = excluded.abre_em;
  end if;
  return jogos.botao_visao(p_token);
end $$;

-- p_em é a hora do toque já no relógio do servidor: a demora da internet não muda a ordem
create function public.jogos_botao_apertar(p_token uuid, p_numero int, p_em double precision) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare p jogos.participantes := jogos.quem(p_token); r jogos.botao_rodadas; agora timestamptz := clock_timestamp();
begin
  perform 1 from jogos.salas where id = p.sala_id for update;
  select * into r from jogos.botao_rodadas where sala_id = p.sala_id;
  if r.numero = p_numero and jogos.ms(agora) >= jogos.ms(r.abre_em) - 1000 then
    insert into jogos.botao_toques (participante_id, sala_id, em)
    values (p.id, p.sala_id, greatest(r.abre_em, to_timestamp(least(coalesce(p_em, jogos.ms(agora)), jogos.ms(agora)) / 1000)))
    on conflict do nothing;
  end if;
  return jogos.botao_visao(p_token);
end $$;

create or replace function public.jogos_sala_criar(p_jogo text, p_nome text, p_emoji text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare s uuid; c text;
begin
  if p_jogo not in ('impostor', 'botao') then raise exception 'Jogo desconhecido.'; end if;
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

revoke execute on function jogos.ms(timestamptz), jogos.botao_visao(uuid),
  public.jogos_botao_estado(uuid), public.jogos_botao_comecar(uuid, int), public.jogos_botao_apertar(uuid, int, double precision)
from public, anon, authenticated;
grant execute on function
  public.jogos_botao_estado(uuid), public.jogos_botao_comecar(uuid, int), public.jogos_botao_apertar(uuid, int, double precision)
to anon, authenticated;
