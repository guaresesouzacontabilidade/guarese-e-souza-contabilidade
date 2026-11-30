-- Pedido de compra por medidas (madeira): grade de comprimentos no produto (só
-- quem gerencia a loja), item lançado pelas peças de cada comprimento e a
-- quantidade calculada no servidor pela unidade do produto (M3 → m³, M →
-- metros lineares, UN → peças), com o preço por essa unidade.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(11);

\ir 00_setup.sql.inc

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.gestao_configurar(current_setting('testes.empresa_a')::uuid, '{"ativa": true, "perfil_fiscal": "comercio"}');
reset role;
update public.empresa_membros set permissoes = array['empresa.ver', 'gestao.vender']
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b2';

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.forn', public.gestao_contraparte_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'papel', 'fornecedor', 'nome', 'Madeireira do Norte', 'documento', '11.222.333/0001-81'))::text, true);
select set_config('testes.m3', public.gestao_produto_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"codigo": "VIG-514", "descricao": "Vigota quarubarana 5x14", "ncm": "44072990", "unidade": "M3", "valor_unitario": 2500}')::text, true);
select set_config('testes.un', public.gestao_produto_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"codigo": "CAI-55", "descricao": "Caibro 5x5", "ncm": "44072990", "unidade": "UN", "valor_unitario": 30}')::text, true);
select set_config('testes.m', public.gestao_produto_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"codigo": "RIP-52", "descricao": "Ripa 5x2", "ncm": "44072990", "unidade": "M", "valor_unitario": 3}')::text, true);
reset role;
update public.nfe_produtos set espessura_cm = 5, largura_cm = 14 where id = current_setting('testes.m3')::uuid;

-- Grade de comprimentos do produto
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is(public.gestao_produto_comprimentos(current_setting('testes.empresa_a')::uuid, current_setting('testes.m3')::uuid,
  array[8.5, 1, 1.5, 1, 2.25]::numeric[]), array[1.00, 1.50, 2.25, 8.50]::numeric[], 'a grade fica em ordem e sem repetir');
select throws_like(format($$select public.gestao_produto_comprimentos(%L, %L, array[0.05]::numeric[])$$,
  current_setting('testes.empresa_a'), current_setting('testes.m3')), '%0,10 a 30%', 'comprimento fora do limite não entra');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_ok(format($$select public.gestao_produto_comprimentos(%L, %L, array[2]::numeric[])$$,
  current_setting('testes.empresa_a'), current_setting('testes.m3')), '42501', null, 'quem só vende não muda a grade');
reset role;

-- Pedido com as medidas do romaneio (5×14: 241 peças, 1.350 m, 9,450 m³) a R$ 1.399,61 o m³
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.ped', public.compras_pedido_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'fornecedor_id', current_setting('testes.forn'), 'primeiro_vencimento', current_date + 30,
  'itens', jsonb_build_array(
    jsonb_build_object('produto_id', current_setting('testes.m3'), 'preco_unitario', 1399.61, 'medidas', jsonb_build_array(
      jsonb_build_object('comprimento_m', 2.5, 'pecas', 2), jsonb_build_object('comprimento_m', 3, 'pecas', 21),
      jsonb_build_object('comprimento_m', 3.5, 'pecas', 12), jsonb_build_object('comprimento_m', 4, 'pecas', 17),
      jsonb_build_object('comprimento_m', 4.5, 'pecas', 37), jsonb_build_object('comprimento_m', 5, 'pecas', 21),
      jsonb_build_object('comprimento_m', 5.5, 'pecas', 8), jsonb_build_object('comprimento_m', 6, 'pecas', 14),
      jsonb_build_object('comprimento_m', 6.5, 'pecas', 54), jsonb_build_object('comprimento_m', 7, 'pecas', 10),
      jsonb_build_object('comprimento_m', 7.5, 'pecas', 17), jsonb_build_object('comprimento_m', 8, 'pecas', 28),
      jsonb_build_object('comprimento_m', 10.5, 'pecas', 0))),
    jsonb_build_object('produto_id', current_setting('testes.un'), 'preco_unitario', 30, 'espessura_cm', 5, 'largura_cm', 5,
      'medidas', jsonb_build_array(jsonb_build_object('comprimento_m', 3, 'pecas', 10), jsonb_build_object('comprimento_m', 3, 'pecas', 5),
                                   jsonb_build_object('comprimento_m', 4, 'pecas', 5))),
    jsonb_build_object('produto_id', current_setting('testes.m'), 'preco_unitario', 3,
      'medidas', jsonb_build_array(jsonb_build_object('comprimento_m', 2, 'pecas', 10), jsonb_build_object('comprimento_m', 2.5, 'pecas', 4))),
    jsonb_build_object('produto_id', current_setting('testes.un'), 'quantidade', 3, 'preco_unitario', 30))))::text, true);
reset role;
select is((select array[quantidade::text, total::text, pecas::text, metros_lineares::text, jsonb_array_length(medidas)::text]
             from public.compras_pedido_itens where pedido_id = current_setting('testes.ped')::uuid and ordem = 1),
  array['9.4500', '13226.31', '241', '1350.000', '12'], 'm³: 241 peças, 1.350 m e 9,450 m³ (o comprimento sem peças fica fora); total pelo preço do m³');
select is((select array[quantidade::text, pecas::text, metros_lineares::text, espessura_cm::text, largura_cm::text, medidas::text]
             from public.compras_pedido_itens where pedido_id = current_setting('testes.ped')::uuid and ordem = 2),
  array['20.0000', '20', '65.000', '5.00', '5.00', '[{"pecas": 15, "comprimento_m": 3}, {"pecas": 5, "comprimento_m": 4}]'],
  'UN: a quantidade é o número de peças; o mesmo comprimento repetido é somado; a bitola do item fica guardada');
select is((select quantidade from public.compras_pedido_itens where pedido_id = current_setting('testes.ped')::uuid and ordem = 3),
  30.0000::numeric(15,4), 'M: a quantidade é a soma dos metros lineares');
select is((select array[quantidade::text, coalesce(pecas::text, '-'), coalesce(medidas::text, '-')]
             from public.compras_pedido_itens where pedido_id = current_setting('testes.ped')::uuid and ordem = 4),
  array['3.0000', '-', '-'], 'item sem medidas continua pela quantidade digitada');
select is((select total from public.compras_pedidos where id = current_setting('testes.ped')::uuid),
  (13226.31 + 600 + 90 + 90)::numeric(15,2), 'o total do pedido soma os itens');

-- Erros
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_like(format($$select public.compras_pedido_salvar(%L, null, %L)$$, current_setting('testes.empresa_a'), jsonb_build_object(
  'fornecedor_id', current_setting('testes.forn'), 'primeiro_vencimento', current_date + 30,
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.m3'), 'preco_unitario', 1,
    'medidas', jsonb_build_array(jsonb_build_object('comprimento_m', 3, 'pecas', 0)))))),
  '%ao menos um comprimento%', 'medidas sem nenhuma peça não salvam');
select throws_like(format($$select public.compras_pedido_salvar(%L, null, %L)$$, current_setting('testes.empresa_a'), jsonb_build_object(
  'fornecedor_id', current_setting('testes.forn'), 'primeiro_vencimento', current_date + 30,
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.m3'), 'preco_unitario', 1,
    'medidas', jsonb_build_array(jsonb_build_object('comprimento_m', 3, 'pecas', 2.5)))))),
  '%peças inválida%', 'peça quebrada não entra');
reset role;
update public.nfe_produtos set espessura_cm = null, largura_cm = null where id = current_setting('testes.m3')::uuid;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_like(format($$select public.compras_pedido_salvar(%L, null, %L)$$, current_setting('testes.empresa_a'), jsonb_build_object(
  'fornecedor_id', current_setting('testes.forn'), 'primeiro_vencimento', current_date + 30,
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.m3'), 'preco_unitario', 1,
    'medidas', jsonb_build_array(jsonb_build_object('comprimento_m', 3, 'pecas', 2)))))),
  '%espessura e a largura%', 'm³ sem a bitola pede espessura e largura');
reset role;

select * from finish();
rollback;
