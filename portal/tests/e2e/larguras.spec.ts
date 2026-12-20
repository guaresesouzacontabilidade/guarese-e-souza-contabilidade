import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Critério de qualidade do Catarinense Tech 2.0: nenhuma tela principal rola
 * para o lado nas larguras 375, 390, 430, 768, 1366, 1440 e 1920 pixels
 * (texto cortado e elementos sobrepostos costumam aparecer assim).
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const LARGURAS = [375, 390, 430, 768, 1366, 1440, 1920];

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

async function entrar(page: Page, email: string) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="senha"]', SENHA);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => /^\/(aceite|e\/|escritorio|conta)/.test(u.pathname), { timeout: 90_000 });
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");

async function conferir(page: Page, rotas: string[]) {
  const sobras: string[] = [];
  for (const w of LARGURAS) {
    await page.setViewportSize({ width: w, height: w < 800 ? 844 : 900 });
    for (const rota of rotas) {
      await page.goto(rota);
      await page.waitForLoadState("networkidle").catch(() => {});
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (sobra > 0) sobras.push(`${w}px ${rota} +${sobra}px`);
    }
  }
  expect(sobras, sobras.join("\n")).toEqual([]);
}

test("empresário: telas principais sem rolar para o lado em nenhuma largura", async ({ page }) => {
  test.setTimeout(420_000);
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", "PADARIA PAO DOURADO LTDA (DEMONSTRAÇÃO)").single();
  const base = `/e/${data!.id}`;
  await entrar(page, `cliente@${DOMINIO}`);
  await conferir(page, [base, `${base}/financeiro`, `${base}/documentos`, `${base}/agenda`, `${base}/calendario`, `${base}/minha-empresa`, `${base}/mensagens`]);
});

test("escritório e loja: telas principais sem rolar para o lado em nenhuma largura", async ({ page }) => {
  test.setTimeout(420_000);
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", "MADEIREIRA REFLORESTAR EXEMPLO LTDA (DEMONSTRAÇÃO)").single();
  await entrar(page, `contador@${DOMINIO}`);
  await conferir(page, ["/escritorio", "/escritorio/inteligencia-fiscal", "/escritorio/mapa", `/e/${data!.id}/loja/produtos`]);
});
