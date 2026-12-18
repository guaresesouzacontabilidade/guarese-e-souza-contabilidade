import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Relatório das notas emitidas (Transportes Rio das Araras, fictícia): pelo
 * menu Notas e transporte, escolhe o relatório e o tipo de nota e gera PDF e
 * Excel; tipo de nota fora do acesso e outra empresa são recusados.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const TRANSPORTADORA = "TRANSPORTES RIO DAS ARARAS EXEMPLO LTDA (DEMONSTRAÇÃO)";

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
  await page.waitForLoadState("load");
  if (page.url().includes("/aceite")) {
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/aceite"), { timeout: 90_000 });
  }
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");
test.describe.configure({ mode: "serial" });

let empresaId = "";
test.beforeAll(async () => {
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", TRANSPORTADORA).single();
  empresaId = data!.id;
});

test("transportadora: relatório de notas emitidas e por cliente, em PDF e Excel", async ({ page }) => {
  test.setTimeout(240_000);
  await entrar(page, `transportadora@${DOMINIO}`);
  await page.goto(`/e/${empresaId}/relatorio-notas`);
  await expect(page.getByRole("heading", { name: "Relatório de notas emitidas" })).toBeVisible({ timeout: 60_000 });
  // Só os tipos que o acesso permite (a transportadora emite NF-e e CT-e/MDF-e, não NFS-e)
  const tipos = await page.locator("#rel-selecao option").allInnerTexts();
  expect(tipos).toEqual(["Todos os tipos", "NF-e", "NFC-e", "CT-e", "MDF-e"]);
  await page.locator("#rel-selecao").selectOption({ label: "CT-e" });
  const pdf = await page.getByRole("link", { name: "Abrir PDF para imprimir" }).getAttribute("href");
  expect(pdf).toContain("nota=cte");
  const r = await page.request.get(pdf!);
  expect(r.status()).toBe(200);
  expect((await r.body()).subarray(0, 4).toString()).toBe("%PDF");

  await page.getByRole("radio", { name: "Notas por cliente" }).check();
  const xlsx = await page.getByRole("link", { name: "Baixar Excel" }).getAttribute("href");
  const rx = await page.request.get(xlsx!);
  expect(rx.status()).toBe(200);
  expect(rx.headers()["content-type"]).toContain("spreadsheetml");

  // Tipo de nota fora do acesso
  expect((await page.request.get(`/api/notas-emitidas?empresa=${empresaId}&relatorio=notas&nota=nfse&formato=pdf`)).status()).toBe(403);
});

test("isolamento: outra empresa não gera o relatório de notas", async ({ page }) => {
  await entrar(page, `graos@${DOMINIO}`);
  expect((await page.request.get(`/api/notas-emitidas?empresa=${empresaId}&relatorio=notas&formato=pdf`)).status()).toBe(403);
});
