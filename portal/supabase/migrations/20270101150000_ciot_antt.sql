-- =============================================================================
-- CIOT gerado direto na ANTT (web service PEF) para a frota própria
--
-- A transportadora (ETC com mais de 3 veículos) pode gerar o CIOT direto na
-- ANTT, com o certificado digital dela, quando ela mesma faz o transporte.
-- Fica desligado até o escritório ligar (primeiro no ambiente de teste da
-- ANTT). Cada operação declarada fica registrada, com o que foi enviado e o
-- que a ANTT respondeu; só o servidor grava.
-- =============================================================================

alter table public.mdfe_config
  add column ciot_antt_ativo boolean not null default false,
  add column ciot_antt_ambiente text not null default 'homologacao' check (ciot_antt_ambiente in ('homologacao', 'producao'));

create table public.ciot_operacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  ambiente text not null check (ambiente in ('homologacao', 'producao')),
  id_operacao text not null check (id_operacao ~ '^[0-9]{12}$'),
  ciot text check (ciot is null or ciot ~ '^[0-9]{12}$'),
  verificador text,
  protocolo text,
  situacao text not null default 'rejeitado' check (situacao in ('gerado', 'rejeitado', 'encerrado', 'cancelado')),
  placa text,
  valor_frete numeric(12, 2),
  inicio_viagem date,
  fim_viagem date,
  enviado jsonb not null,
  resposta jsonb,
  mensagem text,
  criado_por uuid references public.perfis(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  encerrado_em timestamptz,
  cancelado_em timestamptz
);
create index ciot_operacoes_empresa_idx on public.ciot_operacoes (empresa_id, created_at desc);
create unique index ciot_operacoes_ciot_uk on public.ciot_operacoes (empresa_id, ambiente, ciot) where ciot is not null;

alter table public.ciot_operacoes enable row level security;
create policy ciot_operacoes_leitura on public.ciot_operacoes for select to authenticated
  using (empresa_id = any ((select app.empresas_com('cte.emitir'))::uuid[]));
grant select on public.ciot_operacoes to authenticated;
grant select, insert, update, delete on public.ciot_operacoes to service_role;
