-- Caixa único da loja: com a opção ligada, o balcão vende no caixa que o dono
-- abriu (sem abrir o próprio) e tudo sai junto no fechamento; não se abre um
-- segundo caixa; sangria e fechamento continuam só com quem abriu ou gerencia.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(15);

\ir 00_setup.sql.inc

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.gestao_configurar(current_setting('testes.empresa_a')::uuid, '{"ativa": true, "perfil_fiscal": "comercio"}');
reset role;
-- b1: dono (titular); b2: balcão (só vende)
update public.empresa_membros set permissoes = array['empresa.ver', 'gestao.vender']
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b2';

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.p1', public.gestao_produto_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"codigo": "TABUA-1", "descricao": "Tábua 30cm", "ncm": "44071100", "unidade": "UN", "valor_unitario": 25}')::text, true);
select public.gestao_estoque_lancar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'tipo', 'entrada_manual', 'produto_id', current_setting('testes.p1'), 'quantidade', 100, 'custo_unitario', 10));
select set_config('testes.caixa', public.gestao_caixa_abrir(current_setting('testes.empresa_a')::uuid, 'Caixa 1', 50)::text, true);
-- O dono vende 2 tábuas
select public.gestao_venda_finalizar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'sessao_id', current_setting('testes.caixa'),
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 2)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'dinheiro', 'valor', 50))));
reset role;

-- Sem a opção: o balcão não vende no caixa do dono
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_like(format('select public.gestao_venda_finalizar(%L, %L)', current_setting('testes.empresa_a'), jsonb_build_object(
  'sessao_id', current_setting('testes.caixa'),
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 1)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'dinheiro', 'valor', 25)))),
  '%aberto por outra pessoa%', 'sem o caixa único, o balcão precisa do próprio caixa');
select is(app.caixa_unico(current_setting('testes.empresa_a')::uuid), false, 'a opção começa desligada');
-- Quem só vende não liga a opção
select throws_ok(format('select public.loja_caixa_unico_definir(%L, true)', current_setting('testes.empresa_a')), '42501', null,
  'quem só vende não liga o caixa único');
reset role;

-- O dono liga o caixa único
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select lives_ok(format('select public.loja_caixa_unico_definir(%L, true)', current_setting('testes.empresa_a')), 'quem gerencia liga o caixa único');
reset role;
select is((select caixa_unico from public.gestao_config where empresa_id = current_setting('testes.empresa_a')::uuid), true, 'a opção fica gravada');

-- Agora o balcão vende no caixa aberto pelo dono
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('testes.venda_b2', (public.gestao_venda_finalizar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'sessao_id', current_setting('testes.caixa'),
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 3)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'dinheiro', 'valor', 75)))) ->> 'id'), true);
reset role;
select is((select sessao_id::text from public.vendas where id = current_setting('testes.venda_b2')::uuid), current_setting('testes.caixa'),
  'a venda do balcão entra no caixa do dono');
select is((select vendedor_id from public.vendas where id = current_setting('testes.venda_b2')::uuid), '00000000-0000-0000-0000-0000000000b2'::uuid,
  'e fica registrado que foi o balcão quem vendeu');

select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
-- Com um caixa aberto, não se abre outro
select throws_like(format('select public.gestao_caixa_abrir(%L, %L, 0)', current_setting('testes.empresa_a'), 'Caixa 2'),
  '%Já tem um caixa aberto%', 'com o caixa único, o balcão não abre um segundo caixa');
-- Sangria e fechamento continuam com quem abriu (ou gerencia)
select throws_like(format('select public.gestao_caixa_movimento(%L, %L, 10, %L, null)', current_setting('testes.caixa'), 'sangria', 'Troco'),
  '%Só quem abriu o caixa%', 'o balcão não faz sangria no caixa do dono');
select throws_like(format('select public.gestao_caixa_fechar(%L, 175, null)', current_setting('testes.caixa')),
  '%Só quem abriu o caixa%', 'o balcão não fecha o caixa do dono');
reset role;

-- O dono fecha: as vendas dos dois saem juntas
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select lives_ok(format('select public.gestao_caixa_fechar(%L, 175, null)', current_setting('testes.caixa')), 'o dono fecha o caixa');
reset role;
select is((select (resumo ->> 'vendas_quantidade')::int from public.caixa_sessoes where id = current_setting('testes.caixa')::uuid), 2,
  'o fechamento traz as vendas do dono e do balcão');

-- Sem caixa aberto, o balcão pode abrir o caixa do dia
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select lives_ok(format('select public.gestao_caixa_abrir(%L, %L, 0)', current_setting('testes.empresa_a'), 'Caixa 1'),
  'sem caixa aberto, quem vende abre o caixa');
reset role;

-- Os recebimentos (ordem de serviço, clínica e hotel) também usam o caixa aberto da loja
select is((select count(*)::int from pg_proc where oid in ('public.os_pagamento_registrar(uuid,jsonb)'::regprocedure,
  'public.vet_pagamento_registrar(uuid,jsonb)'::regprocedure, 'public.hotel_pagamento_registrar(uuid,jsonb)'::regprocedure,
  'public.hotel_extras_recibo_lancar(uuid,jsonb)'::regprocedure) and prosrc like '%app.caixa_unico(empresa_id)%'), 4,
  'os recebimentos procuram o caixa aberto da loja com o caixa único');

-- Com mais de um caixa esquecido aberto, vale o aberto mais recentemente (o do dia)
select is((select count(*)::int from pg_proc where oid in ('public.vet_pagamento_registrar(uuid,jsonb)'::regprocedure,
  'public.hotel_pagamento_registrar(uuid,jsonb)'::regprocedure, 'public.hotel_extras_recibo_lancar(uuid,jsonb)'::regprocedure,
  'public.os_pagamento_registrar(uuid,jsonb)'::regprocedure) and prosrc like '%aberto_em desc limit 1%'), 4,
  'os recebimentos usam o caixa aberto mais recente');

select * from finish();
rollback;
