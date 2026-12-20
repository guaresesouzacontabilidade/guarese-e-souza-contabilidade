import { test, expect } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Copiar o código da guia: aparece só quando o texto do arquivo traz uma linha
 * digitável que confere, e o que vai para a área de transferência são os dígitos.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";

function clienteServico(): SupabaseClient | null {
  if (existsSync(".env.local")) {
    for (const linha of readFileSync(".env.local", "utf8").split("\n")) {
      const m = /^([A-Z0-9_]+)=(.*)$/.exec(linha.trim());
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const chave = process.env.SUPABASE_SECRET_KEY ?? "";
  return url && chave ? createClient(url, chave, { auth: { persistSession: false } }) : null;
}
const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");

function mod11(num: string) {
  let s = 0;
  let p = 2;
  for (let i = num.length - 1; i >= 0; i--) {
    s += Number(num[i]) * p;
    p = p === 9 ? 2 : p + 1;
  }
  const r = s % 11;
  return r < 2 ? 0 : 11 - r;
}
function linhaValida(base43: string) {
  const barras = base43.slice(0, 3) + mod11(base43) + base43.slice(3);
  return [0, 1, 2, 3].map((b) => barras.slice(b * 11, b * 11 + 11) + mod11(barras.slice(b * 11, b * 11 + 11))).join("");
}
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dias = (n: number) => new Date(Date.parse(`${hoje()}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

test("guia com código válido: copiar código de barras", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Área de transferência testada no Chromium.");
  test.setTimeout(180_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { data: emp } = await servico!.from("empresas").select("id").eq("razao_social", "PADARIA PAO DOURADO LTDA (DEMONSTRAÇÃO)").single();
  const { data: g } = await servico!
    .from("documentos")
    .select("id, titulo, vencimento, extracao")
    .eq("empresa_id", emp!.id)
    .eq("categoria_codigo", "esc_guia")
    .not("publicado_em", "is", null)
    .is("excluido_em", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .single();
  const linha = linhaValida("858" + "0000001967" + "15" + "0385" + "07202612345678901" + "2026121");
  const formatada = [0, 1, 2, 3].map((b) => `${linha.slice(b * 12, b * 12 + 11)}-${linha[b * 12 + 11]}`).join(" ");
  await servico!.from("guia_pagamentos").delete().eq("guia_documento_id", g!.id);
  await servico!.from("documentos").update({ vencimento: dias(5), extracao: { texto: `DAS\nPagável até ${dias(5)}\n${formatada}\nValor` } }).eq("id", g!.id);
  try {
    await page.goto("/login");
    await page.fill('input[name="email"]', "cliente@demo.guareses.test");
    await page.fill('input[name="senha"]', SENHA);
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => /^\/(e\/|escritorio)/.test(u.pathname), { timeout: 90_000 });
    await page.goto(`/e/${emp!.id}/agenda?mes=${dias(5).slice(0, 7)}`);
    const botao = page.getByRole("button", { name: /Copiar código de barras/ }).first();
    await expect(botao).toBeVisible();
    await botao.click();
    await expect(page.getByRole("button", { name: /Copiado/ }).first()).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(linha);
  } finally {
    await servico!.from("documentos").update({ vencimento: g!.vencimento, extracao: g!.extracao }).eq("id", g!.id);
  }
});
