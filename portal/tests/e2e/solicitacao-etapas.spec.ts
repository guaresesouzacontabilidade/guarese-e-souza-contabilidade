import { test, expect, type Page } from "@playwright/test";

/**
 * Acompanhamento por etapas e conversa por setor (dados fictícios da
 * demonstração): o cliente abre uma alteração contratual e vê a linha do
 * tempo; o escritório avança a etapa e o cliente vê a etapa nova; "Tenho uma
 * dúvida" abre a conversa do setor certo, com a referência à vista antes de
 * enviar. O teste cancela a solicitação no fim.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const BASE = process.env.PORTAL_URL ?? "http://localhost:3000";

async function entrar(page: Page, email: string) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="senha"]', SENHA);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => /^\/(aceite|e\/|escritorio|conta|painel)/.test(u.pathname), { timeout: 90_000 });
  if (page.url().includes("/aceite")) {
    await page.waitForLoadState("networkidle");
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/aceite"), { timeout: 90_000 });
  }
}

test("etapas do serviço: o escritório avança e o cliente acompanha", async ({ page: cliente, browser }) => {
  test.setTimeout(150_000);
  await entrar(cliente, `cliente@${DOMINIO}`);
  await cliente.waitForURL(/\/e\/[0-9a-f-]{36}/, { timeout: 90_000 });
  const empresa = cliente.url().match(/\/e\/[0-9a-f-]{36}/)![0];

  await cliente.goto(`${empresa}/solicitacoes/nova`);
  await cliente.getByText("Alteração contratual", { exact: true }).click();
  const titulo = `Mudança de endereço ${Date.now()}`;
  await cliente.fill("#sol-titulo", titulo);
  await cliente.getByRole("button", { name: "Abrir solicitação" }).click();
  await cliente.waitForURL(/\/solicitacoes\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const url = new URL(cliente.url()).pathname;
  const etapas = cliente.getByRole("list", { name: "Etapas do serviço" });
  await expect(etapas.locator('[aria-current="step"]')).toContainText("Solicitação recebida");
  await expect(cliente.getByText(/protocolo nº \d+/)).toBeVisible();
  // O cliente não muda a etapa
  await expect(cliente.getByRole("button", { name: "Atualizar etapa" })).toHaveCount(0);

  // O escritório avança para "Documentação em análise"
  const ctx = await browser.newContext({ baseURL: BASE, locale: "pt-BR" });
  const escritorio = await ctx.newPage();
  await entrar(escritorio, `contador@${DOMINIO}`);
  await escritorio.goto(url);
  await escritorio.selectOption("#sol-etapa", "1");
  await escritorio.fill("#sol-etapa-com", "Recebemos o contrato social.");
  await escritorio.getByRole("button", { name: "Atualizar etapa" }).click();
  await expect(escritorio.getByText("Etapa atualizada. O cliente foi avisado.")).toBeVisible({ timeout: 30_000 });

  await cliente.reload();
  await expect(etapas.locator('[aria-current="step"]')).toContainText("Documentação em análise");
  await expect(cliente.getByText("Documentação em análise: Recebemos o contrato social.")).toBeVisible();

  // Em andamento, só o escritório cancela (limpeza do teste)
  await expect(cliente.getByRole("button", { name: "Cancelar solicitação" })).toHaveCount(0);
  await escritorio.reload();
  await escritorio.selectOption("#and-status", "cancelada");
  await escritorio.fill("#and-com", "Teste automático concluído.");
  await escritorio.getByRole("button", { name: "Atualizar", exact: true }).click();
  await expect(escritorio.getByText("Solicitação atualizada.")).toBeVisible({ timeout: 30_000 });
  await ctx.close();
});

test("dúvida sobre uma guia abre a conversa do setor fiscal com a referência", async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page, `cliente@${DOMINIO}`);
  await page.waitForURL(/\/e\/[0-9a-f-]{36}/, { timeout: 90_000 });
  const empresa = page.url().match(/\/e\/[0-9a-f-]{36}/)![0];
  const assunto = `Dúvida sobre a guia teste ${Date.now()}`;
  await page.goto(`${empresa}/mensagens?nova=1&setor=fiscal&assunto=${encodeURIComponent(assunto)}&contexto=${encodeURIComponent("Guia DAS, competência 11/2026")}`);
  const janela = page.getByRole("dialog", { name: "Nova conversa" });
  await expect(janela).toBeVisible();
  await expect(janela.getByText("Guia DAS, competência 11/2026")).toBeVisible();
  await expect(janela.getByLabel("Setor")).toHaveValue("fiscal");
  await expect(janela.getByLabel("Assunto")).toHaveValue(assunto);
  await janela.getByLabel("Mensagem").fill("Posso pagar no dia seguinte ao vencimento?");
  await janela.getByRole("button", { name: /Enviar/ }).click();
  await page.waitForURL(/\/mensagens\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  await expect(page.getByText("Referência: Guia DAS, competência 11/2026")).toBeVisible();

  // Na lista, o filtro do setor fiscal mostra a conversa com o setor
  await page.goto(`${empresa}/mensagens?setor=fiscal`);
  const linha = page.getByRole("link", { name: new RegExp(assunto) });
  await expect(linha).toBeVisible();
  await expect(linha).toContainText("Fiscal");
});
