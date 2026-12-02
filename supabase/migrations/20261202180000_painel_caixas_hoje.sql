-- ════════════════════════════════════════════════════════════════════════════
-- Painel: "Caixas de hoje" no lugar de "Caixas abertos"
--
-- O cartão listava só os caixas abertos. Um caixa da manhã já fechado sumia,
-- e a soma do cartão não batia com "Vendido hoje". Agora vêm os abertos e os
-- que abriram, fecharam ou venderam hoje: a soma do vendido hoje deles é
-- sempre o total do dia. "dia_anterior" só vale para caixa ainda aberto.
-- ════════════════════════════════════════════════════════════════════════════

/**
 * Resumo do dia (fuso de São Paulo) até agora, comparado com o mesmo dia da
 * semana passada até a mesma hora. Gerente/dono veem a loja toda; operador vê
 * só as próprias vendas e o próprio caixa.
 */
create or replace function public.painel_hoje(p_loja uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user   uuid := (select auth.uid());
  v_papel  public.papel := public.meu_papel(p_loja);
  v_toda   boolean;
  v_agora  timestamptz := now();
  v_inicio timestamptz;
  v_res    jsonb;
begin
  if v_papel is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;
  v_toda := v_papel >= 'gerente';
  v_inicio := date_trunc('day', v_agora at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';

  with v as (
    select ve.* from public.vendas ve
     where ve.loja_id = p_loja and ve.status = 'concluida'
       and ve.created_at >= v_inicio and ve.created_at <= v_agora
       and (v_toda or ve.operador_id = v_user)
  ),
  ant as (
    select ve.total_centavos from public.vendas ve
     where ve.loja_id = p_loja and ve.status = 'concluida'
       and ve.created_at >= v_inicio - interval '7 days' and ve.created_at <= v_agora - interval '7 days'
       and (v_toda or ve.operador_id = v_user)
  ),
  pag as (
    select p.forma, sum(p.valor_centavos)::bigint as total
      from public.venda_pagamentos p join v on v.id = p.venda_id
     group by p.forma
  ),
  formas as (
    select f.forma, coalesce(pag.total, 0)::bigint as total
      from unnest(enum_range(null::public.forma_pagamento)) as f(forma)
      left join pag on pag.forma = f.forma
  ),
  comb as (
    select i.nome, sum(i.quantidade) as litros, sum(i.total_centavos)::bigint as total
      from public.venda_itens i join v on v.id = i.venda_id
     where i.combustivel
     group by i.nome
  ),
  -- Caixas de hoje: os abertos agora e os que abriram, fecharam ou venderam hoje.
  -- Toda venda de hoje é de um desses caixas, então a soma do vendido hoje deles
  -- é SEMPRE o total do dia. Caixa aberto num dia anterior vem marcado para o
  -- painel cobrar o fechamento.
  cx as (
    select c.id, c.numero, c.status, c.aberto_em, c.fechado_em, coalesce(pf.nome, '') as operador,
           c.aberto_em < v_inicio as dia_anterior,
           (select count(*) from v where v.caixa_id = c.id)::int as vendas_hoje,
           (select coalesce(sum(v.total_centavos), 0) from v where v.caixa_id = c.id)::bigint as total_hoje,
           (select count(*) from public.vendas x where x.caixa_id = c.id and x.status = 'concluida')::int as vendas,
           (select coalesce(sum(x.total_centavos), 0) from public.vendas x where x.caixa_id = c.id and x.status = 'concluida')::bigint as total
      from public.caixas c
      left join public.perfis pf on pf.id = c.operador_id
     where c.loja_id = p_loja
       and (v_toda or c.operador_id = v_user)
       and (c.status = 'aberto' or c.aberto_em >= v_inicio or c.fechado_em >= v_inicio
            or exists (select 1 from v where v.caixa_id = c.id))
  ),
  ult as (
    select v.id, v.numero, v.created_at, v.total_centavos,
           (select count(*) from public.venda_itens i where i.venda_id = v.id)::int as itens,
           (select array_agg(distinct p.forma::text) from public.venda_pagamentos p where p.venda_id = v.id) as formas
      from v order by v.created_at desc limit 6
  )
  select jsonb_build_object(
    'escopo', case when v_toda then 'loja' else 'meu' end,
    'vendas', (select count(*) from v),
    'total', (select coalesce(sum(total_centavos), 0) from v),
    'anterior', jsonb_build_object(
      'vendas', (select count(*) from ant),
      'total', (select coalesce(sum(total_centavos), 0) from ant)
    ),
    'por_forma', (select jsonb_object_agg(forma, total) from formas),
    'combustiveis', coalesce((select jsonb_agg(jsonb_build_object('nome', nome, 'litros', litros, 'total', total) order by total desc) from comb), '[]'::jsonb),
    -- abertos primeiro; dentro de cada grupo, na ordem em que abriram
    'caixas_hoje', coalesce((select jsonb_agg(jsonb_build_object(
        'caixa_id', id, 'numero', numero, 'aberto', status = 'aberto', 'aberto_em', aberto_em, 'fechado_em', fechado_em,
        'operador', operador, 'dia_anterior', status = 'aberto' and dia_anterior,
        'vendas_hoje', vendas_hoje, 'total_hoje', total_hoje, 'vendas', vendas, 'total', total
      ) order by status = 'aberto' desc, aberto_em) from cx), '[]'::jsonb),
    'ultimas', coalesce((select jsonb_agg(jsonb_build_object(
        'venda_id', id, 'numero', numero, 'criada_em', created_at, 'total', total_centavos, 'itens', itens, 'formas', to_jsonb(formas)
      ) order by created_at desc) from ult), '[]'::jsonb),
    'ja_vendeu', exists (select 1 from public.vendas x where x.loja_id = p_loja)
  ) into v_res;

  return v_res;
end;
$$;
