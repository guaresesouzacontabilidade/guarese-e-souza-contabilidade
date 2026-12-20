import { test, expect, type Page } from "@playwright/test";

/**
 * Equipe por horário (Catarinense Tech 2.0, RH): nas escalas, quem trabalha
 * em cada horário do dia, quantas pessoas há em cada hora, quem está
 * trabalhando agora e quem está de folga; dá para ir de um dia a outro.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const PADARIA = "a06868d5-e152-4380-89b9-2a3cc6373553";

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

test("escalas mostram a equipe por horário e trocam de dia", async ({ page }) => {
  test.setTimeout(180_000);
  await entrar(page, `cliente@${DOMINIO}`);
  await page.goto(`/e/${PADARIA}/escalas`);
  const quadro = page.getByTestId("equipe-por-horario");
  await expect(quadro).toBeVisible();
  await expect(quadro).toContainText("hoje");
  await expect(quadro.getByTestId("trabalhando-agora")).toContainText("Agora (");
  const horas = quadro.getByRole("list", { name: "Pessoas em cada hora" });
  if (await horas.count()) expect(await horas.getByRole("listitem").count()).toBeGreaterThan(0);

  await quadro.getByRole("link", { name: "Dia seguinte" }).click();
  await page.waitForURL(/\?dia=\d{4}-\d{2}-\d{2}/);
  await expect(page.getByTestId("equipe-por-horario")).not.toContainText("hoje");
  await expect(page.getByTestId("trabalhando-agora")).toHaveCount(0);
  await page.getByTestId("equipe-por-horario").getByRole("link", { name: "Hoje" }).click();
  await page.waitForURL((u) => !u.searchParams.has("dia"));
  await expect(page.getByTestId("trabalhando-agora")).toBeVisible();
});
