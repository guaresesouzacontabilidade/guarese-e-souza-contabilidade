-- Alertas personalizados (Catarinense Tech, etapa 4 do celular).
--
-- Cada pessoa escolhe, em cada empresa, os avisos que quer receber e quando:
--   guia_vencendo          guia de imposto sem pagamento, N dias antes (0 = no dia)
--   conta_pagar            conta a pagar em aberto, N dias antes do vencimento
--   conta_receber_atrasada conta a receber ainda em aberto N dias depois do vencimento
--   saldo_baixo            saldo disponível abaixo de um valor (avisa quando cai e lembra a cada 7 dias)
--   documento_pendente     documento pedido pelo escritório, N dias antes do prazo
--
-- A rotina diária confere e manda o aviso no portal e no aparelho (e por
-- e-mail, se a pessoa pedir). Antes de avisar, confere de novo se a pessoa
-- ainda tem acesso àquela informação. Nunca avisa duas vezes no mesmo dia.

create table public.alertas_pessoais (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.perfis(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  tipo text not null check (tipo in ('guia_vencendo', 'conta_pagar', 'conta_receber_atrasada', 'saldo_baixo', 'documento_pendente')),
  parametro numeric(15, 2) not null check (parametro >= 0),
  por_email boolean not null default false,
  ativo boolean not null default true,
  -- saldo_baixo: o saldo estava abaixo no último dia conferido
  abaixo boolean not null default false,
  ultimo_aviso_em date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint alertas_pessoais_unico unique (user_id, empresa_id, tipo)
);
create index alertas_pessoais_ativos_idx on public.alertas_pessoais (empresa_id) where ativo;
create trigger alertas_pessoais_updated_at before update on public.alertas_pessoais
  for each row execute function app.tg_updated_at();

alter table public.alertas_pessoais enable row level security;
-- Cada um vê só os próprios alertas; gravar só pela função (que confere o acesso)
create policy alertas_pessoais_leitura on public.alertas_pessoais for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.alertas_pessoais to authenticated;
revoke insert, update, delete on public.alertas_pessoais from authenticated, anon;

-- Que acesso cada alerta exige
create or replace function app.alerta_permissao(p_tipo text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_tipo in ('guia_vencendo', 'documento_pendente') then 'documentos.ver' else 'financeiro.ver' end;
$$;

-- A pessoa (não quem está logado) pode ver aquilo nesta empresa? Para a rotina.
create or replace function app.membro_pode(p_user_id uuid, p_empresa_id uuid, p_permissao text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
           select 1 from public.perfis p
            where p.id = p_user_id and p.ativo and p.tipo = 'admin'
              and exists (select 1 from public.empresas e where e.id = p_empresa_id)
         )
      or exists (
           select 1 from public.empresa_membros m
             join public.perfis p on p.id = m.user_id and p.ativo
            where m.empresa_id = p_empresa_id and m.user_id = p_user_id and m.ativo
              and p_permissao = any (m.permissoes)
         );
$$;

-- Salva (ou desliga) um alerta da pessoa logada
create or replace function public.alerta_salvar(p_empresa_id uuid, p_tipo text, p_ativo boolean, p_parametro numeric, p_por_email boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Entre no portal para configurar alertas.' using errcode = '42501';
  end if;
  if p_tipo not in ('guia_vencendo', 'conta_pagar', 'conta_receber_atrasada', 'saldo_baixo', 'documento_pendente') then
    raise exception 'Alerta desconhecido.' using errcode = '22023';
  end if;
  perform app.exigir(p_empresa_id, app.alerta_permissao(p_tipo));
  if p_parametro is null or p_parametro < 0 then
    raise exception 'Informe um valor válido.' using errcode = '22023';
  end if;
  if p_tipo <> 'saldo_baixo' and (p_parametro <> trunc(p_parametro) or p_parametro > 60) then
    raise exception 'Escolha de 0 a 60 dias.' using errcode = '22023';
  end if;
  if p_tipo = 'saldo_baixo' and p_parametro > 999999999 then
    raise exception 'Valor alto demais.' using errcode = '22023';
  end if;
  insert into public.alertas_pessoais (user_id, empresa_id, tipo, parametro, por_email, ativo)
  values (auth.uid(), p_empresa_id, p_tipo, p_parametro, coalesce(p_por_email, false), coalesce(p_ativo, true))
  on conflict (user_id, empresa_id, tipo) do update
    set parametro = excluded.parametro, por_email = excluded.por_email, ativo = excluded.ativo,
        -- mudou o limite do saldo: volta a avisar se já estiver abaixo
        abaixo = case when public.alertas_pessoais.parametro <> excluded.parametro then false else public.alertas_pessoais.abaixo end
  returning id into v_id;
  return v_id;
end;
$$;

-- O que o alerta diria hoje (titulo nulo = nada a avisar). `abaixo` só vale para o saldo.
create or replace function app.alerta_avaliar(a public.alertas_pessoais, p_hoje date, out titulo text, out corpo text, out link text, out abaixo boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_base text := '/e/' || a.empresa_id::text;
  v_dias int := a.parametro::int;
  v_alvo date;
  v_qtd int;
  v_total numeric;
  v_nomes text;
  v_saldo numeric;
  v_contas int;
begin
  if a.tipo = 'guia_vencendo' then
    v_alvo := p_hoje + v_dias;
    select count(*), coalesce(sum(d.valor), 0),
           string_agg(coalesce(d.titulo, 'Guia') || case when d.valor is not null then ' (' || app.moeda_br(d.valor) || ')' else '' end, '; ' order by d.titulo)
      into v_qtd, v_total, v_nomes
      from public.documentos d
     where d.empresa_id = a.empresa_id and d.direcao = 'escritorio' and d.categoria_codigo = 'esc_guia'
       and d.publicado_em is not null and d.excluido_em is null and d.vencimento = v_alvo
       and not exists (select 1 from public.guia_pagamentos g where g.guia_documento_id = d.id);
    if v_qtd > 0 then
      titulo := case when v_dias = 0 then v_qtd || ' guia(s) de imposto vencem hoje' else v_qtd || ' guia(s) de imposto vencem em ' || v_dias || ' dia(s)' end;
      corpo := left(v_nomes, 400) || '. Vencimento: ' || to_char(v_alvo, 'DD/MM/YYYY') || '.';
      link := v_base || '/agenda';
    end if;

  elsif a.tipo in ('conta_pagar', 'conta_receber_atrasada') then
    v_alvo := case when a.tipo = 'conta_pagar' then p_hoje + v_dias else p_hoje - v_dias end;
    select count(*), coalesce(sum(l.valor_previsto - l.valor_baixado), 0),
           string_agg(l.descricao, '; ' order by l.valor_previsto - l.valor_baixado desc)
      into v_qtd, v_total, v_nomes
      from public.lancamentos l
     where l.empresa_id = a.empresa_id
       and l.tipo = case when a.tipo = 'conta_pagar' then 'pagar' else 'receber' end
       and l.status_revisao = 'confirmado' and l.situacao in ('aberto', 'parcial')
       and l.data_vencimento = v_alvo;
    if v_qtd > 0 then
      if a.tipo = 'conta_pagar' then
        titulo := case when v_dias = 0 then v_qtd || ' conta(s) a pagar vencem hoje' else v_qtd || ' conta(s) a pagar vencem em ' || v_dias || ' dia(s)' end
                  || ': ' || app.moeda_br(v_total);
        link := v_base || '/financeiro/pagar';
      else
        titulo := v_qtd || ' conta(s) a receber em atraso' || case when v_dias > 0 then ' há ' || v_dias || ' dia(s)' else ' (venceram hoje)' end
                  || ': ' || app.moeda_br(v_total);
        link := v_base || '/financeiro/receber';
      end if;
      corpo := left(v_nomes, 400) || '. Vencimento: ' || to_char(v_alvo, 'DD/MM/YYYY') || '.';
    end if;

  elsif a.tipo = 'saldo_baixo' then
    select count(*), coalesce(sum(coalesce(public.saldo_conta(c.id, p_hoje), c.saldo_inicial)), 0)
      into v_contas, v_saldo
      from public.contas_financeiras c
     where c.empresa_id = a.empresa_id and c.ativa and c.compoe_saldo_disponivel;
    if v_contas = 0 then
      abaixo := false;
      return;
    end if;
    abaixo := v_saldo < a.parametro;
    if abaixo and (not a.abaixo or a.ultimo_aviso_em is null or a.ultimo_aviso_em <= p_hoje - 7) then
      titulo := 'Saldo abaixo de ' || app.moeda_br(a.parametro);
      corpo := 'O saldo disponível em caixa e bancos é de ' || app.moeda_br(v_saldo) || ' hoje, ' || to_char(p_hoje, 'DD/MM/YYYY') || '.';
      link := v_base || '/financeiro/caixa';
    end if;

  elsif a.tipo = 'documento_pendente' then
    v_alvo := p_hoje + v_dias;
    select count(*), string_agg(i.titulo, '; ' order by i.titulo)
      into v_qtd, v_nomes
      from public.checklist_itens i
     where i.empresa_id = a.empresa_id and i.status in ('pendente', 'correcao') and i.prazo = v_alvo;
    if v_qtd > 0 then
      titulo := case when v_dias = 0 then v_qtd || ' documento(s) com prazo hoje' else v_qtd || ' documento(s) com prazo em ' || v_dias || ' dia(s)' end;
      corpo := left(v_nomes, 400) || '. Prazo: ' || to_char(v_alvo, 'DD/MM/YYYY') || '.';
      link := v_base || '/pendencias';
    end if;
  end if;
end;
$$;

-- Prévia para a tela: o que os alertas da pessoa avisariam hoje (com o acesso dela)
create or replace function public.alertas_previa(p_empresa_id uuid)
returns table (tipo text, titulo text, corpo text, link text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a public.alertas_pessoais;
  r record;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  for a in select * from public.alertas_pessoais x where x.user_id = auth.uid() and x.empresa_id = p_empresa_id and x.ativo order by x.tipo loop
    continue when not app.pode(p_empresa_id, app.alerta_permissao(a.tipo));
    -- Na prévia o saldo mostra a situação de hoje, mesmo se já avisou
    a.abaixo := false;
    a.ultimo_aviso_em := null;
    select * into r from app.alerta_avaliar(a, v_hoje);
    if r.titulo is not null then
      tipo := a.tipo; titulo := r.titulo; corpo := r.corpo; link := r.link;
      return next;
    end if;
  end loop;
end;
$$;

-- Rotina diária: manda os avisos (uma vez por dia por alerta, no máximo)
create or replace function public.rotina_alertas_pessoais()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.alertas_pessoais;
  r record;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_avisos int := 0;
  v_pulados int := 0;
begin
  for a in
    select x.* from public.alertas_pessoais x join public.empresas e on e.id = x.empresa_id
     where x.ativo and e.ativa
       and (x.ultimo_aviso_em is null or x.ultimo_aviso_em < v_hoje)
       and not (app.alerta_permissao(x.tipo) = 'financeiro.ver' and 'financeiro' = any (coalesce(e.ferramentas_desligadas, '{}')))
  loop
    if not app.membro_pode(a.user_id, a.empresa_id, app.alerta_permissao(a.tipo)) then
      v_pulados := v_pulados + 1;
      continue;
    end if;
    select * into r from app.alerta_avaliar(a, v_hoje);
    if r.titulo is not null then
      perform app.notificar(a.user_id, a.empresa_id, 'alerta_pessoal', r.titulo, r.corpo, r.link, a.por_email);
      update public.alertas_pessoais set ultimo_aviso_em = v_hoje, abaixo = coalesce(r.abaixo, abaixo) where id = a.id;
      v_avisos := v_avisos + 1;
    elsif r.abaixo is not null and r.abaixo is distinct from a.abaixo then
      update public.alertas_pessoais set abaixo = r.abaixo where id = a.id;
    end if;
  end loop;
  return jsonb_build_object('avisos', v_avisos, 'sem_acesso', v_pulados);
end;
$$;

revoke all on function public.alerta_salvar(uuid, text, boolean, numeric, boolean), public.alertas_previa(uuid) from public, anon;
grant execute on function public.alerta_salvar(uuid, text, boolean, numeric, boolean), public.alertas_previa(uuid) to authenticated;
revoke all on function public.rotina_alertas_pessoais() from public, anon, authenticated;
grant execute on function public.rotina_alertas_pessoais() to service_role;
revoke all on function app.alerta_avaliar(public.alertas_pessoais, date), app.membro_pode(uuid, uuid, text) from public, anon, authenticated;
grant execute on function app.alerta_avaliar(public.alertas_pessoais, date), app.membro_pode(uuid, uuid, text) to service_role;
