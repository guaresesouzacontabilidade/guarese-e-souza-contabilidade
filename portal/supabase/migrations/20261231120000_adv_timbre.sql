-- Papel timbrado próprio do escritório de advocacia.
-- O escritório envia o papel em branco (PDF ou imagem A4); o portal guarda uma
-- imagem A4 num armazenamento privado e usa como fundo do PDF e do Word, com o
-- texto dentro das margens que o escritório define. Sem papel enviado, continua
-- o timbre padrão (logo, nome e endereço). O papel não é sigiloso: quem vê a
-- empresa lê (os advogados geram os documentos); só quem gerencia a empresa troca.

alter table public.adv_config
  add column timbre_path text,
  -- Como o papel foi enviado (o arquivo guardado é sempre uma imagem)
  add column timbre_origem text check (timbre_origem in ('imagem', 'pdf')),
  -- Margens do texto, em milímetros, a partir das bordas da folha A4
  add column margem_sup numeric(4, 1) not null default 45 check (margem_sup between 10 and 100),
  add column margem_inf numeric(4, 1) not null default 30 check (margem_inf between 10 and 100),
  add column margem_esq numeric(4, 1) not null default 25 check (margem_esq between 10 and 60),
  add column margem_dir numeric(4, 1) not null default 20 check (margem_dir between 10 and 60),
  add constraint adv_config_timbre_na_pasta check (timbre_path is null or timbre_path like empresa_id::text || '/%'),
  add constraint adv_config_timbre_origem_ck check ((timbre_path is null) = (timbre_origem is null)),
  -- Sobra espaço para o texto: ao menos 9,7 cm de altura e 9 cm de largura
  add constraint adv_config_margens_ck check (margem_sup + margem_inf <= 200 and margem_esq + margem_dir <= 120);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('adv-timbres', 'adv-timbres', false, 5242880, array['image/png', 'image/jpeg'])
on conflict (id) do nothing;

create policy adv_timbres_leitura on storage.objects for select to authenticated
  using (bucket_id = 'adv-timbres' and app.pode(app.empresa_do_objeto(name), 'empresa.ver'));
create policy adv_timbres_insercao on storage.objects for insert to authenticated
  with check (bucket_id = 'adv-timbres' and app.pode(app.empresa_do_objeto(name), 'gestao.gerenciar'));
create policy adv_timbres_alteracao on storage.objects for update to authenticated
  using (bucket_id = 'adv-timbres' and app.pode(app.empresa_do_objeto(name), 'gestao.gerenciar'))
  with check (bucket_id = 'adv-timbres' and app.pode(app.empresa_do_objeto(name), 'gestao.gerenciar'));
create policy adv_timbres_exclusao on storage.objects for delete to authenticated
  using (bucket_id = 'adv-timbres' and app.pode(app.empresa_do_objeto(name), 'gestao.gerenciar'));

-- Papel timbrado e margens (quem gerencia a empresa). Campos ausentes ficam como
-- estão; "timbre_path" vazio volta ao timbre padrão.
create or replace function public.adv_timbre_definir(p_empresa_id uuid, p_dados jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trocar boolean := p_dados ? 'timbre_path';
  v_caminho text := nullif(btrim(coalesce(p_dados ->> 'timbre_path', '')), '');
  v_origem text := nullif(p_dados ->> 'timbre_origem', '');
begin
  perform app.exigir_gestao(p_empresa_id, 'gestao.gerenciar');
  perform app.exigir_adv_ligada(p_empresa_id);
  if v_trocar and v_caminho is not null then
    if v_caminho not like p_empresa_id::text || '/%'
       or not exists (select 1 from storage.objects o where o.bucket_id = 'adv-timbres' and o.name = v_caminho) then
      raise exception 'Arquivo do papel timbrado não encontrado. Envie de novo.';
    end if;
    if v_origem is null or v_origem not in ('imagem', 'pdf') then
      raise exception 'Informe se o papel timbrado veio de uma imagem ou de um PDF.';
    end if;
  end if;
  insert into public.adv_config (empresa_id, atualizado_por) values (p_empresa_id, auth.uid())
  on conflict (empresa_id) do nothing;
  update public.adv_config set
    timbre_path = case when v_trocar then v_caminho else timbre_path end,
    timbre_origem = case when v_trocar then (case when v_caminho is null then null else v_origem end) else timbre_origem end,
    margem_sup = coalesce(nullif(p_dados ->> 'margem_sup', '')::numeric, margem_sup),
    margem_inf = coalesce(nullif(p_dados ->> 'margem_inf', '')::numeric, margem_inf),
    margem_esq = coalesce(nullif(p_dados ->> 'margem_esq', '')::numeric, margem_esq),
    margem_dir = coalesce(nullif(p_dados ->> 'margem_dir', '')::numeric, margem_dir),
    atualizado_por = auth.uid()
  where empresa_id = p_empresa_id;
end;
$$;

revoke all on function public.adv_timbre_definir(uuid, jsonb) from public, anon;
grant execute on function public.adv_timbre_definir(uuid, jsonb) to authenticated, service_role;
