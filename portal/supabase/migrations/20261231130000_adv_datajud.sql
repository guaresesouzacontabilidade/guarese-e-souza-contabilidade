-- Escritório de advocacia × DataJud (API Pública do CNJ).
-- O portal consulta, pelo servidor, a capa e as movimentações dos processos
-- (só o número do processo vai ao CNJ) e grava as movimentações novas nos
-- andamentos, marcadas como "do tribunal", sem repetir. A chave de acesso fica
-- cifrada numa tabela que o navegador não lê (como a do assistente de IA);
-- sem ela, a consulta fica desconectada. Os andamentos do tribunal seguem o
-- mesmo sigilo dos outros (só quem vê o processo). Só o servidor grava os
-- andamentos do tribunal (ninguém consegue criar um "do tribunal" pela tela).

-- Configuração da integração (administrador do escritório de contabilidade)
create table public.escritorio_datajud (
  id smallint primary key default 1 check (id = 1),
  ativa boolean not null default false,
  -- Só os 4 últimos caracteres da chave, para o administrador reconhecer qual está cadastrada
  chave_final text check (chave_final is null or chave_final ~ '^[A-Za-z0-9+/=_-]{4}$'),
  testada_em timestamptz,
  teste_ok boolean,
  teste_erro text check (teste_erro is null or length(teste_erro) <= 300),
  atualizado_por uuid references public.perfis(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table public.escritorio_datajud_segredo (
  id smallint primary key default 1 check (id = 1) references public.escritorio_datajud(id) on delete cascade,
  chave_cifrada text not null check (chave_cifrada ~ '^v[0-9]+:[A-Za-z0-9+/=]+$' and length(chave_cifrada) <= 2000),
  created_at timestamptz not null default now()
);
insert into public.escritorio_datajud (id) values (1) on conflict do nothing;
create trigger escritorio_datajud_updated_at before update on public.escritorio_datajud for each row execute function app.tg_updated_at();

alter table public.escritorio_datajud enable row level security;
alter table public.escritorio_datajud_segredo enable row level security;
create policy escritorio_datajud_leitura on public.escritorio_datajud for select to authenticated using ((select app.is_admin()));
revoke all on public.escritorio_datajud, public.escritorio_datajud_segredo from anon, authenticated;
grant select on public.escritorio_datajud to authenticated;
grant select, insert, update, delete on public.escritorio_datajud, public.escritorio_datajud_segredo to service_role;

create or replace function public.escritorio_datajud_salvar_chave(p_chave_cifrada text, p_chave_final text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'Só o administrador do escritório cadastra a chave do DataJud.' using errcode = '42501';
  end if;
  if p_chave_cifrada is null then
    delete from public.escritorio_datajud_segredo where id = 1;
    update public.escritorio_datajud
       set ativa = false, chave_final = null, testada_em = null, teste_ok = null, teste_erro = null, atualizado_por = auth.uid()
     where id = 1;
    return;
  end if;
  insert into public.escritorio_datajud_segredo (id, chave_cifrada) values (1, p_chave_cifrada)
  on conflict (id) do update set chave_cifrada = excluded.chave_cifrada, created_at = now();
  update public.escritorio_datajud
     set chave_final = p_chave_final, testada_em = null, teste_ok = null, teste_erro = null, atualizado_por = auth.uid()
   where id = 1;
end;
$$;

create or replace function public.escritorio_datajud_registrar_teste(p_ok boolean, p_erro text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'Só o administrador do escritório testa a conexão com o DataJud.' using errcode = '42501';
  end if;
  update public.escritorio_datajud
     set testada_em = now(), teste_ok = p_ok, teste_erro = nullif(left(coalesce(p_erro, ''), 300), ''),
         -- Chave que passou no teste liga a consulta; a que falhou desliga
         ativa = p_ok, atualizado_por = auth.uid()
   where id = 1;
end;
$$;

create or replace function public.escritorio_datajud_configurar(p_ativa boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'Só o administrador do escritório liga ou desliga o DataJud.' using errcode = '42501';
  end if;
  if p_ativa and not exists (select 1 from public.escritorio_datajud_segredo where id = 1) then
    raise exception 'Cadastre a chave do DataJud antes de ligar a consulta.';
  end if;
  update public.escritorio_datajud set ativa = p_ativa, atualizado_por = auth.uid() where id = 1;
end;
$$;

-- Situação da consulta para as telas do escritório de advocacia (sem a chave)
create or replace function public.adv_datajud_conectado()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select d.ativa from public.escritorio_datajud d where d.id = 1), false)
     and exists (select 1 from public.escritorio_datajud_segredo s where s.id = 1);
$$;

revoke execute on function public.escritorio_datajud_salvar_chave(text, text) from public, anon;
revoke execute on function public.escritorio_datajud_registrar_teste(boolean, text) from public, anon;
revoke execute on function public.escritorio_datajud_configurar(boolean) from public, anon;
revoke execute on function public.adv_datajud_conectado() from public, anon;
grant execute on function public.escritorio_datajud_salvar_chave(text, text) to authenticated;
grant execute on function public.escritorio_datajud_registrar_teste(boolean, text) to authenticated;
grant execute on function public.escritorio_datajud_configurar(boolean) to authenticated;
grant execute on function public.adv_datajud_conectado() to authenticated, service_role;

-- Conferência diária de cada escritório (quem gerencia a empresa liga ou desliga)
alter table public.adv_config add column datajud_automatico boolean not null default true;

create or replace function public.adv_datajud_configurar(p_empresa_id uuid, p_automatico boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.exigir_gestao(p_empresa_id, 'gestao.gerenciar');
  perform app.exigir_adv_ligada(p_empresa_id);
  insert into public.adv_config (empresa_id, datajud_automatico, atualizado_por) values (p_empresa_id, coalesce(p_automatico, true), auth.uid())
  on conflict (empresa_id) do update set datajud_automatico = excluded.datajud_automatico, atualizado_por = auth.uid();
end;
$$;
revoke execute on function public.adv_datajud_configurar(uuid, boolean) from public, anon;
grant execute on function public.adv_datajud_configurar(uuid, boolean) to authenticated;

-- Capa e situação da última consulta de cada processo
alter table public.adv_processos
  add column tribunal_capa jsonb check (tribunal_capa is null or (jsonb_typeof(tribunal_capa) = 'object' and pg_column_size(tribunal_capa) < 20000)),
  add column tribunal_situacao text check (tribunal_situacao in ('ok', 'nao_encontrado', 'erro')),
  add column tribunal_erro text check (tribunal_erro is null or length(tribunal_erro) <= 300),
  add column tribunal_consultado_em timestamptz;

-- Andamentos do tribunal: origem e a chave que evita repetir a mesma movimentação
alter table public.adv_andamentos
  add column origem text not null default 'manual' check (origem in ('manual', 'tribunal')),
  add column tribunal_chave text check (tribunal_chave is null or length(tribunal_chave) <= 300),
  add column tribunal_codigo int,
  add constraint adv_andamentos_tribunal_ck check ((origem = 'tribunal') = (tribunal_chave is not null));
create unique index adv_andamentos_tribunal_uk on public.adv_andamentos (processo_id, tribunal_chave) where tribunal_chave is not null;

-- Grava o resultado de uma consulta (só o servidor: a tela confere o acesso ao
-- processo antes; a rotina diária consulta os processos dos escritórios que
-- deixaram a conferência ligada). Devolve quantas movimentações eram novas.
create or replace function public.adv_datajud_registrar(p_processo_id uuid, p_dados jsonb, p_notificar boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.adv_processos;
  v_situacao text := p_dados ->> 'situacao';
  v_novos int := 0;
  v_mov jsonb;
  v_tipo text;
  v_numero text;
  v_destino uuid;
begin
  select * into v from public.adv_processos where id = p_processo_id for update;
  if v.id is null then
    raise exception 'Processo não encontrado.';
  end if;
  if v_situacao is null or v_situacao not in ('ok', 'nao_encontrado', 'erro') then
    raise exception 'Situação da consulta inválida.';
  end if;
  if jsonb_typeof(coalesce(p_dados -> 'movimentos', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_dados -> 'movimentos', '[]'::jsonb)) > 3000 then
    raise exception 'Movimentações inválidas.';
  end if;
  for v_mov in select * from jsonb_array_elements(coalesce(p_dados -> 'movimentos', '[]'::jsonb)) loop
    v_tipo := coalesce(v_mov ->> 'tipo', 'andamento');
    if v_tipo not in ('andamento', 'despacho', 'decisao', 'sentenca', 'audiencia', 'publicacao', 'protocolo') then
      v_tipo := 'andamento';
    end if;
    insert into public.adv_andamentos (empresa_id, processo_id, data, tipo, descricao, criado_por, autor_nome, origem, tribunal_chave, tribunal_codigo)
    values (v.empresa_id, v.id, (v_mov ->> 'data')::date, v_tipo, left(btrim(v_mov ->> 'descricao'), 4000), null, 'Tribunal (DataJud)', 'tribunal',
            left(v_mov ->> 'chave', 300), nullif(v_mov ->> 'codigo', '')::int)
    on conflict (processo_id, tribunal_chave) where tribunal_chave is not null do nothing;
    if found then
      v_novos := v_novos + 1;
    end if;
  end loop;
  update public.adv_processos
     set tribunal_situacao = v_situacao,
         tribunal_erro = case when v_situacao = 'erro' then left(coalesce(p_dados ->> 'erro', 'Falha na consulta.'), 300) end,
         tribunal_capa = case when v_situacao = 'ok' and jsonb_typeof(p_dados -> 'capa') = 'object' then p_dados -> 'capa' else tribunal_capa end,
         tribunal_consultado_em = now()
   where id = v.id;
  -- Aviso no sino do responsável e da equipe do processo (sem e-mail: o processo é sigiloso)
  if p_notificar and v_novos > 0 then
    v_numero := substr(v.numero, 1, 7) || '-' || substr(v.numero, 8, 2) || '.' || substr(v.numero, 10, 4) || '.' || substr(v.numero, 14, 1) || '.' || substr(v.numero, 15, 2) || '.' || substr(v.numero, 17, 4);
    for v_destino in
      select distinct a.perfil_id from public.adv_advogados a
       where a.perfil_id is not null and a.ativo
         and (a.id = v.responsavel_id or a.id in (select pa.advogado_id from public.adv_processo_advogados pa where pa.processo_id = v.id))
    loop
      perform app.notificar(v_destino, v.empresa_id, 'adv_tribunal', 'Movimentação nova no processo ' || v_numero,
        v_novos || case when v_novos = 1 then ' movimentação nova do tribunal' else ' movimentações novas do tribunal' end || '. Veja nos andamentos.',
        '/e/' || v.empresa_id || '/advocacia/processos/' || v.id, false);
    end loop;
  end if;
  return jsonb_build_object('novos', v_novos);
end;
$$;
revoke execute on function public.adv_datajud_registrar(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.adv_datajud_registrar(uuid, jsonb, boolean) to service_role;

-- Usa a vara, a classe e o assunto que o tribunal informa (quem pode editar o processo)
create or replace function public.adv_processo_aplicar_capa(p_processo_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.adv_processos := app.adv_exigir_processo(p_processo_id);
begin
  perform app.adv_eu(v.empresa_id);
  if v.tribunal_capa is null then
    raise exception 'Busque o processo no tribunal antes.';
  end if;
  update public.adv_processos
     set orgao = coalesce(nullif(left(v.tribunal_capa ->> 'orgao', 150), ''), orgao),
         classe = coalesce(nullif(left(v.tribunal_capa ->> 'classe', 150), ''), classe),
         assunto = coalesce(nullif(left(v.tribunal_capa ->> 'assuntos', 200), ''), assunto),
         distribuido_em = coalesce(distribuido_em, nullif(v.tribunal_capa ->> 'ajuizamento', '')::date)
   where id = v.id;
end;
$$;
revoke execute on function public.adv_processo_aplicar_capa(uuid) from public, anon;
grant execute on function public.adv_processo_aplicar_capa(uuid) to authenticated;

-- Rotina diária: uma tarefa por escritório com a conferência ligada (pela fila)
create or replace function public.rotina_adv_datajud()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n int := 0;
begin
  if not public.adv_datajud_conectado() then
    return jsonb_build_object('agendados', 0, 'motivo', 'desconectado');
  end if;
  for r in
    select g.empresa_id from public.gestao_config g
      join public.empresas e on e.id = g.empresa_id and e.ativa
      left join public.adv_config c on c.empresa_id = g.empresa_id
     where g.ativa and g.modalidade = 'advocacia' and coalesce(c.datajud_automatico, true)
       and exists (select 1 from public.adv_processos p where p.empresa_id = g.empresa_id and p.situacao = 'ativo' and p.numero is not null)
  loop
    perform app.enfileirar('adv_datajud', jsonb_build_object('empresa_id', r.empresa_id), r.empresa_id,
                           'datajud:' || r.empresa_id::text || ':' || to_char(app.hoje(), 'YYYY-MM-DD'), now(), 150);
    n := n + 1;
  end loop;
  return jsonb_build_object('agendados', n);
end;
$$;
revoke execute on function public.rotina_adv_datajud() from public, anon, authenticated;
grant execute on function public.rotina_adv_datajud() to service_role;
