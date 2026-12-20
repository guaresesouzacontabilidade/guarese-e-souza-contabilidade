"use client";

import * as React from "react";

/** Se a tela atende à consulta de mídia (ex.: "(min-width: 80rem)"). No servidor, falso. */
export function useMedia(consulta: string) {
  return React.useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(consulta);
      m.addEventListener("change", avisar);
      return () => m.removeEventListener("change", avisar);
    },
    () => window.matchMedia(consulta).matches,
    () => false,
  );
}
