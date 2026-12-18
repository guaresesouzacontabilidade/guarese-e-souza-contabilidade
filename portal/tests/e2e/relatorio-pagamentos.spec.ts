import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Relatórios das guias (Agenda de pagamentos) e dos Vencimentos (Transportes
 * Rio das Araras, fictícia): pelo botão Relatório de cada tela, gera PDF e
 * Excel; ferramenta desligada e outra empresa são recusadas.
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
let desligadas: string[] = [];
test.beforeAll(async () => {
  const { data } = await servico!.from("empresas").select("id, ferramentas_desligadas").eq("razao_social", TRANSPORTADORA).single();
  empresaId = data!.id;
  desligadas = data!.ferramentas_desligadas ?? [];
});
test.afterAll(async () => {
  if (empresaId) await servico!.from("empresas").update({ ferramentas_desligadas: desligadas }).eq("id", empresaId);
});

test("transportadora: relatório das guias e dos vencimentos, em PDF e Excel", async ({ page }) => {
  test.setTimeout(240_000);
  await entrar(page, `transportadora@${DOMINIO}`);
  await page.goto(`/e/${empresaId}/agenda`);
  await page.locator("#conteudo").getByRole("link", { name: "Relatório", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Relatórios de guias e vencimentos" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("radio", { name: "Guias de impostos" })).toBeChecked();
  // Já vem o mês inteiro (as guias que ainda vão vencer também)
  await expect(page.locator("#rel-fim")).not.toHaveValue("");
  const pdf = await page.getByRole("link", { name: "Abrir PDF para imprimir" }).getAttribute("href");
  expect(pdf).toContain("relatorio=guias");
  const r = await page.request.get(pdf!);
  expect(r.status()).toBe(200);
  expect((await r.body()).subarray(0, 4).toString()).toBe("%PDF");

  await page.goto(`/e/${empresaId}/vencimentos`);
  await page.locator("#conteudo").getByRole("link", { name: "Relatório", exact: true }).click();
  await expect(page.getByRole("radio", { name: "Certidões, alvarás e certificados" })).toBeChecked({ timeout: 60_000 });
  await expect(page.getByText("Mostra a posição de hoje.")).toBeVisible();
  const xlsx = await page.getByRole("link", { name: "Baixar Excel" }).getAttribute("href");
  const rx = await page.request.get(xlsx!);
  expect(rx.status()).toBe(200);
  expect(rx.headers()["content-type"]).toContain("spreadsheetml");

  // Ferramenta desligada pelo escritório: some da tela e a API recusa
  await servico!.from("empresas").update({ ferramentas_desligadas: [...new Set([...desligadas, "vencimentos"])] }).eq("id", empresaId);
  await page.goto(`/e/${empresaId}/relatorio-pagamentos`);
  await expect(page.getByRole("radio", { name: "Guias de impostos" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("radio", { name: "Certidões, alvarás e certificados" })).toHaveCount(0);
  expect((await page.request.get(`/api/relatorios-pagamentos?empresa=${empresaId}&relatorio=vencimentos&formato=pdf`)).status()).toBe(403);
});

test("isolamento: outra empresa não gera os relatórios de guias e vencimentos", async ({ page }) => {
  await entrar(page, `graos@${DOMINIO}`);
  expect((await page.request.get(`/api/relatorios-pagamentos?empresa=${empresaId}&relatorio=guias&formato=pdf`)).status()).toBe(403);
  expect((await page.request.get(`/api/relatorios-pagamentos?empresa=${empresaId}&relatorio=vencimentos&formato=xlsx`)).status()).toBe(403);
});
