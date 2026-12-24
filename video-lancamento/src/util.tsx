import React from "react";
import { Easing, interpolate, spring, useVideoConfig } from "remotion";
import { FPS } from "./tema";

/** Progresso 0→1 entre dois quadros, com suavização (ease in-out por padrão). */
export const pr = (f: number, a: number, b: number, e: (n: number) => number = Easing.inOut(Easing.cubic)) =>
  interpolate(f, [a, b], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: e });
export const sai = Easing.out(Easing.cubic);
export const expo = Easing.out(Easing.exp);
export const mola = (f: number, atraso = 0, damping = 16, massa = 0.9) =>
  spring({ frame: f - atraso, fps: FPS, config: { damping, mass: massa, stiffness: 120 } });
export const mix = (t: number, a: number, b: number) => a + (b - a) * t;

/** Número pseudoaleatório fixo (as animações são determinísticas por quadro). */
export const acaso = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Medidas do quadro: u = unidade (1 em 1080 de lado menor), v = vertical. */
export function useQuadro() {
  const { width: w, height: h } = useVideoConfig();
  const v = h > w;
  return { w, h, v, u: Math.min(w, h) / 1080, cx: w / 2, cy: h / 2 };
}

export const moeda = (n: number) => "R$ " + n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const cheio: React.CSSProperties = { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" };

/** Onde fica a janela do painel no fim da cena 6 (e de onde ela parte na cena 7). */
export function janelaPainel(w: number, h: number, u: number, v: boolean) {
  const larg = v ? w - 80 * u : 1280 * u;
  const alt = (larg * 9) / 16;
  return { x: (w - larg) / 2, y: v ? h / 2 - alt / 2 + 40 * u : 262 * u, larg, alt, raio: 18 * u };
}

/** Onde fica o celular na cena 7. */
export function celular(w: number, h: number, u: number, v: boolean) {
  const alt = (v ? 1120 : 860) * u;
  const larg = (alt * 390) / 844;
  return { x: (v ? w / 2 : w * 0.72) - larg / 2, y: (v ? h / 2 + 190 * u : h / 2) - alt / 2, larg, alt, raio: 62 * u };
}
