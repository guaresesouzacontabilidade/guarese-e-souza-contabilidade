import { test, expect } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Mapa da carteira: o painel da etapa mostra o que falta, o que chegou e o
 * histórico; a equipe dá um documento pedido como recebido (com justificativa)
 * sem sair do mapa; os títulos das etapas ficam fixos ao rolar.
 */
const SENHA = process.env.DEMO_SENHA ?? "Demo-Teste-2026!";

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
const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");

test("painel da etapa: o que falta, histórico e dar como recebido", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await page.fill('input[name="email"]', "contador@demo.guareses.test");
  await page.fill('input[name="senha"]', SENHA);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => /^\/(e\/|escritorio)/.test(u.pathname), { timeout: 90_000 });
  await page.goto("/escritorio/mapa");
  const tabela = page.getByTestId("mapa-tabela");
  await expect(tabela).toBeVisible();
  // A linha das etapas fica no alto ao rolar a tabela
  await tabela.evaluate((el) => el.scrollTo({ top: 400 }));
  const cabecalho = tabela.locator("div.grid").first();
  const topo = await tabela.boundingBox();
  const cab = await cabecalho.boundingBox();
  expect(Math.abs((cab?.y ?? 0) - (topo?.y ?? 0))).toBeLessThan(4);
  await tabela.evaluate((el) => el.scrollTo({ top: 0 }));

  // Abre a etapa "Documentos do cliente" de uma empresa com pendências
  const celula = tabela.getByRole("button", { name: /Documentos do cliente: (Atrasado|Em andamento|A fazer|Perto)/ }).first();
  await celula.click();
  const detalhes = page.getByTestId("detalhes-etapa");
  await expect(detalhes).toContainText("O QUE FALTA");
  await expect(detalhes).toContainText("HISTÓRICO");

  const primeiro = detalhes.locator("li").first();
  const titulo = (await primeiro.locator("span.font-medium, a.font-medium").first().innerText()).trim();
  const antes = (await primeiro.innerText()).includes("correção pedida") ? "correcao" : "pendente";
  const inicio = new Date(Date.now() - 2000).toISOString();
  let concluido: string | null = null;
  try {
    await primeiro.getByRole("button", { name: "Recebido" }).click();
    await primeiro.getByLabel(`Justificativa para ${titulo}`).fill("Recebido por e-mail (teste)");
    await primeiro.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.getByText("Documento dado como recebido.")).toBeVisible();
    await expect
      .poll(async () => {
        const { data } = await servico!.from("checklist_itens").select("id").eq("titulo", titulo).eq("status", "concluido").gte("status_atualizado_em", inicio).limit(1);
        concluido = data?.[0]?.id ?? null;
        return concluido;
      })
      .not.toBeNull();
  } finally {
    // Desfaz pelo texto do teste (mesmo se a conferência de cima falhar)
    await servico!
      .from("checklist_itens")
      .update({ status: antes, conclusao_manual: false, concluido_por: null, concluido_em: null, conclusao_observacao: null })
      .eq("conclusao_observacao", "Recebido por e-mail (teste)");
    void concluido;
  }
});
