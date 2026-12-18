import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Caixa único da loja (dados fictícios da Madeireira Reflorestar):
 *  - o dono liga "Caixa único da loja" em Loja › Caixa, com o caixa dele aberto;
 *  - o balconista vende sem abrir caixa: a venda entra no caixa do dono;
 *  - no caixa do dono aparecem as vendas por pessoa; o balconista acompanha o
 *    caixa, mas não faz sangria nem fecha.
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
test.beforeAll(async () => {
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", MADEIREIRA).single();
  empresaId = data!.id;
  // Começa como uma loja comum: opção desligada e o balconista sem caixa próprio aberto
  await servico!.from("gestao_config").update({ caixa_unico: false }).eq("empresa_id", empresaId);
  const { data: balcao } = await servico!.from("perfis").select("id").eq("email", `balcao@${DOMINIO}`).single();
  await servico!
    .from("caixa_sessoes")
    .update({ status: "fechado", fechado_em: new Date().toISOString() })
    .eq("empresa_id", empresaId)
    .eq("operador_id", balcao!.id)
    .eq("status", "aberto");
});

test.afterAll(async () => {
  await servico!.from("gestao_config").update({ caixa_unico: false }).eq("empresa_id", empresaId);
});

test("caixa único: o balconista vende no caixa aberto pelo dono e tudo sai junto", async ({ browser }) => {
  test.setTimeout(240_000);

  // 1. O dono abre o caixa (se ainda não estiver aberto) e liga o caixa único
  const dono = await browser.newPage();
  await entrar(dono, `madeireira@${DOMINIO}`);
  await dono.goto(`/e/${empresaId}/loja/vender`);
  const abrir = dono.getByRole("button", { name: "Abrir o caixa" });
  if (await abrir.isVisible().catch(() => false)) {
    await dono.getByLabel("Nome do caixa").fill("Caixa E2E");
    await dono.getByLabel("Troco inicial na gaveta").fill("100,00");
    await abrir.click();
  }
  await expect(dono.getByLabel("Buscar produto")).toBeVisible({ timeout: 30_000 });
  await dono.goto(`/e/${empresaId}/loja/caixa`);
  const opcao = dono.getByLabel("Caixa único da loja");
  await expect(opcao).not.toBeChecked();
  await opcao.click();
  await expect(dono.getByText("Caixa único ligado").first()).toBeVisible({ timeout: 30_000 });
  await expect(opcao).toBeChecked();

  // 2. O balconista vende sem abrir caixa: entra no caixa do dono
  const balcao = await browser.newPage();
  await entrar(balcao, `balcao@${DOMINIO}`);
  await balcao.goto(`/e/${empresaId}/loja/vender`);
  await expect(balcao.getByRole("button", { name: "Abrir o caixa" })).toHaveCount(0);
  await expect(balcao.getByText(/Caixa único: vendendo no .+, aberto por Dono da Madeireira/)).toBeVisible({ timeout: 30_000 });
  await balcao.getByLabel("Buscar produto").fill("mourão");
  await balcao.getByRole("button", { name: /Mourão de eucalipto/ }).click();
  await balcao.locator('input[id^="q-"]').first().fill("1");
  await balcao.getByLabel("Nome do cliente (sem cadastro)").fill("Cliente E2E caixa único");
  await balcao.getByRole("group", { name: "Formas de pagamento" }).getByRole("button", { name: "Dinheiro" }).click();
  await balcao.getByRole("button", { name: "Concluir venda" }).click();
  const concluida = balcao.getByRole("dialog");
  await expect(concluida.getByRole("link", { name: "Ver a venda" })).toBeVisible({ timeout: 30_000 });
  const vendaId = (await concluida.getByRole("link", { name: "Ver a venda" }).getAttribute("href"))!.split("/").pop()!;
  const { data: venda } = await servico!.from("vendas").select("sessao_id, sessao:caixa_sessoes(operador:perfis!caixa_sessoes_operador_id_fkey(nome))").eq("id", vendaId).single();
  expect((venda!.sessao as unknown as { operador: { nome: string } }).operador.nome).toContain("Dono da Madeireira");

  // 3. O balconista acompanha o caixa, mas não faz sangria nem fecha
  await balcao.goto(`/e/${empresaId}/loja/caixa`);
  await expect(balcao.getByText(/Caixa único: as suas vendas entram no/)).toBeVisible({ timeout: 30_000 });
  await expect(balcao.getByRole("button", { name: "Fechar o caixa" })).toHaveCount(0);
  await expect(balcao.getByRole("button", { name: /Sangria/ })).toHaveCount(0);
  await expect(balcao.getByLabel("Caixa único da loja")).toHaveCount(0);

  // 4. No caixa do dono, as vendas por pessoa (dono e balconista)
  await dono.reload();
  const porPessoa = dono.getByTestId("vendas-por-pessoa");
  await expect(porPessoa).toBeVisible({ timeout: 30_000 });
  await expect(porPessoa).toContainText("Balconista da Madeireira");
  await expect(dono.getByRole("button", { name: "Fechar o caixa" })).toBeVisible();
});
