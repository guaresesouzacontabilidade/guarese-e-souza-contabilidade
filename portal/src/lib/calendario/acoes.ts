"use server";

import { revalidatePath } from "next/cache";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { falha, mensagemErro, sucesso, type ResultadoAcao } from "@/lib/acoes";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Compromisso próprio no calendário da empresa (só a pessoa vê). */
export async function criarCompromisso(empresaId: string, _a: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  if (!UUID.test(empresaId)) return falha("Empresa inválida.");
  const titulo = String(fd.get("titulo") ?? "").trim();
  const data = String(fd.get("data") ?? "");
  const hora = String(fd.get("hora") ?? "").trim();
  const observacao = String(fd.get("observacao") ?? "").trim();
  if (titulo.length < 2 || titulo.length > 120) return falha("Escreva o compromisso (até 120 letras).", { titulo: ["Obrigatório."] });
  if (!DATA.test(data)) return falha("Escolha a data.", { data: ["Obrigatória."] });
  if (hora && !HORA.test(hora)) return falha("Hora inválida.", { hora: ["Use HH:MM."] });
  const ctx = await obterContextoEmpresa(empresaId);
  const { error } = await ctx.supabase.from("compromissos").insert({
    empresa_id: empresaId,
    titulo,
    data,
    hora: hora || null,
    observacao: observacao.slice(0, 500) || null,
    avisar: fd.get("avisar") === "on",
  });
  if (error) return falha(mensagemErro(error));
  revalidatePath(`/e/${empresaId}/calendario`);
  return sucesso("Compromisso anotado no calendário.");
}

export async function apagarCompromisso(empresaId: string, id: string): Promise<ResultadoAcao> {
  if (!UUID.test(empresaId) || !UUID.test(id)) return falha("Compromisso inválido.");
  const ctx = await obterContextoEmpresa(empresaId);
  const { error } = await ctx.supabase.from("compromissos").delete().eq("id", id).eq("empresa_id", empresaId);
  if (error) return falha(mensagemErro(error));
  revalidatePath(`/e/${empresaId}/calendario`);
  return sucesso("Compromisso apagado.");
}
