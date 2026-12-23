import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * MDF-e na demonstração (Transportes Rio das Araras, de Porto Nacional/TO;
 * dados fictícios). A emissão está DESLIGADA (sem certificado):
 *  - o escritório configura o seguro da carga e a conta do frete, e o portal
 *    não liga a emissão sem o certificado;
 *  - o dono cadastra a carreta e o motorista, completa o caminhão e monta o
 *    MDF-e de uma viagem com um CT-e de teste: o portal sugere o percurso pelas
 *    divisas (TO → GO → MG), pede o NCM e a averbação, mostra a conferência e
 *    a prévia do DAMDFE em PDF, sem o botão de enviar — nada vai à SEFAZ;
 *  - cliente de outra empresa não vê o MDF-e.
 * O CT-e "autorizado" de teste é só um registro local para a conferência
 * (ambiente de homologação) e sai no fim, com o resto do que o teste criou.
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
  await page.waitForLoadState("load");
  if (page.url().includes("/aceite")) {
    for (const b of await page.locator('input[type="checkbox"]').all()) await b.check();
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.startsWith("/aceite"), { timeout: 90_000 });
  }
}

const servico = clienteServico();
test.skip(!servico, "Precisa do Supabase local (.env.local).");
test.describe.configure({ mode: "serial" });

const CPF_MOTORISTA = "52998224725";
const PLACA_CARRETA = "RTZ9A11";
const PLACA_CAVALO = "RTA4B21";
let empresaId = "";
let cteId = "";

test.beforeAll(async () => {
  const { data } = await servico!.from("empresas").select("id, documento").ilike("razao_social", "TRANSPORTES RIO DAS ARARAS%").eq("demonstracao", true).single();
  empresaId = data!.id;
  // CT-e de teste (homologação) só para a conferência do MDF-e: Porto Nacional/TO → Uberlândia/MG, um só CT-e (carga lotação)
  const numero = 990001;
  const chave = `172612${data!.documento}57001${String(numero).padStart(9, "0")}1123456780`;
  await servico!.from("cte_emissoes").delete().eq("empresa_id", empresaId).eq("numero", numero);
  const { data: c, error } = await servico!
    .from("cte_emissoes")
    .insert({
      empresa_id: empresaId,
      ambiente: "homologacao",
      serie: 1,
      numero,
      codigo_numerico: "12345678",
      situacao: "autorizada",
      pedido: {},
      dados: {
        inicio: { codigoMunicipio: "1718204", municipio: "Porto Nacional", uf: "TO" },
        fim: { codigoMunicipio: "3170206", municipio: "Uberlândia", uf: "MG" },
        tomador: { papel: 0, indicadorIe: 1, participante: null },
        remetente: { tipo: "cnpj", documento: "12345678000195", nome: "Fazenda Exemplo (DEMO)", endereco: { cep: "77500000", uf: "TO" } },
        destinatario: { tipo: "cnpj", documento: "11444777000161", nome: "Armazém Exemplo (DEMO)", endereco: { cep: "38400000", uf: "MG" } },
        carga: { produto: "SOJA EM GRAOS", pesoKg: "37000", valor: "92500.00" },
        valorPrestacao: "6200.00",
      },
      natureza: "PRESTACAO DE SERVICO DE TRANSPORTE",
      tomador_nome: "Fazenda Exemplo (DEMO)",
      tomador_documento: "12345678000195",
      uf_inicio: "TO",
      uf_fim: "MG",
      municipio_inicio: "Porto Nacional",
      municipio_fim: "Uberlândia",
      valor_total: 6200,
      valor_carga: 92500,
      peso_kg: 37000,
      chave,
      protocolo: "317260000000001",
      autorizada_em: new Date().toISOString(),
      xml_autorizado: "<cteProc/>",
    } as never)
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  cteId = (c as { id: string }).id;
});

test.afterAll(async () => {
  // Sai tudo o que o teste criou (a demonstração fica como estava)
  await servico!.from("mdfe_emissoes").delete().eq("empresa_id", empresaId);
  await servico!.from("mdfe_config").delete().eq("empresa_id", empresaId);
  await servico!.from("cte_emissoes").delete().eq("id", cteId);
  await servico!.from("frota_motoristas").delete().eq("empresa_id", empresaId).eq("cpf", CPF_MOTORISTA);
  await servico!.from("frota_veiculos").delete().eq("empresa_id", empresaId).eq("placa", PLACA_CARRETA);
  await servico!
    .from("frota_veiculos")
    .update({ tara_kg: null, renavam: null, uf_licenciamento: null, tipo_rodado: null, tipo_carroceria: null } as never)
    .eq("empresa_id", empresaId)
    .eq("placa", PLACA_CAVALO);
});

test("escritório: seguro da carga e conta do frete; sem certificado o MDF-e não liga", async ({ page }) => {
  test.setTimeout(180_000);
  await entrar(page, `contador@${DOMINIO}`);
  await page.goto(`/e/${empresaId}/mdfe/configuracao`);
  // CIOT direto na ANTT: desconectado até a chave do gerador estar na hospedagem e o escritório ligar
  await expect(page.getByText("CIOT direto na ANTT (frota própria)")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Configurar emissão de MDF-e" })).toBeVisible();
  await expect(page.getByText("Sem certificado digital válido")).toBeVisible();
  // RNTRC e estabelecimento vêm do CT-e
  await expect(page.getByLabel("RNTRC (registro na ANTT)")).toHaveValue("45678912");
  await page.getByLabel("Seguradora", { exact: true }).fill("Seguradora Exemplo");
  await page.getByLabel("CNPJ da seguradora").fill("11.222.333/0001-81");
  await page.getByLabel("Número da apólice").fill("AP-DEMO-2026");
  await page.getByLabel("Forma", { exact: true }).selectOption("pix");
  await page.getByLabel("Chave PIX").fill("financeiro@riodasararas.exemplo");
  await page.getByRole("button", { name: "Salvar configuração" }).click();
  await expect(page.getByText("Configuração do MDF-e salva.").first()).toBeVisible({ timeout: 30_000 });
  // Depois de salvar, a página recarrega com o que ficou gravado
  await page.reload();
  await expect(page.getByLabel("Seguradora", { exact: true })).toHaveValue("SEGURADORA EXEMPLO");
  await page.getByText("Emissão de MDF-e ligada").click();
  await page.getByRole("textbox", { name: "Autorização do cliente" }).fill("Teste automático: autorização fictícia da demonstração");
  await page.getByRole("button", { name: "Salvar configuração" }).click();
  await expect(page.getByText(/certificado digital A1 da empresa \(válido\)/).first()).toBeVisible({ timeout: 30_000 });
  const { data: cfg } = await servico!.from("mdfe_config").select("ativa, seguradora_nome").eq("empresa_id", empresaId).single();
  expect(cfg).toMatchObject({ ativa: false, seguradora_nome: "SEGURADORA EXEMPLO" });
});

test("dono: cadastros e MDF-e em modo de conferência, com prévia do DAMDFE e sem envio à SEFAZ", async ({ page }) => {
  test.setTimeout(300_000);
  await entrar(page, `transportadora@${DOMINIO}`);
  // Do CT-e para o MDF-e da viagem
  await page.goto(`/e/${empresaId}/cte`);
  await page.getByRole("link", { name: "MDF-e da viagem" }).click();
  await expect(page.getByRole("heading", { name: "MDF-e (manifesto da viagem)" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Emissão desconectada")).toBeVisible();

  // Cadastros: completa o caminhão, cria a carreta e o motorista
  await page.goto(`/e/${empresaId}/mdfe/cadastros`);
  await page.getByRole("row", { name: /RTA-4B21/ }).getByTitle("Editar").click();
  await page.getByLabel("Tara (kg)").fill("9500");
  await page.getByLabel("RENAVAM").fill("12345678901");
  await page.getByLabel("UF de licenciamento").selectOption("TO");
  await page.getByRole("button", { name: "Salvar veículo" }).click();
  await expect(page.getByText("Veículo atualizado.").first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Novo veículo" }).click();
  await page.getByLabel("Placa").fill(PLACA_CARRETA);
  await page.getByLabel("Tipo", { exact: true }).selectOption("carreta");
  await page.getByLabel("Descrição").fill("Carreta graneleira (DEMO)");
  await page.getByLabel("Tara (kg)").fill("7800");
  await page.getByLabel("Capacidade (kg)").fill("37000");
  await page.getByLabel("Tipo de carroceria").selectOption("03");
  await page.getByRole("button", { name: "Cadastrar veículo" }).click();
  await expect(page.getByText("Veículo cadastrado.").first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Novo motorista" }).click();
  await page.getByLabel("CPF").fill("111.111.111-11");
  await page.getByLabel("Nome completo").fill("João da Silva (DEMO)");
  await page.getByRole("button", { name: "Cadastrar motorista" }).click();
  await expect(page.getByText("CPF do motorista inválido.").first()).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("CPF").fill("529.982.247-25");
  await page.getByRole("button", { name: "Cadastrar motorista" }).click();
  await expect(page.getByText("Motorista cadastrado.").first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("cell", { name: /JOÃO DA SILVA \(DEMO\)/ })).toBeVisible();

  // Novo MDF-e (conferência)
  await page.goto(`/e/${empresaId}/mdfe/novo`);
  await expect(page.getByRole("heading", { name: "Conferir um MDF-e" })).toBeVisible();
  await expect(page.getByText("Modo de conferência")).toBeVisible();
  await page.getByRole("checkbox", { name: "CT-e 990001" }).check();
  await expect(page.getByText("carga lotação", { exact: true })).toBeVisible();
  await page.getByLabel("Caminhão (tração)").selectOption({ label: "RTA-4B21 — Volvo FH 540 — rodotrem graneleiro" });
  await page.getByRole("checkbox", { name: `Carreta ${PLACA_CARRETA}` }).check();
  await page.getByRole("checkbox", { name: /Motorista JOÃO DA SILVA/ }).check();
  // Caminhão de terceiro que só se sabe no dia: digitado na própria emissão (e reaproveitado pela placa)
  await page.getByRole("button", { name: "Digitar caminhão agora" }).click();
  const quadro = page.getByRole("dialog");
  await expect(quadro.getByRole("checkbox", { name: /Veículo de terceiro/ })).toBeChecked();
  await quadro.getByLabel("Placa").fill("TRC1A23");
  await quadro.getByLabel("Tara (kg)").fill("9000");
  await quadro.getByLabel("UF de licenciamento").selectOption("GO");
  await quadro.getByRole("button", { name: "Usar este veículo" }).click();
  await expect(quadro.getByText("Dono do veículo: CPF ou CNPJ inválido.").first()).toBeVisible({ timeout: 30_000 });
  await quadro.getByLabel("CPF ou CNPJ").fill("390.533.447-05");
  await quadro.getByLabel("Nome ou razão social").fill("José Autônomo (DEMO)");
  await quadro.getByLabel("RNTRC (registro na ANTT)").fill("055165255");
  await quadro.getByLabel("Estado (UF) do dono").selectOption("GO");
  await quadro.getByRole("button", { name: "Usar este veículo" }).click();
  await expect(quadro).toBeHidden({ timeout: 30_000 });
  await expect(page.getByLabel("Caminhão (tração)").locator("option:checked")).toContainText("TRC-1A23", { timeout: 30_000 });
  // Motorista digitado na hora: CPF já cadastrado reaproveita o mesmo
  await page.getByRole("button", { name: "Digitar motorista agora" }).click();
  await quadro.getByLabel("Nome completo").fill("João da Silva (DEMO)");
  await quadro.getByLabel("CPF").fill("529.982.247-25");
  await quadro.getByRole("button", { name: "Usar este motorista" }).click();
  await expect(quadro).toBeHidden({ timeout: 30_000 });
  await expect(page.getByRole("checkbox", { name: /Motorista JOÃO DA SILVA/ })).toHaveCount(1);
  await expect(page.getByRole("checkbox", { name: /Motorista JOÃO DA SILVA/ })).toBeChecked();
  await page.getByLabel("Caminhão (tração)").selectOption({ label: "RTA-4B21 — Volvo FH 540 — rodotrem graneleiro" });
  // Percurso sugerido pelas divisas: TO → GO → MG
  await expect(page.getByTitle("Tirar GO")).toBeVisible();
  await page.getByLabel("Tipo de carga").selectOption("01");
  await expect(page.getByLabel("Produto predominante")).toHaveValue("SOJA EM GRAOS");
  await page.getByLabel("Averbação do seguro").fill("0001234567890");
  await page.getByRole("button", { name: "Conferir o MDF-e" }).click();
  await expect(page.getByText(/NCM/).filter({ hasText: "lotação" }).first()).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("NCM do produto").fill("1201.90.00");
  // Sem CIOT a SEFAZ recusa (NT 2026.001): o portal pede antes
  await page.getByRole("button", { name: "Conferir o MDF-e" }).click();
  await expect(page.getByText(/Informe o CIOT da viagem/).first()).toBeVisible({ timeout: 30_000 });
  await page.locator("#ciot-1").fill("1234 5678 9012");
  // Vale-pedágio obrigatório: pede a categoria de eixos
  await page.getByRole("checkbox", { name: /Viagem com vale-pedágio obrigatório/ }).check();
  await page.locator("#vale-forn-1").fill("11.222.333/0001-81");
  await page.locator("#vale-id-1").fill("98765432100012345678");
  await page.locator("#vale-valor-1").fill("312,40");
  await page.getByRole("button", { name: "Conferir o MDF-e" }).click();
  await expect(page.getByText(/categoria do veículo/).first()).toBeVisible({ timeout: 30_000 });
  await page.getByLabel("Categoria do veículo (eixos)").selectOption("07");
  await page.getByRole("button", { name: "Conferir o MDF-e" }).click();
  const dialogo = page.getByRole("dialog", { name: "Confira o MDF-e antes de emitir" });
  await expect(dialogo).toBeVisible({ timeout: 30_000 });
  await expect(dialogo.getByText("TO → GO → MG")).toBeVisible();
  await expect(dialogo.getByText(/SEGURADORA EXEMPLO · apólice AP-DEMO-2026/)).toBeVisible();
  await expect(dialogo.getByText(/à vista · PIX financeiro@riodasararas.exemplo/)).toBeVisible();
  await expect(dialogo.getByText(/^123456789012 \(/)).toBeVisible();
  await expect(dialogo.getByText(/Veículo comercial 5 eixos · R\$\s?312,40 \(IDVPO 98765432100012345678\)/)).toBeVisible();
  await expect(dialogo.getByText("Emissão desligada: só a conferência. Nada foi enviado à SEFAZ.")).toBeVisible();
  await expect(dialogo.getByRole("button", { name: /Emitir MDF-e/ })).toHaveCount(0);

  // Prévia do DAMDFE (PDF), com as mesmas regras da emissão
  const [{ data: veiculos }, { data: motoristas }] = await Promise.all([
    servico!.from("frota_veiculos").select("id, placa").eq("empresa_id", empresaId),
    servico!.from("frota_motoristas").select("id, cpf").eq("empresa_id", empresaId),
  ]);
  const c = { veiculos: veiculos ?? [], motoristas: motoristas ?? [] };
  const r = await page.request.post(`/api/mdfe/${empresaId}/previa`, {
    data: {
      cte_ids: [cteId],
      veiculo_id: c.veiculos.find((v) => v.placa === PLACA_CAVALO)!.id,
      reboque_ids: [c.veiculos.find((v) => v.placa === PLACA_CARRETA)!.id],
      motorista_ids: [c.motoristas.find((m) => m.cpf === CPF_MOTORISTA)!.id],
      percurso: ["GO"],
      carga: { tipo: "01", ncm: "12019000" },
      averbacoes: ["0001234567890"],
      pagamento: { forma: "vista" },
      ciot: [{ codigo: "123456789012", documento: "11444777000161" }],
    },
  });
  expect(r.status()).toBe(200);
  expect(r.headers()["content-type"]).toBe("application/pdf");
  expect((await r.body()).subarray(0, 4).toString()).toBe("%PDF");
  // Nada foi emitido nem enviado
  const { count } = await servico!.from("mdfe_emissoes").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId);
  expect(count).toBe(0);
});

test("cliente de outra empresa não vê o MDF-e", async ({ page }) => {
  test.setTimeout(120_000);
  await entrar(page, `graos@${DOMINIO}`);
  await page.goto(`/e/${empresaId}/mdfe`);
  await expect(page.getByText("Transportes Rio das Araras")).toHaveCount(0);
  const r = await page.request.post(`/api/mdfe/${empresaId}/previa`, { data: { cte_ids: [cteId] } });
  expect(r.status()).toBe(403);
});
