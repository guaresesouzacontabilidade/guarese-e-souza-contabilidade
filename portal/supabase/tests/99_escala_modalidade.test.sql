-- Modalidade de trabalho no cadastro do funcionário: aceita as modalidades
-- conhecidas (ou nenhuma) e recusa outras; cliente de outra empresa não altera.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(5);

\ir 00_setup.sql.inc

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
insert into public.escala_funcionarios (empresa_id, nome, jornada_semanal, modalidade)
values (current_setting('testes.empresa_a')::uuid, 'Vigia Noturno', 36, '12x36');
select is((select modalidade from public.escala_funcionarios where nome = 'Vigia Noturno'), '12x36', 'cadastro guarda a modalidade 12x36');
select lives_ok($$insert into public.escala_funcionarios (empresa_id, nome) values (current_setting('testes.empresa_a')::uuid, 'Sem Modalidade')$$,
  'modalidade é opcional');
select throws_ok($$update public.escala_funcionarios set modalidade = '7x0' where nome = 'Vigia Noturno'$$, '23514', null,
  'modalidade fora da lista é recusada');
select lives_ok($$update public.escala_funcionarios set modalidade = '5x2' where nome = 'Vigia Noturno'$$, 'troca para 5x2');
reset role;

select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
update public.escala_funcionarios set modalidade = '6x1' where nome = 'Vigia Noturno';
reset role;
select is((select modalidade from public.escala_funcionarios where nome = 'Vigia Noturno'), '5x2', 'cliente de outra empresa não altera o cadastro');

select * from finish();
rollback;
