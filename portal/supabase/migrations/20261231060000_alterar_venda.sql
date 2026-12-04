-- Alterar uma venda concluída no mesmo dia.
--
-- 1. Permissão nova "gestao.alterar" (Alterar vendas do dia): o dono (titular)
--    já vem com ela e pode ligar para quem trabalha na loja.
-- 2. Só no mesmo dia da venda, com o caixa dela ainda aberto, sem nota fiscal
--    ativa, sem parcela já recebida e sem a comissão já lançada.
-- 3. Muda preços, descontos, quantidades (e produtos), desconto geral, frete e
--    os pagamentos (a soma fecha com o novo total). O estoque recebe só a
--    diferença de cada produto; os lançamentos da venda são cancelados e
--    refeitos com os pagamentos novos (taxa da maquininha inclusa); a comissão
--    acompanha o novo valor.
-- 4. Fica guardado como estava e como ficou, quem alterou, quando e o motivo;
--    o dono recebe aviso no sino.
-- A gravação dos itens e pagamentos sai de gestao_venda_finalizar para funções
-- internas usadas pela venda e pela alteração (mesma regra nos dois).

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

-- ------------------------------------------------------------------ permissão
select pg_temp.trocar_no_corpo('app.permissoes_validas()',
$a$    'gestao.cancelar',$a$,
$a$    'gestao.cancelar',
    'gestao.alterar',$a$);
select pg_temp.trocar_no_corpo('app.permissoes_padrao(text)',
$a$'gestao.custos', 'gestao.cancelar', 'compras.gerenciar'$a$,
$a$'gestao.custos', 'gestao.cancelar', 'gestao.alterar', 'compras.gerenciar'$a$);
select pg_temp.trocar_no_corpo('app.tg_validar_membro()',
$a$  if 'gestao.cancelar' = any(new.permissoes) and not ('gestao.vender' = any(new.permissoes)) then$a$,
$a$  if 'gestao.alterar' = any(new.permissoes) and not ('gestao.vender' = any(new.permissoes)) then
    new.permissoes := array_append(new.permissoes, 'gestao.vender');
  end if;
  if 'gestao.cancelar' = any(new.permissoes) and not ('gestao.vender' = any(new.permissoes)) then$a$);

update public.empresa_membros
   set permissoes = array(select distinct unnest(permissoes || array['gestao.alterar']))
 where papel = 'cliente_titular' and 'gestao.cancelar' = any(permissoes) and not ('gestao.alterar' = any(permissoes));
update public.convites
   set permissoes = array(select distinct unnest(permissoes || array['gestao.alterar']))
 where status = 'pendente' and papel = 'cliente_titular' and 'gestao.cancelar' = any(permissoes)
   and not ('gestao.alterar' = any(permissoes));

-- ------------------------------------------------------------------ estrutura
alter table public.estoque_movimentos drop constraint estoque_movimentos_tipo_check;
alter table public.estoque_movimentos add constraint estoque_movimentos_tipo_check check (tipo = any (array[
  'entrada_compra', 'entrada_manual', 'saida_manual', 'inventario', 'venda', 'cancelamento_venda', 'consumo_hotel',
  'estorno_consumo_hotel', 'uso_clinica', 'estorno_uso_clinica', 'alteracao_venda']::text[]));

alter table public.vendas add column alterada_em timestamptz;

create table public.venda_alteracoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  venda_id uuid not null,
  motivo text not null check (length(trim(motivo)) between 3 and 300),
  antes jsonb not null,
  depois jsonb not null,
  alterada_por uuid references public.perfis (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (empresa_id, venda_id) references public.vendas (empresa_id, id) on delete cascade
);
create index venda_alteracoes_venda_idx on public.venda_alteracoes (venda_id, created_at);
alter table public.venda_alteracoes enable row level security;
create policy venda_alteracoes_leitura on public.venda_alteracoes for select to authenticated
  using (empresa_id = any ((select app.empresas_com('gestao.vender'))::uuid[]));
grant select on public.venda_alteracoes to authenticated;

-- ------------------------------------------------------------------ funções internas
-- Confere os pagamentos (a soma fecha com o total; troco só no dinheiro; a prazo
-- precisa de cliente e vencimento). Devolve o troco e os tipos usados.
create function app.gestao_venda_conferir_pagamentos(p_empresa_id uuid, p_pagamentos jsonb, p_total numeric,
                                                     p_cfg public.gestao_config, p_cliente_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pag jsonb;
  v_forma text;
  v_valor numeric;
  v_recebido numeric;
  v_parc int;
  v_venc date;
  v_soma numeric := 0;
  v_troco numeric := 0;
  v_fp public.formas_pagamento;
  v_tipos text[] := '{}';
  v_hoje date := app.hoje();
begin
  if jsonb_typeof(p_pagamentos) is distinct from 'array' or jsonb_array_length(p_pagamentos) = 0 then
    raise exception 'Informe a forma de pagamento.';
  end if;
  if jsonb_array_length(p_pagamentos) > 6 then
    raise exception 'No máximo 6 formas de pagamento por venda.';
  end if;
  for v_pag in select * from jsonb_array_elements(p_pagamentos) loop
    v_forma := v_pag ->> 'forma';
    v_valor := nullif(v_pag ->> 'valor', '')::numeric;
    if nullif(v_pag ->> 'forma_pagamento_id', '') is not null then
      select * into v_fp from public.formas_pagamento
       where id = (v_pag ->> 'forma_pagamento_id')::uuid and empresa_id = p_empresa_id and ativa;
      if v_fp.id is null then
        raise exception 'Forma de pagamento não encontrada ou desativada. Atualize a tela do caixa.';
      end if;
      v_forma := v_fp.tipo;
    end if;
    v_tipos := v_tipos || v_forma;
    if v_forma is null or v_forma not in ('dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'a_prazo', 'outro') then
      raise exception 'Forma de pagamento inválida.';
    end if;
    if v_valor is null or v_valor <= 0 or v_valor <> round(v_valor, 2) then
      raise exception 'Informe o valor de cada forma de pagamento.';
    end if;
    if v_forma = 'dinheiro' then
      v_recebido := coalesce(nullif(v_pag ->> 'valor_recebido', '')::numeric, v_valor);
      if v_recebido < v_valor or v_recebido <> round(v_recebido, 2) then
        raise exception 'O dinheiro recebido não pode ser menor que o valor pago em dinheiro.';
      end if;
      v_troco := v_troco + (v_recebido - v_valor);
    end if;
    if v_forma = 'a_prazo' then
      if not p_cfg.permitir_venda_prazo then
        raise exception 'A venda a prazo está desligada nas configurações da loja.';
      end if;
      if p_cliente_id is null then
        raise exception 'Escolha o cliente para vender a prazo.';
      end if;
      v_parc := coalesce(nullif(v_pag ->> 'parcelas', '')::int, 1);
      v_venc := nullif(v_pag ->> 'primeiro_vencimento', '')::date;
      if v_parc < 1 or v_parc > 24 then
        raise exception 'A venda a prazo pode ter de 1 a 24 parcelas.';
      end if;
      if v_venc is null or v_venc < v_hoje then
        raise exception 'Informe o vencimento da primeira parcela (hoje ou depois).';
      end if;
    end if;
    v_soma := v_soma + v_valor;
  end loop;
  if v_soma <> p_total then
    raise exception 'A soma dos pagamentos (R$ %) é diferente do total da venda (R$ %).',
      to_char(v_soma, 'FM999G999G990D00'), to_char(p_total, 'FM999G999G990D00');
  end if;
  return jsonb_build_object('troco', v_troco, 'tipos', to_jsonb(v_tipos));
end;
$$;

-- Grava os itens (com a saída do estoque, se pedida) e os pagamentos da venda:
-- um lançamento a receber por forma (a prazo: um por parcela), a baixa do que
-- foi recebido na hora e a taxa da maquininha como despesa já paga.
create function app.gestao_venda_gravar(p_empresa_id uuid, p_venda_id uuid, p_numero bigint, p_itens jsonb, p_pagamentos jsonb,
                                        p_cfg public.gestao_config, p_cliente_id uuid, p_cliente_nome text, p_mexer_estoque boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  it jsonb;
  v_ordem int := 0;
  v_pag jsonb;
  v_forma text;
  v_valor numeric;
  v_parc int;
  v_venc date;
  v_interv int;
  v_cat uuid;
  v_conta uuid;
  v_lanc uuid;
  v_lancs uuid[];
  v_desc text;
  v_valor_parc numeric;
  i int;
  v_fp public.formas_pagamento;
  v_taxa numeric;
  v_taxa_lanc uuid;
  v_hoje date := app.hoje();
begin
  for it in select * from jsonb_array_elements(p_itens) loop
    v_ordem := v_ordem + 1;
    insert into public.venda_itens (
      empresa_id, venda_id, ordem, produto_id, codigo, descricao, unidade, pecas, comprimento_m, quantidade,
      preco_tabela, preco_unitario, desconto, total, custo_unitario
    ) values (
      p_empresa_id, p_venda_id, v_ordem, (it ->> 'produto_id')::uuid, it ->> 'codigo', it ->> 'descricao', it ->> 'unidade',
      nullif(it ->> 'pecas', '')::numeric, nullif(it ->> 'comprimento_m', '')::numeric, (it ->> 'quantidade')::numeric,
      nullif(it ->> 'preco_tabela', '')::numeric, (it ->> 'preco_unitario')::numeric, (it ->> 'desconto')::numeric,
      (it ->> 'total')::numeric, nullif(it ->> 'custo_unitario', '')::numeric
    );
    if p_mexer_estoque then
      perform app.estoque_movimentar(p_empresa_id, (it ->> 'produto_id')::uuid, 'venda', -((it ->> 'quantidade')::numeric), null,
        p_venda_id, null, 'Venda nº ' || p_numero, p_cfg.permitir_estoque_negativo);
    end if;
  end loop;

  v_cat := app.categoria_sistema(p_empresa_id, 'VENDAS');
  if v_cat is null then
    perform app.criar_plano_contas_padrao(p_empresa_id);
    v_cat := app.categoria_sistema(p_empresa_id, 'VENDAS');
  end if;
  v_desc := 'Venda nº ' || p_numero || coalesce(' — ' || nullif(trim(p_cliente_nome), ''), '');
  for v_pag in select * from jsonb_array_elements(p_pagamentos) loop
    v_forma := v_pag ->> 'forma';
    v_valor := (v_pag ->> 'valor')::numeric;
    v_lancs := '{}';
    v_taxa := 0;
    v_fp := null;
    if nullif(v_pag ->> 'forma_pagamento_id', '') is not null then
      select * into v_fp from public.formas_pagamento where id = (v_pag ->> 'forma_pagamento_id')::uuid and empresa_id = p_empresa_id;
      v_forma := v_fp.tipo;
    end if;
    if v_forma = 'a_prazo' then
      v_parc := coalesce(nullif(v_pag ->> 'parcelas', '')::int, 1);
      v_venc := (v_pag ->> 'primeiro_vencimento')::date;
      v_interv := coalesce(nullif(v_pag ->> 'intervalo_dias', '')::int, 30);
      if v_interv < 1 or v_interv > 90 then
        raise exception 'O intervalo entre as parcelas precisa ser de 1 a 90 dias.';
      end if;
      for i in 1 .. v_parc loop
        v_valor_parc := case when i < v_parc then round(v_valor / v_parc, 2) else v_valor - round(v_valor / v_parc, 2) * (v_parc - 1) end;
        insert into public.lancamentos (
          empresa_id, tipo, descricao, categoria_id, contraparte_id, data_competencia, data_vencimento, valor_previsto,
          origem, origem_referencia, parcela_numero, parcela_total, numero_documento
        ) values (
          p_empresa_id, 'receber', v_desc || case when v_parc > 1 then ' — parcela ' || i || '/' || v_parc else '' end,
          v_cat, p_cliente_id, v_hoje, v_venc + (i - 1) * v_interv, v_valor_parc,
          'venda', p_venda_id::text, case when v_parc > 1 then i end, case when v_parc > 1 then v_parc end, p_numero::text
        ) returning id into v_lanc;
        v_lancs := v_lancs || v_lanc;
      end loop;
    else
      v_conta := coalesce(v_fp.conta_financeira_id, case v_forma
        when 'pix' then p_cfg.conta_pix_id
        when 'cartao_debito' then p_cfg.conta_cartao_id
        when 'cartao_credito' then p_cfg.conta_cartao_id
        else p_cfg.conta_dinheiro_id
      end);
      if v_conta is null then
        raise exception 'Configure a conta que recebe este pagamento nas configurações da loja.';
      end if;
      insert into public.lancamentos (
        empresa_id, tipo, descricao, categoria_id, contraparte_id, conta_financeira_id, data_competencia, data_vencimento,
        valor_previsto, origem, origem_referencia, numero_documento
      ) values (
        p_empresa_id, 'receber', v_desc, v_cat, p_cliente_id, v_conta, v_hoje, v_hoje, v_valor, 'venda', p_venda_id::text, p_numero::text
      ) returning id into v_lanc;
      insert into public.baixas (empresa_id, lancamento_id, tipo, data_pagamento, conta_financeira_id, valor_principal, forma_pagamento, origem, observacao)
      values (p_empresa_id, v_lanc, 'receber', v_hoje, v_conta, v_valor, case v_forma when 'outro' then 'outro' else v_forma end, 'venda', v_desc);
      v_lancs := array[v_lanc];
      if v_fp.maquininha_contrato_id is not null then
        v_taxa := app.forma_taxa(v_fp.maquininha_contrato_id, v_forma, coalesce(nullif(v_pag ->> 'parcelas', '')::int, 1), v_valor);
      end if;
      if v_taxa > 0 then
        v_taxa_lanc := app.lancar_taxa_cartao(p_empresa_id, v_conta, v_taxa, 'Taxa ' || v_fp.nome || ' — ' || v_desc, 'venda', p_venda_id::text, p_numero::text, v_forma);
        v_lancs := v_lancs || v_taxa_lanc;
      end if;
    end if;
    insert into public.venda_pagamentos (empresa_id, venda_id, forma, valor, valor_recebido, parcelas, primeiro_vencimento, intervalo_dias, lancamentos,
                                         forma_pagamento_id, forma_nome, taxa)
    values (
      p_empresa_id, p_venda_id, v_forma, v_valor,
      case when v_forma = 'dinheiro' then coalesce(nullif(v_pag ->> 'valor_recebido', '')::numeric, v_valor) end,
      case when v_forma in ('a_prazo', 'cartao_credito') then coalesce(nullif(v_pag ->> 'parcelas', '')::int, 1) else 1 end,
      case when v_forma = 'a_prazo' then (v_pag ->> 'primeiro_vencimento')::date end,
      case when v_forma = 'a_prazo' then coalesce(nullif(v_pag ->> 'intervalo_dias', '')::int, 30) end,
      v_lancs, v_fp.id, v_fp.nome, coalesce(v_taxa, 0)
    );
  end loop;
end;
$$;

-- Retrato da venda (itens, pagamentos e totais) para o histórico de alterações
create function app.gestao_venda_retrato(p_venda_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'subtotal', v.subtotal, 'desconto', v.desconto, 'frete', v.frete, 'total', v.total,
    'itens', coalesce((select jsonb_agg(jsonb_build_object(
        'produto_id', i.produto_id, 'descricao', i.descricao, 'unidade', i.unidade, 'quantidade', i.quantidade,
        'pecas', i.pecas, 'comprimento_m', i.comprimento_m, 'preco_unitario', i.preco_unitario, 'desconto', i.desconto, 'total', i.total)
        order by i.ordem) from public.venda_itens i where i.venda_id = v.id), '[]'::jsonb),
    'pagamentos', coalesce((select jsonb_agg(jsonb_build_object(
        'forma', p.forma, 'nome', p.forma_nome, 'valor', p.valor, 'parcelas', p.parcelas)
        order by p.valor desc) from public.venda_pagamentos p where p.venda_id = v.id), '[]'::jsonb)
  )
  from public.vendas v
  where v.id = p_venda_id;
$$;

-- ------------------------------------------------------------------ venda (mesma regra, gravação nas funções internas)
create or replace function public.gestao_venda_finalizar(p_empresa_id uuid, p_dados jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg public.gestao_config;
  v_sessao public.caixa_sessoes;
  v_gerente boolean;
  v_calc jsonb;
  v_subtotal numeric;
  v_desconto numeric := coalesce(nullif(p_dados ->> 'desconto', '')::numeric, 0);
  v_frete numeric := coalesce(nullif(p_dados ->> 'frete', '')::numeric, 0);
  v_total numeric;
  v_conf jsonb;
  v_troco numeric;
  v_cli public.contrapartes;
  v_orc public.vendas;
  v_id uuid;
  v_numero bigint;
  v_hoje date := app.hoje();
  v_doc text := nullif(p_dados ->> 'documento_fiscal', '');
  v_docs jsonb;
  v_tipos text[];
begin
  perform app.exigir_gestao(p_empresa_id, 'gestao.vender');
  v_gerente := app.pode(p_empresa_id, 'gestao.gerenciar');
  select * into v_cfg from public.gestao_config where empresa_id = p_empresa_id for update;
  select * into v_sessao from public.caixa_sessoes where id = nullif(p_dados ->> 'sessao_id', '')::uuid and empresa_id = p_empresa_id;
  if v_sessao.id is null or v_sessao.status <> 'aberto' then
    raise exception 'Abra o caixa antes de vender.';
  end if;
  if v_sessao.operador_id <> auth.uid() and not v_gerente then
    raise exception 'Este caixa foi aberto por outra pessoa. Abra o seu caixa para vender.';
  end if;
  if v_desconto < 0 or v_desconto <> round(v_desconto, 2) or v_frete < 0 or v_frete <> round(v_frete, 2) then
    raise exception 'Desconto ou frete inválido.';
  end if;

  v_calc := app.gestao_calcular_itens(p_empresa_id, p_dados -> 'itens', v_gerente, v_cfg.desconto_maximo_operador, v_desconto);
  v_subtotal := (v_calc ->> 'subtotal')::numeric;
  if v_desconto > v_subtotal then
    raise exception 'O desconto não pode ser maior que o valor dos produtos.';
  end if;
  v_total := v_subtotal - v_desconto + v_frete;
  if v_total <= 0 then
    raise exception 'O total da venda precisa ser maior que zero.';
  end if;

  if nullif(p_dados ->> 'cliente_id', '') is not null then
    select * into v_cli from public.contrapartes where id = (p_dados ->> 'cliente_id')::uuid and empresa_id = p_empresa_id;
    if v_cli.id is null then
      raise exception 'Cliente não encontrado.';
    end if;
  end if;

  v_conf := app.gestao_venda_conferir_pagamentos(p_empresa_id, p_dados -> 'pagamentos', v_total, v_cfg, v_cli.id);
  v_troco := (v_conf ->> 'troco')::numeric;
  v_tipos := array(select jsonb_array_elements_text(v_conf -> 'tipos'));

  if v_doc is not null and v_doc not in ('nfe', 'nfce') then
    raise exception 'Escolha cupom fiscal (NFC-e) ou NF-e.';
  end if;
  if v_doc is null and v_tipos && coalesce(v_cfg.nota_obrigatoria_formas, '{}'::text[]) then
    raise exception 'Nesta loja, a venda no cartão sai com nota fiscal: escolha cupom fiscal (NFC-e) ou NF-e.';
  end if;
  if v_doc is not null then
    v_docs := app.gestao_docs(p_empresa_id) -> v_doc;
    if not coalesce((v_docs ->> 'disponivel')::boolean, false) then
      raise exception '%', v_docs ->> 'motivo';
    end if;
    if v_doc = 'nfce' and v_frete > 0 then
      raise exception 'Venda com frete não sai em cupom fiscal: escolha NF-e.';
    end if;
    if v_doc = 'nfe' and (v_cli.id is null or v_cli.documento is null) then
      raise exception 'Para a NF-e, escolha o cliente com CPF ou CNPJ no cadastro.';
    end if;
  end if;
  if nullif(p_dados ->> 'orcamento_id', '') is not null then
    select * into v_orc from public.vendas
     where id = (p_dados ->> 'orcamento_id')::uuid and empresa_id = p_empresa_id and tipo = 'orcamento' for update;
    if v_orc.id is null or v_orc.status <> 'aberto' then
      raise exception 'O orçamento não está mais em aberto.';
    end if;
  end if;

  v_numero := v_cfg.proximo_numero_venda;
  update public.gestao_config set proximo_numero_venda = proximo_numero_venda + 1 where empresa_id = p_empresa_id;

  insert into public.vendas (
    empresa_id, tipo, numero, status, sessao_id, orcamento_id, data, cliente_id, cliente_nome, cliente_documento, cliente_telefone,
    subtotal, desconto, frete, total, troco, observacao, entrega, loja_vendedor_id, documento_fiscal
  ) values (
    p_empresa_id, 'venda', v_numero, 'concluida', v_sessao.id, v_orc.id, v_hoje, v_cli.id,
    coalesce(v_cli.nome, nullif(trim(p_dados ->> 'cliente_nome'), '')),
    coalesce(v_cli.documento, nullif(regexp_replace(coalesce(p_dados ->> 'cliente_documento', ''), '\D', '', 'g'), '')),
    coalesce(nullif(regexp_replace(coalesce(v_cli.telefone, ''), '\D', '', 'g'), ''), nullif(regexp_replace(coalesce(p_dados ->> 'cliente_telefone', ''), '\D', '', 'g'), '')),
    v_subtotal, v_desconto, v_frete, v_total, v_troco,
    nullif(trim(p_dados ->> 'observacao'), ''), nullif(trim(p_dados ->> 'entrega'), ''),
    nullif(p_dados ->> 'loja_vendedor_id', '')::uuid, v_doc
  ) returning id into v_id;

  if v_orc.id is not null then
    update public.vendas set status = 'convertido' where id = v_orc.id;
  end if;

  perform app.gestao_venda_gravar(p_empresa_id, v_id, v_numero, v_calc -> 'itens', p_dados -> 'pagamentos', v_cfg, v_cli.id,
    coalesce(v_cli.nome, nullif(trim(p_dados ->> 'cliente_nome'), '')), true);

  return jsonb_build_object('id', v_id, 'numero', v_numero, 'total', v_total, 'troco', v_troco);
end;
$$;

-- ------------------------------------------------------------------ alterar a venda do dia
create function public.gestao_venda_alterar(p_venda_id uuid, p_dados jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.vendas;
  v_cfg public.gestao_config;
  v_sessao public.caixa_sessoes;
  v_gerente boolean;
  v_calc jsonb;
  v_subtotal numeric;
  v_desconto numeric := coalesce(nullif(p_dados ->> 'desconto', '')::numeric, 0);
  v_frete numeric := coalesce(nullif(p_dados ->> 'frete', '')::numeric, 0);
  v_total numeric;
  v_conf jsonb;
  v_troco numeric;
  v_tipos text[];
  v_motivo text := left(trim(coalesce(p_dados ->> 'motivo', '')), 300);
  v_lancs uuid[];
  v_antes jsonb;
  r record;
begin
  select * into v from public.vendas where id = p_venda_id for update;
  if v.id is null or v.tipo <> 'venda' then
    raise exception 'Venda não encontrada.';
  end if;
  perform app.exigir_gestao(v.empresa_id, 'gestao.alterar');
  if v.status <> 'concluida' then
    raise exception 'Só vendas concluídas podem ser alteradas.';
  end if;
  if v.data <> app.hoje() then
    raise exception 'A venda só pode ser alterada no mesmo dia em que foi feita. Para corrigir uma venda de outro dia, fale com o escritório.';
  end if;
  select * into v_sessao from public.caixa_sessoes where id = v.sessao_id;
  if v_sessao.status is distinct from 'aberto' then
    raise exception 'O caixa desta venda já foi fechado. Para corrigir, fale com o escritório.';
  end if;
  if length(v_motivo) < 3 then
    raise exception 'Explique o motivo da alteração.';
  end if;
  if v.nfe_emissao_id is not null and exists (
    select 1 from public.nfe_emissoes where id = v.nfe_emissao_id and situacao in ('na_fila', 'enviando', 'aguardando', 'autorizada', 'cancelando', 'falha')
  ) then
    raise exception 'Esta venda tem nota fiscal. Cancele a nota antes de alterar a venda.';
  end if;
  select coalesce(array_agg(l), '{}') into v_lancs from public.venda_pagamentos p, unnest(p.lancamentos) l where p.venda_id = v.id;
  if exists (select 1 from public.baixas b where b.lancamento_id = any(v_lancs) and b.origem <> 'venda') then
    raise exception 'Uma parcela desta venda já foi recebida. Estorne o recebimento no Financeiro antes de alterar.';
  end if;
  if exists (select 1 from public.venda_comissoes c where c.venda_id = v.id and c.lancamento_id is not null) then
    raise exception 'A comissão desta venda já foi lançada no contas a pagar. Cancele esse lançamento antes de alterar.';
  end if;

  select * into v_cfg from public.gestao_config where empresa_id = v.empresa_id for update;
  v_gerente := app.pode(v.empresa_id, 'gestao.gerenciar');
  if v_desconto < 0 or v_desconto <> round(v_desconto, 2) or v_frete < 0 or v_frete <> round(v_frete, 2) then
    raise exception 'Desconto ou frete inválido.';
  end if;
  v_calc := app.gestao_calcular_itens(v.empresa_id, p_dados -> 'itens', v_gerente, v_cfg.desconto_maximo_operador, v_desconto);
  v_subtotal := (v_calc ->> 'subtotal')::numeric;
  if v_desconto > v_subtotal then
    raise exception 'O desconto não pode ser maior que o valor dos produtos.';
  end if;
  v_total := v_subtotal - v_desconto + v_frete;
  if v_total <= 0 then
    raise exception 'O total da venda precisa ser maior que zero.';
  end if;
  v_conf := app.gestao_venda_conferir_pagamentos(v.empresa_id, p_dados -> 'pagamentos', v_total, v_cfg, v.cliente_id);
  v_troco := (v_conf ->> 'troco')::numeric;
  v_tipos := array(select jsonb_array_elements_text(v_conf -> 'tipos'));
  if v.documento_fiscal is null and v_tipos && coalesce(v_cfg.nota_obrigatoria_formas, '{}'::text[]) then
    raise exception 'Nesta loja, a venda no cartão sai com nota fiscal. Para receber no cartão, cancele esta venda e faça outra com a nota.';
  end if;
  if v.documento_fiscal = 'nfce' and v_frete > 0 then
    raise exception 'Venda com frete não sai em cupom fiscal.';
  end if;

  v_antes := app.gestao_venda_retrato(v.id);

  -- Financeiro: os lançamentos da venda são cancelados e refeitos com os pagamentos novos
  delete from public.baixas where lancamento_id = any(v_lancs) and origem = 'venda';
  update public.lancamentos
     set situacao = 'cancelado', motivo_cancelamento = left('Venda nº ' || v.numero || ' alterada: ' || v_motivo, 500)
   where id = any(v_lancs) and situacao <> 'cancelado';
  delete from public.venda_pagamentos where venda_id = v.id;

  -- Estoque: só a diferença de cada produto (positivo volta ao estoque)
  for r in
    select coalesce(a.produto_id, n.produto_id) as produto_id, coalesce(a.q, 0) - coalesce(n.q, 0) as dif
      from (select i.produto_id, sum(i.quantidade) as q from public.venda_itens i where i.venda_id = v.id group by 1) a
      full join (select (x ->> 'produto_id')::uuid as produto_id, sum((x ->> 'quantidade')::numeric) as q
                   from jsonb_array_elements(v_calc -> 'itens') x group by 1) n on n.produto_id = a.produto_id
  loop
    if r.dif <> 0 then
      perform app.estoque_movimentar(v.empresa_id, r.produto_id, 'alteracao_venda', r.dif, null, v.id, null,
        'Alteração da venda nº ' || v.numero, r.dif > 0 or v_cfg.permitir_estoque_negativo);
    end if;
  end loop;
  delete from public.venda_itens where venda_id = v.id;

  update public.vendas
     set subtotal = v_subtotal, desconto = v_desconto, frete = v_frete, total = v_total, troco = v_troco, alterada_em = now()
   where id = v.id;
  perform app.gestao_venda_gravar(v.empresa_id, v.id, v.numero, v_calc -> 'itens', p_dados -> 'pagamentos', v_cfg, v.cliente_id,
    v.cliente_nome, false);

  insert into public.venda_alteracoes (empresa_id, venda_id, motivo, antes, depois)
  values (v.empresa_id, v.id, v_motivo, v_antes, app.gestao_venda_retrato(v.id));
  perform app.registrar_auditoria('venda_alterar', 'vendas', v.id::text, v.empresa_id,
    jsonb_build_object('numero', v.numero, 'total_antes', v.total, 'total_depois', v_total, 'motivo', v_motivo));

  -- Aviso no sino para quem cuida da loja (quem pode cancelar vendas: o dono)
  for r in
    select m.user_id from public.empresa_membros m
     where m.empresa_id = v.empresa_id and m.ativo and 'gestao.cancelar' = any(m.permissoes) and m.user_id <> auth.uid()
  loop
    perform app.notificar(r.user_id, v.empresa_id, 'venda_alterada', 'Venda nº ' || v.numero || ' alterada',
      'De R$ ' || to_char(v.total, 'FM999G999G990D00') || ' para R$ ' || to_char(v_total, 'FM999G999G990D00') || '. Motivo: ' || v_motivo,
      '/e/' || v.empresa_id || '/loja/vendas/' || v.id, false);
  end loop;

  return jsonb_build_object('id', v.id, 'numero', v.numero, 'total', v_total, 'troco', v_troco);
end;
$$;

revoke all on function app.gestao_venda_conferir_pagamentos(uuid, jsonb, numeric, public.gestao_config, uuid) from public, anon, authenticated;
revoke all on function app.gestao_venda_gravar(uuid, uuid, bigint, jsonb, jsonb, public.gestao_config, uuid, text, boolean) from public, anon, authenticated;
revoke all on function app.gestao_venda_retrato(uuid) from public, anon, authenticated;
revoke all on function public.gestao_venda_alterar(uuid, jsonb) from public, anon;
grant execute on function public.gestao_venda_alterar(uuid, jsonb) to authenticated;
