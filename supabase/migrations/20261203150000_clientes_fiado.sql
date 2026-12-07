-- ════════════════════════════════════════════════════════════════════════════
-- Etapa 3C: clientes e fiado (a prazo)
--
-- • Cliente só muda pela função salvar_cliente: CPF/CNPJ conferido (dígitos
--   verificadores); limite de crédito e desativação só gerente/dono; não dá
--   para desativar quem ainda deve.
-- • Saldo do cliente = compras a prazo (vendas concluídas) − recebimentos não
--   estornados. Venda cancelada sai sozinha da conta. Saldo negativo = crédito
--   do cliente (ex.: pagou e depois a venda foi cancelada).
-- • Recebimento (total ou parcial) entra no caixa aberto de quem recebe, com
--   troco no dinheiro. Estorno com motivo, só enquanto aquele caixa está aberto.
-- • Venda a prazo acima do limite: operador é bloqueado; gerente/dono passa
--   com aviso.
-- • Caixa: recebimentos por forma; o dinheiro recebido entra no esperado.
-- • Painel: "A prazo em aberto" (gerente/dono), "Entregas hoje" e recebido hoje.
-- ════════════════════════════════════════════════════════════════════════════

create index vendas_cliente_idx on public.vendas (loja_id, cliente_id) where cliente_id is not null;

-- ── Recebimentos (pagamento do fiado) ────────────────────────────────────────
create table public.recebimentos (
  id                  uuid primary key default gen_random_uuid(),
  loja_id             uuid not null references public.lojas (id) on delete cascade,
  numero              bigint not null,
  cliente_id          uuid not null,
  caixa_id            uuid not null,
  forma               public.forma_pagamento not null check (forma <> 'prazo'),
  valor_centavos      bigint not null check (valor_centavos > 0), -- quanto abate da conta
  recebido_centavos   bigint not null check (recebido_centavos >= valor_centavos),
  troco_centavos      bigint not null default 0 check (troco_centavos >= 0),
  observacao          text check (char_length(observacao) <= 200),
  chave_idempotencia  uuid not null,
  criado_por          uuid not null references auth.users (id),
  created_at          timestamptz not null default now(),
  -- estorno (lançado errado): só com o caixa ainda aberto
  estornado_em        timestamptz,
  estornado_por       uuid references auth.users (id),
  motivo_estorno      text check (char_length(motivo_estorno) <= 300),
  unique (loja_id, id),
  unique (loja_id, numero),
  unique (loja_id, chave_idempotencia),
  foreign key (loja_id, cliente_id) references public.clientes (loja_id, id),
  foreign key (loja_id, caixa_id) references public.caixas (loja_id, id) on delete cascade,
  check (troco_centavos = recebido_centavos - valor_centavos),
  check (forma = 'dinheiro' or troco_centavos = 0),
  check ((estornado_em is null) = (estornado_por is null))
);
create index recebimentos_cliente_idx on public.recebimentos (cliente_id, created_at desc);
create index recebimentos_caixa_idx on public.recebimentos (caixa_id);
create index recebimentos_loja_data_idx on public.recebimentos (loja_id, created_at desc);

alter table public.recebimentos enable row level security;
create policy recebimentos_select on public.recebimentos for select to authenticated
  using (loja_id in (select public.minhas_lojas()));
revoke insert, update, delete on public.recebimentos from authenticated, anon;

-- ── Clientes: escrita só pela função ─────────────────────────────────────────
-- (o operador cadastrava direto pela API e podia mudar o próprio limite)
drop policy clientes_insert on public.clientes;
drop policy clientes_update on public.clientes;
drop policy clientes_delete on public.clientes;
revoke insert, update, delete on public.clientes from authenticated, anon;

-- ── Auxiliares ───────────────────────────────────────────────────────────────
/** Valor em reais para mensagens: 123456 → "R$ 1.234,56". */
create function public._brl(p bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p < 0 then '−' else '' end
      || 'R$ ' || translate(to_char(abs(p) / 100.0, 'FM999,999,999,990.00'), ',.', '.,')
$$;

/**
 * CPF (11 dígitos) ou CNPJ (numérico ou alfanumérico, 14 caracteres) com os
 * dígitos verificadores certos. Recebe já sem pontuação e em maiúsculas.
 */
create function public._documento_valido(p text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_base text;
  v_soma integer;
  v_peso integer;
  v_dv   integer;
  i      integer;
  k      integer;
begin
  if p ~ '^[0-9]{11}$' then
    if p = repeat(substr(p, 1, 1), 11) then
      return false;
    end if;
    v_base := substr(p, 1, 9);
    for k in 1..2 loop
      v_soma := 0;
      for i in 1..length(v_base) loop
        v_soma := v_soma + substr(v_base, i, 1)::integer * (length(v_base) + 2 - i);
      end loop;
      v_dv := (v_soma * 10) % 11;
      v_base := v_base || (case when v_dv = 10 then 0 else v_dv end)::text;
    end loop;
    return v_base = p;
  elsif p ~ '^[0-9A-Z]{12}[0-9]{2}$' then
    if p = repeat(substr(p, 1, 1), 14) then
      return false;
    end if;
    -- módulo 11, pesos 2..9 da direita; cada caractere vale (ASCII − 48)
    v_base := substr(p, 1, 12);
    for k in 1..2 loop
      v_soma := 0;
      v_peso := 2;
      for i in reverse length(v_base)..1 loop
        v_soma := v_soma + (ascii(substr(v_base, i, 1)) - 48) * v_peso;
        v_peso := case when v_peso = 9 then 2 else v_peso + 1 end;
      end loop;
      v_base := v_base || (case when v_soma % 11 < 2 then 0 else 11 - v_soma % 11 end)::text;
    end loop;
    return v_base = p;
  end if;
  return false;
end;
$$;

/** Saldo devedor do cliente (negativo = crédito). Uso interno. */
create function public._saldo_cliente(p_cliente uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
      select sum(p.valor_centavos)
        from public.vendas ve
        join public.venda_pagamentos p on p.venda_id = ve.id and p.forma = 'prazo'
       where ve.cliente_id = p_cliente and ve.status = 'concluida'), 0)::bigint
       - coalesce((
      select sum(r.valor_centavos)
        from public.recebimentos r
       where r.cliente_id = p_cliente and r.estornado_em is null), 0)::bigint
$$;

-- ── Cadastro ─────────────────────────────────────────────────────────────────
/**
 * Cria ou altera um cliente. Entrada (jsonb):
 * { id?, loja_id, nome, documento?, telefone?, endereco?, observacoes?,
 *   limite_credito_centavos? (null = sem limite), ativo? }
 * Na alteração, "limite_credito_centavos" e "ativo" ausentes mantêm o valor.
 * Operador cadastra e edita, mas não mexe no limite nem desativa.
 */
create function public.salvar_cliente(p_cliente jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id     uuid;
  v_loja   uuid;
  v_atual  public.clientes;
  v_papel  public.papel;
  v_nome   text;
  v_doc    text;
  v_tel    text;
  v_end    text;
  v_obs    text;
  v_lim    bigint;
  v_ativo  boolean;
  v_outro  text;
  v_saldo  bigint;
begin
  begin
    v_id := nullif(p_cliente ->> 'id', '')::uuid;
    v_loja := (p_cliente ->> 'loja_id')::uuid;
    v_lim := (p_cliente ->> 'limite_credito_centavos')::bigint;
    v_ativo := (p_cliente ->> 'ativo')::boolean;
  exception when others then
    raise exception 'Dados do cliente inválidos.' using errcode = 'P0001';
  end;

  if v_id is not null then
    select * into v_atual from public.clientes where id = v_id for update;
    if not found then
      raise exception 'Cliente não encontrado.' using errcode = 'P0001';
    end if;
    v_loja := v_atual.loja_id;
    if not p_cliente ? 'limite_credito_centavos' then
      v_lim := v_atual.limite_credito_centavos;
    end if;
    v_ativo := coalesce(v_ativo, v_atual.ativo);
  else
    v_ativo := coalesce(v_ativo, true);
  end if;
  if v_loja is null then
    raise exception 'Dados do cliente inválidos.' using errcode = 'P0001';
  end if;
  v_papel := public.meu_papel(v_loja);
  if v_papel is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;
  perform public._exigir_loja_operante(v_loja);

  v_nome := btrim(regexp_replace(coalesce(p_cliente ->> 'nome', ''), '\s+', ' ', 'g'));
  if char_length(v_nome) < 2 then
    raise exception 'Informe o nome do cliente.' using errcode = 'P0001';
  end if;
  if char_length(v_nome) > 120 then
    raise exception 'Nome muito longo (até 120 letras).' using errcode = 'P0001';
  end if;

  v_doc := nullif(upper(regexp_replace(coalesce(p_cliente ->> 'documento', ''), '[^0-9A-Za-z]', '', 'g')), '');
  if v_doc is not null and not public._documento_valido(v_doc) then
    raise exception 'CPF ou CNPJ inválido. Confira os números.' using errcode = 'P0001';
  end if;
  if v_doc is not null then
    select c.nome into v_outro from public.clientes c
     where c.loja_id = v_loja and c.documento = v_doc and c.id is distinct from v_id;
    if found then
      raise exception '%', format('Este CPF/CNPJ já é do cliente "%s".', v_outro) using errcode = 'P0001';
    end if;
  end if;

  v_tel := nullif(regexp_replace(coalesce(p_cliente ->> 'telefone', ''), '\D', '', 'g'), '');
  if v_tel is not null and v_tel !~ '^[0-9]{10,11}$' then
    raise exception 'Telefone inválido. Use DDD + número.' using errcode = 'P0001';
  end if;
  v_end := nullif(btrim(p_cliente ->> 'endereco'), '');
  if char_length(v_end) > 300 then
    raise exception 'Endereço muito longo (até 300 letras).' using errcode = 'P0001';
  end if;
  v_obs := nullif(btrim(p_cliente ->> 'observacoes'), '');
  if char_length(v_obs) > 500 then
    raise exception 'Observações muito longas (até 500 letras).' using errcode = 'P0001';
  end if;
  if v_lim is not null and v_lim < 0 then
    raise exception 'Limite de crédito inválido.' using errcode = 'P0001';
  end if;

  if v_papel < 'gerente' then
    if v_lim is distinct from (case when v_id is null then null else v_atual.limite_credito_centavos end) then
      raise exception 'Só gerente ou dono define o limite de crédito.' using errcode = '42501';
    end if;
    if v_ativo is distinct from (case when v_id is null then true else v_atual.ativo end) then
      raise exception 'Só gerente ou dono desativa ou reativa cliente.' using errcode = '42501';
    end if;
  end if;

  if v_id is not null and v_atual.ativo and not v_ativo then
    v_saldo := public._saldo_cliente(v_id);
    if v_saldo > 0 then
      raise exception '%', format('%s ainda deve %s. Receba antes de desativar.', v_atual.nome, public._brl(v_saldo))
        using errcode = 'P0001';
    end if;
  end if;

  if v_id is null then
    insert into public.clientes (loja_id, nome, documento, telefone, endereco, observacoes, limite_credito_centavos, ativo)
    values (v_loja, v_nome, v_doc, v_tel, v_end, v_obs, v_lim, v_ativo)
    returning id into v_id;
  else
    update public.clientes set
      nome = v_nome, documento = v_doc, telefone = v_tel, endereco = v_end, observacoes = v_obs,
      limite_credito_centavos = v_lim, ativo = v_ativo
    where id = v_id;
  end if;
  return v_id;
end;
$$;

-- ── Lista com saldo ──────────────────────────────────────────────────────────
/**
 * Clientes da loja com saldo. p_situacao: 'ativos' (padrão), 'devendo'
 * (saldo > 0, ativos ou não) ou 'inativos'. Busca por nome, telefone ou
 * CPF/CNPJ. Totais valem para o filtro inteiro.
 */
create function public.listar_clientes(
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
  if v_sit not in ('ativos', 'devendo', 'inativos', 'todos') then
    raise exception 'Filtro inválido.' using errcode = 'P0001';
  end if;
  v_like := '%' || replace(replace(replace(coalesce(v_busca, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  v_dig := regexp_replace(coalesce(v_busca, ''), '[^0-9A-Za-z]', '', 'g');

  with pz as (
    select ve.cliente_id, sum(p.valor_centavos)::bigint as total, max(ve.created_at) as ultima
      from public.vendas ve
      join public.venda_pagamentos p on p.venda_id = ve.id and p.forma = 'prazo'
     where ve.loja_id = p_loja and ve.status = 'concluida' and ve.cliente_id is not null
     group by ve.cliente_id
  ),
  rc as (
    select r.cliente_id, sum(r.valor_centavos)::bigint as total, max(r.created_at) as ultimo
      from public.recebimentos r
     where r.loja_id = p_loja and r.estornado_em is null
     group by r.cliente_id
  ),
  base as (
    select c.id, c.nome, c.documento, c.telefone, c.endereco, c.limite_credito_centavos, c.ativo,
           coalesce(pz.total, 0) - coalesce(rc.total, 0) as saldo,
           pz.ultima as ultima_compra, rc.ultimo as ultimo_pagamento
      from public.clientes c
      left join pz on pz.cliente_id = c.id
      left join rc on rc.cliente_id = c.id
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
             else true
           end
  ),
  pagina as (
    select * from f
     order by case when v_sit = 'devendo' then saldo end desc nulls last, lower(nome), id
     limit v_lim offset v_pag * v_lim
  )
  select jsonb_build_object(
    'clientes', (select count(*) from f),
    'devendo', (select count(*) from f where saldo > 0),
    'total_aberto', (select coalesce(sum(saldo) filter (where saldo > 0), 0) from f),
    'tem_mais', (select count(*) from f) > (v_pag + 1) * v_lim,
    'linhas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'nome', nome, 'documento', documento, 'telefone', telefone, 'endereco', endereco,
        'limite', limite_credito_centavos, 'ativo', ativo, 'saldo', saldo,
        'ultima_compra', ultima_compra, 'ultimo_pagamento', ultimo_pagamento
      ) order by case when v_sit = 'devendo' then saldo end desc nulls last, lower(nome), id) from pagina), '[]'::jsonb)
  ) into v_res;
  return v_res;
end;
$$;

-- ── Extrato ──────────────────────────────────────────────────────────────────
/**
 * Conta do cliente: saldo e os lançamentos mais recentes (compras a prazo e
 * recebimentos), inclusive cancelados e estornados (que não contam).
 */
create function public.extrato_cliente(p_cliente uuid, p_limite integer default 200)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_c   public.clientes;
  v_lim integer := least(greatest(coalesce(p_limite, 200), 1), 500);
  v_res jsonb;
begin
  select * into v_c from public.clientes where id = p_cliente;
  if not found or public.meu_papel(v_c.loja_id) is null then
    raise exception 'Cliente não encontrado.' using errcode = 'P0001';
  end if;

  with compras as (
    select 'venda'::text as tipo, ve.id, ve.numero, ve.created_at as data, pz.valor, ve.total_centavos as total,
           null::text as forma, ve.status = 'cancelada' as anulado, ve.cancelada_em as anulado_em,
           pfa.nome as anulado_por, ve.motivo_cancelamento as motivo, pf.nome as por, cx.numero as caixa_numero
      from public.vendas ve
      join lateral (select sum(p.valor_centavos)::bigint as valor from public.venda_pagamentos p
                     where p.venda_id = ve.id and p.forma = 'prazo') pz on pz.valor is not null
      left join public.perfis pf on pf.id = ve.operador_id
      left join public.perfis pfa on pfa.id = ve.cancelada_por
      left join public.caixas cx on cx.id = ve.caixa_id
     where ve.loja_id = v_c.loja_id and ve.cliente_id = v_c.id
     order by ve.created_at desc
     limit v_lim
  ),
  pagos as (
    select 'recebimento'::text as tipo, r.id, r.numero, r.created_at as data, r.valor_centavos as valor,
           r.recebido_centavos as total, r.forma::text as forma, r.estornado_em is not null as anulado, r.estornado_em,
           pfa.nome, r.motivo_estorno, pf.nome, cx.numero
      from public.recebimentos r
      left join public.perfis pf on pf.id = r.criado_por
      left join public.perfis pfa on pfa.id = r.estornado_por
      left join public.caixas cx on cx.id = r.caixa_id
     where r.cliente_id = v_c.id
     order by r.created_at desc
     limit v_lim
  ),
  todos as (
    select * from (select * from compras union all select * from pagos) x
     order by data desc
     limit v_lim
  )
  select jsonb_build_object(
    'saldo', public._saldo_cliente(v_c.id),
    'comprado', (select coalesce(sum(p.valor_centavos), 0) from public.vendas ve
                   join public.venda_pagamentos p on p.venda_id = ve.id and p.forma = 'prazo'
                  where ve.cliente_id = v_c.id and ve.status = 'concluida'),
    'pago', (select coalesce(sum(r.valor_centavos), 0) from public.recebimentos r
              where r.cliente_id = v_c.id and r.estornado_em is null),
    'linhas', coalesce((select jsonb_agg(jsonb_build_object(
        'tipo', tipo, 'id', id, 'numero', numero, 'data', data, 'valor', valor, 'total', total, 'forma', forma,
        'anulado', anulado, 'anulado_em', anulado_em, 'anulado_por', anulado_por, 'motivo', motivo,
        'por', por, 'caixa_numero', caixa_numero
      ) order by data desc) from todos), '[]'::jsonb)
  ) into v_res;
  return v_res;
end;
$$;

-- ── Receber ──────────────────────────────────────────────────────────────────
/**
 * Recebe um pagamento do fiado (total ou parcial) no caixa aberto de quem
 * recebe. Entrada: { loja_id, chave (uuid, uma por recebimento), cliente_id,
 * forma, valor_centavos, recebido_centavos (dinheiro, para o troco), observacao }.
 * Saída: { recebimento_id, numero, troco, saldo, caixa_numero, repetido }.
 */
create function public.receber_cliente(p_recebimento jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user    uuid := (select auth.uid());
  v_loja    uuid;
  v_chave   uuid;
  v_cli_id  uuid;
  v_forma   public.forma_pagamento;
  v_valor   bigint;
  v_receb   bigint;
  v_obs     text;
  v_cli     public.clientes;
  v_caixa   public.caixas;
  v_saldo   bigint;
  v_rep     public.recebimentos;
  v_id      uuid;
  v_numero  bigint;
begin
  if v_user is null then
    raise exception 'Faça login para receber.' using errcode = '42501';
  end if;
  begin
    v_loja := (p_recebimento ->> 'loja_id')::uuid;
    v_chave := (p_recebimento ->> 'chave')::uuid;
    v_cli_id := (p_recebimento ->> 'cliente_id')::uuid;
    v_forma := (p_recebimento ->> 'forma')::public.forma_pagamento;
    v_valor := (p_recebimento ->> 'valor_centavos')::bigint;
    v_receb := (p_recebimento ->> 'recebido_centavos')::bigint;
  exception when others then
    raise exception 'Dados do recebimento inválidos.' using errcode = 'P0001';
  end;
  if v_loja is null or v_chave is null or v_cli_id is null or v_forma is null then
    raise exception 'Dados do recebimento inválidos.' using errcode = 'P0001';
  end if;
  if public.meu_papel(v_loja) is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;

  -- Idempotência: a mesma chave nunca gera dois recebimentos.
  perform pg_advisory_xact_lock(hashtextextended(v_loja::text || ':' || v_chave::text, 0));
  select * into v_rep from public.recebimentos r where r.loja_id = v_loja and r.chave_idempotencia = v_chave;
  if found then
    return jsonb_build_object('recebimento_id', v_rep.id, 'numero', v_rep.numero, 'troco', v_rep.troco_centavos,
      'saldo', public._saldo_cliente(v_rep.cliente_id),
      'caixa_numero', (select c.numero from public.caixas c where c.id = v_rep.caixa_id), 'repetido', true);
  end if;

  perform public._exigir_loja_operante(v_loja);
  select * into v_cli from public.clientes c where c.id = v_cli_id and c.loja_id = v_loja for update;
  if not found then
    raise exception 'Cliente não encontrado.' using errcode = 'P0001';
  end if;
  select * into v_caixa from public.caixas c
   where c.loja_id = v_loja and c.operador_id = v_user and c.status = 'aberto';
  if not found then
    raise exception 'Abra o seu caixa antes de receber.' using errcode = 'P0001';
  end if;
  if v_forma = 'prazo' then
    raise exception 'Escolha como o cliente está pagando: dinheiro, Pix ou cartão.' using errcode = 'P0001';
  end if;
  if v_valor is null or v_valor <= 0 then
    raise exception 'Informe um valor maior que zero.' using errcode = 'P0001';
  end if;

  v_saldo := public._saldo_cliente(v_cli.id);
  if v_saldo <= 0 then
    raise exception '%', format('%s não tem nada em aberto.', v_cli.nome) using errcode = 'P0001';
  end if;
  if v_valor > v_saldo then
    raise exception '%', format('O valor passa do que %s deve (%s).', v_cli.nome, public._brl(v_saldo)) using errcode = 'P0001';
  end if;

  if v_forma = 'dinheiro' then
    v_receb := coalesce(v_receb, v_valor);
    if v_receb < v_valor then
      raise exception 'Valor recebido menor que o valor pago.' using errcode = 'P0001';
    end if;
  else
    v_receb := v_valor;
  end if;
  v_obs := nullif(btrim(p_recebimento ->> 'observacao'), '');
  if char_length(v_obs) > 200 then
    raise exception 'Observação muito longa (até 200 letras).' using errcode = 'P0001';
  end if;

  v_numero := public.proximo_numero(v_loja, 'recebimento');
  insert into public.recebimentos (loja_id, numero, cliente_id, caixa_id, forma, valor_centavos, recebido_centavos,
                                   troco_centavos, observacao, chave_idempotencia, criado_por)
  values (v_loja, v_numero, v_cli.id, v_caixa.id, v_forma, v_valor, v_receb, v_receb - v_valor, v_obs, v_chave, v_user)
  returning id into v_id;

  return jsonb_build_object('recebimento_id', v_id, 'numero', v_numero, 'troco', v_receb - v_valor,
    'saldo', v_saldo - v_valor, 'caixa_numero', v_caixa.numero, 'repetido', false);
end;
$$;

/**
 * Estorna um recebimento lançado errado (com motivo). Só enquanto o caixa em
 * que entrou está aberto: o fechamento de um caixa nunca muda. Operador só os
 * do próprio caixa; gerente/dono qualquer um. O valor volta para a conta.
 */
create function public.estornar_recebimento(p_recebimento uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user   uuid := (select auth.uid());
  v_r      public.recebimentos;
  v_cx     public.caixas;
  v_papel  public.papel;
  v_motivo text := btrim(coalesce(p_motivo, ''));
begin
  select * into v_r from public.recebimentos where id = p_recebimento for update;
  if not found then
    raise exception 'Recebimento não encontrado.' using errcode = 'P0001';
  end if;
  v_papel := public.meu_papel(v_r.loja_id);
  if v_papel is null then
    raise exception 'Recebimento não encontrado.' using errcode = 'P0001';
  end if;
  perform public._exigir_loja_operante(v_r.loja_id);
  if v_r.estornado_em is not null then
    raise exception 'Este recebimento já foi estornado.' using errcode = 'P0001';
  end if;
  if char_length(v_motivo) < 3 then
    raise exception 'Informe o motivo do estorno.' using errcode = 'P0001';
  end if;
  if char_length(v_motivo) > 300 then
    raise exception 'Motivo muito longo (até 300 letras).' using errcode = 'P0001';
  end if;

  select * into v_cx from public.caixas where id = v_r.caixa_id for update;
  if v_cx.status <> 'aberto' then
    raise exception '%', format('O caixa nº %s já foi fechado. Só dá para estornar com o caixa aberto.', v_cx.numero)
      using errcode = 'P0001';
  end if;
  if v_papel < 'gerente' and v_cx.operador_id <> v_user then
    raise exception 'Você só pode estornar recebimentos do seu caixa aberto. Peça a um gerente ou ao dono.' using errcode = '42501';
  end if;
  if v_r.forma = 'dinheiro' and v_r.valor_centavos > (public._resumo_caixa(v_cx.id) ->> 'dinheiro_esperado')::bigint then
    raise exception 'O caixa nº % não tem esse dinheiro na gaveta. Faça um suprimento antes.', v_cx.numero using errcode = 'P0001';
  end if;

  update public.recebimentos set estornado_em = now(), estornado_por = v_user, motivo_estorno = v_motivo
   where id = v_r.id;

  return jsonb_build_object('numero', v_r.numero, 'forma', v_r.forma, 'valor', v_r.valor_centavos,
    'caixa_numero', v_cx.numero, 'saldo', public._saldo_cliente(v_r.cliente_id));
end;
$$;

-- ── Crédito do cliente na tela de venda ──────────────────────────────────────
/** Saldo e limite de um cliente, para avisar antes de vender a prazo. */
create function public.credito_cliente(p_cliente uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_c public.clientes;
begin
  select * into v_c from public.clientes where id = p_cliente;
  if not found or public.meu_papel(v_c.loja_id) is null then
    raise exception 'Cliente não encontrado.' using errcode = 'P0001';
  end if;
  return jsonb_build_object('saldo', public._saldo_cliente(v_c.id), 'limite', v_c.limite_credito_centavos);
end;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- Funções existentes que mudam (mesmo corpo; só os trechos marcados)
-- ════════════════════════════════════════════════════════════════════════════

-- ── Resumo do caixa: recebimentos de fiado ───────────────────────────────────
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
  rec as (
    select r.forma, count(*)::int as qtd, sum(r.valor_centavos)::bigint as total
      from public.recebimentos r join c on r.caixa_id = c.id
     where r.estornado_em is null
     group by r.forma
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
    'recebimentos', jsonb_build_object(
      'quantidade', (select coalesce(sum(qtd), 0) from rec),
      'total', (select coalesce(sum(total), 0) from rec),
      'por_forma', coalesce((select jsonb_object_agg(forma, total) from rec), '{}'::jsonb)
    ),
    'dinheiro_esperado',
      c.fundo_centavos + coalesce((select total from pag where forma = 'dinheiro'), 0) + mov.suprimentos - mov.sangrias - mov.devolucoes
      + coalesce((select total from rec where forma = 'dinheiro'), 0),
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

-- ── Venda: limite de crédito na venda a prazo ────────────────────────────────
-- (operador é bloqueado; gerente/dono passa e recebe "aviso_credito")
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
  v_prazo     bigint := 0;
  v_limite    bigint;
  v_cli_nome  text;
  v_saldo_cli bigint;
  v_aviso_cred text;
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
    if v_forma = 'prazo' then
      v_prazo := v_prazo + v_valor;
    end if;
    v_troco := v_troco + (v_recebido - v_valor);
  end loop;

  if v_soma_pag <> v_total then
    raise exception 'A soma dos pagamentos não fecha com o total da venda.' using errcode = 'P0001';
  end if;

  -- ── Limite de crédito (a prazo) ────────────────────────────────────────────
  -- A trava no cliente enfileira duas vendas a prazo simultâneas do mesmo
  -- cliente; o saldo já inclui esta venda (pagamentos gravados acima).
  if v_prazo > 0 then
    select c.limite_credito_centavos, c.nome into v_limite, v_cli_nome
      from public.clientes c where c.id = v_cliente for update;
    if v_limite is not null then
      v_saldo_cli := public._saldo_cliente(v_cliente);
      if v_saldo_cli > v_limite then
        v_aviso_cred := case
          when v_limite = 0 then format('%s não tem crédito liberado para comprar a prazo.', v_cli_nome)
          else format('Passa do limite de crédito de %s (limite %s; já devia %s).', v_cli_nome,
                      public._brl(v_limite), public._brl(v_saldo_cli - v_prazo))
        end;
        if v_papel = 'operador' then
          raise exception '%', v_aviso_cred || ' Peça a um gerente.' using errcode = 'P0001';
        end if;
      end if;
    end if;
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
                            'troco_centavos', v_troco, 'repetida', false, 'avisos', v_avisos,
                            'aviso_credito', v_aviso_cred);
end;
$$;

-- ── Painel: a prazo em aberto, entregas e recebido hoje ──────────────────────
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
  ent as (
    select count(*)::int as vendas, coalesce(sum(v.total_centavos), 0)::bigint as total,
           coalesce(sum(v.taxa_entrega_centavos), 0)::bigint as taxas
      from v where v.entrega
  ),
  rec as (
    select count(*)::int as quantidade, coalesce(sum(r.valor_centavos), 0)::bigint as total
      from public.recebimentos r
     where r.loja_id = p_loja and r.estornado_em is null
       and r.created_at >= v_inicio and r.created_at <= v_agora
       and (v_toda or r.criado_por = v_user)
  ),
  -- A prazo em aberto: tudo o que falta receber (não só hoje), por cliente com saldo > 0.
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
    'entregas', (select jsonb_build_object('vendas', vendas, 'total', total, 'taxas', taxas) from ent),
    'recebido_hoje', (select jsonb_build_object('quantidade', quantidade, 'total', total) from rec),
    'a_prazo', case when v_toda then (select jsonb_build_object('total', total, 'clientes', clientes) from aberto) end,
    'ja_vendeu', exists (select 1 from public.vendas x where x.loja_id = p_loja)
  ) into v_res;

  return v_res;
end;
$$;

-- ── Permissões ───────────────────────────────────────────────────────────────
revoke execute on function public._brl(bigint) from public, anon, authenticated;
revoke execute on function public._documento_valido(text) from public, anon, authenticated;
revoke execute on function public._saldo_cliente(uuid) from public, anon, authenticated;

revoke execute on function public.salvar_cliente(jsonb) from public, anon;
revoke execute on function public.listar_clientes(uuid, text, text, integer, integer) from public, anon;
revoke execute on function public.extrato_cliente(uuid, integer) from public, anon;
revoke execute on function public.receber_cliente(jsonb) from public, anon;
revoke execute on function public.estornar_recebimento(uuid, text) from public, anon;
revoke execute on function public.credito_cliente(uuid) from public, anon;

grant execute on function public.salvar_cliente(jsonb) to authenticated;
grant execute on function public.listar_clientes(uuid, text, text, integer, integer) to authenticated;
grant execute on function public.extrato_cliente(uuid, integer) to authenticated;
grant execute on function public.receber_cliente(jsonb) to authenticated;
grant execute on function public.estornar_recebimento(uuid, text) to authenticated;
grant execute on function public.credito_cliente(uuid) to authenticated;
