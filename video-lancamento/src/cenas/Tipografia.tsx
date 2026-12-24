import React from "react";
import { Easing, Img, interpolateColors, staticFile, useCurrentFrame } from "remotion";
import { COR, FONTE, FONTE_MARCA, NOME } from "../tema";
import { acaso, cheio, expo, mix, moeda, mola, pr, useQuadro } from "../util";

/** Cena 5 (13 a 16 s): a tipografia do sistema, os números e o mosaico com as variações da marca. */
export function Tipografia() {
  const f = useCurrentFrame();
  const { w, h, v, u, cx, cy } = useQuadro();
  const peso = mix(pr(f, 0, 52, Easing.inOut(Easing.sin)), 250, 800);
  const b = pr(f, 46, 64, expo); // bloco verde (números)
  const c = pr(f, 88, 106, expo); // bloco institucional (assinatura)
  const valor = 42402.44 * pr(f, 50, 84, Easing.out(Easing.cubic));
  const pesos = [["Regular", 400], ["Medium", 500], ["Semibold", 600], ["Bold", 700]] as const;

  // mosaico
  const lado = (v ? 135 : 120) * u;
  const cols = Math.ceil(w / lado), lins = Math.ceil(h / lado);
  const fundos = [COR.institucional, COR.primaria, COR.esmeralda, COR.menta, "#ffffff", COR.vermelho, COR.nevoa];
  const zoomFinal = mix(pr(f, 160, 180, Easing.in(Easing.cubic)), 1, 1.5);

  return (
    <div style={{ ...cheio, background: COR.nevoa, overflow: "hidden", fontFamily: FONTE, color: COR.grafite }}>
      {/* Inter */}
      <div style={{ position: "absolute", left: 90 * u, top: v ? cy - 430 * u : 60 * u, fontSize: 26 * u, fontWeight: 600, letterSpacing: "0.18em", color: COR.cinza, opacity: pr(f, 4, 20) }}>TIPOGRAFIA DO SISTEMA</div>
      <div style={{ position: "absolute", left: 80 * u, top: v ? cy - 380 * u : 130 * u, fontSize: (v ? 380 : 470) * u, lineHeight: 1, letterSpacing: "-0.055em", fontVariationSettings: `"wght" ${peso}`, color: COR.institucional, whiteSpace: "nowrap" }}>
        {"Inter".split("").map((l, i) => {
          const t = pr(f, 2 + i * 4, 26 + i * 4, expo);
          return <span key={i} style={{ display: "inline-block", transform: `translateY(${(1 - t) * 60}%)`, opacity: t, filter: `blur(${(1 - t) * 14 * u}px)` }}>{l}</span>;
        })}
      </div>
      <div style={{ position: "absolute", left: 90 * u, right: 90 * u, top: v ? cy + 80 * u : 690 * u, height: 2 * u, background: COR.grafite, opacity: 0.18, transformOrigin: "left", transform: `scaleX(${pr(f, 14, 44, expo)})` }} />
      <div style={{ position: "absolute", left: 90 * u, right: 90 * u, top: v ? cy + 120 * u : 730 * u, display: "flex", flexWrap: "wrap", gap: `${28 * u}px ${70 * u}px`, fontSize: 44 * u }}>
        {pesos.map(([n, p], i) => {
          const t = pr(f, 18 + i * 5, 40 + i * 5, expo);
          return (
            <div key={n} style={{ opacity: t, transform: `translateY(${(1 - t) * 26 * u}px)` }}>
              <div style={{ fontWeight: p, letterSpacing: "-0.02em" }}>{n}</div>
              <div style={{ fontSize: 22 * u, color: COR.cinza, marginTop: 6 * u, fontVariantNumeric: "tabular-nums" }}>{p}</div>
            </div>
          );
        })}
        <div style={{ marginLeft: v ? 0 : "auto", fontSize: 40 * u, fontWeight: 500, color: COR.cinza, alignSelf: "center", opacity: pr(f, 34, 52), letterSpacing: "0.02em" }}>AaBbCc 0123456789 R$ % &</div>
      </div>

      {/* números */}
      {b > 0 ? (
        <div style={{ ...cheio, background: COR.primaria, color: "#fff", transform: `translateY(${(1 - b) * 100}%)` }}>
          <div style={{ position: "absolute", left: 0, right: 0, top: cy - (v ? 150 : 190) * u, textAlign: "center", fontSize: (v ? 150 : 250) * u, fontWeight: 700, letterSpacing: "-0.045em", fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>{moeda(valor)}</div>
          <div style={{ position: "absolute", left: 90 * u, right: 90 * u, bottom: (v ? 420 : 150) * u, display: "flex", justifyContent: "space-between", fontSize: 30 * u, opacity: pr(f, 58, 74) }}>
            {[["Título", 700], ["Texto", 400], ["Número", 600]].map(([n, p]) => (
              <span key={n}><b style={{ fontWeight: 400, opacity: 0.6, marginRight: 14 * u, fontVariantNumeric: "tabular-nums" }}>{p}</b><span style={{ fontWeight: p as number }}>{n}</span></span>
            ))}
          </div>
          <div style={{ position: "absolute", left: 90 * u, right: 90 * u, bottom: (v ? 390 : 120) * u, height: 2 * u, background: "#fff", opacity: 0.3, transformOrigin: "left", transform: `scaleX(${pr(f, 54, 82, expo)})` }} />
        </div>
      ) : null}

      {/* assinatura em Cinzel */}
      {c > 0 ? (
        <div style={{ ...cheio, background: COR.institucional, color: "#fff", transform: `translateX(${(1 - c) * 100}%)` }}>
          <div style={{ position: "absolute", left: 0, right: 0, top: cy - (v ? 110 : 150) * u, opacity: 1 - pr(f, 130, 142), textAlign: "center", fontFamily: FONTE_MARCA, fontWeight: 700, fontSize: (v ? 128 : 230) * u, letterSpacing: "0.02em", lineHeight: 1, whiteSpace: "nowrap" }}>
            {NOME.split("").map((l, i) => {
              const t = pr(f, 92 + i * 2.2, 112 + i * 2.2, expo);
              return <span key={i} style={{ display: "inline-block", opacity: t, transform: `translateY(${(1 - t) * 50}%) scale(${mix(t, 1.3, 1)})` }}>{l}</span>;
            })}
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, top: cy + (v ? 60 : 130) * u, textAlign: "center", fontSize: 30 * u, letterSpacing: "0.3em", color: "#ff9d9d", fontWeight: 600, opacity: pr(f, 112, 124) * (1 - pr(f, 128, 138)) }}>CINZEL BOLD · A ASSINATURA</div>
        </div>
      ) : null}

      {/* mosaico modular com as variações da marca */}
      {f >= 126 ? (
        <div style={{ ...cheio, transform: `scale(${zoomFinal})` }}>
          {Array.from({ length: cols * lins }).map((_, i) => {
            const col = i % cols, lin = Math.floor(i / cols);
            const d = Math.hypot(col * lado + lado / 2 - cx, lin * lado + lado / 2 - cy) / (lado * 1.1);
            const t = mola(f, 128 + d * 1.25, 15, 0.45);
            if (t <= 0.001) return null;
            const k = Math.floor(acaso(i * 3.3) * fundos.length);
            const troca = Math.floor((f - 128) / 9 + acaso(i) * 6);
            const fundo = fundos[(k + (acaso(i + troca) > 0.82 ? 1 : 0)) % fundos.length];
            const marca = acaso(i * 1.7 + 4) > 0.58 && (fundo === "#ffffff" || fundo === COR.menta || fundo === COR.nevoa || fundo === COR.institucional);
            const corFinal = interpolateColors(pr(f, 164, 180), [0, 1], [fundo, COR.nevoa]);
            return (
              <div key={i} style={{ position: "absolute", left: col * lado, top: lin * lado, width: lado + 1, height: lado + 1, background: corFinal, transform: `scale(${Math.min(1.02, t)})`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                {marca ? <Img src={staticFile("marca/simbolo.png")} style={{ width: "56%", height: "56%", opacity: 1 - pr(f, 160, 176), transform: `rotate(${acaso(i) > 0.9 ? 0 : 0}deg)` }} /> : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
