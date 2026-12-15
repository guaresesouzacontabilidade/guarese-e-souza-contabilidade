import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * OS junto com a venda (Madeireira Reflorestar, dados fictícios):
 *  - o dono liga "Toda venda gera OS": o caixa não finaliza sem a forma de
 *    entrega; moto pede o endereço; o serviço de montagem vai na OS;
 *  - a página da venda mostra a OS (forma, endereço, horários e o que falta
 *    receber); a OS mostra os itens da venda; a esteira mostra "Venda nº";
 *    o relatório traz o indicador do processo completo;
 *  - venda sem OS (opção desligada): "Gerar OS desta venda" pela página;
 *  - venda a prazo: termo de confirmação de entrega e duplicatas.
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

async function abrirCaixa(page: Page) {
  await page.goto(`/e/${empresaId}/loja/vender`);
  const abrir = page.getByRole("button", { name: "Abrir o caixa" });
  if (await abrir.isVisible().catch(() => false)) {
    await page.getByLabel("Nome do caixa").fill("Caixa E2E OS venda");
    await page.getByLabel("Troco inicial na gaveta").fill("100,00");
    await abrir.click();
  }
  await expect(page.getByLabel("Buscar produto")).toBeVisible({ timeout: 30_000 });
}

async function colocarMourao(page: Page, qtd: string, cliente: string) {
  await page.getByLabel("Buscar produto").fill("mourão");
  await page.getByRole("button", { name: /Mourão de eucalipto/ }).click();
  await page.locator('input[id^="q-"]').first().fill(qtd);
  await page.getByLabel("Nome do cliente (sem cadastro)").fill(cliente);
  await page.getByRole("group", { name: "Formas de pagamento" }).getByRole("button", { name: "Dinheiro" }).click();
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");
test.describe.configure({ mode: "serial" });

let empresaId = "";
test.beforeAll(async () => {
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", MADEIREIRA).single();
  empresaId = data!.id;
  await servico!.from("gestao_config").update({ os_obrigatoria: false }).eq("empresa_id", empresaId);
});
test.afterAll(async () => {
  if (empresaId) await servico!.from("gestao_config").update({ os_obrigatoria: false }).eq("empresa_id", empresaId);
});

test("toda venda gera OS: caixa, página da venda, OS, esteira e relatório", async ({ page }) => {
  test.setTimeout(300_000);
  await entrar(page, `madeireira@${DOMINIO}`);

  // Configurações da Loja: liga a opção
  await page.goto(`/e/${empresaId}/loja/configuracoes`);
  const opcao = page.getByTestId("os-obrigatoria");
  await expect(opcao).toBeVisible({ timeout: 30_000 });
  // A opção só fica marcada depois que o servidor confirma
  if (!(await opcao.isChecked())) await opcao.click();
  await expect(page.getByText("Pronto: toda venda agora sai com a OS.")).toBeVisible();
  await expect(opcao).toBeChecked();

  // Caixa: sem a forma de entrega, não finaliza; moto pede o endereço
  await abrirCaixa(page);
  const quadro = page.getByTestId("quadro-os-venda");
  await expect(quadro).toBeVisible();
  await colocarMourao(page, "2", "Cliente E2E OS da venda");
  await page.getByRole("button", { name: "Concluir venda" }).click();
  await expect(page.getByText("Escolha a forma de entrega da OS.")).toBeVisible();
  await quadro.getByRole("radio", { name: /Moto/ }).click();
  await page.getByRole("button", { name: "Concluir venda" }).click();
  await expect(page.getByText("Informe o endereço de entrega (Moto).")).toBeVisible();
  await quadro.getByLabel("Endereço de entrega").fill("Rua E2E, 10 - Centro");
  await quadro.getByRole("button", { name: "Serviço" }).click();
  await quadro.getByLabel("Descrição do serviço 1").fill("Montagem E2E");
  await quadro.getByLabel("Valor do serviço 1").fill("50,00");
  await expect(quadro).toContainText("R$ 50,00");
  await page.getByRole("button", { name: "Concluir venda" }).click();
  const concluida = page.getByRole("dialog");
  await expect(concluida).toContainText(/OS nº \d+ gerada junto com a venda/, { timeout: 30_000 });
  const vendaId = (await concluida.getByRole("link", { name: "Ver a venda" }).getAttribute("href"))!.split("/").pop()!;
  const { data: venda } = await servico!.from("vendas").select("numero, iniciada_em, created_at").eq("id", vendaId).single();
  expect(venda!.iniciada_em).not.toBeNull();
  expect(new Date(venda!.iniciada_em!).getTime()).toBeLessThanOrEqual(new Date(venda!.created_at).getTime());

  // Página da venda: o cartão da OS logo abaixo dos itens
  await page.goto(`/e/${empresaId}/loja/vendas/${vendaId}`);
  const cartao = page.getByTestId("cartao-os-venda");
  await expect(cartao).toContainText(/Ordem de serviço nº \d+/, { timeout: 30_000 });
  await expect(cartao).toContainText("Moto");
  await expect(cartao).toContainText("Rua E2E, 10 - Centro");
  await expect(cartao).toContainText("Montagem E2E");
  await expect(cartao).toContainText("Falta receber R$ 50,00");
  await expect(cartao).toContainText("Início da venda");
  await expect(cartao).toContainText("em andamento");

  // A OS mostra os itens da venda para separar
  await cartao.getByRole("link", { name: "Abrir a OS" }).click();
  const itensVenda = page.getByTestId("os-itens-venda");
  await expect(itensVenda).toContainText(`Venda nº ${venda!.numero}`, { timeout: 30_000 });
  await expect(itensVenda).toContainText(/Mourão de eucalipto/);
  await expect(itensVenda).toContainText("Rua E2E, 10 - Centro");

  // Editar a OS da venda: a forma de entrega vem preenchida e o prazo combinado fica travado
  await page.getByRole("button", { name: "Editar" }).click();
  const edicao = page.getByRole("dialog");
  await expect(edicao.getByLabel("Forma de entrega")).not.toHaveValue("", { timeout: 30_000 });
  await expect(edicao.getByLabel("Prazo combinado com o cliente")).toBeDisabled();
  await edicao.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("OS atualizada.").first()).toBeVisible({ timeout: 30_000 });

  // Novo prazo combinado: guarda o original e quem combinou
  await page.getByRole("button", { name: "Novo prazo combinado" }).click();
  const novoPrazo = page.getByRole("dialog");
  await novoPrazo.getByLabel("Novo prazo (data e hora)").fill("2030-12-18T17:00");
  await novoPrazo.getByLabel("Motivo").fill("Cliente pediu para o dia 18");
  await novoPrazo.getByRole("button", { name: "Registrar novo prazo" }).click();
  const prazo = page.getByTestId("os-prazo-recombinado");
  await expect(prazo).toContainText("18/12 às 17:00", { timeout: 30_000 });
  await expect(prazo).toContainText("Prazo original");
  await expect(prazo).toContainText("Cliente pediu para o dia 18");

  // Entrega de moto: pede quem entregou
  await page.getByRole("button", { name: "Iniciar" }).click();
  await page.getByRole("button", { name: "Marcar pronta" }).click();
  await page.getByRole("button", { name: "Entregar" }).click();
  const entrega = page.getByRole("dialog");
  const confirmar = entrega.getByRole("button", { name: "Confirmar entrega" });
  await expect(entrega.getByLabel("Quem entregou?")).toBeVisible({ timeout: 30_000 });
  await expect(confirmar).toBeDisabled();
  await entrega.getByLabel("Quem entregou?").selectOption("outro");
  await entrega.getByLabel("Nome do entregador").fill("Motoboy E2E");
  await entrega.getByLabel("Veículo ou placa").fill("Moto ABC1D23");
  await confirmar.click();
  await expect(page.getByTestId("os-entregador")).toContainText("Motoboy E2E · MOTO ABC1D23", { timeout: 30_000 });

  // Esteira e relatório
  await page.goto(`/e/${empresaId}/os`);
  await expect(page.getByTestId("os-cartao-venda").filter({ hasText: `Venda nº ${venda!.numero} · Moto` })).toBeVisible({ timeout: 30_000 });
  await page.goto(`/e/${empresaId}/os/relatorio`);
  const tempos = page.getByTestId("os-tempos-vendas");
  await expect(tempos).toContainText("Vendas com OS", { timeout: 30_000 });
  await expect(tempos.getByRole("cell", { name: "Moto" })).toBeVisible();
  await expect(tempos.getByRole("link", { name: "Baixar Excel" })).toBeVisible();
  const linkExcel = await tempos.getByRole("link", { name: "Baixar Excel" }).getAttribute("href");
  const planilha = await page.request.get(linkExcel!);
  expect(planilha.status()).toBe(200);
  expect(planilha.headers()["content-type"]).toContain("spreadsheetml");

  // Desliga a opção para as outras vendas do teste
  await page.goto(`/e/${empresaId}/loja/configuracoes`);
  await page.getByTestId("os-obrigatoria").click();
  await expect(page.getByText("A OS na venda voltou a ser opcional.")).toBeVisible();
});

test("venda sem OS: gerar a OS pela página da venda", async ({ page }) => {
  test.setTimeout(240_000);
  await entrar(page, `madeireira@${DOMINIO}`);
  await abrirCaixa(page);
  const quadro = page.getByTestId("quadro-os-venda");
  await expect(quadro.getByText("Gerar OS junto com a venda")).toBeVisible();
  await colocarMourao(page, "1", "Cliente E2E gerar OS depois");
  await page.getByRole("button", { name: "Concluir venda" }).click();
  const concluida = page.getByRole("dialog");
  await expect(concluida).toContainText("concluída", { timeout: 30_000 });
  await expect(concluida).not.toContainText("gerada junto com a venda");
  const vendaId = (await concluida.getByRole("link", { name: "Ver a venda" }).getAttribute("href"))!.split("/").pop()!;

  await page.goto(`/e/${empresaId}/loja/vendas/${vendaId}`);
  const cartao = page.getByTestId("cartao-os-venda");
  await cartao.getByRole("button", { name: "Gerar OS desta venda" }).click();
  const dialogo = page.getByRole("dialog");
  await dialogo.getByRole("button", { name: "Gerar OS" }).click();
  await expect(page.getByText("Escolha a forma de entrega da OS.")).toBeVisible();
  await dialogo.getByRole("radio", { name: /Retirada no balcão/ }).click();
  await dialogo.getByRole("button", { name: "Gerar OS" }).click();
  await expect(cartao).toContainText(/Ordem de serviço nº \d+/, { timeout: 30_000 });
  await expect(cartao).toContainText("Retirada no balcão");
});

test("venda a prazo: termo de confirmação de entrega e duplicatas", async ({ page }) => {
  test.setTimeout(120_000);
  const { data: pags } = await servico!
    .from("venda_pagamentos")
    .select("venda_id, parcelas, vendas!inner(empresa_id, tipo)")
    .eq("forma", "a_prazo")
    .not("primeiro_vencimento", "is", null)
    .eq("vendas.empresa_id", empresaId)
    .eq("vendas.tipo", "venda")
    .limit(1);
  test.skip(!pags?.length, "A demonstração não tem venda a prazo.");
  const { venda_id: vendaId, parcelas } = pags![0];
  await entrar(page, `madeireira@${DOMINIO}`);
  await page.goto(`/impressao/venda/${vendaId}`);
  await expect(page.getByText("TERMO DE CONFIRMAÇÃO DE ENTREGA DE MERCADORIA")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Reconheço a dívida acima e me comprometo a pagá-la nos vencimentos.")).toBeVisible();
  await expect(page.getByText("Pelo presente termo declaro que recebi a integralidade da mercadoria acima discriminada.")).toBeVisible();
  await expect(page.getByText("Nome legível:")).toBeVisible();
  await page.getByRole("link", { name: "Duplicatas" }).click();
  await expect(page.getByTestId("duplicata").first()).toContainText("DUPLICATA MERCANTIL", { timeout: 30_000 });
  expect(await page.getByTestId("duplicata").count()).toBe(parcelas);
  await expect(page.getByTestId("duplicata").first()).toContainText("ou à sua ordem");
  await expect(page.getByTestId("duplicata").first()).toContainText("Assinatura do sacado (aceite)");
});
