-- =============================================================================
-- Agilidade: as regras de leitura que conferiam a permissão LINHA POR LINHA
-- (app.pode(empresa, permissão) e app.equipe_ve_empresa(empresa) chamadas para
-- cada registro) passam a conferir UMA VEZ POR CONSULTA: a lista das empresas
-- liberadas (app.empresas_com / app.empresas_equipe) é calculada uma vez e cada
-- linha só compara a empresa com essa lista — o mesmo padrão já usado na maior
-- parte do portal. Quem vê o quê não muda:
--   app.pode(e, p)          = e está em app.empresas_com(p)   (e nunca é nula aqui;
--                             onde pode ser, a regra já trata "empresa_id is null")
--   app.equipe_ve_empresa(e) = e está em app.empresas_equipe() (tipo só admin/equipe/cliente)
-- Ex.: contar as 281 tarefas do escritório caiu de ~86 ms para poucos ms.
-- =============================================================================

alter policy calculo_ajustes_exclusao on public.calculo_ajustes
  using ((calculo_ajustes.empresa_id = ANY (( SELECT app.empresas_com('calculos.gerenciar'::text) AS empresas_com)::uuid[])));
alter policy calculo_ajustes_insercao on public.calculo_ajustes
  with check ((calculo_ajustes.empresa_id = ANY (( SELECT app.empresas_com('calculos.gerenciar'::text) AS empresas_com)::uuid[])));
alter policy calculo_ajustes_leitura on public.calculo_ajustes
  using ((calculo_ajustes.empresa_id = ANY (( SELECT app.empresas_com('calculos.ver'::text) AS empresas_com)::uuid[])));
alter policy calculo_meses_escrita on public.calculo_meses
  using ((calculo_meses.empresa_id = ANY (( SELECT app.empresas_com('calculos.gerenciar'::text) AS empresas_com)::uuid[])))
  with check ((calculo_meses.empresa_id = ANY (( SELECT app.empresas_com('calculos.gerenciar'::text) AS empresas_com)::uuid[])));
alter policy calculo_meses_leitura on public.calculo_meses
  using ((calculo_meses.empresa_id = ANY (( SELECT app.empresas_com('calculos.ver'::text) AS empresas_com)::uuid[])));
alter policy calculo_parametros_alteracao on public.calculo_parametros
  using ((calculo_parametros.empresa_id = ANY (( SELECT app.empresas_com('calculos.gerenciar'::text) AS empresas_com)::uuid[])))
  with check ((calculo_parametros.empresa_id = ANY (( SELECT app.empresas_com('calculos.gerenciar'::text) AS empresas_com)::uuid[])));
alter policy calculo_parametros_insercao on public.calculo_parametros
  with check ((calculo_parametros.empresa_id = ANY (( SELECT app.empresas_com('calculos.gerenciar'::text) AS empresas_com)::uuid[])));
alter policy calculo_parametros_leitura on public.calculo_parametros
  using ((calculo_parametros.empresa_id = ANY (( SELECT app.empresas_com('calculos.ver'::text) AS empresas_com)::uuid[])));
alter policy certificados_leitura on public.certificados_digitais
  using ((certificados_digitais.empresa_id = ANY (( SELECT app.empresas_com('certificado.gerenciar'::text) AS empresas_com)::uuid[])));
alter policy colaboradores_escrita on public.colaboradores
  using ((colaboradores.empresa_id = ANY (( SELECT app.empresas_com('colaboradores.gerenciar'::text) AS empresas_com)::uuid[])))
  with check ((colaboradores.empresa_id = ANY (( SELECT app.empresas_com('colaboradores.gerenciar'::text) AS empresas_com)::uuid[])));
alter policy colaboradores_leitura on public.colaboradores
  using ((colaboradores.empresa_id = ANY (( SELECT app.empresas_com('calculos.ver'::text) AS empresas_com)::uuid[])));
alter policy cte_config_leitura on public.cte_config
  using (((cte_config.empresa_id = ANY (( SELECT app.empresas_com('cte.emitir'::text) AS empresas_com)::uuid[])) OR (cte_config.empresa_id = ANY (( SELECT app.empresas_com('cte.configurar'::text) AS empresas_com)::uuid[]))));
alter policy cte_emissoes_leitura on public.cte_emissoes
  using (((cte_emissoes.empresa_id = ANY (( SELECT app.empresas_com('cte.emitir'::text) AS empresas_com)::uuid[])) OR (cte_emissoes.empresa_id = ANY (( SELECT app.empresas_com('cte.configurar'::text) AS empresas_com)::uuid[]))));
alter policy cte_eventos_leitura on public.cte_eventos
  using (((cte_eventos.empresa_id = ANY (( SELECT app.empresas_com('cte.emitir'::text) AS empresas_com)::uuid[])) OR (cte_eventos.empresa_id = ANY (( SELECT app.empresas_com('cte.configurar'::text) AS empresas_com)::uuid[]))));
alter policy cte_operacoes_leitura on public.cte_operacoes
  using (((cte_operacoes.empresa_id = ANY (( SELECT app.empresas_com('cte.emitir'::text) AS empresas_com)::uuid[])) OR (cte_operacoes.empresa_id = ANY (( SELECT app.empresas_com('cte.configurar'::text) AS empresas_com)::uuid[]))));
alter policy empresa_obrigacoes_escrita on public.empresa_obrigacoes
  using ((empresa_obrigacoes.empresa_id = ANY (( SELECT app.empresas_equipe() AS empresas_equipe)::uuid[])))
  with check ((empresa_obrigacoes.empresa_id = ANY (( SELECT app.empresas_equipe() AS empresas_equipe)::uuid[])));
alter policy empresa_obrigacoes_leitura on public.empresa_obrigacoes
  using ((empresa_obrigacoes.empresa_id = ANY (( SELECT app.empresas_equipe() AS empresas_equipe)::uuid[])));
alter policy empresa_regimes_escrita on public.empresa_regimes
  using (((empresa_regimes.empresa_id = ANY (( SELECT app.empresas_equipe() AS empresas_equipe)::uuid[])) AND (empresa_regimes.empresa_id = ANY (( SELECT app.empresas_com('empresa.editar'::text) AS empresas_com)::uuid[]))))
  with check (((empresa_regimes.empresa_id = ANY (( SELECT app.empresas_equipe() AS empresas_equipe)::uuid[])) AND (empresa_regimes.empresa_id = ANY (( SELECT app.empresas_com('empresa.editar'::text) AS empresas_com)::uuid[]))));
alter policy empresa_regimes_leitura on public.empresa_regimes
  using ((empresa_regimes.empresa_id = ANY (( SELECT app.empresas_equipe() AS empresas_equipe)::uuid[])));
alter policy escala_funcionarios_escrita on public.escala_funcionarios
  using (((escala_funcionarios.empresa_id = ANY (( SELECT app.empresas_com('escalas.gerenciar'::text) AS empresas_com)::uuid[])) OR (escala_funcionarios.empresa_id = ANY (( SELECT app.empresas_com('rh.gerenciar'::text) AS empresas_com)::uuid[]))))
  with check (((escala_funcionarios.empresa_id = ANY (( SELECT app.empresas_com('escalas.gerenciar'::text) AS empresas_com)::uuid[])) OR (escala_funcionarios.empresa_id = ANY (( SELECT app.empresas_com('rh.gerenciar'::text) AS empresas_com)::uuid[]))));
alter policy escala_funcionarios_leitura on public.escala_funcionarios
  using (((escala_funcionarios.empresa_id = ANY (( SELECT app.empresas_com('escalas.gerenciar'::text) AS empresas_com)::uuid[])) OR (escala_funcionarios.empresa_id = ANY (( SELECT app.empresas_com('rh.gerenciar'::text) AS empresas_com)::uuid[])) OR ((usuario_id = ( SELECT auth.uid() AS uid)) AND (escala_funcionarios.empresa_id = ANY (( SELECT app.empresas_com('rh.tarefas'::text) AS empresas_com)::uuid[])))));
alter policy escala_ia_usos_leitura on public.escala_ia_usos
  using ((( SELECT app.is_equipe() AS is_equipe) OR (escala_ia_usos.empresa_id = ANY (( SELECT app.empresas_com('escalas.gerenciar'::text) AS empresas_com)::uuid[]))));
alter policy escalas_escrita on public.escalas
  using ((escalas.empresa_id = ANY (( SELECT app.empresas_com('escalas.gerenciar'::text) AS empresas_com)::uuid[])))
  with check ((escalas.empresa_id = ANY (( SELECT app.empresas_com('escalas.gerenciar'::text) AS empresas_com)::uuid[])));
alter policy escalas_leitura on public.escalas
  using (((escalas.empresa_id = ANY (( SELECT app.empresas_com('escalas.gerenciar'::text) AS empresas_com)::uuid[])) OR ((status = 'publicada'::text) AND (escalas.empresa_id = ANY (( SELECT app.empresas_com('escalas.ver'::text) AS empresas_com)::uuid[])))));
alter policy estoque_conferencias_leitura on public.estoque_conferencias
  using (((estoque_conferencias.empresa_id = ANY (( SELECT app.empresas_com('rh.gerenciar'::text) AS empresas_com)::uuid[])) OR (estoque_conferencias.empresa_id = ANY (( SELECT app.empresas_com('gestao.gerenciar'::text) AS empresas_com)::uuid[])) OR (conferido_por = ( SELECT auth.uid() AS uid))));
alter policy estudo_execucoes_leitura on public.estudo_execucoes
  using ((estudo_execucoes.empresa_id = ANY (( SELECT app.empresas_equipe() AS empresas_equipe)::uuid[])));
alter policy estudo_oportunidades_leitura on public.estudo_oportunidades
  using ((estudo_oportunidades.empresa_id = ANY (( SELECT app.empresas_equipe() AS empresas_equipe)::uuid[])));
alter policy guia_pagamentos_leitura on public.guia_pagamentos
  using ((guia_pagamentos.empresa_id = ANY (( SELECT app.empresas_com('documentos.ver'::text) AS empresas_com)::uuid[])));
alter policy icms_apuracoes_leitura on public.icms_apuracoes
  using ((icms_apuracoes.empresa_id = ANY (( SELECT app.empresas_com('calculos.ver'::text) AS empresas_com)::uuid[])));
alter policy icms_destinacoes_leitura on public.icms_destinacoes
  using ((icms_destinacoes.empresa_id = ANY (( SELECT app.empresas_com('calculos.ver'::text) AS empresas_com)::uuid[])));
alter policy icms_lancamentos_exclusao on public.icms_lancamentos
  using (((icms_lancamentos.empresa_id = ANY (( SELECT app.empresas_com('calculos.gerenciar'::text) AS empresas_com)::uuid[])) AND app.icms_mes_aberto(empresa_id, competencia)));
alter policy icms_lancamentos_insercao on public.icms_lancamentos
  with check (((icms_lancamentos.empresa_id = ANY (( SELECT app.empresas_com('calculos.gerenciar'::text) AS empresas_com)::uuid[])) AND app.icms_mes_aberto(empresa_id, competencia)));
alter policy icms_lancamentos_leitura on public.icms_lancamentos
  using ((icms_lancamentos.empresa_id = ANY (( SELECT app.empresas_com('calculos.ver'::text) AS empresas_com)::uuid[])));
alter policy maquininha_contratos_escrita on public.maquininha_contratos
  using ((maquininha_contratos.empresa_id = ANY (( SELECT app.empresas_com('maquininhas.gerenciar'::text) AS empresas_com)::uuid[])))
  with check ((maquininha_contratos.empresa_id = ANY (( SELECT app.empresas_com('maquininhas.gerenciar'::text) AS empresas_com)::uuid[])));
alter policy maquininha_contratos_leitura on public.maquininha_contratos
  using ((maquininha_contratos.empresa_id = ANY (( SELECT app.empresas_com('maquininhas.ver'::text) AS empresas_com)::uuid[])));
alter policy maquininha_importacoes_leitura on public.maquininha_importacoes
  using ((maquininha_importacoes.empresa_id = ANY (( SELECT app.empresas_com('maquininhas.ver'::text) AS empresas_com)::uuid[])));
alter policy maquininha_layouts_leitura on public.maquininha_layouts
  using (((empresa_id IS NULL) OR (maquininha_layouts.empresa_id = ANY (( SELECT app.empresas_com('maquininhas.ver'::text) AS empresas_com)::uuid[]))));
alter policy maquininha_taxas_escrita on public.maquininha_taxas
  using ((maquininha_taxas.empresa_id = ANY (( SELECT app.empresas_com('maquininhas.gerenciar'::text) AS empresas_com)::uuid[])))
  with check ((maquininha_taxas.empresa_id = ANY (( SELECT app.empresas_com('maquininhas.gerenciar'::text) AS empresas_com)::uuid[])));
alter policy maquininha_taxas_leitura on public.maquininha_taxas
  using ((maquininha_taxas.empresa_id = ANY (( SELECT app.empresas_com('maquininhas.ver'::text) AS empresas_com)::uuid[])));
alter policy maquininha_vendas_leitura on public.maquininha_vendas
  using ((maquininha_vendas.empresa_id = ANY (( SELECT app.empresas_com('maquininhas.ver'::text) AS empresas_com)::uuid[])));
alter policy nfe_config_leitura on public.nfe_config
  using (((nfe_config.empresa_id = ANY (( SELECT app.empresas_com('nfe.emitir'::text) AS empresas_com)::uuid[])) OR (nfe_config.empresa_id = ANY (( SELECT app.empresas_com('nfe.configurar'::text) AS empresas_com)::uuid[]))));
alter policy nfe_emissoes_leitura on public.nfe_emissoes
  using (((nfe_emissoes.empresa_id = ANY (( SELECT app.empresas_com('nfe.emitir'::text) AS empresas_com)::uuid[])) OR (nfe_emissoes.empresa_id = ANY (( SELECT app.empresas_com('nfe.configurar'::text) AS empresas_com)::uuid[]))));
alter policy nfe_eventos_leitura on public.nfe_eventos
  using (((nfe_eventos.empresa_id = ANY (( SELECT app.empresas_com('nfe.emitir'::text) AS empresas_com)::uuid[])) OR (nfe_eventos.empresa_id = ANY (( SELECT app.empresas_com('nfe.configurar'::text) AS empresas_com)::uuid[]))));
alter policy nfe_guias_leitura on public.nfe_guias
  using (((nfe_guias.empresa_id = ANY (( SELECT app.empresas_com('nfe.emitir'::text) AS empresas_com)::uuid[])) OR (nfe_guias.empresa_id = ANY (( SELECT app.empresas_com('nfe.configurar'::text) AS empresas_com)::uuid[]))));
alter policy nfe_operacoes_leitura on public.nfe_operacoes
  using (((nfe_operacoes.empresa_id = ANY (( SELECT app.empresas_com('nfe.emitir'::text) AS empresas_com)::uuid[])) OR (nfe_operacoes.empresa_id = ANY (( SELECT app.empresas_com('nfe.configurar'::text) AS empresas_com)::uuid[]))));
alter policy nfe_produtos_leitura on public.nfe_produtos
  using (((nfe_produtos.empresa_id = ANY (( SELECT app.empresas_com('nfe.emitir'::text) AS empresas_com)::uuid[])) OR (nfe_produtos.empresa_id = ANY (( SELECT app.empresas_com('nfe.configurar'::text) AS empresas_com)::uuid[]))));
alter policy nfe_resumos_leitura on public.nfe_resumos
  using ((nfe_resumos.empresa_id = ANY (( SELECT app.empresas_com('documentos.ver'::text) AS empresas_com)::uuid[])));
alter policy nfe_transportadores_leitura on public.nfe_transportadores
  using (((nfe_transportadores.empresa_id = ANY (( SELECT app.empresas_com('nfe.emitir'::text) AS empresas_com)::uuid[])) OR (nfe_transportadores.empresa_id = ANY (( SELECT app.empresas_com('nfe.configurar'::text) AS empresas_com)::uuid[]))));
alter policy nfse_config_leitura on public.nfse_emissao_config
  using (((nfse_emissao_config.empresa_id = ANY (( SELECT app.empresas_com('nfse.emitir'::text) AS empresas_com)::uuid[])) OR (nfse_emissao_config.empresa_id = ANY (( SELECT app.empresas_com('nfse.configurar'::text) AS empresas_com)::uuid[]))));
alter policy nfse_emissoes_leitura on public.nfse_emissoes
  using (((nfse_emissoes.empresa_id = ANY (( SELECT app.empresas_com('nfse.emitir'::text) AS empresas_com)::uuid[])) OR (nfse_emissoes.empresa_id = ANY (( SELECT app.empresas_com('nfse.configurar'::text) AS empresas_com)::uuid[]))));
alter policy nfse_servicos_leitura on public.nfse_servicos
  using (((nfse_servicos.empresa_id = ANY (( SELECT app.empresas_com('nfse.emitir'::text) AS empresas_com)::uuid[])) OR (nfse_servicos.empresa_id = ANY (( SELECT app.empresas_com('nfse.configurar'::text) AS empresas_com)::uuid[]))));
alter policy nfse_tomadores_leitura on public.nfse_tomadores
  using (((nfse_tomadores.empresa_id = ANY (( SELECT app.empresas_com('nfse.emitir'::text) AS empresas_com)::uuid[])) OR (nfse_tomadores.empresa_id = ANY (( SELECT app.empresas_com('nfse.configurar'::text) AS empresas_com)::uuid[]))));
alter policy notas_automaticas_leitura on public.notas_automaticas
  using (((notas_automaticas.empresa_id = ANY (( SELECT app.empresas_com('certificado.gerenciar'::text) AS empresas_com)::uuid[])) OR (notas_automaticas.empresa_id = ANY (( SELECT app.empresas_com('documentos.ver'::text) AS empresas_com)::uuid[]))));
alter policy notas_execucoes_leitura on public.notas_automaticas_execucoes
  using (((notas_automaticas_execucoes.empresa_id = ANY (( SELECT app.empresas_com('certificado.gerenciar'::text) AS empresas_com)::uuid[])) OR (notas_automaticas_execucoes.empresa_id = ANY (( SELECT app.empresas_com('documentos.ver'::text) AS empresas_com)::uuid[]))));
alter policy operacional_anotacoes_leitura on public.operacional_anotacoes
  using ((operacional_anotacoes.empresa_id = ANY (( SELECT app.empresas_equipe() AS empresas_equipe)::uuid[])));
alter policy operacional_marcacoes_leitura on public.operacional_marcacoes
  using ((operacional_marcacoes.empresa_id = ANY (( SELECT app.empresas_equipe() AS empresas_equipe)::uuid[])));
alter policy rh_cargos_leitura on public.rh_cargos
  using (((rh_cargos.empresa_id = ANY (( SELECT app.empresas_com('rh.gerenciar'::text) AS empresas_com)::uuid[])) OR (rh_cargos.empresa_id = ANY (( SELECT app.empresas_com('escalas.gerenciar'::text) AS empresas_com)::uuid[])) OR (rh_cargos.empresa_id = ANY (( SELECT app.empresas_com('rh.tarefas'::text) AS empresas_com)::uuid[]))));
alter policy rh_tarefa_modelos_leitura on public.rh_tarefa_modelos
  using (((rh_tarefa_modelos.empresa_id = ANY (( SELECT app.empresas_com('rh.gerenciar'::text) AS empresas_com)::uuid[])) OR (rh_tarefa_modelos.empresa_id = ANY (( SELECT app.empresas_com('rh.tarefas'::text) AS empresas_com)::uuid[]))));
alter policy rh_tarefas_leitura on public.rh_tarefas
  using (((rh_tarefas.empresa_id = ANY (( SELECT app.empresas_com('rh.gerenciar'::text) AS empresas_com)::uuid[])) OR ((rh_tarefas.empresa_id = ANY (( SELECT app.empresas_com('rh.tarefas'::text) AS empresas_com)::uuid[])) AND (responsavel_id = ANY (app.rh_meus_funcionarios(empresa_id))))));
alter policy solicitacao_eventos_leitura on public.solicitacao_eventos
  using ((solicitacao_eventos.empresa_id = ANY (( SELECT app.empresas_com('mensagens.usar'::text) AS empresas_com)::uuid[])));
alter policy solicitacoes_leitura on public.solicitacoes
  using ((solicitacoes.empresa_id = ANY (( SELECT app.empresas_com('mensagens.usar'::text) AS empresas_com)::uuid[])));
alter policy sped_arquivos_leitura on public.sped_arquivos
  using ((sped_arquivos.empresa_id = ANY (( SELECT app.empresas_com('auditor.gerenciar'::text) AS empresas_com)::uuid[])));
alter policy sped_divergencias_leitura on public.sped_divergencias
  using ((sped_divergencias.empresa_id = ANY (( SELECT app.empresas_com('auditor.gerenciar'::text) AS empresas_com)::uuid[])));
alter policy sped_documentos_leitura on public.sped_documentos
  using ((sped_documentos.empresa_id = ANY (( SELECT app.empresas_com('auditor.gerenciar'::text) AS empresas_com)::uuid[])));
alter policy tarefa_historico_leitura on public.tarefa_historico
  using ((tarefa_historico.empresa_id = ANY (( SELECT app.empresas_equipe() AS empresas_equipe)::uuid[])));
alter policy tarefas_leitura on public.tarefas
  using ((tarefas.empresa_id = ANY (( SELECT app.empresas_equipe() AS empresas_equipe)::uuid[])));
alter policy vencimento_avisos_leitura on public.vencimento_avisos
  using ((EXISTS ( SELECT 1
   FROM public.vencimentos v
  WHERE ((v.id = vencimento_avisos.vencimento_id) AND (v.empresa_id = ANY (( SELECT app.empresas_com('documentos.ver'::text) AS empresas_com)::uuid[]))))));
alter policy vencimentos_alteracao on public.vencimentos
  using ((vencimentos.empresa_id = ANY (( SELECT app.empresas_com('documentos.enviar'::text) AS empresas_com)::uuid[])))
  with check ((vencimentos.empresa_id = ANY (( SELECT app.empresas_com('documentos.enviar'::text) AS empresas_com)::uuid[])));
alter policy vencimentos_exclusao on public.vencimentos
  using (((vencimentos.empresa_id = ANY (( SELECT app.empresas_com('empresa.editar'::text) AS empresas_com)::uuid[])) AND ( SELECT app.is_equipe() AS is_equipe)));
alter policy vencimentos_insercao on public.vencimentos
  with check ((vencimentos.empresa_id = ANY (( SELECT app.empresas_com('documentos.enviar'::text) AS empresas_com)::uuid[])));
alter policy vencimentos_leitura on public.vencimentos
  using ((vencimentos.empresa_id = ANY (( SELECT app.empresas_com('documentos.ver'::text) AS empresas_com)::uuid[])));
