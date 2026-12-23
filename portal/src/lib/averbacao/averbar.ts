import "server-only";
import type { criarClienteAdmin } from "@/lib/supabase/admin";
import { decifrar } from "@/lib/notas-automaticas/cripto";
import { envServidor } from "@/lib/env-servidor";
import { consultarAverbacoes, entrarAverbePorto, enviarXmlAverbePorto, ErroAverbacao } from "./averbeporto";

type Admin = ReturnType<typeof criarClienteAdmin>;

/** Credencial de API do AverbePorto da empresa (ou o motivo de não estar disponível). */
export async function credencialAverbePorto(admin: Admin, empresaId: string, exigirLigada: boolean): Promise<{ usuario: string; senha: string } | { erro: string }> {
  if (envServidor.notasSemRede()) return { erro: "A conexão com o AverbePorto está desligada neste ambiente (demonstração)." };
  const [{ data: cfg }, { data: seg }] = await Promise.all([
    admin.from("averbacao_config").select("ativa").eq("empresa_id", empresaId).maybeSingle(),
    admin.from("averbacao_segredo").select("credencial_cifrada").eq("empresa_id", empresaId).maybeSingle(),
  ]);
  if (!seg) return { erro: "A credencial de API do AverbePorto ainda não foi cadastrada." };
  if (exigirLigada && !cfg?.ativa) return { erro: "A averbação automática na Porto Seguro está desligada para esta empresa." };
  try {
    return JSON.parse(decifrar(seg.credencial_cifrada)) as { usuario: string; senha: string };
  } catch {
    return { erro: "Não foi possível ler a credencial guardada. Cadastre de novo." };
  }
}

/**
 * Envia o CT-e autorizado ao AverbePorto e guarda o Número de Averbação ANTT.
 * Nunca lança: o CT-e já está autorizado; a falha fica registrada no CT-e
 * para tentar de novo.
 */
export async function averbarCte(admin: Admin, empresaId: string, cteId: string): Promise<{ ok: true; numero: string } | { ok: false; motivo: string }> {
  const falhar = async (motivo: string) => {
    await admin.from("cte_emissoes").update({ averbacao_erro: motivo.slice(0, 500) }).eq("id", cteId);
    return { ok: false as const, motivo };
  };
  const cred = await credencialAverbePorto(admin, empresaId, true);
  if ("erro" in cred) return { ok: false, motivo: cred.erro };
  const { data: cte } = await admin.from("cte_emissoes").select("situacao, chave, numero, xml_autorizado, averbacao_numero").eq("id", cteId).eq("empresa_id", empresaId).maybeSingle();
  if (!cte || cte.situacao !== "autorizada" || !cte.chave || !cte.xml_autorizado) return { ok: false, motivo: "Só o CT-e autorizado pode ser averbado." };
  if (cte.averbacao_numero) return { ok: true, numero: cte.averbacao_numero };
  try {
    const { sessao } = await entrarAverbePorto(cred.usuario, cred.senha);
    const envio = await enviarXmlAverbePorto(sessao, cte.xml_autorizado, `CTe-${cte.numero}-${cte.chave}.xml`);
    if ("motivo" in envio) return await falhar(`O AverbePorto recusou o CT-e: ${envio.motivo}`);
    // O número que vai no MDF-e é o "Número de Averbação ANTT", consultado pela chave
    const numero = (await consultarAverbacoes(sessao, [cte.chave])).get(cte.chave) ?? envio.protocolo;
    if (!numero || !/^[0-9A-Za-z]{1,40}$/.test(numero)) return await falhar("O AverbePorto guardou o CT-e, mas ainda não devolveu o número da averbação. Tente de novo em instantes.");
    await admin.from("cte_emissoes").update({ averbacao_numero: numero, averbacao_em: new Date().toISOString(), averbacao_erro: null }).eq("id", cteId);
    return { ok: true, numero };
  } catch (e) {
    return await falhar(e instanceof ErroAverbacao ? e.message : "Não foi possível averbar no AverbePorto.");
  }
}
