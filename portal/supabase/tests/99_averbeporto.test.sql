-- Critérios: a credencial do AverbePorto nunca é lida pelo navegador; a
-- configuração é vista só por quem emite CT-e na própria empresa; ninguém
-- grava pelo navegador; não liga sem credencial testada.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

\ir 00_setup.sql.inc
select set_config('request.jwt.claims', '', true);

insert into public.averbacao_config (empresa_id, usuario_final, teste_ok) values (current_setting('testes.empresa_a')::uuid, '1234', true);
insert into public.averbacao_segredo (empresa_id, credencial_cifrada) values (current_setting('testes.empresa_a')::uuid, 'v1:QUJD');
select throws_ok($$ insert into public.averbacao_config (empresa_id, ativa) values (current_setting('testes.empresa_b')::uuid, true) $$, '23514', null, 'não liga sem credencial testada');

select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select is((select count(*)::int from public.averbacao_config), 1, 'equipe da empresa vê a situação');
select throws_ok($$ select count(*) from public.averbacao_segredo $$, '42501', null, 'a credencial não é lida pelo navegador');
select throws_ok($$ update public.averbacao_config set ativa = true $$, '42501', null, 'ninguém liga pelo navegador');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select throws_ok($$ select count(*) from public.averbacao_segredo $$, '42501', null, 'nem o administrador lê a credencial');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.averbacao_config), 0, 'cliente de outra empresa não vê');
reset role;
select set_config('request.jwt.claims', '', true);
select lives_ok($$ update public.averbacao_config set ativa = true where empresa_id = current_setting('testes.empresa_a')::uuid $$, 'o servidor liga depois do teste');
select * from finish();
rollback;
