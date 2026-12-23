-- Critérios: o veículo de terceiro guarda o dono (CPF/CNPJ, nome, RNTRC, UF);
-- sem os dados do dono é recusado; o RNTRC com zero na frente (9 números do
-- certificado) vira o de 8; veículo próprio não guarda dono; cliente de outra
-- empresa não cadastra; a lista de cadastros devolve o dono.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(9);

\ir 00_setup.sql.inc

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select throws_ok($$ select public.mdfe_veiculo_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"placa":"ABC1D23","tipo":"truck","tara_kg":"9000","tipo_carroceria":"02","terceiro":true,"prop_documento":"111.111.111-11","prop_nome":"João","prop_rntrc":"12345678","prop_uf":"GO"}'::jsonb) $$,
  'P0001', 'Dono do veículo: CPF ou CNPJ inválido.', 'CPF inválido do dono é recusado');
select throws_ok($$ select public.mdfe_veiculo_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"placa":"ABC1D23","tipo":"truck","terceiro":true,"prop_documento":"529.982.247-25","prop_nome":"João da Silva","prop_uf":"GO"}'::jsonb) $$,
  'P0001', 'Dono do veículo: informe o RNTRC (registro na ANTT, 8 números).', 'sem RNTRC do dono é recusado');
select lives_ok($$ select set_config('testes.veic', public.mdfe_veiculo_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"placa":"abc-1d23","tipo":"truck","tara_kg":"9000","tipo_carroceria":"02","uf_licenciamento":"GO","terceiro":true,"prop_documento":"529.982.247-25","prop_nome":"joão  da silva","prop_rntrc":"055165255","prop_uf":"go"}'::jsonb)::text, true) $$,
  'cadastra o caminhão de terceiro');
reset role;
select is((select prop_rntrc from public.frota_veiculos where id = current_setting('testes.veic')::uuid), '55165255', 'RNTRC de 9 números (zero na frente) vira o de 8');
select is((select prop_nome || '|' || prop_tipo || '|' || prop_uf || '|' || descricao from public.frota_veiculos where id = current_setting('testes.veic')::uuid),
          'JOÃO DA SILVA|1|GO|Terceiro: JOÃO DA SILVA', 'guarda o dono; CPF = autônomo independente');
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select is((select x ->> 'prop_documento' from jsonb_array_elements(public.mdfe_cadastros(current_setting('testes.empresa_a')::uuid) -> 'veiculos') x where x ->> 'placa' = 'ABC1D23'),
          '52998224725', 'a lista de cadastros devolve o dono');
select lives_ok($$ select public.mdfe_veiculo_salvar(current_setting('testes.empresa_a')::uuid, current_setting('testes.veic')::uuid,
  '{"placa":"ABC1D23","tipo":"truck","tara_kg":"9000","tipo_carroceria":"02","terceiro":false,"prop_documento":"529.982.247-25"}'::jsonb) $$, 'vira veículo próprio');
reset role;
select is((select terceiro::text || coalesce(prop_documento, '-') from public.frota_veiculos where id = current_setting('testes.veic')::uuid), 'false-', 'próprio não guarda dono');
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_ok($$ select public.mdfe_veiculo_salvar(current_setting('testes.empresa_a')::uuid, null, '{"placa":"XYZ1A23","tipo":"truck"}'::jsonb) $$,
  '42501', null, 'cliente de outra empresa não cadastra');
reset role;
select * from finish();
rollback;
