import { test, expect, type Page } from "@playwright/test";

/**
 * Central de inteligência fiscal (Catarinense Tech 2.0, fase 7): junta o que o
 * auditor fiscal e o planejamento tributário acharam, separa economia
 * potencial, em análise e confirmada, mostra riscos e as ferramentas. Só a
 * equipe do escritório abre; o cliente não chega a ela.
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

test("a equipe vê a central fiscal com as etapas da economia, riscos e ferramentas", async ({ page }) => {
  test.setTimeout(180_000);
  await entrar(page, `contador@${DOMINIO}`);
  await page.goto("/escritorio");
  await page.getByRole("link", { name: "Central fiscal" }).first().click();
  await page.waitForURL(/\/escritorio\/inteligencia-fiscal/);
  await expect(page.getByRole("heading", { name: "Central de inteligência fiscal" })).toBeVisible();
  for (const r of ["Economia potencial", "Economia em análise", "Economia confirmada", "Riscos identificados"]) await expect(page.getByText(r, { exact: true })).toBeVisible();
  await expect(page.getByText("Nada chega ao cliente sem a revisão da equipe", { exact: false })).toBeVisible();

  // Cada recomendação leva à revisão (memória de cálculo e fundamentação)
  const recs = page.getByRole("list", { name: "Recomendações" });
  if (await recs.count()) {
    const link = recs.getByRole("link", { name: "Revisar" }).first();
    const destino = await link.getAttribute("href");
    expect(destino).toMatch(/\/auditor-fiscal$|\/escritorio\/oportunidades\//);
  }
  await page.getByRole("link", { name: /^Auditor fiscal/ }).last().click();
  await page.waitForURL(/\/escritorio\/auditor-fiscal/);

  // Celular: sem rolagem para o lado
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/escritorio/inteligencia-fiscal");
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra).toBeLessThanOrEqual(0);
});

test("o cliente não abre a central fiscal do escritório", async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page, `cliente@${DOMINIO}`);
  await page.goto("/escritorio/inteligencia-fiscal");
  await expect(page.getByRole("heading", { name: "Central de inteligência fiscal" })).toHaveCount(0);
  expect(new URL(page.url()).pathname).not.toBe("/escritorio/inteligencia-fiscal");
});
