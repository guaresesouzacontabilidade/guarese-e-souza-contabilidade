-- Compromissos próprios no calendário da empresa (Catarinense Tech, celular).
--
-- Cada pessoa anota os seus compromissos (reunião com o banco, visita do
-- fornecedor...) no calendário de uma empresa que ela acessa. Só a própria
-- pessoa vê, muda e apaga os seus. Com "avisar no dia", a rotina diária manda
-- o aviso pela manhã (uma vez).

create table public.compromissos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.perfis(id) on delete cascade,
  titulo text not null check (length(trim(titulo)) between 2 and 120),
  data date not null,
  hora time,
  observacao text check (observacao is null or length(observacao) <= 500),
  avisar boolean not null default true,
  avisado_em date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index compromissos_usuario_idx on public.compromissos (user_id, empresa_id, data);
create index compromissos_aviso_idx on public.compromissos (data) where avisar and avisado_em is null;
create trigger compromissos_updated_at before update on public.compromissos for each row execute function app.tg_updated_at();

alter table public.compromissos enable row level security;
create policy compromissos_proprios on public.compromissos for all to authenticated
  using (user_id = (select auth.uid()) and empresa_id = any ((select app.empresas_com('empresa.ver'))::uuid[]))
  with check (user_id = (select auth.uid()) and empresa_id = any ((select app.empresas_com('empresa.ver'))::uuid[]));
grant select, insert, update, delete on public.compromissos to authenticated;

-- Aviso do dia (rotina diária)
create or replace function public.rotina_compromissos()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_n int := 0;
begin
  for c in
    select x.* from public.compromissos x
     where x.data = v_hoje and x.avisar and x.avisado_em is null
       and app.membro_pode(x.user_id, x.empresa_id, 'empresa.ver')
  loop
    perform app.notificar(c.user_id, c.empresa_id, 'compromisso',
      'Hoje' || coalesce(' às ' || to_char(c.hora, 'HH24:MI'), '') || ': ' || c.titulo,
      c.observacao, '/e/' || c.empresa_id::text || '/calendario?dia=' || to_char(v_hoje, 'YYYY-MM-DD'), false);
    update public.compromissos set avisado_em = v_hoje where id = c.id;
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('avisos', v_n);
end;
$$;
revoke all on function public.rotina_compromissos() from public, anon, authenticated;
grant execute on function public.rotina_compromissos() to service_role;
