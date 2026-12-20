# Site institucional — Catarinense Contabilidade & Gestão

Site estático feito com **Vite** (HTML, CSS e JavaScript, sem bibliotecas):
o Vite junta e minifica o CSS e o JavaScript, com o nome versionado, e gera a
pasta `dist`, que é o que vai para o ar. Publicado na Vercel, que roda `npm ci`
e `npm run build` e publica a pasta `dist` (configurado no `vercel.json`).

Endereço: **https://catarinensegestao.com.br** (o `www` redireciona para
ele). O domínio está no Registro.br, com três entradas na zona DNS: tipo A
(nome em branco) `76.76.21.21`, CNAME `www` → `cname.vercel-dns.com` e CNAME
`portal` → `cname.vercel-dns.com` (o portal fica em
`https://portal.catarinensegestao.com.br`). O certificado (https) é renovado
pela Vercel.

Endereço antigo: `onguaresescontabilidade.com.br` (e o `www`) redireciona para
o novo, e `portal.onguaresescontabilidade.com.br` redireciona para o portal
novo, mantendo o caminho (links antigos continuam funcionando). Os
redirecionamentos ficam em Vercel → Project → Settings → Domains.

## Direção visual

- **Um tema só, verde**, igual com o aparelho no modo claro ou escuro
  (`<meta name="color-scheme" content="only light">`). A escolha de tema que o
  site antigo guardava no navegador é apagada ao abrir.
- Cores (em `:root`, no começo de `css/site.css`):

  | Cor | Uso |
  | --- | --- |
  | `#073F30` verde profundo | botões, seção do Catarinense Tech, rodapé |
  | `#0B291F` verde floresta | títulos e texto |
  | `#116348` verde esmeralda | links, ícones, destaques e o contorno de foco |
  | `#E3F2E9` verde suave | seções alternadas e itens escolhidos |
  | `#F7FBF8` verde branco | fundo e texto sobre o verde profundo |

  O vermelho aparece **só na logo**. Situações (vencida, enviado, erro) usam
  ícone e texto, não só cor.
- Fontes no próprio site (`public/fontes`, licença OFL): **Source Serif 4** nos
  títulos e **Inter** no resto. Título principal de 38 a 72 px e texto de 16 a
  19 px, conforme a largura da tela. Largura máxima do conteúdo: 1200 px.
- Nada fica escondido esperando animação: sem JavaScript, tudo aparece aberto
  (especialidades abertas, vídeo com os controles do navegador).
- A logo (símbolo + CATARINENSE + "Contabilidade e Gestão") fica em
  `public/img/logo-horizontal.png`; no rodapé verde ela vai sobre uma placa
  clara, sem alteração. A arte original está em
  `../portal/docs/marca/catarinense-original.png`.

## Seções da página

| Seção (`id`) | O que tem | Âncora antiga que continua valendo |
| --- | --- | --- |
| `inicio` | título, texto, "Falar com um contador" (WhatsApp com mensagem pronta), "Ver o portal em ação" e as telas do portal (computador atrás, celular com a agenda de guias à frente; no celular essa composição não aparece, porque a mesma tela está na seção do portal) | — |
| `especialidades` | "O que você precisa resolver hoje?": médicos e clínicas, produtores rurais, comércio/serviços/indústria. No computador, uma escolha de cada vez; no celular, seções que abrem e fecham. Cada uma tem o seu botão de WhatsApp com a mensagem do assunto. | `#para-quem` |
| `servicos` | cinco serviços: o primeiro nível em linguagem simples; o detalhe técnico e os regimes (MEI, Simples, Presumido, Real, produtor rural) abrem ao tocar | — |
| `portal` | Catarinense Tech (fundo verde profundo): três tarefas ligadas ao vídeo, "Ver todos os recursos" (com as condições: certificado digital, emissão de notas, permissões) e o link de acesso | — |
| `escritorio` | "Quem atende você na Catarinense.": João Pedro Guarese e Renan Bruno, com o WhatsApp de cada um | `#quem-somos` |
| `duvidas` | perguntas frequentes | — |
| `contato` | "Quero abrir uma empresa" / "Quero trocar de contador" (preenchem o assunto do formulário e o WhatsApp do escritório), como funciona em quatro passos, canais, endereço com mapa e o formulário | `#como-funciona` |

O atalho flutuante do WhatsApp só aparece quando não há outro WhatsApp à vista
(botão do topo, especialidades, escritório e contato têm os seus), para não
repetir botões.

## Telas e vídeo do portal

Todas as telas são da **demonstração** do Catarinense Tech, com uma empresa e
valores fictícios, e a legenda diz isso.

| Arquivo | Onde aparece |
| --- | --- |
| `public/img/tech-inicio-computador.webp` | topo, tela do computador (só no computador) |
| `public/img/tech-guias-celular.webp` | topo, celular (a partir do tablet) e seção do portal (tarefa "guias") |
| `public/img/tech-pendencias-celular.webp` | seção do portal, tarefa "documentos" |
| `public/img/tech-minha-empresa-celular.webp` | seção do portal, tarefa "resultado" |
| `public/video/portal-demonstracao.webm` e `.mp4` | seção do portal, a partir do tablet |
| `public/img/portal-computador.webp` | capa do vídeo (primeiro quadro) |

O vídeo só baixa quando a seção chega perto da tela, toca sem som e pausa
quando sai; com "pouco movimento" ou economia de dados no aparelho ele não
toca sozinho, e o botão deixa tocar e pausar. No celular o vídeo e a capa não
são baixados: aparece a tela do celular da tarefa escolhida.

Cada tarefa leva a um trecho do vídeo (atributos `data-inicio` e `data-fim`,
em segundos, em `index.html`):

| Tarefa | Trecho | Tela do vídeo |
| --- | --- | --- |
| Consultar guias e vencimentos | 20 s a 28 s | agenda de pagamentos |
| Enviar documentos e conferir pendências | 8 s a 20 s | enviar documentos e meus documentos |
| Acompanhar o resultado do mês e tirar dúvidas | 28 s a 48 s | saúde financeira e mensagens |

Se o vídeo for regravado, confira esses tempos.

## Fotos da equipe

Sem retratos autorizados, a seção do escritório usa os nomes em tipografia
(não usamos rostos inventados). Para colocar as fotos: retratos reais de
João Pedro Guarese e Renan Bruno, autorizados, em `public/img/` (WebP, cerca de
800 px de largura), e uma `<img>` em cada `<li class="pessoa">` de
`index.html`. Sem registros profissionais, depoimentos, números ou promessas de
economia que não existam.

## Formulário de contato

O formulário envia para `https://portal.catarinensegestao.com.br/api/site/contato`
(rota do portal, `portal/src/app/api/site/contato`), que manda a mensagem
para o e-mail do escritório usando o servidor de e-mail do portal. Nada é
guardado no banco.

- Obrigatórios: **nome**, **assunto** e **um canal para a resposta**
  (WhatsApp/telefone ou e-mail). Empresa e mensagem são opcionais; sem
  mensagem, vai "Quero conversar sobre: (assunto)."
- Com e-mail, a resposta do escritório vai direto para a pessoa; só com
  WhatsApp, o e-mail ao escritório avisa para responder por lá.
- Se o envio não der certo (ou o e-mail do portal não estiver configurado), o
  site mostra o aviso real do servidor e oferece o WhatsApp e o e-mail com a
  mensagem já escrita. Nada é simulado.
- Proteções: campo isca, tempo mínimo de preenchimento, limite de envios por
  endereço e só as origens do site são aceitas.
- A regra "só WhatsApp" depende da versão do portal que aceita contato sem
  e-mail: publique o portal junto com (ou antes de) o site.

## Segurança

`vercel.json` define a política de conteúdo (CSP). Não há nenhum script
dentro das páginas: `script-src 'self'` libera só o arquivo do próprio site.
Os dados estruturados (`application/ld+json`) não são executados.

## Pastas

| Pasta ou arquivo | O que tem |
| --- | --- |
| `index.html`, `privacidade.html`, `404.html` | as três páginas (entradas do Vite, ver `vite.config.js`) |
| `css/site.css`, `js/site.js` | estilos e comportamento; o Vite empacota em `/assets` |
| `public/` | arquivos que mantêm o endereço: `img/`, `fontes/`, `video/`, manifesto, `robots.txt`, `sitemap.xml` |
| `testes/` | testes automáticos e o servidor local que imita a Vercel |

## Testar

Na pasta `site`:

```
npm install                    # uma vez
npm run dev                    # site com recarga automática, para editar
npm test                       # compila e testa o build: páginas, tema único, menu, especialidades, vídeo e tarefas, contato, formulário e CSP
npm run build && node testes/servidor.mjs 4000   # o build como na Vercel (com a CSP), em http://localhost:4000
```

Os testes do formulário simulam a resposta do servidor: nenhum contato real é
enviado.
