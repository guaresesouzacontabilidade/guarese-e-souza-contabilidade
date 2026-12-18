-- Clínica: serviços, profissionais de outras áreas e o link de confirmação
-- na mensagem que a recepção manda.
--
-- 1. Profissionais de outras áreas (educador físico, esteticista,
--    massoterapeuta, nutricionista, psicólogo...): entram na agenda, no
--    recebimento e no repasse, com o conselho (ou nenhum). O CREFITO continua
--    obrigatório só para o fisioterapeuta, e o prontuário (avaliação,
--    evolução, adendo e documento) continua só dos fisioterapeutas (sigilo,
--    Res. COFFITO nº 414/2012).
-- 2. Serviços da clínica (Fisioterapia, Pilates, RPG, massagem, drenagem...):
--    nome, tipo de atendimento, duração, valor, cor e os profissionais que
--    atendem (nenhum marcado = todos). Na agenda, o serviço traz a duração e o
--    tipo e só aceita os profissionais dele; o pacote pode ser de um serviço;
--    o recebimento guarda o serviço; o repasse usa o valor do serviço.
-- 3. Atendimento de quem não faz prontuário: a recepção marca "Atendido".
-- 4. Cada horário novo já nasce com o código do link de confirmação, e a
--    mensagem do botão WhatsApp da agenda leva o link (funciona sem o WhatsApp
--    oficial da clínica).

-- ------------------------------------------------------------------ profissionais
alter table public.fisio_profissionais
  add column profissao text not null default 'fisioterapeuta'
    check (profissao in ('fisioterapeuta', 'educador_fisico', 'esteticista', 'massoterapeuta', 'nutricionista', 'psicologo', 'outro')),
  add column conselho text check (conselho is null or length(trim(conselho)) between 2 and 40);
alter table public.fisio_profissionais alter column crefito drop not null, alter column crefito_regiao drop not null;
alter table public.fisio_profissionais add constraint fisio_profissionais_crefito_do_fisio
  check ((profissao = 'fisioterapeuta') = (crefito is not null and crefito_regiao is not null));

-- Quem usa o portal é fisioterapeuta ativo desta clínica? (leitura do prontuário)
create function app.fisio_e_fisioterapeuta(p_empresa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.usuario_valido() and exists (
    select 1 from public.fisio_profissionais p
     where p.empresa_id = p_empresa_id and p.perfil_id = auth.uid() and p.ativo and p.profissao = 'fisioterapeuta'
  ) and exists (
    select 1 from public.gestao_config g where g.empresa_id = p_empresa_id and g.ativa and g.modalidade = 'fisioterapia'
  );
$$;
revoke execute on function app.fisio_e_fisioterapeuta(uuid) from public, anon;
grant execute on function app.fisio_e_fisioterapeuta(uuid) to authenticated;

drop policy fisio_avaliacoes_leitura on public.fisio_avaliacoes;
drop policy fisio_evolucoes_leitura on public.fisio_evolucoes;
drop policy fisio_adendos_leitura on public.fisio_adendos;
drop policy fisio_documentos_leitura on public.fisio_documentos;
create policy fisio_avaliacoes_leitura on public.fisio_avaliacoes for select to authenticated using (app.fisio_e_fisioterapeuta(empresa_id));
create policy fisio_evolucoes_leitura on public.fisio_evolucoes for select to authenticated using (app.fisio_e_fisioterapeuta(empresa_id));
create policy fisio_adendos_leitura on public.fisio_adendos for select to authenticated using (app.fisio_e_fisioterapeuta(empresa_id));
create policy fisio_documentos_leitura on public.fisio_documentos for select to authenticated using (app.fisio_e_fisioterapeuta(empresa_id));

-- O prontuário só é registrado por fisioterapeuta
create or replace function app.fisio_profissional_do_usuario(p_empresa_id uuid)
returns public.fisio_profissionais
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.fisio_profissionais;
begin
  if coalesce((select modalidade from public.gestao_config where empresa_id = p_empresa_id and ativa), '') <> 'fisioterapia' then
    raise exception 'A gestão da clínica de fisioterapia não está ligada para esta empresa. Fale com o escritório.';
  end if;
  select * into v from public.fisio_profissionais
   where empresa_id = p_empresa_id and perfil_id = auth.uid() and ativo and profissao = 'fisioterapeuta';
  if v.id is null or not app.usuario_valido() then
    raise exception 'Só o fisioterapeuta cadastrado na clínica, com o próprio usuário, registra no prontuário. Peça ao responsável para ligar o seu usuário ao seu CREFITO em Configurações da clínica.';
  end if;
  return v;
end;
$$;

create or replace function public.fisio_profissional_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_perfil uuid := nullif(p_dados ->> 'perfil_id', '')::uuid;
  v_profissao text := coalesce(nullif(p_dados ->> 'profissao', ''), 'fisioterapeuta');
  v_crefito text := upper(app.vet_texto(p_dados, 'crefito', 15));
  v_regiao smallint := nullif(p_dados ->> 'crefito_regiao', '')::smallint;
  v_repasse numeric := coalesce(app.vet_numero(p_dados, 'repasse_percentual', 'repasse'), 0);
begin
  perform app.exigir_fisio(p_empresa_id, 'gestao.gerenciar');
  if app.vet_texto(p_dados, 'nome', 120) is null or length(app.vet_texto(p_dados, 'nome', 120)) < 3 then
    raise exception 'Informe o nome do profissional.';
  end if;
  if v_profissao not in ('fisioterapeuta', 'educador_fisico', 'esteticista', 'massoterapeuta', 'nutricionista', 'psicologo', 'outro') then
    raise exception 'Profissão inválida.';
  end if;
  if v_profissao = 'fisioterapeuta' then
    if v_crefito is null or v_crefito !~ '^[0-9A-Z./-]{1,15}$' then
      raise exception 'Informe o número do CREFITO (ex.: 123456-F).';
    end if;
    if v_regiao is null or v_regiao not between 1 and 30 then
      raise exception 'Informe a região do CREFITO (ex.: 11).';
    end if;
  else
    v_crefito := null;
    v_regiao := null;
  end if;
  if v_repasse < 0 or v_repasse > 100 then
    raise exception 'O repasse vai de 0 a 100%%.';
  end if;
  if v_perfil is not null and not exists (
    select 1 from public.empresa_membros m where m.empresa_id = p_empresa_id and m.user_id = v_perfil and m.ativo
  ) then
    raise exception 'Escolha um usuário que já tem acesso a esta empresa.';
  end if;
  if p_id is not null and not exists (select 1 from public.fisio_profissionais where id = p_id and empresa_id = p_empresa_id) then
    raise exception 'Profissional não encontrado.';
  end if;
  insert into public.fisio_profissionais as f (id, empresa_id, perfil_id, nome, profissao, conselho, crefito, crefito_regiao, especialidade,
                                               telefone, email, cor, repasse_percentual, responsavel_tecnico, ativo)
  values (
    coalesce(p_id, gen_random_uuid()), p_empresa_id, v_perfil, app.vet_texto(p_dados, 'nome', 120), v_profissao,
    case when v_profissao = 'fisioterapeuta' then null else app.vet_texto(p_dados, 'conselho', 40) end, v_crefito, v_regiao,
    app.vet_texto(p_dados, 'especialidade', 80), app.vet_digitos(p_dados, 'telefone'), lower(app.vet_texto(p_dados, 'email', 200)),
    coalesce(nullif(p_dados ->> 'cor', ''), '#2563eb'), v_repasse,
    v_profissao = 'fisioterapeuta' and coalesce((p_dados ->> 'responsavel_tecnico')::boolean, false), coalesce((p_dados ->> 'ativo')::boolean, true)
  )
  on conflict (id) do update set
    perfil_id = excluded.perfil_id,
    nome = excluded.nome,
    profissao = excluded.profissao,
    conselho = excluded.conselho,
    crefito = excluded.crefito,
    crefito_regiao = excluded.crefito_regiao,
    especialidade = excluded.especialidade,
    telefone = excluded.telefone,
    email = excluded.email,
    cor = excluded.cor,
    repasse_percentual = excluded.repasse_percentual,
    responsavel_tecnico = excluded.responsavel_tecnico,
    ativo = excluded.ativo
  returning f.id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'Já existe um profissional com este CREFITO ou ligado a este usuário.';
end;
$$;

-- ------------------------------------------------------------------ serviços
create table public.fisio_servicos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  nome text not null check (length(trim(nome)) between 2 and 80),
  tipo text not null default 'sessao' check (tipo in ('avaliacao', 'sessao', 'reavaliacao', 'grupo', 'domiciliar', 'outro')),
  duracao_min int not null default 50 check (duracao_min between 10 and 480),
  valor numeric(12, 2) not null default 0 check (valor >= 0),
  cor text check (cor is null or cor ~ '^#[0-9a-fA-F]{6}$'),
  ativo boolean not null default true,
  ordem int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fisio_servicos_empresa_id_unico unique (empresa_id, id)
);
create unique index fisio_servicos_nome_uk on public.fisio_servicos (empresa_id, lower(trim(nome)));
create trigger fisio_servicos_updated_at before update on public.fisio_servicos for each row execute function app.tg_updated_at();
create trigger auditoria_fisio_servicos after insert or update or delete on public.fisio_servicos for each row execute function app.tg_auditoria();

create table public.fisio_servico_profissionais (
  empresa_id uuid not null,
  servico_id uuid not null,
  profissional_id uuid not null,
  primary key (servico_id, profissional_id),
  foreign key (empresa_id, servico_id) references public.fisio_servicos (empresa_id, id) on delete cascade,
  foreign key (empresa_id, profissional_id) references public.fisio_profissionais (empresa_id, id) on delete cascade
);
create index fisio_servico_profissionais_prof_idx on public.fisio_servico_profissionais (profissional_id);

alter table public.fisio_servicos enable row level security;
alter table public.fisio_servico_profissionais enable row level security;
create policy fisio_servicos_leitura on public.fisio_servicos for select to authenticated
  using (empresa_id = any ((select app.empresas_com('gestao.vender'))::uuid[]) or app.fisio_e_profissional(empresa_id));
create policy fisio_servico_profissionais_leitura on public.fisio_servico_profissionais for select to authenticated
  using (empresa_id = any ((select app.empresas_com('gestao.vender'))::uuid[]) or app.fisio_e_profissional(empresa_id));
grant select on public.fisio_servicos, public.fisio_servico_profissionais to authenticated;
grant select, insert, update, delete on public.fisio_servicos, public.fisio_servico_profissionais to service_role;

alter table public.fisio_agenda add column servico_id uuid,
  add constraint fisio_agenda_servico_fk foreign key (empresa_id, servico_id) references public.fisio_servicos (empresa_id, id);
alter table public.fisio_pacotes add column servico_id uuid,
  add constraint fisio_pacotes_servico_fk foreign key (empresa_id, servico_id) references public.fisio_servicos (empresa_id, id);
alter table public.fisio_recebimentos add column servico_id uuid,
  add constraint fisio_recebimentos_servico_fk foreign key (empresa_id, servico_id) references public.fisio_servicos (empresa_id, id);
create index fisio_agenda_servico_idx on public.fisio_agenda (servico_id) where servico_id is not null;

create function public.fisio_servico_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_nome text := app.vet_texto(p_dados, 'nome', 80);
  v_tipo text := coalesce(nullif(p_dados ->> 'tipo', ''), 'sessao');
  v_duracao int := coalesce(nullif(p_dados ->> 'duracao_min', '')::int, 50);
  v_valor numeric := coalesce(app.vet_numero(p_dados, 'valor', 'valor do serviço'), 0);
  v_cor text := nullif(p_dados ->> 'cor', '');
  v_profs uuid[] := coalesce((select array_agg(distinct x::uuid) from jsonb_array_elements_text(coalesce(p_dados -> 'profissionais', '[]'::jsonb)) x), '{}');
begin
  perform app.exigir_fisio(p_empresa_id, 'gestao.gerenciar');
  if v_nome is null or length(v_nome) < 2 then
    raise exception 'Informe o nome do serviço (ex.: Pilates).';
  end if;
  if v_tipo not in ('avaliacao', 'sessao', 'reavaliacao', 'grupo', 'domiciliar', 'outro') then
    raise exception 'Tipo de atendimento inválido.';
  end if;
  if v_duracao not between 10 and 480 then
    raise exception 'Duração de 10 a 480 minutos.';
  end if;
  if v_valor < 0 or v_valor <> round(v_valor, 2) then
    raise exception 'Valor do serviço inválido.';
  end if;
  if v_cor is not null and v_cor !~ '^#[0-9a-fA-F]{6}$' then
    raise exception 'Cor inválida.';
  end if;
  if cardinality(v_profs) > 0 and (select count(*) from public.fisio_profissionais where empresa_id = p_empresa_id and id = any (v_profs)) <> cardinality(v_profs) then
    raise exception 'Escolha profissionais desta clínica.';
  end if;
  if v_tipo in ('avaliacao', 'reavaliacao') and exists (
    select 1 from public.fisio_profissionais where id = any (v_profs) and profissao <> 'fisioterapeuta'
  ) then
    raise exception 'Avaliação e reavaliação fisioterapêutica são só dos fisioterapeutas.';
  end if;
  if p_id is not null and not exists (select 1 from public.fisio_servicos where id = p_id and empresa_id = p_empresa_id) then
    raise exception 'Serviço não encontrado.';
  end if;
  insert into public.fisio_servicos as s (id, empresa_id, nome, tipo, duracao_min, valor, cor, ativo, ordem)
  values (coalesce(p_id, gen_random_uuid()), p_empresa_id, v_nome, v_tipo, v_duracao, v_valor, v_cor,
          coalesce((p_dados ->> 'ativo')::boolean, true), coalesce(nullif(p_dados ->> 'ordem', '')::int, 0))
  on conflict (id) do update set
    nome = excluded.nome, tipo = excluded.tipo, duracao_min = excluded.duracao_min, valor = excluded.valor,
    cor = excluded.cor, ativo = excluded.ativo, ordem = excluded.ordem
  returning s.id into v_id;
  delete from public.fisio_servico_profissionais where servico_id = v_id and not (profissional_id = any (v_profs));
  insert into public.fisio_servico_profissionais (empresa_id, servico_id, profissional_id)
  select p_empresa_id, v_id, x from unnest(v_profs) x
  on conflict do nothing;
  return v_id;
exception when unique_violation then
  raise exception 'Já existe um serviço com este nome.';
end;
$$;

-- ------------------------------------------------------------------ link de confirmação
create function app.fisio_novo_codigo()
returns text
language sql
volatile
set search_path = ''
as $$
  select substr(translate(encode(extensions.gen_random_bytes(16), 'base64'), '+/=ABCDEFGHIJKLMNOPQRSTUVWXYZ', '0123456789abcdefghijklmnopqrstuvwxyz0123'), 1, 16);
$$;
revoke execute on function app.fisio_novo_codigo() from public, anon, authenticated;

update public.fisio_agenda set confirmacao_codigo = app.fisio_novo_codigo()
 where confirmacao_codigo is null and inicio > now() and status in ('agendado', 'confirmado');

-- A mensagem padrão passa a dizer o serviço e a levar o link
update public.fisio_config
   set mensagem_confirmacao = 'Olá, {paciente}! Aqui é da {clinica}. Confirmando o seu horário de {servico} em {data} às {hora} com {profissional}. Confirme ou desmarque por aqui: {link}'
 where mensagem_confirmacao = 'Olá, {paciente}! Aqui é da {clinica}. Confirmando a sua sessão de fisioterapia em {data} às {hora} com {profissional}. Pode confirmar?';

create or replace function app.fisio_cfg(p_empresa_id uuid)
returns public.fisio_config
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.fisio_config;
begin
  select * into v from public.fisio_config where empresa_id = p_empresa_id;
  if v.empresa_id is null then
    insert into public.fisio_config (empresa_id, mensagem_confirmacao) values (
      p_empresa_id,
      'Olá, {paciente}! Aqui é da {clinica}. Confirmando o seu horário de {servico} em {data} às {hora} com {profissional}. Confirme ou desmarque por aqui: {link}'
    ) on conflict (empresa_id) do nothing;
    select * into v from public.fisio_config where empresa_id = p_empresa_id;
  end if;
  return v;
end;
$$;

create or replace function public.fisio_confirmacao_ver(p_codigo text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'paciente', split_part(trim(coalesce(p.nome_social, p.nome, a.nome_avulso)), ' ', 1),
    'inicio', a.inicio,
    'duracao_min', a.duracao_min,
    'status', a.status,
    'resposta', a.confirmacao_resposta,
    'pode_responder', a.status in ('agendado', 'confirmado') and a.inicio > now(),
    'clinica', coalesce(c.nome_clinica, e.nome_fantasia, e.razao_social),
    'telefone', coalesce(c.telefone, e.telefone),
    'endereco', c.endereco,
    'servico', s.nome
  )
    from public.fisio_agenda a
    join public.empresas e on e.id = a.empresa_id
    left join public.fisio_config c on c.empresa_id = a.empresa_id
    left join public.fisio_pacientes p on p.id = a.paciente_id
    left join public.fisio_servicos s on s.id = a.servico_id
   where p_codigo ~ '^[a-z0-9]{16}$'
     and a.confirmacao_codigo = p_codigo
     and a.inicio > now() - interval '2 days';
$$;

-- ------------------------------------------------------------------ agenda
create or replace function public.fisio_agenda_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.fisio_agenda;
  v_cfg public.fisio_config;
  v_srv public.fisio_servicos;
  v_paciente uuid := nullif(p_dados ->> 'paciente_id', '')::uuid;
  v_prof uuid := nullif(p_dados ->> 'profissional_id', '')::uuid;
  v_prof_reg public.fisio_profissionais;
  v_pacote uuid := nullif(p_dados ->> 'pacote_id', '')::uuid;
  v_pacote_srv uuid;
  v_tipo text := coalesce(nullif(p_dados ->> 'tipo', ''), 'sessao');
  v_inicio timestamptz := nullif(p_dados ->> 'inicio', '')::timestamptz;
  v_duracao int;
  v_dias int[];
  v_semanas int := greatest(coalesce(nullif(p_dados ->> 'semanas', '')::int, 1), 1);
  v_serie uuid;
  v_datas timestamptz[] := '{}';
  v_d timestamptz;
  v_i int;
  v_choque text;
  v_hora_local time;
  v_criados int := 0;
begin
  perform app.exigir_fisio(p_empresa_id, 'gestao.vender');
  v_cfg := app.fisio_cfg(p_empresa_id);
  if nullif(p_dados ->> 'servico_id', '') is not null then
    select * into v_srv from public.fisio_servicos where id = (p_dados ->> 'servico_id')::uuid and empresa_id = p_empresa_id;
    if v_srv.id is null or (not v_srv.ativo and (p_id is null or v_srv.id is distinct from (select servico_id from public.fisio_agenda where id = p_id))) then
      raise exception 'Serviço não encontrado ou desativado.';
    end if;
    v_tipo := v_srv.tipo;
  end if;
  v_duracao := coalesce(nullif(p_dados ->> 'duracao_min', '')::int, v_srv.duracao_min, v_cfg.duracao_padrao_min);
  if p_id is not null then
    select * into a from public.fisio_agenda where id = p_id and empresa_id = p_empresa_id for update;
    if a.id is null then
      raise exception 'Agendamento não encontrado.';
    end if;
    if a.status not in ('agendado', 'confirmado', 'chegou') then
      raise exception 'Este horário já foi encerrado (realizado, falta ou cancelado).';
    end if;
  end if;
  if v_inicio is null then
    raise exception 'Escolha o dia e a hora.';
  end if;
  if v_tipo not in ('avaliacao', 'sessao', 'reavaliacao', 'grupo', 'domiciliar', 'outro') then
    raise exception 'Tipo de atendimento inválido.';
  end if;
  if v_duracao not between 10 and 480 then
    raise exception 'Duração de 10 a 480 minutos.';
  end if;
  if v_paciente is not null and not exists (select 1 from public.fisio_pacientes where id = v_paciente and empresa_id = p_empresa_id and ativo) then
    raise exception 'Paciente não encontrado.';
  end if;
  if v_paciente is null and app.vet_texto(p_dados, 'nome_avulso', 120) is null then
    raise exception 'Escolha o paciente ou escreva o nome de quem vem.';
  end if;
  select * into v_prof_reg from public.fisio_profissionais where id = v_prof and empresa_id = p_empresa_id and ativo;
  if v_prof is null or v_prof_reg.id is null then
    raise exception 'Escolha o profissional.';
  end if;
  if v_srv.id is not null and exists (select 1 from public.fisio_servico_profissionais where servico_id = v_srv.id)
     and not exists (select 1 from public.fisio_servico_profissionais where servico_id = v_srv.id and profissional_id = v_prof) then
    raise exception '% não atende %. Escolha um dos profissionais deste serviço.', v_prof_reg.nome, v_srv.nome;
  end if;
  if v_tipo in ('avaliacao', 'reavaliacao') and v_prof_reg.profissao <> 'fisioterapeuta' then
    raise exception 'Avaliação e reavaliação fisioterapêutica são só com fisioterapeuta.';
  end if;
  -- Pacote: o informado (do mesmo paciente e do mesmo serviço) ou o ativo do paciente para o serviço
  if v_pacote is not null then
    select servico_id into v_pacote_srv from public.fisio_pacotes
     where id = v_pacote and empresa_id = p_empresa_id and paciente_id = v_paciente and status = 'ativo';
    if not found then
      raise exception 'O pacote escolhido não é deste paciente ou não está ativo.';
    end if;
    if v_pacote_srv is not null and v_pacote_srv is distinct from v_srv.id then
      raise exception 'O pacote escolhido é de outro serviço.';
    end if;
  end if;
  if v_pacote is null and v_paciente is not null and v_tipo in ('sessao', 'grupo', 'domiciliar') and not (p_dados ? 'pacote_id') then
    select id into v_pacote from public.fisio_pacotes
     where empresa_id = p_empresa_id and paciente_id = v_paciente and status = 'ativo'
       and (servico_id = v_srv.id or servico_id is null)
     order by (servico_id is not null) desc, created_at limit 1;
  end if;

  if p_id is not null then
    v_choque := app.fisio_choque(p_empresa_id, v_prof, v_inicio, v_duracao, p_id);
    if v_choque is not null and v_tipo <> 'grupo' and not coalesce((p_dados ->> 'permitir_choque')::boolean, false) then
      raise exception 'O profissional já tem horário neste período (%).', v_choque;
    end if;
    update public.fisio_agenda set
      inicio = v_inicio, duracao_min = v_duracao, tipo = v_tipo, paciente_id = v_paciente,
      nome_avulso = case when v_paciente is null then app.vet_texto(p_dados, 'nome_avulso', 120) end,
      telefone_avulso = case when v_paciente is null then app.vet_digitos(p_dados, 'telefone_avulso') end,
      profissional_id = v_prof, pacote_id = v_pacote, servico_id = v_srv.id, sala = app.vet_texto(p_dados, 'sala', 40),
      observacoes = app.vet_texto(p_dados, 'observacoes', 500),
      confirmacao_codigo = coalesce(confirmacao_codigo, app.fisio_novo_codigo())
    where id = p_id;
    return 1;
  end if;

  v_dias := coalesce((select array_agg(x::int order by x::int) from jsonb_array_elements_text(coalesce(p_dados -> 'dias_semana', '[]'::jsonb)) x), '{}');
  if v_semanas > 12 then
    raise exception 'Repita por no máximo 12 semanas.';
  end if;
  if cardinality(v_dias) = 0 then
    v_datas := array[v_inicio];
    if v_semanas > 1 then
      for v_i in 1..v_semanas - 1 loop
        v_datas := v_datas || (v_inicio + make_interval(days => 7 * v_i));
      end loop;
    end if;
  else
    if exists (select 1 from unnest(v_dias) d where d not between 1 and 7) then
      raise exception 'Dias da semana inválidos.';
    end if;
    v_hora_local := (v_inicio at time zone 'America/Araguaina')::time;
    for v_i in 0..(7 * v_semanas - 1) loop
      v_d := ((((v_inicio at time zone 'America/Araguaina')::date + v_i) + v_hora_local) at time zone 'America/Araguaina');
      if extract(isodow from (v_d at time zone 'America/Araguaina'))::int = any (v_dias) then
        v_datas := v_datas || v_d;
      end if;
    end loop;
  end if;
  if cardinality(v_datas) = 0 then
    raise exception 'Nenhum dia escolhido cai no período.';
  end if;
  if cardinality(v_datas) > 60 then
    raise exception 'No máximo 60 horários de uma vez.';
  end if;
  if v_tipo <> 'grupo' and not coalesce((p_dados ->> 'permitir_choque')::boolean, false) then
    foreach v_d in array v_datas loop
      v_choque := app.fisio_choque(p_empresa_id, v_prof, v_d, v_duracao, null);
      if v_choque is not null then
        raise exception 'O profissional já tem horário em % (%). Escolha outro horário ou outro profissional.',
          to_char(v_d at time zone 'America/Araguaina', 'DD/MM'), v_choque;
      end if;
    end loop;
  end if;
  v_serie := case when cardinality(v_datas) > 1 then gen_random_uuid() end;
  foreach v_d in array v_datas loop
    insert into public.fisio_agenda (empresa_id, inicio, duracao_min, tipo, paciente_id, nome_avulso, telefone_avulso, profissional_id, pacote_id,
                                     servico_id, sala, observacoes, serie_id, confirmacao_codigo)
    values (
      p_empresa_id, v_d, v_duracao, v_tipo, v_paciente,
      case when v_paciente is null then app.vet_texto(p_dados, 'nome_avulso', 120) end,
      case when v_paciente is null then app.vet_digitos(p_dados, 'telefone_avulso') end,
      v_prof, v_pacote, v_srv.id, app.vet_texto(p_dados, 'sala', 40), app.vet_texto(p_dados, 'observacoes', 500), v_serie,
      app.fisio_novo_codigo()
    );
    v_criados := v_criados + 1;
  end loop;
  return v_criados;
end;
$$;

-- Atendimento sem prontuário (profissional que não é fisioterapeuta): a recepção marca "Atendido"
create or replace function public.fisio_agenda_status(p_agenda_id uuid, p_status text, p_motivo text default null, p_toda_serie boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.fisio_agenda;
  v_sem_prontuario boolean;
begin
  select * into a from public.fisio_agenda where id = p_agenda_id for update;
  if a.id is null then
    raise exception 'Agendamento não encontrado.';
  end if;
  perform app.exigir_fisio(a.empresa_id, 'gestao.vender');
  v_sem_prontuario := exists (select 1 from public.fisio_profissionais p where p.id = a.profissional_id and p.profissao <> 'fisioterapeuta');
  if p_status not in ('agendado', 'confirmado', 'chegou', 'faltou', 'cancelado', 'realizado') then
    raise exception 'Situação inválida.';
  end if;
  if p_status = 'realizado' and not v_sem_prontuario then
    raise exception 'O atendimento de fisioterapia fica realizado ao finalizar a evolução no prontuário.';
  end if;
  if a.status = 'realizado' and not v_sem_prontuario then
    raise exception 'A sessão já foi realizada (evolução registrada).';
  end if;
  if p_status = 'cancelado' and length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Explique o motivo do cancelamento.';
  end if;
  update public.fisio_agenda set
    status = p_status,
    motivo = case when p_status in ('cancelado', 'faltou') then left(nullif(trim(coalesce(p_motivo, '')), ''), 300) else motivo end,
    confirmado_em = case when p_status = 'confirmado' then now() else confirmado_em end
  where id = a.id;
  if p_toda_serie and p_status = 'cancelado' and a.serie_id is not null then
    update public.fisio_agenda set status = 'cancelado', motivo = left(trim(p_motivo), 300)
     where serie_id = a.serie_id and inicio > a.inicio and status in ('agendado', 'confirmado');
  end if;
end;
$$;

-- ------------------------------------------------------------------ pacotes
create or replace function public.fisio_pacote_salvar(p_empresa_id uuid, p_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_paciente uuid := nullif(p_dados ->> 'paciente_id', '')::uuid;
  v_sessoes int := nullif(p_dados ->> 'sessoes', '')::int;
  v_valor numeric := coalesce(app.vet_numero(p_dados, 'valor_total', 'valor do pacote'), 0);
  v_status text := coalesce(nullif(p_dados ->> 'status', ''), 'ativo');
  v_srv public.fisio_servicos;
begin
  perform app.exigir_fisio(p_empresa_id, 'gestao.vender');
  if p_id is not null then
    select paciente_id into v_paciente from public.fisio_pacotes where id = p_id and empresa_id = p_empresa_id;
    if v_paciente is null then
      raise exception 'Pacote não encontrado.';
    end if;
  elsif v_paciente is null or not exists (select 1 from public.fisio_pacientes where id = v_paciente and empresa_id = p_empresa_id) then
    raise exception 'Escolha o paciente.';
  end if;
  if nullif(p_dados ->> 'servico_id', '') is not null then
    select * into v_srv from public.fisio_servicos where id = (p_dados ->> 'servico_id')::uuid and empresa_id = p_empresa_id;
    if v_srv.id is null then
      raise exception 'Serviço não encontrado.';
    end if;
  end if;
  if v_sessoes is null or v_sessoes not between 1 and 200 then
    raise exception 'Informe quantas sessões o pacote tem (1 a 200).';
  end if;
  if v_valor < 0 or v_valor <> round(v_valor, 2) then
    raise exception 'Valor do pacote inválido.';
  end if;
  if v_status not in ('ativo', 'encerrado', 'cancelado') then
    raise exception 'Situação do pacote inválida.';
  end if;
  if p_id is not null and v_sessoes < app.fisio_sessoes_usadas(p_id) then
    raise exception 'O pacote já usou % sessões: não dá para deixá-lo com menos.', app.fisio_sessoes_usadas(p_id);
  end if;
  insert into public.fisio_pacotes as k (id, empresa_id, paciente_id, descricao, sessoes, valor_total, inicio, validade, convenio, guia, status, observacao, servico_id)
  values (
    coalesce(p_id, gen_random_uuid()), p_empresa_id, v_paciente,
    coalesce(app.vet_texto(p_dados, 'descricao', 120), 'Pacote de ' || v_sessoes || ' sessões' || coalesce(' de ' || v_srv.nome, '')), v_sessoes, v_valor,
    coalesce(nullif(p_dados ->> 'inicio', '')::date, app.hoje()), nullif(p_dados ->> 'validade', '')::date,
    app.vet_texto(p_dados, 'convenio', 80), app.vet_texto(p_dados, 'guia', 40), v_status, app.vet_texto(p_dados, 'observacao', 300), v_srv.id
  )
  on conflict (id) do update set
    descricao = excluded.descricao, sessoes = excluded.sessoes, valor_total = excluded.valor_total, inicio = excluded.inicio,
    validade = excluded.validade, convenio = excluded.convenio, guia = excluded.guia, status = excluded.status, observacao = excluded.observacao,
    servico_id = excluded.servico_id
  returning k.id into v_id;
  return v_id;
end;
$$;

drop function public.fisio_pacotes_resumo(uuid, uuid);
create function public.fisio_pacotes_resumo(p_empresa_id uuid, p_paciente_id uuid default null)
returns table (id uuid, paciente_id uuid, descricao text, sessoes integer, usadas integer, agendadas integer, valor_total numeric, inicio date,
               validade date, convenio text, guia text, status text, recebido numeric, servico_id uuid, servico text)
language sql
stable
security definer
set search_path = ''
as $$
  select k.id, k.paciente_id, k.descricao, k.sessoes, app.fisio_sessoes_usadas(k.id),
         (select count(*)::int from public.fisio_agenda a where a.pacote_id = k.id and a.status in ('agendado', 'confirmado', 'chegou')),
         k.valor_total, k.inicio, k.validade, k.convenio, k.guia, k.status,
         coalesce((select sum(r.valor) from public.fisio_recebimentos r where r.pacote_id = k.id and r.cancelado_em is null), 0),
         k.servico_id, s.nome
    from public.fisio_pacotes k
    left join public.fisio_servicos s on s.id = k.servico_id
   where k.empresa_id = p_empresa_id
     and (p_paciente_id is null or k.paciente_id = p_paciente_id)
     and (app.pode(p_empresa_id, 'gestao.vender') or app.fisio_e_profissional(p_empresa_id))
   order by (k.status = 'ativo') desc, k.created_at desc;
$$;

-- ------------------------------------------------------------------ recebimentos
create or replace function public.fisio_recebimento_registrar(p_empresa_id uuid, p_dados jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg public.gestao_config;
  v_paciente public.fisio_pacientes;
  v_pacote uuid := nullif(p_dados ->> 'pacote_id', '')::uuid;
  v_pacote_srv uuid;
  v_srv public.fisio_servicos;
  v_forma text := p_dados ->> 'forma';
  v_valor numeric := app.vet_numero(p_dados, 'valor', 'valor');
  v_venc date := nullif(p_dados ->> 'vencimento', '')::date;
  v_hoje date := app.hoje();
  v_desc text := app.vet_texto(p_dados, 'descricao', 120);
  v_cat uuid;
  v_conta uuid;
  v_lanc uuid;
  v_id uuid;
  v_texto text;
begin
  perform app.exigir_fisio(p_empresa_id, 'gestao.vender');
  select * into v_paciente from public.fisio_pacientes where id = nullif(p_dados ->> 'paciente_id', '')::uuid and empresa_id = p_empresa_id;
  if v_paciente.id is null then
    raise exception 'Escolha o paciente.';
  end if;
  if v_pacote is not null then
    select servico_id into v_pacote_srv from public.fisio_pacotes where id = v_pacote and paciente_id = v_paciente.id and status <> 'cancelado';
    if not found then
      raise exception 'O pacote escolhido não é deste paciente.';
    end if;
  end if;
  if nullif(p_dados ->> 'servico_id', '') is not null then
    select * into v_srv from public.fisio_servicos where id = (p_dados ->> 'servico_id')::uuid and empresa_id = p_empresa_id;
    if v_srv.id is null then
      raise exception 'Serviço não encontrado.';
    end if;
  elsif v_pacote_srv is not null then
    select * into v_srv from public.fisio_servicos where id = v_pacote_srv;
  end if;
  if v_desc is null then
    select descricao into v_desc from public.fisio_pacotes where id = v_pacote;
    v_desc := coalesce(v_desc, v_srv.nome, 'Sessão de fisioterapia');
  end if;
  if v_forma is null or v_forma not in ('dinheiro', 'pix', 'cartao_debito', 'cartao_credito', 'transferencia', 'a_receber', 'outro') then
    raise exception 'Escolha a forma de pagamento.';
  end if;
  if v_valor is null or v_valor <= 0 or v_valor <> round(v_valor, 2) then
    raise exception 'Informe o valor recebido.';
  end if;
  select * into v_cfg from public.gestao_config where empresa_id = p_empresa_id;
  v_cat := app.categoria_sistema(p_empresa_id, 'SERVICOS');
  if v_cat is null then
    perform app.criar_plano_contas_padrao(p_empresa_id);
    v_cat := app.categoria_sistema(p_empresa_id, 'SERVICOS');
  end if;
  v_texto := case when v_srv.id is null then 'Fisioterapia — ' else 'Clínica — ' end || v_desc || ' — ' || v_paciente.nome;
  if v_forma = 'a_receber' then
    if v_venc is null or v_venc < v_hoje then
      raise exception 'Informe o vencimento combinado (hoje ou depois).';
    end if;
    insert into public.lancamentos (empresa_id, tipo, descricao, categoria_id, data_competencia, data_vencimento, valor_previsto, origem, origem_referencia)
    values (p_empresa_id, 'receber', left(v_texto || ' (a receber)', 300), v_cat, v_hoje, v_venc, v_valor, 'fisioterapia', v_paciente.id::text)
    returning id into v_lanc;
  else
    v_venc := null;
    v_conta := case v_forma
      when 'pix' then v_cfg.conta_pix_id
      when 'transferencia' then v_cfg.conta_pix_id
      when 'cartao_debito' then v_cfg.conta_cartao_id
      when 'cartao_credito' then v_cfg.conta_cartao_id
      else v_cfg.conta_dinheiro_id
    end;
    if v_conta is null then
      raise exception 'Configure a conta que recebe este pagamento (caixa, PIX e maquininha) com o escritório.';
    end if;
    insert into public.lancamentos (empresa_id, tipo, descricao, categoria_id, conta_financeira_id, data_competencia, data_vencimento, valor_previsto, origem, origem_referencia)
    values (p_empresa_id, 'receber', left(v_texto, 300), v_cat, v_conta, v_hoje, v_hoje, v_valor, 'fisioterapia', v_paciente.id::text)
    returning id into v_lanc;
    insert into public.baixas (empresa_id, lancamento_id, tipo, data_pagamento, conta_financeira_id, valor_principal, forma_pagamento, origem, observacao)
    values (p_empresa_id, v_lanc, 'receber', v_hoje, v_conta, v_valor, case v_forma when 'outro' then 'outro' else v_forma end, 'fisioterapia', left(v_texto, 300));
  end if;
  insert into public.fisio_recebimentos (empresa_id, paciente_id, pacote_id, servico_id, descricao, data, forma, valor, vencimento, lancamento_id, observacao)
  values (p_empresa_id, v_paciente.id, v_pacote, v_srv.id, v_desc, v_hoje, v_forma, v_valor, v_venc, v_lanc, app.vet_texto(p_dados, 'observacao', 300))
  returning id into v_id;
  return v_id;
end;
$$;

-- ------------------------------------------------------------------ repasse (valor do serviço quando não há pacote)
create or replace function public.fisio_repasse(p_empresa_id uuid, p_mes date)
returns table (profissional_id uuid, nome text, sessoes int, avaliacoes int, faltas int, valor_sessoes numeric, repasse_percentual numeric, repasse numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ini timestamptz := (date_trunc('month', p_mes)::date::timestamp at time zone 'America/Araguaina');
  v_fim timestamptz := ((date_trunc('month', p_mes) + interval '1 month')::date::timestamp at time zone 'America/Araguaina');
begin
  perform app.exigir_fisio(p_empresa_id, 'gestao.gerenciar');
  return query
  with feitos as (
    select a.profissional_id, a.tipo, a.status,
           case when a.status <> 'realizado' then 0
                when k.id is not null and k.sessoes > 0 then round(k.valor_total / k.sessoes, 2)
                when s.id is not null and s.valor > 0 then s.valor
                else c.valor_sessao end as valor
      from public.fisio_agenda a
      join public.fisio_config c on c.empresa_id = a.empresa_id
      left join public.fisio_pacotes k on k.id = a.pacote_id
      left join public.fisio_servicos s on s.id = a.servico_id
     where a.empresa_id = p_empresa_id and a.inicio >= v_ini and a.inicio < v_fim and a.status in ('realizado', 'faltou')
  )
  select p.id, p.nome,
         count(*) filter (where f.status = 'realizado' and f.tipo not in ('avaliacao', 'reavaliacao'))::int,
         count(*) filter (where f.status = 'realizado' and f.tipo in ('avaliacao', 'reavaliacao'))::int,
         count(*) filter (where f.status = 'faltou')::int,
         coalesce(sum(f.valor), 0)::numeric,
         p.repasse_percentual,
         round(coalesce(sum(f.valor), 0) * p.repasse_percentual / 100, 2)
    from public.fisio_profissionais p
    left join feitos f on f.profissional_id = p.id
   where p.empresa_id = p_empresa_id and (p.ativo or f.profissional_id is not null)
   group by p.id, p.nome, p.repasse_percentual
   order by p.nome;
end;
$$;

revoke execute on function public.fisio_servico_salvar(uuid, uuid, jsonb) from public, anon;
grant execute on function public.fisio_servico_salvar(uuid, uuid, jsonb) to authenticated;
revoke execute on function public.fisio_pacotes_resumo(uuid, uuid) from public, anon;
grant execute on function public.fisio_pacotes_resumo(uuid, uuid) to authenticated;
