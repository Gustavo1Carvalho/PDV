-- =============================================================================
-- Balcão PDV · 0003 · Caixa e vendas
--
-- Regras:
--  * Caixa por OPERADOR: cada usuário abre o seu; vários caixas abertos por loja.
--  * Vendas, itens, pagamentos e movimentos só são gravados pelas funções
--    abaixo (SECURITY DEFINER). Não há política de INSERT/UPDATE/DELETE: a API
--    não consegue escrever nessas tabelas diretamente.
--  * finalizar_venda() recalcula preços no banco (o navegador nunca define
--    preço), numera por loja, baixa estoque/tanque e é idempotente pela
--    chave enviada pelo navegador: tentar de novo nunca duplica a venda.
--  * Custo do item vendido fica em tabela separada (operador não vê custo).
-- =============================================================================

create type public.forma_pagamento as enum ('pix', 'dinheiro', 'debito', 'credito', 'prazo');
create type public.tipo_movimento as enum ('sangria', 'suprimento');
create type public.status_caixa as enum ('aberto', 'fechado');
create type public.status_venda as enum ('concluida', 'cancelada');

-- Limite de desconto do operador (fração do total). Dono ajusta (Fase 3 terá a tela).
alter table public.lojas
  add column desconto_max_operador numeric(5, 4) not null default 0.05
  check (desconto_max_operador between 0 and 1);
grant update (desconto_max_operador) on public.lojas to authenticated;

-- ── Numeração sequencial por loja ────────────────────────────────────────────
create table public.contadores (
  loja_id uuid not null references public.lojas (id) on delete cascade,
  chave   text not null,
  valor   bigint not null default 0,
  primary key (loja_id, chave)
);
alter table public.contadores enable row level security; -- sem políticas: só funções

/** Próximo número da sequência (trava a linha do contador até o fim da transação). */
create function public.proximo_numero(p_loja uuid, p_chave text)
returns bigint
language sql
security definer
set search_path = ''
as $$
  insert into public.contadores as c (loja_id, chave, valor) values (p_loja, p_chave, 1)
  on conflict (loja_id, chave) do update set valor = c.valor + 1
  returning c.valor
$$;

-- ── Caixas ───────────────────────────────────────────────────────────────────
create table public.caixas (
  id                  uuid primary key default gen_random_uuid(),
  loja_id             uuid not null references public.lojas (id) on delete cascade,
  numero              bigint not null,
  operador_id         uuid not null references auth.users (id),
  status              public.status_caixa not null default 'aberto',
  fundo_centavos      bigint not null check (fundo_centavos >= 0),
  aberto_em           timestamptz not null default now(),
  fechado_em          timestamptz,
  fechado_por         uuid references auth.users (id),
  contado_centavos    bigint check (contado_centavos >= 0),
  esperado_centavos   bigint,
  diferenca_centavos  bigint,
  resumo              jsonb,
  observacao          text check (char_length(observacao) <= 500),
  unique (loja_id, id),
  unique (loja_id, numero),
  check ((status = 'aberto') = (fechado_em is null))
);
-- Um caixa aberto por operador em cada loja.
create unique index caixas_um_aberto_por_operador on public.caixas (loja_id, operador_id) where status = 'aberto';
create index caixas_loja_aberto_idx on public.caixas (loja_id, aberto_em desc);

create table public.caixa_movimentos (
  id              uuid primary key default gen_random_uuid(),
  loja_id         uuid not null,
  caixa_id        uuid not null,
  tipo            public.tipo_movimento not null,
  valor_centavos  bigint not null check (valor_centavos > 0),
  motivo          text check (char_length(motivo) <= 200),
  criado_por      uuid not null references auth.users (id),
  created_at      timestamptz not null default now(),
  foreign key (loja_id, caixa_id) references public.caixas (loja_id, id) on delete cascade
);
create index caixa_movimentos_caixa_idx on public.caixa_movimentos (caixa_id);

-- ── Vendas ───────────────────────────────────────────────────────────────────
create table public.vendas (
  id                     uuid primary key default gen_random_uuid(),
  loja_id                uuid not null references public.lojas (id) on delete cascade,
  numero                 bigint not null,
  caixa_id               uuid not null,
  operador_id            uuid not null references auth.users (id),
  funcionario_id         uuid,
  cliente_id             uuid,
  chave_idempotencia     uuid not null,
  subtotal_centavos      bigint not null check (subtotal_centavos >= 0),
  desconto_centavos      bigint not null default 0 check (desconto_centavos >= 0),
  taxa_entrega_centavos  bigint not null default 0 check (taxa_entrega_centavos >= 0),
  total_centavos         bigint not null check (total_centavos >= 0),
  entrega                boolean not null default false,
  endereco_entrega       text check (char_length(endereco_entrega) <= 300),
  status                 public.status_venda not null default 'concluida',
  created_at             timestamptz not null default now(),
  -- cancelamento (Fase 3)
  cancelada_em           timestamptz,
  cancelada_por          uuid references auth.users (id),
  motivo_cancelamento    text check (char_length(motivo_cancelamento) <= 300),
  unique (loja_id, id),
  unique (loja_id, numero),
  unique (loja_id, chave_idempotencia),
  foreign key (loja_id, caixa_id) references public.caixas (loja_id, id),
  foreign key (loja_id, funcionario_id) references public.funcionarios (loja_id, id),
  foreign key (loja_id, cliente_id) references public.clientes (loja_id, id),
  check (not entrega or cliente_id is not null)
);
create index vendas_loja_data_idx on public.vendas (loja_id, created_at desc);
create index vendas_caixa_idx on public.vendas (caixa_id);

create table public.venda_itens (
  id                        uuid primary key default gen_random_uuid(),
  loja_id                   uuid not null,
  venda_id                  uuid not null,
  produto_id                uuid,
  -- retrato do momento da venda
  nome                      text not null,
  unidade                   public.unidade not null,
  modo                      text not null default 'UN' check (modo in ('UN', 'CX')),
  unidades_caixa            integer,
  quantidade                numeric(14, 3) not null check (quantidade > 0),
  quantidade_base           numeric(14, 3) not null, -- em unidades de estoque (CX × unidades), para estornar
  preco_unitario_centavos   bigint not null check (preco_unitario_centavos >= 0),
  total_centavos            bigint not null check (total_centavos >= 0),
  combustivel               boolean not null default false,
  bico_id                   uuid,
  tanque_id                 uuid,
  unique (loja_id, id),
  foreign key (loja_id, venda_id) references public.vendas (loja_id, id) on delete cascade,
  foreign key (loja_id, produto_id) references public.produtos (loja_id, id) on delete set null (produto_id),
  foreign key (loja_id, tanque_id) references public.tanques (loja_id, id) on delete set null (tanque_id),
  foreign key (bico_id) references public.bicos (id) on delete set null
);
create index venda_itens_venda_idx on public.venda_itens (venda_id);
create index venda_itens_produto_idx on public.venda_itens (loja_id, produto_id);

-- Custo do momento da venda: só dono e gerente leem.
create table public.venda_item_custos (
  item_id                  uuid primary key,
  loja_id                  uuid not null,
  custo_unitario_centavos  bigint not null check (custo_unitario_centavos >= 0),
  foreign key (loja_id, item_id) references public.venda_itens (loja_id, id) on delete cascade
);

create table public.venda_pagamentos (
  id                  uuid primary key default gen_random_uuid(),
  loja_id             uuid not null,
  venda_id            uuid not null,
  forma               public.forma_pagamento not null,
  valor_centavos      bigint not null check (valor_centavos > 0), -- quanto abate do total
  recebido_centavos   bigint not null check (recebido_centavos >= valor_centavos),
  troco_centavos      bigint not null default 0 check (troco_centavos >= 0),
  foreign key (loja_id, venda_id) references public.vendas (loja_id, id) on delete cascade,
  check (troco_centavos = recebido_centavos - valor_centavos),
  check (forma = 'dinheiro' or troco_centavos = 0)
);
create index venda_pagamentos_venda_idx on public.venda_pagamentos (venda_id);

-- ── RLS ──────────────────────────────────────────────────────────────────────
alter table public.caixas            enable row level security;
alter table public.caixa_movimentos  enable row level security;
alter table public.vendas            enable row level security;
alter table public.venda_itens       enable row level security;
alter table public.venda_item_custos enable row level security;
alter table public.venda_pagamentos  enable row level security;

-- Operador vê os próprios caixas; gerente e dono veem todos da loja.
create policy caixas_select on public.caixas for select to authenticated
  using (
    loja_id in (select public.minhas_lojas('gerente'))
    or (operador_id = (select auth.uid()) and loja_id in (select public.minhas_lojas()))
  );
create policy caixa_movimentos_select on public.caixa_movimentos for select to authenticated
  using (caixa_id in (select c.id from public.caixas c)); -- herda o filtro de caixas_select

create policy vendas_select on public.vendas for select to authenticated
  using (loja_id in (select public.minhas_lojas()));
create policy venda_itens_select on public.venda_itens for select to authenticated
  using (loja_id in (select public.minhas_lojas()));
create policy venda_pagamentos_select on public.venda_pagamentos for select to authenticated
  using (loja_id in (select public.minhas_lojas()));
create policy venda_item_custos_select on public.venda_item_custos for select to authenticated
  using (loja_id in (select public.minhas_lojas('gerente')));

-- =============================================================================
-- Funções
-- =============================================================================

/** Recusa operar em loja bloqueada ou cancelada. */
create function public._exigir_loja_operante(p_loja uuid)
returns public.lojas
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.lojas;
begin
  select * into v from public.lojas where id = p_loja;
  if not found then
    raise exception 'Loja não encontrada.' using errcode = 'P0001';
  end if;
  if v.status in ('bloqueada', 'cancelada') then
    raise exception 'Loja bloqueada. Regularize a assinatura para voltar a vender.' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

/** Resumo do caixa (sem checar permissão: uso interno). */
create function public._resumo_caixa(p_caixa uuid)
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
  pag as (
    select p.forma, sum(p.valor_centavos)::bigint as total
    from public.venda_pagamentos p join v on v.id = p.venda_id
    group by p.forma
  ),
  mov as (
    select
      coalesce(sum(m.valor_centavos) filter (where m.tipo = 'suprimento'), 0)::bigint as suprimentos,
      coalesce(sum(m.valor_centavos) filter (where m.tipo = 'sangria'), 0)::bigint as sangrias
    from public.caixa_movimentos m join c on m.caixa_id = c.id
  ),
  formas as (
    select f.forma, coalesce(pag.total, 0)::bigint as total
    from unnest(enum_range(null::public.forma_pagamento)) as f(forma)
    left join pag on pag.forma = f.forma
  ),
  -- Acerto por frentista/vendedor: vendas e total…
  func as (
    select v.funcionario_id, fu.nome, count(*)::int as vendas, sum(v.total_centavos)::bigint as total
    from v join public.funcionarios fu on fu.id = v.funcionario_id
    group by v.funcionario_id, fu.nome
  ),
  -- …litros e número de abastecimentos (posto)…
  func_comb as (
    select v.funcionario_id, sum(i.quantidade) as litros, count(*)::int as abastecimentos
    from v join public.venda_itens i on i.venda_id = v.id and i.combustivel
    group by v.funcionario_id
  ),
  -- …e quanto entrou em cada forma de pagamento (o que o frentista entrega no acerto).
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
    'dinheiro_esperado',
      c.fundo_centavos + coalesce((select total from pag where forma = 'dinheiro'), 0) + mov.suprimentos - mov.sangrias,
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
  from c, mov
$$;

/** Caixa do usuário com permissão: o próprio operador, ou gerente/dono da loja. Trava a linha. */
create function public._caixa_autorizado(p_caixa uuid)
returns public.caixas
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.caixas;
  v_papel public.papel;
begin
  select * into v from public.caixas where id = p_caixa for update;
  if not found then
    raise exception 'Caixa não encontrado.' using errcode = 'P0001';
  end if;
  v_papel := public.meu_papel(v.loja_id);
  if v_papel is null or (v.operador_id <> (select auth.uid()) and v_papel < 'gerente') then
    raise exception 'Você não tem acesso a este caixa.' using errcode = '42501';
  end if;
  return v;
end;
$$;

/** Abre o caixa do usuário atual com o fundo de troco. Retorna o id. */
create function public.abrir_caixa(p_loja uuid, p_fundo_centavos bigint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_id uuid;
begin
  if v_user is null or public.meu_papel(p_loja) is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;
  perform public._exigir_loja_operante(p_loja);
  if p_fundo_centavos is null or p_fundo_centavos < 0 then
    raise exception 'Fundo de troco inválido.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.caixas where loja_id = p_loja and operador_id = v_user and status = 'aberto') then
    raise exception 'Você já tem um caixa aberto.' using errcode = 'P0001';
  end if;

  insert into public.caixas (loja_id, numero, operador_id, fundo_centavos)
  values (p_loja, public.proximo_numero(p_loja, 'caixa'), v_user, p_fundo_centavos)
  returning id into v_id;
  return v_id;
end;
$$;

/** Sangria ou suprimento no caixa aberto. */
create function public.movimentar_caixa(p_caixa uuid, p_tipo public.tipo_movimento, p_valor_centavos bigint, p_motivo text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.caixas;
  v_id uuid;
begin
  v := public._caixa_autorizado(p_caixa);
  if v.status <> 'aberto' then
    raise exception 'Este caixa já foi fechado.' using errcode = 'P0001';
  end if;
  if p_valor_centavos is null or p_valor_centavos <= 0 then
    raise exception 'Informe um valor maior que zero.' using errcode = 'P0001';
  end if;
  if p_tipo = 'sangria' and p_valor_centavos > (public._resumo_caixa(p_caixa) ->> 'dinheiro_esperado')::bigint then
    raise exception 'Sangria maior que o dinheiro que deveria estar no caixa.' using errcode = 'P0001';
  end if;

  insert into public.caixa_movimentos (loja_id, caixa_id, tipo, valor_centavos, motivo, criado_por)
  values (v.loja_id, v.id, p_tipo, p_valor_centavos, nullif(btrim(p_motivo), ''), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

/** Resumo do caixa (vendas por forma, movimentos, esperado, acerto por funcionário). */
create function public.resumo_caixa(p_caixa uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._caixa_autorizado(p_caixa);
  return public._resumo_caixa(p_caixa);
end;
$$;

/** Fecha o caixa com o valor contado. Retorna o resumo com esperado e diferença. */
create function public.fechar_caixa(p_caixa uuid, p_contado_centavos bigint, p_observacao text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.caixas;
  v_resumo jsonb;
  v_esperado bigint;
begin
  v := public._caixa_autorizado(p_caixa);
  if v.status <> 'aberto' then
    raise exception 'Este caixa já foi fechado.' using errcode = 'P0001';
  end if;
  if p_contado_centavos is null or p_contado_centavos < 0 then
    raise exception 'Informe o valor contado na gaveta.' using errcode = 'P0001';
  end if;

  v_resumo := public._resumo_caixa(p_caixa);
  v_esperado := (v_resumo ->> 'dinheiro_esperado')::bigint;
  v_resumo := v_resumo || jsonb_build_object('contado', p_contado_centavos, 'diferenca', p_contado_centavos - v_esperado);

  update public.caixas set
    status = 'fechado',
    fechado_em = now(),
    fechado_por = (select auth.uid()),
    contado_centavos = p_contado_centavos,
    esperado_centavos = v_esperado,
    diferenca_centavos = p_contado_centavos - v_esperado,
    resumo = v_resumo,
    observacao = nullif(btrim(p_observacao), '')
  where id = p_caixa;

  return v_resumo;
end;
$$;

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
create function public.finalizar_venda(p_venda jsonb)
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
      returning estoque_litros into v_saldo;
      if v_saldo < 0 then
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
        if v_saldo < 0 then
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

-- ── Permissões das funções ───────────────────────────────────────────────────
revoke execute on function public.proximo_numero(uuid, text) from public, anon, authenticated;
revoke execute on function public._exigir_loja_operante(uuid) from public, anon, authenticated;
revoke execute on function public._resumo_caixa(uuid) from public, anon, authenticated;
revoke execute on function public._caixa_autorizado(uuid) from public, anon, authenticated;

revoke execute on function public.abrir_caixa(uuid, bigint) from public, anon;
revoke execute on function public.movimentar_caixa(uuid, public.tipo_movimento, bigint, text) from public, anon;
revoke execute on function public.resumo_caixa(uuid) from public, anon;
revoke execute on function public.fechar_caixa(uuid, bigint, text) from public, anon;
revoke execute on function public.finalizar_venda(jsonb) from public, anon;
grant execute on function public.abrir_caixa(uuid, bigint) to authenticated;
grant execute on function public.movimentar_caixa(uuid, public.tipo_movimento, bigint, text) to authenticated;
grant execute on function public.resumo_caixa(uuid) to authenticated;
grant execute on function public.fechar_caixa(uuid, bigint, text) to authenticated;
grant execute on function public.finalizar_venda(jsonb) to authenticated;
