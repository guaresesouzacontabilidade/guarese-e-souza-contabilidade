-- Integra Contador (Serpro): emissão automática do DAS atualizado.
--
-- O escritório contrata o Integra Contador no Serpro (loja do Serpro, com o
-- certificado e-CNPJ do escritório) e cadastra aqui a "Consumer Key" e a
-- "Consumer Secret". Fica desligado até o administrador cadastrar, testar e
-- ligar. As chaves ficam cifradas numa tabela que o navegador não lê; a tela
-- mostra só os 4 últimos caracteres. Cada pedido ao Serpro fica registrado
-- (sem o PDF e sem as chaves) para o escritório acompanhar o consumo.

create table public.integra_contador (
  id smallint primary key default 1 check (id = 1),
  ativo boolean not null default false,
  chave_final text,
  testado_em timestamptz,
  teste_ok boolean,
  teste_erro text check (teste_erro is null or length(teste_erro) <= 500),
  atualizado_por uuid references public.perfis(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.integra_contador (id) values (1) on conflict do nothing;
create trigger integra_contador_updated_at before update on public.integra_contador for each row execute function app.tg_updated_at();
alter table public.integra_contador enable row level security;
create policy integra_contador_leitura on public.integra_contador for select to authenticated using ((select app.is_equipe()));
grant select on public.integra_contador to authenticated;
revoke insert, update, delete on public.integra_contador from authenticated, anon;

create table public.integra_contador_segredo (
  id smallint primary key default 1 references public.integra_contador(id) on delete cascade,
  consumer_key_cifrada text not null,
  consumer_secret_cifrada text not null,
  created_at timestamptz not null default now()
);
alter table public.integra_contador_segredo enable row level security;
revoke all on public.integra_contador_segredo from authenticated, anon;
grant select, insert, update, delete on public.integra_contador_segredo to service_role;

create table public.integra_contador_usos (
  id bigint generated always as identity primary key,
  empresa_id uuid references public.empresas(id) on delete set null,
  servico text not null check (servico in ('autenticar', 'gerar_das')),
  ok boolean not null,
  erro text check (erro is null or length(erro) <= 500),
  solicitado_por uuid references public.perfis(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index integra_contador_usos_data_idx on public.integra_contador_usos (created_at desc);
alter table public.integra_contador_usos enable row level security;
create policy integra_contador_usos_leitura on public.integra_contador_usos for select to authenticated using ((select app.is_admin()));
grant select on public.integra_contador_usos to authenticated;
revoke insert, update, delete on public.integra_contador_usos from authenticated, anon;

create or replace function public.integra_contador_salvar_chaves(p_key_cifrada text, p_secret_cifrada text, p_chave_final text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'Só o administrador do escritório cadastra as chaves do Integra Contador.' using errcode = '42501';
  end if;
  if p_key_cifrada is null or p_secret_cifrada is null then
    delete from public.integra_contador_segredo where id = 1;
    update public.integra_contador
       set ativo = false, chave_final = null, testado_em = null, teste_ok = null, teste_erro = null, atualizado_por = auth.uid()
     where id = 1;
    return;
  end if;
  insert into public.integra_contador_segredo (id, consumer_key_cifrada, consumer_secret_cifrada)
  values (1, p_key_cifrada, p_secret_cifrada)
  on conflict (id) do update set consumer_key_cifrada = excluded.consumer_key_cifrada, consumer_secret_cifrada = excluded.consumer_secret_cifrada, created_at = now();
  update public.integra_contador
     set chave_final = left(p_chave_final, 8), testado_em = null, teste_ok = null, teste_erro = null, atualizado_por = auth.uid()
   where id = 1;
end;
$$;

create or replace function public.integra_contador_ligar(p_ativo boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_admin() then
    raise exception 'Só o administrador do escritório liga o Integra Contador.' using errcode = '42501';
  end if;
  if coalesce(p_ativo, false) and not exists (select 1 from public.integra_contador_segredo where id = 1) then
    raise exception 'Cadastre as chaves do Integra Contador antes de ligar.';
  end if;
  update public.integra_contador set ativo = coalesce(p_ativo, false), atualizado_por = auth.uid() where id = 1;
end;
$$;

-- Resultado de cada pedido ao Serpro (teste de conexão e emissões)
create or replace function public.integra_contador_registrar(p_servico text, p_empresa_id uuid, p_ok boolean, p_erro text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_equipe() then
    raise exception 'Só a equipe do escritório usa o Integra Contador.' using errcode = '42501';
  end if;
  if p_empresa_id is not null and not (p_empresa_id = any (app.empresas_equipe())) then
    raise exception 'Empresa fora da sua carteira.' using errcode = '42501';
  end if;
  insert into public.integra_contador_usos (empresa_id, servico, ok, erro)
  values (p_empresa_id, p_servico, coalesce(p_ok, false), nullif(left(coalesce(p_erro, ''), 500), ''));
  if p_servico = 'autenticar' then
    update public.integra_contador set testado_em = now(), teste_ok = coalesce(p_ok, false), teste_erro = nullif(left(coalesce(p_erro, ''), 500), '') where id = 1;
  end if;
end;
$$;

revoke all on function public.integra_contador_salvar_chaves(text, text, text), public.integra_contador_ligar(boolean),
  public.integra_contador_registrar(text, uuid, boolean, text) from public, anon;
grant execute on function public.integra_contador_salvar_chaves(text, text, text), public.integra_contador_ligar(boolean),
  public.integra_contador_registrar(text, uuid, boolean, text) to authenticated;
