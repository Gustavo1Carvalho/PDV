-- ============================================================================
-- Balcão PDV — convite: criar a conta pelo link já liga a loja
--
-- Antes, quem criava a conta pelo link só entrava na loja na VOLTA do link de
-- confirmação do e-mail. Se essa volta falhasse (endereço não permitido no
-- Supabase, e-mail aberto em outro aparelho), a conta ficava sem loja.
--
-- Agora a regra fica em _aceitar_convite(token, usuário), que o servidor chama
-- logo depois de criar a conta (antes de o e-mail ser confirmado). Para entrar,
-- a pessoa continua precisando confirmar o e-mail; quando entra, a loja já está lá.
-- aceitar_convite(token) continua igual para quem já tem conta (usa o login).
-- ============================================================================

create function public._aceitar_convite(p_token text, p_user uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v      public.convites;
  v_m    public.membros;
  v_loja text;
  v_quem text;
begin
  if p_user is null then
    raise exception 'Entre ou crie sua conta para aceitar o convite.' using errcode = '42501';
  end if;
  select * into v from public.convites
   where token_hash = public._hash_convite(p_token) and length(coalesce(p_token, '')) >= 32
   for update;
  if not found then
    raise exception 'Convite não encontrado. Confira o link com quem mandou.' using errcode = 'P0001';
  end if;
  v_quem := case when v.papel = 'dono' then 'ao Balcão PDV' else 'ao dono da loja' end;
  if v.cancelado_em is not null then
    raise exception 'Este convite foi cancelado. Peça um novo link %.', v_quem using errcode = 'P0001';
  end if;
  if v.aceito_em is not null then
    raise exception 'Este convite já foi usado. Peça um novo link %.', v_quem using errcode = 'P0001';
  end if;
  if v.expira_em <= now() then
    raise exception 'Este convite venceu. Peça um novo link %.', v_quem using errcode = 'P0001';
  end if;
  select nome into v_loja from public.lojas where id = v.loja_id;
  if v.papel = 'dono' and exists (select 1 from public.membros m
                                   where m.loja_id = v.loja_id and m.papel = 'dono' and m.ativo and m.user_id <> p_user) then
    raise exception 'A loja % já tem dono. Fale com o Balcão PDV.', v_loja using errcode = 'P0001';
  end if;

  select * into v_m from public.membros where loja_id = v.loja_id and user_id = p_user for update;
  -- quem já está ativo só muda se o link for de dono (ex.: o gerente vira dono)
  if found and v_m.ativo and (v.papel <> 'dono' or v_m.papel = 'dono') then
    raise exception 'Você já faz parte da loja %.', v_loja using errcode = 'P0001';
  end if;
  if found then
    update public.membros set ativo = true, papel = v.papel where loja_id = v.loja_id and user_id = p_user;
  else
    insert into public.membros (loja_id, user_id, papel) values (v.loja_id, p_user, v.papel);
  end if;

  update public.convites set aceito_em = now(), aceito_por = p_user where id = v.id;
  if v.papel = 'dono' then
    insert into public.assinatura_historico (loja_id, acao, feito_por) values (v.loja_id, 'dono_entrou', p_user);
  end if;
  return v.loja_id;
end;
$$;

/** Quem já tem conta (logado) aceita o convite. */
create or replace function public.aceitar_convite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public._aceitar_convite(p_token, (select auth.uid()));
end;
$$;

revoke execute on function public._aceitar_convite(text, uuid) from public, anon, authenticated;
grant execute on function public._aceitar_convite(text, uuid) to service_role;
