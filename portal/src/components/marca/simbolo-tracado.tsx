import { cn } from "@/lib/utils";

/**
 * Contornos do símbolo da Catarinense (a faixa verde com a bandeira e a faixa
 * vermelha), desenhados em linha. Serve para a abertura depois da entrada e
 * para o sinal de carregamento: a linha percorre o contorno e forma o símbolo.
 * Os caminhos acompanham o desenho de /marca/simbolo.png (caixa de 512 × 512).
 */
export const CONTORNO_VERDE =
  "M343 90 L500 6 C505 110 480 200 420 245 C350 295 230 310 150 345 C100 368 65 400 40 440 C80 380 150 330 250 305 C300 295 330 292 343 290 Z";
export const CONTORNO_VERMELHO = "M10 470 C120 390 260 365 370 340 C450 320 490 250 498 185 C515 300 490 420 420 485 C330 445 180 425 10 470 Z";

export function SimboloTracado({
  className,
  modo = "formar",
  cor = "currentColor",
}: {
  className?: string;
  /** "formar": a linha desenha o contorno uma vez; "carregando": a linha corre em volta sem parar. */
  modo?: "formar" | "carregando";
  cor?: string;
}) {
  return (
    <svg viewBox="0 0 512 512" fill="none" aria-hidden className={cn("simbolo-tracado", className)} data-modo={modo}>
      <path d={CONTORNO_VERDE} pathLength={1} stroke={cor} strokeWidth={10} strokeLinejoin="round" strokeLinecap="round" />
      <path d={CONTORNO_VERMELHO} pathLength={1} stroke={cor} strokeWidth={10} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
