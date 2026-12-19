-- Caminho do Bem — migração 6: mais de um responsável (outro e-mail) com os mesmos acessos.
-- O responsável convida (nome + e-mail) e recebe um código de 6 dígitos para passar à pessoa.
-- A conta nova é criada pela função "caminho-conta" (servidor), que confere o código;
-- depois de entrar, a pessoa conclui com aceitar_convite (código + PIN dela).

alter table public.perfis add column if not exists user_id uuid references auth.users on delete set null;
create unique index if not exists perfis_user_idx on public.perfis (user_id) where user_id is not null;

-- O responsável que já existe fica ligado à conta da família
update public.perfis p set user_id = (select c.user_id from public.familia_contas c where c.familia_id = p.familia_id limit 1)
 where p.tipo = 'pai' and p.user_id is null
   and (select count(*) from public.familia_contas c where c.familia_id = p.familia_id) = 1;

create table if not exists privado.convites (
  id          uuid primary key default gen_random_uuid(),
  familia_id  uuid not null references public.familias on delete cascade,
  nome        text not null,
  email       text not null,
  codigo_hash text not null,
  criado_por  uuid references public.perfis on delete set null,
  criado_em   timestamptz not null default now(),
  expira_em   timestamptz not null default now() + interval '7 days',
  tentativas  int not null default 0,
  usado_em    timestamptz
);
create index if not exists convites_email_idx on privado.convites (lower(email));

-- ------------------------------------------------ responsável (com token)
create or replace function public.admin_responsaveis(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare eu uuid := privado.admin(p_token); f uuid := privado.minha_familia();
begin
  return jsonb_build_object(
    'responsaveis', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'eu', p.id = eu,
                       'email', u.email) order by p.criado_em)
        from public.perfis p left join auth.users u on u.id = p.user_id
       where p.familia_id = f and p.tipo = 'pai' and p.ativo), '[]'::jsonb),
    'convites', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'email', c.email,
                       'expira_em', c.expira_em, 'bloqueado', c.tentativas >= 5) order by c.criado_em)
        from privado.convites c
       where c.familia_id = f and c.usado_em is null and c.expira_em > now()), '[]'::jsonb));
end $$;

-- Cria o convite e devolve o código (só aparece esta vez; no banco fica o hash).
create or replace function public.convidar_responsavel(p_token text, p_nome text, p_email text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare eu uuid := privado.admin(p_token); f uuid := privado.minha_familia(); e text := lower(trim(p_email)); cod text;
begin
  if char_length(trim(coalesce(p_nome, ''))) not between 1 and 40 then raise exception 'Escreva o nome.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail inválido.'; end if;
  if exists (select 1 from public.perfis p join auth.users u on u.id = p.user_id
              where p.familia_id = f and p.ativo and lower(u.email) = e) then
    raise exception 'Esse e-mail já é responsável desta família.';
  end if;
  delete from privado.convites where familia_id = f and lower(email) = e and usado_em is null;
  cod := lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
  insert into privado.convites (familia_id, nome, email, codigo_hash, criado_por)
  values (f, trim(p_nome), e, privado.hash_pin(cod), eu);
  return jsonb_build_object('codigo', cod);
end $$;

create or replace function public.cancelar_convite(p_token text, p_convite uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform privado.admin(p_token);
  delete from privado.convites where id = p_convite and familia_id = privado.minha_familia() and usado_em is null;
end $$;

-- Tira o acesso de outro responsável (a conta deixa de abrir a família).
create or replace function public.remover_responsavel(p_token text, p_perfil uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare eu uuid := privado.admin(p_token); f uuid := privado.minha_familia(); u uuid;
begin
  if p_perfil = eu then raise exception 'Você não pode remover a si mesmo.'; end if;
  update public.perfis set ativo = false
   where id = p_perfil and familia_id = f and tipo = 'pai' and ativo
  returning user_id into u;
  if not found then raise exception 'Responsável não encontrado.'; end if;
  if u is not null then
    delete from public.familia_contas where user_id = u and familia_id = f;
    update public.perfis set user_id = null where id = p_perfil;
  end if;
  delete from privado.sessoes_admin where perfil_id = p_perfil;
end $$;

-- ------------------------------------------------ conta nova (logada, sem família)
-- Há convite para o meu e-mail?
create or replace function public.meu_convite()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('tem', exists (
    select 1 from privado.convites c
     where lower(c.email) = lower(auth.jwt() ->> 'email') and c.usado_em is null and c.expira_em > now() and c.tentativas < 5))
$$;

-- Conclui o convite: confere o código, liga a conta à família e cria o perfil com o PIN.
create or replace function public.aceitar_convite(p_codigo text, p_pin text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare c privado.convites; e text := lower(auth.jwt() ->> 'email');
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'erro', 'Entre com a conta primeiro.'); end if;
  if exists (select 1 from public.familia_contas where user_id = auth.uid()) then
    return jsonb_build_object('ok', false, 'erro', 'Esta conta já tem uma família.');
  end if;
  if coalesce(p_pin, '') !~ '^\d{6}$' then return jsonb_build_object('ok', false, 'erro', 'O PIN precisa ter 6 números.'); end if;
  select * into c from privado.convites
   where lower(email) = e and usado_em is null and expira_em > now() and tentativas < 5
   order by criado_em desc limit 1;
  if not found then return jsonb_build_object('ok', false, 'erro', 'Convite não encontrado ou vencido.'); end if;
  if extensions.crypt(coalesce(p_codigo, ''), c.codigo_hash) <> c.codigo_hash then
    update privado.convites set tentativas = tentativas + 1 where id = c.id;
    return jsonb_build_object('ok', false, 'erro', 'Código incorreto.');
  end if;
  insert into public.familia_contas (user_id, familia_id) values (auth.uid(), c.familia_id);
  insert into public.perfis (familia_id, tipo, nome, avatar, is_admin, pin_longo_hash, user_id, ordem)
  values (c.familia_id, 'pai', c.nome, '🔒', true, privado.hash_pin(p_pin), auth.uid(), 0);
  update privado.convites set usado_em = now() where id = c.id;
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------ só para a função do servidor (service_role)
-- Estado do e-mail na tela de login: existe / convidado / novo
create or replace function public.conta_status(p_email text)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from auth.users where lower(email) = lower(trim(p_email))) then 'existe'
    when exists (select 1 from privado.convites where lower(email) = lower(trim(p_email))
                  and usado_em is null and expira_em > now() and tentativas < 5) then 'convidado'
    else 'novo' end
$$;

-- Confere o código antes de criar a conta (conta tentativas; 5 erros invalidam o convite).
create or replace function public.convite_conferir(p_email text, p_codigo text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare c privado.convites;
begin
  select * into c from privado.convites
   where lower(email) = lower(trim(p_email)) and usado_em is null and expira_em > now() and tentativas < 5
   order by criado_em desc limit 1;
  if not found then return 'Convite não encontrado ou vencido. Peça um novo convite.'; end if;
  if extensions.crypt(coalesce(p_codigo, ''), c.codigo_hash) <> c.codigo_hash then
    update privado.convites set tentativas = tentativas + 1 where id = c.id;
    return case when c.tentativas + 1 >= 5 then 'Código errado muitas vezes. Peça um novo convite.' else 'Código incorreto.' end;
  end if;
  return null;
end $$;

revoke execute on function public.conta_status(text), public.convite_conferir(text, text) from public, anon, authenticated;
grant execute on function public.conta_status(text), public.convite_conferir(text, text) to service_role;

revoke execute on function public.admin_responsaveis(text), public.convidar_responsavel(text, text, text),
  public.cancelar_convite(text, uuid), public.remover_responsavel(text, uuid),
  public.meu_convite(), public.aceitar_convite(text, text) from public, anon;
grant execute on function public.admin_responsaveis(text), public.convidar_responsavel(text, text, text),
  public.cancelar_convite(text, uuid), public.remover_responsavel(text, uuid),
  public.meu_convite(), public.aceitar_convite(text, text) to authenticated;
