-- ============================================================================
-- Balcão PDV — etapa 4D: mensalidades pagas pelo Asaas (Pix, boleto, cartão)
--
-- O servidor (Next.js) conversa com o Asaas; o banco guarda o vínculo e decide
-- o que cada situação do pagamento faz com a mensalidade:
--   * paga      → baixa a mensalidade (a loja é liberada na hora);
--   * estornada → volta para "em aberto", segue a regra normal e gera alerta;
--   * apagada   → solta o vínculo (o próximo "Pagar" cria outra cobrança).
-- Tudo idempotente: o mesmo aviso aplicado duas vezes não muda nada.
--
-- Funções que começam com "_asaas" só rodam com a chave secreta do servidor
-- (service_role), nunca pelo navegador.
-- ============================================================================

-- ── 1. Multa e juros (painel do administrador) ───────────────────────────────
alter table public.saas_config
  add column multa_percentual        numeric(5, 2) not null default 0 check (multa_percentual between 0 and 10),
  add column juros_mensal_percentual numeric(5, 2) not null default 0 check (juros_mensal_percentual between 0 and 10);

-- ── 2. Vínculos com o Asaas ──────────────────────────────────────────────────
alter table public.assinaturas add column asaas_cliente_id text unique;

alter table public.mensalidades
  -- baixada por um pagamento do Asaas (e não registrada à mão pelo administrador)
  add column paga_pelo_asaas     boolean not null default false,
  -- quanto entrou de fato (com multa e juros, se houver)
  add column valor_pago_centavos bigint check (valor_pago_centavos >= 0);

-- ── 3. Avisos recebidos do Asaas (webhook) ───────────────────────────────────
create table public.asaas_eventos (
  -- id do evento no Asaas (evt_...): o mesmo aviso nunca é processado duas vezes
  id            text primary key,
  evento        text not null,
  pagamento_id  text,
  payload       jsonb not null,
  recebido_em   timestamptz not null default now(),
  processado_em timestamptz,
  resultado     text,
  erro          text,
  tentativas    integer not null default 0
);
create index asaas_eventos_recebido on public.asaas_eventos (recebido_em desc);

-- ── 4. Alertas para o administrador ──────────────────────────────────────────
create table public.saas_alertas (
  id             bigint generated always as identity primary key,
  loja_id        uuid references public.lojas (id) on delete cascade,
  mensalidade_id uuid references public.mensalidades (id) on delete cascade,
  tipo           text not null check (tipo in ('estorno', 'contestacao', 'pagamento_desfeito', 'pagamento_duplicado',
                                               'pagamento_cancelada', 'pagamento_sem_mensalidade')),
  mensagem       text not null,
  detalhes       jsonb not null default '{}',
  -- o mesmo fato (ex.: estorno do pagamento X) gera um alerta só
  chave          text not null unique,
  created_at     timestamptz not null default now(),
  resolvido_em   timestamptz,
  resolvido_por  uuid references auth.users (id) on delete set null
);
create index saas_alertas_abertos on public.saas_alertas (created_at desc) where resolvido_em is null;

alter table public.asaas_eventos enable row level security;
alter table public.saas_alertas  enable row level security;
revoke all on public.asaas_eventos, public.saas_alertas from anon, authenticated;

-- ── 5. Quem pode pagar ───────────────────────────────────────────────────────
/** Confere se a pessoa (dono ou gerente) pode pagar esta mensalidade; devolve a loja. */
create function public.mensalidade_para_pagar(p_mensalidade uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_m public.mensalidades;
  v_papel public.papel;
begin
  select * into v_m from public.mensalidades where id = p_mensalidade;
  if not found then
    raise exception 'Mensalidade não encontrada.' using errcode = 'P0001';
  end if;
  v_papel := public.meu_papel(v_m.loja_id);
  if v_papel is null or v_papel < 'gerente' then
    raise exception 'Só o dono ou o gerente paga a mensalidade.' using errcode = '42501';
  end if;
  return jsonb_build_object('loja_id', v_m.loja_id, 'status', v_m.status);
end;
$$;

-- ── 6. Funções do servidor (service_role) ────────────────────────────────────
/** Tudo o que o servidor precisa para criar a cobrança no Asaas. */
create function public._asaas_dados_cobranca(p_mensalidade uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'mensalidade', jsonb_build_object('id', m.id, 'loja_id', m.loja_id, 'vencimento', m.vencimento, 'ciclo', m.ciclo,
                                      'plano', m.plano_nome, 'valor', m.valor_centavos, 'status', m.status,
                                      'asaas_id', m.asaas_id, 'link', m.link_pagamento),
    'loja', jsonb_build_object('id', l.id, 'nome', l.nome),
    'cliente', jsonb_build_object('asaas_id', a.asaas_cliente_id, 'nome', a.dono_nome, 'email', a.dono_email,
                                  'whatsapp', a.dono_whatsapp, 'documento', a.dono_documento),
    'config', (select jsonb_build_object('multa', c.multa_percentual, 'juros', c.juros_mensal_percentual)
                 from public.saas_config c where c.id))
  from public.mensalidades m
  join public.lojas l on l.id = m.loja_id
  join public.assinaturas a on a.loja_id = m.loja_id
  where m.id = p_mensalidade;
$$;

/** Dados do dono para atualizar o cliente no Asaas (depois de o administrador mudar). */
create function public._asaas_dados_cliente(p_loja uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('asaas_id', a.asaas_cliente_id, 'nome', a.dono_nome, 'email', a.dono_email,
                            'whatsapp', a.dono_whatsapp, 'documento', a.dono_documento, 'loja', l.nome)
  from public.assinaturas a join public.lojas l on l.id = a.loja_id
  where a.loja_id = p_loja;
$$;

create function public._asaas_salvar_cliente(p_loja uuid, p_cliente text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.assinaturas set asaas_cliente_id = p_cliente where loja_id = p_loja;
end;
$$;

/** Guarda a cobrança do Asaas na mensalidade (só se ainda estiver em aberto). */
create function public._asaas_salvar_cobranca(p_mensalidade uuid, p_asaas_id text, p_link text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.mensalidades set asaas_id = p_asaas_id, link_pagamento = p_link
   where id = p_mensalidade and status = 'aberta';
  return found;
end;
$$;

/**
 * Mensalidades cuja cobrança no Asaas não deve mais ser paga: canceladas, ou
 * pagas à mão pelo administrador. O servidor apaga a cobrança no Asaas e chama
 * _asaas_soltar_cobranca.
 */
create function public._asaas_cobrancas_para_apagar(p_loja uuid)
returns table (mensalidade_id uuid, asaas_id text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.asaas_id from public.mensalidades m
   where m.loja_id = p_loja and m.asaas_id is not null
     and (m.status = 'cancelada' or (m.status = 'paga' and not m.paga_pelo_asaas));
$$;

create function public._asaas_soltar_cobranca(p_mensalidade uuid, p_asaas_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.mensalidades set asaas_id = null, link_pagamento = null
   where id = p_mensalidade and asaas_id = p_asaas_id;
end;
$$;

create function public._alerta(p_loja uuid, p_mensalidade uuid, p_tipo text, p_mensagem text, p_chave text, p_detalhes jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.saas_alertas (loja_id, mensalidade_id, tipo, mensagem, chave, detalhes)
  values (p_loja, p_mensalidade, p_tipo, p_mensagem, p_chave, coalesce(p_detalhes, '{}'))
  on conflict (chave) do nothing;
$$;

/**
 * Aplica a situação de um pagamento do Asaas à mensalidade.
 * p: pagamento_id, referencia (id da mensalidade, o externalReference),
 *    situacao ('paga' | 'estornada' | 'aberta' | 'apagada'), motivo ('estorno' | 'contestacao'),
 *    forma ('pix' | 'boleto' | 'cartao' | 'outro'), pago_em (data), valor_centavos, comprovante
 * Devolve { resultado, mensalidade_id, loja_id }.
 */
create function public._asaas_aplicar(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pid  text := nullif(p ->> 'pagamento_id', '');
  v_ref  text := nullif(p ->> 'referencia', '');
  v_sit  text := p ->> 'situacao';
  v_m    public.mensalidades;
  v_res  text;
  v_det  jsonb;
  v_motivo text := coalesce(nullif(p ->> 'motivo', ''), 'estorno');
  v_anterior text;
begin
  if v_pid is null or v_sit not in ('paga', 'estornada', 'aberta', 'apagada') then
    raise exception 'Pagamento do Asaas inválido.' using errcode = 'P0001';
  end if;

  select * into v_m from public.mensalidades where asaas_id = v_pid for update;
  if not found and v_ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into v_m from public.mensalidades where id = v_ref::uuid for update;
  end if;
  if v_m.id is null then
    if v_sit = 'paga' then
      perform public._alerta(null, null, 'pagamento_sem_mensalidade',
        'Pagamento recebido no Asaas sem mensalidade correspondente no sistema.', 'sem_mensalidade:' || v_pid,
        jsonb_build_object('pagamento_id', v_pid, 'referencia', v_ref, 'valor', p -> 'valor_centavos'));
      return jsonb_build_object('resultado', 'sem_mensalidade');
    end if;
    return jsonb_build_object('resultado', 'ignorado');
  end if;

  v_det := jsonb_build_object('vencimento', v_m.vencimento, 'valor', v_m.valor_centavos, 'pagamento_id', v_pid,
                              'forma', p ->> 'forma', 'valor_pago', p -> 'valor_centavos');

  if v_sit = 'paga' then
    if v_m.status = 'aberta' then
      -- Outra cobrança (mais nova) desta mensalidade no Asaas: o servidor apaga.
      if v_m.asaas_id is not null and v_m.asaas_id <> v_pid then
        v_anterior := v_m.asaas_id;
      end if;
      update public.mensalidades
         set status = 'paga',
             -- pago hoje: agora; pago antes (aviso atrasado): meio-dia daquele dia
             paga_em = case when nullif(p ->> 'pago_em', '') is null or (p ->> 'pago_em')::date >= public._hoje_sp() then now()
                            else ((p ->> 'pago_em')::date + time '12:00') at time zone 'America/Sao_Paulo' end,
             forma_pagamento = coalesce(nullif(p ->> 'forma', ''), 'outro'),
             paga_pelo_asaas = true,
             valor_pago_centavos = (p ->> 'valor_centavos')::bigint,
             comprovante_url = nullif(p ->> 'comprovante', ''),
             asaas_id = v_pid,
             registrada_por = null
       where id = v_m.id;
      insert into public.assinatura_historico (loja_id, acao, detalhes) values (v_m.loja_id, 'pagamento_asaas', v_det);
      v_res := 'baixada';
    elsif v_m.status = 'paga' and v_m.paga_pelo_asaas and v_m.asaas_id = v_pid then
      -- O mesmo pagamento de novo: só completa o comprovante, se faltava.
      update public.mensalidades set comprovante_url = coalesce(comprovante_url, nullif(p ->> 'comprovante', ''))
       where id = v_m.id and comprovante_url is null;
      v_res := 'ja_baixada';
    elsif v_m.status = 'paga' then
      perform public._alerta(v_m.loja_id, v_m.id, 'pagamento_duplicado',
        'Mensalidade paga duas vezes: já estava paga e entrou outro pagamento pelo Asaas. Devolva ou use como crédito.',
        'duplicado:' || v_pid, v_det);
      v_res := 'duplicado';
    else
      perform public._alerta(v_m.loja_id, v_m.id, 'pagamento_cancelada',
        'Pagamento recebido pelo Asaas de uma mensalidade cancelada. Devolva ou use como crédito.',
        'cancelada:' || v_pid, v_det);
      v_res := 'em_cancelada';
    end if;

  elsif v_sit in ('estornada', 'aberta') then
    -- Só desfaz o que o próprio Asaas baixou (o pagamento à mão continua valendo).
    if v_m.status = 'paga' and v_m.paga_pelo_asaas and v_m.asaas_id = v_pid then
      update public.mensalidades
         set status = 'aberta', paga_em = null, forma_pagamento = null, paga_pelo_asaas = false,
             valor_pago_centavos = null, comprovante_url = null,
             observacao = case when v_sit = 'aberta' then 'Pagamento desfeito no Asaas'
                               when v_motivo = 'contestacao' then 'Pagamento contestado no cartão'
                               else 'Pagamento estornado' end
       where id = v_m.id;
      perform public._alerta(v_m.loja_id, v_m.id,
        case when v_sit = 'aberta' then 'pagamento_desfeito' when v_motivo = 'contestacao' then 'contestacao' else 'estorno' end,
        case when v_sit = 'aberta' then 'Pagamento desfeito no Asaas: a mensalidade voltou para em aberto.'
             when v_motivo = 'contestacao' then 'Contestação no cartão: a mensalidade voltou para em aberto e segue a regra normal.'
             else 'Pagamento estornado: a mensalidade voltou para em aberto e segue a regra normal.' end,
        (case when v_sit = 'aberta' then 'desfeito:' else v_motivo || ':' end) || v_pid, v_det);
      insert into public.assinatura_historico (loja_id, acao, detalhes)
      values (v_m.loja_id, case when v_sit = 'aberta' then 'pagamento_desfeito' else v_motivo || '_asaas' end, v_det);
      v_res := 'reaberta';
    else
      v_res := 'ignorado';
    end if;

  else -- apagada
    if v_m.status = 'aberta' and v_m.asaas_id = v_pid then
      update public.mensalidades set asaas_id = null, link_pagamento = null where id = v_m.id;
      v_res := 'desvinculada';
    else
      v_res := 'ignorado';
    end if;
  end if;

  return jsonb_build_object('resultado', v_res, 'mensalidade_id', v_m.id, 'loja_id', v_m.loja_id, 'apagar_no_asaas', v_anterior);
end;
$$;

/** Registra o aviso; devolve false se ele já foi processado antes (repetido). */
create function public._asaas_registrar_evento(p_id text, p_evento text, p_pagamento text, p_payload jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ev public.asaas_eventos;
begin
  insert into public.asaas_eventos (id, evento, pagamento_id, payload) values (p_id, p_evento, p_pagamento, p_payload)
  on conflict (id) do nothing;
  select * into v_ev from public.asaas_eventos where id = p_id for update;
  if v_ev.processado_em is not null and v_ev.erro is null then
    return false;
  end if;
  update public.asaas_eventos set tentativas = tentativas + 1 where id = p_id;
  return true;
end;
$$;

create function public._asaas_concluir_evento(p_id text, p_resultado text, p_erro text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.asaas_eventos
     set processado_em = now(), resultado = p_resultado, erro = nullif(left(p_erro, 500), '')
   where id = p_id;
end;
$$;

-- ── 7. Painel do administrador ───────────────────────────────────────────────
/** Multa, juros, alertas em aberto e os últimos avisos do Asaas. */
create function public.admin_asaas()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public._exigir_saas_admin();
  return jsonb_build_object(
    'config', (select jsonb_build_object('multa', multa_percentual, 'juros', juros_mensal_percentual) from public.saas_config where id),
    'alertas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'mensagem', x.mensagem, 'detalhes', x.detalhes,
                    'em', x.created_at, 'loja_id', x.loja_id, 'loja', l.nome) order by x.created_at desc)
        from public.saas_alertas x left join public.lojas l on l.id = x.loja_id where x.resolvido_em is null), '[]'::jsonb),
    'eventos', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'evento', e.evento, 'pagamento_id', e.pagamento_id,
                    'recebido_em', e.recebido_em, 'processado_em', e.processado_em, 'resultado', e.resultado, 'erro', e.erro,
                    'tentativas', e.tentativas, 'loja', l.nome) order by e.recebido_em desc)
        from (select * from public.asaas_eventos order by recebido_em desc limit 30) e
        left join public.mensalidades m on m.asaas_id = e.pagamento_id
        left join public.lojas l on l.id = m.loja_id), '[]'::jsonb));
end;
$$;

/** Aviso guardado, para reprocessar (o servidor confere o pagamento de novo no Asaas). */
create function public.admin_asaas_evento(p_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public._exigir_saas_admin();
  return (select payload from public.asaas_eventos where id = p_id);
end;
$$;

create function public.admin_resolver_alerta(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public._exigir_saas_admin();
begin
  update public.saas_alertas set resolvido_em = now(), resolvido_por = v_admin where id = p_id and resolvido_em is null;
end;
$$;

/** Configurações + multa e juros (campos novos: multa_percentual, juros_mensal_percentual). */
create or replace function public.admin_salvar_config(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin    uuid := public._exigir_saas_admin();
  v_cfg      public.saas_config;
  v_carencia integer;
  v_aviso    integer;
  v_antec    integer;
  v_multa    numeric;
  v_juros    numeric;
  v_zap      text := nullif(regexp_replace(coalesce(p ->> 'whatsapp_comercial', ''), '\D', '', 'g'), '');
begin
  select * into v_cfg from public.saas_config where id;
  if not found then
    raise exception 'As configurações do sistema não foram encontradas. Fale com o suporte.' using errcode = 'P0001';
  end if;

  begin
    v_carencia := coalesce((p ->> 'carencia_dias')::integer, v_cfg.carencia_dias);
  exception when others then
    raise exception 'Dias até bloquear: use um número de 1 a 60.' using errcode = 'P0001', hint = 'carenciaDias';
  end;
  if v_carencia not between 1 and 60 then
    raise exception 'Dias até bloquear: use um número de 1 a 60.' using errcode = 'P0001', hint = 'carenciaDias';
  end if;

  begin
    v_aviso := coalesce((p ->> 'aviso_dias')::integer, v_cfg.aviso_dias);
  exception when others then
    raise exception 'Avisar antes: use um número de 0 a 15.' using errcode = 'P0001', hint = 'avisoDias';
  end;
  if v_aviso not between 0 and 15 then
    raise exception 'Avisar antes: use um número de 0 a 15.' using errcode = 'P0001', hint = 'avisoDias';
  end if;

  begin
    v_antec := coalesce((p ->> 'antecedencia_dias')::integer, v_cfg.antecedencia_dias);
  exception when others then
    raise exception 'Gerar a cobrança: use um número de 1 a 30.' using errcode = 'P0001', hint = 'antecedenciaDias';
  end;
  if v_antec not between 1 and 30 then
    raise exception 'Gerar a cobrança: use um número de 1 a 30.' using errcode = 'P0001', hint = 'antecedenciaDias';
  end if;

  begin
    v_multa := coalesce((p ->> 'multa_percentual')::numeric, v_cfg.multa_percentual);
  exception when others then
    raise exception 'Multa: use um percentual de 0 a 10.' using errcode = 'P0001', hint = 'multa';
  end;
  if v_multa not between 0 and 10 then
    raise exception 'Multa: use um percentual de 0 a 10.' using errcode = 'P0001', hint = 'multa';
  end if;

  begin
    v_juros := coalesce((p ->> 'juros_mensal_percentual')::numeric, v_cfg.juros_mensal_percentual);
  exception when others then
    raise exception 'Juros: use um percentual de 0 a 10 ao mês.' using errcode = 'P0001', hint = 'juros';
  end;
  if v_juros not between 0 and 10 then
    raise exception 'Juros: use um percentual de 0 a 10 ao mês.' using errcode = 'P0001', hint = 'juros';
  end if;

  -- DDD + número (10 ou 11 dígitos) ganha o 55 do Brasil.
  if v_zap ~ '^[0-9]{10,11}$' then
    v_zap := '55' || v_zap;
  end if;
  if v_zap is not null and v_zap !~ '^55[1-9][0-9][0-9]{8,9}$' then
    raise exception 'WhatsApp comercial: use DDD + número, por exemplo (98) 98489-2566.' using errcode = 'P0001', hint = 'whatsapp';
  end if;

  update public.saas_config
     set carencia_dias = v_carencia,
         aviso_dias = v_aviso,
         antecedencia_dias = v_antec,
         multa_percentual = round(v_multa, 2),
         juros_mensal_percentual = round(v_juros, 2),
         whatsapp_comercial = v_zap,
         updated_at = now(),
         updated_by = v_admin
   where id;
end;
$$;

/** Loja no painel do administrador: agora com comprovante, link e valor pago de cada mensalidade. */
create or replace function public.admin_loja(p_loja uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res jsonb;
begin
  perform public._exigir_saas_admin();
  perform public._gerar_mensalidades(p_loja);
  select jsonb_build_object(
    'loja', jsonb_build_object('id', l.id, 'nome', l.nome, 'segmento', l.segmento, 'demo', l.demo, 'cnpj', l.cnpj,
                               'telefone', l.telefone, 'criada_em', l.created_at),
    'situacao', public._situacao_loja(l.id),
    'assinatura', case when a.loja_id is null then null else jsonb_build_object(
        'plano_id', a.plano_id, 'plano', p.nome, 'ciclo', a.ciclo, 'valor', a.valor_centavos,
        'valor_personalizado', a.valor_personalizado, 'valor_do_plano', case when a.ciclo = 'anual' then p.valor_anual_centavos else p.valor_mensal_centavos end,
        'desconto', a.desconto_centavos, 'desconto_meses', a.desconto_meses,
        'plano_proximo', (select jsonb_build_object('id', pp.id, 'nome', pp.nome, 'ciclo', a.ciclo_proximo, 'valor', a.valor_proximo_centavos)
                            from public.planos pp where pp.id = a.plano_proximo_id),
        'dia_vencimento', a.dia_vencimento, 'cortesia_ate', a.cortesia_ate, 'liberada', a.liberada,
        'liberada_ate', a.liberada_ate, 'bloqueada', a.bloqueada,
        'max_caixas', p.max_caixas, 'max_usuarios', p.max_usuarios,
        'asaas_cliente', a.asaas_cliente_id is not null,
        'dono', jsonb_build_object('nome', a.dono_nome, 'email', a.dono_email, 'whatsapp', a.dono_whatsapp, 'documento', a.dono_documento)) end,
    'uso', jsonb_build_object(
        'caixas_abertos', (select count(*) from public.caixas c where c.loja_id = l.id and c.status = 'aberto'),
        'usuarios', (select count(*) from public.membros m where m.loja_id = l.id and m.ativo)),
    'dono_entrou', exists (select 1 from public.membros m where m.loja_id = l.id and m.papel = 'dono' and m.ativo),
    'link_dono', (select jsonb_build_object('expira_em', c.expira_em, 'criado_em', c.created_at) from public.convites c
                   where c.loja_id = l.id and c.papel = 'dono' and c.aceito_em is null and c.cancelado_em is null and c.expira_em > now()
                   order by c.created_at desc limit 1),
    'mensalidades', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'vencimento', m.vencimento, 'ciclo', m.ciclo, 'plano', m.plano_nome, 'valor_bruto', m.valor_bruto_centavos,
        'desconto', m.desconto_centavos, 'valor', m.valor_centavos, 'status', m.status, 'paga_em', m.paga_em,
        'forma', m.forma_pagamento, 'observacao', m.observacao, 'link_pagamento', m.link_pagamento,
        'comprovante_url', m.comprovante_url, 'paga_pelo_asaas', m.paga_pelo_asaas, 'valor_pago', m.valor_pago_centavos)
        order by m.vencimento desc)
        from public.mensalidades m where m.loja_id = l.id), '[]'::jsonb),
    'alertas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'mensagem', x.mensagem, 'em', x.created_at)
        order by x.created_at desc) from public.saas_alertas x where x.loja_id = l.id and x.resolvido_em is null), '[]'::jsonb),
    'historico', coalesce((select jsonb_agg(jsonb_build_object(
        'id', h.id, 'acao', h.acao, 'detalhes', h.detalhes, 'observacao', h.observacao, 'em', h.created_at,
        'por', coalesce(nullif(pf.nome, ''), case when h.feito_por is null then 'Sistema' else '—' end)) order by h.created_at desc, h.id desc)
        from public.assinatura_historico h left join public.perfis pf on pf.id = h.feito_por
       where h.loja_id = l.id), '[]'::jsonb)
  ) into v_res
  from public.lojas l
  left join public.assinaturas a on a.loja_id = l.id
  left join public.planos p on p.id = a.plano_id
  where l.id = p_loja;
  if v_res is null then
    raise exception 'Loja não encontrada.' using errcode = 'P0001';
  end if;
  return v_res;
end;
$$;

-- ── 8. Permissões ────────────────────────────────────────────────────────────
revoke execute on function public.mensalidade_para_pagar(uuid) from public, anon;
grant execute on function public.mensalidade_para_pagar(uuid) to authenticated;

revoke execute on function public._asaas_dados_cobranca(uuid) from public, anon, authenticated;
revoke execute on function public._asaas_dados_cliente(uuid) from public, anon, authenticated;
revoke execute on function public._asaas_salvar_cliente(uuid, text) from public, anon, authenticated;
revoke execute on function public._asaas_salvar_cobranca(uuid, text, text) from public, anon, authenticated;
revoke execute on function public._asaas_cobrancas_para_apagar(uuid) from public, anon, authenticated;
revoke execute on function public._asaas_soltar_cobranca(uuid, text) from public, anon, authenticated;
revoke execute on function public._alerta(uuid, uuid, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public._asaas_aplicar(jsonb) from public, anon, authenticated;
revoke execute on function public._asaas_registrar_evento(text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public._asaas_concluir_evento(text, text, text) from public, anon, authenticated;
grant execute on function public._asaas_dados_cobranca(uuid) to service_role;
grant execute on function public._asaas_dados_cliente(uuid) to service_role;
grant execute on function public._asaas_salvar_cliente(uuid, text) to service_role;
grant execute on function public._asaas_salvar_cobranca(uuid, text, text) to service_role;
grant execute on function public._asaas_cobrancas_para_apagar(uuid) to service_role;
grant execute on function public._asaas_soltar_cobranca(uuid, text) to service_role;
grant execute on function public._asaas_aplicar(jsonb) to service_role;
grant execute on function public._asaas_registrar_evento(text, text, text, jsonb) to service_role;
grant execute on function public._asaas_concluir_evento(text, text, text) to service_role;

revoke execute on function public.admin_asaas() from public, anon;
revoke execute on function public.admin_asaas_evento(text) from public, anon;
revoke execute on function public.admin_resolver_alerta(bigint) from public, anon;
grant execute on function public.admin_asaas() to authenticated;
grant execute on function public.admin_asaas_evento(text) to authenticated;
grant execute on function public.admin_resolver_alerta(bigint) to authenticated;
