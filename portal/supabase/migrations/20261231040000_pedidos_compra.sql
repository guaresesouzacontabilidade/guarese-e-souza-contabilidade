-- Pedidos de compra da loja.
--
-- 1. Todo pedido de compra (orçamento do fornecedor) é lançado no portal:
--    fornecedor, produtos, quantidades, preços combinados, frete, desconto,
--    condição de pagamento e previsão de entrega.
-- 2. Quem tem "Aprovar pedidos de compra" (no começo, só o dono) aprova ou
--    reprova. Aprovado, o pedido vira contas a pagar (as parcelas combinadas),
--    ligadas ao pedido.
-- 3. Quando a mercadoria chega, a nota de compra dá entrada no estoque (como
--    sempre, em Entrada de mercadorias) e é ligada ao pedido: as quantidades
--    recebidas são marcadas, as contas planejadas do pedido dão lugar às da nota
--    (as duplicatas dela) sem lançar duas vezes, e a sugestão de conta que a
--    nota criou é descartada. Entrega pela metade: o pedido fica "recebido em
--    parte" até chegar o resto.
-- Permissões novas: "compras.gerenciar" (lançar pedidos) e "compras.aprovar".
-- Pedidos mostram preço de compra: quem lança precisa ver custos (gestao.custos).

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

-- ------------------------------------------------------------------ permissões
select pg_temp.trocar_no_corpo('app.permissoes_validas()',
$a$    'os.operar',
    'os.gerenciar'$a$,
$a$    'os.operar',
    'os.gerenciar',
    'compras.gerenciar',
    'compras.aprovar'$a$);
-- O escritório ajuda a lançar; aprovar é decisão do dono
select pg_temp.trocar_no_corpo('app.permissoes_padrao(text)',
$a$      'gestao.vender', 'gestao.gerenciar', 'gestao.custos',
      'cte.emitir', 'cte.configurar',$a$,
$a$      'gestao.vender', 'gestao.gerenciar', 'gestao.custos', 'compras.gerenciar',
      'cte.emitir', 'cte.configurar',$a$);
select pg_temp.trocar_no_corpo('app.permissoes_padrao(text)',
$a$      'gestao.vender', 'gestao.gerenciar', 'gestao.custos', 'gestao.cancelar',$a$,
$a$      'gestao.vender', 'gestao.gerenciar', 'gestao.custos', 'gestao.cancelar', 'compras.gerenciar', 'compras.aprovar',$a$);
-- Aprovar implica lançar; lançar implica ver custos (que implica gerenciar a loja)
select pg_temp.trocar_no_corpo('app.tg_validar_membro()',
$a$  if 'gestao.custos' = any(new.permissoes) and not ('gestao.gerenciar' = any(new.permissoes)) then$a$,
$a$  if 'compras.aprovar' = any(new.permissoes) and not ('compras.gerenciar' = any(new.permissoes)) then
    new.permissoes := array_append(new.permissoes, 'compras.gerenciar');
  end if;
  if 'compras.gerenciar' = any(new.permissoes) and not ('gestao.custos' = any(new.permissoes)) then
    new.permissoes := array_append(new.permissoes, 'gestao.custos');
  end if;
  if 'gestao.custos' = any(new.permissoes) and not ('gestao.gerenciar' = any(new.permissoes)) then$a$);

update public.empresa_membros
   set permissoes = array(select distinct unnest(permissoes || array['compras.gerenciar', 'compras.aprovar']))
 where papel = 'cliente_titular' and 'gestao.custos' = any(permissoes)
   and not (permissoes @> array['compras.gerenciar', 'compras.aprovar']);
update public.empresa_membros
   set permissoes = array(select distinct unnest(permissoes || array['compras.gerenciar']))
 where papel = 'equipe' and 'gestao.custos' = any(permissoes) and not ('compras.gerenciar' = any(permissoes));
update public.convites
   set permissoes = array(select distinct unnest(permissoes || array['compras.gerenciar', 'compras.aprovar']))
 where status = 'pendente' and papel = 'cliente_titular' and 'gestao.custos' = any(permissoes)
   and not (permissoes @> array['compras.gerenciar', 'compras.aprovar']);

-- Contas a pagar nascidas do pedido de compra
alter table public.lancamentos drop constraint lancamentos_origem_check;
alter table public.lancamentos add constraint lancamentos_origem_check check (origem = any (array[
  'manual', 'importacao', 'nfe', 'nfse', 'cte', 'recorrencia', 'parcelamento', 'conciliacao', 'ocr', 'maquininha', 'cartao', 'venda',
  'hotel', 'veterinaria', 'fisioterapia', 'os', 'renegociacao', 'comissao', 'compra']::text[]));

alter table public.gestao_config add column proximo_numero_compra int not null default 1 check (proximo_numero_compra >= 1);

-- ------------------------------------------------------------------ tabelas
create table public.compras_pedidos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  numero int not null,
  fornecedor_id uuid not null,
  situacao text not null default 'aguardando'
    check (situacao in ('aguardando', 'aprovado', 'recebido_parcial', 'recebido', 'reprovado', 'cancelado')),
  data_pedido date not null default current_date,
  previsao_entrega date,
  parcelas int not null default 1 check (parcelas between 1 and 24),
  primeiro_vencimento date not null,
  intervalo_dias int not null default 30 check (intervalo_dias between 1 and 90),
  frete numeric(15,2) not null default 0 check (frete >= 0),
  desconto numeric(15,2) not null default 0 check (desconto >= 0),
  total_itens numeric(15,2) not null default 0,
  total numeric(15,2) not null default 0 check (total >= 0),
  observacao text check (observacao is null or length(observacao) <= 1000),
  criado_por uuid references public.perfis(id) on delete set null default auth.uid(),
  aprovado_por uuid references public.perfis(id) on delete set null,
  aprovado_em timestamptz,
  decisao_motivo text check (decisao_motivo is null or length(decisao_motivo) <= 500),
  cancelado_por uuid references public.perfis(id) on delete set null,
  cancelado_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint compras_pedidos_numero_unico unique (empresa_id, numero),
  constraint compras_pedidos_empresa_id_unico unique (empresa_id, id),
  constraint compras_pedidos_fornecedor_fk foreign key (empresa_id, fornecedor_id) references public.contrapartes (empresa_id, id)
);
create index compras_pedidos_empresa_idx on public.compras_pedidos (empresa_id, situacao, data_pedido desc);
create index compras_pedidos_fornecedor_idx on public.compras_pedidos (empresa_id, fornecedor_id);
create trigger compras_pedidos_updated_at before update on public.compras_pedidos for each row execute function app.tg_updated_at();

create table public.compras_pedido_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  pedido_id uuid not null,
  ordem int not null,
  produto_id uuid not null,
  descricao text not null,
  unidade text not null,
  quantidade numeric(15,4) not null check (quantidade > 0),
  preco_unitario numeric(15,4) not null check (preco_unitario >= 0),
  total numeric(15,2) not null check (total >= 0),
  quantidade_recebida numeric(15,4) not null default 0 check (quantidade_recebida >= 0),
  constraint compras_pedido_itens_pedido_fk foreign key (empresa_id, pedido_id) references public.compras_pedidos (empresa_id, id) on delete cascade,
  constraint compras_pedido_itens_produto_fk foreign key (empresa_id, produto_id) references public.nfe_produtos (empresa_id, id)
);
create index compras_pedido_itens_pedido_idx on public.compras_pedido_itens (pedido_id, ordem);

-- Cada nota recebida (XML ou PDF) ligada ao pedido, com o que veio
create table public.compras_recebimentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  pedido_id uuid not null,
  documento_fiscal_id uuid references public.documentos_fiscais(id) on delete restrict,
  nota_pdf_id uuid references public.estoque_notas_pdf(id) on delete restrict,
  nota_numero text,
  nota_valor numeric(15,2) not null default 0,
  itens jsonb not null default '[]'::jsonb,
  criado_por uuid references public.perfis(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint compras_recebimentos_pedido_fk foreign key (empresa_id, pedido_id) references public.compras_pedidos (empresa_id, id) on delete cascade,
  constraint compras_recebimentos_uma_nota check (num_nonnulls(documento_fiscal_id, nota_pdf_id) = 1)
);
create unique index compras_recebimentos_doc_unico on public.compras_recebimentos (documento_fiscal_id) where documento_fiscal_id is not null;
create unique index compras_recebimentos_pdf_unico on public.compras_recebimentos (nota_pdf_id) where nota_pdf_id is not null;
create index compras_recebimentos_pedido_idx on public.compras_recebimentos (pedido_id);

alter table public.compras_pedidos enable row level security;
alter table public.compras_pedido_itens enable row level security;
alter table public.compras_recebimentos enable row level security;
create policy compras_pedidos_leitura on public.compras_pedidos for select to authenticated
  using (empresa_id = any ((select app.empresas_com('compras.gerenciar'))::uuid[]));
create policy compras_pedido_itens_leitura on public.compras_pedido_itens for select to authenticated
  using (empresa_id = any ((select app.empresas_com('compras.gerenciar'))::uuid[]));
create policy compras_recebimentos_leitura on public.compras_recebimentos for select to authenticated
  using (empresa_id = any ((select app.empresas_com('compras.gerenciar'))::uuid[]));
revoke all on public.compras_pedidos, public.compras_pedido_itens, public.compras_recebimentos from anon, authenticated;
grant select on public.compras_pedidos, public.compras_pedido_itens, public.compras_recebimentos to authenticated;

-- ------------------------------------------------------------------ funções
-- Contas a pagar de um pedido: as planejadas (origem_referencia = pedido) e as
-- das notas recebidas (origem_referencia = recebimento)
create or replace function app.compras_contas_do_pedido(p_pedido_id uuid)
returns setof public.lancamentos
language sql
stable
security definer
set search_path = ''
as $$
  select l.* from public.lancamentos l
   where l.origem = 'compra'
     and (l.origem_referencia = p_pedido_id::text
          or l.origem_referencia in (select r.id::text from public.compras_recebimentos r where r.pedido_id = p_pedido_id));
$$;

-- Avisa no sino quem aprova (menos quem pediu)
create or replace function app.compras_avisar_aprovadores(p_pedido public.compras_pedidos, p_fornecedor text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select m.user_id from public.empresa_membros m
     where m.empresa_id = p_pedido.empresa_id and m.ativo and 'compras.aprovar' = any (m.permissoes)
       and m.user_id is distinct from auth.uid()
  loop
    perform app.notificar(r.user_id, p_pedido.empresa_id, 'compra_aprovacao',
      'Pedido de compra nº ' || p_pedido.numero || ' para aprovar',
      p_fornecedor || ' — R$ ' || to_char(p_pedido.total, 'FM999G999G990D00'),
      '/e/' || p_pedido.empresa_id || '/loja/compras/' || p_pedido.id, false);
  end loop;
end;
$$;

-- Criar ou alterar o pedido (enquanto aguarda aprovação ou foi reprovado)
create or replace function public.compras_pedido_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ped public.compras_pedidos;
  v_cfg public.gestao_config;
  v_forn public.contrapartes;
  v_prod public.nfe_produtos;
  it jsonb;
  v_q numeric;
  v_preco numeric;
  v_soma numeric := 0;
  v_ordem int := 0;
  v_frete numeric := coalesce(nullif(p_dados ->> 'frete', '')::numeric, 0);
  v_desc numeric := coalesce(nullif(p_dados ->> 'desconto', '')::numeric, 0);
  v_parc int := coalesce(nullif(p_dados ->> 'parcelas', '')::int, 1);
  v_interv int := coalesce(nullif(p_dados ->> 'intervalo_dias', '')::int, 30);
  v_venc date := nullif(p_dados ->> 'primeiro_vencimento', '')::date;
  v_prev date := nullif(p_dados ->> 'previsao_entrega', '')::date;
  v_id uuid;
  v_novo boolean := p_id is null;
begin
  perform app.exigir_gestao(p_empresa_id, 'compras.gerenciar');
  if not v_novo then
    select * into v_ped from public.compras_pedidos where id = p_id and empresa_id = p_empresa_id for update;
    if v_ped.id is null then
      raise exception 'Pedido de compra não encontrado.';
    end if;
    if v_ped.situacao not in ('aguardando', 'reprovado') then
      raise exception 'Pedido já aprovado não muda. Cancele e faça outro, se precisar.';
    end if;
  end if;
  select * into v_forn from public.contrapartes
   where id = nullif(p_dados ->> 'fornecedor_id', '')::uuid and empresa_id = p_empresa_id;
  if v_forn.id is null then
    raise exception 'Escolha o fornecedor.';
  end if;
  if jsonb_typeof(p_dados -> 'itens') <> 'array' or jsonb_array_length(p_dados -> 'itens') = 0 then
    raise exception 'Inclua ao menos um produto no pedido.';
  end if;
  if jsonb_array_length(p_dados -> 'itens') > 300 then
    raise exception 'No máximo 300 produtos por pedido.';
  end if;
  if v_frete < 0 or v_frete <> round(v_frete, 2) or v_desc < 0 or v_desc <> round(v_desc, 2) then
    raise exception 'Frete ou desconto inválido.';
  end if;
  if v_parc < 1 or v_parc > 24 then
    raise exception 'O pedido pode ter de 1 a 24 parcelas.';
  end if;
  if v_interv < 1 or v_interv > 90 then
    raise exception 'O intervalo entre as parcelas precisa ser de 1 a 90 dias.';
  end if;
  if v_venc is null then
    raise exception 'Informe o vencimento da primeira parcela.';
  end if;

  if v_novo then
    insert into public.gestao_config (empresa_id) values (p_empresa_id) on conflict (empresa_id) do nothing;
    select * into v_cfg from public.gestao_config where empresa_id = p_empresa_id for update;
    insert into public.compras_pedidos (empresa_id, numero, fornecedor_id, primeiro_vencimento)
    values (p_empresa_id, v_cfg.proximo_numero_compra, v_forn.id, v_venc)
    returning * into v_ped;
    update public.gestao_config set proximo_numero_compra = proximo_numero_compra + 1 where empresa_id = p_empresa_id;
  else
    delete from public.compras_pedido_itens where pedido_id = v_ped.id;
  end if;

  for it in select * from jsonb_array_elements(p_dados -> 'itens') loop
    select * into v_prod from public.nfe_produtos where id = nullif(it ->> 'produto_id', '')::uuid and empresa_id = p_empresa_id;
    if v_prod.id is null then
      raise exception 'Produto não encontrado no cadastro da loja.';
    end if;
    v_q := nullif(it ->> 'quantidade', '')::numeric;
    v_preco := nullif(it ->> 'preco_unitario', '')::numeric;
    if v_q is null or v_q <= 0 or v_q <> round(v_q, 4) then
      raise exception 'Quantidade inválida em "%".', v_prod.descricao;
    end if;
    if v_preco is null or v_preco < 0 or v_preco <> round(v_preco, 4) then
      raise exception 'Preço inválido em "%".', v_prod.descricao;
    end if;
    v_ordem := v_ordem + 1;
    insert into public.compras_pedido_itens (empresa_id, pedido_id, ordem, produto_id, descricao, unidade, quantidade, preco_unitario, total)
    values (p_empresa_id, v_ped.id, v_ordem, v_prod.id, v_prod.descricao, v_prod.unidade, v_q, v_preco, round(v_q * v_preco, 2));
    v_soma := v_soma + round(v_q * v_preco, 2);
  end loop;
  if v_desc > v_soma then
    raise exception 'O desconto não pode passar do valor dos produtos.';
  end if;

  update public.compras_pedidos set
    fornecedor_id = v_forn.id,
    situacao = 'aguardando',
    previsao_entrega = v_prev,
    parcelas = v_parc,
    primeiro_vencimento = v_venc,
    intervalo_dias = v_interv,
    frete = v_frete,
    desconto = v_desc,
    total_itens = v_soma,
    total = v_soma - v_desc + v_frete,
    observacao = nullif(left(trim(coalesce(p_dados ->> 'observacao', '')), 1000), ''),
    decisao_motivo = null
  where id = v_ped.id
  returning * into v_ped;
  v_id := v_ped.id;
  perform app.registrar_auditoria(case when v_novo then 'compra_pedido_criar' else 'compra_pedido_alterar' end, 'compras_pedidos', v_id::text, p_empresa_id,
    jsonb_build_object('numero', v_ped.numero, 'total', v_ped.total));
  perform app.compras_avisar_aprovadores(v_ped, v_forn.nome);
  return v_id;
end;
$$;

-- Aprovar (vira contas a pagar) ou reprovar (volta para quem pediu ajustar)
create or replace function public.compras_pedido_decidir(p_id uuid, p_aprovar boolean, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.compras_pedidos;
  v_forn public.contrapartes;
  v_cat uuid;
  v_lanc uuid;
  v_valor numeric;
  i int;
begin
  select * into v from public.compras_pedidos where id = p_id for update;
  if v.id is null then
    raise exception 'Pedido de compra não encontrado.';
  end if;
  perform app.exigir_gestao(v.empresa_id, 'compras.aprovar');
  if v.situacao <> 'aguardando' then
    raise exception 'Este pedido não está aguardando aprovação.';
  end if;
  select * into v_forn from public.contrapartes where id = v.fornecedor_id;
  if not coalesce(p_aprovar, false) then
    if length(trim(coalesce(p_motivo, ''))) < 3 then
      raise exception 'Explique o motivo da reprovação.';
    end if;
    update public.compras_pedidos set situacao = 'reprovado', decisao_motivo = left(trim(p_motivo), 500), aprovado_por = auth.uid(), aprovado_em = now()
     where id = v.id;
    perform app.registrar_auditoria('compra_pedido_reprovar', 'compras_pedidos', v.id::text, v.empresa_id, jsonb_build_object('motivo', trim(p_motivo)));
    if v.criado_por is not null and v.criado_por is distinct from auth.uid() then
      perform app.notificar(v.criado_por, v.empresa_id, 'compra_decisao', 'Pedido de compra nº ' || v.numero || ' reprovado',
        left(trim(p_motivo), 300), '/e/' || v.empresa_id || '/loja/compras/' || v.id, false);
    end if;
    return;
  end if;

  -- Aprovado: as parcelas combinadas viram contas a pagar ao fornecedor
  v_cat := app.categoria_sistema(v.empresa_id, 'COMPRAS_MERCADORIAS');
  if v_cat is null then
    perform app.criar_plano_contas_padrao(v.empresa_id);
    v_cat := app.categoria_sistema(v.empresa_id, 'COMPRAS_MERCADORIAS');
  end if;
  if v.total > 0 then
    for i in 1 .. v.parcelas loop
      v_valor := case when i < v.parcelas then round(v.total / v.parcelas, 2) else v.total - round(v.total / v.parcelas, 2) * (v.parcelas - 1) end;
      insert into public.lancamentos (
        empresa_id, tipo, descricao, categoria_id, contraparte_id, data_competencia, data_vencimento, valor_previsto,
        origem, origem_referencia, parcela_numero, parcela_total, numero_documento, criado_por
      ) values (
        v.empresa_id, 'pagar',
        left('Pedido de compra nº ' || v.numero || ' — ' || v_forn.nome || case when v.parcelas > 1 then ' — parcela ' || i || '/' || v.parcelas else '' end, 300),
        v_cat, v_forn.id, app.hoje(), v.primeiro_vencimento + (i - 1) * v.intervalo_dias, v_valor,
        'compra', v.id::text, case when v.parcelas > 1 then i end, case when v.parcelas > 1 then v.parcelas end, 'PC ' || v.numero,
        coalesce(v.criado_por, auth.uid())
      ) returning id into v_lanc;
      -- A aprovação do pedido conta como a aprovação do pagamento (quando a empresa exige)
      insert into public.lancamento_aprovacoes (empresa_id, lancamento_id, decisao, justificativa, valor, decidido_por)
      values (v.empresa_id, v_lanc, 'aprovado', 'Pedido de compra nº ' || v.numero || ' aprovado', v_valor, auth.uid());
      update public.lancamentos set updated_at = now() where id = v_lanc;
    end loop;
  end if;
  update public.compras_pedidos set situacao = 'aprovado', aprovado_por = auth.uid(), aprovado_em = now(), decisao_motivo = null where id = v.id;
  perform app.registrar_auditoria('compra_pedido_aprovar', 'compras_pedidos', v.id::text, v.empresa_id, jsonb_build_object('total', v.total, 'parcelas', v.parcelas));
  if v.criado_por is not null and v.criado_por is distinct from auth.uid() then
    perform app.notificar(v.criado_por, v.empresa_id, 'compra_decisao', 'Pedido de compra nº ' || v.numero || ' aprovado',
      v_forn.nome || ' — R$ ' || to_char(v.total, 'FM999G999G990D00'), '/e/' || v.empresa_id || '/loja/compras/' || v.id, false);
  end if;
end;
$$;

-- Cancelar o pedido (antes de receber): as contas a pagar dele são canceladas
create or replace function public.compras_pedido_cancelar(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.compras_pedidos;
begin
  select * into v from public.compras_pedidos where id = p_id for update;
  if v.id is null then
    raise exception 'Pedido de compra não encontrado.';
  end if;
  perform app.exigir_gestao(v.empresa_id, 'compras.gerenciar');
  if v.situacao = 'aprovado' and not app.pode(v.empresa_id, 'compras.aprovar') then
    raise exception 'Pedido aprovado só é cancelado por quem aprova.' using errcode = '42501';
  end if;
  if v.situacao not in ('aguardando', 'aprovado', 'reprovado') then
    raise exception 'Pedido já recebido (ou cancelado) não pode ser cancelado.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Explique o motivo do cancelamento.';
  end if;
  if exists (select 1 from public.lancamentos l where l.origem = 'compra' and l.origem_referencia = v.id::text
              and l.situacao <> 'cancelado' and l.valor_baixado > 0) then
    raise exception 'Uma parcela deste pedido já foi paga. Estorne o pagamento no Financeiro antes de cancelar.';
  end if;
  update public.lancamentos
     set situacao = 'cancelado', motivo_cancelamento = left('Pedido de compra nº ' || v.numero || ' cancelado: ' || trim(p_motivo), 500)
   where origem = 'compra' and origem_referencia = v.id::text and situacao <> 'cancelado';
  update public.compras_pedidos set situacao = 'cancelado', decisao_motivo = left(trim(p_motivo), 500), cancelado_por = auth.uid(), cancelado_em = now()
   where id = v.id;
  perform app.registrar_auditoria('compra_pedido_cancelar', 'compras_pedidos', v.id::text, v.empresa_id, jsonb_build_object('motivo', trim(p_motivo)));
end;
$$;

-- Notas de compra do fornecedor que já deram entrada no estoque e ainda não
-- estão ligadas a um pedido (para escolher no recebimento)
create or replace function public.compras_notas_do_fornecedor(p_pedido_id uuid)
returns table (documento_fiscal_id uuid, nota_pdf_id uuid, numero text, data_emissao date, valor_total numeric, no_estoque boolean, produtos jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.compras_pedidos;
  v_doc text;
begin
  select * into v from public.compras_pedidos where id = p_pedido_id;
  if v.id is null then
    raise exception 'Pedido de compra não encontrado.';
  end if;
  perform app.exigir_gestao(v.empresa_id, 'compras.gerenciar');
  select nullif(regexp_replace(coalesce(documento, ''), '\D', '', 'g'), '') into v_doc from public.contrapartes where id = v.fornecedor_id;
  if v_doc is null then
    return;
  end if;
  return query
    select d.id, null::uuid, d.numero::text, d.data_emissao::date, d.valor_total::numeric,
           app.nota_ja_no_estoque(v.empresa_id, d.id, d.chave_acesso),
           coalesce((select jsonb_object_agg(s.produto_id, s.q) from (
              select m.produto_id, sum(m.quantidade) as q from public.estoque_movimentos m
               where m.documento_fiscal_id = d.id and m.tipo = 'entrada_compra' group by m.produto_id) s), '{}'::jsonb)
      from public.documentos_fiscais d
     where d.empresa_id = v.empresa_id and d.operacao = 'entrada' and regexp_replace(coalesce(d.emitente_documento, ''), '\D', '', 'g') = v_doc
       and not exists (select 1 from public.compras_recebimentos r where r.documento_fiscal_id = d.id)
       and d.data_emissao >= v.data_pedido - 60
    union all
    select null::uuid, n.id, n.numero::text, n.data_emissao::date, n.valor_total::numeric, true, '{}'::jsonb
      from public.estoque_notas_pdf n
     where n.empresa_id = v.empresa_id and regexp_replace(coalesce(n.emitente_documento, ''), '\D', '', 'g') = v_doc
       and not exists (select 1 from public.compras_recebimentos r where r.nota_pdf_id = n.id)
       and not exists (select 1 from public.documentos_fiscais d2 where d2.empresa_id = n.empresa_id and d2.chave_acesso = n.chave)
       and n.data_emissao >= v.data_pedido - 60
     order by 4 desc nulls last;
end;
$$;

-- Ligar ao pedido a nota de compra que já deu entrada no estoque.
-- p_itens: [{"item_id": "...", "quantidade": 10}] — o que veio nesta nota.
create or replace function public.compras_receber_nota(p_pedido_id uuid, p_documento_fiscal_id uuid, p_nota_pdf_id uuid, p_itens jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.compras_pedidos;
  v_forn public.contrapartes;
  v_doc public.documentos_fiscais;
  v_pdf public.estoque_notas_pdf;
  v_valor numeric;
  v_numero text;
  v_data date;
  v_dups jsonb := '[]'::jsonb;
  v_emitente text;
  it jsonb;
  v_item public.compras_pedido_itens;
  v_q numeric;
  v_n int := 0;
  v_restante numeric;
  r record;
  v_cat uuid;
  v_lanc uuid;
  v_venc date;
  v_sugestoes int := 0;
  v_confirmadas int := 0;
  v_total_dup numeric;
  v_completo boolean;
  v_rec uuid;
  i int := 0;
begin
  select * into v from public.compras_pedidos where id = p_pedido_id for update;
  if v.id is null then
    raise exception 'Pedido de compra não encontrado.';
  end if;
  perform app.exigir_gestao(v.empresa_id, 'compras.gerenciar');
  if v.situacao not in ('aprovado', 'recebido_parcial') then
    raise exception 'Só pedido aprovado recebe a mercadoria.';
  end if;
  select * into v_forn from public.contrapartes where id = v.fornecedor_id;
  if num_nonnulls(p_documento_fiscal_id, p_nota_pdf_id) <> 1 then
    raise exception 'Escolha a nota de compra.';
  end if;
  if p_documento_fiscal_id is not null then
    select * into v_doc from public.documentos_fiscais where id = p_documento_fiscal_id and empresa_id = v.empresa_id;
    if v_doc.id is null or v_doc.operacao <> 'entrada' then
      raise exception 'Nota de compra não encontrada.';
    end if;
    if not app.nota_ja_no_estoque(v.empresa_id, v_doc.id, v_doc.chave_acesso) then
      raise exception 'Dê entrada desta nota no estoque antes (Produtos e estoque → Entrada de mercadorias).';
    end if;
    v_emitente := v_doc.emitente_documento;
    v_valor := coalesce(v_doc.valor_total, 0);
    v_numero := v_doc.numero::text;
    v_data := v_doc.data_emissao::date;
    v_dups := coalesce(v_doc.duplicatas, '[]'::jsonb);
  else
    select * into v_pdf from public.estoque_notas_pdf where id = p_nota_pdf_id and empresa_id = v.empresa_id;
    if v_pdf.id is null then
      raise exception 'Nota de compra não encontrada.';
    end if;
    v_emitente := v_pdf.emitente_documento;
    v_valor := coalesce(v_pdf.valor_total, 0);
    v_numero := v_pdf.numero::text;
    v_data := v_pdf.data_emissao::date;
  end if;
  if nullif(regexp_replace(coalesce(v_forn.documento, ''), '\D', '', 'g'), '') is null
     or regexp_replace(coalesce(v_emitente, ''), '\D', '', 'g') <> regexp_replace(v_forn.documento, '\D', '', 'g') then
    raise exception 'Esta nota é de outro fornecedor.';
  end if;
  if exists (select 1 from public.compras_recebimentos where documento_fiscal_id = p_documento_fiscal_id or nota_pdf_id = p_nota_pdf_id) then
    raise exception 'Esta nota já está ligada a um pedido.';
  end if;
  if jsonb_typeof(p_itens) <> 'array' then
    raise exception 'Informe o que veio nesta nota.';
  end if;

  -- Quantidades recebidas
  for it in select * from jsonb_array_elements(p_itens) loop
    select * into v_item from public.compras_pedido_itens where id = nullif(it ->> 'item_id', '')::uuid and pedido_id = v.id;
    v_q := coalesce(nullif(it ->> 'quantidade', '')::numeric, 0);
    if v_item.id is null or v_q < 0 or v_q <> round(v_q, 4) then
      raise exception 'Quantidade recebida inválida.';
    end if;
    if v_q > 0 then
      update public.compras_pedido_itens set quantidade_recebida = quantidade_recebida + v_q where id = v_item.id;
      v_n := v_n + 1;
    end if;
  end loop;
  if v_n = 0 then
    raise exception 'Informe a quantidade de ao menos um produto que veio nesta nota.';
  end if;

  insert into public.compras_recebimentos (empresa_id, pedido_id, documento_fiscal_id, nota_pdf_id, nota_numero, nota_valor, itens)
  values (v.empresa_id, v.id, p_documento_fiscal_id, p_nota_pdf_id, v_numero, v_valor, p_itens)
  returning id into v_rec;

  -- Contas: a nota toma o lugar das parcelas planejadas do pedido (sem lançar duas vezes)
  v_cat := app.categoria_sistema(v.empresa_id, 'COMPRAS_MERCADORIAS');
  -- 1. A sugestão de conta que a nota criou some (a conta já existe pelo pedido)
  if p_documento_fiscal_id is not null then
    update public.lancamentos
       set situacao = 'cancelado', motivo_cancelamento = left('Conta já lançada pelo pedido de compra nº ' || v.numero, 500)
     where documento_fiscal_id = p_documento_fiscal_id and tipo = 'pagar' and status_revisao = 'sugerido' and situacao <> 'cancelado';
    get diagnostics v_sugestoes = row_count;
    select count(*) into v_confirmadas from public.lancamentos
     where documento_fiscal_id = p_documento_fiscal_id and tipo = 'pagar' and status_revisao <> 'sugerido' and situacao <> 'cancelado'
       and origem <> 'compra';
  end if;
  -- 2. As contas da nota: as duplicatas dela ou uma só no vencimento planejado
  select min(l.data_vencimento) into v_venc from public.lancamentos l
   where l.origem = 'compra' and l.origem_referencia = v.id::text
     and l.situacao not in ('cancelado', 'quitado') and l.valor_baixado = 0;
  v_total_dup := coalesce((select sum((x ->> 'valor')::numeric) from jsonb_array_elements(v_dups) x), 0);
  if v_valor > 0 then
    if jsonb_array_length(v_dups) > 0 and v_total_dup > 0 then
      for r in select x from jsonb_array_elements(v_dups) x loop
        i := i + 1;
        insert into public.lancamentos (
          empresa_id, tipo, descricao, categoria_id, contraparte_id, data_competencia, data_vencimento, valor_previsto,
          origem, origem_referencia, documento_fiscal_id, parcela_numero, parcela_total, numero_documento, criado_por
        ) values (
          v.empresa_id, 'pagar',
          left('Pedido de compra nº ' || v.numero || ' — nota ' || coalesce(v_numero, '') || ' — ' || v_forn.nome
               || case when jsonb_array_length(v_dups) > 1 then ' — parcela ' || i || '/' || jsonb_array_length(v_dups) else '' end, 300),
          v_cat, v_forn.id, coalesce(v_data, app.hoje()),
          coalesce(nullif(r.x ->> 'vencimento', '')::date, v_venc, app.hoje()), round((r.x ->> 'valor')::numeric, 2),
          'compra', v_rec::text, p_documento_fiscal_id,
          case when jsonb_array_length(v_dups) > 1 then i end, case when jsonb_array_length(v_dups) > 1 then jsonb_array_length(v_dups) end,
          coalesce(v_numero, 'PC ' || v.numero), coalesce(v.criado_por, auth.uid())
        ) returning id into v_lanc;
        insert into public.lancamento_aprovacoes (empresa_id, lancamento_id, decisao, justificativa, valor, decidido_por)
        values (v.empresa_id, v_lanc, 'aprovado', 'Pedido de compra nº ' || v.numero || ' aprovado', round((r.x ->> 'valor')::numeric, 2), v.aprovado_por);
        update public.lancamentos set updated_at = now() where id = v_lanc;
      end loop;
    else
      insert into public.lancamentos (
        empresa_id, tipo, descricao, categoria_id, contraparte_id, data_competencia, data_vencimento, valor_previsto,
        origem, origem_referencia, documento_fiscal_id, numero_documento, criado_por
      ) values (
        v.empresa_id, 'pagar', left('Pedido de compra nº ' || v.numero || ' — nota ' || coalesce(v_numero, '') || ' — ' || v_forn.nome, 300),
        v_cat, v_forn.id, coalesce(v_data, app.hoje()), coalesce(v_venc, v.primeiro_vencimento), v_valor,
        'compra', v_rec::text, p_documento_fiscal_id, coalesce(v_numero, 'PC ' || v.numero), coalesce(v.criado_por, auth.uid())
      ) returning id into v_lanc;
      insert into public.lancamento_aprovacoes (empresa_id, lancamento_id, decisao, justificativa, valor, decidido_por)
      values (v.empresa_id, v_lanc, 'aprovado', 'Pedido de compra nº ' || v.numero || ' aprovado', v_valor, v.aprovado_por);
      update public.lancamentos set updated_at = now() where id = v_lanc;
    end if;
  end if;
  -- 3. As parcelas planejadas (ainda não pagas) diminuem no valor da nota.
  --    (Planejadas: origem_referencia = o pedido. Da nota: = o recebimento.)
  v_restante := v_valor;
  for r in
    select l.id, l.valor_previsto from public.lancamentos l
     where l.origem = 'compra' and l.origem_referencia = v.id::text
       and l.situacao not in ('cancelado', 'quitado') and l.valor_baixado = 0
     order by l.data_vencimento, l.created_at
  loop
    exit when v_restante <= 0;
    if r.valor_previsto <= v_restante then
      update public.lancamentos
         set situacao = 'cancelado', motivo_cancelamento = left('Substituída pela nota ' || coalesce(v_numero, '') || ' do pedido de compra nº ' || v.numero, 500)
       where id = r.id;
      v_restante := v_restante - r.valor_previsto;
    else
      update public.lancamentos set valor_previsto = valor_previsto - v_restante where id = r.id;
      insert into public.lancamento_aprovacoes (empresa_id, lancamento_id, decisao, justificativa, valor, decidido_por)
      values (v.empresa_id, r.id, 'aprovado', 'Pedido de compra nº ' || v.numero || ' aprovado', r.valor_previsto - v_restante, v.aprovado_por);
      update public.lancamentos set updated_at = now() where id = r.id;
      v_restante := 0;
    end if;
  end loop;

  -- Situação: recebido quando todos os produtos chegaram (a diferença planejada que sobrar é cancelada)
  select bool_and(quantidade_recebida >= quantidade) into v_completo from public.compras_pedido_itens where pedido_id = v.id;
  if v_completo then
    update public.lancamentos
       set situacao = 'cancelado', motivo_cancelamento = left('Pedido de compra nº ' || v.numero || ' recebido: diferença entre o pedido e as notas', 500)
     where origem = 'compra' and origem_referencia = v.id::text
       and situacao not in ('cancelado', 'quitado') and valor_baixado = 0;
  end if;
  update public.compras_pedidos set situacao = case when v_completo then 'recebido' else 'recebido_parcial' end where id = v.id;
  perform app.registrar_auditoria('compra_pedido_receber', 'compras_pedidos', v.id::text, v.empresa_id,
    jsonb_build_object('nota', v_numero, 'valor', v_valor, 'completo', v_completo));
  return jsonb_build_object('completo', v_completo, 'sugestoes_descartadas', v_sugestoes, 'contas_da_nota_ja_confirmadas', v_confirmadas);
end;
$$;

-- As contas a pagar do pedido (para quem lança ver, mesmo sem acesso ao Financeiro)
create or replace function public.compras_pedido_contas(p_pedido_id uuid)
returns table (id uuid, descricao text, data_vencimento date, valor_previsto numeric, valor_baixado numeric, situacao text,
               aprovacao_status text, nota_numero text, motivo_cancelamento text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_empresa uuid;
begin
  select p.empresa_id into v_empresa from public.compras_pedidos p where p.id = p_pedido_id;
  if v_empresa is null then
    raise exception 'Pedido de compra não encontrado.';
  end if;
  perform app.exigir_gestao(v_empresa, 'compras.gerenciar');
  return query
    select l.id, l.descricao, l.data_vencimento, l.valor_previsto, l.valor_baixado, l.situacao, l.aprovacao_status,
           r.nota_numero, l.motivo_cancelamento
      from app.compras_contas_do_pedido(p_pedido_id) l
      left join public.compras_recebimentos r on r.id::text = l.origem_referencia
     order by (l.situacao = 'cancelado'), l.data_vencimento, l.created_at;
end;
$$;

-- ------------------------------------------------------------------ permissões das funções
revoke all on function app.compras_avisar_aprovadores(public.compras_pedidos, text), app.compras_contas_do_pedido(uuid) from public, anon, authenticated;
revoke all on function public.compras_pedido_salvar(uuid, uuid, jsonb), public.compras_pedido_decidir(uuid, boolean, text),
  public.compras_pedido_cancelar(uuid, text), public.compras_notas_do_fornecedor(uuid),
  public.compras_receber_nota(uuid, uuid, uuid, jsonb), public.compras_pedido_contas(uuid) from public, anon;
grant execute on function public.compras_pedido_salvar(uuid, uuid, jsonb), public.compras_pedido_decidir(uuid, boolean, text),
  public.compras_pedido_cancelar(uuid, text), public.compras_notas_do_fornecedor(uuid),
  public.compras_receber_nota(uuid, uuid, uuid, jsonb), public.compras_pedido_contas(uuid) to authenticated;
