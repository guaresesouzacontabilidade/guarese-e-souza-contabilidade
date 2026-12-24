import React from "react";
import { Easing, Img, staticFile, useCurrentFrame } from "remotion";
import { BORDAO, COR, ENDERECO, FONTE, FONTE_MARCA, NOME, SUBNOME } from "../tema";
import { acaso, cheio, expo, mix, mola, pr, sai, useQuadro } from "../util";

/** Cena 9 (30 a 33 s): a assinatura oficial, o bordão e o endereço do portal. */
export function Encerramento() {
  const f = useCurrentFrame();
  const { w, h, v, u, cx, cy } = useQuadro();
  const t = mola(f, 22, 14, 0.9);
  const S = (v ? 330 : 290) * u;
  const varre = pr(f, 62, 118, Easing.inOut(Easing.cubic));
  const url = staticFile("marca/simbolo-2048.png");
  return (
    <div style={{ ...cheio, background: `radial-gradient(ellipse 70% 60% at 50% 44%, #0b5a41 0%, ${COR.institucional} 50%, ${COR.noite} 100%)`, overflow: "hidden", fontFamily: FONTE, color: "#fff" }}>
      {/* brilho atrás do símbolo */}
      <div style={{ position: "absolute", left: cx - 520 * u, top: cy - 700 * u, width: 1040 * u, height: 1040 * u, borderRadius: "50%", background: "radial-gradient(circle, rgba(150,255,205,0.3) 0%, rgba(60,200,140,0.1) 40%, transparent 66%)", opacity: Math.min(1, t) * (0.85 + 0.15 * Math.sin(f / 16)), transform: `scale(${mix(Math.min(1, t), 0.3, 1)})` }} />
      {Array.from({ length: 30 }).map((_, i) => {
        const a = acaso(i) * Math.PI * 2, d = (140 + acaso(i + 9) * 560) * u * pr(f, 20, 150, sai);
        return <div key={i} style={{ position: "absolute", left: cx + Math.cos(a) * d, top: cy - 180 * u + Math.sin(a) * d * 0.7, width: 4 * u, height: 4 * u, borderRadius: "50%", background: "#eafff3", opacity: 0.6 * Math.sin(pr(f, 20, 150) * Math.PI), boxShadow: `0 0 ${10 * u}px rgba(200,255,225,0.7)` }} />;
      })}
      <div style={{ position: "absolute", left: cx - S / 2, top: cy - (v ? 520 : 400) * u, width: S, height: S, transform: `scale(${mix(Math.min(1.06, t), 0.2, 1)})`, opacity: Math.min(1, t * 1.5) }}>
        <Img src={url} style={{ ...cheio }} />
        {/* luz varrendo o símbolo */}
        <div style={{ ...cheio, WebkitMaskImage: `url(${url})`, maskImage: `url(${url})`, WebkitMaskSize: "100% 100%", maskSize: "100% 100%", background: `linear-gradient(110deg, transparent ${mix(varre, -50, 100)}%, rgba(255,255,255,0.85) ${mix(varre, -30, 120)}%, transparent ${mix(varre, -10, 140)}%)` }} />
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: cy - (v ? 130 : 60) * u, textAlign: "center" }}>
        <div style={{ fontFamily: FONTE_MARCA, fontWeight: 700, fontSize: (v ? 104 : 128) * u, letterSpacing: "0.02em", lineHeight: 1, whiteSpace: "nowrap" }}>
          {NOME.split("").map((l, i) => {
            const k = pr(f, 36 + i * 2.5, 62 + i * 2.5, expo);
            return <span key={i} style={{ display: "inline-block", opacity: k, transform: `translateY(${(1 - k) * 60 * u}px)`, filter: `blur(${(1 - k) * 8 * u}px)` }}>{l}</span>;
          })}
        </div>
        <div style={{ marginTop: 24 * u, display: "flex", alignItems: "center", justifyContent: "center", gap: 20 * u, color: "#ff9d9d", fontWeight: 700, fontSize: 36 * u, letterSpacing: "0.55em", opacity: pr(f, 60, 80) }}>
          <span style={{ width: 90 * u * pr(f, 60, 90, expo), height: 2 * u, background: "currentColor" }} />
          <span style={{ marginRight: "-0.55em" }}>{SUBNOME}</span>
          <span style={{ width: 90 * u * pr(f, 60, 90, expo), height: 2 * u, background: "currentColor", marginLeft: "0.55em" }} />
        </div>
        <div style={{ marginTop: 44 * u, fontSize: 38 * u, fontStyle: "italic", color: "#d9f2e6", opacity: pr(f, 76, 98), transform: `translateY(${(1 - pr(f, 76, 98, sai)) * 16 * u}px)` }}>{BORDAO}</div>
        <div style={{ marginTop: 54 * u, display: "inline-block", padding: `${16 * u}px ${38 * u}px`, borderRadius: 60 * u, border: `${1.5 * u}px solid rgba(255,255,255,0.3)`, background: "rgba(255,255,255,0.07)", fontSize: 30 * u, fontWeight: 550, letterSpacing: "0.01em", opacity: pr(f, 92, 114), transform: `scale(${mix(pr(f, 92, 116, expo), 0.9, 1)})` }}>{ENDERECO}</div>
      </div>
      <div style={{ ...cheio, background: "#000", opacity: pr(f, 156, 180) }} />
    </div>
  );
}
