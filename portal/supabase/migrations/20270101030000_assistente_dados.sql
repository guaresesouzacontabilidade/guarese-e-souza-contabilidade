-- Assist com os dados da empresa (Catarinense Tech, etapa 4 do celular).
--
-- O Assist passa a responder perguntas como "quanto faturei este mês?" com os
-- números do próprio portal, calculados no servidor com as regras de acesso de
-- quem pergunta. Não há IA nem serviço externo nessa resposta.
--
-- 1) O registro das perguntas do suporte aceita o modo 'dados' (sem guardar
--    valores: só o assunto, ex.: "Dados: faturamento").
-- 2) Soma das despesas por categoria (para "quanto gastei com funcionários?"),
--    só leitura e com as regras de acesso de quem consulta (security invoker).

alter table public.suporte_perguntas drop constraint if exists suporte_perguntas_modo_check;
alter table public.suporte_perguntas add constraint suporte_perguntas_modo_check check (modo in ('guia', 'ia', 'dados'));

create or replace function public.suporte_registrar(p_dados jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_empresa uuid := nullif(p_dados ->> 'empresa_id', '')::uuid;
  v_achou boolean := coalesce((p_dados ->> 'achou')::boolean, false);
  v_id bigint;
begin
  if auth.uid() is null then
    raise exception 'Entre no portal para usar o suporte.';
  end if;
  if v_empresa is not null and not (app.pode(v_empresa, 'empresa.ver') or app.is_equipe()) then
    v_empresa := null;
  end if;
  insert into public.suporte_perguntas (empresa_id, equipe, tela, modo, achou, trechos, atalhos, pergunta)
  values (
    v_empresa,
    app.is_equipe(),
    left(regexp_replace(coalesce(p_dados ->> 'tela', ''), '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', ':id', 'gi'), 200),
    case p_dados ->> 'modo' when 'ia' then 'ia' when 'dados' then 'dados' else 'guia' end,
    v_achou,
    coalesce((select array_agg(left(t, 200)) from (select jsonb_array_elements_text(coalesce(p_dados -> 'trechos', '[]'::jsonb)) t limit 6) x), '{}'),
    least(greatest(coalesce(nullif(p_dados ->> 'atalhos', '')::int, 0), 0), 10),
    case when not v_achou then app.suporte_mascarar(p_dados ->> 'pergunta') end
  )
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.suporte_registrar(jsonb) from public, anon;
grant execute on function public.suporte_registrar(jsonb) to authenticated;

-- Despesas lançadas (confirmadas, pela competência) nas categorias cujo código
-- começa por um dos prefixos (ex.: '4.01' pega 4.01 e 4.01.xx).
create or replace function public.assistente_despesas_por_categoria(p_empresa_id uuid, p_inicio date, p_fim date, p_prefixos text[])
returns table (codigo text, nome text, total numeric, quantidade integer)
language sql
stable
set search_path = ''
as $$
  select c.codigo, c.nome, coalesce(sum(l.valor_previsto), 0)::numeric(15,2), count(l.id)::integer
    from public.categorias_financeiras c
    join public.lancamentos l on l.categoria_id = c.id and l.empresa_id = c.empresa_id
   where c.empresa_id = p_empresa_id
     and exists (select 1 from unnest(p_prefixos) p where c.codigo = p or c.codigo like p || '.%')
     and l.tipo = 'pagar'
     and l.status_revisao = 'confirmado'
     and l.situacao not in ('cancelado', 'renegociado')
     and l.data_competencia between p_inicio and p_fim
     and p_fim - p_inicio <= 400
   group by c.codigo, c.nome
   order by c.codigo;
$$;
revoke all on function public.assistente_despesas_por_categoria(uuid, date, date, text[]) from public, anon;
grant execute on function public.assistente_despesas_por_categoria(uuid, date, date, text[]) to authenticated;
