import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Lista de vendas filtrada pela forma de pagamento (Madeireira Reflorestar,
 * dados fictícios): a faixa mostra o total de cada forma no período e, ao
 * escolher Dinheiro ou PIX, a lista traz só as vendas com parte paga nela.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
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
  await page.waitForLoadState("load");
  if (page.url().includes("/aceite")) {
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/aceite"), { timeout: 90_000 });
  }
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");

test("filtra as vendas por forma de pagamento", async ({ page }) => {
  test.setTimeout(240_000);
  const { data: empresa } = await servico!.from("empresas").select("id").eq("razao_social", MADEIREIRA).single();
  const empresaId = empresa!.id as string;
  const ate = new Date().toISOString().slice(0, 10);
  const de = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);

  // Quantas vendas têm parte em cada forma (contagem direta no banco)
  const { data: vendas } = await servico!
    .from("vendas")
    .select("id, venda_pagamentos(forma)")
    .eq("empresa_id", empresaId)
    .eq("tipo", "venda")
    .gte("data", de)
    .lte("data", ate);
  const com = (f: string) => (vendas ?? []).filter((v) => (v.venda_pagamentos as { forma: string }[]).some((p) => p.forma === f)).length;
  const total = (vendas ?? []).length;
  test.skip(com("dinheiro") === 0 || com("pix") === 0, "A demonstração não tem vendas em dinheiro e PIX.");

  await entrar(page, "madeireira@demo.guareses.test");
  const base = `/e/${empresaId}/loja/vendas?de=${de}&ate=${ate}`;
  await page.goto(base);
  const faixa = page.getByTestId("vendas-por-forma");
  await expect(faixa.getByRole("link", { name: /Dinheiro/ })).toBeVisible({ timeout: 60_000 });
  await expect(faixa.getByRole("link", { name: /PIX/i })).toBeVisible();

  const linhas = page.locator("table tbody tr");
  await expect(linhas).toHaveCount(Math.min(total, 50));

  // Escolhe PIX pelo filtro do formulário
  await page.getByLabel("Forma de pagamento", { exact: true }).selectOption("pix");
  await page.getByRole("button", { name: "Filtrar" }).click();
  await page.waitForURL(/forma=pix/);
  await expect(linhas).toHaveCount(Math.min(com("pix"), 50));
  await expect(faixa.getByRole("link", { name: /PIX/i })).toHaveAttribute("aria-current", "true");

  // Clica em Dinheiro na faixa: troca o filtro
  await faixa.getByRole("link", { name: /Dinheiro/ }).click();
  await page.waitForURL(/forma=dinheiro/);
  await expect(linhas).toHaveCount(Math.min(com("dinheiro"), 50));

  // Clicar de novo tira o filtro
  await faixa.getByRole("link", { name: /Dinheiro/ }).click();
  await page.waitForURL((u) => !u.searchParams.has("forma"));
  await expect(linhas).toHaveCount(Math.min(total, 50));
});

test("baixa a lista filtrada em Excel e em PDF", async ({ page }) => {
  test.setTimeout(240_000);
  const { data: empresa } = await servico!.from("empresas").select("id").eq("razao_social", MADEIREIRA).single();
  const empresaId = empresa!.id as string;
  const ate = new Date().toISOString().slice(0, 10);
  const de = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
  const { data: vendas } = await servico!
    .from("vendas")
    .select("id, venda_pagamentos(forma)")
    .eq("empresa_id", empresaId)
    .eq("tipo", "venda")
    .gte("data", de)
    .lte("data", ate);
  const comPix = (vendas ?? []).filter((v) => (v.venda_pagamentos as { forma: string }[]).some((p) => p.forma === "pix")).length;
  test.skip(comPix === 0, "A demonstração não tem vendas em PIX.");

  await entrar(page, "madeireira@demo.guareses.test");
  await page.goto(`/e/${empresaId}/loja/vendas?de=${de}&ate=${ate}&forma=pix`);

  const [excel] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Baixar Excel" }).click()]);
  expect(excel.suggestedFilename()).toMatch(/^vendas-.*pix.*\.xlsx$/);
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile((await excel.path())!);
  const ws = wb.getWorksheet("Vendas")!;
  const numeros: number[] = [];
  ws.eachRow((r) => {
    if (typeof r.getCell(1).value === "number") numeros.push(r.getCell(1).value as number);
  });
  expect(numeros.length).toBe(comPix);
  expect(String(ws.getCell("A2").value)).toContain("PIX");
  expect(wb.getWorksheet("Por forma de pagamento")).toBeTruthy();

  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Baixar PDF" }).click()]);
  expect(pdf.suggestedFilename()).toMatch(/^vendas-.*\.pdf$/);
  const { readFileSync: ler } = await import("node:fs");
  expect(ler((await pdf.path())!).subarray(0, 5).toString()).toBe("%PDF-");
});
