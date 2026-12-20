-- Alertas personalizados: cada um vê e grava só os próprios; precisa do acesso
-- àquela informação; a rotina avisa uma vez por dia e deixa de avisar quem
-- perdeu o acesso.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(12);

\ir 00_setup.sql.inc

-- Dados: uma conta a pagar que vence em 2 dias e uma conta bancária com R$ 100
insert into public.categorias_financeiras (empresa_id, codigo, nome, tipo)
values (current_setting('testes.empresa_a')::uuid, '4.04', 'Aluguel e condomínio', 'despesa_operacional')
on conflict (empresa_id, codigo) do nothing;
insert into public.lancamentos (empresa_id, tipo, descricao, categoria_id, data_competencia, data_vencimento, valor_previsto, status_revisao)
select current_setting('testes.empresa_a')::uuid, 'pagar', 'Aluguel (teste)', c.id, current_date, (now() at time zone 'America/Sao_Paulo')::date + 2, 900, 'confirmado'
  from public.categorias_financeiras c where c.empresa_id = current_setting('testes.empresa_a')::uuid and c.codigo = '4.04';
insert into public.contas_financeiras (empresa_id, tipo, nome, saldo_inicial, saldo_inicial_data)
values (current_setting('testes.empresa_a')::uuid, 'conta_corrente', 'Banco (teste)', 100, current_date - 10);

-- O titular cria os alertas
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select lives_ok($$select public.alerta_salvar(current_setting('testes.empresa_a')::uuid, 'conta_pagar', true, 2, false)$$, 'titular cria o alerta de contas a pagar');
select lives_ok($$select public.alerta_salvar(current_setting('testes.empresa_a')::uuid, 'saldo_baixo', true, 500, true)$$, 'titular cria o alerta de saldo baixo');
select throws_ok($$select public.alerta_salvar(current_setting('testes.empresa_a')::uuid, 'conta_pagar', true, 2.5, false)$$, '22023', null, 'dias precisam ser inteiros');
select throws_ok($$insert into public.alertas_pessoais (empresa_id, tipo, parametro) values (current_setting('testes.empresa_a')::uuid, 'saldo_baixo', 1)$$, '42501', null, 'não grava direto na tabela');
select is((select count(*)::int from public.alertas_previa(current_setting('testes.empresa_a')::uuid)), 2, 'a prévia mostra os dois avisos de hoje');
reset role;

-- Outra empresa não vê nem cria
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.alertas_pessoais), 0, 'cliente de outra empresa não vê os alertas');
select throws_ok($$select public.alerta_salvar(current_setting('testes.empresa_a')::uuid, 'conta_pagar', true, 1, false)$$, '42501', null, 'cliente de outra empresa não cria alerta lá');
reset role;

-- A rotina avisa uma vez
select is((public.rotina_alertas_pessoais() ->> 'avisos')::int, 2, 'a rotina manda os dois avisos');
select is((select count(*)::int from public.notificacoes where user_id = '00000000-0000-0000-0000-0000000000b1' and tipo = 'alerta_pessoal'), 2, 'os avisos chegam ao titular');
select is((public.rotina_alertas_pessoais() ->> 'avisos')::int, 0, 'rodar de novo no mesmo dia não repete');

-- Sem o financeiro, não avisa mais
update public.alertas_pessoais set ultimo_aviso_em = null, abaixo = false where user_id = '00000000-0000-0000-0000-0000000000b1';
update public.empresa_membros set permissoes = array(select p from unnest(permissoes) p where p not like 'financeiro.%')
 where user_id = '00000000-0000-0000-0000-0000000000b1' and empresa_id = current_setting('testes.empresa_a')::uuid;
select is((public.rotina_alertas_pessoais() ->> 'avisos')::int, 0, 'quem perdeu o acesso não recebe');
select is((public.rotina_alertas_pessoais() ->> 'sem_acesso')::int, 2, 'e a rotina conta que pulou');

select * from finish();
rollback;
