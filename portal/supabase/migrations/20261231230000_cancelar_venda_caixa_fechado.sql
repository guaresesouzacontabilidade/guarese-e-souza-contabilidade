-- Cancelar uma venda cujo caixa já foi fechado, só com a senha do empresário
-- (titular da empresa). O fechamento daquele dia fica como foi conferido:
-- hoje os produtos voltam ao estoque, as parcelas a prazo em aberto são
-- canceladas e o que o cliente já pagou é devolvido com a data de hoje, na
-- conta "Devoluções e cancelamentos de vendas" (reduz a receita no DRE) — em
-- dinheiro, sai do caixa aberto agora (entra no fechamento dele).

-- -----------------------------------------------------------------------------
-- 1. Devolução em dinheiro no caixa do dia e marca na venda
-- -----------------------------------------------------------------------------
alter table public.caixa_movimentos drop constraint caixa_movimentos_tipo_check;
alter table public.caixa_movimentos add constraint caixa_movimentos_tipo_check check (tipo in ('sangria', 'suprimento', 'devolucao'));
alter table public.caixa_movimentos
  add column venda_id uuid references public.vendas (id) on delete set null,
  add column lancamento_id uuid references public.lancamentos (id) on delete set null;

alter table public.vendas
  add column cancelada_apos_fechamento boolean not null default false,
  add column devolucao_total numeric(15, 2) check (devolucao_total is null or devolucao_total >= 0);

-- -----------------------------------------------------------------------------
-- 2. Conta do plano para as devoluções (a "2.02" do plano padrão)
-- -----------------------------------------------------------------------------
create or replace function app.categoria_devolucoes(p_empresa_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := app.categoria_sistema(p_empresa_id, 'DEVOLUCOES');
  v_cod text;
begin
  if v_id is not null then
    return v_id;
  end if;
  select c.id into v_id from public.categorias_financeiras c
   where c.empresa_id = p_empresa_id and c.tipo = 'deducao_receita' and not c.sintetica and c.ativa
     and (c.codigo = '2.02' or app.descricao_comparavel(c.nome) like '%devolu%')
   order by (c.codigo = '2.02') desc, c.codigo
   limit 1;
  if v_id is null then
    select x into v_cod from unnest(array['2.02', '2.90', '2.91', '2.92', '2.93', '2.94', '2.95', '2.96', '2.97', '2.98', '2.99']) x
     where not exists (select 1 from public.categorias_financeiras c where c.empresa_id = p_empresa_id and c.codigo = x)
     limit 1;
    if v_cod is null then
      raise exception 'Crie no plano de contas a conta "Devoluções e cancelamentos de vendas" (dedução da receita).';
    end if;
    insert into public.categorias_financeiras (empresa_id, codigo, nome, tipo, sintetica, pai_id)
    values (p_empresa_id, v_cod, 'Devoluções e cancelamentos de vendas', 'deducao_receita', false,
            (select g.id from public.categorias_financeiras g
              where g.empresa_id = p_empresa_id and g.tipo = 'deducao_receita' and g.sintetica order by g.codigo limit 1))
    returning id into v_id;
  end if;
  update public.categorias_financeiras set codigo_sistema = 'DEVOLUCOES'
   where id = v_id and codigo_sistema is null
     and not exists (select 1 from public.categorias_financeiras o where o.empresa_id = p_empresa_id and o.codigo_sistema = 'DEVOLUCOES');
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Resumo do caixa: a devolução em dinheiro sai da gaveta
-- -----------------------------------------------------------------------------
create or replace function app.caixa_resumo(p_sessao_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
           coalesce(sum(valor) filter (where tipo = 'devolucao'), 0) as devolucoes,
           count(*) filter (where tipo = 'sangria') as qtd_sangrias,
           count(*) filter (where tipo = 'suprimento') as qtd_suprimentos,
           count(*) filter (where tipo = 'devolucao') as qtd_devolucoes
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
    'devolucoes', m.devolucoes,
    'qtd_sangrias', m.qtd_sangrias,
    'qtd_suprimentos', m.qtd_suprimentos,
    'qtd_devolucoes', m.qtd_devolucoes,
    'dinheiro_esperado', s.valor_abertura + coalesce((select valor from pg where forma = 'dinheiro'), 0)
      + coalesce((select valor from h where forma = 'dinheiro'), 0) + coalesce((select valor from cl where forma = 'dinheiro'), 0)
      + coalesce((select valor from os where forma = 'dinheiro'), 0)
      + m.suprimentos - m.sangrias - m.devolucoes
  )
  from s, m;
$$;

-- -----------------------------------------------------------------------------
-- 4. Quem autoriza: só o empresário (titular da empresa)
-- -----------------------------------------------------------------------------
create function public.loja_autorizadores_cancelamento_fechada(p_empresa_id uuid)
returns table (id uuid, nome text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.exigir_gestao(p_empresa_id, 'gestao.vender');
  return query
    select p.id, coalesce(nullif(trim(p.nome), ''), 'Sem nome')
      from public.empresa_membros m
      join public.perfis p on p.id = m.user_id
     where m.empresa_id = p_empresa_id and m.ativo and m.papel = 'cliente_titular'
     order by lower(p.nome);
end;
$$;
revoke all on function public.loja_autorizadores_cancelamento_fechada(uuid) from public, anon;
grant execute on function public.loja_autorizadores_cancelamento_fechada(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. Cancelar a venda de caixa fechado
-- -----------------------------------------------------------------------------
-- p_devolucoes: [{pagamento_id, modo: 'caixa' | 'conta', conta_id}] — como
-- devolver cada pagamento que já entrou. Responde {devolvido, cancelado_a_prazo,
-- comissao_lancada}.
create function public.gestao_venda_cancelar_fechada(p_venda_id uuid, p_motivo text, p_devolucoes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.vendas;
  v_sessao text;
  v_aut public.venda_cancelamento_autorizacoes;
  v_cfg public.gestao_config;
  v_cat uuid;
  v_hoje date := app.hoje();
  v_motivo text := left(trim(coalesce(p_motivo, '')), 500);
  p public.venda_pagamentos;
  l public.lancamentos;
  d jsonb;
  v_modo text;
  v_conta uuid;
  v_s public.caixa_sessoes;
  v_esperado numeric;
  v_recebido numeric;
  v_rotulo text;
  v_lanc uuid;
  v_devolvido numeric := 0;
  v_cancelado numeric := 0;
  it public.venda_itens;
  v_comissao boolean;
begin
  select * into v from public.vendas where id = p_venda_id for update;
  if v.id is null then
    raise exception 'Venda não encontrada.';
  end if;
  perform app.exigir_gestao(v.empresa_id, 'gestao.vender');
  if v.tipo <> 'venda' then
    raise exception 'Só vendas concluídas são canceladas assim.';
  end if;
  if v.status <> 'concluida' then
    raise exception 'Esta venda já está cancelada.';
  end if;
  if length(v_motivo) < 3 then
    raise exception 'Explique o motivo do cancelamento.';
  end if;
  select status into v_sessao from public.caixa_sessoes where id = v.sessao_id;
  if v_sessao = 'aberto' then
    raise exception 'O caixa desta venda ainda está aberto: use o cancelamento normal.';
  end if;

  -- Autorização do empresário (conferida pela senha, de uso único)
  select * into v_aut from public.venda_cancelamento_autorizacoes a
   where a.venda_id = v.id and a.solicitado_por = auth.uid() and a.usada_em is null and a.expira_em > now()
   order by a.criada_em desc
   limit 1
   for update;
  if v_aut.id is null then
    raise exception 'O cancelamento precisa da senha do empresário (titular da empresa).' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.empresa_membros m
     where m.empresa_id = v.empresa_id and m.user_id = v_aut.autorizado_por and m.ativo and m.papel = 'cliente_titular'
  ) then
    raise exception 'Só o empresário (titular da empresa) autoriza cancelar venda de caixa já fechado.' using errcode = '42501';
  end if;
  update public.venda_cancelamento_autorizacoes set usada_em = now() where id = v_aut.id;

  if v.nfe_emissao_id is not null and exists (
    select 1 from public.nfe_emissoes where id = v.nfe_emissao_id and situacao in ('na_fila', 'enviando', 'aguardando', 'autorizada', 'cancelando', 'falha')
  ) then
    raise exception 'Esta venda tem nota fiscal. Cancele a nota antes (passou do prazo? Fale com o escritório sobre a nota de devolução).';
  end if;

  select * into v_cfg from public.gestao_config where empresa_id = v.empresa_id;
  v_cat := app.categoria_devolucoes(v.empresa_id);

  for p in select * from public.venda_pagamentos where venda_id = v.id order by forma, id loop
    v_recebido := 0;
    v_rotulo := coalesce(p.forma_nome, case p.forma when 'dinheiro' then 'Dinheiro' when 'pix' then 'PIX' when 'cartao_debito' then 'Cartão de débito'
                  when 'cartao_credito' then 'Cartão de crédito' when 'a_prazo' then 'A prazo' else 'Outro' end);
    -- Só os recebimentos da venda (a taxa da maquininha já cobrada fica como está)
    for l in select * from public.lancamentos where id = any(p.lancamentos) and tipo = 'receber' and situacao <> 'cancelado' order by data_vencimento for update loop
      if l.valor_baixado = 0 then
        update public.lancamentos
           set situacao = 'cancelado', motivo_cancelamento = left('Venda nº ' || v.numero || ' cancelada: ' || v_motivo, 500)
         where id = l.id;
        v_cancelado := v_cancelado + l.valor_previsto;
      elsif l.valor_baixado < l.valor_previsto then
        raise exception 'A parcela "%" foi recebida só em parte. Acerte esse recebimento no Financeiro antes de cancelar.', l.descricao;
      else
        v_recebido := v_recebido + l.valor_previsto;
      end if;
    end loop;

    if v_recebido > 0 then
      select e into d from jsonb_array_elements(coalesce(p_devolucoes, '[]'::jsonb)) e where e ->> 'pagamento_id' = p.id::text limit 1;
      v_modo := d ->> 'modo';
      if v_modo = 'caixa' then
        select * into v_s from public.caixa_sessoes
         where empresa_id = v.empresa_id and status = 'aberto' and operador_id = auth.uid()
         order by aberto_em desc limit 1
         for update;
        if v_s.id is null then
          raise exception 'Abra o seu caixa para devolver em dinheiro, ou escolha devolver por uma conta.';
        end if;
        if v_cfg.conta_dinheiro_id is null then
          raise exception 'Configure a conta do dinheiro nas configurações da loja.';
        end if;
        v_esperado := (app.caixa_resumo(v_s.id) ->> 'dinheiro_esperado')::numeric;
        if v_recebido > v_esperado then
          raise exception 'Não há dinheiro suficiente na gaveta (R$ %) para devolver R$ %. Escolha devolver por uma conta.',
            to_char(v_esperado, 'FM999G999G990D00'), to_char(v_recebido, 'FM999G999G990D00');
        end if;
        v_conta := v_cfg.conta_dinheiro_id;
      elsif v_modo = 'conta' then
        select c.id into v_conta from public.contas_financeiras c
         where c.id = nullif(d ->> 'conta_id', '')::uuid and c.empresa_id = v.empresa_id and c.ativa and c.tipo <> 'cartao_credito';
        if v_conta is null then
          raise exception 'Escolha de qual conta sai a devolução de % (R$ %).', v_rotulo, to_char(v_recebido, 'FM999G999G990D00');
        end if;
      else
        raise exception 'Escolha como devolver % (R$ %).', v_rotulo, to_char(v_recebido, 'FM999G999G990D00');
      end if;

      insert into public.lancamentos (
        empresa_id, tipo, descricao, categoria_id, contraparte_id, conta_financeira_id, data_competencia, data_vencimento,
        valor_previsto, origem, origem_referencia, numero_documento, observacoes
      ) values (
        v.empresa_id, 'pagar',
        left('Devolução da venda nº ' || v.numero || coalesce(' — ' || nullif(trim(v.cliente_nome), ''), '') || ' (' || v_rotulo || ')', 300),
        v_cat, v.cliente_id, v_conta, v_hoje, v_hoje, v_recebido, 'venda', v.id::text, v.numero::text,
        left('Venda cancelada depois do fechamento do caixa: ' || v_motivo, 1000)
      ) returning id into v_lanc;
      insert into public.baixas (empresa_id, lancamento_id, tipo, data_pagamento, conta_financeira_id, valor_principal, forma_pagamento, origem, observacao)
      values (v.empresa_id, v_lanc, 'pagar', v_hoje, v_conta, v_recebido,
              case when v_modo = 'caixa' then 'dinheiro'
                   when p.forma in ('cartao_credito', 'cartao_debito', 'pix') then p.forma
                   else 'transferencia' end,
              'venda', left('Devolução da venda nº ' || v.numero, 300));
      if v_modo = 'caixa' then
        insert into public.caixa_movimentos (empresa_id, sessao_id, tipo, valor, motivo, venda_id, lancamento_id)
        values (v.empresa_id, v_s.id, 'devolucao', v_recebido, left('Devolução da venda nº ' || v.numero || ': ' || v_motivo, 300), v.id, v_lanc);
      end if;
      v_devolvido := v_devolvido + v_recebido;
    end if;
  end loop;

  for it in select * from public.venda_itens where venda_id = v.id order by ordem loop
    perform app.estoque_movimentar(v.empresa_id, it.produto_id, 'cancelamento_venda', it.quantidade, null, v.id, null,
      'Cancelamento da venda nº ' || v.numero || ' (caixa já fechado)', true);
  end loop;

  select c.lancamento_id is not null into v_comissao from public.venda_comissoes c where c.venda_id = v.id;

  update public.vendas
     set status = 'cancelada', cancelada_em = now(), cancelada_por = auth.uid(),
         cancelamento_autorizado_por = v_aut.autorizado_por, motivo_cancelamento = v_motivo,
         cancelada_apos_fechamento = true, devolucao_total = v_devolvido
   where id = v.id;

  perform app.registrar_auditoria('venda_cancelada_apos_fechamento', 'vendas', v.id::text, v.empresa_id,
    jsonb_build_object('numero', v.numero, 'devolvido', v_devolvido, 'cancelado_a_prazo', v_cancelado, 'autorizado_por', v_aut.autorizado_por));
  return jsonb_build_object('devolvido', v_devolvido, 'cancelado_a_prazo', v_cancelado, 'comissao_lancada', coalesce(v_comissao, false));
end;
$$;
revoke all on function public.gestao_venda_cancelar_fechada(uuid, text, jsonb) from public, anon;
grant execute on function public.gestao_venda_cancelar_fechada(uuid, text, jsonb) to authenticated;
revoke all on function app.categoria_devolucoes(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. O que a tela mostra antes de cancelar (quem vende não vê o Financeiro)
-- -----------------------------------------------------------------------------
create function public.gestao_venda_cancelamento_previa(p_venda_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.vendas;
begin
  select * into v from public.vendas where id = p_venda_id;
  if v.id is null then
    raise exception 'Venda não encontrada.';
  end if;
  perform app.exigir_gestao(v.empresa_id, 'gestao.vender');
  return jsonb_build_object(
    'pagamentos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id,
               'forma', p.forma,
               'nome', coalesce(p.forma_nome, case p.forma when 'dinheiro' then 'Dinheiro' when 'pix' then 'PIX' when 'cartao_debito' then 'Cartão de débito'
                         when 'cartao_credito' then 'Cartão de crédito' when 'a_prazo' then 'A prazo' else 'Outro' end)
                       || case when p.parcelas > 1 then ' ' || p.parcelas || 'x' else '' end,
               'recebido', coalesce((select sum(l.valor_previsto) from public.lancamentos l
                                      where l.id = any(p.lancamentos) and l.tipo = 'receber' and l.situacao <> 'cancelado' and l.valor_baixado >= l.valor_previsto), 0),
               'em_aberto', coalesce((select sum(l.valor_previsto) from public.lancamentos l
                                       where l.id = any(p.lancamentos) and l.tipo = 'receber' and l.situacao <> 'cancelado' and l.valor_baixado = 0), 0),
               'conta_id', (select coalesce(l.conta_financeira_id, (select b.conta_financeira_id from public.baixas b where b.lancamento_id = l.id order by b.created_at desc limit 1))
                              from public.lancamentos l where l.id = any(p.lancamentos) and l.tipo = 'receber' and l.valor_baixado > 0
                              order by l.data_vencimento limit 1)
             ) order by p.forma, p.id)
        from public.venda_pagamentos p where p.venda_id = v.id), '[]'::jsonb),
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object('descricao', i.descricao, 'quantidade', i.quantidade, 'unidade', i.unidade, 'estoque', coalesce(pr.controla_estoque, false))
                       order by i.ordem)
        from public.venda_itens i left join public.nfe_produtos pr on pr.id = i.produto_id
       where i.venda_id = v.id), '[]'::jsonb),
    'contas', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome) order by lower(c.nome))
        from public.contas_financeiras c where c.empresa_id = v.empresa_id and c.ativa and c.tipo <> 'cartao_credito'), '[]'::jsonb),
    'caixa_aberto', (
      select jsonb_build_object('nome', s.caixa_nome) from public.caixa_sessoes s
       where s.empresa_id = v.empresa_id and s.status = 'aberto' and s.operador_id = auth.uid()
       order by s.aberto_em desc limit 1)
  );
end;
$$;
revoke all on function public.gestao_venda_cancelamento_previa(uuid) from public, anon;
grant execute on function public.gestao_venda_cancelamento_previa(uuid) to authenticated;
