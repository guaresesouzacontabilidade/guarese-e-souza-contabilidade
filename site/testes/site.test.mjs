// Testes do site: build do Vite, páginas, segurança, tema único, menu, especialidades,
// vídeo e tarefas do portal, contato e formulário (sem enviar nada de verdade: a API é simulada).
// Uso (na pasta site): npm install && npm test   (precisa do Playwright instalado no ambiente)
// Os testes compilam o site com o Vite e testam o resultado (dist), como ele vai para a Vercel.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { iniciarServidor } from "./servidor.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const PROJETO = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const RAIZ = path.join(PROJETO, "dist");
const API = "https://portal.catarinensegestao.com.br/api/site/contato";
const PORTAL = "https://portal.catarinensegestao.com.br/";
const WHATS = "https://wa.me/5563992969763?text=";
let srv, base, navegador;

before(async () => {
  execFileSync(process.execPath, [path.join(PROJETO, "node_modules", "vite", "bin", "vite.js"), "build", "--logLevel", "warn"], { cwd: PROJETO, stdio: "inherit" });
  ({ servidor: srv, base } = await iniciarServidor(RAIZ, 0, PROJETO));
  navegador = await chromium.launch();
});
after(async () => {
  await navegador?.close();
  srv?.close();
});

const CELULAR = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

async function abrir(opcoes = {}) {
  const ctx = await navegador.newContext({ viewport: { width: 1280, height: 800 }, ...opcoes });
  const pagina = await ctx.newPage();
  const erros = [];
  // Respostas 404/503 provocadas pelos testes aparecem no console como "Failed to load resource": não são erros do site
  pagina.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && erros.push(m.text()));
  pagina.on("pageerror", (e) => erros.push(e.message));
  return { ctx, pagina, erros };
}

test("build do Vite: CSS e JS versionados, nenhum script na página e os arquivos fixos no lugar", () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(PROJETO, "vercel.json"), "utf8"));
  const csp = cfg.headers.find((h) => h.source === "/(.*)").headers.find((h) => h.key === "Content-Security-Policy").value;
  // Sem script dentro da página, a CSP libera só os arquivos do próprio site
  assert.match(csp, /script-src 'self';/);
  assert.doesNotMatch(csp, /unsafe-inline|sha256-/);
  for (const pagina of ["index.html", "privacidade.html", "404.html"]) {
    const html = fs.readFileSync(path.join(RAIZ, pagina), "utf8");
    assert.match(html, /<link rel="stylesheet" crossorigin href="\/assets\/[^"]+\.css">/, `${pagina}: CSS empacotado`);
    assert.doesNotMatch(html, /href="\/css\/|src="\/js\//, `${pagina}: sem caminhos do código-fonte`);
    assert.equal([...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].length, 0, `${pagina}: sem script dentro da página`);
    assert.match(html, /<meta name="color-scheme" content="only light">/, `${pagina}: um tema só`);
  }
  assert.match(fs.readFileSync(path.join(RAIZ, "index.html"), "utf8"), /<script type="module" crossorigin src="\/assets\/[^"]+\.js"><\/script>/);
  for (const fixo of ["img/logo-horizontal.png", "img/tech-inicio-computador.webp", "img/tech-guias-celular.webp", "img/tech-pendencias-celular.webp", "img/tech-minha-empresa-celular.webp", "img/portal-computador.webp", "img/favicon.png", "favicon.ico", "apple-touch-icon.png", "img/compartilhar.jpg", "video/portal-demonstracao.mp4", "video/portal-demonstracao.webm", "fontes/inter.woff2", "fontes/source-serif-4.woff2", "site.webmanifest", "robots.txt", "sitemap.xml"]) {
    assert.ok(fs.existsSync(path.join(RAIZ, fixo)), `${fixo} no build`);
  }
  // Fundos com ondas e a fonte antiga saíram
  for (const antigo of ["img/fundo-catarinense.svg", "img/fundo-catarinense-ceu.svg", "fontes/space-grotesk.woff2"]) {
    assert.equal(fs.existsSync(path.join(RAIZ, antigo)), false, `${antigo} fora do build`);
  }
  assert.equal(cfg.framework, "vite");
  assert.equal(cfg.outputDirectory, "dist");
});

test("página inicial: título, um H1, seções, âncoras antigas, links e nada inventado à mostra", async () => {
  const { ctx, pagina, erros } = await abrir();
  const r = await pagina.goto(base + "/", { waitUntil: "networkidle" });
  assert.equal(r.status(), 200);
  const csp = r.headers()["content-security-policy"];
  assert.match(csp, /script-src 'self';/);
  assert.match(csp, /connect-src 'self' https:\/\/portal\.catarinensegestao\.com\.br/);
  assert.equal(await pagina.title(), "Catarinense Contabilidade & Gestão | Contabilidade em Porto Nacional (TO)");
  assert.ok((await pagina.locator('meta[name="description"]').getAttribute("content")).length > 80);
  assert.ok(await pagina.locator('meta[property="og:image"]').getAttribute("content"));
  // Um H1 só, com o texto pedido
  assert.equal(await pagina.locator("h1").count(), 1);
  assert.equal((await pagina.locator("h1").innerText()).replace(/\s+/g, " ").trim(), "Sua empresa no celular. Seu contador por perto.");
  assert.match(await pagina.locator(".heroi-sub").innerText(), /fale direto com João Pedro ou Renan/);
  assert.equal(await pagina.locator(".heroi-sub strong").count(), 2);
  // Topo: logo, cinco itens no menu, Área do cliente e nenhum botão de tema
  assert.match(await pagina.locator(".topo .logo").getAttribute("src"), /logo-horizontal\.png$/);
  assert.deepEqual(await pagina.locator("#menu a").allInnerTexts(), ["Especialidades", "Serviços", "Catarinense Tech", "Escritório", "Contato"]);
  assert.deepEqual(await pagina.locator("#menu a").evaluateAll((as) => as.map((a) => a.getAttribute("href"))), ["#especialidades", "#servicos", "#portal", "#escritorio", "#contato"]);
  assert.equal(await pagina.locator(".topo .area-cliente").getAttribute("href"), PORTAL);
  assert.equal(await pagina.locator("#alternar-tema").count(), 0);
  // Botões do topo
  const falar = decodeURIComponent(await pagina.locator("#falar-contador").getAttribute("href"));
  assert.ok(falar.startsWith(WHATS));
  assert.match(falar, /Vim pelo site da Catarinense e quero falar com um contador/);
  assert.equal(await pagina.locator(".heroi a.link-seta").getAttribute("href"), "#portal");
  for (const id of ["inicio", "especialidades", "servicos", "portal", "escritorio", "duvidas", "contato"]) {
    assert.ok(await pagina.locator(`#${id}`).isVisible(), `seção ${id} visível`);
  }
  // Âncoras do site antigo continuam levando ao lugar certo
  for (const [antiga, secao] of [["para-quem", "especialidades"], ["quem-somos", "escritorio"], ["como-funciona", "contato"]]) {
    assert.equal(await pagina.locator(`#${antiga}`).evaluate((el) => el.closest("section").id), secao, `#${antiga} dentro de #${secao}`);
  }
  assert.equal(await pagina.locator(".servico").count(), 5);
  // Os regimes ficam no detalhe do serviço fiscal (fechado até a pessoa abrir)
  assert.match(await pagina.locator("#servicos").textContent(), /MEI, Simples Nacional, Lucro Presumido, Lucro Real e produtor rural/);
  assert.equal(await pagina.locator(".acordeao details").count(), 7);
  assert.equal(await pagina.locator(".escolha-botao").count(), 3);
  assert.equal(await pagina.locator(".tarefa").count(), 3);
  assert.equal(await pagina.locator(".intencao").count(), 2);
  assert.equal(await pagina.locator("#formulario-alternativa").isVisible(), false);
  // Rodapé e marca
  const texto = await pagina.locator("body").innerText();
  assert.match(texto, /CATARINENSE CONTABILIDADE & GESTAO LTDA · CNPJ 62\.935\.399\/0001-50/);
  assert.match(texto, /Praça do Centenário, 713/);
  assert.doesNotMatch(texto, /ON Guarese|GUARESE'S/);
  // Sem números, depoimentos ou promessas que não existem
  assert.equal(await pagina.locator("#numeros, #depoimentos").count(), 0);
  assert.doesNotMatch(texto, /depoimento|clientes satisfeitos|economia garantida|\d+\s*anos de experiência/i);
  // As telas do portal estão identificadas como demonstração
  assert.match(texto, /empresa e valores fictícios/);
  // Pergunta frequente abre
  await pagina.locator(".acordeao summary").first().click();
  assert.equal(await pagina.locator(".acordeao details").first().getAttribute("open"), "");
  assert.deepEqual(erros, []);
  await ctx.close();
});

test("cores: um tema verde só, igual no modo claro e no escuro; vermelho só na logo; escolha antiga de tema ignorada", async () => {
  const cores = async (opcoes, antes) => {
    const { ctx, pagina, erros } = await abrir(opcoes);
    if (antes) await ctx.addInitScript(antes);
    await pagina.goto(base + "/", { waitUntil: "networkidle" });
    const c = await pagina.evaluate(() => {
      const css = (s, p) => getComputedStyle(document.querySelector(s))[p];
      return { fundo: css("body", "backgroundColor"), titulo: css("h1", "color"), botao: css("#falar-contador", "backgroundColor"), portal: css("#portal", "backgroundColor"), rodape: css(".rodape", "backgroundColor"), classe: document.documentElement.className, tema: localStorage.getItem("tema") };
    });
    // Nenhum texto, fundo ou borda avermelhado (a logo é imagem)
    const vermelhos = await pagina.evaluate(() => {
      const vermelho = (v) => {
        const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(v || "");
        if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return false;
        const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
        return r > g + 60 && r > b + 60;
      };
      return [...document.querySelectorAll("body *")].filter((el) => {
        const s = getComputedStyle(el);
        return vermelho(s.color) || vermelho(s.backgroundColor) || vermelho(s.borderTopColor);
      }).map((el) => el.tagName + "." + el.className);
    });
    assert.deepEqual(erros, []);
    await ctx.close();
    return { ...c, vermelhos };
  };
  const claro = await cores({ colorScheme: "light" });
  const escuro = await cores({ colorScheme: "dark" });
  const antigo = await cores({ colorScheme: "dark" }, () => localStorage.setItem("tema", "escuro"));
  assert.equal(claro.fundo, "rgb(247, 251, 248)"); // #F7FBF8
  assert.equal(claro.titulo, "rgb(11, 41, 31)"); // #0B291F
  assert.equal(claro.botao, "rgb(7, 63, 48)"); // #073F30
  assert.equal(claro.portal, "rgb(7, 63, 48)");
  assert.equal(claro.rodape, "rgb(7, 63, 48)");
  for (const outro of [escuro, antigo]) {
    for (const k of ["fundo", "titulo", "botao", "portal", "rodape"]) assert.equal(outro[k], claro[k], `${k} igual em qualquer modo`);
  }
  assert.doesNotMatch(antigo.classe, /escuro/);
  assert.equal(antigo.tema, null, "a escolha do site antigo é apagada");
  assert.deepEqual(claro.vermelhos, []);
});

test("celular: topo com logo, Área do cliente e menu; menu abre e fecha; nada vaza para o lado; toques de 44px", async () => {
  for (const largura of [360, 390]) {
    const { ctx, pagina, erros } = await abrir({ ...CELULAR, viewport: { width: largura, height: 800 } });
    await pagina.goto(base + "/", { waitUntil: "networkidle" });
    assert.equal(await pagina.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), 0, `${largura}px sem rolagem para o lado`);
    for (const sel of [".topo .logo", ".topo .area-cliente", "#abrir-menu"]) assert.ok(await pagina.locator(sel).isVisible(), `${sel} no topo`);
    assert.equal(await pagina.locator("#menu").isVisible(), false);
    // Alvos de toque com pelo menos 44px de altura
    const pequenos = await pagina.evaluate(() =>
      [...document.querySelectorAll(".topo a, .topo button, .heroi .botao, .escolha-botao, .servico summary, .tarefa, .intencao, .acordeao summary, #formulario-contato input:not([type=checkbox]):not([name=site]), #formulario-contato select, #formulario-contato button")]
        .filter((el) => el.offsetParent !== null && el.getBoundingClientRect().height < 44)
        .map((el) => `${el.tagName}.${el.className} ${Math.round(el.getBoundingClientRect().height)}px`),
    );
    assert.deepEqual(pequenos, [], `${largura}px: alvos de toque`);
    const botao = pagina.locator("#abrir-menu");
    await botao.click();
    assert.equal(await botao.getAttribute("aria-expanded"), "true");
    assert.ok(await pagina.locator("#menu").isVisible());
    await pagina.keyboard.press("Escape");
    assert.equal(await botao.getAttribute("aria-expanded"), "false");
    await botao.click();
    await pagina.locator("#menu a", { hasText: "Serviços" }).click();
    assert.equal(await botao.getAttribute("aria-expanded"), "false");
    assert.deepEqual(erros, []);
    await ctx.close();
  }
});

test("especialidades: no computador uma escolha de cada vez; no celular seções que abrem e fecham; cada uma com a sua conversa", async () => {
  const { ctx, pagina, erros } = await abrir();
  await pagina.goto(base + "/#especialidades", { waitUntil: "networkidle" });
  const painel = (id) => pagina.locator(`#painel-${id}`);
  assert.ok(await painel("medicos").isVisible());
  assert.equal(await painel("rural").isVisible(), false);
  await pagina.locator("#escolha-rural").click();
  assert.ok(await painel("rural").isVisible());
  assert.equal(await painel("medicos").isVisible(), false);
  assert.equal(await pagina.locator("#escolha-rural").getAttribute("aria-expanded"), "true");
  assert.equal(await pagina.locator("#escolha-medicos").getAttribute("aria-expanded"), "false");
  // Clicar de novo na escolhida não deixa a área vazia
  await pagina.locator("#escolha-rural").click();
  assert.ok(await painel("rural").isVisible());
  const mensagens = {};
  for (const id of ["medicos", "rural", "empresas"]) mensagens[id] = decodeURIComponent(await painel(id).locator("a.botao").getAttribute("href"));
  assert.match(mensagens.medicos, /área da saúde/);
  assert.match(mensagens.rural, /produtor rural/);
  assert.match(mensagens.empresas, /contabilidade da minha empresa/);
  for (const m of Object.values(mensagens)) assert.ok(m.startsWith(WHATS));
  assert.deepEqual(erros, []);
  await ctx.close();

  const cel = await abrir(CELULAR);
  await cel.pagina.goto(base + "/#especialidades", { waitUntil: "networkidle" });
  for (const id of ["medicos", "rural", "empresas"]) assert.ok(await cel.pagina.locator(`#escolha-${id}`).isVisible(), "títulos sempre visíveis");
  assert.ok(await cel.pagina.locator("#painel-medicos").isVisible());
  await cel.pagina.locator("#escolha-rural").click();
  assert.ok(await cel.pagina.locator("#painel-rural").isVisible());
  assert.ok(await cel.pagina.locator("#painel-medicos").isVisible(), "no celular, abrir uma não fecha a outra");
  await cel.pagina.locator("#escolha-rural").click();
  assert.equal(await cel.pagina.locator("#painel-rural").isVisible(), false);
  assert.deepEqual(cel.erros, []);
  await cel.ctx.close();
});

test("sem JavaScript: todo o conteúdo aparece e o vídeo tem os controles do navegador", async () => {
  const { ctx, pagina } = await abrir({ javaScriptEnabled: false });
  await pagina.goto(base + "/", { waitUntil: "networkidle" });
  for (const id of ["medicos", "rural", "empresas"]) assert.ok(await pagina.locator(`#painel-${id}`).isVisible());
  assert.ok(await pagina.locator("h1").isVisible());
  assert.ok(await pagina.locator("#formulario-contato").isVisible());
  assert.equal(await pagina.locator("#portal-video").getAttribute("controls"), "");
  await ctx.close();
});

test("Catarinense Tech: o vídeo só baixa e toca na tela, as tarefas levam ao trecho certo e o botão pausa", async () => {
  const { ctx, pagina, erros } = await abrir();
  await pagina.goto(base + "/", { waitUntil: "networkidle" });
  const video = pagina.locator("#portal-video");
  // Antes de aparecer na tela, nada do vídeo é baixado; a capa entra no computador
  assert.equal(await video.evaluate((v) => v.networkState === v.NETWORK_EMPTY || v.readyState === 0), true);
  assert.equal(await video.getAttribute("poster"), "/img/portal-computador.webp");
  assert.equal(await video.getAttribute("controls"), null);
  await video.scrollIntoViewIfNeeded();
  await pagina.waitForFunction(() => { const v = document.getElementById("portal-video"); return !v.paused && v.currentTime > 0.3; }, null, { timeout: 30000 });
  const botao = pagina.locator("#video-controle");
  assert.equal(await botao.getAttribute("aria-label"), "Pausar a demonstração do portal");
  // Tarefa "Enviar documentos" (8 s a 20 s do vídeo)
  await pagina.locator('.tarefa[data-tarefa="documentos"]').click();
  assert.equal(await pagina.locator('.tarefa[data-tarefa="documentos"]').getAttribute("aria-pressed"), "true");
  assert.equal(await pagina.locator('.tarefa[data-tarefa="guias"]').getAttribute("aria-pressed"), "false");
  await pagina.waitForFunction(() => { const t = document.getElementById("portal-video").currentTime; return t >= 8 && t < 20; }, null, { timeout: 10000 });
  await botao.click();
  assert.equal(await video.evaluate((v) => v.paused), true);
  assert.equal(await botao.getAttribute("aria-label"), "Tocar a demonstração do portal");
  // Pausado pela pessoa: continua parado ao sair e voltar à tela
  await pagina.evaluate(() => window.scrollTo(0, 0));
  await pagina.waitForTimeout(300);
  await video.scrollIntoViewIfNeeded();
  await pagina.waitForTimeout(500);
  assert.equal(await video.evaluate((v) => v.paused), true);
  // "Ver todos os recursos" mantém as condições
  await pagina.locator(".recursos-todos summary").click();
  assert.match(await pagina.locator(".recursos-todos").innerText(), /certificado digital/i);
  assert.equal(await pagina.locator('#portal a[href="' + PORTAL + '"]').count(), 1);
  assert.deepEqual(erros, []);
  await ctx.close();

  const parado = await abrir({ reducedMotion: "reduce" });
  await parado.pagina.goto(base + "/", { waitUntil: "networkidle" });
  await parado.pagina.locator("#portal-video").scrollIntoViewIfNeeded();
  await parado.pagina.waitForTimeout(800);
  assert.equal(await parado.pagina.locator("#portal-video").evaluate((v) => v.paused), true, "com pouco movimento o vídeo não toca sozinho");
  assert.equal(await parado.pagina.locator("#video-controle").isVisible(), true);
  await parado.pagina.locator("#video-controle").click();
  await parado.pagina.waitForFunction(() => !document.getElementById("portal-video").paused, null, { timeout: 30000 });
  assert.deepEqual(parado.erros, []);
  await parado.ctx.close();
});

test("Catarinense Tech no celular: a tela do celular troca com a tarefa e o vídeo não é baixado", async () => {
  const { ctx, pagina, erros } = await abrir(CELULAR);
  const pedidos = [];
  pagina.on("request", (r) => pedidos.push(r.url()));
  await pagina.goto(base + "/", { waitUntil: "networkidle" });
  // No celular a composição do topo fica de fora (a mesma tela aparece na seção do portal)
  assert.equal(await pagina.locator(".vitrine").isVisible(), false);
  await pagina.locator("#portal").scrollIntoViewIfNeeded();
  await pagina.locator(".demonstracao-celular").scrollIntoViewIfNeeded();
  await pagina.waitForTimeout(600);
  assert.equal(await pagina.locator("#portal-video").isVisible(), false);
  const visivel = () => pagina.locator(".demonstracao-celular img:not([hidden])").getAttribute("data-tela");
  assert.equal(await visivel(), "guias");
  await pagina.locator('.tarefa[data-tarefa="resultado"]').scrollIntoViewIfNeeded();
  await pagina.locator('.tarefa[data-tarefa="resultado"]').click();
  assert.equal(await visivel(), "resultado");
  // A tela trocada fica à vista inteira
  await pagina.waitForTimeout(900);
  const caixa = await pagina.locator(".demonstracao-celular").boundingBox();
  assert.ok(caixa.y >= 0 && caixa.y + caixa.height <= 844 + 1, "tela do celular inteira na tela");
  assert.equal(await pagina.locator(".demonstracao-celular img:not([hidden])").count(), 1);
  assert.equal(pedidos.filter((u) => /\/video\/|portal-computador\.webp|tech-inicio-computador/.test(u)).length, 0, "nada do computador baixado no celular");
  assert.deepEqual(erros, []);
  await ctx.close();
});

test("contato: abrir empresa e trocar de contador preenchem o assunto e o WhatsApp; o atalho flutuante não repete botões", async () => {
  const { ctx, pagina, erros } = await abrir(CELULAR);
  await pagina.goto(base + "/", { waitUntil: "networkidle" });
  const flutuante = pagina.locator("#whats-flutuante");
  assert.equal(await flutuante.isVisible(), false, "no topo já existe o botão do WhatsApp");
  await pagina.locator("#especialidades").scrollIntoViewIfNeeded();
  await pagina.waitForTimeout(400);
  assert.equal(await flutuante.isVisible(), false, "as especialidades têm os próprios botões de WhatsApp");
  await pagina.locator("#servicos .servico").nth(2).scrollIntoViewIfNeeded();
  await pagina.waitForTimeout(400);
  assert.equal(await flutuante.isVisible(), true);
  await pagina.locator("#contato").scrollIntoViewIfNeeded();
  await pagina.waitForTimeout(400);
  assert.equal(await flutuante.isVisible(), false, "no contato o WhatsApp já aparece");

  const trocar = pagina.locator(".intencao", { hasText: "Quero trocar de contador" });
  await trocar.click();
  assert.equal(await trocar.getAttribute("aria-pressed"), "true");
  assert.equal(await pagina.inputValue('select[name="assunto"]'), "Trocar de contador");
  assert.equal(await pagina.locator("#titulo-formulario").innerText(), "Quero trocar de contador");
  assert.match(decodeURIComponent(await pagina.locator("#whats-escritorio").getAttribute("href")), /quero trocar de contador/);
  assert.equal(await pagina.evaluate(() => document.activeElement && document.activeElement.name), "nome");
  await pagina.locator(".intencao", { hasText: "Quero abrir uma empresa" }).click();
  assert.equal(await pagina.inputValue('select[name="assunto"]'), "Abrir uma empresa");
  assert.equal(await trocar.getAttribute("aria-pressed"), "false");
  assert.deepEqual(erros, []);
  await ctx.close();
});

test("formulário: pede nome, assunto e um canal de resposta; confere telefone, e-mail e consentimento antes de enviar", async () => {
  const { ctx, pagina } = await abrir();
  let chamadas = 0;
  await pagina.route(API, (rota) => {
    chamadas++;
    return rota.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
  });
  await pagina.goto(base + "/#contato", { waitUntil: "networkidle" });
  const enviar = () => pagina.locator('#formulario-contato button[type="submit"]').click();
  const status = () => pagina.locator("#formulario-status").innerText();
  await enviar();
  assert.equal(await status(), "Falta o seu nome.");
  assert.equal(await pagina.locator('input[name="nome"]').getAttribute("aria-invalid"), "true");
  await pagina.fill('input[name="nome"]', "Maria Souza");
  await enviar();
  assert.equal(await status(), "Deixe um WhatsApp ou um e-mail para a resposta.");
  await pagina.fill('input[name="telefone"]', "abc");
  await enviar();
  assert.match(await status(), /Confira o WhatsApp ou telefone/);
  await pagina.fill('input[name="telefone"]', "");
  await pagina.fill('input[name="email"]', "maria@empresa");
  await enviar();
  assert.match(await status(), /Confira o e-mail/);
  await pagina.fill('input[name="email"]', "maria@empresa.com.br");
  await enviar();
  assert.match(await status(), /Marque a concordância/);
  assert.equal(chamadas, 0);
  // Os campos obrigatórios estão marcados e a ajuda diz o que é opcional
  assert.match(await pagina.locator("#formulario-contato").innerText(), /Empresa \(opcional\)[\s\S]*Mensagem \(opcional\)/);
  await ctx.close();
});

test("formulário: só com WhatsApp e sem mensagem envia; se o envio falhar, oferece WhatsApp e e-mail com a mensagem pronta", async () => {
  const { ctx, pagina, erros } = await abrir();
  let corpo = null;
  let resposta = { status: 200, body: '{"ok":true}' };
  await pagina.route(API, (rota) => {
    corpo = JSON.parse(rota.request().postData());
    return rota.fulfill({ status: resposta.status, contentType: "application/json", body: resposta.body, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  await pagina.goto(base + "/#contato", { waitUntil: "networkidle" });
  await pagina.waitForTimeout(2600);
  await pagina.fill('input[name="nome"]', "Maria Souza");
  await pagina.fill('input[name="telefone"]', "(63) 99999-0000");
  await pagina.check('input[name="consentimento"]');
  await pagina.locator('#formulario-contato button[type="submit"]').click();
  await pagina.locator("#formulario-status.ok").waitFor();
  assert.equal(await pagina.locator("#formulario-status").innerText(), "Mensagem enviada. Vamos responder pelo WhatsApp informado.");
  assert.equal(corpo.nome, "Maria Souza");
  assert.equal(corpo.telefone, "(63) 99999-0000");
  assert.equal(corpo.email, "");
  assert.equal(corpo.assunto, "Quero ser cliente");
  assert.equal(corpo.mensagem, "Quero conversar sobre: Quero ser cliente.");
  assert.equal(corpo.consentimento, true);
  assert.equal(corpo.site, "");
  assert.ok(corpo.tempo >= 2500);
  assert.equal(await pagina.inputValue('input[name="nome"]'), "");

  resposta = { status: 503, body: '{"ok":false,"mensagem":"O envio pelo formulário ainda não está ligado."}' };
  await pagina.fill('input[name="nome"]', "Maria Souza");
  await pagina.fill('input[name="email"]', "maria@empresa.com.br");
  await pagina.selectOption('select[name="assunto"]', "Abrir uma empresa");
  await pagina.fill('textarea[name="mensagem"]', "Quero abrir uma loja.");
  await pagina.check('input[name="consentimento"]');
  await pagina.locator('#formulario-contato button[type="submit"]').click();
  await pagina.locator("#formulario-status.erro").waitFor();
  assert.match(await pagina.locator("#formulario-status").innerText(), /ainda não está ligado/);
  assert.ok(await pagina.locator("#formulario-alternativa").isVisible());
  const whats = decodeURIComponent(await pagina.locator("#alternativa-whats").getAttribute("href"));
  assert.ok(whats.startsWith(WHATS));
  assert.match(whats, /Assunto: Abrir uma empresa/);
  assert.match(whats, /Quero abrir uma loja\./);
  assert.match(await pagina.locator("#alternativa-email").getAttribute("href"), /^mailto:onguaresescontato@gmail\.com\?subject=/);
  assert.deepEqual(erros, []);
  await ctx.close();
});

test("privacidade e página não encontrada: mesmo tema, sem script de tema e com caminho de volta", async () => {
  const { ctx, pagina, erros } = await abrir({ colorScheme: "dark" });
  const p = await pagina.goto(base + "/privacidade", { waitUntil: "networkidle" });
  assert.equal(p.status(), 200);
  assert.match(await pagina.locator("h1").textContent(), /Política de privacidade/);
  assert.match(await pagina.content(), /não os usamos para treinar inteligência artificial/);
  assert.match(await pagina.locator("body").innerText(), /WhatsApp ou telefone, e-mail, ou os dois/);
  assert.equal(await pagina.evaluate(() => getComputedStyle(document.body).backgroundColor), "rgb(247, 251, 248)");
  const n = await pagina.goto(base + "/nao-existe", { waitUntil: "networkidle" });
  assert.equal(n.status(), 404);
  assert.match(await pagina.locator("h1").textContent(), /Página não encontrada/);
  assert.equal(await pagina.locator(`a[href="${PORTAL}"]`).count(), 1);
  assert.deepEqual(erros, []);
  await ctx.close();
});
