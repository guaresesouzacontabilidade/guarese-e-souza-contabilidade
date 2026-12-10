import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Escritório de advocacia (dados fictícios da demonstração, Martins & Prado):
 *  - a sócia abre o processo, faz a procuração pelo modelo (sai preenchida com
 *    a qualificação do cliente e a OAB), completa a pendência destacada, salva
 *    (versão 2), marca como final e baixa o PDF timbrado e o Word;
 *  - sigilo: o associado não vê o processo em que não atua (nem pelo endereço,
 *    nem pelo arquivo) e a equipe do escritório de contabilidade não lê
 *    processos nem documentos, só as configurações.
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
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 90_000 });
  await page.waitForLoadState("networkidle");
  if (page.url().includes("/aceite")) {
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/aceite"), { timeout: 90_000 });
  }
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");

let empresaId = "";
const TITULO = `Procuração E2E ${Date.now().toString(36)}`;

test.beforeAll(async () => {
  const { data } = await servico!.from("empresas").select("id").ilike("razao_social", "MARTINS E PRADO%").single();
  empresaId = data!.id;
});

// Documento final não se apaga pelo portal: o de teste sai direto pelo banco
test.afterAll(async () => {
  if (empresaId) await servico!.from("adv_documentos").delete().eq("empresa_id", empresaId).like("titulo", "Procuração E2E %");
});

test("sócia faz a procuração pelo modelo, completa a pendência, marca como final e baixa PDF e Word", async ({ page }) => {
  test.setTimeout(180_000);
  const base = `/e/${empresaId}/advocacia`;
  await entrar(page, `advocacia@${DOMINIO}`);
  await page.goto(`${base}/processos`);
  await expect(page.getByText("Execução de título extrajudicial — duplicatas não pagas")).toBeVisible();
  await page.locator("tr", { hasText: "atraso na entrega do imóvel" }).getByTestId("link-processo").click();
  await page.waitForURL(/\/advocacia\/processos\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  await expect(page.getByTestId("andamentos")).toContainText("Audiência de conciliação");
  await page.getByRole("link", { name: "Nova peça" }).click();
  await page.waitForURL(/\/advocacia\/documentos\/novo\?cliente=.*&processo=/, { timeout: 30_000 });

  await page.getByLabel("Procurar modelo").fill("procuração");
  await page.getByRole("radio").filter({ hasText: "Procuração (ad judicia et extra)" }).filter({ hasNotText: "do escritório" }).click();
  await page.getByLabel("Título (opcional)").fill(TITULO);
  await page.getByRole("button", { name: "Criar documento preenchido" }).click();
  await page.waitForURL(/\/advocacia\/documentos\/[0-9a-f-]{36}$/, { timeout: 30_000 });
  const documentoId = page.url().split("/").pop()!;

  // Preenchido: qualificação do cliente e do advogado; a finalidade fica destacada
  const previa = page.getByTestId("previa-documento");
  await expect(previa).toContainText("OUTORGANTE: ROBERTO ALMEIDA FONSECA (FICTÍCIO), brasileiro, casado");
  await expect(previa).toContainText("advogada inscrita na OAB/TO nº 99.901");
  await expect(page.getByTestId("pendencias")).toContainText("DESCREVER A FINALIDADE");
  await expect(page.getByRole("button", { name: "Marcar como final" })).toBeDisabled();

  const texto = page.getByLabel("Texto do documento");
  const atual = await texto.inputValue();
  await texto.fill(atual.replace("[DESCREVER A FINALIDADE, SE HOUVER]", "propor e acompanhar a ação de indenização contra a construtora (E2E)"));
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("versão 2", { exact: true })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("pendencias")).toHaveCount(0);
  await page.getByRole("button", { name: "Marcar como final" }).click();
  await expect(page.getByRole("button", { name: "Reabrir como rascunho" })).toBeVisible({ timeout: 30_000 });
  const { data: doc } = await servico!.from("adv_documentos").select("status, versao, processo_id").eq("id", documentoId).single();
  expect(doc).toMatchObject({ status: "final", versao: 2 });
  expect(doc!.processo_id).toBeTruthy();

  // Arquivos com a última versão: PDF timbrado e Word
  const pdf = await page.request.get(`/api/advocacia/${empresaId}/documentos/${documentoId}?formato=pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
  const docx = await page.request.get(`/api/advocacia/${empresaId}/documentos/${documentoId}?formato=docx`);
  expect(docx.status()).toBe(200);
  expect(docx.headers()["content-disposition"]).toContain(".docx");
  expect((await docx.body()).subarray(0, 2).toString()).toBe("PK");
});

test("sigilo: o associado só vê os processos em que atua e a equipe da contabilidade não lê nada", async ({ browser }) => {
  test.setTimeout(180_000);
  const base = `/e/${empresaId}/advocacia`;
  const { data: execucao } = await servico!.from("adv_processos").select("id").eq("empresa_id", empresaId).like("titulo", "Execução de título%").single();
  const { data: relatorio } = await servico!.from("adv_documentos").select("id").eq("processo_id", execucao!.id).limit(1).single();

  // Associado: vê a reclamação trabalhista (responsável) e o processo em que está na equipe, não a execução
  const lucas = await browser.newPage();
  await entrar(lucas, `advogado2@${DOMINIO}`);
  await lucas.goto(`${base}/processos`);
  await expect(lucas.getByText("Reclamação trabalhista — verbas rescisórias e horas extras")).toBeVisible();
  await expect(lucas.getByText("Indenização por danos materiais e morais — atraso na entrega do imóvel")).toBeVisible();
  await expect(lucas.getByText("Execução de título extrajudicial — duplicatas não pagas")).toHaveCount(0);
  const r = await lucas.goto(`${base}/processos/${execucao!.id}`);
  expect(r!.status()).toBe(404);
  expect((await lucas.request.get(`/api/advocacia/${empresaId}/documentos/${relatorio!.id}?formato=pdf`)).status()).toBe(404);

  // Equipe do escritório de contabilidade: aviso de sigilo; configurações sim
  const contador = await browser.newPage();
  await entrar(contador, `contador@${DOMINIO}`);
  await contador.goto(`${base}/processos/${execucao!.id}`);
  await expect(contador.getByText("Processos e documentos protegidos pelo sigilo profissional")).toBeVisible();
  await expect(contador.getByText("duplicatas não pagas")).toHaveCount(0);
  expect((await contador.request.get(`/api/advocacia/${empresaId}/documentos/${relatorio!.id}?formato=pdf`)).status()).toBe(404);
  await contador.goto(`${base}/configuracoes`);
  await expect(contador.getByText("Helena Martins Carvalho (fictícia)")).toBeVisible();
  await expect(contador.getByText("Marina Souza Teles (fictícia)")).toBeVisible();
});

test("sócia troca o papel timbrado por um PDF, ajusta as margens e o exemplo sai no papel", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const base = `/e/${empresaId}/advocacia`;
  const { data: antes } = await servico!.from("adv_config").select("timbre_path, timbre_origem, margem_sup, margem_inf, margem_esq, margem_dir").eq("empresa_id", empresaId).single();
  const original = antes?.timbre_path ? Buffer.from(await (await servico!.storage.from("adv-timbres").download(antes.timbre_path)).data!.arrayBuffer()) : null;
  try {
    // Papel timbrado fictício em PDF, como o Word salva (A4)
    const aux = await browser.newPage();
    await aux.setContent(
      '<div style="height:30mm;background:#1f3a5f;color:#fff;font:bold 20pt serif;padding:8mm 15mm">ESCRITÓRIO E2E (FICTÍCIO)</div><div style="position:fixed;bottom:0;left:0;right:0;height:18mm;background:#eef2f7"></div>',
    );
    const pdf = await aux.pdf({ format: "A4", printBackground: true, margin: { top: "0", bottom: "0", left: "0", right: "0" } });
    await aux.close();

    await entrar(page, `advocacia@${DOMINIO}`);
    await page.goto(`${base}/configuracoes`);
    await expect(page.getByTestId("previa-timbre").locator("img")).toBeVisible();
    await page.getByLabel("Trocar o papel timbrado").setInputFiles({ name: "papel-timbrado.pdf", mimeType: "application/pdf", buffer: pdf });
    await page.getByRole("button", { name: "Enviar papel timbrado" }).click();
    await expect(page.getByText("Papel timbrado enviado.").first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText(/Enviado em PDF/)).toBeVisible({ timeout: 30_000 });

    // Margem fora do limite: avisa e não deixa salvar; dentro: salva
    await page.getByLabel("Margem de cima").fill("0,5");
    await expect(page.getByText("A margem de cima deve ficar entre 1 e 10 cm.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Salvar margens" })).toBeDisabled();
    await page.getByLabel("Margem de cima").fill("5");
    await page.getByRole("button", { name: "Salvar margens" }).click();
    await expect(page.getByText("Margens salvas.").first()).toBeVisible({ timeout: 30_000 });
    const { data: depois } = await servico!.from("adv_config").select("timbre_origem, margem_sup").eq("empresa_id", empresaId).single();
    expect(depois).toMatchObject({ timbre_origem: "pdf", margem_sup: 50 });

    // Exemplo em PDF e em Word no papel novo
    const exemplo = await page.request.get(`/api/advocacia/${empresaId}/timbre/exemplo?formato=pdf`);
    expect(exemplo.status()).toBe(200);
    expect((await exemplo.body()).subarray(0, 4).toString()).toBe("%PDF");
    const word = await page.request.get(`/api/advocacia/${empresaId}/timbre/exemplo?formato=docx`);
    expect(word.status()).toBe(200);
    expect((await word.body()).includes(Buffer.from("word/media/timbre.jpeg"))).toBe(true);
  } finally {
    // Devolve o papel timbrado da demonstração
    const { data: atual } = await servico!.from("adv_config").select("timbre_path").eq("empresa_id", empresaId).single();
    if (antes?.timbre_path && original) await servico!.storage.from("adv-timbres").upload(antes.timbre_path, original, { contentType: "image/jpeg", upsert: true });
    if (atual?.timbre_path && atual.timbre_path !== antes?.timbre_path) await servico!.storage.from("adv-timbres").remove([atual.timbre_path]);
    if (antes) await servico!.from("adv_config").update(antes).eq("empresa_id", empresaId);
  }
});
