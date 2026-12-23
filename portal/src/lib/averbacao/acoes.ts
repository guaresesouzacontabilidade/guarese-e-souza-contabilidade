"use server";

import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { falha, sucesso, type ResultadoAcao } from "@/lib/acoes";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { cifrar } from "@/lib/notas-automaticas/cripto";
import { atualizarTelasDaEmpresa } from "@/lib/atualizar-telas";
import { averbarCte, credencialAverbePorto } from "./averbar";
import { entrarAverbePorto, ErroAverbacao } from "./averbeporto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function contexto(empresaId: string, permissao: "cte.emitir" | "cte.configurar") {
  if (!UUID.test(empresaId)) return null;
  const ctx = await obterContextoEmpresa(empresaId);
  return ctx.pode(permissao) ? ctx : null;
}

/** Guarda a Credencial de API do AverbePorto (cifrada). Trocar a credencial exige novo teste. */
export async function salvarCredencialAverbePorto(empresaId: string, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.configurar");
  if (!ctx) return falha("Somente a equipe do escritório configura a averbação.");
  const usuario = String(fd.get("usuario") ?? "").trim();
  const senha = String(fd.get("senha") ?? "").trim();
  if (usuario.length < 4 || usuario.length > 80) return falha("Confira o usuário.", { usuario: ["Cole o usuário da Credencial de API."] });
  if (senha.length < 8 || senha.length > 100) return falha("Confira a senha.", { senha: ["Cole a senha da Credencial de API (não é a senha do site)."] });
  const admin = criarClienteAdmin();
  let cifrada: string;
  try {
    cifrada = cifrar(JSON.stringify({ usuario, senha }));
  } catch {
    return falha("O portal está sem a chave de criptografia configurada na hospedagem. Avise o suporte.");
  }
  const { error } = await admin.from("averbacao_segredo").upsert({ empresa_id: empresaId, credencial_cifrada: cifrada, updated_at: new Date().toISOString() });
  if (error) return falha("Não foi possível guardar a credencial.");
  await admin.from("averbacao_config").upsert({
    empresa_id: empresaId,
    ativa: false,
    usuario_final: usuario.slice(-4),
    testada_em: null,
    teste_ok: null,
    teste_erro: null,
    atualizado_por: ctx.sessao.usuarioId,
    updated_at: new Date().toISOString(),
  });
  atualizarTelasDaEmpresa(empresaId);
  return sucesso("Credencial guardada. Agora clique em Testar conexão.");
}

/** Faz o login no AverbePorto com a credencial guardada. Chamada real: nada é simulado. */
export async function testarAverbePorto(empresaId: string): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.configurar");
  if (!ctx) return falha("Somente a equipe do escritório testa a conexão.");
  const admin = criarClienteAdmin();
  const cred = await credencialAverbePorto(admin, empresaId, false);
  if ("erro" in cred) return falha(cred.erro);
  const registrar = (ok: boolean, erro: string | null) =>
    admin.from("averbacao_config").update({ testada_em: new Date().toISOString(), teste_ok: ok, teste_erro: erro, ...(ok ? {} : { ativa: false }) }).eq("empresa_id", empresaId);
  try {
    const r = await entrarAverbePorto(cred.usuario, cred.senha);
    await registrar(true, null);
    atualizarTelasDaEmpresa(empresaId);
    return sucesso(`O AverbePorto aceitou a credencial${r.nome ? ` (${r.nome})` : ""}. Já pode ligar a averbação automática.`);
  } catch (e) {
    const m = e instanceof ErroAverbacao ? e.message : "Não foi possível falar com o AverbePorto.";
    await registrar(false, m.slice(0, 500));
    atualizarTelasDaEmpresa(empresaId);
    return falha(m);
  }
}

export async function ligarAverbePorto(empresaId: string, ligar: boolean): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.configurar");
  if (!ctx) return falha("Somente a equipe do escritório liga a averbação.");
  const admin = criarClienteAdmin();
  const { data: cfg } = await admin.from("averbacao_config").select("teste_ok").eq("empresa_id", empresaId).maybeSingle();
  if (ligar && !cfg?.teste_ok) return falha("Teste a conexão antes de ligar.");
  const { error } = await admin.from("averbacao_config").update({ ativa: ligar, atualizado_por: ctx.sessao.usuarioId, updated_at: new Date().toISOString() }).eq("empresa_id", empresaId);
  if (error) return falha("Não foi possível salvar.");
  atualizarTelasDaEmpresa(empresaId);
  return sucesso(ligar ? "Averbação automática ligada: cada CT-e autorizado vai para a Porto Seguro." : "Averbação automática desligada.");
}

export async function removerAverbePorto(empresaId: string): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.configurar");
  if (!ctx) return falha("Somente a equipe do escritório remove a credencial.");
  const admin = criarClienteAdmin();
  await admin.from("averbacao_segredo").delete().eq("empresa_id", empresaId);
  await admin.from("averbacao_config").delete().eq("empresa_id", empresaId);
  atualizarTelasDaEmpresa(empresaId);
  return sucesso("Credencial removida. A averbação automática ficou desconectada.");
}

/** Averba (ou tenta de novo) um CT-e autorizado. */
export async function averbarCteAgora(empresaId: string, cteId: string): Promise<ResultadoAcao> {
  const ctx = await contexto(empresaId, "cte.emitir");
  if (!ctx || !UUID.test(cteId)) return falha("Sem permissão para averbar este CT-e.");
  const r = await averbarCte(criarClienteAdmin(), empresaId, cteId);
  atualizarTelasDaEmpresa(empresaId);
  return r.ok ? sucesso(`CT-e averbado na Porto Seguro. Averbação nº ${r.numero}.`) : falha(r.motivo);
}
