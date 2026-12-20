import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Assist com os números da empresa: as perguntas prontas respondem com valor,
 * período, fonte, limitações e atalhos, calculados pelo portal (sem IA) com o
 * acesso de quem pergunta. Quem não vê o financeiro recebe o aviso, não números.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";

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

async function idEmpresa(razao: string) {
  const { data } = await servico!.from("empresas").select("id").eq("razao_social", razao).single();
  return data!.id as string;
}

test("perguntas prontas respondem com número, período, fonte e atalho", async ({ page }) => {
  test.setTimeout(180_000);
  await servico!.from("escritorio_ia").update({ suporte_ativo: false }).eq("id", 1);
  const id = await idEmpresa("MADEIREIRA REFLORESTAR EXEMPLO LTDA (DEMONSTRAÇÃO)");
  await entrar(page, `madeireira@${DOMINIO}`);
  await page.goto(`/e/${id}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Abrir o Catarinense Assist (suporte 24h)" }).click();
  const painel = page.getByTestId("painel-suporte");
  await expect(painel.getByTestId("perguntas-empresa")).toBeVisible();

  await painel.getByRole("button", { name: "Quanto tenho a receber?" }).click();
  const r = painel.getByTestId("resposta-dados").last();
  await expect(r).toContainText("Contas a receber");
  await expect(r).toContainText("Total em aberto");
  await expect(r).toContainText("Período:");
  await expect(r).toContainText("Fonte:");
  await expect(r).toContainText("Limitações:");
  await expect(r).toContainText("Sem IA");

  // Mais perguntas e o limite do Simples
  await painel.getByLabel("Sua dúvida").fill("Minha empresa está dando lucro?");
  await painel.getByLabel("Sua dúvida").press("Enter");
  await expect(painel.getByTestId("resposta-dados")).toHaveCount(2);
  await expect(painel.getByTestId("resposta-dados").last()).toContainText(/Resultado de/);
  await expect(painel.getByTestId("resposta-dados").last()).toContainText("não o balanço contábil");

  // O atalho leva à tela
  await painel.getByRole("link", { name: /Ir para: DRE/ }).click();
  await page.waitForURL(/\/financeiro\/relatorios\/dre/);
});

test("a busca do topo manda a pergunta para o Assist", async ({ page }) => {
  test.setTimeout(180_000);
  const id = await idEmpresa("MADEIREIRA REFLORESTAR EXEMPLO LTDA (DEMONSTRAÇÃO)");
  await entrar(page, `madeireira@${DOMINIO}`);
  await page.goto(`/e/${id}/documentos`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Buscar no portal" }).first().click();
  const campo = page.getByRole("combobox", { name: "O que você procura?" });
  await campo.fill("quanto faturei este mês");
  await expect(page.getByRole("option", { name: /Perguntar ao Assist/ })).toBeVisible();
  await campo.press("Enter");
  const painel = page.getByTestId("painel-suporte");
  await expect(painel.getByTestId("resposta-dados").last()).toContainText("Faturamento de");
});

test("quem não vê o financeiro recebe o aviso, sem números", async ({ page }) => {
  test.setTimeout(180_000);
  const id = await idEmpresa("PADARIA PAO DOURADO LTDA (DEMONSTRAÇÃO)");
  await entrar(page, `colaborador@${DOMINIO}`);
  await page.goto(`/e/${id}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Abrir o Catarinense Assist (suporte 24h)" }).click();
  const painel = page.getByTestId("painel-suporte");
  await painel.getByRole("button", { name: "Quanto tenho a receber?" }).click();
  const r = painel.getByTestId("resposta-dados").last();
  await expect(r).toContainText("Seu acesso não inclui o financeiro");
  await expect(r).not.toContainText("R$");
  await expect(painel.getByRole("link", { name: /Ir para: Contas a receber/ })).toHaveCount(0);

  // Documentos ele vê
  await painel.getByLabel("Sua dúvida").fill("Quais documentos faltam?");
  await painel.getByLabel("Sua dúvida").press("Enter");
  await expect(painel.getByTestId("resposta-dados")).toHaveCount(2);
  await expect(painel.getByTestId("resposta-dados").last()).toContainText("Fonte: Pendências do mês");
});
