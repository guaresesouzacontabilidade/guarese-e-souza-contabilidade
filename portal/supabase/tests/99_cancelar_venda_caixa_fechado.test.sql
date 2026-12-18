-- Cancelar venda de caixa já fechado: só com a senha do empresário (titular),
-- o fechamento daquele dia não muda, o estoque volta, as parcelas a prazo em
-- aberto são canceladas e a devolução entra hoje (dinheiro sai do caixa aberto).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(23);

\ir 00_setup.sql.inc

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.gestao_configurar(current_setting('testes.empresa_a')::uuid, '{"ativa": true, "perfil_fiscal": "comercio", "permitir_venda_prazo": true}');
reset role;
-- b2: gerente da loja, com a permissão de cancelar (mas não é o empresário)
update public.empresa_membros set permissoes = array['empresa.ver', 'gestao.vender', 'gestao.cancelar']
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b2';

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.p1', public.gestao_produto_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"codigo": "TABUA-1", "descricao": "Tábua 30 cm", "ncm": "44071100", "unidade": "UN", "valor_unitario": 100}')::text, true);
select public.gestao_estoque_lancar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'tipo', 'entrada_manual', 'produto_id', current_setting('testes.p1'), 'quantidade', 50, 'custo_unitario', 40));
reset role;
insert into public.contrapartes (empresa_id, nome) values (current_setting('testes.empresa_a')::uuid, 'Cliente Devolução Teste');
select set_config('testes.cli', (select id::text from public.contrapartes where nome = 'Cliente Devolução Teste'), true);

-- Ontem: 2 tábuas = R$ 200 (R$ 100 dinheiro, R$ 50 PIX, R$ 50 a prazo); o caixa fecha com R$ 100
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('testes.caixa1', public.gestao_caixa_abrir(current_setting('testes.empresa_a')::uuid, 'Caixa 1', 0)::text, true);
select set_config('testes.venda', (public.gestao_venda_finalizar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'sessao_id', current_setting('testes.caixa1'), 'cliente_id', current_setting('testes.cli'),
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 2)),
  'pagamentos', jsonb_build_array(
    jsonb_build_object('forma', 'dinheiro', 'valor', 100),
    jsonb_build_object('forma', 'pix', 'valor', 50),
    jsonb_build_object('forma', 'a_prazo', 'valor', 50, 'parcelas', 1, 'primeiro_vencimento', current_date + 30)))) ->> 'id'), true);
select public.gestao_caixa_fechar(current_setting('testes.caixa1')::uuid, 100, null);
-- Hoje: o caixa abre de novo com R$ 120 de troco
select set_config('testes.caixa2', public.gestao_caixa_abrir(current_setting('testes.empresa_a')::uuid, 'Caixa 1', 120)::text, true);
reset role;
select set_config('testes.resumo1', (select resumo::text from public.caixa_sessoes where id = current_setting('testes.caixa1')::uuid), true);
select set_config('testes.conta_pix', (select conta_pix_id::text from public.gestao_config where empresa_id = current_setting('testes.empresa_a')::uuid), true);
select set_config('testes.pg_dinheiro', (select id::text from public.venda_pagamentos where venda_id = current_setting('testes.venda')::uuid and forma = 'dinheiro'), true);
select set_config('testes.pg_pix', (select id::text from public.venda_pagamentos where venda_id = current_setting('testes.venda')::uuid and forma = 'pix'), true);
select set_config('testes.devolucoes', jsonb_build_array(
  jsonb_build_object('pagamento_id', current_setting('testes.pg_dinheiro'), 'modo', 'caixa'),
  jsonb_build_object('pagamento_id', current_setting('testes.pg_pix'), 'modo', 'conta', 'conta_id', current_setting('testes.conta_pix')))::text, true);

select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('testes.previa', public.gestao_venda_cancelamento_previa(current_setting('testes.venda')::uuid)::text, true);
select results_eq($$select sum((p ->> 'recebido')::numeric), sum((p ->> 'em_aberto')::numeric) from jsonb_array_elements(current_setting('testes.previa')::jsonb -> 'pagamentos') p$$,
  $$values (150::numeric, 50::numeric)$$, 'a prévia mostra ao balcão o que foi recebido e o que está a prazo');
select is(current_setting('testes.previa')::jsonb -> 'caixa_aberto' ->> 'nome', 'Caixa 1', 'e o caixa aberto agora para devolver em dinheiro');
select is((select array_agg(nome)::text from public.loja_autorizadores_cancelamento_fechada(current_setting('testes.empresa_a')::uuid)),
  (select array_agg(nome)::text from public.perfis where id = '00000000-0000-0000-0000-0000000000b1'),
  'para caixa fechado, só o empresário aparece para autorizar');
select throws_like(format('select public.gestao_venda_cancelar_fechada(%L, %L, %L)', current_setting('testes.venda'), 'Cliente devolveu', current_setting('testes.devolucoes')),
  '%senha do empresário%', 'sem a senha do empresário não cancela');
reset role;

-- O gerente (com permissão de cancelar) autoriza: não vale para caixa fechado
insert into public.venda_cancelamento_autorizacoes (empresa_id, venda_id, autorizado_por, solicitado_por)
values (current_setting('testes.empresa_a')::uuid, current_setting('testes.venda')::uuid, '00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b2');
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_like(format('select public.gestao_venda_cancelar_fechada(%L, %L, %L)', current_setting('testes.venda'), 'Cliente devolveu', current_setting('testes.devolucoes')),
  '%Só o empresário%', 'a senha do gerente não vale para caixa já fechado');
reset role;
update public.venda_cancelamento_autorizacoes set usada_em = now() where venda_id = current_setting('testes.venda')::uuid;

-- Autorização do empresário
insert into public.venda_cancelamento_autorizacoes (empresa_id, venda_id, autorizado_por, solicitado_por)
values (current_setting('testes.empresa_a')::uuid, current_setting('testes.venda')::uuid, '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2');
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_like(format('select public.gestao_venda_cancelar(%L, %L)', current_setting('testes.venda'), 'Cliente devolveu'),
  '%já foi fechado%', 'o cancelamento normal continua recusando caixa fechado');
select throws_like(format('select public.gestao_venda_cancelar_fechada(%L, %L, %L)', current_setting('testes.venda'), 'Cliente devolveu', '[]'),
  '%Escolha como devolver%', 'pede como devolver o que o cliente já pagou');
select throws_like(format('select public.gestao_venda_cancelar_fechada(%L, %L, %L)', current_setting('testes.venda'), 'Cliente devolveu',
  jsonb_build_array(jsonb_build_object('pagamento_id', current_setting('testes.pg_dinheiro'), 'modo', 'caixa'),
                    jsonb_build_object('pagamento_id', current_setting('testes.pg_pix'), 'modo', 'conta'))),
  '%de qual conta%', 'pede a conta da devolução');
select lives_ok(format('select public.gestao_venda_cancelar_fechada(%L, %L, %L)', current_setting('testes.venda'), 'Cliente devolveu', current_setting('testes.devolucoes')),
  'com a senha do empresário, cancela e registra a devolução');
select throws_like(format('select public.gestao_venda_cancelar_fechada(%L, %L, %L)', current_setting('testes.venda'), 'De novo', current_setting('testes.devolucoes')),
  '%já está cancelada%', 'não cancela duas vezes');
reset role;

select results_eq(format('select status, cancelada_apos_fechamento, devolucao_total, cancelamento_autorizado_por::text from public.vendas where id = %L', current_setting('testes.venda')),
  $$values ('cancelada'::text, true, 150.00::numeric(15,2), '00000000-0000-0000-0000-0000000000b1'::text)$$,
  'a venda fica cancelada depois do fechamento, com a devolução e quem autorizou');
select is((select estoque_atual from public.nfe_produtos where id = current_setting('testes.p1')::uuid), 50.0000::numeric(18,4), 'as tábuas voltam para o estoque');
select is((select situacao from public.lancamentos where origem = 'venda' and origem_referencia = current_setting('testes.venda') and tipo = 'receber' and conta_financeira_id is null),
  'cancelado', 'a parcela a prazo em aberto é cancelada');
select is((select count(*)::int from public.lancamentos where origem = 'venda' and origem_referencia = current_setting('testes.venda') and tipo = 'receber' and situacao = 'quitado'),
  2, 'os recebimentos de ontem (dinheiro e PIX) continuam lá, como foram conferidos');
select results_eq(format($$select count(*)::int, sum(l.valor_previsto), bool_and(c.tipo = 'deducao_receita'), bool_and(l.situacao = 'quitado'), bool_and(l.data_competencia = app.hoje())
    from public.lancamentos l join public.categorias_financeiras c on c.id = l.categoria_id
   where l.origem = 'venda' and l.origem_referencia = %L and l.tipo = 'pagar'$$, current_setting('testes.venda')),
  $$values (2, 150.00::numeric(15,2), true, true, true)$$,
  'a devolução entra hoje, paga, na conta de devoluções (dedução da receita)');
select is((select b.conta_financeira_id::text from public.baixas b join public.lancamentos l on l.id = b.lancamento_id
            where l.origem_referencia = current_setting('testes.venda') and l.tipo = 'pagar' and b.forma_pagamento = 'pix'),
  current_setting('testes.conta_pix'), 'a devolução do PIX sai da conta escolhida');
select results_eq(format($$select tipo, valor from public.caixa_movimentos where sessao_id = %L$$, current_setting('testes.caixa2')),
  $$values ('devolucao'::text, 100.00::numeric(15,2))$$, 'a devolução em dinheiro sai do caixa aberto hoje');
select is((app.caixa_resumo(current_setting('testes.caixa2')::uuid) ->> 'dinheiro_esperado')::numeric, 20::numeric,
  'a gaveta de hoje espera R$ 20 (R$ 120 de troco − R$ 100 devolvidos)');
select is((select resumo::text from public.caixa_sessoes where id = current_setting('testes.caixa1')::uuid), current_setting('testes.resumo1'),
  'o fechamento de ontem não muda');

-- Sem dinheiro na gaveta para devolver
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('testes.venda2', (public.gestao_venda_finalizar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'sessao_id', current_setting('testes.caixa2'),
  'itens', jsonb_build_array(jsonb_build_object('produto_id', current_setting('testes.p1'), 'quantidade', 1)),
  'pagamentos', jsonb_build_array(jsonb_build_object('forma', 'pix', 'valor', 100)))) ->> 'id'), true);
reset role;
update public.caixa_sessoes set status = 'fechado', fechado_em = now() where id = current_setting('testes.caixa2')::uuid;
insert into public.caixa_sessoes (empresa_id, caixa_nome, operador_id, valor_abertura)
values (current_setting('testes.empresa_a')::uuid, 'Caixa 1', '00000000-0000-0000-0000-0000000000b2', 10);
insert into public.venda_cancelamento_autorizacoes (empresa_id, venda_id, autorizado_por, solicitado_por)
values (current_setting('testes.empresa_a')::uuid, current_setting('testes.venda2')::uuid, '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2');
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_like(format('select public.gestao_venda_cancelar_fechada(%L, %L, %L)', current_setting('testes.venda2'), 'Troca',
  jsonb_build_array(jsonb_build_object('pagamento_id', (select id from public.venda_pagamentos where venda_id = current_setting('testes.venda2')::uuid), 'modo', 'caixa'))),
  '%Não há dinheiro suficiente%', 'não devolve em dinheiro mais do que há na gaveta');
reset role;

-- Outra empresa não cancela
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_ok(format('select public.gestao_venda_cancelar_fechada(%L, %L, %L)', current_setting('testes.venda2'), 'Invasão', '[]'), '42501', null,
  'outra empresa não cancela');
select throws_ok(format('select * from public.loja_autorizadores_cancelamento_fechada(%L)', current_setting('testes.empresa_a')), '42501', null,
  'nem vê quem autoriza');
select throws_ok(format('select public.gestao_venda_cancelamento_previa(%L)', current_setting('testes.venda')), '42501', null,
  'nem a prévia do cancelamento');
reset role;

select * from finish();
rollback;
