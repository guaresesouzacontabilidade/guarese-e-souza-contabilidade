import { test, expect, type Page } from "@playwright/test";

/**
 * Celular e tablet (Catarinense Signature): a tela inicial do empresário com o
 * resumo deslizante, os quatro atalhos e "Ver todos"; a barra Início |
 * Financeiro | + | Serviços | Chat; a folha do + agrupada; "Todos os
 * serviços" com busca; e o tablet com o menu lateral compacto. Dados
 * fictícios da demonstração (Madeireira).
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";

async function entrar(page: Page) {
  await page.goto("/login");
  await page.fill('input[name="email"]', "madeireira@demo.guareses.test");
  await page.fill('input[name="senha"]', SENHA);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => /^\/(aceite|e\/|painel)/.test(u.pathname), { timeout: 90_000 });
  if (page.url().includes("/aceite")) {
    await page.waitForLoadState("networkidle");
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
  }
  await page.waitForURL(/\/e\/[0-9a-f-]{36}/, { timeout: 90_000 });
  return page.url().match(/\/e\/[0-9a-f-]{36}/)![0];
}

test.describe("celular", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("tela inicial, barra de baixo, folha do + e todos os serviços", async ({ page }) => {
    test.setTimeout(120_000);
    const empresa = await entrar(page);
    await page.goto(empresa);
    await page.waitForLoadState("networkidle");

    // Resumo deslizante: um indicador por vez, com as setas para quem não usa gestos
    const resumo = page.getByRole("region", { name: "Resumo financeiro" });
    await expect(resumo.getByText("Saldo disponível").first()).toBeVisible();
    await resumo.getByRole("button", { name: "Próximo indicador" }).tap();
    await expect(resumo.locator("[aria-live]")).toContainText("2 de");

    // Quatro atalhos e "Ver todos"
    const atalhos = page.getByRole("region", { name: "Atalhos" });
    await expect(atalhos.getByRole("link")).toHaveCount(4);
    await atalhos.getByRole("button", { name: "Ver todos" }).tap();
    await expect(page.getByRole("dialog", { name: "Todos os atalhos" })).toBeVisible();
    await page.keyboard.press("Escape");

    // Barra de baixo: Início | Financeiro | + | Serviços | Chat
    const barra = page.getByRole("navigation", { name: "Atalhos", exact: true });
    for (const nome of ["Início", "Financeiro", "Serviços", "Chat"]) await expect(barra.getByRole("link", { name: new RegExp(`^${nome}`) })).toBeVisible();
    await barra.getByRole("button", { name: "Ações rápidas" }).tap();
    const folha = page.getByRole("dialog", { name: "Ações rápidas" });
    for (const grupo of ["Documentos e notas", "Financeiro e vendas", "Escritório"]) await expect(folha.getByRole("heading", { name: grupo })).toBeVisible();
    await folha.getByRole("button", { name: "Fechar" }).last().tap();
    await expect(folha).toHaveCount(0);

    // Todos os serviços, com busca
    await barra.getByRole("link", { name: /^Serviços/ }).tap();
    await expect(page.getByRole("heading", { name: "Todos os serviços" })).toBeVisible();
    await page.getByRole("textbox", { name: "Pesquisar serviço" }).fill("pagar");
    await expect(page.getByRole("link", { name: /Contas a pagar/ }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe("tablet na vertical", () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });

  test("menu lateral compacto no lugar da barra de baixo", async ({ page }) => {
    const empresa = await entrar(page);
    await page.goto(empresa);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("navigation", { name: "Atalhos", exact: true })).toBeHidden();
    await expect(page.getByRole("navigation", { name: "Menu principal" }).first()).toBeVisible();
    // O botão do menu compacto abre o menu inteiro
    await page.getByRole("button", { name: "Abrir o menu" }).first().click();
    await expect(page.getByRole("dialog", { name: "Menu de navegação" })).toBeVisible();
  });
});
