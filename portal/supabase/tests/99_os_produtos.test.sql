-- OS com os produtos usados: o total soma serviços e produtos (com o cálculo
-- de peças × comprimento do caixa e o limite de desconto do vendedor); o
-- recebimento vai em duas partes no Financeiro (mercadoria e serviço), e o
-- que quita a OS fecha os centavos; o estoque sai na entrega, volta se a OS
-- for reaberta e não sai duas vezes; o estorno desfaz as duas partes; o total
-- não fica menor que o recebido; quem opera não vê o custo; outra empresa não vê.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(20);

\ir 00_setup.sql.inc

create function pg_temp.a() returns uuid language sql as $$ select current_setting('testes.empresa_a')::uuid $$;
create function pg_temp.v(p text) returns uuid language sql as $$ select current_setting('t.' || p)::uuid $$;
create function pg_temp.receitas(p_os uuid) returns text language sql as $$
  select string_agg(c.codigo_sistema || '=' || s.total, ',' order by c.codigo_sistema)
    from (select l.categoria_id, sum(l.valor_previsto) as total from public.lancamentos l
           where l.origem = 'os' and l.origem_referencia = p_os::text and l.situacao <> 'cancelado' group by l.categoria_id) s
    join public.categorias_financeiras c on c.id = s.categoria_id
$$;
create function pg_temp.estoque(p text) returns numeric language sql as $$ select estoque_atual from public.nfe_produtos where id = current_setting('t.' || p)::uuid $$;

-- Escritório liga as OS e a Loja (vendedor com até 5% de desconto)
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
update public.empresas set ferramentas_desligadas = array_remove(ferramentas_desligadas, 'os') where id = pg_temp.a();
set local role authenticated;
select public.gestao_configurar(pg_temp.a(), '{"ativa": true, "perfil_fiscal": "comercio", "desconto_maximo_operador": "5"}');
reset role;

-- Produtos do estoque: caibro em m³ (5 × 6 cm) e prego por unidade
insert into public.nfe_produtos (id, empresa_id, codigo, descricao, ncm, unidade, valor_unitario, controla_estoque, estoque_atual, custo_medio, espessura_cm, largura_cm)
values ('00000000-0000-4000-8000-0000000000a1', pg_temp.a(), 'CAI56', 'Caibro 5x6', '44071100', 'M3', 2000, true, 1, 1200, 5, 6),
       ('00000000-0000-4000-8000-0000000000a2', pg_temp.a(), 'PRE17', 'Prego 17x27', '73170090', 'UN', 0.5, true, 100, 0.2, null, null);
select set_config('t.caibro', '00000000-0000-4000-8000-0000000000a1', true);
select set_config('t.prego', '00000000-0000-4000-8000-0000000000a2', true);

-- Colaborador b2: opera as OS e vende (não é gerente, não vê custos)
update public.empresa_membros set permissoes = array['empresa.ver', 'os.operar', 'gestao.vender']
 where empresa_id = pg_temp.a() and user_id = '00000000-0000-0000-0000-0000000000b2';

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('t.corte', public.os_servico_salvar(pg_temp.a(), null,
  '{"nome": "Corte de vigamento", "unidade": "chapa", "minutos_por_unidade": "4", "valor_unitario": "15.00"}')::text, true);
reset role;

-- 1. OS com serviço e produtos (o colaborador abre)
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('t.os', public.os_salvar(pg_temp.a(), null, jsonb_build_object(
  'cliente_nome', 'Pedro Construtor',
  'itens', jsonb_build_array(jsonb_build_object('servico_id', current_setting('t.corte'), 'quantidade', 2)),
  'produtos', jsonb_build_array(
    jsonb_build_object('produto_id', current_setting('t.caibro'), 'pecas', 10, 'comprimento_m', 3),
    jsonb_build_object('produto_id', current_setting('t.prego'), 'quantidade', 50))))::text, true);
select is((select (valor_servicos, valor_produtos, valor_total)::text from public.os_ordens where id = pg_temp.v('os')), '(30.00,205.00,235.00)',
  'total = serviços (2 × 15) + produtos (0,09 m³ × 2.000 + 50 × 0,50)');
select is((select string_agg(codigo || ':' || quantidade || '=' || total, ',' order by posicao) from public.os_produtos where ordem_id = pg_temp.v('os')),
  'CAI56:0.0900=180.00,PRE17:50.0000=25.00', 'caibro pelas peças × comprimento e prego pela quantidade');
select throws_like(format($$select public.os_salvar(%L, %L, jsonb_build_object('cliente_nome', 'Pedro Construtor',
    'itens', jsonb_build_array(jsonb_build_object('servico_id', %L, 'quantidade', 2)),
    'produtos', jsonb_build_array(jsonb_build_object('produto_id', %L, 'quantidade', 50, 'desconto', 20))))$$,
    pg_temp.a(), pg_temp.v('os'), current_setting('t.corte'), current_setting('t.prego')),
  '%limite do operador%', 'o limite de desconto do vendedor vale para os produtos da OS');
select throws_ok($$select custo_unitario from public.os_produtos$$, '42501', null, 'quem opera a OS não vê o custo dos produtos');
select is(pg_temp.estoque('caibro'), 1.0000::numeric(18,4), 'aberta a OS, o estoque ainda não sai');
reset role;

-- 2. Recebimento em duas partes (o titular abre o caixa e recebe)
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select public.gestao_caixa_abrir(pg_temp.a(), 'Caixa 1', 100);
select set_config('t.pg1', public.os_pagamento_registrar(pg_temp.v('os'), '{"forma": "dinheiro", "valor": "100"}')::text, true);
select is(pg_temp.receitas(pg_temp.v('os')), 'SERVICOS=12.77,VENDAS=87.23', 'sinal de R$ 100: 87,23 de mercadoria e 12,77 de serviço (proporção da OS)');
select is((select valor_produtos from public.os_pagamentos where id = pg_temp.v('pg1')), 87.23::numeric(12,2), 'o recebimento guarda a parte dos produtos');
select public.os_pagamento_registrar(pg_temp.v('os'), '{"forma": "pix", "valor": "135"}');
select is(pg_temp.receitas(pg_temp.v('os')), 'SERVICOS=30.00,VENDAS=205.00', 'o recebimento que quita fecha os centavos: 205 de mercadoria e 30 de serviço');

-- 3. Estoque: sai na entrega, volta na reabertura e não sai duas vezes
select public.os_mover(pg_temp.v('os'), 'pronta');
select public.os_entregar(pg_temp.v('os'), '{"retirado_por": "Pedro"}');
select is((pg_temp.estoque('caibro'), pg_temp.estoque('prego'))::text, '(0.9100,50.0000)', 'entregue: 0,09 m³ de caibro e 50 pregos saem do estoque');
reset role;
select is((select count(*)::int from public.estoque_movimentos where os_ordem_id = pg_temp.v('os') and tipo = 'uso_os'), 2, 'as saídas ficam ligadas à OS');
select is((select custo_unitario from public.os_produtos where ordem_id = pg_temp.v('os') and codigo = 'CAI56'), 1200::numeric(18,6), 'guarda o custo do produto na saída');
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select public.os_mover(pg_temp.v('os'), 'pronta');
select is((pg_temp.estoque('caibro'), pg_temp.estoque('prego'))::text, '(1.0000,100.0000)', 'reaberta pelo gerente: os produtos voltam ao estoque');
select public.os_entregar(pg_temp.v('os'), '{"retirado_por": "Pedro"}');
select is(pg_temp.estoque('caibro'), 0.9100::numeric(18,4), 'entregue de novo: sai uma vez só');
select ok((select estoque_baixado_em is not null from public.os_ordens where id = pg_temp.v('os')), 'a OS marca quando o estoque saiu');

-- 4. Estorno: desfaz as duas partes do recebimento
select public.os_pagamento_estornar(pg_temp.v('pg1'), 'Teste de estorno');
select is((select count(*)::int from public.lancamentos l join public.os_pagamentos p on l.id in (p.lancamento_id, p.lancamento_produtos_id)
            where p.id = pg_temp.v('pg1') and l.situacao = 'cancelado'), 2, 'o estorno cancela o título da mercadoria e o do serviço');
select is(pg_temp.receitas(pg_temp.v('os')), 'SERVICOS=17.23,VENDAS=117.77', 'sobra no Financeiro só o segundo recebimento');

-- 5. Com recebimento, o total não fica menor que o recebido
select set_config('t.os2', public.os_salvar(pg_temp.a(), null, jsonb_build_object(
  'cliente_nome', 'Maria Obra',
  'itens', jsonb_build_array(jsonb_build_object('servico_id', current_setting('t.corte'), 'quantidade', 1)),
  'produtos', jsonb_build_array(jsonb_build_object('produto_id', current_setting('t.prego'), 'quantidade', 20))))::text, true);
select public.os_pagamento_registrar(pg_temp.v('os2'), '{"forma": "pix", "valor": "25"}');
select throws_like(format($$select public.os_salvar(%L, %L, jsonb_build_object('cliente_nome', 'Maria Obra',
    'itens', jsonb_build_array(jsonb_build_object('servico_id', %L, 'quantidade', 1))))$$, pg_temp.a(), pg_temp.v('os2'), current_setting('t.corte')),
  '%menor que o já recebido%', 'tirar o produto deixaria o total menor que o recebido');
-- Cancelada antes da entrega, nada sai do estoque
select public.os_pagamento_estornar((select id from public.os_pagamentos where ordem_id = pg_temp.v('os2')), 'Cliente desistiu');
select public.os_cancelar(pg_temp.v('os2'), 'Cliente desistiu');
select is(pg_temp.estoque('prego'), 50.0000::numeric(18,4), 'OS cancelada: o estoque não muda');
reset role;

-- 6. NF-e: quem não emite nota não liga nota à OS; outra empresa não vê os produtos
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_ok(format($$select public.os_vincular_nfe(%L, gen_random_uuid())$$, pg_temp.v('os')), '42501', null, 'quem não emite NF-e não liga nota à OS');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.os_produtos), 0, 'outra empresa não vê os produtos da OS');
reset role;

select * from finish();
rollback;
