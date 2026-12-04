-- Agilidade: as regras de leitura conferem a permissão uma vez por consulta
-- (lista das empresas liberadas), e não linha por linha — sem mudar quem vê o quê.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(14);

\ir 00_setup.sql.inc

-- Nenhuma regra volta a chamar a conferência por linha
select is((select count(*)::int from pg_policies where schemaname = 'public'
            and (coalesce(qual, '') || coalesce(with_check, '')) ~ '\( SELECT app\.(pode|equipe_ve_empresa)\([a-z_0-9]+\.empresa_id'),
  0, 'nenhuma regra confere app.pode / app.equipe_ve_empresa linha por linha');

-- Dados de teste (gravados direto, sem as regras)
insert into public.tarefas (empresa_id, obrigacao_id, competencia, etapa, prazo_interno)
select e.id, (select id from public.obrigacoes order by codigo limit 1), date '1999-01-01', 'entrega', date '1999-02-10'
  from public.empresas e where e.id in (current_setting('testes.empresa_a')::uuid, current_setting('testes.empresa_b')::uuid);
insert into public.nfe_produtos (empresa_id, codigo, descricao, ncm, unidade)
select e.id, 'AGIL-1', 'Produto teste', '44071100', 'UN'
  from public.empresas e where e.id in (current_setting('testes.empresa_a')::uuid, current_setting('testes.empresa_b')::uuid);
-- equipe1 atende a Empresa A; equipe2 não atende ninguém
insert into public.empresa_membros (empresa_id, user_id, papel, permissoes, ativo)
values (current_setting('testes.empresa_a')::uuid, '00000000-0000-0000-0000-0000000000a2', 'equipe', array['empresa.ver'], true)
on conflict do nothing;
update public.empresa_membros set ativo = true, papel = 'equipe'
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000a2';
delete from public.empresa_membros where user_id = '00000000-0000-0000-0000-0000000000a3';

create function pg_temp.tarefas_vistas() returns int language sql as
$$ select count(*)::int from public.tarefas where competencia = date '1999-01-01' $$;
create function pg_temp.produtos_vistos() returns int language sql as
$$ select count(*)::int from public.nfe_produtos where codigo = 'AGIL-1' $$;

-- Tarefas (só a equipe do escritório): administrador vê as duas empresas
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select is(pg_temp.tarefas_vistas(), 2, 'o administrador vê as tarefas das duas empresas');
reset role;

-- A equipe só vê as empresas que atende
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select is(pg_temp.tarefas_vistas(), 1, 'a equipe vê só as tarefas das empresas que atende');
select is((select empresa_id from public.tarefas where competencia = date '1999-01-01'), current_setting('testes.empresa_a')::uuid,
  'e é a tarefa da empresa que ela atende');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000a3');
set local role authenticated;
select is(pg_temp.tarefas_vistas(), 0, 'equipe sem empresas não vê tarefas');
reset role;

-- Cliente não vê as tarefas do escritório, nem da própria empresa
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is(pg_temp.tarefas_vistas(), 0, 'o cliente não vê as tarefas do escritório');
-- Produtos da nota: o cliente vê só os da própria empresa
select is(pg_temp.produtos_vistos(), 1, 'o cliente vê só os produtos da própria empresa');
select is((select empresa_id from public.nfe_produtos where codigo = 'AGIL-1'), current_setting('testes.empresa_a')::uuid,
  'e são os da Empresa A');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select empresa_id from public.nfe_produtos where codigo = 'AGIL-1'), current_setting('testes.empresa_b')::uuid,
  'o cliente da Empresa B vê só os da Empresa B');
reset role;

-- Colaborador sem a permissão de notas não vê os produtos
update public.empresa_membros set permissoes = array['empresa.ver']
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b2';
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select is(pg_temp.produtos_vistos(), 0, 'colaborador sem a permissão de notas não vê os produtos');
reset role;

-- Sessão encerrada: nada aparece
delete from auth.sessions where id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select is(pg_temp.tarefas_vistas(), 0, 'com a sessão encerrada, o administrador não vê tarefas');
select is(pg_temp.produtos_vistos(), 0, 'nem produtos');
reset role;

-- Usuário desativado: nada aparece
update public.perfis set ativo = false where id = '00000000-0000-0000-0000-0000000000a2';
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select is(pg_temp.tarefas_vistas(), 0, 'equipe desativada não vê tarefas');
reset role;

-- A conferência acontece uma vez por consulta (sem "SubPlan" por linha no plano)
select pg_temp.como('00000000-0000-0000-0000-0000000000a3');
set local role authenticated;
create function pg_temp.plano_tarefas() returns text language plpgsql as $$
declare r record; t text := '';
begin
  for r in execute 'explain (costs off) select count(*) from public.tarefas' loop t := t || r."QUERY PLAN" || E'\n'; end loop;
  return t;
end $$;
select ok(pg_temp.plano_tarefas() !~ 'SubPlan', 'contar as tarefas não confere a permissão linha por linha');
reset role;

select * from finish();
rollback;
