-- Pix pelo banco com o Inter: o servidor guarda as credenciais com o banco
-- escolhido; trocar de banco com cobrança em aberto criada no banco antigo é
-- recusado; o navegador não guarda credenciais.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(7);

\ir 00_setup.sql.inc

-- O navegador não guarda credenciais
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select throws_ok($$select public.honorarios_banco_guardar('x', 'producao', '', '', now() + interval '1 year', 'inter')$$, '42501', null,
  'o navegador não guarda credenciais do banco');
reset role;

-- O servidor guarda as credenciais do Inter
select public.honorarios_banco_guardar('cifrado-inter', 'producao', '', '', now() + interval '1 year', 'inter');
select results_eq($$select banco_pix, banco_ambiente, banco_ativo from public.honorarios_config where id = 1$$,
  $$values ('inter'::text, 'producao'::text, false)$$, 'Inter cadastrado, desligado até testar');
select ok((select banco_webhook_segredo ~ '^[0-9a-f]{40}$' from public.honorarios_config where id = 1), 'código secreto do aviso criado');

select throws_ok($$select public.honorarios_banco_guardar('x', 'producao', '', '', now() + interval '1 year', 'itau')$$, '22023', null,
  'banco fora da lista é recusado');

-- Cobrança em aberto criada no Inter
update public.honorarios_config set banco_teste_ok = true, banco_ativo = true, pix_chave = '11444777000161', pix_nome = 'ESCRITORIO', pix_cidade = 'PALMAS' where id = 1;
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.honorarios_acesso_definir('00000000-0000-0000-0000-0000000000a2', true);
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select set_config('testes.cob', public.honorarios_cobranca_salvar(null, jsonb_build_object(
  'empresa_id', current_setting('testes.empresa_a'), 'descricao', 'Abertura de filial', 'vencimento', (current_date + 10)::text,
  'itens', jsonb_build_array(jsonb_build_object('descricao', 'Abertura de filial', 'quantidade', 1, 'valor_unitario', 500,
    'categoria_id', (select id from public.escritorio_categorias where chave = 'SERV_SOCIETARIO')))))::text, true);
select public.honorarios_cobrancas_aprovar(array[current_setting('testes.cob')::uuid]);
reset role;
select public.honorarios_banco_registrar_cobranca(current_setting('testes.cob')::uuid, 'HON2026000001INTER123456789', '000201inter', 'ativa', null);

select throws_like($$select public.honorarios_banco_guardar('cifrado-sicredi', 'producao', '', '', now() + interval '1 year', 'sicredi')$$,
  '%cobrança(s) em aberto criada(s) no Inter%', 'não troca de banco com cobrança em aberto no banco antigo');

-- Trocar as credenciais do mesmo banco continua possível
select lives_ok($$select public.honorarios_banco_guardar('cifrado-inter-2', 'producao', '', '', now() + interval '1 year', 'inter')$$,
  'troca as credenciais do mesmo banco');

-- Sem cobrança em aberto no banco, troca de banco
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select public.honorarios_cobranca_cancelar(current_setting('testes.cob')::uuid, 'Teste');
reset role;
select public.honorarios_banco_guardar('cifrado-sicredi', 'homologacao', 'https://token.exemplo', 'https://api.exemplo', now() + interval '1 year', 'sicredi');
select is((select banco_pix from public.honorarios_config where id = 1), 'sicredi', 'troca de banco sem cobrança em aberto');

select * from finish();
rollback;
