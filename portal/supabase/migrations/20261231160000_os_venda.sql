-- OS junto com a venda: toda venda pode (ou, com a opção ligada, precisa)
-- sair com uma ordem de serviço, que diz como a mercadoria sai (retirada no
-- balcão, moto, caminhão, carro do vendedor...) e os serviços da venda
-- (marcenaria, auxiliar). Os produtos ficam na venda (o estoque sai nela,
-- como sempre); a OS mostra os itens da venda para separar e entregar.
-- Horários para o indicador: início da venda (primeiro item no caixa), venda
-- finalizada (OS gerada) e OS finalizada (entregue).

-- 1. Formas de entrega (cadastro da empresa)
create table public.os_entrega_formas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 2 and 60),
  pede_endereco boolean not null default false,
  meta_minutos int check (meta_minutos is null or meta_minutos between 1 and 43200),
  ativa boolean not null default true,
  posicao int not null default 0,
  created_at timestamptz not null default now()
);
create unique index os_entrega_formas_nome on public.os_entrega_formas (empresa_id, lower(trim(nome)));
alter table public.os_entrega_formas enable row level security;
create policy os_entrega_formas_leitura on public.os_entrega_formas for select to authenticated
  using (empresa_id = any ((select app.empresas_com('os.operar'))::uuid[]) or empresa_id = any ((select app.empresas_com('gestao.vender'))::uuid[]));
grant select on public.os_entrega_formas to authenticated;
grant select, insert, update, delete on public.os_entrega_formas to service_role;

-- 2. OS ligada à venda, com a forma de entrega
alter table public.os_ordens
  add column venda_id uuid references public.vendas(id) on delete set null,
  add column venda_numero bigint,
  add column entrega_forma_id uuid references public.os_entrega_formas(id) on delete set null,
  add column entrega_forma text,
  add column entrega_endereco text check (entrega_endereco is null or length(entrega_endereco) <= 300);
create unique index os_ordens_venda_unica on public.os_ordens (venda_id) where venda_id is not null and etapa <> 'cancelada';
create index os_ordens_venda_idx on public.os_ordens (empresa_id, venda_id) where venda_id is not null;

-- 3. Início da venda e a opção "toda venda gera OS"
alter table public.vendas add column iniciada_em timestamptz;
alter table public.gestao_config add column os_obrigatoria boolean not null default false;

-- Quem opera as OS ou vende na Loja (com as OS ligadas para a empresa)
create or replace function app.os_exigir_venda(p_empresa_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (app.pode(p_empresa_id, 'os.operar') or app.pode(p_empresa_id, 'gestao.vender')) then
    raise exception 'Sem permissão para abrir a OS da venda.' using errcode = '42501';
  end if;
  if exists (select 1 from public.empresas where id = p_empresa_id and 'os' = any(ferramentas_desligadas)) then
    raise exception 'As ordens de serviço não estão ligadas para esta empresa. Fale com o escritório.';
  end if;
end;
$$;

-- As OS estão ligadas e a loja exige OS em toda venda?
create or replace function app.os_venda_obrigatoria(p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select g.os_obrigatoria from public.gestao_config g where g.empresa_id = p_empresa_id), false)
     and not exists (select 1 from public.empresas e where e.id = p_empresa_id and 'os' = any(e.ferramentas_desligadas));
$$;

-- 4. Formas de entrega: lista (cria as padrão na primeira vez) e cadastro
create or replace function public.os_entrega_formas_lista(p_empresa_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.os_exigir_venda(p_empresa_id);
  if not exists (select 1 from public.os_entrega_formas where empresa_id = p_empresa_id) then
    insert into public.os_entrega_formas (empresa_id, nome, pede_endereco, meta_minutos, posicao) values
      (p_empresa_id, 'Retirada no balcão', false, 30, 1),
      (p_empresa_id, 'Moto', true, 120, 2),
      (p_empresa_id, 'Caminhão', true, 1440, 3),
      (p_empresa_id, 'Carro do vendedor', true, 240, 4)
    on conflict do nothing;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', f.id, 'nome', f.nome, 'pede_endereco', f.pede_endereco, 'meta_minutos', f.meta_minutos,
                                        'ativa', f.ativa, 'posicao', f.posicao) order by f.posicao, f.nome)
      from public.os_entrega_formas f where f.empresa_id = p_empresa_id), '[]'::jsonb);
end;
$$;
revoke all on function public.os_entrega_formas_lista(uuid) from public, anon;
grant execute on function public.os_entrega_formas_lista(uuid) to authenticated;

create or replace function public.os_entrega_forma_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text := left(trim(coalesce(p_dados ->> 'nome', '')), 60);
  v_meta int;
  v_id uuid;
begin
  perform app.os_exigir(p_empresa_id, 'os.gerenciar');
  if length(v_nome) < 2 then
    raise exception 'Informe o nome da forma de entrega.';
  end if;
  begin
    v_meta := nullif(trim(coalesce(p_dados ->> 'meta_minutos', '')), '')::int;
  exception when others then
    raise exception 'Meta de tempo inválida (em minutos).';
  end;
  if v_meta is not null and (v_meta < 1 or v_meta > 43200) then
    raise exception 'Meta de tempo entre 1 minuto e 30 dias.';
  end if;
  if exists (select 1 from public.os_entrega_formas where empresa_id = p_empresa_id and lower(trim(nome)) = lower(v_nome) and id is distinct from p_id) then
    raise exception 'Já existe uma forma de entrega com esse nome.';
  end if;
  if p_id is null then
    insert into public.os_entrega_formas (empresa_id, nome, pede_endereco, meta_minutos, ativa, posicao)
    values (p_empresa_id, v_nome, coalesce((p_dados ->> 'pede_endereco')::boolean, false), v_meta, coalesce((p_dados ->> 'ativa')::boolean, true),
            coalesce((select max(posicao) from public.os_entrega_formas where empresa_id = p_empresa_id), 0) + 1)
    returning id into v_id;
  else
    update public.os_entrega_formas set
      nome = v_nome, pede_endereco = coalesce((p_dados ->> 'pede_endereco')::boolean, false), meta_minutos = v_meta,
      ativa = coalesce((p_dados ->> 'ativa')::boolean, true)
    where id = p_id and empresa_id = p_empresa_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Forma de entrega não encontrada.';
    end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.os_entrega_forma_salvar(uuid, uuid, jsonb) from public, anon;
grant execute on function public.os_entrega_forma_salvar(uuid, uuid, jsonb) to authenticated;

-- A opção "toda venda gera OS" (gerente da Loja; exige as OS ligadas)
create or replace function public.loja_os_obrigatoria_definir(p_empresa_id uuid, p_obrigatoria boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.exigir_gestao(p_empresa_id, 'gestao.gerenciar');
  if coalesce(p_obrigatoria, false) and exists (select 1 from public.empresas where id = p_empresa_id and 'os' = any(ferramentas_desligadas)) then
    raise exception 'Para exigir OS em toda venda, as ordens de serviço precisam estar ligadas. Fale com o escritório.';
  end if;
  update public.gestao_config set os_obrigatoria = coalesce(p_obrigatoria, false), atualizado_por = auth.uid()
   where empresa_id = p_empresa_id;
end;
$$;
revoke all on function public.loja_os_obrigatoria_definir(uuid, boolean) from public, anon;
grant execute on function public.loja_os_obrigatoria_definir(uuid, boolean) to authenticated;

-- 5. os_salvar: aceita a OS da venda (sem serviço, com a forma de entrega)
create or replace function public.os_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_atual public.os_ordens;
  v_cfg public.os_config;
  v_loja public.gestao_config;
  v_venda public.vendas;
  v_forma public.os_entrega_formas;
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_numero bigint;
  v_venda_id uuid;
  v_nome text;
  v_tel text := nullif(regexp_replace(coalesce(p_dados ->> 'cliente_telefone', ''), '\D', '', 'g'), '');
  v_doc text := nullif(upper(regexp_replace(coalesce(p_dados ->> 'cliente_documento', ''), '[^0-9A-Za-z]', '', 'g')), '');
  v_descricao text := nullif(left(trim(coalesce(p_dados ->> 'descricao', '')), 2000), '');
  v_prio text := coalesce(nullif(p_dados ->> 'prioridade', ''), 'normal');
  v_resp uuid := nullif(p_dados ->> 'responsavel_id', '')::uuid;
  v_prazo timestamptz := nullif(p_dados ->> 'prazo', '')::timestamptz;
  v_avisar boolean := coalesce((p_dados ->> 'avisar_whatsapp')::boolean, true);
  v_endereco text := nullif(left(trim(coalesce(p_dados ->> 'entrega_endereco', '')), 300), '');
  v_entrada jsonb := coalesce(p_dados -> 'itens', '[]'::jsonb);
  i jsonb;
  s public.os_servicos;
  v_q numeric;
  v_min numeric;
  v_valor numeric;
  v_desc text;
  v_un text;
  v_pos int := 0;
  v_total_min numeric := 0;
  v_total_valor numeric := 0;
  v_itens jsonb := '[]'::jsonb;
  v_produtos jsonb := coalesce(p_dados -> 'produtos', '[]'::jsonb);
  v_calc jsonb := null;
  v_total_produtos numeric := 0;
begin
  if p_id is not null then
    select * into v_atual from public.os_ordens where id = p_id and empresa_id = p_empresa_id for update;
    if v_atual.id is null then
      perform app.os_exigir(p_empresa_id, 'os.operar');
      raise exception 'Ordem de serviço não encontrada.';
    end if;
  end if;
  v_venda_id := coalesce(v_atual.venda_id, case when p_id is null then nullif(p_dados ->> 'venda_id', '')::uuid end);
  -- A OS da venda também pode ser aberta por quem vende na Loja
  if v_venda_id is not null then
    perform app.os_exigir_venda(p_empresa_id);
  else
    perform app.os_exigir(p_empresa_id, 'os.operar');
  end if;
  if v_atual.etapa in ('entregue', 'cancelada') then
    raise exception 'OS entregue ou cancelada não muda.';
  end if;

  if v_venda_id is not null then
    select * into v_venda from public.vendas where id = v_venda_id and empresa_id = p_empresa_id;
    if v_venda.id is null or v_venda.tipo <> 'venda' then
      raise exception 'Venda não encontrada.';
    end if;
    if p_id is null then
      if v_venda.status = 'cancelada' then
        raise exception 'A venda nº % está cancelada.', v_venda.numero;
      end if;
      if exists (select 1 from public.os_ordens where venda_id = v_venda_id and etapa <> 'cancelada') then
        raise exception 'A venda nº % já tem uma OS.', v_venda.numero;
      end if;
    end if;
    if jsonb_typeof(v_produtos) = 'array' and jsonb_array_length(v_produtos) > 0 then
      raise exception 'Os produtos desta OS já estão na venda nº %.', v_venda.numero;
    end if;
    -- Cliente vem da venda quando não é informado
    v_tel := coalesce(v_tel, case when p_id is null then nullif(regexp_replace(coalesce(v_venda.cliente_telefone, ''), '\D', '', 'g'), '') end);
    v_doc := coalesce(v_doc, case when p_id is null then nullif(upper(regexp_replace(coalesce(v_venda.cliente_documento, ''), '[^0-9A-Za-z]', '', 'g')), '') end);
  end if;
  v_nome := left(trim(coalesce(nullif(trim(p_dados ->> 'cliente_nome'), ''), case when v_venda_id is not null then coalesce(nullif(trim(v_venda.cliente_nome), ''), 'Consumidor') end, '')), 120);

  if length(v_nome) < 2 then
    raise exception 'Informe o nome do cliente.';
  end if;
  if v_tel is not null and v_tel !~ '^[0-9]{10,13}$' then
    raise exception 'Telefone inválido (com DDD).';
  end if;
  if v_doc is not null and not (app.cpf_valido(v_doc) or app.cnpj_valido(v_doc)) then
    raise exception 'CPF ou CNPJ do cliente inválido.';
  end if;
  if v_prio not in ('normal', 'alta', 'urgente') then
    raise exception 'Prioridade inválida.';
  end if;
  if v_resp is not null and not exists (select 1 from public.os_equipe where id = v_resp and empresa_id = p_empresa_id) then
    raise exception 'Responsável não encontrado.';
  end if;

  -- Forma de entrega (obrigatória na OS da venda)
  if nullif(p_dados ->> 'entrega_forma_id', '') is not null then
    select * into v_forma from public.os_entrega_formas
     where id = (p_dados ->> 'entrega_forma_id')::uuid and empresa_id = p_empresa_id
       and (ativa or id is not distinct from v_atual.entrega_forma_id);
    if v_forma.id is null then
      raise exception 'Forma de entrega não encontrada ou desativada.';
    end if;
  end if;
  if v_venda_id is not null and v_forma.id is null then
    raise exception 'Escolha a forma de entrega.';
  end if;
  if v_forma.pede_endereco and v_endereco is null then
    raise exception 'Informe o endereço de entrega (%).', v_forma.nome;
  end if;
  if v_prazo is null and p_id is null and v_forma.meta_minutos is not null then
    v_prazo := now() + make_interval(mins => v_forma.meta_minutos);
  end if;

  if jsonb_typeof(v_entrada) <> 'array' then
    raise exception 'Serviços inválidos.';
  end if;
  if jsonb_array_length(v_entrada) = 0 and v_venda_id is null then
    raise exception 'Informe ao menos um serviço.';
  end if;
  if jsonb_array_length(v_entrada) > 60 then
    raise exception 'No máximo 60 serviços por OS.';
  end if;
  if jsonb_typeof(v_produtos) <> 'array' then
    raise exception 'Produtos inválidos.';
  end if;
  if jsonb_array_length(v_produtos) > 100 then
    raise exception 'No máximo 100 produtos por OS.';
  end if;

  for i in select * from jsonb_array_elements(v_entrada) loop
    v_q := nullif(replace(i ->> 'quantidade', ',', '.'), '')::numeric;
    if v_q is null or v_q <= 0 or v_q > 1000000 then
      raise exception 'Confira a quantidade dos serviços.';
    end if;
    if nullif(i ->> 'servico_id', '') is not null then
      select * into s from public.os_servicos where id = (i ->> 'servico_id')::uuid and empresa_id = p_empresa_id;
      if s.id is null then
        raise exception 'Serviço não encontrado.';
      end if;
      v_desc := coalesce(nullif(left(trim(coalesce(i ->> 'descricao', '')), 200), ''), s.nome);
      v_un := s.unidade;
      v_min := round(s.minutos_fixos + s.minutos_por_unidade * v_q, 2);
      v_valor := coalesce(nullif(replace(i ->> 'valor_unitario', ',', '.'), '')::numeric, s.valor_unitario);
    else
      s := null;
      v_desc := nullif(left(trim(coalesce(i ->> 'descricao', '')), 200), '');
      if v_desc is null then
        raise exception 'Descreva o serviço avulso.';
      end if;
      v_un := coalesce(nullif(left(trim(coalesce(i ->> 'unidade', '')), 12), ''), 'un');
      v_min := round(coalesce(nullif(replace(i ->> 'minutos', ',', '.'), '')::numeric, 0), 2);
      v_valor := coalesce(nullif(replace(i ->> 'valor_unitario', ',', '.'), '')::numeric, 0);
    end if;
    if v_min < 0 or v_min > 1000000 then
      raise exception 'Tempo do serviço inválido.';
    end if;
    if v_valor < 0 or v_valor <> round(v_valor, 2) then
      raise exception 'Valor do serviço inválido.';
    end if;
    v_pos := v_pos + 1;
    v_total_min := v_total_min + v_min;
    v_total_valor := v_total_valor + round(v_valor * v_q, 2);
    v_itens := v_itens || jsonb_build_array(jsonb_build_object('servico_id', s.id, 'descricao', v_desc, 'quantidade', v_q, 'unidade', v_un,
      'minutos', v_min, 'valor', v_valor, 'posicao', v_pos));
  end loop;

  if jsonb_array_length(v_produtos) > 0 then
    select * into v_loja from public.gestao_config where empresa_id = p_empresa_id;
    if v_loja.empresa_id is null or not v_loja.ativa then
      raise exception 'Para usar produtos do estoque na OS, a Loja precisa estar ligada.';
    end if;
    v_calc := app.gestao_calcular_itens(p_empresa_id, v_produtos, app.pode(p_empresa_id, 'gestao.gerenciar'), v_loja.desconto_maximo_operador, 0);
    v_total_produtos := (v_calc ->> 'subtotal')::numeric;
  end if;

  if p_id is not null and v_total_valor + v_total_produtos < v_atual.valor_recebido + v_atual.valor_a_receber then
    raise exception 'O total da OS (R$ %) ficaria menor que o já recebido (R$ %). Estorne o recebimento antes.',
      to_char(v_total_valor + v_total_produtos, 'FM999G999G990D00'), to_char(v_atual.valor_recebido + v_atual.valor_a_receber, 'FM999G999G990D00');
  end if;

  if p_id is null then
    v_cfg := app.os_cfg(p_empresa_id);
    update public.os_config set proximo_numero = proximo_numero + 1 where empresa_id = p_empresa_id
      returning proximo_numero - 1 into v_numero;
    insert into public.os_ordens (
      id, empresa_id, numero, codigo_publico, cliente_nome, cliente_telefone, cliente_documento, descricao, observacoes,
      prioridade, responsavel_id, prazo, previsao, minutos_estimados, valor_total, valor_servicos, valor_produtos, avisar_whatsapp, ordem,
      venda_id, venda_numero, entrega_forma_id, entrega_forma, entrega_endereco
    ) values (
      v_id, p_empresa_id, v_numero, substr(translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/=ABCDEFGHIJKLMNOPQRSTUVWXYZ', '0123456789abcdefghijklmnopqrstuvwxyz0123'), 1, 12),
      v_nome, v_tel, v_doc, v_descricao, nullif(left(trim(coalesce(p_dados ->> 'observacoes', '')), 2000), ''),
      v_prio, v_resp, v_prazo, null, v_total_min, v_total_valor + v_total_produtos, v_total_valor, v_total_produtos, v_avisar,
      case when v_prio = 'urgente' then coalesce((select min(ordem) from public.os_ordens where empresa_id = p_empresa_id and etapa = 'fila'), 1) - 1
           else coalesce((select max(ordem) from public.os_ordens where empresa_id = p_empresa_id and etapa = 'fila'), 0) + 1 end,
      v_venda_id, v_venda.numero, v_forma.id, v_forma.nome, v_endereco
    );
    perform app.os_evento(p_empresa_id, v_id, 'criada', null, 'fila', case when v_venda_id is not null then 'Venda nº ' || v_venda.numero || ' · ' || v_forma.nome end);
  else
    update public.os_ordens set
      cliente_nome = v_nome, cliente_telefone = v_tel, cliente_documento = v_doc,
      descricao = v_descricao,
      observacoes = nullif(left(trim(coalesce(p_dados ->> 'observacoes', '')), 2000), ''),
      prioridade = v_prio, responsavel_id = v_resp, prazo = v_prazo, minutos_estimados = v_total_min,
      valor_total = v_total_valor + v_total_produtos, valor_servicos = v_total_valor, valor_produtos = v_total_produtos,
      avisar_whatsapp = v_avisar,
      entrega_forma_id = v_forma.id, entrega_forma = v_forma.nome, entrega_endereco = v_endereco
    where id = p_id;
    delete from public.os_itens where ordem_id = p_id;
    delete from public.os_produtos where ordem_id = p_id;
    perform app.os_evento(p_empresa_id, p_id, 'editada', null, null, null);
  end if;

  insert into public.os_itens (empresa_id, ordem_id, servico_id, descricao, quantidade, unidade, minutos_estimados, valor_unitario, posicao)
  select p_empresa_id, v_id, nullif(x ->> 'servico_id', '')::uuid, x ->> 'descricao', (x ->> 'quantidade')::numeric, x ->> 'unidade',
         (x ->> 'minutos')::numeric, (x ->> 'valor')::numeric, (x ->> 'posicao')::int
    from jsonb_array_elements(v_itens) x;

  if v_calc is not null then
    insert into public.os_produtos (empresa_id, ordem_id, produto_id, codigo, descricao, unidade, pecas, comprimento_m, quantidade,
                                    preco_tabela, preco_unitario, desconto, total, posicao)
    select p_empresa_id, v_id, (x.v ->> 'produto_id')::uuid, x.v ->> 'codigo', left(x.v ->> 'descricao', 200), x.v ->> 'unidade',
           nullif(x.v ->> 'pecas', '')::numeric, nullif(x.v ->> 'comprimento_m', '')::numeric, (x.v ->> 'quantidade')::numeric,
           nullif(x.v ->> 'preco_tabela', '')::numeric, (x.v ->> 'preco_unitario')::numeric, (x.v ->> 'desconto')::numeric,
           (x.v ->> 'total')::numeric, x.n::int
      from jsonb_array_elements(v_calc -> 'itens') with ordinality x(v, n);
  end if;

  if p_id is null then
    update public.os_ordens set previsao = app.os_previsao_por_setor(p_empresa_id, app.os_minutos_setores(v_id), v_prio, v_id) where id = v_id;
  end if;
  return v_id;
end;
$$;

-- 6. Finalizar a venda e gerar a OS na mesma transação (ou nenhuma das duas)
create or replace function public.gestao_venda_finalizar_com_os(p_empresa_id uuid, p_dados jsonb, p_os jsonb, p_iniciada_em timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res jsonb;
  v_venda_id uuid;
  v_os uuid;
begin
  if (p_os is null or jsonb_typeof(p_os) <> 'object') and app.os_venda_obrigatoria(p_empresa_id) then
    raise exception 'Nesta loja toda venda sai com uma ordem de serviço: escolha a forma de entrega no quadro da OS.';
  end if;
  v_res := public.gestao_venda_finalizar(p_empresa_id, p_dados);
  v_venda_id := (v_res ->> 'id')::uuid;
  -- Início da venda: quando o primeiro item entrou no caixa (até 12 h antes de finalizar)
  if p_iniciada_em is not null then
    update public.vendas set iniciada_em = least(greatest(p_iniciada_em, created_at - interval '12 hours'), created_at) where id = v_venda_id;
  end if;
  if p_os is not null and jsonb_typeof(p_os) = 'object' then
    v_os := public.os_salvar(p_empresa_id, null, (p_os - 'produtos') || jsonb_build_object('venda_id', v_venda_id));
    return v_res || jsonb_build_object('os_id', v_os, 'os_numero', (select numero from public.os_ordens where id = v_os));
  end if;
  return v_res;
end;
$$;
revoke all on function public.gestao_venda_finalizar_com_os(uuid, jsonb, jsonb, timestamptz) from public, anon;
grant execute on function public.gestao_venda_finalizar_com_os(uuid, jsonb, jsonb, timestamptz) to authenticated;

-- Trava no banco: com a opção ligada, a venda só fica gravada se tiver OS
-- (conferido no fim da transação, depois de a OS ser criada)
create or replace function app.tg_venda_exige_os()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.tipo = 'venda' and new.status <> 'cancelada' and app.os_venda_obrigatoria(new.empresa_id)
     and not exists (select 1 from public.os_ordens o where o.venda_id = new.id and o.etapa <> 'cancelada') then
    raise exception 'Nesta loja toda venda sai com uma ordem de serviço: escolha a forma de entrega no quadro da OS.';
  end if;
  return null;
end;
$$;
create constraint trigger vendas_exige_os after insert on public.vendas
  deferrable initially deferred for each row execute function app.tg_venda_exige_os();

-- Venda cancelada: a OS dela (ainda não entregue e sem recebimento) é cancelada junto
create or replace function app.tg_venda_cancelada_os()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.os_ordens;
  v_motivo text := 'Venda nº ' || new.numero || ' cancelada';
begin
  if new.status = 'cancelada' and old.status <> 'cancelada' then
    for o in select * from public.os_ordens where venda_id = new.id and etapa <> 'cancelada' for update loop
      if o.etapa <> 'entregue' and o.valor_recebido + o.valor_a_receber = 0 then
        update public.os_ordens set
          minutos_execucao = round(minutos_execucao + case when etapa = 'execucao' and not pausada and execucao_desde is not null
                                                           then extract(epoch from now() - execucao_desde) / 60 else 0 end, 2),
          etapa = 'cancelada', execucao_desde = null, pausada = false, pausada_em = null, pausa_motivo = null,
          cancelada_em = now(), cancelada_motivo = v_motivo
        where id = o.id;
        perform app.os_evento(o.empresa_id, o.id, 'cancelada', o.etapa, 'cancelada', v_motivo);
      else
        perform app.os_evento(o.empresa_id, o.id, 'aviso', null, null,
          v_motivo || case when o.etapa = 'entregue' then ' depois da entrega.' else '. Estorne o recebimento da OS e cancele-a.' end);
      end if;
    end loop;
  end if;
  return null;
end;
$$;
create trigger vendas_cancelada_os after update of status on public.vendas
  for each row execute function app.tg_venda_cancelada_os();

-- 7. Consultas: a OS da venda (na página da venda) e os itens da venda (na OS)
create or replace function public.os_da_venda(p_venda_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.vendas;
begin
  select * into v from public.vendas where id = p_venda_id;
  if v.id is null then
    raise exception 'Venda não encontrada.';
  end if;
  if not (app.pode(v.empresa_id, 'gestao.vender') or app.pode(v.empresa_id, 'os.operar')) then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object('id', o.id, 'numero', o.numero, 'etapa', o.etapa, 'pausada', o.pausada, 'entrega_forma', o.entrega_forma,
             'entrega_endereco', o.entrega_endereco, 'aberta_em', o.aberta_em, 'iniciada_em', o.iniciada_em, 'pronta_em', o.pronta_em,
             'entregue_em', o.entregue_em, 'prazo', o.prazo, 'retirado_por', o.retirado_por, 'valor_total', o.valor_total,
             'valor_recebido', o.valor_recebido, 'valor_a_receber', o.valor_a_receber,
             'responsavel', (select e.nome from public.os_equipe e where e.id = o.responsavel_id),
             'servicos', coalesce((select jsonb_agg(jsonb_build_object('descricao', i.descricao, 'quantidade', i.quantidade, 'unidade', i.unidade,
                                    'valor', round(i.valor_unitario * i.quantidade, 2)) order by i.posicao) from public.os_itens i where i.ordem_id = o.id), '[]'::jsonb))
      from public.os_ordens o
     where o.venda_id = p_venda_id
     order by (o.etapa = 'cancelada'), o.aberta_em desc
     limit 1);
end;
$$;
revoke all on function public.os_da_venda(uuid) from public, anon;
grant execute on function public.os_da_venda(uuid) to authenticated;

create or replace function public.os_itens_da_venda(p_ordem_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  o public.os_ordens;
begin
  select * into o from public.os_ordens where id = p_ordem_id;
  if o.id is null then
    raise exception 'Ordem de serviço não encontrada.';
  end if;
  perform app.os_exigir_venda(o.empresa_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object('codigo', i.codigo, 'descricao', i.descricao, 'unidade', i.unidade, 'pecas', i.pecas,
                                        'comprimento_m', i.comprimento_m, 'quantidade', i.quantidade) order by i.ordem)
      from public.venda_itens i where i.venda_id = o.venda_id and o.venda_id is not null), '[]'::jsonb);
end;
$$;
revoke all on function public.os_itens_da_venda(uuid) from public, anon;
grant execute on function public.os_itens_da_venda(uuid) to authenticated;

-- 8. Relatório de tempos: início da venda → venda finalizada → OS finalizada
create or replace function public.os_relatorio_vendas(p_empresa_id uuid, p_de date, p_ate date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.os_exigir(p_empresa_id, 'os.gerenciar');
  if p_de is null or p_ate is null or p_ate < p_de or p_ate - p_de > 400 then
    raise exception 'Escolha um período de até 400 dias.';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'os_id', o.id, 'os_numero', o.numero, 'etapa', o.etapa, 'venda_numero', v.numero, 'cliente', o.cliente_nome,
             'vendedor', coalesce(lv.nome, pf.nome), 'entrega_forma', coalesce(o.entrega_forma, 'Sem forma'),
             'meta_minutos', f.meta_minutos, 'iniciada_em', v.iniciada_em, 'finalizada_em', v.created_at,
             'entregue_em', o.entregue_em, 'valor_venda', v.total) order by v.created_at)
      from public.os_ordens o
      join public.vendas v on v.id = o.venda_id
      left join public.os_entrega_formas f on f.id = o.entrega_forma_id
      left join public.loja_vendedores lv on lv.id = v.loja_vendedor_id
      left join public.perfis pf on pf.id = v.vendedor_id
     where o.empresa_id = p_empresa_id and o.etapa <> 'cancelada' and v.status <> 'cancelada'
       and (v.created_at at time zone 'America/Araguaina')::date between p_de and p_ate), '[]'::jsonb);
end;
$$;
revoke all on function public.os_relatorio_vendas(uuid, date, date) from public, anon;
grant execute on function public.os_relatorio_vendas(uuid, date, date) to authenticated;

-- 9. Serviços das OS para escolher na venda (quem vende pode não operar as OS)
create or replace function public.os_servicos_para_venda(p_empresa_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform app.os_exigir_venda(p_empresa_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome, 'unidade', s.unidade, 'valor_unitario', s.valor_unitario) order by s.nome)
      from public.os_servicos s where s.empresa_id = p_empresa_id and s.ativo), '[]'::jsonb);
end;
$$;
revoke all on function public.os_servicos_para_venda(uuid) from public, anon;
grant execute on function public.os_servicos_para_venda(uuid) to authenticated;
