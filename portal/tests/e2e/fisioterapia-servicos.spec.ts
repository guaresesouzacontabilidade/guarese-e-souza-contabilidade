import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Serviços da clínica (dados fictícios da demonstração, Clínica Movimento):
 *  - a dona cadastra uma esteticista (sem CREFITO) e o serviço com duração,
 *    valor e quem atende;
 *  - a recepção agenda pelo serviço: só aparecem os profissionais dele e a
 *    duração vem pronta; a mensagem do WhatsApp leva o link de confirmação;
 *  - o atendimento sem prontuário é marcado como "Atendido" pela recepção.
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

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Araguaina" }).format(new Date());

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");

const SUFIXO = Date.now().toString(36);
const PROF = `Esteticista E2E ${SUFIXO} (fictícia)`;
const SERVICO = `Drenagem E2E ${SUFIXO}`;
const CLIENTE = `Cliente E2E ${SUFIXO} (fictícia)`;
let empresaId = "";

test.beforeAll(async () => {
  const { data } = await servico!.from("empresas").select("id").ilike("razao_social", "CLINICA MOVIMENTO%").single();
  empresaId = data!.id;
});

// Desativa o que o teste criou (o histórico da agenda fica)
test.afterAll(async () => {
  await servico!.from("fisio_servicos").update({ ativo: false }).eq("empresa_id", empresaId).eq("nome", SERVICO);
  await servico!.from("fisio_profissionais").update({ ativo: false }).eq("empresa_id", empresaId).eq("nome", PROF);
});

test("serviço com a esteticista: agenda pelo serviço, link de confirmação no WhatsApp e Atendido sem prontuário", async ({ browser }) => {
  test.setTimeout(180_000);
  const base = `/e/${empresaId}/fisioterapia`;

  // 1. A dona cadastra a esteticista (sem CREFITO) e o serviço
  const dona = await browser.newPage();
  await entrar(dona, `fisioterapia@${DOMINIO}`);
  await dona.goto(`${base}/configuracoes`);
  await dona.getByRole("button", { name: "Novo profissional" }).click();
  const dp = dona.getByRole("dialog");
  await dp.getByLabel("Nome").fill(PROF);
  await dp.getByLabel("Profissão").selectOption("esteticista");
  await expect(dp.getByLabel("CREFITO nº")).toHaveCount(0);
  await expect(dp.getByText("Responsável técnico da clínica")).toHaveCount(0);
  await dp.getByLabel("Repasse (%)").fill("40");
  await dp.getByRole("button", { name: "Salvar" }).click();
  await expect(dona.getByText("Profissional salvo.").first()).toBeVisible({ timeout: 30_000 });
  await expect(dona.getByText(PROF)).toBeVisible();

  await dona.getByRole("button", { name: "Novo serviço" }).click();
  const ds = dona.getByRole("dialog");
  await ds.getByLabel("Nome do serviço").fill(SERVICO);
  await ds.getByLabel("Duração (min)").fill("45");
  await ds.getByLabel("Valor avulso (R$)").fill("140,00");
  await ds.getByLabel(PROF).check();
  await ds.getByRole("button", { name: "Salvar" }).click();
  await expect(dona.getByText("Serviço cadastrado.").first()).toBeVisible({ timeout: 30_000 });
  const linhaServico = dona.locator("li").filter({ hasText: SERVICO });
  await expect(linhaServico).toContainText("45 min");
  await expect(linhaServico).toContainText(PROF);

  // 2. A recepção agenda pelo serviço: só a esteticista aparece e a duração vem do serviço
  const recepcao = await browser.newPage();
  await entrar(recepcao, `recepcao.fisio@${DOMINIO}`);
  await recepcao.goto(`${base}/agenda?dia=${hoje()}`);
  await recepcao.getByRole("button", { name: "Agendar" }).first().click();
  const ag = recepcao.getByRole("dialog");
  await ag.getByRole("button", { name: /Primeira vez\?/ }).click();
  await ag.getByLabel("Nome de quem vem").fill(CLIENTE);
  await ag.getByLabel("Telefone").fill("(63) 99999-0202");
  await ag.getByLabel("Serviço").selectOption({ label: SERVICO });
  await expect(ag.getByLabel("Tipo")).toHaveCount(0);
  await expect(ag.getByLabel("Profissional").locator("option")).toHaveText(["Escolha...", PROF]);
  await expect(ag.getByLabel("Profissional")).toHaveValue(/.+/);
  await expect(ag.getByLabel("Duração (min)")).toHaveValue("45");
  await ag.getByLabel("Primeiro dia").fill(hoje());
  await ag.getByLabel("Hora").fill("06:30");
  await ag.getByRole("button", { name: "Agendar" }).click();
  await expect(recepcao.getByText("Agendado.").first()).toBeVisible({ timeout: 30_000 });

  // 3. Na lista: o serviço e a profissional, o WhatsApp com o link e "Atendido" (sem Evoluir)
  const linha = recepcao.locator("li").filter({ hasText: CLIENTE });
  await expect(linha).toContainText(`${SERVICO} · ${PROF}`);
  const whatsapp = linha.getByRole("link", { name: "WhatsApp" });
  await expect(whatsapp).toHaveAttribute("href", /%2Fconfirmar%2F[a-z0-9]{16}/);
  await expect(whatsapp).toHaveAttribute("href", new RegExp(encodeURIComponent(SERVICO).replace(/[()]/g, "\\$&")));
  await expect(linha.getByRole("button", { name: "Evoluir" })).toHaveCount(0);
  await linha.getByRole("button", { name: "Atendido" }).click();
  await expect(recepcao.getByText("Atendimento registrado.").first()).toBeVisible({ timeout: 30_000 });
  await expect(linha.getByText("Realizado")).toBeVisible();

  // O link do WhatsApp abre a página do paciente com o serviço
  const { data: a } = await servico!.from("fisio_agenda").select("confirmacao_codigo, status").eq("empresa_id", empresaId).eq("nome_avulso", CLIENTE).single();
  expect(a!.status).toBe("realizado");
  const anonimo = await browser.newContext();
  const p = await anonimo.newPage();
  await p.goto(`/confirmar/${a!.confirmacao_codigo}`);
  await expect(p.getByTestId("confirmacao-paciente")).toContainText(`Seu horário de ${SERVICO}`);
  await anonimo.close();
});
