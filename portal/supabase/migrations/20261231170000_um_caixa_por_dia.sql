-- "Só um caixa por dia" (opção da loja, desligada por padrão): depois que o
-- primeiro caixa do dia é aberto, a equipe não abre outro, nem depois de
-- fechar. Quem gerencia a loja ainda abre um segundo caixa no mesmo dia,
-- para corrigir um engano. A regra vale para qualquer forma de abrir o caixa.

alter table public.gestao_config add column um_caixa_por_dia boolean not null default false;

create or replace function public.loja_um_caixa_por_dia_definir(p_empresa_id uuid, p_ativo boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.exigir_gestao(p_empresa_id, 'gestao.gerenciar');
  update public.gestao_config set um_caixa_por_dia = coalesce(p_ativo, false), atualizado_por = auth.uid()
   where empresa_id = p_empresa_id;
end;
$$;
revoke all on function public.loja_um_caixa_por_dia_definir(uuid, boolean) from public, anon;
grant execute on function public.loja_um_caixa_por_dia_definir(uuid, boolean) to authenticated;

create or replace function app.tg_um_caixa_por_dia()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_primeiro text;
begin
  if coalesce((select g.um_caixa_por_dia from public.gestao_config g where g.empresa_id = new.empresa_id), false)
     and not app.pode(new.empresa_id, 'gestao.gerenciar') then
    select s.caixa_nome into v_primeiro from public.caixa_sessoes s
     where s.empresa_id = new.empresa_id and s.data = coalesce(new.data, app.hoje()) and s.id <> new.id
     order by s.aberto_em limit 1;
    if v_primeiro is not null then
      raise exception 'Nesta loja só um caixa pode ser aberto por dia, e hoje já foi aberto o %. Peça ao gerente da loja.', v_primeiro;
    end if;
  end if;
  return new;
end;
$$;
create trigger caixa_sessoes_um_por_dia before insert on public.caixa_sessoes
  for each row execute function app.tg_um_caixa_por_dia();
