-- OS junto com a venda: formas de entrega (as padrão nascem na primeira
-- consulta); com a opção "toda venda gera OS" ligada, a venda só é gravada
-- com a OS (pelo caminho novo e também pela trava no fim da transação); a OS
-- da venda nasce sem serviço, com a forma de entrega, o prazo pela meta e o
-- endereço quando a forma pede; não leva produtos (já estão na venda); uma OS
-- por venda; quem só vende abre a OS da venda; venda cancelada cancela a OS;
-- os horários do indicador (início, venda finalizada, OS entregue).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(23);

\ir 00_setup.sql.inc

create function pg_temp.a() returns uuid language sql as $$ select current_setting('testes.empresa_a')::uuid $$;
create function pg_temp.v(p text) returns uuid language sql as $$ select current_setting('t.' || p)::uuid $$;
create function pg_temp.dados(p_qtd int) returns jsonb language sql as $$
  select jsonb_build_object('sessao_id', current_setting('t.caixa'),
    'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('t.prego'), 'quantidade', p_qtd)),
    'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'pix', 'valor', p_qtd * 0.5)))
$$;

-- Escritório liga as OS e a Loja
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
update public.empresas set ferramentas_desligadas = array_remove(ferramentas_desligadas, 'os') where id = pg_temp.a();
set local role authenticated;
select public.gestao_configurar(pg_temp.a(), '{"ativa": true, "perfil_fiscal": "comercio"}');
reset role;
insert into public.nfe_produtos (id, empresa_id, codigo, descricao, ncm, unidade, valor_unitario, controla_estoque, estoque_atual)
values ('00000000-0000-4000-8000-0000000000a2', pg_temp.a(), 'PRE17', 'Prego 17x27', '73170090', 'UN', 0.5, true, 1000);
select set_config('t.prego', '00000000-0000-4000-8000-0000000000a2', true);
-- Colaborador b2: só vende (não opera nem gerencia as OS)
update public.empresa_membros set permissoes = array['empresa.ver', 'gestao.vender']
 where empresa_id = pg_temp.a() and user_id = '00000000-0000-0000-0000-0000000000b2';

-- 1. Formas de entrega padrão (quem vende consulta; só quem gerencia as OS cadastra)
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select is((select string_agg(x ->> 'nome', ', ' order by (x ->> 'posicao')::int) from jsonb_array_elements(public.os_entrega_formas_lista(pg_temp.a())) x),
  'Retirada no balcão, Moto, Caminhão, Carro do vendedor', 'a primeira consulta cria as formas de entrega padrão');
select is(jsonb_array_length(public.os_entrega_formas_lista(pg_temp.a())), 4, 'consultar de novo não duplica');
select throws_ok(format($$select public.os_entrega_forma_salvar(%L, null, '{"nome": "Bicicleta"}')$$, pg_temp.a()), '42501', null,
  'quem só vende não cadastra forma de entrega');
reset role;
select set_config('t.balcao', (select id::text from public.os_entrega_formas where empresa_id = pg_temp.a() and nome = 'Retirada no balcão'), true);
select set_config('t.moto', (select id::text from public.os_entrega_formas where empresa_id = pg_temp.a() and nome = 'Moto'), true);

-- Titular abre o caixa; uma venda antes de ligar a opção
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('t.caixa', public.gestao_caixa_abrir(pg_temp.a(), 'Caixa 1', 100)::text, true);
select set_config('t.venda0', (public.gestao_venda_finalizar(pg_temp.a(), pg_temp.dados(4)) ->> 'id'), true);
select lives_ok($$select public.os_entrega_forma_salvar(pg_temp.a(), null, '{"nome": "Bicicleta", "pede_endereco": true, "meta_minutos": "60"}')$$,
  'quem gerencia cadastra uma forma de entrega nova');
select throws_like($$select public.os_entrega_forma_salvar(pg_temp.a(), null, '{"nome": " bicicleta "}')$$, '%com esse nome%',
  'não repete o nome da forma de entrega');

-- 2. Liga "toda venda gera OS": sem o quadro da OS, a venda não é gravada
select public.loja_os_obrigatoria_definir(pg_temp.a(), true);
select throws_like($$select public.gestao_venda_finalizar_com_os(pg_temp.a(), pg_temp.dados(2), null, null)$$,
  '%toda venda sai com uma ordem de serviço%', 'sem a OS, a venda é recusada');

-- 3. Venda e OS juntas (retirada no balcão, sem serviço)
select set_config('t.r1', public.gestao_venda_finalizar_com_os(pg_temp.a(), pg_temp.dados(10),
  jsonb_build_object('entrega_forma_id', current_setting('t.balcao')), now() - interval '7 minutes')::text, true);
select set_config('t.venda1', current_setting('t.r1')::jsonb ->> 'id', true);
select set_config('t.os1', current_setting('t.r1')::jsonb ->> 'os_id', true);
select is((select (venda_id::text = current_setting('t.venda1'), venda_numero = (current_setting('t.r1')::jsonb ->> 'numero')::bigint,
                   entrega_forma, valor_total, minutos_estimados)::text from public.os_ordens where id = pg_temp.v('os1')),
  '(t,t,"Retirada no balcão",0.00,0.00)', 'a OS nasce ligada à venda, sem serviço, com a forma de entrega');
select ok((select prazo between now() + interval '29 minutes' and now() + interval '31 minutes' from public.os_ordens where id = pg_temp.v('os1')),
  'o prazo vem da meta da forma de entrega (30 min no balcão)');
select ok((select iniciada_em between created_at - interval '8 minutes' and created_at - interval '6 minutes' from public.vendas where id = pg_temp.v('venda1')),
  'a venda guarda quando começou no caixa');
select is((select cliente_nome || ' / ' || coalesce(descricao, '-') from public.os_ordens where id = pg_temp.v('os1')), 'Consumidor / -',
  'sem cliente na venda, a OS fica para o consumidor (o número da venda já aparece na OS)');

-- 4. Entrega de moto: pede endereço; serviço de marcenaria cobrado na OS
select throws_like($$select public.gestao_venda_finalizar_com_os(pg_temp.a(), pg_temp.dados(2),
    jsonb_build_object('entrega_forma_id', current_setting('t.moto')), null)$$, '%endereço de entrega%', 'moto sem endereço é recusada');
select set_config('t.os2', (public.gestao_venda_finalizar_com_os(pg_temp.a(), pg_temp.dados(6), jsonb_build_object(
  'entrega_forma_id', current_setting('t.moto'), 'entrega_endereco', 'Rua das Flores, 10 - Centro',
  'itens', jsonb_build_array(jsonb_build_object('descricao', 'Montagem de prateleira', 'quantidade', 1, 'valor_unitario', '50', 'minutos', '30'))), null) ->> 'os_id'), true);
select is((select (entrega_endereco, valor_total, minutos_estimados)::text from public.os_ordens where id = pg_temp.v('os2')),
  '("Rua das Flores, 10 - Centro",50.00,30.00)', 'OS de entrega com o endereço e o serviço da marcenaria');
select is((select count(*)::int from public.vendas where empresa_id = pg_temp.a() and tipo = 'venda'), 3, 'as vendas recusadas não ficaram gravadas');

-- 5. Uma OS por venda; produtos ficam na venda
select throws_like(format($$select public.os_salvar(%L, null, jsonb_build_object('venda_id', %L, 'entrega_forma_id', %L))$$,
  pg_temp.a(), pg_temp.v('venda1'), pg_temp.v('balcao')), '%já tem uma OS%', 'a venda só tem uma OS');
select throws_like(format($$select public.os_salvar(%L, null, jsonb_build_object('venda_id', %L, 'entrega_forma_id', %L,
    'produtos', jsonb_build_array(jsonb_build_object('produto_id', %L, 'quantidade', 1))))$$,
  pg_temp.a(), pg_temp.v('venda0'), pg_temp.v('balcao'), pg_temp.v('prego')), '%já estão na venda%', 'a OS da venda não leva produtos');
reset role;

-- 6. Quem só vende gera a OS de uma venda antiga, mas não abre OS avulsa
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('t.os0', public.os_salvar(pg_temp.a(), null, jsonb_build_object('venda_id', current_setting('t.venda0'),
  'entrega_forma_id', current_setting('t.balcao')))::text, true);
select is(public.os_da_venda(pg_temp.v('venda0')) ->> 'id', current_setting('t.os0'), 'quem vende gera a OS da venda');
select throws_ok(format($$select public.os_salvar(%L, null, '{"cliente_nome": "Avulso", "itens": [{"descricao": "Corte", "quantidade": 1}]}')$$, pg_temp.a()),
  '42501', null, 'quem só vende não abre OS sem venda');
select is((public.os_da_venda(pg_temp.v('venda0')) ->> 'entrega_forma'), 'Retirada no balcão', 'a página da venda mostra a OS dela');
select is((select string_agg(x ->> 'codigo' || ':' || (x ->> 'quantidade'), ',') from jsonb_array_elements(public.os_itens_da_venda(pg_temp.v('os0'))) x),
  'PRE17:4.0000', 'a OS mostra os itens da venda para separar');
select throws_ok(format($$select public.os_relatorio_vendas(%L, app.hoje(), app.hoje())$$, pg_temp.a()), '42501', null,
  'o relatório de tempos é de quem gerencia as OS');
reset role;

-- 7. Relatório de tempos e venda cancelada
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is((select count(*)::int from jsonb_array_elements(public.os_relatorio_vendas(pg_temp.a(), app.hoje(), app.hoje())) x
            where x ->> 'iniciada_em' is not null and x ->> 'finalizada_em' is not null), 1, 'o relatório traz os horários da venda com OS');
reset role;
insert into public.venda_cancelamento_autorizacoes (empresa_id, venda_id, autorizado_por, solicitado_por)
values (pg_temp.a(), pg_temp.v('venda1'), '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b1');
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select public.gestao_venda_cancelar(pg_temp.v('venda1'), 'Cliente desistiu');
select is((select etapa || ' / ' || cancelada_motivo from public.os_ordens where id = pg_temp.v('os1')),
  'cancelada / Venda nº ' || (current_setting('t.r1')::jsonb ->> 'numero') || ' cancelada', 'venda cancelada cancela a OS sem recebimento');

-- 8. Pelo caminho antigo, a trava no fim da transação não deixa a venda sem OS
select public.gestao_venda_finalizar(pg_temp.a(), pg_temp.dados(1));
select throws_like($$set constraints vendas_exige_os immediate$$, '%toda venda sai com uma ordem de serviço%',
  'a venda sem OS não fica gravada nem pelo caminho antigo');
reset role;

select * from finish();
rollback;
