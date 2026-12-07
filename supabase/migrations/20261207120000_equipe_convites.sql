-- ════════════════════════════════════════════════════════════════════════════
-- Etapa 3D: equipe e convites
--
-- • Convite por LINK (o dono manda pelo WhatsApp), com o papel escolhido.
--   O banco guarda só o hash do código do link: quem lê a tabela não consegue
--   montar o link. Vale 7 dias, uma vez só, e o dono pode cancelar.
-- • Quem abre o link vê a loja e o papel (ver_convite, inclusive sem login);
--   depois de entrar ou criar a conta, aceita (aceitar_convite).
-- • Equipe: o dono muda o papel (operador ↔ gerente) e desativa ou reativa o
--   acesso. Ninguém mexe em si mesmo nem no dono. Desativado perde o acesso na
--   hora (minhas_lojas/meu_papel já ignoram membro inativo).
-- ════════════════════════════════════════════════════════════════════════════

-- ── Convites: por link em vez de e-mail ──────────────────────────────────────
alter table public.convites
  alter column email drop not null,
  add column nome          text check (char_length(btrim(nome)) between 1 and 60),
  add column telefone      text check (telefone ~ '^\d{10,11}$'),
  add column token_hash    text unique,
  add column aceito_por    uuid references auth.users (id) on delete set null,
  add column cancelado_em  timestamptz;
comment on column public.convites.token_hash is 'sha256 (hex) do código do link. O código em si nunca é guardado.';

-- Só o dono lê; escrever, só pelas funções.
drop policy convites_all on public.convites;
create policy convites_select on public.convites for select to authenticated
  using (loja_id in (select public.minhas_lojas('dono')));
revoke insert, update, delete on public.convites from authenticated, anon;

-- Membros: só pelas funções (o dono mudava papel direto pela API).
drop policy membros_insert on public.membros;
drop policy membros_update on public.membros;
drop policy membros_delete on public.membros;
revoke insert, update, delete on public.membros from authenticated, anon;

/** sha256 em hexadecimal do código do convite. */
create function public._hash_convite(p_token text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
$$;

/**
 * Cria um convite (só o dono). Devolve o código do link UMA vez: o banco só
 * guarda o hash. Papel: operador ou gerente.
 */
create function public.criar_convite(p_loja uuid, p_papel public.papel, p_nome text default null, p_telefone text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_token text;
  v_nome  text := nullif(btrim(regexp_replace(coalesce(p_nome, ''), '\s+', ' ', 'g')), '');
  v_tel   text := nullif(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'), '');
  v_id    uuid;
  v_expira timestamptz := now() + interval '7 days';
begin
  if public.meu_papel(p_loja) is distinct from 'dono' then
    raise exception 'Só o dono convida pessoas para a equipe.' using errcode = '42501';
  end if;
  perform public._exigir_loja_operante(p_loja);
  if p_papel is null or p_papel = 'dono' then
    raise exception 'Escolha o papel: operador ou gerente.' using errcode = 'P0001';
  end if;
  if char_length(v_nome) > 60 then
    raise exception 'Nome muito longo (até 60 letras).' using errcode = 'P0001';
  end if;
  if v_tel is not null and v_tel !~ '^[0-9]{10,11}$' then
    raise exception 'Telefone inválido. Use DDD + número.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.convites c
       where c.loja_id = p_loja and c.aceito_em is null and c.cancelado_em is null and c.expira_em > now()) >= 20 then
    raise exception 'Há convites demais esperando resposta. Cancele os que não vai usar.' using errcode = 'P0001';
  end if;

  -- 2 × uuid aleatório = 244 bits; sem pgcrypto
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.convites (loja_id, papel, nome, telefone, token_hash, criado_por, expira_em)
  values (p_loja, p_papel, v_nome, v_tel, public._hash_convite(v_token), v_user, v_expira)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'token', v_token, 'expira_em', v_expira);
end;
$$;

/** O dono cancela um convite que ainda não foi aceito. */
create function public.cancelar_convite(p_convite uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.convites;
begin
  select * into v from public.convites where id = p_convite for update;
  if not found or public.meu_papel(v.loja_id) is distinct from 'dono' then
    raise exception 'Convite não encontrado.' using errcode = 'P0001';
  end if;
  if v.aceito_em is not null then
    raise exception 'Este convite já foi aceito. Para tirar o acesso, desative a pessoa na equipe.' using errcode = 'P0001';
  end if;
  update public.convites set cancelado_em = coalesce(cancelado_em, now()) where id = v.id;
end;
$$;

/**
 * O que o link mostra antes de aceitar (funciona sem login). Nulo se o código
 * não existe. situacao: valido | expirado | aceito | cancelado.
 */
create function public.ver_convite(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'loja', l.nome,
    'segmento', l.segmento,
    'papel', c.papel,
    'nome', c.nome,
    'convidado_por', coalesce(nullif(pf.nome, ''), 'O dono da loja'),
    'expira_em', c.expira_em,
    'situacao', case
      when c.cancelado_em is not null then 'cancelado'
      when c.aceito_em is not null then 'aceito'
      when c.expira_em <= now() then 'expirado'
      else 'valido'
    end
  )
  from public.convites c
  join public.lojas l on l.id = c.loja_id
  left join public.perfis pf on pf.id = c.criado_por
  where c.token_hash = public._hash_convite(p_token)
    and length(coalesce(p_token, '')) >= 32
$$;

/** Aceita o convite com o usuário logado. Devolve o id da loja. */
create function public.aceitar_convite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v      public.convites;
  v_m    public.membros;
  v_loja text;
begin
  if v_user is null then
    raise exception 'Entre ou crie sua conta para aceitar o convite.' using errcode = '42501';
  end if;
  select * into v from public.convites
   where token_hash = public._hash_convite(p_token) and length(coalesce(p_token, '')) >= 32
   for update;
  if not found then
    raise exception 'Convite não encontrado. Confira o link com quem mandou.' using errcode = 'P0001';
  end if;
  if v.cancelado_em is not null then
    raise exception 'Este convite foi cancelado. Peça um novo link ao dono da loja.' using errcode = 'P0001';
  end if;
  if v.aceito_em is not null then
    raise exception 'Este convite já foi usado. Peça um novo link ao dono da loja.' using errcode = 'P0001';
  end if;
  if v.expira_em <= now() then
    raise exception 'Este convite venceu. Peça um novo link ao dono da loja.' using errcode = 'P0001';
  end if;
  select nome into v_loja from public.lojas where id = v.loja_id;

  select * into v_m from public.membros where loja_id = v.loja_id and user_id = v_user for update;
  if found and v_m.ativo then
    raise exception 'Você já faz parte da loja %.', v_loja using errcode = 'P0001';
  end if;
  if found then
    -- quem tinha sido desativado volta, com o papel do convite
    update public.membros set ativo = true, papel = v.papel where loja_id = v.loja_id and user_id = v_user;
  else
    insert into public.membros (loja_id, user_id, papel) values (v.loja_id, v_user, v.papel);
  end if;

  update public.convites set aceito_em = now(), aceito_por = v_user where id = v.id;
  return v.loja_id;
end;
$$;

-- ── Equipe ───────────────────────────────────────────────────────────────────
/**
 * Pessoas com acesso à loja (gerente e dono veem): nome, e-mail, papel,
 * situação e o caixa aberto, se tiver.
 */
create function public.listar_equipe(p_loja uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_res  jsonb;
begin
  if public.meu_papel(p_loja) is null or public.meu_papel(p_loja) < 'gerente' then
    raise exception 'Só gerente ou dono vê a equipe.' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', m.user_id,
      'nome', coalesce(nullif(pf.nome, ''), split_part(u.email, '@', 1)),
      'email', u.email,
      'papel', m.papel,
      'ativo', m.ativo,
      'desde', m.created_at,
      'eu', m.user_id = v_user,
      'caixa_aberto', (select c.numero from public.caixas c
                        where c.loja_id = p_loja and c.operador_id = m.user_id and c.status = 'aberto')
    ) order by m.ativo desc, m.papel desc, lower(coalesce(nullif(pf.nome, ''), u.email))), '[]'::jsonb)
    into v_res
    from public.membros m
    join auth.users u on u.id = m.user_id
    left join public.perfis pf on pf.id = m.user_id
   where m.loja_id = p_loja;
  return v_res;
end;
$$;

/**
 * O dono muda o papel (operador ↔ gerente) ou desativa/reativa o acesso de
 * alguém. Não mexe em si mesmo nem em outro dono.
 */
create function public.alterar_membro(p_loja uuid, p_user uuid, p_papel public.papel, p_ativo boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.membros;
begin
  if public.meu_papel(p_loja) is distinct from 'dono' then
    raise exception 'Só o dono muda a equipe.' using errcode = '42501';
  end if;
  perform public._exigir_loja_operante(p_loja);
  if p_user = (select auth.uid()) then
    raise exception 'Você não pode mudar o seu próprio acesso.' using errcode = 'P0001';
  end if;
  select * into v from public.membros where loja_id = p_loja and user_id = p_user for update;
  if not found then
    raise exception 'Pessoa não encontrada na equipe.' using errcode = 'P0001';
  end if;
  if v.papel = 'dono' then
    raise exception 'O acesso do dono não pode ser mudado.' using errcode = 'P0001';
  end if;
  if p_papel is null or p_papel = 'dono' then
    raise exception 'Escolha o papel: operador ou gerente.' using errcode = 'P0001';
  end if;
  update public.membros set papel = p_papel, ativo = coalesce(p_ativo, ativo)
   where loja_id = p_loja and user_id = p_user;
end;
$$;

-- ── Permissões ───────────────────────────────────────────────────────────────
revoke execute on function public._hash_convite(text) from public, anon, authenticated;

revoke execute on function public.criar_convite(uuid, public.papel, text, text) from public, anon;
revoke execute on function public.cancelar_convite(uuid) from public, anon;
revoke execute on function public.ver_convite(text) from public;
revoke execute on function public.aceitar_convite(text) from public, anon;
revoke execute on function public.listar_equipe(uuid) from public, anon;
revoke execute on function public.alterar_membro(uuid, uuid, public.papel, boolean) from public, anon;

grant execute on function public.criar_convite(uuid, public.papel, text, text) to authenticated;
grant execute on function public.cancelar_convite(uuid) to authenticated;
grant execute on function public.ver_convite(text) to anon, authenticated;
grant execute on function public.aceitar_convite(text) to authenticated;
grant execute on function public.listar_equipe(uuid) to authenticated;
grant execute on function public.alterar_membro(uuid, uuid, public.papel, boolean) to authenticated;
