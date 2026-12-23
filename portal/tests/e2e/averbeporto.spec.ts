import { test, expect, type Page } from "@playwright/test";

/**
 * Averbação do seguro na Porto Seguro (AverbePorto): o escritório guarda a
 * credencial de API da transportadora, testa e só então liga. Na
 * demonstração a conexão externa fica desligada: o teste mostra isso em vez
 * de simular. Usa os usuários fictícios de `npm run seed:demo`.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";

async function entrar(page: Page, email: string) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="senha"]', SENHA);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => /^\/(aceite|e\/|escritorio|conta)/.test(u.pathname), { timeout: 90_000 });
}

test("escritório cadastra a credencial do AverbePorto; sem teste aceito não liga", async ({ page }) => {
  await entrar(page, `transportadora@${DOMINIO}`);
  await page.waitForURL(/\/e\/[0-9a-f-]{36}/, { timeout: 90_000 });
  const empresaId = page.url().match(/\/e\/([0-9a-f-]{36})/)![1];
  await page.context().clearCookies();
  await entrar(page, `contador@${DOMINIO}`);
  await page.goto(`/e/${empresaId}/cte/configuracao`);
  await expect(page.getByText("Averbação do seguro na Porto Seguro (AverbePorto)")).toBeVisible({ timeout: 60_000 });
  // Começa limpo (uma execução anterior pode ter deixado a credencial)
  if (await page.getByRole("button", { name: "Remover" }).count()) {
    await page.getByRole("button", { name: "Remover" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Remover" }).click();
    await expect(page.getByText("Desconectada")).toBeVisible({ timeout: 30_000 });
  }
  await expect(page.getByText("Desconectada")).toBeVisible();
  await expect(page.getByText("Como conseguir a credencial")).toBeVisible();
  await page.getByLabel("Usuário da Credencial de API").fill("usuario-api-demo-1234");
  await page.getByLabel("Senha da Credencial de API").fill("123");
  await page.getByRole("button", { name: "Guardar credencial" }).click();
  await expect(page.getByText("Cole a senha da Credencial de API").first()).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Senha da Credencial de API").fill("senha-de-api-ficticia-para-demonstracao");
  await page.getByRole("button", { name: "Guardar credencial" }).click();
  await expect(page.getByText("Credencial guardada. Agora clique em Testar conexão.").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Credencial sem teste")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("termina em 1234")).toBeVisible();
  // A senha não volta para a tela
  await expect(page.getByLabel("Senha da Credencial de API")).toHaveValue("");
  // Sem teste aceito não aparece o botão de ligar
  await expect(page.getByRole("button", { name: "Ligar averbação automática" })).toHaveCount(0);
  await page.getByRole("button", { name: "Testar conexão", exact: true }).click();
  await expect(page.getByText(/desligada neste ambiente|AverbePorto/).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Ligar averbação automática" })).toHaveCount(0);
  // Volta ao estado original
  await page.getByRole("button", { name: "Remover" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remover" }).click();
  await expect(page.getByText("Desconectada")).toBeVisible({ timeout: 30_000 });
});
