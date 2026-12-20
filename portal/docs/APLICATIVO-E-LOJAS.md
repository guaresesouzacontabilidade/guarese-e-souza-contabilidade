# Aplicativo instalável e futura publicação nas lojas

Este documento explica como o portal funciona como aplicativo hoje e o que falta para publicá-lo na App Store (Apple) e na Google Play (Android). Nada disso foi publicado nas lojas.

## Como funciona hoje (PWA)

- **Instalar:** no Android (Chrome), o navegador oferece "Instalar aplicativo". No iPhone/iPad (Safari), toque em Compartilhar e depois em "Adicionar à Tela de Início". No computador (Chrome/Edge), use o ícone de instalar na barra de endereço.
- **Ícone e abertura:** o aplicativo abre em janela própria, com o ícone da marca. Ao abrir pelo ícone, aparece a abertura com o símbolo da Catarinense Tech. A configuração está em `src/app/manifest.ts`.
- **Atalhos:** ao tocar e segurar o ícone (Android e computador), aparecem os atalhos Início, Notificações e Minha conta.
- **Avisos no aparelho:** são ativados em Minha conta. No iPhone, só funcionam com o aplicativo instalado (iOS 16.4 ou mais novo).
- **Sem internet:** quando uma página não abre por falta de conexão, aparece a página "Sem conexão" (`public/offline.html`). O portal **não guarda dados da empresa no aparelho**. Ficam guardados só essa página de aviso, o símbolo da marca e os rascunhos do que a pessoa está escrevendo.
- **Rascunhos:** respostas e mensagens novas ficam guardadas no aparelho por até 7 dias. São apagadas ao enviar, ao sair do portal ou quando outra pessoa entra no mesmo aparelho (`src/lib/rascunho.ts`).
- **Envio sem duplicar:** cada mensagem leva uma chave criada no aparelho. Se a internet cair no meio do envio e a pessoa tocar de novo, o servidor reconhece a chave e não cria uma segunda mensagem (`enviar_mensagem_unica` e `criar_conversa_unica`).
- **Atualização controlada:** quando sai uma versão nova, o portal mostra "Há uma versão nova do portal — Atualizar agora". Ele nunca recarrega sozinho, para não perder o que estiver sendo digitado. A versão é o identificador da publicação na Vercel; o aparelho consulta `/api/versao`.
- **Puxar para atualizar:** no aplicativo instalado, puxar a tela para baixo no topo atualiza os dados.
- **Sessão:** quando a sessão vence, o portal pede para entrar de novo e volta para a tela em que a pessoa estava (`?proximo=`). Os rascunhos continuam guardados.
- **Digital e reconhecimento facial:** a entrada com chave de acesso (passkey) usa o provedor de login (Supabase Auth). Só é oferecida depois que for ativada no provedor (veja `docs/CONFIGURACAO.md`).
- **Câmera e compartilhamento:** o envio de documentos abre a câmera do celular. Quando a câmera é negada ou não existe, sobra o botão de escolher um arquivo. O compartilhamento usa o menu do próprio celular e, quando ele não existe, copia o link.

## Para publicar nas lojas (quando for decidido)

A base do aplicativo continua sendo o próprio portal. Os pacotes das lojas só "embrulham" o endereço publicado e não carregam uma cópia dos dados.

### Google Play (Android)

1. Gerar um pacote **Trusted Web Activity** com o Bubblewrap (`npx @bubblewrap/cli init --manifest https://<endereço>/manifest.webmanifest`).
2. Publicar o arquivo `/.well-known/assetlinks.json` com a impressão digital (SHA-256) da chave de assinatura do aplicativo. Esse arquivo só pode ser criado depois que a chave existir; por isso ele ainda não está no projeto.
3. É preciso uma conta de desenvolvedor Google Play, criada e paga pelo escritório.

### App Store (iPhone/iPad)

1. Criar um aplicativo nativo simples (por exemplo, com Capacitor) que abre o portal publicado, com os ícones e a tela de abertura da marca.
2. A Apple exige que o aplicativo ofereça mais do que um site. Os avisos no aparelho, a câmera e a entrada com Face ID/Touch ID (chave de acesso) contam a favor.
3. É preciso uma conta Apple Developer, criada e paga pelo escritório, e um Mac para gerar o pacote.

### O que já está pronto para isso

- Manifesto completo (nome, ícones normais e "mascaráveis", cores, atalhos, orientação livre).
- Service worker que só trata avisos e a página "Sem conexão", sem guardar dados das empresas.
- Login com chave de acesso pelo provedor de login, que é o que as lojas esperam para biometria.
- Nenhuma chave secreta fica no aparelho.
