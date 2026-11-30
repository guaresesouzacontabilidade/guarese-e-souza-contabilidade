-- Critérios: só o cliente ativo (com empresas que permitem) mantém o aparelho
-- conectado; a equipe do escritório não; fechar o portal não encerra a sessão
-- mantida e renova os 30 dias; a pessoa pode parar de manter o aparelho; o
-- escritório desliga por empresa (e só ele); com o código cadastrado, só vale
-- depois do código; encerrar o aparelho apaga a marcação; ninguém mexe direto
-- na tabela nem usa a função de outra pessoa.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(25);

\ir 00_setup.sql.inc

-- Equipe do escritório: a opção não vale
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select is(public.pode_manter_conectado(), false, 'equipe do escritório não pode manter conectado');
select is(public.sessao_manter_conectado(), null::timestamptz, 'equipe: marcar não tem efeito');
select is(public.sessao_portal_fechado(), 'encerrar', 'equipe: fechar o portal encerra como antes');
reset role;
select is((select count(*)::int from public.sessoes_portal where user_id = '00000000-0000-0000-0000-0000000000a2'), 0, 'nada registrado para a equipe');

-- Cliente: mantém por 30 dias
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is(public.pode_manter_conectado(), true, 'cliente pode manter conectado');
select ok(public.sessao_manter_conectado() between now() + interval '29 days' and now() + interval '31 days', 'cliente: mantido por 30 dias');
select is((select count(*)::int from public.sessoes_mantidas()), 1, 'aparece na lista de aparelhos mantidos');
select throws_ok($$ update public.sessoes_portal set lembrar_ate = now() + interval '10 years' $$, '42501', null, 'ninguém aumenta o prazo mexendo direto na tabela');
reset role;

-- Portal fechado: continua conectado e renova
update public.sessoes_portal set lembrar_ate = now() + interval '2 days' where session_id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is(public.sessao_portal_fechado(), 'lembrada', 'portal fechado: a sessão mantida continua');
select ok((select count(*) from public.empresas) > 0, 'continua vendo a própria empresa');
select is((public.estado_acesso() ->> 'valido')::boolean, true, 'o acesso continua valendo');
reset role;
select ok((select lembrar_ate from public.sessoes_portal where session_id = '00000000-0000-0000-0000-0000000000b1') > now() + interval '29 days',
  'cada uso renova os 30 dias');

-- Passados os 30 dias sem uso, fechar o portal encerra
update public.sessoes_portal set lembrar_ate = now() - interval '1 minute' where session_id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is(public.sessao_portal_fechado(), 'encerrar', '30 dias sem uso: fechar o portal encerra');
reset role;

-- Parar de manter este aparelho (sem sair)
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select lives_ok($$ select public.sessao_manter_conectado() $$, 'marca de novo');
select lives_ok($$ select public.sessao_esquecer() $$, 'para de manter este aparelho');
select is(public.sessao_portal_fechado(), 'encerrar', 'depois de parar, fechar o portal encerra');
reset role;

-- O cliente não muda a opção da empresa; o escritório desliga e os aparelhos deixam de ficar conectados
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select lives_ok($$ select public.sessao_manter_conectado() $$, 'colaborador da empresa A marca');
reset role;
-- Mesmo o empresário com permissão de editar o cadastro
update public.empresa_membros set permissoes = permissoes || array['empresa.editar']
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_ok(format($$ update public.empresas set permite_manter_conectado = false where id = %L $$, current_setting('testes.empresa_a')),
  '42501', null, 'o cliente não desliga a opção da empresa');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select lives_ok(format($$ update public.empresas set permite_manter_conectado = false where id = %L $$, current_setting('testes.empresa_a')),
  'o escritório desliga a opção para a empresa A');
reset role;
select is((select count(*)::int from public.sessoes_portal where user_id = '00000000-0000-0000-0000-0000000000b2' and lembrar_ate is not null), 0,
  'ao desligar, os aparelhos de quem acessa a empresa deixam de ficar conectados');
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select is(public.sessao_manter_conectado(), null::timestamptz, 'empresa desligada: marcar não tem efeito');
reset role;

-- Cliente de outra empresa continua podendo; com o código cadastrado, só depois do código
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000c1', 'app', 'totp', 'verified', now(), now());
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_ok($$ select public.sessao_manter_conectado() $$, '42501', null, 'com verificação em duas etapas: só depois do código');
reset role;

-- Encerrar o aparelho em "Minha conta" apaga a marcação
update auth.sessions set aal = 'aal2' where id = '00000000-0000-0000-0000-0000000000c1';
select pg_temp.como('00000000-0000-0000-0000-0000000000c1', 'aal2');
set local role authenticated;
select lives_ok($$ select public.sessao_manter_conectado() $$, 'depois do código, mantém conectado');
select lives_ok($$ select public.encerrar_sessao('00000000-0000-0000-0000-0000000000c1') $$, 'encerra o aparelho');
reset role;
select is((select count(*)::int from public.sessoes_portal where session_id = '00000000-0000-0000-0000-0000000000c1'), 0, 'a marcação do aparelho encerrado some');

select * from finish();
rollback;
