import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Pendências do celular e do tablet: a conversa com o Assist fica em cada
 * empresa (não passa de uma para outra), compromissos próprios no calendário
 * (girar o tablet no meio do formulário não perde o que foi digitado),
 * conversa lado a lado no computador, área trabalhista em "Minha empresa"
 * com dúvida direto no setor e foto do documento com o seletor de arquivos
 * quando a câmera não está liberada.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const MADEIREIRA = "MADEIREIRA REFLORESTAR EXEMPLO LTDA (DEMONSTRAÇÃO)";
const PADARIA = "PADARIA PAO DOURADO LTDA (DEMONSTRAÇÃO)";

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

async function abrirAssist(page: Page) {
  await page.getByRole("button", { name: "Abrir o Catarinense Assist (suporte 24h)" }).click();
  return page.getByTestId("painel-suporte");
}

test("a conversa com o Assist fica em cada empresa", async ({ page }) => {
  test.setTimeout(240_000);
  await servico!.from("escritorio_ia").update({ suporte_ativo: false }).eq("id", 1);
  const madeireira = await idEmpresa(MADEIREIRA);
  const padaria = await idEmpresa(PADARIA);
  await entrar(page, `contador@${DOMINIO}`);

  await page.goto(`/e/${madeireira}`);
  await page.waitForLoadState("networkidle");
  let painel = await abrirAssist(page);
  await painel.getByRole("button", { name: "Quanto tenho a receber?" }).click();
  await expect(painel.getByTestId("resposta-dados")).toHaveCount(1);
  await page.keyboard.press("Escape");

  // Na outra empresa a conversa começa do zero (nada da Madeireira aparece)
  await page.goto(`/e/${padaria}`);
  await page.waitForLoadState("networkidle");
  painel = await abrirAssist(page);
  await expect(painel.getByTestId("perguntas-empresa")).toBeVisible();
  await expect(painel.getByTestId("resposta-dados")).toHaveCount(0);
  await page.keyboard.press("Escape");

  // De volta à Madeireira, a conversa dela continua lá
  await page.goto(`/e/${madeireira}`);
  await page.waitForLoadState("networkidle");
  painel = await abrirAssist(page);
  await expect(painel.getByTestId("resposta-dados")).toHaveCount(1);
});

test.describe("tablet", () => {
  test.use({ viewport: { width: 820, height: 1180 }, hasTouch: true });

  test("compromisso: girar o tablet não perde o que foi digitado; só quem anotou vê", async ({ page }) => {
    test.setTimeout(240_000);
    const padaria = await idEmpresa(PADARIA);
    await servico!.from("compromissos").delete().like("titulo", "%(teste)");
    await entrar(page, `cliente@${DOMINIO}`);
    await page.goto(`/e/${padaria}/calendario`);
    await page.waitForLoadState("networkidle");

    await page.getByRole("button", { name: "Novo compromisso" }).click();
    const dialogo = page.getByRole("dialog", { name: "Novo compromisso" });
    await dialogo.getByLabel(/^Compromisso/).fill("Reunião com o banco (teste)");
    await dialogo.getByLabel("Hora (opcional)").fill("10:30");

    // Gira o tablet (retrato → paisagem) no meio do formulário
    await page.setViewportSize({ width: 1180, height: 820 });
    await expect(dialogo).toBeVisible();
    await expect(dialogo.getByLabel(/^Compromisso/)).toHaveValue("Reunião com o banco (teste)");
    await expect(dialogo.getByLabel("Hora (opcional)")).toHaveValue("10:30");

    await dialogo.getByRole("button", { name: "Anotar" }).click();
    await expect(dialogo).toBeHidden();
    const hoje = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
    await page.getByRole("button", { name: new RegExp(`^${hoje}: \\d+ compromisso`) }).first().click();
    const linha = page.getByRole("dialog").locator("li", { hasText: "Reunião com o banco (teste)" });
    await expect(linha).toBeVisible();
    await expect(linha).toContainText("10:30");

    // Outra pessoa da mesma empresa não vê
    const { count } = await servico!.from("compromissos").select("id", { count: "exact", head: true }).like("titulo", "%(teste)");
    expect(count).toBe(1);
    await page.context().clearCookies();
    await entrar(page, `colaborador@${DOMINIO}`);
    await page.goto(`/e/${padaria}/calendario`);
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("Reunião com o banco (teste)")).toHaveCount(0);

    // Quem anotou apaga
    await page.context().clearCookies();
    await entrar(page, `cliente@${DOMINIO}`);
    await page.goto(`/e/${padaria}/calendario`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: new RegExp(`^${hoje}: \\d+ compromisso`) }).first().click();
    await page.getByRole("dialog").locator("li", { hasText: "Reunião com o banco (teste)" }).getByRole("button", { name: "Apagar o compromisso" }).click();
    await expect(page.getByText("Reunião com o banco (teste)")).toHaveCount(0);
    const { count: depois } = await servico!.from("compromissos").select("id", { count: "exact", head: true }).like("titulo", "%(teste)");
    expect(depois).toBe(0);
  });
});

test("conversa lado a lado no computador; no celular, só a conversa", async ({ page }) => {
  test.setTimeout(180_000);
  const padaria = await idEmpresa(PADARIA);
  const { data: conversas } = await servico!.from("conversas").select("id").eq("empresa_id", padaria).order("updated_at", { ascending: false }).limit(1);
  const conversa = conversas![0].id as string;
  await entrar(page, `cliente@${DOMINIO}`);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/e/${padaria}/mensagens/${conversa}`);
  await page.waitForLoadState("networkidle");
  const lista = page.getByRole("complementary", { name: "Outras conversas" });
  await expect(lista).toBeVisible();
  await expect(lista.locator('a[aria-current="page"]')).toHaveCount(1);
  expect(await lista.getByRole("link").count()).toBeGreaterThan(1);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(lista).toBeHidden();
});

test("Minha empresa mostra a área trabalhista e a dúvida vai para o setor certo", async ({ page }) => {
  test.setTimeout(180_000);
  const padaria = await idEmpresa(PADARIA);
  await entrar(page, `cliente@${DOMINIO}`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/e/${padaria}/minha-empresa`);
  await page.waitForLoadState("networkidle");
  const area = page.getByTestId("area-minha-empresa").filter({ has: page.getByRole("heading", { name: "Departamento pessoal", exact: true }) });
  await expect(area).toContainText(/FGTS|INSS/);
  const duvida = area.getByRole("link", { name: "Tenho uma dúvida" });
  await expect(duvida).toHaveAttribute("href", /setor=pessoal/);
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra).toBeLessThanOrEqual(0);
});

test.describe("celular sem câmera liberada", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, permissions: [] });

  test("a foto do documento usa o seletor do aparelho; dá para escolher arquivo", async ({ page }) => {
    test.setTimeout(180_000);
    const padaria = await idEmpresa(PADARIA);
    await entrar(page, `cliente@${DOMINIO}`);
    await page.goto(`/e/${padaria}/enviar`);
    await page.waitForLoadState("networkidle");
    // A câmera é o seletor do próprio aparelho (sem pedir permissão ao navegador)
    const camera = page.getByLabel("Tirar foto do documento");
    await expect(camera).toHaveAttribute("capture", "environment");
    await camera.setInputFiles({ name: "nota.jpg", mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]) });
    await expect(page.getByText(/^foto-\d{8}-\d{6}\.jpg$/).first()).toBeVisible();
    await expect(page.getByText("Escolher arquivos")).toBeVisible();
  });
});
