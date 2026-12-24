import React from "react";
import { Composition } from "remotion";
import "@fontsource-variable/inter";
import "@fontsource/cinzel/700.css";
import { Filme } from "./Filme";
import { FPS, T } from "./tema";

export function Raiz() {
  return (
    <>
      <Composition id="Lancamento" component={Filme} durationInFrames={T.fim} fps={FPS} width={1920} height={1080} />
      <Composition id="LancamentoVertical" component={Filme} durationInFrames={T.fim} fps={FPS} width={1080} height={1920} />
    </>
  );
}
