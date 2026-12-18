-- Papel timbrado do escritório de advocacia: só quem gerencia a empresa envia
-- e troca; quem vê a empresa lê (para gerar os documentos); outra empresa não
-- lê; o arquivo precisa existir na pasta da empresa; margens dentro dos limites.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(12);

\ir 00_setup.sql.inc

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.gestao_configurar(current_setting('testes.empresa_a')::uuid, '{"ativa": true, "perfil_fiscal": "servicos", "modalidade": "advocacia"}');
reset role;
select set_config('testes.timbre', current_setting('testes.empresa_a') || '/timbre-1.jpg', true);

-- O associado (sem gerenciar a empresa) não envia o papel
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_ok(format($$insert into storage.objects (bucket_id, name, owner, metadata) values ('adv-timbres', %L, auth.uid(), '{"size": 1000, "mimetype": "image/jpeg"}')$$,
  current_setting('testes.timbre')), '42501', null, 'o associado não envia o papel timbrado');
reset role;

-- O sócio (titular) envia e define
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select lives_ok(format($$insert into storage.objects (bucket_id, name, owner, metadata) values ('adv-timbres', %L, auth.uid(), '{"size": 1000, "mimetype": "image/jpeg"}')$$,
  current_setting('testes.timbre')), 'o sócio envia o papel timbrado para a pasta da empresa');
select throws_like(format('select public.adv_timbre_definir(%L, %L)', current_setting('testes.empresa_a'),
  jsonb_build_object('timbre_path', current_setting('testes.empresa_a') || '/nao-existe.jpg', 'timbre_origem', 'pdf')),
  '%não encontrado%', 'arquivo que não foi enviado não vira papel timbrado');
select throws_like(format('select public.adv_timbre_definir(%L, %L)', current_setting('testes.empresa_a'),
  jsonb_build_object('timbre_path', current_setting('testes.empresa_b') || '/timbre-1.jpg', 'timbre_origem', 'pdf')),
  '%não encontrado%', 'não aponta para a pasta de outra empresa');
select lives_ok(format('select public.adv_timbre_definir(%L, %L)', current_setting('testes.empresa_a'),
  jsonb_build_object('timbre_path', current_setting('testes.timbre'), 'timbre_origem', 'pdf', 'margem_sup', '50', 'margem_inf', '35')),
  'o sócio define o papel timbrado e as margens');
select throws_like(format('select public.adv_timbre_definir(%L, %L)', current_setting('testes.empresa_a'), '{"margem_esq": "5"}'),
  '%adv_config_margem_esq_check%', 'margem menor que 1 cm não é aceita');
select throws_like(format('select public.adv_timbre_definir(%L, %L)', current_setting('testes.empresa_a'), '{"margem_sup": "100", "margem_inf": "100.5"}'),
  '%adv_config_margem_inf_check%', 'margem maior que 10 cm não é aceita');
reset role;

select is((select row(timbre_path, timbre_origem, margem_sup, margem_inf, margem_esq, margem_dir)::text from public.adv_config where empresa_id = current_setting('testes.empresa_a')::uuid),
  row(current_setting('testes.timbre'), 'pdf', 50.0, 35.0, 25.0, 20.0)::text, 'papel e margens gravados (as outras margens no padrão)');

-- O associado lê o papel (gera os documentos), mas não troca
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select is((select count(*)::int from storage.objects where bucket_id = 'adv-timbres'), 1, 'o associado lê o papel timbrado');
select throws_like(format('select public.adv_timbre_definir(%L, %L)', current_setting('testes.empresa_a'), '{"timbre_path": ""}'),
  '%permissão%', 'o associado não troca o papel timbrado');
reset role;

-- Cliente de outra empresa não vê o papel
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from storage.objects where bucket_id = 'adv-timbres'), 0, 'outra empresa não vê o papel timbrado');
reset role;

-- Voltar ao timbre padrão
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select public.adv_timbre_definir(current_setting('testes.empresa_a')::uuid, '{"timbre_path": ""}');
reset role;
select is((select row(timbre_path, timbre_origem)::text from public.adv_config where empresa_id = current_setting('testes.empresa_a')::uuid),
  row(null::text, null::text)::text, 'sem papel enviado, volta o timbre padrão');

select * from finish();
rollback;
