import { test, expect, type Page } from "@playwright/test";

/**
 * DRE pelo regime de caixa (padrão): o cliente vê só o regime de caixa, com as
 * receitas por forma de recebimento; o escritório pode trocar para a
 * competência; PDF e Excel seguem o regime escolhido. Usa os dados fictícios
 * de `npm run seed:demo`.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";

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

function mesPassado() {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
}

test("cliente vê a DRE pelo regime de caixa, com as receitas por forma de recebimento", async ({ page }) => {
  await entrar(page, `cliente@${DOMINIO}`);
  await page.waitForURL(/\/e\/[0-9a-f-]{36}/, { timeout: 90_000 });
  const empresa = page.url().match(/\/e\/[0-9a-f-]{36}/)![0];

  // Mesmo pedindo competência pelo endereço, o cliente fica no regime de caixa
  await page.goto(`${empresa}/relatorios/dre?periodo=${mesPassado()}&regime=competencia`);
  await expect(page.getByText(/Regime de caixa: o que foi recebido e o que foi pago/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("navigation", { name: "Regime da DRE" })).toHaveCount(0);
  await expect(page.getByRole("cell", { name: /PIX/ }).first()).toBeVisible();

  // A composição da linha de forma traz só os recebimentos daquela forma
  await page.getByRole("link", { name: "PIX" }).first().click();
  await expect(page.getByRole("heading", { name: "Composição: PIX" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("columnheader", { name: "Pago em" })).toBeVisible();

  const pdf = await page.request.get(await page.getByRole("link", { name: /PDF/ }).first().getAttribute("href").then((h) => h!));
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("pdf");
});

test("escritório troca a DRE entre regime de caixa e competência", async ({ page }) => {
  await entrar(page, `cliente@${DOMINIO}`);
  await page.waitForURL(/\/e\/[0-9a-f-]{36}/, { timeout: 90_000 });
  const empresa = page.url().match(/\/e\/[0-9a-f-]{36}/)![0];
  await page.context().clearCookies();

  await entrar(page, `contador@${DOMINIO}`);
  await page.goto(`${empresa}/relatorios/dre?periodo=${mesPassado()}`);
  const chave = page.getByRole("navigation", { name: "Regime da DRE" });
  await expect(chave.getByRole("link", { name: "Regime de caixa" })).toHaveAttribute("aria-current", "true", { timeout: 60_000 });

  await chave.getByRole("link", { name: "Competência" }).click();
  await page.waitForURL(/regime=competencia/, { timeout: 60_000 });
  await expect(page.getByText(/Competência: receitas, custos e despesas pela data/)).toBeVisible();
  await expect(page.getByRole("cell", { name: /↳/ })).toHaveCount(0);

  // O Excel segue o regime escolhido
  const excel = await page.getByRole("link", { name: /Excel/ }).first().getAttribute("href");
  expect(excel).toContain("regime=competencia");
  const resposta = await page.request.get(excel!);
  expect(resposta.status()).toBe(200);
  expect(resposta.headers()["content-type"]).toContain("spreadsheet");
});
