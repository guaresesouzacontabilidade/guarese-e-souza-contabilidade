"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/auth/sessao";
import { falha, mensagemErro, sucesso, type ResultadoAcao } from "@/lib/acoes";
import { envServidor } from "@/lib/env-servidor";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { cifrar, decifrar } from "@/lib/notas-automaticas/cripto";
import { testarChaveDataJud } from "./datajud";

/**
 * Chave de acesso ao DataJud (API pública do CNJ), só o administrador do
 * escritório. A chave é testada, cifrada no servidor e guardada numa tabela
 * que o navegador não lê; a tela mostra só os 4 últimos caracteres. Sem chave
 * testada, a consulta fica desconectada em todos os escritórios de advocacia.
 */

const CHAVE = /^[A-Za-z0-9+/=_:.-]{20,400}$/;

function revalidar() {
  revalidatePath("/escritorio/configuracoes");
}

/** Aceita a chave colada com ou sem o prefixo "APIKey". */
function limparChave(valor: FormDataEntryValue | null) {
  return String(valor ?? "")
    .trim()
    .replace(/^(authorization:\s*)?apikey\s+/i, "")
    .trim();
}

export async function salvarChaveDataJud(_a: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  const s = await exigirAdmin();
  const chave = limparChave(fd.get("chave"));
  if (!CHAVE.test(chave)) return falha("Copie a chave pública inteira, como está na página do DataJud no site do CNJ.", { chave: ["Chave inválida."] });
  if (!envServidor.certificadosChave()) return falha("Falta a chave de criptografia do servidor (CERTIFICADOS_CHAVE na hospedagem). Sem ela, a chave do DataJud não pode ser guardada.");
  const teste = await testarChaveDataJud(chave);
  if (!teste.ok && /recusou/.test(teste.erro)) return falha(teste.erro);
  const final = chave.slice(-4).replace(/[^A-Za-z0-9+/=_-]/g, "x");
  const { error } = await s.supabase.rpc("escritorio_datajud_salvar_chave", { p_chave_cifrada: cifrar(chave), p_chave_final: final });
  if (error) return falha(mensagemErro(error));
  await s.supabase.rpc("escritorio_datajud_registrar_teste", { p_ok: teste.ok, p_erro: teste.ok ? "" : teste.erro });
  revalidar();
  return teste.ok
    ? sucesso("Chave guardada e testada. A consulta ao tribunal está ligada para os escritórios de advocacia.")
    : sucesso(`Chave guardada, mas o teste falhou: ${teste.erro} A consulta continua desconectada.`);
}

export async function testarDataJud(): Promise<ResultadoAcao> {
  const s = await exigirAdmin();
  const { data: seg } = await criarClienteAdmin().from("escritorio_datajud_segredo").select("chave_cifrada").eq("id", 1).maybeSingle();
  if (!seg?.chave_cifrada) return falha("Cadastre a chave antes de testar.");
  let chave: string;
  try {
    chave = decifrar(seg.chave_cifrada);
  } catch {
    return falha("Não foi possível abrir a chave guardada (a chave de criptografia do servidor mudou?). Cadastre a chave de novo.");
  }
  const teste = await testarChaveDataJud(chave);
  await s.supabase.rpc("escritorio_datajud_registrar_teste", { p_ok: teste.ok, p_erro: teste.ok ? "" : teste.erro });
  revalidar();
  return teste.ok ? sucesso("Conexão com o DataJud funcionando. A consulta está ligada.") : falha(`${teste.erro} A consulta ficou desconectada.`);
}

export async function desligarDataJud(): Promise<ResultadoAcao> {
  const s = await exigirAdmin();
  const { error } = await s.supabase.rpc("escritorio_datajud_configurar", { p_ativa: false });
  if (error) return falha(mensagemErro(error));
  revalidar();
  return sucesso("Consulta ao tribunal desligada. Para religar, use “Testar conexão”.");
}

export async function removerChaveDataJud(): Promise<ResultadoAcao> {
  const s = await exigirAdmin();
  const { error } = await s.supabase.rpc("escritorio_datajud_salvar_chave", { p_chave_cifrada: null as unknown as string, p_chave_final: null as unknown as string });
  if (error) return falha(mensagemErro(error));
  revalidar();
  return sucesso("Chave removida. A consulta ao tribunal ficou desconectada.");
}
