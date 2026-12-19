-- Caminho do Bem — migração 4: cadastro único de atividades + vínculo com as crianças.
-- Uma atividade pode valer para várias crianças (obrigacao_perfis).
-- Atividades iguais que estavam duplicadas por criança viram uma só, ligada a todas,
-- e os registros (histórico/estrelas) passam para a atividade que ficou.

create table if not exists public.obrigacao_perfis (
  obrigacao_id uuid not null references public.obrigacoes on delete cascade,
  perfil_id    uuid not null references public.perfis on delete cascade,
  primary key (obrigacao_id, perfil_id)
);
create index if not exists obrigacao_perfis_perfil_idx on public.obrigacao_perfis (perfil_id);
alter table public.obrigacao_perfis enable row level security;
revoke all on public.obrigacao_perfis from anon, authenticated;
grant select on public.obrigacao_perfis to authenticated;
create policy obrigacao_perfis_le on public.obrigacao_perfis for select to authenticated
  using (perfil_id in (select id from public.perfis where familia_id = (select privado.minha_familia())));

-- 1) vínculo de cada atividade com a criança dona dela
insert into public.obrigacao_perfis (obrigacao_id, perfil_id)
select id, perfil_id from public.obrigacoes where perfil_id is not null
on conflict do nothing;

-- 2) junta as atividades idênticas da mesma família
create temp table _junta on commit drop as
select id, first_value(id) over (
         partition by familia_id, nome, categoria, icone, exige_aprovacao, ativo, coalesce(descricao, '')
         order by criado_em, id) as fica
  from public.obrigacoes;
delete from _junta where id = fica;

insert into public.obrigacao_perfis (obrigacao_id, perfil_id)
select j.fica, v.perfil_id from _junta j join public.obrigacao_perfis v on v.obrigacao_id = j.id
on conflict do nothing;
update public.registros r set obrigacao_id = j.fica from _junta j where r.obrigacao_id = j.id;
delete from public.obrigacoes o using _junta j where o.id = j.id;

-- 3) a atividade não pertence mais a uma criança só
alter table public.obrigacoes drop column perfil_id;

-- ------------------------------------------------------------- funções
create or replace function privado.obrigacoes_sugeridas(p_familia uuid, p_perfil uuid)
returns void language sql volatile security definer set search_path = '' as $$
  with novas as (
    insert into public.obrigacoes (familia_id, nome, descricao, categoria, icone, exige_aprovacao, ordem) values
      (p_familia, 'Arrumar a cama',                         'Esticar o lençol, ajeitar o travesseiro e deixar a cama bonita.', 'responsabilidade', '🛏️', false, 1),
      (p_familia, 'Guardar os brinquedos',                  'Colocar cada brinquedo no lugar dele quando terminar de brincar.', 'responsabilidade', '🧸', false, 2),
      (p_familia, 'Escovar os dentes',                      'Escovar todos os dentinhos, de manhã e antes de dormir.',         'cuidado',          '🪥', false, 3),
      (p_familia, 'Tomar banho sem reclamar',               'Ir para o banho quando chamarem, sem reclamar.',                  'cuidado',          '🛁', false, 4),
      (p_familia, 'Falar com gentileza, sem brigar',        'Falar com carinho, sem gritar e sem brigar.',                     'convivencia',      '🤝', true,  5),
      (p_familia, 'Fazer o que foi pedido na primeira vez', 'Quando o papai ou a mamãe pedir, fazer logo, sem precisar pedir de novo.', 'obediencia', '👂', true, 6),
      (p_familia, 'Agradecer pela comida',                  'Agradecer a Deus e a quem fez a comida.',                         'gratidao',         '🙏', true,  7),
      (p_familia, 'Pedir desculpa quando errar',            'Quando errar, dizer: me desculpa.',                               'gratidao',         '💛', true,  8)
    returning id
  )
  insert into public.obrigacao_perfis (obrigacao_id, perfil_id) select id, p_perfil from novas
$$;
revoke execute on function privado.obrigacoes_sugeridas(uuid, uuid) from public, anon, authenticated;

-- Nova criança. p_lista: 'todas' (todas as atividades ativas), 'vazia',
-- ou o id de outra criança (mesmas atividades dela).
create or replace function public.salvar_crianca(
  p_token text, p_id uuid, p_nome text, p_avatar text, p_idade int, p_ativo boolean, p_lista text default 'todas'
) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare f uuid; v uuid; origem uuid;
begin
  perform privado.admin(p_token);
  f := privado.minha_familia();
  if char_length(trim(coalesce(p_nome, ''))) not between 1 and 40 then raise exception 'Escreva o nome da criança.'; end if;
  if p_id is null then
    insert into public.perfis (familia_id, tipo, nome, avatar, idade, ordem)
    values (f, 'crianca', trim(p_nome), coalesce(nullif(p_avatar, ''), '🦁'), p_idade,
            coalesce((select max(ordem) + 1 from public.perfis where familia_id = f), 1))
    returning id into v;
    if p_lista in ('todas', 'sugerida') then
      insert into public.obrigacao_perfis (obrigacao_id, perfil_id)
      select id, v from public.obrigacoes where familia_id = f and ativo;
    elsif p_lista ~ '^[0-9a-f-]{36}$' then
      select id into origem from public.perfis where id = p_lista::uuid and familia_id = f and tipo = 'crianca';
      if origem is null then raise exception 'Criança para copiar não encontrada.'; end if;
      insert into public.obrigacao_perfis (obrigacao_id, perfil_id)
      select obrigacao_id, v from public.obrigacao_perfis where perfil_id = origem;
    end if;
  else
    update public.perfis
       set nome = trim(p_nome), avatar = coalesce(nullif(p_avatar, ''), avatar), idade = p_idade, ativo = p_ativo
     where id = p_id and familia_id = f and tipo = 'crianca'
    returning id into v;
    if v is null then raise exception 'Criança não encontrada.'; end if;
    if not p_ativo and not exists (select 1 from public.perfis where familia_id = f and tipo = 'crianca' and ativo) then
      raise exception 'Precisa ficar pelo menos uma criança ativa.';
    end if;
  end if;
  return v;
end $$;

-- Cria/edita uma atividade. p_perfis (opcional): para quais crianças ela vale.
drop function if exists public.salvar_obrigacao(text, uuid, text, text, text, boolean, boolean, text, uuid);
create function public.salvar_obrigacao(
  p_token text, p_id uuid, p_nome text, p_categoria text, p_icone text,
  p_exige_aprovacao boolean, p_ativo boolean, p_descricao text default null, p_perfis uuid[] default null
) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare f uuid; v uuid; d text := nullif(trim(coalesce(p_descricao, '')), '');
begin
  perform privado.admin(p_token);
  f := privado.minha_familia();
  if p_id is null then
    insert into public.obrigacoes (familia_id, nome, descricao, categoria, icone, exige_aprovacao, ativo, ordem)
    values (f, trim(p_nome), d, p_categoria, coalesce(nullif(p_icone, ''), '⭐'), p_exige_aprovacao, p_ativo,
            coalesce((select max(ordem) + 1 from public.obrigacoes where familia_id = f), 1))
    returning id into v;
  else
    update public.obrigacoes
       set nome = trim(p_nome), descricao = d, categoria = p_categoria, icone = coalesce(nullif(p_icone, ''), '⭐'),
           exige_aprovacao = p_exige_aprovacao, ativo = p_ativo
     where id = p_id and familia_id = f
    returning id into v;
    if v is null then raise exception 'Obrigação não encontrada.'; end if;
  end if;
  if p_perfis is not null then
    delete from public.obrigacao_perfis where obrigacao_id = v and not (perfil_id = any(p_perfis));
    insert into public.obrigacao_perfis (obrigacao_id, perfil_id)
    select v, p.id from public.perfis p where p.id = any(p_perfis) and p.familia_id = f and p.tipo = 'crianca'
    on conflict do nothing;
  end if;
  return v;
end $$;

-- Liga ou desliga uma atividade para uma criança (toque rápido no bichinho).
create or replace function public.vincular_obrigacao(p_token text, p_obrigacao uuid, p_perfil uuid, p_ligar boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare f uuid;
begin
  perform privado.admin(p_token);
  f := privado.minha_familia();
  if not exists (select 1 from public.obrigacoes where id = p_obrigacao and familia_id = f) or
     not exists (select 1 from public.perfis where id = p_perfil and familia_id = f and tipo = 'crianca') then
    raise exception 'Obrigação não encontrada.';
  end if;
  if p_ligar then
    insert into public.obrigacao_perfis (obrigacao_id, perfil_id) values (p_obrigacao, p_perfil) on conflict do nothing;
  else
    delete from public.obrigacao_perfis where obrigacao_id = p_obrigacao and perfil_id = p_perfil;
  end if;
end $$;

-- marcar_feita: a atividade precisa estar ligada a esta criança
create or replace function public.marcar_feita(p_perfil uuid, p_obrigacao uuid, p_pin text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare erro text; o public.obrigacoes; r public.registros; v public.versiculos;
begin
  erro := privado.validar_crianca(p_perfil, p_pin);
  if erro is not null then return jsonb_build_object('ok', false, 'erro', erro); end if;

  select o2.* into o from public.obrigacoes o2
    join public.obrigacao_perfis op on op.obrigacao_id = o2.id and op.perfil_id = p_perfil
   where o2.id = p_obrigacao and o2.familia_id = privado.minha_familia() and o2.ativo;
  if not found then return jsonb_build_object('ok', false, 'erro', 'Obrigação não encontrada.'); end if;

  select * into r from public.registros
   where perfil_id = p_perfil and obrigacao_id = p_obrigacao and data = privado.hoje();
  if not found then
    insert into public.registros (perfil_id, obrigacao_id, data, status, versiculo_id, aprovado_em, celebrado)
    values (p_perfil, p_obrigacao, privado.hoje(),
            case when o.exige_aprovacao then 'pendente' else 'aprovado' end,
            privado.sortear_versiculo(p_perfil, o.categoria),
            case when o.exige_aprovacao then null else now() end,
            not o.exige_aprovacao)
    returning * into r;
  end if;

  select * into v from public.versiculos where id = r.versiculo_id;
  return jsonb_build_object('ok', true, 'status', r.status, 'registro', r.id,
    'versiculo', case when r.status = 'aprovado' and v.id is not null
      then jsonb_build_object('texto', v.texto_parafraseado, 'referencia', v.referencia_original) end);
end $$;

create or replace function public.admin_travar(p_token text, p_perfil uuid, p_obrigacao uuid, p_travar boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare a uuid := privado.admin(p_token); f uuid := privado.minha_familia();
begin
  if not exists (select 1 from public.obrigacao_perfis op join public.perfis p on p.id = op.perfil_id
                  where op.obrigacao_id = p_obrigacao and p.id = p_perfil and p.familia_id = f and p.tipo = 'crianca') then
    raise exception 'Registro não encontrado.';
  end if;
  if p_travar then
    insert into public.registros (perfil_id, obrigacao_id, data, status, aprovado_por, aprovado_em, celebrado)
    values (p_perfil, p_obrigacao, privado.hoje(), 'recusado', a, now(), true)
    on conflict (perfil_id, obrigacao_id, data) do update
      set status = 'recusado', aprovado_por = a, aprovado_em = now(), celebrado = true;
  else
    delete from public.registros
     where perfil_id = p_perfil and obrigacao_id = p_obrigacao and data = privado.hoje() and status = 'recusado';
  end if;
end $$;

revoke execute on function public.salvar_obrigacao(text, uuid, text, text, text, boolean, boolean, text, uuid[]),
  public.vincular_obrigacao(text, uuid, uuid, boolean) from public, anon;
grant execute on function public.salvar_obrigacao(text, uuid, text, text, text, boolean, boolean, text, uuid[]),
  public.vincular_obrigacao(text, uuid, uuid, boolean) to authenticated;
