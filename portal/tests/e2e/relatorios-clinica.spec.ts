import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Relatórios da clínica (dados fictícios da Clínica Movimento): o responsável
 * tira atendimentos, faltas, pacotes, repasse e recebimentos em PDF e Excel; a
 * recepção não vê o repasse; outra empresa não gera nada.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const CLINICA = "CLINICA MOVIMENTO FISIOTERAPIA EXEMPLO LTDA (DEMONSTRAÇÃO)";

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
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", CLINICA).single();
  empresaId = data!.id;
});

test("responsável: escolhe o relatório, o profissional e o período e gera PDF e Excel", async ({ page }) => {
  test.setTimeout(240_000);
  await entrar(page, `fisioterapia@${DOMINIO}`);
  await page.goto(`/e/${empresaId}/fisioterapia`);
  await page.getByRole("link", { name: "Relatórios da clínica" }).first().click();
  await expect(page.getByRole("heading", { name: "Relatórios da clínica" })).toBeVisible({ timeout: 60_000 });

  // Atendimentos: profissional opcional e período
  await expect(page.getByRole("radio", { name: "Atendimentos do período" })).toBeChecked();
  await expect(page.locator("#rel-selecao")).toBeVisible();
  await page.locator("#rel-inicio").fill("2026-11-01");
  const pdf = await page.getByRole("link", { name: "Abrir PDF para imprimir" }).getAttribute("href");
  expect(pdf).toContain("relatorio=atendimentos");
  const r = await page.request.get(pdf!);
  expect(r.status()).toBe(200);
  expect((await r.body()).subarray(0, 4).toString()).toBe("%PDF");

  // Repasse: só o mês
  await page.getByRole("radio", { name: "Repasse dos profissionais" }).check();
  await expect(page.locator("#rel-mes")).toBeVisible();
  await expect(page.locator("#rel-selecao")).toHaveCount(0);
  const xlsx = await page.getByRole("link", { name: "Baixar Excel" }).getAttribute("href");
  const rx = await page.request.get(xlsx!);
  expect(rx.status()).toBe(200);
  expect(rx.headers()["content-type"]).toContain("spreadsheetml");

  // Pacotes: a posição de hoje
  await page.getByRole("radio", { name: "Pacotes ativos" }).check();
  await expect(page.getByText("Mostra a posição de hoje.")).toBeVisible();
  expect((await page.request.get((await page.getByRole("link", { name: "Abrir PDF para imprimir" }).getAttribute("href"))!)).status()).toBe(200);
});

test("recepção não vê o repasse; outra empresa não gera", async ({ page }) => {
  test.setTimeout(180_000);
  await entrar(page, `recepcao.fisio@${DOMINIO}`);
  await page.goto(`/e/${empresaId}/fisioterapia/relatorios`);
  await expect(page.getByRole("radio", { name: "Atendimentos do período" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("radio", { name: "Repasse dos profissionais" })).toHaveCount(0);
  expect((await page.request.get(`/api/fisioterapia/relatorios?empresa=${empresaId}&relatorio=repasse&formato=pdf`)).status()).toBe(403);

  await page.context().clearCookies();
  await entrar(page, `graos@${DOMINIO}`);
  expect((await page.request.get(`/api/fisioterapia/relatorios?empresa=${empresaId}&relatorio=atendimentos&formato=pdf`)).status()).toBe(403);
});
