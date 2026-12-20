-- Guia vencida: pedido de guia atualizada e troca da guia antiga pela nova.
--
-- 1) Serviço "Atualizar guia vencida" no catálogo (com etapas) e etapas para os
--    serviços que ainda não tinham.
-- 2) A solicitação guarda qual guia deve ser atualizada (solicitacoes.guia_id).
--    solicitar_atualizacao_guia: o cliente pede pela própria guia (não duplica
--    pedido aberto para a mesma guia).
-- 3) guia_substituicoes: o escritório indica a guia nova que substitui a
--    vencida (guia_substituir). A antiga sai das vencidas, a solicitação é
--    concluída e o cliente é avisado. Só a equipe do escritório troca.

insert into public.servicos_catalogo (codigo, nome, descricao, area, prazo_dias, documentos_necessarios, ordem, etapas)
values ('atualizacao_guia', 'Atualizar guia vencida',
        'Guia de imposto que passou do vencimento: o escritório recalcula a multa e os juros no sistema oficial e publica a guia nova.',
        'fiscal', 1, null, 125,
        array['Pedido recebido', 'Guia recalculada no sistema oficial', 'Guia nova publicada'])
on conflict (codigo) do update set nome = excluded.nome, descricao = excluded.descricao, etapas = excluded.etapas, ativo = true;

update public.servicos_catalogo set etapas = array['Pedido recebido', 'Faturamento conferido', 'Declaração assinada', 'Declaração entregue']
 where codigo = 'declaracao_faturamento' and etapas is null;
update public.servicos_catalogo set etapas = array['Pedido recebido', 'Comprovantes de renda conferidos', 'DECORE emitida e assinada', 'DECORE entregue']
 where codigo = 'decore' and etapas is null;
update public.servicos_catalogo set etapas = array['Pedido recebido', 'Levantamento dos pagamentos', 'Cálculo dos créditos', 'Pedido enviado à Receita', 'Acompanhamento', 'Concluído']
 where codigo = 'recuperacao_tributos' and etapas is null;
update public.servicos_catalogo set etapas = array['Pedido recebido', 'Em análise', 'Orientação ou nota emitida']
 where codigo = 'nota_fiscal' and etapas is null;
update public.servicos_catalogo set etapas = array['Pedido recebido', 'Em andamento', 'Concluído']
 where codigo = 'outro' and etapas is null;

alter table public.solicitacoes add column if not exists guia_id uuid references public.documentos(id) on delete set null;
create index if not exists solicitacoes_guia_idx on public.solicitacoes (guia_id) where guia_id is not null;

create table public.guia_substituicoes (
  guia_antiga_id uuid primary key references public.documentos(id) on delete cascade,
  guia_nova_id uuid not null references public.documentos(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  solicitacao_id uuid references public.solicitacoes(id) on delete set null,
  criado_por uuid references public.perfis(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint guia_substituicoes_diferentes check (guia_antiga_id <> guia_nova_id)
);
create index guia_substituicoes_empresa_idx on public.guia_substituicoes (empresa_id);
alter table public.guia_substituicoes enable row level security;
create policy guia_substituicoes_leitura on public.guia_substituicoes for select to authenticated
  using (
    empresa_id = any ((select app.empresas_com('documentos.ver'))::uuid[])
    or empresa_id = any ((select app.empresas_equipe())::uuid[])
  );
grant select on public.guia_substituicoes to authenticated;
revoke insert, update, delete on public.guia_substituicoes from authenticated, anon;

-- O cliente pede a guia atualizada pela própria guia vencida
create or replace function public.solicitar_atualizacao_guia(p_guia_id uuid, p_detalhe text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.documentos;
  v_id uuid;
begin
  select * into g from public.documentos
   where id = p_guia_id and direcao = 'escritorio' and categoria_codigo = 'esc_guia' and publicado_em is not null and excluido_em is null;
  if not found then
    raise exception 'Guia não encontrada.';
  end if;
  perform app.exigir(g.empresa_id, 'mensagens.usar');
  perform app.exigir(g.empresa_id, 'documentos.ver');
  if g.vencimento is null or g.vencimento >= app.hoje() then
    raise exception 'Esta guia ainda não venceu.';
  end if;
  if exists (select 1 from public.guia_pagamentos p where p.guia_documento_id = g.id) then
    raise exception 'Esta guia já está com o pagamento informado.';
  end if;
  if exists (select 1 from public.guia_substituicoes s where s.guia_antiga_id = g.id) then
    raise exception 'Esta guia já foi substituída pela guia atualizada.';
  end if;
  -- Já existe pedido em aberto para esta guia: devolve o mesmo
  select id into v_id from public.solicitacoes
   where guia_id = g.id and status not in ('concluida', 'cancelada')
   order by created_at desc limit 1;
  if v_id is not null then
    return v_id;
  end if;
  v_id := public.abrir_solicitacao(
    g.empresa_id, 'atualizacao_guia',
    left('Atualizar guia vencida: ' || coalesce(g.titulo, g.nome_original), 200),
    'Guia ' || coalesce(g.titulo, g.nome_original)
      || coalesce(', competência ' || to_char(g.competencia, 'MM/YYYY'), '')
      || ', vencida em ' || to_char(g.vencimento, 'DD/MM/YYYY')
      || coalesce(', ' || app.moeda_br(g.valor), '') || '.'
      || coalesce(E'\n\n' || nullif(left(trim(coalesce(p_detalhe, '')), 1000), ''), ''),
    'normal', array[]::uuid[]);
  update public.solicitacoes set guia_id = g.id where id = v_id;
  return v_id;
end;
$$;

-- O escritório indica a guia nova que substitui a vencida
create or replace function public.guia_substituir(p_guia_antiga uuid, p_guia_nova uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.documentos;
  n public.documentos;
  s record;
begin
  select * into a from public.documentos where id = p_guia_antiga and categoria_codigo = 'esc_guia' and excluido_em is null;
  select * into n from public.documentos where id = p_guia_nova and categoria_codigo = 'esc_guia' and excluido_em is null;
  if a.id is null or n.id is null then
    raise exception 'Guia não encontrada.';
  end if;
  if not (a.empresa_id = any (app.empresas_equipe())) then
    raise exception 'Só a equipe do escritório troca a guia.' using errcode = '42501';
  end if;
  if a.empresa_id <> n.empresa_id then
    raise exception 'As duas guias precisam ser da mesma empresa.';
  end if;
  if a.id = n.id then
    raise exception 'Escolha a guia nova, diferente da vencida.';
  end if;
  if n.publicado_em is null then
    raise exception 'Publique a guia nova para o cliente antes de trocar.';
  end if;
  if exists (select 1 from public.guia_substituicoes x where x.guia_antiga_id = n.id) then
    raise exception 'A guia escolhida também já foi substituída.';
  end if;

  insert into public.guia_substituicoes (guia_antiga_id, guia_nova_id, empresa_id, solicitacao_id)
  values (a.id, n.id, a.empresa_id,
          (select id from public.solicitacoes where guia_id = a.id and status not in ('concluida', 'cancelada') order by created_at desc limit 1))
  on conflict (guia_antiga_id) do update set guia_nova_id = excluded.guia_nova_id, criado_por = auth.uid(), created_at = now();

  -- Conclui os pedidos abertos desta guia (com a última etapa marcada)
  for s in select id, servico_codigo from public.solicitacoes where guia_id = a.id and status not in ('concluida', 'cancelada') loop
    update public.solicitacoes
       set etapa_atual = greatest(0, coalesce((select cardinality(c.etapas) from public.servicos_catalogo c where c.codigo = s.servico_codigo), 1) - 1)
     where id = s.id;
    perform public.atualizar_solicitacao(s.id, 'concluida', 'Guia atualizada publicada: ' || coalesce(n.titulo, n.nome_original) || '.', null, null);
  end loop;

  perform app.notificar_clientes(a.empresa_id, 'documentos.ver', 'guia_atualizada',
    'Guia atualizada: ' || coalesce(n.titulo, n.nome_original),
    'A guia vencida ' || coalesce(a.titulo, a.nome_original) || ' foi substituída pela guia atualizada'
      || coalesce(' (vence em ' || to_char(n.vencimento, 'DD/MM/YYYY') || ')', '') || '. Pague pela guia nova.',
    '/e/' || a.empresa_id::text || '/documentos/' || n.id::text, true);
  perform app.registrar_auditoria('guia_substituida', 'documentos', a.id::text, a.empresa_id,
    jsonb_build_object('guia_nova', n.id));
end;
$$;

revoke all on function public.solicitar_atualizacao_guia(uuid, text), public.guia_substituir(uuid, uuid) from public, anon;
grant execute on function public.solicitar_atualizacao_guia(uuid, text), public.guia_substituir(uuid, uuid) to authenticated;
