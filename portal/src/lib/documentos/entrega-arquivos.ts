/**
 * Arquivos soltos na área de envio da central de documentos, entregues à tela
 * de envio na mesma aba (ficam só na memória do navegador, até a tela de envio
 * pegar). Nada sai do aparelho antes de a pessoa confirmar o envio.
 */
let pendentes: { arquivos: File[]; origem: "upload" | "camera" } | null = null;

export function guardarArquivosParaEnvio(arquivos: File[], origem: "upload" | "camera" = "upload") {
  pendentes = arquivos.length ? { arquivos, origem } : null;
}

export function retirarArquivosParaEnvio() {
  const p = pendentes;
  pendentes = null;
  return p;
}
