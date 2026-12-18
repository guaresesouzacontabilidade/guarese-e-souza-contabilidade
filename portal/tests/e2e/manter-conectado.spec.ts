import { test, expect, type Browser, type Page } from "@playwright/test";

/**
 * "Manter conectado neste aparelho" (dados fictícios da demonstração):
 *  - o cliente marca ao entrar e, fechado o portal, ele abre de novo sem senha;
 *    em "Minha conta" o aparelho aparece como mantido e dá para parar;
 *  - a equipe do escritório marca, mas continua tendo de entrar com a senha;
 *  - o escritório desliga a opção para a empresa e o aparelho do cliente deixa
 *    de ficar conectado.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const BASE = process.env.PORTAL_URL ?? "http://localhost:3000";

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function entrar(page: Page, email: string, manter: boolean) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="senha"]', SENHA);
  if (manter) await page.getByLabel(/Manter conectado neste aparelho/).check();
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => /^\/(aceite|e\/|escritorio|conta)/.test(u.pathname), { timeout: 90_000 });
  if (page.url().includes("/aceite")) {
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/aceite"), { timeout: 90_000 });
  }
}

/** Fecha todas as abas do portal e abre de novo depois de alguns segundos. */
async function fecharEReabrir(page: Page, caminho: string) {
  const ctx = page.context();
  await page.close({ runBeforeUnload: true });
  await esperar(7_000);
  const nova = await ctx.newPage();
  await nova.goto(caminho);
  return nova;
}

async function novoAparelho(browser: Browser) {
  const ctx = await browser.newContext({ baseURL: BASE, locale: "pt-BR" });
  return { ctx, page: await ctx.newPage() };
}

test("cliente: marcado ao entrar, o portal abre sem senha depois de fechado; dá para parar em Minha conta", async ({ browser }) => {
  test.setTimeout(180_000);
  const { ctx, page } = await novoAparelho(browser);
  await entrar(page, `cliente@${DOMINIO}`, true);

  let aba = await fecharEReabrir(page, "/conta");
  await expect(aba).toHaveURL(/\/conta/, { timeout: 60_000 });
  await expect(aba.getByRole("heading", { name: "Minha conta" })).toBeVisible();
  await expect(aba.getByText(/mantido conectado até/)).toBeVisible();

  // De novo (o sinal renovado pela aba continua valendo)
  aba = await fecharEReabrir(aba, "/conta");
  await expect(aba).toHaveURL(/\/conta/, { timeout: 60_000 });

  // Parar de manter: continua agora, mas ao fechar pede a senha
  await aba.getByRole("button", { name: "Parar de manter conectado" }).click();
  await aba.getByRole("button", { name: "Parar", exact: true }).click();
  await expect(aba.getByText(/não fica mais conectado/)).toBeVisible({ timeout: 30_000 });
  await expect(aba.getByRole("button", { name: "Manter este aparelho conectado" })).toBeVisible({ timeout: 30_000 });
  aba = await fecharEReabrir(aba, "/conta");
  await expect(aba).toHaveURL(/\/login\?motivo=fechado/, { timeout: 60_000 });
  await ctx.close();
});

test("cliente sem marcar: fechar o portal continua pedindo a senha", async ({ browser }) => {
  test.setTimeout(120_000);
  const { ctx, page } = await novoAparelho(browser);
  await entrar(page, `madeireira@${DOMINIO}`, false);
  const aba = await fecharEReabrir(page, "/conta");
  await expect(aba).toHaveURL(/\/login\?motivo=fechado/, { timeout: 60_000 });
  await ctx.close();
});

test("equipe do escritório: mesmo marcando, entra com a senha de novo", async ({ browser }) => {
  test.setTimeout(120_000);
  const { ctx, page } = await novoAparelho(browser);
  await entrar(page, `contador@${DOMINIO}`, true);
  await page.goto("/conta");
  await expect(page.getByRole("button", { name: "Manter este aparelho conectado" })).toHaveCount(0);
  const aba = await fecharEReabrir(page, "/escritorio/empresas");
  await expect(aba).toHaveURL(/\/login\?motivo=fechado/, { timeout: 60_000 });
  await ctx.close();
});

test("o escritório desliga a opção para a empresa: o aparelho do cliente deixa de ficar conectado", async ({ browser }) => {
  test.setTimeout(240_000);
  // Cliente da madeireira mantém o aparelho
  const cli = await novoAparelho(browser);
  await entrar(cli.page, `madeireira@${DOMINIO}`, true);
  const empresa = /\/e\/([0-9a-f-]{36})/.exec(cli.page.url())?.[1];
  expect(empresa).toBeTruthy();

  // Escritório desliga em Empresas → Ferramentas
  const esc = await novoAparelho(browser);
  await entrar(esc.page, `contador@${DOMINIO}`, false);
  await esc.page.goto(`/escritorio/empresas/${empresa}?aba=ferramentas`);
  const opcao = esc.page.getByLabel(/Permitir “Manter conectado neste aparelho”/);
  await expect(opcao).toBeChecked({ timeout: 60_000 });
  await opcao.uncheck();
  await esc.page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(esc.page.getByText(/Desligado: os clientes desta empresa/)).toBeVisible({ timeout: 30_000 });

  try {
    const aba = await fecharEReabrir(cli.page, "/conta");
    await expect(aba).toHaveURL(/\/login\?motivo=fechado/, { timeout: 60_000 });
  } finally {
    // Religa (a demonstração fica como estava)
    await esc.page.reload();
    await esc.page.getByLabel(/Permitir “Manter conectado neste aparelho”/).check();
    await esc.page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(esc.page.getByText(/podem manter o aparelho conectado/)).toBeVisible({ timeout: 30_000 });
    await esc.ctx.close();
    await cli.ctx.close();
  }
});
