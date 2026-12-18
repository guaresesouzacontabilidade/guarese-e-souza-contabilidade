import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cancelar venda de caixa já fechado (dados fictícios da Madeireira Reflorestar):
 *  - o dono vende 3 mourões a R$ 28 no dinheiro; o caixa daquele dia fecha;
 *  - no caixa aberto de hoje, cancela a venda com a senha do empresário e
 *    devolve em dinheiro: o fechamento antigo não muda, o estoque volta e a
 *    devolução sai da gaveta de hoje e entra no Financeiro;
 *  - o balconista vê a tela, mas só o empresário aparece para autorizar.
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

async function abrirCaixa(page: Page, empresaId: string, troco: string) {
  await page.goto(`/e/${empresaId}/loja/vender`);
  const abrir = page.getByRole("button", { name: "Abrir o caixa" });
  if (await abrir.isVisible().catch(() => false)) {
    await page.getByLabel("Nome do caixa").fill(CAIXA);
    await page.getByLabel("Troco inicial na gaveta").fill(troco);
    await abrir.click();
  }
  await expect(page.getByLabel("Buscar produto")).toBeVisible({ timeout: 30_000 });
}

const CAIXA = "Caixa Devolução E2E";
const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");
test.describe.configure({ mode: "serial" });

let empresaId = "";
let vendaId = "";
test.beforeAll(async () => {
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", MADEIREIRA).single();
  empresaId = data!.id;
});
// Não deixa caixa aberto para os outros testes da loja
test.afterAll(async () => {
  if (!empresaId) return;
  await servico!
    .from("caixa_sessoes")
    .update({ status: "fechado", fechado_em: new Date().toISOString() })
    .eq("empresa_id", empresaId)
    .eq("caixa_nome", CAIXA)
    .eq("status", "aberto");
});

test("dono cancela venda de caixa já fechado e devolve em dinheiro do caixa de hoje", async ({ page }) => {
  test.setTimeout(300_000);
  await entrar(page, `madeireira@${DOMINIO}`);
  await abrirCaixa(page, empresaId, "100,00");
  await page.getByLabel("Buscar produto").fill("mourão");
  await page.getByRole("button", { name: /Mourão de eucalipto/ }).click();
  await page.locator('input[id^="q-"]').first().fill("3");
  await page.locator('input[id^="v-"]').first().fill("28,00");
  await page.getByLabel("Nome do cliente (sem cadastro)").fill("Cliente E2E devolução");
  await page.getByRole("group", { name: "Formas de pagamento" }).getByRole("button", { name: "Dinheiro" }).click();
  await page.getByRole("button", { name: "Concluir venda" }).click();
  const concluida = page.getByRole("dialog");
  await expect(concluida).toContainText("R$ 84,00", { timeout: 30_000 });
  vendaId = (await concluida.getByRole("link", { name: "Ver a venda" }).getAttribute("href"))!.split("/").pop()!;
  const { data: venda } = await servico!.from("vendas").select("sessao_id").eq("id", vendaId).single();
  const { data: item } = await servico!.from("venda_itens").select("produto_id").eq("venda_id", vendaId).single();
  const { data: antes } = await servico!.from("nfe_produtos").select("estoque_atual").eq("id", item!.produto_id).single();

  // O caixa daquele dia fecha (como se fosse ontem) e um caixa novo abre hoje com R$ 100
  const resumoFechado = { vendas_total: 84, conferido: true };
  await servico!
    .from("caixa_sessoes")
    .update({ status: "fechado", fechado_em: new Date().toISOString(), valor_contado: 184, valor_esperado: 184, diferenca: 0, resumo: resumoFechado })
    .eq("id", venda!.sessao_id);
  await abrirCaixa(page, empresaId, "100,00");

  await page.goto(`/e/${empresaId}/loja/vendas/${vendaId}`);
  await page.getByRole("button", { name: "Cancelar venda" }).click();
  const dialogo = page.getByRole("dialog");
  await expect(dialogo).toContainText("O caixa desta venda já foi fechado");
  await expect(dialogo).toContainText("não muda");
  await expect(dialogo).toContainText("Mourão de eucalipto");
  await expect(dialogo.getByLabel("Como devolve")).toHaveValue("caixa");
  await expect(dialogo).toContainText("R$ 84,00");
  await dialogo.getByLabel("Motivo").fill("Cliente devolveu no dia seguinte (E2E)");
  await expect(dialogo.getByLabel("Quem autoriza")).toHaveValue(/.+/);
  await dialogo.getByLabel("Senha").fill("senha-errada-E2E");
  await dialogo.getByRole("button", { name: "Cancelar venda e registrar a devolução" }).click();
  await expect(dialogo.getByRole("alert").filter({ hasText: "Senha incorreta." })).toBeVisible({ timeout: 30_000 });
  await dialogo.getByLabel("Senha").fill(SENHA);
  await dialogo.getByRole("button", { name: "Cancelar venda e registrar a devolução" }).click();
  await expect(page.getByText(/Cancelada depois do fechamento do caixa/)).toBeVisible({ timeout: 30_000 });

  const { data: depois } = await servico!.from("vendas").select("status, cancelada_apos_fechamento, devolucao_total").eq("id", vendaId).single();
  expect(depois).toEqual({ status: "cancelada", cancelada_apos_fechamento: true, devolucao_total: 84 });
  const { data: fechado } = await servico!.from("caixa_sessoes").select("resumo").eq("id", venda!.sessao_id).single();
  expect(fechado!.resumo).toEqual(resumoFechado);
  const { data: est } = await servico!.from("nfe_produtos").select("estoque_atual").eq("id", item!.produto_id).single();
  expect(Number(est!.estoque_atual)).toBe(Number(antes!.estoque_atual) + 3);
  const { data: mov } = await servico!.from("caixa_movimentos").select("tipo, valor").eq("venda_id", vendaId);
  expect(mov).toEqual([{ tipo: "devolucao", valor: 84 }]);
  const { data: lancs } = await servico!.from("lancamentos").select("tipo, situacao, valor_previsto").eq("origem_referencia", vendaId).order("tipo");
  expect(lancs!.map((l) => [l.tipo, l.situacao, Number(l.valor_previsto)])).toEqual([
    ["pagar", "quitado", 84],
    ["receber", "quitado", 84],
  ]);

  // O caixa de hoje mostra a devolução saindo da gaveta
  await page.goto(`/e/${empresaId}/loja/caixa`);
  await expect(page.getByText("Devolução de venda").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/− Devoluções de vendas \(1\)/)).toBeVisible();
});

test("balconista: abre a tela, mas só o empresário autoriza", async ({ page }) => {
  test.setTimeout(240_000);
  // Uma venda do dono num caixa já fechado
  const { data: outra } = await servico!
    .from("vendas")
    .select("id, sessao:caixa_sessoes(status)")
    .eq("empresa_id", empresaId)
    .eq("tipo", "venda")
    .eq("status", "concluida")
    .is("nfe_emissao_id", null)
    .order("created_at", { ascending: false })
    .limit(50);
  const fechada = (outra ?? []).find((v) => (v.sessao as unknown as { status: string } | null)?.status === "fechado");
  test.skip(!fechada, "Sem venda de caixa fechado na demonstração.");
  await entrar(page, `balcao@${DOMINIO}`);
  await page.goto(`/e/${empresaId}/loja/vendas/${fechada!.id}`);
  await page.getByRole("button", { name: "Cancelar venda" }).click();
  const opcoes = await page.getByRole("dialog").getByLabel("Quem autoriza").locator("option").allInnerTexts();
  expect(opcoes.filter((o) => !o.startsWith("Escolha"))).toEqual(["Dono da Madeireira (Demonstração)"]);
});
