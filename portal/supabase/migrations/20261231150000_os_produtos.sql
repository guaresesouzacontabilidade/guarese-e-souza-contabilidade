-- Ordens de serviço com os produtos usados (ex.: madeireira: a madeira do
-- corte, os pregos do portal). Os produtos vêm do mesmo cadastro do caixa da
-- Loja, com o mesmo cálculo de quantidade (peças × comprimento), preço e
-- limite de desconto do vendedor.
--  - O total da OS passa a ser serviços + produtos.
--  - Estoque: os produtos saem quando a OS é entregue e voltam se ela for
--    reaberta (cancelada antes da entrega, nada sai).
--  - Financeiro: cada recebimento é dividido em venda de mercadoria (conta
--    VENDAS) e prestação de serviço (conta SERVICOS), na proporção da OS; o
--    recebimento que quita a OS fecha os centavos. O estorno desfaz as duas
--    partes. (O recebimento parte da versão em uso, com as formas de
--    pagamento, a taxa da maquininha e o caixa único.)
--  - NF-e: a nota dos produtos sai pela tela de emissão, já preenchida, e fica
--    ligada à OS (a mão de obra vai na nota de serviço, à parte).

-- ------------------------------------------------------------------ estrutura
alter table public.estoque_movimentos drop constraint estoque_movimentos_tipo_check;
alter table public.estoque_movimentos add constraint estoque_movimentos_tipo_check check (tipo = any (array[
  'entrada_compra', 'entrada_manual', 'saida_manual', 'inventario', 'venda', 'cancelamento_venda', 'consumo_hotel',
  'estorno_consumo_hotel', 'uso_clinica', 'estorno_uso_clinica', 'alteracao_venda', 'uso_os', 'estorno_uso_os']::text[]));
alter table public.estoque_movimentos add column os_ordem_id uuid references public.os_ordens(id) on delete set null;
create index estoque_movimentos_os_idx on public.estoque_movimentos (os_ordem_id) where os_ordem_id is not null;
-- A coluna nova fica liberada para leitura (o custo continua oculto)
select app.liberar_colunas_sem_custo();

alter table public.os_ordens
  add column valor_servicos numeric(12, 2) not null default 0 check (valor_servicos >= 0),
  add column valor_produtos numeric(12, 2) not null default 0 check (valor_produtos >= 0),
  add column estoque_baixado_em timestamptz,
  add column nfe_emissao_id uuid references public.nfe_emissoes(id) on delete set null;
update public.os_ordens set valor_servicos = valor_total where valor_servicos <> valor_total;
alter table public.os_ordens add constraint os_ordens_valor_partes check (valor_total = valor_servicos + valor_produtos);

create table public.os_produtos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  ordem_id uuid not null,
  produto_id uuid not null references public.nfe_produtos(id) on delete restrict,
  codigo text not null,
  descricao text not null check (length(trim(descricao)) between 1 and 200),
  unidade text not null,
  pecas numeric(12, 3) check (pecas is null or pecas > 0),
  comprimento_m numeric(12, 3) check (comprimento_m is null or comprimento_m > 0),
  quantidade numeric(18, 4) not null check (quantidade > 0),
  preco_tabela numeric(14, 4),
  preco_unitario numeric(14, 4) not null check (preco_unitario >= 0),
  desconto numeric(12, 2) not null default 0 check (desconto >= 0),
  total numeric(12, 2) not null check (total >= 0),
  -- Custo médio do produto quando saiu do estoque (só quem vê custos lê)
  custo_unitario numeric(18, 6),
  posicao int not null default 0,
  foreign key (empresa_id, ordem_id) references public.os_ordens (empresa_id, id) on delete cascade
);
create index os_produtos_ordem_idx on public.os_produtos (ordem_id, posicao);
create index os_produtos_produto_idx on public.os_produtos (produto_id);
alter table public.os_produtos enable row level security;
create policy os_produtos_leitura on public.os_produtos for select to authenticated
  using (empresa_id = any ((select app.empresas_com('os.operar'))::uuid[]));
-- O custo não vai para quem opera as OS (o balcão não vê custos)
grant select (id, empresa_id, ordem_id, produto_id, codigo, descricao, unidade, pecas, comprimento_m, quantidade, preco_tabela, preco_unitario, desconto, total, posicao)
  on public.os_produtos to authenticated;
grant select, insert, update, delete on public.os_produtos to service_role;

alter table public.os_eventos drop constraint os_eventos_tipo_check;
alter table public.os_eventos add constraint os_eventos_tipo_check check (tipo in (
  'criada', 'editada', 'etapa', 'pausa', 'retomada', 'responsavel', 'cancelada', 'pagamento', 'estorno', 'foto', 'aviso', 'nfe'
));

alter table public.os_pagamentos
  add column valor_produtos numeric(12, 2) not null default 0 check (valor_produtos >= 0),
  add column lancamento_produtos_id uuid references public.lancamentos(id) on delete set null;
alter table public.os_pagamentos add constraint os_pagamentos_valor_produtos check (valor_produtos <= valor);

-- ------------------------------------------------------------------ salvar a OS (serviços e produtos)
create or replace function public.os_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_atual public.os_ordens;
  v_cfg public.os_config;
  v_loja public.gestao_config;
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_numero bigint;
  v_tel text := nullif(regexp_replace(coalesce(p_dados ->> 'cliente_telefone', ''), '\D', '', 'g'), '');
  v_doc text := nullif(upper(regexp_replace(coalesce(p_dados ->> 'cliente_documento', ''), '[^0-9A-Za-z]', '', 'g')), '');
  v_prio text := coalesce(nullif(p_dados ->> 'prioridade', ''), 'normal');
  v_resp uuid := nullif(p_dados ->> 'responsavel_id', '')::uuid;
  v_prazo timestamptz := nullif(p_dados ->> 'prazo', '')::timestamptz;
  v_avisar boolean := coalesce((p_dados ->> 'avisar_whatsapp')::boolean, true);
  i jsonb;
  s public.os_servicos;
  v_q numeric;
  v_min numeric;
  v_valor numeric;
  v_desc text;
  v_un text;
  v_pos int := 0;
  v_total_min numeric := 0;
  v_total_valor numeric := 0;
  v_itens jsonb := '[]'::jsonb;
  v_produtos jsonb := coalesce(p_dados -> 'produtos', '[]'::jsonb);
  v_calc jsonb := null;
  v_total_produtos numeric := 0;
begin
  perform app.os_exigir(p_empresa_id, 'os.operar');
  if p_id is not null then
    select * into v_atual from public.os_ordens where id = p_id and empresa_id = p_empresa_id for update;
    if v_atual.id is null then
      raise exception 'Ordem de serviço não encontrada.';
    end if;
    if v_atual.etapa in ('entregue', 'cancelada') then
      raise exception 'OS entregue ou cancelada não muda.';
    end if;
  end if;
  if length(trim(coalesce(p_dados ->> 'cliente_nome', ''))) < 2 then
    raise exception 'Informe o nome do cliente.';
  end if;
  if v_tel is not null and v_tel !~ '^[0-9]{10,13}$' then
    raise exception 'Telefone inválido (com DDD).';
  end if;
  if v_doc is not null and not (app.cpf_valido(v_doc) or app.cnpj_valido(v_doc)) then
    raise exception 'CPF ou CNPJ do cliente inválido.';
  end if;
  if v_prio not in ('normal', 'alta', 'urgente') then
    raise exception 'Prioridade inválida.';
  end if;
  if v_resp is not null and not exists (select 1 from public.os_equipe where id = v_resp and empresa_id = p_empresa_id) then
    raise exception 'Responsável não encontrado.';
  end if;
  if jsonb_typeof(p_dados -> 'itens') <> 'array' or jsonb_array_length(p_dados -> 'itens') = 0 then
    raise exception 'Informe ao menos um serviço.';
  end if;
  if jsonb_array_length(p_dados -> 'itens') > 60 then
    raise exception 'No máximo 60 serviços por OS.';
  end if;
  if jsonb_typeof(v_produtos) <> 'array' then
    raise exception 'Produtos inválidos.';
  end if;
  if jsonb_array_length(v_produtos) > 100 then
    raise exception 'No máximo 100 produtos por OS.';
  end if;

  -- Itens: o tempo dos serviços cadastrados é calculado aqui (fixo + por unidade × quantidade)
  for i in select * from jsonb_array_elements(p_dados -> 'itens') loop
    v_q := nullif(replace(i ->> 'quantidade', ',', '.'), '')::numeric;
    if v_q is null or v_q <= 0 or v_q > 1000000 then
      raise exception 'Confira a quantidade dos serviços.';
    end if;
    if nullif(i ->> 'servico_id', '') is not null then
      select * into s from public.os_servicos where id = (i ->> 'servico_id')::uuid and empresa_id = p_empresa_id;
      if s.id is null then
        raise exception 'Serviço não encontrado.';
      end if;
      v_desc := coalesce(nullif(left(trim(coalesce(i ->> 'descricao', '')), 200), ''), s.nome);
      v_un := s.unidade;
      v_min := round(s.minutos_fixos + s.minutos_por_unidade * v_q, 2);
      v_valor := coalesce(nullif(replace(i ->> 'valor_unitario', ',', '.'), '')::numeric, s.valor_unitario);
    else
      s := null;
      v_desc := nullif(left(trim(coalesce(i ->> 'descricao', '')), 200), '');
      if v_desc is null then
        raise exception 'Descreva o serviço avulso.';
      end if;
      v_un := coalesce(nullif(left(trim(coalesce(i ->> 'unidade', '')), 12), ''), 'un');
      v_min := round(coalesce(nullif(replace(i ->> 'minutos', ',', '.'), '')::numeric, 0), 2);
      v_valor := coalesce(nullif(replace(i ->> 'valor_unitario', ',', '.'), '')::numeric, 0);
    end if;
    if v_min < 0 or v_min > 1000000 then
      raise exception 'Tempo do serviço inválido.';
    end if;
    if v_valor < 0 or v_valor <> round(v_valor, 2) then
      raise exception 'Valor do serviço inválido.';
    end if;
    v_pos := v_pos + 1;
    v_total_min := v_total_min + v_min;
    v_total_valor := v_total_valor + round(v_valor * v_q, 2);
    v_itens := v_itens || jsonb_build_array(jsonb_build_object('servico_id', s.id, 'descricao', v_desc, 'quantidade', v_q, 'unidade', v_un,
      'minutos', v_min, 'valor', v_valor, 'posicao', v_pos));
  end loop;

  -- Produtos: o mesmo cálculo do caixa (peças × comprimento, preço do cadastro e limite de desconto do vendedor)
  if jsonb_array_length(v_produtos) > 0 then
    select * into v_loja from public.gestao_config where empresa_id = p_empresa_id;
    if v_loja.empresa_id is null or not v_loja.ativa then
      raise exception 'Para usar produtos do estoque na OS, a Loja precisa estar ligada.';
    end if;
    v_calc := app.gestao_calcular_itens(p_empresa_id, v_produtos, app.pode(p_empresa_id, 'gestao.gerenciar'), v_loja.desconto_maximo_operador, 0);
    v_total_produtos := (v_calc ->> 'subtotal')::numeric;
  end if;

  -- Com recebimentos, o total não pode ficar menor que o já recebido
  if p_id is not null and v_total_valor + v_total_produtos < v_atual.valor_recebido + v_atual.valor_a_receber then
    raise exception 'O total da OS (R$ %) ficaria menor que o já recebido (R$ %). Estorne o recebimento antes.',
      to_char(v_total_valor + v_total_produtos, 'FM999G999G990D00'), to_char(v_atual.valor_recebido + v_atual.valor_a_receber, 'FM999G999G990D00');
  end if;

  if p_id is null then
    v_cfg := app.os_cfg(p_empresa_id);
    update public.os_config set proximo_numero = proximo_numero + 1 where empresa_id = p_empresa_id
      returning proximo_numero - 1 into v_numero;
    insert into public.os_ordens (
      id, empresa_id, numero, codigo_publico, cliente_nome, cliente_telefone, cliente_documento, descricao, observacoes,
      prioridade, responsavel_id, prazo, previsao, minutos_estimados, valor_total, valor_servicos, valor_produtos, avisar_whatsapp, ordem
    ) values (
      v_id, p_empresa_id, v_numero, substr(translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/=ABCDEFGHIJKLMNOPQRSTUVWXYZ', '0123456789abcdefghijklmnopqrstuvwxyz0123'), 1, 12),
      left(trim(p_dados ->> 'cliente_nome'), 120), v_tel, v_doc,
      nullif(left(trim(coalesce(p_dados ->> 'descricao', '')), 2000), ''), nullif(left(trim(coalesce(p_dados ->> 'observacoes', '')), 2000), ''),
      v_prio, v_resp, v_prazo, null, v_total_min, v_total_valor + v_total_produtos, v_total_valor, v_total_produtos, v_avisar,
      -- A urgente entra no topo da fila; as demais, no fim
      case when v_prio = 'urgente' then coalesce((select min(ordem) from public.os_ordens where empresa_id = p_empresa_id and etapa = 'fila'), 1) - 1
           else coalesce((select max(ordem) from public.os_ordens where empresa_id = p_empresa_id and etapa = 'fila'), 0) + 1 end
    );
    perform app.os_evento(p_empresa_id, v_id, 'criada', null, 'fila', null);
  else
    update public.os_ordens set
      cliente_nome = left(trim(p_dados ->> 'cliente_nome'), 120), cliente_telefone = v_tel, cliente_documento = v_doc,
      descricao = nullif(left(trim(coalesce(p_dados ->> 'descricao', '')), 2000), ''),
      observacoes = nullif(left(trim(coalesce(p_dados ->> 'observacoes', '')), 2000), ''),
      prioridade = v_prio, responsavel_id = v_resp, prazo = v_prazo, minutos_estimados = v_total_min,
      valor_total = v_total_valor + v_total_produtos, valor_servicos = v_total_valor, valor_produtos = v_total_produtos,
      avisar_whatsapp = v_avisar
    where id = p_id;
    delete from public.os_itens where ordem_id = p_id;
    delete from public.os_produtos where ordem_id = p_id;
    perform app.os_evento(p_empresa_id, p_id, 'editada', null, null, null);
  end if;

  insert into public.os_itens (empresa_id, ordem_id, servico_id, descricao, quantidade, unidade, minutos_estimados, valor_unitario, posicao)
  select p_empresa_id, v_id, nullif(x ->> 'servico_id', '')::uuid, x ->> 'descricao', (x ->> 'quantidade')::numeric, x ->> 'unidade',
         (x ->> 'minutos')::numeric, (x ->> 'valor')::numeric, (x ->> 'posicao')::int
    from jsonb_array_elements(v_itens) x;

  if v_calc is not null then
    insert into public.os_produtos (empresa_id, ordem_id, produto_id, codigo, descricao, unidade, pecas, comprimento_m, quantidade,
                                    preco_tabela, preco_unitario, desconto, total, posicao)
    select p_empresa_id, v_id, (x.v ->> 'produto_id')::uuid, x.v ->> 'codigo', left(x.v ->> 'descricao', 200), x.v ->> 'unidade',
           nullif(x.v ->> 'pecas', '')::numeric, nullif(x.v ->> 'comprimento_m', '')::numeric, (x.v ->> 'quantidade')::numeric,
           nullif(x.v ->> 'preco_tabela', '')::numeric, (x.v ->> 'preco_unitario')::numeric, (x.v ->> 'desconto')::numeric,
           (x.v ->> 'total')::numeric, x.n::int
      from jsonb_array_elements(v_calc -> 'itens') with ordinality x(v, n);
  end if;

  -- Previsão na abertura: pela fila de cada setor que a OS usa
  if p_id is null then
    update public.os_ordens set previsao = app.os_previsao_por_setor(p_empresa_id, app.os_minutos_setores(v_id), v_prio, v_id) where id = v_id;
  end if;
  return v_id;
end;
$$;

-- ------------------------------------------------------------------ estoque: sai na entrega, volta na reabertura
create or replace function app.tg_estoque_movimento_os()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.tipo in ('uso_os', 'estorno_uso_os') and new.os_ordem_id is null then
    new.os_ordem_id := nullif(current_setting('app.os_estoque', true), '')::uuid;
  end if;
  return new;
end;
$$;
create trigger estoque_movimentos_os before insert on public.estoque_movimentos
  for each row execute function app.tg_estoque_movimento_os();

create or replace function app.tg_os_estoque()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.os_produtos;
  v_negativo boolean;
  v_obs text := 'OS nº ' || new.numero || ' — ' || left(new.cliente_nome, 80);
begin
  if new.etapa = 'entregue' and old.etapa <> 'entregue' and new.estoque_baixado_em is null
     and exists (select 1 from public.os_produtos where ordem_id = new.id) then
    select coalesce(g.permitir_estoque_negativo, false) into v_negativo from public.gestao_config g where g.empresa_id = new.empresa_id;
    perform set_config('app.os_estoque', new.id::text, true);
    for r in select * from public.os_produtos where ordem_id = new.id order by posicao loop
      update public.os_produtos set custo_unitario = (select p.custo_medio from public.nfe_produtos p where p.id = r.produto_id) where id = r.id;
      perform app.estoque_movimentar(new.empresa_id, r.produto_id, 'uso_os', -r.quantidade, null, null, null, v_obs, coalesce(v_negativo, false));
    end loop;
    perform set_config('app.os_estoque', '', true);
    new.estoque_baixado_em := now();
  elsif old.etapa = 'entregue' and new.etapa <> 'entregue' and old.estoque_baixado_em is not null then
    perform set_config('app.os_estoque', new.id::text, true);
    for r in select * from public.os_produtos where ordem_id = new.id order by posicao loop
      perform app.estoque_movimentar(new.empresa_id, r.produto_id, 'estorno_uso_os', r.quantidade, r.custo_unitario, null, null, v_obs || ' (reaberta)', true);
    end loop;
    perform set_config('app.os_estoque', '', true);
    new.estoque_baixado_em := null;
  end if;
  return new;
end;
$$;
create trigger os_ordens_estoque before update of etapa on public.os_ordens
  for each row execute function app.tg_os_estoque();

-- ------------------------------------------------------------------ recebimento: mercadoria × serviço
create or replace function public.os_pagamento_registrar(p_ordem_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.os_ordens;
  v_cfg public.gestao_config;
  v_forma text := p_dados ->> 'forma';
  v_valor numeric;
  v_venc date := nullif(p_dados ->> 'vencimento', '')::date;
  v_hoje date := app.hoje();
  v_saldo numeric;
  v_sessao uuid;
  v_cat_serv uuid;
  v_cat_prod uuid;
  v_conta uuid;
  v_id uuid;
  v_desc text;
  v_fp public.formas_pagamento;
  v_taxa numeric := 0;
  v_taxa_lanc uuid;
  v_prod numeric := 0;
  v_serv numeric;
  v_prod_pago numeric;
  v_lanc_serv uuid;
  v_lanc_prod uuid;
  v_partes boolean;
  parte record;
begin
  select * into o from public.os_ordens where id = p_ordem_id for update;
  if o.id is null then
    raise exception 'Ordem de serviço não encontrada.';
  end if;
  perform app.os_exigir(o.empresa_id, 'os.operar');
  perform app.exigir_gestao(o.empresa_id, 'gestao.vender');
  if o.etapa = 'cancelada' then
    raise exception 'OS cancelada não recebe pagamento.';
  end if;
  if nullif(p_dados ->> 'forma_pagamento_id', '') is not null then
    select * into v_fp from public.formas_pagamento
     where id = (p_dados ->> 'forma_pagamento_id')::uuid and empresa_id = o.empresa_id and ativa;
    if v_fp.id is null then
      raise exception 'Forma de pagamento não encontrada ou desativada. Atualize a tela.';
    end if;
    v_forma := v_fp.tipo;
  end if;
  if v_forma is null or v_forma not in ('dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'transferencia', 'a_receber', 'outro') then
    raise exception 'Escolha a forma de pagamento.';
  end if;
  begin
    v_valor := nullif(replace(p_dados ->> 'valor', ',', '.'), '')::numeric;
  exception when others then
    v_valor := null;
  end;
  if v_valor is null or v_valor <= 0 or v_valor <> round(v_valor, 2) then
    raise exception 'Informe o valor.';
  end if;
  v_saldo := o.valor_total - o.valor_recebido - o.valor_a_receber;
  if v_saldo <= 0 then
    raise exception 'Esta OS já está paga.';
  end if;
  if v_valor > v_saldo then
    raise exception 'O valor passa do que falta receber (R$ %).', to_char(v_saldo, 'FM999G999G990D00');
  end if;

  -- Parte dos produtos: na proporção da OS; o recebimento que quita a OS fecha os centavos
  if o.valor_produtos > 0 then
    select coalesce(sum(p.valor_produtos), 0) into v_prod_pago from public.os_pagamentos p where p.ordem_id = o.id and p.cancelado_em is null;
    v_prod := case when v_valor = v_saldo then o.valor_produtos - v_prod_pago else round(v_valor * o.valor_produtos / o.valor_total, 2) end;
    v_prod := least(greatest(v_prod, 0), v_valor, greatest(o.valor_produtos - v_prod_pago, 0));
  end if;
  v_serv := v_valor - v_prod;
  v_partes := v_prod > 0 and v_serv > 0;

  select * into v_cfg from public.gestao_config where empresa_id = o.empresa_id;
  v_cat_serv := app.categoria_sistema(o.empresa_id, 'SERVICOS');
  v_cat_prod := app.categoria_sistema(o.empresa_id, 'VENDAS');
  if v_cat_serv is null or v_cat_prod is null then
    perform app.criar_plano_contas_padrao(o.empresa_id);
    v_cat_serv := app.categoria_sistema(o.empresa_id, 'SERVICOS');
    v_cat_prod := app.categoria_sistema(o.empresa_id, 'VENDAS');
  end if;
  v_desc := 'OS nº ' || o.numero || ' — ' || o.cliente_nome;

  if v_forma = 'a_receber' then
    if v_venc is null or v_venc < v_hoje then
      raise exception 'Informe o vencimento combinado (hoje ou depois).';
    end if;
  else
    v_venc := null;
    select id into v_sessao from public.caixa_sessoes
     where empresa_id = o.empresa_id and (operador_id = auth.uid() or app.caixa_unico(empresa_id)) and status = 'aberto'
     order by (operador_id = auth.uid()) desc, aberto_em desc limit 1;
    if v_sessao is null then
      raise exception 'Abra o seu caixa na Loja para receber (ou deixe "a receber").';
    end if;
    v_conta := coalesce(v_fp.conta_financeira_id, case v_forma
      when 'pix' then v_cfg.conta_pix_id
      when 'transferencia' then v_cfg.conta_pix_id
      when 'cartao_debito' then v_cfg.conta_cartao_id
      when 'cartao_credito' then v_cfg.conta_cartao_id
      else v_cfg.conta_dinheiro_id
    end);
    if v_conta is null then
      raise exception 'Configure a conta que recebe este pagamento nas configurações da Loja (contas do caixa, do PIX e da maquininha).';
    end if;
  end if;

  -- Um título para os serviços e outro para os produtos (cada um na sua conta do plano)
  for parte in
    select 'serv' as k, v_serv as valor, v_cat_serv as cat, case when v_partes then ' — serviços' else '' end as sufixo where v_serv > 0
    union all
    select 'prod', v_prod, v_cat_prod, case when v_partes then ' — produtos' else '' end where v_prod > 0
  loop
    if v_forma = 'a_receber' then
      insert into public.lancamentos (
        empresa_id, tipo, descricao, categoria_id, data_competencia, data_vencimento, valor_previsto, origem, origem_referencia, numero_documento
      ) values (
        o.empresa_id, 'receber', left(v_desc || parte.sufixo || ' (a receber)', 300), parte.cat, v_hoje, v_venc, parte.valor, 'os', o.id::text, 'OS ' || o.numero
      ) returning id into v_id;
    else
      insert into public.lancamentos (
        empresa_id, tipo, descricao, categoria_id, conta_financeira_id, data_competencia, data_vencimento, valor_previsto, origem, origem_referencia, numero_documento
      ) values (
        o.empresa_id, 'receber', left(v_desc || parte.sufixo, 300), parte.cat, v_conta, v_hoje, v_hoje, parte.valor, 'os', o.id::text, 'OS ' || o.numero
      ) returning id into v_id;
      insert into public.baixas (empresa_id, lancamento_id, tipo, data_pagamento, conta_financeira_id, valor_principal, forma_pagamento, origem, observacao)
      values (o.empresa_id, v_id, 'receber', v_hoje, v_conta, parte.valor, case v_forma when 'outro' then 'outro' else v_forma end, 'os', left(v_desc || parte.sufixo, 300));
    end if;
    if parte.k = 'serv' then
      v_lanc_serv := v_id;
    else
      v_lanc_prod := v_id;
    end if;
  end loop;

  -- Taxa da maquininha sobre o recebimento inteiro (como antes)
  if v_forma <> 'a_receber' then
    if v_fp.maquininha_contrato_id is not null then
      v_taxa := app.forma_taxa(v_fp.maquininha_contrato_id, v_forma, coalesce(nullif(p_dados ->> 'parcelas', '')::int, 1), v_valor);
    end if;
    if v_taxa > 0 then
      v_taxa_lanc := app.lancar_taxa_cartao(o.empresa_id, v_conta, v_taxa, 'Taxa ' || v_fp.nome || ' — ' || v_desc, 'os', o.id::text, 'OS ' || o.numero, v_forma);
    end if;
  end if;

  insert into public.os_pagamentos (empresa_id, ordem_id, forma, valor, vencimento, sinal, sessao_id, lancamento_id, observacao,
                                    forma_pagamento_id, forma_nome, taxa, taxa_lancamento_id, lancamento_produtos_id, valor_produtos)
  values (o.empresa_id, o.id, v_forma, v_valor, v_venc, o.etapa in ('fila', 'execucao'), v_sessao, coalesce(v_lanc_serv, v_lanc_prod),
          nullif(left(trim(coalesce(p_dados ->> 'observacao', '')), 300), ''),
          v_fp.id, v_fp.nome, v_taxa, v_taxa_lanc, case when v_partes then v_lanc_prod end, v_prod)
  returning id into v_id;
  update public.os_ordens set
    valor_recebido = valor_recebido + case when v_forma = 'a_receber' then 0 else v_valor end,
    valor_a_receber = valor_a_receber + case when v_forma = 'a_receber' then v_valor else 0 end
  where id = o.id;
  perform app.os_evento(o.empresa_id, o.id, 'pagamento', null, null,
    case when v_forma = 'a_receber' then 'A receber R$ ' || to_char(v_valor, 'FM999G999G990D00') || ' até ' || to_char(v_venc, 'DD/MM/YYYY')
         else (case when o.etapa in ('fila', 'execucao') then 'Sinal' else 'Recebido' end) || ' R$ ' || to_char(v_valor, 'FM999G999G990D00') || ' (' || coalesce(v_fp.nome, app.os_rotulo_forma(v_forma)) || ')' end);
  return v_id;
end;
$$;

create or replace function public.os_pagamento_estornar(p_pagamento_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pg public.os_pagamentos;
  o public.os_ordens;
  v_sessao text;
  v_gerente boolean;
  v_lancs uuid[];
begin
  select * into pg from public.os_pagamentos where id = p_pagamento_id for update;
  if pg.id is null then
    raise exception 'Recebimento não encontrado.';
  end if;
  select * into o from public.os_ordens where id = pg.ordem_id for update;
  perform app.os_exigir(pg.empresa_id, 'os.operar');
  perform app.exigir_gestao(pg.empresa_id, 'gestao.vender');
  v_gerente := app.pode(pg.empresa_id, 'gestao.gerenciar');
  if pg.cancelado_em is not null then
    raise exception 'Este recebimento já foi estornado.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Explique o motivo do estorno.';
  end if;
  if pg.sessao_id is not null then
    select status into v_sessao from public.caixa_sessoes where id = pg.sessao_id;
  end if;
  if not v_gerente and (pg.registrado_por is distinct from auth.uid() or coalesce(v_sessao, 'fechado') <> 'aberto') then
    raise exception 'Só quem recebeu (com o caixa ainda aberto) ou o gerente da Loja estorna o recebimento.';
  end if;
  if v_sessao = 'fechado' and pg.forma = 'dinheiro' then
    raise exception 'O caixa deste recebimento já foi fechado. Faça a devolução pelo Financeiro.';
  end if;
  v_lancs := array_remove(array[pg.lancamento_id, pg.lancamento_produtos_id], null);
  if cardinality(v_lancs) > 0 then
    if exists (select 1 from public.baixas b where b.lancamento_id = any(v_lancs) and b.origem <> 'os') then
      raise exception 'Este recebimento já foi conciliado ou baixado no Financeiro. Desfaça antes de estornar.';
    end if;
    delete from public.baixas where lancamento_id = any(v_lancs) and origem = 'os';
    update public.lancamentos
       set situacao = 'cancelado', motivo_cancelamento = left('Recebimento da OS nº ' || o.numero || ' estornado: ' || trim(p_motivo), 500)
     where id = any(v_lancs) and situacao <> 'cancelado';
  end if;
  update public.os_pagamentos
     set cancelado_em = now(), cancelado_motivo = left(trim(p_motivo), 300), cancelado_por = auth.uid()
   where id = pg.id;
  update public.os_ordens set
    valor_recebido = greatest(valor_recebido - case when pg.forma = 'a_receber' then 0 else pg.valor end, 0),
    valor_a_receber = greatest(valor_a_receber - case when pg.forma = 'a_receber' then pg.valor else 0 end, 0)
  where id = o.id;
  perform app.os_evento(o.empresa_id, o.id, 'estorno', null, null,
    'Estornado R$ ' || to_char(pg.valor, 'FM999G999G990D00') || ' (' || app.os_rotulo_forma(pg.forma) || '): ' || left(trim(p_motivo), 200));
end;
$$;

-- ------------------------------------------------------------------ NF-e dos produtos ligada à OS
create or replace function public.os_vincular_nfe(p_id uuid, p_nfe_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.os_ordens;
begin
  select * into o from public.os_ordens where id = p_id;
  if o.id is null then
    raise exception 'Ordem de serviço não encontrada.';
  end if;
  perform app.exigir(o.empresa_id, 'nfe.emitir');
  if not exists (select 1 from public.nfe_emissoes where id = p_nfe_id and empresa_id = o.empresa_id) then
    raise exception 'Nota não encontrada.';
  end if;
  update public.os_ordens set nfe_emissao_id = p_nfe_id where id = o.id;
  perform app.os_evento(o.empresa_id, o.id, 'nfe', null, null, 'NF-e dos produtos emitida');
end;
$$;
revoke all on function public.os_vincular_nfe(uuid, uuid) from public, anon;
grant execute on function public.os_vincular_nfe(uuid, uuid) to authenticated;

-- ------------------------------------------------------------------ catálogo para a OS (sem custo)
-- Quem opera as OS escolhe os produtos do estoque mesmo sem vender no caixa.
create or replace function public.os_produtos_catalogo(p_empresa_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.os_exigir(p_empresa_id, 'os.operar');
  if not exists (select 1 from public.gestao_config where empresa_id = p_empresa_id and ativa) then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'codigo', p.codigo, 'descricao', p.descricao, 'unidade', p.unidade, 'gtin', p.gtin, 'grupo', p.grupo,
      'valor_unitario', p.valor_unitario, 'estoque_atual', p.estoque_atual, 'controla_estoque', p.controla_estoque,
      'espessura_cm', p.espessura_cm, 'largura_cm', p.largura_cm, 'comprimento_m', p.comprimento_m) order by p.descricao)
      from (select * from public.nfe_produtos
             where empresa_id = p_empresa_id and ativo and valor_unitario is not null
             order by descricao limit 5000) p), '[]'::jsonb);
end;
$$;
revoke all on function public.os_produtos_catalogo(uuid) from public, anon;
grant execute on function public.os_produtos_catalogo(uuid) to authenticated;
