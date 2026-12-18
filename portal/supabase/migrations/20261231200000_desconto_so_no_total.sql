-- Desconto só no total: a empresa escolhe dar desconto num lugar só (no total
-- da venda e do orçamento). Ligada, o caixa esconde o desconto de cada produto
-- e o banco recusa itens de venda ou orçamento com desconto.

alter table public.gestao_config add column if not exists desconto_so_no_total boolean not null default false;

-- Liga/desliga (escritório ou quem gerencia a loja)
create or replace function public.gestao_desconto_configurar(p_empresa_id uuid, p_so_no_total boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.e_equipe_da_empresa(p_empresa_id) then
    perform app.exigir_gestao(p_empresa_id, 'gestao.gerenciar');
  end if;
  update public.gestao_config
     set desconto_so_no_total = coalesce(p_so_no_total, false), atualizado_por = auth.uid()
   where empresa_id = p_empresa_id;
  if not found then
    raise exception 'A gestão da loja não está ligada para esta empresa. Fale com o escritório.';
  end if;
end;
$$;

-- Itens de venda e orçamento: com a opção ligada, nenhum item leva desconto próprio
create or replace function app.tg_venda_item_desconto_no_total()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(new.desconto, 0) > 0
     and exists (select 1 from public.gestao_config g where g.empresa_id = new.empresa_id and g.desconto_so_no_total) then
    raise exception 'Nesta empresa o desconto é dado só no total da venda. Tire o desconto de "%" e coloque no total.', new.descricao
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists venda_itens_desconto_no_total on public.venda_itens;
create trigger venda_itens_desconto_no_total
  before insert or update of desconto on public.venda_itens
  for each row execute function app.tg_venda_item_desconto_no_total();

revoke execute on function public.gestao_desconto_configurar(uuid, boolean) from public, anon;
grant execute on function public.gestao_desconto_configurar(uuid, boolean) to authenticated;
revoke execute on function app.tg_venda_item_desconto_no_total() from public, anon, authenticated;
