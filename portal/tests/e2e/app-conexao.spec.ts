import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Aplicativo em conexão instável: o aviso de "sem conexão" aparece e some
 * quando a internet volta; o texto da resposta fica guardado no aparelho e
 * volta depois de recarregar; enviar sem internet não perde o texto; o
 * manifesto e a página "Sem conexão" estão publicados.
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

test("manifesto do aplicativo e página sem conexão publicados", async ({ request }) => {
  const m = await request.get("/manifest.webmanifest");
  expect(m.ok()).toBeTruthy();
  const manifesto = await m.json();
  expect(manifesto.display).toBe("standalone");
  expect(manifesto.start_url).toBe("/painel?origem=app");
  expect(manifesto.shortcuts.length).toBeGreaterThan(0);
  const off = await request.get("/offline.html");
  expect(off.ok()).toBeTruthy();
  expect(await off.text()).toContain("Sem conexão com a internet");
  const sw = await request.get("/sw.js");
  expect(await sw.text()).toContain("offline.html");
});

test("sem internet: aviso, rascunho guardado e envio que não se perde", async ({ page, context }) => {
  test.setTimeout(180_000);
  const { data: emp } = await servico!.from("empresas").select("id").eq("razao_social", "MADEIREIRA REFLORESTAR EXEMPLO LTDA (DEMONSTRAÇÃO)").single();
  const empresa = emp!.id as string;
  await entrar(page, `madeireira@${DOMINIO}`);
  // Abre uma conversa nova para o teste
  const assunto = `Teste de conexão ${Date.now()}`;
  await page.goto(`/e/${empresa}/mensagens?nova=1&assunto=${encodeURIComponent(assunto)}`);
  await page.getByLabel("Mensagem").fill("Primeira mensagem do teste.");
  await page.getByRole("button", { name: "Enviar" }).click();
  await page.waitForURL(/\/mensagens\/[0-9a-f-]{36}/);
  const conv = { id: page.url().split("/mensagens/")[1].split(/[?#]/)[0] };
  await page.waitForLoadState("networkidle");

  const texto = `Rascunho guardado ${Date.now()}`;
  const campo = page.getByLabel("Sua resposta");
  await campo.fill(texto);
  await page.waitForTimeout(600);

  // A internet cai
  await context.setOffline(true);
  await expect(page.getByTestId("aviso-app")).toContainText("Sem conexão");
  // Enviar sem internet não apaga o texto
  await page.getByRole("button", { name: /Enviar/ }).last().click();
  await expect(page.getByText(/Sem conexão com o portal agora/).first()).toBeVisible();
  await expect(campo).toHaveValue(texto);

  // Volta a internet
  await context.setOffline(false);
  await expect(page.getByTestId("aviso-app")).toContainText("A conexão voltou");

  // Recarregar a página traz o rascunho de volta
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByLabel("Sua resposta")).toHaveValue(texto);
  await expect(page.getByText("Recuperamos o texto que você tinha começado neste aparelho.")).toBeVisible();

  // Enviar agora funciona, uma vez só, e limpa o rascunho
  await page.getByRole("button", { name: /Enviar/ }).last().click();
  await expect(page.getByRole("list", { name: "Mensagens" }).getByText(texto)).toBeVisible();
  const { count } = await servico!.from("mensagens").select("id", { count: "exact", head: true }).eq("conversa_id", conv.id).eq("corpo", texto);
  expect(count).toBe(1);
  await page.reload();
  await expect(page.getByLabel("Sua resposta")).toHaveValue("");
  await servico!.from("conversas").delete().eq("id", conv.id);
});
