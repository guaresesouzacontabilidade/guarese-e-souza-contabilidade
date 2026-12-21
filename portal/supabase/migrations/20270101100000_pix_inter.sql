-- =============================================================================
-- Pix com confirmação automática também pelo Banco Inter (API Pix do Inter)
--
--  * O escritório escolhe o banco da ligação: Sicredi ou Inter. Os dois seguem
--    o padrão da API Pix do Banco Central (cobrança com vencimento, consulta
--    dos Pix recebidos e aviso automático); muda o jeito de pedir o acesso.
--  * Continua desligada até o administrador cadastrar as credenciais, testar
--    a conexão e ligar. Nada é simulado: sem a ligação, vale o Pix comum.
--  * Trocar de banco com cobranças em aberto criadas no banco antigo é
--    recusado (o portal não conseguiria conferir nem tirar essas cobranças).
-- =============================================================================

alter table public.honorarios_config drop constraint honorarios_config_banco_pix_check;
alter table public.honorarios_config add constraint honorarios_config_banco_pix_check
  check (banco_pix is null or banco_pix in ('sicredi', 'inter'));

drop function public.honorarios_banco_guardar(text, text, text, text, timestamptz);

-- Credenciais novas: guarda cifradas, anota o banco e volta a exigir o teste
create function public.honorarios_banco_guardar(p_conteudo text, p_ambiente text, p_url_token text, p_url_api text, p_validade timestamptz, p_banco text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_atual text;
  v_abertas int;
begin
  if p_banco is null or p_banco not in ('sicredi', 'inter') then
    raise exception 'Banco não suportado.' using errcode = '22023';
  end if;
  select banco_pix into v_atual from public.honorarios_config where id = 1;
  if v_atual is not null and v_atual <> p_banco then
    select count(*) into v_abertas from public.honorarios_cobrancas
     where situacao = 'aberta' and banco_txid is not null and banco_situacao = 'ativa';
    if v_abertas > 0 then
      raise exception 'Há % cobrança(s) em aberto criada(s) no %. Registre o pagamento ou cancele essas cobranças antes de trocar de banco.',
        v_abertas, case v_atual when 'inter' then 'Inter' else 'Sicredi' end using errcode = 'P0001';
    end if;
  end if;
  insert into public.honorarios_banco_segredo (id, conteudo_cifrado) values (1, p_conteudo)
  on conflict (id) do update set conteudo_cifrado = excluded.conteudo_cifrado, atualizado_em = now();
  update public.honorarios_config set
    banco_pix = p_banco, banco_ambiente = p_ambiente,
    banco_url_token = nullif(p_url_token, ''), banco_url_api = nullif(p_url_api, ''),
    banco_cadastrado_em = now(), banco_certificado_validade = p_validade,
    banco_ativo = false, banco_teste_ok = null, banco_teste_erro = null, banco_testado_em = null,
    banco_webhook_em = null,
    banco_webhook_segredo = coalesce(banco_webhook_segredo, encode(extensions.gen_random_bytes(20), 'hex'))
  where id = 1;
end;
$$;

revoke execute on function public.honorarios_banco_guardar(text, text, text, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.honorarios_banco_guardar(text, text, text, text, timestamptz, text) to service_role;
