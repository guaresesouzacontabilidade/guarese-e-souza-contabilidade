import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Desconto só no total (dados fictícios da Madeireira Reflorestar): com a
 * opção ligada, o orçamento não mostra o desconto de cada produto, só o do
 * total; o orçamento salvo fica com o desconto no total e nenhum no produto.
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

let empresaId = "";
let antes = false;
test.beforeAll(async () => {
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", MADEIREIRA).single();
  empresaId = data!.id;
  const { data: cfg } = await servico!.from("gestao_config").select("desconto_so_no_total").eq("empresa_id", empresaId).single();
  antes = Boolean(cfg?.desconto_so_no_total);
  await servico!.from("gestao_config").update({ desconto_so_no_total: true }).eq("empresa_id", empresaId);
});
test.afterAll(async () => {
  await servico!.from("gestao_config").update({ desconto_so_no_total: antes }).eq("empresa_id", empresaId);
});

test("orçamento com desconto só no total", async ({ page }) => {
  test.setTimeout(240_000);
  await entrar(page, `balcao@${DOMINIO}`);
  await page.goto(`/e/${empresaId}/loja/orcamento`);
  await expect(page.getByRole("heading", { name: "Novo orçamento" })).toBeVisible({ timeout: 30_000 });

  await page.getByLabel("Buscar produto").fill("mourão");
  await page.getByRole("button", { name: /Mourão de eucalipto/ }).click();
  await page.locator('input[id^="q-"]').first().fill("10");
  // O produto não tem campo de desconto; o total tem
  await expect(page.locator('input[id^="d-"]')).toHaveCount(0);
  // 3% (o balconista da demonstração pode dar até 5%)
  await page.locator("#pdv-desconto").fill("3%");
  await page.getByLabel("Nome do cliente (sem cadastro)").fill("Cliente Desconto Total");
  await page.getByRole("button", { name: "Salvar orçamento" }).click();
  await page.waitForURL(/\/loja\/vendas\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const orcamentoId = page.url().split("/").pop()!;

  const { data: orc } = await servico!.from("vendas").select("desconto").eq("id", orcamentoId).single();
  expect(Number(orc!.desconto)).toBeGreaterThan(0);
  const { data: itens } = await servico!.from("venda_itens").select("desconto").eq("venda_id", orcamentoId);
  expect(itens!.every((i) => Number(i.desconto) === 0)).toBe(true);

});
