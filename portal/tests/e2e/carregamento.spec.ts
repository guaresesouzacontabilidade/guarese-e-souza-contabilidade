import { test, expect, type Page, type CDPSession } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Agilidade: ao clicar no menu, o desenho da página (esqueleto) aparece na
 * hora, mesmo com a internet lenta, e o que fica em volta (menu, nome da
 * empresa) continua na tela; no submenu de uma seção, o conteúdo fica
 * esmaecido e o submenu continua visível. Dados fictícios da demonstração.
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
  await page.waitForURL((u) => /^\/(aceite|e\/|escritorio|conta|painel)/.test(u.pathname), { timeout: 90_000 });
  await page.waitForLoadState("load");
  if (page.url().includes("/aceite")) {
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/aceite"), { timeout: 90_000 });
  }
}

/** Internet lenta: cada resposta do servidor demora 2 segundos a mais. */
async function internetLenta(cdp: CDPSession, lenta: boolean) {
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: lenta ? 2000 : 0, downloadThroughput: -1, uploadThroughput: -1 });
}

const MENU = 'nav[aria-label="Menu principal"]';

async function clicarComInternetLenta(page: Page, cdp: CDPSession, de: string, link: string) {
  await internetLenta(cdp, false);
  await page.goto(de);
  await page.waitForLoadState("networkidle").catch(() => {});
  await internetLenta(cdp, true);
  await page.locator(link).first().click();
}

async function esperarPagina(page: Page, cdp: CDPSession, para: string) {
  await page.waitForURL((u) => u.pathname === para, { timeout: 30_000 });
  await expect(page.getByTestId("carregando-pagina")).toHaveCount(0, { timeout: 30_000 });
  await internetLenta(cdp, false);
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");

test("ao clicar no menu, o desenho da página aparece na hora, mesmo com a internet lenta", async ({ page }) => {
  test.setTimeout(240_000);
  const { data: empresa } = await servico!.from("empresas").select("id").eq("razao_social", MADEIREIRA).single();
  const base = `/e/${empresa!.id}`;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await entrar(page, `contador@${DOMINIO}`);

  const esqueleto = page.getByTestId("carregando-pagina");

  // Escritório, pelo menu lateral: dos documentos recebidos para as pendências
  await clicarComInternetLenta(page, cdp, "/escritorio/documentos", `${MENU} a[href="/escritorio/pendencias"]`);
  // O esqueleto aparece bem antes da resposta do servidor (2 s), com o menu na tela
  await expect(esqueleto).toBeVisible({ timeout: 1_000 });
  await expect(page.locator(MENU)).toBeVisible();
  await esperarPagina(page, cdp, "/escritorio/pendencias");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // Submenu das obrigações: o conteúdo fica esmaecido e o submenu continua na tela
  await clicarComInternetLenta(page, cdp, "/escritorio/obrigacoes", 'nav[aria-label="Seções"] a[href="/escritorio/obrigacoes/tarefas"]');
  await expect(page.locator('#conteudo [aria-busy="true"]')).toBeVisible({ timeout: 1_000 });
  await expect(page.locator('nav[aria-label="Seções"] a[href="/escritorio/obrigacoes/agenda"]')).toBeVisible();
  await expect(esqueleto).toHaveCount(0);
  await esperarPagina(page, cdp, "/escritorio/obrigacoes/tarefas");
  await expect(page.locator('#conteudo [aria-busy="true"]')).toHaveCount(0);

  // Dentro da empresa: o nome da empresa continua na tela
  await clicarComInternetLenta(page, cdp, `${base}/financeiro`, `${MENU} a[href="${base}/financeiro/pagar"]`);
  await expect(esqueleto).toBeVisible({ timeout: 1_000 });
  await expect(page.getByText("MADEIREIRA REFLORESTAR").first()).toBeVisible();
  await esperarPagina(page, cdp, `${base}/financeiro/pagar`);

  await clicarComInternetLenta(page, cdp, `${base}/loja/vendas`, `${MENU} a[href="${base}/loja/produtos"]`);
  await expect(esqueleto).toBeVisible({ timeout: 1_000 });
  await esperarPagina(page, cdp, `${base}/loja/produtos`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
