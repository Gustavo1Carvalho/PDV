-- ============================================================================
-- Balcão PDV — produtos de exemplo opcionais
--
-- Loja nova cadastrada pelo administrador nasce SEM produtos de exemplo (a
-- opção "Começar com produtos de exemplo" vem desmarcada). Quando usados, os
-- exemplos ficam marcados (etiqueta "exemplo") e o dono ou gerente pode apagar
-- de uma vez os que nunca foram vendidos; os já vendidos ficam e só perdem a
-- marca.
--
-- Posto: os combustíveis com tanque e bico são a estrutura do posto (não há
-- outra forma de criá-los), então são criados sempre, sem a marca de exemplo,
-- e nunca são apagados por aqui.
-- ============================================================================

alter table public.produtos add column exemplo boolean not null default false;
alter table public.categorias add column exemplo boolean not null default false;
comment on column public.produtos.exemplo is 'Produto do catálogo de exemplo (etiqueta "exemplo"; pode ser apagado de uma vez se nunca foi vendido).';
comment on column public.categorias.exemplo is 'Categoria do catálogo de exemplo (apagada junto quando fica vazia).';

-- ── Depois do catálogo: marca os exemplos ou tira (menos combustíveis) ──────
create function public._ajustar_exemplos(p_loja uuid, p_manter boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_manter then
    update public.produtos set exemplo = true where loja_id = p_loja and not combustivel;
    update public.categorias c set exemplo = true
     where c.loja_id = p_loja
       and not exists (select 1 from public.produtos p where p.categoria_id = c.id and p.combustivel);
  else
    delete from public.produtos where loja_id = p_loja and not combustivel;
    delete from public.categorias c
     where c.loja_id = p_loja
       and not exists (select 1 from public.produtos p where p.categoria_id = c.id);
  end if;
end;
$$;
revoke execute on function public._ajustar_exemplos(uuid, boolean) from public, anon, authenticated;

-- ── Criação da loja: com ou sem exemplos ────────────────────────────────────
drop function public._criar_loja(uuid, text, public.segmento, text, text);

/**
 * Cria a loja. Interna: o painel do administrador chama; scripts e testes usam
 * com a chave de serviço. p_dono nulo = o dono entra depois, pelo link.
 * p_exemplos: começa com o catálogo de exemplo do segmento (marcado como
 * exemplo). Sem exemplos, só o posto ganha os combustíveis com tanque e bico.
 */
create function public._criar_loja(
  p_dono      uuid,
  p_nome      text,
  p_segmento  public.segmento,
  p_cnpj      text default null,
  p_telefone  text default null,
  p_exemplos  boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loja uuid;
  v_cnpj text := nullif(upper(regexp_replace(coalesce(p_cnpj, ''), '[^0-9A-Za-z]', '', 'g')), '');
  v_tel  text := nullif(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'), '');
begin
  insert into public.lojas (nome, segmento, cnpj, telefone, criada_por)
  values (btrim(p_nome), p_segmento, v_cnpj, v_tel, coalesce(p_dono, (select auth.uid())))
  returning id into v_loja;

  if p_dono is not null then
    insert into public.membros (loja_id, user_id, papel) values (v_loja, p_dono, 'dono');
  end if;

  perform public.semear_catalogo(v_loja, p_segmento);
  perform public._ajustar_exemplos(v_loja, coalesce(p_exemplos, true));
  return v_loja;
end;
$$;
revoke execute on function public._criar_loja(uuid, text, public.segmento, text, text, boolean) from public, anon, authenticated;
grant execute on function public._criar_loja(uuid, text, public.segmento, text, text, boolean) to service_role;

-- ── Cadastro pelo administrador: exemplos só se pedir ───────────────────────
/**
 * Cadastra a loja com a assinatura e devolve o link do dono (uma vez só).
 * p: nome, segmento, cnpj?, telefone?, dono_nome, dono_email, dono_whatsapp,
 *    dono_documento, plano_id, ciclo?, valor_centavos? (personalizado),
 *    desconto_centavos?, desconto_meses?, dia_vencimento, cortesia_ate?, observacao?,
 *    exemplos? (padrão: não — a loja nasce sem produtos de exemplo)
 */
create or replace function public.admin_cadastrar_loja(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin   uuid := public._exigir_saas_admin();
  v_hoje    date := public._hoje_sp();
  v_nome    text := btrim(regexp_replace(coalesce(p ->> 'nome', ''), '\s+', ' ', 'g'));
  v_seg     public.segmento;
  v_plano   public.planos;
  v_ciclo   public.ciclo_cobranca := coalesce(nullif(p ->> 'ciclo', ''), 'mensal')::public.ciclo_cobranca;
  v_valor   bigint;
  v_pers    boolean := false;
  v_desc    bigint := coalesce((p ->> 'desconto_centavos')::bigint, 0);
  v_desc_m  integer := nullif((p ->> 'desconto_meses')::integer, 0);
  v_dia     integer := (p ->> 'dia_vencimento')::integer;
  v_cort    date := nullif(p ->> 'cortesia_ate', '')::date;
  v_dnome   text := btrim(regexp_replace(coalesce(p ->> 'dono_nome', ''), '\s+', ' ', 'g'));
  v_demail  text := lower(btrim(coalesce(p ->> 'dono_email', '')));
  v_dzap    text := regexp_replace(coalesce(p ->> 'dono_whatsapp', ''), '\D', '', 'g');
  v_ddoc    text := upper(regexp_replace(coalesce(p ->> 'dono_documento', ''), '[^0-9A-Za-z]', '', 'g'));
  v_obs     text := nullif(btrim(coalesce(p ->> 'observacao', '')), '');
  v_exemp   boolean := coalesce((p ->> 'exemplos')::boolean, false);
  v_loja    uuid;
  v_link    jsonb;
begin
  if char_length(v_nome) not between 2 and 80 then
    raise exception 'Nome da loja: de 2 a 80 letras.' using errcode = 'P0001';
  end if;
  begin
    v_seg := (p ->> 'segmento')::public.segmento;
  exception when others then
    v_seg := null;
  end;
  if v_seg is null then
    raise exception 'Escolha o tipo de loja.' using errcode = 'P0001';
  end if;
  if char_length(v_dnome) not between 2 and 80 then
    raise exception 'Nome do dono: de 2 a 80 letras.' using errcode = 'P0001';
  end if;
  if v_demail !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'E-mail do dono inválido.' using errcode = 'P0001';
  end if;
  if v_dzap ~ '^55[0-9]{10,11}$' then
    v_dzap := substr(v_dzap, 3);
  end if;
  if v_dzap !~ '^[0-9]{10,11}$' then
    raise exception 'WhatsApp do dono inválido. Use DDD + número.' using errcode = 'P0001';
  end if;
  if not public._documento_valido(v_ddoc) then
    raise exception 'CPF ou CNPJ do dono inválido.' using errcode = 'P0001';
  end if;
  if v_dia is null or v_dia not between 1 and 28 then
    raise exception 'Dia do vencimento: de 1 a 28.' using errcode = 'P0001';
  end if;
  if v_cort is not null and v_cort <= v_hoje then
    raise exception 'A cortesia precisa terminar depois de hoje.' using errcode = 'P0001';
  end if;

  v_plano := public._plano_para((p ->> 'plano_id')::uuid, v_seg);
  v_valor := public._valor_do_plano(v_plano, v_ciclo);
  if nullif(p ->> 'valor_centavos', '') is not null and (p ->> 'valor_centavos')::bigint <> v_valor then
    v_valor := (p ->> 'valor_centavos')::bigint;
    v_pers := true;
  end if;
  if v_valor <= 0 then
    raise exception 'Valor inválido.' using errcode = 'P0001';
  end if;
  if v_desc < 0 or v_desc > v_valor then
    raise exception 'O desconto não pode passar do valor da mensalidade.' using errcode = 'P0001';
  end if;
  if (v_pers or v_desc > 0) and (v_obs is null or char_length(v_obs) < 3) then
    raise exception 'Valor personalizado ou desconto: escreva uma observação (o motivo).' using errcode = 'P0001';
  end if;

  v_loja := public._criar_loja(null, v_nome, v_seg, p ->> 'cnpj', p ->> 'telefone', v_exemp);
  insert into public.assinaturas (loja_id, plano_id, ciclo, valor_centavos, valor_personalizado, desconto_centavos, desconto_meses,
                                  dia_vencimento, dono_nome, dono_email, dono_whatsapp, dono_documento, cortesia_ate)
  values (v_loja, v_plano.id, v_ciclo, v_valor, v_pers, v_desc, case when v_desc > 0 then v_desc_m end,
          v_dia, v_dnome, v_demail, v_dzap, v_ddoc, v_cort);
  insert into public.assinatura_historico (loja_id, acao, detalhes, observacao, feito_por)
  values (v_loja, 'cadastro', jsonb_build_object('plano', v_plano.nome, 'ciclo', v_ciclo, 'valor', v_valor,
            'personalizado', v_pers, 'desconto', v_desc, 'desconto_meses', v_desc_m, 'dia_vencimento', v_dia,
            'cortesia_ate', v_cort, 'exemplos', v_exemp), v_obs, v_admin);
  perform public._gerar_mensalidades(v_loja);
  v_link := public._convite_dono(v_loja, v_dnome, v_dzap);
  return jsonb_build_object('loja_id', v_loja) || v_link;
end;
$$;

-- ── Apagar os produtos de exemplo (dono e gerente) ──────────────────────────
/**
 * Apaga de uma vez os produtos de exemplo que nunca foram vendidos (e as
 * categorias de exemplo que ficarem vazias). Os já vendidos ficam e só
 * perdem a marca. Retorna {apagados, mantidos}.
 */
create function public.apagar_produtos_exemplo(p_loja uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_apagados integer;
  v_mantidos integer;
begin
  perform public._exigir_gerente(p_loja, 'Só gerente ou dono apaga os produtos de exemplo.');

  with apagados as (
    delete from public.produtos p
     where p.loja_id = p_loja and p.exemplo
       and not exists (select 1 from public.venda_itens vi where vi.loja_id = p.loja_id and vi.produto_id = p.id)
    returning 1
  )
  select count(*) into v_apagados from apagados;

  with mantidos as (
    update public.produtos set exemplo = false where loja_id = p_loja and exemplo returning 1
  )
  select count(*) into v_mantidos from mantidos;

  delete from public.categorias c
   where c.loja_id = p_loja and c.exemplo
     and not exists (select 1 from public.produtos p where p.categoria_id = c.id);
  update public.categorias set exemplo = false where loja_id = p_loja and exemplo;

  return jsonb_build_object('apagados', v_apagados, 'mantidos', v_mantidos);
end;
$$;
revoke execute on function public.apagar_produtos_exemplo(uuid) from public, anon;
grant execute on function public.apagar_produtos_exemplo(uuid) to authenticated;
