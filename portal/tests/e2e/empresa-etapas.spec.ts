import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Formulário em etapas (Catarinense Tech 2.0): o cadastro de empresa nova vai
 * de Identificação a Endereço, Atendimento e Conferir; cada etapa confere os
 * campos antes de seguir (mesmas regras do servidor) e o resumo deixa voltar
 * para alterar. A edição continua numa página só.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const NOME = "EMPRESA ETAPAS TESTE LTDA (E2E)";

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

/** CNPJ válido e aleatório (para não repetir um já cadastrado) */
function cnpjAleatorio() {
  const base = Array.from({ length: 8 }, () => Math.floor(Math.random() * 10)).concat([0, 0, 0, 1]);
  const dv = (nums: number[]) => {
    const pesos = nums.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const r = nums.reduce((t, n, i) => t + n * pesos[i], 0) % 11;
    return r < 2 ? 0 : 11 - r;
  };
  const d1 = dv(base);
  const d2 = dv([...base, d1]);
  return [...base, d1, d2].join("");
}

async function entrar(page: Page, email: string) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="senha"]', SENHA);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => /^\/(aceite|e\/|escritorio|conta)/.test(u.pathname), { timeout: 90_000 });
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");
test.afterAll(async () => {
  await servico!.from("empresas").delete().eq("razao_social", NOME);
});

test("cadastro de empresa em etapas: confere cada etapa, mostra o resumo e cadastra", async ({ page }) => {
  test.setTimeout(240_000);
  await servico!.from("empresas").delete().eq("razao_social", NOME);
  // Cadastrar empresa é do administrador do escritório
  await entrar(page, `admin@${DOMINIO}`);
  await page.goto("/escritorio/empresas/nova");
  const etapas = page.getByRole("list", { name: "Etapas do cadastro" });
  await expect(etapas.locator('[aria-current="step"]')).toContainText("Identificação");

  // Sem nada preenchido não avança
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Informe o CNPJ ou CPF.")).toBeVisible();
  await expect(page.getByText("Escolha o regime tributário.")).toBeVisible();
  await page.getByLabel(/^CNPJ/).fill("11.111.111/1111-11");
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("CNPJ inválido. Confira os números.")).toBeVisible();

  const cnpj = cnpjAleatorio();
  await page.getByLabel(/^CNPJ/).fill(cnpj);
  await page.getByLabel(/^Regime tributário/).selectOption("simples_nacional");
  await page.getByLabel(/^Razão social/).fill(NOME);
  // Enter leva à próxima etapa (não cadastra antes da conferência)
  await page.getByLabel(/^Razão social/).press("Enter");
  await expect(etapas.locator('[aria-current="step"]')).toContainText("Endereço e contato");

  await page.getByLabel("UF").fill("T");
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Use a sigla do estado com 2 letras (ex.: TO).")).toBeVisible();
  await page.getByLabel("UF").fill("TO");
  await page.getByLabel("Cidade").fill("Palmas");
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(etapas.locator('[aria-current="step"]')).toContainText("Atendimento");

  // Sem serviço não avança
  const marcados = page.locator('input[name="servicos"]:checked');
  while (await marcados.count()) await marcados.first().uncheck();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Selecione ao menos um serviço.")).toBeVisible();
  await page.getByLabel("Contábil").check();
  await page.getByRole("button", { name: "Continuar" }).click();

  // Resumo, com volta para alterar
  const resumo = page.getByTestId("resumo-cadastro");
  await expect(resumo).toContainText(NOME);
  await expect(resumo).toContainText("Simples Nacional");
  await expect(resumo).toContainText("Palmas/TO");
  await resumo.getByRole("button", { name: "Alterar" }).nth(5).click();
  await expect(etapas.locator('[aria-current="step"]')).toContainText("Endereço e contato");
  await page.getByLabel("Cidade").fill("Gurupi");
  await etapas.getByRole("button", { name: /Conferir e cadastrar/ }).click();
  await expect(resumo).toContainText("Gurupi/TO");

  await page.getByRole("button", { name: "Cadastrar empresa" }).click();
  await page.waitForURL((u) => !u.pathname.endsWith("/nova"), { timeout: 60_000 });
  const { data } = await servico!.from("empresas").select("documento, cidade, uf, regime_tributario").eq("razao_social", NOME).single();
  expect(data).toMatchObject({ documento: cnpj, cidade: "Gurupi", uf: "TO", regime_tributario: "simples_nacional" });
});
