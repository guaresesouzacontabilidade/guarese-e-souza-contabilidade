import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Alertas personalizados: o dono liga o alerta de contas a pagar, vê a prévia
 * do que seria avisado hoje e a rotina manda o aviso para o sino (uma vez só).
 * Quem não vê o financeiro só tem os alertas de guias e documentos.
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

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const somarDias = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

test("o dono liga um alerta, vê a prévia e recebe o aviso uma vez", async ({ page }) => {
  test.setTimeout(240_000);
  const { data: emp } = await servico!.from("empresas").select("id").eq("razao_social", "MADEIREIRA REFLORESTAR EXEMPLO LTDA (DEMONSTRAÇÃO)").single();
  const empresa = emp!.id as string;
  const { data: dono } = await servico!.from("perfis").select("id").eq("email", `madeireira@${DOMINIO}`).single();
  await servico!.from("alertas_pessoais").delete().eq("user_id", dono!.id).eq("empresa_id", empresa);
  await servico!.from("notificacoes").delete().eq("user_id", dono!.id).eq("tipo", "alerta_pessoal");

  // Uma conta a pagar que vence daqui a 4 dias
  const marca = `Alerta teste ${Date.now()}`;
  const { data: cat } = await servico!.from("categorias_financeiras").select("id").eq("empresa_id", empresa).eq("codigo", "4.04").single();
  const { data: lanc, error } = await servico!
    .from("lancamentos")
    .insert({ empresa_id: empresa, tipo: "pagar", descricao: marca, categoria_id: cat!.id, data_competencia: hoje(), data_vencimento: somarDias(hoje(), 4), valor_previsto: 321.5, status_revisao: "confirmado" })
    .select("id")
    .single();
  expect(error).toBeNull();

  try {
    await entrar(page, `madeireira@${DOMINIO}`);
    await page.goto(`/e/${empresa}/alertas`);
    await expect(page.getByRole("heading", { name: "Meus alertas" })).toBeVisible();
    const linha = page.locator("#alerta-conta_pagar");
    await linha.getByRole("checkbox").first().check();
    await linha.getByLabel("Avisar quantos dias antes").fill("4");
    await linha.getByRole("button", { name: /Salvar o alerta Conta a pagar vencendo/ }).click();
    await expect(page.getByText("Alerta “Conta a pagar vencendo” ligado.")).toBeVisible();

    // A prévia mostra o que seria avisado hoje
    await expect(page.getByTestId("previa-alertas")).toContainText(marca);

    // A rotina diária manda o aviso para o sino, e não repete no mesmo dia
    const r1 = await servico!.rpc("rotina_alertas_pessoais");
    expect((r1.data as { avisos: number }).avisos).toBeGreaterThanOrEqual(1);
    const r2 = await servico!.rpc("rotina_alertas_pessoais");
    expect((r2.data as { avisos: number }).avisos).toBe(0);
    const { count } = await servico!.from("notificacoes").select("id", { count: "exact", head: true }).eq("user_id", dono!.id).eq("tipo", "alerta_pessoal");
    expect(count).toBe(1);

    await page.reload();
    await expect(page.locator("#alerta-conta_pagar").locator("xpath=..")).toContainText("Último aviso em");
  } finally {
    await servico!.from("lancamentos").delete().eq("id", lanc!.id);
    await servico!.from("alertas_pessoais").delete().eq("user_id", dono!.id).eq("empresa_id", empresa);
    await servico!.from("notificacoes").delete().eq("user_id", dono!.id).eq("tipo", "alerta_pessoal");
  }
});

test("quem não vê o financeiro só configura guias e documentos", async ({ page }) => {
  test.setTimeout(180_000);
  const { data: emp } = await servico!.from("empresas").select("id").eq("razao_social", "PADARIA PAO DOURADO LTDA (DEMONSTRAÇÃO)").single();
  await entrar(page, `colaborador@${DOMINIO}`);
  await page.goto(`/e/${emp!.id}/alertas`);
  await expect(page.locator("#alerta-guia_vencendo")).toBeVisible();
  await expect(page.locator("#alerta-documento_pendente")).toBeVisible();
  await expect(page.locator("#alerta-conta_pagar")).toHaveCount(0);
  await expect(page.locator("#alerta-saldo_baixo")).toHaveCount(0);
  await expect(page.getByText("Alguns alertas não aparecem")).toBeVisible();
});
