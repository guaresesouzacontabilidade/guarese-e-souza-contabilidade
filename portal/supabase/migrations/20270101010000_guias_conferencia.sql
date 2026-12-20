-- Central de impostos: o cliente vê se o pagamento que informou já foi
-- conferido pelo escritório. A conferência é a tarefa de pagamento da guia
-- concluída pela equipe (com o comprovante escolhido); as tarefas são
-- internas, então esta função devolve só a guia e a data da conferência,
-- para quem pode ver os documentos da empresa. Só leitura.
create or replace function public.guias_conferencia(p_empresa_id uuid)
returns table (guia_id uuid, conferido_em timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.exigir(p_empresa_id, 'documentos.ver');
  return query
    select t.guia_documento_id, max(coalesce(t.concluida_em, t.updated_at))
      from public.tarefas t
     where t.empresa_id = p_empresa_id
       and t.etapa = 'pagamento'
       and t.status = 'concluida'
       and t.guia_documento_id is not null
     group by t.guia_documento_id;
end;
$$;

revoke all on function public.guias_conferencia(uuid) from public, anon;
grant execute on function public.guias_conferencia(uuid) to authenticated;
