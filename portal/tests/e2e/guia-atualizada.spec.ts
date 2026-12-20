import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Guia vencida: o cliente vê o valor atualizado (estimativa com multa e juros)
 * e pede a guia nova; o escritório vê o pedido, o Integra Contador
 * desconectado e troca pela guia nova publicada; a vencida sai da agenda.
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
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");
test.describe.configure({ mode: "serial" });

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const dias = (n: number) => new Date(Date.parse(`${hoje()}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

let empresa = "";
let velha = "";
let nova = "";
let solicitacao = "";
let originais: { id: string; titulo: string | null; vencimento: string | null; valor: number | null }[] = [];

test.beforeAll(async () => {
  const { data: emp } = await servico!.from("empresas").select("id").eq("razao_social", "PADARIA PAO DOURADO LTDA (DEMONSTRAÇÃO)").single();
  empresa = emp!.id;
  // Usa duas guias da demonstração: uma vencida (vira "velha") e outra publicada (vira a "nova")
  const { data: guias } = await servico!
    .from("documentos")
    .select("id, titulo, vencimento, valor")
    .eq("empresa_id", empresa)
    .eq("categoria_codigo", "esc_guia")
    .not("publicado_em", "is", null)
    .is("excluido_em", null)
    .order("created_at");
  const [a, b] = guias!;
  originais = [a, b].map((g) => ({ id: g.id, titulo: g.titulo, vencimento: g.vencimento, valor: g.valor }));
  velha = a.id;
  nova = b.id;
  await servico!.from("guia_pagamentos").delete().in("guia_documento_id", [velha, nova]);
  await servico!.from("guia_substituicoes").delete().in("guia_antiga_id", [velha, nova]);
  await servico!.from("documentos").update({ titulo: "DAS — Simples Nacional — 09/2026 (teste)", vencimento: dias(-40), valor: 1000 }).eq("id", velha);
  await servico!.from("documentos").update({ titulo: "DAS — Simples Nacional — 09/2026 (teste, atualizado)", vencimento: dias(3), valor: 1250 }).eq("id", nova);
});

test.afterAll(async () => {
  if (solicitacao) await servico!.from("solicitacoes").delete().eq("id", solicitacao);
  await servico!.from("guia_substituicoes").delete().eq("guia_antiga_id", velha);
  for (const o of originais) await servico!.from("documentos").update({ titulo: o.titulo, vencimento: o.vencimento, valor: o.valor }).eq("id", o.id);
});

test("o cliente vê o valor atualizado e pede a guia nova", async ({ page }) => {
  test.setTimeout(180_000);
  await entrar(page, `cliente@${DOMINIO}`);
  await page.goto(`/e/${empresa}/agenda?mes=${dias(-40).slice(0, 7)}`);
  const linha = page.locator("li", { hasText: "09/2026 (teste)" }).first();
  await expect(linha.getByTestId("estimativa-guia")).toContainText("Para pagar em");
  await expect(linha.getByTestId("estimativa-guia")).toContainText("(estimativa)");
  await linha.getByRole("button", { name: "Pedir guia atualizada" }).click();
  await page.waitForURL(/\/solicitacoes\/[0-9a-f-]{36}/);
  solicitacao = page.url().split("/solicitacoes/")[1].split(/[?#]/)[0];
  const cartao = page.getByTestId("guia-da-solicitacao");
  await expect(cartao).toContainText("09/2026 (teste)");
  await expect(cartao).toContainText("Como calculamos");
  await expect(page.getByRole("list", { name: "Etapas do serviço" })).toContainText("Guia nova publicada");
});

test("o escritório troca pela guia nova e a vencida sai da agenda", async ({ page }) => {
  test.setTimeout(180_000);
  await entrar(page, `contador@${DOMINIO}`);
  await page.goto(`/e/${empresa}/solicitacoes/${solicitacao}`);
  const cartao = page.getByTestId("guia-da-solicitacao");
  await expect(cartao).toContainText("Desconectado");
  await cartao.getByLabel("Guia nova (já publicada)").selectOption(nova);
  await cartao.getByRole("button", { name: "Trocar pela guia escolhida" }).click();
  await expect(page.getByText("Guia trocada.")).toBeVisible();
  await expect(cartao).toContainText("Guia nova publicada");
  const { data: s } = await servico!.from("solicitacoes").select("status").eq("id", solicitacao).single();
  expect(s!.status).toBe("concluida");
  // Na agenda do mês: a guia nova aparece e a vencida sumiu (nem nas atrasadas)
  await page.goto(`/e/${empresa}/agenda?mes=${dias(3).slice(0, 7)}`);
  await expect(page.getByText("09/2026 (teste, atualizado)").first()).toBeVisible();
  await expect(page.locator("li", { hasText: "09/2026 (teste)" }).filter({ hasNotText: "atualizado" })).toHaveCount(0);
});
