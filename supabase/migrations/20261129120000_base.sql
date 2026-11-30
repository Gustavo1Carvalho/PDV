-- =============================================================================
-- Balcão PDV · 0001 · Esquema base multi-loja com RLS
--
-- Princípios:
--  * Toda tabela de dados tem loja_id e RLS ligado. Isolamento total entre lojas.
--  * Dinheiro em centavos (bigint). Quantidades em numeric(14,3).
--  * Referências entre tabelas da mesma loja usam FK composta (loja_id, id),
--    impossibilitando apontar para um registro de outra loja.
--  * Papéis: operador < gerente < dono (a ordem do enum permite comparar com >=).
--  * Custo do produto fica em tabela separada: o RLS do Postgres filtra linhas,
--    não colunas, então é assim que o operador fica sem ver custo.
-- =============================================================================

-- ── Tipos ────────────────────────────────────────────────────────────────────
create type public.segmento as enum ('comercio', 'posto', 'distribuidora');
create type public.papel as enum ('operador', 'gerente', 'dono');
create type public.status_assinatura as enum ('teste', 'ativa', 'atrasada', 'bloqueada', 'cancelada');
create type public.unidade as enum ('UN', 'KG', 'L');
create type public.funcao_funcionario as enum ('operador', 'frentista', 'vendedor', 'entregador');
-- Venda de item sem estoque: 'avisar' (padrão, estoque pode ficar negativo) ou 'bloquear'.
create type public.politica_estoque as enum ('avisar', 'bloquear');

-- ── Utilitário: updated_at ───────────────────────────────────────────────────
create function public.tg_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ── Lojas ────────────────────────────────────────────────────────────────────
create table public.lojas (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null check (char_length(btrim(nome)) between 2 and 80),
  segmento    public.segmento not null,
  -- CNPJ numérico ou alfanumérico (Receita, a partir de jul/2026): 12 [0-9A-Z] + 2 dígitos
  cnpj        text check (cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
  telefone    text check (telefone ~ '^\d{10,11}$'),
  venda_sem_estoque public.politica_estoque not null default 'avisar',
  status      public.status_assinatura not null default 'teste',
  teste_ate   timestamptz not null default (now() + interval '14 days'),
  criada_por  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.lojas is 'Cada loja (tenant) do SaaS. status/teste_ate só mudam pelo servidor (webhook Asaas, admin).';

create trigger lojas_updated_at before update on public.lojas
  for each row execute function public.tg_set_updated_at();

-- ── Perfis (nome do usuário) ─────────────────────────────────────────────────
create table public.perfis (
  id          uuid primary key references auth.users (id) on delete cascade,
  nome        text not null default '' check (char_length(nome) <= 80),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger perfis_updated_at before update on public.perfis
  for each row execute function public.tg_set_updated_at();

-- Cria o perfil automaticamente quando alguém se cadastra.
create function public.tg_novo_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfis (id, nome)
  values (new.id, coalesce(left(btrim(new.raw_user_meta_data ->> 'nome'), 80), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.tg_novo_usuario();

-- ── Membros (usuário × loja × papel) ─────────────────────────────────────────
create table public.membros (
  loja_id     uuid not null references public.lojas (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  papel       public.papel not null default 'operador',
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  primary key (loja_id, user_id)
);
create index membros_user_idx on public.membros (user_id) where ativo;

-- ── Funções de permissão (usadas pelo RLS) ───────────────────────────────────
-- SECURITY DEFINER para ler membros sem recursão de RLS. search_path vazio.

/** Lojas em que o usuário atual é membro ativo com papel >= p_minimo. */
create function public.minhas_lojas(p_minimo public.papel default 'operador')
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.loja_id
  from public.membros m
  where m.user_id = (select auth.uid())
    and m.ativo
    and m.papel >= p_minimo
$$;

/** Papel do usuário atual numa loja (null se não for membro ativo). */
create function public.meu_papel(p_loja uuid)
returns public.papel
language sql
stable
security definer
set search_path = ''
as $$
  select m.papel
  from public.membros m
  where m.loja_id = p_loja
    and m.user_id = (select auth.uid())
    and m.ativo
$$;

-- ── Administradores do SaaS ──────────────────────────────────────────────────
create table public.saas_admins (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);

create function public.eh_saas_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.saas_admins a where a.user_id = (select auth.uid()))
$$;

-- ── Categorias ───────────────────────────────────────────────────────────────
create table public.categorias (
  id          uuid primary key default gen_random_uuid(),
  loja_id     uuid not null references public.lojas (id) on delete cascade,
  nome        text not null check (char_length(btrim(nome)) between 1 and 60),
  ordem       integer not null default 0,
  created_at  timestamptz not null default now(),
  unique (loja_id, id)
);
create unique index categorias_nome_uniq on public.categorias (loja_id, lower(nome));

-- ── Produtos ─────────────────────────────────────────────────────────────────
create table public.produtos (
  id                    uuid primary key default gen_random_uuid(),
  loja_id               uuid not null references public.lojas (id) on delete cascade,
  categoria_id          uuid,
  nome                  text not null check (char_length(btrim(nome)) between 1 and 120),
  codigo_barras         text check (codigo_barras ~ '^[0-9A-Za-z.-]{1,40}$'),
  unidade               public.unidade not null default 'UN',
  preco_centavos        bigint not null check (preco_centavos >= 0),
  estoque               numeric(14, 3) not null default 0,
  estoque_minimo        numeric(14, 3) not null default 0 check (estoque_minimo >= 0),
  controla_estoque      boolean not null default true,
  combustivel           boolean not null default false,
  unidades_caixa        integer check (unidades_caixa > 1),
  preco_caixa_centavos  bigint check (preco_caixa_centavos >= 0),
  ativo                 boolean not null default true,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (loja_id, id),
  foreign key (loja_id, categoria_id) references public.categorias (loja_id, id) on delete set null (categoria_id),
  -- caixa: os dois campos juntos ou nenhum
  check ((unidades_caixa is null) = (preco_caixa_centavos is null)),
  -- combustível é sempre vendido em litros e não tem caixa
  check (not combustivel or (unidade = 'L' and unidades_caixa is null)),
  -- venda por caixa só para itens unitários
  check (unidades_caixa is null or unidade = 'UN')
);
comment on column public.produtos.estoque is 'Para combustíveis, o estoque real fica em tanques.estoque_litros.';

create unique index produtos_codigo_uniq on public.produtos (loja_id, codigo_barras) where codigo_barras is not null;
create index produtos_loja_categoria_idx on public.produtos (loja_id, categoria_id);
create index produtos_loja_nome_idx on public.produtos (loja_id, lower(nome));

create trigger produtos_updated_at before update on public.produtos
  for each row execute function public.tg_set_updated_at();

-- Custo: só dono e gerente leem e alteram.
create table public.produto_custos (
  produto_id      uuid primary key,
  loja_id         uuid not null,
  custo_centavos  bigint not null default 0 check (custo_centavos >= 0),
  updated_at      timestamptz not null default now(),
  foreign key (loja_id, produto_id) references public.produtos (loja_id, id) on delete cascade
);
create index produto_custos_loja_idx on public.produto_custos (loja_id);

create trigger produto_custos_updated_at before update on public.produto_custos
  for each row execute function public.tg_set_updated_at();

-- ── Posto: tanques e bicos ───────────────────────────────────────────────────
create table public.tanques (
  id                  uuid primary key default gen_random_uuid(),
  loja_id             uuid not null references public.lojas (id) on delete cascade,
  produto_id          uuid not null,
  nome                text not null check (char_length(btrim(nome)) between 1 and 40),
  capacidade_litros   numeric(14, 3) not null check (capacidade_litros > 0),
  estoque_litros      numeric(14, 3) not null default 0,
  created_at          timestamptz not null default now(),
  unique (loja_id, id),
  foreign key (loja_id, produto_id) references public.produtos (loja_id, id) on delete cascade
);

create table public.bicos (
  id          uuid primary key default gen_random_uuid(),
  loja_id     uuid not null references public.lojas (id) on delete cascade,
  tanque_id   uuid not null,
  numero      smallint not null check (numero between 1 and 99),
  ativo       boolean not null default true,
  unique (loja_id, numero),
  foreign key (loja_id, tanque_id) references public.tanques (loja_id, id) on delete cascade
);

-- ── Funcionários (frentistas/vendedores, com ou sem login) ───────────────────
create table public.funcionarios (
  id          uuid primary key default gen_random_uuid(),
  loja_id     uuid not null references public.lojas (id) on delete cascade,
  nome        text not null check (char_length(btrim(nome)) between 1 and 60),
  funcao      public.funcao_funcionario not null default 'operador',
  user_id     uuid references auth.users (id) on delete set null,
  ativo       boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (loja_id, id)
);

-- ── Clientes ─────────────────────────────────────────────────────────────────
create table public.clientes (
  id                      uuid primary key default gen_random_uuid(),
  loja_id                 uuid not null references public.lojas (id) on delete cascade,
  nome                    text not null check (char_length(btrim(nome)) between 1 and 120),
  -- CPF (11 dígitos) ou CNPJ (numérico ou alfanumérico)
  documento               text check (documento ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$'),
  telefone                text check (telefone ~ '^\d{10,11}$'),
  endereco                text check (char_length(endereco) <= 300),
  observacoes             text check (char_length(observacoes) <= 500),
  limite_credito_centavos bigint check (limite_credito_centavos >= 0),
  ativo                   boolean not null default true,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (loja_id, id)
);
create index clientes_loja_nome_idx on public.clientes (loja_id, lower(nome));
create unique index clientes_documento_uniq on public.clientes (loja_id, documento) where documento is not null;

create trigger clientes_updated_at before update on public.clientes
  for each row execute function public.tg_set_updated_at();

-- ── Convites (funcionário por e-mail) ────────────────────────────────────────
create table public.convites (
  id          uuid primary key default gen_random_uuid(),
  loja_id     uuid not null references public.lojas (id) on delete cascade,
  email       text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  papel       public.papel not null default 'operador' check (papel <> 'dono'),
  criado_por  uuid references auth.users (id) on delete set null,
  expira_em   timestamptz not null default (now() + interval '7 days'),
  aceito_em   timestamptz,
  created_at  timestamptz not null default now()
);
create unique index convites_pendente_uniq on public.convites (loja_id, lower(email)) where aceito_em is null;

-- =============================================================================
-- RLS
-- =============================================================================
alter table public.lojas          enable row level security;
alter table public.perfis         enable row level security;
alter table public.membros        enable row level security;
alter table public.saas_admins    enable row level security;
alter table public.categorias     enable row level security;
alter table public.produtos       enable row level security;
alter table public.produto_custos enable row level security;
alter table public.tanques        enable row level security;
alter table public.bicos          enable row level security;
alter table public.funcionarios   enable row level security;
alter table public.clientes       enable row level security;
alter table public.convites       enable row level security;

-- Lojas: membros leem; dono edita só dados cadastrais (ver GRANT abaixo).
-- Criação só pela função criar_loja(); exclusão só pelo servidor.
create policy lojas_select on public.lojas for select to authenticated
  using (id in (select public.minhas_lojas()));
create policy lojas_update on public.lojas for update to authenticated
  using (id in (select public.minhas_lojas('dono')))
  with check (id in (select public.minhas_lojas('dono')));

-- Status da assinatura e fim do teste NUNCA são alterados pelo cliente.
revoke update on public.lojas from authenticated, anon;
grant update (nome, cnpj, telefone, venda_sem_estoque) on public.lojas to authenticated;

-- Perfis: cada um edita o seu; colegas de loja veem o nome.
create policy perfis_select on public.perfis for select to authenticated
  using (
    id = (select auth.uid())
    or id in (
      select m.user_id from public.membros m
      where m.loja_id in (select public.minhas_lojas())
    )
  );
create policy perfis_update on public.perfis for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Membros: equipe visível para membros; só o dono gerencia.
create policy membros_select on public.membros for select to authenticated
  using (loja_id in (select public.minhas_lojas()));
create policy membros_insert on public.membros for insert to authenticated
  with check (loja_id in (select public.minhas_lojas('dono')) and papel <> 'dono');
create policy membros_update on public.membros for update to authenticated
  using (loja_id in (select public.minhas_lojas('dono')) and user_id <> (select auth.uid()))
  with check (loja_id in (select public.minhas_lojas('dono')) and papel <> 'dono');
create policy membros_delete on public.membros for delete to authenticated
  using (loja_id in (select public.minhas_lojas('dono')) and user_id <> (select auth.uid()));

-- saas_admins: sem políticas (somente service role e funções definer).

-- Catálogo: todos os membros leem; gerente+ altera (operador não muda preço).
create policy categorias_select on public.categorias for select to authenticated
  using (loja_id in (select public.minhas_lojas()));
create policy categorias_write on public.categorias for all to authenticated
  using (loja_id in (select public.minhas_lojas('gerente')))
  with check (loja_id in (select public.minhas_lojas('gerente')));

create policy produtos_select on public.produtos for select to authenticated
  using (loja_id in (select public.minhas_lojas()));
create policy produtos_insert on public.produtos for insert to authenticated
  with check (loja_id in (select public.minhas_lojas('gerente')));
create policy produtos_update on public.produtos for update to authenticated
  using (loja_id in (select public.minhas_lojas('gerente')))
  with check (loja_id in (select public.minhas_lojas('gerente')));
create policy produtos_delete on public.produtos for delete to authenticated
  using (loja_id in (select public.minhas_lojas('gerente')));

create policy produto_custos_all on public.produto_custos for all to authenticated
  using (loja_id in (select public.minhas_lojas('gerente')))
  with check (loja_id in (select public.minhas_lojas('gerente')));

create policy tanques_select on public.tanques for select to authenticated
  using (loja_id in (select public.minhas_lojas()));
create policy tanques_write on public.tanques for all to authenticated
  using (loja_id in (select public.minhas_lojas('gerente')))
  with check (loja_id in (select public.minhas_lojas('gerente')));

create policy bicos_select on public.bicos for select to authenticated
  using (loja_id in (select public.minhas_lojas()));
create policy bicos_write on public.bicos for all to authenticated
  using (loja_id in (select public.minhas_lojas('gerente')))
  with check (loja_id in (select public.minhas_lojas('gerente')));

create policy funcionarios_select on public.funcionarios for select to authenticated
  using (loja_id in (select public.minhas_lojas()));
create policy funcionarios_write on public.funcionarios for all to authenticated
  using (loja_id in (select public.minhas_lojas('gerente')))
  with check (loja_id in (select public.minhas_lojas('gerente')));

-- Clientes: operador cadastra e edita no balcão; exclusão só gerente+.
create policy clientes_select on public.clientes for select to authenticated
  using (loja_id in (select public.minhas_lojas()));
create policy clientes_insert on public.clientes for insert to authenticated
  with check (loja_id in (select public.minhas_lojas()));
create policy clientes_update on public.clientes for update to authenticated
  using (loja_id in (select public.minhas_lojas()))
  with check (loja_id in (select public.minhas_lojas()));
create policy clientes_delete on public.clientes for delete to authenticated
  using (loja_id in (select public.minhas_lojas('gerente')));

-- Convites: dono gerencia.
create policy convites_all on public.convites for all to authenticated
  using (loja_id in (select public.minhas_lojas('dono')))
  with check (loja_id in (select public.minhas_lojas('dono')));

-- Funções auxiliares: só usuários autenticados executam.
revoke execute on function public.minhas_lojas(public.papel) from public, anon;
revoke execute on function public.meu_papel(uuid) from public, anon;
revoke execute on function public.eh_saas_admin() from public, anon;
grant execute on function public.minhas_lojas(public.papel) to authenticated;
grant execute on function public.meu_papel(uuid) to authenticated;
grant execute on function public.eh_saas_admin() to authenticated;
revoke execute on function public.tg_novo_usuario() from public, anon, authenticated;
