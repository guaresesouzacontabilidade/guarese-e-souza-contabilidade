-- =============================================================================
-- Gestão: modalidade "Escritório de advocacia"
--
-- O escritório de contabilidade liga a gestão na modalidade "advocacia" para
-- clientes que são escritórios de advocacia. O escritório de advocacia passa a
-- organizar pelo portal:
--  * Advogados, estagiários e colaboradores (com a inscrição na OAB), ligados
--    ao próprio usuário do portal.
--  * Clientes com a qualificação completa usada nas peças (nacionalidade,
--    estado civil, profissão, RG, CPF/CNPJ, endereço, representante da empresa).
--  * Processos (judiciais, extrajudiciais e administrativos) com o número
--    único do CNJ conferido (dígito verificador), área, juízo, comarca, polo,
--    valor da causa, fase, partes contrárias, equipe e andamentos.
--  * Documentos feitos a partir de modelos (procuração, contrato de honorários,
--    petições, notificações...), preenchidos com os dados do cliente e do
--    processo, com histórico de versões. Modelos próprios do escritório.
-- Sigilo profissional (Lei nº 8.906/1994, art. 7º, II; Código de Ética e
-- Disciplina da OAB, arts. 35 a 38): processos, partes, andamentos, clientes e
-- documentos só são lidos pelos advogados do escritório ligados ao próprio
-- usuário — o sócio (ou quem "vê todos os processos") vê todos; os demais, os
-- processos em que atuam. O escritório de contabilidade (equipe) não lê esses
-- dados nem pode se cadastrar como advogado, e eles não vão para a trilha de
-- auditoria (que o administrador do escritório de contabilidade lê).
-- Tudo é gravado pelas funções abaixo; as tabelas são só lidas diretamente.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Modalidade
-- -----------------------------------------------------------------------------
alter table public.gestao_config drop constraint gestao_config_modalidade_check;
alter table public.gestao_config add constraint gestao_config_modalidade_check
  check (modalidade in ('loja', 'notas', 'hotel', 'veterinaria', 'fisioterapia', 'advocacia'));

-- -----------------------------------------------------------------------------
-- Tabelas
-- -----------------------------------------------------------------------------
create table public.adv_config (
  empresa_id uuid primary key references public.empresas (id) on delete cascade,
  nome_escritorio text check (char_length(nome_escritorio) <= 200),
  -- Registro da sociedade de advogados na OAB (opcional)
  registro_oab text check (char_length(registro_oab) <= 60),
  -- Endereço e cidade que saem nos documentos (vazio: os da empresa)
  endereco text check (char_length(endereco) <= 300),
  cidade_documentos text check (char_length(cidade_documentos) <= 100),
  telefone text check (char_length(telefone) <= 20),
  email text check (char_length(email) <= 200),
  atualizado_por uuid references public.perfis (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger adv_config_updated_at before update on public.adv_config for each row execute function app.tg_updated_at();
create trigger auditoria_adv_config after insert or update or delete on public.adv_config for each row execute function app.tg_auditoria();

create table public.adv_advogados (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  -- Usuário do portal (cliente do escritório de contabilidade) ligado a este advogado
  perfil_id uuid references public.perfis (id) on delete set null,
  nome text not null check (char_length(btrim(nome)) between 2 and 200),
  -- Concordância nos documentos (advogado/advogada, inscrito/inscrita)
  genero text check (genero in ('M', 'F')),
  categoria text not null default 'advogado' check (categoria in ('advogado', 'estagiario', 'colaborador')),
  oab_numero text check (oab_numero ~ '^[0-9]{1,7}[A-Z]?$'),
  oab_uf text check (oab_uf ~ '^[A-Z]{2}$'),
  cpf text check (cpf ~ '^[0-9]{11}$'),
  email text check (char_length(email) <= 200),
  telefone text check (char_length(telefone) <= 20),
  -- Sócio ou coordenação: vê todos os processos do escritório
  ve_todos boolean not null default false,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint adv_advogados_oab_ck check (categoria <> 'advogado' or (oab_numero is not null and oab_uf is not null)),
  constraint adv_advogados_oab_par_ck check ((oab_numero is null) = (oab_uf is null))
);
create unique index adv_advogados_perfil_uk on public.adv_advogados (empresa_id, perfil_id) where perfil_id is not null;
create unique index adv_advogados_oab_uk on public.adv_advogados (empresa_id, oab_uf, oab_numero) where oab_numero is not null;
create index adv_advogados_perfil_idx on public.adv_advogados (perfil_id) where perfil_id is not null and ativo;
create trigger adv_advogados_updated_at before update on public.adv_advogados for each row execute function app.tg_updated_at();
create trigger auditoria_adv_advogados after insert or update or delete on public.adv_advogados for each row execute function app.tg_auditoria();

create table public.adv_clientes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  tipo_pessoa text not null default 'PF' check (tipo_pessoa in ('PF', 'PJ')),
  nome text not null check (char_length(btrim(nome)) between 2 and 200),
  documento text check (documento ~ '^[0-9]{11}$|^[0-9A-Z]{14}$'),
  -- Concordância nos documentos (brasileiro/brasileira, portador/portadora...)
  genero text check (genero in ('M', 'F')),
  nacionalidade text check (char_length(nacionalidade) <= 60),
  estado_civil text check (estado_civil in ('solteiro', 'casado', 'divorciado', 'viuvo', 'separado', 'uniao_estavel')),
  profissao text check (char_length(profissao) <= 100),
  rg text check (char_length(rg) <= 30),
  rg_orgao text check (char_length(rg_orgao) <= 30),
  nascimento date,
  email text check (char_length(email) <= 200),
  telefone text check (char_length(telefone) <= 20),
  cep text check (cep ~ '^[0-9]{8}$'),
  logradouro text check (char_length(logradouro) <= 200),
  numero text check (char_length(numero) <= 20),
  complemento text check (char_length(complemento) <= 100),
  bairro text check (char_length(bairro) <= 100),
  cidade text check (char_length(cidade) <= 100),
  uf text check (uf ~ '^[A-Z]{2}$'),
  -- Pessoa jurídica: quem a representa
  representante_nome text check (char_length(representante_nome) <= 200),
  representante_cpf text check (representante_cpf ~ '^[0-9]{11}$'),
  representante_cargo text check (char_length(representante_cargo) <= 100),
  observacoes text check (char_length(observacoes) <= 2000),
  -- Ciência do cliente sobre o tratamento dos dados (LGPD, art. 7º, V e IX)
  consentimento_em timestamptz,
  ativo boolean not null default true,
  criado_por uuid references public.perfis (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index adv_clientes_documento_uk on public.adv_clientes (empresa_id, documento) where documento is not null;
create index adv_clientes_empresa_idx on public.adv_clientes (empresa_id, nome);
create trigger adv_clientes_updated_at before update on public.adv_clientes for each row execute function app.tg_updated_at();

create table public.adv_processos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  cliente_id uuid not null references public.adv_clientes (id),
  tipo text not null default 'judicial' check (tipo in ('judicial', 'extrajudicial', 'administrativo')),
  -- Número único do CNJ (Res. CNJ nº 65/2008), só os 20 dígitos
  numero text check (numero ~ '^[0-9]{20}$'),
  titulo text not null check (char_length(btrim(titulo)) between 3 and 200),
  area text not null default 'civel' check (area in ('civel', 'trabalhista', 'familia', 'consumidor', 'previdenciario', 'tributario', 'criminal', 'empresarial', 'administrativo', 'outra')),
  classe text check (char_length(classe) <= 150),
  assunto text check (char_length(assunto) <= 200),
  orgao text check (char_length(orgao) <= 150),
  comarca text check (char_length(comarca) <= 100),
  uf text check (uf ~ '^[A-Z]{2}$'),
  tribunal text check (char_length(tribunal) <= 60),
  -- Polo do cliente no processo
  polo text not null default 'ativo' check (polo in ('ativo', 'passivo', 'terceiro')),
  valor_causa numeric(15, 2) check (valor_causa >= 0),
  fase text not null default 'inicial' check (fase in ('inicial', 'conhecimento', 'recursal', 'execucao', 'encerrado')),
  situacao text not null default 'ativo' check (situacao in ('ativo', 'suspenso', 'arquivado', 'encerrado')),
  distribuido_em date,
  responsavel_id uuid not null references public.adv_advogados (id),
  observacoes text check (char_length(observacoes) <= 4000),
  criado_por uuid references public.perfis (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index adv_processos_numero_uk on public.adv_processos (empresa_id, numero) where numero is not null;
create index adv_processos_cliente_idx on public.adv_processos (cliente_id);
create index adv_processos_empresa_idx on public.adv_processos (empresa_id, situacao, updated_at desc);
create index adv_processos_responsavel_idx on public.adv_processos (responsavel_id);
create trigger adv_processos_updated_at before update on public.adv_processos for each row execute function app.tg_updated_at();

-- Equipe do processo (além do responsável)
create table public.adv_processo_advogados (
  processo_id uuid not null references public.adv_processos (id) on delete cascade,
  advogado_id uuid not null references public.adv_advogados (id) on delete cascade,
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (processo_id, advogado_id)
);
create index adv_processo_advogados_advogado_idx on public.adv_processo_advogados (advogado_id);

create table public.adv_partes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  processo_id uuid not null references public.adv_processos (id) on delete cascade,
  papel text not null default 'contraria' check (papel in ('contraria', 'outra')),
  tipo_pessoa text not null default 'PF' check (tipo_pessoa in ('PF', 'PJ')),
  nome text not null check (char_length(btrim(nome)) between 2 and 200),
  documento text check (documento ~ '^[0-9]{11}$|^[0-9A-Z]{14}$'),
  genero text check (genero in ('M', 'F')),
  nacionalidade text check (char_length(nacionalidade) <= 60),
  estado_civil text check (estado_civil in ('solteiro', 'casado', 'divorciado', 'viuvo', 'separado', 'uniao_estavel')),
  profissao text check (char_length(profissao) <= 100),
  cep text check (cep ~ '^[0-9]{8}$'),
  logradouro text check (char_length(logradouro) <= 200),
  numero text check (char_length(numero) <= 20),
  complemento text check (char_length(complemento) <= 100),
  bairro text check (char_length(bairro) <= 100),
  cidade text check (char_length(cidade) <= 100),
  uf text check (uf ~ '^[A-Z]{2}$'),
  advogado_nome text check (char_length(advogado_nome) <= 200),
  advogado_oab text check (char_length(advogado_oab) <= 30),
  observacoes text check (char_length(observacoes) <= 1000),
  created_at timestamptz not null default now()
);
create index adv_partes_processo_idx on public.adv_partes (processo_id, created_at);

create table public.adv_andamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  processo_id uuid not null references public.adv_processos (id) on delete cascade,
  data date not null,
  tipo text not null default 'andamento' check (tipo in ('andamento', 'despacho', 'decisao', 'sentenca', 'audiencia', 'publicacao', 'protocolo', 'nota')),
  descricao text not null check (char_length(btrim(descricao)) between 2 and 4000),
  criado_por uuid references public.perfis (id) on delete set null,
  autor_nome text,
  created_at timestamptz not null default now()
);
create index adv_andamentos_processo_idx on public.adv_andamentos (processo_id, data desc, created_at desc);

-- Modelos próprios do escritório (os modelos prontos ficam no portal)
create table public.adv_modelos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  categoria text not null default 'outro' check (categoria in ('contratacao', 'peticao', 'recurso', 'extrajudicial', 'cliente', 'outro')),
  titulo text not null check (char_length(btrim(titulo)) between 3 and 150),
  descricao text check (char_length(descricao) <= 500),
  conteudo text not null check (char_length(conteudo) between 1 and 100000),
  -- Modelo pronto do portal que deu origem (quando foi personalizado)
  base_codigo text check (base_codigo ~ '^[a-z0-9_-]{2,60}$'),
  ativo boolean not null default true,
  criado_por uuid references public.perfis (id) on delete set null,
  atualizado_por uuid references public.perfis (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index adv_modelos_empresa_idx on public.adv_modelos (empresa_id, ativo, titulo);
create trigger adv_modelos_updated_at before update on public.adv_modelos for each row execute function app.tg_updated_at();

create table public.adv_documentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  cliente_id uuid not null references public.adv_clientes (id),
  processo_id uuid references public.adv_processos (id) on delete cascade,
  -- Modelo de origem: pronto do portal (código) ou do escritório (id)
  modelo_codigo text check (modelo_codigo ~ '^[a-z0-9_-]{2,60}$'),
  modelo_id uuid references public.adv_modelos (id) on delete set null,
  categoria text not null default 'outro' check (categoria in ('contratacao', 'peticao', 'recurso', 'extrajudicial', 'cliente', 'outro')),
  titulo text not null check (char_length(btrim(titulo)) between 3 and 200),
  conteudo text not null check (char_length(conteudo) between 1 and 200000),
  versao int not null default 1 check (versao >= 1),
  status text not null default 'rascunho' check (status in ('rascunho', 'final')),
  criado_por uuid references public.perfis (id) on delete set null,
  atualizado_por uuid references public.perfis (id) on delete set null,
  finalizado_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index adv_documentos_empresa_idx on public.adv_documentos (empresa_id, updated_at desc);
create index adv_documentos_processo_idx on public.adv_documentos (processo_id, updated_at desc) where processo_id is not null;
create index adv_documentos_cliente_idx on public.adv_documentos (cliente_id, updated_at desc);
create trigger adv_documentos_updated_at before update on public.adv_documentos for each row execute function app.tg_updated_at();

-- Histórico: cada versão salva do documento (só inclusão)
create table public.adv_documento_versoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  documento_id uuid not null references public.adv_documentos (id) on delete cascade,
  versao int not null check (versao >= 1),
  titulo text not null,
  conteudo text not null,
  criado_por uuid references public.perfis (id) on delete set null,
  autor_nome text,
  created_at timestamptz not null default now(),
  unique (documento_id, versao)
);

-- Busca sem acento (nome, CPF/CNPJ, número, título)
create function public.busca(t public.adv_clientes) returns text language sql immutable set search_path = ''
as $$ select app.busca_normalizar(coalesce(t.nome, '') || ' ' || coalesce(t.documento, '') || ' ' || regexp_replace(coalesce(t.telefone, ''), '[^0-9]', '', 'g') || ' ' || coalesce(t.email, '') || ' ' || coalesce(t.representante_nome, '')) $$;
create function public.busca(t public.adv_processos) returns text language sql immutable set search_path = ''
as $$ select app.busca_normalizar(coalesce(t.numero, '') || ' ' || coalesce(t.titulo, '') || ' ' || coalesce(t.classe, '') || ' ' || coalesce(t.assunto, '') || ' ' || coalesce(t.orgao, '') || ' ' || coalesce(t.comarca, '')) $$;
create function public.busca(t public.adv_documentos) returns text language sql immutable set search_path = ''
as $$ select app.busca_normalizar(coalesce(t.titulo, '')) $$;

-- -----------------------------------------------------------------------------
-- Quem lê: advogados ligados ao próprio usuário (nunca a equipe da contabilidade)
-- -----------------------------------------------------------------------------

-- Cadastros de advogado (ativos) ligados a quem usa o portal, nas empresas com a advocacia ligada
create or replace function app.adv_meus_cadastros()
returns setof public.adv_advogados
language sql
stable
security definer
set search_path = ''
as $$
  select a.*
    from public.adv_advogados a
    join public.gestao_config g on g.empresa_id = a.empresa_id and g.ativa and g.modalidade = 'advocacia'
   where a.perfil_id = auth.uid()
     and a.ativo
     and app.usuario_valido()
     and exists (select 1 from public.perfis p where p.id = auth.uid() and p.tipo = 'cliente' and p.ativo)
     and exists (select 1 from public.empresa_membros m
                  where m.empresa_id = a.empresa_id and m.user_id = auth.uid() and m.ativo and m.papel <> 'equipe');
$$;
revoke execute on function app.adv_meus_cadastros() from public, anon;
grant execute on function app.adv_meus_cadastros() to authenticated;

-- Empresas (escritórios de advocacia) em que quem usa o portal é advogado ativo
create or replace function app.adv_empresas_advogado()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct a.empresa_id), array[]::uuid[]) from app.adv_meus_cadastros() a;
$$;
revoke execute on function app.adv_empresas_advogado() from public, anon;
grant execute on function app.adv_empresas_advogado() to authenticated;

-- Processos que quem usa o portal pode ler: todos (sócio / "vê todos") ou os em que atua
create or replace function app.adv_processos_visiveis()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(p.id), array[]::uuid[])
    from public.adv_processos p
    join app.adv_meus_cadastros() eu on eu.empresa_id = p.empresa_id
   where eu.ve_todos
      or p.responsavel_id = eu.id
      or exists (select 1 from public.adv_processo_advogados pa where pa.processo_id = p.id and pa.advogado_id = eu.id);
$$;
revoke execute on function app.adv_processos_visiveis() from public, anon;
grant execute on function app.adv_processos_visiveis() to authenticated;

-- A advocacia está ligada nesta empresa?
create or replace function app.exigir_adv_ligada(p_empresa_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.gestao_config g where g.empresa_id = p_empresa_id and g.ativa and g.modalidade = 'advocacia') then
    raise exception 'A gestão do escritório de advocacia não está ligada para esta empresa. Fale com o escritório de contabilidade.';
  end if;
end;
$$;
revoke execute on function app.exigir_adv_ligada(uuid) from public, anon;

-- O advogado ligado a quem está usando o portal (os registros levam o nome dele)
create or replace function app.adv_eu(p_empresa_id uuid)
returns public.adv_advogados
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.adv_advogados;
begin
  perform app.exigir_adv_ligada(p_empresa_id);
  select * into v from app.adv_meus_cadastros() a where a.empresa_id = p_empresa_id;
  if v.id is null then
    raise exception 'Só os advogados cadastrados no escritório, com o próprio usuário, usam processos e documentos. Peça ao sócio responsável para ligar o seu usuário ao seu cadastro em Configurações do escritório.'
      using errcode = '42501';
  end if;
  return v;
end;
$$;
revoke execute on function app.adv_eu(uuid) from public, anon;

-- O processo existe, é desta empresa e quem usa o portal pode lê-lo?
create or replace function app.adv_exigir_processo(p_processo_id uuid)
returns public.adv_processos
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.adv_processos;
begin
  select * into v from public.adv_processos where id = p_processo_id;
  if v.id is null or not (v.id = any (app.adv_processos_visiveis())) then
    raise exception 'Processo não encontrado ou sem acesso: só o advogado responsável, a equipe do processo e o sócio veem o processo.' using errcode = '42501';
  end if;
  return v;
end;
$$;
revoke execute on function app.adv_exigir_processo(uuid) from public, anon;

-- Número único do CNJ (NNNNNNN-DD.AAAA.J.TR.OOOO): dígito verificador pelo módulo 97 (ISO 7064)
create or replace function app.adv_cnj_valido(p_numero text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_numero ~ '^[0-9]{20}$'
     and (98 - ((substr(p_numero, 1, 7) || substr(p_numero, 10, 11) || '00')::numeric % 97))::int = substr(p_numero, 8, 2)::int;
$$;

-- -----------------------------------------------------------------------------
-- Regras de leitura (a gravação é só pelas funções)
-- -----------------------------------------------------------------------------
alter table public.adv_config enable row level security;
alter table public.adv_advogados enable row level security;
alter table public.adv_clientes enable row level security;
alter table public.adv_processos enable row level security;
alter table public.adv_processo_advogados enable row level security;
alter table public.adv_partes enable row level security;
alter table public.adv_andamentos enable row level security;
alter table public.adv_modelos enable row level security;
alter table public.adv_documentos enable row level security;
alter table public.adv_documento_versoes enable row level security;

-- Configuração e cadastro dos advogados: os advogados e quem gerencia a empresa
create policy adv_config_leitura on public.adv_config for select to authenticated
  using (empresa_id = any ((select app.adv_empresas_advogado())::uuid[])
      or empresa_id = any ((select app.empresas_com('gestao.gerenciar'))::uuid[]));
create policy adv_advogados_leitura on public.adv_advogados for select to authenticated
  using (empresa_id = any ((select app.adv_empresas_advogado())::uuid[])
      or empresa_id = any ((select app.empresas_com('gestao.gerenciar'))::uuid[]));
-- Clientes e modelos: os advogados do escritório
create policy adv_clientes_leitura on public.adv_clientes for select to authenticated
  using (empresa_id = any ((select app.adv_empresas_advogado())::uuid[]));
create policy adv_modelos_leitura on public.adv_modelos for select to authenticated
  using (empresa_id = any ((select app.adv_empresas_advogado())::uuid[]));
-- Processos e o que é do processo: só quem pode ler o processo
create policy adv_processos_leitura on public.adv_processos for select to authenticated
  using (id = any ((select app.adv_processos_visiveis())::uuid[]));
create policy adv_processo_advogados_leitura on public.adv_processo_advogados for select to authenticated
  using (processo_id = any ((select app.adv_processos_visiveis())::uuid[]));
create policy adv_partes_leitura on public.adv_partes for select to authenticated
  using (processo_id = any ((select app.adv_processos_visiveis())::uuid[]));
create policy adv_andamentos_leitura on public.adv_andamentos for select to authenticated
  using (processo_id = any ((select app.adv_processos_visiveis())::uuid[]));
-- Documentos: do processo (quem lê o processo) ou do cliente sem processo (os advogados do escritório)
create policy adv_documentos_leitura on public.adv_documentos for select to authenticated
  using (processo_id = any ((select app.adv_processos_visiveis())::uuid[])
      or (processo_id is null and empresa_id = any ((select app.adv_empresas_advogado())::uuid[])));
create policy adv_documento_versoes_leitura on public.adv_documento_versoes for select to authenticated
  using (exists (select 1 from public.adv_documentos d where d.id = documento_id));

grant select on public.adv_config, public.adv_advogados, public.adv_clientes, public.adv_processos, public.adv_processo_advogados,
  public.adv_partes, public.adv_andamentos, public.adv_modelos, public.adv_documentos, public.adv_documento_versoes to authenticated;
grant all on public.adv_config, public.adv_advogados, public.adv_clientes, public.adv_processos, public.adv_processo_advogados,
  public.adv_partes, public.adv_andamentos, public.adv_modelos, public.adv_documentos, public.adv_documento_versoes to service_role;
revoke all on function public.busca(public.adv_clientes), public.busca(public.adv_processos), public.busca(public.adv_documentos) from public, anon;
grant execute on function public.busca(public.adv_clientes), public.busca(public.adv_processos), public.busca(public.adv_documentos) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Gravação
-- -----------------------------------------------------------------------------

-- Texto opcional de um JSON: espaços tirados, vazio vira nulo, com limite de tamanho
create or replace function app.adv_txt(p_dados jsonb, p_campo text, p_max int default 200)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(left(btrim(coalesce(p_dados ->> p_campo, '')), p_max), '');
$$;

-- Só dígitos (CPF, CNPJ numérico, CEP); o CNPJ alfanumérico mantém as letras (maiúsculas)
create or replace function app.adv_doc(p_dados jsonb, p_campo text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(regexp_replace(upper(coalesce(p_dados ->> p_campo, '')), '[^0-9A-Z]', '', 'g'), '');
$$;

-- CPF (11 dígitos) ou CNPJ (14) válido, conforme o tipo de pessoa
create or replace function app.adv_conferir_documento(p_tipo text, p_doc text, p_rotulo text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_doc is null then
    return;
  end if;
  if p_tipo = 'PF' and not (p_doc ~ '^[0-9]{11}$' and app.cpf_valido(p_doc)) then
    raise exception 'CPF % inválido. Confira os números.', p_rotulo;
  end if;
  if p_tipo = 'PJ' and not (p_doc ~ '^[0-9A-Z]{14}$' and app.cnpj_valido(p_doc)) then
    raise exception 'CNPJ % inválido. Confira os números.', p_rotulo;
  end if;
end;
$$;

-- Configuração do escritório (quem gerencia a empresa)
create or replace function public.adv_configurar(p_empresa_id uuid, p_dados jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.exigir_gestao(p_empresa_id, 'gestao.gerenciar');
  perform app.exigir_adv_ligada(p_empresa_id);
  insert into public.adv_config (empresa_id, nome_escritorio, registro_oab, endereco, cidade_documentos, telefone, email, atualizado_por)
  values (p_empresa_id, app.adv_txt(p_dados, 'nome_escritorio'), app.adv_txt(p_dados, 'registro_oab', 60), app.adv_txt(p_dados, 'endereco', 300),
          app.adv_txt(p_dados, 'cidade_documentos', 100), app.adv_txt(p_dados, 'telefone', 20), app.adv_txt(p_dados, 'email'), auth.uid())
  on conflict (empresa_id) do update set
    nome_escritorio = excluded.nome_escritorio, registro_oab = excluded.registro_oab, endereco = excluded.endereco,
    cidade_documentos = excluded.cidade_documentos, telefone = excluded.telefone, email = excluded.email, atualizado_por = auth.uid();
end;
$$;

-- Advogado, estagiário ou colaborador (quem gerencia a empresa)
create or replace function public.adv_advogado_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_categoria text := coalesce(app.adv_txt(p_dados, 'categoria', 20), 'advogado');
  v_oab text := nullif(regexp_replace(upper(coalesce(p_dados ->> 'oab_numero', '')), '[^0-9A-Z]', '', 'g'), '');
  v_uf text := upper(app.adv_txt(p_dados, 'oab_uf', 2));
  v_perfil uuid := nullif(p_dados ->> 'perfil_id', '')::uuid;
  v_cpf text := app.adv_doc(p_dados, 'cpf');
begin
  perform app.exigir_gestao(p_empresa_id, 'gestao.gerenciar');
  perform app.exigir_adv_ligada(p_empresa_id);
  if v_categoria not in ('advogado', 'estagiario', 'colaborador') then
    raise exception 'Escolha: advogado, estagiário ou colaborador.';
  end if;
  if v_categoria = 'advogado' and (v_oab is null or v_uf is null) then
    raise exception 'Informe o número e o estado da inscrição na OAB do advogado.';
  end if;
  if (v_oab is null) <> (v_uf is null) then
    raise exception 'Informe o número e o estado (UF) da OAB juntos.';
  end if;
  if v_oab is not null and v_oab !~ '^[0-9]{1,7}[A-Z]?$' then
    raise exception 'Número da OAB inválido (ex.: 12345 ou 12345A).';
  end if;
  if v_cpf is not null and not app.cpf_valido(v_cpf) then
    raise exception 'CPF do advogado inválido.';
  end if;
  -- O usuário ligado tem de ser do próprio escritório de advocacia: a equipe da contabilidade não entra (sigilo)
  if v_perfil is not null and not exists (
    select 1 from public.empresa_membros m join public.perfis p on p.id = m.user_id
     where m.empresa_id = p_empresa_id and m.user_id = v_perfil and m.ativo and m.papel <> 'equipe' and p.tipo = 'cliente'
  ) then
    raise exception 'Ligue um usuário do próprio escritório de advocacia (com acesso a esta empresa no portal). A equipe do escritório de contabilidade não pode ser cadastrada como advogado.';
  end if;
  if p_id is null then
    insert into public.adv_advogados (empresa_id, perfil_id, nome, genero, categoria, oab_numero, oab_uf, cpf, email, telefone, ve_todos, ativo)
    values (p_empresa_id, v_perfil, app.adv_txt(p_dados, 'nome'), app.adv_txt(p_dados, 'genero', 1), v_categoria, v_oab, v_uf, v_cpf, app.adv_txt(p_dados, 'email'),
            app.adv_txt(p_dados, 'telefone', 20), coalesce((p_dados ->> 've_todos')::boolean, false), coalesce((p_dados ->> 'ativo')::boolean, true))
    returning id into v_id;
  else
    update public.adv_advogados set
      perfil_id = v_perfil, nome = app.adv_txt(p_dados, 'nome'), genero = app.adv_txt(p_dados, 'genero', 1), categoria = v_categoria,
      oab_numero = v_oab, oab_uf = v_uf, cpf = v_cpf,
      email = app.adv_txt(p_dados, 'email'), telefone = app.adv_txt(p_dados, 'telefone', 20),
      ve_todos = coalesce((p_dados ->> 've_todos')::boolean, false), ativo = coalesce((p_dados ->> 'ativo')::boolean, true)
     where id = p_id and empresa_id = p_empresa_id
     returning id into v_id;
    if v_id is null then
      raise exception 'Cadastro não encontrado.';
    end if;
  end if;
  return v_id;
exception
  when unique_violation then
    raise exception 'Já existe um cadastro com esta OAB ou com este usuário no escritório.';
  when not_null_violation or check_violation then
    raise exception 'Confira o nome (mínimo 2 letras), a OAB e os contatos.';
end;
$$;

-- Cliente do escritório (advogados)
create or replace function public.adv_cliente_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu public.adv_advogados := app.adv_eu(p_empresa_id);
  v_id uuid;
  v_tipo text := coalesce(app.adv_txt(p_dados, 'tipo_pessoa', 2), 'PF');
  v_doc text := app.adv_doc(p_dados, 'documento');
  v_cep text := nullif(regexp_replace(coalesce(p_dados ->> 'cep', ''), '[^0-9]', '', 'g'), '');
  v_rep_cpf text := app.adv_doc(p_dados, 'representante_cpf');
  v_civil text := app.adv_txt(p_dados, 'estado_civil', 20);
  v_genero text := app.adv_txt(p_dados, 'genero', 1);
  v_consentiu boolean := coalesce((p_dados ->> 'consentimento')::boolean, false);
begin
  if v_tipo not in ('PF', 'PJ') then
    raise exception 'Escolha pessoa física ou jurídica.';
  end if;
  perform app.adv_conferir_documento(v_tipo, v_doc, 'do cliente');
  if v_rep_cpf is not null and not app.cpf_valido(v_rep_cpf) then
    raise exception 'CPF do representante inválido.';
  end if;
  if v_cep is not null and v_cep !~ '^[0-9]{8}$' then
    raise exception 'CEP inválido (8 números).';
  end if;
  if p_id is null then
    insert into public.adv_clientes (empresa_id, tipo_pessoa, nome, documento, genero, nacionalidade, estado_civil, profissao, rg, rg_orgao, nascimento,
                                     email, telefone, cep, logradouro, numero, complemento, bairro, cidade, uf,
                                     representante_nome, representante_cpf, representante_cargo, observacoes, consentimento_em, criado_por)
    values (p_empresa_id, v_tipo, app.adv_txt(p_dados, 'nome'), v_doc, v_genero, app.adv_txt(p_dados, 'nacionalidade', 60), v_civil,
            app.adv_txt(p_dados, 'profissao', 100), app.adv_txt(p_dados, 'rg', 30), app.adv_txt(p_dados, 'rg_orgao', 30),
            nullif(p_dados ->> 'nascimento', '')::date, app.adv_txt(p_dados, 'email'), app.adv_txt(p_dados, 'telefone', 20), v_cep,
            app.adv_txt(p_dados, 'logradouro'), app.adv_txt(p_dados, 'numero', 20), app.adv_txt(p_dados, 'complemento', 100),
            app.adv_txt(p_dados, 'bairro', 100), app.adv_txt(p_dados, 'cidade', 100), upper(app.adv_txt(p_dados, 'uf', 2)),
            app.adv_txt(p_dados, 'representante_nome'), v_rep_cpf, app.adv_txt(p_dados, 'representante_cargo', 100),
            app.adv_txt(p_dados, 'observacoes', 2000), case when v_consentiu then now() end, auth.uid())
    returning id into v_id;
  else
    update public.adv_clientes c set
      tipo_pessoa = v_tipo, nome = app.adv_txt(p_dados, 'nome'), documento = v_doc, genero = v_genero,
      nacionalidade = app.adv_txt(p_dados, 'nacionalidade', 60), estado_civil = v_civil, profissao = app.adv_txt(p_dados, 'profissao', 100),
      rg = app.adv_txt(p_dados, 'rg', 30), rg_orgao = app.adv_txt(p_dados, 'rg_orgao', 30), nascimento = nullif(p_dados ->> 'nascimento', '')::date,
      email = app.adv_txt(p_dados, 'email'), telefone = app.adv_txt(p_dados, 'telefone', 20), cep = v_cep,
      logradouro = app.adv_txt(p_dados, 'logradouro'), numero = app.adv_txt(p_dados, 'numero', 20), complemento = app.adv_txt(p_dados, 'complemento', 100),
      bairro = app.adv_txt(p_dados, 'bairro', 100), cidade = app.adv_txt(p_dados, 'cidade', 100), uf = upper(app.adv_txt(p_dados, 'uf', 2)),
      representante_nome = app.adv_txt(p_dados, 'representante_nome'), representante_cpf = v_rep_cpf,
      representante_cargo = app.adv_txt(p_dados, 'representante_cargo', 100), observacoes = app.adv_txt(p_dados, 'observacoes', 2000),
      consentimento_em = case when v_consentiu then coalesce(c.consentimento_em, now()) end,
      ativo = coalesce((p_dados ->> 'ativo')::boolean, c.ativo)
     where c.id = p_id and c.empresa_id = p_empresa_id
     returning c.id into v_id;
    if v_id is null then
      raise exception 'Cliente não encontrado.';
    end if;
  end if;
  return v_id;
exception
  when unique_violation then
    raise exception 'Já existe um cliente com este CPF/CNPJ no escritório.';
  when not_null_violation or check_violation then
    raise exception 'Confira o nome (mínimo 2 letras), o estado civil, a UF (2 letras) e o tamanho dos campos.';
  when invalid_datetime_format or datetime_field_overflow then
    raise exception 'Data de nascimento inválida.';
end;
$$;

-- Processo (advogados): cria, ou altera o que a pessoa pode ler. A equipe do
-- processo só é trocada pelo responsável ou por quem vê todos os processos.
create or replace function public.adv_processo_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu public.adv_advogados := app.adv_eu(p_empresa_id);
  v_atual public.adv_processos;
  v_id uuid;
  v_numero text := nullif(regexp_replace(coalesce(p_dados ->> 'numero', ''), '[^0-9]', '', 'g'), '');
  v_cliente uuid := nullif(p_dados ->> 'cliente_id', '')::uuid;
  v_resp uuid := coalesce(nullif(p_dados ->> 'responsavel_id', '')::uuid, v_eu.id);
  v_valor numeric := nullif(p_dados ->> 'valor_causa', '')::numeric;
  v_equipe uuid[];
  v_pode_equipe boolean;
begin
  if v_numero is not null and not app.adv_cnj_valido(v_numero) then
    raise exception 'Número do processo inválido: confira os 20 números (NNNNNNN-DD.AAAA.J.TR.OOOO); o dígito verificador não confere.';
  end if;
  if v_cliente is null or not exists (select 1 from public.adv_clientes where id = v_cliente and empresa_id = p_empresa_id) then
    raise exception 'Escolha o cliente do processo.';
  end if;
  if not exists (select 1 from public.adv_advogados where id = v_resp and empresa_id = p_empresa_id and ativo) then
    raise exception 'Escolha o advogado responsável (cadastro ativo do escritório).';
  end if;
  if p_id is not null then
    v_atual := app.adv_exigir_processo(p_id);
    if v_atual.empresa_id <> p_empresa_id then
      raise exception 'Processo não encontrado.';
    end if;
  end if;
  v_pode_equipe := v_eu.ve_todos or p_id is null or v_atual.responsavel_id = v_eu.id;
  if p_id is not null and not v_pode_equipe and v_resp <> v_atual.responsavel_id then
    raise exception 'Só o advogado responsável ou o sócio troca o responsável do processo.';
  end if;

  if p_id is null then
    insert into public.adv_processos (empresa_id, cliente_id, tipo, numero, titulo, area, classe, assunto, orgao, comarca, uf, tribunal, polo,
                                      valor_causa, fase, situacao, distribuido_em, responsavel_id, observacoes, criado_por)
    values (p_empresa_id, v_cliente, coalesce(app.adv_txt(p_dados, 'tipo', 20), 'judicial'), v_numero, app.adv_txt(p_dados, 'titulo'),
            coalesce(app.adv_txt(p_dados, 'area', 20), 'civel'), app.adv_txt(p_dados, 'classe', 150), app.adv_txt(p_dados, 'assunto'),
            app.adv_txt(p_dados, 'orgao', 150), app.adv_txt(p_dados, 'comarca', 100), upper(app.adv_txt(p_dados, 'uf', 2)),
            app.adv_txt(p_dados, 'tribunal', 60), coalesce(app.adv_txt(p_dados, 'polo', 10), 'ativo'), v_valor,
            coalesce(app.adv_txt(p_dados, 'fase', 20), 'inicial'), coalesce(app.adv_txt(p_dados, 'situacao', 20), 'ativo'),
            nullif(p_dados ->> 'distribuido_em', '')::date, v_resp, app.adv_txt(p_dados, 'observacoes', 4000), auth.uid())
    returning id into v_id;
  else
    update public.adv_processos set
      cliente_id = v_cliente, tipo = coalesce(app.adv_txt(p_dados, 'tipo', 20), 'judicial'), numero = v_numero, titulo = app.adv_txt(p_dados, 'titulo'),
      area = coalesce(app.adv_txt(p_dados, 'area', 20), 'civel'), classe = app.adv_txt(p_dados, 'classe', 150), assunto = app.adv_txt(p_dados, 'assunto'),
      orgao = app.adv_txt(p_dados, 'orgao', 150), comarca = app.adv_txt(p_dados, 'comarca', 100), uf = upper(app.adv_txt(p_dados, 'uf', 2)),
      tribunal = app.adv_txt(p_dados, 'tribunal', 60), polo = coalesce(app.adv_txt(p_dados, 'polo', 10), 'ativo'), valor_causa = v_valor,
      fase = coalesce(app.adv_txt(p_dados, 'fase', 20), 'inicial'), situacao = coalesce(app.adv_txt(p_dados, 'situacao', 20), 'ativo'),
      distribuido_em = nullif(p_dados ->> 'distribuido_em', '')::date, responsavel_id = v_resp, observacoes = app.adv_txt(p_dados, 'observacoes', 4000)
     where id = p_id
     returning id into v_id;
  end if;

  -- Equipe do processo (quando enviada e quem salva pode trocá-la)
  if p_dados ? 'equipe' and v_pode_equipe then
    select coalesce(array_agg(distinct x::uuid), array[]::uuid[]) into v_equipe
      from jsonb_array_elements_text(coalesce(p_dados -> 'equipe', '[]'::jsonb)) x;
    if exists (select 1 from unnest(v_equipe) e where not exists (select 1 from public.adv_advogados a where a.id = e and a.empresa_id = p_empresa_id)) then
      raise exception 'Equipe do processo: escolha cadastros do próprio escritório.';
    end if;
    delete from public.adv_processo_advogados where processo_id = v_id and not (advogado_id = any (v_equipe));
    insert into public.adv_processo_advogados (processo_id, advogado_id, empresa_id)
    select v_id, e, p_empresa_id from unnest(v_equipe) e where e <> v_resp
    on conflict do nothing;
    delete from public.adv_processo_advogados where processo_id = v_id and advogado_id = v_resp;
  end if;
  return v_id;
exception
  when unique_violation then
    raise exception 'Já existe um processo com este número no escritório.';
  when not_null_violation or check_violation then
    raise exception 'Confira o título (mínimo 3 letras), a área, o polo, a fase, a situação e a UF.';
  when invalid_datetime_format or datetime_field_overflow then
    raise exception 'Data de distribuição inválida.';
  when invalid_text_representation then
    raise exception 'Confira o valor da causa e os cadastros escolhidos.';
end;
$$;

-- Parte contrária (ou outra parte) do processo
create or replace function public.adv_parte_salvar(p_processo_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proc public.adv_processos := app.adv_exigir_processo(p_processo_id);
  v_eu public.adv_advogados := app.adv_eu(v_proc.empresa_id);
  v_id uuid;
  v_tipo text := coalesce(app.adv_txt(p_dados, 'tipo_pessoa', 2), 'PF');
  v_doc text := app.adv_doc(p_dados, 'documento');
  v_cep text := nullif(regexp_replace(coalesce(p_dados ->> 'cep', ''), '[^0-9]', '', 'g'), '');
begin
  if v_tipo not in ('PF', 'PJ') then
    raise exception 'Escolha pessoa física ou jurídica.';
  end if;
  perform app.adv_conferir_documento(v_tipo, v_doc, 'da parte');
  if p_id is null then
    insert into public.adv_partes (empresa_id, processo_id, papel, tipo_pessoa, nome, documento, genero, nacionalidade, estado_civil, profissao,
                                   cep, logradouro, numero, complemento, bairro, cidade, uf, advogado_nome, advogado_oab, observacoes)
    values (v_proc.empresa_id, p_processo_id, coalesce(app.adv_txt(p_dados, 'papel', 20), 'contraria'), v_tipo, app.adv_txt(p_dados, 'nome'), v_doc,
            app.adv_txt(p_dados, 'genero', 1), app.adv_txt(p_dados, 'nacionalidade', 60), app.adv_txt(p_dados, 'estado_civil', 20),
            app.adv_txt(p_dados, 'profissao', 100), v_cep, app.adv_txt(p_dados, 'logradouro'), app.adv_txt(p_dados, 'numero', 20),
            app.adv_txt(p_dados, 'complemento', 100), app.adv_txt(p_dados, 'bairro', 100), app.adv_txt(p_dados, 'cidade', 100),
            upper(app.adv_txt(p_dados, 'uf', 2)), app.adv_txt(p_dados, 'advogado_nome'), app.adv_txt(p_dados, 'advogado_oab', 30),
            app.adv_txt(p_dados, 'observacoes', 1000))
    returning id into v_id;
  else
    update public.adv_partes set
      papel = coalesce(app.adv_txt(p_dados, 'papel', 20), 'contraria'), tipo_pessoa = v_tipo, nome = app.adv_txt(p_dados, 'nome'), documento = v_doc,
      genero = app.adv_txt(p_dados, 'genero', 1), nacionalidade = app.adv_txt(p_dados, 'nacionalidade', 60),
      estado_civil = app.adv_txt(p_dados, 'estado_civil', 20), profissao = app.adv_txt(p_dados, 'profissao', 100), cep = v_cep,
      logradouro = app.adv_txt(p_dados, 'logradouro'), numero = app.adv_txt(p_dados, 'numero', 20), complemento = app.adv_txt(p_dados, 'complemento', 100),
      bairro = app.adv_txt(p_dados, 'bairro', 100), cidade = app.adv_txt(p_dados, 'cidade', 100), uf = upper(app.adv_txt(p_dados, 'uf', 2)),
      advogado_nome = app.adv_txt(p_dados, 'advogado_nome'), advogado_oab = app.adv_txt(p_dados, 'advogado_oab', 30),
      observacoes = app.adv_txt(p_dados, 'observacoes', 1000)
     where id = p_id and processo_id = p_processo_id
     returning id into v_id;
    if v_id is null then
      raise exception 'Parte não encontrada.';
    end if;
  end if;
  return v_id;
exception
  when not_null_violation or check_violation then
    raise exception 'Confira o nome da parte (mínimo 2 letras), o estado civil, o CEP e a UF.';
end;
$$;

create or replace function public.adv_parte_excluir(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proc uuid := (select processo_id from public.adv_partes where id = p_id);
  v public.adv_processos;
begin
  if v_proc is null then
    raise exception 'Parte não encontrada.';
  end if;
  v := app.adv_exigir_processo(v_proc);
  perform app.adv_eu(v.empresa_id);
  delete from public.adv_partes where id = p_id;
end;
$$;

-- Andamento do processo (fica com o nome de quem registrou)
create or replace function public.adv_andamento_registrar(p_processo_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_proc public.adv_processos := app.adv_exigir_processo(p_processo_id);
  v_eu public.adv_advogados := app.adv_eu(v_proc.empresa_id);
  v_id uuid;
begin
  insert into public.adv_andamentos (empresa_id, processo_id, data, tipo, descricao, criado_por, autor_nome)
  values (v_proc.empresa_id, p_processo_id, coalesce(nullif(p_dados ->> 'data', '')::date, (now() at time zone 'America/Araguaina')::date),
          coalesce(app.adv_txt(p_dados, 'tipo', 20), 'andamento'), app.adv_txt(p_dados, 'descricao', 4000), auth.uid(), v_eu.nome)
  returning id into v_id;
  update public.adv_processos set updated_at = now() where id = p_processo_id;
  return v_id;
exception
  when not_null_violation or check_violation then
    raise exception 'Escreva o andamento (mínimo 2 letras) e escolha o tipo.';
  when invalid_datetime_format or datetime_field_overflow then
    raise exception 'Data do andamento inválida.';
end;
$$;

-- Só quem registrou apaga o andamento
create or replace function public.adv_andamento_excluir(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.adv_andamentos;
begin
  select * into v from public.adv_andamentos where id = p_id;
  if v.id is null then
    raise exception 'Andamento não encontrado.';
  end if;
  perform app.adv_exigir_processo(v.processo_id);
  if v.criado_por is distinct from auth.uid() then
    raise exception 'Só quem registrou apaga o andamento.' using errcode = '42501';
  end if;
  delete from public.adv_andamentos where id = p_id;
end;
$$;

-- Modelo do escritório (advogados)
create or replace function public.adv_modelo_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu public.adv_advogados := app.adv_eu(p_empresa_id);
  v_id uuid;
begin
  if p_id is null then
    insert into public.adv_modelos (empresa_id, categoria, titulo, descricao, conteudo, base_codigo, ativo, criado_por, atualizado_por)
    values (p_empresa_id, coalesce(app.adv_txt(p_dados, 'categoria', 20), 'outro'), app.adv_txt(p_dados, 'titulo', 150),
            app.adv_txt(p_dados, 'descricao', 500), p_dados ->> 'conteudo', app.adv_txt(p_dados, 'base_codigo', 60),
            coalesce((p_dados ->> 'ativo')::boolean, true), auth.uid(), auth.uid())
    returning id into v_id;
  else
    update public.adv_modelos set
      categoria = coalesce(app.adv_txt(p_dados, 'categoria', 20), 'outro'), titulo = app.adv_txt(p_dados, 'titulo', 150),
      descricao = app.adv_txt(p_dados, 'descricao', 500), conteudo = p_dados ->> 'conteudo',
      ativo = coalesce((p_dados ->> 'ativo')::boolean, true), atualizado_por = auth.uid()
     where id = p_id and empresa_id = p_empresa_id
     returning id into v_id;
    if v_id is null then
      raise exception 'Modelo não encontrado.';
    end if;
  end if;
  return v_id;
exception
  when not_null_violation or check_violation then
    raise exception 'Confira o título (mínimo 3 letras), a categoria e o texto do modelo.';
end;
$$;

-- Documento (advogados): cria ou salva uma nova versão. Documento final não muda
-- (reabra como rascunho para alterar). Cada versão fica no histórico.
create or replace function public.adv_documento_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu public.adv_advogados := app.adv_eu(p_empresa_id);
  v_atual public.adv_documentos;
  v_id uuid;
  v_titulo text := app.adv_txt(p_dados, 'titulo');
  v_conteudo text := p_dados ->> 'conteudo';
  v_cliente uuid := nullif(p_dados ->> 'cliente_id', '')::uuid;
  v_processo uuid := nullif(p_dados ->> 'processo_id', '')::uuid;
  v_modelo uuid := nullif(p_dados ->> 'modelo_id', '')::uuid;
  v_proc public.adv_processos;
begin
  if p_id is null then
    if v_cliente is null or not exists (select 1 from public.adv_clientes where id = v_cliente and empresa_id = p_empresa_id) then
      raise exception 'Escolha o cliente do documento.';
    end if;
    if v_processo is not null then
      v_proc := app.adv_exigir_processo(v_processo);
      if v_proc.empresa_id <> p_empresa_id then
        raise exception 'Processo não encontrado.';
      end if;
    end if;
    if v_modelo is not null and not exists (select 1 from public.adv_modelos where id = v_modelo and empresa_id = p_empresa_id) then
      raise exception 'Modelo não encontrado.';
    end if;
    insert into public.adv_documentos (empresa_id, cliente_id, processo_id, modelo_codigo, modelo_id, categoria, titulo, conteudo, criado_por, atualizado_por)
    values (p_empresa_id, v_cliente, v_processo, app.adv_txt(p_dados, 'modelo_codigo', 60), v_modelo,
            coalesce(app.adv_txt(p_dados, 'categoria', 20), 'outro'), v_titulo, v_conteudo, auth.uid(), auth.uid())
    returning id into v_id;
    insert into public.adv_documento_versoes (empresa_id, documento_id, versao, titulo, conteudo, criado_por, autor_nome)
    values (p_empresa_id, v_id, 1, v_titulo, v_conteudo, auth.uid(), v_eu.nome);
    return v_id;
  end if;

  select * into v_atual from public.adv_documentos where id = p_id and empresa_id = p_empresa_id;
  if v_atual.id is null or not (
       v_atual.processo_id = any (app.adv_processos_visiveis())
       or (v_atual.processo_id is null and v_atual.empresa_id = any (app.adv_empresas_advogado()))) then
    raise exception 'Documento não encontrado ou sem acesso.' using errcode = '42501';
  end if;
  if v_atual.status = 'final' then
    raise exception 'O documento está marcado como final. Para alterar, reabra como rascunho.';
  end if;
  -- Nada mudou: não cria versão
  if v_titulo is not distinct from v_atual.titulo and v_conteudo is not distinct from v_atual.conteudo then
    return p_id;
  end if;
  update public.adv_documentos set titulo = v_titulo, conteudo = v_conteudo, versao = versao + 1, atualizado_por = auth.uid()
   where id = p_id
   returning id into v_id;
  insert into public.adv_documento_versoes (empresa_id, documento_id, versao, titulo, conteudo, criado_por, autor_nome)
  values (p_empresa_id, p_id, v_atual.versao + 1, v_titulo, v_conteudo, auth.uid(), v_eu.nome);
  return v_id;
exception
  when not_null_violation or check_violation then
    raise exception 'Confira o título (mínimo 3 letras) e o texto do documento.';
end;
$$;

-- Marca como final (pronto para assinar e protocolar) ou reabre como rascunho
create or replace function public.adv_documento_status(p_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.adv_documentos;
begin
  select * into v from public.adv_documentos where id = p_id;
  if v.id is null then
    raise exception 'Documento não encontrado.';
  end if;
  perform app.adv_eu(v.empresa_id);
  if not (v.processo_id = any (app.adv_processos_visiveis()) or (v.processo_id is null and v.empresa_id = any (app.adv_empresas_advogado()))) then
    raise exception 'Documento não encontrado ou sem acesso.' using errcode = '42501';
  end if;
  if p_status not in ('rascunho', 'final') then
    raise exception 'Situação inválida.';
  end if;
  update public.adv_documentos set status = p_status, finalizado_em = case when p_status = 'final' then now() end, atualizado_por = auth.uid()
   where id = p_id;
end;
$$;

-- Apaga um rascunho (quem criou ou quem vê todos os processos); documento final fica guardado
create or replace function public.adv_documento_excluir(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.adv_documentos;
  v_eu public.adv_advogados;
begin
  select * into v from public.adv_documentos where id = p_id;
  if v.id is null then
    raise exception 'Documento não encontrado.';
  end if;
  v_eu := app.adv_eu(v.empresa_id);
  if not (v.processo_id = any (app.adv_processos_visiveis()) or (v.processo_id is null and v.empresa_id = any (app.adv_empresas_advogado()))) then
    raise exception 'Documento não encontrado ou sem acesso.' using errcode = '42501';
  end if;
  if v.status = 'final' then
    raise exception 'Documento final não é apagado. Reabra como rascunho se precisar.';
  end if;
  if v.criado_por is distinct from auth.uid() and not v_eu.ve_todos then
    raise exception 'Só quem criou o rascunho (ou o sócio) o apaga.' using errcode = '42501';
  end if;
  delete from public.adv_documentos where id = p_id;
end;
$$;

revoke execute on function public.adv_configurar(uuid, jsonb), public.adv_advogado_salvar(uuid, uuid, jsonb), public.adv_cliente_salvar(uuid, uuid, jsonb),
  public.adv_processo_salvar(uuid, uuid, jsonb), public.adv_parte_salvar(uuid, uuid, jsonb), public.adv_parte_excluir(uuid),
  public.adv_andamento_registrar(uuid, jsonb), public.adv_andamento_excluir(uuid), public.adv_modelo_salvar(uuid, uuid, jsonb),
  public.adv_documento_salvar(uuid, uuid, jsonb), public.adv_documento_status(uuid, text), public.adv_documento_excluir(uuid) from public, anon;
grant execute on function public.adv_configurar(uuid, jsonb), public.adv_advogado_salvar(uuid, uuid, jsonb), public.adv_cliente_salvar(uuid, uuid, jsonb),
  public.adv_processo_salvar(uuid, uuid, jsonb), public.adv_parte_salvar(uuid, uuid, jsonb), public.adv_parte_excluir(uuid),
  public.adv_andamento_registrar(uuid, jsonb), public.adv_andamento_excluir(uuid), public.adv_modelo_salvar(uuid, uuid, jsonb),
  public.adv_documento_salvar(uuid, uuid, jsonb), public.adv_documento_status(uuid, text), public.adv_documento_excluir(uuid) to authenticated;
revoke execute on function app.adv_cnj_valido(text), app.adv_txt(jsonb, text, int), app.adv_doc(jsonb, text), app.adv_conferir_documento(text, text, text) from public, anon;

-- -----------------------------------------------------------------------------
-- Ligar a modalidade "advocacia" na gestão (sem caixa: honorários entram depois)
-- -----------------------------------------------------------------------------
create or replace function pg_temp.trocar_no_corpo(p_funcao regprocedure, p_de text, p_para text)
returns void
language plpgsql
as $$
declare
  v_def text := pg_get_functiondef(p_funcao);
begin
  if position(p_de in v_def) = 0 then
    raise exception 'Trecho não encontrado em %: %', p_funcao, p_de;
  end if;
  execute replace(v_def, p_de, p_para);
end;
$$;

select pg_temp.trocar_no_corpo('public.gestao_configurar(uuid,jsonb)',
  $de$if v_modalidade not in ('loja', 'notas', 'hotel', 'veterinaria', 'fisioterapia') then
    raise exception 'Escolha a modalidade: loja completa, notas e transporte, hotel, clínica veterinária ou clínica de fisioterapia.';$de$,
  $para$if v_modalidade not in ('loja', 'notas', 'hotel', 'veterinaria', 'fisioterapia', 'advocacia') then
    raise exception 'Escolha a modalidade: loja completa, notas e transporte, hotel, clínica veterinária, clínica de fisioterapia ou escritório de advocacia.';$para$);
