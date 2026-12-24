import React from "react";
import { Easing, Img, staticFile, useCurrentFrame } from "remotion";
import { COR, FONTE, FONTE_MARCA, NOME } from "../tema";
import { cheio, mix, mola, moeda, pr, useQuadro } from "../util";

/**
 * Cena 8 (26 a 30 s): mosaico (bento) com a marca, as telas reais e a
 * identidade; a câmera abre a partir do bloco do celular. No fim, os blocos
 * convergem para o centro e dão lugar à assinatura.
 */
type Bloco = { c: number; l: number; cw: number; lh: number; tipo: string; img?: string };
const BLOCOS: Bloco[] = [
  { c: 2, l: 1, cw: 2, lh: 2, tipo: "celular" },
  { c: 0, l: 0, cw: 2, lh: 1, tipo: "marca" },
  { c: 2, l: 0, cw: 1, lh: 1, tipo: "tipo" },
  { c: 3, l: 0, cw: 2, lh: 1, tipo: "tela", img: "desk-financeiro" },
  { c: 5, l: 0, cw: 1, lh: 2, tipo: "paisagem" },
  { c: 0, l: 1, cw: 2, lh: 2, tipo: "tela", img: "desk-painel" },
  { c: 4, l: 1, cw: 1, lh: 1, tipo: "icone" },
  { c: 4, l: 2, cw: 2, lh: 1, tipo: "tela", img: "desk-mapa" },
  { c: 0, l: 3, cw: 1, lh: 1, tipo: "tech" },
  { c: 1, l: 3, cw: 2, lh: 1, tipo: "tela", img: "desk-hotel" },
  { c: 3, l: 3, cw: 1, lh: 1, tipo: "numero" },
  { c: 4, l: 3, cw: 2, lh: 1, tipo: "frase" },
  { c: 0, l: -1, cw: 1, lh: 1, tipo: "cor", img: COR.primaria },
  { c: 1, l: -1, cw: 2, lh: 1, tipo: "tela", img: "desk-documentos" },
  { c: 3, l: -1, cw: 1, lh: 1, tipo: "simbolo" },
  { c: 4, l: -1, cw: 2, lh: 1, tipo: "tela", img: "desk-honorarios" },
  { c: 0, l: 4, cw: 2, lh: 1, tipo: "tela", img: "desk-fiscal" },
  { c: 2, l: 4, cw: 1, lh: 1, tipo: "cor", img: COR.esmeralda },
  { c: 3, l: 4, cw: 2, lh: 1, tipo: "tela", img: "desk-calendario" },
  { c: 5, l: 4, cw: 1, lh: 1, tipo: "simbolo" },
  { c: -1, l: 0, cw: 1, lh: 2, tipo: "cor", img: COR.vermelho },
  { c: -1, l: 2, cw: 1, lh: 2, tipo: "paisagem" },
  { c: 6, l: 0, cw: 1, lh: 1, tipo: "simbolo" },
  { c: 6, l: 1, cw: 1, lh: 2, tipo: "cor", img: COR.primaria },
  { c: 6, l: 3, cw: 1, lh: 1, tipo: "tipo" },
  { c: -1, l: -1, cw: 1, lh: 1, tipo: "tipo" },
  { c: 6, l: -1, cw: 1, lh: 1, tipo: "cor", img: COR.menta },
  { c: -1, l: 4, cw: 1, lh: 1, tipo: "icone" },
  { c: 6, l: 4, cw: 1, lh: 1, tipo: "tech" },
];

export function Mosaico() {
  const bruto = useCurrentFrame();
  const f = bruto - 14; // entra 14 quadros antes, em fusão com a cena do celular
  const { w, h, v, u, cx, cy } = useQuadro();
  const P = 330 * u, G = 24 * u; // passo e espaço
  const abre = pr(f, 0, 205, Easing.inOut(Easing.cubic));
  const junta = pr(f, 236, 268, Easing.in(Easing.cubic));
  // começa enquadrando o bloco do celular (2 × 2) e abre até o mosaico todo
  const escala0 = ((v ? 1120 : 860) * u) / (0.86 * (2 * P - G)); // o celular entra do tamanho que saiu da cena anterior
  const desvioX = mix(abre, v ? 0 : 0.22 * w, 0), desvioY = mix(abre, v ? 190 * u : 0, 0);
  const escala1 = v ? 0.56 : 0.86;
  const escala = mix(abre, escala0, escala1) * mix(junta, 1, 0.3);
  const rx = mix(abre, 0, 24), rz = mix(abre, 0, -9);
  const centroX = 3 * P - G / 2, centroY = 2 * P - G / 2;

  return (
    <div style={{ ...cheio, background: `radial-gradient(ellipse at 50% 40%, #0a4a36 0%, ${COR.institucional} 45%, ${COR.noite} 100%)`, overflow: "hidden", fontFamily: FONTE, perspective: 2400 * u, opacity: pr(bruto, 0, 14) * (1 - pr(f, 246, 270)) }}>
      {/* a paisagem da cena anterior se recolhe para dentro do bloco do celular */}
      <div style={{ ...cheio, opacity: 1 - pr(f, 0, 46) }}>
        <Img src={staticFile("paisagem-desfocada.jpg")} style={{ ...cheio, objectFit: "cover", transform: "scale(1.05)" }} />
        <div style={{ ...cheio, background: "linear-gradient(100deg, rgba(0,34,22,0.78) 0%, rgba(0,44,30,0.42) 48%, rgba(0,30,18,0.1) 100%)" }} />
      </div>
      <div style={{ position: "absolute", left: cx + desvioX, top: cy + desvioY, width: 0, height: 0, transformStyle: "preserve-3d", transform: `scale(${escala}) rotateX(${rx}deg) rotateZ(${rz}deg)`, opacity: 1 - pr(f, 250, 268) }}>
        {BLOCOS.map((b, i) => {
          const bx = b.c * P - centroX, by = b.l * P - centroY;
          const bw = b.cw * P - G, bh = b.lh * P - G;
          const dist = Math.hypot(bx + bw / 2, by + bh / 2) / P;
          const t = i === 0 ? 1 : Math.min(1, mola(f, 8 + dist * 16, 16, 0.9));
          const jx = -(bx + bw / 2) * junta * 0.92, jy = -(by + bh / 2) * junta * 0.92;
          const raio = 34 * u;
          const base: React.CSSProperties = { position: "absolute", left: bx, top: by, width: bw, height: bh, borderRadius: raio, overflow: "hidden", opacity: t, transform: `translate(${jx}px, ${jy}px) translateZ(${(1 - t) * -300 * u}px) scale(${mix(t, 0.8, 1)})`, boxShadow: `0 ${30 * u}px ${70 * u}px -${20 * u}px rgba(0,0,0,0.55)`, display: "flex", alignItems: "center", justifyContent: "center" };
          if (b.tipo === "tela") return (
            <div key={i} style={{ ...base, background: "#fff" }}>
              <Img src={staticFile(`telas/${b.img}.png`)} style={{ ...cheio, objectFit: "cover", objectPosition: "left top" }} />
            </div>
          );
          if (b.tipo === "celular") return (
            <div key={i} style={{ ...base }}>
              <Img src={staticFile("paisagem-desfocada.jpg")} style={{ ...cheio, objectFit: "cover" }} />
              <div style={{ ...cheio, background: "linear-gradient(100deg, rgba(0,34,22,0.6), rgba(0,30,18,0.1))" }} />
              <div style={{ position: "relative", height: "86%", aspectRatio: "390 / 844", borderRadius: 40 * u, padding: 9 * u, background: "linear-gradient(145deg, #2a302d, #0a0e0c 40%, #1b201d)", boxShadow: `0 ${30 * u}px ${60 * u}px rgba(0,20,10,0.6)`, boxSizing: "border-box" }}>
                <Img src={staticFile("telas/cel-financeiro.png")} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top", borderRadius: 32 * u }} />
              </div>
            </div>
          );
          if (b.tipo === "marca") return (
            <div key={i} style={{ ...base, background: COR.institucional, border: `${1.5 * u}px solid rgba(255,255,255,0.12)`, gap: 22 * u }}>
              <Img src={staticFile("marca/simbolo-2048.png")} style={{ height: "46%" }} />
              <div><div style={{ fontFamily: FONTE_MARCA, fontWeight: 700, fontSize: 50 * u, color: "#fff", letterSpacing: "0.02em", lineHeight: 1 }}>{NOME}</div><div style={{ marginTop: 10 * u, fontSize: 17 * u, fontWeight: 700, letterSpacing: "0.55em", color: "#ff9d9d" }}>TECH</div></div>
            </div>
          );
          if (b.tipo === "tipo") return (
            <div key={i} style={{ ...base, background: COR.menta, color: COR.institucional, flexDirection: "column" }}>
              <div style={{ fontSize: 150 * u, fontWeight: 700, letterSpacing: "-0.06em", lineHeight: 1 }}>Aa</div>
              <div style={{ fontSize: 20 * u, fontWeight: 600, letterSpacing: "0.14em", marginTop: 6 * u, opacity: 0.7 }}>INTER</div>
            </div>
          );
          if (b.tipo === "paisagem") return <div key={i} style={base}><Img src={staticFile("paisagem.jpg")} style={{ ...cheio, objectFit: "cover", transform: `scale(${1.5 - abre * 0.3})` }} /></div>;
          if (b.tipo === "icone") return (
            <div key={i} style={{ ...base, background: `radial-gradient(circle at 50% 55%, #1aa37b, ${COR.primaria} 70%)` }}>
              <div style={{ width: "54%", height: "54%", borderRadius: "23.5%", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 ${18 * u}px ${40 * u}px rgba(0,30,20,0.45)` }}><Img src={staticFile("marca/simbolo-2048.png")} style={{ width: "62%" }} /></div>
            </div>
          );
          if (b.tipo === "tech") return <div key={i} style={{ ...base, background: COR.vermelho, color: "#fff", fontSize: 44 * u, fontWeight: 700, letterSpacing: "0.5em", textIndent: "0.5em" }}>TECH</div>;
          if (b.tipo === "numero") return (
            <div key={i} style={{ ...base, background: "#fff", color: COR.grafite, flexDirection: "column", alignItems: "flex-start", padding: 30 * u, boxSizing: "border-box" }}>
              <div style={{ fontSize: 19 * u, color: COR.cinza }}>Saldo disponível</div>
              <div style={{ fontSize: 36 * u, fontWeight: 700, letterSpacing: "-0.03em", marginTop: 8 * u, fontVariantNumeric: "tabular-nums" }}>{moeda(42402.44)}</div>
              <svg viewBox="0 0 200 70" style={{ width: "100%", marginTop: 16 * u }}><path d="M0 58 C30 50 40 30 66 36 S110 54 130 28 S176 12 200 6" fill="none" stroke={COR.esmeralda} strokeWidth={5} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - pr(f, 60, 130)} /></svg>
            </div>
          );
          if (b.tipo === "frase") return (
            <div key={i} style={{ ...base, background: COR.primaria, color: "#fff", justifyContent: "flex-start", padding: 44 * u, boxSizing: "border-box", fontSize: 50 * u, fontWeight: 680, letterSpacing: "-0.035em", lineHeight: 1.08 }}>Tudo em<br />um só lugar.</div>
          );
          if (b.tipo === "simbolo") return <div key={i} style={{ ...base, background: "#fff" }}><Img src={staticFile("marca/simbolo-2048.png")} style={{ width: "58%" }} /></div>;
          return <div key={i} style={{ ...base, background: b.img }} />;
        })}
      </div>
      <div style={{ ...cheio, background: "radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(0,20,12,0.55) 100%)", pointerEvents: "none" }} />
    </div>
  );
}
