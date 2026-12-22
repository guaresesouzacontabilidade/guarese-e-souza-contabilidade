-- =============================================================================
-- MDF-e: CIOT e vale-pedágio obrigatório
--
--  * CIOT (Código Identificador da Operação de Transporte): obrigatório no
--    MDF-e da transportadora (tpEmit = 1) desde 23/11/2026 em produção
--    (NT MDF-e 2026.001, rejeição 684 "CIOT deverá ser informado"). O código
--    (12 números) é gerado fora do portal, na plataforma de pagamento de frete
--    habilitada pela ANTT; vai com o CPF ou CNPJ de quem o gerou. Pode haver
--    mais de um por viagem.
--  * Vale-pedágio obrigatório (comprado pelo contratante do frete): opcional
--    no pedido; quando informado, vai com a categoria de eixos (rejeição 731),
--    o CNPJ da fornecedora, quem pagou, o identificador IDVPO, o valor e o
--    tipo (TAG ou leitura de placa).
--  * A montagem existente continua igual (renomeada para ..._base); esta
--    função confere e acrescenta os dois grupos aos dados do MDF-e.
-- =============================================================================

alter function app.mdfe_montar_dados(uuid, jsonb, uuid) rename to mdfe_montar_dados_base;

create or replace function app.mdfe_montar_dados(p_empresa_id uuid, p_dados jsonb, p_ignorar uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
  x jsonb;
  v_cod text;
  v_doc text;
  v_ciot jsonb := '[]'::jsonb;
  v_vp jsonb := p_dados -> 'vale_pedagio';
  v_cat text;
  v_disp jsonb := '[]'::jsonb;
  v_forn text;
  v_pag text;
  v_idvpo text;
  v_valor numeric;
  v_tipo text;
begin
  v := app.mdfe_montar_dados_base(p_empresa_id, p_dados, p_ignorar);

  -- CIOT
  for x in select * from jsonb_array_elements(case when jsonb_typeof(p_dados -> 'ciot') = 'array' then p_dados -> 'ciot' else '[]'::jsonb end) loop
    v_cod := regexp_replace(coalesce(x ->> 'codigo', ''), '\D', '', 'g');
    v_doc := regexp_replace(coalesce(x ->> 'documento', ''), '\D', '', 'g');
    continue when v_cod = '' and v_doc = '';
    if v_cod !~ '^[0-9]{12}$' then
      raise exception 'CIOT "%" inválido: o código tem 12 números.', coalesce(x ->> 'codigo', '');
    end if;
    if length(v_doc) = 11 then
      if not app.cpf_valido(v_doc) then
        raise exception 'CPF de quem gerou o CIOT % é inválido.', v_cod;
      end if;
    elsif length(v_doc) = 14 then
      if not app.cnpj_valido(v_doc) then
        raise exception 'CNPJ de quem gerou o CIOT % é inválido.', v_cod;
      end if;
    else
      raise exception 'Informe o CPF ou o CNPJ de quem gerou o CIOT %.', v_cod;
    end if;
    if not v_ciot @> jsonb_build_array(jsonb_build_object('codigo', v_cod, 'documento', v_doc)) then
      v_ciot := v_ciot || jsonb_build_array(jsonb_build_object('codigo', v_cod, 'tipo', case when length(v_doc) = 11 then 'cpf' else 'cnpj' end, 'documento', v_doc));
    end if;
  end loop;
  if jsonb_array_length(v_ciot) = 0 then
    raise exception 'Informe o CIOT da viagem (código de 12 números gerado na plataforma de pagamento do frete). Desde 23/11/2026 a SEFAZ recusa o MDF-e da transportadora sem CIOT.';
  end if;
  if jsonb_array_length(v_ciot) > 50 then
    raise exception 'No máximo 50 CIOT por MDF-e.';
  end if;

  -- Vale-pedágio obrigatório (opcional no pedido)
  if jsonb_typeof(v_vp) = 'object' and jsonb_typeof(v_vp -> 'dispositivos') = 'array' then
    for x in select * from jsonb_array_elements(v_vp -> 'dispositivos') loop
      v_forn := regexp_replace(coalesce(x ->> 'fornecedor_cnpj', ''), '\D', '', 'g');
      v_pag := regexp_replace(coalesce(x ->> 'pagador_documento', ''), '\D', '', 'g');
      v_idvpo := regexp_replace(coalesce(x ->> 'idvpo', ''), '\D', '', 'g');
      v_tipo := nullif(x ->> 'tipo', '');
      continue when v_forn = '' and v_pag = '' and v_idvpo = '' and coalesce(x ->> 'valor', '') = '';
      if not app.cnpj_valido(v_forn) then
        raise exception 'Vale-pedágio: CNPJ da fornecedora inválido.';
      end if;
      if v_pag <> '' and not ((length(v_pag) = 11 and app.cpf_valido(v_pag)) or (length(v_pag) = 14 and app.cnpj_valido(v_pag))) then
        raise exception 'Vale-pedágio: CPF ou CNPJ de quem pagou inválido.';
      end if;
      if v_idvpo <> '' and v_idvpo !~ '^[0-9]{1,20}$' then
        raise exception 'Vale-pedágio: o identificador (IDVPO) tem até 20 números.';
      end if;
      begin
        v_valor := round(nullif(x ->> 'valor', '')::numeric, 2);
      exception when others then
        v_valor := null;
      end;
      if v_valor is null or v_valor <= 0 or v_valor >= 1e11 then
        raise exception 'Vale-pedágio: informe o valor.';
      end if;
      if v_tipo is not null and v_tipo not in ('01', '04') then
        raise exception 'Vale-pedágio: tipo inválido (TAG ou leitura de placa).';
      end if;
      v_disp := v_disp || jsonb_build_array(jsonb_build_object(
        'fornecedorCnpj', v_forn,
        'pagador', case when v_pag <> '' then jsonb_build_object('tipo', case when length(v_pag) = 11 then 'cpf' else 'cnpj' end, 'documento', v_pag) end,
        'idvpo', nullif(v_idvpo, ''),
        'valor', v_valor::text,
        'tipo', v_tipo));
    end loop;
    if jsonb_array_length(v_disp) > 20 then
      raise exception 'Vale-pedágio: no máximo 20 compras por MDF-e.';
    end if;
    if jsonb_array_length(v_disp) > 0 then
      v_cat := nullif(v_vp ->> 'categoria', '');
      if v_cat is null or v_cat not in ('02', '04', '06', '07', '08', '10', '11', '12', '13', '14') then
        raise exception 'Vale-pedágio: escolha a categoria do veículo (número de eixos).';
      end if;
    end if;
  end if;

  return v || jsonb_build_object(
    'ciot', v_ciot,
    'valePedagio', case when jsonb_array_length(v_disp) > 0 then jsonb_build_object('categoria', v_cat, 'dispositivos', v_disp) end);
end;
$$;

revoke execute on function app.mdfe_montar_dados(uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function app.mdfe_montar_dados(uuid, jsonb, uuid) to service_role;
