-- Etapa 4A: relatório do mês (gerente e dono).
--
-- relatorio_mes(loja, mês): tudo calculado no banco, no fuso de São Paulo.
--   • Mês em andamento: compara com o mesmo pedaço do mês anterior (do dia 1
--     até o mesmo dia e hora), para a comparação ser justa.
--   • Mês já fechado: compara com o mês anterior inteiro.
--   • Lucro bruto = vendas dos produtos − descontos − custo das mercadorias
--     (custo gravado no momento da venda). Taxa de entrega fica de fora.
--   • Vendas canceladas não entram nos totais; aparecem à parte, com motivo,
--     resumo por motivo e por quem cancelou, e destaque para venda com
--     dinheiro cancelada mais de 30 minutos depois (risco de desvio).
-- vendas_do_mes(loja, mês): uma linha por venda, para a planilha (CSV).

create or replace function public.relatorio_mes(p_loja uuid, p_mes date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz        constant text := 'America/Sao_Paulo';
  v_papel     public.papel := public.meu_papel(p_loja);
  v_mes       date;
  v_agora     timestamptz := now();
  v_ini       timestamptz;
  v_fim_mes   timestamptz;
  v_fim       timestamptz;
  v_ant_ini   timestamptz;
  v_ant_fim   timestamptz;
  v_andamento boolean;
  v_dias      int;
  v_ate_dia   int;
  v_dias_ant  int;
  v_res       jsonb;
begin
  if v_papel is null or v_papel < 'gerente' then
    raise exception 'Só gerente ou dono vê os relatórios.' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Escolha o mês.' using errcode = 'P0001';
  end if;

  v_mes     := date_trunc('month', p_mes)::date;
  v_ini     := v_mes::timestamp at time zone v_tz;
  v_fim_mes := (v_mes + interval '1 month')::timestamp at time zone v_tz;
  if v_ini > v_agora then
    raise exception 'Esse mês ainda não começou.' using errcode = 'P0001';
  end if;
  v_andamento := v_agora < v_fim_mes;
  v_fim       := least(v_fim_mes, v_agora);
  v_ant_ini   := (v_mes - interval '1 month')::timestamp at time zone v_tz;
  -- mesmo tempo decorrido no mês anterior (sem passar do fim dele)
  v_ant_fim   := case when v_andamento then least(v_ini, v_ant_ini + (v_agora - v_ini)) else v_ini end;
  v_dias      := extract(day from (v_mes + interval '1 month' - interval '1 day'))::int;
  v_dias_ant  := extract(day from (v_mes - interval '1 day'))::int;
  v_ate_dia   := case when v_andamento then extract(day from v_agora at time zone v_tz)::int else v_dias end;

  with v as (
    select ve.* from public.vendas ve
     where ve.loja_id = p_loja and ve.status = 'concluida'
       and ve.created_at >= v_ini and ve.created_at < v_fim
  ),
  canc as (
    select ve.* from public.vendas ve
     where ve.loja_id = p_loja and ve.status = 'cancelada'
       and ve.created_at >= v_ini and ve.created_at < v_fim
  ),
  it as (
    select i.*, c.custo_unitario_centavos as custo_un,
           round(i.quantidade * coalesce(c.custo_unitario_centavos, 0))::bigint as custo
      from public.venda_itens i
      join v on v.id = i.venda_id
      left join public.venda_item_custos c on c.item_id = i.id
  ),
  -- período de comparação
  va as (
    select ve.id, ve.subtotal_centavos, ve.desconto_centavos, ve.total_centavos from public.vendas ve
     where ve.loja_id = p_loja and ve.status = 'concluida'
       and ve.created_at >= v_ant_ini and ve.created_at < v_ant_fim
  ),
  custo_ant as (
    select coalesce(sum(round(i.quantidade * coalesce(c.custo_unitario_centavos, 0))), 0)::bigint as custo
      from public.venda_itens i
      join va on va.id = i.venda_id
      left join public.venda_item_custos c on c.item_id = i.id
  ),
  canc_ant as (
    select count(*)::int as vendas, coalesce(sum(ve.total_centavos), 0)::bigint as total
      from public.vendas ve
     where ve.loja_id = p_loja and ve.status = 'cancelada'
       and ve.created_at >= v_ant_ini and ve.created_at < v_ant_fim
  ),
  custo_mes as (select coalesce(sum(custo), 0)::bigint as custo from it),
  -- por dia (mês do relatório até hoje; mês anterior inteiro, para o acumulado)
  dia as (
    select extract(day from v.created_at at time zone v_tz)::int as d, count(*)::int as vendas,
           sum(v.total_centavos)::bigint as total
      from v group by 1
  ),
  dia_ant as (
    select extract(day from ve.created_at at time zone v_tz)::int as d, sum(ve.total_centavos)::bigint as total
      from public.vendas ve
     where ve.loja_id = p_loja and ve.status = 'concluida'
       and ve.created_at >= v_ant_ini and ve.created_at < v_ini
     group by 1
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
  prod as (
    select it.produto_id, max(it.nome) as nome, max(it.unidade::text) as unidade,
           sum(it.quantidade_base) as quantidade, sum(it.total_centavos)::bigint as total,
           (sum(it.total_centavos) - sum(it.custo))::bigint as lucro,
           bool_or(coalesce(it.custo_un, 0) = 0) as sem_custo
      from it group by it.produto_id
  ),
  sem_custo as (
    select count(*)::int as itens, coalesce(sum(it.total_centavos), 0)::bigint as total
      from it where coalesce(it.custo_un, 0) = 0
  ),
  ops as (
    select v.operador_id, coalesce(nullif(pf.nome, ''), 'Sem nome') as nome,
           count(*)::int as vendas, sum(v.total_centavos)::bigint as total
      from v left join public.perfis pf on pf.id = v.operador_id
     group by v.operador_id, pf.nome
  ),
  func as (
    select f.id, f.nome, f.funcao, count(*)::int as vendas, sum(v.total_centavos)::bigint as total
      from v join public.funcionarios f on f.loja_id = p_loja and f.id = v.funcionario_id
     group by f.id, f.nome, f.funcao
  ),
  sem_func as (
    select count(*)::int as vendas, coalesce(sum(v.total_centavos), 0)::bigint as total
      from v where v.funcionario_id is null
  ),
  comb as (
    select it.nome, sum(it.quantidade) as litros, sum(it.total_centavos)::bigint as total
      from it where it.combustivel group by it.nome
  ),
  ent as (
    select count(*)::int as vendas, coalesce(sum(v.total_centavos), 0)::bigint as total,
           coalesce(sum(v.taxa_entrega_centavos), 0)::bigint as taxas
      from v where v.entrega
  ),
  prazo as (
    select coalesce(sum(p.valor_centavos), 0)::bigint as total
      from public.venda_pagamentos p join v on v.id = p.venda_id
     where p.forma = 'prazo'
  ),
  rec as (
    select count(*)::int as quantidade, coalesce(sum(r.valor_centavos), 0)::bigint as total
      from public.recebimentos r
     where r.loja_id = p_loja and r.estornado_em is null
       and r.created_at >= v_ini and r.created_at < v_fim
  ),
  aberto as (
    select count(*)::int as clientes, coalesce(sum(s), 0)::bigint as total from (
      select x.cliente_id, sum(x.valor) as s from (
        select ve.cliente_id, p.valor_centavos as valor
          from public.vendas ve join public.venda_pagamentos p on p.venda_id = ve.id and p.forma = 'prazo'
         where ve.loja_id = p_loja and ve.status = 'concluida' and ve.cliente_id is not null
        union all
        select r.cliente_id, -r.valor_centavos
          from public.recebimentos r
         where r.loja_id = p_loja and r.estornado_em is null
      ) x group by x.cliente_id
    ) y where s > 0
  ),
  -- cancelamento "tardio": venda com dinheiro cancelada mais de 30 minutos depois
  cancx as (
    select canc.id, canc.numero, canc.created_at, canc.cancelada_em, canc.total_centavos,
           coalesce(nullif(btrim(canc.motivo_cancelamento), ''), 'Sem motivo') as motivo,
           canc.cancelada_por, coalesce(nullif(pf.nome, ''), '—') as por,
           exists (select 1 from public.venda_pagamentos p where p.venda_id = canc.id and p.forma = 'dinheiro') as dinheiro,
           coalesce(canc.cancelada_em - canc.created_at > interval '30 minutes', false) as tardio
      from canc left join public.perfis pf on pf.id = canc.cancelada_por
  ),
  cancl as (
    select x.* from (
      select cancx.*, row_number() over (order by cancx.created_at desc) as n from cancx
    ) x
     where x.n <= 100 or (x.dinheiro and x.tardio)
  ),
  canc_motivo as (
    select motivo, count(*)::int as vendas, sum(total_centavos)::bigint as total from cancx group by motivo
  ),
  canc_por as (
    select cancelada_por, max(por) as nome, count(*)::int as vendas, sum(total_centavos)::bigint as total
      from cancx group by cancelada_por
  )
  select jsonb_build_object(
    'mes', to_char(v_mes, 'YYYY-MM'),
    'em_andamento', v_andamento,
    'dias', v_dias,
    'ate_dia', v_ate_dia,
    'primeiro_mes', (select to_char(date_trunc('month', min(ve.created_at) at time zone v_tz), 'YYYY-MM')
                       from public.vendas ve where ve.loja_id = p_loja),
    'resumo', jsonb_build_object(
      'vendas', (select count(*) from v),
      'total', (select coalesce(sum(total_centavos), 0) from v),
      'subtotal', (select coalesce(sum(subtotal_centavos), 0) from v),
      'descontos', (select coalesce(sum(desconto_centavos), 0) from v),
      'taxas', (select coalesce(sum(taxa_entrega_centavos), 0) from v),
      'custo', (select custo from custo_mes),
      'lucro', (select coalesce(sum(subtotal_centavos - desconto_centavos), 0) from v) - (select custo from custo_mes),
      'canceladas', (select count(*) from canc),
      'total_cancelado', (select coalesce(sum(total_centavos), 0) from canc)
    ),
    'anterior', jsonb_build_object(
      'mes', to_char(v_mes - interval '1 month', 'YYYY-MM'),
      'ate', v_ant_fim,
      'inteiro', not v_andamento,
      'vendas', (select count(*) from va),
      'total', (select coalesce(sum(total_centavos), 0) from va),
      'descontos', (select coalesce(sum(desconto_centavos), 0) from va),
      'lucro', (select coalesce(sum(subtotal_centavos - desconto_centavos), 0) from va) - (select custo from custo_ant),
      'canceladas', (select vendas from canc_ant),
      'total_cancelado', (select total from canc_ant),
      'dias', case when v_andamento then null else v_dias_ant end
    ),
    'por_dia', (select jsonb_agg(jsonb_build_object('dia', g.d, 'vendas', coalesce(dia.vendas, 0), 'total', coalesce(dia.total, 0)) order by g.d)
                  from generate_series(1, v_ate_dia) as g(d) left join dia on dia.d = g.d),
    'anterior_por_dia', (select jsonb_agg(jsonb_build_object('dia', g.d, 'total', coalesce(dia_ant.total, 0)) order by g.d)
                           from generate_series(1, v_dias_ant) as g(d) left join dia_ant on dia_ant.d = g.d),
    'por_forma', (select jsonb_object_agg(forma, total) from formas),
    'produtos_valor', coalesce((select jsonb_agg(jsonb_build_object(
        'produto_id', produto_id, 'nome', nome, 'unidade', unidade, 'quantidade', quantidade,
        'total', total, 'lucro', lucro, 'sem_custo', sem_custo) order by total desc, nome)
        from (select * from prod order by total desc, nome limit 10) x), '[]'::jsonb),
    'produtos_quantidade', coalesce((select jsonb_agg(jsonb_build_object(
        'produto_id', produto_id, 'nome', nome, 'unidade', unidade, 'quantidade', quantidade,
        'total', total, 'lucro', lucro, 'sem_custo', sem_custo) order by quantidade desc, nome)
        from (select * from prod where unidade = 'UN' order by quantidade desc, nome limit 10) x), '[]'::jsonb),
    'sem_custo', (select jsonb_build_object('itens', itens, 'total', total) from sem_custo),
    'operadores', coalesce((select jsonb_agg(jsonb_build_object('nome', nome, 'vendas', vendas, 'total', total) order by total desc) from ops), '[]'::jsonb),
    'sem_funcionario', (select jsonb_build_object('vendas', vendas, 'total', total) from sem_func),
    'funcionarios', coalesce((select jsonb_agg(jsonb_build_object('nome', nome, 'funcao', funcao, 'vendas', vendas, 'total', total) order by total desc) from func), '[]'::jsonb),
    'combustiveis', coalesce((select jsonb_agg(jsonb_build_object('nome', nome, 'litros', litros, 'total', total) order by total desc) from comb), '[]'::jsonb),
    'entregas', (select jsonb_build_object('vendas', vendas, 'total', total, 'taxas', taxas) from ent),
    'fiado', jsonb_build_object(
      'vendido', (select total from prazo),
      'recebido', (select total from rec),
      'recebimentos', (select quantidade from rec),
      'em_aberto', (select total from aberto),
      'clientes_devendo', (select clientes from aberto)
    ),
    'cancelamentos', coalesce((select jsonb_agg(jsonb_build_object(
        'venda_id', id, 'numero', numero, 'criada_em', created_at, 'cancelada_em', cancelada_em,
        'total', total_centavos, 'motivo', motivo, 'por', por,
        'dinheiro', dinheiro, 'tardio', tardio) order by created_at desc) from cancl), '[]'::jsonb),
    'cancel_motivos', coalesce((select jsonb_agg(jsonb_build_object('motivo', motivo, 'vendas', vendas, 'total', total)
        order by vendas desc, total desc, motivo) from canc_motivo), '[]'::jsonb),
    'cancel_por', coalesce((select jsonb_agg(jsonb_build_object('nome', nome, 'vendas', vendas, 'total', total)
        order by vendas desc, total desc, nome) from canc_por), '[]'::jsonb)
  ) into v_res;

  return v_res;
end;
$$;

/** Todas as vendas do mês (concluídas e canceladas), para a planilha. */
create or replace function public.vendas_do_mes(p_loja uuid, p_mes date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz    constant text := 'America/Sao_Paulo';
  v_papel public.papel := public.meu_papel(p_loja);
  v_mes   date := date_trunc('month', p_mes)::date;
  v_ini   timestamptz;
  v_fim   timestamptz;
begin
  if v_papel is null or v_papel < 'gerente' then
    raise exception 'Só gerente ou dono vê os relatórios.' using errcode = '42501';
  end if;
  if p_mes is null then
    raise exception 'Escolha o mês.' using errcode = 'P0001';
  end if;
  v_ini := v_mes::timestamp at time zone v_tz;
  v_fim := (v_mes + interval '1 month')::timestamp at time zone v_tz;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'numero', ve.numero,
        'data', to_char(ve.created_at at time zone v_tz, 'DD/MM/YYYY'),
        'hora', to_char(ve.created_at at time zone v_tz, 'HH24:MI'),
        'status', ve.status,
        'operador', coalesce(nullif(pf.nome, ''), ''),
        'funcionario', coalesce(f.nome, ''),
        'cliente', coalesce(cl.nome, ''),
        'subtotal', ve.subtotal_centavos,
        'desconto', ve.desconto_centavos,
        'taxa_entrega', ve.taxa_entrega_centavos,
        'total', ve.total_centavos,
        'pagamentos', (select coalesce(jsonb_agg(jsonb_build_object('forma', p.forma, 'valor', p.valor_centavos) order by p.valor_centavos desc), '[]'::jsonb)
                         from public.venda_pagamentos p where p.venda_id = ve.id),
        'motivo_cancelamento', coalesce(ve.motivo_cancelamento, '')
      ) order by ve.numero)
      from public.vendas ve
      left join public.perfis pf on pf.id = ve.operador_id
      left join public.funcionarios f on f.loja_id = ve.loja_id and f.id = ve.funcionario_id
      left join public.clientes cl on cl.id = ve.cliente_id
     where ve.loja_id = p_loja and ve.created_at >= v_ini and ve.created_at < v_fim
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.relatorio_mes(uuid, date) from public, anon;
revoke execute on function public.vendas_do_mes(uuid, date) from public, anon;
grant execute on function public.relatorio_mes(uuid, date) to authenticated;
grant execute on function public.vendas_do_mes(uuid, date) to authenticated;
