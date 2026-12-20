-- Assist com os números da empresa: a soma por categoria respeita o acesso de
-- quem consulta (outra empresa e colaborador sem o financeiro não veem nada),
-- e o registro do suporte aceita o modo 'dados'.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(5);

\ir 00_setup.sql.inc

-- Uma despesa de salários confirmada hoje na empresa A
insert into public.categorias_financeiras (empresa_id, codigo, nome, tipo)
values (current_setting('testes.empresa_a')::uuid, '4.01', 'Salários e encargos', 'despesa_operacional')
on conflict (empresa_id, codigo) do nothing;
insert into public.lancamentos (empresa_id, tipo, descricao, categoria_id, data_competencia, data_vencimento, valor_previsto, status_revisao)
select current_setting('testes.empresa_a')::uuid, 'pagar', 'Salários (teste)', c.id, current_date, current_date, 1234.56, 'confirmado'
  from public.categorias_financeiras c
 where c.empresa_id = current_setting('testes.empresa_a')::uuid and c.codigo = '4.01';

-- O titular vê a soma
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is(
  (select total from public.assistente_despesas_por_categoria(current_setting('testes.empresa_a')::uuid, current_date - 1, current_date + 1, array['4.01']) where codigo = '4.01'),
  1234.56::numeric,
  'o titular vê a soma das despesas de pessoal'
);
select ok(public.suporte_registrar(jsonb_build_object('empresa_id', current_setting('testes.empresa_a'), 'tela', '/e/x', 'modo', 'dados', 'achou', true, 'trechos', jsonb_build_array('Dados: pessoal'))) > 0, 'registra a pergunta no modo dados');
reset role;
select is((select modo from public.suporte_perguntas order by id desc limit 1), 'dados', 'o modo dados fica gravado');

-- Cliente de outra empresa não vê nada
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.assistente_despesas_por_categoria(current_setting('testes.empresa_a')::uuid, current_date - 1, current_date + 1, array['4.01'])), 0, 'cliente de outra empresa não vê nada');
reset role;

-- Colaborador sem o financeiro também não
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select is((select count(*)::int from public.assistente_despesas_por_categoria(current_setting('testes.empresa_a')::uuid, current_date - 1, current_date + 1, array['4.01'])), 0, 'colaborador sem o financeiro não vê nada');
reset role;

select * from finish();
rollback;
