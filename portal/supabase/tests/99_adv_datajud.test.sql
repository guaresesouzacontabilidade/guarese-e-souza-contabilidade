-- Escritório de advocacia × DataJud: só o administrador cadastra a chave; só
-- o servidor grava os andamentos do tribunal (sem repetir a mesma
-- movimentação); os andamentos do tribunal seguem o sigilo do processo; a
-- rotina diária só agenda com a consulta ligada e a conferência do escritório.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(16);

\ir 00_setup.sql.inc

-- Começa desconectado mesmo onde a chave já foi ativada (tudo volta no rollback)
delete from public.escritorio_datajud_segredo;
update public.escritorio_datajud set ativa = false, chave_final = null, testada_em = null, teste_ok = null, teste_erro = null where id = 1;

insert into public.empresa_membros (empresa_id, user_id, papel, permissoes, ativo)
values (current_setting('testes.empresa_a')::uuid, '00000000-0000-0000-0000-0000000000b3', 'cliente_colaborador', array['empresa.ver'], true)
on conflict do nothing;

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.gestao_configurar(current_setting('testes.empresa_a')::uuid, '{"ativa": true, "perfil_fiscal": "servicos", "modalidade": "advocacia"}');
reset role;

-- Sócio (vê tudo), associado responsável e outra associada fora do processo
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.adv_b1', public.adv_advogado_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"nome": "Dra. Sócia", "categoria": "advogado", "oab_numero": "1234", "oab_uf": "TO", "ve_todos": true, "perfil_id": "00000000-0000-0000-0000-0000000000b1"}')::text, true);
select set_config('testes.adv_b2', public.adv_advogado_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"nome": "Dr. Associado", "categoria": "advogado", "oab_numero": "5678", "oab_uf": "TO", "perfil_id": "00000000-0000-0000-0000-0000000000b2"}')::text, true);
select public.adv_advogado_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"nome": "Dra. Outra", "categoria": "advogado", "oab_numero": "9012", "oab_uf": "TO", "perfil_id": "00000000-0000-0000-0000-0000000000b3"}');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('testes.cliente', public.adv_cliente_salvar(current_setting('testes.empresa_a')::uuid, null, '{"nome": "Cliente Teste", "tipo_pessoa": "PF"}')::text, true);
select set_config('testes.processo', public.adv_processo_salvar(current_setting('testes.empresa_a')::uuid, null,
  jsonb_build_object('cliente_id', current_setting('testes.cliente'), 'titulo', 'Ação de teste', 'numero', '0000832-35.2018.4.01.3202'))::text, true);
reset role;

-- Chave: só o administrador
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_ok($$select public.escritorio_datajud_salvar_chave('v1:QUJD', 'ABCD')$$, '42501', null, 'cliente não cadastra a chave do DataJud');
select is((select count(*)::int from public.escritorio_datajud), 0, 'cliente não lê a configuração do DataJud');
select is(public.adv_datajud_conectado(), false, 'sem chave, a consulta está desconectada');
select throws_ok(format($$select public.adv_datajud_registrar(%L, '{"situacao": "ok"}')$$, current_setting('testes.processo')), '42501', null,
  'nem o advogado grava andamento "do tribunal" direto (só o servidor)');
reset role;

-- Rotina diária desconectada não agenda nada
select is((public.rotina_adv_datajud() ->> 'agendados')::int, 0, 'desconectado: a rotina diária não agenda');

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select lives_ok($$select public.escritorio_datajud_salvar_chave('v1:QUJDREVGR0g=', 'EFGH')$$, 'o administrador cadastra a chave (cifrada)');
select lives_ok($$select public.escritorio_datajud_registrar_teste(true, null)$$, 'a chave testada liga a consulta');
select is(public.adv_datajud_conectado(), true, 'com a chave testada, a consulta está conectada');
reset role;
select is((select count(*)::int from public.escritorio_datajud_segredo), 1, 'a chave fica na tabela que só o servidor lê');

-- O servidor grava duas movimentações; a repetida não entra de novo
select is((public.adv_datajud_registrar(current_setting('testes.processo')::uuid, jsonb_build_object(
  'situacao', 'ok', 'capa', jsonb_build_object('classe', 'Procedimento Comum Cível', 'orgao', '1ª Vara Federal', 'assuntos', 'Indenização', 'ajuizamento', '2018-03-01'),
  'movimentos', jsonb_build_array(
    jsonb_build_object('chave', 'G1|26|2018-03-01T10:00:00.000Z', 'data', '2018-03-01', 'tipo', 'andamento', 'descricao', 'Distribuição — sorteio', 'codigo', 26),
    jsonb_build_object('chave', 'G1|11009|2018-03-05T10:00:00.000Z', 'data', '2018-03-05', 'tipo', 'despacho', 'descricao', 'Despacho', 'codigo', 11009))), true) ->> 'novos')::int,
  2, 'o servidor grava as movimentações novas do tribunal');
select is((public.adv_datajud_registrar(current_setting('testes.processo')::uuid, jsonb_build_object(
  'situacao', 'ok', 'movimentos', jsonb_build_array(
    jsonb_build_object('chave', 'G1|26|2018-03-01T10:00:00.000Z', 'data', '2018-03-01', 'tipo', 'andamento', 'descricao', 'Distribuição — sorteio', 'codigo', 26),
    jsonb_build_object('chave', 'G1|193|2018-06-01T10:00:00.000Z', 'data', '2018-06-01', 'tipo', 'sentenca', 'descricao', 'Julgamento', 'codigo', 193))), true) ->> 'novos')::int,
  1, 'na consulta seguinte, só a movimentação nova entra (sem repetir)');
select is((select count(*)::int from public.notificacoes where tipo = 'adv_tribunal' and user_id = '00000000-0000-0000-0000-0000000000b2'), 2,
  'o advogado responsável recebe o aviso no sino');

-- Sigilo: quem não está no processo não vê os andamentos do tribunal; o sócio vê
select pg_temp.como('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
select is((select count(*)::int from public.adv_andamentos where origem = 'tribunal'), 0, 'associada fora do processo não vê os andamentos do tribunal');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is((select count(*)::int from public.adv_andamentos where origem = 'tribunal'), 3, 'o sócio vê os andamentos do tribunal');
reset role;

-- Rotina diária: agenda o escritório com a conferência ligada; desligada, não
select public.rotina_adv_datajud();
select ok(exists (select 1 from public.jobs where tipo = 'adv_datajud' and empresa_id = current_setting('testes.empresa_a')::uuid),
  'com a consulta ligada, a rotina agenda o escritório');
delete from public.jobs where tipo = 'adv_datajud' and empresa_id = current_setting('testes.empresa_a')::uuid;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select public.adv_datajud_configurar(current_setting('testes.empresa_a')::uuid, false);
reset role;
select public.rotina_adv_datajud();
select ok(not exists (select 1 from public.jobs where tipo = 'adv_datajud' and empresa_id = current_setting('testes.empresa_a')::uuid),
  'com a conferência do escritório desligada, não agenda');

select * from finish();
rollback;
