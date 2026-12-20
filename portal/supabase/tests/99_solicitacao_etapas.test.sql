-- Solicitações por etapas e conversas por setor: só a equipe muda a etapa
-- (que entra no histórico e passa a solicitação para "em andamento"); a etapa
-- precisa existir no serviço; o cliente escolhe o setor da própria conversa;
-- outra empresa não mexe em nada.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(9);

\ir 00_setup.sql.inc

-- Cliente abre uma alteração contratual
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('t.sol', public.abrir_solicitacao(current_setting('testes.empresa_a')::uuid, 'alteracao_contratual', 'Mudar o endereço')::text, true);
select is((select etapa_atual from public.solicitacoes where id = current_setting('t.sol')::uuid), 0::smallint, 'começa na primeira etapa');
-- O cliente não muda a etapa
select throws_ok($$select public.solicitacao_definir_etapa(current_setting('t.sol')::uuid, 1::smallint)$$, '42501', null, 'o cliente não muda a etapa');
reset role;

-- A equipe avança
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select lives_ok($$select public.solicitacao_definir_etapa(current_setting('t.sol')::uuid, 1::smallint, 'Recebemos o contrato social')$$, 'a equipe avança a etapa');
select is((select status from public.solicitacoes where id = current_setting('t.sol')::uuid), 'em_andamento', 'a solicitação passa a em andamento');
select is((select comentario from public.solicitacao_eventos where solicitacao_id = current_setting('t.sol')::uuid and tipo = 'etapa'),
          'Documentação em análise: Recebemos o contrato social', 'o avanço entra no histórico com o nome da etapa');
select throws_like($$select public.solicitacao_definir_etapa(current_setting('t.sol')::uuid, 9::smallint)$$, '%Etapa inválida%', 'etapa fora do serviço é recusada');
reset role;

-- Setor da conversa
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('t.conv', public.criar_conversa(p_empresa_id => current_setting('testes.empresa_a')::uuid, p_assunto => 'Dúvida sobre a guia', p_corpo => 'Qual o vencimento?')::text, true);
select public.conversa_definir_departamento(current_setting('t.conv')::uuid, 'fiscal');
select is((select departamento from public.conversas where id = current_setting('t.conv')::uuid), 'fiscal', 'o cliente escolhe o setor da conversa');
select throws_like($$select public.conversa_definir_departamento(current_setting('t.conv')::uuid, 'marketing')$$, '%Setor inválido%', 'setor fora da lista é recusado');
reset role;

-- Outra empresa não mexe
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_ok($$select public.conversa_definir_departamento(current_setting('t.conv')::uuid, 'geral')$$, '42501', null, 'outra empresa não muda o setor');
reset role;

select * from finish();
rollback;
