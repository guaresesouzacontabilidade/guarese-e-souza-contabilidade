import { test, expect, type Page } from "@playwright/test";

/**
 * Avisos automáticos aos clientes: o administrador segura e libera os avisos em
 * Configurações → Lembretes, vê quantas empresas já usam o portal, e a tela de
 * Vencimentos do cliente não promete um aviso que está em espera.
 * Usa os usuários fictícios de `npm run seed:demo`.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const BASE = process.env.PORTAL_URL ?? "http://localhost:3000";

async function entrar(page: Page, email: string) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="senha"]', SENHA);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 90_000 });
  if (page.url().includes("/aceite")) {
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/aceite"), { timeout: 90_000 });
  }
}

test("administrador segura e libera os avisos automáticos aos clientes", async ({ page: escritorio, browser }) => {
  await entrar(escritorio, `admin@${DOMINIO}`);
  const contextoCliente = await browser.newContext({ baseURL: BASE, locale: "pt-BR" });
  const cliente = await contextoCliente.newPage();
  await entrar(cliente, `cliente@${DOMINIO}`);
  await cliente.waitForURL(/\/e\/[0-9a-f-]{36}/, { timeout: 90_000 });
  const vencimentos = `/e/${cliente.url().match(/\/e\/([0-9a-f-]{36})/)![1]}/vencimentos`;

  await escritorio.goto("/escritorio/configuracoes?aba=lembretes");
  const opcao = escritorio.getByRole("checkbox", { name: /Mandar avisos automáticos aos clientes/ });
  const emEspera = escritorio.getByText("Avisos automáticos aos clientes em espera");
  await expect(opcao).toBeChecked();
  await expect(emEspera).toHaveCount(0);
  await expect(escritorio.getByText(/empresas ativas já têm cliente usando o portal/)).toBeVisible();

  try {
    await opcao.uncheck();
    await escritorio.getByRole("button", { name: "Salvar lembretes e avisos" }).click();
    await expect(escritorio.getByText("Salvo. Os avisos automáticos aos clientes estão em espera.")).toBeVisible({ timeout: 30_000 });
    await escritorio.reload();
    await expect(emEspera).toBeVisible();
    await expect(opcao).not.toBeChecked();
    await cliente.goto(vencimentos);
    await expect(cliente.getByText("O escritório é avisado 30, 15 e 5 dias antes de vencer e no dia.")).toBeVisible();
  } finally {
    // Volta ao estado original da demonstração (avisos ligados)
    await escritorio.goto("/escritorio/configuracoes?aba=lembretes");
    await opcao.check();
    await escritorio.getByRole("button", { name: "Salvar lembretes e avisos" }).click();
    await expect(escritorio.getByText("Lembretes e avisos salvos.")).toBeVisible({ timeout: 30_000 });
  }
  await escritorio.reload();
  await expect(opcao).toBeChecked();
  await expect(emEspera).toHaveCount(0);
  await cliente.goto(vencimentos);
  await expect(cliente.getByText("O portal avisa 30, 15 e 5 dias antes de vencer e no dia.")).toBeVisible();
  await contextoCliente.close();
});
