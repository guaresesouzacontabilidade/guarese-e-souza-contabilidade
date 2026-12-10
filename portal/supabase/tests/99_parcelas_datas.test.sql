-- Mudar as datas das parcelas de uma vez: a primeira em aberto vai para a
-- data escolhida e as seguintes mês a mês (31 vira o último dia do mês
-- curto); a parcela paga não muda; a competência acompanha só quando é a de
-- cada parcela; quem não edita o financeiro e outra empresa não mexem.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(10);

\ir 00_setup.sql.inc

create function pg_temp.a() returns uuid language sql as $$ select current_setting('testes.empresa_a')::uuid $$;
create function pg_temp.v(p text) returns uuid language sql as $$ select current_setting('t.' || p)::uuid $$;
create function pg_temp.cat(p_codigo text) returns uuid language sql as $$
  select id from public.categorias_financeiras where empresa_id = current_setting('testes.empresa_a')::uuid and (codigo_sistema = p_codigo or codigo = p_codigo) limit 1
$$;
create function pg_temp.datas(p text) returns text language sql as $$
  select string_agg(parcela_numero || '=' || data_vencimento, ',' order by parcela_numero) from public.lancamentos where parcelamento_id = current_setting('t.' || p)::uuid
$$;

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
with x as (insert into public.contas_financeiras (empresa_id, tipo, nome, saldo_inicial, saldo_inicial_data)
           values (pg_temp.a(), 'conta_corrente', 'Banco Teste', 1000, '2026-09-30') returning id)
select set_config('t.banco', id::text, true) from x;

-- Despesa em 4 parcelas com uma competência só; a 1ª já foi paga
select set_config('t.desp', public.financeiro_criar_parcelas(pg_temp.a(),
  jsonb_build_object('tipo', 'pagar', 'descricao', 'Compra de madeira', 'categoria_id', pg_temp.cat('4.04'), 'data_competencia', '2026-12-01'),
  '[{"vencimento": "2026-12-10", "valor": 100}, {"vencimento": "2027-01-10", "valor": 100}, {"vencimento": "2027-02-10", "valor": 100}, {"vencimento": "2027-03-10", "valor": 100}]')::text, true);
select public.financeiro_baixar(pg_temp.a(), (select id from public.lancamentos where parcelamento_id = pg_temp.v('desp') and parcela_numero = 1),
  '2026-12-08', pg_temp.v('banco'), 100, p_chave => '33333333-3333-3333-3333-333333333333');

select is(public.financeiro_parcelas_reprogramar(pg_temp.a(), pg_temp.v('desp'), '2027-01-31'), 3, 'muda as 3 parcelas em aberto');
select is(pg_temp.datas('desp'), '1=2026-12-10,2=2027-01-31,3=2027-02-28,4=2027-03-31',
  'a paga fica como estava; as outras mês a mês a partir da data escolhida (31 vira o fim de fevereiro)');
select is((select count(*)::int from public.lancamentos where parcelamento_id = pg_temp.v('desp') and data_competencia = '2026-12-01'), 4,
  'competência única do parcelamento não muda');

-- Competência por parcela: acompanha o vencimento novo
select set_config('t.comp', public.financeiro_criar_parcelas(pg_temp.a(),
  jsonb_build_object('tipo', 'pagar', 'descricao', 'Aluguel do galpão', 'categoria_id', pg_temp.cat('4.04'), 'competencia_por_parcela', true),
  '[{"vencimento": "2026-12-05", "valor": 50}, {"vencimento": "2027-01-05", "valor": 50}]')::text, true);
select is(public.financeiro_parcelas_reprogramar(pg_temp.a(), pg_temp.v('comp'), '2026-12-20'), 2, 'muda as 2 parcelas');
select is((select string_agg(data_competencia::text, ',' order by parcela_numero) from public.lancamentos where parcelamento_id = pg_temp.v('comp')),
  '2026-12-20,2027-01-20', 'com a competência de cada parcela, a competência acompanha o vencimento');

-- Tudo pago: nada a mudar
select public.financeiro_baixar_lote(pg_temp.a(), array(select id from public.lancamentos where parcelamento_id = pg_temp.v('comp')),
  '2026-12-08', pg_temp.v('banco'), 'pix', '44444444-4444-4444-4444-444444444444');
select throws_like(format($$select public.financeiro_parcelas_reprogramar(%L, %L, '2027-02-01')$$, pg_temp.a(), pg_temp.v('comp')),
  '%já foram pagas%', 'parcelamento todo pago não muda');
select throws_like(format($$select public.financeiro_parcelas_reprogramar(%L, %L, '2027-02-01')$$, pg_temp.a(), gen_random_uuid()),
  '%não encontrado%', 'parcelamento que não existe');
reset role;

-- Sem permissão de editar o financeiro
update public.empresa_membros set permissoes = array['empresa.ver', 'financeiro.ver']
 where empresa_id = pg_temp.a() and user_id = '00000000-0000-0000-0000-0000000000b2';
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_ok(format($$select public.financeiro_parcelas_reprogramar(%L, %L, '2027-05-01')$$, pg_temp.a(), pg_temp.v('desp')), '42501', null,
  'quem só vê o financeiro não muda as datas');
reset role;

-- Outra empresa: não alcança o parcelamento da empresa A
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_like(format($$select public.financeiro_parcelas_reprogramar(%L, %L, '2027-05-01')$$, current_setting('testes.empresa_b'), pg_temp.v('desp')),
  '%não encontrado%', 'outra empresa não mexe no parcelamento da empresa A');
reset role;
select is(pg_temp.datas('desp'), '1=2026-12-10,2=2027-01-31,3=2027-02-28,4=2027-03-31', 'as datas continuam as mesmas depois das tentativas recusadas');

select * from finish();
rollback;
