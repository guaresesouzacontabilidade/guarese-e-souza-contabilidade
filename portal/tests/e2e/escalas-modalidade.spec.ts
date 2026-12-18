import { test, expect, type Browser, type Page } from "@playwright/test";

/**
 * Modalidade de trabalho no cadastro do funcionário: o empresário cadastra
 * alguém em 12x36 (a jornada sugerida passa para 36h), a lista mostra a
 * modalidade e a escala nova já monta a pessoa em 12x36.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const BASE = process.env.PORTAL_URL ?? "http://localhost:3000";

async function entrar(browser: Browser, quem: string): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: BASE, locale: "pt-BR" });
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.fill('input[name="email"]', `${quem}@${DOMINIO}`);
  await page.fill('input[name="senha"]', SENHA);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => /^\/(aceite|e\/|escritorio|conta|painel)/.test(u.pathname), { timeout: 90_000 });
  if (page.url().includes("/aceite")) {
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/aceite"), { timeout: 90_000 });
  }
  return page;
}

test("funcionário em 12x36 entra na escala nova em 12x36", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await entrar(browser, "cliente");
  // A empresa do cliente da demonstração (Padaria)
  await page.waitForURL(/\/e\/[0-9a-f-]{36}/, { timeout: 90_000 });
  const PADARIA = page.url().match(/\/e\/([0-9a-f-]{36})/)![1];
  const nome = `Teste Modalidade ${Date.now().toString().slice(-6)}`;

  await page.goto(`/e/${PADARIA}/rh/funcionarios`);
  await page.getByRole("button", { name: "Cadastrar funcionário" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Nome").fill(nome);
  await dialogo.getByLabel("Modalidade de trabalho").selectOption("12x36");
  await expect(dialogo.getByLabel("Jornada do contrato (horas por semana)")).toHaveValue("36");
  await dialogo.getByRole("button", { name: "Cadastrar" }).click();
  const linha = page.getByRole("row").filter({ hasText: nome });
  await expect(linha).toBeVisible({ timeout: 30_000 });
  await expect(linha.getByText("12x36", { exact: true })).toBeVisible();

  // Escala nova: a pessoa já vem em 12x36
  await page.goto(`/e/${PADARIA}/escalas`);
  await page.getByRole("button", { name: "Nova escala" }).click();
  const nova = page.getByRole("dialog");
  await nova.getByLabel("Nome").fill(`E2E ${nome}`);
  await nova.getByLabel("Mês").fill("2030-05");
  await nova.getByRole("button", { name: "Montar a escala" }).click();
  await page.waitForURL(/\/escalas\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await page.getByRole("tab", { name: "Pessoas e modelos" }).click();
  const modelo = page
    .getByRole("heading", { name: nome, exact: true, level: 2 })
    .locator("xpath=ancestor::*[.//select[starts-with(@id,'modelo-')]][1]")
    .getByRole("combobox", { name: "Modelo de escala" });
  await expect(modelo).toHaveValue("12x36", { timeout: 30_000 });

  // Limpa: exclui a escala e o funcionário de teste
  await page.getByRole("button", { name: "Excluir escala" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Excluir" }).click();
  await page.waitForURL(new RegExp(`/e/${PADARIA}/escalas$`), { timeout: 60_000 });
  await page.goto(`/e/${PADARIA}/rh/funcionarios`);
  await page.getByRole("button", { name: `Remover ${nome}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remover" }).click();
  await expect(page.getByRole("row").filter({ hasText: nome })).toHaveCount(0, { timeout: 30_000 });
});
