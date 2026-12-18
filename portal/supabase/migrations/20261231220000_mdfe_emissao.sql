-- =============================================================================
-- MDF-e (Manifesto Eletrônico de Documentos Fiscais, modelo 58, leiaute 3.00b)
-- da transportadora: o manifesto da viagem, com os CT-e autorizados no portal,
-- o caminhão (e as carretas), os motoristas, o percurso e o seguro da carga.
--
-- Quem emite CT-e emite MDF-e (permissões cte.emitir / cte.configurar): o MDF-e
-- desta versão é o do prestador de serviço de transporte (tpEmit = 1), feito
-- com os CT-e da própria empresa. A emissão só liga depois que o escritório
-- configura (série, RNTRC, seguradora, apólice, recebimento do frete) e registra
-- a autorização do cliente; até lá, nada é enviado à SEFAZ.
--
--  - mdfe_config: configuração da empresa (escritório);
--  - frota_veiculos ganha os dados que o MDF-e pede (RENAVAM, tara, capacidade,
--    rodado, carroceria e UF de licenciamento);
--  - frota_motoristas: motoristas com CPF (condutores do MDF-e);
--  - mdfe_emissoes / mdfe_eventos: os manifestos e os eventos (encerramento,
--    cancelamento e inclusão de motorista), enviados pela fila (emitir_mdfe,
--    evento_mdfe) ao autorizador único do MDF-e (SVRS).
-- =============================================================================

create or replace function app.pode_mdfe(p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.pode(p_empresa_id, 'cte.emitir') or app.pode(p_empresa_id, 'cte.configurar');
$$;
revoke execute on function app.pode_mdfe(uuid) from public, anon;
grant execute on function app.pode_mdfe(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Divisas entre os estados (percurso do MDF-e: rejeição 663)
-- -----------------------------------------------------------------------------
create or replace function app.uf_divisas(p_uf text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case upper(p_uf)
    when 'AC' then array['AM', 'RO']
    when 'AL' then array['BA', 'PE', 'SE']
    when 'AM' then array['AC', 'MT', 'PA', 'RO', 'RR']
    when 'AP' then array['PA']
    when 'BA' then array['AL', 'ES', 'GO', 'MG', 'PE', 'PI', 'SE', 'TO']
    when 'CE' then array['PB', 'PE', 'PI', 'RN']
    when 'DF' then array['GO', 'MG']
    when 'ES' then array['BA', 'MG', 'RJ']
    when 'GO' then array['BA', 'DF', 'MG', 'MS', 'MT', 'TO']
    when 'MA' then array['PA', 'PI', 'TO']
    when 'MG' then array['BA', 'DF', 'ES', 'GO', 'MS', 'RJ', 'SP']
    when 'MS' then array['GO', 'MG', 'MT', 'PR', 'SP']
    when 'MT' then array['AM', 'GO', 'MS', 'PA', 'RO', 'TO']
    when 'PA' then array['AM', 'AP', 'MA', 'MT', 'RR', 'TO']
    when 'PB' then array['CE', 'PE', 'RN']
    when 'PE' then array['AL', 'BA', 'CE', 'PB', 'PI']
    when 'PI' then array['BA', 'CE', 'MA', 'PE', 'TO']
    when 'PR' then array['MS', 'SC', 'SP']
    when 'RJ' then array['ES', 'MG', 'SP']
    when 'RN' then array['CE', 'PB']
    when 'RO' then array['AC', 'AM', 'MT']
    when 'RR' then array['AM', 'PA']
    when 'RS' then array['SC']
    when 'SC' then array['PR', 'RS']
    when 'SE' then array['AL', 'BA']
    when 'SP' then array['MG', 'MS', 'PR', 'RJ']
    when 'TO' then array['BA', 'GO', 'MA', 'MT', 'PA', 'PI']
    else array[]::text[]
  end;
$$;
revoke execute on function app.uf_divisas(text) from public, anon;
grant execute on function app.uf_divisas(text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Configuração (escritório)
-- -----------------------------------------------------------------------------
create table public.mdfe_config (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  ativa boolean not null default false,
  ambiente text not null default 'homologacao' check (ambiente in ('homologacao', 'producao')),
  emitente_id uuid references public.nfe_emitentes(id) on delete restrict,
  serie int not null default 1 check (serie between 0 and 999),
  proximo_numero_homologacao bigint not null default 1 check (proximo_numero_homologacao between 1 and 999999999),
  proximo_numero_producao bigint not null default 1 check (proximo_numero_producao between 1 and 999999999),
  rntrc text check (rntrc is null or rntrc ~ '^[0-9]{8}$'),
  seguradora_nome text check (seguradora_nome is null or length(trim(seguradora_nome)) between 1 and 30),
  seguradora_cnpj text check (seguradora_cnpj is null or seguradora_cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
  apolice text check (apolice is null or length(trim(apolice)) between 1 and 20),
  recebimento_tipo text check (recebimento_tipo is null or recebimento_tipo in ('pix', 'banco', 'ipef')),
  recebimento_pix text check (recebimento_pix is null or length(trim(recebimento_pix)) between 2 and 60),
  recebimento_banco text check (recebimento_banco is null or recebimento_banco ~ '^[0-9]{3,5}$'),
  recebimento_agencia text check (recebimento_agencia is null or recebimento_agencia ~ '^[0-9]{1,10}$'),
  recebimento_ipef_cnpj text check (recebimento_ipef_cnpj is null or recebimento_ipef_cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
  autorizar_escritorio_xml boolean not null default true,
  informacoes_padrao text check (informacoes_padrao is null or length(informacoes_padrao) <= 2000),
  autorizacao_texto text check (autorizacao_texto is null or length(autorizacao_texto) between 10 and 2000),
  autorizado_por uuid references public.perfis(id) on delete set null,
  autorizado_em timestamptz,
  atualizado_por uuid references public.perfis(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mdfe_config_recebimento check (
    recebimento_tipo is null
    or (recebimento_tipo = 'pix' and recebimento_pix is not null)
    or (recebimento_tipo = 'banco' and recebimento_banco is not null and recebimento_agencia is not null)
    or (recebimento_tipo = 'ipef' and recebimento_ipef_cnpj is not null)
  ),
  constraint mdfe_config_ativa_completa check (
    not ativa or (autorizacao_texto is not null and autorizado_em is not null and emitente_id is not null and rntrc is not null
                  and seguradora_nome is not null and seguradora_cnpj is not null and apolice is not null)
  )
);
create trigger mdfe_config_updated_at before update on public.mdfe_config for each row execute function app.tg_updated_at();
create trigger auditoria_mdfe_config after insert or update or delete on public.mdfe_config for each row execute function app.tg_auditoria();

-- -----------------------------------------------------------------------------
-- Veículos (dados do MDF-e) e motoristas
-- -----------------------------------------------------------------------------
alter table public.frota_veiculos
  add column renavam text check (renavam is null or renavam ~ '^[0-9]{9,11}$'),
  add column tara_kg int check (tara_kg is null or tara_kg between 0 and 999999),
  add column capacidade_kg int check (capacidade_kg is null or capacidade_kg between 0 and 999999),
  add column capacidade_m3 int check (capacidade_m3 is null or capacidade_m3 between 0 and 999),
  add column tipo_rodado text check (tipo_rodado is null or tipo_rodado in ('01', '02', '03', '04', '05', '06')),
  add column tipo_carroceria text check (tipo_carroceria is null or tipo_carroceria in ('00', '01', '02', '03', '04', '05')),
  add column uf_licenciamento char(2) check (uf_licenciamento is null or uf_licenciamento ~ '^[A-Z]{2}$');

create table public.frota_motoristas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 2 and 60),
  cpf text not null check (cpf ~ '^[0-9]{11}$' and app.cpf_valido(cpf)),
  telefone text check (telefone is null or telefone ~ '^[0-9]{10,11}$'),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint frota_motoristas_cpf_uk unique (empresa_id, cpf)
);
create index frota_motoristas_empresa_idx on public.frota_motoristas (empresa_id, nome);
create trigger frota_motoristas_updated_at before update on public.frota_motoristas for each row execute function app.tg_updated_at();
create trigger auditoria_frota_motoristas after insert or update or delete on public.frota_motoristas for each row execute function app.tg_auditoria();
alter table public.frota_motoristas enable row level security;
create policy frota_motoristas_leitura on public.frota_motoristas for select to authenticated
  using ((select app.pode(empresa_id, 'financeiro.ver')) or (select app.pode_mdfe(empresa_id)));
grant select on public.frota_motoristas to authenticated;
grant select, insert, update, delete on public.frota_motoristas to service_role;

-- -----------------------------------------------------------------------------
-- Manifestos e eventos
-- -----------------------------------------------------------------------------
create table public.mdfe_emissoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  ambiente text not null check (ambiente in ('homologacao', 'producao')),
  serie int not null check (serie between 0 and 999),
  numero bigint not null check (numero between 1 and 999999999),
  codigo_numerico text not null check (codigo_numerico ~ '^[0-9]{8}$'),
  situacao text not null default 'na_fila'
    check (situacao in ('na_fila', 'enviando', 'aguardando', 'autorizada', 'rejeitada', 'falha', 'encerrando', 'encerrada', 'cancelando', 'cancelada', 'descartada')),
  pedido jsonb not null check (jsonb_typeof(pedido) = 'object' and pg_column_size(pedido) <= 300000),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and pg_column_size(dados) <= 1000000),
  veiculo_id uuid references public.frota_veiculos(id) on delete set null,
  placa text not null,
  motoristas text not null,
  uf_inicio char(2) not null check (uf_inicio ~ '^[A-Z]{2}$'),
  uf_fim char(2) not null check (uf_fim ~ '^[A-Z]{2}$'),
  municipios_carregamento text not null,
  municipios_descarga text not null,
  qtd_cte int not null check (qtd_cte > 0),
  valor_carga numeric(15, 2) not null check (valor_carga >= 0),
  peso_kg numeric(15, 4) not null check (peso_kg > 0),
  cte_chaves text[] not null default '{}' check (cardinality(cte_chaves) between 1 and 2000),
  emitida_em timestamptz,
  chave text check (chave is null or chave ~ '^[0-9]{6}[0-9A-Z]{12}[0-9]{26}$'),
  xml_assinado text check (xml_assinado is null or length(xml_assinado) <= 2000000),
  protocolo text check (protocolo is null or protocolo ~ '^[0-9]{15}$'),
  autorizada_em timestamptz,
  xml_autorizado text check (xml_autorizado is null or length(xml_autorizado) <= 2100000),
  documento_id uuid references public.documentos(id) on delete set null,
  mensagens jsonb check (mensagens is null or (jsonb_typeof(mensagens) = 'array' and pg_column_size(mensagens) <= 20000)),
  tentativas int not null default 0,
  ultimo_envio_em timestamptz,
  encerrada_em timestamptz,
  cancelada_em timestamptz,
  descartada_em timestamptz,
  pedido_por uuid references public.perfis(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mdfe_emissoes_numero_uk unique (empresa_id, ambiente, serie, numero),
  constraint mdfe_emissoes_autorizada check (
    situacao not in ('autorizada', 'encerrando', 'encerrada', 'cancelando', 'cancelada') or (chave is not null and protocolo is not null and xml_autorizado is not null)
  )
);
create unique index mdfe_emissoes_chave_uk on public.mdfe_emissoes (chave) where chave is not null and situacao not in ('rejeitada', 'descartada');
create index mdfe_emissoes_empresa_idx on public.mdfe_emissoes (empresa_id, created_at desc);
create index mdfe_emissoes_pendentes_idx on public.mdfe_emissoes (situacao) where situacao in ('na_fila', 'enviando', 'aguardando', 'falha', 'encerrando', 'cancelando');
create index mdfe_emissoes_cte_idx on public.mdfe_emissoes using gin (cte_chaves);
create trigger mdfe_emissoes_updated_at before update on public.mdfe_emissoes for each row execute function app.tg_updated_at();

create table public.mdfe_eventos (
  id uuid primary key default gen_random_uuid(),
  emissao_id uuid not null references public.mdfe_emissoes(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  tipo text not null check (tipo in ('encerramento', 'cancelamento', 'inclusao_condutor')),
  sequencia smallint not null check (sequencia between 1 and 99),
  texto text not null check (length(trim(texto)) between 5 and 1000),
  dados jsonb check (dados is null or jsonb_typeof(dados) = 'object'),
  situacao text not null default 'na_fila' check (situacao in ('na_fila', 'enviando', 'registrado', 'rejeitado', 'falha')),
  protocolo text check (protocolo is null or protocolo ~ '^[0-9]{15}$'),
  registrado_em timestamptz,
  xml text check (xml is null or length(xml) <= 200000),
  mensagens jsonb check (mensagens is null or (jsonb_typeof(mensagens) = 'array' and pg_column_size(mensagens) <= 20000)),
  tentativas int not null default 0,
  pedido_por uuid references public.perfis(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mdfe_eventos_seq_uk unique (emissao_id, tipo, sequencia),
  constraint mdfe_eventos_dados check (
    (tipo = 'cancelamento' and dados is null)
    or (tipo = 'encerramento' and dados ? 'codigoMunicipio' and dados ? 'data' and dados ? 'uf')
    or (tipo = 'inclusao_condutor' and dados ? 'cpf' and dados ? 'nome')
  )
);
create index mdfe_eventos_emissao_idx on public.mdfe_eventos (emissao_id, created_at);
create trigger mdfe_eventos_updated_at before update on public.mdfe_eventos for each row execute function app.tg_updated_at();

do $$
declare
  t text;
begin
  foreach t in array array['mdfe_config', 'mdfe_emissoes', 'mdfe_eventos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select app.pode_mdfe(empresa_id)))', t || '_leitura', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Configuração
-- -----------------------------------------------------------------------------
create or replace function public.mdfe_configurar(p_empresa_id uuid, p_dados jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_atual public.mdfe_config;
  v_ambiente text := coalesce(nullif(p_dados ->> 'ambiente', ''), 'homologacao');
  v_ativa boolean := coalesce((p_dados ->> 'ativa')::boolean, false);
  v_aut text := nullif(trim(p_dados ->> 'autorizacao_texto'), '');
  v_emit uuid := nullif(p_dados ->> 'emitente_id', '')::uuid;
  v_rntrc text := nullif(regexp_replace(coalesce(p_dados ->> 'rntrc', ''), '\D', '', 'g'), '');
  v_serie int := coalesce(nullif(p_dados ->> 'serie', '')::int, 1);
  v_prox_h bigint := coalesce(nullif(p_dados ->> 'proximo_numero_homologacao', '')::bigint, 1);
  v_prox_p bigint := coalesce(nullif(p_dados ->> 'proximo_numero_producao', '')::bigint, 1);
  v_seg_nome text := nullif(upper(trim(p_dados ->> 'seguradora_nome')), '');
  v_seg_cnpj text := nullif(upper(regexp_replace(coalesce(p_dados ->> 'seguradora_cnpj', ''), '[^0-9A-Za-z]', '', 'g')), '');
  v_apolice text := nullif(trim(p_dados ->> 'apolice'), '');
  v_rec text := nullif(p_dados ->> 'recebimento_tipo', '');
  v_pix text := nullif(trim(p_dados ->> 'recebimento_pix'), '');
  v_banco text := nullif(regexp_replace(coalesce(p_dados ->> 'recebimento_banco', ''), '\D', '', 'g'), '');
  v_agencia text := nullif(regexp_replace(coalesce(p_dados ->> 'recebimento_agencia', ''), '\D', '', 'g'), '');
  v_ipef text := nullif(upper(regexp_replace(coalesce(p_dados ->> 'recebimento_ipef_cnpj', ''), '[^0-9A-Za-z]', '', 'g')), '');
begin
  perform app.exigir(p_empresa_id, 'cte.configurar');
  if v_prox_h not between 1 and 999999999 or v_prox_p not between 1 and 999999999 then
    raise exception 'Próximo número do MDF-e inválido (1 a 999.999.999).';
  end if;
  if exists (select 1 from public.empresas where id = p_empresa_id and demonstracao) and v_ativa and v_ambiente = 'producao' then
    raise exception 'Empresa de demonstração não emite MDF-e em produção.';
  end if;
  if v_ambiente not in ('homologacao', 'producao') then
    raise exception 'Escolha o ambiente: teste (homologação) ou produção.';
  end if;
  if v_emit is not null and not exists (select 1 from public.nfe_emitentes where id = v_emit and empresa_id = p_empresa_id and ativo) then
    raise exception 'O estabelecimento escolhido não é desta empresa ou está desativado.';
  end if;
  if v_rntrc is not null then
    v_rntrc := lpad(v_rntrc, 8, '0');
    if v_rntrc !~ '^[0-9]{8}$' then
      raise exception 'RNTRC inválido: são 8 números (registro na ANTT).';
    end if;
  end if;
  if v_serie not between 0 and 999 then
    raise exception 'Série do MDF-e inválida (0 a 999).';
  end if;
  if v_seg_cnpj is not null and not app.cnpj_valido(v_seg_cnpj) then
    raise exception 'CNPJ da seguradora inválido.';
  end if;
  if v_seg_nome is not null and length(v_seg_nome) > 30 then
    raise exception 'Nome da seguradora: até 30 letras (abrevie).';
  end if;
  if v_apolice is not null and length(v_apolice) > 20 then
    raise exception 'Número da apólice: até 20 caracteres.';
  end if;
  if v_rec is not null and v_rec not in ('pix', 'banco', 'ipef') then
    raise exception 'Forma de recebimento do frete inválida.';
  end if;
  if v_rec = 'pix' and v_pix is null then
    raise exception 'Informe a chave PIX em que a transportadora recebe o frete.';
  end if;
  if v_rec = 'banco' and (v_banco is null or v_agencia is null or v_banco !~ '^[0-9]{3,5}$' or v_agencia !~ '^[0-9]{1,10}$') then
    raise exception 'Informe o número do banco (3 a 5 números) e da agência em que a transportadora recebe o frete.';
  end if;
  if v_rec = 'ipef' and (v_ipef is null or not app.cnpj_valido(v_ipef)) then
    raise exception 'CNPJ da instituição de pagamento eletrônico do frete (IPEF) inválido.';
  end if;
  select * into v_atual from public.mdfe_config where empresa_id = p_empresa_id;
  if v_ativa then
    if not exists (select 1 from public.certificados_digitais c where c.empresa_id = p_empresa_id and c.revogado_em is null and c.valido_ate > now()) then
      raise exception 'Cadastre o certificado digital A1 da empresa (válido) antes de ligar a emissão.';
    end if;
    if v_emit is null then
      raise exception 'Escolha o estabelecimento (inscrição estadual) que emite o MDF-e.';
    end if;
    if v_rntrc is null then
      raise exception 'Informe o RNTRC da transportadora (registro na ANTT).';
    end if;
    if v_seg_nome is null or v_seg_cnpj is null or v_apolice is null then
      raise exception 'Informe a seguradora da carga (nome e CNPJ) e o número da apólice: o seguro é obrigatório no MDF-e da transportadora.';
    end if;
    if coalesce(v_aut, v_atual.autorizacao_texto) is null then
      raise exception 'Registre como o cliente autorizou o portal a emitir MDF-e com o certificado da empresa.';
    end if;
  end if;
  if v_atual.empresa_id is not null and v_atual.serie <> v_serie
     and exists (select 1 from public.mdfe_emissoes e where e.empresa_id = p_empresa_id and e.serie = v_atual.serie) then
    raise exception 'Já há MDF-e emitido na série %. Para mudar de série, fale com o suporte do portal.', v_atual.serie;
  end if;
  insert into public.mdfe_config as c (
    empresa_id, ativa, ambiente, emitente_id, serie, proximo_numero_homologacao, proximo_numero_producao, rntrc,
    seguradora_nome, seguradora_cnpj, apolice, recebimento_tipo, recebimento_pix, recebimento_banco, recebimento_agencia, recebimento_ipef_cnpj,
    autorizar_escritorio_xml, informacoes_padrao, autorizacao_texto, autorizado_por, autorizado_em, atualizado_por
  ) values (
    p_empresa_id, v_ativa, v_ambiente, v_emit, v_serie, v_prox_h, v_prox_p, v_rntrc,
    v_seg_nome, v_seg_cnpj, v_apolice, v_rec,
    case when v_rec = 'pix' then v_pix end,
    case when v_rec = 'banco' then v_banco end,
    case when v_rec = 'banco' then v_agencia end,
    case when v_rec = 'ipef' then v_ipef end,
    coalesce((p_dados ->> 'autorizar_escritorio_xml')::boolean, true),
    nullif(trim(p_dados ->> 'informacoes_padrao'), ''),
    coalesce(v_aut, v_atual.autorizacao_texto),
    case when v_aut is not null then auth.uid() else v_atual.autorizado_por end,
    case when v_aut is not null then now() else v_atual.autorizado_em end,
    auth.uid()
  )
  on conflict (empresa_id) do update set
    ativa = excluded.ativa,
    ambiente = excluded.ambiente,
    emitente_id = excluded.emitente_id,
    serie = excluded.serie,
    proximo_numero_homologacao = greatest(c.proximo_numero_homologacao, excluded.proximo_numero_homologacao),
    proximo_numero_producao = greatest(c.proximo_numero_producao, excluded.proximo_numero_producao),
    rntrc = excluded.rntrc,
    seguradora_nome = excluded.seguradora_nome,
    seguradora_cnpj = excluded.seguradora_cnpj,
    apolice = excluded.apolice,
    recebimento_tipo = excluded.recebimento_tipo,
    recebimento_pix = excluded.recebimento_pix,
    recebimento_banco = excluded.recebimento_banco,
    recebimento_agencia = excluded.recebimento_agencia,
    recebimento_ipef_cnpj = excluded.recebimento_ipef_cnpj,
    autorizar_escritorio_xml = excluded.autorizar_escritorio_xml,
    informacoes_padrao = excluded.informacoes_padrao,
    autorizacao_texto = excluded.autorizacao_texto,
    autorizado_por = excluded.autorizado_por,
    autorizado_em = excluded.autorizado_em,
    atualizado_por = auth.uid();
end;
$$;

-- -----------------------------------------------------------------------------
-- Cadastros: veículos (com os dados do MDF-e) e motoristas
-- -----------------------------------------------------------------------------
create or replace function public.mdfe_cadastros(p_empresa_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.pode_mdfe(p_empresa_id) then
    perform app.exigir(p_empresa_id, 'cte.emitir');
  end if;
  return jsonb_build_object(
    'veiculos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'placa', v.placa, 'descricao', v.descricao, 'tipo', v.tipo, 'ativo', v.ativo, 'renavam', v.renavam,
        'tara_kg', v.tara_kg, 'capacidade_kg', v.capacidade_kg, 'capacidade_m3', v.capacidade_m3, 'tipo_rodado', v.tipo_rodado,
        'tipo_carroceria', v.tipo_carroceria, 'uf_licenciamento', v.uf_licenciamento) order by v.ativo desc, v.placa)
      from public.frota_veiculos v where v.empresa_id = p_empresa_id), '[]'::jsonb),
    'motoristas', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'nome', m.nome, 'cpf', m.cpf, 'telefone', m.telefone, 'ativo', m.ativo) order by m.ativo desc, m.nome)
      from public.frota_motoristas m where m.empresa_id = p_empresa_id), '[]'::jsonb)
  );
end;
$$;

create or replace function public.mdfe_veiculo_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_placa text := upper(regexp_replace(coalesce(p_dados ->> 'placa', ''), '[^0-9A-Za-z]', '', 'g'));
  v_tipo text := coalesce(nullif(p_dados ->> 'tipo', ''), 'cavalo');
  v_desc text := nullif(trim(p_dados ->> 'descricao'), '');
  v_renavam text := nullif(regexp_replace(coalesce(p_dados ->> 'renavam', ''), '\D', '', 'g'), '');
  v_rodado text := nullif(p_dados ->> 'tipo_rodado', '');
  v_carroceria text := nullif(p_dados ->> 'tipo_carroceria', '');
  v_uf text := nullif(upper(trim(p_dados ->> 'uf_licenciamento')), '');
begin
  if not (app.pode(p_empresa_id, 'cte.emitir') or app.pode(p_empresa_id, 'financeiro.editar')) then
    perform app.exigir(p_empresa_id, 'cte.emitir');
  end if;
  if v_placa !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then
    raise exception 'Placa no formato ABC1D23 ou ABC1234.';
  end if;
  if v_tipo not in ('cavalo', 'truck', 'toco', 'carreta', 'utilitario', 'outro') then
    raise exception 'Tipo de veículo inválido.';
  end if;
  if v_renavam is not null and v_renavam !~ '^[0-9]{9,11}$' then
    raise exception 'RENAVAM inválido (9 a 11 números).';
  end if;
  if v_uf is not null and not exists (select 1 from public.municipios where uf = v_uf) then
    raise exception 'UF de licenciamento inválida.';
  end if;
  if v_tipo = 'carreta' then
    v_rodado := null;
  end if;
  if p_id is not null and not exists (select 1 from public.frota_veiculos where id = p_id and empresa_id = p_empresa_id) then
    raise exception 'Veículo não encontrado.';
  end if;
  if exists (select 1 from public.frota_veiculos where empresa_id = p_empresa_id and placa = v_placa and id is distinct from p_id) then
    raise exception 'Já existe um veículo com esta placa.';
  end if;
  if p_id is null then
    insert into public.frota_veiculos (empresa_id, placa, descricao, tipo, renavam, tara_kg, capacidade_kg, capacidade_m3, tipo_rodado, tipo_carroceria, uf_licenciamento, ativo)
    values (p_empresa_id, v_placa, coalesce(v_desc, v_placa), v_tipo, v_renavam,
            nullif(p_dados ->> 'tara_kg', '')::int, nullif(p_dados ->> 'capacidade_kg', '')::int, nullif(p_dados ->> 'capacidade_m3', '')::int,
            v_rodado, v_carroceria, v_uf, coalesce((p_dados ->> 'ativo')::boolean, true))
    returning id into v_id;
  else
    update public.frota_veiculos
       set placa = v_placa, descricao = coalesce(v_desc, descricao), tipo = v_tipo, renavam = v_renavam,
           tara_kg = nullif(p_dados ->> 'tara_kg', '')::int, capacidade_kg = nullif(p_dados ->> 'capacidade_kg', '')::int,
           capacidade_m3 = nullif(p_dados ->> 'capacidade_m3', '')::int, tipo_rodado = v_rodado, tipo_carroceria = v_carroceria,
           uf_licenciamento = v_uf, ativo = coalesce((p_dados ->> 'ativo')::boolean, ativo)
     where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.frota_motorista_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_cpf text := regexp_replace(coalesce(p_dados ->> 'cpf', ''), '\D', '', 'g');
  v_nome text := upper(trim(regexp_replace(coalesce(p_dados ->> 'nome', ''), '\s+', ' ', 'g')));
  v_fone text := nullif(regexp_replace(coalesce(p_dados ->> 'telefone', ''), '\D', '', 'g'), '');
begin
  if not (app.pode(p_empresa_id, 'cte.emitir') or app.pode(p_empresa_id, 'financeiro.editar')) then
    perform app.exigir(p_empresa_id, 'cte.emitir');
  end if;
  if length(v_nome) not between 2 and 60 then
    raise exception 'Informe o nome do motorista (até 60 letras).';
  end if;
  if v_cpf !~ '^[0-9]{11}$' or not app.cpf_valido(v_cpf) then
    raise exception 'CPF do motorista inválido.';
  end if;
  if v_fone is not null and v_fone !~ '^[0-9]{10,11}$' then
    raise exception 'Telefone com DDD (10 ou 11 números).';
  end if;
  if p_id is not null and not exists (select 1 from public.frota_motoristas where id = p_id and empresa_id = p_empresa_id) then
    raise exception 'Motorista não encontrado.';
  end if;
  if exists (select 1 from public.frota_motoristas where empresa_id = p_empresa_id and cpf = v_cpf and id is distinct from p_id) then
    raise exception 'Já existe um motorista com este CPF.';
  end if;
  insert into public.frota_motoristas as m (id, empresa_id, nome, cpf, telefone, ativo)
  values (coalesce(p_id, gen_random_uuid()), p_empresa_id, v_nome, v_cpf, v_fone, coalesce((p_dados ->> 'ativo')::boolean, true))
  on conflict (id) do update set nome = excluded.nome, cpf = excluded.cpf, telefone = excluded.telefone, ativo = excluded.ativo
  returning m.id into v_id;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Montagem dos dados do MDF-e (tudo o que o XML precisa, já conferido)
-- -----------------------------------------------------------------------------
create or replace function app.mdfe_montar_dados(p_empresa_id uuid, p_dados jsonb, p_ignorar uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cfg public.mdfe_config;
  v_emp public.empresas;
  v_emi public.nfe_emitentes;
  v_esc public.escritorio;
  v_uf_emi text;
  v_mun_emi text;
  v_ids uuid[];
  v_qtd int;
  v_ctes public.cte_emissoes[];
  c public.cte_emissoes;
  v_ufs_ini text[];
  v_ufs_fim text[];
  v_uf_ini text;
  v_uf_fim text;
  v_carrega jsonb;
  v_descarga jsonb;
  v_contratantes jsonb := '[]'::jsonb;
  v_toma jsonb;
  v_docs text[] := '{}';
  v_chaves text[];
  v_percurso text[];
  v_ant text;
  u text;
  v_veic public.frota_veiculos;
  v_reb public.frota_veiculos;
  v_rebs jsonb := '[]'::jsonb;
  v_reb_ids uuid[];
  v_mot_ids uuid[];
  v_conds jsonb;
  v_tp_carga text := coalesce(nullif(p_dados #>> '{carga,tipo}', ''), '05');
  v_produto text := nullif(upper(trim(p_dados #>> '{carga,produto}')), '');
  v_ncm text := nullif(regexp_replace(coalesce(p_dados #>> '{carga,ncm}', ''), '\D', '', 'g'), '');
  v_lotacao jsonb;
  v_cep_c text;
  v_cep_d text;
  v_pag jsonb;
  v_forma text := coalesce(nullif(p_dados #>> '{pagamento,forma}', ''), 'vista');
  v_venc date;
  v_banco jsonb;
  v_valor numeric;
  v_valor_inf numeric := nullif(p_dados ->> 'valor_carga', '')::numeric;
  v_peso numeric;
  v_aver text[];
  v_inicio text := nullif(trim(p_dados ->> 'inicio_viagem'), '');
  v_obs text;
  v_rodado text;
begin
  select * into v_cfg from public.mdfe_config where empresa_id = p_empresa_id;
  select * into v_emp from public.empresas where id = p_empresa_id;
  if v_cfg.empresa_id is null or v_cfg.emitente_id is null or v_cfg.rntrc is null then
    raise exception 'A emissão de MDF-e desta empresa ainda não foi configurada pelo escritório (estabelecimento e RNTRC).';
  end if;
  if v_cfg.seguradora_nome is null or v_cfg.seguradora_cnpj is null or v_cfg.apolice is null then
    raise exception 'Falta a seguradora da carga e a apólice na configuração do MDF-e. Fale com o escritório.';
  end if;
  select * into v_emi from public.nfe_emitentes where id = v_cfg.emitente_id and ativo;
  if v_emi.id is null then
    raise exception 'O estabelecimento que emite o MDF-e está desativado. Fale com o escritório.';
  end if;
  select uf, nome into v_uf_emi, v_mun_emi from public.municipios where ibge = v_emi.municipio_ibge;

  -- CT-e da viagem: autorizados, desta empresa e do mesmo ambiente (teste ou produção)
  if jsonb_typeof(coalesce(p_dados -> 'cte_ids', '[]'::jsonb)) <> 'array' then
    raise exception 'Escolha os CT-e da viagem.';
  end if;
  select coalesce(array_agg(distinct x::uuid), '{}') into v_ids from jsonb_array_elements_text(p_dados -> 'cte_ids') x where x ~* '^[0-9a-f-]{36}$';
  v_qtd := cardinality(v_ids);
  if v_qtd = 0 then
    raise exception 'Escolha ao menos um CT-e autorizado para o MDF-e.';
  end if;
  if v_qtd > 500 then
    raise exception 'No máximo 500 CT-e por MDF-e.';
  end if;
  select array_agg(e order by e.numero) into v_ctes from public.cte_emissoes e
   where e.id = any(v_ids) and e.empresa_id = p_empresa_id and e.situacao = 'autorizada' and e.ambiente = v_cfg.ambiente;
  if coalesce(cardinality(v_ctes), 0) <> v_qtd then
    raise exception 'Há CT-e que não está autorizado (ou é de % e o MDF-e é de %). Escolha só CT-e autorizados do mesmo ambiente.',
      case v_cfg.ambiente when 'producao' then 'teste' else 'produção' end, case v_cfg.ambiente when 'producao' then 'produção' else 'teste' end;
  end if;
  select array_agg(e.chave) into v_chaves from unnest(v_ctes) e;
  if exists (
    select 1 from public.mdfe_emissoes m
     where m.empresa_id = p_empresa_id and m.cte_chaves && v_chaves and m.id is distinct from p_ignorar
       and m.situacao in ('na_fila', 'enviando', 'aguardando', 'falha', 'autorizada', 'encerrando', 'cancelando')
  ) then
    raise exception 'Um destes CT-e já está em outro MDF-e em aberto. Encerre ou cancele aquele MDF-e antes.';
  end if;

  -- Carregamento e descarga: um estado de carregamento e um de descarga por MDF-e
  select array_agg(distinct e.uf_inicio), array_agg(distinct e.uf_fim) into v_ufs_ini, v_ufs_fim from unnest(v_ctes) e;
  if cardinality(v_ufs_ini) > 1 then
    raise exception 'Os CT-e começam em estados diferentes (%). O MDF-e tem um só estado de carregamento: faça um MDF-e para cada.', array_to_string(v_ufs_ini, ', ');
  end if;
  if cardinality(v_ufs_fim) > 1 then
    raise exception 'Os CT-e terminam em estados diferentes (%). Faça um MDF-e para cada estado de descarga.', array_to_string(v_ufs_fim, ', ');
  end if;
  v_uf_ini := v_ufs_ini[1];
  v_uf_fim := v_ufs_fim[1];
  select jsonb_agg(distinct jsonb_build_object('codigoMunicipio', e.dados #>> '{inicio,codigoMunicipio}', 'municipio', e.dados #>> '{inicio,municipio}'))
    into v_carrega from unnest(v_ctes) e;
  if jsonb_array_length(v_carrega) > 50 then
    raise exception 'No máximo 50 municípios de carregamento por MDF-e.';
  end if;
  select jsonb_agg(jsonb_build_object('codigoMunicipio', d.cod, 'municipio', d.mun, 'ctes', d.chaves) order by d.mun)
    into v_descarga
    from (select e.dados #>> '{fim,codigoMunicipio}' as cod, min(e.dados #>> '{fim,municipio}') as mun, jsonb_agg(e.chave order by e.numero) as chaves
            from unnest(v_ctes) e group by 1) d;

  -- Percurso: estados entre o carregamento e a descarga, na ordem da viagem, pelas divisas
  select coalesce(array_agg(upper(trim(x)) order by o), '{}') into v_percurso
    from jsonb_array_elements_text(coalesce(p_dados -> 'percurso', '[]'::jsonb)) with ordinality as t(x, o) where trim(x) <> '';
  if cardinality(v_percurso) > 25 then
    raise exception 'No máximo 25 estados de percurso.';
  end if;
  if exists (select 1 from unnest(v_percurso) p where p !~ '^[A-Z]{2}$' or cardinality(app.uf_divisas(p)) = 0) then
    raise exception 'Estado do percurso inválido.';
  end if;
  if v_uf_ini <> v_uf_fim then
    v_ant := v_uf_ini;
    foreach u in array v_percurso || v_uf_fim loop
      if not (u = any(app.uf_divisas(v_ant))) then
        if cardinality(v_percurso) = 0 then
          raise exception 'Informe os estados do percurso entre % e % (na ordem da viagem).', v_uf_ini, v_uf_fim;
        end if;
        raise exception 'Percurso inválido: % não faz divisa com %. Informe os estados na ordem da viagem.', u, v_ant;
      end if;
      v_ant := u;
    end loop;
  elsif cardinality(v_percurso) > 0 then
    raise exception 'O carregamento e a descarga são em %: não informe percurso por outros estados.', v_uf_ini;
  end if;

  -- Veículo de tração, carretas e motoristas (frota própria)
  select * into v_veic from public.frota_veiculos where id = nullif(p_dados ->> 'veiculo_id', '')::uuid and empresa_id = p_empresa_id and ativo;
  if v_veic.id is null then
    raise exception 'Escolha o caminhão (veículo de tração).';
  end if;
  if v_veic.tipo = 'carreta' then
    raise exception 'A placa % é de carreta: escolha o caminhão (cavalo, truck ou toco) como veículo de tração.', v_veic.placa;
  end if;
  v_rodado := coalesce(v_veic.tipo_rodado, case v_veic.tipo when 'cavalo' then '03' when 'truck' then '01' when 'toco' then '02' when 'utilitario' then '05' else '06' end);
  if v_veic.tara_kg is null or coalesce(v_veic.tipo_carroceria, case when v_veic.tipo = 'cavalo' then '00' end) is null then
    raise exception 'Complete os dados do caminhão % para o MDF-e: tara (kg) e tipo de carroceria.', v_veic.placa;
  end if;
  select coalesce(array_agg(distinct x::uuid), '{}') into v_reb_ids from jsonb_array_elements_text(coalesce(p_dados -> 'reboque_ids', '[]'::jsonb)) x where x ~* '^[0-9a-f-]{36}$';
  if cardinality(v_reb_ids) > 3 then
    raise exception 'No máximo 3 carretas (reboques) por MDF-e.';
  end if;
  if v_veic.id = any(v_reb_ids) then
    raise exception 'O caminhão não pode ser também carreta no mesmo MDF-e.';
  end if;
  for v_reb in select * from public.frota_veiculos where id = any(v_reb_ids) and empresa_id = p_empresa_id and ativo order by placa loop
    if v_reb.tara_kg is null or v_reb.capacidade_kg is null or v_reb.tipo_carroceria is null then
      raise exception 'Complete os dados da carreta % para o MDF-e: tara, capacidade (kg) e tipo de carroceria.', v_reb.placa;
    end if;
    v_rebs := v_rebs || jsonb_build_array(jsonb_build_object(
      'placa', v_reb.placa, 'renavam', v_reb.renavam, 'taraKg', v_reb.tara_kg, 'capacidadeKg', v_reb.capacidade_kg,
      'capacidadeM3', v_reb.capacidade_m3, 'tipoCarroceria', v_reb.tipo_carroceria, 'uf', v_reb.uf_licenciamento));
  end loop;
  if jsonb_array_length(v_rebs) <> cardinality(v_reb_ids) then
    raise exception 'Carreta não encontrada ou desativada.';
  end if;
  select coalesce(array_agg(distinct x::uuid), '{}') into v_mot_ids from jsonb_array_elements_text(coalesce(p_dados -> 'motorista_ids', '[]'::jsonb)) x where x ~* '^[0-9a-f-]{36}$';
  if cardinality(v_mot_ids) not between 1 and 10 then
    raise exception 'Escolha o motorista (de 1 a 10).';
  end if;
  select jsonb_agg(jsonb_build_object('nome', m.nome, 'cpf', m.cpf) order by m.nome) into v_conds
    from public.frota_motoristas m where m.id = any(v_mot_ids) and m.empresa_id = p_empresa_id and m.ativo;
  if coalesce(jsonb_array_length(v_conds), 0) <> cardinality(v_mot_ids) then
    raise exception 'Motorista não encontrado ou desativado.';
  end if;

  -- Contratantes (tomadores dos CT-e), valores e peso
  foreach c in array v_ctes loop
    v_toma := case (c.dados #>> '{tomador,papel}')::int
      when 0 then c.dados -> 'remetente'
      when 3 then c.dados -> 'destinatario'
      else c.dados #> '{tomador,participante}' end;
    if v_toma is null or v_toma ->> 'documento' is null then
      raise exception 'O CT-e nº % não traz o tomador do serviço.', c.numero;
    end if;
    if not ((v_toma ->> 'documento') = any(v_docs)) then
      v_docs := v_docs || (v_toma ->> 'documento');
      v_contratantes := v_contratantes || jsonb_build_array(jsonb_build_object('tipo', v_toma ->> 'tipo', 'documento', v_toma ->> 'documento', 'nome', v_toma ->> 'nome'));
    end if;
  end loop;
  select sum(e.valor_carga), sum(e.peso_kg) into v_valor, v_peso from unnest(v_ctes) e;
  if exists (select 1 from unnest(v_ctes) e where e.valor_carga is null) then
    if v_valor_inf is null then
      raise exception 'Há CT-e sem o valor da carga: informe o valor total da carga do MDF-e.';
    end if;
  end if;
  if v_valor_inf is not null then
    if v_valor_inf < 0 or v_valor_inf <> round(v_valor_inf, 2) or v_valor_inf >= 10000000000000 then
      raise exception 'Valor total da carga inválido.';
    end if;
    v_valor := v_valor_inf;
  end if;
  if v_peso is null or v_peso <= 0 then
    raise exception 'Os CT-e não têm o peso da carga.';
  end if;

  -- Produto predominante (e carga lotação: um só CT-e)
  if v_tp_carga !~ '^(0[1-9]|1[0-2])$' then
    raise exception 'Escolha o tipo de carga.';
  end if;
  v_produto := coalesce(v_produto, upper(v_ctes[1].dados #>> '{carga,produto}'));
  if v_produto is null or length(v_produto) > 120 then
    raise exception 'Informe o produto predominante da carga (até 120 letras).';
  end if;
  if v_ncm is not null and v_ncm !~ '^([0-9]{2}|[0-9]{8})$' then
    raise exception 'NCM do produto inválido (8 números).';
  end if;
  if v_qtd = 1 then
    if v_ncm is null or length(v_ncm) <> 8 then
      raise exception 'Carga lotação (um só CT-e): informe o NCM do produto (8 números).';
    end if;
    v_cep_c := coalesce(nullif(regexp_replace(coalesce(p_dados ->> 'cep_carregamento', ''), '\D', '', 'g'), ''), v_ctes[1].dados #>> '{remetente,endereco,cep}');
    v_cep_d := coalesce(nullif(regexp_replace(coalesce(p_dados ->> 'cep_descarga', ''), '\D', '', 'g'), ''), v_ctes[1].dados #>> '{destinatario,endereco,cep}');
    if coalesce(v_cep_c, '') !~ '^[0-9]{8}$' or coalesce(v_cep_d, '') !~ '^[0-9]{8}$' then
      raise exception 'Carga lotação: informe o CEP do local de carregamento e o de descarga.';
    end if;
    v_lotacao := jsonb_build_object('cepCarregamento', v_cep_c, 'cepDescarga', v_cep_d);

    -- Pagamento do frete (obrigatório na carga lotação desde a NT 2025.001)
    if v_forma not in ('vista', 'prazo') then
      raise exception 'Escolha se o frete é pago à vista ou a prazo.';
    end if;
    if v_forma = 'prazo' then
      v_venc := nullif(p_dados #>> '{pagamento,vencimento}', '')::date;
      if v_venc is null or v_venc < (now() at time zone 'America/Sao_Paulo')::date then
        raise exception 'Frete a prazo: informe o vencimento (hoje ou depois).';
      end if;
    end if;
    v_banco := case v_cfg.recebimento_tipo
      when 'pix' then jsonb_build_object('tipo', 'pix', 'pix', v_cfg.recebimento_pix)
      when 'banco' then jsonb_build_object('tipo', 'banco', 'banco', v_cfg.recebimento_banco, 'agencia', v_cfg.recebimento_agencia)
      when 'ipef' then jsonb_build_object('tipo', 'ipef', 'cnpj', v_cfg.recebimento_ipef_cnpj) end;
    if v_banco is null then
      raise exception 'Carga lotação: falta na configuração do MDF-e como a transportadora recebe o frete (PIX ou banco). Fale com o escritório.';
    end if;
    v_pag := jsonb_build_object(
      'responsavel', v_contratantes -> 0,
      'valor', round(v_ctes[1].valor_total, 2)::text,
      'forma', v_forma,
      'vencimento', v_venc,
      'banco', v_banco);
  end if;

  -- Seguro: averbações (uma por CT-e, em regra)
  select coalesce(array_agg(distinct trim(x)), '{}') into v_aver
    from jsonb_array_elements_text(coalesce(p_dados -> 'averbacoes', '[]'::jsonb)) x where trim(x) <> '';
  if cardinality(v_aver) = 0 then
    raise exception 'Informe o número da averbação do seguro da carga (a seguradora fornece ao averbar o CT-e).';
  end if;
  if cardinality(v_aver) > 500 or exists (select 1 from unnest(v_aver) a where length(a) > 40) then
    raise exception 'Número de averbação inválido (até 40 caracteres cada).';
  end if;

  if v_inicio is not null and v_inicio !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' then
    raise exception 'Data e hora do início da viagem inválidas.';
  end if;

  select * into v_esc from public.escritorio where id = 1;
  v_obs := nullif(concat_ws(' ', nullif(trim(v_cfg.informacoes_padrao), ''), nullif(trim(p_dados ->> 'observacoes'), '')), '');

  return jsonb_build_object(
    'emitente', jsonb_build_object(
      'tipo', case when v_emp.tipo_pessoa = 'PF' then 'cpf' else 'cnpj' end,
      'documento', v_emp.documento, 'nome', v_emp.razao_social, 'fantasia', v_emp.nome_fantasia,
      'inscricaoEstadual', v_emi.inscricao_estadual,
      'endereco', jsonb_build_object('logradouro', v_emi.logradouro, 'numero', v_emi.numero, 'complemento', v_emi.complemento, 'bairro', v_emi.bairro,
                                     'codigoMunicipio', v_emi.municipio_ibge, 'municipio', v_mun_emi, 'uf', v_uf_emi, 'cep', v_emi.cep, 'telefone', v_emi.telefone)),
    'rntrc', v_cfg.rntrc,
    'ufInicio', v_uf_ini,
    'ufFim', v_uf_fim,
    'carregamento', v_carrega,
    'percurso', to_jsonb(v_percurso),
    'inicioViagem', v_inicio,
    'descarga', v_descarga,
    'contratantes', v_contratantes,
    'pagamento', v_pag,
    'veiculo', jsonb_build_object(
      'placa', v_veic.placa, 'renavam', v_veic.renavam, 'taraKg', v_veic.tara_kg, 'capacidadeKg', v_veic.capacidade_kg, 'capacidadeM3', v_veic.capacidade_m3,
      'tipoRodado', v_rodado, 'tipoCarroceria', coalesce(v_veic.tipo_carroceria, '00'), 'uf', v_veic.uf_licenciamento),
    'reboques', v_rebs,
    'condutores', v_conds,
    'seguro', jsonb_build_object('seguradora', jsonb_build_object('nome', v_cfg.seguradora_nome, 'cnpj', v_cfg.seguradora_cnpj),
                                 'apolice', v_cfg.apolice, 'averbacoes', to_jsonb(v_aver)),
    'produto', jsonb_build_object('tipoCarga', v_tp_carga, 'descricao', v_produto, 'ncm', v_ncm, 'lotacao', v_lotacao),
    'totais', jsonb_build_object('qtdCte', v_qtd, 'valorCarga', round(v_valor, 2)::text,
                                 'pesoKg', trim(trailing '.' from trim(trailing '0' from to_char(v_peso, 'FM99999999990.0000')))),
    'observacoes', v_obs,
    'responsavelTecnico', case when v_esc.cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$' and v_esc.email is not null and regexp_replace(coalesce(v_esc.telefone, ''), '\D', '', 'g') ~ '^[0-9]{6,14}$'
      then jsonb_build_object('cnpj', v_esc.cnpj, 'contato', v_esc.razao_social, 'email', v_esc.email, 'telefone', regexp_replace(v_esc.telefone, '\D', '', 'g')) end,
    'autorizadosXml', case when v_cfg.autorizar_escritorio_xml and v_esc.cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$' then jsonb_build_array(v_esc.cnpj) else '[]'::jsonb end,
    '_resumo', jsonb_build_object(
      'placa', v_veic.placa,
      'motoristas', (select string_agg(x ->> 'nome', ', ') from jsonb_array_elements(v_conds) x),
      'uf_inicio', v_uf_ini, 'uf_fim', v_uf_fim,
      'municipios_carregamento', (select string_agg(x ->> 'municipio', ', ' order by x ->> 'municipio') from jsonb_array_elements(v_carrega) x),
      'municipios_descarga', (select string_agg(x ->> 'municipio', ', ') from jsonb_array_elements(v_descarga) x),
      'qtd_cte', v_qtd, 'valor_carga', round(v_valor, 2), 'peso_kg', v_peso, 'cte_chaves', to_jsonb(v_chaves),
      'veiculo_id', v_veic.id)
  );
end;
$$;

create or replace function public.mdfe_previa(p_empresa_id uuid, p_dados jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.exigir(p_empresa_id, 'cte.emitir');
  return app.mdfe_montar_dados(p_empresa_id, p_dados, nullif(p_dados ->> 'corrigir_id', '')::uuid);
end;
$$;

create or replace function public.mdfe_emitir(p_empresa_id uuid, p_dados jsonb, p_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg public.mdfe_config;
  v_ant public.mdfe_emissoes;
  v_dados jsonb;
  v_r jsonb;
  v_numero bigint;
  v_cmdf text;
  v_id uuid;
  v_chaves text[];
  v_pedido jsonb := p_dados - 'corrigir_id';
begin
  perform app.exigir(p_empresa_id, 'cte.emitir');
  select * into v_cfg from public.mdfe_config where empresa_id = p_empresa_id for update;
  if v_cfg.empresa_id is null or not v_cfg.ativa then
    raise exception 'A emissão de MDF-e desta empresa ainda não foi ligada pelo escritório.';
  end if;
  if not exists (select 1 from public.certificados_digitais c where c.empresa_id = p_empresa_id and c.revogado_em is null and c.valido_ate > now()) then
    raise exception 'O certificado digital da empresa venceu ou foi removido. Fale com o escritório.';
  end if;
  v_dados := app.mdfe_montar_dados(p_empresa_id, v_pedido, p_id);
  v_r := v_dados -> '_resumo';
  v_dados := v_dados - '_resumo';
  select array_agg(x) into v_chaves from jsonb_array_elements_text(v_r -> 'cte_chaves') x;

  if p_id is not null then
    select * into v_ant from public.mdfe_emissoes where id = p_id and empresa_id = p_empresa_id for update;
    if v_ant.id is null then
      raise exception 'MDF-e não encontrado.';
    end if;
    if v_ant.situacao <> 'rejeitada' then
      raise exception 'Só um MDF-e rejeitado pode ser corrigido e enviado de novo.';
    end if;
    update public.mdfe_emissoes
       set situacao = 'na_fila', pedido = v_pedido, dados = v_dados, veiculo_id = (v_r ->> 'veiculo_id')::uuid, placa = v_r ->> 'placa',
           motoristas = v_r ->> 'motoristas', uf_inicio = v_r ->> 'uf_inicio', uf_fim = v_r ->> 'uf_fim',
           municipios_carregamento = v_r ->> 'municipios_carregamento', municipios_descarga = v_r ->> 'municipios_descarga',
           qtd_cte = (v_r ->> 'qtd_cte')::int, valor_carga = (v_r ->> 'valor_carga')::numeric, peso_kg = (v_r ->> 'peso_kg')::numeric, cte_chaves = v_chaves,
           emitida_em = null, chave = null, xml_assinado = null, mensagens = null, tentativas = 0
     where id = p_id;
    perform app.enfileirar('emitir_mdfe', jsonb_build_object('emissao_id', p_id), p_empresa_id,
                           'mdfe:' || p_id::text || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'), now(), 5);
    return jsonb_build_object('id', p_id, 'numero', v_ant.numero, 'serie', v_ant.serie, 'ambiente', v_ant.ambiente);
  end if;

  if (select count(*) from public.mdfe_emissoes e where e.empresa_id = p_empresa_id and e.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'Limite de 60 MDF-e por hora atingido. Aguarde um pouco ou fale com o escritório.';
  end if;
  if v_cfg.ambiente = 'producao' then
    v_numero := v_cfg.proximo_numero_producao;
    update public.mdfe_config set proximo_numero_producao = v_numero + 1 where empresa_id = p_empresa_id;
  else
    v_numero := v_cfg.proximo_numero_homologacao;
    update public.mdfe_config set proximo_numero_homologacao = v_numero + 1 where empresa_id = p_empresa_id;
  end if;
  loop
    v_cmdf := lpad((10000000 + floor(random() * 90000000))::bigint::text, 8, '0');
    exit when v_cmdf <> lpad(v_numero::text, 8, '0') and v_cmdf !~ '^(\d)\1{7}$';
  end loop;

  insert into public.mdfe_emissoes (
    empresa_id, ambiente, serie, numero, codigo_numerico, pedido, dados, veiculo_id, placa, motoristas, uf_inicio, uf_fim,
    municipios_carregamento, municipios_descarga, qtd_cte, valor_carga, peso_kg, cte_chaves
  ) values (
    p_empresa_id, v_cfg.ambiente, v_cfg.serie, v_numero, v_cmdf, v_pedido, v_dados, (v_r ->> 'veiculo_id')::uuid, v_r ->> 'placa', v_r ->> 'motoristas',
    v_r ->> 'uf_inicio', v_r ->> 'uf_fim', v_r ->> 'municipios_carregamento', v_r ->> 'municipios_descarga',
    (v_r ->> 'qtd_cte')::int, (v_r ->> 'valor_carga')::numeric, (v_r ->> 'peso_kg')::numeric, v_chaves
  ) returning id into v_id;

  perform app.enfileirar('emitir_mdfe', jsonb_build_object('emissao_id', v_id), p_empresa_id, 'mdfe:' || v_id::text, now(), 5);
  return jsonb_build_object('id', v_id, 'numero', v_numero, 'serie', v_cfg.serie, 'ambiente', v_cfg.ambiente);
end;
$$;

create or replace function public.mdfe_tentar_de_novo(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.mdfe_emissoes;
begin
  select * into v from public.mdfe_emissoes where id = p_id;
  if v.id is null then
    raise exception 'MDF-e não encontrado.';
  end if;
  perform app.exigir(v.empresa_id, 'cte.emitir');
  if v.situacao not in ('falha', 'aguardando') then
    raise exception 'Só um MDF-e que ficou sem resposta pode ser enviado de novo.';
  end if;
  update public.mdfe_emissoes set situacao = 'na_fila' where id = p_id;
  perform app.enfileirar('emitir_mdfe', jsonb_build_object('emissao_id', p_id), v.empresa_id,
                         'mdfe:' || p_id::text || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISSUS'), now(), 5);
end;
$$;

create or replace function public.mdfe_descartar(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.mdfe_emissoes;
begin
  select * into v from public.mdfe_emissoes where id = p_id for update;
  if v.id is null then
    raise exception 'MDF-e não encontrado.';
  end if;
  perform app.exigir(v.empresa_id, 'cte.emitir');
  if v.situacao <> 'rejeitada' then
    raise exception 'Só um MDF-e rejeitado pode ser descartado.';
  end if;
  update public.mdfe_emissoes set situacao = 'descartada', descartada_em = now() where id = p_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Eventos: encerramento, cancelamento e inclusão de motorista
-- -----------------------------------------------------------------------------
create or replace function app.mdfe_exigir_certificado(p_empresa_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.certificados_digitais c where c.empresa_id = p_empresa_id and c.revogado_em is null and c.valido_ate > now()) then
    raise exception 'O certificado digital da empresa venceu ou foi removido. Fale com o escritório.';
  end if;
end;
$$;


create or replace function public.mdfe_encerrar(p_id uuid, p_dados jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.mdfe_emissoes;
  v_ev uuid;
  v_mun text;
  v_nome text;
  v_uf text;
  v_data date := coalesce(nullif(p_dados ->> 'data', '')::date, (now() at time zone 'America/Sao_Paulo')::date);
begin
  select * into v from public.mdfe_emissoes where id = p_id for update;
  if v.id is null then
    raise exception 'MDF-e não encontrado.';
  end if;
  perform app.exigir(v.empresa_id, 'cte.emitir');
  if v.situacao <> 'autorizada' then
    raise exception 'Só um MDF-e autorizado (e não encerrado nem cancelado) pode ser encerrado.';
  end if;
  if exists (select 1 from public.mdfe_eventos where emissao_id = p_id and situacao in ('na_fila', 'enviando')) then
    raise exception 'Há um evento deste MDF-e sendo enviado. Aguarde o retorno.';
  end if;
  perform app.mdfe_exigir_certificado(v.empresa_id);
  v_mun := coalesce(nullif(p_dados ->> 'municipio_ibge', ''), v.dados #>> '{descarga,0,codigoMunicipio}');
  select nome, uf into v_nome, v_uf from public.municipios where ibge = v_mun;
  if v_uf is null then
    raise exception 'Escolha o município onde a viagem terminou.';
  end if;
  if v_data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data do encerramento não pode ser no futuro.';
  end if;
  if v_data < (v.autorizada_em at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data do encerramento não pode ser anterior à autorização do MDF-e.';
  end if;
  delete from public.mdfe_eventos where emissao_id = p_id and tipo = 'encerramento' and situacao in ('rejeitado', 'falha');
  insert into public.mdfe_eventos (emissao_id, empresa_id, tipo, sequencia, texto, dados)
  values (p_id, v.empresa_id, 'encerramento', 1, 'Encerramento em ' || v_nome || '/' || v_uf || ' em ' || to_char(v_data, 'DD/MM/YYYY') || '.',
          jsonb_build_object('codigoMunicipio', v_mun, 'municipio', v_nome, 'uf', v_uf, 'data', v_data))
  returning id into v_ev;
  update public.mdfe_emissoes set situacao = 'encerrando', mensagens = null where id = p_id;
  perform app.enfileirar('evento_mdfe', jsonb_build_object('evento_id', v_ev), v.empresa_id, 'mdfe-evento:' || v_ev::text, now(), 5);
end;
$$;

create or replace function public.mdfe_cancelar(p_id uuid, p_justificativa text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.mdfe_emissoes;
  v_ev uuid;
begin
  select * into v from public.mdfe_emissoes where id = p_id for update;
  if v.id is null then
    raise exception 'MDF-e não encontrado.';
  end if;
  perform app.exigir(v.empresa_id, 'cte.emitir');
  if v.situacao <> 'autorizada' then
    raise exception 'Só um MDF-e autorizado (e não encerrado) pode ser cancelado.';
  end if;
  if v.autorizada_em < now() - interval '24 hours' then
    raise exception 'O MDF-e foi autorizado há mais de 24 horas: não pode mais ser cancelado. Encerre o MDF-e.';
  end if;
  if length(trim(coalesce(p_justificativa, ''))) not between 15 and 255 then
    raise exception 'Explique o motivo do cancelamento (de 15 a 255 caracteres).';
  end if;
  if exists (select 1 from public.mdfe_eventos where emissao_id = p_id and situacao in ('na_fila', 'enviando')) then
    raise exception 'Há um evento deste MDF-e sendo enviado. Aguarde o retorno.';
  end if;
  perform app.mdfe_exigir_certificado(v.empresa_id);
  delete from public.mdfe_eventos where emissao_id = p_id and tipo = 'cancelamento' and situacao in ('rejeitado', 'falha');
  insert into public.mdfe_eventos (emissao_id, empresa_id, tipo, sequencia, texto) values (p_id, v.empresa_id, 'cancelamento', 1, trim(p_justificativa))
  returning id into v_ev;
  update public.mdfe_emissoes set situacao = 'cancelando', mensagens = null where id = p_id;
  perform app.enfileirar('evento_mdfe', jsonb_build_object('evento_id', v_ev), v.empresa_id, 'mdfe-evento:' || v_ev::text, now(), 5);
end;
$$;

create or replace function public.mdfe_incluir_condutor(p_id uuid, p_motorista_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.mdfe_emissoes;
  m public.frota_motoristas;
  v_seq smallint;
  v_ev uuid;
begin
  select * into v from public.mdfe_emissoes where id = p_id for update;
  if v.id is null then
    raise exception 'MDF-e não encontrado.';
  end if;
  perform app.exigir(v.empresa_id, 'cte.emitir');
  if v.situacao <> 'autorizada' then
    raise exception 'Só dá para incluir motorista em MDF-e autorizado (e não encerrado nem cancelado).';
  end if;
  select * into m from public.frota_motoristas where id = p_motorista_id and empresa_id = v.empresa_id and ativo;
  if m.id is null then
    raise exception 'Motorista não encontrado ou desativado.';
  end if;
  if exists (select 1 from jsonb_array_elements(v.dados -> 'condutores') x where x ->> 'cpf' = m.cpf)
     or exists (select 1 from public.mdfe_eventos e where e.emissao_id = p_id and e.tipo = 'inclusao_condutor' and e.situacao <> 'rejeitado' and e.dados ->> 'cpf' = m.cpf) then
    raise exception '% já é motorista deste MDF-e.', m.nome;
  end if;
  if exists (select 1 from public.mdfe_eventos where emissao_id = p_id and situacao in ('na_fila', 'enviando')) then
    raise exception 'Há um evento deste MDF-e sendo enviado. Aguarde o retorno.';
  end if;
  perform app.mdfe_exigir_certificado(v.empresa_id);
  delete from public.mdfe_eventos where emissao_id = p_id and tipo = 'inclusao_condutor' and situacao in ('rejeitado', 'falha');
  select coalesce(max(sequencia), 0) + 1 into v_seq from public.mdfe_eventos where emissao_id = p_id and tipo = 'inclusao_condutor';
  if v_seq > 99 then
    raise exception 'O MDF-e já tem o máximo de inclusões de motorista.';
  end if;
  insert into public.mdfe_eventos (emissao_id, empresa_id, tipo, sequencia, texto, dados)
  values (p_id, v.empresa_id, 'inclusao_condutor', v_seq, 'Inclusão do motorista ' || m.nome || '.', jsonb_build_object('nome', m.nome, 'cpf', m.cpf))
  returning id into v_ev;
  perform app.enfileirar('evento_mdfe', jsonb_build_object('evento_id', v_ev), v.empresa_id, 'mdfe-evento:' || v_ev::text, now(), 5);
end;
$$;

create or replace function public.mdfe_avisar(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.mdfe_emissoes;
  v_link text;
  v_titulo text;
  v_corpo text;
  v_rej text;
begin
  select * into v from public.mdfe_emissoes where id = p_id;
  if v.id is null then
    return;
  end if;
  v_link := '/e/' || v.empresa_id::text || '/mdfe/' || v.id::text;
  select tipo into v_rej from public.mdfe_eventos where emissao_id = p_id and situacao = 'rejeitado' and tipo in ('encerramento', 'cancelamento')
   order by updated_at desc limit 1;
  if v.situacao = 'rejeitada' then
    v_titulo := 'MDF-e não emitido';
    v_corpo := 'A SEFAZ recusou o MDF-e da placa ' || v.placa || '. Veja o motivo, corrija e envie de novo.';
  elsif v.situacao = 'falha' then
    v_titulo := 'MDF-e sem resposta da SEFAZ';
    v_corpo := 'A SEFAZ não respondeu. O portal tenta de novo; se continuar, fale com o escritório.';
  elsif v.situacao = 'encerrada' then
    v_titulo := 'MDF-e encerrado';
    v_corpo := 'O encerramento do MDF-e ' || v.numero || ' (placa ' || v.placa || ') foi registrado na SEFAZ.';
  elsif v.situacao = 'cancelada' then
    v_titulo := 'MDF-e cancelado';
    v_corpo := 'O cancelamento do MDF-e ' || v.numero || ' foi registrado na SEFAZ.';
  elsif v.situacao = 'autorizada' and v_rej is not null then
    v_titulo := case v_rej when 'encerramento' then 'Encerramento do MDF-e não aceito' else 'Cancelamento do MDF-e não aceito' end;
    v_corpo := 'A SEFAZ não aceitou o ' || v_rej || ' do MDF-e ' || v.numero || '. Veja o motivo.';
  else
    return;
  end if;
  perform app.notificar_clientes(v.empresa_id, 'cte.emitir', 'cte', v_titulo, v_corpo, v_link, false);
  perform app.notificar_equipe(v.empresa_id, 'cte', v_titulo, v_corpo, v_link, false);
end;
$$;

revoke execute on function public.mdfe_configurar(uuid, jsonb), public.mdfe_cadastros(uuid), public.mdfe_veiculo_salvar(uuid, uuid, jsonb),
  public.frota_motorista_salvar(uuid, uuid, jsonb), public.mdfe_previa(uuid, jsonb), public.mdfe_emitir(uuid, jsonb, uuid),
  public.mdfe_tentar_de_novo(uuid), public.mdfe_descartar(uuid), public.mdfe_encerrar(uuid, jsonb), public.mdfe_cancelar(uuid, text),
  public.mdfe_incluir_condutor(uuid, uuid), public.mdfe_avisar(uuid), app.mdfe_montar_dados(uuid, jsonb, uuid), app.mdfe_exigir_certificado(uuid) from public, anon;
grant execute on function public.mdfe_configurar(uuid, jsonb), public.mdfe_cadastros(uuid), public.mdfe_veiculo_salvar(uuid, uuid, jsonb),
  public.frota_motorista_salvar(uuid, uuid, jsonb), public.mdfe_previa(uuid, jsonb), public.mdfe_emitir(uuid, jsonb, uuid),
  public.mdfe_tentar_de_novo(uuid), public.mdfe_descartar(uuid), public.mdfe_encerrar(uuid, jsonb), public.mdfe_cancelar(uuid, text),
  public.mdfe_incluir_condutor(uuid, uuid) to authenticated;
revoke execute on function public.mdfe_avisar(uuid), app.mdfe_montar_dados(uuid, jsonb, uuid), app.mdfe_exigir_certificado(uuid) from authenticated;
grant execute on function public.mdfe_avisar(uuid), app.mdfe_montar_dados(uuid, jsonb, uuid), app.mdfe_exigir_certificado(uuid) to service_role;
