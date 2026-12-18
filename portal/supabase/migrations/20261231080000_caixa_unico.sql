-- =============================================================================
-- Caixa único da loja: com a opção ligada (Loja › Caixa, quem gerencia), quem
-- vende (ex.: o usuário do balcão) vende e recebe no caixa que já está aberto,
-- sem abrir o próprio. No fechamento sai tudo junto (com quem vendeu cada
-- venda). Sangria, suprimento e fechamento continuam só com quem abriu o caixa
-- ou com quem gerencia a loja. Com um caixa aberto, não se abre outro.
-- =============================================================================

alter table public.gestao_config add column caixa_unico boolean not null default false;

-- A empresa usa o caixa único?
create function app.caixa_unico(p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select caixa_unico from public.gestao_config where empresa_id = p_empresa_id), false);
$$;
revoke execute on function app.caixa_unico(uuid) from public, anon;
grant execute on function app.caixa_unico(uuid) to authenticated;

-- Liga ou desliga (quem gerencia a loja)
create function public.loja_caixa_unico_definir(p_empresa_id uuid, p_ativo boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.exigir_gestao(p_empresa_id, 'gestao.gerenciar');
  update public.gestao_config set caixa_unico = coalesce(p_ativo, false), atualizado_por = auth.uid()
   where empresa_id = p_empresa_id;
end;
$$;
revoke execute on function public.loja_caixa_unico_definir(uuid, boolean) from public, anon;
grant execute on function public.loja_caixa_unico_definir(uuid, boolean) to authenticated;

-- Troca um trecho no corpo de uma função já existente; falha se o trecho não
-- estiver lá. (Ancorado no código: em produção as funções foram gravadas sem comentários.)
create or replace function pg_temp.trocar_no_corpo(p_funcao regprocedure, p_de text, p_para text)
returns void
language plpgsql
as $$
declare
  v_def text := pg_get_functiondef(p_funcao);
begin
  if position(p_de in v_def) = 0 then
    raise exception 'Trecho não encontrado em %: %', p_funcao, p_de;
  end if;
  execute replace(v_def, p_de, p_para);
end;
$$;

-- Abrir: com o caixa único, um caixa aberto basta para todos
select pg_temp.trocar_no_corpo('public.gestao_caixa_abrir(uuid,text,numeric)',
  $de$  select p.nome into v_quem from public.caixa_sessoes s join public.perfis p on p.id = s.operador_id
   where s.empresa_id = p_empresa_id and s.status = 'aberto' and lower(s.caixa_nome) = lower(v_nome);$de$,
  $para$  if app.caixa_unico(p_empresa_id) then
    select s.caixa_nome || ', aberto por ' || coalesce(p.nome, 'outra pessoa') into v_quem
      from public.caixa_sessoes s left join public.perfis p on p.id = s.operador_id
     where s.empresa_id = p_empresa_id and s.status = 'aberto' order by s.aberto_em limit 1;
    if v_quem is not null then
      raise exception 'Já tem um caixa aberto (%). Com o caixa único, todos vendem nele.', v_quem;
    end if;
  end if;
  select p.nome into v_quem from public.caixa_sessoes s join public.perfis p on p.id = s.operador_id
   where s.empresa_id = p_empresa_id and s.status = 'aberto' and lower(s.caixa_nome) = lower(v_nome);$para$);

-- Vender no caixa aberto por outra pessoa
select pg_temp.trocar_no_corpo('public.gestao_venda_finalizar(uuid,jsonb)',
  $de$if v_sessao.operador_id <> auth.uid() and not v_gerente then$de$,
  $para$if v_sessao.operador_id <> auth.uid() and not v_gerente and not app.caixa_unico(p_empresa_id) then$para$);

-- Recebimentos (ordem de serviço, clínica veterinária, hotel): o próprio caixa
-- aberto ou, com o caixa único, o caixa aberto da loja
select pg_temp.trocar_no_corpo('public.os_pagamento_registrar(uuid,jsonb)',
  $de$operador_id = auth.uid() and status = 'aberto'
     order by aberto_em desc limit 1;$de$,
  $para$(operador_id = auth.uid() or app.caixa_unico(empresa_id)) and status = 'aberto'
     order by (operador_id = auth.uid()) desc, aberto_em desc limit 1;$para$);
select pg_temp.trocar_no_corpo('public.vet_pagamento_registrar(uuid,jsonb)',
  $de$operador_id = auth.uid() and status = 'aberto' limit 1;$de$,
  $para$(operador_id = auth.uid() or app.caixa_unico(empresa_id)) and status = 'aberto'
   order by (operador_id = auth.uid()) desc, aberto_em limit 1;$para$);
select pg_temp.trocar_no_corpo('public.hotel_pagamento_registrar(uuid,jsonb)',
  $de$operador_id = auth.uid() and status = 'aberto' limit 1;$de$,
  $para$(operador_id = auth.uid() or app.caixa_unico(empresa_id)) and status = 'aberto'
   order by (operador_id = auth.uid()) desc, aberto_em limit 1;$para$);
select pg_temp.trocar_no_corpo('public.hotel_extras_recibo_lancar(uuid,jsonb)',
  $de$operador_id = auth.uid() and status = 'aberto' limit 1;$de$,
  $para$(operador_id = auth.uid() or app.caixa_unico(empresa_id)) and status = 'aberto'
     order by (operador_id = auth.uid()) desc, aberto_em limit 1;$para$);
