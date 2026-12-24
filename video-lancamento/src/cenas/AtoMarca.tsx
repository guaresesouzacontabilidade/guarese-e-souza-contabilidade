import React from "react";
import { Easing, Img, staticFile, useCurrentFrame } from "remotion";
import { ANCORAS, BORDAO, CONTORNO_VERDE, CONTORNO_VERMELHO, COR, FONTE, FONTE_MARCA, NOME, SUBNOME } from "../tema";
import { acaso, cheio, expo, mix, mola, pr, sai, useQuadro } from "../util";

/**
 * Cenas 1 a 3 (0 a 10 s): a paisagem, o símbolo desenhado em luz, a construção
 * geométrica no fundo institucional, a assinatura e o ícone do aplicativo.
 * É um ato só para o símbolo nunca "pular" entre as cenas.
 */

const GLIFOS: string[] = [
  "M4 20V10M10 20V4M16 20v-7M22 20H2", // gráfico
  "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7", // documento
  "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4", // calendário
  "M3 7h18v12H3zM3 11h18M16 15h2", // cartão
  "M2 8h11v8H2zM13 11h5l3 3v2h-8zM6 19a1.5 1.5 0 1 0 0-.01M17 19a1.5 1.5 0 1 0 0-.01", // caminhão
  "M3 18V8M3 14h18v4M21 18v-6a3 3 0 0 0-3-3h-7v5M7 11.5a1.5 1.5 0 1 0 0-.01", // hotel
  "M4 5h2l2 10h10l2-7H7M9 19a1 1 0 1 0 0-.01M17 19a1 1 0 1 0 0-.01", // loja
  "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3 3-5 6-5s6 2 6 5M17 11a2.5 2.5 0 1 0 0-5M16 15c3 0 6 2 6 5", // pessoas
  "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4", // sino
  "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M9 12l2 2 4-4", // escudo
  "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6", // recibo
  "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2", // relógio
  "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z", // painel
  "M3 12l4-4 4 4 5-6 5 6M3 20h18", // tendência
  "M5 4h14v16H5zM9 8h6M9 12h6M9 16h3", // nota
  "M4 7h16M4 12h16M4 17h10", // lista
];

function Glifo({ d, cor, t }: { d: string; cor: string; t: number }) {
  return (
    <svg viewBox="0 0 24 24" width="46%" height="46%" fill="none" stroke={cor} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - t} />
    </svg>
  );
}

export function AtoMarca() {
  const f = useCurrentFrame();
  const { w, h, v, u, cx, cy } = useQuadro();

  // ── Fundo: paisagem (câmera avançando) e fundo institucional
  const zoom = mix(pr(f, 0, 280, Easing.inOut(Easing.sin)), 1.03, 1.22);
  const paisagem = 1 - pr(f, 228, 276);
  const escuro = pr(f, 222, 270);

  // ── Símbolo: tamanho e posição ao longo do ato
  const S0 = (v ? 600 : 560) * u;
  const aprox = mix(pr(f, 60, 250, Easing.out(Easing.quad)), 0.86, 1);
  const assinar = pr(f, 338, 384) * (1 - pr(f, 420, 452));
  const virarIcone = mola(f, 424, 18, 1);
  const TILE = 210 * u;
  const escalaIcone = mix(Math.min(1, virarIcone), 1, (TILE * 0.66) / S0);
  const escalaAssin = mix(assinar, 1, v ? 0.56 : 0.5);
  const dx = v ? 0 : -assinar * 330 * u;
  const dy = v ? -assinar * 230 * u : 0;
  const escala = aprox * escalaAssin * escalaIcone;

  const traco = pr(f, 96, 214, Easing.inOut(Easing.quad));
  const tracoB = pr(f, 124, 226, Easing.inOut(Easing.quad));
  const vidro = pr(f, 196, 240) * (1 - pr(f, 262, 300));
  const brilho = 1 - pr(f, 236, 300);
  const linhaFina = pr(f, 250, 286);
  const corVerde = pr(f, 290, 332, sai);
  const corVermelha = pr(f, 304, 346, sai);
  const guias = pr(f, 66, 130, sai) * (1 - pr(f, 330, 356));
  const medidas = pr(f, 256, 290) * (1 - pr(f, 322, 346));
  const oficial = pr(f, 440, 462);

  // ── Plano 3D dos ícones
  const inclina = pr(f, 462, 512, Easing.inOut(Easing.cubic)) * (1 - pr(f, 520, 578, Easing.inOut(Easing.cubic)));
  const mergulho = pr(f, 520, 600, Easing.in(Easing.exp));
  const escalaPlano = mix(mergulho, 1, Math.max(w, h) / TILE * 2.4);
  const colunas = 7, linhas = v ? 9 : 5, passo = TILE * 1.22;

  const estiloCam: React.CSSProperties = {
    ...cheio,
    perspective: 1700 * u,
    transformStyle: "preserve-3d",
  };
  const estiloPlano: React.CSSProperties = {
    position: "absolute", left: cx, top: cy, width: 0, height: 0, transformStyle: "preserve-3d",
    transform: `scale(${escalaPlano}) rotateX(${inclina * 50}deg) rotateZ(${-inclina * 16}deg) translateZ(${inclina * 40 * u}px)`,
  };

  const letras = NOME.split("");

  return (
    <div style={{ ...cheio, background: COR.institucional, overflow: "hidden", fontFamily: FONTE }}>
      {/* fundo institucional */}
      <div style={{ ...cheio, opacity: escuro, background: `radial-gradient(ellipse 70% 60% at 50% 46%, #0b5a41 0%, ${COR.institucional} 52%, ${COR.noite} 100%)` }} />
      {/* paisagem */}
      {paisagem > 0 ? (
        <div style={{ ...cheio, opacity: paisagem }}>
          <Img src={staticFile("paisagem.jpg")} style={{ ...cheio, objectFit: "cover", transform: `scale(${zoom}) translate(${-(zoom - 1) * 6}%, ${(zoom - 1) * 9}%)`, filter: `blur(${pr(f, 236, 276) * 10 * u}px)` }} />
          {/* luz varrendo o campo */}
          <div style={{ ...cheio, mixBlendMode: "soft-light", opacity: 0.85, background: `linear-gradient(${112}deg, transparent ${mix(pr(f, 0, 260, Easing.linear), -30, 70)}%, rgba(255,255,220,0.9) ${mix(pr(f, 0, 260, Easing.linear), -8, 92)}%, transparent ${mix(pr(f, 0, 260, Easing.linear), 16, 116)}%)` }} />
          <div style={{ ...cheio, background: "radial-gradient(ellipse at 50% 45%, transparent 40%, rgba(0,30,10,0.45) 100%)" }} />
          <div style={{ ...cheio, background: "#000", opacity: 1 - pr(f, 0, 36) }} />
        </div>
      ) : null}

      {/* partículas de luz */}
      {Array.from({ length: 46 }).map((_, i) => {
        const vida = ((f + acaso(i) * 400) % 260) / 260;
        const x = acaso(i + 50) * w + Math.sin(f / 70 + i) * 26 * u;
        const y = h * (0.92 - vida * 0.8) + acaso(i + 90) * 40 * u;
        const o = Math.sin(vida * Math.PI) * 0.75 * pr(f, 40, 110) * (1 - pr(f, 300, 380));
        const r = (1.2 + acaso(i + 7) * 2.6) * u;
        return <div key={i} style={{ position: "absolute", left: x, top: y, width: r * 2, height: r * 2, borderRadius: "50%", background: "#f4ffd6", opacity: o, boxShadow: `0 0 ${10 * u}px ${3 * u}px rgba(230,255,170,0.55)` }} />;
      })}

      {/* grade de construção (linhas que cruzam o quadro) */}
      <svg style={{ ...cheio, opacity: guias }} viewBox={`0 0 ${w} ${h}`}>
        {[-0.5, -0.17, 0.17, 0.5].map((k, i) => {
          const t = pr(f, 66 + i * 8, 126 + i * 8, sai);
          const X = cx + dx + k * S0 * escala;
          const Y = cy + dy + k * S0 * escala;
          return (
            <g key={i} stroke="rgba(255,255,255,0.42)" strokeWidth={1.2 * u}>
              <line x1={X} y1={0} x2={X} y2={h * t} />
              <line x1={0} y1={Y} x2={w * t} y2={Y} />
            </g>
          );
        })}
      </svg>

      {/* plano dos ícones (cena 3) */}
      <div style={estiloCam}>
        <div style={estiloPlano}>
          {f > 430
            ? Array.from({ length: colunas * linhas }).map((_, i) => {
                const c = (i % colunas) - (colunas - 1) / 2;
                const l = Math.floor(i / colunas) - (linhas - 1) / 2;
                if (c === 0 && l === 0) return null;
                const dist = Math.hypot(c, l);
                const t = mola(f, 456 + dist * 6, 14, 0.8);
                const some = 1 - pr(f, 548, 584);
                return (
                  <div key={i} style={{ position: "absolute", left: c * passo - TILE / 2, top: l * passo - TILE / 2, width: TILE, height: TILE, borderRadius: TILE * 0.235, background: "linear-gradient(145deg, rgba(255,255,255,0.13), rgba(255,255,255,0.04))", border: `${1.4 * u}px solid rgba(255,255,255,0.16)`, boxShadow: `0 ${18 * u}px ${40 * u}px rgba(0,0,0,0.35)`, display: "flex", alignItems: "center", justifyContent: "center", opacity: Math.min(1, t) * some, transform: `translateZ(${(1 - Math.min(1, t)) * -260 * u}px) scale(${mix(Math.min(1.05, t), 0.6, 1)})` }}>
                    <Glifo d={GLIFOS[i % GLIFOS.length]} cor="#bfe6d4" t={pr(f, 466 + dist * 6, 506 + dist * 6)} />
                  </div>
                );
              })
            : null}
          {/* brilho sob o ícone do sistema */}
          <div style={{ position: "absolute", left: -TILE * 1.6, top: -TILE * 1.6, width: TILE * 3.2, height: TILE * 3.2, borderRadius: "50%", background: "radial-gradient(circle, rgba(140,255,200,0.55) 0%, rgba(60,200,140,0.18) 38%, transparent 66%)", opacity: Math.min(1, virarIcone) * (1 - pr(f, 540, 575)), transform: `translateZ(${-10 * u}px)` }} />
          {/* ícone do sistema */}
          <div style={{ position: "absolute", left: -TILE / 2, top: -TILE / 2, width: TILE, height: TILE, borderRadius: TILE * 0.235, background: "#fff", boxShadow: `0 ${24 * u}px ${60 * u}px rgba(0,0,0,0.45), 0 0 0 ${1 * u}px rgba(255,255,255,0.8)`, transform: `translateZ(${inclina * 46 * u}px) scale(${Math.max(0, virarIcone)})`, opacity: f > 424 ? 1 : 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Img src={staticFile("marca/simbolo-2048.png")} style={{ width: "57%", height: "57%", opacity: oficial * (1 - pr(f, 560, 592)) }} />
          </div>
        </div>
      </div>

      {/* símbolo */}
      <div style={{ position: "absolute", left: cx + dx, top: cy + dy, width: 0, height: 0, opacity: 1 - oficial }}>
        <div style={{ position: "absolute", left: -S0 / 2, top: -S0 / 2, width: S0, height: S0, transform: `scale(${escala})` }}>
          <svg viewBox="-40 -40 592 592" style={{ ...cheio, overflow: "visible" }}>
            <defs>
              <linearGradient id="gv" x1="0.9" y1="0" x2="0.2" y2="1"><stop offset="0" stopColor="#2fb672" /><stop offset="0.5" stopColor="#0d7d47" /><stop offset="1" stopColor="#075c34" /></linearGradient>
              <linearGradient id="gr" x1="1" y1="0.2" x2="0" y2="1"><stop offset="0" stopColor="#e3232f" /><stop offset="0.55" stopColor="#b0141d" /><stop offset="1" stopColor="#7a0c12" /></linearGradient>
              <filter id="luz" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
              <clipPath id="cv"><rect x={-40} y={552 - 592 * corVerde} width={592} height={592} /></clipPath>
              <clipPath id="cr"><rect x={-40} y={-40} width={592 * corVermelha} height={592} /></clipPath>
            </defs>
            {/* vidro luminoso sobre a paisagem */}
            <g opacity={vidro}>
              <path d={CONTORNO_VERDE} fill="rgba(240,255,210,0.34)" />
              <path d={CONTORNO_VERMELHO} fill="rgba(240,255,210,0.34)" />
            </g>
            {/* traço de luz */}
            <g filter="url(#luz)" opacity={brilho} fill="none" strokeLinecap="round" strokeLinejoin="round">
              <path d={CONTORNO_VERDE} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - traco} stroke="#f3ffd9" strokeWidth={7} />
              <path d={CONTORNO_VERMELHO} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - tracoB} stroke="#f3ffd9" strokeWidth={7} />
              {traco > 0 && traco < 1 ? <path d={CONTORNO_VERDE} pathLength={1} strokeDasharray="0.012 1" strokeDashoffset={-traco + 0.012} stroke="#ffffff" strokeWidth={18} /> : null}
              {tracoB > 0 && tracoB < 1 ? <path d={CONTORNO_VERMELHO} pathLength={1} strokeDasharray="0.012 1" strokeDashoffset={-tracoB + 0.012} stroke="#ffffff" strokeWidth={18} /> : null}
            </g>
            {/* contorno vetorial fino (manual da marca) */}
            <g opacity={linhaFina * (1 - pr(f, 336, 362))} fill="none" stroke="rgba(235,255,244,0.9)" strokeWidth={2.2}>
              <path d={CONTORNO_VERDE} />
              <path d={CONTORNO_VERMELHO} />
            </g>
            {/* preenchimento progressivo com as cores da marca */}
            <g clipPath="url(#cv)"><path d={CONTORNO_VERDE} fill="url(#gv)" /></g>
            <g clipPath="url(#cr)"><path d={CONTORNO_VERMELHO} fill="url(#gr)" /></g>
            {/* pontos de ancoragem, alças e medidas */}
            <g opacity={medidas}>
              {ANCORAS.map(([x, y], i) => {
                const t = mola(f, 256 + i * 3, 12, 0.6);
                return <g key={i} transform={`translate(${x} ${y}) rotate(45) scale(${Math.min(1.2, Math.max(0, t))})`}><rect x={-6} y={-6} width={12} height={12} fill={COR.institucional} stroke="#eafff3" strokeWidth={2.4} /></g>;
              })}
              <g stroke="rgba(190,255,225,0.75)" strokeWidth={1.4} fill="none" strokeDasharray="6 6">
                <line x1={500} y1={6} x2={505} y2={110} /><line x1={420} y1={245} x2={480} y2={200} />
                <line x1={10} y1={470} x2={120} y2={390} /><line x1={498} y1={185} x2={515} y2={300} />
                <circle cx={256} cy={256} r={250} opacity={0.5} />
              </g>
              <g fill="#c9f5e0" fontFamily={FONTE} fontSize={15} fontWeight={500} letterSpacing={1}>
                <text x={256} y={-18} textAnchor="middle">512</text>
                <text x={556} y={256} textAnchor="middle" transform="rotate(90 556 256)">512</text>
                <text x={352} y={78} >x 343</text>
                <text x={-28} y={452} textAnchor="end">y 470</text>
                <text x={432} y={512}>R 250</text>
              </g>
              <g stroke="rgba(201,245,224,0.8)" strokeWidth={1.4}>
                <line x1={0} y1={-10} x2={512} y2={-10} /><line x1={0} y1={-16} x2={0} y2={-4} /><line x1={512} y1={-16} x2={512} y2={-4} />
                <line x1={540} y1={0} x2={540} y2={512} /><line x1={534} y1={0} x2={546} y2={0} /><line x1={534} y1={512} x2={546} y2={512} />
              </g>
            </g>
          </svg>
        </div>
      </div>

      {/* assinatura: nome, TECH e bordão */}
      {assinar > 0.001 ? (
        <div style={{ position: "absolute", left: v ? 0 : cx - 150 * u, top: v ? cy + 20 * u : cy - 110 * u, width: v ? w : 900 * u, textAlign: v ? "center" : "left", opacity: Math.min(1, assinar * 1.4) }}>
          <div style={{ fontFamily: FONTE_MARCA, fontWeight: 700, fontSize: (v ? 104 : 112) * u, color: "#fff", letterSpacing: "0.02em", lineHeight: 1, whiteSpace: "nowrap" }}>
            {letras.map((l, i) => {
              const t = pr(f, 342 + i * 3, 370 + i * 3, expo);
              return <span key={i} style={{ display: "inline-block", transform: `translateY(${(1 - t) * 70 * u}px)`, opacity: t, filter: `blur(${(1 - t) * 8 * u}px)` }}>{l}</span>;
            })}
          </div>
          <div style={{ marginTop: 22 * u, display: "flex", alignItems: "center", justifyContent: v ? "center" : "flex-start", gap: 18 * u, color: "#ff9d9d", fontWeight: 700, fontSize: 34 * u, letterSpacing: "0.55em", opacity: pr(f, 366, 386) }}>
            <span style={{ width: 70 * u * pr(f, 366, 392), height: 2 * u, background: "currentColor" }} />
            <span style={{ marginRight: "-0.55em" }}>{SUBNOME}</span>
            <span style={{ width: 70 * u * pr(f, 366, 392), height: 2 * u, background: "currentColor", marginLeft: "0.55em" }} />
          </div>
          <div style={{ marginTop: 30 * u, fontSize: 31 * u, color: "#bfe6d4", fontStyle: "italic", opacity: pr(f, 374, 396), transform: `translateY(${(1 - pr(f, 374, 396, sai)) * 14 * u}px)` }}>{BORDAO}</div>
        </div>
      ) : null}

      {/* mergulho no ícone: o branco toma a tela */}
      <div style={{ ...cheio, background: "#fff", opacity: pr(f, 572, 598) }} />
    </div>
  );
}
