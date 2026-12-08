-- ============================================================================
-- Balcão PDV — 4E: cobrança do fiado
--
-- 1. Chave Pix opcional da loja (entra na mensagem de cobrança pelo WhatsApp).
-- 2. Há quanto tempo cada cliente está sem pagar: desde o último pagamento ou,
--    se for mais recente, desde a compra a prazo mais antiga ainda em aberto
--    (quem nunca pagou: desde a compra a prazo mais antiga em aberto). Assim,
--    quem quitou tudo e voltou a comprar não aparece como atrasado de antes.
-- 3. Lista de clientes com o filtro "atrasados" (30+ dias sem pagar), o
--    número no painel e os dias na conta do cliente.
-- ============================================================================

alter table public.lojas add column chave_pix text
  check (chave_pix is null or char_length(chave_pix) between 3 and 140);
comment on column public.lojas.chave_pix is 'Chave Pix da loja (opcional): entra na mensagem de cobrança do fiado.';
-- o dono grava pela tela de Configurações (a política de update da loja já limita ao dono)
grant update (chave_pix) on public.lojas to authenticated;

-- ── Fiado por cliente ───────────────────────────────────────────────────────
/**
 * Por cliente com compra a prazo ou pagamento: saldo, última compra a prazo,
 * último pagamento e, com saldo > 0, desde quando está sem pagar e há quantos
 * dias. Compras em aberto pela ordem (os pagamentos quitam as mais antigas).
 */
create function public._fiado_clientes(p_loja uuid)
returns table (cliente_id uuid, saldo bigint, ultima_compra timestamptz, ultimo_pagamento timestamptz, desde date, dias integer)
language sql
stable
security definer
set search_path = ''
as $$
  with compras as (
    select ve.cliente_id, ve.id, ve.created_at, p.valor_centavos::bigint as valor
      from public.vendas ve
      join public.venda_pagamentos p on p.venda_id = ve.id and p.forma = 'prazo'
     where ve.loja_id = p_loja and ve.status = 'concluida' and ve.cliente_id is not null
  ),
  pz as (
    select c.cliente_id, sum(c.valor)::bigint as total, max(c.created_at) as ultima from compras c group by c.cliente_id
  ),
  rc as (
    select r.cliente_id, sum(r.valor_centavos)::bigint as total, max(r.created_at) as ultimo
      from public.recebimentos r
     where r.loja_id = p_loja and r.estornado_em is null
     group by r.cliente_id
  ),
  saldos as (
    select coalesce(pz.cliente_id, rc.cliente_id) as cliente_id,
           coalesce(pz.total, 0) - coalesce(rc.total, 0) as saldo, pz.ultima, rc.ultimo
      from pz full join rc on rc.cliente_id = pz.cliente_id
  ),
  -- "depois": quanto o cliente comprou a prazo depois desta compra
  acum as (
    select c.cliente_id, c.created_at,
           sum(c.valor) over (partition by c.cliente_id order by c.created_at desc, c.id desc
                              rows between unbounded preceding and current row) - c.valor as depois
      from compras c
  ),
  -- a compra ainda está (ao menos em parte) em aberto se o que veio depois não cobre o saldo
  aberta as (
    select a.cliente_id, min(a.created_at) as mais_antiga
      from acum a join saldos s on s.cliente_id = a.cliente_id
     where s.saldo > 0 and a.depois < s.saldo
     group by a.cliente_id
  )
  select s.cliente_id, s.saldo, s.ultima, s.ultimo, d.desde, public._hoje_sp() - d.desde
    from saldos s
    left join aberta ab on ab.cliente_id = s.cliente_id
    cross join lateral (
      select case when s.saldo > 0 then
               greatest((s.ultimo at time zone 'America/Sao_Paulo')::date, (ab.mais_antiga at time zone 'America/Sao_Paulo')::date)
             end as desde
    ) d
$$;
revoke execute on function public._fiado_clientes(uuid) from public, anon, authenticated;

-- ── Lista de clientes: + dias sem pagar e filtro "atrasados" ────────────────
create or replace function public.listar_clientes(
  p_loja uuid,
  p_busca text default null,
  p_situacao text default 'ativos',
  p_limite integer default 50,
  p_pagina integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lim   integer := least(greatest(coalesce(p_limite, 50), 1), 200);
  v_pag   integer := greatest(coalesce(p_pagina, 0), 0);
  v_sit   text := coalesce(nullif(p_situacao, ''), 'ativos');
  v_busca text := nullif(btrim(p_busca), '');
  v_like  text;
  v_dig   text;
  v_res   jsonb;
begin
  if public.meu_papel(p_loja) is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;
  if v_sit not in ('ativos', 'devendo', 'atrasados', 'inativos', 'todos') then
    raise exception 'Filtro inválido.' using errcode = 'P0001';
  end if;
  v_like := '%' || replace(replace(replace(coalesce(v_busca, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_dig := regexp_replace(coalesce(v_busca, ''), '[^0-9A-Za-z]', '', 'g');

  with base as (
    select c.id, c.nome, c.documento, c.telefone, c.endereco, c.limite_credito_centavos, c.ativo,
           coalesce(f.saldo, 0) as saldo, f.ultima_compra, f.ultimo_pagamento, f.desde, f.dias,
           coalesce(f.saldo > 0 and f.dias >= 30, false) as atrasado
      from public.clientes c
      left join public._fiado_clientes(p_loja) f on f.cliente_id = c.id
     where c.loja_id = p_loja
       and (v_busca is null
            or c.nome ilike v_like
            or (length(v_dig) >= 3 and (c.telefone like '%' || v_dig || '%' or c.documento like '%' || upper(v_dig) || '%')))
  ),
  f as (
    select * from base
     where case v_sit
             when 'ativos' then ativo
             when 'inativos' then not ativo
             when 'devendo' then saldo > 0
             when 'atrasados' then atrasado
             else true
           end
  ),
  pagina as (
    select * from f
     order by case when v_sit = 'atrasados' then dias end desc nulls last,
              case when v_sit in ('devendo', 'atrasados') then saldo end desc nulls last, lower(nome), id
     limit v_lim offset v_pag * v_lim
  )
  select jsonb_build_object(
    'clientes', (select count(*) from f),
    'devendo', (select count(*) from f where saldo > 0),
    'atrasados', (select count(*) from base where atrasado),
    'total_aberto', (select coalesce(sum(saldo) filter (where saldo > 0), 0) from f),
    'tem_mais', (select count(*) from f) > (v_pag + 1) * v_lim,
    'linhas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'nome', nome, 'documento', documento, 'telefone', telefone, 'endereco', endereco,
        'limite', limite_credito_centavos, 'ativo', ativo, 'saldo', saldo,
        'ultima_compra', ultima_compra, 'ultimo_pagamento', ultimo_pagamento,
        'sem_pagar_desde', desde, 'dias_sem_pagar', dias
      ) order by case when v_sit = 'atrasados' then dias end desc nulls last,
                 case when v_sit in ('devendo', 'atrasados') then saldo end desc nulls last, lower(nome), id) from pagina), '[]'::jsonb)
  ) into v_res;
  return v_res;
end;
$$;

-- ── Conta do cliente: há quanto tempo sem pagar ─────────────────────────────
/** {saldo, sem_pagar_desde, dias_sem_pagar} do cliente (qualquer membro da loja). */
create function public.fiado_cliente(p_cliente uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_loja uuid;
  v_res  jsonb;
begin
  select loja_id into v_loja from public.clientes where id = p_cliente;
  if v_loja is null or public.meu_papel(v_loja) is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;
  select jsonb_build_object('saldo', f.saldo, 'sem_pagar_desde', f.desde, 'dias_sem_pagar', f.dias)
    into v_res
    from public._fiado_clientes(v_loja) f where f.cliente_id = p_cliente;
  return coalesce(v_res, jsonb_build_object('saldo', 0, 'sem_pagar_desde', null, 'dias_sem_pagar', null));
end;
$$;

-- ── Painel: clientes há 30+ dias sem pagar (gerente e dono) ─────────────────
create function public.fiado_atrasado(p_loja uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_papel public.papel := public.meu_papel(p_loja);
  v_res   jsonb;
begin
  if v_papel is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;
  if v_papel < 'gerente' then
    raise exception 'Só gerente ou dono vê o fiado em atraso.' using errcode = '42501';
  end if;
  select jsonb_build_object('clientes', count(*), 'total', coalesce(sum(f.saldo), 0))
    into v_res
    from public._fiado_clientes(p_loja) f
    join public.clientes c on c.id = f.cliente_id
   where f.saldo > 0 and f.dias >= 30;
  return v_res;
end;
$$;

revoke execute on function public.fiado_cliente(uuid) from public, anon;
revoke execute on function public.fiado_atrasado(uuid) from public, anon;
grant execute on function public.fiado_cliente(uuid) to authenticated;
grant execute on function public.fiado_atrasado(uuid) to authenticated;
