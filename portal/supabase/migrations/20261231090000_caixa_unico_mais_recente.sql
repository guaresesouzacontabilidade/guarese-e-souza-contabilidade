-- Caixa único: com mais de um caixa esquecido aberto, os recebimentos (clínica
-- e hotel) entram no caixa aberto mais recentemente (o do dia), como as vendas
-- e os recebimentos de ordem de serviço.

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

select pg_temp.trocar_no_corpo('public.vet_pagamento_registrar(uuid,jsonb)',
  $de$order by (operador_id = auth.uid()) desc, aberto_em limit 1;$de$,
  $para$order by (operador_id = auth.uid()) desc, aberto_em desc limit 1;$para$);
select pg_temp.trocar_no_corpo('public.hotel_pagamento_registrar(uuid,jsonb)',
  $de$order by (operador_id = auth.uid()) desc, aberto_em limit 1;$de$,
  $para$order by (operador_id = auth.uid()) desc, aberto_em desc limit 1;$para$);
select pg_temp.trocar_no_corpo('public.hotel_extras_recibo_lancar(uuid,jsonb)',
  $de$order by (operador_id = auth.uid()) desc, aberto_em limit 1;$de$,
  $para$order by (operador_id = auth.uid()) desc, aberto_em desc limit 1;$para$);
