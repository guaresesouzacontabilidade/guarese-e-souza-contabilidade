-- Cobrança pelo WhatsApp do escritório: só quem tem acesso aos honorários
-- registra o envio, só de cobrança em aberto, e o navegador não grava direto.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(6);

\ir 00_setup.sql.inc

-- Cobrança aberta (feita pelo administrador)
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select set_config('testes.cob', public.honorarios_cobranca_salvar(null, jsonb_build_object(
  'empresa_id', current_setting('testes.empresa_a'), 'descricao', 'Honorários de teste', 'vencimento', (current_date + 10)::text,
  'itens', jsonb_build_array(jsonb_build_object('descricao', 'Honorários', 'quantidade', 1, 'valor_unitario', 500,
    'categoria_id', (select id from public.escritorio_categorias where chave = 'SERV_SOCIETARIO')))))::text, true);
select public.honorarios_cobrancas_aprovar(array[current_setting('testes.cob')::uuid]);

select lives_ok(format($$select public.honorarios_whatsapp_registrar('%s', 'emissao', null, '(63) 99999-0000', 500)$$, current_setting('testes.cob')),
  'o administrador registra o envio pelo WhatsApp');
select results_eq(format($$select etapa, numero, valor, enviado_por from public.honorarios_whatsapp_envios where cobranca_id = '%s'$$, current_setting('testes.cob')),
  $$values ('emissao'::text, '5563999990000'::text, 500.00::numeric, '00000000-0000-0000-0000-0000000000a1'::uuid)$$, 'guarda etapa, número, valor e quem mandou');
select throws_ok($$insert into public.honorarios_whatsapp_envios (cobranca_id, etapa, numero, valor) values (gen_random_uuid(), 'avulso', '5563999990000', 1)$$,
  '42501', null, 'o navegador não grava direto');
reset role;

-- Equipe sem acesso aos honorários não registra nem lê
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select throws_ok(format($$select public.honorarios_whatsapp_registrar('%s', 'avulso', null, '5563999990000', 500)$$, current_setting('testes.cob')),
  '42501', null, 'equipe sem acesso aos honorários não registra');
select is((select count(*) from public.honorarios_whatsapp_envios)::int, 0, 'nem lê os envios');
reset role;

-- Cobrança cancelada não é mandada
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.honorarios_cobranca_cancelar(current_setting('testes.cob')::uuid, 'Teste');
select throws_like(format($$select public.honorarios_whatsapp_registrar('%s', 'avulso', null, '5563999990000', 500)$$, current_setting('testes.cob')),
  '%Só cobranças em aberto%', 'cobrança cancelada não é mandada');
reset role;

select * from finish();
rollback;
