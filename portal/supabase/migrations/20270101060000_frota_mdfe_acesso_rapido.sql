-- Motoristas da frota e MDF-e: conferência de acesso uma vez por consulta.
--
-- As regras de leitura chamavam app.pode / app.pode_mdfe para cada linha. Como
-- nas demais tabelas (20261231100000_acesso_rapido.sql), a lista de empresas
-- liberadas para a pessoa é calculada uma vez e cada linha só confere se a
-- empresa está na lista. Quem vê continua o mesmo:
--   app.pode(e, p)   = e está em app.empresas_com(p)
--   app.pode_mdfe(e) = e está em app.empresas_com('cte.emitir') ou em app.empresas_com('cte.configurar')

drop policy if exists frota_motoristas_leitura on public.frota_motoristas;
create policy frota_motoristas_leitura on public.frota_motoristas for select to authenticated
  using (
    empresa_id = any ((select app.empresas_com('financeiro.ver'))::uuid[])
    or empresa_id = any ((select app.empresas_com('cte.emitir'))::uuid[])
    or empresa_id = any ((select app.empresas_com('cte.configurar'))::uuid[])
  );

do $$
declare
  t text;
begin
  foreach t in array array['mdfe_config', 'mdfe_emissoes', 'mdfe_eventos'] loop
    execute format('drop policy if exists %I on public.%I', t || '_leitura', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using ('
      || 'empresa_id = any ((select app.empresas_com(''cte.emitir''))::uuid[]) '
      || 'or empresa_id = any ((select app.empresas_com(''cte.configurar''))::uuid[]))',
      t || '_leitura', t);
  end loop;
end;
$$;
