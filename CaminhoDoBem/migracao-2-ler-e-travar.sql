-- Caminho do Bem — migração 2
-- 1) obrigacoes.descricao: explicação curta lida para a criança antes de marcar.
-- 2) admin_travar: o responsável marca "não fez hoje" (trava) ou destrava.
-- 3) admin_fila.hoje passa a trazer perfil_id/obrigacao_id e os pendentes de hoje.

alter table public.obrigacoes add column if not exists descricao text
  check (descricao is null or char_length(descricao) <= 200);

-- Descrições das obrigações sugeridas (só onde ainda não há texto)
update public.obrigacoes o set descricao = d.txt
  from (values
    ('Arrumar a cama',                         'Esticar o lençol, ajeitar o travesseiro e deixar a cama bonita.'),
    ('Guardar os brinquedos',                  'Colocar cada brinquedo no lugar dele quando terminar de brincar.'),
    ('Escovar os dentes',                      'Escovar todos os dentinhos, de manhã e antes de dormir.'),
    ('Tomar banho sem reclamar',               'Ir para o banho quando chamarem, sem reclamar.'),
    ('Falar com gentileza, sem brigar',        'Falar com carinho, sem gritar e sem brigar.'),
    ('Fazer o que foi pedido na primeira vez', 'Quando o papai ou a mamãe pedir, fazer logo, sem precisar pedir de novo.'),
    ('Agradecer pela comida',                  'Agradecer a Deus e a quem fez a comida.'),
    ('Pedir desculpa quando errar',            'Quando errar, dizer: me desculpa.')
  ) as d(nome, txt)
 where o.nome = d.nome and o.descricao is null;

-- Família nova já nasce com as descrições
create or replace function public.criar_familia(
  p_nome_familia text, p_nome_pai text, p_pin_pai text,
  p_nome_crianca text, p_avatar text, p_idade int
) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare f uuid;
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
       values (f, 'crianca', trim(p_nome_crianca), coalesce(nullif(p_avatar, ''), '🦁'), p_idade);

  insert into public.obrigacoes (familia_id, nome, descricao, categoria, icone, exige_aprovacao, ordem) values
    (f, 'Arrumar a cama',                         'Esticar o lençol, ajeitar o travesseiro e deixar a cama bonita.', 'responsabilidade', '🛏️', false, 1),
    (f, 'Guardar os brinquedos',                  'Colocar cada brinquedo no lugar dele quando terminar de brincar.', 'responsabilidade', '🧸', false, 2),
    (f, 'Escovar os dentes',                      'Escovar todos os dentinhos, de manhã e antes de dormir.',         'cuidado',          '🪥', false, 3),
    (f, 'Tomar banho sem reclamar',               'Ir para o banho quando chamarem, sem reclamar.',                  'cuidado',          '🛁', false, 4),
    (f, 'Falar com gentileza, sem brigar',        'Falar com carinho, sem gritar e sem brigar.',                     'convivencia',      '🤝', true,  5),
    (f, 'Fazer o que foi pedido na primeira vez', 'Quando o papai ou a mamãe pedir, fazer logo, sem precisar pedir de novo.', 'obediencia', '👂', true, 6),
    (f, 'Agradecer pela comida',                  'Agradecer a Deus e a quem fez a comida.',                         'gratidao',         '🙏', true,  7),
    (f, 'Pedir desculpa quando errar',            'Quando errar, dizer: me desculpa.',                               'gratidao',         '💛', true,  8);
  return f;
end $$;

-- salvar_obrigacao ganha p_descricao
drop function if exists public.salvar_obrigacao(text, uuid, text, text, text, boolean, boolean);
create function public.salvar_obrigacao(
  p_token text, p_id uuid, p_nome text, p_categoria text, p_icone text,
  p_exige_aprovacao boolean, p_ativo boolean, p_descricao text default null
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
  return v;
end $$;

-- Responsável: "não fez hoje" (trava a obrigação para a criança) ou destrava.
create or replace function public.admin_travar(p_token text, p_perfil uuid, p_obrigacao uuid, p_travar boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare a uuid := privado.admin(p_token); f uuid := privado.minha_familia();
begin
  if not exists (select 1 from public.perfis where id = p_perfil and familia_id = f and tipo = 'crianca') or
     not exists (select 1 from public.obrigacoes where id = p_obrigacao and familia_id = f) then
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

-- admin_fila: "hoje" com todos os status de hoje e os ids para montar a grade
create or replace function public.admin_fila(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare f uuid;
begin
  perform privado.admin(p_token);
  f := privado.minha_familia();
  return jsonb_build_object(
    'pendentes', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'data', r.data, 'marcado_em', r.marcado_em,
               'perfil', p.nome, 'avatar', p.avatar, 'obrigacao', o.nome, 'icone', o.icone)
             order by r.marcado_em)
        from public.registros r join public.perfis p on p.id = r.perfil_id
        join public.obrigacoes o on o.id = r.obrigacao_id
       where p.familia_id = f and r.status = 'pendente'), '[]'::jsonb),
    'hoje', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'perfil_id', r.perfil_id,
               'obrigacao_id', r.obrigacao_id))
        from public.registros r join public.perfis p on p.id = r.perfil_id
       where p.familia_id = f and r.data = privado.hoje()), '[]'::jsonb));
end $$;

revoke execute on function public.salvar_obrigacao(text, uuid, text, text, text, boolean, boolean, text),
  public.admin_travar(text, uuid, uuid, boolean) from public, anon;
grant execute on function public.salvar_obrigacao(text, uuid, text, text, text, boolean, boolean, text),
  public.admin_travar(text, uuid, uuid, boolean) to authenticated;
