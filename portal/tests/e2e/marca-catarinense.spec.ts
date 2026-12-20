import { test, expect } from "@playwright/test";

/**
 * Marca do sistema: Catarinense Tech, com o símbolo da Catarinense, o bordão
 * "Sua empresa conectada ao futuro." e o tema único Catarinense Signature
 * (claro e escuro).
 * Ícones de instalação e da aba abrem sem login; o nome antigo do sistema não aparece.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";


test("ícones e instalação com o nome Catarinense Tech, sem login", async ({ request }) => {
  const manifesto = await request.get("/manifest.webmanifest");
  expect(manifesto.status()).toBe(200);
  const m = await manifesto.json();
  expect(m).toMatchObject({ name: "Catarinense Tech", short_name: "Catarinense Tech", description: "Sua empresa conectada ao futuro." });
  for (const icone of m.icons as { src: string }[]) {
    const r = await request.get(icone.src);
    expect(r.status(), icone.src).toBe(200);
    expect(r.headers()["content-type"]).toContain("image/png");
  }
  // O iPhone também procura o ícone nos endereços padrão (sem eles, cria um ícone com a letra "C")
  for (const caminho of ["/icon.png", "/apple-icon.png", "/apple-touch-icon.png", "/apple-touch-icon-precomposed.png", "/favicon.ico", "/marca/simbolo.png", "/marca/selo-96.png"]) {
    const r = await request.get(caminho, { maxRedirects: 0 });
    expect(r.status(), caminho).toBe(200);
    expect(r.headers()["content-type"], caminho).toMatch(/^image\//);
  }
});

test("Catarinense Signature: entrada, abertura com a marca e as versões clara e escura", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/login");
  await expect(page).toHaveTitle(/Catarinense Tech/);
  // Tema único: o Signature, na versão clara
  await expect(page.locator("html")).toHaveClass(/\bsignature\b/);
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
  await expect(page.getByRole("img", { name: "Catarinense Tech" }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sua empresa conectada ao futuro." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  // O nome antigo não aparece; o rodapé traz os dados do escritório (Configurações), já com a Catarinense
  await expect(page.locator("body")).not.toContainText("Portal Guarese");
  await expect(page.locator("body")).not.toContainText("GUARESE");
  await expect(page.getByRole("contentinfo")).toContainText("CATARINENSE CONTABILIDADE & GESTAO LTDA");

  // Depois de entrar, a abertura com o símbolo aparece e sai sozinha quando a página fica pronta
  await page.fill('input[name="email"]', `contador@${DOMINIO}`);
  await page.fill('input[name="senha"]', SENHA);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => /^\/(aceite|e\/|escritorio|conta|painel)/.test(u.pathname), { timeout: 90_000 });
  if (page.url().includes("/aceite")) {
    await page.waitForLoadState("networkidle");
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/aceite"), { timeout: 90_000 });
  }
  await expect(page.getByTestId("abertura-marca")).toHaveCount(0, { timeout: 30_000 });
  // Só uma vez: a próxima tela não mostra de novo
  await page.goto("/escritorio");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("abertura-marca")).toHaveCount(0);

  const cores = () =>
    page.evaluate(() => {
      const r = getComputedStyle(document.documentElement);
      return { primaria: r.getPropertyValue("--primary").trim(), esquema: r.colorScheme };
    });
  expect(await cores()).toMatchObject({ primaria: "#006b4f", esquema: "light" });
  await expect(page.getByRole("link", { name: "Início" }).first()).toBeVisible();
  expect(await page.evaluate(() => document.fonts.check('700 16px "Cinzel"'))).toBe(true);

  // Aparência no menu do usuário: só claro, escuro ou igual ao aparelho (os temas antigos saíram)
  await page.getByRole("button", { name: "Menu do usuário" }).click();
  await expect(page.getByRole("menuitem", { name: /Vidro|Bronze|Grafite|Aurora/ })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Escuro" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  expect(await cores()).toMatchObject({ primaria: "#34b582", esquema: "dark" });
  await page.getByRole("button", { name: "Menu do usuário" }).click();
  await page.getByRole("menuitem", { name: "Claro" }).click();
  await expect(page.locator("html")).toHaveClass(/\blight\b/);
});

test("termos e privacidade com o nome do sistema e os dados do escritório da configuração", async ({ page }) => {
  await page.goto("/privacidade");
  await expect(page.getByText(/trata dados pessoais no Catarinense Tech/)).toBeVisible();
  await page.goto("/termos");
  await expect(page.getByText("Ao utilizar o Catarinense Tech, você concorda com as condições abaixo.")).toBeVisible();
});
