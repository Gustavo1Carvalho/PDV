-- ============================================================================
-- Balcão PDV — próxima mensalidade prevista
--
-- Com tudo pago, "Minha assinatura" e o painel do administrador mostravam só
-- "Nenhuma mensalidade em aberto" / "ainda não gerada". Agora a situação da
-- loja traz a próxima mensalidade prevista (data e valor) mesmo antes de a
-- cobrança ser gerada. A data vem da MESMA função que gera as mensalidades,
-- então o que a tela promete é o que será cobrado.
-- ============================================================================

-- ── Vencimento da próxima mensalidade a gerar ───────────────────────────────
/**
 * A 1ª vence no dia do cadastro (ou no dia seguinte ao fim da cortesia); as
 * outras, no dia de vencimento do mês (ou do ano, no plano anual) depois da
 * última gerada, pulando os meses dentro da cortesia.
 */
create function public._proximo_vencimento(a public.assinaturas)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hoje  date := public._hoje_sp();
  v_ult   date;
  v_venc  date;
  v_passo interval := case a.ciclo when 'anual' then interval '12 months' else interval '1 month' end;
begin
  select max(m.vencimento) into v_ult from public.mensalidades m where m.loja_id = a.loja_id;
  if v_ult is null then
    return greatest(v_hoje, coalesce(a.cortesia_ate + 1, v_hoje));
  end if;
  v_venc := public._dia_do_mes((v_ult + v_passo)::date, a.dia_vencimento);
  while a.cortesia_ate is not null and v_venc <= a.cortesia_ate loop
    v_venc := public._dia_do_mes((v_venc + v_passo)::date, a.dia_vencimento);
  end loop;
  return v_venc;
end;
$$;

/** Próxima mensalidade prevista (ainda não gerada): vencimento e valor, com troca de plano marcada e desconto. */
create function public._proxima_prevista(a public.assinaturas)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_valor bigint := case when a.plano_proximo_id is not null then coalesce(a.valor_proximo_centavos, a.valor_centavos) else a.valor_centavos end;
  v_desc  bigint := case when a.desconto_centavos > 0 and (a.desconto_meses is null or a.desconto_meses > 0)
                         then least(a.desconto_centavos, v_valor) else 0 end;
begin
  return jsonb_build_object('vencimento', public._proximo_vencimento(a), 'valor', v_valor - v_desc);
end;
$$;

revoke execute on function public._proximo_vencimento(public.assinaturas) from public, anon, authenticated;
revoke execute on function public._proxima_prevista(public.assinaturas) from public, anon, authenticated;

-- ── Geração das mensalidades: mesma regra de vencimento ─────────────────────
create or replace function public._gerar_mensalidades(p_loja uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje  date := public._hoje_sp();
  v_cfg   public.saas_config;
  a       public.assinaturas;
  v_plano public.planos;
  v_venc  date;
  v_desc  bigint;
  v_n     integer := 0;
begin
  select * into v_cfg from public.saas_config where id;
  for a in
    select s.* from public.assinaturas s join public.lojas l on l.id = s.loja_id
     where (p_loja is null or s.loja_id = p_loja) and not l.demo
     order by s.loja_id
     for update of s
  loop
    loop
      v_venc := public._proximo_vencimento(a);
      exit when v_venc > v_hoje + v_cfg.antecedencia_dias;

      -- troca de plano marcada vale a partir desta mensalidade
      if a.plano_proximo_id is not null then
        insert into public.assinatura_historico (loja_id, acao, detalhes)
        values (a.loja_id, 'troca_de_plano_aplicada', jsonb_build_object(
          'de', (select nome from public.planos where id = a.plano_id),
          'para', (select nome from public.planos where id = a.plano_proximo_id),
          'valor', a.valor_proximo_centavos, 'vencimento', v_venc));
        update public.assinaturas
           set plano_id = plano_proximo_id, ciclo = coalesce(ciclo_proximo, ciclo),
               valor_centavos = coalesce(valor_proximo_centavos, valor_centavos),
               valor_personalizado = coalesce(valor_proximo_personalizado, valor_personalizado),
               plano_proximo_id = null, ciclo_proximo = null, valor_proximo_centavos = null, valor_proximo_personalizado = null
         where loja_id = a.loja_id
        returning * into a;
      end if;

      select * into v_plano from public.planos where id = a.plano_id;
      v_desc := case when a.desconto_centavos > 0 and (a.desconto_meses is null or a.desconto_meses > 0)
                     then least(a.desconto_centavos, a.valor_centavos) else 0 end;
      insert into public.mensalidades (loja_id, vencimento, ciclo, plano_nome, valor_bruto_centavos, desconto_centavos, valor_centavos,
                                       status, paga_em, forma_pagamento)
      values (a.loja_id, v_venc, a.ciclo, v_plano.nome, a.valor_centavos, v_desc, a.valor_centavos - v_desc,
              case when a.valor_centavos - v_desc = 0 then 'paga'::public.status_mensalidade else 'aberta' end,
              case when a.valor_centavos - v_desc = 0 then now() end,
              case when a.valor_centavos - v_desc = 0 then 'desconto' end);

      if v_desc > 0 and a.desconto_meses is not null then
        update public.assinaturas
           set desconto_meses = nullif(desconto_meses - 1, 0),
               desconto_centavos = case when desconto_meses - 1 <= 0 then 0 else desconto_centavos end
         where loja_id = a.loja_id
        returning * into a;
      end if;
      v_n := v_n + 1;
    end loop;
  end loop;
  return v_n;
end;
$$;

-- ── Situação da loja: + próxima mensalidade prevista ────────────────────────
/**
 * Igual à anterior; quando não há mensalidade em aberto, acrescenta
 * "proxima" {vencimento, valor}: a próxima mensalidade prevista.
 */
create or replace function public._situacao_loja(p_loja uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_hoje   date := public._hoje_sp();
  v_cfg    public.saas_config;
  l        public.lojas;
  a        public.assinaturas;
  m        public.mensalidades;
  v_base   jsonb;
  v_atraso integer;
begin
  select * into l from public.lojas where id = p_loja;
  if not found then
    return null;
  end if;
  if l.demo then
    return jsonb_build_object('status', 'demo', 'operante', true);
  end if;
  select * into a from public.assinaturas where loja_id = p_loja;
  if not found then
    return jsonb_build_object('status', 'sem_cobranca', 'operante', true);
  end if;
  select * into v_cfg from public.saas_config where id;
  select * into m from public.mensalidades
   where loja_id = p_loja and status = 'aberta' order by vencimento limit 1;
  v_base := jsonb_build_object('mensalidade_id', m.id, 'vencimento', m.vencimento, 'valor', m.valor_centavos,
                               'carencia_dias', v_cfg.carencia_dias);
  if m.id is null then
    v_base := v_base || jsonb_build_object('proxima', public._proxima_prevista(a));
  end if;

  if a.bloqueada then
    return v_base || jsonb_build_object('status', 'bloqueada', 'motivo', 'manual', 'operante', false);
  end if;
  if a.cortesia_ate >= v_hoje then
    return v_base || jsonb_build_object('status', 'cortesia', 'operante', true, 'ate', a.cortesia_ate,
                                        'dias_restantes', a.cortesia_ate - v_hoje,
                                        'avisar', a.cortesia_ate - v_hoje <= v_cfg.aviso_dias);
  end if;
  if a.liberada and (a.liberada_ate is null or a.liberada_ate >= v_hoje) then
    return v_base || jsonb_build_object('status', 'liberada', 'operante', true, 'ate', a.liberada_ate);
  end if;
  if m.id is null then
    return v_base || jsonb_build_object('status', 'em_dia', 'operante', true, 'avisar', false);
  end if;
  -- loja nova: travada até pagar a 1ª mensalidade (quem veio de cortesia tem a carência normal)
  if a.cortesia_ate is null and not exists (select 1 from public.mensalidades x where x.loja_id = p_loja and x.status = 'paga') then
    return v_base || jsonb_build_object('status', 'aguardando', 'operante', false);
  end if;
  if m.vencimento < v_hoje then
    v_atraso := v_hoje - m.vencimento;
    if v_atraso >= v_cfg.carencia_dias then
      return v_base || jsonb_build_object('status', 'bloqueada', 'motivo', 'atraso', 'operante', false, 'dias_atraso', v_atraso);
    end if;
    return v_base || jsonb_build_object('status', 'vencida', 'operante', true, 'dias_atraso', v_atraso,
                                        'dias_para_bloqueio', v_cfg.carencia_dias - v_atraso);
  end if;
  return v_base || jsonb_build_object('status', 'em_dia', 'operante', true, 'dias_para_vencer', m.vencimento - v_hoje,
                                      'avisar', m.vencimento - v_hoje <= v_cfg.aviso_dias);
end;
$$;

-- ── Painel do administrador: próxima cobrança com data, mesmo antes de gerar ─
create or replace function public.admin_painel()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz  constant text := 'America/Sao_Paulo';
  v_ini timestamptz := date_trunc('month', now() at time zone v_tz) at time zone v_tz;
  v_res jsonb;
begin
  perform public._exigir_saas_admin();
  perform public._gerar_mensalidades();

  with base as (
    select l.id, l.nome, l.segmento, l.demo, l.created_at, a.loja_id is not null as tem_assinatura,
           a.plano_id, p.nome as plano, a.ciclo, a.valor_centavos, a.desconto_centavos, a.dono_nome, a.dono_whatsapp,
           case when a.loja_id is not null then public._mensal_equivalente(a) end as mensal,
           public._situacao_loja(l.id) as s,
           (select jsonb_build_object('vencimento', m.vencimento, 'valor', m.valor_centavos)
              from public.mensalidades m where m.loja_id = l.id and m.status = 'aberta' order by m.vencimento limit 1) as proxima,
           (select coalesce(sum(m.valor_centavos), 0) from public.mensalidades m
             where m.loja_id = l.id and m.status = 'paga' and m.paga_em >= v_ini) as recebido_mes
      from public.lojas l
      left join public.assinaturas a on a.loja_id = l.id
      left join public.planos p on p.id = a.plano_id
  ),
  -- próxima cobrança: a aberta mais antiga; sem nenhuma aberta, a prevista (data e valor)
  lojas as (
    select b.*, coalesce(b.proxima, (b.s -> 'proxima') || jsonb_build_object('prevista', true)) as prox
      from base b
  ),
  meses as (
    select to_char(g, 'YYYY-MM') as mes,
           (select coalesce(sum(m.valor_centavos), 0) from public.mensalidades m
             where m.status = 'paga' and m.paga_em >= (g at time zone v_tz) and m.paga_em < ((g + interval '1 month') at time zone v_tz)) as total
      from generate_series(date_trunc('month', now() at time zone v_tz) - interval '5 months',
                           date_trunc('month', now() at time zone v_tz), interval '1 month') as g
  )
  select jsonb_build_object(
    'lojas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', id, 'nome', nome, 'segmento', segmento, 'demo', demo, 'criada_em', created_at,
        'plano', plano, 'ciclo', ciclo, 'mensal', mensal, 'dono_nome', dono_nome, 'dono_whatsapp', dono_whatsapp,
        'situacao', s, 'proxima', prox, 'recebido_mes', recebido_mes) order by nome) from lojas), '[]'::jsonb),
    'por_plano', coalesce((select jsonb_agg(jsonb_build_object('plano_id', p.id, 'nome', p.nome, 'ativo', p.ativo,
        'lojas', (select count(*) from lojas b where b.plano_id = p.id and not b.demo),
        'pagantes', (select count(*) from lojas b where b.plano_id = p.id and not b.demo and b.s ->> 'status' in ('em_dia', 'vencida', 'liberada')),
        'mensal', (select coalesce(sum(b.mensal), 0) from lojas b
                    where b.plano_id = p.id and not b.demo and b.s ->> 'status' in ('em_dia', 'vencida', 'liberada'))) order by p.ordem, p.nome)
        from public.planos p), '[]'::jsonb),
    'recebido_meses', (select jsonb_agg(jsonb_build_object('mes', mes, 'total', total) order by mes) from meses),
    'config', (select jsonb_build_object('carencia_dias', carencia_dias, 'aviso_dias', aviso_dias,
                 'antecedencia_dias', antecedencia_dias, 'whatsapp_comercial', whatsapp_comercial) from public.saas_config where id)
  ) into v_res;
  return v_res;
end;
$$;
