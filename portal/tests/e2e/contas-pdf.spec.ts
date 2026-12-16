import { test, expect, type Page } from "@playwright/test";

/**
 * Contas a pagar em PDF para imprimir: o botão leva os filtros da tela e o
 * arquivo abre no navegador. Usa os dados fictícios de `npm run seed:demo`.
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

test("contas a pagar vencidas em PDF para imprimir", async ({ page }) => {
  await entrar(page, `cliente@${DOMINIO}`);
  await page.waitForURL(/\/e\/[0-9a-f-]{36}/, { timeout: 90_000 });
  const empresa = page.url().match(/\/e\/[0-9a-f-]{36}/)![0];
  await page.goto(`${empresa}/financeiro/pagar?situacao=em_aberto&prazo=vencido`);
  const link = page.getByRole("link", { name: /PDF para imprimir/ });
  await expect(link).toBeVisible({ timeout: 60_000 });
  const href = (await link.getAttribute("href"))!;
  expect(href).toContain("formato=pdf");
  expect(href).toContain("prazo=vencido");
  const r = await page.request.get(href);
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toContain("pdf");
  expect(r.headers()["content-disposition"]).toContain("inline");
});
