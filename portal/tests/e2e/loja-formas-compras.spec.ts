import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Formas de pagamento e pedidos de compra (dados fictícios da Madeireira Reflorestar):
 *  - o dono cadastra "Pix Sicredi"; no caixa, a venda no "Crédito InfinitePay"
 *    em 3x mostra a taxa da maquininha e ela vira despesa (a venda fica cheia);
 *  - o dono lança o pedido de compra, aprova (vira conta a pagar) e liga a nota
 *    de compra que já deu entrada no estoque (a conta passa a ser a da nota);
 *  - o balconista (só vende) não vê os pedidos de compra.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const MADEIREIRA = "MADEIREIRA REFLORESTAR EXEMPLO LTDA (DEMONSTRAÇÃO)";
const REFLORESTADORA = "88999000000198";
const N = Date.now().toString(36).slice(-5);
const PIX_SICREDI = `Pix Sicredi E2E ${N}`;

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
test.beforeAll(async () => {
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", MADEIREIRA).single();
  empresaId = data!.id;
});
// A forma criada pelo teste não fica no caixa da demonstração
test.afterAll(async () => {
  if (empresaId) await servico!.from("formas_pagamento").update({ ativa: false }).eq("empresa_id", empresaId).eq("nome", PIX_SICREDI);
});

test("formas de pagamento: cadastrar Pix Sicredi e vender no crédito com a taxa da maquininha", async ({ page }) => {
  test.setTimeout(240_000);
  await entrar(page, `madeireira@${DOMINIO}`);

  await page.goto(`/e/${empresaId}/loja/configuracoes`);
  await expect(page.getByRole("list", { name: "Formas de pagamento ativas" })).toContainText("Crédito InfinitePay");
  await page.getByRole("button", { name: "Nova forma de pagamento" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByLabel("Nome no caixa").fill(PIX_SICREDI);
  await dialogo.getByLabel("Tipo").selectOption("pix");
  const conta = dialogo.getByLabel("Conta que recebe");
  await conta.selectOption({ index: 1 });
  await dialogo.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("list", { name: "Formas de pagamento ativas" })).toContainText(PIX_SICREDI, { timeout: 30_000 });

  // Caixa: 10 mourões × R$ 28 = R$ 280 no Crédito InfinitePay em 3x (5,9% = R$ 16,52)
  await page.goto(`/e/${empresaId}/loja/vender`);
  const abrir = page.getByRole("button", { name: "Abrir o caixa" });
  if (await abrir.isVisible().catch(() => false)) {
    await page.getByLabel("Nome do caixa").fill("Caixa E2E");
    await page.getByLabel("Troco inicial na gaveta").fill("100,00");
    await abrir.click();
  }
  await expect(page.getByLabel("Buscar produto")).toBeVisible({ timeout: 30_000 });
  const formas = page.getByRole("group", { name: "Formas de pagamento" });
  await expect(formas.getByRole("button", { name: new RegExp(PIX_SICREDI) })).toBeVisible();
  await page.getByLabel("Buscar produto").fill("mourão");
  await page.getByRole("button", { name: /Mourão de eucalipto/ }).click();
  await page.locator('input[id^="q-"]').first().fill("10");
  await page.getByLabel("Nome do cliente (sem cadastro)").fill("Cliente E2E cartão");
  await formas.getByRole("button", { name: /Crédito InfinitePay/ }).click();
  await page.locator('select[id^="parc-"]').first().selectOption("3");
  await expect(page.getByText("Taxa da maquininha R$ 16,52 · líquido R$ 263,48")).toBeVisible();
  await page.getByRole("button", { name: "Concluir venda" }).click();
  const concluida = page.getByRole("dialog");
  await expect(concluida).toContainText("R$ 280,00", { timeout: 30_000 });
  const vendaId = (await concluida.getByRole("link", { name: "Ver a venda" }).getAttribute("href"))!.split("/").pop()!;
  await concluida.getByRole("button", { name: "Nova venda" }).click();

  const { data: pag } = await servico!.from("venda_pagamentos").select("forma, forma_nome, taxa, valor").eq("venda_id", vendaId).single();
  expect(pag).toMatchObject({ forma: "cartao_credito", forma_nome: "Crédito InfinitePay" });
  expect(Number(pag!.taxa)).toBe(16.52);
  const { data: venda } = await servico!.from("vendas").select("total").eq("id", vendaId).single();
  expect(Number(venda!.total)).toBe(280);
  const { count } = await servico!
    .from("lancamentos")
    .select("id", { count: "exact", head: true })
    .eq("origem", "venda")
    .eq("origem_referencia", vendaId)
    .eq("tipo", "pagar")
    .eq("situacao", "quitado");
  expect(count).toBe(1);
});

test("pedido de compra: lançar, aprovar (conta a pagar) e receber pela nota", async ({ page }) => {
  test.setTimeout(240_000);
  await entrar(page, `madeireira@${DOMINIO}`);
  await page.goto(`/e/${empresaId}/loja/compras`);
  await expect(page.getByRole("heading", { name: "Pedidos de compra" })).toBeVisible();
  await page.getByRole("link", { name: "Novo pedido" }).click();
  await page.waitForURL(/\/loja\/compras\/novo/);

  await page.getByLabel("Fornecedor").selectOption({ label: "REFLORESTADORA ARAGUAIA LTDA (FICTICIA)" });
  await page.getByLabel("Buscar produto para incluir").fill("poste");
  await page.getByLabel("Buscar produto para incluir").press("Enter");
  const item = page.getByTestId("item-pedido");
  await expect(item).toHaveCount(1);
  await item.getByLabel("Quantidade").fill("4");
  await item.getByLabel("Preço unitário").fill("230,00");
  await page.getByLabel("Frete").fill("50,00");
  await page.getByLabel("Observação").fill(`Orçamento E2E ${N}`);
  await expect(page.getByTestId("total-pedido")).toHaveText("R$ 970,00");
  await page.getByRole("button", { name: "Enviar para aprovação" }).click();
  await page.waitForURL(/\/loja\/compras\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const pedidoId = page.url().split("/").pop()!;
  await expect(page.getByTestId("situacao-pedido")).toHaveText("Aguardando aprovação");

  // Aprovar: vira conta a pagar ao fornecedor
  await page.getByRole("button", { name: "Aprovar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Aprovar" }).click();
  await expect(page.getByTestId("situacao-pedido")).toHaveText("Aprovado — aguardando entrega", { timeout: 30_000 });
  await expect(page.getByTestId("conta-pedido")).toHaveCount(1);
  await expect(page.getByTestId("conta-pedido")).toContainText("R$ 970,00");

  // A nota de compra (PDF) já deu entrada no estoque; ligar ao pedido
  const numeroNota = String(Math.floor(Math.random() * 900000) + 100000);
  const chave = `1726${REFLORESTADORA}55001${numeroNota.padStart(9, "0")}1${String(Date.now()).slice(-8)}`.padEnd(44, "0").slice(0, 44);
  const { error } = await servico!.from("estoque_notas_pdf").insert({
    empresa_id: empresaId,
    chave,
    numero: numeroNota,
    emitente_documento: REFLORESTADORA,
    emitente_nome: "REFLORESTADORA ARAGUAIA LTDA (FICTICIA)",
    data_emissao: new Intl.DateTimeFormat("en-CA", { timeZone: "America/Araguaina" }).format(new Date()),
    valor_total: 970,
    itens: [],
  });
  expect(error).toBeNull();
  await page.reload();
  await page.getByRole("button", { name: "Receber pela nota" }).click();
  const receber = page.getByRole("dialog");
  const opcao = await receber.locator("option", { hasText: `Nota ${numeroNota}` }).getAttribute("value");
  await receber.getByLabel("Nota de compra").selectOption(opcao!);
  await expect(receber.getByRole("textbox", { name: "Veio nesta nota" })).toHaveValue("4");
  await receber.getByRole("button", { name: "Ligar a nota ao pedido" }).click();
  await expect(page.getByTestId("situacao-pedido")).toHaveText("Recebido", { timeout: 30_000 });
  await expect(page.getByTestId("conta-pedido")).toHaveCount(1);
  await expect(page.getByTestId("conta-pedido")).toContainText(`Nota ${numeroNota}`);

  const { data: contas } = await servico!.from("compras_recebimentos").select("id").eq("pedido_id", pedidoId);
  expect(contas?.length).toBe(1);
});

test("pedido de compra por medidas: peças de cada comprimento viram metros (e m³ pela bitola do nome)", async ({ page }) => {
  test.setTimeout(240_000);
  // Começa sem grade guardada, para conferir que o pedido guarda a grade no produto
  await servico!.from("nfe_produtos").update({ comprimentos_grade: null }).eq("empresa_id", empresaId).eq("codigo", "VIG-88");
  await entrar(page, `madeireira@${DOMINIO}`);
  await page.goto(`/e/${empresaId}/loja/compras/novo`);
  await page.getByLabel("Fornecedor").selectOption({ label: "REFLORESTADORA ARAGUAIA LTDA (FICTICIA)" });
  await page.getByLabel("Buscar produto para incluir").fill("vigota 8x8 tachi");
  await page.getByLabel("Buscar produto para incluir").press("Enter");
  const item = page.getByTestId("item-pedido");
  await expect(item).toHaveCount(1);
  await item.getByRole("button", { name: "Lançar por medidas" }).click();

  const grade = page.getByRole("dialog");
  await expect(grade.getByLabel("Espessura (cm)")).toHaveValue("8");
  await expect(grade.getByLabel("Largura (cm)")).toHaveValue("8");
  await grade.getByLabel("3,00 m", { exact: true }).fill("10");
  await grade.getByLabel("4,00 m", { exact: true }).fill("5");
  await grade.getByLabel("Outro comprimento (m)").fill("10,5");
  await grade.getByRole("button", { name: "Adicionar comprimento" }).click();
  await grade.getByLabel("10,50 m", { exact: true }).fill("2");
  await expect(grade.getByTestId("totais-medidas")).toHaveText("17 peças · 71,0 m lineares · 0,454 m³");
  await expect(grade.getByRole("checkbox", { name: /Guardar estes comprimentos/ })).toBeChecked();
  await grade.getByRole("button", { name: "Usar estas medidas" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await expect(item.getByTestId("quantidade-medidas")).toHaveText("71 m");
  await item.getByLabel("Preço por m").fill("10,00");
  await expect(page.getByTestId("total-pedido")).toHaveText("R$ 710,00");
  await page.getByRole("button", { name: "Enviar para aprovação" }).click();
  await page.waitForURL(/\/loja\/compras\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const pedidoId = page.url().split("/").pop()!;
  await expect(page.getByTestId("medidas-item")).toContainText("17 peças · 71,0 m lineares · 0,454 m³ · bitola 8×8 cm");
  await expect(page.getByTestId("medidas-item")).toContainText("3,00 m: 10 · 4,00 m: 5 · 10,50 m: 2");

  const { data: it } = await servico!.from("compras_pedido_itens").select("quantidade, pecas, metros_lineares, total").eq("pedido_id", pedidoId).single();
  expect(Number(it!.quantidade)).toBe(71);
  expect(it!.pecas).toBe(17);
  expect(Number(it!.total)).toBe(710);
  // A grade usada ficou guardada no produto para os próximos pedidos
  const { data: prod } = await servico!.from("nfe_produtos").select("id, comprimentos_grade").eq("empresa_id", empresaId).eq("codigo", "VIG-88").single();
  expect((prod!.comprimentos_grade ?? []).map(Number)).toContain(10.5);

  // A grade guardada aparece (e pode ser mudada) na ficha do produto
  await page.goto(`/e/${empresaId}/loja/produtos/${prod!.id}`);
  const cartao = page.getByRole("group", { name: "Comprimentos da grade" });
  await expect(cartao.getByLabel("Comprimento 17 (m)")).toHaveValue("10,5");
  await cartao.getByRole("button", { name: "Tirar o comprimento 17" }).click();
  await page.getByRole("button", { name: "Salvar grade" }).click();
  await expect(page.getByText("Grade de comprimentos salva.")).toBeVisible();
  await expect
    .poll(async () => {
      const { data } = await servico!.from("nfe_produtos").select("comprimentos_grade").eq("id", prod!.id).single();
      return (data!.comprimentos_grade ?? []).map(Number);
    })
    .toEqual([1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5]);
});

test("quem só vende não vê os pedidos de compra", async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page, `balcao@${DOMINIO}`);
  const r = await page.goto(`/e/${empresaId}/loja/compras`);
  expect(r?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Pedidos de compra" })).toHaveCount(0);
});
