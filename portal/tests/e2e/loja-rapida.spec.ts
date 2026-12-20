import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Venda rápida (Catarinense Tech 2.0, fase 7): atalhos do teclado no caixa
 * (F2 produto, F4 cliente, F8 pagamento, F9 concluir, Esc limpa a busca),
 * botões − e + na quantidade, coluna do pagamento fixa no computador e
 * resumo do carrinho sempre à vista no celular. Nada é gravado: a venda não
 * é concluída (o F9 só mostra o que falta).
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const MADEIREIRA = "MADEIREIRA REFLORESTAR EXEMPLO LTDA (DEMONSTRAÇÃO)";

function clienteServico(): SupabaseClient | null {
  if (existsSync(".env.local")) {
    for (const linha of readFileSync(".env.local", "utf8").split("\n")) {
      const m = /^([A-Z0-9_]+)=(.*)$/.exec(linha.trim());
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
    }
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const chave = process.env.SUPABASE_SECRET_KEY ?? "";
  return url && chave ? createClient(url, chave, { auth: { persistSession: false } }) : null;
}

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

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");

async function abrirCaixa(page: Page, empresaId: string) {
  await page.goto(`/e/${empresaId}/loja/vender`);
  const abrir = page.getByRole("button", { name: "Abrir o caixa" });
  if (await abrir.isVisible().catch(() => false)) {
    await page.getByLabel("Nome do caixa").fill("Caixa atalhos");
    await page.getByLabel("Troco inicial na gaveta").fill("50,00");
    await abrir.click();
  }
  await expect(page.getByLabel("Buscar produto")).toBeVisible({ timeout: 30_000 });
}

test("computador: atalhos do teclado, − e + na quantidade e pagamento fixo ao lado", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1366, height: 820 });
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", MADEIREIRA).single();
  await entrar(page, `madeireira@${DOMINIO}`);
  await abrirCaixa(page, data!.id);
  await expect(page.getByLabel("Atalhos do teclado")).toContainText("F9");

  // F2 volta para a busca de produto; Esc limpa
  await page.getByRole("heading", { name: "Pagamento" }).click();
  await page.keyboard.press("F2");
  await expect(page.getByLabel("Buscar produto")).toBeFocused();
  await page.keyboard.type("qualquer coisa");
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Buscar produto")).toHaveValue("");

  // Produto pelo código + Enter, depois + e −
  await page.keyboard.type("Mourão de eucalipto");
  await page.keyboard.press("Enter");
  const qtd = page.getByLabel(/^Quantidade/).first();
  await expect(qtd).toHaveValue("1");
  await expect(page.getByRole("button", { name: /^Menos 1 de Mourão/ })).toBeDisabled();
  await page.getByRole("button", { name: /^Mais 1 de Mourão/ }).click();
  await page.getByRole("button", { name: /^Mais 1 de Mourão/ }).click();
  await expect(qtd).toHaveValue("3");
  await page.getByRole("button", { name: /^Menos 1 de Mourão/ }).click();
  await expect(qtd).toHaveValue("2");

  // F4 cliente, F8 pagamento, F9 concluir (sem pagamento, avisa o que falta)
  await page.keyboard.press("F4");
  await expect(page.getByLabel("Buscar cliente")).toBeFocused();
  await page.keyboard.press("F8");
  await expect(page.getByRole("group", { name: "Formas de pagamento" }).locator("button:focus")).toHaveCount(1);
  await page.getByLabel("Buscar produto").click();
  await page.keyboard.press("F9");
  await expect(page.getByText("Escolha a forma de pagamento.")).toBeVisible();

  // A coluna do pagamento acompanha a rolagem no computador
  const posicao = await page.locator("[data-pagamento]").evaluate((el) => getComputedStyle(el.parentElement!).position);
  expect(posicao).toBe("sticky");
  await expect(page.getByTestId("resumo-carrinho")).toHaveCount(0);

  await page.getByRole("button", { name: "Limpar" }).first().click();
});

test("celular: resumo do carrinho sempre à vista e atalho para o pagamento", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", MADEIREIRA).single();
  await entrar(page, `madeireira@${DOMINIO}`);
  await abrirCaixa(page, data!.id);
  await expect(page.getByLabel("Atalhos do teclado")).toBeHidden();
  await expect(page.getByTestId("resumo-carrinho")).toHaveCount(0);

  await page.getByLabel("Buscar produto").fill("Mourão de eucalipto");
  await page.getByLabel("Buscar produto").press("Enter");
  const resumo = page.getByTestId("resumo-carrinho");
  await expect(resumo).toContainText("1 item");
  await page.getByRole("button", { name: /^Mais 1 de Mourão/ }).click();
  await expect(resumo).toBeVisible();

  await resumo.getByRole("button", { name: "Pagamento" }).click();
  await expect(page.getByRole("group", { name: "Formas de pagamento" })).toBeInViewport();
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Limpar" }).first().click();
});

test("estoque: filtros rápidos com contagem e movimentações recentes", async ({ page }) => {
  test.setTimeout(180_000);
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", MADEIREIRA).single();
  await entrar(page, `madeireira@${DOMINIO}`);
  await page.goto(`/e/${data!.id}/loja/produtos?q=eucalipto`);
  const filtros = page.getByRole("navigation", { name: "Filtros rápidos" });
  await expect(filtros.getByRole("link", { name: /^Ativos/ })).toHaveAttribute("aria-current", "page");
  await filtros.getByRole("link", { name: /^Inativos/ }).click();
  await page.waitForURL(/filtro=inativos/);
  // A busca continua valendo ao trocar o filtro
  expect(page.url()).toContain("q=eucalipto");
  await expect(filtros.getByRole("link", { name: /^Inativos/ })).toHaveAttribute("aria-current", "page");
  await filtros.getByRole("link", { name: /^Ativos/ }).click();
  await page.waitForURL((u) => !u.searchParams.has("filtro"));
  const movs = page.getByRole("list", { name: "Movimentações recentes" });
  await expect(movs).toBeVisible();
  expect(await movs.getByRole("listitem").count()).toBeGreaterThan(0);
});
