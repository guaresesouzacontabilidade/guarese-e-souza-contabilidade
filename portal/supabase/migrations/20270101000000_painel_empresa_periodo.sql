-- Painel do empresário (Catarinense Signature): os números de um período.
--
-- Entradas e saídas pelo que foi de fato recebido e pago (baixas), receitas e
-- despesas lançadas pela competência (o resultado gerencial do portal) e as
-- notas de saída emitidas no período, com a divisão por dia, semana ou mês
-- para o gráfico. Só leitura e com as regras de acesso de quem consulta
-- (security invoker): quem não vê o financeiro ou os documentos fiscais da
-- empresa recebe zeros. Nada é gravado.

create or replace function public.painel_empresa_periodo(p_empresa_id uuid, p_inicio date, p_fim date, p_passo text default 'dia')
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_passo interval;
  v_r jsonb;
begin
  if p_inicio is null or p_fim is null or p_fim < p_inicio then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;
  if p_fim - p_inicio > 400 then
    raise exception 'Período longo demais (até 400 dias).' using errcode = '22023';
  end if;
  v_passo := case p_passo when 'mes' then interval '1 month' when 'semana' then interval '7 days' else interval '1 day' end;

  with faixas as (
    select greatest(g::date, p_inicio) as ini,
           least((g + v_passo)::date - 1, p_fim) as fim
      from generate_series(case when p_passo = 'mes' then date_trunc('month', p_inicio)::date else p_inicio end, p_fim, v_passo) g
  ),
  b as (
    select x.tipo, x.data_pagamento as d, x.valor_total as v
      from public.baixas x
     where x.empresa_id = p_empresa_id and x.data_pagamento between p_inicio and p_fim
  ),
  l as (
    select x.tipo, x.valor_previsto as v
      from public.lancamentos x
     where x.empresa_id = p_empresa_id and x.data_competencia between p_inicio and p_fim
       and x.status_revisao = 'confirmado' and x.situacao not in ('cancelado', 'renegociado')
       and not coalesce(x.fora_do_resultado, false)
  ),
  n as (
    select x.valor_total as v
      from public.documentos_fiscais x
     where x.empresa_id = p_empresa_id and x.operacao = 'saida' and x.relacionado_empresa and not x.cancelada_evento
       and x.data_emissao >= (p_inicio::timestamp at time zone 'America/Sao_Paulo')
       and x.data_emissao < ((p_fim + 1)::timestamp at time zone 'America/Sao_Paulo')
  )
  select jsonb_build_object(
           'inicio', p_inicio,
           'fim', p_fim,
           'entradas', (select coalesce(sum(v), 0) from b where tipo = 'receber'),
           'saidas', (select coalesce(sum(v), 0) from b where tipo = 'pagar'),
           'qtd_baixas', (select count(*) from b),
           'receitas', (select coalesce(sum(v), 0) from l where tipo = 'receber'),
           'despesas', (select coalesce(sum(v), 0) from l where tipo = 'pagar'),
           'qtd_lancamentos', (select count(*) from l),
           'notas_saida', (select coalesce(sum(v), 0) from n),
           'qtd_notas', (select count(*) from n),
           'serie', (select coalesce(jsonb_agg(jsonb_build_object(
                              'inicio', f.ini,
                              'fim', f.fim,
                              'entradas', (select coalesce(sum(v), 0) from b where tipo = 'receber' and d between f.ini and f.fim),
                              'saidas', (select coalesce(sum(v), 0) from b where tipo = 'pagar' and d between f.ini and f.fim)
                            ) order by f.ini), '[]'::jsonb)
                       from faixas f)
         )
    into v_r;
  return v_r;
end;
$$;

revoke all on function public.painel_empresa_periodo(uuid, date, date, text) from public, anon;
grant execute on function public.painel_empresa_periodo(uuid, date, date, text) to authenticated;
