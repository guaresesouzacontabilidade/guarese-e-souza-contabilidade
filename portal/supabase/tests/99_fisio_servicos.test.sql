-- Clínica com vários serviços e profissionais de outras áreas: o responsável
-- cadastra a instrutora de Pilates (sem CREFITO) e os serviços com valor,
-- duração e quem atende; a agenda pelo serviço traz a duração e só aceita os
-- profissionais dele; o pacote do serviço é usado pelo serviço; a recepção
-- marca "Atendido" no atendimento sem prontuário (no de fisioterapia, não);
-- a instrutora não lê nem registra prontuário; o repasse usa o valor do
-- serviço; o horário nasce com o código do link de confirmação; outra
-- empresa não vê os serviços.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(21);

\ir 00_setup.sql.inc

select set_config('testes.segunda', ((date_trunc('week', (now() at time zone 'America/Araguaina')::date + 7)::date + time '08:00') at time zone 'America/Araguaina')::text, true);

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.gestao_configurar(current_setting('testes.empresa_a')::uuid, '{"ativa": true, "modalidade": "fisioterapia"}');
select public.vincular_membro(current_setting('testes.empresa_a')::uuid, '00000000-0000-0000-0000-0000000000b3', 'cliente_colaborador', array['empresa.ver']);
reset role;
-- b2: recepção (só "vender")
update public.empresa_membros set permissoes = array['empresa.ver', 'gestao.vender']
 where empresa_id = current_setting('testes.empresa_a')::uuid and user_id = '00000000-0000-0000-0000-0000000000b2';

-- 1. Profissionais: a fisioterapeuta (dona) e a instrutora de Pilates (b3, sem CREFITO)
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.fisio', public.fisio_profissional_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'nome', 'Dra. Fisio', 'crefito', '123456-F', 'crefito_regiao', 11, 'perfil_id', '00000000-0000-0000-0000-0000000000b1', 'repasse_percentual', 40))::text, true);
select throws_like(format($$select public.fisio_profissional_salvar(%L, null, %L)$$, current_setting('testes.empresa_a'),
  jsonb_build_object('nome', 'Sem Registro', 'profissao', 'fisioterapeuta')), '%CREFITO%', 'fisioterapeuta continua precisando do CREFITO');
select set_config('testes.pilates', public.fisio_profissional_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'nome', 'Bia Instrutora', 'profissao', 'educador_fisico', 'conselho', 'CREF 012345-G/TO', 'crefito', '999', 'crefito_regiao', 11,
  'perfil_id', '00000000-0000-0000-0000-0000000000b3', 'repasse_percentual', 50))::text, true);
select results_eq(format('select profissao, conselho, crefito from public.fisio_profissionais where id = %L', current_setting('testes.pilates')),
  $$values ('educador_fisico'::text, 'CREF 012345-G/TO'::text, null::text)$$, 'instrutora de Pilates entra sem CREFITO, com o conselho dela');
select set_config('testes.estetica', public.fisio_profissional_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'nome', 'Carla Esteticista', 'profissao', 'esteticista'))::text, true);
select public.fisio_configurar(current_setting('testes.empresa_a')::uuid, '{"nome_clinica": "Clínica Teste", "valor_sessao": "100", "duracao_padrao_min": 50}');

-- 2. Serviços
select throws_like(format($$select public.fisio_servico_salvar(%L, null, %L)$$, current_setting('testes.empresa_a'),
  jsonb_build_object('nome', 'Avaliação', 'tipo', 'avaliacao', 'profissionais', jsonb_build_array(current_setting('testes.pilates')))),
  '%só dos fisioterapeutas%', 'avaliação fisioterapêutica não vai para quem não é fisioterapeuta');
select set_config('testes.srv_pilates', public.fisio_servico_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'nome', 'Pilates', 'tipo', 'sessao', 'duracao_min', 55, 'valor', '90,00', 'profissionais', jsonb_build_array(current_setting('testes.pilates'))))::text, true);
select set_config('testes.srv_massagem', public.fisio_servico_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'nome', 'Massagem relaxante', 'duracao_min', 60, 'valor', '120', 'profissionais', jsonb_build_array(current_setting('testes.estetica'))))::text, true);
select set_config('testes.srv_fisio', public.fisio_servico_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'nome', 'Fisioterapia', 'duracao_min', 50, 'valor', '100'))::text, true);
select throws_like(format($$select public.fisio_servico_salvar(%L, null, '{"nome": "pilates"}')$$, current_setting('testes.empresa_a')),
  '%Já existe um serviço%', 'nome de serviço não se repete');
select is((select array_agg(profissional_id::text) from public.fisio_servico_profissionais where servico_id = current_setting('testes.srv_pilates')::uuid),
  array[current_setting('testes.pilates')], 'o Pilates é da instrutora');
reset role;

-- A recepção não cadastra serviço
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_ok(format($$select public.fisio_servico_salvar(%L, null, '{"nome": "Drenagem"}')$$, current_setting('testes.empresa_a')), '42501', null,
  'a recepção não cadastra serviço');

-- 3. Agenda pelo serviço
select set_config('testes.pac', public.fisio_paciente_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'nome', 'Maria Cliente', 'telefone', '(63) 99999-1234', 'consentimento', true))::text, true);
select set_config('testes.pacote_pilates', public.fisio_pacote_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'paciente_id', current_setting('testes.pac'), 'servico_id', current_setting('testes.srv_pilates'), 'sessoes', 8, 'valor_total', '640'))::text, true);
select set_config('testes.pacote_fisio', public.fisio_pacote_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'paciente_id', current_setting('testes.pac'), 'servico_id', current_setting('testes.srv_fisio'), 'sessoes', 10, 'valor_total', '800'))::text, true);
select is((select descricao from public.fisio_pacotes where id = current_setting('testes.pacote_pilates')::uuid), 'Pacote de 8 sessões de Pilates',
  'o pacote leva o nome do serviço');
select throws_like(format($$select public.fisio_agenda_salvar(%L, null, %L)$$, current_setting('testes.empresa_a'), jsonb_build_object(
  'paciente_id', current_setting('testes.pac'), 'servico_id', current_setting('testes.srv_pilates'), 'profissional_id', current_setting('testes.estetica'),
  'inicio', current_setting('testes.segunda'))), '%não atende Pilates%', 'o serviço só aceita os profissionais dele');
select is(public.fisio_agenda_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'paciente_id', current_setting('testes.pac'), 'servico_id', current_setting('testes.srv_pilates'), 'profissional_id', current_setting('testes.pilates'),
  'inicio', current_setting('testes.segunda'))), 1, 'Pilates agendado com a instrutora');
select set_config('testes.ag_pilates', (select id::text from public.fisio_agenda where servico_id = current_setting('testes.srv_pilates')::uuid limit 1), true);
select results_eq(format($$select duracao_min, tipo, pacote_id::text, confirmacao_codigo ~ '^[a-z0-9]{16}$' from public.fisio_agenda where id = %L$$, current_setting('testes.ag_pilates')),
  format($$values (55, 'sessao'::text, %L::text, true)$$, current_setting('testes.pacote_pilates')),
  'o serviço traz a duração, entra no pacote de Pilates e o horário já tem o código do link');
select throws_like(format($$select public.fisio_agenda_salvar(%L, null, %L)$$, current_setting('testes.empresa_a'), jsonb_build_object(
  'paciente_id', current_setting('testes.pac'), 'profissional_id', current_setting('testes.pilates'), 'tipo', 'avaliacao',
  'inicio', (current_setting('testes.segunda')::timestamptz + interval '3 hours'))), '%só com fisioterapeuta%', 'avaliação só com fisioterapeuta');
select is(public.fisio_agenda_salvar(current_setting('testes.empresa_a')::uuid, null, jsonb_build_object(
  'paciente_id', current_setting('testes.pac'), 'servico_id', current_setting('testes.srv_fisio'), 'profissional_id', current_setting('testes.fisio'),
  'inicio', (current_setting('testes.segunda')::timestamptz + interval '2 hours'))), 1, 'sessão de fisioterapia agendada');
select set_config('testes.ag_fisio', (select id::text from public.fisio_agenda where servico_id = current_setting('testes.srv_fisio')::uuid limit 1), true);

-- 4. "Atendido": só no atendimento sem prontuário
select lives_ok(format($$select public.fisio_agenda_status(%L, 'realizado')$$, current_setting('testes.ag_pilates')),
  'a recepção marca o Pilates como atendido');
select throws_like(format($$select public.fisio_agenda_status(%L, 'realizado')$$, current_setting('testes.ag_fisio')),
  '%finalizar a evolução%', 'a fisioterapia só fica realizada pela evolução');
select is((select usadas from public.fisio_pacotes_resumo(current_setting('testes.empresa_a')::uuid, current_setting('testes.pac')::uuid)
            where id = current_setting('testes.pacote_pilates')::uuid), 1, 'o atendimento conta no pacote de Pilates');

-- 5. Recebimento pelo serviço
select set_config('testes.rec', public.fisio_recebimento_registrar(current_setting('testes.empresa_a')::uuid, jsonb_build_object(
  'paciente_id', current_setting('testes.pac'), 'servico_id', current_setting('testes.srv_massagem'), 'forma', 'pix', 'valor', '120'))::text, true);
select results_eq(format('select descricao, servico_id::text from public.fisio_recebimentos where id = %L', current_setting('testes.rec')),
  format($$values ('Massagem relaxante'::text, %L::text)$$, current_setting('testes.srv_massagem')), 'o recebimento guarda o serviço');
reset role;

-- 6. A instrutora (b3) vê a agenda, mas não lê nem registra prontuário
select pg_temp.como('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
select ok((select count(*) from public.fisio_agenda where id = current_setting('testes.ag_pilates')::uuid) = 1, 'a instrutora vê a agenda');
select throws_like(format($$select public.fisio_evolucao_abrir(%L, %L)$$, current_setting('testes.empresa_a'),
  jsonb_build_object('agendamento_id', current_setting('testes.ag_pilates'))), '%Só o fisioterapeuta%', 'a instrutora não registra prontuário');
reset role;

-- 7. Repasse pelo valor do pacote do serviço (640 / 8 = 80; 50% = 40)
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select results_eq(format($$select valor_sessoes, repasse from public.fisio_repasse(%L, %L) where profissional_id = %L$$,
  current_setting('testes.empresa_a'), (current_setting('testes.segunda')::timestamptz at time zone 'America/Araguaina')::date, current_setting('testes.pilates')),
  $$values (80.00::numeric, 40.00::numeric)$$, 'o repasse da instrutora usa o valor da sessão do pacote do serviço');
reset role;

-- 8. O link público mostra o serviço; outra empresa não vê os serviços
select is((public.fisio_confirmacao_ver((select confirmacao_codigo from public.fisio_agenda where id = current_setting('testes.ag_fisio')::uuid)) ->> 'servico'),
  'Fisioterapia', 'o link de confirmação mostra o serviço');
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.fisio_servicos), 0, 'outra empresa não vê os serviços');
reset role;

select * from finish();
rollback;
