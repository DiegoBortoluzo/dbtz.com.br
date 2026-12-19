-- Caminho do Bem — migração 7: o responsável muda o próprio nome.
create or replace function public.renomear_responsavel(p_token text, p_nome text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare eu uuid := privado.admin(p_token); n text := trim(coalesce(p_nome, ''));
begin
  if char_length(n) not between 1 and 40 then raise exception 'Escreva o nome (até 40 letras).'; end if;
  update public.perfis set nome = n where id = eu and tipo = 'pai';
  return n;
end $$;
revoke execute on function public.renomear_responsavel(text, text) from public, anon;
grant execute on function public.renomear_responsavel(text, text) to authenticated;
