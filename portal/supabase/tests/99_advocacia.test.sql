-- Escritório de advocacia: advogados ligados ao próprio usuário, clientes,
-- processos (número do CNJ conferido), documentos com versões e o sigilo —
-- o sócio vê todos os processos, o associado só os seus, e a equipe do
-- escritório de contabilidade não lê nada nem se cadastra como advogado.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(31);

\ir 00_setup.sql.inc

-- b1: titular (sócio); b2: colaborador (advogado associado); b3: outro associado
insert into public.empresa_membros (empresa_id, user_id, papel, permissoes, ativo)
values (current_setting('testes.empresa_a')::uuid, '00000000-0000-0000-0000-0000000000b3', 'cliente_colaborador', array['empresa.ver'], true)
on conflict do nothing;

-- O escritório de contabilidade liga a modalidade
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select lives_ok(format('select public.gestao_configurar(%L, %L)', current_setting('testes.empresa_a'),
  '{"ativa": true, "perfil_fiscal": "servicos", "modalidade": "advocacia"}'), 'o escritório liga a modalidade advocacia');
-- A equipe da contabilidade não se cadastra como advogado (sigilo)
select throws_like(format('select public.adv_advogado_salvar(%L, null, %L)', current_setting('testes.empresa_a'),
  '{"nome": "Contador", "categoria": "advogado", "oab_numero": "1", "oab_uf": "TO", "perfil_id": "00000000-0000-0000-0000-0000000000a1"}'),
  '%equipe do escritório de contabilidade não pode%', 'a equipe da contabilidade não pode se ligar a um cadastro de advogado');
reset role;

-- O sócio cadastra a equipe
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('testes.adv_b1', public.adv_advogado_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"nome": "Dra. Sócia", "categoria": "advogado", "oab_numero": "1234", "oab_uf": "TO", "ve_todos": true, "perfil_id": "00000000-0000-0000-0000-0000000000b1"}')::text, true);
select set_config('testes.adv_b2', public.adv_advogado_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"nome": "Dr. Associado", "categoria": "advogado", "oab_numero": "5678", "oab_uf": "TO", "perfil_id": "00000000-0000-0000-0000-0000000000b2"}')::text, true);
select set_config('testes.adv_b3', public.adv_advogado_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"nome": "Dra. Outra", "categoria": "advogado", "oab_numero": "9012", "oab_uf": "TO", "perfil_id": "00000000-0000-0000-0000-0000000000b3"}')::text, true);
select throws_like(format('select public.adv_advogado_salvar(%L, null, %L)', current_setting('testes.empresa_a'),
  '{"nome": "Sem OAB", "categoria": "advogado"}'), '%inscrição na OAB%', 'advogado sem OAB não é cadastrado');
select throws_like(format('select public.adv_advogado_salvar(%L, null, %L)', current_setting('testes.empresa_a'),
  '{"nome": "Repetido", "categoria": "advogado", "oab_numero": "1234", "oab_uf": "TO"}'), '%Já existe um cadastro%', 'a mesma OAB não entra duas vezes');
reset role;

-- O associado cadastra o cliente e o processo
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('testes.cliente', public.adv_cliente_salvar(current_setting('testes.empresa_a')::uuid, null,
  '{"tipo_pessoa": "PF", "nome": "Maria Cliente", "documento": "529.982.247-25", "genero": "F", "estado_civil": "casado", "profissao": "professora", "consentimento": true}')::text, true);
select throws_like(format('select public.adv_cliente_salvar(%L, null, %L)', current_setting('testes.empresa_a'),
  '{"tipo_pessoa": "PF", "nome": "CPF Errado", "documento": "111.111.111-12"}'), '%CPF do cliente inválido%', 'CPF inválido é recusado');
select throws_like(format('select public.adv_processo_salvar(%L, null, %L)', current_setting('testes.empresa_a'),
  jsonb_build_object('cliente_id', current_setting('testes.cliente'), 'titulo', 'Ação de cobrança', 'numero', '0000832-35.2018.4.01.3203')),
  '%dígito verificador não confere%', 'número do CNJ com dígito errado é recusado');
select set_config('testes.processo', public.adv_processo_salvar(current_setting('testes.empresa_a')::uuid, null,
  jsonb_build_object('cliente_id', current_setting('testes.cliente'), 'titulo', 'Ação de cobrança', 'numero', '0000832-35.2018.4.01.3202',
                     'area', 'civel', 'comarca', 'Palmas', 'uf', 'TO', 'orgao', '2ª Vara Cível', 'valor_causa', '15000.50'))::text, true);
reset role;
select is((select numero from public.adv_processos where id = current_setting('testes.processo')::uuid), '00008323520184013202',
  'o número fica só com os 20 dígitos');
select is((select responsavel_id::text from public.adv_processos where id = current_setting('testes.processo')::uuid), current_setting('testes.adv_b2'),
  'quem cria é o responsável');

-- Quem vê o processo
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select is((select count(*)::int from public.adv_processos), 1, 'o responsável vê o processo');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is((select count(*)::int from public.adv_processos), 1, 'o sócio (vê todos) vê o processo');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
select is((select count(*)::int from public.adv_processos), 0, 'outro associado não vê o processo de que não participa');
select is((select count(*)::int from public.adv_clientes), 1, 'mas vê os clientes do escritório');
select throws_like(format('select public.adv_andamento_registrar(%L, %L)', current_setting('testes.processo'), '{"descricao": "tentativa"}'),
  '%sem acesso%', 'e não registra andamento no processo dos outros');
reset role;

-- A equipe da contabilidade e o cliente de outra empresa não leem nada
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select is((select count(*)::int from public.adv_processos) + (select count(*)::int from public.adv_clientes), 0,
  'a equipe do escritório de contabilidade não lê processos nem clientes');
select throws_ok(format('select public.adv_cliente_salvar(%L, null, %L)', current_setting('testes.empresa_a'), '{"nome": "Intruso"}'),
  '42501', null, 'e não cadastra cliente');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select is((select count(*)::int from public.adv_processos), 0, 'nem o administrador do escritório de contabilidade');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from public.adv_processos) + (select count(*)::int from public.adv_clientes), 0,
  'o cliente de outra empresa não lê nada');
reset role;

-- O responsável põe a outra associada na equipe do processo
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select lives_ok(format('select public.adv_processo_salvar(%L, %L, %L)', current_setting('testes.empresa_a'), current_setting('testes.processo'),
  jsonb_build_object('cliente_id', current_setting('testes.cliente'), 'titulo', 'Ação de cobrança', 'numero', '00008323520184013202',
                     'equipe', jsonb_build_array(current_setting('testes.adv_b3')))), 'o responsável define a equipe do processo');
select set_config('testes.andamento', public.adv_andamento_registrar(current_setting('testes.processo')::uuid,
  '{"data": "2026-11-30", "tipo": "despacho", "descricao": "Cite-se o réu."}')::text, true);
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
select is((select count(*)::int from public.adv_processos), 1, 'na equipe, a associada passa a ver o processo');
select is((select autor_nome from public.adv_andamentos where id = current_setting('testes.andamento')::uuid), 'Dr. Associado',
  'o andamento fica com o nome de quem registrou');
select throws_like(format('select public.adv_andamento_excluir(%L)', current_setting('testes.andamento')),
  '%Só quem registrou%', 'só quem registrou apaga o andamento');
reset role;

-- Documento do processo: versões, final e rascunho
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('testes.doc', public.adv_documento_salvar(current_setting('testes.empresa_a')::uuid, null,
  jsonb_build_object('cliente_id', current_setting('testes.cliente'), 'processo_id', current_setting('testes.processo'),
                     'modelo_codigo', 'procuracao', 'categoria', 'contratacao', 'titulo', 'Procuração', 'conteudo', 'OUTORGANTE: Maria'))::text, true);
select lives_ok(format('select public.adv_documento_salvar(%L, %L, %L)', current_setting('testes.empresa_a'), current_setting('testes.doc'),
  '{"titulo": "Procuração", "conteudo": "OUTORGANTE: Maria Cliente"}'), 'salvar cria uma nova versão');
select lives_ok(format('select public.adv_documento_salvar(%L, %L, %L)', current_setting('testes.empresa_a'), current_setting('testes.doc'),
  '{"titulo": "Procuração", "conteudo": "OUTORGANTE: Maria Cliente"}'), 'salvar sem mudança não cria versão');
select is((select versao from public.adv_documentos where id = current_setting('testes.doc')::uuid), 2, 'o documento está na versão 2');
select is((select count(*)::int from public.adv_documento_versoes where documento_id = current_setting('testes.doc')::uuid), 2,
  'as duas versões ficam no histórico');
select lives_ok(format('select public.adv_documento_status(%L, %L)', current_setting('testes.doc'), 'final'), 'o advogado marca como final');
select throws_like(format('select public.adv_documento_salvar(%L, %L, %L)', current_setting('testes.empresa_a'), current_setting('testes.doc'),
  '{"titulo": "Procuração", "conteudo": "mudança"}'), '%marcado como final%', 'documento final não muda');
select throws_like(format('select public.adv_documento_excluir(%L)', current_setting('testes.doc')), '%final não é apagado%',
  'documento final não é apagado');
reset role;

-- Rascunho de outra pessoa: a associada (sem "vê todos") não apaga
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select set_config('testes.rascunho', public.adv_documento_salvar(current_setting('testes.empresa_a')::uuid, null,
  jsonb_build_object('cliente_id', current_setting('testes.cliente'), 'processo_id', current_setting('testes.processo'),
                     'titulo', 'Rascunho de petição', 'conteudo', 'Texto'))::text, true);
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b3');
set local role authenticated;
select throws_like(format('select public.adv_documento_excluir(%L)', current_setting('testes.rascunho')), '%Só quem criou%',
  'só quem criou (ou o sócio) apaga o rascunho');
reset role;

-- A equipe da contabilidade não lê documentos; nada sigiloso vai para a auditoria
select pg_temp.como('00000000-0000-0000-0000-0000000000a2');
set local role authenticated;
select is((select count(*)::int from public.adv_documentos) + (select count(*)::int from public.adv_documento_versoes), 0,
  'a equipe do escritório de contabilidade não lê os documentos');
reset role;
select is((select count(*)::int from public.auditoria where entidade in ('adv_processos', 'adv_clientes', 'adv_documentos', 'adv_andamentos', 'adv_partes')), 0,
  'processos, clientes e documentos não vão para a trilha de auditoria');

select * from finish();
rollback;
