-- Caminho do Bem — migração 3: mais de uma criança, cada uma com a sua lista.
-- obrigacoes.perfil_id: cada obrigação pertence a uma criança.

alter table public.obrigacoes add column if not exists perfil_id uuid references public.perfis on delete cascade;

-- Obrigações que já existem ficam com a primeira criança da família
update public.obrigacoes o
   set perfil_id = (select p.id from public.perfis p
                     where p.familia_id = o.familia_id and p.tipo = 'crianca'
                     order by p.ordem, p.criado_em limit 1)
 where o.perfil_id is null;
alter table public.obrigacoes alter column perfil_id set not null;
create index if not exists obrigacoes_perfil_idx on public.obrigacoes (perfil_id);

-- Lista sugerida para uma criança
create or replace function privado.obrigacoes_sugeridas(p_familia uuid, p_perfil uuid)
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.obrigacoes (familia_id, perfil_id, nome, descricao, categoria, icone, exige_aprovacao, ordem) values
    (p_familia, p_perfil, 'Arrumar a cama',                         'Esticar o lençol, ajeitar o travesseiro e deixar a cama bonita.', 'responsabilidade', '🛏️', false, 1),
    (p_familia, p_perfil, 'Guardar os brinquedos',                  'Colocar cada brinquedo no lugar dele quando terminar de brincar.', 'responsabilidade', '🧸', false, 2),
    (p_familia, p_perfil, 'Escovar os dentes',                      'Escovar todos os dentinhos, de manhã e antes de dormir.',         'cuidado',          '🪥', false, 3),
    (p_familia, p_perfil, 'Tomar banho sem reclamar',               'Ir para o banho quando chamarem, sem reclamar.',                  'cuidado',          '🛁', false, 4),
    (p_familia, p_perfil, 'Falar com gentileza, sem brigar',        'Falar com carinho, sem gritar e sem brigar.',                     'convivencia',      '🤝', true,  5),
    (p_familia, p_perfil, 'Fazer o que foi pedido na primeira vez', 'Quando o papai ou a mamãe pedir, fazer logo, sem precisar pedir de novo.', 'obediencia', '👂', true, 6),
    (p_familia, p_perfil, 'Agradecer pela comida',                  'Agradecer a Deus e a quem fez a comida.',                         'gratidao',         '🙏', true,  7),
    (p_familia, p_perfil, 'Pedir desculpa quando errar',            'Quando errar, dizer: me desculpa.',                               'gratidao',         '💛', true,  8)
$$;
revoke execute on function privado.obrigacoes_sugeridas(uuid, uuid) from public, anon, authenticated;

create or replace function public.criar_familia(
  p_nome_familia text, p_nome_pai text, p_pin_pai text,
  p_nome_crianca text, p_avatar text, p_idade int
) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare f uuid; k uuid;
begin
  if auth.uid() is null then raise exception 'Entre com a conta primeiro.'; end if;
  if exists (select 1 from public.familia_contas where user_id = auth.uid()) then
    raise exception 'Esta conta já tem uma família.';
  end if;
  if p_pin_pai !~ '^\d{6}$' then raise exception 'O PIN do responsável precisa ter 6 dígitos.'; end if;

  insert into public.familias (nome) values (trim(p_nome_familia)) returning id into f;
  insert into public.familia_contas (user_id, familia_id) values (auth.uid(), f);
  insert into public.perfis (familia_id, tipo, nome, avatar, is_admin, pin_longo_hash)
       values (f, 'pai', trim(p_nome_pai), '🔒', true, privado.hash_pin(p_pin_pai));
  insert into public.perfis (familia_id, tipo, nome, avatar, idade)
       values (f, 'crianca', trim(p_nome_crianca), coalesce(nullif(p_avatar, ''), '🦁'), p_idade)
    returning id into k;
  perform privado.obrigacoes_sugeridas(f, k);
  return f;
end $$;

-- Responsável cria ou edita uma criança.
-- p_lista (só ao criar): 'sugerida', 'vazia' ou o id de outra criança para copiar a lista dela.
create or replace function public.salvar_crianca(
  p_token text, p_id uuid, p_nome text, p_avatar text, p_idade int, p_ativo boolean, p_lista text default 'sugerida'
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
    if p_lista = 'sugerida' then
      perform privado.obrigacoes_sugeridas(f, v);
    elsif p_lista ~ '^[0-9a-f-]{36}$' then
      select id into origem from public.perfis where id = p_lista::uuid and familia_id = f and tipo = 'crianca';
      if origem is null then raise exception 'Criança para copiar não encontrada.'; end if;
      insert into public.obrigacoes (familia_id, perfil_id, nome, descricao, categoria, icone, exige_aprovacao, ativo, ordem)
      select f, v, nome, descricao, categoria, icone, exige_aprovacao, ativo, ordem
        from public.obrigacoes where perfil_id = origem;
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

-- salvar_obrigacao ganha p_perfil (de qual criança é a obrigação)
drop function if exists public.salvar_obrigacao(text, uuid, text, text, text, boolean, boolean, text);
create function public.salvar_obrigacao(
  p_token text, p_id uuid, p_nome text, p_categoria text, p_icone text,
  p_exige_aprovacao boolean, p_ativo boolean, p_descricao text default null, p_perfil uuid default null
) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare f uuid; v uuid; d text := nullif(trim(coalesce(p_descricao, '')), '');
begin
  perform privado.admin(p_token);
  f := privado.minha_familia();
  if p_perfil is not null and not exists
     (select 1 from public.perfis where id = p_perfil and familia_id = f and tipo = 'crianca') then
    raise exception 'Criança não encontrada.';
  end if;
  if p_id is null then
    if p_perfil is null then raise exception 'Escolha a criança.'; end if;
    insert into public.obrigacoes (familia_id, perfil_id, nome, descricao, categoria, icone, exige_aprovacao, ativo, ordem)
    values (f, p_perfil, trim(p_nome), d, p_categoria, coalesce(nullif(p_icone, ''), '⭐'), p_exige_aprovacao, p_ativo,
            coalesce((select max(ordem) + 1 from public.obrigacoes where perfil_id = p_perfil), 1))
    returning id into v;
  else
    update public.obrigacoes
       set nome = trim(p_nome), descricao = d, categoria = p_categoria, icone = coalesce(nullif(p_icone, ''), '⭐'),
           exige_aprovacao = p_exige_aprovacao, ativo = p_ativo
     where id = p_id and familia_id = f
    returning id into v;
    if v is null then raise exception 'Obrigação não encontrada.'; end if;
  end if;
  return v;
end $$;

-- marcar_feita: a obrigação precisa ser desta criança
create or replace function public.marcar_feita(p_perfil uuid, p_obrigacao uuid, p_pin text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare erro text; o public.obrigacoes; r public.registros; v public.versiculos;
begin
  erro := privado.validar_crianca(p_perfil, p_pin);
  if erro is not null then return jsonb_build_object('ok', false, 'erro', erro); end if;

  select * into o from public.obrigacoes
   where id = p_obrigacao and perfil_id = p_perfil and familia_id = privado.minha_familia() and ativo;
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

-- admin_travar: a obrigação precisa ser da criança indicada
create or replace function public.admin_travar(p_token text, p_perfil uuid, p_obrigacao uuid, p_travar boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare a uuid := privado.admin(p_token); f uuid := privado.minha_familia();
begin
  if not exists (select 1 from public.obrigacoes o join public.perfis p on p.id = o.perfil_id
                  where o.id = p_obrigacao and p.id = p_perfil and p.familia_id = f and p.tipo = 'crianca') then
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

revoke execute on function public.salvar_obrigacao(text, uuid, text, text, text, boolean, boolean, text, uuid),
  public.salvar_crianca(text, uuid, text, text, int, boolean, text) from public, anon;
grant execute on function public.salvar_obrigacao(text, uuid, text, text, text, boolean, boolean, text, uuid),
  public.salvar_crianca(text, uuid, text, text, int, boolean, text) to authenticated;
