import { test, expect, type Browser, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Imprimir / baixar a escala (dados fictícios da demonstração, Padaria Pão
 * Dourado): o menu oferece a escala do mês, uma folha por funcionário, quem
 * trabalha na semana (PDFs) e a planilha; quem não tem acesso às escalas da
 * empresa, ou é de outra empresa, não baixa nada.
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

async function entrar(browser: Browser, quem: string): Promise<Page> {
  const page = await (await browser.newContext({ locale: "pt-BR" })).newPage();
  await page.goto("/login");
  await page.fill('input[name="email"]', `${quem}@${DOMINIO}`);
  await page.fill('input[name="senha"]', SENHA);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => /^\/(aceite|e\/|escritorio|conta|painel)/.test(u.pathname), { timeout: 90_000 });
  if (page.url().includes("/aceite")) {
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/aceite"), { timeout: 90_000 });
  }
  return page;
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");

let empresaId = "";
let escalaId = "";
test.beforeAll(async () => {
  const { data: e } = await servico!.from("empresas").select("id").ilike("razao_social", "PADARIA PAO DOURADO%").single();
  empresaId = e!.id;
  const { data: s } = await servico!.from("escalas").select("id").eq("empresa_id", empresaId).eq("status", "publicada").limit(1).single();
  escalaId = s!.id;
});

test("menu Imprimir / baixar: PDFs do mês, por funcionário e da semana, e a planilha", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await entrar(browser, "cliente");
  await page.goto(`/e/${empresaId}/escalas/${escalaId}`);
  await page.getByRole("button", { name: /Imprimir \/ baixar/ }).click();
  for (const nome of ["Escala do mês", "Uma folha por funcionário", "Quem trabalha na semana", "Planilha (Excel)"]) {
    await expect(page.getByRole("menuitem", { name: new RegExp(nome.replace(/[()]/g, "\\$&")) })).toBeVisible();
  }
  const api = `/api/escalas/${empresaId}/${escalaId}`;
  for (const [formato, tipo, inicio] of [
    ["mes", "application/pdf", "%PDF"],
    ["funcionarios", "application/pdf", "%PDF"],
    ["semana", "application/pdf", "%PDF"],
    ["excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "PK"],
  ] as const) {
    const r = await page.request.get(`${api}?formato=${formato}`);
    expect(r.status(), formato).toBe(200);
    expect(r.headers()["content-type"]).toBe(tipo);
    expect((await r.body()).subarray(0, inicio.length).toString("latin1")).toBe(inicio);
  }
  expect((await page.request.get(`${api}?formato=outro`)).status()).toBe(400);
});

test("sem acesso às escalas ou de outra empresa: não baixa", async ({ browser }) => {
  test.setTimeout(180_000);
  const api = `/api/escalas/${empresaId}/${escalaId}?formato=mes`;
  const colab = await entrar(browser, "colaborador");
  expect((await colab.request.get(api)).status()).toBe(403);
  const outro = await entrar(browser, "cliente2");
  expect((await outro.request.get(api)).status()).toBe(403);
});
