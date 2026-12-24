import React from "react";
import { Easing, Img, staticFile, useCurrentFrame } from "remotion";
import { COR, FONTE } from "../tema";
import { cheio, expo, janelaPainel, mix, moeda, mola, pr, sai, useQuadro } from "../util";

/**
 * Cena 6 (16 a 22 s): os componentes do portal (indicadores, gráfico, lista de
 * pendências, avisos) entram um a um, com dados fictícios da empresa de
 * demonstração, e se fecham no painel real.
 */
const FRASES: [number, string][] = [[4, "Tudo em um só lugar."], [94, "Mais controle."], [184, "Menos burocracia."], [274, "Mais inteligência para sua gestão."]];
const SW = 1560, SH = 620;

const cartao: React.CSSProperties = { position: "absolute", background: "#fff", border: `1px solid ${COR.borda}`, borderRadius: 20, boxShadow: "0 18px 44px -18px rgba(16,24,40,0.22), 0 1px 2px rgba(16,24,40,0.05)" };

function entra(f: number, ini: number, fim: number, atraso = 0): React.CSSProperties {
  const t = mola(f, ini + atraso, 15, 0.8);
  const s = pr(f, fim - 14, fim, Easing.in(Easing.cubic));
  return { opacity: Math.min(1, t * 1.3) * (1 - s), transform: `translateY(${(1 - Math.min(1, t)) * 70 - s * 46}px) scale(${mix(Math.min(1.03, t), 0.94, 1) * mix(s, 1, 0.97)})` };
}

const BARRAS: [number, number][] = [[0, 0], [0.62, 0.1], [0, 0], [0, 0.99], [0.5, 0.16], [0.07, 0.06], [0.5, 0.2], [0, 0.06], [0.58, 0.12], [0.47, 0.11]];
const DATAS = ["24/11", "27/11", "30/11", "03/12", "06/12", "09/12", "12/12", "15/12", "18/12", "21/12"];

export function Funcionalidades() {
  const f = useCurrentFrame();
  const { w, h, v, u, cy } = useQuadro();
  const k = v ? (w - 70 * u) / SW : Math.min((w - 180 * u) / SW, (h - 400 * u) / SH);
  const palcoX = (w - SW * k) / 2;
  const palcoY = v ? cy - (SH * k) / 2 + 60 * u : 300 * u;
  const J = janelaPainel(w, h, u, v);
  const conta = (ini: number, n: number) => moeda(n * pr(f, ini, ini + 46, Easing.out(Easing.cubic)));

  const kpis = [
    ["Faturamento", 4352.5, "3 nota(s) de saída emitida(s)", "▼ 53% vs. período anterior", COR.vermelhoVivo],
    ["Entradas", 24933.12, "recebido no período", "▲ 29% vs. período anterior", COR.esmeralda],
    ["Despesas pagas", 12483.9, "saídas do caixa no período", "▲ 10% vs. período anterior", COR.vermelhoVivo],
    ["Resultado", 13429.22, "receitas − despesas lançadas", "▲ 55% vs. período anterior", COR.esmeralda],
  ] as const;

  const pend = [
    ["#c93636", "2 conta(s) a pagar vencida(s)", "R$ 1.089,90 em atraso", "Ver contas"],
    ["#d97706", "Guia do DAS de novembro disponível", "Vence em 20/12/2026", "Abrir guia"],
    ["#1d5f86", "3 documentos pendentes do mês", "Checklist de novembro", "Enviar"],
    ["#0e7a5a", "Fechamento de novembro em andamento", "Extrato conciliado até 30/11", "Acompanhar"],
  ];
  const avisos = [
    ["Nova guia disponível", "DAS · competência 11/2026"],
    ["Documento recebido pelo escritório", "Extrato bancário de novembro"],
    ["Nota fiscal emitida", "NFS-e nº 128 · R$ 1.450,00"],
  ];

  // painel real (fase final)
  const tj = mola(f, 276, 17, 1);
  const tjc = Math.min(1, tj);

  return (
    <div style={{ ...cheio, background: `radial-gradient(ellipse 80% 70% at 50% 30%, #ffffff 0%, ${COR.nevoa} 60%, #eef2f1 100%)`, overflow: "hidden", fontFamily: FONTE, color: COR.grafite }}>
      {/* frases, uma por vez */}
      {FRASES.map(([ini, txt], i) => {
        const fim = i < 3 ? FRASES[i + 1][0] - 4 : 350;
        if (f < ini || f > fim + 2) return null;
        const palavras = txt.split(" ");
        const s = pr(f, fim - 12, fim, Easing.in(Easing.cubic));
        return (
          <div key={i} style={{ position: "absolute", left: v ? 60 * u : 90 * u, right: 60 * u, top: v ? palcoY - 330 * u : 92 * u, fontSize: (v ? 84 : 92) * u, fontWeight: 680, letterSpacing: "-0.04em", lineHeight: 1.05, color: COR.institucional, opacity: 1 - s, transform: `translateY(${-s * 30 * u}px)` }}>
            {palavras.map((p, j) => {
              const t = pr(f, ini + j * 5, ini + 22 + j * 5, expo);
              return <span key={j} style={{ display: "inline-block", overflow: "hidden", verticalAlign: "top", paddingBottom: 14 * u, marginRight: "0.26em" }}><span style={{ display: "inline-block", transform: `translateY(${(1 - t) * 110}%)` }}>{p}</span></span>;
            })}
          </div>
        );
      })}
      <div style={{ position: "absolute", left: v ? 60 * u : 92 * u, top: v ? palcoY - 386 * u : 52 * u, fontSize: 22 * u, fontWeight: 600, letterSpacing: "0.2em", color: COR.esmeralda, opacity: pr(f, 6, 24) * (1 - pr(f, 336, 352)) }}>PORTAL CATARINENSE TECH</div>

      <div style={{ position: "absolute", left: palcoX, top: palcoY, width: SW, height: SH, transformOrigin: "0 0", transform: `scale(${k})` }}>
        {/* A — saldo e indicadores */}
        {f < 96 ? (
          <>
            <div style={{ ...cartao, left: 0, top: 0, width: 560, height: SH, background: COR.institucional, border: "none", color: "#fff", padding: 44, boxSizing: "border-box", ...entra(f, 6, 94) }}>
              <div style={{ fontSize: 22, opacity: 0.8 }}>Saldo disponível agora</div>
              <div style={{ fontSize: 68, fontWeight: 700, letterSpacing: "-0.03em", marginTop: 12, fontVariantNumeric: "tabular-nums" }}>{conta(12, 42402.44)}</div>
              <div style={{ fontSize: 17, opacity: 0.65, marginTop: 10, lineHeight: 1.4 }}>saldo bancário e caixa em 2 conta(s), pelo registrado no portal</div>
              {[["Banco do Brasil — Conta corrente (DEMO)", 41602.44], ["Caixa da loja (DEMO)", 800]].map(([n, val], i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 21, padding: "22px 0", borderTop: "1px solid rgba(255,255,255,0.16)", marginTop: i === 0 ? 34 : 0, opacity: pr(f, 30 + i * 8, 48 + i * 8) }}>
                  <span style={{ opacity: 0.9 }}>{n}</span><b style={{ fontVariantNumeric: "tabular-nums" }}>{moeda(val as number)}</b>
                </div>
              ))}
              <div style={{ position: "absolute", left: 44, right: 44, bottom: 40, display: "flex", gap: 40, opacity: pr(f, 44, 62) }}>
                {[["A receber em aberto", 26650.9], ["A pagar em aberto", 25779.6]].map(([n, val]) => (
                  <div key={n as string}><div style={{ fontSize: 17, opacity: 0.7 }}>{n}</div><div style={{ fontSize: 28, fontWeight: 650, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>{moeda(val as number)}</div></div>
                ))}
              </div>
            </div>
            {kpis.map(([nome, val, sub, var_, cor], i) => (
              <div key={nome} style={{ ...cartao, left: 600 + (i % 2) * 500, top: Math.floor(i / 2) * 330, width: 460, height: 290, padding: 36, boxSizing: "border-box", ...entra(f, 14, 94, i * 6) }}>
                <div style={{ fontSize: 21, color: COR.cinza }}>{nome}</div>
                <div style={{ fontSize: 50, fontWeight: 700, letterSpacing: "-0.03em", marginTop: 14, fontVariantNumeric: "tabular-nums" }}>{conta(20 + i * 6, val)}</div>
                <div style={{ fontSize: 18, color: COR.cinza, marginTop: 10 }}>{sub}</div>
                <div style={{ fontSize: 19, fontWeight: 600, color: cor, marginTop: 22, opacity: pr(f, 50 + i * 5, 64 + i * 5) }}>{var_}</div>
                <div style={{ position: "absolute", left: 36, right: 36, bottom: 0, height: 4, borderRadius: 4, background: cor, opacity: 0.85, transformOrigin: "left", transform: `scaleX(${pr(f, 30 + i * 6, 70 + i * 6, expo)})` }} />
              </div>
            ))}
          </>
        ) : null}

        {/* B — gráfico desenhado barra a barra */}
        {f >= 90 && f < 186 ? (
          <div style={{ ...cartao, left: 0, top: 0, width: SW, height: SH, padding: 44, boxSizing: "border-box", ...entra(f, 94, 184) }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <div style={{ fontSize: 30, fontWeight: 650 }}>Desempenho financeiro</div>
              <div style={{ fontSize: 20, color: COR.cinza }}>Fluxo de caixa de 24/11/2026 a 23/12/2026: <b style={{ color: COR.esmeralda, fontVariantNumeric: "tabular-nums" }}>+{moeda(12449.22 * pr(f, 110, 160, Easing.out(Easing.cubic)))}</b></div>
            </div>
            <svg viewBox="0 0 1472 430" style={{ position: "absolute", left: 44, top: 110, width: 1472, height: 430 }}>
              {[0, 1, 2, 3, 4].map((i) => <line key={i} x1={0} x2={1472 * pr(f, 98 + i * 3, 130 + i * 3, expo)} y1={30 + i * 85} y2={30 + i * 85} stroke={COR.borda} strokeWidth={1.5} strokeDasharray={i === 4 ? "0" : "5 7"} />)}
              {BARRAS.map(([e, s], i) => {
                const te = mola(f, 108 + i * 4, 13, 0.7), ts = mola(f, 112 + i * 4, 13, 0.7);
                const x = 60 + i * 146;
                return (
                  <g key={i}>
                    <rect x={x} width={22} y={370 - e * 330 * te} height={Math.max(0, e * 330 * te)} rx={4} fill={COR.primaria} />
                    <rect x={x + 30} width={22} y={370 - s * 330 * ts} height={Math.max(0, s * 330 * ts)} rx={4} fill={COR.vermelhoVivo} />
                    <text x={x + 26} y={410} textAnchor="middle" fontSize={17} fill={COR.cinza} fontFamily={FONTE} opacity={pr(f, 104 + i * 3, 120 + i * 3)}>{DATAS[i]}</text>
                  </g>
                );
              })}
            </svg>
            <div style={{ position: "absolute", left: 44, bottom: 30, display: "flex", gap: 34, fontSize: 19, color: COR.cinza, opacity: pr(f, 124, 144) }}>
              <span><i style={{ display: "inline-block", width: 12, height: 12, borderRadius: 6, background: COR.primaria, marginRight: 10 }} />Entradas (recebido)</span>
              <span><i style={{ display: "inline-block", width: 12, height: 12, borderRadius: 6, background: COR.vermelhoVivo, marginRight: 10 }} />Saídas (pago)</span>
            </div>
          </div>
        ) : null}

        {/* C — pendências e avisos */}
        {f >= 180 && f < 280 ? (
          <>
            <div style={{ ...cartao, left: 0, top: 0, width: 920, height: SH, padding: 40, boxSizing: "border-box", ...entra(f, 184, 276) }}>
              <div style={{ fontSize: 30, fontWeight: 650 }}>Precisa da sua atenção</div>
              <div style={{ fontSize: 19, color: COR.cinza, marginTop: 6 }}>Do mais urgente ao menos urgente, com o atalho para resolver</div>
              {pend.map(([cor, t1, t2, bt], i) => {
                const t = pr(f, 196 + i * 8, 220 + i * 8, expo);
                return (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 20, padding: "22px 0", borderTop: `1px solid ${COR.borda}`, marginTop: i === 0 ? 26 : 0, opacity: t, transform: `translateX(${(1 - t) * 60}px)` }}>
                    <i style={{ width: 12, height: 12, borderRadius: 6, background: cor, flex: "none" }} />
                    <div style={{ flex: 1 }}><div style={{ fontSize: 23, fontWeight: 600 }}>{t1}</div><div style={{ fontSize: 18, color: COR.cinza, marginTop: 4 }}>{t2}</div></div>
                    <span style={{ fontSize: 19, fontWeight: 600, padding: "10px 20px", borderRadius: 12, border: `1px solid ${COR.borda}`, background: i === 1 && f > 236 && f < 250 ? COR.menta : "#fff", transform: `scale(${i === 1 ? 1 - 0.06 * Math.sin(pr(f, 234, 252, Easing.linear) * Math.PI) : 1})` }}>{bt} →</span>
                  </div>
                );
              })}
            </div>
            {avisos.map(([t1, t2], i) => (
              <div key={i} style={{ ...cartao, left: 960, top: i * 196, width: 600, height: 166, padding: "0 34px", boxSizing: "border-box", display: "flex", alignItems: "center", gap: 24, ...entra(f, 206, 276, i * 12) }}>
                <div style={{ width: 62, height: 62, borderRadius: 18, background: COR.menta, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>
                  <svg viewBox="0 0 24 24" width={32} height={32} fill="none" stroke={COR.primaria} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d={i === 1 ? "M5 12l5 5 9-10" : "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - pr(f, 220 + i * 12, 246 + i * 12)} /></svg>
                </div>
                <div><div style={{ fontSize: 23, fontWeight: 650 }}>{t1}</div><div style={{ fontSize: 18, color: COR.cinza, marginTop: 5 }}>{t2}</div></div>
                <i style={{ position: "absolute", right: 30, top: 30, width: 12, height: 12, borderRadius: 6, background: COR.vermelhoVivo, transform: `scale(${mola(f, 226 + i * 12, 9, 0.5)})` }} />
              </div>
            ))}
            <div style={{ position: "absolute", left: 960, top: 588, fontSize: 18, color: COR.cinza, opacity: pr(f, 240, 256) * (1 - pr(f, 262, 276)) }}>Avisos no sino e no celular</div>
          </>
        ) : null}
      </div>

      {/* D — tudo se encaixa no painel real */}
      {f >= 272 ? (
        <div style={{ ...cheio, perspective: 2200 * u }}>
          <div style={{ position: "absolute", left: J.x, top: J.y, width: J.larg, height: J.alt, borderRadius: J.raio, overflow: "hidden", background: "#fff", boxShadow: `0 ${40 * u}px ${90 * u}px -${30 * u}px rgba(0,40,28,0.45), 0 0 0 ${1 * u}px ${COR.borda}`, opacity: Math.min(1, tj * 1.4), transformOrigin: "50% 100%", transform: `translateY(${(1 - tjc) * 180 * u}px) rotateX(${(1 - tjc) * 26}deg) scale(${mix(Math.min(1.02, tj), 0.82, 1)})` }}>
            <Img src={staticFile("telas/desk-painel.png")} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} />
            <div style={{ ...cheio, background: `linear-gradient(105deg, transparent ${mix(pr(f, 296, 346, sai), -40, 100)}%, rgba(255,255,255,0.55) ${mix(pr(f, 296, 346, sai), -20, 120)}%, transparent ${mix(pr(f, 296, 346, sai), 0, 140)}%)` }} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
