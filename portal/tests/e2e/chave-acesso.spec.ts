import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Entrar com digital ou rosto (chave de acesso do provedor de login), com um
 * leitor simulado no navegador: cadastra o aparelho em Minha conta, sai, entra
 * só com a digital e depois remove a chave. Teste em simulador: num aparelho
 * físico o leitor real substitui o simulado.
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

async function entrarComSenha(page: Page, email: string) {
  await page.goto("/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="senha"]', SENHA);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => /^\/(aceite|e\/|escritorio|conta)/.test(u.pathname), { timeout: 90_000 });
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");

test("cadastra a digital, entra sem senha e remove a chave", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "O leitor simulado só existe no Chromium.");
  test.setTimeout(240_000);
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });

  await entrarComSenha(page, `madeireira@${DOMINIO}`);
  await page.goto("/conta#digital");
  const cartao = page.getByTestId("chave-acesso");
  await expect(cartao).toContainText("Entre sem digitar a senha");
  await cartao.getByRole("button", { name: "Cadastrar este aparelho" }).click();
  await expect(page.getByText("Pronto: na próxima entrada")).toBeVisible();
  await expect(cartao.getByRole("list", { name: "Chaves de acesso cadastradas" }).getByRole("listitem")).toHaveCount(1);

  // Sai (apaga a sessão) e entra só com a digital
  await context.clearCookies();
  await page.goto("/login");
  await page.getByRole("button", { name: "Entrar com digital ou rosto" }).click();
  await page.waitForURL((u) => /^\/(aceite|e\/|escritorio|conta)/.test(u.pathname), { timeout: 90_000 });
  await expect(page.getByRole("button", { name: "Abrir o Catarinense Assist (suporte 24h)" })).toBeVisible();

  // Remove a chave: o aparelho volta a entrar só com a senha
  await page.goto("/conta#digital");
  await page.getByRole("button", { name: /Remover a chave/ }).click();
  await expect(page.getByText("Chave removida")).toBeVisible();
  await expect(page.getByTestId("chave-acesso")).toContainText("Nenhum aparelho cadastrado ainda.");
});
