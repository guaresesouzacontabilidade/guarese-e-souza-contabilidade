"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { criarClienteServidor } from "@/lib/supabase/server";
import { falha, falhaValidacao, type ResultadoAcao } from "@/lib/acoes";
import { dadosRequisicao, destinoSeguro } from "@/lib/requisicao";
import { COOKIE_PRESENCA, PRESENCA_SEGUNDOS } from "@/lib/auth/presenca";
import { COOKIE_ABERTURA } from "@/lib/marca/abertura";
import { chaveLimite, consumirLimite, limiteEstourado, zerarLimite } from "@/lib/seguranca/limite";

const LIMITE_POR_EMAIL = 10;
const LIMITE_POR_IP = 50;
const JANELA_SEGUNDOS = 15 * 60;

const esquema = z.object({
  email: z.string().trim().toLowerCase().email("Informe um e-mail válido."),
  senha: z.string().min(1, "Informe a senha."),
  proximo: z.string().optional(),
  manter: z.literal("1").optional(),
});

export async function entrar(_anterior: ResultadoAcao, formData: FormData): Promise<ResultadoAcao> {
  const dados = esquema.safeParse({
    email: formData.get("email"),
    senha: formData.get("senha"),
    proximo: formData.get("proximo") ?? undefined,
    manter: formData.get("manter") === "1" ? "1" : undefined,
  });
  if (!dados.success) return falhaValidacao(dados.error);

  // Senha errada muitas vezes seguidas: espera 15 minutos (por e-mail e por endereço de internet)
  const { ip, userAgent } = await dadosRequisicao();
  const porEmail = chaveLimite("login:email", dados.data.email);
  const porIp = ip ? chaveLimite("login:ip", ip) : null;
  if ((await limiteEstourado(porEmail, LIMITE_POR_EMAIL)) || (porIp && (await limiteEstourado(porIp, LIMITE_POR_IP)))) {
    return falha("Muitas tentativas de entrada. Aguarde 15 minutos e tente de novo, ou use “Esqueci a senha”.");
  }

  const supabase = await criarClienteServidor();
  const { error } = await supabase.auth.signInWithPassword({ email: dados.data.email, password: dados.data.senha });
  if (error) {
    if (/banned/i.test(error.message)) return falha("Este acesso está desativado. Fale com o escritório.");
    if (/rate limit|too many/i.test(error.message)) return falha("Muitas tentativas. Aguarde alguns minutos e tente novamente.");
    await Promise.all([consumirLimite(porEmail, LIMITE_POR_EMAIL, JANELA_SEGUNDOS), porIp ? consumirLimite(porIp, LIMITE_POR_IP, JANELA_SEGUNDOS) : null]);
    return falha("E-mail ou senha incorretos, ou acesso ainda não ativado pelo convite.");
  }
  await zerarLimite(porEmail);

  // Sinal de "portal aberto" (renovado depois pela própria aba)
  const jar = await cookies();
  jar.set(COOKIE_PRESENCA, "1", { maxAge: PRESENCA_SEGUNDOS, path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  // Abertura com a marca na primeira tela depois de entrar (a própria tela apaga o aviso)
  jar.set(COOKIE_ABERTURA, "1", { maxAge: 600, path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  const destino = destinoSeguro(dados.data.proximo);
  const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const manter = dados.data.manter === "1";
  if (nivel?.nextLevel === "aal2" && nivel.currentLevel !== "aal2") {
    // "Manter conectado" só vale depois do código: a tela do código conclui
    redirect(`/mfa?proximo=${encodeURIComponent(destino)}${manter ? "&manter=1" : ""}`);
  }
  // Manter conectado neste aparelho: o banco decide se vale (só clientes, empresas que permitem)
  if (manter) await supabase.rpc("sessao_manter_conectado");
  await supabase.rpc("registrar_login", { p_ip: ip ?? undefined, p_user_agent: userAgent ?? undefined });
  redirect(destino);
}

/**
 * Depois de entrar com a digital/rosto (a chave foi conferida pelo provedor de
 * login no navegador): os mesmos passos da entrada com senha — sinal de portal
 * aberto, abertura da marca, código do 2FA quando exigido, "manter conectado"
 * e o registro da entrada.
 */
export async function concluirEntradaComChave(proximo: string | null, manter: boolean): Promise<ResultadoAcao> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return falha("Não foi possível confirmar a entrada com a digital. Entre com a senha.");
  const { ip, userAgent } = await dadosRequisicao();
  const jar = await cookies();
  jar.set(COOKIE_PRESENCA, "1", { maxAge: PRESENCA_SEGUNDOS, path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  jar.set(COOKIE_ABERTURA, "1", { maxAge: 600, path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  const destino = destinoSeguro(proximo ?? undefined);
  const { data: nivel } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (nivel?.nextLevel === "aal2" && nivel.currentLevel !== "aal2") {
    redirect(`/mfa?proximo=${encodeURIComponent(destino)}${manter ? "&manter=1" : ""}`);
  }
  if (manter) await supabase.rpc("sessao_manter_conectado");
  await supabase.rpc("registrar_login", { p_ip: ip ?? undefined, p_user_agent: userAgent ?? undefined });
  redirect(destino);
}
