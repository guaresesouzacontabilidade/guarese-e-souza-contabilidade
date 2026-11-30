-- Formas de pagamento da loja: ao ligar a loja vêm Pix, débito e crédito;
-- quem gerencia cria "Pix InfinitePay" e "Crédito InfinitePay" (conta e
-- maquininha); a venda continua pelo valor cheio e a taxa da maquininha (pela
-- modalidade e parcelas) vira despesa já paga na mesma conta (saldo líquido);
-- cancelar a venda desfaz a taxa; a regra de nota no cartão vale pelo tipo da
-- forma; recebimento da OS usa a forma e estorno desfaz a taxa; quem só vende
-- não cadastra e outra empresa não usa as formas.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(20);

\ir 00_setup.sql.inc

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
update public.empresas set ferramentas_desligadas = array_remove(ferramentas_desligadas, 'os') where id = current_setting('testes.empresa_a')::uuid;
set local role authenticated;
select public.gestao_configurar(current_setting('testes.empresa_a')::uuid, '{"ativa": true, "perfil_fiscal": "comercio"}');
reset role;
select is((select string_agg(nome, ', ' order by ordem) from public.formas_pagamento where empresa_id = current_setting('testes.empresa_a')::uuid),
  'Pix, Cartão de débito, Cartão de crédito', 'ao ligar a loja vêm Pix, débito e crédito');

-- b2: só vende
update public.empresa_membros set permissoes = array['empresa.ver', 'gestao.vender', 'os.operar']
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b2';

-- Conta da InfinitePay e a maquininha com as taxas (débito 1%, crédito à vista 3%, 2 a 6x 5% + R$ 0,50, Pix 0,5%)
insert into public.contas_financeiras (empresa_id, tipo, nome, saldo_inicial, saldo_inicial_data)
values (current_setting('testes.empresa_a')::uuid, 'adquirente', 'Conta InfinitePay', 0, current_date - 1);
select set_config('testes.conta_ip', (select id::text from public.contas_financeiras where nome = 'Conta InfinitePay'), true);
insert into public.maquininha_contratos (empresa_id, adquirente_codigo, adquirente_nome, tipo, apelido, vigencia_inicio)
values (current_setting('testes.empresa_a')::uuid, 'infinitepay', 'InfinitePay', 'cartao', 'Maquininha InfinitePay', current_date - 30);
select set_config('testes.contrato', (select id::text from public.maquininha_contratos where apelido = 'Maquininha InfinitePay'), true);
insert into public.maquininha_taxas (contrato_id, empresa_id, modalidade, parcelas_de, parcelas_ate, taxa_percentual, tarifa_fixa) values
  (current_setting('testes.contrato')::uuid, current_setting('testes.empresa_a')::uuid, 'debito', 1, 1, 1, 0),
  (current_setting('testes.contrato')::uuid, current_setting('testes.empresa_a')::uuid, 'credito_vista', 1, 1, 3, 0),
  (current_setting('testes.contrato')::uuid, current_setting('testes.empresa_a')::uuid, 'credito_parcelado', 2, 6, 5, 0.5),
  (current_setting('testes.contrato')::uuid, current_setting('testes.empresa_a')::uuid, 'pix', 1, 1, 0.5, 0);

-- Quem só vende não cadastra forma de pagamento
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_ok(format($$select public.formas_pagamento_salvar(%L, %L)$$, current_setting('testes.empresa_a'),
  jsonb_build_object('nome', 'Pix X', 'tipo', 'pix', 'conta_financeira_id', current_setting('testes.conta_ip'))), '42501', null,
  'quem só vende não cadastra forma de pagamento');
select throws_ok($$insert into public.formas_pagamento (empresa_id, nome, tipo, conta_financeira_id) values (gen_random_uuid(), 'X', 'pix', gen_random_uuid())$$,
  '42501', null, 'nem gravando direto na tabela');
reset role;

-- O dono cria as formas da InfinitePay
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.fp_credito', public.formas_pagamento_salvar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'nome', 'Crédito InfinitePay', 'tipo', 'cartao_credito', 'conta_financeira_id', current_setting('testes.conta_ip'),
  'maquininha_contrato_id', current_setting('testes.contrato'), 'ordem', 40))::text, true);
select set_config('testes.fp_pix', public.formas_pagamento_salvar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'nome', 'Pix InfinitePay', 'tipo', 'pix', 'conta_financeira_id', current_setting('testes.conta_ip'),
  'maquininha_contrato_id', current_setting('testes.contrato'), 'ordem', 15))::text, true);
select throws_like(format($$select public.formas_pagamento_salvar(%L, %L)$$, current_setting('testes.empresa_a'),
  jsonb_build_object('nome', 'pix infinitepay', 'tipo', 'pix', 'conta_financeira_id', current_setting('testes.conta_ip'))),
  '%Já existe%', 'nome repetido não salva');
select throws_like(format($$select public.formas_pagamento_salvar(%L, %L)$$, current_setting('testes.empresa_a'),
  jsonb_build_object('nome', 'Gaveta', 'tipo', 'outro', 'conta_financeira_id',
    (select conta_dinheiro_id from public.gestao_config where empresa_id = current_setting('testes.empresa_a')::uuid))),
  '%só para o dinheiro%', 'a conta do caixa (dinheiro) não vira forma de pagamento');
select is((select count(*)::int from public.formas_pagamento_maquininhas(current_setting('testes.empresa_a')::uuid)), 1, 'a maquininha aparece para escolher');
select set_config('testes.prod', public.gestao_produto_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"codigo": "TABUA-1", "descricao": "Tábua", "ncm": "44071100", "unidade": "UN", "valor_unitario": 100}')::text, true);
select public.gestao_estoque_lancar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'tipo', 'entrada_manual', 'produto_id', current_setting('testes.prod'), 'quantidade', 50, 'custo_unitario', 40));
reset role;

-- Venda de R$ 300 no Crédito InfinitePay em 3x (5% + R$ 0,50 = R$ 15,50) e R$ 100 no Pix InfinitePay (0,5% = R$ 0,50)
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('testes.caixa', public.gestao_caixa_abrir(current_setting('testes.empresa_a')::uuid, 'Caixa 1', 0)::text, true);
select set_config('testes.venda', (public.gestao_venda_finalizar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'sessao_id', current_setting('testes.caixa'),
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.prod'), 'quantidade', 4)),
  'pagamentos', jsonb_build_array(
    jsonb_build_object('forma', 'pix', 'forma_pagamento_id', current_setting('testes.fp_credito'), 'valor', 300, 'parcelas', 3),
    jsonb_build_object('forma', 'pix', 'forma_pagamento_id', current_setting('testes.fp_pix'), 'valor', 100)))) ->> 'id'), true);
select is((select string_agg(forma || ':' || forma_nome || ':' || taxa, ', ' order by valor desc) from public.venda_pagamentos
  where venda_id = current_setting('testes.venda')::uuid),
  'cartao_credito:Crédito InfinitePay:15.50, pix:Pix InfinitePay:0.50', 'o tipo vem do cadastro e a taxa pela modalidade e parcelas');
select is((select total from public.vendas where id = current_setting('testes.venda')::uuid), 400.00::numeric(15,2), 'a venda continua pelo valor cheio');
reset role;
select is((select coalesce(sum(case when b.tipo = 'receber' then b.valor_total else -b.valor_total end), 0) from public.baixas b
  where b.conta_financeira_id = current_setting('testes.conta_ip')::uuid), 384.00::numeric, 'a conta da InfinitePay fica com o líquido (400 − 16)');
select is((select count(*)::int from public.lancamentos l join public.categorias_financeiras c on c.id = l.categoria_id
  where l.origem = 'venda' and l.origem_referencia = current_setting('testes.venda') and l.tipo = 'pagar' and c.codigo_sistema = 'TAXAS_CARTAO' and l.situacao = 'quitado'),
  2, 'as taxas viram despesas "Taxas de cartão" já pagas');
select is((app.caixa_resumo(current_setting('testes.caixa')::uuid) ->> 'taxas_total')::numeric, 16.00::numeric, 'o resumo do caixa mostra as taxas');
select is((select count(*)::int from jsonb_array_elements(app.caixa_resumo(current_setting('testes.caixa')::uuid) -> 'por_forma_pagamento') x
  where x ->> 'nome' in ('Crédito InfinitePay', 'Pix InfinitePay')), 2, 'e o total de cada forma de pagamento pelo nome');

-- Cancelar a venda (com a autorização do dono, conferida pelo servidor) desfaz a taxa
insert into public.venda_cancelamento_autorizacoes (empresa_id, venda_id, autorizado_por, solicitado_por)
values (current_setting('testes.empresa_a')::uuid, current_setting('testes.venda')::uuid,
        '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2');
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select public.gestao_venda_cancelar(current_setting('testes.venda')::uuid, 'Cliente desistiu');
reset role;
select is((select count(*)::int from public.lancamentos where origem = 'venda' and origem_referencia = current_setting('testes.venda') and situacao <> 'cancelado'),
  0, 'cancelada a venda, a receita e as taxas ficam canceladas');
select is((select count(*)::int from public.baixas where conta_financeira_id = current_setting('testes.conta_ip')::uuid), 0, 'e a conta volta ao que era');

-- Regra de nota no cartão: vale pelo tipo da forma (não adianta mandar "pix" com a forma de crédito)
update public.gestao_config set nota_obrigatoria_formas = array['cartao_credito'] where empresa_id = current_setting('testes.empresa_a')::uuid;
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_like(format($$select public.gestao_venda_finalizar(%L, %L)$$, current_setting('testes.empresa_a'), jsonb_build_object(
  'sessao_id', current_setting('testes.caixa'),
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.prod'), 'quantidade', 1)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'pix', 'forma_pagamento_id', current_setting('testes.fp_credito'), 'valor', 100)))),
  '%sai com nota fiscal%', 'a regra de nota no cartão vale pelo tipo da forma de pagamento');
reset role;
update public.gestao_config set nota_obrigatoria_formas = '{}' where empresa_id = current_setting('testes.empresa_a')::uuid;

-- Ordem de serviço: recebe no Débito com a taxa (1%) e o estorno desfaz
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.fp_debito', public.formas_pagamento_salvar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'nome', 'Débito InfinitePay', 'tipo', 'cartao_debito', 'conta_financeira_id', current_setting('testes.conta_ip'),
  'maquininha_contrato_id', current_setting('testes.contrato')))::text, true);
select set_config('testes.servico', public.os_servico_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"nome": "Corte", "unidade": "chapa", "minutos_por_unidade": "4", "valor_unitario": "50.00", "setor": "Serra"}')::text, true);
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('testes.os', public.os_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'cliente_nome', 'Carlos', 'itens', jsonb_build_array(jsonb_build_object('servico_id', current_setting('testes.servico'), 'quantidade', 4))))::text, true);
select set_config('testes.ospg', public.os_pagamento_registrar(current_setting('testes.os')::uuid,
  jsonb_build_object('forma_pagamento_id', current_setting('testes.fp_debito'), 'valor', '200'))::text, true);
select is((select forma || ':' || taxa from public.os_pagamentos where id = current_setting('testes.ospg')::uuid), 'cartao_debito:2.00', 'OS: débito com taxa de 1%');
select lives_ok(format($$select public.os_pagamento_estornar(%L, 'Lançado errado')$$, current_setting('testes.ospg')), 'estorna o recebimento');
reset role;
select is((select situacao from public.lancamentos where id = (select taxa_lancamento_id from public.os_pagamentos where id = current_setting('testes.ospg')::uuid)),
  'cancelado', 'o estorno desfaz a taxa');

-- Desativada, some do caixa; outra empresa não usa as formas
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select public.formas_pagamento_situacao(current_setting('testes.fp_pix')::uuid, false);
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.formas_pagamento where empresa_id = current_setting('testes.empresa_a')::uuid), 0, 'outra empresa não vê as formas');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_like(format($$select public.gestao_venda_finalizar(%L, %L)$$, current_setting('testes.empresa_a'), jsonb_build_object(
  'sessao_id', current_setting('testes.caixa'),
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.prod'), 'quantidade', 1)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'pix', 'forma_pagamento_id', current_setting('testes.fp_pix'), 'valor', 100)))),
  '%desativada%', 'forma desativada não recebe venda');
reset role;

select * from finish();
rollback;
