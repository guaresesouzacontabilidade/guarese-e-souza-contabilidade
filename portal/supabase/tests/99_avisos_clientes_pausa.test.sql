-- Critérios: com os avisos aos clientes em pausa, a rotina diária não manda
-- nada ao cliente (nem no portal, nem por e-mail), mas a equipe continua
-- avisada dos vencimentos e o lembrete mandado por uma pessoa funciona; ao
-- ligar, o vencimento segurado chega ao cliente uma vez, sem repetir para a
-- equipe; o que venceu há mais de 30 dias não vira aviso atrasado; só o
-- administrador muda a chave.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(20);

\ir 00_setup.sql.inc
select set_config('request.jwt.claims', '', true);

-- Avisos recebidos por uma pessoa e e-mails preparados para ela
create or replace function pg_temp.avisos(p_usuario uuid, p_tipo text)
returns int
language sql
as $$
  select count(*)::int from public.notificacoes where user_id = p_usuario and tipo = p_tipo;
$$;
create or replace function pg_temp.emails(p_usuario uuid, p_tipo text)
returns int
language sql
as $$
  select count(*)::int from public.envios where user_id = p_usuario and canal = 'email' and tipo = p_tipo;
$$;

select col_default_is('public', 'escritorio', 'avisos_clientes_ativos', 'true', 'sem mexer na chave, os avisos seguem ligados');

-- 1. Só o administrador muda a chave
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
update public.escritorio set avisos_clientes_ativos = false where id = 1;
reset role;
select is((select avisos_clientes_ativos from public.escritorio where id = 1), true, 'equipe não muda a chave');
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
update public.escritorio set avisos_clientes_ativos = false where id = 1;
reset role;
select is((select avisos_clientes_ativos from public.escritorio where id = 1), true, 'cliente não muda a chave');
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
update public.escritorio set avisos_clientes_ativos = false, lembretes_email_ativo = true, lembretes_whatsapp_ativo = false, lembretes_dias = array[0] where id = 1;
reset role;
select is((select avisos_clientes_ativos from public.escritorio where id = 1), false, 'administrador põe em pausa');
select set_config('request.jwt.claims', '', true);

-- 2. Em pausa: pendência vencendo hoje, certificado a 10 dias e alvará já vencido
insert into public.checklist_itens (empresa_id, competencia, categoria_codigo, titulo, obrigatorio, prazo, status)
values (current_setting('testes.empresa_a')::uuid, date_trunc('month', app.hoje())::date, 'extrato_bancario', 'Extrato bancário do mês',
        true, app.hoje(), 'pendente');
insert into public.vencimentos (id, empresa_id, tipo, descricao, validade, responsavel) values
  ('00000000-0000-0000-0000-00000000e101', current_setting('testes.empresa_a')::uuid, 'certificado_digital', 'Certificado A1', app.hoje() + 10, 'cliente'),
  ('00000000-0000-0000-0000-00000000e102', current_setting('testes.empresa_a')::uuid, 'alvara_funcionamento', 'Alvará', app.hoje() - 5, 'cliente');
select lives_ok($$ select public.rotina_diaria() $$, 'rotina diária roda em pausa');
select lives_ok($$ select public.rotina_vencimentos() $$, 'rotina de vencimentos roda em pausa');
select is((select count(*)::int from public.lembretes where empresa_id = current_setting('testes.empresa_a')::uuid), 0, 'nenhum lembrete automático registrado');
select is((select count(*)::int from public.notificacoes where user_id in ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2')
            and tipo in ('lembrete', 'vencimento')), 0, 'cliente não recebe aviso no portal');
select is((select count(*)::int from public.envios where user_id in ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2')
            and tipo in ('lembrete', 'vencimento')), 0, 'nem e-mail preparado para o cliente');
select is(pg_temp.avisos('00000000-0000-0000-0000-0000000000a2', 'vencimento'), 2, 'equipe recebe os dois vencimentos');
select public.rotina_vencimentos();
select is(pg_temp.avisos('00000000-0000-0000-0000-0000000000a2', 'vencimento'), 2, 'rodar de novo em pausa não repete para a equipe');

-- 3. O lembrete mandado por uma pessoa continua saindo
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select lives_ok($$ select public.enviar_lembrete_manual(current_setting('testes.empresa_a')::uuid, app.hoje(), 'Falta só o extrato.') $$,
                'equipe manda o lembrete pelo botão mesmo em pausa');
reset role;
select set_config('request.jwt.claims', '', true);
select is(pg_temp.avisos('00000000-0000-0000-0000-0000000000b1', 'lembrete'), 1, 'e o cliente recebe esse lembrete');

-- 4. O alvará passa de 30 dias de vencido ainda em pausa; depois os avisos são ligados
update public.vencimentos set validade = app.hoje() - 40 where id = '00000000-0000-0000-0000-00000000e102';
update public.vencimento_avisos set validade = app.hoje() - 40 where vencimento_id = '00000000-0000-0000-0000-00000000e102';
update public.escritorio set avisos_clientes_ativos = true where id = 1;
select public.rotina_vencimentos();
select is(pg_temp.avisos('00000000-0000-0000-0000-0000000000b1', 'vencimento'), 1, 'ao ligar, o cliente recebe o vencimento segurado (e não o vencido há mais de 30 dias)');
select is(pg_temp.emails('00000000-0000-0000-0000-0000000000b1', 'vencimento'), 1, 'também por e-mail');
select is(pg_temp.avisos('00000000-0000-0000-0000-0000000000a2', 'vencimento'), 2, 'a equipe, já avisada, não recebe de novo');
select public.rotina_vencimentos();
select is(pg_temp.avisos('00000000-0000-0000-0000-0000000000b1', 'vencimento'), 1, 'rodar de novo não repete para o cliente');
update public.vencimentos set validade = app.hoje() + 3 where id = '00000000-0000-0000-0000-00000000e101';
select public.rotina_vencimentos();
select is(pg_temp.avisos('00000000-0000-0000-0000-0000000000b1', 'vencimento'), 2, 'o marco seguinte sai para o cliente');
select is(pg_temp.avisos('00000000-0000-0000-0000-0000000000a2', 'vencimento'), 3, 'e para a equipe');
select ok(app.gerar_lembretes_automaticos() >= 1, 'lembretes automáticos voltam a sair');

select * from finish();
rollback;
