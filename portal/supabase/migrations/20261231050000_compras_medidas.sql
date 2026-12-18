-- Pedido de compra por medidas (madeira).
--
-- 1. O produto ganha a sua grade de comprimentos (ex.: 1,00 m, 1,50 m ... 8,50 m),
--    cadastrada em Produtos e estoque (como as "variações da grade").
-- 2. No pedido, cada item pode ser lançado por medidas: as peças de cada
--    comprimento. O servidor soma peças, metros lineares e m³ (pela bitola:
--    espessura × largura) e a quantidade do item segue a unidade do produto:
--    M3 → m³; M → metros lineares; as demais (UN, PC...) → peças.
--    O preço do item é por essa unidade (ex.: preço do m³).

alter table public.nfe_produtos add column comprimentos_grade numeric(6,2)[]
  check (comprimentos_grade is null
         or (cardinality(comprimentos_grade) between 1 and 40 and 0.1 <= all (comprimentos_grade) and 30 >= all (comprimentos_grade)));
comment on column public.nfe_produtos.comprimentos_grade is
  'Comprimentos (em metros) em que a peça é comprada/vendida, para lançar o pedido de compra por medidas.';
grant select (comprimentos_grade) on public.nfe_produtos to authenticated;

alter table public.compras_pedido_itens
  add column medidas jsonb check (medidas is null or jsonb_typeof(medidas) = 'array'),
  add column pecas int check (pecas is null or pecas >= 0),
  add column metros_lineares numeric(15,3) check (metros_lineares is null or metros_lineares >= 0),
  add column espessura_cm numeric(8,2) check (espessura_cm is null or espessura_cm > 0),
  add column largura_cm numeric(8,2) check (largura_cm is null or largura_cm > 0);

-- Soma as medidas: [{comprimento_m, pecas}] → {medidas (somadas e ordenadas), pecas, metros_lineares, m3}
create or replace function app.compras_medidas(p_medidas jsonb, p_esp numeric, p_lar numeric)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  it jsonb;
  v_c numeric;
  v_p numeric;
  v_lista jsonb;
  v_pecas numeric;
  v_ml numeric;
begin
  if p_medidas is null or jsonb_typeof(p_medidas) <> 'array' or jsonb_array_length(p_medidas) > 60 then
    raise exception 'Medidas inválidas.';
  end if;
  for it in select * from jsonb_array_elements(p_medidas) loop
    v_c := nullif(it ->> 'comprimento_m', '')::numeric;
    v_p := coalesce(nullif(it ->> 'pecas', '')::numeric, 0);
    if v_c is null or v_c < 0.1 or v_c > 30 or v_c <> round(v_c, 2) then
      raise exception 'Comprimento inválido nas medidas (de 0,10 a 30 m).';
    end if;
    if v_p < 0 or v_p <> trunc(v_p) or v_p > 1000000 then
      raise exception 'Quantidade de peças inválida nas medidas.';
    end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('comprimento_m', s.c, 'pecas', s.p) order by s.c), '[]'::jsonb),
         coalesce(sum(s.p), 0), coalesce(sum(s.p * s.c), 0)
    into v_lista, v_pecas, v_ml
    from (select (x ->> 'comprimento_m')::numeric as c, sum(coalesce(nullif(x ->> 'pecas', '')::numeric, 0)) as p
            from jsonb_array_elements(p_medidas) x
           group by 1
          having sum(coalesce(nullif(x ->> 'pecas', '')::numeric, 0)) > 0) s;
  return jsonb_build_object(
    'medidas', v_lista,
    'pecas', v_pecas,
    'metros_lineares', round(v_ml, 3),
    'm3', case when p_esp is null or p_lar is null then null else round(p_esp / 100 * p_lar / 100 * v_ml, 4) end
  );
end;
$$;

-- Grade de comprimentos do produto (quem gerencia a loja)
create or replace function public.gestao_produto_comprimentos(p_empresa_id uuid, p_produto_id uuid, p_comprimentos numeric[])
returns numeric[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lista numeric[];
begin
  perform app.exigir_gestao(p_empresa_id, 'gestao.gerenciar');
  if exists (select 1 from unnest(coalesce(p_comprimentos, '{}'::numeric[])) c where c is not null and (c < 0.1 or c > 30)) then
    raise exception 'Cada comprimento precisa ser de 0,10 a 30 metros.';
  end if;
  select array_agg(distinct round(c, 2) order by round(c, 2)) into v_lista
    from unnest(coalesce(p_comprimentos, '{}'::numeric[])) c where c is not null;
  if cardinality(v_lista) > 40 then
    raise exception 'No máximo 40 comprimentos por produto.';
  end if;
  update public.nfe_produtos set comprimentos_grade = v_lista where id = p_produto_id and empresa_id = p_empresa_id;
  if not found then
    raise exception 'Produto não encontrado.';
  end if;
  perform app.registrar_auditoria('produto_comprimentos', 'nfe_produtos', p_produto_id::text, p_empresa_id,
    jsonb_build_object('comprimentos', to_jsonb(v_lista)));
  return v_lista;
end;
$$;

-- Pedido de compra: agora com o item lançado por medidas
create or replace function public.compras_pedido_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ped public.compras_pedidos;
  v_cfg public.gestao_config;
  v_forn public.contrapartes;
  v_prod public.nfe_produtos;
  it jsonb;
  v_q numeric;
  v_preco numeric;
  v_soma numeric := 0;
  v_ordem int := 0;
  v_frete numeric := coalesce(nullif(p_dados ->> 'frete', '')::numeric, 0);
  v_desc numeric := coalesce(nullif(p_dados ->> 'desconto', '')::numeric, 0);
  v_parc int := coalesce(nullif(p_dados ->> 'parcelas', '')::int, 1);
  v_interv int := coalesce(nullif(p_dados ->> 'intervalo_dias', '')::int, 30);
  v_venc date := nullif(p_dados ->> 'primeiro_vencimento', '')::date;
  v_prev date := nullif(p_dados ->> 'previsao_entrega', '')::date;
  v_id uuid;
  v_novo boolean := p_id is null;
  v_med jsonb;
  v_esp numeric;
  v_lar numeric;
  v_un text;
begin
  perform app.exigir_gestao(p_empresa_id, 'compras.gerenciar');
  if not v_novo then
    select * into v_ped from public.compras_pedidos where id = p_id and empresa_id = p_empresa_id for update;
    if v_ped.id is null then
      raise exception 'Pedido de compra não encontrado.';
    end if;
    if v_ped.situacao not in ('aguardando', 'reprovado') then
      raise exception 'Pedido já aprovado não muda. Cancele e faça outro, se precisar.';
    end if;
  end if;
  select * into v_forn from public.contrapartes
   where id = nullif(p_dados ->> 'fornecedor_id', '')::uuid and empresa_id = p_empresa_id;
  if v_forn.id is null then
    raise exception 'Escolha o fornecedor.';
  end if;
  if jsonb_typeof(p_dados -> 'itens') <> 'array' or jsonb_array_length(p_dados -> 'itens') = 0 then
    raise exception 'Inclua ao menos um produto no pedido.';
  end if;
  if jsonb_array_length(p_dados -> 'itens') > 300 then
    raise exception 'No máximo 300 produtos por pedido.';
  end if;
  if v_frete < 0 or v_frete <> round(v_frete, 2) or v_desc < 0 or v_desc <> round(v_desc, 2) then
    raise exception 'Frete ou desconto inválido.';
  end if;
  if v_parc < 1 or v_parc > 24 then
    raise exception 'O pedido pode ter de 1 a 24 parcelas.';
  end if;
  if v_interv < 1 or v_interv > 90 then
    raise exception 'O intervalo entre as parcelas precisa ser de 1 a 90 dias.';
  end if;
  if v_venc is null then
    raise exception 'Informe o vencimento da primeira parcela.';
  end if;

  if v_novo then
    insert into public.gestao_config (empresa_id) values (p_empresa_id) on conflict (empresa_id) do nothing;
    select * into v_cfg from public.gestao_config where empresa_id = p_empresa_id for update;
    insert into public.compras_pedidos (empresa_id, numero, fornecedor_id, primeiro_vencimento)
    values (p_empresa_id, v_cfg.proximo_numero_compra, v_forn.id, v_venc)
    returning * into v_ped;
    update public.gestao_config set proximo_numero_compra = proximo_numero_compra + 1 where empresa_id = p_empresa_id;
  else
    delete from public.compras_pedido_itens where pedido_id = v_ped.id;
  end if;

  for it in select * from jsonb_array_elements(p_dados -> 'itens') loop
    select * into v_prod from public.nfe_produtos where id = nullif(it ->> 'produto_id', '')::uuid and empresa_id = p_empresa_id;
    if v_prod.id is null then
      raise exception 'Produto não encontrado no cadastro da loja.';
    end if;
    v_med := null;
    v_esp := null;
    v_lar := null;
    if jsonb_typeof(it -> 'medidas') = 'array' and jsonb_array_length(it -> 'medidas') > 0 then
      -- Lançado por medidas: a quantidade sai das peças de cada comprimento
      v_esp := coalesce(nullif(it ->> 'espessura_cm', '')::numeric, v_prod.espessura_cm);
      v_lar := coalesce(nullif(it ->> 'largura_cm', '')::numeric, v_prod.largura_cm);
      if v_esp is not null and (v_esp <= 0 or v_esp > 100 or v_esp <> round(v_esp, 2)) then
        raise exception 'Espessura inválida em "%".', v_prod.descricao;
      end if;
      if v_lar is not null and (v_lar <= 0 or v_lar > 200 or v_lar <> round(v_lar, 2)) then
        raise exception 'Largura inválida em "%".', v_prod.descricao;
      end if;
      v_med := app.compras_medidas(it -> 'medidas', v_esp, v_lar);
      if (v_med ->> 'pecas')::numeric = 0 then
        raise exception 'Informe as peças de ao menos um comprimento em "%".', v_prod.descricao;
      end if;
      v_un := upper(replace(trim(coalesce(v_prod.unidade, '')), '³', '3'));
      if v_un = 'M3' then
        if v_esp is null or v_lar is null then
          raise exception 'Informe a espessura e a largura de "%" para calcular os m³.', v_prod.descricao;
        end if;
        v_q := (v_med ->> 'm3')::numeric;
      elsif v_un in ('M', 'ML', 'MT', 'MTL') then
        v_q := (v_med ->> 'metros_lineares')::numeric;
      else
        v_q := (v_med ->> 'pecas')::numeric;
      end if;
      if v_q <= 0 then
        raise exception 'Quantidade inválida em "%".', v_prod.descricao;
      end if;
    else
      v_q := nullif(it ->> 'quantidade', '')::numeric;
      if v_q is null or v_q <= 0 or v_q <> round(v_q, 4) then
        raise exception 'Quantidade inválida em "%".', v_prod.descricao;
      end if;
    end if;
    v_preco := nullif(it ->> 'preco_unitario', '')::numeric;
    if v_preco is null or v_preco < 0 or v_preco <> round(v_preco, 4) then
      raise exception 'Preço inválido em "%".', v_prod.descricao;
    end if;
    v_ordem := v_ordem + 1;
    insert into public.compras_pedido_itens (empresa_id, pedido_id, ordem, produto_id, descricao, unidade, quantidade, preco_unitario, total,
                                             medidas, pecas, metros_lineares, espessura_cm, largura_cm)
    values (p_empresa_id, v_ped.id, v_ordem, v_prod.id, v_prod.descricao, v_prod.unidade, v_q, v_preco, round(v_q * v_preco, 2),
            v_med -> 'medidas', (v_med ->> 'pecas')::int, (v_med ->> 'metros_lineares')::numeric, v_esp, v_lar);
    v_soma := v_soma + round(v_q * v_preco, 2);
  end loop;
  if v_desc > v_soma then
    raise exception 'O desconto não pode passar do valor dos produtos.';
  end if;

  update public.compras_pedidos set
    fornecedor_id = v_forn.id,
    situacao = 'aguardando',
    previsao_entrega = v_prev,
    parcelas = v_parc,
    primeiro_vencimento = v_venc,
    intervalo_dias = v_interv,
    frete = v_frete,
    desconto = v_desc,
    total_itens = v_soma,
    total = v_soma - v_desc + v_frete,
    observacao = nullif(left(trim(coalesce(p_dados ->> 'observacao', '')), 1000), ''),
    decisao_motivo = null
  where id = v_ped.id
  returning * into v_ped;
  v_id := v_ped.id;
  perform app.registrar_auditoria(case when v_novo then 'compra_pedido_criar' else 'compra_pedido_alterar' end, 'compras_pedidos', v_id::text, p_empresa_id,
    jsonb_build_object('numero', v_ped.numero, 'total', v_ped.total));
  perform app.compras_avisar_aprovadores(v_ped, v_forn.nome);
  return v_id;
end;
$$;

revoke all on function app.compras_medidas(jsonb, numeric, numeric) from public, anon, authenticated;
revoke all on function public.gestao_produto_comprimentos(uuid, uuid, numeric[]) from public, anon;
grant execute on function public.gestao_produto_comprimentos(uuid, uuid, numeric[]) to authenticated;
