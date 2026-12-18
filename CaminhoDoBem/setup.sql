-- =====================================================================
-- Caminho do Bem · app de obrigações e caráter
-- Setup completo para um projeto Supabase NOVO (não preserva dados).
--
-- Princípios de segurança
--  * O aparelho da família entra uma vez com a conta do responsável
--    (Supabase Auth, e-mail e senha). A troca de perfil acontece dentro do app.
--  * Ninguém grava direto nas tabelas: toda escrita passa por funções (RPC).
--    Por isso a criança, mesmo usando a sessão logada, não consegue se
--    auto-aprovar: aprovar exige um token que só sai com o PIN de 6 dígitos.
--  * PINs ficam só como hash bcrypt e as colunas de hash não são legíveis
--    pela API. Erros de PIN contam tentativas e bloqueiam por 5 minutos.
--  * Funções internas ficam no schema "privado", que a API não expõe.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;
create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;

-- ---------------------------------------------------------------- tabelas
create table public.familias (
  id        uuid primary key default gen_random_uuid(),
  nome      text not null check (char_length(nome) between 1 and 60),
  criado_em timestamptz not null default now()
);

-- Conta(s) do Supabase Auth que abrem esta família no aparelho
create table public.familia_contas (
  user_id    uuid primary key references auth.users on delete cascade,
  familia_id uuid not null references public.familias on delete cascade
);

create table public.perfis (
  id             uuid primary key default gen_random_uuid(),
  familia_id     uuid not null references public.familias on delete cascade,
  tipo           text not null check (tipo in ('crianca', 'pai')),
  nome           text not null check (char_length(nome) between 1 and 40),
  avatar         text not null default '🙂',
  idade          int check (idade between 0 and 120),
  is_admin       boolean not null default false,
  pin_curto_hash text,               -- criança: PIN opcional de 4 dígitos
  pin_longo_hash text,               -- responsável: PIN obrigatório de 6 dígitos
  tem_pin_curto  boolean generated always as (pin_curto_hash is not null) stored,
  ativo          boolean not null default true,
  ordem          int not null default 0,
  criado_em      timestamptz not null default now(),
  check (is_admin = (tipo = 'pai')),
  check (tipo <> 'pai' or pin_longo_hash is not null),
  check (tipo <> 'crianca' or pin_longo_hash is null)
);
create index on public.perfis (familia_id);

create table public.categorias (
  slug  text primary key,
  nome  text not null,
  icone text not null,
  ordem int not null default 0
);

create table public.obrigacoes (
  id              uuid primary key default gen_random_uuid(),
  familia_id      uuid not null references public.familias on delete cascade,
  nome            text not null check (char_length(nome) between 1 and 80),
  categoria       text not null references public.categorias,
  icone           text not null default '⭐',
  exige_aprovacao boolean not null default false,
  ativo           boolean not null default true,
  ordem           int not null default 0,
  criado_em       timestamptz not null default now()
);
create index on public.obrigacoes (familia_id);

create table public.versiculos (
  id                  bigint generated always as identity primary key,
  categoria           text not null references public.categorias,
  texto_parafraseado  text not null,
  referencia_original text not null,
  ativo               boolean not null default true
);

create table public.registros (
  id           uuid primary key default gen_random_uuid(),
  perfil_id    uuid not null references public.perfis on delete cascade,
  obrigacao_id uuid not null references public.obrigacoes on delete cascade,
  data         date not null,
  status       text not null check (status in ('pendente', 'aprovado', 'recusado')),
  versiculo_id bigint references public.versiculos on delete set null,
  marcado_em   timestamptz not null default now(),
  aprovado_por uuid references public.perfis on delete set null,
  aprovado_em  timestamptz,
  celebrado    boolean not null default false,  -- criança já viu a aprovação do responsável
  unique (perfil_id, obrigacao_id, data)
);
create index on public.registros (perfil_id, data);
create index on public.registros (status) where status = 'pendente';

-- Internas (sem acesso pela API)
create table privado.sessoes_admin (
  token_hash text primary key,
  perfil_id  uuid not null references public.perfis on delete cascade,
  expira_em  timestamptz not null
);
create table privado.tentativas_pin (
  chave         text primary key,      -- '<familia>:admin' ou '<perfil>'
  falhas        int not null default 0,
  bloqueado_ate timestamptz
);

-- ---------------------------------------------------------- permissões
revoke all on all tables in schema public from anon, authenticated;
grant select on public.familias, public.obrigacoes, public.categorias, public.versiculos, public.registros
  to authenticated;
-- perfis: tudo menos os hashes de PIN
grant select (id, familia_id, tipo, nome, avatar, idade, is_admin, tem_pin_curto, ativo, ordem, criado_em)
  on public.perfis to authenticated;

alter table public.familias       enable row level security;
alter table public.familia_contas enable row level security;
alter table public.perfis         enable row level security;
alter table public.categorias     enable row level security;
alter table public.obrigacoes     enable row level security;
alter table public.versiculos     enable row level security;
alter table public.registros      enable row level security;

create function privado.minha_familia() returns uuid
language sql stable security definer set search_path = '' as $$
  select familia_id from public.familia_contas where user_id = auth.uid()
$$;
grant usage on schema privado to authenticated;
grant execute on function privado.minha_familia() to authenticated;

create policy familia_le on public.familias for select to authenticated
  using (id = (select privado.minha_familia()));
create policy perfis_le on public.perfis for select to authenticated
  using (familia_id = (select privado.minha_familia()));
create policy obrigacoes_le on public.obrigacoes for select to authenticated
  using (familia_id = (select privado.minha_familia()));
create policy registros_le on public.registros for select to authenticated
  using (perfil_id in (select id from public.perfis where familia_id = (select privado.minha_familia())));
create policy categorias_le on public.categorias for select to authenticated using (true);
create policy versiculos_le on public.versiculos for select to authenticated using (ativo);

-- ------------------------------------------------------ funções internas
create function privado.hoje() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

create function privado.hash_pin(p text) returns text
language sql volatile set search_path = '' as $$
  select extensions.crypt(p, extensions.gen_salt('bf', 8))
$$;

-- Confere um PIN com controle de tentativas. Não levanta exceção (para não
-- desfazer a contagem de falhas): devolve null se ok, ou a mensagem de erro.
create function privado.conferir_pin(p_chave text, p_pin text, p_hashes text[])
returns text language plpgsql volatile security definer set search_path = '' as $$
declare t privado.tentativas_pin; h text;
begin
  select * into t from privado.tentativas_pin where chave = p_chave;
  if t.bloqueado_ate is not null and t.bloqueado_ate > now() then
    return 'Muitas tentativas. Tente de novo em ' ||
           greatest(1, ceil(extract(epoch from t.bloqueado_ate - now()) / 60))::int || ' min.';
  end if;
  if p_pin is not null then
    foreach h in array p_hashes loop
      if h is not null and extensions.crypt(p_pin, h) = h then
        delete from privado.tentativas_pin where chave = p_chave;
        return null;
      end if;
    end loop;
  end if;
  insert into privado.tentativas_pin as x (chave, falhas) values (p_chave, 1)
  on conflict (chave) do update
    set falhas = case when x.falhas + 1 >= 5 then 0 else x.falhas + 1 end,
        bloqueado_ate = case when x.falhas + 1 >= 5 then now() + interval '5 minutes' else null end;
  return 'PIN incorreto.';
end $$;

-- Valida a criança (e o PIN curto, se ela tiver). Null = ok; senão, o erro.
create function privado.validar_crianca(p_perfil uuid, p_pin text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare p public.perfis;
begin
  select * into p from public.perfis
   where id = p_perfil and familia_id = privado.minha_familia() and tipo = 'crianca' and ativo;
  if not found then return 'Perfil não encontrado.'; end if;
  if p.pin_curto_hash is null then return null; end if;
  return privado.conferir_pin(p.id::text, p_pin, array[p.pin_curto_hash]);
end $$;

-- Devolve o perfil do responsável dono do token (e renova a validade).
create function privado.admin(p_token text) returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare v uuid;
begin
  update privado.sessoes_admin s set expira_em = now() + interval '15 minutes'
   where s.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
     and s.expira_em > now()
     and s.perfil_id in (select id from public.perfis
                          where familia_id = privado.minha_familia() and is_admin and ativo)
  returning s.perfil_id into v;
  if v is null then raise exception 'Sessão do responsável expirou. Entre de novo.'; end if;
  return v;
end $$;

create function privado.sortear_versiculo(p_perfil uuid, p_categoria text) returns bigint
language sql volatile security definer set search_path = '' as $$
  -- Evita repetir o último versículo que esta criança viu nesta categoria
  with ultimo as (
    select r.versiculo_id from public.registros r
      join public.obrigacoes o on o.id = r.obrigacao_id
     where r.perfil_id = p_perfil and o.categoria = p_categoria and r.versiculo_id is not null
     order by r.marcado_em desc limit 1
  )
  select v.id from public.versiculos v
   where v.categoria = p_categoria and v.ativo
   order by (v.id = (select versiculo_id from ultimo)) nulls first, random()
   limit 1
$$;

-- ---------------------------------------------------------- funções (API)
-- Primeiro uso: cria família, responsável, criança e obrigações sugeridas.
create function public.criar_familia(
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

  insert into public.obrigacoes (familia_id, nome, categoria, icone, exige_aprovacao, ordem) values
    (f, 'Arrumar a cama',                          'responsabilidade', '🛏️', false, 1),
    (f, 'Guardar os brinquedos',                   'responsabilidade', '🧸', false, 2),
    (f, 'Escovar os dentes',                       'cuidado',          '🪥', false, 3),
    (f, 'Tomar banho sem reclamar',                'cuidado',          '🛁', false, 4),
    (f, 'Falar com gentileza, sem brigar',         'convivencia',      '🤝', true,  5),
    (f, 'Fazer o que foi pedido na primeira vez',  'obediencia',       '👂', true,  6),
    (f, 'Agradecer pela comida',                   'gratidao',         '🙏', true,  7),
    (f, 'Pedir desculpa quando errar',             'gratidao',         '💛', true,  8);
  return f;
end $$;

-- Criança marca uma obrigação de hoje como feita.
create function public.marcar_feita(p_perfil uuid, p_obrigacao uuid, p_pin text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare erro text; o public.obrigacoes; r public.registros; v public.versiculos;
begin
  erro := privado.validar_crianca(p_perfil, p_pin);
  if erro is not null then return jsonb_build_object('ok', false, 'erro', erro); end if;

  select * into o from public.obrigacoes
   where id = p_obrigacao and familia_id = privado.minha_familia() and ativo;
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

-- Criança desfaz uma marcação de hoje (só se ainda não passou pelo responsável).
create function public.desmarcar(p_perfil uuid, p_obrigacao uuid, p_pin text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare erro text;
begin
  erro := privado.validar_crianca(p_perfil, p_pin);
  if erro is not null then return jsonb_build_object('ok', false, 'erro', erro); end if;
  delete from public.registros r using public.obrigacoes o
   where r.obrigacao_id = o.id and r.perfil_id = p_perfil and r.obrigacao_id = p_obrigacao
     and r.data = privado.hoje()
     and (r.status = 'pendente' or (r.status = 'aprovado' and not o.exige_aprovacao));
  return jsonb_build_object('ok', true);
end $$;

-- Criança viu a comemoração das aprovações do responsável.
create function public.marcar_celebrado(p_perfil uuid, p_registros uuid[])
returns void language sql volatile security definer set search_path = '' as $$
  update public.registros set celebrado = true
   where id = any(p_registros) and perfil_id = p_perfil
     and perfil_id in (select id from public.perfis where familia_id = privado.minha_familia())
$$;

-- Criança com PIN curto: confere ao entrar no perfil.
create function public.entrar_crianca(p_perfil uuid, p_pin text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare erro text;
begin
  erro := privado.validar_crianca(p_perfil, p_pin);
  return jsonb_build_object('ok', erro is null, 'erro', erro);
end $$;

-- Modo responsável: PIN de 6 dígitos -> token de sessão (15 min, renovado a cada uso).
create function public.entrar_admin(p_pin text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare f uuid := privado.minha_familia(); erro text; p public.perfis; tk text;
begin
  if f is null then return jsonb_build_object('ok', false, 'erro', 'Família não encontrada.'); end if;
  erro := privado.conferir_pin(f::text || ':admin', p_pin,
            array(select pin_longo_hash from public.perfis where familia_id = f and is_admin and ativo));
  if erro is not null then return jsonb_build_object('ok', false, 'erro', erro); end if;

  select * into p from public.perfis
   where familia_id = f and is_admin and ativo and extensions.crypt(p_pin, pin_longo_hash) = pin_longo_hash
   limit 1;
  delete from privado.sessoes_admin where expira_em < now();
  tk := encode(extensions.gen_random_bytes(24), 'hex');
  insert into privado.sessoes_admin (token_hash, perfil_id, expira_em)
       values (encode(extensions.digest(tk, 'sha256'), 'hex'), p.id, now() + interval '15 minutes');
  return jsonb_build_object('ok', true, 'token', tk, 'perfil', p.id, 'nome', p.nome);
end $$;

create function public.sair_admin(p_token text) returns void
language sql volatile security definer set search_path = '' as $$
  delete from privado.sessoes_admin
   where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
$$;

-- Fila de pendentes + decisões de hoje.
create function public.admin_fila(p_token text)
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
      select jsonb_agg(jsonb_build_object('id', r.id, 'status', r.status, 'exige_aprovacao', o.exige_aprovacao,
               'perfil', p.nome, 'avatar', p.avatar, 'obrigacao', o.nome, 'icone', o.icone)
             order by r.marcado_em desc)
        from public.registros r join public.perfis p on p.id = r.perfil_id
        join public.obrigacoes o on o.id = r.obrigacao_id
       where p.familia_id = f and r.data = privado.hoje() and r.status <> 'pendente'), '[]'::jsonb));
end $$;

-- Aprovar ou recusar (também serve para mudar uma decisão já tomada).
create function public.decidir(p_token text, p_registro uuid, p_aprovar boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare a uuid := privado.admin(p_token);
begin
  update public.registros r
     set status = case when p_aprovar then 'aprovado' else 'recusado' end,
         aprovado_por = a, aprovado_em = now(), celebrado = not p_aprovar
   where r.id = p_registro
     and r.perfil_id in (select id from public.perfis where familia_id = privado.minha_familia());
  if not found then raise exception 'Registro não encontrado.'; end if;
end $$;

-- Cria ou altera uma obrigação.
create function public.salvar_obrigacao(
  p_token text, p_id uuid, p_nome text, p_categoria text, p_icone text,
  p_exige_aprovacao boolean, p_ativo boolean
) returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare f uuid; v uuid;
begin
  perform privado.admin(p_token);
  f := privado.minha_familia();
  if p_id is null then
    insert into public.obrigacoes (familia_id, nome, categoria, icone, exige_aprovacao, ativo, ordem)
    values (f, trim(p_nome), p_categoria, coalesce(nullif(p_icone, ''), '⭐'), p_exige_aprovacao, p_ativo,
            coalesce((select max(ordem) + 1 from public.obrigacoes where familia_id = f), 1))
    returning id into v;
  else
    update public.obrigacoes
       set nome = trim(p_nome), categoria = p_categoria, icone = coalesce(nullif(p_icone, ''), '⭐'),
           exige_aprovacao = p_exige_aprovacao, ativo = p_ativo
     where id = p_id and familia_id = f
    returning id into v;
    if v is null then raise exception 'Obrigação não encontrada.'; end if;
  end if;
  return v;
end $$;

create function public.trocar_pin_admin(p_token text, p_novo text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare a uuid := privado.admin(p_token);
begin
  if p_novo !~ '^\d{6}$' then raise exception 'O PIN precisa ter 6 dígitos.'; end if;
  update public.perfis set pin_longo_hash = privado.hash_pin(p_novo) where id = a;
end $$;

-- PIN curto da criança: 4 dígitos, ou null para remover.
create function public.definir_pin_crianca(p_token text, p_perfil uuid, p_pin text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform privado.admin(p_token);
  if p_pin is not null and p_pin !~ '^\d{4}$' then raise exception 'O PIN da criança precisa ter 4 dígitos.'; end if;
  update public.perfis set pin_curto_hash = case when p_pin is null then null else privado.hash_pin(p_pin) end
   where id = p_perfil and tipo = 'crianca' and familia_id = privado.minha_familia();
  delete from privado.tentativas_pin where chave = p_perfil::text;
end $$;

-- Só a API autenticada chama as funções públicas; anon não chama nada.
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.criar_familia(text, text, text, text, text, int),
  public.marcar_feita(uuid, uuid, text), public.desmarcar(uuid, uuid, text),
  public.marcar_celebrado(uuid, uuid[]), public.entrar_crianca(uuid, text),
  public.entrar_admin(text), public.sair_admin(text), public.admin_fila(text),
  public.decidir(text, uuid, boolean),
  public.salvar_obrigacao(text, uuid, text, text, text, boolean, boolean),
  public.trocar_pin_admin(text, text), public.definir_pin_crianca(text, uuid, text)
to authenticated;
revoke execute on all functions in schema privado from public, anon;
grant execute on function privado.minha_familia() to authenticated;
