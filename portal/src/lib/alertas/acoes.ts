"use server";

import { revalidatePath } from "next/cache";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { falha, mensagemErro, sucesso, type ResultadoAcao } from "@/lib/acoes";
import { TIPOS_ALERTA, lerTipoAlerta } from "./tipos";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Liga, desliga ou ajusta um alerta da pessoa nesta empresa (o banco confere o acesso). */
export async function salvarAlerta(empresaId: string, tipoBruto: string, _anterior: ResultadoAcao, fd: FormData): Promise<ResultadoAcao> {
  const tipo = lerTipoAlerta(tipoBruto);
  if (!UUID.test(empresaId) || !tipo) return falha("Alerta inválido.");
  const def = TIPOS_ALERTA.find((t) => t.tipo === tipo)!;
  const bruto = String(fd.get("parametro") ?? "").trim().replace(/\./g, "").replace(",", ".");
  const parametro = Number(bruto);
  if (!bruto || !Number.isFinite(parametro) || parametro < 0) return falha("Informe um número válido.", { parametro: ["Informe um número válido."] });
  if (def.parametro === "dias" && (!Number.isInteger(parametro) || parametro > 60)) return falha("Escolha de 0 a 60 dias.", { parametro: ["De 0 a 60 dias."] });
  const ativo = fd.get("ativo") === "on";
  const ctx = await obterContextoEmpresa(empresaId);
  const { error } = await ctx.supabase.rpc("alerta_salvar", {
    p_empresa_id: empresaId,
    p_tipo: tipo,
    p_ativo: ativo,
    p_parametro: Math.round(parametro * 100) / 100,
    p_por_email: fd.get("por_email") === "on",
  });
  if (error) return falha(mensagemErro(error));
  revalidatePath(`/e/${empresaId}/alertas`);
  return sucesso(ativo ? `Alerta “${def.rotulo}” ligado.` : `Alerta “${def.rotulo}” desligado.`);
}
