import { cn } from "@/lib/utils";

/**
 * Composição da área institucional da entrada: réguas horizontais finas e
 * linhas de crescimento que sobem da esquerda para a direita, como um gráfico.
 * Só a linha principal é desenhada aos poucos, uma vez; as outras ficam
 * paradas e bem apagadas. Sem formas decorativas soltas.
 */
const SERIES = [
  "M0 330 L60 318 L120 322 L180 296 L240 302 L300 270 L360 262 L420 230 L480 236 L540 196 L600 182",
  "M0 360 L60 352 L120 340 L180 344 L240 320 L300 326 L360 300 L420 292 L480 266 L540 258 L600 236",
  "M0 300 L60 292 L120 300 L180 268 L240 250 L300 256 L360 214 L420 196 L480 170 L540 150 L600 112",
];

export function LinhasCrescimento({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 600 400" preserveAspectRatio="none" fill="none" aria-hidden className={cn("pointer-events-none", className)}>
      {[80, 160, 240, 320].map((y) => (
        <line key={y} x1="0" x2="600" y1={y} y2={y} stroke="currentColor" strokeOpacity="0.08" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      ))}
      <path d={SERIES[0]} stroke="currentColor" strokeOpacity="0.16" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
      <path d={SERIES[1]} stroke="currentColor" strokeOpacity="0.1" strokeWidth="1.25" vectorEffect="non-scaling-stroke" />
      <path
        d={SERIES[2]}
        pathLength={1}
        className="linha-crescimento"
        stroke="#7fd6b0"
        strokeWidth="2"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx="600" cy="112" r="4" className="ponto-crescimento" fill="#7fd6b0" />
    </svg>
  );
}
