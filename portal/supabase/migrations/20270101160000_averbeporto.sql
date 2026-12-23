-- =============================================================================
-- Averbação do seguro da carga na Porto Seguro (AverbePorto)
--
-- O portal envia o XML do CT-e autorizado à API do AverbePorto e guarda o
-- "Número de Averbação ANTT" que ela devolve, para entrar sozinho no MDF-e.
-- Fica desligado até o escritório cadastrar a credencial de API da
-- transportadora (gerada por ela no site do AverbePorto) e ligar. A senha fica
-- cifrada, em tabela que o navegador não lê.
-- =============================================================================

create table public.averbacao_config (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  ativa boolean not null default false,
  usuario_final text check (usuario_final is null or length(usuario_final) <= 8),
  testada_em timestamptz,
  teste_ok boolean,
  teste_erro text check (teste_erro is null or length(teste_erro) <= 500),
  atualizado_por uuid references public.perfis(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint averbacao_config_ativa check (not ativa or (usuario_final is not null and teste_ok is true))
);
alter table public.averbacao_config enable row level security;
create policy averbacao_config_leitura on public.averbacao_config for select to authenticated
  using (empresa_id = any ((select app.empresas_com('cte.emitir'))::uuid[]));
grant select on public.averbacao_config to authenticated;
grant select, insert, update, delete on public.averbacao_config to service_role;

-- Credencial de API (usuário e senha), cifrada no servidor; o navegador nunca recebe
create table public.averbacao_segredo (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  credencial_cifrada text not null check (credencial_cifrada ~ '^v[0-9]+:[A-Za-z0-9+/=]+$' and length(credencial_cifrada) <= 4000),
  updated_at timestamptz not null default now()
);
alter table public.averbacao_segredo enable row level security;
grant select, insert, update, delete on public.averbacao_segredo to service_role;

alter table public.cte_emissoes
  add column averbacao_numero text check (averbacao_numero is null or averbacao_numero ~ '^[0-9A-Za-z]{1,40}$'),
  add column averbacao_em timestamptz,
  add column averbacao_erro text check (averbacao_erro is null or length(averbacao_erro) <= 500);
