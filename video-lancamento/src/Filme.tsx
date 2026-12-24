import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { AtoMarca } from "./cenas/AtoMarca";
import { Encerramento } from "./cenas/Encerramento";
import { Funcionalidades } from "./cenas/Funcionalidades";
import { Mobilidade } from "./cenas/Mobilidade";
import { Mosaico } from "./cenas/Mosaico";
import { Paleta } from "./cenas/Paleta";
import { Tipografia } from "./cenas/Tipografia";
import { T } from "./tema";

/** O filme inteiro: 33 segundos, 60 quadros por segundo. Serve às duas composições (16:9 e 9:16). */
export function Filme() {
  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <Sequence from={T.c1} durationInFrames={T.c4 - T.c1}><AtoMarca /></Sequence>
      <Sequence from={T.c4} durationInFrames={T.c5 - T.c4}><Paleta /></Sequence>
      <Sequence from={T.c5} durationInFrames={T.c6 - T.c5}><Tipografia /></Sequence>
      <Sequence from={T.c6} durationInFrames={T.c7 - T.c6}><Funcionalidades /></Sequence>
      <Sequence from={T.c7} durationInFrames={T.c8 - T.c7}><Mobilidade /></Sequence>
      <Sequence from={T.c9} durationInFrames={T.fim - T.c9}><Encerramento /></Sequence>
      <Sequence from={T.c8 - 14} durationInFrames={T.c9 - T.c8 + 44}><Mosaico /></Sequence>
      <Audio src={staticFile("trilha.wav")} />
    </AbsoluteFill>
  );
}
