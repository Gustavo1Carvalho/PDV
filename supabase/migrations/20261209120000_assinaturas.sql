-- ════════════════════════════════════════════════════════════════════════════
-- Etapa 4B: painel do administrador, planos, assinaturas e bloqueio
--
-- • Sem teste grátis e sem cadastro livre: só o administrador do Balcão PDV
--   (saas_admins) cadastra lojas. O dono recebe um link (convite de dono).
-- • Planos com valor mensal (e anual opcional), segmentos e limites (caixas
--   abertos ao mesmo tempo e usuários com acesso; vazio = sem limite).
-- • Cada loja cadastrada tem uma assinatura (plano, valor, dia de vencimento,
--   dados do dono) e mensalidades geradas alguns dias antes do vencimento.
-- • Situação da loja, calculada na hora (nada fica "preso" em uma coluna):
--     demo · sem_cobranca (lojas antigas, sem assinatura) · cortesia · liberada
--     (liberação manual) · bloqueada (manual ou atraso) · aguardando (loja nova
--     sem a 1ª mensalidade paga) · vencida (dentro da carência) · em_dia.
--   Loja bloqueada/aguardando não grava nada: _exigir_loja_operante, que todas
--   as funções de escrita já chamam, passa a usar essa situação. Dados nunca
--   são apagados.
-- • Limites do plano garantidos no banco (gatilhos em caixas, membros e
--   convites), não só na tela.
-- • Toda ação do administrador vai para o histórico, com quem fez e observação.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1. Fim do teste grátis ───────────────────────────────────────────────────
alter table public.lojas drop column status, drop column teste_ate;
drop type public.status_assinatura;
alter table public.lojas add column demo boolean not null default false;
comment on column public.lojas.demo is 'Loja de demonstração: sempre liberada, sem cobrança.';
comment on table public.lojas is 'Cada loja (tenant) do SaaS. Cobrança em assinaturas/mensalidades (só o administrador mexe).';

-- ── 2. Configuração do SaaS (uma linha só) ──────────────────────────────────
create table public.saas_config (
  id                 boolean primary key default true check (id),
  carencia_dias      integer not null default 7 check (carencia_dias between 1 and 60),
  aviso_dias         integer not null default 3 check (aviso_dias between 0 and 15),
  antecedencia_dias  integer not null default 10 check (antecedencia_dias between 1 and 30),
  -- com DDI: 55 + DDD + número
  whatsapp_comercial text check (whatsapp_comercial ~ '^55[0-9]{10,11}$'),
  updated_at         timestamptz not null default now(),
  updated_by         uuid references auth.users (id) on delete set null
);
comment on table public.saas_config is 'Regras da cobrança: carência até o bloqueio, aviso antes do vencimento, antecedência da cobrança, WhatsApp comercial.';
insert into public.saas_config default values;

-- ── 3. Planos ────────────────────────────────────────────────────────────────
create table public.planos (
  id                     uuid primary key default gen_random_uuid(),
  nome                   text not null check (char_length(btrim(nome)) between 2 and 40),
  descricao              text check (char_length(descricao) <= 200),
  valor_mensal_centavos  bigint not null check (valor_mensal_centavos > 0),
  valor_anual_centavos   bigint check (valor_anual_centavos > 0),
  -- vazio = vale para todos os segmentos
  segmentos              public.segmento[] not null default '{}',
  max_caixas             integer check (max_caixas > 0),
  max_usuarios           integer check (max_usuarios > 0),
  ativo                  boolean not null default true,
  ordem                  integer not null default 0,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create unique index planos_nome_unico on public.planos (lower(btrim(nome)));
create trigger planos_updated_at before update on public.planos
  for each row execute function public.tg_set_updated_at();

insert into public.planos (nome, descricao, valor_mensal_centavos, segmentos, max_caixas, max_usuarios, ordem) values
  ('Essencial', 'Para a loja pequena: 1 caixa aberto e até 3 pessoas com acesso.', 9990, '{comercio,distribuidora}', 1, 3, 1),
  ('Completo', 'Até 3 caixas abertos ao mesmo tempo e equipe sem limite.', 14990, '{comercio,distribuidora}', 3, null, 2),
  ('Posto', 'Feito para posto: caixas e equipe sem limite.', 19990, '{posto}', null, null, 3);

-- ── 4. Assinaturas, mensalidades e histórico ────────────────────────────────
create type public.ciclo_cobranca as enum ('mensal', 'anual');
create type public.status_mensalidade as enum ('aberta', 'paga', 'cancelada');

create table public.assinaturas (
  loja_id                     uuid primary key references public.lojas (id) on delete cascade,
  plano_id                    uuid not null references public.planos (id),
  ciclo                       public.ciclo_cobranca not null default 'mensal',
  -- valor de cada cobrança do ciclo (mensal ou anual), sem desconto
  valor_centavos              bigint not null check (valor_centavos > 0),
  -- valor combinado só para esta loja: reajuste do plano não mexe nele
  valor_personalizado         boolean not null default false,
  desconto_centavos           bigint not null default 0 check (desconto_centavos >= 0),
  -- quantas mensalidades ainda têm o desconto; nulo = todas
  desconto_meses              integer check (desconto_meses > 0),
  -- troca de plano marcada para a próxima mensalidade
  plano_proximo_id            uuid references public.planos (id),
  ciclo_proximo               public.ciclo_cobranca,
  valor_proximo_centavos      bigint check (valor_proximo_centavos > 0),
  valor_proximo_personalizado boolean,
  dia_vencimento              smallint not null check (dia_vencimento between 1 and 28),
  dono_nome                   text not null check (char_length(btrim(dono_nome)) between 2 and 80),
  dono_email                  text not null check (dono_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  dono_whatsapp               text not null check (dono_whatsapp ~ '^[0-9]{10,11}$'),
  dono_documento              text not null check (dono_documento ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$'),
  cortesia_ate                date,
  liberada                    boolean not null default false,
  -- nulo = liberada sem prazo
  liberada_ate                date,
  bloqueada                   boolean not null default false,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);
create trigger assinaturas_updated_at before update on public.assinaturas
  for each row execute function public.tg_set_updated_at();
create index assinaturas_plano on public.assinaturas (plano_id);

create table public.mensalidades (
  id                    uuid primary key default gen_random_uuid(),
  loja_id               uuid not null references public.lojas (id) on delete cascade,
  vencimento            date not null,
  ciclo                 public.ciclo_cobranca not null,
  plano_nome            text not null,
  valor_bruto_centavos  bigint not null check (valor_bruto_centavos > 0),
  desconto_centavos     bigint not null default 0 check (desconto_centavos >= 0),
  valor_centavos        bigint not null check (valor_centavos >= 0),
  status                public.status_mensalidade not null default 'aberta',
  paga_em               timestamptz,
  forma_pagamento       text,
  observacao            text,
  registrada_por        uuid references auth.users (id) on delete set null,
  -- Asaas (etapa 4D)
  asaas_id              text unique,
  link_pagamento        text,
  comprovante_url       text,
  created_at            timestamptz not null default now(),
  unique (loja_id, vencimento),
  check (valor_centavos = valor_bruto_centavos - desconto_centavos),
  check ((status = 'paga') = (paga_em is not null))
);
create index mensalidades_abertas on public.mensalidades (loja_id, vencimento) where status = 'aberta';
create index mensalidades_pagas on public.mensalidades (paga_em) where status = 'paga';

create table public.assinatura_historico (
  id          bigint generated always as identity primary key,
  loja_id     uuid references public.lojas (id) on delete cascade,
  plano_id    uuid references public.planos (id) on delete cascade,
  acao        text not null,
  detalhes    jsonb not null default '{}',
  observacao  text,
  feito_por   uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  check (loja_id is not null or plano_id is not null)
);
create index assinatura_historico_loja on public.assinatura_historico (loja_id, created_at desc);
create index assinatura_historico_plano on public.assinatura_historico (plano_id, created_at desc);

-- Tudo só pelas funções (security definer): sem políticas = ninguém lê direto.
alter table public.saas_config          enable row level security;
alter table public.planos               enable row level security;
alter table public.assinaturas          enable row level security;
alter table public.mensalidades         enable row level security;
alter table public.assinatura_historico enable row level security;
revoke all on public.saas_config, public.planos, public.assinaturas, public.mensalidades, public.assinatura_historico from anon, authenticated;

-- ── 5. Ajudantes ─────────────────────────────────────────────────────────────
create function public._hoje_sp()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

/** O dia p_dia do mês de p_data. */
create function public._dia_do_mes(p_data date, p_dia integer)
returns date
language sql
immutable
set search_path = ''
as $$
  select make_date(extract(year from p_data)::int, extract(month from p_data)::int, p_dia)
$$;

create function public._exigir_saas_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.eh_saas_admin() then
    raise exception 'Só o administrador do Balcão PDV.' using errcode = '42501';
  end if;
  return (select auth.uid());
end;
$$;

/** Observação obrigatória nas ações do administrador. */
create function public._observacao(p text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), '');
begin
  if v is null or char_length(v) < 3 then
    raise exception 'Escreva uma observação (o motivo).' using errcode = 'P0001';
  end if;
  if char_length(v) > 300 then
    raise exception 'Observação muito longa (até 300 letras).' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- ── 6. Criação da loja: só pelo administrador ───────────────────────────────
drop function public.criar_loja(text, public.segmento, text, text);

/**
 * Cria a loja com o catálogo de exemplo do segmento. Interna: o painel do
 * administrador chama; scripts e testes usam com a chave de serviço.
 * p_dono nulo = o dono entra depois, pelo link.
 */
create function public._criar_loja(
  p_dono      uuid,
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
  return v_loja;
end;
$$;

-- ── 7. Mensalidades ──────────────────────────────────────────────────────────
/**
 * Gera as mensalidades que vencem até "hoje + antecedência" (padrão 10 dias).
 * A 1ª vence no dia do cadastro (ou no dia seguinte ao fim da cortesia); as
 * outras, no dia de vencimento de cada mês (ou ano, no plano anual). Meses
 * dentro da cortesia não são cobrados. Aplica a troca de plano marcada e o
 * desconto por tempo. Pode rodar quantas vezes quiser (não duplica).
 */
create function public._gerar_mensalidades(p_loja uuid default null)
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
  v_ult   date;
  v_venc  date;
  v_passo interval;
  v_desc  bigint;
  v_n     integer := 0;
begin
  select * into v_cfg from public.saas_config;
  for a in
    select s.* from public.assinaturas s join public.lojas l on l.id = s.loja_id
     where (p_loja is null or s.loja_id = p_loja) and not l.demo
     order by s.loja_id
     for update of s
  loop
    loop
      select max(m.vencimento) into v_ult from public.mensalidades m where m.loja_id = a.loja_id;
      v_passo := case a.ciclo when 'anual' then interval '12 months' else interval '1 month' end;
      if v_ult is null then
        v_venc := greatest(v_hoje, coalesce(a.cortesia_ate + 1, v_hoje));
      else
        v_venc := public._dia_do_mes((v_ult + v_passo)::date, a.dia_vencimento);
        while a.cortesia_ate is not null and v_venc <= a.cortesia_ate loop
          v_venc := public._dia_do_mes((v_venc + v_passo)::date, a.dia_vencimento);
        end loop;
      end if;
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

-- ── 8. Situação da loja ──────────────────────────────────────────────────────
/**
 * Situação de cobrança da loja, calculada agora. "operante" = pode vender e
 * mexer no sistema. Campos: status, operante, motivo, vencimento, valor,
 * dias_atraso, dias_para_bloqueio, dias_para_vencer, avisar, ate, dias_restantes.
 */
create function public._situacao_loja(p_loja uuid)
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
  select * into v_cfg from public.saas_config;
  select * into m from public.mensalidades
   where loja_id = p_loja and status = 'aberta' order by vencimento limit 1;
  v_base := jsonb_build_object('mensalidade_id', m.id, 'vencimento', m.vencimento, 'valor', m.valor_centavos,
                               'carencia_dias', v_cfg.carencia_dias);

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

/** Recusa gravar em loja bloqueada ou esperando a 1ª mensalidade. */
create or replace function public._exigir_loja_operante(p_loja uuid)
returns public.lojas
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.lojas;
  s jsonb;
begin
  select * into v from public.lojas where id = p_loja;
  if not found then
    raise exception 'Loja não encontrada.' using errcode = 'P0001';
  end if;
  s := public._situacao_loja(p_loja);
  if not (s ->> 'operante')::boolean then
    raise exception '%', case
      when s ->> 'status' = 'aguardando' then 'A loja será liberada assim que a primeira mensalidade for paga. Veja em Minha assinatura.'
      when s ->> 'motivo' = 'atraso' then 'Loja bloqueada por mensalidade em atraso. Pague em Minha assinatura para voltar a usar.'
      else 'Loja bloqueada. Fale com o Balcão PDV.'
    end using errcode = 'P0001';
  end if;
  return v;
end;
$$;

/** Situação para a faixa de aviso e a tela de bloqueio (qualquer membro). */
create function public.situacao_loja(p_loja uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.meu_papel(p_loja) is null then
    raise exception 'Você não tem acesso a esta loja.' using errcode = '42501';
  end if;
  return public._situacao_loja(p_loja)
         || jsonb_build_object('whatsapp', (select whatsapp_comercial from public.saas_config));
end;
$$;

/** WhatsApp comercial (tela de entrar e de "sem loja"). Funciona sem login. */
create function public.contato_comercial()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select whatsapp_comercial from public.saas_config
$$;

-- ── 9. Limites do plano (garantidos no banco) ───────────────────────────────
/** Plano em vigor da loja (nulo: demo ou sem assinatura = sem limite). */
create function public._plano_da_loja(p_loja uuid)
returns public.planos
language sql
stable
security definer
set search_path = ''
as $$
  select p.* from public.assinaturas a
    join public.planos p on p.id = a.plano_id
    join public.lojas l on l.id = a.loja_id
   where a.loja_id = p_loja and not l.demo
$$;

create function public._msg_limite(p_qtd integer, p_um text, p_varios text)
returns text
language sql
immutable
set search_path = ''
as $$
  select format('Seu plano permite até %s. Fale com o Balcão PDV para mudar de plano.',
                case when p_qtd = 1 then '1 ' || p_um else p_qtd || ' ' || p_varios end)
$$;

create function public.tg_limite_caixas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.planos := public._plano_da_loja(new.loja_id);
begin
  if p.max_caixas is null then
    return new;
  end if;
  perform 1 from public.lojas where id = new.loja_id for update; -- um de cada vez
  if (select count(*) from public.caixas c where c.loja_id = new.loja_id and c.status = 'aberto') >= p.max_caixas then
    raise exception '%', public._msg_limite(p.max_caixas, 'caixa aberto', 'caixas abertos') using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger caixas_limite_plano before insert on public.caixas
  for each row execute function public.tg_limite_caixas();

create function public.tg_limite_usuarios()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.planos;
begin
  if not new.ativo or (tg_op = 'UPDATE' and old.ativo) then
    return new;
  end if;
  p := public._plano_da_loja(new.loja_id);
  if p.max_usuarios is null then
    return new;
  end if;
  perform 1 from public.lojas where id = new.loja_id for update;
  if (select count(*) from public.membros m where m.loja_id = new.loja_id and m.ativo and m.user_id <> new.user_id) >= p.max_usuarios then
    raise exception '%', public._msg_limite(p.max_usuarios, 'usuário com acesso', 'usuários com acesso') using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger membros_limite_plano before insert or update of ativo on public.membros
  for each row execute function public.tg_limite_usuarios();

/** Convite novo também conta: pessoas com acesso + convites esperando resposta. */
create function public.tg_limite_convites()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.planos := public._plano_da_loja(new.loja_id);
begin
  if p.max_usuarios is null then
    return new;
  end if;
  if (select count(*) from public.membros m where m.loja_id = new.loja_id and m.ativo)
     + (select count(*) from public.convites c
         where c.loja_id = new.loja_id and c.aceito_em is null and c.cancelado_em is null and c.expira_em > now())
     >= p.max_usuarios then
    raise exception '%', public._msg_limite(p.max_usuarios, 'usuário com acesso', 'usuários com acesso')
      || ' Convites esperando resposta contam: cancele os que não vai usar.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger convites_limite_plano before insert on public.convites
  for each row execute function public.tg_limite_convites();

-- ── 10. Convite de dono (link que o administrador manda) ────────────────────
alter table public.convites drop constraint convites_papel_check;

/** Cancela links de dono pendentes e cria um novo (vale 30 dias). Interna. */
create function public._convite_dono(p_loja uuid, p_nome text, p_telefone text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token  text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_expira timestamptz := now() + interval '30 days';
begin
  update public.convites set cancelado_em = now()
   where loja_id = p_loja and papel = 'dono' and aceito_em is null and cancelado_em is null;
  insert into public.convites (loja_id, papel, nome, telefone, token_hash, criado_por, expira_em)
  values (p_loja, 'dono', left(p_nome, 60), p_telefone, public._hash_convite(v_token), (select auth.uid()), v_expira);
  return jsonb_build_object('token', v_token, 'expira_em', v_expira);
end;
$$;

create or replace function public.ver_convite(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'loja', l.nome,
    'segmento', l.segmento,
    'papel', c.papel,
    'nome', c.nome,
    'convidado_por', case when c.papel = 'dono' then 'Balcão PDV' else coalesce(nullif(pf.nome, ''), 'O dono da loja') end,
    'expira_em', c.expira_em,
    'situacao', case
      when c.cancelado_em is not null then 'cancelado'
      when c.aceito_em is not null then 'aceito'
      when c.expira_em <= now() then 'expirado'
      else 'valido'
    end
  )
  from public.convites c
  join public.lojas l on l.id = c.loja_id
  left join public.perfis pf on pf.id = c.criado_por
  where c.token_hash = public._hash_convite(p_token)
    and length(coalesce(p_token, '')) >= 32
$$;

create or replace function public.aceitar_convite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v      public.convites;
  v_m    public.membros;
  v_loja text;
  v_quem text;
begin
  if v_user is null then
    raise exception 'Entre ou crie sua conta para aceitar o convite.' using errcode = '42501';
  end if;
  select * into v from public.convites
   where token_hash = public._hash_convite(p_token) and length(coalesce(p_token, '')) >= 32
   for update;
  if not found then
    raise exception 'Convite não encontrado. Confira o link com quem mandou.' using errcode = 'P0001';
  end if;
  v_quem := case when v.papel = 'dono' then 'ao Balcão PDV' else 'ao dono da loja' end;
  if v.cancelado_em is not null then
    raise exception 'Este convite foi cancelado. Peça um novo link %.', v_quem using errcode = 'P0001';
  end if;
  if v.aceito_em is not null then
    raise exception 'Este convite já foi usado. Peça um novo link %.', v_quem using errcode = 'P0001';
  end if;
  if v.expira_em <= now() then
    raise exception 'Este convite venceu. Peça um novo link %.', v_quem using errcode = 'P0001';
  end if;
  select nome into v_loja from public.lojas where id = v.loja_id;
  if v.papel = 'dono' and exists (select 1 from public.membros m
                                   where m.loja_id = v.loja_id and m.papel = 'dono' and m.ativo and m.user_id <> v_user) then
    raise exception 'A loja % já tem dono. Fale com o Balcão PDV.', v_loja using errcode = 'P0001';
  end if;

  select * into v_m from public.membros where loja_id = v.loja_id and user_id = v_user for update;
  -- quem já está ativo só muda se o link for de dono (ex.: o gerente vira dono)
  if found and v_m.ativo and (v.papel <> 'dono' or v_m.papel = 'dono') then
    raise exception 'Você já faz parte da loja %.', v_loja using errcode = 'P0001';
  end if;
  if found then
    update public.membros set ativo = true, papel = v.papel where loja_id = v.loja_id and user_id = v_user;
  else
    insert into public.membros (loja_id, user_id, papel) values (v.loja_id, v_user, v.papel);
  end if;

  update public.convites set aceito_em = now(), aceito_por = v_user where id = v.id;
  if v.papel = 'dono' then
    insert into public.assinatura_historico (loja_id, acao, feito_por) values (v.loja_id, 'dono_entrou', v_user);
  end if;
  return v.loja_id;
end;
$$;

-- ── 11. Painel do administrador ─────────────────────────────────────────────
/** Valor do ciclo no plano (mensal ou anual). */
create function public._valor_do_plano(p public.planos, p_ciclo public.ciclo_cobranca)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_ciclo = 'anual' then
    if p.valor_anual_centavos is null then
      raise exception 'O plano % não tem valor anual.', p.nome using errcode = 'P0001';
    end if;
    return p.valor_anual_centavos;
  end if;
  return p.valor_mensal_centavos;
end;
$$;

/** Plano ativo que vale para o segmento. */
create function public._plano_para(p_plano uuid, p_segmento public.segmento)
returns public.planos
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.planos;
begin
  select * into p from public.planos where id = p_plano;
  if not found then
    raise exception 'Escolha o plano.' using errcode = 'P0001';
  end if;
  if not p.ativo then
    raise exception 'O plano % está desativado.', p.nome using errcode = 'P0001';
  end if;
  if cardinality(p.segmentos) > 0 and not p_segmento = any (p.segmentos) then
    raise exception 'O plano % não vale para esse tipo de loja.', p.nome using errcode = 'P0001';
  end if;
  return p;
end;
$$;

/**
 * Cadastra a loja com a assinatura e devolve o link do dono (uma vez só).
 * p: nome, segmento, cnpj?, telefone?, dono_nome, dono_email, dono_whatsapp,
 *    dono_documento, plano_id, ciclo?, valor_centavos? (personalizado),
 *    desconto_centavos?, desconto_meses?, dia_vencimento, cortesia_ate?, observacao?
 */
create function public.admin_cadastrar_loja(p jsonb)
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

  v_loja := public._criar_loja(null, v_nome, v_seg, p ->> 'cnpj', p ->> 'telefone');
  insert into public.assinaturas (loja_id, plano_id, ciclo, valor_centavos, valor_personalizado, desconto_centavos, desconto_meses,
                                  dia_vencimento, dono_nome, dono_email, dono_whatsapp, dono_documento, cortesia_ate)
  values (v_loja, v_plano.id, v_ciclo, v_valor, v_pers, v_desc, case when v_desc > 0 then v_desc_m end,
          v_dia, v_dnome, v_demail, v_dzap, v_ddoc, v_cort);
  insert into public.assinatura_historico (loja_id, acao, detalhes, observacao, feito_por)
  values (v_loja, 'cadastro', jsonb_build_object('plano', v_plano.nome, 'ciclo', v_ciclo, 'valor', v_valor,
            'personalizado', v_pers, 'desconto', v_desc, 'desconto_meses', v_desc_m, 'dia_vencimento', v_dia,
            'cortesia_ate', v_cort), v_obs, v_admin);
  perform public._gerar_mensalidades(v_loja);
  v_link := public._convite_dono(v_loja, v_dnome, v_dzap);
  return jsonb_build_object('loja_id', v_loja) || v_link;
end;
$$;

/** Novo link de acesso do dono (o anterior deixa de valer). */
create function public.admin_link_dono(p_loja uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public._exigir_saas_admin();
  a public.assinaturas;
begin
  select * into a from public.assinaturas where loja_id = p_loja;
  if not found then
    raise exception 'Essa loja não tem assinatura.' using errcode = 'P0001';
  end if;
  insert into public.assinatura_historico (loja_id, acao, feito_por) values (p_loja, 'novo_link_dono', v_admin);
  return public._convite_dono(p_loja, a.dono_nome, a.dono_whatsapp);
end;
$$;

/**
 * Ações do administrador numa loja. Toda ação pede observação e vai para o
 * histórico. p_acao:
 *   liberar {ate?}            · tira o bloqueio; libera mesmo com atraso (até a data, ou sem prazo)
 *   regras_normais            · desfaz a liberação manual
 *   bloquear                  · bloqueia na hora
 *   cortesia {ate}            · sem cobrança até a data (mensalidades abertas nesse período são canceladas)
 *   encerrar_cortesia
 *   mudar_valor {valor}       · valor só desta loja, a partir da próxima mensalidade
 *   valor_do_plano            · volta ao valor do plano, a partir da próxima mensalidade
 *   desconto {valor, meses?}  · desconto por mensalidade (meses vazio = sempre; valor 0 tira)
 *   trocar_plano {plano_id, ciclo?, valor?} · vale a partir da próxima mensalidade
 *   vencimento {dia}          · próximo vencimento em diante
 *   dono {nome, email, whatsapp, documento}
 *   registrar_pagamento {mensalidade_id, forma}
 *   cancelar_mensalidade {mensalidade_id}
 */
create function public.admin_acao_loja(p_loja uuid, p_acao text, p jsonb, p_observacao text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public._exigir_saas_admin();
  v_hoje  date := public._hoje_sp();
  v_obs   text := public._observacao(p_observacao);
  a       public.assinaturas;
  l       public.lojas;
  v_plano public.planos;
  v_ciclo public.ciclo_cobranca;
  v_valor bigint;
  v_data  date;
  v_m     public.mensalidades;
  v_det   jsonb := coalesce(p, '{}');
  v_txt   text;
begin
  select * into l from public.lojas where id = p_loja;
  select * into a from public.assinaturas where loja_id = p_loja for update;
  if not found then
    raise exception 'Essa loja não tem assinatura.' using errcode = 'P0001';
  end if;

  case p_acao
  when 'liberar' then
    v_data := nullif(p ->> 'ate', '')::date;
    if v_data is not null and v_data < v_hoje then
      raise exception 'A liberação precisa ir até hoje ou depois.' using errcode = 'P0001';
    end if;
    update public.assinaturas set bloqueada = false, liberada = true, liberada_ate = v_data where loja_id = p_loja;
  when 'regras_normais' then
    update public.assinaturas set liberada = false, liberada_ate = null where loja_id = p_loja;
  when 'bloquear' then
    update public.assinaturas set bloqueada = true, liberada = false, liberada_ate = null where loja_id = p_loja;
  when 'cortesia' then
    v_data := nullif(p ->> 'ate', '')::date;
    if v_data is null or v_data <= v_hoje then
      raise exception 'Escolha até quando vai a cortesia (depois de hoje).' using errcode = 'P0001';
    end if;
    update public.assinaturas set cortesia_ate = v_data, bloqueada = false where loja_id = p_loja;
    with c as (
      update public.mensalidades set status = 'cancelada', observacao = 'Cortesia até ' || to_char(v_data, 'DD/MM/YYYY')
       where loja_id = p_loja and status = 'aberta' and vencimento <= v_data
      returning id
    )
    select v_det || jsonb_build_object('mensalidades_canceladas', count(*)) into v_det from c;
  when 'encerrar_cortesia' then
    update public.assinaturas set cortesia_ate = null where loja_id = p_loja and cortesia_ate is not null;
  when 'mudar_valor' then
    v_valor := (p ->> 'valor')::bigint;
    if v_valor is null or v_valor <= 0 then
      raise exception 'Informe o novo valor.' using errcode = 'P0001';
    end if;
    v_det := v_det || jsonb_build_object('antes', a.valor_centavos);
    update public.assinaturas set valor_centavos = v_valor, valor_personalizado = true where loja_id = p_loja;
  when 'valor_do_plano' then
    select * into v_plano from public.planos where id = a.plano_id;
    v_valor := public._valor_do_plano(v_plano, a.ciclo);
    v_det := v_det || jsonb_build_object('antes', a.valor_centavos, 'valor', v_valor);
    update public.assinaturas set valor_centavos = v_valor, valor_personalizado = false where loja_id = p_loja;
  when 'desconto' then
    v_valor := coalesce((p ->> 'valor')::bigint, 0);
    if v_valor < 0 or v_valor > a.valor_centavos then
      raise exception 'O desconto não pode passar do valor da mensalidade.' using errcode = 'P0001';
    end if;
    update public.assinaturas
       set desconto_centavos = v_valor,
           desconto_meses = case when v_valor > 0 then nullif((p ->> 'meses')::integer, 0) end
     where loja_id = p_loja;
  when 'trocar_plano' then
    v_ciclo := coalesce(nullif(p ->> 'ciclo', ''), a.ciclo::text)::public.ciclo_cobranca;
    v_plano := public._plano_para((p ->> 'plano_id')::uuid, l.segmento);
    v_valor := coalesce(nullif(p ->> 'valor', '')::bigint, public._valor_do_plano(v_plano, v_ciclo));
    v_det := v_det || jsonb_build_object('de', (select nome from public.planos where id = a.plano_id), 'para', v_plano.nome, 'valor', v_valor);
    update public.assinaturas
       set plano_proximo_id = v_plano.id, ciclo_proximo = v_ciclo, valor_proximo_centavos = v_valor,
           valor_proximo_personalizado = v_valor <> public._valor_do_plano(v_plano, v_ciclo)
     where loja_id = p_loja;
  when 'cancelar_troca_plano' then
    update public.assinaturas
       set plano_proximo_id = null, ciclo_proximo = null, valor_proximo_centavos = null, valor_proximo_personalizado = null
     where loja_id = p_loja;
  when 'vencimento' then
    if (p ->> 'dia')::integer is null or (p ->> 'dia')::integer not between 1 and 28 then
      raise exception 'Dia do vencimento: de 1 a 28.' using errcode = 'P0001';
    end if;
    v_det := v_det || jsonb_build_object('antes', a.dia_vencimento);
    update public.assinaturas set dia_vencimento = (p ->> 'dia')::integer where loja_id = p_loja;
  when 'dono' then
    v_txt := regexp_replace(coalesce(p ->> 'whatsapp', a.dono_whatsapp), '\D', '', 'g');
    if v_txt ~ '^55[0-9]{10,11}$' then
      v_txt := substr(v_txt, 3);
    end if;
    if not public._documento_valido(upper(regexp_replace(coalesce(p ->> 'documento', a.dono_documento), '[^0-9A-Za-z]', '', 'g'))) then
      raise exception 'CPF ou CNPJ do dono inválido.' using errcode = 'P0001';
    end if;
    begin
      update public.assinaturas
         set dono_nome = btrim(coalesce(p ->> 'nome', dono_nome)),
             dono_email = lower(btrim(coalesce(p ->> 'email', dono_email))),
             dono_whatsapp = v_txt,
             dono_documento = upper(regexp_replace(coalesce(p ->> 'documento', dono_documento), '[^0-9A-Za-z]', '', 'g'))
       where loja_id = p_loja;
    exception when check_violation then
      raise exception 'Confira os dados do dono (nome, e-mail e WhatsApp).' using errcode = 'P0001';
    end;
  when 'registrar_pagamento' then
    select * into v_m from public.mensalidades where id = (p ->> 'mensalidade_id')::uuid and loja_id = p_loja for update;
    if not found or v_m.status <> 'aberta' then
      raise exception 'Essa mensalidade não está em aberto.' using errcode = 'P0001';
    end if;
    v_txt := coalesce(nullif(btrim(p ->> 'forma'), ''), 'outro');
    update public.mensalidades
       set status = 'paga', paga_em = now(), forma_pagamento = v_txt, observacao = v_obs, registrada_por = v_admin
     where id = v_m.id;
    v_det := v_det || jsonb_build_object('vencimento', v_m.vencimento, 'valor', v_m.valor_centavos);
  when 'cancelar_mensalidade' then
    select * into v_m from public.mensalidades where id = (p ->> 'mensalidade_id')::uuid and loja_id = p_loja for update;
    if not found or v_m.status <> 'aberta' then
      raise exception 'Essa mensalidade não está em aberto.' using errcode = 'P0001';
    end if;
    update public.mensalidades set status = 'cancelada', observacao = v_obs, registrada_por = v_admin where id = v_m.id;
    v_det := v_det || jsonb_build_object('vencimento', v_m.vencimento, 'valor', v_m.valor_centavos);
  else
    raise exception 'Ação desconhecida.' using errcode = 'P0001';
  end case;

  insert into public.assinatura_historico (loja_id, acao, detalhes, observacao, feito_por)
  values (p_loja, p_acao, v_det, v_obs, v_admin);
  perform public._gerar_mensalidades(p_loja);
  return public._situacao_loja(p_loja);
end;
$$;

/** Valor equivalente por mês de uma assinatura (anual ÷ 12), já com desconto. */
create function public._mensal_equivalente(a public.assinaturas)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select case when a.ciclo = 'anual' then round((a.valor_centavos - a.desconto_centavos)::numeric / 12)::bigint
              else a.valor_centavos - a.desconto_centavos end
$$;

/**
 * Painel: todas as lojas com situação, próxima cobrança e recebido no mês;
 * totais por situação e por plano; recebido nos últimos 6 meses.
 * Gera as mensalidades que estiverem na hora.
 */
create function public.admin_painel()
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
             where m.loja_id = l.id and m.status = 'paga' and m.paga_em >= v_ini) as recebido_mes,
           (select max(m.vencimento) from public.mensalidades m where m.loja_id = l.id) as ultima
      from public.lojas l
      left join public.assinaturas a on a.loja_id = l.id
      left join public.planos p on p.id = a.plano_id
  ),
  -- próxima cobrança: a aberta mais antiga; sem nenhuma aberta, a data prevista
  lojas as (
    select b.*, coalesce(b.proxima, case when b.tem_assinatura and not b.demo then
             jsonb_build_object('vencimento', null, 'valor', b.valor_centavos - b.desconto_centavos, 'prevista', true) end) as prox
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
                 'antecedencia_dias', antecedencia_dias, 'whatsapp_comercial', whatsapp_comercial) from public.saas_config)
  ) into v_res;
  return v_res;
end;
$$;

/** Uma loja no painel: dados, assinatura, situação, mensalidades e histórico. */
create function public.admin_loja(p_loja uuid)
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
        'forma', m.forma_pagamento, 'observacao', m.observacao) order by m.vencimento desc)
        from public.mensalidades m where m.loja_id = l.id), '[]'::jsonb),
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

/** Planos com quantas lojas usam cada um, e o histórico dos planos. */
create function public.admin_planos()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public._exigir_saas_admin();
  return jsonb_build_object(
    'planos', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nome', p.nome, 'descricao', p.descricao, 'valor_mensal', p.valor_mensal_centavos,
        'valor_anual', p.valor_anual_centavos, 'segmentos', to_jsonb(p.segmentos), 'max_caixas', p.max_caixas,
        'max_usuarios', p.max_usuarios, 'ativo', p.ativo, 'ordem', p.ordem,
        'lojas', (select count(*) from public.assinaturas a join public.lojas l on l.id = a.loja_id where a.plano_id = p.id and not l.demo))
        order by p.ativo desc, p.ordem, p.nome) from public.planos p), '[]'::jsonb),
    'historico', coalesce((select jsonb_agg(x order by (x ->> 'em') desc) from (
        select jsonb_build_object('acao', h.acao, 'plano', p.nome, 'detalhes', h.detalhes, 'observacao', h.observacao,
                                  'em', h.created_at, 'por', coalesce(nullif(pf.nome, ''), '—')) as x
          from public.assinatura_historico h
          join public.planos p on p.id = h.plano_id
          left join public.perfis pf on pf.id = h.feito_por
         order by h.created_at desc limit 50) t), '[]'::jsonb)
  );
end;
$$;

/**
 * Cria ou edita um plano. Mudar o preço NÃO mexe nas lojas, a não ser com
 * aplicar_lojas = true: aí as lojas do plano (sem valor personalizado) passam
 * a pagar o novo valor a partir da próxima mensalidade.
 * p: id?, nome, descricao?, valor_mensal, valor_anual?, segmentos[], max_caixas?,
 *    max_usuarios?, ativo, ordem?, aplicar_lojas?, observacao
 */
create function public.admin_salvar_plano(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin  uuid := public._exigir_saas_admin();
  v_id     uuid := nullif(p ->> 'id', '')::uuid;
  v_antes  public.planos;
  v_novo   public.planos;
  v_obs    text := nullif(btrim(coalesce(p ->> 'observacao', '')), '');
  v_segs   public.segmento[];
  v_aplic  boolean := coalesce((p ->> 'aplicar_lojas')::boolean, false);
  v_n      integer := 0;
begin
  select coalesce(array_agg(x::public.segmento), '{}') into v_segs from jsonb_array_elements_text(coalesce(p -> 'segmentos', '[]')) x;
  if v_id is not null then
    select * into v_antes from public.planos where id = v_id for update;
    if not found then
      raise exception 'Plano não encontrado.' using errcode = 'P0001';
    end if;
    v_obs := public._observacao(v_obs);
  end if;

  begin
    if v_id is null then
      insert into public.planos (nome, descricao, valor_mensal_centavos, valor_anual_centavos, segmentos, max_caixas, max_usuarios, ativo, ordem)
      values (btrim(p ->> 'nome'), nullif(btrim(coalesce(p ->> 'descricao', '')), ''), (p ->> 'valor_mensal')::bigint,
              nullif(p ->> 'valor_anual', '')::bigint, v_segs, nullif(p ->> 'max_caixas', '')::integer,
              nullif(p ->> 'max_usuarios', '')::integer, coalesce((p ->> 'ativo')::boolean, true),
              coalesce(nullif(p ->> 'ordem', '')::integer, (select coalesce(max(ordem), 0) + 1 from public.planos)))
      returning * into v_novo;
    else
      update public.planos
         set nome = btrim(p ->> 'nome'), descricao = nullif(btrim(coalesce(p ->> 'descricao', '')), ''),
             valor_mensal_centavos = (p ->> 'valor_mensal')::bigint, valor_anual_centavos = nullif(p ->> 'valor_anual', '')::bigint,
             segmentos = v_segs, max_caixas = nullif(p ->> 'max_caixas', '')::integer,
             max_usuarios = nullif(p ->> 'max_usuarios', '')::integer, ativo = coalesce((p ->> 'ativo')::boolean, ativo)
       where id = v_id
      returning * into v_novo;
    end if;
  exception
    when unique_violation then
      raise exception 'Já existe um plano com esse nome.' using errcode = 'P0001';
    when check_violation or not_null_violation then
      raise exception 'Confira o plano: nome (2 a 40 letras), valor mensal maior que zero, limites maiores que zero.' using errcode = 'P0001';
  end;

  if v_aplic and v_antes.id is not null then
    with r as (
      update public.assinaturas a
         set valor_centavos = case when a.ciclo = 'anual' then coalesce(v_novo.valor_anual_centavos, a.valor_centavos)
                                   else v_novo.valor_mensal_centavos end
       where a.plano_id = v_novo.id and not a.valor_personalizado
         and a.valor_centavos <> case when a.ciclo = 'anual' then coalesce(v_novo.valor_anual_centavos, a.valor_centavos)
                                      else v_novo.valor_mensal_centavos end
      returning a.loja_id, a.valor_centavos
    ), h as (
      insert into public.assinatura_historico (loja_id, acao, detalhes, observacao, feito_por)
      select r.loja_id, 'reajuste_do_plano', jsonb_build_object('plano', v_novo.nome, 'valor', r.valor_centavos), v_obs, v_admin from r
      returning 1
    )
    select count(*) into v_n from h;
  end if;

  insert into public.assinatura_historico (plano_id, acao, detalhes, observacao, feito_por)
  values (v_novo.id, case when v_antes.id is null then 'plano_criado' else 'plano_editado' end,
          jsonb_build_object('antes', case when v_antes.id is null then null else to_jsonb(v_antes) - 'created_at' - 'updated_at' end,
                             'depois', to_jsonb(v_novo) - 'created_at' - 'updated_at',
                             'aplicado_as_lojas', v_aplic, 'lojas_reajustadas', v_n),
          v_obs, v_admin);
  return v_novo.id;
end;
$$;

/** Regras da cobrança e WhatsApp comercial. */
create function public.admin_salvar_config(p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid := public._exigir_saas_admin();
  v_zap   text := nullif(regexp_replace(coalesce(p ->> 'whatsapp_comercial', ''), '\D', '', 'g'), '');
begin
  if v_zap is not null and v_zap ~ '^[0-9]{10,11}$' then
    v_zap := '55' || v_zap;
  end if;
  begin
    update public.saas_config
       set carencia_dias = coalesce((p ->> 'carencia_dias')::integer, carencia_dias),
           aviso_dias = coalesce((p ->> 'aviso_dias')::integer, aviso_dias),
           antecedencia_dias = coalesce((p ->> 'antecedencia_dias')::integer, antecedencia_dias),
           whatsapp_comercial = v_zap, updated_at = now(), updated_by = v_admin;
  exception when check_violation then
    raise exception 'Confira: carência de 1 a 60 dias, aviso de 0 a 15, cobrança gerada de 1 a 30 dias antes e WhatsApp com DDD.' using errcode = 'P0001';
  end;
end;
$$;

-- ── 12. Minha assinatura (dono e gerente) ───────────────────────────────────
create function public.minha_assinatura(p_loja uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_papel public.papel := public.meu_papel(p_loja);
begin
  if v_papel is null or v_papel < 'gerente' then
    raise exception 'Só o dono ou o gerente vê a assinatura.' using errcode = '42501';
  end if;
  perform public._gerar_mensalidades(p_loja);
  return (
    select jsonb_build_object(
      'situacao', public._situacao_loja(p_loja),
      'whatsapp', (select whatsapp_comercial from public.saas_config),
      'assinatura', case when a.loja_id is null then null else jsonb_build_object(
          'plano', p.nome, 'descricao', p.descricao, 'ciclo', a.ciclo, 'valor', a.valor_centavos,
          'desconto', a.desconto_centavos, 'desconto_meses', a.desconto_meses, 'dia_vencimento', a.dia_vencimento,
          'max_caixas', p.max_caixas, 'max_usuarios', p.max_usuarios,
          'plano_proximo', (select jsonb_build_object('nome', pp.nome, 'valor', a.valor_proximo_centavos, 'ciclo', a.ciclo_proximo)
                              from public.planos pp where pp.id = a.plano_proximo_id)) end,
      'mensalidades', coalesce((select jsonb_agg(jsonb_build_object(
          'id', m.id, 'vencimento', m.vencimento, 'ciclo', m.ciclo, 'plano', m.plano_nome, 'valor_bruto', m.valor_bruto_centavos,
          'desconto', m.desconto_centavos, 'valor', m.valor_centavos, 'status', m.status, 'paga_em', m.paga_em,
          'forma', m.forma_pagamento, 'link_pagamento', m.link_pagamento, 'comprovante_url', m.comprovante_url)
          order by m.vencimento desc) from public.mensalidades m where m.loja_id = p_loja and m.status <> 'cancelada'), '[]'::jsonb)
    )
    from public.lojas l
    left join public.assinaturas a on a.loja_id = l.id
    left join public.planos p on p.id = a.plano_id
    where l.id = p_loja
  );
end;
$$;

-- ── 13. Cobrança gerada todo dia (pg_cron, quando existir) ──────────────────
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('gerar-mensalidades', '0 9 * * *', 'select public._gerar_mensalidades()');
  end if;
end;
$$;

-- ── 14. Permissões ───────────────────────────────────────────────────────────
revoke execute on function public._hoje_sp() from public, anon;
revoke execute on function public._dia_do_mes(date, integer) from public, anon, authenticated;
revoke execute on function public._exigir_saas_admin() from public, anon, authenticated;
revoke execute on function public._observacao(text) from public, anon, authenticated;
revoke execute on function public._criar_loja(uuid, text, public.segmento, text, text) from public, anon, authenticated;
grant execute on function public._criar_loja(uuid, text, public.segmento, text, text) to service_role;
revoke execute on function public._gerar_mensalidades(uuid) from public, anon, authenticated;
grant execute on function public._gerar_mensalidades(uuid) to service_role;
revoke execute on function public._situacao_loja(uuid) from public, anon, authenticated;
revoke execute on function public._plano_da_loja(uuid) from public, anon, authenticated;
revoke execute on function public._msg_limite(integer, text, text) from public, anon, authenticated;
revoke execute on function public.tg_limite_caixas() from public, anon, authenticated;
revoke execute on function public.tg_limite_usuarios() from public, anon, authenticated;
revoke execute on function public.tg_limite_convites() from public, anon, authenticated;
revoke execute on function public._convite_dono(uuid, text, text) from public, anon, authenticated;
revoke execute on function public._valor_do_plano(public.planos, public.ciclo_cobranca) from public, anon, authenticated;
revoke execute on function public._plano_para(uuid, public.segmento) from public, anon, authenticated;
revoke execute on function public._mensal_equivalente(public.assinaturas) from public, anon, authenticated;

revoke execute on function public.situacao_loja(uuid) from public, anon;
grant execute on function public.situacao_loja(uuid) to authenticated;
revoke execute on function public.contato_comercial() from public;
grant execute on function public.contato_comercial() to anon, authenticated;
revoke execute on function public.minha_assinatura(uuid) from public, anon;
grant execute on function public.minha_assinatura(uuid) to authenticated;
revoke execute on function public.eh_saas_admin() from public, anon;
grant execute on function public.eh_saas_admin() to authenticated;

revoke execute on function public.admin_cadastrar_loja(jsonb) from public, anon;
revoke execute on function public.admin_link_dono(uuid) from public, anon;
revoke execute on function public.admin_acao_loja(uuid, text, jsonb, text) from public, anon;
revoke execute on function public.admin_painel() from public, anon;
revoke execute on function public.admin_loja(uuid) from public, anon;
revoke execute on function public.admin_planos() from public, anon;
revoke execute on function public.admin_salvar_plano(jsonb) from public, anon;
revoke execute on function public.admin_salvar_config(jsonb) from public, anon;
grant execute on function public.admin_cadastrar_loja(jsonb) to authenticated;
grant execute on function public.admin_link_dono(uuid) to authenticated;
grant execute on function public.admin_acao_loja(uuid, text, jsonb, text) to authenticated;
grant execute on function public.admin_painel() to authenticated;
grant execute on function public.admin_loja(uuid) to authenticated;
grant execute on function public.admin_planos() to authenticated;
grant execute on function public.admin_salvar_plano(jsonb) to authenticated;
grant execute on function public.admin_salvar_config(jsonb) to authenticated;
