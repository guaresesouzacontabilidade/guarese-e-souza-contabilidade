-- Desconto só no total: com a opção ligada, venda e orçamento recusam desconto
-- por produto e aceitam desconto no total; desligada, os dois continuam; só o
-- escritório ou quem gerencia a loja muda a opção; outra empresa não muda.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(10);

\ir 00_setup.sql.inc

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.gestao_configurar(current_setting('testes.empresa_a')::uuid, '{"ativa": true, "perfil_fiscal": "comercio"}');
reset role;

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.tabua', public.gestao_produto_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'descricao', 'Tábua de pinus 2,5x30', 'ncm', '44071100', 'unidade', 'UN', 'valor_unitario', 100))::text, true);
select public.gestao_estoque_lancar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'tipo', 'entrada_manual', 'produto_id', current_setting('testes.tabua'), 'quantidade', 50, 'custo_unitario', 40));
select public.gestao_caixa_abrir(current_setting('testes.empresa_a')::uuid, 'Caixa 1', 0);
select set_config('testes.sessao', (select id::text from public.caixa_sessoes where empresa_id = current_setting('testes.empresa_a')::uuid and status = 'aberto'), true);

-- Desligada (padrão): desconto no produto continua valendo
select is((select desconto_so_no_total from public.gestao_config where empresa_id = current_setting('testes.empresa_a')::uuid), false, 'a opção vem desligada');
select lives_ok(format($$select public.gestao_orcamento_salvar(%L, null, jsonb_build_object('cliente_nome', 'Ana',
  'itens', jsonb_build_array(jsonb_build_object('produto_id', %L, 'quantidade', 2, 'desconto', 10))))$$,
  current_setting('testes.empresa_a'), current_setting('testes.tabua')), 'desligada: orçamento aceita desconto no produto');

-- Liga (titular que gerencia a loja)
select lives_ok(format($$select public.gestao_desconto_configurar(%L, true)$$, current_setting('testes.empresa_a')), 'quem gerencia a loja liga a opção');

select throws_like(format($$select public.gestao_orcamento_salvar(%L, null, jsonb_build_object('cliente_nome', 'Ana',
  'itens', jsonb_build_array(jsonb_build_object('produto_id', %L, 'quantidade', 2, 'desconto', 10))))$$,
  current_setting('testes.empresa_a'), current_setting('testes.tabua')),
  '%desconto é dado só no total%', 'ligada: orçamento com desconto no produto é recusado');
select throws_like(format($$select public.gestao_venda_finalizar(%L, jsonb_build_object('sessao_id', %L,
  'itens', jsonb_build_array(jsonb_build_object('produto_id', %L, 'quantidade', 1, 'desconto', 5)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'pix', 'valor', 95))))$$,
  current_setting('testes.empresa_a'), current_setting('testes.sessao'), current_setting('testes.tabua')),
  '%desconto é dado só no total%', 'ligada: venda com desconto no produto é recusada');
select lives_ok(format($$select public.gestao_venda_finalizar(%L, jsonb_build_object('sessao_id', %L, 'desconto', 5,
  'itens', jsonb_build_array(jsonb_build_object('produto_id', %L, 'quantidade', 1)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'pix', 'valor', 95))))$$,
  current_setting('testes.empresa_a'), current_setting('testes.sessao'), current_setting('testes.tabua')),
  'ligada: desconto no total da venda é aceito');
select is((select total from public.vendas where empresa_id = current_setting('testes.empresa_a')::uuid and tipo = 'venda' order by created_at desc limit 1),
  95.00::numeric, 'a venda fica com o desconto do total');

-- Colaborador sem "Gerenciar a loja" não muda a opção
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_ok(format($$select public.gestao_desconto_configurar(%L, false)$$, current_setting('testes.empresa_a')),
  null, null, 'colaborador sem permissão não muda a opção');

-- Cliente de outra empresa não muda
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_ok(format($$select public.gestao_desconto_configurar(%L, false)$$, current_setting('testes.empresa_a')),
  null, null, 'cliente de outra empresa não muda a opção');
reset role;

-- Desligando, o desconto no produto volta a valer
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select public.gestao_desconto_configurar(current_setting('testes.empresa_a')::uuid, false);
select lives_ok(format($$select public.gestao_orcamento_salvar(%L, null, jsonb_build_object('cliente_nome', 'Ana',
  'itens', jsonb_build_array(jsonb_build_object('produto_id', %L, 'quantidade', 2, 'desconto', 10))))$$,
  current_setting('testes.empresa_a'), current_setting('testes.tabua')), 'desligada de novo: desconto no produto volta a valer');
reset role;

select * from finish();
rollback;
