import React from "react";
import { useCurrentFrame } from "remotion";
import { COR, FONTE, PALETA } from "../tema";
import { cheio, expo, mix, pr, useQuadro } from "../util";

/** Cena 4 (10 a 13 s): blocos de cor que deslizam e ocupam a tela, com nome, hexadecimal e RGB. */
export function Paleta() {
  const f = useCurrentFrame();
  const { w, h, v, u } = useQuadro();
  const PASSO = 25;
  const direcoes = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 0]];
  const cols = v ? 2 : 3, lins = v ? 3 : 2;
  const expandir = pr(f, 164, 180);

  return (
    <div style={{ ...cheio, background: "#fff", overflow: "hidden", fontFamily: FONTE }}>
      {PALETA.slice(0, 5).map((c, i) => {
        const ini = 4 + i * PASSO;
        const t = pr(f, ini, ini + 20, expo);
        if (t <= 0) return null;
        const [ax, ay] = direcoes[i];
        const txt = pr(f, ini + 6, ini + 24, expo);
        return (
          <div key={c.hex} style={{ ...cheio, background: c.hex, color: c.texto, transform: `translate(${ax * (1 - t) * 100}%, ${ay * (1 - t) * 100}%)` }}>
            <div style={{ position: "absolute", left: 90 * u, top: 80 * u, fontSize: 26 * u, fontWeight: 600, letterSpacing: "0.18em", textTransform: "uppercase", opacity: 0.72 * txt }}>{c.papel}</div>
            <div style={{ position: "absolute", right: 90 * u, top: 80 * u, fontSize: 26 * u, fontWeight: 500, opacity: 0.6 * txt, fontVariantNumeric: "tabular-nums" }}>0{i + 1} / 06</div>
            <div style={{ position: "absolute", left: 90 * u, bottom: (v ? 330 : 210) * u, overflow: "hidden", paddingBottom: 12 * u }}>
              <div style={{ fontSize: (v ? 128 : c.nome.length > 12 ? 150 : 190) * u, fontWeight: 650, letterSpacing: "-0.035em", lineHeight: 1.02, transform: `translateY(${(1 - txt) * 105}%)`, maxWidth: w - 180 * u }}>{c.nome}</div>
            </div>
            <div style={{ position: "absolute", left: 96 * u, bottom: (v ? 210 : 110) * u, display: "flex", gap: 56 * u, fontSize: 38 * u, fontWeight: 500, fontVariantNumeric: "tabular-nums", opacity: txt, transform: `translateY(${(1 - txt) * 24 * u}px)` }}>
              <span>{c.hex}</span>
              <span style={{ opacity: 0.72 }}>RGB {c.rgb}</span>
            </div>
            <div style={{ position: "absolute", right: 90 * u, bottom: (v ? 210 : 110) * u, width: 150 * u * txt, height: 6 * u, background: c.texto, opacity: 0.85 }} />
          </div>
        );
      })}

      {/* grade final com todas as cores */}
      {PALETA.map((c, i) => {
        const ini = 132 + i * 4;
        const t = pr(f, ini, ini + 20, expo);
        if (t <= 0) return null;
        const col = i % cols, lin = Math.floor(i / cols);
        const cw = w / cols, ch = h / lins;
        const ultimo = i === PALETA.length - 1;
        const x = ultimo ? mix(expandir, col * cw, 0) : col * cw;
        const y = ultimo ? mix(expandir, lin * ch, 0) : lin * ch;
        const ww = ultimo ? mix(expandir, cw, w) : cw;
        const hh = ultimo ? mix(expandir, ch, h) : ch;
        return (
          <div key={c.hex} style={{ position: "absolute", left: x, top: y, width: ww + 1, height: hh + 1, background: c.hex, color: c.texto, zIndex: ultimo ? 5 : 1, transform: `translateY(${(1 - t) * (lin === 0 ? -100 : 100)}%)` }}>
            <div style={{ position: "absolute", left: 44 * u, bottom: 40 * u, opacity: pr(f, ini + 10, ini + 26) * (ultimo ? 1 - expandir : 1) }}>
              <div style={{ fontSize: 40 * u, fontWeight: 650, letterSpacing: "-0.02em" }}>{c.nome}</div>
              <div style={{ marginTop: 8 * u, fontSize: 24 * u, opacity: 0.72, fontVariantNumeric: "tabular-nums" }}>{c.hex} · RGB {c.rgb}</div>
            </div>
          </div>
        );
      })}
      <div style={{ ...cheio, background: COR.nevoa, opacity: 0 }} />
    </div>
  );
}
