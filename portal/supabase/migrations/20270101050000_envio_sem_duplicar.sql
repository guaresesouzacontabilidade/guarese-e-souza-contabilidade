-- Envio sem duplicar (Catarinense Tech, etapa 4 do celular).
--
-- Em conexão instável, a pessoa pode tocar em "Enviar" de novo sem saber se a
-- primeira tentativa chegou. Cada envio passa a levar uma chave gerada no
-- aparelho: se a mesma chave chegar duas vezes, a segunda devolve a mensagem
-- (ou a conversa) já criada, sem repetir a mensagem nem os avisos.

alter table public.mensagens add column if not exists chave_envio uuid;
create unique index if not exists mensagens_chave_envio_unica on public.mensagens (empresa_id, chave_envio) where chave_envio is not null;

-- Resposta numa conversa
create or replace function public.enviar_mensagem_unica(
  p_conversa_id uuid,
  p_corpo text,
  p_interna boolean,
  p_documento_ids uuid[],
  p_chave uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid;
  v_id uuid;
begin
  select empresa_id into v_empresa from public.conversas where id = p_conversa_id;
  if v_empresa is null then
    raise exception 'Conversa não encontrada.';
  end if;
  perform app.exigir(v_empresa, 'mensagens.usar');
  if p_chave is not null then
    select id into v_id from public.mensagens where empresa_id = v_empresa and chave_envio = p_chave and conversa_id = p_conversa_id;
    if v_id is not null then
      return v_id;
    end if;
  end if;
  begin
    v_id := public.enviar_mensagem(p_conversa_id, p_corpo, p_interna, coalesce(p_documento_ids, array[]::uuid[]));
    if p_chave is not null then
      update public.mensagens set chave_envio = p_chave where id = v_id;
    end if;
  exception when unique_violation then
    -- Duas tentativas ao mesmo tempo: a outra já gravou; esta desfaz a sua
    select id into v_id from public.mensagens where empresa_id = v_empresa and chave_envio = p_chave;
  end;
  return v_id;
end;
$$;

-- Nova conversa (a chave fica na primeira mensagem)
create or replace function public.criar_conversa_unica(
  p_empresa_id uuid,
  p_assunto text,
  p_corpo text,
  p_tipo text,
  p_competencia date,
  p_documento_ids uuid[],
  p_chave uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conversa uuid;
begin
  perform app.exigir(p_empresa_id, 'mensagens.usar');
  if p_chave is not null then
    select conversa_id into v_conversa from public.mensagens where empresa_id = p_empresa_id and chave_envio = p_chave;
    if v_conversa is not null then
      return v_conversa;
    end if;
  end if;
  begin
    v_conversa := public.criar_conversa(
      p_empresa_id => p_empresa_id, p_assunto => p_assunto, p_corpo => p_corpo, p_tipo => coalesce(p_tipo, 'mensagem'),
      p_competencia => p_competencia, p_documento_ids => coalesce(p_documento_ids, array[]::uuid[]));
    if p_chave is not null then
      update public.mensagens set chave_envio = p_chave
       where id = (select m.id from public.mensagens m where m.conversa_id = v_conversa order by m.created_at limit 1);
    end if;
  exception when unique_violation then
    select conversa_id into v_conversa from public.mensagens where empresa_id = p_empresa_id and chave_envio = p_chave;
  end;
  return v_conversa;
end;
$$;

revoke all on function public.enviar_mensagem_unica(uuid, text, boolean, uuid[], uuid), public.criar_conversa_unica(uuid, text, text, text, date, uuid[], uuid) from public, anon;
grant execute on function public.enviar_mensagem_unica(uuid, text, boolean, uuid[], uuid), public.criar_conversa_unica(uuid, text, text, text, date, uuid[], uuid) to authenticated;
