import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Alterar a venda do dia (dados fictícios da Madeireira Reflorestar):
 *  - o dono vende 10 mourões a R$ 28 no dinheiro e, no mesmo dia, corrige para
 *    8 mourões a R$ 25 (R$ 200) com o motivo;
 *  - a venda fica com o valor novo e marcada como alterada, o estoque recebe
 *    as 2 peças de volta, o financeiro fica com R$ 200 e o histórico guarda
 *    como era antes;
 *  - o balconista (só vende) não vê o botão nem abre a tela de alterar.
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
  await page.waitForLoadState("load");
  if (page.url().includes("/aceite")) {
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/aceite"), { timeout: 90_000 });
  }
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");
test.describe.configure({ mode: "serial" });

let empresaId = "";
let vendaId = "";
test.beforeAll(async () => {
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", MADEIREIRA).single();
  empresaId = data!.id;
});

test("alterar a venda do dia: preço e quantidade, com estoque, financeiro e histórico", async ({ page }) => {
  test.setTimeout(240_000);
  await entrar(page, `madeireira@${DOMINIO}`);

  await page.goto(`/e/${empresaId}/loja/vender`);
  const abrir = page.getByRole("button", { name: "Abrir o caixa" });
  if (await abrir.isVisible().catch(() => false)) {
    await page.getByLabel("Nome do caixa").fill("Caixa E2E");
    await page.getByLabel("Troco inicial na gaveta").fill("100,00");
    await abrir.click();
  }
  await expect(page.getByLabel("Buscar produto")).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Buscar produto").fill("mourão");
  await page.getByRole("button", { name: /Mourão de eucalipto/ }).click();
  await page.locator('input[id^="q-"]').first().fill("10");
  await page.locator('input[id^="v-"]').first().fill("28,00");
  await page.getByLabel("Nome do cliente (sem cadastro)").fill("Cliente E2E alteração");
  await page.getByRole("group", { name: "Formas de pagamento" }).getByRole("button", { name: "Dinheiro" }).click();
  await page.getByRole("button", { name: "Concluir venda" }).click();
  const concluida = page.getByRole("dialog");
  await expect(concluida).toContainText("R$ 280,00", { timeout: 30_000 });
  vendaId = (await concluida.getByRole("link", { name: "Ver a venda" }).getAttribute("href"))!.split("/").pop()!;
  const { data: mourao } = await servico!.from("venda_itens").select("produto_id").eq("venda_id", vendaId).single();
  const { data: antes } = await servico!.from("nfe_produtos").select("estoque_atual").eq("id", mourao!.produto_id).single();

  // Na venda: Alterar venda → 8 mourões a R$ 25 = R$ 200 no dinheiro, com o motivo
  await page.goto(`/e/${empresaId}/loja/vendas/${vendaId}`);
  await page.getByRole("link", { name: "Alterar venda" }).click();
  await expect(page.getByRole("heading", { name: /Alterar a venda nº/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("cliente-alteracao")).toContainText("Cliente E2E alteração");
  await page.locator('input[id^="q-"]').first().fill("8");
  await page.locator('input[id^="v-"]').first().fill("25,00");
  await expect(page.getByText("Falta")).toHaveCount(0);
  await page.getByLabel("Valor em Dinheiro").fill("200,00");
  await expect(page.getByText("Pagamento completo")).toBeVisible();
  await page.getByRole("button", { name: "Salvar alteração" }).click();
  await expect(page.getByText("Explique o motivo da alteração.")).toBeVisible();
  await page.getByLabel("Motivo da alteração").fill("Cliente levou 8 mourões e o preço combinado era R$ 25");
  await page.getByRole("button", { name: "Salvar alteração" }).click();

  await page.waitForURL(new RegExp(`/loja/vendas/${vendaId}$`), { timeout: 30_000 });
  await expect(page.getByText("Alterada", { exact: true })).toBeVisible();
  const historico = page.getByTestId("alteracoes-venda");
  await expect(historico).toContainText("R$ 280,00 → R$ 200,00");
  await expect(historico).toContainText("Cliente levou 8 mourões");

  const { data: venda } = await servico!.from("vendas").select("total, alterada_em").eq("id", vendaId).single();
  expect(Number(venda!.total)).toBe(200);
  expect(venda!.alterada_em).not.toBeNull();
  const { data: depois } = await servico!.from("nfe_produtos").select("estoque_atual").eq("id", mourao!.produto_id).single();
  expect(Number(depois!.estoque_atual)).toBe(Number(antes!.estoque_atual) + 2);
  const { data: lancs } = await servico!.from("lancamentos").select("valor_previsto, situacao").eq("origem", "venda").eq("origem_referencia", vendaId);
  const ativos = (lancs ?? []).filter((l) => l.situacao !== "cancelado");
  expect(ativos.reduce((s, l) => s + Number(l.valor_previsto), 0)).toBe(200);
});

test("quem só vende não altera a venda", async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page, `balcao@${DOMINIO}`);
  await page.goto(`/e/${empresaId}/loja/vendas/${vendaId}`);
  await expect(page.getByRole("heading", { name: /Venda nº/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("link", { name: "Alterar venda" })).toHaveCount(0);
  const r = await page.goto(`/e/${empresaId}/loja/vendas/${vendaId}/alterar`);
  expect(r?.status()).toBe(404);
});
