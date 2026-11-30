-- ════════════════════════════════════════════════════════════════════════════
-- Etapa 2D: ajustes depois do teste da venda
--
-- 1. Estoque "não contado": produto/tanque que nunca teve contagem não aparece
--    como "sem estoque" nem gera aviso/bloqueio na venda.
-- 2. Fechamento guarda quanto ficou na gaveta; a abertura seguinte sugere
--    esse valor como fundo de troco.
-- 3. painel_hoje(): resumo do dia para o painel (calculado no banco).
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Estoque contado ───────────────────────────────────────────────────────
alter table public.produtos add column estoque_contado_em timestamptz;
alter table public.tanques add column estoque_contado_em timestamptz;
comment on column public.produtos.estoque_contado_em is
  'Quando o estoque passou a ser controlado (contagem/entrada). Nulo = nunca contado: a venda não avisa nem bloqueia.';
comment on column public.tanques.estoque_contado_em is
  'Quando o tanque foi medido pela primeira vez. Nulo = sem medição: a venda não avisa nem bloqueia.';

-- ── 2. Quanto fica na gaveta ─────────────────────────────────────────────────
alter table public.caixas
  add column deixado_centavos bigint,
  add constraint caixas_deixado_valido check (
    deixado_centavos is null or (deixado_centavos >= 0 and deixado_centavos <= contado_centavos)
  );
comment on column public.caixas.deixado_centavos is
  'Dinheiro que ficou na gaveta no fechamento (troco do próximo caixa). O resto foi retirado.';

drop function public.fechar_caixa(uuid, bigint, text);

/**
 * Fecha o caixa com o valor contado e quanto fica na gaveta para o próximo
 * caixa (padrão: tudo o que foi contado). Retorna o resumo final.
 */
create function public.fechar_caixa(
  p_caixa uuid,
  p_contado_centavos bigint,
  p_observacao text default null,
  p_deixado_centavos bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.caixas;
  v_resumo jsonb;
  v_esperado bigint;
  v_deixado bigint;
begin
  v := public._caixa_autorizado(p_caixa);
  if v.status <> 'aberto' then
    raise exception 'Este caixa já foi fechado.' using errcode = 'P0001';
  end if;
  if p_contado_centavos is null or p_contado_centavos < 0 then
    raise exception 'Informe o valor contado na gaveta.' using errcode = 'P0001';
  end if;
  v_deixado := coalesce(p_deixado_centavos, p_contado_centavos);
  if v_deixado < 0 or v_deixado > p_contado_centavos then
    raise exception 'O valor que fica na gaveta não pode ser maior que o dinheiro contado.' using errcode = 'P0001';
  end if;

  v_resumo := public._resumo_caixa(p_caixa);
  v_esperado := (v_resumo ->> 'dinheiro_esperado')::bigint;
  v_resumo := v_resumo || jsonb_build_object(
    'contado', p_contado_centavos,
    'diferenca', p_contado_centavos - v_esperado,
    'deixado', v_deixado
  );

  update public.caixas set
    status = 'fechado',
    fechado_em = now(),
    fechado_por = (select auth.uid()),
    contado_centavos = p_contado_centavos,
    esperado_centavos = v_esperado,
    diferenca_centavos = p_contado_centavos - v_esperado,
    deixado_centavos = v_deixado,
    resumo = v_resumo,
    observacao = nullif(btrim(p_observacao), '')
  where id = p_caixa;

  return v_resumo;
end;
$$;

/**
 * Fundo de troco sugerido: o que ficou na gaveta no último fechamento da loja
 * (de qualquer operador — a gaveta é física). Nulo se nunca houve fechamento.
 */
create function public.sugestao_fundo(p_loja uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(c.deixado_centavos, c.contado_centavos)
    from public.caixas c
   where c.loja_id = p_loja
     and c.status = 'fechado'
     and public.meu_papel(p_loja) is not null
   order by c.fechado_em desc
   limit 1
$$;


-- ── 1b. Venda: aviso/bloqueio de estoque só para o que já foi contado ───────
-- (mesma função da migração anterior; mudam só as condições de estoque)
/**
 * Finaliza uma venda numa única transação.
 *
 * Entrada (jsonb):
 * {
 *   "loja_id": uuid, "chave": uuid (gerada no navegador, uma por venda),
 *   "itens": [{ "produto_id": uuid, "quantidade": "1.250", "modo": "UN"|"CX",
 *               "bico_id": uuid, "valor_centavos": 5000 (posto: venda por valor) }],
 *   "pagamentos": [{ "forma": "pix"|"dinheiro"|..., "valor_centavos": n, "recebido_centavos": n }],
 *   "desconto_centavos": n, "funcionario_id": uuid, "cliente_id": uuid,
 *   "entrega": { "ativa": true, "taxa_centavos": n, "endereco": "..." }
 * }
 * Saída: { venda_id, numero, total_centavos, troco_centavos, repetida, avisos[] }
 */
create or replace function public.finalizar_venda(p_venda jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user      uuid := (select auth.uid());
  v_loja      uuid;
  v_chave     uuid;
  v_papel     public.papel;
  v_lj        public.lojas;
  v_caixa     uuid;
  v_venda     uuid;
  v_numero    bigint;
  v_rep       record;
  v_item      jsonb;
  v_prod      public.produtos;
  v_custo     bigint;
  v_bico_id   uuid;
  v_tanque_id uuid;
  v_qtd       numeric;
  v_base      numeric;
  v_saldo     numeric;
  v_contado   boolean;
  v_preco     bigint;
  v_tot_item  bigint;
  v_custo_un  bigint;
  v_modo      text;
  v_item_id   uuid;
  v_subtotal  bigint := 0;
  v_desconto  bigint;
  v_taxa      bigint := 0;
  v_total     bigint;
  v_entrega   boolean;
  v_endereco  text;
  v_cliente   uuid;
  v_func      uuid;
  v_pag       jsonb;
  v_forma     public.forma_pagamento;
  v_valor     bigint;
  v_recebido  bigint;
  v_soma_pag  bigint := 0;
  v_troco     bigint := 0;
  v_avisos    jsonb := '[]'::jsonb;
  v_tem_comb  boolean := false;
begin
  if v_user is null then
    raise exception 'Faça login para vender.' using errcode = '42501';
  end if;

  begin
    v_loja := (p_venda ->> 'loja_id')::uuid;
    v_chave := (p_venda ->> 'chave')::uuid;
    v_cliente := nullif(p_venda ->> 'cliente_id', '')::uuid;
    v_func := nullif(p_venda ->> 'funcionario_id', '')::uuid;
    v_desconto := coalesce((p_venda ->> 'desconto_centavos')::bigint, 0);
    v_entrega := coalesce((p_venda -> 'entrega' ->> 'ativa')::boolean, false);
  exception when others then
    raise exception 'Dados da venda inválidos.' using errcode = 'P0001';
  end;
  if v_loja is null or v_chave is null then
    raise exception 'Dados da venda inválidos.' using errcode = 'P0001';
  end if;

  v_papel := public.meu_papel(v_loja);
  if v_papel is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;

  -- Idempotência: a mesma chave nunca gera duas vendas (trava + consulta).
  perform pg_advisory_xact_lock(hashtextextended(v_loja::text || ':' || v_chave::text, 0));
  select ve.id, ve.numero, ve.total_centavos,
         coalesce((select sum(p.troco_centavos) from public.venda_pagamentos p where p.venda_id = ve.id), 0) as troco
    into v_rep
    from public.vendas ve
   where ve.loja_id = v_loja and ve.chave_idempotencia = v_chave;
  if found then
    return jsonb_build_object('venda_id', v_rep.id, 'numero', v_rep.numero, 'total_centavos', v_rep.total_centavos,
                              'troco_centavos', v_rep.troco, 'repetida', true, 'avisos', '[]'::jsonb);
  end if;

  v_lj := public._exigir_loja_operante(v_loja);

  select c.id into v_caixa from public.caixas c
   where c.loja_id = v_loja and c.operador_id = v_user and c.status = 'aberto';
  if v_caixa is null then
    raise exception 'Abra o caixa antes de vender.' using errcode = 'P0001';
  end if;

  if jsonb_typeof(p_venda -> 'itens') is distinct from 'array' or jsonb_array_length(p_venda -> 'itens') = 0 then
    raise exception 'Adicione pelo menos um item à venda.' using errcode = 'P0001';
  end if;
  if v_func is not null and not exists (select 1 from public.funcionarios f where f.id = v_func and f.loja_id = v_loja and f.ativo) then
    raise exception 'Frentista ou vendedor não encontrado.' using errcode = 'P0001';
  end if;
  if v_cliente is not null and not exists (select 1 from public.clientes c where c.id = v_cliente and c.loja_id = v_loja and c.ativo) then
    raise exception 'Cliente não encontrado.' using errcode = 'P0001';
  end if;

  v_numero := public.proximo_numero(v_loja, 'venda');
  insert into public.vendas (loja_id, numero, caixa_id, operador_id, funcionario_id, cliente_id, chave_idempotencia,
                             subtotal_centavos, total_centavos)
  values (v_loja, v_numero, v_caixa, v_user, v_func, v_cliente, v_chave, 0, 0)
  returning id into v_venda;

  -- ── Itens ──────────────────────────────────────────────────────────────────
  for v_item in select * from jsonb_array_elements(p_venda -> 'itens') loop
    select * into v_prod from public.produtos p
     where p.id = (v_item ->> 'produto_id')::uuid and p.loja_id = v_loja and p.ativo
     for update;
    if not found then
      raise exception 'Produto não encontrado ou inativo.' using errcode = 'P0001';
    end if;
    select pc.custo_centavos into v_custo from public.produto_custos pc where pc.produto_id = v_prod.id;
    v_custo := coalesce(v_custo, 0);
    v_modo := coalesce(v_item ->> 'modo', 'UN');
    v_bico_id := null;
    v_tanque_id := null;

    if v_prod.combustivel then
      v_tem_comb := true;
      select b.id, b.tanque_id into v_bico_id, v_tanque_id
        from public.bicos b join public.tanques t on t.id = b.tanque_id
       where b.id = (v_item ->> 'bico_id')::uuid and b.loja_id = v_loja and b.ativo and t.produto_id = v_prod.id;
      if v_bico_id is null then
        raise exception 'Escolha um bico de % para este abastecimento.', v_prod.nome using errcode = 'P0001';
      end if;
      v_preco := v_prod.preco_centavos;
      if v_item ? 'valor_centavos' then
        -- Venda por valor: o total é exatamente o valor pedido; litros truncados no mililitro.
        v_tot_item := (v_item ->> 'valor_centavos')::bigint;
        if v_tot_item is null or v_tot_item <= 0 then
          raise exception 'Valor do abastecimento inválido.' using errcode = 'P0001';
        end if;
        v_qtd := floor(v_tot_item * 1000.0 / v_preco) / 1000;
      else
        v_qtd := (v_item ->> 'quantidade')::numeric;
        if v_qtd is null or v_qtd <= 0 or v_qtd <> round(v_qtd, 3) then
          raise exception 'Quantidade inválida para %.', v_prod.nome using errcode = 'P0001';
        end if;
        v_tot_item := round(v_qtd * v_preco)::bigint;
      end if;
      if v_qtd <= 0 then
        raise exception 'Valor muito baixo para abastecer.' using errcode = 'P0001';
      end if;
      v_modo := 'UN';
      v_base := v_qtd;
      v_custo_un := v_custo;

      update public.tanques set estoque_litros = estoque_litros - v_qtd where id = v_tanque_id
      returning estoque_litros, estoque_contado_em is not null into v_saldo, v_contado;
      -- Tanque nunca medido: baixa o saldo, mas não avisa nem bloqueia.
      if v_saldo < 0 and v_contado then
        if v_lj.venda_sem_estoque = 'bloquear' then
          raise exception 'Combustível insuficiente no tanque de % (disponível: % L).', v_prod.nome, v_saldo + v_qtd using errcode = 'P0001';
        end if;
        v_avisos := v_avisos || jsonb_build_object('produto', v_prod.nome, 'estoque', v_saldo);
      end if;
    else
      v_qtd := (v_item ->> 'quantidade')::numeric;
      if v_qtd is null or v_qtd <= 0 or v_qtd <> round(v_qtd, 3) then
        raise exception 'Quantidade inválida para %.', v_prod.nome using errcode = 'P0001';
      end if;
      if v_modo = 'CX' then
        if v_prod.unidades_caixa is null then
          raise exception '% não é vendido por caixa.', v_prod.nome using errcode = 'P0001';
        end if;
        v_preco := v_prod.preco_caixa_centavos;
        v_base := v_qtd * v_prod.unidades_caixa;
        v_custo_un := v_custo * v_prod.unidades_caixa;
      elsif v_modo = 'UN' then
        v_preco := v_prod.preco_centavos;
        v_base := v_qtd;
        v_custo_un := v_custo;
      else
        raise exception 'Modo de venda inválido.' using errcode = 'P0001';
      end if;
      if (v_modo = 'CX' or v_prod.unidade = 'UN') and v_qtd <> trunc(v_qtd) then
        raise exception 'A quantidade de % precisa ser um número inteiro.', v_prod.nome using errcode = 'P0001';
      end if;
      v_tot_item := round(v_qtd * v_preco)::bigint; -- meio para cima, igual ao totalItem() do app

      if v_prod.controla_estoque then
        update public.produtos set estoque = estoque - v_base where id = v_prod.id
        returning estoque into v_saldo;
        -- Produto nunca contado: baixa o saldo, mas não avisa nem bloqueia.
        if v_saldo < 0 and v_prod.estoque_contado_em is not null then
          if v_lj.venda_sem_estoque = 'bloquear' then
            raise exception 'Estoque insuficiente de % (disponível: %).', v_prod.nome, v_saldo + v_base using errcode = 'P0001';
          end if;
          v_avisos := v_avisos || jsonb_build_object('produto', v_prod.nome, 'estoque', v_saldo);
        end if;
      end if;
    end if;

    insert into public.venda_itens (loja_id, venda_id, produto_id, nome, unidade, modo, unidades_caixa,
                                    quantidade, quantidade_base, preco_unitario_centavos, total_centavos,
                                    combustivel, bico_id, tanque_id)
    values (v_loja, v_venda, v_prod.id, v_prod.nome, v_prod.unidade, v_modo,
            case when v_modo = 'CX' then v_prod.unidades_caixa end,
            v_qtd, v_base, v_preco, v_tot_item, v_prod.combustivel, v_bico_id, v_tanque_id)
    returning id into v_item_id;
    insert into public.venda_item_custos (item_id, loja_id, custo_unitario_centavos) values (v_item_id, v_loja, v_custo_un);

    v_subtotal := v_subtotal + v_tot_item;
  end loop;

  if v_tem_comb and v_func is null then
    raise exception 'Escolha o frentista do abastecimento.' using errcode = 'P0001';
  end if;

  -- ── Desconto ───────────────────────────────────────────────────────────────
  if v_desconto < 0 or v_desconto > v_subtotal then
    raise exception 'Desconto inválido.' using errcode = 'P0001';
  end if;
  if v_papel = 'operador' and v_desconto > floor(v_subtotal * v_lj.desconto_max_operador) then
    raise exception '%', format('Desconto acima do seu limite (%s%% do total). Peça a um gerente.',
      round(v_lj.desconto_max_operador * 100)) using errcode = 'P0001';
  end if;

  -- ── Entrega ────────────────────────────────────────────────────────────────
  if v_entrega then
    if v_cliente is null then
      raise exception 'Entrega exige um cliente.' using errcode = 'P0001';
    end if;
    v_taxa := coalesce((p_venda -> 'entrega' ->> 'taxa_centavos')::bigint, 0);
    if v_taxa < 0 then
      raise exception 'Taxa de entrega inválida.' using errcode = 'P0001';
    end if;
    v_endereco := nullif(btrim(p_venda -> 'entrega' ->> 'endereco'), '');
    if v_endereco is null then
      select c.endereco into v_endereco from public.clientes c where c.id = v_cliente;
    end if;
    if v_endereco is null then
      raise exception 'Informe o endereço de entrega.' using errcode = 'P0001';
    end if;
  end if;

  v_total := v_subtotal - v_desconto + v_taxa;

  -- ── Pagamentos (pode dividir) ──────────────────────────────────────────────
  if v_total > 0 and (jsonb_typeof(p_venda -> 'pagamentos') is distinct from 'array'
                      or jsonb_array_length(p_venda -> 'pagamentos') = 0) then
    raise exception 'Informe a forma de pagamento.' using errcode = 'P0001';
  end if;
  for v_pag in select * from jsonb_array_elements(coalesce(p_venda -> 'pagamentos', '[]'::jsonb)) loop
    begin
      v_forma := (v_pag ->> 'forma')::public.forma_pagamento;
      v_valor := (v_pag ->> 'valor_centavos')::bigint;
      v_recebido := coalesce((v_pag ->> 'recebido_centavos')::bigint, v_valor);
    exception when others then
      raise exception 'Forma de pagamento inválida.' using errcode = 'P0001';
    end;
    if v_valor is null or v_valor <= 0 then
      raise exception 'Valor de pagamento inválido.' using errcode = 'P0001';
    end if;
    if v_forma = 'prazo' and v_cliente is null then
      raise exception 'Venda a prazo exige um cliente.' using errcode = 'P0001';
    end if;
    if v_forma = 'dinheiro' then
      if v_recebido < v_valor then
        raise exception 'Valor recebido menor que o valor em dinheiro.' using errcode = 'P0001';
      end if;
    else
      v_recebido := v_valor;
    end if;

    insert into public.venda_pagamentos (loja_id, venda_id, forma, valor_centavos, recebido_centavos, troco_centavos)
    values (v_loja, v_venda, v_forma, v_valor, v_recebido, v_recebido - v_valor);
    v_soma_pag := v_soma_pag + v_valor;
    v_troco := v_troco + (v_recebido - v_valor);
  end loop;

  if v_soma_pag <> v_total then
    raise exception 'A soma dos pagamentos não fecha com o total da venda.' using errcode = 'P0001';
  end if;

  update public.vendas set
    subtotal_centavos = v_subtotal,
    desconto_centavos = v_desconto,
    taxa_entrega_centavos = v_taxa,
    total_centavos = v_total,
    entrega = v_entrega,
    endereco_entrega = v_endereco
  where id = v_venda;

  return jsonb_build_object('venda_id', v_venda, 'numero', v_numero, 'total_centavos', v_total,
                            'troco_centavos', v_troco, 'repetida', false, 'avisos', v_avisos);
end;
$$;

-- ── 3. Painel: resumo de hoje ────────────────────────────────────────────────
/**
 * Resumo do dia (fuso de São Paulo) até agora, comparado com o mesmo dia da
 * semana passada até a mesma hora. Gerente/dono veem a loja toda; operador vê
 * só as próprias vendas e o próprio caixa.
 */
create function public.painel_hoje(p_loja uuid)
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
  cx as (
    select c.id, c.numero, c.aberto_em, coalesce(pf.nome, '') as operador,
           (select count(*) from public.vendas x where x.caixa_id = c.id and x.status = 'concluida')::int as vendas,
           (select coalesce(sum(x.total_centavos), 0) from public.vendas x where x.caixa_id = c.id and x.status = 'concluida')::bigint as total
      from public.caixas c
      left join public.perfis pf on pf.id = c.operador_id
     where c.loja_id = p_loja and c.status = 'aberto'
       and (v_toda or c.operador_id = v_user)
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
    'caixas_abertos', coalesce((select jsonb_agg(jsonb_build_object(
        'caixa_id', id, 'numero', numero, 'aberto_em', aberto_em, 'operador', operador, 'vendas', vendas, 'total', total
      ) order by aberto_em) from cx), '[]'::jsonb),
    'ultimas', coalesce((select jsonb_agg(jsonb_build_object(
        'venda_id', id, 'numero', numero, 'criada_em', created_at, 'total', total_centavos, 'itens', itens, 'formas', to_jsonb(formas)
      ) order by created_at desc) from ult), '[]'::jsonb),
    'ja_vendeu', exists (select 1 from public.vendas x where x.loja_id = p_loja)
  ) into v_res;

  return v_res;
end;
$$;

-- ── Permissões ───────────────────────────────────────────────────────────────
revoke execute on function public.fechar_caixa(uuid, bigint, text, bigint) from public, anon;
revoke execute on function public.sugestao_fundo(uuid) from public, anon;
revoke execute on function public.painel_hoje(uuid) from public, anon;
revoke execute on function public.finalizar_venda(jsonb) from public, anon;
grant execute on function public.fechar_caixa(uuid, bigint, text, bigint) to authenticated;
grant execute on function public.sugestao_fundo(uuid) to authenticated;
grant execute on function public.painel_hoje(uuid) to authenticated;
grant execute on function public.finalizar_venda(jsonb) to authenticated;
