import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Experiência por perfil (Catarinense Tech 2.0): o início da empresa abre com
 * os atalhos do trabalho de cada pessoa, só com o que ela já pode usar.
 * Balconista (vende, sem financeiro): venda, orçamento, clientes, produtos.
 * Empresário: financeiro e resultado primeiro.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const MADEIREIRA = "MADEIREIRA REFLORESTAR EXEMPLO LTDA (DEMONSTRAÇÃO)";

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
  if (page.url().includes("/aceite")) {
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/aceite"), { timeout: 90_000 });
  }
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");

async function idMadeireira() {
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", MADEIREIRA).single();
  return data!.id as string;
}

test("balconista: os atalhos começam por venda, orçamento, clientes e produtos (celular e computador)", async ({ page }) => {
  test.setTimeout(180_000);
  const id = await idMadeireira();
  await entrar(page, `balcao@${DOMINIO}`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/e/${id}`);
  const celular = page.getByRole("region", { name: "Atalhos" });
  await expect(celular.getByRole("link").first()).toContainText("Vender");
  await expect(celular.getByRole("link").nth(1)).toContainText("Orçamento");
  await expect(celular).not.toContainText("Receita");

  await page.setViewportSize({ width: 1366, height: 900 });
  await page.reload();
  const pc = page.getByRole("navigation", { name: "Atalhos escolhidos" });
  await expect(pc.getByRole("link").first()).toContainText("Realizar venda");
  await expect(pc).toContainText("Clientes");
  await expect(pc).toContainText("Produtos e estoque");
  await expect(pc).not.toContainText("Registrar despesa");
});

test("empresário: financeiro e resultado do mês primeiro", async ({ page }) => {
  test.setTimeout(180_000);
  const id = await idMadeireira();
  await entrar(page, `madeireira@${DOMINIO}`);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(`/e/${id}`);
  const pc = page.getByRole("navigation", { name: "Atalhos escolhidos" });
  await expect(pc.getByRole("link").first()).toContainText("Financeiro");
  await expect(pc.getByRole("link").nth(1)).toContainText("Resultado do mês");
});
