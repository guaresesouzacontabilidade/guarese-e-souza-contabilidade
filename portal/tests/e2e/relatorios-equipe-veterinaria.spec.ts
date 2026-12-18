import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Relatórios da equipe (Madeireira, fictícia: funcionários e tarefas) e da
 * clínica veterinária (Amigo Fiel, fictícia: atendimentos e contas), em PDF e
 * Excel. As tarefas são só do responsável pelo RH; outra empresa é recusada.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";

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

async function confereArquivos(page: Page) {
  const pdf = await page.getByRole("link", { name: "Abrir PDF para imprimir" }).getAttribute("href");
  const r = await page.request.get(pdf!);
  expect(r.status()).toBe(200);
  expect((await r.body()).subarray(0, 4).toString()).toBe("%PDF");
  const xlsx = await page.getByRole("link", { name: "Baixar Excel" }).getAttribute("href");
  const rx = await page.request.get(xlsx!);
  expect(rx.status()).toBe(200);
  expect(rx.headers()["content-type"]).toContain("spreadsheetml");
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");
test.describe.configure({ mode: "serial" });

let madeireira = "";
let clinica = "";
test.beforeAll(async () => {
  const { data } = await servico!.from("empresas").select("id, razao_social").in("razao_social", ["MADEIREIRA REFLORESTAR EXEMPLO LTDA (DEMONSTRAÇÃO)", "CLINICA VETERINARIA AMIGO FIEL EXEMPLO LTDA (DEMONSTRAÇÃO)"]);
  madeireira = data!.find((e) => e.razao_social.startsWith("MADEIREIRA"))!.id;
  clinica = data!.find((e) => e.razao_social.startsWith("CLINICA"))!.id;
});

test("RH: relatório dos funcionários e das tarefas da equipe", async ({ page }) => {
  test.setTimeout(240_000);
  await entrar(page, `madeireira@${DOMINIO}`);
  await page.goto(`/e/${madeireira}/rh/relatorios`);
  await expect(page.getByRole("heading", { name: "Relatórios da equipe" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("radio", { name: "Funcionários" })).toBeChecked();
  await confereArquivos(page);
  await page.getByRole("radio", { name: "Tarefas da equipe" }).check();
  await expect(page.locator("#rel-selecao option").first()).toHaveText("Toda a equipe");
  await page.locator("#rel-selecao").selectOption({ index: 1 });
  expect(await page.getByRole("link", { name: "Abrir PDF para imprimir" }).getAttribute("href")).toContain("funcionario=");
  await confereArquivos(page);
});

test("Veterinária: relatório dos atendimentos e das contas", async ({ page }) => {
  test.setTimeout(240_000);
  await entrar(page, `veterinaria@${DOMINIO}`);
  await page.goto(`/e/${clinica}/veterinaria/relatorios`);
  await expect(page.getByRole("heading", { name: "Relatórios da clínica" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("radio", { name: "Atendimentos" })).toBeChecked();
  await confereArquivos(page);
  await page.getByRole("radio", { name: "Contas da clínica" }).check();
  await confereArquivos(page);
});

test("acesso: colaborador sem RH e outra empresa são recusados", async ({ page }) => {
  await entrar(page, `balcao@${DOMINIO}`);
  expect((await page.request.get(`/api/rh/relatorios?empresa=${madeireira}&relatorio=funcionarios&formato=pdf`)).status()).toBe(403);
  expect((await page.request.get(`/api/veterinaria/relatorios?empresa=${clinica}&relatorio=contas&formato=pdf`)).status()).toBe(403);
});
