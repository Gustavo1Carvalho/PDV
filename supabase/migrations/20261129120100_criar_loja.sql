-- =============================================================================
-- Balcão PDV · 0002 · Criação da loja + catálogo inicial por segmento
--
-- criar_loja() roda numa única transação: cria a loja, torna o usuário dono,
-- inicia o teste grátis e carrega o catálogo de exemplo do segmento.
-- Estoques começam em zero: a loja registra a contagem real na entrada.
-- =============================================================================

/** Catálogo de exemplo. Interna: não é exposta à API. */
create function public.semear_catalogo(p_loja uuid, p_segmento public.segmento)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_cat uuid;
  v_prod uuid;
  v_tanque uuid;
  v_bico smallint := 0;
begin
  -- (categoria, ordem, nome, unidade, preço, custo, mínimo, combustível, un/caixa, preço caixa, capacidade do tanque)
  for r in
    select * from (
      values
      -- COMÉRCIO ---------------------------------------------------------------
      ('comercio', 'Mercearia', 1, 'Arroz branco tipo 1 5 kg',        'UN', 2790, 2150, 10, false, null, null, null),
      ('comercio', 'Mercearia', 1, 'Feijão carioca 1 kg',             'UN',  879,  640, 12, false, null, null, null),
      ('comercio', 'Mercearia', 1, 'Açúcar refinado 1 kg',            'UN',  499,  370, 12, false, null, null, null),
      ('comercio', 'Mercearia', 1, 'Café torrado e moído 500 g',      'UN', 1849, 1390,  8, false, null, null, null),
      ('comercio', 'Mercearia', 1, 'Óleo de soja 900 ml',             'UN',  749,  560, 12, false, null, null, null),
      ('comercio', 'Mercearia', 1, 'Macarrão espaguete 500 g',        'UN',  429,  290, 12, false, null, null, null),
      ('comercio', 'Hortifrúti', 2, 'Banana prata',                   'KG',  699,  450,  5, false, null, null, null),
      ('comercio', 'Hortifrúti', 2, 'Tomate',                         'KG',  899,  600,  5, false, null, null, null),
      ('comercio', 'Hortifrúti', 2, 'Batata',                         'KG',  599,  380,  5, false, null, null, null),
      ('comercio', 'Padaria', 3, 'Pão francês',                       'KG', 1690,  900,  3, false, null, null, null),
      ('comercio', 'Frios e laticínios', 4, 'Queijo muçarela fatiado','KG', 4990, 3500,  2, false, null, null, null),
      ('comercio', 'Frios e laticínios', 4, 'Presunto fatiado',       'KG', 3490, 2400,  2, false, null, null, null),
      ('comercio', 'Frios e laticínios', 4, 'Leite integral 1 L',     'UN',  549,  420, 24, false, null, null, null),
      ('comercio', 'Bebidas', 5, 'Refrigerante cola 2 L',             'UN',  999,  690, 12, false, null, null, null),
      ('comercio', 'Bebidas', 5, 'Água mineral 500 ml',               'UN',  300,  120, 24, false, null, null, null),
      ('comercio', 'Limpeza', 6, 'Detergente neutro 500 ml',          'UN',  279,  190, 12, false, null, null, null),
      ('comercio', 'Limpeza', 6, 'Sabão em pó 1 kg',                  'UN', 1590, 1150,  6, false, null, null, null),
      -- POSTO ------------------------------------------------------------------
      ('posto', 'Combustíveis', 1, 'Gasolina comum',                  'L',   629,  565,  0, true,  null, null, 30000),
      ('posto', 'Combustíveis', 1, 'Gasolina aditivada',              'L',   649,  580,  0, true,  null, null, 15000),
      ('posto', 'Combustíveis', 1, 'Etanol',                          'L',   439,  385,  0, true,  null, null, 15000),
      ('posto', 'Combustíveis', 1, 'Diesel S10',                      'L',   609,  545,  0, true,  null, null, 15000),
      ('posto', 'Conveniência', 2, 'Água mineral 500 ml',             'UN',  350,  120, 24, false, null, null, null),
      ('posto', 'Conveniência', 2, 'Refrigerante lata 350 ml',        'UN',  599,  300, 24, false, null, null, null),
      ('posto', 'Conveniência', 2, 'Energético 473 ml',               'UN', 1290,  750, 12, false, null, null, null),
      ('posto', 'Conveniência', 2, 'Salgadinho 80 g',                 'UN',  990,  550, 12, false, null, null, null),
      ('posto', 'Conveniência', 2, 'Chocolate 90 g',                  'UN',  799,  450, 12, false, null, null, null),
      ('posto', 'Conveniência', 2, 'Gelo em cubos 5 kg',              'UN', 1200,  500,  6, false, null, null, null),
      ('posto', 'Lubrificantes', 3, 'Óleo de motor 5W30 1 L',         'UN', 4990, 3200,  4, false, null, null, null),
      ('posto', 'Lubrificantes', 3, 'Aditivo para radiador 1 L',      'UN', 2490, 1500,  4, false, null, null, null),
      -- DISTRIBUIDORA ----------------------------------------------------------
      ('distribuidora', 'Cervejas', 1, 'Cerveja lata 350 ml',         'UN',  399,  290, 240, false, 12,  4490, null),
      ('distribuidora', 'Cervejas', 1, 'Cerveja lata 473 ml',         'UN',  549,  400, 120, false, 12,  6290, null),
      ('distribuidora', 'Cervejas', 1, 'Cerveja long neck 330 ml',    'UN',  549,  390,  96, false, 24, 11990, null),
      ('distribuidora', 'Cervejas', 1, 'Cerveja garrafa 600 ml',      'UN',  999,  720,  48, false, 24, 21990, null),
      ('distribuidora', 'Refrigerantes', 2, 'Refrigerante cola 2 L',  'UN',  899,  620,  36, false,  6,  4990, null),
      ('distribuidora', 'Refrigerantes', 2, 'Refrigerante guaraná 2 L','UN', 799,  550,  36, false,  6,  4490, null),
      ('distribuidora', 'Refrigerantes', 2, 'Refrigerante lata 350 ml','UN', 449,  300,  48, false, 12,  4990, null),
      ('distribuidora', 'Águas e sucos', 3, 'Água mineral 500 ml',    'UN',  199,   90,  48, false, 12,  1990, null),
      ('distribuidora', 'Águas e sucos', 3, 'Água mineral 1,5 L',     'UN',  299,  150,  36, false,  6,  1590, null),
      ('distribuidora', 'Águas e sucos', 3, 'Água de coco 1 L',       'UN', 1290,  850,  12, false, null, null, null),
      ('distribuidora', 'Águas e sucos', 3, 'Energético 2 L',         'UN', 1590, 1050,  12, false,  6,  8490, null),
      ('distribuidora', 'Destilados', 4, 'Vodka 1 L',                 'UN', 3990, 2700,   6, false, null, null, null),
      ('distribuidora', 'Destilados', 4, 'Cachaça 965 ml',            'UN', 1990, 1200,   6, false, null, null, null),
      ('distribuidora', 'Gelo e carvão', 5, 'Gelo em cubos 5 kg',     'UN', 1200,  500,  20, false, null, null, null),
      ('distribuidora', 'Gelo e carvão', 5, 'Carvão vegetal 3 kg',    'UN', 1990, 1200,  10, false, null, null, null)
    ) as t(seg, categoria, ordem, nome, unidade, preco, custo, minimo, combustivel, un_caixa, preco_caixa, capacidade)
    where seg = p_segmento::text
  loop
    insert into public.categorias (loja_id, nome, ordem)
    values (p_loja, r.categoria, r.ordem)
    on conflict (loja_id, lower(nome)) do nothing;

    select c.id into v_cat from public.categorias c
    where c.loja_id = p_loja and lower(c.nome) = lower(r.categoria);

    insert into public.produtos (
      loja_id, categoria_id, nome, unidade, preco_centavos, estoque_minimo,
      combustivel, unidades_caixa, preco_caixa_centavos
    ) values (
      p_loja, v_cat, r.nome, r.unidade::public.unidade, r.preco, r.minimo,
      r.combustivel, r.un_caixa, r.preco_caixa
    ) returning id into v_prod;

    insert into public.produto_custos (produto_id, loja_id, custo_centavos)
    values (v_prod, p_loja, r.custo);

    -- Posto: um tanque por combustível e um bico por tanque (ajustável depois).
    if r.combustivel then
      insert into public.tanques (loja_id, produto_id, nome, capacidade_litros)
      values (p_loja, v_prod, 'Tanque ' || r.nome, r.capacidade)
      returning id into v_tanque;

      v_bico := v_bico + 1;
      insert into public.bicos (loja_id, tanque_id, numero) values (p_loja, v_tanque, v_bico);
    end if;
  end loop;
end;
$$;

revoke execute on function public.semear_catalogo(uuid, public.segmento) from public, anon, authenticated;

/** Cria a loja do usuário atual. Retorna o id da loja. */
create function public.criar_loja(
  p_nome      text,
  p_segmento  public.segmento,
  p_cnpj      text default null,
  p_telefone  text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_loja uuid;
  v_cnpj text := nullif(upper(regexp_replace(coalesce(p_cnpj, ''), '[^0-9A-Za-z]', '', 'g')), '');
  v_tel  text := nullif(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'), '');
begin
  if v_user is null then
    raise exception 'Faça login para criar a loja.' using errcode = '42501';
  end if;

  -- Limite contra abuso do teste grátis.
  if (select count(*) from public.membros m where m.user_id = v_user and m.papel = 'dono') >= 3 then
    raise exception 'Você já é dono de 3 lojas. Fale com o suporte para criar mais.' using errcode = 'P0001';
  end if;

  insert into public.lojas (nome, segmento, cnpj, telefone, criada_por)
  values (btrim(p_nome), p_segmento, v_cnpj, v_tel, v_user)
  returning id into v_loja;

  insert into public.membros (loja_id, user_id, papel) values (v_loja, v_user, 'dono');

  perform public.semear_catalogo(v_loja, p_segmento);

  return v_loja;
end;
$$;

revoke execute on function public.criar_loja(text, public.segmento, text, text) from public, anon;
grant execute on function public.criar_loja(text, public.segmento, text, text) to authenticated;
