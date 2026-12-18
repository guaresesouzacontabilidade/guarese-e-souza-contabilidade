import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Relatórios de bancos e conciliação (dados fictícios da Transportes Rio das
 * Araras): a tela escolhe relatório, conta e período; o PDF abre pronto para
 * imprimir e o Excel baixa. Outra empresa não consegue gerar.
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

test("escolhe a conciliação de uma conta, abre o PDF e baixa o Excel", async ({ page }) => {
  test.setTimeout(240_000);
  await entrar(page, `transportadora@${DOMINIO}`);

  // Pela Conciliação, o botão Relatórios já abre a conciliação bancária
  await page.goto(`/e/${empresaId}/conciliacao`);
  await page.locator("#conteudo").getByRole("link", { name: "Relatórios", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Relatórios de bancos e conciliação" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("radio", { name: "Conciliação bancária" })).toBeChecked();

  // A conciliação pede a conta; com ela, os botões liberam
  await expect(page.getByText("Escolha a conta.")).toBeVisible();
  await page.locator("#rel-selecao").selectOption({ label: "Sicredi — Conta corrente (DEMO)" });
  await page.locator("#rel-inicio").fill("2026-10-01");
  await page.locator("#rel-fim").fill("2026-11-30");
  const pdf = await page.getByRole("link", { name: "Abrir PDF para imprimir" }).getAttribute("href");
  expect(pdf).toContain("relatorio=conciliacao");
  expect(pdf).toContain("inicio=2026-10-01");
  const r = await page.request.get(pdf!);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toBe("application/pdf");
  expect((await r.body()).subarray(0, 4).toString()).toBe("%PDF");

  const xlsx = await page.getByRole("link", { name: "Baixar Excel" }).getAttribute("href");
  const rx = await page.request.get(xlsx!);
  expect(rx.status()).toBe(200);
  expect(rx.headers()["content-type"]).toContain("spreadsheetml");

  // Saldos: sem conta, com a data da posição
  await page.getByRole("radio", { name: "Saldos das contas" }).check();
  await expect(page.locator("#rel-data")).toBeVisible();
  await expect(page.locator("#rel-selecao")).toHaveCount(0);
  const saldos = await page.getByRole("link", { name: "Abrir PDF para imprimir" }).getAttribute("href");
  expect((await page.request.get(saldos!)).status()).toBe(200);

  // Pelo Financeiro → Relatórios e por Caixa e bancos também se chega lá
  await page.goto(`/e/${empresaId}/financeiro/relatorios`);
  await expect(page.getByText("Bancos e conciliação (PDF para imprimir e Excel)")).toBeVisible();
  await page.goto(`/e/${empresaId}/financeiro/caixa`);
  await page.locator("#conteudo").getByRole("link", { name: "Relatórios", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Extrato da conta (pelo portal)" })).toBeChecked({ timeout: 60_000 });
});

test("isolamento: cliente de outra empresa não gera o relatório", async ({ page }) => {
  await entrar(page, `graos@${DOMINIO}`);
  const r = await page.request.get(`/api/financeiro/bancos?empresa=${empresaId}&relatorio=saldos&formato=pdf`);
  expect(r.status()).toBe(403);
});
