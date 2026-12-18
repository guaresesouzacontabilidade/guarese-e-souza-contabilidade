-- Pedidos de compra: quem lança (equipe/colaborador com a permissão) registra o
-- pedido do fornecedor; quem aprova (o dono) aprova e o pedido vira contas a
-- pagar; a nota de compra, depois de dar entrada no estoque, é ligada ao
-- pedido: as quantidades recebidas são marcadas, as contas planejadas dão
-- lugar às duplicatas da nota (sem lançar duas vezes) e a sugestão de conta da
-- nota é descartada; entrega pela metade deixa o pedido "recebido em parte";
-- cancelar cancela as contas; quem não tem a permissão não vê nem lança, e
-- outra empresa não enxerga nada.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(26);

\ir 00_setup.sql.inc

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.gestao_configurar(current_setting('testes.empresa_a')::uuid, '{"ativa": true, "perfil_fiscal": "comercio"}');
reset role;

-- Permissões: o dono tem lançar e aprovar; aprovar implica lançar e ver custos
select ok((select permissoes @> array['compras.gerenciar', 'compras.aprovar'] from public.empresa_membros
            where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b1'),
  'o dono tem lançar e aprovar pedidos de compra');
update public.empresa_membros set permissoes = array['empresa.ver', 'gestao.vender']
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b2';
update public.empresa_membros set permissoes = array['empresa.ver', 'compras.aprovar']
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b2';
select ok((select permissoes @> array['compras.gerenciar', 'gestao.custos', 'gestao.gerenciar'] from public.empresa_membros
            where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b2'),
  'quem aprova também lança e vê custos');
-- b2 fica só com lançar (sem aprovar)
update public.empresa_membros set permissoes = array['empresa.ver', 'gestao.vender', 'gestao.gerenciar', 'gestao.custos', 'compras.gerenciar']
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b2';

-- Fornecedor e produtos
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.forn', public.gestao_contraparte_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'papel', 'fornecedor', 'nome', 'Serraria Boa Madeira', 'documento', '11.222.333/0001-81'))::text, true);
select set_config('testes.p1', public.gestao_produto_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"codigo": "VIG-1", "descricao": "Vigota 6 m", "ncm": "44071100", "unidade": "UN", "valor_unitario": 80}')::text, true);
select set_config('testes.p2', public.gestao_produto_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"codigo": "TAB-1", "descricao": "Tábua 30 cm", "ncm": "44071100", "unidade": "UN", "valor_unitario": 40}')::text, true);
reset role;

-- Quem só vende não lança pedido nem vê
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.vincular_membro(current_setting('testes.empresa_a')::uuid, '00000000-0000-0000-0000-0000000000b3', 'cliente_colaborador');
reset role;
update public.empresa_membros set permissoes = array['empresa.ver', 'gestao.vender']
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b3';
select pg_temp.como('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
select throws_ok(format($$select public.compras_pedido_salvar(%L, null, %L)$$, current_setting('testes.empresa_a'), jsonb_build_object(
  'fornecedor_id', current_setting('testes.forn'), 'primeiro_vencimento', current_date + 30,
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 1, 'preco_unitario', 1)))),
  '42501', null, 'quem só vende não lança pedido de compra');
reset role;

-- b2 lança o pedido: 100 vigotas a R$ 50 + 50 tábuas a R$ 20, frete R$ 100, desconto R$ 100, 2 parcelas (30/60)
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('testes.ped', public.compras_pedido_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'fornecedor_id', current_setting('testes.forn'), 'primeiro_vencimento', current_date + 30, 'parcelas', 2, 'intervalo_dias', 30,
  'frete', 100, 'desconto', 100, 'previsao_entrega', current_date + 7, 'observacao', 'Orçamento 123 do Carlos',
  'itens', jsonb_build_array(
    jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 100, 'preco_unitario', 50),
    jsonb_build_object('produto_id', current_setting('testes.p2'), 'quantidade', 50, 'preco_unitario', 20))))::text, true);
select is((select array[numero::text, situacao, total_itens::text, total::text] from public.compras_pedidos where id = current_setting('testes.ped')::uuid),
  array['1', 'aguardando', '6000.00', '6000.00'], 'pedido nº 1 aguardando aprovação, com o total certo');
select throws_ok(format($$select public.compras_pedido_decidir(%L, true)$$, current_setting('testes.ped')),
  '42501', null, 'quem lança não aprova o próprio pedido sem a permissão');
reset role;
select is((select count(*)::int from public.notificacoes where user_id = '00000000-0000-0000-0000-0000000000b1' and tipo = 'compra_aprovacao'),
  1, 'o dono recebe o aviso para aprovar');
select is((select count(*)::int from public.lancamentos where origem = 'compra' and empresa_id = current_setting('testes.empresa_a')::uuid), 0,
  'antes da aprovação não há conta a pagar');

-- Reprovar (com motivo), b2 ajusta, o dono aprova
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_like(format($$select public.compras_pedido_decidir(%L, false, '')$$, current_setting('testes.ped')),
  '%motivo%', 'reprovar exige o motivo');
select public.compras_pedido_decidir(current_setting('testes.ped')::uuid, false, 'Negocie o frete');
reset role;
select is((select situacao from public.compras_pedidos where id = current_setting('testes.ped')::uuid), 'reprovado', 'pedido reprovado');
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select public.compras_pedido_salvar(current_setting('testes.empresa_a')::uuid, current_setting('testes.ped')::uuid, jsonb_build_object(
  'fornecedor_id', current_setting('testes.forn'), 'primeiro_vencimento', current_date + 30, 'parcelas', 2, 'intervalo_dias', 30,
  'frete', 0, 'desconto', 0,
  'itens', jsonb_build_array(
    jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 100, 'preco_unitario', 50),
    jsonb_build_object('produto_id', current_setting('testes.p2'), 'quantidade', 50, 'preco_unitario', 20))));
reset role;
-- A empresa exige 1 aprovação para pagamentos acima de R$ 1.000
insert into public.financeiro_aprovacao_faixas (empresa_id, valor_minimo, aprovacoes) values (current_setting('testes.empresa_a')::uuid, 1000, 1);
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select public.compras_pedido_decidir(current_setting('testes.ped')::uuid, true);
reset role;
select is((select string_agg(valor_previsto::text || '@' || (data_vencimento - current_date) || ':' || aprovacao_status, ', ' order by data_vencimento)
             from app.compras_contas_do_pedido(current_setting('testes.ped')::uuid) where situacao <> 'cancelado'),
  '3000.00@30:aprovado, 3000.00@60:aprovado', 'aprovado: 2 contas a pagar (30 e 60 dias), já aprovadas pelo pedido');
select is((select count(distinct contraparte_id)::int from public.lancamentos where origem = 'compra' and empresa_id = current_setting('testes.empresa_a')::uuid),
  1, 'as contas ficam no nome do fornecedor');
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_like(format($$select public.compras_pedido_salvar(%L, %L, '{}')$$, current_setting('testes.empresa_a'), current_setting('testes.ped')),
  '%não muda%', 'pedido aprovado não muda');
select throws_ok(format($$select public.compras_pedido_cancelar(%L, 'Desisti')$$, current_setting('testes.ped')),
  '42501', null, 'pedido aprovado só é cancelado por quem aprova');
reset role;

-- Chega a 1ª nota (R$ 4.000: 60 vigotas + 50 tábuas), já com entrada no estoque, em 2 duplicatas
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select set_config('testes.doc', (public.criar_documento(current_setting('testes.empresa_a')::uuid, current_date, 'esc_outros', 'compras.zip',
  'application/pdf', 1024, md5('compra') || md5('compra')) ->> 'documento_id'), true);
reset role;
insert into public.documentos_fiscais (id, empresa_id, documento_id, modelo, tipo_documento, identificador, competencia, operacao,
  situacao_arquivo, relacionado_empresa, tributos, emitente_documento, emitente_nome, numero, data_emissao, valor_total, duplicatas)
values ('00000000-0000-0000-0000-00000000e701', current_setting('testes.empresa_a')::uuid, current_setting('testes.doc')::uuid, '55', 'NF-e', 'E701',
  date_trunc('month', current_date)::date, 'entrada', 'protocolo_autorizacao_no_arquivo', true, '{}', '11222333000181', 'Serraria Boa Madeira', '701', now(), 4000,
  jsonb_build_array(jsonb_build_object('numero', '001', 'vencimento', current_date + 28, 'valor', '2000.00'),
                    jsonb_build_object('numero', '002', 'vencimento', current_date + 56, 'valor', '2000.00')));
insert into public.documento_fiscal_itens (documento_fiscal_id, empresa_id, numero_item, codigo, descricao, ncm, unidade, quantidade, valor_unitario, valor_total, tributos)
values ('00000000-0000-0000-0000-00000000e701', current_setting('testes.empresa_a')::uuid, 1, 'V6', 'VIGOTA 6M', '44071100', 'UN', 60, 50, 3000, '{}'),
       ('00000000-0000-0000-0000-00000000e701', current_setting('testes.empresa_a')::uuid, 2, 'T30', 'TABUA 30', '44071100', 'UN', 50, 20, 1000, '{}');
-- A sugestão de conta que a nota cria ao chegar
insert into public.lancamentos (empresa_id, tipo, descricao, contraparte_id, data_competencia, data_vencimento, valor_previsto, origem, status_revisao, documento_fiscal_id)
values (current_setting('testes.empresa_a')::uuid, 'pagar', 'NF 701 - Serraria', current_setting('testes.forn')::uuid, current_date, current_date + 28, 2000,
        'nfe', 'sugerido', '00000000-0000-0000-0000-00000000e701');

-- Ligar antes da entrada no estoque não pode
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_like(format($$select public.compras_receber_nota(%L, %L, null, '[]')$$, current_setting('testes.ped'), '00000000-0000-0000-0000-00000000e701'),
  '%entrada desta nota no estoque%', 'a nota precisa ter dado entrada no estoque antes');
select public.gestao_entrada_nota(current_setting('testes.empresa_a')::uuid, '00000000-0000-0000-0000-00000000e701', jsonb_build_array(
  jsonb_build_object('numero_item', 1, 'produto_id', current_setting('testes.p1'), 'quantidade', 60, 'custo_unitario', 50),
  jsonb_build_object('numero_item', 2, 'produto_id', current_setting('testes.p2'), 'quantidade', 50, 'custo_unitario', 20)));
select is((select string_agg(numero || ':' || no_estoque || ':' || (produtos ->> current_setting('testes.p1')), ',')
             from public.compras_notas_do_fornecedor(current_setting('testes.ped')::uuid)),
  '701:true:60.0000', 'a nota do fornecedor aparece para ligar, com o que entrou no estoque');
select is((select count(*)::int from public.compras_pedido_contas(current_setting('testes.ped')::uuid) where situacao <> 'cancelado'), 2,
  'quem lança vê as contas do pedido (mesmo sem acesso ao Financeiro)');
select is(public.compras_receber_nota(current_setting('testes.ped')::uuid, '00000000-0000-0000-0000-00000000e701', null, jsonb_build_array(
    jsonb_build_object('item_id', (select id from public.compras_pedido_itens where pedido_id = current_setting('testes.ped')::uuid and ordem = 1), 'quantidade', 60),
    jsonb_build_object('item_id', (select id from public.compras_pedido_itens where pedido_id = current_setting('testes.ped')::uuid and ordem = 2), 'quantidade', 50))) ->> 'completo',
  'false', 'entrega pela metade');
reset role;
select is((select situacao from public.compras_pedidos where id = current_setting('testes.ped')::uuid), 'recebido_parcial', 'pedido recebido em parte');
select is((select situacao from public.lancamentos where documento_fiscal_id = '00000000-0000-0000-0000-00000000e701' and origem = 'nfe'),
  'cancelado', 'a sugestão de conta da nota é descartada (a conta já existe pelo pedido)');
select is((select string_agg(valor_previsto::text || '@' || (data_vencimento - current_date) || case when documento_fiscal_id is null then ':pedido' else ':nota' end, ', '
                             order by data_vencimento, documento_fiscal_id nulls last)
             from app.compras_contas_do_pedido(current_setting('testes.ped')::uuid) where situacao <> 'cancelado'),
  '2000.00@28:nota, 2000.00@56:nota, 2000.00@60:pedido',
  'as duplicatas da nota tomam o lugar do que foi planejado; sobra o planejado do que falta chegar');
select is((select sum(valor_previsto) from app.compras_contas_do_pedido(current_setting('testes.ped')::uuid) where situacao <> 'cancelado'),
  6000.00::numeric, 'sem lançar duas vezes: o total continua o do pedido');

-- O resto chega numa nota em PDF (40 vigotas, R$ 2.000)
insert into public.estoque_notas_pdf (empresa_id, chave, numero, emitente_documento, emitente_nome, data_emissao, valor_total, itens)
values (current_setting('testes.empresa_a')::uuid, '52261111222333000181550010000007021000007029', '702', '11222333000181', 'Serraria Boa Madeira', current_date, 2000, '[]');
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select is(public.compras_receber_nota(current_setting('testes.ped')::uuid, null,
    (select id from public.estoque_notas_pdf where numero = '702' and empresa_id = current_setting('testes.empresa_a')::uuid), jsonb_build_array(
    jsonb_build_object('item_id', (select id from public.compras_pedido_itens where pedido_id = current_setting('testes.ped')::uuid and ordem = 1), 'quantidade', 40))) ->> 'completo',
  'true', 'chegou o resto');
select throws_like(format($$select public.compras_receber_nota(%L, %L, null, '[]')$$, current_setting('testes.ped'), '00000000-0000-0000-0000-00000000e701'),
  '%aprovado%', 'pedido recebido não recebe outra nota');
reset role;
select is((select string_agg(valor_previsto::text || '@' || (data_vencimento - current_date), ', ' order by data_vencimento)
             from app.compras_contas_do_pedido(current_setting('testes.ped')::uuid) where situacao <> 'cancelado'),
  '2000.00@28, 2000.00@56, 2000.00@60', 'recebido: as contas são as das notas');

-- Outra empresa não vê nada
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.compras_pedidos) + (select count(*)::int from public.compras_pedido_itens)
          + (select count(*)::int from public.compras_recebimentos), 0, 'outra empresa não vê os pedidos');
select throws_ok(format($$select public.compras_pedido_cancelar(%L, 'Teste')$$, current_setting('testes.ped')),
  '42501', null, 'nem cancela');
reset role;

select * from finish();
rollback;
