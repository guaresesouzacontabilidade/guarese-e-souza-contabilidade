-- Painel do empresário: os números do período saem das baixas (entradas e
-- saídas), dos lançamentos pela competência (receitas e despesas) e das notas
-- de saída; só leitura, com as regras de acesso de quem consulta: quem não vê
-- o financeiro recebe zeros e outra empresa não enxerga nada.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(8);

\ir 00_setup.sql.inc

create function pg_temp.a() returns uuid language sql as $$ select current_setting('testes.empresa_a')::uuid $$;
create function pg_temp.cat(p_codigo text) returns uuid language sql as $$
  select id from public.categorias_financeiras where empresa_id = current_setting('testes.empresa_a')::uuid and (codigo_sistema = p_codigo or codigo = p_codigo) limit 1
$$;

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
with x as (insert into public.contas_financeiras (empresa_id, tipo, nome, saldo_inicial, saldo_inicial_data)
           values (pg_temp.a(), 'conta_corrente', 'Banco Teste', 1000, '2026-09-30') returning id)
select set_config('t.banco', id::text, true) from x;
-- Despesa de 300 paga em 10/12 e receita de 500 recebida em 12/12 (competência de dezembro)
with x as (insert into public.lancamentos (empresa_id, tipo, descricao, categoria_id, data_competencia, data_vencimento, valor_previsto)
           values (pg_temp.a(), 'pagar', 'Aluguel', pg_temp.cat('4.04'), '2026-12-01', '2026-12-10', 300) returning id)
select set_config('t.desp', id::text, true) from x;
select public.financeiro_baixar(pg_temp.a(), current_setting('t.desp')::uuid, '2026-12-10', current_setting('t.banco')::uuid, 300, p_chave => '55555555-5555-5555-5555-555555555555');
with x as (insert into public.lancamentos (empresa_id, tipo, descricao, categoria_id, data_competencia, data_vencimento, valor_previsto)
           values (pg_temp.a(), 'receber', 'Venda a prazo', pg_temp.cat('VENDAS'), '2026-12-01', '2026-12-12', 500) returning id)
select set_config('t.rec', id::text, true) from x;
select public.financeiro_baixar(pg_temp.a(), current_setting('t.rec')::uuid, '2026-12-12', current_setting('t.banco')::uuid, 500, p_chave => '66666666-6666-6666-6666-666666666666');

select set_config('t.p', public.painel_empresa_periodo(pg_temp.a(), '2026-12-01', '2026-12-31', 'semana')::text, true);
select is((current_setting('t.p')::jsonb ->> 'entradas')::numeric, 500.00, 'entradas: o que foi recebido no período');
select is((current_setting('t.p')::jsonb ->> 'saidas')::numeric, 300.00, 'saídas: o que foi pago no período');
select is((current_setting('t.p')::jsonb ->> 'despesas')::numeric, 300.00, 'despesas lançadas pela competência');
select is(jsonb_array_length(current_setting('t.p')::jsonb -> 'serie'), 5, 'dezembro em 5 faixas de 7 dias');
select is((select sum((f ->> 'entradas')::numeric) from jsonb_array_elements(current_setting('t.p')::jsonb -> 'serie') f), 500.00, 'as faixas somam as entradas');
select throws_ok($$select public.painel_empresa_periodo(current_setting('testes.empresa_a')::uuid, '2026-12-31', '2026-12-01')$$, '22023', null, 'período invertido é recusado');
reset role;

-- Sem o financeiro: zeros (as regras de acesso escondem baixas e lançamentos)
update public.empresa_membros set permissoes = array['empresa.ver']
 where empresa_id = pg_temp.a() and user_id = '00000000-0000-0000-0000-0000000000b2';
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select is((public.painel_empresa_periodo(pg_temp.a(), '2026-12-01', '2026-12-31') ->> 'entradas')::numeric, 0::numeric, 'quem não vê o financeiro recebe zero');
reset role;

-- Outra empresa: não enxerga os números da empresa A
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((public.painel_empresa_periodo(pg_temp.a(), '2026-12-01', '2026-12-31') ->> 'saidas')::numeric, 0::numeric, 'outra empresa não vê nada da empresa A');
reset role;

select * from finish();
rollback;
