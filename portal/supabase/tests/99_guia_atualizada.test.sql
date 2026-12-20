-- Guia vencida: o cliente pede a guia atualizada (sem duplicar o pedido); só
-- a equipe troca pela guia nova, o que conclui o pedido e tira a vencida da
-- agenda; outra empresa não pede nem troca; as chaves do Integra Contador são
-- só do administrador e nunca legíveis.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(14);

\ir 00_setup.sql.inc

create function pg_temp.guia(p_titulo text, p_venc date, p_valor numeric, p_sha text) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform pg_temp.como('00000000-0000-0000-0000-0000000000a2');
  set local role authenticated;
  v := (public.criar_documento(current_setting('testes.empresa_a')::uuid, '2026-09-01', 'esc_guia', p_sha || '.pdf',
        'application/pdf', 2048, md5(p_sha) || md5(p_sha), p_titulo => p_titulo, p_vencimento => p_venc, p_valor => p_valor) ->> 'documento_id')::uuid;
  reset role;
  insert into storage.objects (bucket_id, name, owner, metadata)
  select 'documentos', dv.storage_path, '00000000-0000-0000-0000-0000000000a2', jsonb_build_object('size', 2048, 'mimetype', 'application/pdf')
    from public.documento_versoes dv where dv.documento_id = v;
  perform pg_temp.como('00000000-0000-0000-0000-0000000000a2');
  set local role authenticated;
  perform public.confirmar_upload((select id from public.documento_versoes where documento_id = v));
  reset role;
  return v;
end $$;

select set_config('t.velha', pg_temp.guia('DAS 09/2026', app.hoje() - 30, 1000, 'das-velha')::text, true);
select set_config('t.futura', pg_temp.guia('DAS 10/2026', app.hoje() + 10, 900, 'das-futura')::text, true);
select set_config('t.nova', pg_temp.guia('DAS 09/2026 (atualizado)', app.hoje() + 2, 1230, 'das-nova')::text, true);

-- O cliente pede a guia atualizada
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('t.sol', public.solicitar_atualizacao_guia(current_setting('t.velha')::uuid)::text, true);
select is((select servico_codigo || ':' || (guia_id = current_setting('t.velha')::uuid)::text from public.solicitacoes where id = current_setting('t.sol')::uuid),
  'atualizacao_guia:true', 'o pedido fica ligado à guia vencida');
select is(public.solicitar_atualizacao_guia(current_setting('t.velha')::uuid)::text, current_setting('t.sol'), 'pedir de novo volta para o mesmo pedido');
select throws_like(format($$select public.solicitar_atualizacao_guia(%L)$$, current_setting('t.futura')), '%ainda não venceu%', 'guia que não venceu não tem pedido');
select throws_ok(format($$select public.guia_substituir(%L, %L)$$, current_setting('t.velha'), current_setting('t.nova')), '42501', null, 'o cliente não troca a guia');
reset role;

-- Outra empresa não pede
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_ok(format($$select public.solicitar_atualizacao_guia(%L)$$, current_setting('t.velha')), '42501', null, 'outra empresa não pede pela guia');
select is((select count(*)::int from public.guia_substituicoes), 0, 'outra empresa não vê trocas');
reset role;

-- A equipe troca pela guia nova
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select lives_ok(format($$select public.guia_substituir(%L, %L)$$, current_setting('t.velha'), current_setting('t.nova')), 'a equipe troca a guia');
select throws_like(format($$select public.guia_substituir(%L, %L)$$, current_setting('t.nova'), current_setting('t.nova')), '%diferente%', 'não troca a guia por ela mesma');
reset role;
select is((select status from public.solicitacoes where id = current_setting('t.sol')::uuid), 'concluida', 'o pedido é concluído');
select is((select etapa_atual from public.solicitacoes where id = current_setting('t.sol')::uuid), 2::smallint, 'com a última etapa marcada');
select ok(exists (select 1 from public.notificacoes where user_id = '00000000-0000-0000-0000-0000000000b1' and tipo = 'guia_atualizada'), 'o cliente é avisado');

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is((select guia_nova_id::text from public.guia_substituicoes where guia_antiga_id = current_setting('t.velha')::uuid), current_setting('t.nova'), 'o cliente vê qual guia substitui');
select throws_like(format($$select public.solicitar_atualizacao_guia(%L)$$, current_setting('t.velha')), '%substituída%', 'guia já trocada não gera pedido novo');
reset role;

-- Integra Contador: só o administrador guarda as chaves; ninguém lê o segredo
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select throws_ok($$select public.integra_contador_salvar_chaves('x', 'y', 'abcd')$$, '42501', null, 'a equipe (não administradora) não cadastra as chaves');
reset role;

select * from finish();
rollback;
