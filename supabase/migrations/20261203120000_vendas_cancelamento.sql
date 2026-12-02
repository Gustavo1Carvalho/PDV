-- ════════════════════════════════════════════════════════════════════════════
-- Etapa 3B: lista de vendas e cancelamento
--
-- • listar_vendas: filtros (período, operador, forma, cliente, situação) e
--   totais do filtro inteiro. Operador vê só as próprias vendas.
-- • cancelar_venda: com motivo, quem e quando. Estoque e tanque voltam.
--   - Operador: só vendas do próprio caixa ABERTO. Gerente/dono: qualquer venda.
--   - Caixa da venda ainda aberto: o dinheiro esperado dele diminui sozinho.
--   - Caixa já fechado: o fechamento NÃO muda; a devolução em dinheiro (se houver)
--     é lançada como "devolução" no caixa aberto de quem cancela.
-- • Resumo do caixa: devoluções e vendas canceladas.
-- • Histórico do produto: o cancelamento aparece (o estoque voltou).
-- ════════════════════════════════════════════════════════════════════════════

alter type public.tipo_movimento add value if not exists 'devolucao';

alter table public.caixa_movimentos
  add column venda_id uuid,
  add constraint caixa_movimentos_venda_fkey foreign key (loja_id, venda_id) references public.vendas (loja_id, id);
comment on column public.caixa_movimentos.venda_id is 'Devolução: a venda cancelada que gerou a saída de dinheiro.';
create index vendas_loja_status_data_idx on public.vendas (loja_id, status, created_at desc);

-- ── Resumo do caixa: devoluções e canceladas ─────────────────────────────────
-- (mesma função da Fase 2; "tipo::text" porque o valor novo do enum só pode
--  ser usado depois desta migração terminar)
create or replace function public._resumo_caixa(p_caixa uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with c as (
    select * from public.caixas where id = p_caixa
  ),
  v as (
    select ve.* from public.vendas ve join c on ve.caixa_id = c.id where ve.status = 'concluida'
  ),
  canc as (
    select count(*)::int as vendas, coalesce(sum(ve.total_centavos), 0)::bigint as total
      from public.vendas ve join c on ve.caixa_id = c.id where ve.status = 'cancelada'
  ),
  pag as (
    select p.forma, sum(p.valor_centavos)::bigint as total
    from public.venda_pagamentos p join v on v.id = p.venda_id
    group by p.forma
  ),
  mov as (
    select
      coalesce(sum(m.valor_centavos) filter (where m.tipo::text = 'suprimento'), 0)::bigint as suprimentos,
      coalesce(sum(m.valor_centavos) filter (where m.tipo::text = 'sangria'), 0)::bigint as sangrias,
      coalesce(sum(m.valor_centavos) filter (where m.tipo::text = 'devolucao'), 0)::bigint as devolucoes
    from public.caixa_movimentos m join c on m.caixa_id = c.id
  ),
  formas as (
    select f.forma, coalesce(pag.total, 0)::bigint as total
    from unnest(enum_range(null::public.forma_pagamento)) as f(forma)
    left join pag on pag.forma = f.forma
  ),
  func as (
    select v.funcionario_id, fu.nome, count(*)::int as vendas, sum(v.total_centavos)::bigint as total
    from v join public.funcionarios fu on fu.id = v.funcionario_id
    group by v.funcionario_id, fu.nome
  ),
  func_comb as (
    select v.funcionario_id, sum(i.quantidade) as litros, count(*)::int as abastecimentos
    from v join public.venda_itens i on i.venda_id = v.id and i.combustivel
    group by v.funcionario_id
  ),
  func_pag_linhas as (
    select v.funcionario_id, p.forma, sum(p.valor_centavos)::bigint as total
    from v join public.venda_pagamentos p on p.venda_id = v.id
    where v.funcionario_id is not null
    group by v.funcionario_id, p.forma
  ),
  func_pag as (
    select funcionario_id, jsonb_object_agg(forma, total) as por_forma
    from func_pag_linhas group by funcionario_id
  )
  select jsonb_build_object(
    'caixa_id', c.id,
    'numero', c.numero,
    'fundo', c.fundo_centavos,
    'vendas', (select count(*) from v),
    'total_vendido', (select coalesce(sum(total_centavos), 0) from v),
    'descontos', (select coalesce(sum(desconto_centavos), 0) from v),
    'por_forma', (select jsonb_object_agg(forma, total) from formas),
    'suprimentos', mov.suprimentos,
    'sangrias', mov.sangrias,
    'devolucoes', mov.devolucoes,
    'canceladas', jsonb_build_object('vendas', canc.vendas, 'total', canc.total),
    'dinheiro_esperado',
      c.fundo_centavos + coalesce((select total from pag where forma = 'dinheiro'), 0) + mov.suprimentos - mov.sangrias - mov.devolucoes,
    'por_funcionario', coalesce((
      select jsonb_agg(jsonb_build_object(
        'funcionario_id', f.funcionario_id, 'nome', f.nome, 'vendas', f.vendas, 'total', f.total,
        'litros', coalesce(fc.litros, 0), 'abastecimentos', coalesce(fc.abastecimentos, 0),
        'por_forma', coalesce(fp.por_forma, '{}'::jsonb)
      ) order by f.nome)
      from func f
      left join func_comb fc on fc.funcionario_id = f.funcionario_id
      left join func_pag fp on fp.funcionario_id = f.funcionario_id), '[]'::jsonb)
  )
  from c, mov, canc
$$;

-- ── Sangria/suprimento: devolução só pelo cancelamento ───────────────────────
create or replace function public.movimentar_caixa(p_caixa uuid, p_tipo public.tipo_movimento, p_valor_centavos bigint, p_motivo text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.caixas;
  v_id uuid;
begin
  if p_tipo::text not in ('sangria', 'suprimento') then
    raise exception 'Devolução só pelo cancelamento da venda.' using errcode = 'P0001';
  end if;
  v := public._caixa_autorizado(p_caixa);
  if v.status <> 'aberto' then
    raise exception 'Este caixa já foi fechado.' using errcode = 'P0001';
  end if;
  if p_valor_centavos is null or p_valor_centavos <= 0 then
    raise exception 'Informe um valor maior que zero.' using errcode = 'P0001';
  end if;
  if p_tipo::text = 'sangria' and p_valor_centavos > (public._resumo_caixa(p_caixa) ->> 'dinheiro_esperado')::bigint then
    raise exception 'Sangria maior que o dinheiro que deveria estar no caixa.' using errcode = 'P0001';
  end if;

  insert into public.caixa_movimentos (loja_id, caixa_id, tipo, valor_centavos, motivo, criado_por)
  values (v.loja_id, v.id, p_tipo, p_valor_centavos, nullif(btrim(p_motivo), ''), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- ── Cancelamento ─────────────────────────────────────────────────────────────
/**
 * Cancela uma venda. Motivo obrigatório; guarda quem e quando.
 * Estoque e tanque voltam. Dinheiro:
 *   - caixa da venda aberto: o esperado dele diminui (as vendas canceladas não contam);
 *   - caixa já fechado: o fechamento não muda; se p_devolver_dinheiro, a parte paga
 *     em dinheiro sai como "devolução" do caixa aberto de quem cancela.
 * Pix, cartão e a prazo não têm movimento de dinheiro (estorno é por fora; o
 * a prazo deixa de contar na conta do cliente).
 */
create function public.cancelar_venda(p_venda uuid, p_motivo text, p_devolver_dinheiro boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user     uuid := (select auth.uid());
  v          public.vendas;
  v_caixa    public.caixas;
  v_papel    public.papel;
  v_motivo   text := btrim(p_motivo);
  v_dinheiro bigint;
  v_meu      public.caixas;
  v_disp     bigint;
  v_outras   jsonb;
  v_devolvido bigint := 0;
begin
  select * into v from public.vendas where id = p_venda for update;
  if not found then
    raise exception 'Venda não encontrada.' using errcode = 'P0001';
  end if;
  v_papel := public.meu_papel(v.loja_id);
  if v_papel is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;
  perform public._exigir_loja_operante(v.loja_id);
  if v.status = 'cancelada' then
    raise exception 'A venda nº % já foi cancelada.', v.numero using errcode = 'P0001';
  end if;
  if v_motivo is null or char_length(v_motivo) < 3 then
    raise exception 'Informe o motivo do cancelamento.' using errcode = 'P0001';
  end if;
  if char_length(v_motivo) > 300 then
    raise exception 'Motivo muito longo (até 300 letras).' using errcode = 'P0001';
  end if;

  select * into v_caixa from public.caixas where id = v.caixa_id for update;
  if v_papel = 'operador' and (v.operador_id <> v_user or v_caixa.status <> 'aberto') then
    raise exception 'Você só pode cancelar vendas do seu caixa aberto. Peça a um gerente ou ao dono.' using errcode = '42501';
  end if;

  update public.vendas
     set status = 'cancelada', cancelada_em = now(), cancelada_por = v_user, motivo_cancelamento = v_motivo
   where id = v.id;

  -- estoque e tanque voltam (o que a venda baixou)
  update public.produtos p
     set estoque = p.estoque + x.qtd
    from (select i.produto_id, sum(i.quantidade_base) as qtd
            from public.venda_itens i
           where i.venda_id = v.id and i.produto_id is not null and not i.combustivel
           group by i.produto_id) x
   where p.id = x.produto_id and p.controla_estoque;
  update public.tanques t
     set estoque_litros = t.estoque_litros + x.qtd
    from (select i.tanque_id, sum(i.quantidade) as qtd
            from public.venda_itens i
           where i.venda_id = v.id and i.tanque_id is not null
           group by i.tanque_id) x
   where t.id = x.tanque_id;

  select coalesce(sum(valor_centavos), 0) into v_dinheiro
    from public.venda_pagamentos where venda_id = v.id and forma = 'dinheiro';
  select coalesce(jsonb_object_agg(forma, total), '{}'::jsonb) into v_outras
    from (select forma, sum(valor_centavos)::bigint as total from public.venda_pagamentos
           where venda_id = v.id and forma <> 'dinheiro' group by forma) f;

  -- caixa já fechado: devolução em dinheiro pelo caixa aberto de quem cancela
  if v_caixa.status = 'fechado' and v_dinheiro > 0 and coalesce(p_devolver_dinheiro, true) then
    select * into v_meu from public.caixas
     where loja_id = v.loja_id and operador_id = v_user and status = 'aberto' for update;
    if not found then
      raise exception 'O caixa nº % já foi fechado. Para devolver % em dinheiro, abra o seu caixa, ou cancele sem devolução em dinheiro.',
        v_caixa.numero, 'R$ ' || replace(to_char(v_dinheiro / 100.0, 'FM999999990.00'), '.', ',') using errcode = 'P0001';
    end if;
    v_disp := (public._resumo_caixa(v_meu.id) ->> 'dinheiro_esperado')::bigint;
    if v_dinheiro > v_disp then
      raise exception 'Não há dinheiro suficiente no seu caixa para devolver (faltam %). Faça um suprimento antes, ou cancele sem devolução em dinheiro.',
        'R$ ' || replace(to_char((v_dinheiro - v_disp) / 100.0, 'FM999999990.00'), '.', ',') using errcode = 'P0001';
    end if;
    insert into public.caixa_movimentos (loja_id, caixa_id, tipo, valor_centavos, motivo, criado_por, venda_id)
    values (v.loja_id, v_meu.id, 'devolucao', v_dinheiro, 'Cancelamento da venda nº ' || v.numero, v_user, v.id);
    v_devolvido := v_dinheiro;
  end if;

  return jsonb_build_object(
    'numero', v.numero,
    'caixa_numero', v_caixa.numero,
    'caixa_aberto', v_caixa.status = 'aberto',
    'dinheiro', v_dinheiro,
    'devolvido', v_devolvido,
    'caixa_devolucao', case when v_devolvido > 0 then v_meu.numero end,
    'outras_formas', v_outras
  );
end;
$$;

-- ── Lista de vendas ──────────────────────────────────────────────────────────
/**
 * Vendas da loja no período (dias no fuso de São Paulo, de/até inclusive), com
 * filtros. Totais valem para o filtro inteiro (não só a página).
 * Operador vê só as próprias vendas.
 */
create function public.listar_vendas(
  p_loja uuid,
  p_de date,
  p_ate date,
  p_operador uuid default null,
  p_forma public.forma_pagamento default null,
  p_cliente uuid default null,
  p_status public.status_venda default null,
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
  v_user   uuid := (select auth.uid());
  v_papel  public.papel := public.meu_papel(p_loja);
  v_oper   uuid := p_operador;
  v_inicio timestamptz;
  v_fim    timestamptz;
  v_lim    integer := least(greatest(coalesce(p_limite, 50), 1), 200);
  v_res    jsonb;
begin
  if v_papel is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;
  if p_de is null or p_ate is null or p_ate < p_de then
    raise exception 'Período inválido.' using errcode = 'P0001';
  end if;
  if p_ate - p_de > 366 then
    raise exception 'Escolha um período de até um ano.' using errcode = 'P0001';
  end if;
  if v_papel = 'operador' then
    v_oper := v_user;
  end if;
  v_inicio := p_de::timestamp at time zone 'America/Sao_Paulo';
  v_fim := (p_ate + 1)::timestamp at time zone 'America/Sao_Paulo';

  with f as (
    select ve.* from public.vendas ve
     where ve.loja_id = p_loja
       and ve.created_at >= v_inicio and ve.created_at < v_fim
       and (v_oper is null or ve.operador_id = v_oper)
       and (p_cliente is null or ve.cliente_id = p_cliente)
       and (p_status is null or ve.status = p_status)
       and (p_forma is null or exists (select 1 from public.venda_pagamentos p where p.venda_id = ve.id and p.forma = p_forma))
  ),
  pagina as (
    select * from f order by f.created_at desc, f.numero desc
     limit v_lim + 1 offset greatest(coalesce(p_pagina, 0), 0) * v_lim
  )
  select jsonb_build_object(
    'vendas', (select count(*) from f where status = 'concluida'),
    'total', (select coalesce(sum(total_centavos), 0) from f where status = 'concluida'),
    'canceladas', (select count(*) from f where status = 'cancelada'),
    'total_cancelado', (select coalesce(sum(total_centavos), 0) from f where status = 'cancelada'),
    'tem_mais', (select count(*) from pagina) > v_lim,
    'linhas', coalesce((
      select jsonb_agg(jsonb_build_object(
          'venda_id', pg.id, 'numero', pg.numero, 'criada_em', pg.created_at, 'total', pg.total_centavos,
          'status', pg.status, 'entrega', pg.entrega,
          'operador', coalesce(op.nome, ''), 'cliente', cl.nome, 'caixa_numero', cx.numero,
          'itens', (select count(*) from public.venda_itens i where i.venda_id = pg.id),
          'formas', (select coalesce(jsonb_agg(distinct p.forma), '[]'::jsonb) from public.venda_pagamentos p where p.venda_id = pg.id)
        ) order by pg.created_at desc, pg.numero desc)
        from (select * from pagina order by created_at desc, numero desc limit v_lim) pg
        left join public.perfis op on op.id = pg.operador_id
        left join public.clientes cl on cl.id = pg.cliente_id
        left join public.caixas cx on cx.id = pg.caixa_id
    ), '[]'::jsonb)
  ) into v_res;
  return v_res;
end;
$$;

-- ── Histórico do produto: cancelamento devolve ao estoque ────────────────────
create or replace function public.historico_estoque(p_produto uuid, p_limite integer default 60)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.produtos;
begin
  select * into v from public.produtos where id = p_produto;
  if not found then
    raise exception 'Produto não encontrado.' using errcode = 'P0001';
  end if;
  if public.meu_papel(v.loja_id) is null or public.meu_papel(v.loja_id) < 'gerente' then
    raise exception 'Só gerente ou dono vê o histórico do estoque.' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(h order by h.em desc), '[]'::jsonb)
    from (
      (select m.created_at as em, m.tipo::text as tipo, m.quantidade, m.saldo_novo as saldo,
              m.custo_unitario_centavos as custo_unitario, m.custo_medio_centavos as custo_medio,
              m.motivo, m.fornecedor, m.documento, t.nome as tanque, pf.nome as usuario, null::bigint as venda_numero,
              null::text as codigo
         from public.estoque_movimentos m
         left join public.tanques t on t.id = m.tanque_id
         left join public.perfis pf on pf.id = m.criado_por
        where m.produto_id = p_produto
        order by m.created_at desc limit p_limite)
      union all
      -- a venda aconteceu (mesmo se cancelada depois): baixou o estoque
      (select ve.created_at, 'venda', -i.quantidade_base, null, null, null, null, null, null,
              t.nome, pf.nome, ve.numero, null
         from public.venda_itens i
         join public.vendas ve on ve.id = i.venda_id
         left join public.tanques t on t.id = i.tanque_id
         left join public.perfis pf on pf.id = ve.operador_id
        where i.produto_id = p_produto
        order by ve.created_at desc limit p_limite)
      union all
      -- o cancelamento devolveu ao estoque
      (select ve.cancelada_em, 'cancelamento', i.quantidade_base, null, null, null, ve.motivo_cancelamento, null, null,
              t.nome, pf.nome, ve.numero, null
         from public.venda_itens i
         join public.vendas ve on ve.id = i.venda_id and ve.status = 'cancelada'
         left join public.tanques t on t.id = i.tanque_id
         left join public.perfis pf on pf.id = ve.cancelada_por
        where i.produto_id = p_produto
        order by ve.cancelada_em desc limit p_limite)
      union all
      (select c.criado_em, 'codigo_acrescentado', null, null, null, null, null, null, null,
              null, pf.nome, null, c.codigo
         from public.produto_codigos c
         left join public.perfis pf on pf.id = c.criado_por
        where c.produto_id = p_produto
        order by c.criado_em desc limit p_limite)
      union all
      (select c.removido_em, 'codigo_removido', null, null, null, null, null, null, null,
              null, pf.nome, null, c.codigo
         from public.produto_codigos c
         left join public.perfis pf on pf.id = c.removido_por
        where c.produto_id = p_produto and c.removido_em is not null
        order by c.removido_em desc limit p_limite)
      order by 1 desc
      limit p_limite
    ) h
  );
end;
$$;

-- ── Permissões ───────────────────────────────────────────────────────────────
revoke execute on function public.cancelar_venda(uuid, text, boolean) from public, anon;
revoke execute on function public.listar_vendas(uuid, date, date, uuid, public.forma_pagamento, uuid, public.status_venda, integer, integer) from public, anon;
grant execute on function public.cancelar_venda(uuid, text, boolean) to authenticated;
grant execute on function public.listar_vendas(uuid, date, date, uuid, public.forma_pagamento, uuid, public.status_venda, integer, integer) to authenticated;
