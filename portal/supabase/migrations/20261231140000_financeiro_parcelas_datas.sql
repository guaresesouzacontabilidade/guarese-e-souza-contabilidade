-- Financeiro: mudar as datas de todas as parcelas de um parcelamento de uma
-- vez. A primeira parcela ainda em aberto vai para a data escolhida e as
-- seguintes ficam mês a mês no mesmo dia (dia 31 em mês curto vira o último
-- dia do mês). Parcelas pagas ou canceladas não mudam. Se o parcelamento usa
-- a competência de cada parcela igual ao vencimento, a competência acompanha.

create or replace function public.financeiro_parcelas_reprogramar(p_empresa_id uuid, p_parcelamento_id uuid, p_primeiro date)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inicio int;
  v_comp_por_parcela boolean;
  v_n int;
begin
  perform app.exigir(p_empresa_id, 'financeiro.editar');
  if p_primeiro is null then
    raise exception 'Informe o novo vencimento.';
  end if;
  if p_primeiro < date '2000-01-01' or p_primeiro > date '2099-12-31' then
    raise exception 'Data fora do intervalo permitido.';
  end if;
  perform 1 from public.lancamentos
   where empresa_id = p_empresa_id and parcelamento_id = p_parcelamento_id
   order by id for update;
  if not found then
    raise exception 'Parcelamento não encontrado.';
  end if;
  select min(parcela_numero) into v_inicio from public.lancamentos
   where empresa_id = p_empresa_id and parcelamento_id = p_parcelamento_id and situacao in ('aberto', 'parcial');
  if v_inicio is null then
    raise exception 'Todas as parcelas já foram pagas ou canceladas: não há datas para mudar.';
  end if;
  -- Competência por parcela: em todas as parcelas a competência é o próprio vencimento
  select bool_and(data_competencia = data_vencimento) and count(distinct data_vencimento) > 1 into v_comp_por_parcela
    from public.lancamentos where empresa_id = p_empresa_id and parcelamento_id = p_parcelamento_id;
  update public.lancamentos l
     set data_vencimento = (p_primeiro + make_interval(months => l.parcela_numero - v_inicio))::date,
         data_competencia = case when v_comp_por_parcela then (p_primeiro + make_interval(months => l.parcela_numero - v_inicio))::date else l.data_competencia end
   where l.empresa_id = p_empresa_id and l.parcelamento_id = p_parcelamento_id and l.situacao in ('aberto', 'parcial');
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public.financeiro_parcelas_reprogramar(uuid, uuid, date) from public, anon;
grant execute on function public.financeiro_parcelas_reprogramar(uuid, uuid, date) to authenticated;
