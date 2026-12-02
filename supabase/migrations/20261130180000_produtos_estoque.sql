-- ════════════════════════════════════════════════════════════════════════════
-- Etapa 3A: produtos e estoque
--
-- • Cadastro/edição de produto por função (valida tudo e guarda o custo).
-- • Operador pode só vincular código de barras (fica registrado quem e quando).
-- • Movimentos de estoque: entrada (custo médio), contagem e ajuste.
-- • Posto: descarga no tanque e medição pela régua.
-- • Etiqueta de balança configurável por loja (padrão: 2 + código de 4 dígitos
--   + preço total), lida de novo pelo banco na finalizar_venda.
-- • Importação de planilha numa transação só.
-- • O estoque só muda pelas funções: as colunas de saldo não aceitam escrita direta.
-- ════════════════════════════════════════════════════════════════════════════

-- ── Etiqueta de balança (por loja) ───────────────────────────────────────────
alter table public.lojas
  add column balanca_prefixo text not null default '2' check (balanca_prefixo ~ '^[0-9]$'),
  add column balanca_digitos_codigo smallint not null default 4 check (balanca_digitos_codigo between 4 and 6),
  add column balanca_tipo text not null default 'preco' check (balanca_tipo in ('preco', 'peso')),
  add column balanca_digitos_valor smallint not null default 5 check (balanca_digitos_valor in (5, 6)),
  add constraint lojas_balanca_cabe check (balanca_digitos_codigo + balanca_digitos_valor <= 11);
comment on column public.lojas.balanca_tipo is
  'Etiqueta EAN-13: prefixo + código do produto + (preço total em centavos | peso em gramas) + dígito verificador.';
grant update (balanca_prefixo, balanca_digitos_codigo, balanca_tipo, balanca_digitos_valor) on public.lojas to authenticated;

alter table public.produtos
  add column codigo_balanca text check (codigo_balanca ~ '^[0-9]{4,6}$'),
  add column codigo_vinculado_por uuid references auth.users (id) on delete set null,
  add column codigo_vinculado_em timestamptz,
  add constraint produtos_balanca_so_kg check (codigo_balanca is null or unidade = 'KG');
create unique index produtos_balanca_uniq on public.produtos (loja_id, codigo_balanca) where codigo_balanca is not null;

-- ── Movimentos de estoque ────────────────────────────────────────────────────
create type public.tipo_mov_estoque as enum ('entrada', 'contagem', 'ajuste', 'descarga', 'medicao');

create table public.estoque_movimentos (
  id                      uuid primary key default gen_random_uuid(),
  loja_id                 uuid not null references public.lojas (id) on delete cascade,
  produto_id              uuid not null,
  tanque_id               uuid,
  tipo                    public.tipo_mov_estoque not null,
  quantidade              numeric(14, 3) not null,       -- entrada/descarga: o que chegou; contagem/medição/ajuste: a diferença
  saldo_anterior          numeric(14, 3) not null,
  saldo_novo              numeric(14, 3) not null,
  estava_contado          boolean not null,
  custo_unitario_centavos bigint check (custo_unitario_centavos >= 0), -- custo pago por unidade (entrada/descarga)
  custo_medio_centavos    bigint check (custo_medio_centavos >= 0),    -- custo médio depois do movimento
  motivo                  text check (char_length(motivo) <= 200),
  fornecedor              text check (char_length(fornecedor) <= 120),
  documento               text check (char_length(documento) <= 60),
  criado_por              uuid not null references auth.users (id),
  created_at              timestamptz not null default now(),
  foreign key (loja_id, produto_id) references public.produtos (loja_id, id) on delete cascade,
  foreign key (loja_id, tanque_id) references public.tanques (loja_id, id) on delete cascade
);
create index estoque_movimentos_produto_idx on public.estoque_movimentos (produto_id, created_at desc);
create index estoque_movimentos_loja_idx on public.estoque_movimentos (loja_id, created_at desc);
alter table public.estoque_movimentos enable row level security;
-- Tem custo: só gerente e dono leem. Escrita só pelas funções.
create policy estoque_movimentos_select on public.estoque_movimentos for select to authenticated
  using (loja_id in (select public.minhas_lojas('gerente')));

-- ── Saldo só muda pelas funções ──────────────────────────────────────────────
revoke insert, update, delete on public.produtos from authenticated, anon;
grant insert (loja_id, categoria_id, nome, unidade, preco_centavos, estoque_minimo, controla_estoque,
              unidades_caixa, preco_caixa_centavos, ativo) on public.produtos to authenticated;
grant update (categoria_id, nome, preco_centavos, estoque_minimo, controla_estoque,
              unidades_caixa, preco_caixa_centavos, ativo) on public.produtos to authenticated;
revoke insert, update, delete on public.tanques from authenticated, anon;
grant update (nome, capacidade_litros) on public.tanques to authenticated;

-- ── Funções auxiliares ───────────────────────────────────────────────────────
/** Exige gerente ou dono na loja (e loja operante). */
create function public._exigir_gerente(p_loja uuid, p_msg text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_papel public.papel := public.meu_papel(p_loja);
begin
  if v_papel is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;
  if v_papel < 'gerente' then
    raise exception '%', p_msg using errcode = '42501';
  end if;
  perform public._exigir_loja_operante(p_loja);
end;
$$;

/** Valida uma quantidade (3 casas; inteira para UN). */
create function public._quantidade_valida(p_qtd numeric, p_unidade public.unidade, p_nome text, p_pode_zero boolean default false)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_qtd is null or p_qtd < 0 or (p_qtd = 0 and not p_pode_zero) or p_qtd <> round(p_qtd, 3) then
    raise exception 'Quantidade inválida para %.', p_nome using errcode = 'P0001';
  end if;
  if p_unidade = 'UN' and p_qtd <> trunc(p_qtd) then
    raise exception 'A quantidade de % precisa ser um número inteiro.', p_nome using errcode = 'P0001';
  end if;
  return p_qtd;
end;
$$;

/** Trava e devolve um produto que controla estoque (não combustível). */
create function public._produto_estoque(p_produto uuid)
returns public.produtos
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.produtos;
begin
  select * into v from public.produtos where id = p_produto for update;
  if not found then
    raise exception 'Produto não encontrado.' using errcode = 'P0001';
  end if;
  perform public._exigir_gerente(v.loja_id, 'Só gerente ou dono mexe no estoque.');
  if v.combustivel then
    raise exception 'Combustível é controlado pelos tanques (descarga e medição).' using errcode = 'P0001';
  end if;
  if not v.controla_estoque then
    raise exception '% não controla estoque.', v.nome using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- ── Cadastro e edição de produto ─────────────────────────────────────────────
/**
 * Cria (sem "id") ou altera um produto. Campos ausentes na alteração ficam como
 * estão. "custo_centavos" só é gravado se vier. Estoque NÃO entra aqui.
 */
create function public.salvar_produto(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loja   uuid;
  v_id     uuid;
  v_lj     public.lojas;
  v_atual  public.produtos;
  v_novo   jsonb;
  v_nome   text;
  v_unid   public.unidade;
  v_preco  bigint;
  v_cat    uuid;
  v_cod    text;
  v_bal    text;
  v_ucx    integer;
  v_pcx    bigint;
  v_min    numeric;
  v_ctrl   boolean;
  v_ativo  boolean;
  v_custo  bigint;
  v_restr  text;
begin
  begin
    v_loja := (p ->> 'loja_id')::uuid;
    v_id := nullif(p ->> 'id', '')::uuid;
  exception when others then
    raise exception 'Dados do produto inválidos.' using errcode = 'P0001';
  end;
  perform public._exigir_gerente(v_loja, 'Só gerente ou dono cadastra e altera produtos.');
  select * into v_lj from public.lojas where id = v_loja;

  if v_id is not null then
    select * into v_atual from public.produtos where id = v_id and loja_id = v_loja for update;
    if not found then
      raise exception 'Produto não encontrado.' using errcode = 'P0001';
    end if;
    -- parte do que já existe e sobrepõe o que veio
    v_novo := to_jsonb(v_atual) || (select coalesce(jsonb_object_agg(k, val), '{}'::jsonb) from jsonb_each(p) as e(k, val) where k <> 'id');
  else
    v_novo := p;
  end if;

  begin
    v_nome := btrim(v_novo ->> 'nome');
    v_unid := coalesce(nullif(v_novo ->> 'unidade', ''), 'UN')::public.unidade;
    v_preco := (v_novo ->> 'preco_centavos')::bigint;
    v_cat := nullif(v_novo ->> 'categoria_id', '')::uuid;
    v_cod := nullif(btrim(v_novo ->> 'codigo_barras'), '');
    v_bal := nullif(btrim(v_novo ->> 'codigo_balanca'), '');
    v_ucx := nullif(v_novo ->> 'unidades_caixa', '')::integer;
    v_pcx := nullif(v_novo ->> 'preco_caixa_centavos', '')::bigint;
    v_min := coalesce(nullif(v_novo ->> 'estoque_minimo', '')::numeric, 0);
    v_ctrl := coalesce((v_novo ->> 'controla_estoque')::boolean, true);
    v_ativo := coalesce((v_novo ->> 'ativo')::boolean, true);
    v_custo := nullif(p ->> 'custo_centavos', '')::bigint;
  exception when others then
    raise exception 'Dados do produto inválidos.' using errcode = 'P0001';
  end;

  if v_atual.combustivel then
    -- combustível: só nome, preço, custo e ativo
    v_unid := 'L'; v_ucx := null; v_pcx := null; v_bal := null; v_cod := v_atual.codigo_barras;
  end if;

  if v_nome is null or char_length(v_nome) = 0 then
    raise exception 'Informe o nome do produto.' using errcode = 'P0001';
  end if;
  if char_length(v_nome) > 120 then
    raise exception 'Nome muito longo (até 120 letras).' using errcode = 'P0001';
  end if;
  if v_preco is null or v_preco < 0 then
    raise exception 'Informe o preço de venda.' using errcode = 'P0001';
  end if;
  if v_custo is not null and v_custo < 0 then
    raise exception 'O custo não pode ser negativo.' using errcode = 'P0001';
  end if;
  if v_unid = 'L' and not coalesce(v_atual.combustivel, false) then
    raise exception 'Produto em litros só para combustível. Use UN (garrafa, lata) ou KG.' using errcode = 'P0001';
  end if;
  if (v_ucx is null) <> (v_pcx is null) then
    raise exception 'Para vender por caixa, informe as unidades e o preço da caixa (ou deixe os dois em branco).' using errcode = 'P0001';
  end if;
  if v_ucx is not null and (v_ucx < 2 or v_unid <> 'UN') then
    raise exception 'A caixa precisa ter 2 ou mais unidades, e só vale para produto vendido por unidade.' using errcode = 'P0001';
  end if;
  if v_pcx is not null and v_pcx < 0 then
    raise exception 'Informe o preço da caixa.' using errcode = 'P0001';
  end if;
  if v_min < 0 or v_min <> round(v_min, 3) then
    raise exception 'Estoque mínimo inválido.' using errcode = 'P0001';
  end if;
  if v_cod is not null and v_cod !~ '^[0-9A-Za-z.-]{1,40}$' then
    raise exception 'Código de barras inválido (use só números e letras).' using errcode = 'P0001';
  end if;
  if v_bal is not null then
    if v_unid <> 'KG' then
      raise exception 'Código de balança só para produto vendido por quilo.' using errcode = 'P0001';
    end if;
    if v_bal !~ ('^[0-9]{' || v_lj.balanca_digitos_codigo || '}$') then
      raise exception 'O código de balança deve ter % dígitos.', v_lj.balanca_digitos_codigo using errcode = 'P0001';
    end if;
  end if;
  if v_cat is not null and not exists (select 1 from public.categorias c where c.id = v_cat and c.loja_id = v_loja) then
    raise exception 'Categoria não encontrada.' using errcode = 'P0001';
  end if;

  begin
    if v_id is null then
      insert into public.produtos (loja_id, categoria_id, nome, codigo_barras, codigo_balanca, unidade, preco_centavos,
                                   estoque_minimo, controla_estoque, unidades_caixa, preco_caixa_centavos, ativo,
                                   codigo_vinculado_por, codigo_vinculado_em)
      values (v_loja, v_cat, v_nome, v_cod, v_bal, v_unid, v_preco, v_min, v_ctrl, v_ucx, v_pcx, v_ativo,
              case when v_cod is not null then (select auth.uid()) end, case when v_cod is not null then now() end)
      returning id into v_id;
      insert into public.produto_custos (produto_id, loja_id, custo_centavos) values (v_id, v_loja, coalesce(v_custo, 0));
    else
      update public.produtos set
        categoria_id = v_cat, nome = v_nome, codigo_barras = v_cod, codigo_balanca = v_bal, unidade = v_unid,
        preco_centavos = v_preco, estoque_minimo = v_min, controla_estoque = v_ctrl,
        unidades_caixa = v_ucx, preco_caixa_centavos = v_pcx, ativo = v_ativo,
        codigo_vinculado_por = case when v_cod is distinct from v_atual.codigo_barras then (select auth.uid()) else codigo_vinculado_por end,
        codigo_vinculado_em = case when v_cod is distinct from v_atual.codigo_barras then now() else codigo_vinculado_em end
      where id = v_id;
      if v_custo is not null then
        insert into public.produto_custos (produto_id, loja_id, custo_centavos) values (v_id, v_loja, v_custo)
        on conflict (produto_id) do update set custo_centavos = excluded.custo_centavos;
      end if;
    end if;
  exception when unique_violation then
    get stacked diagnostics v_restr = constraint_name;
    if v_restr = 'produtos_balanca_uniq' then
      raise exception 'O código de balança % já está em outro produto da loja.', v_bal using errcode = 'P0001';
    end if;
    raise exception 'O código de barras % já está em outro produto da loja.', v_cod using errcode = 'P0001';
  end;
  return v_id;
end;
$$;

/**
 * Vincula um código de barras a um produto existente (qualquer membro).
 * Operador só vincula em produto sem código; trocar um código é de gerente/dono.
 */
create function public.vincular_codigo(p_produto uuid, p_codigo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.produtos;
  v_papel public.papel;
  v_cod text := btrim(p_codigo);
begin
  select * into v from public.produtos where id = p_produto for update;
  if not found then
    raise exception 'Produto não encontrado.' using errcode = 'P0001';
  end if;
  v_papel := public.meu_papel(v.loja_id);
  if v_papel is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;
  perform public._exigir_loja_operante(v.loja_id);
  if v_cod is null or v_cod !~ '^[0-9A-Za-z.-]{1,40}$' then
    raise exception 'Código de barras inválido.' using errcode = 'P0001';
  end if;
  if v.combustivel then
    raise exception 'Combustível não tem código de barras.' using errcode = 'P0001';
  end if;
  if v_papel = 'operador' and v.codigo_barras is not null and v.codigo_barras <> v_cod then
    raise exception '% já tem outro código. Peça a um gerente para trocar.', v.nome using errcode = '42501';
  end if;
  begin
    update public.produtos
       set codigo_barras = v_cod, codigo_vinculado_por = (select auth.uid()), codigo_vinculado_em = now()
     where id = p_produto;
  exception when unique_violation then
    raise exception 'Este código já está em outro produto da loja.' using errcode = 'P0001';
  end;
end;
$$;

-- ── Movimentos ───────────────────────────────────────────────────────────────
/**
 * Entrada de mercadoria. Custo médio ponderado:
 *   (saldo × custo atual + valor pago) ÷ (saldo + quantidade)
 * Produto nunca contado: o saldo passa a ser a quantidade que chegou.
 */
create function public.entrada_estoque(
  p_produto uuid,
  p_quantidade numeric,
  p_custo_total_centavos bigint default null,
  p_fornecedor text default null,
  p_documento text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.produtos := public._produto_estoque(p_produto);
  v_qtd numeric := public._quantidade_valida(p_quantidade, v.unidade, v.nome);
  v_contado boolean := v.estoque_contado_em is not null;
  v_base numeric := case when v.estoque_contado_em is null then 0 else greatest(v.estoque, 0) end;
  v_custo bigint;
  v_medio bigint;
  v_novo numeric;
begin
  if p_custo_total_centavos is not null and p_custo_total_centavos < 0 then
    raise exception 'O valor pago não pode ser negativo.' using errcode = 'P0001';
  end if;
  select coalesce((select custo_centavos from public.produto_custos where produto_id = v.id), 0) into v_custo;
  v_medio := case
    when p_custo_total_centavos is null then v_custo
    else round((v_base * v_custo + p_custo_total_centavos) / (v_base + v_qtd))::bigint
  end;
  v_novo := case when v_contado then v.estoque + v_qtd else v_qtd end;

  update public.produtos set estoque = v_novo, estoque_contado_em = coalesce(estoque_contado_em, now()) where id = v.id;
  insert into public.produto_custos (produto_id, loja_id, custo_centavos) values (v.id, v.loja_id, v_medio)
  on conflict (produto_id) do update set custo_centavos = excluded.custo_centavos;

  insert into public.estoque_movimentos (loja_id, produto_id, tipo, quantidade, saldo_anterior, saldo_novo, estava_contado,
                                         custo_unitario_centavos, custo_medio_centavos, fornecedor, documento, criado_por)
  values (v.loja_id, v.id, 'entrada', v_qtd, v.estoque, v_novo, v_contado,
          case when p_custo_total_centavos is not null then round(p_custo_total_centavos / v_qtd)::bigint end, v_medio,
          nullif(btrim(p_fornecedor), ''), nullif(btrim(p_documento), ''), (select auth.uid()));

  return jsonb_build_object('estoque', v_novo, 'custo_medio', v_medio, 'estava_contado', v_contado);
end;
$$;

/** Contagem (inventário): o saldo passa a ser o número contado. */
create function public.contar_estoque(p_produto uuid, p_quantidade numeric, p_motivo text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.produtos := public._produto_estoque(p_produto);
  v_qtd numeric := public._quantidade_valida(p_quantidade, v.unidade, v.nome, true);
begin
  update public.produtos set estoque = v_qtd, estoque_contado_em = now() where id = v.id;
  insert into public.estoque_movimentos (loja_id, produto_id, tipo, quantidade, saldo_anterior, saldo_novo, estava_contado, motivo, criado_por)
  values (v.loja_id, v.id, 'contagem', v_qtd - v.estoque, v.estoque, v_qtd, v.estoque_contado_em is not null,
          nullif(btrim(p_motivo), ''), (select auth.uid()));
  return jsonb_build_object('anterior', v.estoque, 'novo', v_qtd, 'diferenca', v_qtd - v.estoque, 'estava_contado', v.estoque_contado_em is not null);
end;
$$;

/** Ajuste com motivo (perda, quebra, vencido, consumo…). Quantidade negativa tira, positiva põe. */
create function public.ajustar_estoque(p_produto uuid, p_quantidade numeric, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.produtos := public._produto_estoque(p_produto);
  v_novo numeric;
begin
  perform public._quantidade_valida(abs(p_quantidade), v.unidade, v.nome);
  if nullif(btrim(p_motivo), '') is null then
    raise exception 'Informe o motivo do ajuste.' using errcode = 'P0001';
  end if;
  v_novo := v.estoque + p_quantidade;
  update public.produtos set estoque = v_novo where id = v.id;
  insert into public.estoque_movimentos (loja_id, produto_id, tipo, quantidade, saldo_anterior, saldo_novo, estava_contado, motivo, criado_por)
  values (v.loja_id, v.id, 'ajuste', p_quantidade, v.estoque, v_novo, v.estoque_contado_em is not null, btrim(p_motivo), (select auth.uid()));
  return jsonb_build_object('anterior', v.estoque, 'novo', v_novo);
end;
$$;

/** Posto: trava um tanque e exige gerente. */
create function public._tanque_estoque(p_tanque uuid)
returns public.tanques
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.tanques;
begin
  select * into v from public.tanques where id = p_tanque for update;
  if not found then
    raise exception 'Tanque não encontrado.' using errcode = 'P0001';
  end if;
  perform public._exigir_gerente(v.loja_id, 'Só gerente ou dono registra descarga e medição.');
  return v;
end;
$$;

/** Posto: descarga de combustível no tanque (custo médio do combustível). */
create function public.descarregar_tanque(
  p_tanque uuid,
  p_litros numeric,
  p_custo_total_centavos bigint default null,
  p_fornecedor text default null,
  p_documento text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.tanques := public._tanque_estoque(p_tanque);
  v_litros numeric := public._quantidade_valida(p_litros, 'L', v.nome);
  v_contado boolean := v.estoque_contado_em is not null;
  v_novo numeric;
  v_base numeric;
  v_custo bigint;
  v_medio bigint;
begin
  if p_custo_total_centavos is not null and p_custo_total_centavos < 0 then
    raise exception 'O valor pago não pode ser negativo.' using errcode = 'P0001';
  end if;
  v_novo := case when v_contado then v.estoque_litros + v_litros else v_litros end;
  if v_novo > v.capacidade_litros then
    raise exception 'A descarga passa da capacidade do % (cabem % L).', v.nome,
      floor(greatest(v.capacidade_litros - case when v_contado then v.estoque_litros else 0 end, 0))::bigint
      using errcode = 'P0001';
  end if;

  -- saldo do combustível em todos os tanques já medidos (para o custo médio)
  select coalesce(sum(greatest(t.estoque_litros, 0)), 0) into v_base
    from public.tanques t where t.produto_id = v.produto_id and t.estoque_contado_em is not null;
  select coalesce((select custo_centavos from public.produto_custos where produto_id = v.produto_id), 0) into v_custo;
  v_medio := case
    when p_custo_total_centavos is null then v_custo
    else round((v_base * v_custo + p_custo_total_centavos) / (v_base + v_litros))::bigint
  end;

  update public.tanques set estoque_litros = v_novo, estoque_contado_em = coalesce(estoque_contado_em, now()) where id = v.id;
  insert into public.produto_custos (produto_id, loja_id, custo_centavos) values (v.produto_id, v.loja_id, v_medio)
  on conflict (produto_id) do update set custo_centavos = excluded.custo_centavos;
  insert into public.estoque_movimentos (loja_id, produto_id, tanque_id, tipo, quantidade, saldo_anterior, saldo_novo, estava_contado,
                                         custo_unitario_centavos, custo_medio_centavos, fornecedor, documento, criado_por)
  values (v.loja_id, v.produto_id, v.id, 'descarga', v_litros, v.estoque_litros, v_novo, v_contado,
          case when p_custo_total_centavos is not null then round(p_custo_total_centavos / v_litros)::bigint end, v_medio,
          nullif(btrim(p_fornecedor), ''), nullif(btrim(p_documento), ''), (select auth.uid()));
  return jsonb_build_object('estoque', v_novo, 'custo_medio', v_medio, 'estava_contado', v_contado);
end;
$$;

/** Posto: medição pela régua. O saldo passa a ser o medido; guarda a diferença. */
create function public.medir_tanque(p_tanque uuid, p_litros numeric, p_motivo text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.tanques := public._tanque_estoque(p_tanque);
  v_litros numeric := public._quantidade_valida(p_litros, 'L', v.nome, true);
begin
  if v_litros > v.capacidade_litros then
    raise exception 'A medição passa da capacidade do % (% L).', v.nome, floor(v.capacidade_litros)::bigint using errcode = 'P0001';
  end if;
  update public.tanques set estoque_litros = v_litros, estoque_contado_em = now() where id = v.id;
  insert into public.estoque_movimentos (loja_id, produto_id, tanque_id, tipo, quantidade, saldo_anterior, saldo_novo, estava_contado, motivo, criado_por)
  values (v.loja_id, v.produto_id, v.id, 'medicao', v_litros - v.estoque_litros, v.estoque_litros, v_litros,
          v.estoque_contado_em is not null, nullif(btrim(p_motivo), ''), (select auth.uid()));
  return jsonb_build_object('anterior', v.estoque_litros, 'novo', v_litros, 'diferenca', v_litros - v.estoque_litros,
                            'estava_contado', v.estoque_contado_em is not null);
end;
$$;

/**
 * Histórico de um produto: movimentos de estoque + vendas, do mais recente
 * para o mais antigo. Só gerente/dono (tem custo).
 */
create function public.historico_estoque(p_produto uuid, p_limite integer default 60)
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
              m.motivo, m.fornecedor, m.documento, t.nome as tanque, pf.nome as usuario, null::bigint as venda_numero
         from public.estoque_movimentos m
         left join public.tanques t on t.id = m.tanque_id
         left join public.perfis pf on pf.id = m.criado_por
        where m.produto_id = p_produto
        order by m.created_at desc limit p_limite)
      union all
      (select ve.created_at, 'venda', -i.quantidade_base, null, null, null, null, null, null,
              t.nome, pf.nome, ve.numero
         from public.venda_itens i
         join public.vendas ve on ve.id = i.venda_id and ve.status = 'concluida'
         left join public.tanques t on t.id = i.tanque_id
         left join public.perfis pf on pf.id = ve.operador_id
        where i.produto_id = p_produto
        order by ve.created_at desc limit p_limite)
      order by 1 desc
      limit p_limite
    ) h
  );
end;
$$;

-- ── Importação de planilha ───────────────────────────────────────────────────
/**
 * Importa produtos numa transação só (ou tudo, ou nada). Cada linha:
 * { linha, nome, categoria, codigo_barras, unidade, preco_centavos, custo_centavos,
 *   estoque, estoque_minimo, unidades_caixa, preco_caixa_centavos, codigo_balanca }
 * Acha o produto pelo código de barras; sem código, pelo nome. Campos vazios
 * não apagam o que já existe. "estoque" preenchido vira uma contagem.
 */
create function public.importar_produtos(p_loja uuid, p_linhas jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_linha integer;
  v_cat uuid;
  v_existente uuid;
  v_id uuid;
  v_dados jsonb;
  v_criados integer := 0;
  v_atualizados integer := 0;
  v_contados integer := 0;
  v_nome_cat text;
begin
  perform public._exigir_gerente(p_loja, 'Só gerente ou dono importa produtos.');
  if jsonb_typeof(p_linhas) is distinct from 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'A planilha está vazia.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_linhas) > 2000 then
    raise exception 'Importe até 2.000 produtos por vez.' using errcode = 'P0001';
  end if;

  for r in select * from jsonb_array_elements(p_linhas) loop
    v_linha := coalesce((r ->> 'linha')::integer, 0);
    begin
      -- categoria: acha ou cria
      v_cat := null;
      v_nome_cat := nullif(btrim(r ->> 'categoria'), '');
      if v_nome_cat is not null then
        select c.id into v_cat from public.categorias c where c.loja_id = p_loja and lower(c.nome) = lower(v_nome_cat);
        if v_cat is null then
          insert into public.categorias (loja_id, nome, ordem)
          values (p_loja, v_nome_cat, coalesce((select max(ordem) + 1 from public.categorias where loja_id = p_loja), 1))
          returning id into v_cat;
        end if;
      end if;

      -- produto existente: pelo código, senão pelo nome
      v_existente := null;
      if nullif(btrim(r ->> 'codigo_barras'), '') is not null then
        select p.id into v_existente from public.produtos p
         where p.loja_id = p_loja and p.codigo_barras = btrim(r ->> 'codigo_barras');
      end if;
      if v_existente is null then
        select p.id into v_existente from public.produtos p
         where p.loja_id = p_loja and not p.combustivel and lower(p.nome) = lower(btrim(r ->> 'nome'))
         order by p.created_at limit 1;
      end if;

      -- só os campos preenchidos
      v_dados := jsonb_strip_nulls(jsonb_build_object(
        'loja_id', p_loja, 'id', v_existente, 'nome', nullif(btrim(r ->> 'nome'), ''), 'categoria_id', v_cat,
        'codigo_barras', nullif(btrim(r ->> 'codigo_barras'), ''), 'codigo_balanca', nullif(btrim(r ->> 'codigo_balanca'), ''),
        'unidade', nullif(r ->> 'unidade', ''), 'preco_centavos', r -> 'preco_centavos', 'custo_centavos', r -> 'custo_centavos',
        'estoque_minimo', r -> 'estoque_minimo', 'unidades_caixa', r -> 'unidades_caixa', 'preco_caixa_centavos', r -> 'preco_caixa_centavos'
      ));
      v_id := public.salvar_produto(v_dados);
      if v_existente is null then v_criados := v_criados + 1; else v_atualizados := v_atualizados + 1; end if;

      if r ? 'estoque' and jsonb_typeof(r -> 'estoque') = 'number' then
        perform public.contar_estoque(v_id, (r ->> 'estoque')::numeric, 'Importação de planilha');
        v_contados := v_contados + 1;
      end if;
    exception when others then
      raise exception 'Linha %: %', v_linha, sqlerrm using errcode = 'P0001';
    end;
  end loop;

  return jsonb_build_object('criados', v_criados, 'atualizados', v_atualizados, 'contados', v_contados);
end;
$$;

-- ── Etiqueta de balança ──────────────────────────────────────────────────────
/**
 * Lê uma etiqueta EAN-13 de balança com a configuração da loja.
 * Preço: a quantidade é o preço ÷ preço do quilo (3 casas) e o total é o impresso.
 * Peso: a quantidade é o peso em gramas ÷ 1000 e o total é calculado.
 */
create function public._ler_etiqueta(p_loja public.lojas, p_codigo text,
                                     out produto_id uuid, out quantidade numeric, out total bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_soma integer := 0;
  v_cod text;
  v_val bigint;
  v_preco bigint;
begin
  if p_codigo is null or p_codigo !~ '^[0-9]{13}$' or left(p_codigo, 1) <> p_loja.balanca_prefixo then
    raise exception 'Etiqueta de balança inválida.' using errcode = 'P0001';
  end if;
  for i in 1..12 loop
    v_soma := v_soma + substr(p_codigo, i, 1)::integer * (case when i % 2 = 0 then 3 else 1 end);
  end loop;
  if (10 - v_soma % 10) % 10 <> substr(p_codigo, 13, 1)::integer then
    raise exception 'Etiqueta de balança com código inválido. Leia de novo.' using errcode = 'P0001';
  end if;

  v_cod := substr(p_codigo, 2, p_loja.balanca_digitos_codigo);
  v_val := substr(p_codigo, 13 - p_loja.balanca_digitos_valor, p_loja.balanca_digitos_valor)::bigint;
  select p.id, p.preco_centavos into produto_id, v_preco
    from public.produtos p where p.loja_id = p_loja.id and p.codigo_balanca = v_cod and p.ativo;
  if not found then
    raise exception 'Nenhum produto com o código de balança %.', v_cod using errcode = 'P0001';
  end if;
  if v_val <= 0 then
    raise exception 'Etiqueta de balança sem valor.' using errcode = 'P0001';
  end if;

  if p_loja.balanca_tipo = 'preco' then
    if v_preco <= 0 then
      raise exception 'Produto da balança sem preço cadastrado.' using errcode = 'P0001';
    end if;
    total := v_val;
    quantidade := greatest(round(v_val::numeric / v_preco, 3), 0.001);
  else
    quantidade := round(v_val / 1000.0, 3);
    total := null;
  end if;
end;
$$;

-- ── Venda: aceita etiqueta de balança ───────────────────────────────────────
-- (mesma função da migração anterior; muda só a leitura da etiqueta)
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
  v_etq       record;
  v_total_fixo bigint;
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
    -- Etiqueta de balança: o banco lê de novo o código (produto e preço/peso).
    v_total_fixo := null;
    if v_item ? 'etiqueta' then
      select * into v_etq from public._ler_etiqueta(v_lj, v_item ->> 'etiqueta');
      v_item := v_item || jsonb_build_object('produto_id', v_etq.produto_id, 'quantidade', v_etq.quantidade::text, 'modo', 'UN');
      v_total_fixo := v_etq.total;
    end if;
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
      if v_total_fixo is not null then
        v_tot_item := v_total_fixo; -- etiqueta com preço: vale o valor impresso
      end if;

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

-- ── Permissões ───────────────────────────────────────────────────────────────
revoke execute on function public._exigir_gerente(uuid, text) from public, anon, authenticated;
revoke execute on function public._quantidade_valida(numeric, public.unidade, text, boolean) from public, anon, authenticated;
revoke execute on function public._produto_estoque(uuid) from public, anon, authenticated;
revoke execute on function public._tanque_estoque(uuid) from public, anon, authenticated;
revoke execute on function public._ler_etiqueta(public.lojas, text) from public, anon, authenticated;

revoke execute on function public.salvar_produto(jsonb) from public, anon;
revoke execute on function public.vincular_codigo(uuid, text) from public, anon;
revoke execute on function public.entrada_estoque(uuid, numeric, bigint, text, text) from public, anon;
revoke execute on function public.contar_estoque(uuid, numeric, text) from public, anon;
revoke execute on function public.ajustar_estoque(uuid, numeric, text) from public, anon;
revoke execute on function public.descarregar_tanque(uuid, numeric, bigint, text, text) from public, anon;
revoke execute on function public.medir_tanque(uuid, numeric, text) from public, anon;
revoke execute on function public.historico_estoque(uuid, integer) from public, anon;
revoke execute on function public.importar_produtos(uuid, jsonb) from public, anon;
revoke execute on function public.finalizar_venda(jsonb) from public, anon;

grant execute on function public.salvar_produto(jsonb) to authenticated;
grant execute on function public.vincular_codigo(uuid, text) to authenticated;
grant execute on function public.entrada_estoque(uuid, numeric, bigint, text, text) to authenticated;
grant execute on function public.contar_estoque(uuid, numeric, text) to authenticated;
grant execute on function public.ajustar_estoque(uuid, numeric, text) to authenticated;
grant execute on function public.descarregar_tanque(uuid, numeric, bigint, text, text) to authenticated;
grant execute on function public.medir_tanque(uuid, numeric, text) to authenticated;
grant execute on function public.historico_estoque(uuid, integer) to authenticated;
grant execute on function public.importar_produtos(uuid, jsonb) to authenticated;
grant execute on function public.finalizar_venda(jsonb) to authenticated;
