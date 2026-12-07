-- Etapa 3D (ajuste): quem teve o acesso desativado e não tem outra loja vê
-- uma explicação ("Seu acesso à X foi desativado") em vez de cair direto na
-- criação de loja. O RLS esconde lojas em que a pessoa não está ativa, por
-- isso esta função devolve só os NOMES dessas lojas, e só para a própria pessoa.

create function public.meus_acessos_desativados()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(l.nome order by l.nome), '[]'::jsonb)
    from public.membros m
    join public.lojas l on l.id = m.loja_id
   where m.user_id = (select auth.uid())
     and not m.ativo;
$$;

revoke execute on function public.meus_acessos_desativados() from public, anon;
grant execute on function public.meus_acessos_desativados() to authenticated;
