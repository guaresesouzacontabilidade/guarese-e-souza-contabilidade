import React from "react";
import { Easing, Img, staticFile, useCurrentFrame } from "remotion";
import { COR, FONTE } from "../tema";
import { celular, cheio, expo, janelaPainel, mix, pr, sai, useQuadro } from "../util";

/**
 * Cena 7 (22 a 26 s): a janela do painel vira o celular (mesma tela, versão
 * de bolso do portal) sobre a paisagem ao entardecer, com profundidade de campo.
 */
export function Mobilidade() {
  const f = useCurrentFrame();
  const { w, h, v, u } = useQuadro();
  const J = janelaPainel(w, h, u, v);
  const C = celular(w, h, u, v);
  const m = pr(f, 0, 44, Easing.inOut(Easing.cubic));
  const x = mix(m, J.x, C.x), y = mix(m, J.y, C.y), larg = mix(m, J.larg, C.larg), alt = mix(m, J.alt, C.alt), raio = mix(m, J.raio, C.raio);
  const borda = m * 13 * u;
  const flut = Math.sin(f / 38) * 10 * u * m;
  const giro = mix(pr(f, 20, 240, Easing.out(Easing.quad)), v ? -10 : -20, v ? -3 : -7) * m;
  const troca = pr(f, 132, 160, Easing.inOut(Easing.cubic));
  const frase = ["Sua gestão,", "onde você estiver."];

  return (
    <div style={{ ...cheio, background: COR.nevoa, overflow: "hidden", fontFamily: FONTE }}>
      <div style={{ ...cheio, opacity: pr(f, 0, 40) }}>
        <Img src={staticFile("paisagem-desfocada.jpg")} style={{ ...cheio, objectFit: "cover", transform: `scale(${mix(pr(f, 0, 240, Easing.linear), 1.18, 1.05)}) translateX(${mix(pr(f, 0, 240, Easing.linear), -2.5, 1.5)}%)` }} />
        <div style={{ ...cheio, background: "linear-gradient(100deg, rgba(0,34,22,0.78) 0%, rgba(0,44,30,0.42) 48%, rgba(0,30,18,0.1) 100%)" }} />
        {/* raios de luz */}
        <div style={{ ...cheio, mixBlendMode: "screen", opacity: 0.5, background: `conic-gradient(from ${200 + f / 14}deg at 24% 12%, transparent 0deg, rgba(255,214,150,0.55) 14deg, transparent 30deg, transparent 50deg, rgba(255,226,170,0.35) 62deg, transparent 80deg, transparent 360deg)` }} />
      </div>

      {/* frase */}
      <div style={{ position: "absolute", left: v ? 0 : 110 * u, right: v ? 0 : undefined, top: v ? 190 * u : h / 2 - 150 * u, textAlign: v ? "center" : "left", color: "#fff", fontSize: (v ? 96 : 112) * u, fontWeight: 680, letterSpacing: "-0.04em", lineHeight: 1.06, textShadow: `0 ${6 * u}px ${40 * u}px rgba(0,20,10,0.45)` }}>
        {frase.map((l, i) => {
          const t = pr(f, 44 + i * 12, 78 + i * 12, expo);
          return <div key={i} style={{ overflow: "hidden", paddingBottom: 16 * u }}><div style={{ transform: `translateY(${(1 - t) * 110}%)` }}>{l}</div></div>;
        })}
        <div style={{ marginTop: 26 * u, fontSize: 32 * u, fontWeight: 450, letterSpacing: "-0.01em", color: "#d9f2e6", opacity: pr(f, 84, 110), transform: `translateY(${(1 - pr(f, 84, 110, sai)) * 18 * u}px)`, textShadow: "none" }}>No computador, no tablet e no celular.</div>
      </div>

      {/* sombra no chão */}
      <div style={{ position: "absolute", left: C.x - C.larg * 0.2, top: C.y + C.alt - 30 * u, width: C.larg * 1.4, height: 120 * u, borderRadius: "50%", background: "radial-gradient(ellipse, rgba(0,20,10,0.55) 0%, transparent 68%)", opacity: m, filter: `blur(${12 * u}px)` }} />

      {/* a janela que vira celular */}
      <div style={{ ...cheio, perspective: 2000 * u }}>
        <div style={{ position: "absolute", left: x - borda, top: y - borda + flut, width: larg + borda * 2, height: alt + borda * 2, borderRadius: raio + borda, background: "linear-gradient(145deg, #2a302d, #0a0e0c 40%, #1b201d)", boxShadow: `0 ${50 * u}px ${110 * u}px -${30 * u}px rgba(0,20,10,0.7), inset 0 0 0 ${1.5 * u}px rgba(255,255,255,${0.22 * m})`, transform: `rotateY(${giro}deg) rotateX(${m * 3}deg)` }}>
          <div style={{ position: "absolute", left: borda, top: borda, width: larg, height: alt, borderRadius: raio, overflow: "hidden", background: "#fff" }}>
            <Img src={staticFile("telas/desk-painel.png")} style={{ ...cheio, objectFit: "cover", objectPosition: "top", opacity: 1 - pr(f, 8, 34) }} />
            <div style={{ ...cheio, opacity: pr(f, 8, 34) }}>
              <Img src={staticFile("telas/cel-painel.png")} style={{ ...cheio, objectFit: "cover", objectPosition: "top", transform: `translateX(${-troca * 100}%)` }} />
              <Img src={staticFile("telas/cel-financeiro.png")} style={{ ...cheio, objectFit: "cover", objectPosition: "top", transform: `translateX(${(1 - troca) * 100}%)` }} />
            </div>
            {/* reflexo no vidro */}
            <div style={{ ...cheio, background: `linear-gradient(112deg, transparent ${mix(pr(f, 60, 150, sai), -60, 110)}%, rgba(255,255,255,0.34) ${mix(pr(f, 60, 150, sai), -40, 130)}%, transparent ${mix(pr(f, 60, 150, sai), -20, 150)}%)` }} />
          </div>
          {/* ilha */}
          <div style={{ position: "absolute", left: "50%", top: borda + 12 * u, width: 96 * u, height: 26 * u, marginLeft: -48 * u, borderRadius: 14 * u, background: "#050706", opacity: pr(f, 30, 44) }} />
        </div>
      </div>
    </div>
  );
}
