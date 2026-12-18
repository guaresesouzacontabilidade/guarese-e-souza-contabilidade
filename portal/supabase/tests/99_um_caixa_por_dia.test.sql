-- "Só um caixa por dia": só o gerente liga; depois do primeiro caixa do dia,
-- a equipe não abre outro (nem depois de fechar); o gerente ainda abre;
-- desligada, volta ao normal.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(6);

\ir 00_setup.sql.inc

create function pg_temp.a() returns uuid language sql as $$ select current_setting('testes.empresa_a')::uuid $$;

select pg_temp.como('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select public.gestao_configurar(pg_temp.a(), '{"ativa": true, "perfil_fiscal": "comercio"}');
reset role;
-- Colaborador b2: só vende
update public.empresa_membros set permissoes = array['empresa.ver', 'gestao.vender']
 where empresa_id = pg_temp.a() and user_id = '00000000-0000-0000-0000-0000000000b2';

select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_ok(format($$select public.loja_um_caixa_por_dia_definir(%L, true)$$, pg_temp.a()), '42501', null, 'quem só vende não muda a opção');
reset role;

select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select public.loja_um_caixa_por_dia_definir(pg_temp.a(), true);
reset role;
select ok((select um_caixa_por_dia from public.gestao_config where empresa_id = pg_temp.a()), 'o gerente liga a opção');

-- O primeiro caixa do dia abre normalmente
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select lives_ok($$select public.gestao_caixa_abrir(pg_temp.a(), 'Caixa 1', 100)$$, 'o primeiro caixa do dia abre');
reset role;

-- Fechado o caixa, a equipe não abre outro no mesmo dia
update public.caixa_sessoes set status = 'fechado', fechado_em = now() where empresa_id = pg_temp.a();
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_like($$select public.gestao_caixa_abrir(pg_temp.a(), 'Caixa 2', 50)$$, '%só um caixa pode ser aberto por dia, e hoje já foi aberto o Caixa 1%',
  'a equipe não abre um segundo caixa no mesmo dia');
reset role;

-- O gerente ainda abre, para corrigir um engano
select pg_temp.como('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select lives_ok($$select public.gestao_caixa_abrir(pg_temp.a(), 'Caixa do gerente', 50)$$, 'o gerente abre um segundo caixa no dia');
select public.loja_um_caixa_por_dia_definir(pg_temp.a(), false);
reset role;

-- Desligada a opção, a equipe abre de novo
select pg_temp.como('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select lives_ok($$select public.gestao_caixa_abrir(pg_temp.a(), 'Caixa 3', 50)$$, 'desligada a opção, a equipe abre outro caixa');
reset role;

select * from finish();
rollback;
