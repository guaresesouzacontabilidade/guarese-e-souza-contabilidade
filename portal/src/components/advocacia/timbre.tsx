"use client";

import * as React from "react";
import { Download, FileText, FileUp, Trash2 } from "lucide-react";
import { BotaoAcao, BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Button } from "@/components/ui/button";
import { Campo, Input } from "@/components/ui/form";
import { enviarTimbre, removerTimbre, salvarMargensTimbre } from "@/lib/advocacia/acoes";
import { LIMITES_MARGEM, ROTULO_MARGEM, TIMBRE_MAX_ENVIO, conferirMargens, type Margens } from "@/lib/advocacia/timbre-regras";

/** A4 a 200 dpi: a imagem grande é reduzida aqui antes de enviar (o limite do envio é 1,9 MB). */
const A4_PX = { largura: 1654, altura: 2339 };

async function reduzirImagem(arquivo: File): Promise<File | string> {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const proporcao = img.naturalHeight / img.naturalWidth;
    if (proporcao < 1.38 || proporcao > 1.45) return "A imagem precisa ser de uma folha A4 em pé (21 × 29,7 cm).";
    if (img.naturalWidth < 800) return "Imagem pequena demais: sairia borrada. Envie com pelo menos 800 pixels de largura ou em PDF.";
    if (arquivo.size <= TIMBRE_MAX_ENVIO && img.naturalWidth <= A4_PX.largura * 1.5) return arquivo;
    const c = document.createElement("canvas");
    c.width = A4_PX.largura;
    c.height = A4_PX.altura;
    const g = c.getContext("2d");
    if (!g) return arquivo;
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.9));
    return blob ? new File([blob], "papel-timbrado.jpg", { type: "image/jpeg" }) : arquivo;
  } catch {
    return "Não foi possível ler a imagem. Envie em PNG, JPG ou PDF.";
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Folha A4 com o papel e, por cima, a área onde o texto vai sair. */
function PreviaFolha({ imagem, margens }: { imagem: string | null; margens: Margens | null }) {
  return (
    <div className="relative aspect-[210/297] w-full max-w-[15rem] overflow-hidden rounded-md border border-border bg-white shadow-sm" data-testid="previa-timbre">
      {imagem ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imagem} alt="Papel timbrado do escritório" className="absolute inset-0 size-full" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center px-6 text-center text-xs text-muted-foreground">Sem papel enviado: os documentos saem com o timbre padrão.</span>
      )}
      {imagem && margens ? (
        <div
          className="absolute rounded-[2px] border border-dashed border-primary bg-primary/10"
          style={{ left: `${(margens.esq / 210) * 100}%`, right: `${(margens.dir / 210) * 100}%`, top: `${(margens.sup / 297) * 100}%`, bottom: `${(margens.inf / 297) * 100}%` }}
          aria-hidden
        >
          <span className="absolute left-1 top-1 rounded bg-white/80 px-1 text-[10px] font-medium text-primary">Área do texto</span>
        </div>
      ) : null}
    </div>
  );
}

const cm = (mm: number) => String(Math.round(mm) / 10).replace(".", ",");
const lerCm = (v: string) => Number(v.trim().replace(",", ".")) * 10;

export function PapelTimbrado({
  empresaId,
  imagemUrl,
  origem,
  margens: salvas,
  podeEditar,
}: {
  empresaId: string;
  imagemUrl: string | null;
  origem: string | null;
  margens: Margens;
  podeEditar: boolean;
}) {
  const [nova, setNova] = React.useState<string | null>(null);
  const [erroArquivo, setErroArquivo] = React.useState<string | null>(null);
  const [valores, setValores] = React.useState<Record<keyof Margens, string>>({ sup: cm(salvas.sup), inf: cm(salvas.inf), esq: cm(salvas.esq), dir: cm(salvas.dir) });
  const margens: Margens = { sup: lerCm(valores.sup), inf: lerCm(valores.inf), esq: lerCm(valores.esq), dir: lerCm(valores.dir) };
  const problema = conferirMargens(margens);
  const exemplo = `/api/advocacia/${empresaId}/timbre/exemplo`;

  async function escolher(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const arquivo = input.files?.[0];
    setErroArquivo(null);
    setNova(null);
    if (!arquivo) return;
    if (arquivo.type === "application/pdf" || /\.pdf$/i.test(arquivo.name)) {
      if (arquivo.size > TIMBRE_MAX_ENVIO) {
        setErroArquivo("PDF maior que 1,9 MB. No Word, use Salvar como → PDF → \"Tamanho mínimo (publicação online)\".");
        input.value = "";
      }
      return;
    }
    const r = await reduzirImagem(arquivo);
    if (typeof r === "string") {
      setErroArquivo(r);
      input.value = "";
      return;
    }
    if (r !== arquivo) {
      const dt = new DataTransfer();
      dt.items.add(r);
      input.files = dt.files;
    }
    setNova(URL.createObjectURL(r));
  }

  return (
    <div className="grid gap-6 sm:grid-cols-[15rem_1fr]">
      <div className="space-y-2">
        <PreviaFolha imagem={nova ?? imagemUrl} margens={imagemUrl && !nova ? (problema ? salvas : margens) : null} />
        {imagemUrl && !nova ? <p className="text-xs text-muted-foreground">Enviado {origem === "pdf" ? "em PDF" : "como imagem"}. A área tracejada mostra onde o texto sai.</p> : null}
        {nova ? <p className="text-xs text-muted-foreground">Prévia do arquivo escolhido. Clique em enviar para usar.</p> : null}
      </div>
      <div className="space-y-5">
        {imagemUrl ? (
          <>
            <FormularioAcao acao={salvarMargensTimbre.bind(null, empresaId)} manterAoErrar={false} className="space-y-3">
              {({ pendente }) => (
                <>
                  <p className="text-sm font-medium">Margens do texto (em centímetros, a partir da borda da folha)</p>
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {(["sup", "inf", "esq", "dir"] as const).map((k) => (
                      <Campo key={k} rotulo={`Margem ${ROTULO_MARGEM[k]}`} htmlFor={`margem-${k}`}>
                        <Input
                          id={`margem-${k}`}
                          name={`margem_${k}`}
                          inputMode="decimal"
                          value={valores[k]}
                          onChange={(e) => setValores((v) => ({ ...v, [k]: e.target.value }))}
                          aria-describedby="margens-ajuda"
                        />
                      </Campo>
                    ))}
                  </div>
                  <p id="margens-ajuda" className={problema ? "text-xs text-perigo" : "text-xs text-muted-foreground"}>
                    {problema ?? `Ajuste até a área tracejada ficar fora da arte do papel. Cima e baixo: ${LIMITES_MARGEM.sup[0] / 10} a ${LIMITES_MARGEM.sup[1] / 10} cm; lados: ${LIMITES_MARGEM.esq[0] / 10} a ${LIMITES_MARGEM.esq[1] / 10} cm.`}
                  </p>
                  {podeEditar ? (
                    <BotaoEnviar pendente={pendente} disabled={Boolean(problema)}>
                      Salvar margens
                    </BotaoEnviar>
                  ) : null}
                </>
              )}
            </FormularioAcao>
            <div className="flex flex-wrap gap-2">
              <Button asChild variante="contorno" tamanho="sm">
                <a href={`${exemplo}?formato=pdf`} target="_blank" rel="noopener">
                  <FileText /> Ver exemplo em PDF
                </a>
              </Button>
              <Button asChild variante="contorno" tamanho="sm">
                <a href={`${exemplo}?formato=docx`}>
                  <Download /> Baixar exemplo em Word
                </a>
              </Button>
              {podeEditar ? (
                <BotaoAcao
                  acao={removerTimbre.bind(null, empresaId)}
                  variante="fantasma"
                  tamanho="sm"
                  confirmar={{ titulo: "Remover o papel timbrado?", descricao: "Os próximos documentos voltam a sair com o timbre padrão (logo, nome e endereço).", textoConfirmar: "Remover", perigo: true }}
                >
                  <Trash2 /> Remover papel timbrado
                </BotaoAcao>
              ) : null}
            </div>
          </>
        ) : null}
        {podeEditar ? (
          <FormularioAcao acao={enviarTimbre.bind(null, empresaId)} resetarAoSucesso aoSucesso={() => setNova(null)} className="space-y-3 border-t border-border pt-4 first:border-t-0 first:pt-0">
            {({ estado, pendente }) => (
              <>
                <Campo
                  rotulo={imagemUrl ? "Trocar o papel timbrado" : "Enviar o papel timbrado"}
                  htmlFor="timbre-arquivo"
                  erro={erroArquivo ? [erroArquivo] : estado.erros?.timbre}
                  ajuda="PDF ou imagem (PNG/JPG) da folha A4 em branco. No Word: abra o papel timbrado sem texto → Arquivo → Salvar como → PDF."
                >
                  <Input id="timbre-arquivo" name="timbre" type="file" accept="application/pdf,.pdf,image/png,image/jpeg" onChange={escolher} />
                </Campo>
                <BotaoEnviar pendente={pendente} textoPendente="Preparando a folha..." disabled={Boolean(erroArquivo)}>
                  <FileUp /> Enviar papel timbrado
                </BotaoEnviar>
              </>
            )}
          </FormularioAcao>
        ) : null}
      </div>
    </div>
  );
}
