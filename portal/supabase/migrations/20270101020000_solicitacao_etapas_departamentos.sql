-- =============================================================================
-- Acompanhamento das solicitações por etapas e conversas por setor
--
--  * Cada serviço do catálogo pode ter as próprias etapas (ex.: alteração
--    contratual: recebida → documentação em análise → aprovada → protocolado
--    → aguardando o órgão → concluído). A solicitação guarda a etapa atual;
--    só a equipe avança, e cada avanço entra no histórico e avisa o cliente.
--    Serviço sem etapas continua com a situação de sempre.
--  * Conversas ganham o setor (contábil, fiscal, pessoal, societário,
--    financeiro, suporte técnico ou atendimento geral). Quem participa da
--    conversa pode escolher o setor; a lista do portal filtra por ele.
-- Só acréscimos: nada é apagado e o que existe continua valendo.
-- =============================================================================

alter table public.servicos_catalogo add column if not exists etapas text[];
alter table public.solicitacoes add column if not exists etapa_atual smallint not null default 0 check (etapa_atual >= 0 and etapa_atual < 20);

update public.servicos_catalogo set etapas = array['Solicitação recebida', 'Documentação em análise', 'Documentação aprovada', 'Processo protocolado', 'Aguardando órgão responsável', 'Serviço concluído']
 where codigo in ('alteracao_contratual', 'abertura_filial') and etapas is null;
update public.servicos_catalogo set etapas = array['Solicitação recebida', 'Documentação em análise', 'Débitos e pendências verificados', 'Processo protocolado', 'Aguardando órgão responsável', 'Empresa encerrada']
 where codigo = 'encerramento' and etapas is null;
update public.servicos_catalogo set etapas = array['Solicitação recebida', 'Documentos do empregado em análise', 'Registro no eSocial', 'Contrato e ficha prontos', 'Admissão concluída']
 where codigo = 'admissao' and etapas is null;
update public.servicos_catalogo set etapas = array['Solicitação recebida', 'Cálculo da rescisão', 'Documentos e guias prontos', 'Assinatura e pagamento', 'Desligamento concluído']
 where codigo = 'demissao' and etapas is null;
update public.servicos_catalogo set etapas = array['Solicitação recebida', 'Cálculo das férias', 'Aviso e recibo prontos', 'Férias concluídas']
 where codigo = 'ferias' and etapas is null;
update public.servicos_catalogo set etapas = array['Solicitação recebida', 'Emissão das certidões', 'Pendências regularizadas', 'Certidões entregues']
 where codigo = 'certidoes' and etapas is null;
update public.servicos_catalogo set etapas = array['Solicitação recebida', 'Débitos levantados', 'Simulação enviada', 'Parcelamento formalizado', 'Concluído']
 where codigo = 'parcelamento' and etapas is null;
update public.servicos_catalogo set etapas = array['Solicitação recebida', 'Documentos em análise', 'Declaração em preparo', 'Declaração transmitida', 'Concluído']
 where codigo = 'irpf' and etapas is null;

-- Histórico: o avanço de etapa é um tipo de evento a mais
alter table public.solicitacao_eventos drop constraint if exists solicitacao_eventos_tipo_check;
alter table public.solicitacao_eventos add constraint solicitacao_eventos_tipo_check
  check (tipo = any (array['criada', 'status', 'responsavel', 'prazo', 'comentario', 'etapa']));

-- A equipe muda a etapa (para frente ou para trás, se houve engano)
create or replace function public.solicitacao_definir_etapa(p_id uuid, p_etapa smallint, p_comentario text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.solicitacoes;
  v_etapas text[];
  v_nome text;
  v_comentario text := nullif(trim(coalesce(p_comentario, '')), '');
begin
  select * into v from public.solicitacoes where id = p_id;
  if not found then
    raise exception 'Solicitação não encontrada.';
  end if;
  perform app.exigir(v.empresa_id, 'mensagens.usar');
  if not (v.empresa_id = any(app.empresas_equipe())) then
    raise exception 'Somente o escritório muda a etapa.' using errcode = '42501';
  end if;
  if v.status in ('concluida', 'cancelada') then
    raise exception 'Esta solicitação já foi encerrada.';
  end if;
  select etapas into v_etapas from public.servicos_catalogo where codigo = v.servico_codigo;
  if v_etapas is null or p_etapa is null or p_etapa < 0 or p_etapa >= coalesce(array_length(v_etapas, 1), 0) then
    raise exception 'Etapa inválida para este serviço.';
  end if;
  if p_etapa = v.etapa_atual then
    return;
  end if;
  v_nome := v_etapas[p_etapa + 1];
  update public.solicitacoes
     set etapa_atual = p_etapa,
         status = case when status = 'aberta' then 'em_andamento' else status end
   where id = p_id;
  insert into public.solicitacao_eventos (solicitacao_id, empresa_id, tipo, comentario)
  values (p_id, v.empresa_id, 'etapa', left(v_nome || coalesce(': ' || v_comentario, ''), 2000));
  perform app.notificar_clientes(v.empresa_id, 'mensagens.usar', 'solicitacao_atualizada',
    'Solicitação #' || v.numero || ': ' || lower(v_nome),
    coalesce(v_comentario, v.titulo), '/e/' || v.empresa_id::text || '/solicitacoes/' || p_id::text, true);
end;
$$;

revoke all on function public.solicitacao_definir_etapa(uuid, smallint, text) from public, anon;
grant execute on function public.solicitacao_definir_etapa(uuid, smallint, text) to authenticated;

-- Setor das conversas
alter table public.conversas add column if not exists departamento text not null default 'geral'
  check (departamento in ('contabil', 'fiscal', 'pessoal', 'societario', 'financeiro', 'suporte', 'geral'));
create index if not exists conversas_empresa_departamento_idx on public.conversas (empresa_id, departamento);

create or replace function public.conversa_definir_departamento(p_conversa_id uuid, p_departamento text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid;
begin
  select empresa_id into v_empresa from public.conversas where id = p_conversa_id;
  if v_empresa is null then
    raise exception 'Conversa não encontrada.';
  end if;
  perform app.exigir(v_empresa, 'mensagens.usar');
  if p_departamento not in ('contabil', 'fiscal', 'pessoal', 'societario', 'financeiro', 'suporte', 'geral') then
    raise exception 'Setor inválido.';
  end if;
  update public.conversas set departamento = p_departamento where id = p_conversa_id;
end;
$$;

revoke all on function public.conversa_definir_departamento(uuid, text) from public, anon;
grant execute on function public.conversa_definir_departamento(uuid, text) to authenticated;
