-- Alterar a venda do dia: só com a permissão "Alterar vendas do dia", no mesmo
-- dia, com o caixa aberto e sem parcela recebida. Muda preço, quantidade,
-- desconto e pagamentos; o estoque recebe só a diferença; o financeiro é
-- refeito; fica o histórico (antes e depois) e o dono é avisado no sino.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(22);

\ir 00_setup.sql.inc

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.gestao_configurar(current_setting('testes.empresa_a')::uuid, '{"ativa": true, "perfil_fiscal": "comercio", "permitir_venda_prazo": true}');
reset role;
-- b2: balcão (só vende)
update public.empresa_membros set permissoes = array['empresa.ver', 'gestao.vender']
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b2';

select ok((select 'gestao.alterar' = any(permissoes) from public.empresa_membros
  where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b1'),
  'o dono já vem com a permissão de alterar vendas');
select ok(not ('gestao.alterar' = any(app.permissoes_padrao('cliente_colaborador'))) and not ('gestao.alterar' = any(app.permissoes_padrao('equipe'))),
  'colaborador e escritório não vêm com ela');

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.p1', public.gestao_produto_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"codigo": "CAIBRO-1", "descricao": "Caibro 5x5", "ncm": "44071100", "unidade": "UN", "valor_unitario": 100}')::text, true);
select set_config('testes.p2', public.gestao_produto_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"codigo": "RIPA-1", "descricao": "Ripa 5x2", "ncm": "44071100", "unidade": "UN", "valor_unitario": 50}')::text, true);
select public.gestao_estoque_lancar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'tipo', 'entrada_manual', 'produto_id', current_setting('testes.p1'), 'quantidade', 50, 'custo_unitario', 40));
select public.gestao_estoque_lancar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'tipo', 'entrada_manual', 'produto_id', current_setting('testes.p2'), 'quantidade', 10, 'custo_unitario', 20));
reset role;
insert into public.contrapartes (empresa_id, nome) values (current_setting('testes.empresa_a')::uuid, 'Cliente Fiado Teste');
select set_config('testes.cli', (select id::text from public.contrapartes where nome = 'Cliente Fiado Teste'), true);

-- Venda: 4 caibros a R$ 100 = R$ 400 no dinheiro
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('testes.caixa', public.gestao_caixa_abrir(current_setting('testes.empresa_a')::uuid, 'Caixa 1', 0)::text, true);
select set_config('testes.venda', (public.gestao_venda_finalizar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'sessao_id', current_setting('testes.caixa'),
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 4)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'dinheiro', 'valor', 400)))) ->> 'id'), true);
select is((select total from public.vendas where id = current_setting('testes.venda')::uuid), 400.00::numeric(15,2), 'a venda continua igual (R$ 400)');

-- Quem só vende não altera
select throws_ok(format('select public.gestao_venda_alterar(%L, %L)', current_setting('testes.venda'), jsonb_build_object(
  'motivo', 'Preço errado',
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 4, 'preco_unitario', 90)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'dinheiro', 'valor', 360)))), '42501', null,
  'sem a permissão, o balcão não altera a venda');
reset role;

-- O dono liga a permissão para b2 (e ela traz a de vender junto)
update public.empresa_membros set permissoes = array['empresa.ver', 'gestao.alterar']
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b2';
select ok((select 'gestao.vender' = any(permissoes) from public.empresa_membros
  where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b2'),
  'alterar vendas traz a permissão de vender');

select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_like(format('select public.gestao_venda_alterar(%L, %L)', current_setting('testes.venda'), jsonb_build_object(
  'motivo', ' ',
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 4, 'preco_unitario', 90)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'dinheiro', 'valor', 360)))),
  '%motivo%', 'sem motivo não altera');
select throws_like(format('select public.gestao_venda_alterar(%L, %L)', current_setting('testes.venda'), jsonb_build_object(
  'motivo', 'Preço errado',
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 4, 'preco_unitario', 90)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'dinheiro', 'valor', 400)))),
  '%soma dos pagamentos%', 'os pagamentos precisam fechar com o novo total');
select throws_like(format('select public.gestao_venda_alterar(%L, %L)', current_setting('testes.venda'), jsonb_build_object(
  'motivo', 'Mais ripas',
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p2'), 'quantidade', 11, 'preco_unitario', 50)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'dinheiro', 'valor', 550)))),
  '%Estoque insuficiente%', 'não vende mais do que há no estoque');

-- Altera: 3 caibros a R$ 90 + 2 ripas a R$ 50 = R$ 370, desconto R$ 20 = R$ 350; recebeu R$ 400 (troco R$ 50)
select lives_ok(format('select public.gestao_venda_alterar(%L, %L)', current_setting('testes.venda'), jsonb_build_object(
  'motivo', 'Preço do caibro errado e faltou a ripa',
  'desconto', 20,
  'itens', jsonb_build_array(
    jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 3, 'preco_unitario', 90),
    jsonb_build_object('produto_id', current_setting('testes.p2'), 'quantidade', 2, 'preco_unitario', 50)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'dinheiro', 'valor', 350, 'valor_recebido', 400)))),
  'com a permissão, no mesmo dia e com o caixa aberto, altera');
reset role;

select results_eq(format('select numero > 0, subtotal, desconto, total, troco, alterada_em is not null from public.vendas where id = %L', current_setting('testes.venda')),
  $$values (true, 370.00::numeric(15,2), 20.00::numeric(15,2), 350.00::numeric(15,2), 50.00::numeric(15,2), true)$$,
  'a venda fica com os valores novos e marcada como alterada');
select results_eq(format($$select produto_id::text, quantidade, preco_unitario from public.venda_itens where venda_id = %L order by ordem$$, current_setting('testes.venda')),
  format($$values (%L, 3::numeric, 90::numeric), (%L, 2::numeric, 50::numeric)$$, current_setting('testes.p1'), current_setting('testes.p2')),
  'os itens são os novos');
select results_eq(format($$select (select estoque_atual from public.nfe_produtos where id = %L), (select estoque_atual from public.nfe_produtos where id = %L)$$,
  current_setting('testes.p1'), current_setting('testes.p2')),
  $$values (47::numeric, 8::numeric)$$, 'o estoque acerta pela diferença (caibro 50 − 3, ripa 10 − 2)');
select results_eq(format($$select quantidade from public.estoque_movimentos where venda_id = %L and tipo = 'alteracao_venda' order by quantidade$$, current_setting('testes.venda')),
  $$values (-2::numeric), (1::numeric)$$, 'no histórico do estoque entram só as diferenças da alteração');
select results_eq(format($$select coalesce(sum(valor_previsto) filter (where situacao <> 'cancelado'), 0), count(*) filter (where situacao = 'cancelado')::int
  from public.lancamentos where origem = 'venda' and origem_referencia = %L$$, current_setting('testes.venda')),
  $$values (350.00::numeric, 1)$$, 'o financeiro fica com R$ 350 recebidos e o lançamento antigo cancelado');
select results_eq(format($$select (antes ->> 'total')::numeric, (depois ->> 'total')::numeric, motivo, alterada_por::text from public.venda_alteracoes where venda_id = %L$$, current_setting('testes.venda')),
  $$values (400::numeric, 350::numeric, 'Preço do caibro errado e faltou a ripa'::text, '00000000-0000-0000-0000-0000000000b2'::text)$$,
  'fica guardado como estava, como ficou, o motivo e quem alterou');
select is((select count(*)::int from public.notificacoes where user_id = '00000000-0000-0000-0000-0000000000b1' and tipo = 'venda_alterada'), 1,
  'o dono recebe aviso no sino');

-- Venda de outro dia não muda
update public.vendas set data = data - 1 where id = current_setting('testes.venda')::uuid;
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_like(format('select public.gestao_venda_alterar(%L, %L)', current_setting('testes.venda'), jsonb_build_object(
  'motivo', 'De novo',
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 1, 'preco_unitario', 100)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'dinheiro', 'valor', 100)))),
  '%mesmo dia%', 'venda de outro dia não pode ser alterada');
reset role;
update public.vendas set data = data + 1 where id = current_setting('testes.venda')::uuid;

-- Caixa fechado não muda
update public.caixa_sessoes set status = 'fechado', fechado_em = now() where id = current_setting('testes.caixa')::uuid;
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_like(format('select public.gestao_venda_alterar(%L, %L)', current_setting('testes.venda'), jsonb_build_object(
  'motivo', 'De novo',
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 1, 'preco_unitario', 100)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'dinheiro', 'valor', 100)))),
  '%caixa desta venda já foi fechado%', 'com o caixa fechado não altera');
reset role;
update public.caixa_sessoes set status = 'aberto', fechado_em = null where id = current_setting('testes.caixa')::uuid;

-- Venda a prazo com parcela já recebida não muda
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('testes.venda2', (public.gestao_venda_finalizar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'sessao_id', current_setting('testes.caixa'), 'cliente_id', current_setting('testes.cli'),
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 2)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'a_prazo', 'valor', 200, 'parcelas', 2, 'primeiro_vencimento', current_date + 30)))) ->> 'id'), true);
reset role;
insert into public.baixas (empresa_id, lancamento_id, tipo, data_pagamento, conta_financeira_id, valor_principal, forma_pagamento, origem)
select l.empresa_id, l.id, 'receber', current_date, (select conta_dinheiro_id from public.gestao_config where empresa_id = l.empresa_id), l.valor_previsto, 'pix', 'manual'
  from public.lancamentos l where l.origem = 'venda' and l.origem_referencia = current_setting('testes.venda2') and l.parcela_numero = 1;
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_like(format('select public.gestao_venda_alterar(%L, %L)', current_setting('testes.venda2'), jsonb_build_object(
  'motivo', 'Preço errado',
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 2, 'preco_unitario', 90)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'a_prazo', 'valor', 180, 'parcelas', 2, 'primeiro_vencimento', current_date + 30)))),
  '%já foi recebida%', 'com parcela já recebida não altera');
select throws_ok($$insert into public.venda_alteracoes (empresa_id, venda_id, motivo, antes, depois)
  values (current_setting('testes.empresa_a')::uuid, current_setting('testes.venda')::uuid, 'Inventado', '{}', '{}')$$,
  '42501', null, 'ninguém grava histórico de alteração pelo navegador');
reset role;

-- Outra empresa não altera nem vê
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_ok(format('select public.gestao_venda_alterar(%L, %L)', current_setting('testes.venda'), jsonb_build_object(
  'motivo', 'Invasão',
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 1, 'preco_unitario', 1)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'dinheiro', 'valor', 1)))), '42501', null,
  'outra empresa não altera a venda');
select is((select count(*)::int from public.venda_alteracoes), 0, 'nem vê o histórico de alterações');
reset role;

select * from finish();
rollback;
