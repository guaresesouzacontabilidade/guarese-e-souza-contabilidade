/** Identidade do portal Catarinense Tech (mesmos valores de portal/src/app/globals.css). */
export const NOME = "CATARINENSE";
export const SUBNOME = "TECH";
export const BORDAO = "Sua empresa conectada ao futuro.";
export const ENDERECO = "portal.catarinensegestao.com.br";

export const COR = {
  institucional: "#003d2b",
  primaria: "#006b4f",
  esmeralda: "#138a68",
  menta: "#e7f4ee",
  mentaForte: "#7fb8a4",
  vermelho: "#8e1018",
  vermelhoVivo: "#c93636",
  nevoa: "#f7f8fa",
  grafite: "#161b22",
  borda: "#e6e9ed",
  cinza: "#5f6a7d",
  branco: "#ffffff",
  noite: "#04241a",
};

export const PALETA = [
  { nome: "Verde Institucional", hex: "#003D2B", rgb: "0 · 61 · 43", texto: "#ffffff", papel: "Primária" },
  { nome: "Verde Catarinense", hex: "#006B4F", rgb: "0 · 107 · 79", texto: "#ffffff", papel: "Primária" },
  { nome: "Esmeralda", hex: "#138A68", rgb: "19 · 138 · 104", texto: "#ffffff", papel: "Secundária" },
  { nome: "Menta", hex: "#E7F4EE", rgb: "231 · 244 · 238", texto: "#003d2b", papel: "Secundária" },
  { nome: "Vermelho Catarinense", hex: "#8E1018", rgb: "142 · 16 · 24", texto: "#ffffff", papel: "Acento" },
  { nome: "Névoa", hex: "#F7F8FA", rgb: "247 · 248 · 250", texto: "#161b22", papel: "Fundo claro" },
];

export const FPS = 60;
/** Início de cada cena, em quadros (60 por segundo). */
export const T = { c1: 0, c2: 240, c3: 420, c4: 600, c5: 780, c6: 960, c7: 1320, c8: 1560, c9: 1800, fim: 1980 };

export const FONTE = '"Inter Variable", "Inter", system-ui, sans-serif';
export const FONTE_MARCA = '"Cinzel", Georgia, serif';

/** Contornos oficiais do símbolo (portal/src/components/marca/simbolo-tracado.tsx), caixa 512 × 512. */
export const CONTORNO_VERDE =
  "M343 90 L500 6 C505 110 480 200 420 245 C350 295 230 310 150 345 C100 368 65 400 40 440 C80 380 150 330 250 305 C300 295 330 292 343 290 Z";
export const CONTORNO_VERMELHO =
  "M10 470 C120 390 260 365 370 340 C450 320 490 250 498 185 C515 300 490 420 420 485 C330 445 180 425 10 470 Z";
/** Pontos de ancoragem dos contornos (para a cena de construção). */
export const ANCORAS: [number, number][] = [
  [343, 90], [500, 6], [420, 245], [150, 345], [40, 440], [250, 305], [343, 290],
  [10, 470], [370, 340], [498, 185], [420, 485],
];
