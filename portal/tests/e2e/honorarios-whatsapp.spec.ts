import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cobrança pelo WhatsApp do escritório com um clique (dados fictícios da
 * demonstração, na Padaria): a cobrança enviada aparece em "Mandar pelo
 * WhatsApp" com o link do WhatsApp para o número da ficha, com o valor, o Pix
 * copia e cola e o link de pagamento; ao clicar, o envio fica anotado e a
 * cobrança sai da lista. O WhatsApp de verdade não é aberto (o link é
 * interceptado no navegador de teste).
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";
const DOMINIO = "demo.guareses.test";
const PADARIA = "11222333000181";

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

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");

let empresaId = "";
let configAntes: Record<string, unknown> | null = null;

async function limpar() {
  const { data: cobs } = await servico!.from("honorarios_cobrancas").select("id").eq("empresa_id", empresaId);
  const ids = (cobs ?? []).map((c) => c.id);
  if (ids.length) {
    await servico!.from("escritorio_lancamentos").delete().in("cobranca_id", ids);
    await servico!.from("honorarios_cobrancas").delete().in("id", ids);
  }
  await servico!.from("honorarios_fichas").delete().eq("empresa_id", empresaId);
  await servico!.from("honorarios_geracoes").delete().gte("competencia", "2000-01-01");
}

test.beforeAll(async () => {
  const { data } = await servico!.from("empresas").select("id").eq("documento", PADARIA).single();
  empresaId = data!.id;
  const { data: cfg } = await servico!.from("honorarios_config").select("*").eq("id", 1).single();
  configAntes = cfg;
  await servico!
    .from("honorarios_config")
    .update({ recibo_publicar: false, geracao_automatica: false, pix_tipo: "cnpj", pix_chave: "62935399000150", pix_nome: "ESCRITORIO DEMONSTRACAO", pix_cidade: "PORTO NACIONAL" })
    .eq("id", 1);
  await limpar();
});

test.afterAll(async () => {
  await limpar();
  if (configAntes) {
    const resto: Record<string, unknown> = { ...configAntes };
    delete resto.id;
    delete resto.updated_at;
    await servico!.from("honorarios_config").update(resto).eq("id", 1);
  }
});

test("cobrança enviada vai para a lista do WhatsApp e sai depois do clique", async ({ page, context }) => {
  test.setTimeout(300_000);
  // O link do WhatsApp não sai do navegador de teste
  await context.route("https://wa.me/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p>WhatsApp (teste)</p>" }));
  await entrar(page, `admin@${DOMINIO}`);

  // Ficha da Padaria com o WhatsApp do contato
  await page.goto(`/escritorio/honorarios/fichas/${empresaId}`);
  await page.getByLabel("Honorário mensal").fill("850,00");
  await page.getByLabel("Dia do vencimento").selectOption("10");
  await page.getByLabel("Nome do contato").fill("Maria (financeiro)");
  await page.getByRole("textbox", { name: "WhatsApp" }).fill("(63) 99999-0000");
  await page.getByRole("button", { name: "Salvar ficha" }).click();
  await expect(page).toHaveURL(/\/escritorio\/honorarios\/fichas\?salvo=/, { timeout: 30_000 });

  // Gera e envia a cobrança do mês (vencimento daqui a 5 dias)
  await page.goto("/escritorio/honorarios");
  await page.getByRole("button", { name: "Gerar cobranças do mês" }).click();
  await expect(page.getByText(/1 cobrança\(s\) gerada\(s\)/).first()).toBeVisible({ timeout: 30_000 });
  const futuro = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  await servico!.from("honorarios_cobrancas").update({ vencimento: futuro }).eq("empresa_id", empresaId).eq("situacao", "rascunho");
  await page.goto("/escritorio/honorarios/cobrancas?situacao=rascunho");
  await page.getByRole("button", { name: "Enviar aos clientes" }).click();
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect(page.getByText("1 cobrança(s) enviada(s) aos clientes.").first()).toBeVisible({ timeout: 30_000 });

  // No painel, o atalho mostra 1 para mandar
  await page.goto("/escritorio/honorarios");
  await expect(page.getByRole("link", { name: "Mandar pelo WhatsApp (1)" })).toBeVisible();

  // Lista do dia: o link abre a conversa do número da ficha com a mensagem pronta
  await page.getByRole("link", { name: "Mandar pelo WhatsApp (1)" }).click();
  await expect(page.getByRole("heading", { name: "Mandar pelo WhatsApp" })).toBeVisible();
  const linha = page.locator("tr", { hasText: /PADARIA|Padaria/ });
  await expect(linha).toContainText("Cobrança nova");
  await expect(linha).toContainText("R$ 850,00");
  await expect(linha).toContainText("(63) 99999-0000");
  const botao = linha.getByRole("link", { name: "WhatsApp" });
  const href = (await botao.getAttribute("href"))!;
  expect(href.startsWith("https://wa.me/5563999990000?text=")).toBe(true);
  const texto = decodeURIComponent(href.split("?text=")[1]);
  expect(texto).toContain("Olá, Maria (financeiro)!");
  expect(texto).toContain("R$ 850,00");
  expect(texto).toContain("*Pix copia e cola:*\n000201");
  expect(texto).toContain("0014br.gov.bcb.pix011462935399000150");
  expect(texto).toMatch(/Ver a cobrança e pagar: https?:\/\/[^ ]+\/pagar\/[0-9a-f]{32}/);

  // Clique: abre o WhatsApp (interceptado), anota o envio e a cobrança sai da lista
  const [aba] = await Promise.all([context.waitForEvent("page"), botao.click()]);
  await aba.close();
  await expect(page.getByText("Envio anotado.").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Nada para mandar hoje")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Cobrança nova · R\$ 850,00 · \(63\) 99999-0000/)).toBeVisible();

  // Na cobrança: o envio aparece no histórico, com quem mandou, e dá para mandar de novo
  const { data: cob } = await servico!.from("honorarios_cobrancas").select("id").eq("empresa_id", empresaId).single();
  const { data: envios } = await servico!.from("honorarios_whatsapp_envios").select("etapa, numero, valor").eq("cobranca_id", cob!.id);
  expect(envios).toEqual([{ etapa: "emissao", numero: "5563999990000", valor: 850 }]);
  await page.goto(`/escritorio/honorarios/cobrancas/${cob!.id}`);
  await expect(page.getByText("Pelo WhatsApp do escritório")).toBeVisible();
  await expect(page.getByText(/aberto por/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Mandar pelo WhatsApp" })).toBeVisible();
});
