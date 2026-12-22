-- Avisos automáticos aos clientes: uma chave só para ligar e segurar.
--
-- O escritório quer esperar todos os clientes terem acesso ao portal antes de
-- começar os avisos que a rotina diária manda sozinha para eles:
--   * lembretes das pendências do checklist (app.gerar_lembretes_automaticos);
--   * vencimentos de certificados, alvarás e certidões (rotina_vencimentos).
-- Em pausa, nada disso sai para o cliente (nem e-mail, nem aviso no portal, nem
-- no aparelho). A equipe continua recebendo os vencimentos, e o lembrete que
-- uma pessoa manda pelo botão continua funcionando.
--
-- Os vencimentos segurados não se perdem: ao ligar a chave, o cliente recebe o
-- aviso atual do que ainda está vencendo (ou venceu há até 30 dias), uma vez.
-- Os lembretes voltam a sair nos próximos dias programados, sem repetir os que
-- passaram.

alter table public.escritorio
  add column avisos_clientes_ativos boolean not null default true;
grant update (avisos_clientes_ativos) on public.escritorio to authenticated;  -- política: somente administrador

-- O marco foi avisado ao cliente? (os que já existem foram, junto com a equipe)
alter table public.vencimento_avisos
  add column cliente_avisado boolean not null default true;

create or replace function app.gerar_lembretes_automaticos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_esc public.escritorio;
  v_dia int;
  e record;
  v_itens uuid[];
  v_n int := 0;
  v_comp date;
begin
  select * into v_esc from public.escritorio where id = 1;
  if not v_esc.avisos_clientes_ativos then
    return 0;   -- avisos automáticos aos clientes em pausa
  end if;
  foreach v_dia in array v_esc.lembretes_dias
  loop
    for e in
      select distinct i.empresa_id, i.competencia
        from public.checklist_itens i
        join public.empresas emp on emp.id = i.empresa_id and emp.ativa
       where i.status in ('pendente', 'correcao')
         and i.obrigatorio
         and app.hoje() - i.prazo = v_dia
    loop
      -- Inclui no lembrete todas as pendências da competência (não só as do dia)
      select array_agg(i.id) into v_itens
        from public.checklist_itens i
       where i.empresa_id = e.empresa_id and i.competencia = e.competencia
         and i.status in ('pendente', 'correcao') and i.obrigatorio;
      v_comp := e.competencia;
      if app.enviar_lembrete(e.empresa_id, v_comp, v_itens,
                             case when v_dia < 0 then 'D' || v_dia::text when v_dia = 0 then 'D0' else 'D+' || v_dia::text end,
                             'automatico') is not null then
        v_n := v_n + 1;
      end if;
    end loop;
  end loop;
  return v_n;
end;
$$;

-- Rotina diária: um aviso por marco (30, 15, 5 dias e vencido), para a equipe e
-- para o cliente. O cliente é conferido à parte, por causa da pausa.
create or replace function public.rotina_vencimentos()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_clientes_ativos boolean;
  v_avisar_equipe boolean;
  v_avisar_cliente boolean;
  v_dias int;
  v_marco int;
  v_titulo text;
  v_corpo text;
  v_link text;
  n int := 0;
begin
  select e.avisos_clientes_ativos into v_clientes_ativos from public.escritorio e where e.id = 1;
  for v in
    select x.* from public.vencimentos x
      join public.empresas e on e.id = x.empresa_id and e.ativa
     where x.situacao = 'ativo' and x.validade <= app.hoje() + 30
     order by x.validade
  loop
    v_dias := v.validade - app.hoje();
    v_marco := app.marco_vencimento(v_dias);
    -- Já avisado neste marco (ou num mais próximo do vencimento) para esta validade
    select count(*) = 0, v_clientes_ativos and count(*) filter (where a.cliente_avisado) = 0
      into v_avisar_equipe, v_avisar_cliente
      from public.vencimento_avisos a
     where a.vencimento_id = v.id and a.validade = v.validade and a.marco <= v_marco;
    if not v_avisar_equipe and not v_avisar_cliente then
      continue;
    end if;
    -- Vencidos há mais de 30 dias: não geram aviso atrasado
    if v_dias < -30 then
      insert into public.vencimento_avisos (vencimento_id, validade, marco, cliente_avisado) values (v.id, v.validade, 0, true)
      on conflict (vencimento_id, validade, marco) do update set cliente_avisado = true;
      continue;
    end if;
    insert into public.vencimento_avisos (vencimento_id, validade, marco, cliente_avisado) values (v.id, v.validade, v_marco, v_avisar_cliente)
    on conflict (vencimento_id, validade, marco) do update set cliente_avisado = excluded.cliente_avisado;
    v_titulo := case
      when v_dias < 0 then v.descricao || ' venceu em ' || to_char(v.validade, 'DD/MM/YYYY')
      when v_dias = 0 then v.descricao || ' vence hoje'
      when v_dias = 1 then v.descricao || ' vence amanhã'
      else v.descricao || ' vence em ' || v_dias || ' dias (' || to_char(v.validade, 'DD/MM/YYYY') || ')'
    end;
    v_corpo := case v.responsavel
      when 'cliente' then 'A renovação é feita pela empresa. Depois de renovar, envie o novo documento pelo portal.'
      else 'O escritório vai cuidar da renovação e avisa se precisar de algo.'
    end;
    v_link := '/e/' || v.empresa_id::text || '/vencimentos';
    if v_avisar_equipe then
      perform app.notificar_equipe(v.empresa_id, 'vencimento', v_titulo, v_corpo, v_link, false);
    end if;
    if v_avisar_cliente then
      perform app.notificar_clientes(v.empresa_id, 'documentos.ver', 'vencimento', v_titulo, v_corpo, v_link, true);
    end if;
    n := n + 1;
  end loop;
  return jsonb_build_object('avisos_vencimento', n);
end;
$$;
