-- Envio sem duplicar: a mesma chave enviada duas vezes devolve a mesma
-- mensagem (ou conversa), sem criar outra; chaves diferentes criam normalmente.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(6);

\ir 00_setup.sql.inc

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('t.c1', public.criar_conversa_unica(current_setting('testes.empresa_a')::uuid, 'Dúvida', 'Primeira', 'mensagem', null, null, '11111111-1111-1111-1111-111111111111')::text, true);
select is(public.criar_conversa_unica(current_setting('testes.empresa_a')::uuid, 'Dúvida', 'Primeira', 'mensagem', null, null, '11111111-1111-1111-1111-111111111111')::text,
          current_setting('t.c1'), 'a mesma chave devolve a mesma conversa');
select set_config('t.m1', public.enviar_mensagem_unica(current_setting('t.c1')::uuid, 'Resposta', false, null, '22222222-2222-2222-2222-222222222222')::text, true);
select is(public.enviar_mensagem_unica(current_setting('t.c1')::uuid, 'Resposta', false, null, '22222222-2222-2222-2222-222222222222')::text,
          current_setting('t.m1'), 'a mesma chave devolve a mesma mensagem');
select is((select count(*)::int from public.mensagens where conversa_id = current_setting('t.c1')::uuid), 2, 'só a primeira mensagem e uma resposta');
select isnt(public.enviar_mensagem_unica(current_setting('t.c1')::uuid, 'Outra', false, null, '33333333-3333-3333-3333-333333333333')::text,
          current_setting('t.m1'), 'chave diferente cria outra mensagem');
select ok(public.enviar_mensagem_unica(current_setting('t.c1')::uuid, 'Sem chave', false, null, null) is not null, 'sem chave funciona como antes');
reset role;

-- Outra empresa não usa a conversa (nem descobre a chave)
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_ok(format($$select public.enviar_mensagem_unica(%L::uuid, 'x', false, null, '22222222-2222-2222-2222-222222222222')$$, current_setting('t.c1')), '42501', null, 'outra empresa não envia nem lê pela chave');
reset role;

select * from finish();
rollback;
