-- Modalidade de trabalho no cadastro do funcionário (5x2, 6x1, 12x36...): as
-- escalas novas já montam cada pessoa na modalidade dela. Quem já estava
-- cadastrado fica com a modalidade da escala mais recente em que aparece.

alter table public.escala_funcionarios
  add column if not exists modalidade text
    check (modalidade is null or modalidade in ('5x2', '6x1', '12x36', '24x48', '4x3', '5x1', '6x2', 'revezamento', 'parcial', 'personalizada'));

update public.escala_funcionarios f
   set modalidade = x.modelo
  from (
    select distinct on (p ->> 'id') (p ->> 'id') as id, p ->> 'modelo' as modelo, e.empresa_id
      from public.escalas e
     cross join lateral jsonb_array_elements(case when jsonb_typeof(e.config -> 'pessoas') = 'array' then e.config -> 'pessoas' else '[]'::jsonb end) p
     where (p ->> 'id') ~ '^[0-9a-fA-F-]{36}$'
     order by p ->> 'id', e.competencia desc, e.updated_at desc
  ) x
 where f.id::text = lower(x.id)
   and f.empresa_id = x.empresa_id
   and f.modalidade is null
   and x.modelo in ('5x2', '6x1', '12x36', '24x48', '4x3', '5x1', '6x2', 'revezamento', 'parcial', 'personalizada');
