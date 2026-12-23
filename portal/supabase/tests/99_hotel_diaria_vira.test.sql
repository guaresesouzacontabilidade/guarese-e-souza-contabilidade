-- Critério: a diária "vira" sozinha no horário de check-out do hotel. Quem
-- continua hospedado depois desse horário já tem a diária do dia na conta (e
-- paga por ela no check-out); antes do horário, sair não cobra o dia.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(5);

\ir 00_setup.sql.inc

select set_config('testes.hoje', app.hoje()::text, true);
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.gestao_configurar(current_setting('testes.empresa_a')::uuid, '{"ativa": true, "modalidade": "hotel"}');
reset role;

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.cat', public.hotel_categoria_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"nome": "Standard", "diaria": 170, "capacidade": 2}')::text, true);
select set_config('testes.q', public.hotel_quarto_salvar(current_setting('testes.empresa_a')::uuid, null,
  jsonb_build_object('numero', '114', 'categoria_id', current_setting('testes.cat')))::text, true);
select set_config('testes.h', public.hotel_hospede_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"nome": "Maria Silva", "cpf": "529.982.247-25"}')::text, true);
select set_config('testes.r', (public.hotel_reserva_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'hospede_id', current_setting('testes.h'), 'quarto_id', current_setting('testes.q'),
  'entrada', current_setting('testes.hoje'), 'saida', (current_setting('testes.hoje')::date + 1)::text)) ->> 'id'), true);
select public.hotel_checkin(current_setting('testes.r')::uuid, '{}');
reset role;

-- O hóspede entrou ontem, com saída prevista para hoje, e continua no quarto.
update public.hotel_reservas set entrada = current_setting('testes.hoje')::date - 1, saida = current_setting('testes.hoje')::date
 where id = current_setting('testes.r')::uuid;

-- Antes do horário de check-out: só a noite que passou.
update public.hotel_config set hora_checkout = time '23:59:59' where empresa_id = current_setting('testes.empresa_a')::uuid;
select is(app.hotel_fim_cobranca(current_setting('testes.empresa_a')::uuid, current_setting('testes.hoje')::date - 1),
  current_setting('testes.hoje')::date, 'antes do horário de check-out a cobrança vai até hoje');
select is((app.hotel_resumo(current_setting('testes.r')::uuid) ->> 'diarias')::numeric, 170.00::numeric,
  'antes do horário: 1 diária na conta');

-- Passou do horário de check-out: a diária de hoje já entra sozinha.
update public.hotel_config set hora_checkout = time '00:00' where empresa_id = current_setting('testes.empresa_a')::uuid;
select is(app.hotel_fim_cobranca(current_setting('testes.empresa_a')::uuid, current_setting('testes.hoje')::date - 1),
  current_setting('testes.hoje')::date + 1, 'depois do horário de check-out a cobrança inclui a noite de hoje');
select is((app.hotel_resumo(current_setting('testes.r')::uuid) ->> 'diarias')::numeric, 340.00::numeric,
  'depois do horário: a diária virou sozinha (2 diárias)');

-- E o check-out lança as duas diárias.
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select public.gestao_caixa_abrir(current_setting('testes.empresa_a')::uuid, 'Recepção', 0);
select public.hotel_pagamento_registrar(current_setting('testes.r')::uuid, '{"forma": "pix", "valor": "340"}');
select public.hotel_checkout(current_setting('testes.r')::uuid);
reset role;
select is((select status::text from public.hotel_reservas where id = current_setting('testes.r')::uuid), 'encerrada',
  'check-out fecha a conta com as 2 diárias pagas');

select * from finish();
rollback;
