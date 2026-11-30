-- "Manter conectado neste aparelho" (só clientes).
--
-- Regra normal: fechar o portal encerra a sessão. Na tela de entrada, o
-- CLIENTE pode marcar "Manter conectado neste aparelho": naquele aparelho, o
-- portal volta a abrir sem senha (e sem o código da verificação em duas etapas)
-- por 30 dias, renovados a cada uso. A equipe do escritório continua entrando
-- com a senha, porque vê os dados de todas as empresas.
--
-- * Quem decide é o banco: a marcação só vale para cliente ativo, e só quando
--   TODAS as empresas dele permitem (o escritório desliga por empresa, por
--   exemplo num computador da loja usado por várias pessoas).
-- * A sessão continua sendo a do provedor de autenticação; o portal não guarda
--   senha nem cria acesso próprio: só deixa de encerrar a sessão ao fechar.
-- * Sair, encerrar o aparelho em "Minha conta" ou trocar a senha encerra.

-- ------------------------------------------------------------------ sessões
alter table public.sessoes_portal alter column manter_ate drop not null;
alter table public.sessoes_portal add column lembrar_ate timestamptz;
comment on column public.sessoes_portal.lembrar_ate is
  'Manter conectado neste aparelho: até quando fechar o portal não encerra a sessão (renovado a cada uso).';

-- ------------------------------------------------------------------ empresas
alter table public.empresas add column permite_manter_conectado boolean not null default true;
comment on column public.empresas.permite_manter_conectado is
  'Se os clientes desta empresa podem usar "manter conectado neste aparelho". Só o escritório altera.';

-- Só o escritório muda a opção; ao desligar, os aparelhos de quem acessa a
-- empresa deixam de ficar conectados (no próximo fechamento do portal pedem a senha).
create or replace function app.tg_empresa_manter_conectado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not app.is_equipe() and new.permite_manter_conectado is distinct from old.permite_manter_conectado then
    raise exception 'Somente o escritório muda a opção de manter conectado.' using errcode = '42501';
  end if;
  if old.permite_manter_conectado and not new.permite_manter_conectado then
    update public.sessoes_portal p
       set lembrar_ate = null
     where p.lembrar_ate is not null
       and p.user_id in (select m.user_id from public.empresa_membros m where m.empresa_id = new.id);
  end if;
  return new;
end;
$$;

create trigger empresas_manter_conectado before update of permite_manter_conectado on public.empresas
  for each row execute function app.tg_empresa_manter_conectado();

grant select (permite_manter_conectado) on public.empresas to authenticated;
grant update (permite_manter_conectado) on public.empresas to authenticated;

-- ------------------------------------------------------------------ regras
-- Pode ficar conectado: cliente ativo cujas empresas (vínculos ativos) permitem
create or replace function app.pode_manter_conectado(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.perfis p where p.id = p_user and p.tipo = 'cliente' and p.ativo)
     and not exists (
       select 1
         from public.empresa_membros m
         join public.empresas e on e.id = m.empresa_id
        where m.user_id = p_user and m.ativo and not e.permite_manter_conectado
     );
$$;

-- A opção vale para quem está usando agora (a tela de "Minha conta" consulta)
create or replace function public.pode_manter_conectado()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and app.pode_manter_conectado(auth.uid());
$$;

-- Logo depois de entrar (e do código, quando houver): mantém esta sessão
-- conectada por 30 dias. Devolve até quando, ou nulo quando a pessoa não pode
-- usar a opção (equipe do escritório ou empresa que não permite).
create or replace function public.sessao_manter_conectado()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sessao uuid := app.try_uuid(auth.jwt() ->> 'session_id');
  v_ate timestamptz := now() + interval '30 days';
begin
  if auth.uid() is null or v_sessao is null or not app.sessao_valida() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if not app.pode_manter_conectado(auth.uid()) then
    return null;
  end if;
  if exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status::text = 'verified')
     and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Confirme o código da verificação em duas etapas antes.' using errcode = '42501';
  end if;
  -- Limpa registros antigos da própria pessoa (sessões que já acabaram)
  delete from public.sessoes_portal p
   where p.user_id = auth.uid()
     and p.session_id <> v_sessao
     and (coalesce(greatest(p.manter_ate, p.lembrar_ate), '-infinity'::timestamptz) < now()
          or not exists (select 1 from auth.sessions s where s.id = p.session_id));
  insert into public.sessoes_portal (session_id, user_id, lembrar_ate)
  values (v_sessao, auth.uid(), v_ate)
  on conflict (session_id) do update set lembrar_ate = excluded.lembrar_ate, bloqueada_em = null, tentativas = 0;
  perform app.registrar_auditoria('sessao_manter_conectado', 'sessoes', v_sessao::text, null, jsonb_build_object('ate', v_ate));
  return v_ate;
end;
$$;

-- Esta sessão está mantida conectada? Se estiver (e a pessoa ainda puder usar
-- a opção), renova por mais 30 dias. Se a pessoa não puder mais, a marcação sai.
create or replace function public.sessao_lembrada()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sessao uuid := app.try_uuid(auth.jwt() ->> 'session_id');
begin
  if auth.uid() is null or v_sessao is null then
    return false;
  end if;
  if not exists (select 1 from public.sessoes_portal p
                  where p.session_id = v_sessao and p.user_id = auth.uid() and p.lembrar_ate > now()) then
    return false;
  end if;
  if not app.sessao_valida() or not app.pode_manter_conectado(auth.uid()) then
    update public.sessoes_portal set lembrar_ate = null where session_id = v_sessao;
    return false;
  end if;
  update public.sessoes_portal set lembrar_ate = now() + interval '30 days' where session_id = v_sessao;
  return true;
end;
$$;

-- Parar de manter ESTE aparelho conectado (sem sair agora)
create or replace function public.sessao_esquecer()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sessao uuid := app.try_uuid(auth.jwt() ->> 'session_id');
begin
  if auth.uid() is null or v_sessao is null then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  update public.sessoes_portal set lembrar_ate = null where session_id = v_sessao and user_id = auth.uid();
  if found then
    perform app.registrar_auditoria('sessao_esquecer', 'sessoes', v_sessao::text, null, null);
  end if;
end;
$$;

-- Aparelhos mantidos conectados da própria pessoa (para a lista em "Minha conta")
create or replace function public.sessoes_mantidas()
returns table (sessao_id uuid, conectado_ate timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.session_id, p.lembrar_ate
    from public.sessoes_portal p
   where p.user_id = auth.uid()
     and p.lembrar_ate > now()
     and exists (select 1 from auth.sessions s where s.id = p.session_id and s.user_id = auth.uid());
$$;

-- ------------------------------------------------------------------ portal fechado
-- Agora com o "manter conectado": a sessão mantida continua ('lembrada').
-- Senão, como antes: trava a sessão mantida no dia ('bloqueada') ou encerra.
create or replace function public.sessao_portal_fechado()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sessao uuid := app.try_uuid(auth.jwt() ->> 'session_id');
begin
  if auth.uid() is null or v_sessao is null then
    return 'encerrar';
  end if;
  if public.sessao_lembrada() then
    return 'lembrada';
  end if;
  update public.sessoes_portal p
     set bloqueada_em = coalesce(p.bloqueada_em, now())
   where p.session_id = v_sessao
     and p.user_id = auth.uid()
     and p.manter_ate > now()
     and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
     and exists (select 1 from auth.sessions s where s.id = v_sessao and s.user_id = auth.uid() and s.aal::text = 'aal2'
                   and (s.not_after is null or s.not_after > now()));
  if found then
    return 'bloqueada';
  end if;
  delete from public.sessoes_portal where session_id = v_sessao;
  return 'encerrar';
end;
$$;

-- Manter até o fim do dia: a limpeza não apaga mais os aparelhos mantidos conectados
create or replace function public.sessao_manter_hoje()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sessao uuid := app.try_uuid(auth.jwt() ->> 'session_id');
  v_ate timestamptz := app.fim_do_dia();
begin
  if auth.uid() is null or v_sessao is null or not app.sessao_valida() then
    raise exception 'Acesso negado.' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Confirme o código da verificação em duas etapas antes.' using errcode = '42501';
  end if;
  delete from public.sessoes_portal
   where user_id = auth.uid()
     and session_id <> v_sessao
     and coalesce(greatest(manter_ate, lembrar_ate), '-infinity'::timestamptz) < now();
  insert into public.sessoes_portal (session_id, user_id, manter_ate)
  values (v_sessao, auth.uid(), v_ate)
  on conflict (session_id) do update set manter_ate = excluded.manter_ate, bloqueada_em = null, tentativas = 0;
  perform app.registrar_auditoria('sessao_manter_dia', 'sessoes', v_sessao::text, null, jsonb_build_object('ate', v_ate));
  return v_ate;
end;
$$;

-- Encerrar um aparelho em "Minha conta": apaga também a marcação dele
create or replace function public.encerrar_sessao(p_sessao_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Não autenticado.';
  end if;
  delete from auth.sessions where id = p_sessao_id and user_id = auth.uid();
  delete from public.sessoes_portal where session_id = p_sessao_id and user_id = auth.uid();
  perform app.registrar_auditoria('encerrar_sessao', 'sessoes', p_sessao_id::text, null, null);
end;
$$;

-- ------------------------------------------------------------------ permissões
revoke all on function app.tg_empresa_manter_conectado(), app.pode_manter_conectado(uuid) from public, anon, authenticated;
revoke all on function public.pode_manter_conectado(), public.sessao_manter_conectado(), public.sessao_lembrada(),
  public.sessao_esquecer(), public.sessoes_mantidas() from public, anon;
grant execute on function public.pode_manter_conectado(), public.sessao_manter_conectado(), public.sessao_lembrada(),
  public.sessao_esquecer(), public.sessoes_mantidas() to authenticated;
