-- MDF-e da transportadora: configuração (só a equipe; seguro e autorização para
-- ligar), cadastros de caminhão e motorista, montagem a partir dos CT-e
-- autorizados (um estado de carregamento e um de descarga, percurso pelas
-- divisas, carga lotação com NCM, CEP e pagamento), numeração, CT-e em dois
-- MDF-e abertos, eventos (encerrar, cancelar em 24 h, incluir motorista) e
-- isolamento entre empresas.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(41);

\ir 00_setup.sql.inc

-- 1. Permissões: quem emite CT-e emite MDF-e; só a equipe configura
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select ok(app.pode_mdfe(current_setting('testes.empresa_a')::uuid), 'o empresário (emite CT-e) usa o MDF-e');
select throws_ok($$select public.mdfe_configurar(current_setting('testes.empresa_a')::uuid, '{"ativa": false}'::jsonb)$$, '42501', null,
  'cliente não configura o MDF-e');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_ok($$select public.mdfe_cadastros(current_setting('testes.empresa_a')::uuid)$$, '42501', null, 'colaborador sem CT-e não vê os cadastros do MDF-e');
reset role;

-- 2. Escritório: estabelecimento, CT-e (para ter CT-e autorizados) e configuração do MDF-e
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select set_config('testes.emitente', public.nfe_emitente_salvar(current_setting('testes.empresa_a')::uuid, null, '{"nome": "Matriz", "inscricao_estadual": "10.123.456-7",
  "logradouro": "Rodovia GO-060", "numero": "KM 3", "bairro": "Setor Industrial", "municipio_ibge": "5203401", "cep": "76245-000", "serie": 1}'::jsonb)::text, true);
select public.cte_configurar(current_setting('testes.empresa_a')::uuid, jsonb_build_object('ativa', false, 'crt', 3,
  'emitente_id', current_setting('testes.emitente'), 'serie', 1, 'rntrc', '01234567'));
select set_config('testes.op_inter', public.cte_operacao_salvar(current_setting('testes.empresa_a')::uuid, null, '{"nome": "Frete para outro estado",
  "natureza": "Prestação de serviço de transporte", "destino": "interestadual", "cfop": "6353", "icms_cst": "00", "icms_aliquota": 12,
  "ibscbs_cclass_trib": "000001"}'::jsonb)::text, true);
select set_config('testes.op_interna', public.cte_operacao_salvar(current_setting('testes.empresa_a')::uuid, null, '{"nome": "Frete dentro de GO",
  "natureza": "Prestação de serviço de transporte", "destino": "interna", "cfop": "5353", "icms_cst": "00", "icms_aliquota": 12,
  "ibscbs_cclass_trib": "000001"}'::jsonb)::text, true);
select throws_like($$select public.mdfe_configurar(current_setting('testes.empresa_a')::uuid, '{"seguradora_cnpj": "11.111.111/1111-11"}'::jsonb)$$,
  '%CNPJ da seguradora%', 'CNPJ da seguradora conferido');
select lives_ok($$select public.mdfe_configurar(current_setting('testes.empresa_a')::uuid, jsonb_build_object('ativa', false,
  'emitente_id', current_setting('testes.emitente'), 'serie', 1, 'rntrc', '1234567', 'seguradora_nome', 'Seguradora Exemplo',
  'seguradora_cnpj', '11.222.333/0001-81', 'apolice', 'AP-2026-001'))$$, 'equipe configura o MDF-e (desligado)');
select is((select rntrc || '/' || seguradora_nome from public.mdfe_config where empresa_id = current_setting('testes.empresa_a')::uuid),
  '01234567/SEGURADORA EXEMPLO', 'RNTRC com 8 números e seguradora em maiúsculas');
select throws_like($$select public.mdfe_configurar(current_setting('testes.empresa_a')::uuid, jsonb_build_object('ativa', true,
  'emitente_id', current_setting('testes.emitente'), 'rntrc', '01234567', 'seguradora_nome', 'Seguradora Exemplo',
  'seguradora_cnpj', '11222333000181', 'apolice', 'AP-2026-001', 'autorizacao_texto', 'Autorização do sócio por e-mail'))$$, '%certificado digital%',
  'sem certificado o MDF-e não liga');
reset role;

-- 3. Liga CT-e e MDF-e (certificado + autorização), sem seguro o MDF-e não liga
insert into public.certificados_digitais (empresa_id, titular, documento, impressao_digital, valido_de, valido_ate, autorizacao, autorizacao_texto)
values (current_setting('testes.empresa_a')::uuid, 'EMPRESA A COMERCIO LTDA', '11444777000161', repeat('EF', 32),
        now() - interval '1 day', now() + interval '300 days', 'autorizacao_escrita', 'Autorização escrita do sócio (teste)');
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select public.cte_configurar(current_setting('testes.empresa_a')::uuid, jsonb_build_object('ativa', true, 'crt', 3, 'ambiente', 'homologacao',
  'emitente_id', current_setting('testes.emitente'), 'serie', 1, 'rntrc', '01234567', 'autorizacao_texto', 'Autorização do sócio por e-mail em 17/12/2026'));
select throws_like($$select public.mdfe_configurar(current_setting('testes.empresa_a')::uuid, jsonb_build_object('ativa', true,
  'emitente_id', current_setting('testes.emitente'), 'rntrc', '01234567', 'autorizacao_texto', 'Autorização do sócio por e-mail'))$$, '%seguradora%',
  'sem seguradora e apólice o MDF-e não liga');
select lives_ok($$select public.mdfe_configurar(current_setting('testes.empresa_a')::uuid, jsonb_build_object('ativa', true, 'ambiente', 'homologacao',
  'emitente_id', current_setting('testes.emitente'), 'serie', 1, 'rntrc', '01234567', 'seguradora_nome', 'Seguradora Exemplo',
  'seguradora_cnpj', '11222333000181', 'apolice', 'AP-2026-001', 'autorizacao_texto', 'Autorização do sócio por e-mail em 17/12/2026'))$$,
  'com certificado, seguro e autorização o MDF-e liga');
reset role;

-- 4. Cadastros do empresário: caminhão, carreta e motoristas
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.cavalo', public.mdfe_veiculo_salvar(current_setting('testes.empresa_a')::uuid, null, '{"placa": "qba-1c23", "descricao": "Volvo FH 540",
  "tipo": "cavalo", "renavam": "12345678901", "tara_kg": 9500, "uf_licenciamento": "GO"}'::jsonb)::text, true);
select set_config('testes.carreta', public.mdfe_veiculo_salvar(current_setting('testes.empresa_a')::uuid, null, '{"placa": "QBB2D34", "descricao": "Carreta graneleira",
  "tipo": "carreta", "tara_kg": 7800, "capacidade_kg": 37000, "tipo_carroceria": "03", "uf_licenciamento": "GO"}'::jsonb)::text, true);
select throws_like($$select public.mdfe_veiculo_salvar(current_setting('testes.empresa_a')::uuid, null, '{"placa": "QBA1C23", "tipo": "truck"}'::jsonb)$$,
  '%Já existe um veículo com esta placa%', 'placa repetida é recusada');
select is((select placa from public.frota_veiculos where id = current_setting('testes.cavalo')::uuid), 'QBA1C23', 'placa normalizada');
select throws_like($$select public.frota_motorista_salvar(current_setting('testes.empresa_a')::uuid, null, '{"nome": "Fulano", "cpf": "111.111.111-11"}'::jsonb)$$,
  '%CPF do motorista inválido%', 'CPF do motorista conferido');
select set_config('testes.mot1', public.frota_motorista_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"nome": "joão da silva", "cpf": "529.982.247-25"}'::jsonb)::text, true);
select set_config('testes.mot2', public.frota_motorista_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"nome": "Pedro Souza", "cpf": "390.533.447-05"}'::jsonb)::text, true);
select is((select jsonb_array_length(c -> 'veiculos') || '/' || jsonb_array_length(c -> 'motoristas') || '/' || (c #>> '{motoristas,0,nome}')
  from public.mdfe_cadastros(current_setting('testes.empresa_a')::uuid) c), '2/2/JOÃO DA SILVA', 'cadastros do MDF-e listados');

-- Participantes e CT-e (simulados como autorizados)
select set_config('testes.rem', public.nfe_destinatario_salvar(current_setting('testes.empresa_a')::uuid, null, '{"tipo": "cnpj", "documento": "12.345.678/0001-95",
  "nome": "Fazenda Exemplo", "indicador_ie": 1, "inscricao_estadual": "10.999.999-0", "logradouro": "Rodovia GO-060", "numero": "KM 40",
  "bairro": "Zona Rural", "municipio_ibge": "5203401", "cep": "76245-000"}'::jsonb)::text, true);
select set_config('testes.dest_mg', public.nfe_destinatario_salvar(current_setting('testes.empresa_a')::uuid, null, '{"tipo": "cnpj", "documento": "11.444.777/0001-61",
  "nome": "Armazém Exemplo", "indicador_ie": 1, "inscricao_estadual": "0623079040081", "logradouro": "Av. Rondon Pacheco", "numero": "100",
  "bairro": "Centro", "municipio_ibge": "3170206", "cep": "38400-000"}'::jsonb)::text, true);
select set_config('testes.dest_sp', public.nfe_destinatario_salvar(current_setting('testes.empresa_a')::uuid, null, '{"tipo": "cnpj", "documento": "11.222.333/0001-81",
  "nome": "Porto Exemplo", "indicador_ie": 1, "inscricao_estadual": "110042490114", "logradouro": "Av. Portuária", "numero": "1",
  "bairro": "Centro", "municipio_ibge": "3548500", "cep": "11010-000"}'::jsonb)::text, true);
select set_config('testes.cte_mg', (public.cte_emitir(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'operacao_id', current_setting('testes.op_inter'), 'tomador', 'remetente', 'remetente_id', current_setting('testes.rem'), 'destinatario_id', current_setting('testes.dest_mg'),
  'valor_prestacao', '6200', 'carga', jsonb_build_object('produto', 'SOJA EM GRAOS', 'peso_kg', '37000', 'valor', '92500'),
  'nfes', jsonb_build_array('52261212345678000195550010000000011234567890'))) ->> 'id'), true);
select set_config('testes.cte_sp', (public.cte_emitir(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'operacao_id', current_setting('testes.op_inter'), 'tomador', 'destinatario', 'remetente_id', current_setting('testes.rem'), 'destinatario_id', current_setting('testes.dest_sp'),
  'valor_prestacao', '9100', 'carga', jsonb_build_object('produto', 'SOJA EM GRAOS', 'peso_kg', '36000'),
  'nfes', jsonb_build_array('52261212345678000195550010000000021234567891'))) ->> 'id'), true);
reset role;
update public.cte_emissoes set situacao = 'autorizada', chave = '52261211444777000161570010000000' || lpad(numero::text, 2, '0') || '1' || codigo_numerico || '0',
       protocolo = '152260000000001', xml_autorizado = '<cteProc/>'
 where id in (current_setting('testes.cte_mg')::uuid, current_setting('testes.cte_sp')::uuid);

-- 5. Montagem: estados, percurso, lotação e seguro
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_like($$select public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_mg'), current_setting('testes.cte_sp')), 'veiculo_id', current_setting('testes.cavalo'),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV1')))$$,
  '%terminam em estados diferentes%', 'um MDF-e por estado de descarga');
select throws_like($$select public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_sp')), 'veiculo_id', current_setting('testes.cavalo'), 'reboque_ids', jsonb_build_array(current_setting('testes.carreta')),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV1'),
  'carga', jsonb_build_object('tipo', '01', 'ncm', '12019000'), 'valor_carga', '90000'))$$,
  '%Informe os estados do percurso entre GO e SP%', 'GO e SP não fazem divisa: percurso obrigatório');
select throws_like($$select public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_sp')), 'veiculo_id', current_setting('testes.cavalo'), 'reboque_ids', jsonb_build_array(current_setting('testes.carreta')),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV1'), 'percurso', jsonb_build_array('MT'),
  'carga', jsonb_build_object('tipo', '01', 'ncm', '12019000'), 'valor_carga', '90000'))$$,
  '%SP não faz divisa com MT%', 'percurso precisa seguir as divisas');
select throws_like($$select public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_sp')), 'veiculo_id', current_setting('testes.cavalo'), 'reboque_ids', jsonb_build_array(current_setting('testes.carreta')),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV1'), 'percurso', jsonb_build_array('MG'),
  'carga', jsonb_build_object('tipo', '01')))$$,
  '%sem o valor da carga%', 'CT-e sem valor da carga pede o valor total');
select throws_like($$select public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_mg')), 'veiculo_id', current_setting('testes.cavalo'), 'reboque_ids', jsonb_build_array(current_setting('testes.carreta')),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV1'), 'carga', jsonb_build_object('tipo', '01')))$$,
  '%NCM%', 'carga lotação exige o NCM');
select throws_like($$select public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_mg')), 'veiculo_id', current_setting('testes.cavalo'), 'reboque_ids', jsonb_build_array(current_setting('testes.carreta')),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV1'), 'carga', jsonb_build_object('tipo', '01', 'ncm', '12019000')))$$,
  '%recebe o frete%', 'carga lotação exige como a transportadora recebe o frete');
select throws_like($$select public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_mg')), 'veiculo_id', current_setting('testes.carreta'),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV1')))$$,
  '%é de carreta%', 'carreta não é veículo de tração');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select public.mdfe_configurar(current_setting('testes.empresa_a')::uuid, jsonb_build_object('ativa', true, 'ambiente', 'homologacao',
  'emitente_id', current_setting('testes.emitente'), 'serie', 1, 'rntrc', '01234567', 'seguradora_nome', 'Seguradora Exemplo',
  'seguradora_cnpj', '11222333000181', 'apolice', 'AP-2026-001', 'recebimento_tipo', 'pix', 'recebimento_pix', 'financeiro@exemplo.com.br'));
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_like($$select public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_mg')), 'veiculo_id', current_setting('testes.cavalo'), 'reboque_ids', jsonb_build_array(current_setting('testes.carreta')),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'carga', jsonb_build_object('tipo', '01', 'ncm', '12019000')))$$,
  '%averbação%', 'averbação do seguro obrigatória');
select is((select (d ->> 'ufInicio') || '>' || (d ->> 'ufFim') || '|' || jsonb_array_length(d -> 'percurso') || '|' || (d #>> '{produto,lotacao,cepCarregamento}')
  || '|' || (d #>> '{pagamento,forma}') || '|' || (d #>> '{pagamento,valor}') || '|' || (d #>> '{pagamento,banco,tipo}') || '|' || (d #>> '{contratantes,0,documento}')
  || '|' || (d #>> '{veiculo,tipoRodado}') || '|' || (d #>> '{veiculo,tipoCarroceria}') || '|' || (d #>> '{reboques,0,placa}') || '|' || (d #>> '{totais,valorCarga}')
  || '|' || (d #>> '{totais,pesoKg}') || '|' || (d #>> '{seguro,seguradora,cnpj}') || '|' || (d #>> '{condutores,0,cpf}')
  from public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_mg')), 'veiculo_id', current_setting('testes.cavalo'), 'reboque_ids', jsonb_build_array(current_setting('testes.carreta')),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV-0001'), 'carga', jsonb_build_object('tipo', '01', 'ncm', '1201.90.00'),
  'ciot', jsonb_build_array(jsonb_build_object('codigo', '1234 5678 9012', 'documento', '11.444.777/0001-61')))) d),
  'GO>MG|0|76245000|vista|6200.00|pix|12345678000195|03|00|QBB2D34|92500.00|37000|11222333000181|52998224725',
  'prévia: GO para MG sem percurso, lotação com CEP, pagamento à vista no PIX, contratante, cavalo, carreta, totais, seguro e motorista');

-- 5b. CIOT (NT 2026.001) e vale-pedágio obrigatório
select throws_like($$select public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_mg')), 'veiculo_id', current_setting('testes.cavalo'), 'reboque_ids', jsonb_build_array(current_setting('testes.carreta')),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV-0001'), 'carga', jsonb_build_object('tipo', '01', 'ncm', '12019000')))$$, '%Informe o CIOT%', 'sem CIOT a SEFAZ recusa: o portal pede antes');
select throws_like($$select public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_mg')), 'veiculo_id', current_setting('testes.cavalo'), 'reboque_ids', jsonb_build_array(current_setting('testes.carreta')),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV-0001'), 'carga', jsonb_build_object('tipo', '01', 'ncm', '12019000'), 'ciot', jsonb_build_array(jsonb_build_object('codigo', '12345', 'documento', '11444777000161'))))$$, '%12 números%', 'CIOT com 12 números');
select throws_like($$select public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_mg')), 'veiculo_id', current_setting('testes.cavalo'), 'reboque_ids', jsonb_build_array(current_setting('testes.carreta')),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV-0001'), 'carga', jsonb_build_object('tipo', '01', 'ncm', '12019000'), 'ciot', jsonb_build_array(jsonb_build_object('codigo', '123456789012', 'documento', '11444777000100'))))$$, '%CNPJ de quem gerou o CIOT%', 'CPF ou CNPJ de quem gerou o CIOT conferido');
select throws_like($$select public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_mg')), 'veiculo_id', current_setting('testes.cavalo'), 'reboque_ids', jsonb_build_array(current_setting('testes.carreta')),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV-0001'), 'carga', jsonb_build_object('tipo', '01', 'ncm', '12019000'), 'ciot', jsonb_build_array(jsonb_build_object('codigo', '123456789012', 'documento', '11444777000161')),
  'vale_pedagio', jsonb_build_object('categoria', '', 'dispositivos', jsonb_build_array(jsonb_build_object('fornecedor_cnpj', '11222333000181', 'valor', '312.40', 'tipo', '01')))))$$,
  '%categoria do veículo%', 'vale-pedágio pede a categoria de eixos');
select is((select (d #>> '{ciot,0,codigo}') || '|' || (d #>> '{ciot,0,tipo}') || '|' || jsonb_array_length(d -> 'ciot') || '|' || (d #>> '{valePedagio,categoria}')
  || '|' || (d #>> '{valePedagio,dispositivos,0,idvpo}') || '|' || (d #>> '{valePedagio,dispositivos,0,valor}') || '|' || (d #>> '{valePedagio,dispositivos,0,pagador,documento}')
  from public.mdfe_previa(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_mg')), 'veiculo_id', current_setting('testes.cavalo'), 'reboque_ids', jsonb_build_array(current_setting('testes.carreta')),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV-0001'), 'carga', jsonb_build_object('tipo', '01', 'ncm', '12019000'), 'ciot', jsonb_build_array(jsonb_build_object('codigo', '123456789012', 'documento', '11444777000161'), jsonb_build_object('codigo', '123456789012', 'documento', '11444777000161')),
  'vale_pedagio', jsonb_build_object('categoria', '07', 'dispositivos', jsonb_build_array(jsonb_build_object('fornecedor_cnpj', '11.222.333/0001-81',
    'pagador_documento', '12345678000195', 'idvpo', '98765432100012345678', 'valor', '312.4', 'tipo', '01'))))) d),
  '123456789012|cnpj|1|07|98765432100012345678|312.40|12345678000195', 'CIOT sem repetir e vale-pedágio com categoria, IDVPO, valor e quem pagou');

-- 6. Emissão, numeração e CT-e em dois MDF-e abertos
select set_config('testes.mdfe1', (public.mdfe_emitir(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_mg')), 'veiculo_id', current_setting('testes.cavalo'), 'reboque_ids', jsonb_build_array(current_setting('testes.carreta')),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV-0001'), 'carga', jsonb_build_object('tipo', '01', 'ncm', '12019000'),
  'pagamento', jsonb_build_object('forma', 'vista'), 'ciot', jsonb_build_array(jsonb_build_object('codigo', '123456789012', 'documento', '11444777000161')))) ->> 'id'), true);
select is((select numero || '/' || placa || '/' || situacao || '/' || qtd_cte || '/' || municipios_descarga from public.mdfe_emissoes where id = current_setting('testes.mdfe1')::uuid),
  '1/QBA1C23/na_fila/1/Uberlândia', 'MDF-e nº 1 na fila com o resumo da viagem');
select throws_like($$select public.mdfe_emitir(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'cte_ids', jsonb_build_array(current_setting('testes.cte_mg')), 'veiculo_id', current_setting('testes.cavalo'),
  'motorista_ids', jsonb_build_array(current_setting('testes.mot1')), 'averbacoes', jsonb_build_array('AV-0001'), 'carga', jsonb_build_object('tipo', '01', 'ncm', '12019000')))$$,
  '%já está em outro MDF-e em aberto%', 'o mesmo CT-e não entra em dois MDF-e abertos');
select throws_like($$select public.mdfe_encerrar(current_setting('testes.mdfe1')::uuid, '{}'::jsonb)$$, '%autorizado%', 'só MDF-e autorizado é encerrado');
reset role;
select is((select count(*)::int from public.jobs where tipo = 'emitir_mdfe' and payload ->> 'emissao_id' = current_setting('testes.mdfe1')), 1, 'tarefa de envio criada');

-- 7. Eventos (MDF-e autorizado simulado)
update public.mdfe_emissoes set situacao = 'autorizada', chave = '52261211444777000161580010000000011' || codigo_numerico || '0',
       protocolo = '952260000000001', autorizada_em = now() - interval '2 hours', xml_autorizado = '<mdfeProc/>' where id = current_setting('testes.mdfe1')::uuid;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_like($$select public.mdfe_incluir_condutor(current_setting('testes.mdfe1')::uuid, current_setting('testes.mot1')::uuid)$$, '%já é motorista%',
  'motorista que já está no MDF-e não é incluído de novo');
select lives_ok($$select public.mdfe_incluir_condutor(current_setting('testes.mdfe1')::uuid, current_setting('testes.mot2')::uuid)$$, 'inclusão de outro motorista');
select throws_like($$select public.mdfe_cancelar(current_setting('testes.mdfe1')::uuid, 'Viagem desmarcada pelo cliente')$$, '%sendo enviado%',
  'um evento por vez');
reset role;
update public.mdfe_eventos set situacao = 'registrado', protocolo = '952260000000002' where emissao_id = current_setting('testes.mdfe1')::uuid;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_like($$select public.mdfe_encerrar(current_setting('testes.mdfe1')::uuid, jsonb_build_object('data', (current_date + 3)::text))$$, '%futuro%',
  'encerramento não pode ter data futura');
select lives_ok($$select public.mdfe_encerrar(current_setting('testes.mdfe1')::uuid, '{}'::jsonb)$$, 'encerra no município de descarga, hoje');
select is((select e.dados ->> 'municipio' || '/' || m.situacao from public.mdfe_eventos e join public.mdfe_emissoes m on m.id = e.emissao_id
  where e.emissao_id = current_setting('testes.mdfe1')::uuid and e.tipo = 'encerramento'), 'Uberlândia/encerrando', 'encerramento na fila');
reset role;
update public.mdfe_emissoes set situacao = 'autorizada', autorizada_em = now() - interval '25 hours' where id = current_setting('testes.mdfe1')::uuid;
update public.mdfe_eventos set situacao = 'rejeitado' where emissao_id = current_setting('testes.mdfe1')::uuid and tipo = 'encerramento';
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_like($$select public.mdfe_cancelar(current_setting('testes.mdfe1')::uuid, 'Viagem desmarcada pelo cliente')$$, '%mais de 24 horas%',
  'cancelamento só até 24 horas');
reset role;

-- 8. Isolamento
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.mdfe_emissoes) + (select count(*)::int from public.mdfe_eventos) + (select count(*)::int from public.mdfe_config)
  + (select count(*)::int from public.frota_motoristas), 0, 'cliente de outra empresa não vê MDF-e, eventos, configuração nem motoristas');
select throws_ok($$select public.mdfe_cadastros(current_setting('testes.empresa_a')::uuid)$$, '42501', null, 'nem os cadastros');
select throws_ok(format($$select public.mdfe_encerrar(%L, '{}'::jsonb)$$, current_setting('testes.mdfe1')), '42501', null,
  'cliente de outra empresa não encerra o MDF-e');
reset role;

select * from finish();
rollback;
