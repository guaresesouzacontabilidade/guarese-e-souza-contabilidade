"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/auth/sessao";
import { falha, mensagemErro, sucesso, type ResultadoAcao } from "@/lib/acoes";
import { envServidor } from "@/lib/env-servidor";
import { cifrar } from "@/lib/notas-automaticas/cripto";
import { autenticar } from "./conexao";

/** Configuração do Integra Contador (só o administrador do escritório). */

function revalidar() {
  revalidatePath("/escritorio/configuracoes");
}

async function testar(s: Awaited<ReturnType<typeof exigirAdmin>>): Promise<{ ok: true } | { ok: false; erro: string }> {
  try {
    await autenticar(true);
    await s.supabase.rpc("integra_contador_registrar", { p_servico: "autenticar", p_empresa_id: null as unknown as string, p_ok: true, p_erro: "" });
    return { ok: true };
  } catch (e) {
    const erro = e instanceof Error ? e.message : "O Serpro não respondeu.";
    await s.supabase.rpc("integra_contador_registrar", { p_servico: "autenticar", p_empresa_id: null as unknown as string, p_ok: false, p_erro: erro });
    return { ok: false, erro };
  }
}

export async function salvarChavesIntegra(_a: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  const s = await exigirAdmin();
  const key = String(fd.get("consumer_key") ?? "").trim();
  const secret = String(fd.get("consumer_secret") ?? "").trim();
  const valido = /^[A-Za-z0-9_\-.]{8,200}$/;
  if (!valido.test(key)) return falha("Copie a Consumer Key inteira da Área do Cliente do Serpro.", { consumer_key: ["Chave inválida."] });
  if (!valido.test(secret)) return falha("Copie a Consumer Secret inteira da Área do Cliente do Serpro.", { consumer_secret: ["Chave inválida."] });
  if (!envServidor.certificadosChave()) return falha("Falta a chave de criptografia do servidor (CERTIFICADOS_CHAVE na hospedagem). Sem ela, as chaves não podem ser guardadas.");
  const { error } = await s.supabase.rpc("integra_contador_salvar_chaves", { p_key_cifrada: cifrar(key), p_secret_cifrada: cifrar(secret), p_chave_final: key.slice(-4) });
  if (error) return falha(mensagemErro(error));
  const teste = await testar(s);
  revalidar();
  return teste.ok ? sucesso("Chaves guardadas e testadas. Agora é só ligar.") : sucesso(`Chaves guardadas, mas o teste falhou: ${teste.erro}`);
}

export async function removerChavesIntegra(): Promise<ResultadoAcao> {
  const s = await exigirAdmin();
  const { error } = await s.supabase.rpc("integra_contador_salvar_chaves", { p_key_cifrada: null as unknown as string, p_secret_cifrada: null as unknown as string, p_chave_final: null as unknown as string });
  if (error) return falha(mensagemErro(error));
  revalidar();
  return sucesso("Chaves removidas. O Integra Contador ficou desconectado.");
}

export async function ligarIntegra(ativo: boolean): Promise<ResultadoAcao> {
  const s = await exigirAdmin();
  const { error } = await s.supabase.rpc("integra_contador_ligar", { p_ativo: ativo });
  if (error) return falha(mensagemErro(error));
  revalidar();
  return sucesso(ativo ? "Integra Contador ligado." : "Integra Contador desligado.");
}

export async function testarIntegra(): Promise<ResultadoAcao> {
  const s = await exigirAdmin();
  const teste = await testar(s);
  revalidar();
  return teste.ok ? sucesso("Conexão com o Serpro funcionando.") : falha(teste.erro);
}
