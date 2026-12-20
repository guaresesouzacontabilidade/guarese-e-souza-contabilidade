-- Central de impostos: o cliente vê se o pagamento da guia já foi conferido
-- pelo escritório (a tarefa de pagamento concluída), sem ler as tarefas
-- internas; outra empresa não consulta.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(4);

\ir 00_setup.sql.inc

-- Guia publicada pelo escritório (com vencimento e valor) e uma tarefa de pagamento ligada a ela
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select set_config('testes.guia', (public.criar_documento(current_setting('testes.empresa_a')::uuid, '2026-09-01', 'esc_guia', 'das-09-2026.pdf',
  'application/pdf', 2048, md5('das') || md5('das'), p_titulo => 'DAS 09/2026', p_vencimento => '2026-10-20', p_valor => 3619.47) ->> 'documento_id'), true);
reset role;
insert into storage.objects (bucket_id, name, owner, metadata)
select 'documentos', dv.storage_path, '00000000-0000-0000-0000-0000000000a2', jsonb_build_object('size', 2048, 'mimetype', 'application/pdf')
  from public.documento_versoes dv where dv.documento_id = current_setting('testes.guia')::uuid;
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select public.confirmar_upload((select id from public.documento_versoes where documento_id = current_setting('testes.guia')::uuid));
reset role;
insert into public.tarefas (id, empresa_id, obrigacao_id, competencia, etapa, prazo_legal, prazo_interno, guia_documento_id)
values ('00000000-0000-0000-0000-00000000d001', current_setting('testes.empresa_a')::uuid,
        (select id from public.obrigacoes where codigo = 'SN_DAS'), '2026-09-01', 'pagamento', '2026-10-20', '2026-10-16',
        current_setting('testes.guia')::uuid)
on conflict (empresa_id, obrigacao_id, competencia, etapa) do update set guia_documento_id = excluded.guia_documento_id;

-- Antes da conferência: nada conferido
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is((select count(*)::int from public.guias_conferencia(current_setting('testes.empresa_a')::uuid)), 0, 'sem conferência, a lista vem vazia');
select is((select count(*)::int from public.tarefas), 0, 'o cliente continua sem ler as tarefas internas');
reset role;

-- A equipe conclui a tarefa de pagamento (a regra do comprovante é de outro teste: fica de lado aqui)
set local session_replication_role = replica;
update public.tarefas set status = 'concluida', concluida_em = now() where id = '00000000-0000-0000-0000-00000000d001';
set local session_replication_role = origin;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is((select guia_id from public.guias_conferencia(current_setting('testes.empresa_a')::uuid)), current_setting('testes.guia')::uuid, 'depois da conferência, o cliente vê a guia conferida');
reset role;

-- Outra empresa não consulta
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_ok($$select * from public.guias_conferencia(current_setting('testes.empresa_a')::uuid)$$, '42501', null, 'outra empresa não consulta');
reset role;

select * from finish();
rollback;
