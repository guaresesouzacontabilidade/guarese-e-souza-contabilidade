import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { tipoImagem } from "@/lib/imagens";
import { TIMBRE_MAX_ENVIO, type Margens } from "./timbre-regras";

/**
 * Papel timbrado próprio do escritório: o arquivo enviado (PDF ou imagem A4)
 * vira uma imagem A4 de 200 dpi (JPEG, fundo branco) que vai no fundo de cada
 * folha do PDF e no cabeçalho do Word (atrás do texto). O texto fica dentro das
 * margens que o escritório define, para não escrever em cima da arte.
 */

export const BUCKET_TIMBRES = "adv-timbres";

export interface TimbreEscritorio {
  /** Imagem A4 (data URL JPEG) do fundo de cada folha. */
  imagem: string;
  /** Margens do texto, em milímetros, a partir das bordas da folha. */
  margens: Margens;
}

/** Folha A4 a 200 dpi. */
const LARGURA_PX = 1654;
const ALTURA_PX = 2339;
/** A4 em pé: altura ÷ largura = 1,414 (aceita até ~2,5% de diferença, sem deformar a arte). */
const PROPORCAO = { min: 1.38, max: 1.45 };

type Resultado = { ok: true; imagem: Buffer; origem: "pdf" | "imagem" } | { ok: false; erro: string };

const MSG_A4 = "O papel timbrado precisa estar em folha A4 em pé (21 × 29,7 cm). No Word: Layout → Tamanho → A4, e depois Arquivo → Salvar como → PDF.";

/** Converte o arquivo enviado (PDF, PNG ou JPEG) na imagem A4 do papel timbrado. */
export async function prepararTimbre(bytes: Uint8Array): Promise<Resultado> {
  if (!bytes.length) return { ok: false, erro: "Escolha o arquivo do papel timbrado." };
  if (bytes.length > TIMBRE_MAX_ENVIO) return { ok: false, erro: "O arquivo deve ter até 1,9 MB. No Word, salve o PDF com a opção \"Tamanho mínimo\"." };
  const canvas = await import("@napi-rs/canvas");
  const ehPdf = Buffer.from(bytes.subarray(0, 5)).toString("latin1") === "%PDF-";
  let fonte: Awaited<ReturnType<typeof canvas.loadImage>>;
  if (ehPdf) {
    try {
      const { getDocumentProxy, renderPageAsImage } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(bytes));
      const pagina = await pdf.getPage(1);
      const { width, height } = pagina.getViewport({ scale: 1 });
      if (height / width < PROPORCAO.min || height / width > PROPORCAO.max) return { ok: false, erro: MSG_A4 };
      const png = await renderPageAsImage(pdf, 1, { canvasImport: () => import("@napi-rs/canvas"), width: LARGURA_PX });
      fonte = await canvas.loadImage(Buffer.from(png));
    } catch {
      return { ok: false, erro: "Não foi possível ler o PDF. Salve de novo pelo Word (Arquivo → Salvar como → PDF) e envie." };
    }
  } else {
    if (!tipoImagem(bytes)) return { ok: false, erro: "Use um PDF ou uma imagem PNG ou JPG." };
    try {
      fonte = await canvas.loadImage(Buffer.from(bytes));
    } catch {
      return { ok: false, erro: "Não foi possível ler a imagem. Envie de novo em PNG ou JPG." };
    }
    if (!fonte.width || !fonte.height || fonte.width * fonte.height > 60_000_000) return { ok: false, erro: "Imagem grande demais. Envie em até 4000 × 5700 pixels." };
    if (fonte.height / fonte.width < PROPORCAO.min || fonte.height / fonte.width > PROPORCAO.max) return { ok: false, erro: MSG_A4 };
    if (fonte.width < 800) return { ok: false, erro: "Imagem pequena demais: sairia borrada. Envie com pelo menos 800 pixels de largura (o ideal é 1654 × 2339, A4 em 200 dpi) ou em PDF." };
  }
  // Folha A4 com fundo branco (a transparência vira branco)
  const c = canvas.createCanvas(LARGURA_PX, ALTURA_PX);
  const g = c.getContext("2d");
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, LARGURA_PX, ALTURA_PX);
  g.drawImage(fonte, 0, 0, LARGURA_PX, ALTURA_PX);
  const imagem = await c.encode("jpeg", 90);
  return { ok: true, imagem, origem: ehPdf ? "pdf" : "imagem" };
}

/** Papel timbrado do escritório para os documentos (null: usa o timbre padrão), lido com as regras de acesso de quem pediu. */
export async function carregarTimbre(supabase: Pick<SupabaseClient, "from" | "storage">, empresaId: string): Promise<TimbreEscritorio | null> {
  const { data: cfg } = await supabase.from("adv_config").select("timbre_path, margem_sup, margem_inf, margem_esq, margem_dir").eq("empresa_id", empresaId).maybeSingle();
  const c = cfg as { timbre_path: string | null; margem_sup: number; margem_inf: number; margem_esq: number; margem_dir: number } | null;
  if (!c?.timbre_path) return null;
  try {
    const { data } = await supabase.storage.from(BUCKET_TIMBRES).download(c.timbre_path);
    if (!data || data.size > 6_000_000) return null;
    const bytes = new Uint8Array(await data.arrayBuffer());
    const tipo = tipoImagem(bytes);
    if (!tipo) return null;
    return {
      imagem: `data:${tipo};base64,${Buffer.from(bytes).toString("base64")}`,
      margens: { sup: Number(c.margem_sup), inf: Number(c.margem_inf), esq: Number(c.margem_esq), dir: Number(c.margem_dir) },
    };
  } catch {
    return null;
  }
}
