import type { MetadataRoute } from "next";
import { BORDAO_SISTEMA, NOME_SISTEMA } from "@/lib/marca/sistema";

/**
 * Aplicativo instalável (PWA): permite pôr o portal na tela inicial do
 * celular, do tablet ou do computador, abrindo em janela própria, com o ícone
 * e a abertura da marca. No iPhone/iPad, é a instalação que libera as
 * notificações no aparelho. Os atalhos aparecem ao tocar e segurar o ícone
 * (Android e computador).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: NOME_SISTEMA,
    short_name: NOME_SISTEMA,
    description: BORDAO_SISTEMA,
    lang: "pt-BR",
    dir: "ltr",
    start_url: "/painel?origem=app",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#003d2b",
    theme_color: "#003d2b",
    categories: ["business", "finance", "productivity"],
    prefer_related_applications: false,
    icons: [
      { src: "/marca/icone-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/marca/icone-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/marca/icone-mascaravel-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Início", short_name: "Início", url: "/painel?origem=atalho", icons: [{ src: "/marca/icone-192.png", sizes: "192x192" }] },
      { name: "Notificações", short_name: "Avisos", url: "/notificacoes", icons: [{ src: "/marca/icone-192.png", sizes: "192x192" }] },
      { name: "Minha conta", short_name: "Conta", url: "/conta", icons: [{ src: "/marca/icone-192.png", sizes: "192x192" }] },
    ],
  };
}
