-- Formas de pagamento da loja e taxa do cartão descontada na hora.
--
-- * A empresa cria as próprias formas de pagamento ("Pix Sicredi", "Pix
--   InfinitePay", "Crédito InfinitePay"...): cada uma diz em que conta do
--   Financeiro o dinheiro entra e, quando houver, qual maquininha (contrato com
--   as taxas, o mesmo da tela Maquininhas) cobra taxa.
-- * Venda no caixa e recebimento da ordem de serviço: a venda continua pelo
--   valor cheio (é o que vale para imposto e para o relatório de vendas). A
--   taxa da maquininha (pela modalidade e número de parcelas) entra sozinha como
--   despesa "Taxas de cartão" paga na mesma conta — o saldo da conta fica com o
--   valor líquido. Cancelar a venda (ou estornar o recebimento) desfaz a taxa.
-- * O dinheiro continua na conta do caixa (gaveta) das configurações da loja.

create table public.formas_pagamento (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 2 and 40),
  tipo text not null check (tipo in ('pix', 'cartao_debito', 'cartao_credito', 'outro')),
  conta_financeira_id uuid not null,
  maquininha_contrato_id uuid references public.maquininha_contratos(id) on delete set null,
  ativa boolean not null default true,
  ordem int not null default 0 check (ordem between 0 and 999),
  criado_por uuid references public.perfis(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint formas_pagamento_empresa_id_unico unique (empresa_id, id),
  constraint formas_pagamento_conta_fk foreign key (empresa_id, conta_financeira_id) references public.contas_financeiras (empresa_id, id)
);
create unique index formas_pagamento_nome_unico on public.formas_pagamento (empresa_id, lower(trim(nome))) where ativa;
create index formas_pagamento_empresa_idx on public.formas_pagamento (empresa_id, ordem) where ativa;
create trigger formas_pagamento_updated_at before update on public.formas_pagamento
  for each row execute function app.tg_updated_at();
alter table public.formas_pagamento enable row level security;
create policy formas_pagamento_leitura on public.formas_pagamento for select to authenticated
  using (empresa_id = any ((select app.empresas_com('gestao.vender'))::uuid[])
         or empresa_id = any ((select app.empresas_com('gestao.gerenciar'))::uuid[])
         or empresa_id = any ((select app.empresas_com('os.operar'))::uuid[]));
revoke all on public.formas_pagamento from anon, authenticated;
grant select on public.formas_pagamento to authenticated;

comment on table public.formas_pagamento is
  'Formas de pagamento da loja (ex.: Pix Sicredi, Crédito InfinitePay): conta que recebe e maquininha que cobra taxa. Escrita só pelas funções.';

-- O que foi usado em cada pagamento (nome na época e taxa descontada)
alter table public.venda_pagamentos
  add column forma_pagamento_id uuid references public.formas_pagamento(id) on delete set null,
  add column forma_nome text,
  add column taxa numeric(15,2) not null default 0 check (taxa >= 0);
alter table public.os_pagamentos
  add column forma_pagamento_id uuid references public.formas_pagamento(id) on delete set null,
  add column forma_nome text,
  add column taxa numeric(15,2) not null default 0 check (taxa >= 0),
  add column taxa_lancamento_id uuid references public.lancamentos(id) on delete set null;

-- ------------------------------------------------------------------ taxa
-- Taxa da maquininha para a modalidade (débito, crédito à vista, parcelado
-- pelo número de parcelas, Pix): a linha geral (sem bandeira) do contrato
-- ativo e vigente. Sem taxa cadastrada para a modalidade, devolve 0.
create or replace function app.forma_taxa(p_contrato uuid, p_tipo text, p_parcelas int, p_valor numeric)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select least(p_valor, round(p_valor * t.taxa_percentual / 100 + t.tarifa_fixa, 2))
      from public.maquininha_taxas t
      join public.maquininha_contratos c on c.id = t.contrato_id
     where t.contrato_id = p_contrato
       and c.ativo
       and c.vigencia_inicio <= app.hoje()
       and (c.vigencia_fim is null or c.vigencia_fim >= app.hoje())
       and t.modalidade = case p_tipo
             when 'cartao_debito' then 'debito'
             when 'pix' then 'pix'
             when 'cartao_credito' then case when coalesce(p_parcelas, 1) <= 1 then 'credito_vista' else 'credito_parcelado' end
           end
       and coalesce(p_parcelas, 1) between t.parcelas_de and t.parcelas_ate
     order by (t.bandeira is null) desc, (t.parcelas_ate - t.parcelas_de), t.taxa_percentual
     limit 1
  ), 0);
$$;

-- Lança a taxa como despesa "Taxas de cartão" já paga na conta da forma de pagamento
create or replace function app.lancar_taxa_cartao(p_empresa_id uuid, p_conta uuid, p_valor numeric, p_descricao text,
  p_origem text, p_referencia text, p_numero text, p_forma text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cat uuid := app.categoria_sistema(p_empresa_id, 'TAXAS_CARTAO');
  v_lanc uuid;
begin
  if v_cat is null then
    perform app.criar_plano_contas_padrao(p_empresa_id);
    v_cat := app.categoria_sistema(p_empresa_id, 'TAXAS_CARTAO');
  end if;
  insert into public.lancamentos (
    empresa_id, tipo, descricao, categoria_id, conta_financeira_id, data_competencia, data_vencimento, valor_previsto,
    origem, origem_referencia, numero_documento
  ) values (
    p_empresa_id, 'pagar', left(p_descricao, 300), v_cat, p_conta, app.hoje(), app.hoje(), p_valor, p_origem, p_referencia, p_numero
  ) returning id into v_lanc;
  insert into public.baixas (empresa_id, lancamento_id, tipo, data_pagamento, conta_financeira_id, valor_principal, forma_pagamento, origem, observacao)
  values (p_empresa_id, v_lanc, 'pagar', app.hoje(), p_conta, p_valor,
          case when p_forma in ('pix', 'cartao_debito', 'cartao_credito') then p_forma else 'outro' end, p_origem, left(p_descricao, 300));
  return v_lanc;
end;
$$;

-- ------------------------------------------------------------------ formas padrão
-- Ao ligar a loja (e para quem já usa): Pix, Cartão de débito e Cartão de
-- crédito nas contas do PIX e da maquininha das configurações.
create or replace function app.formas_pagamento_padrao(p_empresa_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg public.gestao_config;
begin
  select * into v_cfg from public.gestao_config where empresa_id = p_empresa_id;
  if v_cfg.empresa_id is null or not v_cfg.ativa or v_cfg.modalidade = 'notas'
     or exists (select 1 from public.formas_pagamento where empresa_id = p_empresa_id) then
    return;
  end if;
  if v_cfg.conta_pix_id is not null then
    insert into public.formas_pagamento (empresa_id, nome, tipo, conta_financeira_id, ordem)
    values (p_empresa_id, 'Pix', 'pix', v_cfg.conta_pix_id, 10);
  end if;
  if v_cfg.conta_cartao_id is not null then
    insert into public.formas_pagamento (empresa_id, nome, tipo, conta_financeira_id, ordem)
    values (p_empresa_id, 'Cartão de débito', 'cartao_debito', v_cfg.conta_cartao_id, 20),
           (p_empresa_id, 'Cartão de crédito', 'cartao_credito', v_cfg.conta_cartao_id, 30);
  end if;
end;
$$;

create or replace function app.tg_gestao_config_formas()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.ativa then
    perform app.formas_pagamento_padrao(new.empresa_id);
  end if;
  return null;
end;
$$;
create trigger gestao_config_formas after insert or update of ativa, conta_pix_id, conta_cartao_id on public.gestao_config
  for each row execute function app.tg_gestao_config_formas();

do $$
declare
  r record;
begin
  for r in select empresa_id from public.gestao_config where ativa loop
    perform app.formas_pagamento_padrao(r.empresa_id);
  end loop;
end;
$$;

-- ------------------------------------------------------------------ cadastro
-- Criar ou alterar uma forma de pagamento (quem gerencia a loja)
create or replace function public.formas_pagamento_salvar(p_empresa_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := nullif(p_dados ->> 'id', '')::uuid;
  v_nome text := trim(coalesce(p_dados ->> 'nome', ''));
  v_tipo text := p_dados ->> 'tipo';
  v_conta uuid := nullif(p_dados ->> 'conta_financeira_id', '')::uuid;
  v_contrato uuid := nullif(p_dados ->> 'maquininha_contrato_id', '')::uuid;
  v_ordem int := coalesce(nullif(p_dados ->> 'ordem', '')::int, 100);
  v_atual public.formas_pagamento;
begin
  perform app.exigir_gestao(p_empresa_id, 'gestao.gerenciar');
  if v_id is not null then
    select * into v_atual from public.formas_pagamento where id = v_id and empresa_id = p_empresa_id for update;
    if v_atual.id is null then
      raise exception 'Forma de pagamento não encontrada.';
    end if;
  end if;
  if length(v_nome) < 2 or length(v_nome) > 40 then
    raise exception 'Informe o nome da forma de pagamento (de 2 a 40 letras).';
  end if;
  if v_tipo is null or v_tipo not in ('pix', 'cartao_debito', 'cartao_credito', 'outro') then
    raise exception 'Escolha o tipo: Pix, cartão de débito, cartão de crédito ou outro.';
  end if;
  if v_conta is null or not exists (select 1 from public.contas_financeiras where id = v_conta and empresa_id = p_empresa_id and ativa) then
    raise exception 'Escolha a conta do Financeiro que recebe este pagamento.';
  end if;
  if v_conta = (select conta_dinheiro_id from public.gestao_config where empresa_id = p_empresa_id) then
    raise exception 'A conta do dinheiro (caixa) é só para o dinheiro. Escolha a conta do banco ou da maquininha.';
  end if;
  if v_contrato is not null then
    if v_tipo = 'outro' then
      raise exception 'A maquininha (taxa) vale só para Pix e cartão.';
    end if;
    if not exists (select 1 from public.maquininha_contratos where id = v_contrato and empresa_id = p_empresa_id and ativo) then
      raise exception 'Maquininha não encontrada ou desativada.';
    end if;
  end if;
  if exists (select 1 from public.formas_pagamento
              where empresa_id = p_empresa_id and ativa and lower(trim(nome)) = lower(v_nome) and id is distinct from v_id) then
    raise exception 'Já existe uma forma de pagamento com o nome "%".', v_nome;
  end if;
  if v_id is null then
    insert into public.formas_pagamento (empresa_id, nome, tipo, conta_financeira_id, maquininha_contrato_id, ordem)
    values (p_empresa_id, v_nome, v_tipo, v_conta, v_contrato, least(greatest(v_ordem, 0), 999))
    returning id into v_id;
  else
    update public.formas_pagamento
       set nome = v_nome, tipo = v_tipo, conta_financeira_id = v_conta, maquininha_contrato_id = v_contrato,
           ordem = least(greatest(v_ordem, 0), 999), ativa = true
     where id = v_id;
  end if;
  perform app.registrar_auditoria('forma_pagamento_salvar', 'formas_pagamento', v_id::text, null,
    jsonb_build_object('nome', v_nome, 'tipo', v_tipo, 'conta', v_conta, 'maquininha', v_contrato));
  return v_id;
end;
$$;

-- Desativar (some do caixa; o histórico continua) ou reativar
create or replace function public.formas_pagamento_situacao(p_id uuid, p_ativa boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.formas_pagamento;
begin
  select * into v from public.formas_pagamento where id = p_id for update;
  if v.id is null then
    raise exception 'Forma de pagamento não encontrada.';
  end if;
  perform app.exigir_gestao(v.empresa_id, 'gestao.gerenciar');
  if p_ativa and exists (select 1 from public.formas_pagamento
                          where empresa_id = v.empresa_id and ativa and lower(trim(nome)) = lower(trim(v.nome)) and id <> v.id) then
    raise exception 'Já existe outra forma de pagamento ativa com este nome.';
  end if;
  update public.formas_pagamento set ativa = coalesce(p_ativa, false) where id = v.id;
  perform app.registrar_auditoria(case when p_ativa then 'forma_pagamento_reativar' else 'forma_pagamento_desativar' end,
    'formas_pagamento', v.id::text, null, null);
end;
$$;

-- Maquininhas (contratos com taxas) para escolher na forma de pagamento
create or replace function public.formas_pagamento_maquininhas(p_empresa_id uuid)
returns table (id uuid, nome text, taxas jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.exigir_gestao(p_empresa_id, 'gestao.gerenciar');
  return query
    select c.id,
           coalesce(nullif(trim(c.apelido), ''), c.adquirente_nome)::text,
           coalesce((
             select jsonb_agg(jsonb_build_object('modalidade', t.modalidade, 'bandeira', t.bandeira, 'parcelas_de', t.parcelas_de,
                                                 'parcelas_ate', t.parcelas_ate, 'taxa_percentual', t.taxa_percentual, 'tarifa_fixa', t.tarifa_fixa)
                              order by t.modalidade, t.parcelas_de, t.bandeira nulls first)
               from public.maquininha_taxas t where t.contrato_id = c.id
           ), '[]'::jsonb)
      from public.maquininha_contratos c
     where c.empresa_id = p_empresa_id and c.ativo
     order by 2;
end;
$$;

-- Estornar o recebimento da OS desfaz também a taxa da maquininha
create or replace function app.tg_os_pagamento_taxa_estorno()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.cancelado_em is not null and old.cancelado_em is null and new.taxa_lancamento_id is not null then
    delete from public.baixas where lancamento_id = new.taxa_lancamento_id and origem = 'os';
    update public.lancamentos
       set situacao = 'cancelado', motivo_cancelamento = left('Recebimento da OS estornado: ' || coalesce(new.cancelado_motivo, ''), 500)
     where id = new.taxa_lancamento_id and situacao <> 'cancelado'
       and not exists (select 1 from public.baixas b where b.lancamento_id = new.taxa_lancamento_id);
  end if;
  return null;
end;
$$;
create trigger os_pagamentos_taxa_estorno after update of cancelado_em on public.os_pagamentos
  for each row execute function app.tg_os_pagamento_taxa_estorno();

-- Venda no caixa: forma de pagamento da loja (conta e taxa da maquininha)
CREATE OR REPLACE FUNCTION public.gestao_venda_finalizar(p_empresa_id uuid, p_dados jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_cfg public.gestao_config;
  v_sessao public.caixa_sessoes;
  v_gerente boolean;
  v_calc jsonb;
  v_subtotal numeric;
  v_desconto numeric := coalesce(nullif(p_dados ->> 'desconto', '')::numeric, 0);
  v_frete numeric := coalesce(nullif(p_dados ->> 'frete', '')::numeric, 0);
  v_total numeric;
  v_pag jsonb;
  v_forma text;
  v_valor numeric;
  v_recebido numeric;
  v_parc int;
  v_venc date;
  v_interv int;
  v_soma numeric := 0;
  v_troco numeric := 0;
  v_cli public.contrapartes;
  v_orc public.vendas;
  v_id uuid;
  v_numero bigint;
  v_hoje date := app.hoje();
  it jsonb;
  v_ordem int := 0;
  v_cat uuid;
  v_conta uuid;
  v_lanc uuid;
  v_lancs uuid[];
  v_desc text;
  v_valor_parc numeric;
  i int;
  v_doc text := nullif(p_dados ->> 'documento_fiscal', '');
  v_docs jsonb;
  v_fp public.formas_pagamento;
  v_tipos text[] := '{}';
  v_taxa numeric;
  v_taxa_lanc uuid;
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

  -- Pagamentos: a soma precisa fechar com o total (o troco só existe no dinheiro)
  if jsonb_typeof(p_dados -> 'pagamentos') <> 'array' or jsonb_array_length(p_dados -> 'pagamentos') = 0 then
    raise exception 'Informe a forma de pagamento.';
  end if;
  if jsonb_array_length(p_dados -> 'pagamentos') > 6 then
    raise exception 'No máximo 6 formas de pagamento por venda.';
  end if;
  for v_pag in select * from jsonb_array_elements(p_dados -> 'pagamentos') loop
    v_forma := v_pag ->> 'forma';
    v_valor := nullif(v_pag ->> 'valor', '')::numeric;
    -- Forma de pagamento da loja (Pix Sicredi, Crédito InfinitePay...): o tipo vem do cadastro
    if nullif(v_pag ->> 'forma_pagamento_id', '') is not null then
      select * into v_fp from public.formas_pagamento
       where id = (v_pag ->> 'forma_pagamento_id')::uuid and empresa_id = p_empresa_id and ativa;
      if v_fp.id is null then
        raise exception 'Forma de pagamento não encontrada ou desativada. Atualize a tela do caixa.';
      end if;
      v_forma := v_fp.tipo;
    end if;
    v_tipos := v_tipos || v_forma;
    if v_forma not in ('dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'a_prazo', 'outro') then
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
      if not v_cfg.permitir_venda_prazo then
        raise exception 'A venda a prazo está desligada nas configurações da loja.';
      end if;
      if v_cli.id is null then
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
  if v_soma <> v_total then
    raise exception 'A soma dos pagamentos (R$ %) é diferente do total da venda (R$ %).',
      to_char(v_soma, 'FM999G999G990D00'), to_char(v_total, 'FM999G999G990D00');
  end if;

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

  for it in select * from jsonb_array_elements(v_calc -> 'itens') loop
    v_ordem := v_ordem + 1;
    insert into public.venda_itens (
      empresa_id, venda_id, ordem, produto_id, codigo, descricao, unidade, pecas, comprimento_m, quantidade,
      preco_tabela, preco_unitario, desconto, total, custo_unitario
    ) values (
      p_empresa_id, v_id, v_ordem, (it ->> 'produto_id')::uuid, it ->> 'codigo', it ->> 'descricao', it ->> 'unidade',
      nullif(it ->> 'pecas', '')::numeric, nullif(it ->> 'comprimento_m', '')::numeric, (it ->> 'quantidade')::numeric,
      nullif(it ->> 'preco_tabela', '')::numeric, (it ->> 'preco_unitario')::numeric, (it ->> 'desconto')::numeric,
      (it ->> 'total')::numeric, nullif(it ->> 'custo_unitario', '')::numeric
    );
    perform app.estoque_movimentar(p_empresa_id, (it ->> 'produto_id')::uuid, 'venda', -((it ->> 'quantidade')::numeric), null,
      v_id, null, 'Venda nº ' || v_numero, v_cfg.permitir_estoque_negativo);
  end loop;

  -- Financeiro: um lançamento a receber por forma de pagamento (a prazo: um por parcela)
  v_cat := app.categoria_sistema(p_empresa_id, 'VENDAS');
  if v_cat is null then
    perform app.criar_plano_contas_padrao(p_empresa_id);
    v_cat := app.categoria_sistema(p_empresa_id, 'VENDAS');
  end if;
  v_desc := 'Venda nº ' || v_numero || coalesce(' — ' || coalesce(v_cli.nome, nullif(trim(p_dados ->> 'cliente_nome'), '')), '');
  for v_pag in select * from jsonb_array_elements(p_dados -> 'pagamentos') loop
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
          v_cat, v_cli.id, v_hoje, v_venc + (i - 1) * v_interv, v_valor_parc,
          'venda', v_id::text, case when v_parc > 1 then i end, case when v_parc > 1 then v_parc end, v_numero::text
        ) returning id into v_lanc;
        v_lancs := v_lancs || v_lanc;
      end loop;
    else
      v_conta := coalesce(v_fp.conta_financeira_id, case v_forma
        when 'pix' then v_cfg.conta_pix_id
        when 'cartao_debito' then v_cfg.conta_cartao_id
        when 'cartao_credito' then v_cfg.conta_cartao_id
        else v_cfg.conta_dinheiro_id
      end);
      if v_conta is null then
        raise exception 'Configure a conta que recebe este pagamento nas configurações da loja.';
      end if;
      insert into public.lancamentos (
        empresa_id, tipo, descricao, categoria_id, contraparte_id, conta_financeira_id, data_competencia, data_vencimento,
        valor_previsto, origem, origem_referencia, numero_documento
      ) values (
        p_empresa_id, 'receber', v_desc, v_cat, v_cli.id, v_conta, v_hoje, v_hoje, v_valor, 'venda', v_id::text, v_numero::text
      ) returning id into v_lanc;
      insert into public.baixas (empresa_id, lancamento_id, tipo, data_pagamento, conta_financeira_id, valor_principal, forma_pagamento, origem, observacao)
      values (p_empresa_id, v_lanc, 'receber', v_hoje, v_conta, v_valor, case v_forma when 'outro' then 'outro' else v_forma end, 'venda', v_desc);
      v_lancs := array[v_lanc];
      -- Taxa da maquininha: despesa já paga na mesma conta (o saldo fica com o líquido)
      if v_fp.maquininha_contrato_id is not null then
        v_taxa := app.forma_taxa(v_fp.maquininha_contrato_id, v_forma, coalesce(nullif(v_pag ->> 'parcelas', '')::int, 1), v_valor);
      end if;
      if v_taxa > 0 then
        v_taxa_lanc := app.lancar_taxa_cartao(p_empresa_id, v_conta, v_taxa, 'Taxa ' || v_fp.nome || ' — ' || v_desc, 'venda', v_id::text, v_numero::text, v_forma);
        v_lancs := v_lancs || v_taxa_lanc;
      end if;
    end if;
    insert into public.venda_pagamentos (empresa_id, venda_id, forma, valor, valor_recebido, parcelas, primeiro_vencimento, intervalo_dias, lancamentos,
                                         forma_pagamento_id, forma_nome, taxa)
    values (
      p_empresa_id, v_id, v_forma, v_valor,
      case when v_forma = 'dinheiro' then coalesce(nullif(v_pag ->> 'valor_recebido', '')::numeric, v_valor) end,
      case when v_forma in ('a_prazo', 'cartao_credito') then coalesce(nullif(v_pag ->> 'parcelas', '')::int, 1) else 1 end,
      case when v_forma = 'a_prazo' then (v_pag ->> 'primeiro_vencimento')::date end,
      case when v_forma = 'a_prazo' then coalesce(nullif(v_pag ->> 'intervalo_dias', '')::int, 30) end,
      v_lancs, v_fp.id, v_fp.nome, coalesce(v_taxa, 0)
    );
  end loop;

  return jsonb_build_object('id', v_id, 'numero', v_numero, 'total', v_total, 'troco', v_troco);
end;
$function$;

-- Recebimento da ordem de serviço: forma de pagamento da loja (conta e taxa da maquininha)
CREATE OR REPLACE FUNCTION public.os_pagamento_registrar(p_ordem_id uuid, p_dados jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  o public.os_ordens;
  v_cfg public.gestao_config;
  v_forma text := p_dados ->> 'forma';
  v_valor numeric;
  v_venc date := nullif(p_dados ->> 'vencimento', '')::date;
  v_hoje date := app.hoje();
  v_saldo numeric;
  v_sessao uuid;
  v_cat uuid;
  v_conta uuid;
  v_lanc uuid;
  v_id uuid;
  v_desc text;
  v_fp public.formas_pagamento;
  v_taxa numeric := 0;
  v_taxa_lanc uuid;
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
  -- Forma de pagamento da loja (Pix Sicredi, Crédito InfinitePay...): o tipo vem do cadastro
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

  select * into v_cfg from public.gestao_config where empresa_id = o.empresa_id;
  v_cat := app.categoria_sistema(o.empresa_id, 'SERVICOS');
  if v_cat is null then
    perform app.criar_plano_contas_padrao(o.empresa_id);
    v_cat := app.categoria_sistema(o.empresa_id, 'SERVICOS');
  end if;
  v_desc := 'OS nº ' || o.numero || ' — ' || o.cliente_nome;

  if v_forma = 'a_receber' then
    if v_venc is null or v_venc < v_hoje then
      raise exception 'Informe o vencimento combinado (hoje ou depois).';
    end if;
    insert into public.lancamentos (
      empresa_id, tipo, descricao, categoria_id, data_competencia, data_vencimento, valor_previsto, origem, origem_referencia, numero_documento
    ) values (
      o.empresa_id, 'receber', left(v_desc || ' (a receber)', 300), v_cat, v_hoje, v_venc, v_valor, 'os', o.id::text, 'OS ' || o.numero
    ) returning id into v_lanc;
  else
    v_venc := null;
    select id into v_sessao from public.caixa_sessoes
     where empresa_id = o.empresa_id and operador_id = auth.uid() and status = 'aberto'
     order by aberto_em desc limit 1;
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
    insert into public.lancamentos (
      empresa_id, tipo, descricao, categoria_id, conta_financeira_id, data_competencia, data_vencimento, valor_previsto, origem, origem_referencia, numero_documento
    ) values (
      o.empresa_id, 'receber', left(v_desc, 300), v_cat, v_conta, v_hoje, v_hoje, v_valor, 'os', o.id::text, 'OS ' || o.numero
    ) returning id into v_lanc;
    insert into public.baixas (empresa_id, lancamento_id, tipo, data_pagamento, conta_financeira_id, valor_principal, forma_pagamento, origem, observacao)
    values (o.empresa_id, v_lanc, 'receber', v_hoje, v_conta, v_valor, case v_forma when 'outro' then 'outro' else v_forma end, 'os', left(v_desc, 300));
    -- Taxa da maquininha: despesa já paga na mesma conta (o saldo fica com o líquido)
    if v_fp.maquininha_contrato_id is not null then
      v_taxa := app.forma_taxa(v_fp.maquininha_contrato_id, v_forma, coalesce(nullif(p_dados ->> 'parcelas', '')::int, 1), v_valor);
    end if;
    if v_taxa > 0 then
      v_taxa_lanc := app.lancar_taxa_cartao(o.empresa_id, v_conta, v_taxa, 'Taxa ' || v_fp.nome || ' — ' || v_desc, 'os', o.id::text, 'OS ' || o.numero, v_forma);
    end if;
  end if;

  insert into public.os_pagamentos (empresa_id, ordem_id, forma, valor, vencimento, sinal, sessao_id, lancamento_id, observacao,
                                    forma_pagamento_id, forma_nome, taxa, taxa_lancamento_id)
  values (o.empresa_id, o.id, v_forma, v_valor, v_venc, o.etapa in ('fila', 'execucao'), v_sessao, v_lanc,
          nullif(left(trim(coalesce(p_dados ->> 'observacao', '')), 300), ''),
          v_fp.id, v_fp.nome, v_taxa, v_taxa_lanc)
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
$function$;

-- Resumo do caixa: também por forma de pagamento da loja, com as taxas
CREATE OR REPLACE FUNCTION app.caixa_resumo(p_sessao_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with s as (
    select * from public.caixa_sessoes where id = p_sessao_id
  ), v as (
    select * from public.vendas where sessao_id = p_sessao_id and tipo = 'venda'
  ), pg as (
    select p.forma, sum(p.valor) as valor, count(distinct p.venda_id) as vendas
      from public.venda_pagamentos p join v on v.id = p.venda_id and v.status = 'concluida'
     group by p.forma
  ), h as (
    select forma, sum(valor) as valor, count(*) as quantidade
      from (
        select forma, valor from public.hotel_pagamentos where sessao_id = p_sessao_id and cancelado_em is null
        union all
        select forma, total from public.hotel_extras_recibos where sessao_id = p_sessao_id and cancelado_em is null
      ) t
     group by forma
  ), cl as (
    select forma, sum(valor) as valor, count(*) as quantidade
      from public.vet_pagamentos where sessao_id = p_sessao_id and cancelado_em is null
     group by forma
  ), os as (
    select forma, sum(valor) as valor, count(*) as quantidade
      from public.os_pagamentos where sessao_id = p_sessao_id and cancelado_em is null
     group by forma
  ), fn as (
    -- Por forma de pagamento da loja (nome), com a taxa da maquininha: vendas e ordens de serviço
    select coalesce(forma_nome, case forma when 'dinheiro' then 'Dinheiro' when 'pix' then 'Pix' when 'cartao_debito' then 'Cartão de débito'
                     when 'cartao_credito' then 'Cartão de crédito' when 'a_prazo' then 'A prazo' when 'transferencia' then 'Transferência'
                     when 'a_receber' then 'A receber' else 'Outro' end) as nome,
           min(forma) as tipo, sum(valor) as valor, sum(taxa) as taxa, count(*) as quantidade
      from (
        select p.forma, p.forma_nome, p.valor, p.taxa
          from public.venda_pagamentos p join v on v.id = p.venda_id and v.status = 'concluida'
        union all
        select forma, forma_nome, valor, taxa from public.os_pagamentos where sessao_id = p_sessao_id and cancelado_em is null
      ) t
     group by 1
  ), m as (
    select coalesce(sum(valor) filter (where tipo = 'sangria'), 0) as sangrias,
           coalesce(sum(valor) filter (where tipo = 'suprimento'), 0) as suprimentos,
           count(*) filter (where tipo = 'sangria') as qtd_sangrias,
           count(*) filter (where tipo = 'suprimento') as qtd_suprimentos
      from public.caixa_movimentos where sessao_id = p_sessao_id
  )
  select jsonb_build_object(
    'abertura', s.valor_abertura,
    'vendas_quantidade', (select count(*) from v where status = 'concluida'),
    'vendas_total', (select coalesce(sum(total), 0) from v where status = 'concluida'),
    'descontos', (select coalesce(sum(desconto), 0) from v where status = 'concluida'),
    'troco', (select coalesce(sum(troco), 0) from v where status = 'concluida'),
    'canceladas_quantidade', (select count(*) from v where status = 'cancelada'),
    'canceladas_total', (select coalesce(sum(total), 0) from v where status = 'cancelada'),
    'por_forma', coalesce((select jsonb_object_agg(forma, jsonb_build_object('valor', valor, 'vendas', vendas)) from pg), '{}'::jsonb),
    'hotel_quantidade', (select coalesce(sum(quantidade), 0) from h),
    'hotel_total', (select coalesce(sum(valor), 0) from h),
    'hotel_por_forma', coalesce((select jsonb_object_agg(forma, jsonb_build_object('valor', valor, 'quantidade', quantidade)) from h), '{}'::jsonb),
    'clinica_quantidade', (select coalesce(sum(quantidade), 0) from cl),
    'clinica_total', (select coalesce(sum(valor), 0) from cl),
    'clinica_por_forma', coalesce((select jsonb_object_agg(forma, jsonb_build_object('valor', valor, 'quantidade', quantidade)) from cl), '{}'::jsonb),
    'os_quantidade', (select coalesce(sum(quantidade), 0) from os),
    'os_total', (select coalesce(sum(valor), 0) from os),
    'os_por_forma', coalesce((select jsonb_object_agg(forma, jsonb_build_object('valor', valor, 'quantidade', quantidade)) from os), '{}'::jsonb),
    'por_forma_pagamento', coalesce((select jsonb_agg(jsonb_build_object('nome', nome, 'tipo', tipo, 'valor', valor, 'taxa', taxa, 'quantidade', quantidade)
                                                order by valor desc) from fn), '[]'::jsonb),
    'taxas_total', (select coalesce(sum(taxa), 0) from fn),
    'sangrias', m.sangrias,
    'suprimentos', m.suprimentos,
    'qtd_sangrias', m.qtd_sangrias,
    'qtd_suprimentos', m.qtd_suprimentos,
    'dinheiro_esperado', s.valor_abertura + coalesce((select valor from pg where forma = 'dinheiro'), 0)
      + coalesce((select valor from h where forma = 'dinheiro'), 0) + coalesce((select valor from cl where forma = 'dinheiro'), 0)
      + coalesce((select valor from os where forma = 'dinheiro'), 0)
      + m.suprimentos - m.sangrias
  )
  from s, m;
$function$;

-- ------------------------------------------------------------------ permissões
revoke all on function app.forma_taxa(uuid, text, int, numeric), app.lancar_taxa_cartao(uuid, uuid, numeric, text, text, text, text, text),
  app.formas_pagamento_padrao(uuid), app.tg_gestao_config_formas(), app.tg_os_pagamento_taxa_estorno() from public, anon, authenticated;
revoke all on function public.formas_pagamento_salvar(uuid, jsonb), public.formas_pagamento_situacao(uuid, boolean),
  public.formas_pagamento_maquininhas(uuid) from public, anon;
grant execute on function public.formas_pagamento_salvar(uuid, jsonb), public.formas_pagamento_situacao(uuid, boolean),
  public.formas_pagamento_maquininhas(uuid) to authenticated;

-- Formas de pagamento para o caixa e para receber a OS (quem vende): nome, tipo
-- e as taxas gerais da maquininha, para mostrar a taxa e o líquido na hora
create or replace function public.formas_pagamento_caixa(p_empresa_id uuid)
returns table (id uuid, nome text, tipo text, ordem int, taxas jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (app.pode(p_empresa_id, 'gestao.vender') or app.pode(p_empresa_id, 'os.operar') or app.pode(p_empresa_id, 'gestao.gerenciar')) then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  return query
    select f.id, f.nome, f.tipo, f.ordem,
           coalesce((
             select jsonb_agg(jsonb_build_object('modalidade', t.modalidade, 'parcelas_de', t.parcelas_de, 'parcelas_ate', t.parcelas_ate,
                                                 'taxa_percentual', t.taxa_percentual, 'tarifa_fixa', t.tarifa_fixa)
                              order by t.modalidade, t.parcelas_de)
               from public.maquininha_taxas t
               join public.maquininha_contratos c on c.id = t.contrato_id
              where t.contrato_id = f.maquininha_contrato_id and t.bandeira is null and c.ativo
                and c.vigencia_inicio <= app.hoje() and (c.vigencia_fim is null or c.vigencia_fim >= app.hoje())
           ), '[]'::jsonb)
      from public.formas_pagamento f
     where f.empresa_id = p_empresa_id and f.ativa
     order by f.ordem, f.nome;
end;
$$;
revoke all on function public.formas_pagamento_caixa(uuid) from public, anon;
grant execute on function public.formas_pagamento_caixa(uuid) to authenticated;
