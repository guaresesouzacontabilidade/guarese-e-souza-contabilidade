-- OS: novo prazo combinado (o prazo dado na abertura não muda na edição; a
-- recombinação guarda o prazo original, quem recombinou, quando e o motivo),
-- dados do entregador na entrega e a foto do momento "Entrega".

-- -----------------------------------------------------------------------------
-- 1. Colunas
-- -----------------------------------------------------------------------------
alter table public.os_ordens
  add column prazo_original timestamptz,
  add column prazo_recombinado_em timestamptz,
  add column prazo_recombinado_por uuid references public.perfis(id) on delete set null,
  add column prazo_recombinado_por_nome text check (prazo_recombinado_por_nome is null or length(prazo_recombinado_por_nome) <= 120),
  add column prazo_recombinado_motivo text check (prazo_recombinado_motivo is null or length(prazo_recombinado_motivo) <= 300),
  add column prazo_recombinacoes integer not null default 0 check (prazo_recombinacoes >= 0),
  add column entregador_id uuid,
  add column entregador_nome text check (entregador_nome is null or length(entregador_nome) <= 120),
  add column entregador_telefone text check (entregador_telefone is null or entregador_telefone ~ '^[0-9]{10,11}$'),
  add column entregador_veiculo text check (entregador_veiculo is null or length(entregador_veiculo) <= 60);
alter table public.os_ordens add constraint os_ordens_entregador_fk
  foreign key (empresa_id, entregador_id) references public.os_equipe (empresa_id, id) on delete set null (entregador_id);

alter table public.os_eventos drop constraint os_eventos_tipo_check;
alter table public.os_eventos add constraint os_eventos_tipo_check check (tipo in (
  'criada', 'editada', 'etapa', 'pausa', 'retomada', 'responsavel', 'cancelada', 'pagamento', 'estorno', 'foto', 'aviso', 'nfe', 'prazo', 'entrega'
));

alter table public.os_fotos drop constraint os_fotos_momento_check;
alter table public.os_fotos add constraint os_fotos_momento_check check (momento in ('entrada', 'execucao', 'pronta', 'retirada', 'entrega', 'outro'));

-- -----------------------------------------------------------------------------
-- 2. O prazo combinado só muda pela recombinação; OS reaberta perde o entregador
-- -----------------------------------------------------------------------------
create or replace function app.tg_os_prazo_protegido()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.prazo is not null and new.prazo is distinct from old.prazo then
    -- A edição devolve o prazo arredondado no minuto: é o mesmo prazo
    if new.prazo is not null and date_trunc('minute', new.prazo) = date_trunc('minute', old.prazo) then
      new.prazo := old.prazo;
    elsif coalesce(current_setting('app.os_prazo_recombinar', true), '') is distinct from new.id::text then
      raise exception 'O prazo combinado não muda na edição. Use "Novo prazo combinado" na OS.';
    end if;
  end if;
  if old.etapa = 'entregue' and new.etapa <> 'entregue' then
    new.entregador_id := null;
    new.entregador_nome := null;
    new.entregador_telefone := null;
    new.entregador_veiculo := null;
  end if;
  return new;
end;
$$;
create trigger os_ordens_prazo_protegido before update on public.os_ordens
  for each row execute function app.tg_os_prazo_protegido();

-- -----------------------------------------------------------------------------
-- 3. Novo prazo combinado
-- -----------------------------------------------------------------------------
create or replace function public.os_recombinar_prazo(p_id uuid, p_prazo timestamptz, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.os_ordens;
  v_motivo text := nullif(left(trim(coalesce(p_motivo, '')), 300), '');
  v_nome text;
begin
  select * into o from public.os_ordens where id = p_id for update;
  if o.id is null then
    raise exception 'Ordem de serviço não encontrada.';
  end if;
  perform app.os_exigir(o.empresa_id, 'os.operar');
  if o.etapa in ('entregue', 'cancelada') then
    raise exception 'OS entregue ou cancelada não muda de prazo.';
  end if;
  if p_prazo is null then
    raise exception 'Informe o novo prazo.';
  end if;
  if v_motivo is null or length(v_motivo) < 3 then
    raise exception 'Informe o motivo do novo prazo.';
  end if;
  if p_prazo < o.created_at then
    raise exception 'O novo prazo não pode ser antes da abertura da OS.';
  end if;
  if o.prazo is not null and date_trunc('minute', p_prazo) = date_trunc('minute', o.prazo) then
    raise exception 'O novo prazo é igual ao prazo atual.';
  end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  perform set_config('app.os_prazo_recombinar', o.id::text, true);
  update public.os_ordens set
    prazo_original = case when prazo_recombinacoes = 0 then prazo else prazo_original end,
    prazo = p_prazo,
    prazo_recombinado_em = now(),
    prazo_recombinado_por = auth.uid(),
    prazo_recombinado_por_nome = left(v_nome, 120),
    prazo_recombinado_motivo = v_motivo,
    prazo_recombinacoes = prazo_recombinacoes + 1
  where id = o.id;
  perform set_config('app.os_prazo_recombinar', '', true);
  perform app.os_evento(o.empresa_id, o.id, 'prazo', null, null,
    'Novo prazo combinado: ' || to_char(p_prazo at time zone 'America/Araguaina', 'DD/MM/YYYY HH24:MI')
    || coalesce(' (era ' || to_char(o.prazo at time zone 'America/Araguaina', 'DD/MM/YYYY HH24:MI') || ')', '')
    || ' · ' || v_motivo);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Entrega com os dados do entregador (obrigatório quando a forma de entrega leva ao endereço)
-- -----------------------------------------------------------------------------
create or replace function public.os_entregar(p_id uuid, p_dados jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.os_ordens;
  c public.os_config;
  v_nome text := nullif(left(trim(coalesce(p_dados ->> 'retirado_por', '')), 120), '');
  v_doc text := nullif(left(trim(coalesce(p_dados ->> 'retirado_documento', '')), 30), '');
  v_ass text := nullif(p_dados ->> 'assinatura_caminho', '');
  v_falta numeric;
  v_ent_id uuid;
  v_ent_nome text := nullif(left(trim(coalesce(p_dados ->> 'entregador_nome', '')), 120), '');
  v_ent_tel text := nullif(regexp_replace(coalesce(p_dados ->> 'entregador_telefone', ''), '\D', '', 'g'), '');
  v_ent_veic text := nullif(left(upper(trim(coalesce(p_dados ->> 'entregador_veiculo', ''))), 60), '');
  v_equipe text;
  v_leva boolean := false;
begin
  select * into o from public.os_ordens where id = p_id for update;
  if o.id is null then
    raise exception 'Ordem de serviço não encontrada.';
  end if;
  perform app.os_exigir(o.empresa_id, 'os.operar');
  if o.etapa = 'entregue' then
    raise exception 'Esta OS já foi entregue.';
  end if;
  c := app.os_cfg(o.empresa_id);
  if v_ass is not null then
    if v_ass not like o.empresa_id::text || '/' || o.id::text || '/assinatura-%.png'
       or not exists (select 1 from storage.objects so where so.bucket_id = 'os-fotos' and so.name = v_ass) then
      raise exception 'A assinatura não chegou ao armazenamento. Assine de novo.';
    end if;
  end if;
  if c.exigir_assinatura and v_ass is null then
    raise exception 'Esta loja pede a assinatura de quem retira.';
  end if;
  if c.exigir_assinatura and v_nome is null then
    raise exception 'Informe o nome de quem retira.';
  end if;
  -- Entregador: alguém da equipe ou o nome digitado
  begin
    v_ent_id := nullif(p_dados ->> 'entregador_id', '')::uuid;
  exception when others then
    raise exception 'Entregador inválido.';
  end;
  if v_ent_id is not null then
    select nome into v_equipe from public.os_equipe where id = v_ent_id and empresa_id = o.empresa_id;
    if v_equipe is null then
      raise exception 'Entregador não encontrado na equipe.';
    end if;
    v_ent_nome := v_equipe;
  end if;
  if v_ent_tel is not null and length(v_ent_tel) not between 10 and 11 then
    raise exception 'Telefone do entregador inválido (DDD + número).';
  end if;
  if o.entrega_forma_id is not null then
    select pede_endereco into v_leva from public.os_entrega_formas where id = o.entrega_forma_id;
  end if;
  if coalesce(v_leva, false) and v_ent_nome is null then
    raise exception 'Informe quem fez a entrega (%).', coalesce(o.entrega_forma, 'entrega');
  end if;
  v_falta := o.valor_total - o.valor_recebido - o.valor_a_receber;
  if c.exigir_pagamento_entrega and v_falta > 0 then
    raise exception 'Falta receber R$ % desta OS antes da entrega.', to_char(v_falta, 'FM999G999G990D00');
  end if;
  update public.os_ordens set retirado_documento = v_doc, assinatura_caminho = v_ass,
    entregador_id = v_ent_id, entregador_nome = v_ent_nome, entregador_telefone = v_ent_tel, entregador_veiculo = v_ent_veic
  where id = o.id;
  perform set_config('app.os_entrega', o.id::text, true);
  perform public.os_mover(o.id, 'entregue', null, v_nome);
  perform set_config('app.os_entrega', '', true);
  if v_ent_nome is not null then
    perform app.os_evento(o.empresa_id, o.id, 'entrega', null, null,
      'Entregue por ' || v_ent_nome || coalesce(' · ' || v_ent_veic, ''));
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Foto do momento "Entrega"
-- -----------------------------------------------------------------------------
create or replace function public.os_foto_iniciar(p_ordem_id uuid, p_dados jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.os_ordens;
  v_mime text := lower(trim(coalesce(p_dados ->> 'mime', '')));
  v_momento text := coalesce(nullif(p_dados ->> 'momento', ''), 'outro');
  v_tamanho bigint;
  v_id uuid := gen_random_uuid();
  v_ext text;
  v_caminho text;
begin
  select * into o from public.os_ordens where id = p_ordem_id;
  if o.id is null then
    raise exception 'Ordem de serviço não encontrada.';
  end if;
  perform app.os_exigir(o.empresa_id, 'os.operar');
  if o.etapa = 'cancelada' then
    raise exception 'OS cancelada não recebe fotos.';
  end if;
  v_ext := case v_mime when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp'
                       when 'image/heic' then 'heic' when 'image/heif' then 'heif' end;
  if v_ext is null then
    raise exception 'Envie uma foto (JPG, PNG, WEBP ou HEIC).';
  end if;
  begin
    v_tamanho := (p_dados ->> 'tamanho')::bigint;
  exception when others then
    v_tamanho := null;
  end;
  if v_tamanho is null or v_tamanho <= 0 then
    raise exception 'Arquivo vazio.';
  end if;
  if v_tamanho > 10485760 then
    raise exception 'A foto pode ter até 10 MB.';
  end if;
  if v_momento not in ('entrada', 'execucao', 'pronta', 'retirada', 'entrega', 'outro') then
    v_momento := 'outro';
  end if;
  -- Envios que não terminaram há mais de uma hora não contam
  if (select count(*) from public.os_fotos
       where ordem_id = o.id and (confirmado_em is not null or created_at > now() - interval '1 hour')) >= 20 then
    raise exception 'Cada OS aceita até 20 fotos.';
  end if;
  v_caminho := o.empresa_id::text || '/' || o.id::text || '/' || v_id::text || '.' || v_ext;
  insert into public.os_fotos (id, empresa_id, ordem_id, caminho, mime, tamanho, momento, legenda)
  values (v_id, o.empresa_id, o.id, v_caminho, v_mime, v_tamanho, v_momento, nullif(left(trim(coalesce(p_dados ->> 'legenda', '')), 200), ''));
  return jsonb_build_object('foto_id', v_id, 'caminho', v_caminho);
end;
$$;


create or replace function public.os_foto_confirmar(p_foto_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.os_fotos;
  v_obj jsonb;
begin
  select * into f from public.os_fotos where id = p_foto_id;
  if f.id is null then
    raise exception 'Foto não encontrada.';
  end if;
  perform app.os_exigir(f.empresa_id, 'os.operar');
  if f.enviado_por is distinct from auth.uid() then
    raise exception 'Somente quem iniciou o envio pode confirmá-lo.';
  end if;
  if f.confirmado_em is not null then
    return;
  end if;
  select o.metadata into v_obj from storage.objects o where o.bucket_id = 'os-fotos' and o.name = f.caminho;
  if not found then
    raise exception 'A foto não chegou ao armazenamento. Tente enviar novamente.';
  end if;
  update public.os_fotos set confirmado_em = now(), tamanho = coalesce(nullif(v_obj ->> 'size', '')::bigint, tamanho) where id = f.id;
  perform app.os_evento(f.empresa_id, f.ordem_id, 'foto', null, null,
    'Foto ' || case f.momento when 'entrada' then 'do material recebido' when 'execucao' then 'durante o serviço'
                              when 'pronta' then 'do serviço pronto' when 'retirada' then 'da retirada'
                              when 'entrega' then 'da entrega' else 'anexada' end);
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Privilégios
-- -----------------------------------------------------------------------------
revoke execute on function app.tg_os_prazo_protegido() from public, anon, authenticated;
revoke execute on function public.os_recombinar_prazo(uuid, timestamptz, text) from public, anon;
grant execute on function public.os_recombinar_prazo(uuid, timestamptz, text) to authenticated, service_role;
revoke execute on function public.os_entregar(uuid, jsonb), public.os_foto_iniciar(uuid, jsonb), public.os_foto_confirmar(uuid) from public, anon;
grant execute on function public.os_entregar(uuid, jsonb), public.os_foto_iniciar(uuid, jsonb), public.os_foto_confirmar(uuid) to authenticated, service_role;
