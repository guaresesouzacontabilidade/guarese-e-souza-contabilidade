-- Compromissos do calendário: cada um vê e mexe só nos seus; precisa acessar
-- a empresa; a rotina avisa no dia, uma vez.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(6);

\ir 00_setup.sql.inc

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select lives_ok(format($$insert into public.compromissos (empresa_id, titulo, data, hora) values (%L, 'Reunião com o banco', (now() at time zone 'America/Sao_Paulo')::date, '10:00')$$, current_setting('testes.empresa_a')), 'o titular anota um compromisso');
select throws_ok(format($$insert into public.compromissos (empresa_id, titulo, data) values (%L, 'Na empresa dos outros', current_date)$$, current_setting('testes.empresa_b')), '42501', null, 'não anota em empresa que não acessa');
reset role;

select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select is((select count(*)::int from public.compromissos), 0, 'o colega da mesma empresa não vê o compromisso dos outros');
delete from public.compromissos;
reset role;
select is((select count(*)::int from public.compromissos), 1, 'nem apaga');

select is((public.rotina_compromissos() ->> 'avisos')::int, 1, 'a rotina avisa no dia');
select is((public.rotina_compromissos() ->> 'avisos')::int, 0, 'e não repete');

select * from finish();
rollback;
