-- =============================================================================
-- MDF-e: caminhão de terceiro (dono diferente da transportadora)
--
-- A transportadora que usa caminhões de autônomos ou de outras empresas só
-- sabe qual vai carregar no dia. O veículo passa a guardar o dono (CPF/CNPJ,
-- nome, RNTRC, UF, IE e o tipo: TAC agregado, TAC independente ou outros), que
-- vai no grupo <prop> do MDF-e. Esses veículos são digitados na própria tela
-- de emissão e ficam guardados para a próxima viagem; não entram na
-- Rentabilidade da frota (não são da empresa).
-- =============================================================================

alter table public.frota_veiculos
  add column terceiro boolean not null default false,
  add column prop_documento text check (prop_documento is null or prop_documento ~ '^([0-9]{11}|[0-9A-Z]{12}[0-9]{2})$'),
  add column prop_nome text check (prop_nome is null or length(trim(prop_nome)) between 2 and 60),
  add column prop_rntrc text check (prop_rntrc is null or prop_rntrc ~ '^[0-9]{8}$'),
  add column prop_ie text check (prop_ie is null or prop_ie ~ '^([0-9]{2,14}|ISENTO)$'),
  add column prop_uf char(2) check (prop_uf is null or prop_uf ~ '^[A-Z]{2}$'),
  add column prop_tipo text check (prop_tipo is null or prop_tipo in ('0', '1', '2')),
  add constraint frota_veiculos_terceiro_dono check (
    not terceiro or (prop_documento is not null and prop_nome is not null and prop_rntrc is not null and prop_uf is not null and prop_tipo is not null));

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
        'tipo_carroceria', v.tipo_carroceria, 'uf_licenciamento', v.uf_licenciamento,
        'terceiro', v.terceiro, 'prop_documento', v.prop_documento, 'prop_nome', v.prop_nome, 'prop_rntrc', v.prop_rntrc,
        'prop_ie', v.prop_ie, 'prop_uf', v.prop_uf, 'prop_tipo', v.prop_tipo) order by v.ativo desc, v.placa)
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
  v_terceiro boolean := coalesce((p_dados ->> 'terceiro')::boolean, false);
  v_pdoc text := nullif(upper(regexp_replace(coalesce(p_dados ->> 'prop_documento', ''), '[^0-9A-Za-z]', '', 'g')), '');
  v_pnome text := nullif(upper(trim(regexp_replace(coalesce(p_dados ->> 'prop_nome', ''), '\s+', ' ', 'g'))), '');
  v_prntrc text := nullif(ltrim(regexp_replace(coalesce(p_dados ->> 'prop_rntrc', ''), '\D', '', 'g'), '0'), '');
  v_pie text := nullif(upper(regexp_replace(coalesce(p_dados ->> 'prop_ie', ''), '[^0-9A-Za-z]', '', 'g')), '');
  v_puf text := nullif(upper(trim(p_dados ->> 'prop_uf')), '');
  v_ptipo text := nullif(p_dados ->> 'prop_tipo', '');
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
  if v_terceiro then
    if v_pdoc is null or not ((length(v_pdoc) = 11 and app.cpf_valido(v_pdoc)) or (length(v_pdoc) = 14 and app.cnpj_valido(v_pdoc))) then
      raise exception 'Dono do veículo: CPF ou CNPJ inválido.';
    end if;
    if v_pnome is null or length(v_pnome) not between 2 and 60 then
      raise exception 'Dono do veículo: informe o nome (até 60 letras).';
    end if;
    v_prntrc := lpad(coalesce(v_prntrc, ''), 8, '0');
    if v_prntrc !~ '^[0-9]{8}$' or v_prntrc = '00000000' then
      raise exception 'Dono do veículo: informe o RNTRC (registro na ANTT, 8 números).';
    end if;
    if v_puf is null or not exists (select 1 from public.municipios where uf = v_puf) then
      raise exception 'Dono do veículo: escolha o estado (UF).';
    end if;
    if v_pie is not null and v_pie !~ '^([0-9]{2,14}|ISENTO)$' then
      raise exception 'Dono do veículo: inscrição estadual inválida.';
    end if;
    v_ptipo := coalesce(v_ptipo, case when length(v_pdoc) = 11 then '1' else '2' end);
    if v_ptipo not in ('0', '1', '2') then
      raise exception 'Dono do veículo: tipo inválido.';
    end if;
  else
    v_pdoc := null; v_pnome := null; v_prntrc := null; v_pie := null; v_puf := null; v_ptipo := null;
  end if;
  if p_id is not null and not exists (select 1 from public.frota_veiculos where id = p_id and empresa_id = p_empresa_id) then
    raise exception 'Veículo não encontrado.';
  end if;
  if exists (select 1 from public.frota_veiculos where empresa_id = p_empresa_id and placa = v_placa and id is distinct from p_id) then
    raise exception 'Já existe um veículo com esta placa.';
  end if;
  if p_id is null then
    insert into public.frota_veiculos (empresa_id, placa, descricao, tipo, renavam, tara_kg, capacidade_kg, capacidade_m3, tipo_rodado, tipo_carroceria, uf_licenciamento, ativo,
                                       terceiro, prop_documento, prop_nome, prop_rntrc, prop_ie, prop_uf, prop_tipo)
    values (p_empresa_id, v_placa, coalesce(v_desc, case when v_terceiro then 'Terceiro: ' || v_pnome else v_placa end), v_tipo, v_renavam,
            nullif(p_dados ->> 'tara_kg', '')::int, nullif(p_dados ->> 'capacidade_kg', '')::int, nullif(p_dados ->> 'capacidade_m3', '')::int,
            v_rodado, v_carroceria, v_uf, coalesce((p_dados ->> 'ativo')::boolean, true),
            v_terceiro, v_pdoc, v_pnome, v_prntrc, v_pie, v_puf, v_ptipo)
    returning id into v_id;
  else
    update public.frota_veiculos
       set placa = v_placa, descricao = coalesce(v_desc, descricao), tipo = v_tipo, renavam = v_renavam,
           tara_kg = nullif(p_dados ->> 'tara_kg', '')::int, capacidade_kg = nullif(p_dados ->> 'capacidade_kg', '')::int,
           capacidade_m3 = nullif(p_dados ->> 'capacidade_m3', '')::int, tipo_rodado = v_rodado, tipo_carroceria = v_carroceria,
           uf_licenciamento = v_uf, ativo = coalesce((p_dados ->> 'ativo')::boolean, ativo),
           terceiro = v_terceiro, prop_documento = v_pdoc, prop_nome = v_pnome, prop_rntrc = v_prntrc, prop_ie = v_pie, prop_uf = v_puf, prop_tipo = v_ptipo
     where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- Montagem: a existente continua igual (renomeada); esta acrescenta o dono
-- dos veículos de terceiros ao caminhão e às carretas.
alter function app.mdfe_montar_dados(uuid, jsonb, uuid) rename to mdfe_montar_dados_ciot;

create or replace function app.mdfe_montar_dados(p_empresa_id uuid, p_dados jsonb, p_ignorar uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
  r jsonb;
  v_rebs jsonb := '[]'::jsonb;
begin
  v := app.mdfe_montar_dados_ciot(p_empresa_id, p_dados, p_ignorar);
  v := jsonb_set(v, '{veiculo,prop}', coalesce((
    select jsonb_build_object('tipo', case when length(f.prop_documento) = 11 then 'cpf' else 'cnpj' end, 'documento', f.prop_documento,
                              'nome', f.prop_nome, 'rntrc', f.prop_rntrc, 'ie', f.prop_ie, 'uf', f.prop_uf, 'tipoProp', f.prop_tipo)
      from public.frota_veiculos f
     where f.id = (v #>> '{_resumo,veiculo_id}')::uuid and f.empresa_id = p_empresa_id and f.terceiro), 'null'::jsonb));
  for r in select * from jsonb_array_elements(v -> 'reboques') loop
    v_rebs := v_rebs || jsonb_build_array(r || jsonb_build_object('prop', (
      select jsonb_build_object('tipo', case when length(f.prop_documento) = 11 then 'cpf' else 'cnpj' end, 'documento', f.prop_documento,
                                'nome', f.prop_nome, 'rntrc', f.prop_rntrc, 'ie', f.prop_ie, 'uf', f.prop_uf, 'tipoProp', f.prop_tipo)
        from public.frota_veiculos f
       where f.empresa_id = p_empresa_id and f.placa = r ->> 'placa' and f.terceiro)));
  end loop;
  return jsonb_set(v, '{reboques}', v_rebs);
end;
$$;

revoke execute on function app.mdfe_montar_dados(uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function app.mdfe_montar_dados(uuid, jsonb, uuid) to service_role;
