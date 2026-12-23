-- O impostor digita o palpite. "opcoes" continua sendo enviado só para celulares com a versão antiga do app.
create extension if not exists fuzzystrmatch with schema extensions;

alter table jogos.impostor_rodadas add column palpite text;

-- Sem acento, maiúscula, artigo, espaço, hífen e "s" final
create function jogos.normalizar(p text) returns text
language sql immutable set search_path = '' as $$
  select rtrim(regexp_replace(regexp_replace(
    translate(lower(trim(coalesce(p, ''))), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'),
    '^(o|a|os|as|um|uma)\s+', ''), '[^a-z0-9]', '', 'g'), 's')
$$;

-- Palavra de 6 letras ou mais aceita um erro de digitação
create function jogos.mesma_palavra(a text, b text) returns boolean
language sql immutable set search_path = '' as $$
  select jogos.normalizar(a) = jogos.normalizar(b)
      or (length(jogos.normalizar(b)) >= 6 and extensions.levenshtein(jogos.normalizar(a), jogos.normalizar(b)) <= 1)
$$;

create or replace function public.jogos_impostor_adivinhar(p_token uuid, p_palavra text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare p jogos.participantes := jogos.quem(p_token); r jogos.impostor_rodadas; t text := left(trim(coalesce(p_palavra, '')), 30);
begin
  perform 1 from jogos.salas where id = p.sala_id for update;
  r := jogos.impostor_atual(p.sala_id);
  if r.fase = 'chance' and r.impostor = p.id then
    if jogos.normalizar(t) = '' then raise exception 'Escreva a palavra.'; end if;
    update jogos.impostor_rodadas set palpite = t where sala_id = r.sala_id and numero = r.numero;
    perform jogos.impostor_finalizar(r, jogos.mesma_palavra(t, r.palavra));
  end if;
  return jogos.impostor_visao(p_token);
end $$;

create or replace function jogos.impostor_visao(p_token uuid) returns jsonb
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
      'impostor', r.impostor, 'adivinhou', r.adivinhou, 'palpite', r.palpite, 'votos', r.votos,
      'grupo_venceu', r.acusado is not distinct from r.impostor and not r.adivinhou) else '{}'::jsonb end);
end $$;

revoke execute on function jogos.normalizar(text), jogos.mesma_palavra(text, text) from public, anon, authenticated;
