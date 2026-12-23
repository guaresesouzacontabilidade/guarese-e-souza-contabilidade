-- =============================================================================
-- Hotel: a diária vira no horário de saída (check-out), não à meia-noite
--
-- Antes, o hóspede que ficava mais uma noite só tinha a diária dessa noite na
-- conta no dia seguinte: a recepção não conseguia cobrar no dia e lançava um
-- serviço "DIARIA" à mão. Agora, passou do horário de saída do hotel
-- (hotel_config.hora_checkout) com o hóspede ainda no quarto, a diária da
-- noite que começa já entra na conta. Vale no resumo da conta e no check-out
-- (quem sai depois do horário paga a diária do dia).
-- =============================================================================

-- Até que dia (exclusive) cobrar as noites de quem está hospedado agora
create or replace function app.hotel_fim_cobranca(p_empresa_id uuid, p_entrada date)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    app.hoje() + case when (now() at time zone 'America/Araguaina')::time >= coalesce(
      (select c.hora_checkout from public.hotel_config c where c.empresa_id = p_empresa_id), time '12:00') then 1 else 0 end,
    p_entrada + 1);
$$;
revoke execute on function app.hotel_fim_cobranca(uuid, date) from public, anon, authenticated;
grant execute on function app.hotel_fim_cobranca(uuid, date) to service_role;

-- O resumo da conta e o check-out passam a usar a regra (o resto das duas funções continua igual)
do $$
declare
  f record;
  v_def text;
begin
  for f in
    select p.oid, n.nspname || '.' || p.proname as nome
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where (n.nspname, p.proname) in (('app', 'hotel_resumo'), ('public', 'hotel_checkout'))
  loop
    v_def := pg_get_functiondef(f.oid);
    if position('greatest(v_hoje, r.entrada + 1)' in v_def) = 0 then
      raise exception 'A função % não tem o trecho esperado.', f.nome;
    end if;
    execute replace(v_def, 'greatest(v_hoje, r.entrada + 1)', 'app.hotel_fim_cobranca(r.empresa_id, r.entrada)');
  end loop;
end;
$$;
