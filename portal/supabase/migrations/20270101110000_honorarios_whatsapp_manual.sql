-- =============================================================================
-- Cobrança pelo WhatsApp do escritório, com um clique (sem a API da Meta)
--
--  * A equipe de honorários abre a lista "Mandar pelo WhatsApp": para cada
--    cobrança em aberto do dia (cobrança nova ou lembrete da régua), o botão
--    abre o WhatsApp do escritório na conversa do cliente com a mensagem
--    pronta (valor do dia, Pix copia e cola e link). Quem clica aperta
--    "Enviar" no WhatsApp.
--  * O portal registra quem abriu o envio, quando, para qual número, a etapa
--    e o valor, para a cobrança sair da lista e ninguém mandar duas vezes.
--    O registro é feito pelo servidor (função abaixo), com a mesma regra de
--    acesso dos honorários; o navegador não grava direto.
-- =============================================================================

create table public.honorarios_whatsapp_envios (
  id uuid primary key default gen_random_uuid(),
  cobranca_id uuid not null references public.honorarios_cobrancas(id) on delete cascade,
  -- emissao: primeira mensagem da cobrança; lembrete: etapa da régua (dias em relação ao vencimento); avulso: mandada de novo pela tela da cobrança
  etapa text not null check (etapa in ('emissao', 'lembrete', 'avulso')),
  dias int check (dias is null or dias between -60 and 180),
  numero text not null check (numero ~ '^[0-9]{12,13}$'),
  valor numeric(12, 2) not null check (valor > 0),
  enviado_por uuid references public.perfis(id) on delete set null,
  enviado_em timestamptz not null default now(),
  constraint honorarios_whatsapp_envios_dias check ((etapa = 'lembrete') = (dias is not null))
);
create index honorarios_whatsapp_envios_cobranca_idx on public.honorarios_whatsapp_envios (cobranca_id, enviado_em desc);
create index honorarios_whatsapp_envios_data_idx on public.honorarios_whatsapp_envios (enviado_em desc);

alter table public.honorarios_whatsapp_envios enable row level security;
revoke all on public.honorarios_whatsapp_envios from anon, authenticated;
grant select on public.honorarios_whatsapp_envios to authenticated;
grant select, insert, update, delete on public.honorarios_whatsapp_envios to service_role;
create policy honorarios_whatsapp_envios_leitura on public.honorarios_whatsapp_envios for select to authenticated using ((select app.pode_honorarios()));

-- Registra o envio aberto pela equipe (só cobrança em aberto e com acesso aos honorários)
create or replace function public.honorarios_whatsapp_registrar(p_cobranca_id uuid, p_etapa text, p_dias int, p_numero text, p_valor numeric)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.honorarios_cobrancas;
  v_id uuid;
  v_numero text := regexp_replace(coalesce(p_numero, ''), '\D', '', 'g');
begin
  perform app.exigir_honorarios();
  -- Número com DDD vira 55 + DDD + número
  if length(v_numero) in (10, 11) then
    v_numero := '55' || v_numero;
  end if;
  select * into v_c from public.honorarios_cobrancas where id = p_cobranca_id;
  if v_c.id is null then
    raise exception 'Cobrança não encontrada.' using errcode = 'P0002';
  end if;
  if v_c.situacao <> 'aberta' then
    raise exception 'Só cobranças em aberto são mandadas pelo WhatsApp.' using errcode = 'P0001';
  end if;
  insert into public.honorarios_whatsapp_envios (cobranca_id, etapa, dias, numero, valor, enviado_por)
  values (p_cobranca_id, p_etapa, case when p_etapa = 'lembrete' then p_dias end, v_numero, p_valor, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.honorarios_whatsapp_registrar(uuid, text, int, text, numeric) from public, anon;
grant execute on function public.honorarios_whatsapp_registrar(uuid, text, int, text, numeric) to authenticated;
