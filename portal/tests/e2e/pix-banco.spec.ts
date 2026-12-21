import { test, expect, type Page } from "@playwright/test";
import { generateKeyPairSync } from "node:crypto";
import forge from "node-forge";

/**
 * Pix pelo banco nos honorários: o administrador escolhe o Banco Inter,
 * guarda credenciais fictícias (certificado de teste feito na hora) e o
 * portal mostra "Cadastrada, falta testar" — sem ligar e sem falar com o
 * banco. No fim, apaga as credenciais.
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

function certificadoDeTeste() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const chave = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const c = forge.pki.createCertificate();
  c.publicKey = forge.pki.publicKeyFromPem(publicKey.export({ type: "spki", format: "pem" }).toString());
  c.serialNumber = "01";
  c.validity.notBefore = new Date(Date.now() - 60_000);
  c.validity.notAfter = new Date(Date.now() + 30 * 86_400_000);
  c.setSubject([{ name: "commonName", value: "teste-ficticio" }]);
  c.setIssuer([{ name: "commonName", value: "teste-ficticio" }]);
  c.sign(forge.pki.privateKeyFromPem(chave), forge.md.sha256.create());
  return { certificado: forge.pki.certificateToPem(c), chave };
}

test("administrador cadastra o Banco Inter (sem ligar) e apaga", async ({ page }) => {
  await entrar(page, `admin@${DOMINIO}`);
  await page.goto("/escritorio/honorarios/configuracoes");
  await expect(page.getByText("Pix pelo banco — confirmação automática")).toBeVisible();

  // Se já houver credenciais de um teste anterior, apaga antes
  const apagar = page.getByRole("button", { name: "Apagar credenciais" });
  if (await apagar.count()) {
    await apagar.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Apagar" }).click();
    await expect(page.getByText(/Credenciais do .* apagadas/)).toBeVisible({ timeout: 30_000 });
  }

  await expect(page.locator("#bp-banco")).toHaveValue("inter");
  await expect(page.locator("#bp-amb option[value=homologacao]")).toHaveText(/Sandbox/);
  await expect(page.locator("#bp-conta")).toBeVisible();

  // Sem os arquivos: pede o certificado
  await page.fill("#bp-id", "id-ficticio-123");
  await page.fill("#bp-secret", "segredo-ficticio-123");
  await page.getByRole("button", { name: "Guardar credenciais" }).click();
  await expect(page.getByText(/Envie o certificado baixado na integração do Inter/)).toBeVisible({ timeout: 30_000 });

  const { certificado, chave } = certificadoDeTeste();
  await page.fill("#bp-conta", "00123-4");
  await page.locator("#bp-cert").setInputFiles({ name: "integracao.crt", mimeType: "application/x-x509-ca-cert", buffer: Buffer.from(certificado) });
  await page.locator("#bp-chave").setInputFiles({ name: "integracao.key", mimeType: "application/octet-stream", buffer: Buffer.from(chave) });
  await page.getByRole("button", { name: "Guardar credenciais" }).click();
  await expect(page.getByText("Cadastrada, falta testar")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Banco: Banco Inter · ambiente: produção/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Testar conexão" })).toBeVisible();
  // Sem teste, não aparece o botão de ligar
  await expect(page.getByRole("button", { name: "Ligar a confirmação automática" })).toHaveCount(0);

  // Ao escolher o Sicredi, a conta corrente some e a homologação pede os endereços
  await page.getByText("Trocar as credenciais ou o banco").click();
  await page.locator("#bp-banco").selectOption("sicredi");
  await page.locator("#bp-amb").selectOption("homologacao");
  await expect(page.locator("#bp-conta")).toHaveCount(0);
  await expect(page.locator("#bp-tk")).toBeVisible();

  await page.getByRole("button", { name: "Apagar credenciais" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Apagar" }).click();
  await expect(page.getByText("Credenciais do Inter apagadas.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Desconectada")).toBeVisible();
});
