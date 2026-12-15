-- Novo prazo combinado: o prazo dado na abertura não muda na edição (a mesma
-- data, arredondada no minuto, passa); a recombinação guarda o prazo original,
-- quem recombinou, quando e o motivo, e entra no histórico; quem não opera as
-- OS não recombina. Entrega: com a forma que leva ao endereço, o entregador é
-- obrigatório (da equipe ou digitado); entregador de outra empresa é recusado;
-- a OS reaberta perde o entregador. Foto do momento "Entrega".
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(17);

\ir 00_setup.sql.inc

create function pg_temp.a() returns uuid language sql as $$ select current_setting('testes.empresa_a')::uuid $$;
create function pg_temp.v(p text) returns uuid language sql as $$ select current_setting('t.' || p)::uuid $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
update public.empresas set ferramentas_desligadas = array_remove(ferramentas_desligadas, 'os') where id = pg_temp.a();
set local role authenticated;
select public.gestao_configurar(pg_temp.a(), '{"ativa": true, "perfil_fiscal": "comercio"}');
reset role;
-- Colaborador b2: só vende (não opera as OS)
update public.empresa_membros set permissoes = array['empresa.ver', 'gestao.vender']
 where empresa_id = pg_temp.a() and user_id = '00000000-0000-0000-0000-0000000000b2';
insert into public.os_equipe (id, empresa_id, nome) values ('00000000-0000-4000-8000-0000000000e1', pg_temp.a(), 'Zé Motoboy');
insert into public.os_equipe (id, empresa_id, nome) values ('00000000-0000-4000-8000-0000000000e2', current_setting('testes.empresa_b')::uuid, 'Outro');

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select set_config('t.servico', public.os_servico_salvar(pg_temp.a(), null, '{"nome": "Pergolado", "unidade": "un", "minutos_por_unidade": "4", "valor_unitario": "0"}')::text, true);
select set_config('t.os', public.os_salvar(pg_temp.a(), null, jsonb_build_object(
  'cliente_nome', 'Ana Maria', 'prazo', '2030-12-14T17:00:00-03:00',
  'itens', jsonb_build_array(jsonb_build_object('servico_id', current_setting('t.servico'), 'quantidade', 1))))::text, true);
select set_config('t.dados', jsonb_build_object('cliente_nome', 'Ana Maria - pergolado 3 m',
  'itens', jsonb_build_array(jsonb_build_object('servico_id', current_setting('t.servico'), 'quantidade', 1)))::text, true);

-- 1. Edição não muda o prazo combinado
select throws_like($$select public.os_salvar(pg_temp.a(), pg_temp.v('os'), current_setting('t.dados')::jsonb || '{"prazo": "2030-12-18T17:00:00-03:00"}')$$,
  '%Novo prazo combinado%', 'a edição não muda o prazo já combinado');
select throws_like($$select public.os_salvar(pg_temp.a(), pg_temp.v('os'), current_setting('t.dados')::jsonb)$$,
  '%Novo prazo combinado%', 'nem apaga o prazo combinado');
select lives_ok($$select public.os_salvar(pg_temp.a(), pg_temp.v('os'), current_setting('t.dados')::jsonb || '{"prazo": "2030-12-14T17:00:40-03:00"}')$$,
  'a edição com o mesmo prazo (arredondado no minuto) passa');
select is((select cliente_nome || ' / ' || to_char(prazo at time zone 'America/Araguaina', 'DD/MM HH24:MI:SS') from public.os_ordens where id = pg_temp.v('os')),
  'Ana Maria - pergolado 3 m / 14/12 17:00:00', 'a edição grava o resto e mantém o prazo exato');

-- 2. Recombinar
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_ok($$select public.os_recombinar_prazo(pg_temp.v('os'), '2030-12-18T17:00:00-03:00', 'cliente pediu')$$, '42501', null,
  'quem não opera as OS não recombina o prazo');
reset role;
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_like($$select public.os_recombinar_prazo(pg_temp.v('os'), '2030-12-18T17:00:00-03:00', ' ')$$, '%motivo%', 'sem motivo não recombina');
select throws_like($$select public.os_recombinar_prazo(pg_temp.v('os'), '2030-12-14T17:00:00-03:00', 'igual')$$, '%igual ao prazo atual%', 'o novo prazo precisa ser outro');
select public.os_recombinar_prazo(pg_temp.v('os'), '2030-12-18T17:00:00-03:00', 'Prazo lançado errado na abertura');
select is((select (to_char(prazo_original at time zone 'America/Araguaina', 'DD/MM HH24:MI'), to_char(prazo at time zone 'America/Araguaina', 'DD/MM HH24:MI'),
                   prazo_recombinado_por = '00000000-0000-0000-0000-0000000000b1', prazo_recombinado_por_nome is not null, prazo_recombinado_motivo, prazo_recombinacoes)::text
             from public.os_ordens where id = pg_temp.v('os')),
  '("14/12 17:00","18/12 17:00",t,t,"Prazo lançado errado na abertura",1)', 'guarda o prazo original, o novo, quem, o motivo e a contagem');
select is((select detalhe from public.os_eventos where ordem_id = pg_temp.v('os') and tipo = 'prazo'),
  'Novo prazo combinado: 18/12/2030 17:00 (era 14/12/2030 17:00) · Prazo lançado errado na abertura', 'a recombinação entra no histórico');
select public.os_recombinar_prazo(pg_temp.v('os'), '2030-12-19T10:00:00-03:00', 'Cliente viaja');
select is((select to_char(prazo_original at time zone 'America/Araguaina', 'DD/MM HH24:MI') || ' → ' || to_char(prazo at time zone 'America/Araguaina', 'DD/MM HH24:MI') || ' (' || prazo_recombinacoes || ')'
             from public.os_ordens where id = pg_temp.v('os')),
  '14/12 17:00 → 19/12 10:00 (2)', 'a segunda recombinação mantém o prazo original da abertura');
select lives_ok($$select public.os_salvar(pg_temp.a(), pg_temp.v('os'), current_setting('t.dados')::jsonb || '{"prazo": "2030-12-19T10:00:00-03:00"}')$$,
  'depois de recombinar, a edição segue com o novo prazo');

-- 3. Entrega com entregador (forma de entrega que leva ao endereço)
reset role;
select jsonb_array_length(public.os_entrega_formas_lista(pg_temp.a()));
update public.os_ordens set entrega_forma_id = (select id from public.os_entrega_formas where empresa_id = pg_temp.a() and nome = 'Moto'), entrega_forma = 'Moto'
 where id = pg_temp.v('os');
update public.os_config set exigir_assinatura = false, exigir_pagamento_entrega = false where empresa_id = pg_temp.a();
set local role authenticated;
select public.os_mover(pg_temp.v('os'), 'execucao');
select public.os_mover(pg_temp.v('os'), 'pronta');
select throws_like($$select public.os_entregar(pg_temp.v('os'), '{"retirado_por": "Ana"}')$$, '%quem fez a entrega (Moto)%',
  'entrega de moto pede o entregador');
select throws_like($$select public.os_entregar(pg_temp.v('os'), '{"entregador_id": "00000000-0000-4000-8000-0000000000e2"}')$$, '%não encontrado%',
  'entregador de outra empresa é recusado');
select public.os_entregar(pg_temp.v('os'), '{"retirado_por": "Ana", "entregador_id": "00000000-0000-4000-8000-0000000000e1", "entregador_telefone": "(63) 99999-0000", "entregador_veiculo": "moto abc1d23"}');
select is((select (etapa, entregador_nome, entregador_telefone, entregador_veiculo)::text from public.os_ordens where id = pg_temp.v('os')),
  '(entregue,"Zé Motoboy",63999990000,"MOTO ABC1D23")', 'a OS entregue guarda o entregador da equipe, o telefone e o veículo');
select is((select detalhe from public.os_eventos where ordem_id = pg_temp.v('os') and tipo = 'entrega'), 'Entregue por Zé Motoboy · MOTO ABC1D23',
  'a entrega entra no histórico com o entregador');
select public.os_mover(pg_temp.v('os'), 'pronta');
select is((select (etapa, entregador_nome)::text from public.os_ordens where id = pg_temp.v('os')), '(pronta,)', 'OS reaberta perde o entregador');

-- 4. Foto do momento "Entrega"
select set_config('t.foto', public.os_foto_iniciar(pg_temp.v('os'), '{"mime": "image/jpeg", "tamanho": 5000, "momento": "entrega"}') ->> 'foto_id', true);
select is((select momento from public.os_fotos where id = pg_temp.v('foto')), 'entrega', 'a foto pode ser do momento "Entrega"');

select * from finish();
rollback;
