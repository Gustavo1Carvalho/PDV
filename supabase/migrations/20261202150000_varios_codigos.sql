-- ════════════════════════════════════════════════════════════════════════════
-- Vários códigos de barras por produto
--
-- • Um produto pode ter vários códigos (fornecedores diferentes, embalagem nova).
-- • Vincular ACRESCENTA um código; nunca troca nem apaga o que já existe.
-- • Qualquer membro acrescenta (fica quem e quando); só gerente/dono remove,
--   e a remoção fica registrada (quem e quando) no histórico do produto.
-- • Um código ativo nunca está em dois produtos da mesma loja.
-- ════════════════════════════════════════════════════════════════════════════

create table public.produto_codigos (
  id            uuid primary key default gen_random_uuid(),
  loja_id       uuid not null references public.lojas (id) on delete cascade,
  produto_id    uuid not null,
  codigo        text not null check (codigo ~ '^[0-9A-Za-z.-]{1,40}$'),
  criado_por    uuid references auth.users (id) on delete set null,
  criado_em     timestamptz not null default now(),
  removido_por  uuid references auth.users (id) on delete set null,
  removido_em   timestamptz,
  constraint produto_codigos_removido check (removido_por is null or removido_em is not null),
  foreign key (loja_id, produto_id) references public.produtos (loja_id, id) on delete cascade
);
comment on table public.produto_codigos is
  'Códigos de barras dos produtos. Removido = removido_em preenchido (o registro fica para o histórico).';
create unique index produto_codigos_uniq on public.produto_codigos (loja_id, codigo) where removido_em is null;
create index produto_codigos_produto_idx on public.produto_codigos (produto_id);

alter table public.produto_codigos enable row level security;
-- Todo membro lê (a tela de venda acha o produto pelo código). Escrita só pelas funções.
create policy produto_codigos_select on public.produto_codigos for select to authenticated
  using (loja_id in (select public.minhas_lojas()));
revoke insert, update, delete on public.produto_codigos from authenticated, anon;

-- Os códigos que já existem passam para a tabela nova, com quem e quando vinculou.
insert into public.produto_codigos (loja_id, produto_id, codigo, criado_por, criado_em)
select loja_id, id, codigo_barras, codigo_vinculado_por, coalesce(codigo_vinculado_em, created_at)
  from public.produtos
 where codigo_barras is not null;

drop index public.produtos_codigo_uniq;
alter table public.produtos
  drop column codigo_barras,
  drop column codigo_vinculado_por,
  drop column codigo_vinculado_em;

-- ── Acrescentar código (interna) ─────────────────────────────────────────────
/**
 * Acrescenta um código ao produto (já travado e com acesso conferido).
 * Devolve false se o produto já tinha esse código.
 */
create function public._acrescentar_codigo(p_produto public.produtos, p_codigo text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cod  text := btrim(p_codigo);
  v_dono record;
begin
  if v_cod is null or v_cod !~ '^[0-9A-Za-z.-]{1,40}$' then
    raise exception 'Código de barras inválido (use só números e letras).' using errcode = 'P0001';
  end if;
  if p_produto.combustivel then
    raise exception 'Combustível não tem código de barras.' using errcode = 'P0001';
  end if;

  select c.produto_id, p.nome into v_dono
    from public.produto_codigos c
    join public.produtos p on p.id = c.produto_id
   where c.loja_id = p_produto.loja_id and c.codigo = v_cod and c.removido_em is null;
  if found then
    if v_dono.produto_id = p_produto.id then
      return false;
    end if;
    raise exception 'O código % já está no produto "%". Um código não pode estar em dois produtos.', v_cod, v_dono.nome
      using errcode = 'P0001';
  end if;

  begin
    insert into public.produto_codigos (loja_id, produto_id, codigo, criado_por)
    values (p_produto.loja_id, p_produto.id, v_cod, (select auth.uid()));
  exception when unique_violation then
    raise exception 'O código % já está em outro produto da loja.', v_cod using errcode = 'P0001';
  end;
  return true;
end;
$$;

-- ── Vincular: qualquer membro, só acrescenta ─────────────────────────────────
drop function public.vincular_codigo(uuid, text);
/**
 * Acrescenta um código de barras a um produto existente (qualquer membro).
 * Nunca troca nem apaga o código que o produto já tem.
 */
create function public.vincular_codigo(p_produto uuid, p_codigo text)
returns boolean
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
  if public.meu_papel(v.loja_id) is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;
  perform public._exigir_loja_operante(v.loja_id);
  return public._acrescentar_codigo(v, p_codigo);
end;
$$;

-- ── Remover: só gerente/dono, fica registrado ────────────────────────────────
create function public.remover_codigo(p_codigo uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.produto_codigos;
begin
  select * into v from public.produto_codigos where id = p_codigo for update;
  if not found then
    raise exception 'Código não encontrado.' using errcode = 'P0001';
  end if;
  perform public._exigir_gerente(v.loja_id, 'Só gerente ou dono remove código de barras.');
  if v.removido_em is not null then
    raise exception 'Esse código já foi removido.' using errcode = 'P0001';
  end if;
  update public.produto_codigos set removido_por = (select auth.uid()), removido_em = now() where id = p_codigo;
end;
$$;

-- ── Cadastro: "codigo_barras" acrescenta, nunca troca ────────────────────────
/**
 * Cria (sem "id") ou altera um produto. Campos ausentes na alteração ficam como
 * estão. "custo_centavos" só é gravado se vier. "codigo_barras", se vier, é
 * ACRESCENTADO aos códigos do produto. Estoque NÃO entra aqui.
 */
create or replace function public.salvar_produto(p jsonb)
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
  v_prod   public.produtos;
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
    v_cod := nullif(btrim(p ->> 'codigo_barras'), '');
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
    v_unid := 'L'; v_ucx := null; v_pcx := null; v_bal := null; v_cod := null;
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
      insert into public.produtos (loja_id, categoria_id, nome, codigo_balanca, unidade, preco_centavos,
                                   estoque_minimo, controla_estoque, unidades_caixa, preco_caixa_centavos, ativo)
      values (v_loja, v_cat, v_nome, v_bal, v_unid, v_preco, v_min, v_ctrl, v_ucx, v_pcx, v_ativo)
      returning id into v_id;
      insert into public.produto_custos (produto_id, loja_id, custo_centavos) values (v_id, v_loja, coalesce(v_custo, 0));
    else
      update public.produtos set
        categoria_id = v_cat, nome = v_nome, codigo_balanca = v_bal, unidade = v_unid,
        preco_centavos = v_preco, estoque_minimo = v_min, controla_estoque = v_ctrl,
        unidades_caixa = v_ucx, preco_caixa_centavos = v_pcx, ativo = v_ativo
      where id = v_id;
      if v_custo is not null then
        insert into public.produto_custos (produto_id, loja_id, custo_centavos) values (v_id, v_loja, v_custo)
        on conflict (produto_id) do update set custo_centavos = excluded.custo_centavos;
      end if;
    end if;
  exception when unique_violation then
    raise exception 'O código de balança % já está em outro produto da loja.', v_bal using errcode = 'P0001';
  end;

  if v_cod is not null then
    select * into v_prod from public.produtos where id = v_id;
    perform public._acrescentar_codigo(v_prod, v_cod);
  end if;
  return v_id;
end;
$$;

-- ── Histórico: inclui código acrescentado e removido ─────────────────────────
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
      (select ve.created_at, 'venda', -i.quantidade_base, null, null, null, null, null, null,
              t.nome, pf.nome, ve.numero, null
         from public.venda_itens i
         join public.vendas ve on ve.id = i.venda_id and ve.status = 'concluida'
         left join public.tanques t on t.id = i.tanque_id
         left join public.perfis pf on pf.id = ve.operador_id
        where i.produto_id = p_produto
        order by ve.created_at desc limit p_limite)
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

-- ── Importação: acha pelo código na tabela nova; código novo é acrescentado ──
create or replace function public.importar_produtos(p_loja uuid, p_linhas jsonb)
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
        select c.produto_id into v_existente from public.produto_codigos c
         where c.loja_id = p_loja and c.codigo = btrim(r ->> 'codigo_barras') and c.removido_em is null;
      end if;
      if v_existente is null then
        select p.id into v_existente from public.produtos p
         where p.loja_id = p_loja and not p.combustivel and lower(p.nome) = lower(btrim(r ->> 'nome'))
         order by p.created_at limit 1;
      end if;

      -- só os campos preenchidos (código novo é acrescentado, não troca)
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

-- ── Permissões ───────────────────────────────────────────────────────────────
revoke execute on function public._acrescentar_codigo(public.produtos, text) from public, anon, authenticated;
revoke execute on function public.vincular_codigo(uuid, text) from public, anon;
revoke execute on function public.remover_codigo(uuid) from public, anon;
grant execute on function public.vincular_codigo(uuid, text) to authenticated;
grant execute on function public.remover_codigo(uuid) to authenticated;
