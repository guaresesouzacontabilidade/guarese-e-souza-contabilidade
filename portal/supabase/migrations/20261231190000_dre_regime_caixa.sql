-- DRE pelo regime de caixa: receitas e despesas pela data do pagamento (valor
-- principal das baixas), as receitas com a forma de recebimento e a marca de
-- "venda antiga" (venda de antes do mês do recebimento ou conta importada do
-- sistema anterior). Juros, multas, descontos e taxas seguem pela data do
-- pagamento e os ajustes no resultado pelo mês, como no regime de competência.
-- As duas funções rodam com o acesso de quem consulta (RLS das tabelas).

-- Forma de recebimento agrupada para a DRE (boleto, a prazo e crediário juntos; o resto em "outras")
create or replace function app.dre_grupo_forma(p_forma text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case lower(coalesce(trim(p_forma), ''))
           when 'dinheiro' then 'dinheiro'
           when 'pix' then 'pix'
           when 'cartao_debito' then 'cartao_debito'
           when 'debito' then 'cartao_debito'
           when 'cartao_credito' then 'cartao_credito'
           when 'credito' then 'cartao_credito'
           when 'boleto' then 'prazo'
           when 'a_prazo' then 'prazo'
           when 'duplicata' then 'prazo'
           when 'crediario' then 'prazo'
           when 'transferencia' then 'transferencia'
           when 'ted' then 'transferencia'
           when 'doc' then 'transferencia'
           when 'cheque' then 'cheque'
           else 'outras'
         end;
$$;

create or replace function public.relatorio_dre_linhas_caixa(
  p_empresa_id uuid, p_inicio date, p_fim date, p_centro_custo_id uuid default null, p_projeto_id uuid default null
)
returns table(mes date, origem text, categoria_id uuid, categoria_codigo text, categoria_nome text, tipo text, valor numeric, quantidade bigint,
              forma text, antiga boolean)
language sql
stable
set search_path = ''
as $$
  -- Recebimentos e pagamentos pela data do pagamento
  select date_trunc('month', b.data_pagamento)::date as mes,
         'baixa' as origem,
         c.id, c.codigo, c.nome, c.tipo,
         sum(b.valor_principal) as valor,
         count(*) as quantidade,
         case when c.tipo in ('receita_operacional', 'receita_financeira', 'outras_receitas')
              then app.dre_grupo_forma(b.forma_pagamento) end as forma,
         (c.tipo in ('receita_operacional', 'receita_financeira', 'outras_receitas')
          and (l.origem = 'importacao' or l.data_competencia < date_trunc('month', b.data_pagamento)::date)) as antiga
    from public.baixas b
    join public.lancamentos l on l.id = b.lancamento_id
    join public.categorias_financeiras c on c.id = l.categoria_id
   where b.empresa_id = p_empresa_id
     and b.data_pagamento between p_inicio and p_fim
     and l.status_revisao = 'confirmado'
     and l.situacao <> 'cancelado' and not l.fora_do_resultado
     and c.tipo in ('receita_operacional', 'deducao_receita', 'custo_mercadoria', 'custo_servico', 'despesa_operacional',
                    'receita_financeira', 'despesa_financeira', 'outras_receitas', 'outras_despesas', 'impostos_lucro')
     and (p_centro_custo_id is null or l.centro_custo_id = p_centro_custo_id)
     and (p_projeto_id is null or l.projeto_id = p_projeto_id)
   group by 1, 2, 3, 4, 5, 6, 9, 10
  union all
  -- Juros, multas, descontos e taxas das baixas (pela data do pagamento)
  select date_trunc('month', a.data_pagamento)::date,
         'ajuste_baixa',
         c.id, c.codigo, c.nome, c.tipo,
         sum(a.valor), count(*), null::text, false
    from (
      select b.empresa_id, b.data_pagamento, l.centro_custo_id, l.projeto_id,
             case
               when x.componente = 'juros' and b.tipo = 'receber' then 'JUROS_RECEBIDOS'
               when x.componente = 'juros' and b.tipo = 'pagar' then 'JUROS_PAGOS'
               when x.componente = 'desconto' and b.tipo = 'receber' then 'DESCONTOS_CONCEDIDOS'
               when x.componente = 'desconto' and b.tipo = 'pagar' then 'DESCONTOS_OBTIDOS'
               when x.componente = 'taxas' and b.tipo = 'receber' then 'TAXAS_CARTAO'
               else 'TARIFAS_BANCARIAS'
             end as codigo_sistema,
             x.valor
        from public.baixas b
        join public.lancamentos l on l.id = b.lancamento_id
        cross join lateral (values ('juros', b.juros + b.multa), ('desconto', b.desconto), ('taxas', b.taxas)) as x(componente, valor)
       where b.empresa_id = p_empresa_id
         and b.data_pagamento between p_inicio and p_fim
         and x.valor > 0
         and (p_centro_custo_id is null or l.centro_custo_id = p_centro_custo_id)
         and (p_projeto_id is null or l.projeto_id = p_projeto_id)
    ) a
    join public.categorias_financeiras c on c.empresa_id = a.empresa_id and c.codigo_sistema = a.codigo_sistema
   group by 1, 2, 3, 4, 5, 6
  union all
  -- Ajustes no resultado (pelo mês)
  select aj.competencia, 'ajuste_resultado', c.id, c.codigo, c.nome, c.tipo, sum(aj.valor), count(*), null::text, false
    from public.dre_ajustes aj
    join public.categorias_financeiras c on c.id = aj.categoria_id
   where aj.empresa_id = p_empresa_id
     and aj.competencia between date_trunc('month', p_inicio)::date and p_fim
     and p_centro_custo_id is null and p_projeto_id is null
   group by 1, 2, 3, 4, 5, 6;
$$;

-- Composição de uma linha da DRE de caixa (recebimentos/pagamentos, ajustes das baixas e ajustes no resultado).
-- p_forma e p_antiga filtram as receitas (ex.: só PIX; só vendas antigas).
create or replace function public.relatorio_dre_composicao_caixa(
  p_empresa_id uuid, p_inicio date, p_fim date, p_tipos text[], p_categoria_id uuid default null, p_centro_custo_id uuid default null,
  p_categorias uuid[] default null, p_forma text default null, p_antiga boolean default null, p_projeto_id uuid default null
)
returns table(origem text, lancamento_id uuid, baixa_id uuid, data date, descricao text, categoria_id uuid, categoria_nome text, tipo_categoria text,
              contraparte text, valor numeric, ajuste_id uuid, forma text, antiga boolean, vencimento date)
language sql
stable
set search_path = ''
as $$
  select * from (
    select 'baixa'::text as origem, l.id, b.id, b.data_pagamento, l.descricao, c.id, c.nome, c.tipo, cp.nome, b.valor_principal, null::uuid,
           case when c.tipo in ('receita_operacional', 'receita_financeira', 'outras_receitas')
                then app.dre_grupo_forma(b.forma_pagamento) end as forma,
           (c.tipo in ('receita_operacional', 'receita_financeira', 'outras_receitas')
            and (l.origem = 'importacao' or l.data_competencia < date_trunc('month', b.data_pagamento)::date)) as antiga,
           l.data_vencimento
      from public.baixas b
      join public.lancamentos l on l.id = b.lancamento_id
      join public.categorias_financeiras c on c.id = l.categoria_id
      left join public.contrapartes cp on cp.id = l.contraparte_id
     where b.empresa_id = p_empresa_id
       and b.data_pagamento between p_inicio and p_fim
       and l.status_revisao = 'confirmado' and l.situacao <> 'cancelado' and not l.fora_do_resultado
       and c.tipo = any(p_tipos)
       and (p_categoria_id is null or c.id = p_categoria_id)
       and (p_categorias is null or c.id = any(p_categorias))
       and (p_centro_custo_id is null or l.centro_custo_id = p_centro_custo_id)
       and (p_projeto_id is null or l.projeto_id = p_projeto_id)
    union all
    select 'ajuste_baixa', l.id, b.id, b.data_pagamento, l.descricao || ' — ' || x.rotulo, c.id, c.nome, c.tipo, cp.nome, x.valor, null::uuid,
           null::text, false, l.data_vencimento
      from public.baixas b
      join public.lancamentos l on l.id = b.lancamento_id
      left join public.contrapartes cp on cp.id = l.contraparte_id
      cross join lateral (values
        ('juros/multa', b.juros + b.multa, case when b.tipo = 'receber' then 'JUROS_RECEBIDOS' else 'JUROS_PAGOS' end),
        ('desconto', b.desconto, case when b.tipo = 'receber' then 'DESCONTOS_CONCEDIDOS' else 'DESCONTOS_OBTIDOS' end),
        ('taxas', b.taxas, case when b.tipo = 'receber' then 'TAXAS_CARTAO' else 'TARIFAS_BANCARIAS' end)
      ) as x(rotulo, valor, codigo_sistema)
      join public.categorias_financeiras c on c.empresa_id = b.empresa_id and c.codigo_sistema = x.codigo_sistema
     where b.empresa_id = p_empresa_id
       and b.data_pagamento between p_inicio and p_fim
       and x.valor > 0
       and c.tipo = any(p_tipos)
       and (p_categoria_id is null or c.id = p_categoria_id)
       and (p_categorias is null or c.id = any(p_categorias))
       and (p_centro_custo_id is null or l.centro_custo_id = p_centro_custo_id)
       and (p_projeto_id is null or l.projeto_id = p_projeto_id)
    union all
    select 'ajuste_resultado', null::uuid, null::uuid, aj.competencia, 'Ajuste: ' || aj.motivo, c.id, c.nome, c.tipo, null::text, aj.valor, aj.id,
           null::text, false, null::date
      from public.dre_ajustes aj
      join public.categorias_financeiras c on c.id = aj.categoria_id
     where aj.empresa_id = p_empresa_id
       and aj.competencia between date_trunc('month', p_inicio)::date and p_fim
       and p_centro_custo_id is null and p_projeto_id is null
       and c.tipo = any(p_tipos)
       and (p_categoria_id is null or c.id = p_categoria_id)
       and (p_categorias is null or c.id = any(p_categorias))
  ) x
  where (p_forma is null or x.forma = p_forma)
    and (p_antiga is null or x.antiga = p_antiga)
  order by 4, 5;
$$;

grant execute on function app.dre_grupo_forma(text) to authenticated, service_role;
revoke execute on function public.relatorio_dre_linhas_caixa(uuid, date, date, uuid, uuid) from public, anon;
grant execute on function public.relatorio_dre_linhas_caixa(uuid, date, date, uuid, uuid) to authenticated, service_role;
revoke execute on function public.relatorio_dre_composicao_caixa(uuid, date, date, text[], uuid, uuid, uuid[], text, boolean, uuid) from public, anon;
grant execute on function public.relatorio_dre_composicao_caixa(uuid, date, date, text[], uuid, uuid, uuid[], text, boolean, uuid) to authenticated, service_role;
