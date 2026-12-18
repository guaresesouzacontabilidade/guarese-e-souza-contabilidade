-- DRE pelo regime de caixa: entra o que foi recebido/pago no período (data do
-- pagamento); receitas com a forma de recebimento e a marca de venda antiga
-- (venda de mês anterior ou conta importada); despesas sem forma; juros pela
-- data do pagamento; composição filtrando por forma e por venda antiga; cada
-- cliente só vê a própria empresa.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(20);

\ir 00_setup.sql.inc

create or replace function pg_temp.cat(p_codigo text) returns uuid language sql as $$
  select id from public.categorias_financeiras
   where empresa_id = current_setting('testes.empresa_a')::uuid and (codigo = p_codigo or codigo_sistema = p_codigo);
$$;
create or replace function pg_temp.caixa() returns setof record language sql as $$
  select mes, origem, tipo, valor, forma, antiga
    from public.relatorio_dre_linhas_caixa(current_setting('testes.empresa_a')::uuid, '2026-09-01', '2026-09-30')
$$;

-- Agrupamento das formas
select is(app.dre_grupo_forma('boleto'), 'prazo', 'boleto entra em "boleto e vendas a prazo"');
select is(app.dre_grupo_forma(' PIX '), 'pix', 'forma sem diferença de maiúsculas e espaços');
select is(app.dre_grupo_forma('debito'), 'cartao_debito', 'débito agrupado com cartão de débito');
select is(app.dre_grupo_forma(null), 'outras', 'sem forma informada vai para "outras formas"');

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;

insert into public.contas_financeiras (empresa_id, tipo, nome, saldo_inicial, saldo_inicial_data)
values (current_setting('testes.empresa_a')::uuid, 'conta_corrente', 'BB', 1000, '2026-07-31');
select set_config('testes.bb', (select id::text from public.contas_financeiras where nome = 'BB'), true);

-- 1) Venda de setembro recebida em setembro (PIX)
with l as (
  insert into public.lancamentos (empresa_id, tipo, descricao, categoria_id, data_competencia, data_vencimento, valor_previsto)
  values (current_setting('testes.empresa_a')::uuid, 'receber', 'Venda PIX', pg_temp.cat('VENDAS'), '2026-09-05', '2026-09-05', 1000)
  returning id)
insert into public.baixas (empresa_id, lancamento_id, data_pagamento, conta_financeira_id, valor_principal, forma_pagamento)
select current_setting('testes.empresa_a')::uuid, id, '2026-09-05', current_setting('testes.bb')::uuid, 1000, 'pix' from l;

-- 2) Venda a prazo de setembro ainda não recebida
insert into public.lancamentos (empresa_id, tipo, descricao, categoria_id, data_competencia, data_vencimento, valor_previsto)
values (current_setting('testes.empresa_a')::uuid, 'receber', 'Venda a prazo em aberto', pg_temp.cat('VENDAS'), '2026-09-10', '2026-10-10', 500);

-- 3) Venda de agosto recebida em setembro (boleto)
with l as (
  insert into public.lancamentos (empresa_id, tipo, descricao, categoria_id, data_competencia, data_vencimento, valor_previsto)
  values (current_setting('testes.empresa_a')::uuid, 'receber', 'Venda de agosto', pg_temp.cat('VENDAS'), '2026-08-20', '2026-09-03', 300)
  returning id)
insert into public.baixas (empresa_id, lancamento_id, data_pagamento, conta_financeira_id, valor_principal, forma_pagamento)
select current_setting('testes.empresa_a')::uuid, id, '2026-09-03', current_setting('testes.bb')::uuid, 300, 'boleto' from l;

-- 4) Conta importada do sistema anterior (competência = vencimento) recebida em dinheiro
--    (a origem é gravada pela importação, não pelo usuário)
reset role;
with l as (
  insert into public.lancamentos (empresa_id, tipo, descricao, categoria_id, data_competencia, data_vencimento, valor_previsto, origem)
  values (current_setting('testes.empresa_a')::uuid, 'receber', 'Importada', pg_temp.cat('VENDAS'), '2026-09-15', '2026-09-15', 200, 'importacao')
  returning id)
insert into public.baixas (empresa_id, lancamento_id, data_pagamento, conta_financeira_id, valor_principal, forma_pagamento)
select current_setting('testes.empresa_a')::uuid, id, '2026-09-16', current_setting('testes.bb')::uuid, 200, 'dinheiro' from l;
set local role authenticated;

-- 5) Aluguel de setembro pago em setembro com juros; 6) despesa de setembro paga só em outubro
with l as (
  insert into public.lancamentos (empresa_id, tipo, descricao, categoria_id, data_competencia, data_vencimento, valor_previsto)
  values (current_setting('testes.empresa_a')::uuid, 'pagar', 'Aluguel', pg_temp.cat('4.04'), '2026-09-01', '2026-09-28', 800)
  returning id)
insert into public.baixas (empresa_id, lancamento_id, data_pagamento, conta_financeira_id, valor_principal, juros, forma_pagamento)
select current_setting('testes.empresa_a')::uuid, id, '2026-09-28', current_setting('testes.bb')::uuid, 800, 10, 'pix' from l;
with l as (
  insert into public.lancamentos (empresa_id, tipo, descricao, categoria_id, data_competencia, data_vencimento, valor_previsto)
  values (current_setting('testes.empresa_a')::uuid, 'pagar', 'Despesa paga em outubro', pg_temp.cat('4.04'), '2026-09-20', '2026-10-05', 400)
  returning id)
insert into public.baixas (empresa_id, lancamento_id, data_pagamento, conta_financeira_id, valor_principal)
select current_setting('testes.empresa_a')::uuid, id, '2026-10-05', current_setting('testes.bb')::uuid, 400 from l;

-- --------------------------------------------------------------- DRE de caixa
select is((select sum(valor) from pg_temp.caixa() as (mes date, origem text, tipo text, valor numeric, forma text, antiga boolean) where tipo = 'receita_operacional'),
          1500.00::numeric, 'receita de caixa: só o que foi recebido em setembro (sem a venda a prazo em aberto)');
select is((select sum(valor) from public.relatorio_dre_linhas(current_setting('testes.empresa_a')::uuid, '2026-09-01', '2026-09-30') where tipo = 'receita_operacional'),
          1700.00::numeric, 'na competência a venda a prazo em aberto entra e a venda de agosto não');
select is((select sum(valor) from pg_temp.caixa() as (mes date, origem text, tipo text, valor numeric, forma text, antiga boolean) where forma = 'pix'),
          1000.00::numeric, 'receita por forma: PIX');
select is((select sum(valor) from pg_temp.caixa() as (mes date, origem text, tipo text, valor numeric, forma text, antiga boolean) where forma = 'prazo'),
          300.00::numeric, 'receita por forma: boleto e vendas a prazo');
select is((select sum(valor) from pg_temp.caixa() as (mes date, origem text, tipo text, valor numeric, forma text, antiga boolean) where antiga),
          500.00::numeric, 'vendas antigas: a de agosto e a importada do sistema anterior');
select is((select sum(valor) from pg_temp.caixa() as (mes date, origem text, tipo text, valor numeric, forma text, antiga boolean) where tipo = 'despesa_operacional'),
          800.00::numeric, 'despesa de caixa: só o que foi pago em setembro');
select is((select count(*)::int from pg_temp.caixa() as (mes date, origem text, tipo text, valor numeric, forma text, antiga boolean)
            where tipo = 'despesa_operacional' and (forma is not null or antiga)),
          0, 'despesas não levam forma nem marca de venda antiga');
select is((select sum(valor) from pg_temp.caixa() as (mes date, origem text, tipo text, valor numeric, forma text, antiga boolean) where origem = 'ajuste_baixa'),
          10.00::numeric, 'juros do pagamento entram no mês do pagamento');

-- --------------------------------------------------------------- Composição
select is((select count(*)::int from public.relatorio_dre_composicao_caixa(current_setting('testes.empresa_a')::uuid, '2026-09-01', '2026-09-30',
            array['receita_operacional'], p_forma => 'pix')),
          1, 'composição filtrada pela forma PIX');
select is((select sum(valor) from public.relatorio_dre_composicao_caixa(current_setting('testes.empresa_a')::uuid, '2026-09-01', '2026-09-30',
            array['receita_operacional'], p_antiga => true)),
          500.00::numeric, 'lista das vendas antigas recebidas');
select is((select vencimento from public.relatorio_dre_composicao_caixa(current_setting('testes.empresa_a')::uuid, '2026-09-01', '2026-09-30',
            array['receita_operacional'], p_antiga => true) where descricao = 'Venda de agosto'),
          '2026-09-03'::date, 'a lista traz o vencimento da venda antiga');
select is((select count(*)::int from public.relatorio_dre_composicao_caixa(current_setting('testes.empresa_a')::uuid, '2026-09-01', '2026-09-30',
            array['receita_operacional']) where descricao = 'Venda a prazo em aberto'),
          0, 'venda em aberto não aparece na composição de caixa');
select is((select count(*)::int from public.relatorio_dre_composicao_caixa(current_setting('testes.empresa_a')::uuid, '2026-09-01', '2026-09-30',
            array['despesa_operacional', 'despesa_financeira'])),
          2, 'composição das despesas: aluguel e os juros (a despesa de outubro fica de fora)');

-- --------------------------------------------------------------- Acesso
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.relatorio_dre_linhas_caixa(current_setting('testes.empresa_a')::uuid, '2026-09-01', '2026-09-30')),
          0, 'cliente de outra empresa não vê a DRE de caixa');
select is((select count(*)::int from public.relatorio_dre_composicao_caixa(current_setting('testes.empresa_a')::uuid, '2026-09-01', '2026-09-30',
            array['receita_operacional'])),
          0, 'cliente de outra empresa não vê a composição');
reset role;
set local role anon;
select throws_ok($$select * from public.relatorio_dre_linhas_caixa(current_setting('testes.empresa_a')::uuid, '2026-09-01', '2026-09-30')$$,
                 '42501', null, 'sem login não consulta a DRE de caixa');
reset role;

select * from finish();
rollback;
