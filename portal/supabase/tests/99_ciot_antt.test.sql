-- Critérios: os CIOT gerados na ANTT são vistos só por quem emite CT-e na
-- própria empresa; ninguém grava pelo navegador (só o servidor); o CIOT direto
-- nasce desligado e no ambiente de teste.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

\ir 00_setup.sql.inc
select set_config('request.jwt.claims', '', true);

select col_default_is('public', 'mdfe_config', 'ciot_antt_ativo', 'false', 'CIOT direto nasce desligado');
select col_default_is('public', 'mdfe_config', 'ciot_antt_ambiente', 'homologacao', 'e no ambiente de teste da ANTT');

insert into public.ciot_operacoes (empresa_id, ambiente, id_operacao, ciot, situacao, enviado)
values (current_setting('testes.empresa_a')::uuid, 'homologacao', '123456789012', '123456789012', 'gerado', '{}'::jsonb);

select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select is((select count(*)::int from public.ciot_operacoes), 1, 'equipe da empresa vê o CIOT');
select throws_ok($$ insert into public.ciot_operacoes (empresa_id, ambiente, id_operacao, enviado)
                    values (current_setting('testes.empresa_a')::uuid, 'producao', '999999999999', '{}'::jsonb) $$, '42501', null, 'ninguém grava pelo navegador');
select throws_ok($$ update public.ciot_operacoes set situacao = 'cancelado' $$, '42501', null, 'nem altera');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.ciot_operacoes), 0, 'cliente de outra empresa não vê');
reset role;
select set_config('request.jwt.claims', '', true);
select throws_ok($$ insert into public.ciot_operacoes (empresa_id, ambiente, id_operacao, ciot, situacao, enviado)
                    values (current_setting('testes.empresa_a')::uuid, 'homologacao', '123456789013', '123456789012', 'gerado', '{}'::jsonb) $$, '23505', null, 'o mesmo CIOT não entra duas vezes');
select * from finish();
rollback;
