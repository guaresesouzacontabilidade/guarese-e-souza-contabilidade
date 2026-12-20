import "server-only";

/**
 * Entrar com digital ou rosto (chave de acesso / passkey): quem guarda e
 * confere a chave é o provedor de login (Supabase Auth). O portal só pergunta
 * se o recurso está ligado no provedor; enquanto não estiver, a opção aparece
 * como desligada e a entrada segue só com a senha.
 */
export async function chaveDeAcessoAtiva(): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !chave) return false;
  try {
    const r = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: chave }, next: { revalidate: 300 } });
    if (!r.ok) return false;
    const d = (await r.json()) as { passkeys_enabled?: boolean };
    return d.passkeys_enabled === true;
  } catch {
    return false;
  }
}
