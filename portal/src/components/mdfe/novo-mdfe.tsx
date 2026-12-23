"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ClipboardCheck, FileDown, Loader2, Plus, Send, Wand2, X } from "lucide-react";
import { Alerta } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Campo, Checkbox, Input, Select, Textarea } from "@/components/ui/form";
import { emitirManifesto, previaMdfe, type PedidoMdfe, type PreviaMdfe } from "@/lib/mdfe-emissao/acoes";
import { CATEGORIAS_VALE_PEDAGIO, TIPOS_CARGA, TIPOS_VALE_PEDAGIO, rotulo, sugerirPercurso, percursoValido } from "@/lib/mdfe-emissao/tipos";
import { UFS_BRASIL } from "@/lib/mdfe-emissao/rotulos";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarData, formatarDocumento } from "@/lib/formatos";
import { GerarCiotAntt } from "./ciot-antt";
import { faltaNoVeiculo, FormMotorista, FormVeiculo, type MotoristaCadastro, type VeiculoCadastro } from "./cadastros";

export interface CteDisponivel {
  id: string;
  numero: number;
  serie: number;
  autorizada_em: string | null;
  tomador_nome: string;
  municipio_inicio: string;
  uf_inicio: string;
  municipio_fim: string;
  uf_fim: string;
  valor_total: number;
  valor_carga: number | null;
  peso_kg: number | null;
  produto: string | null;
  averbacao_numero?: string | null;
}

const placa = (p: string) => (/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3)}` : p);
const cep = (c: string) => (/^\d{8}$/.test(c) ? `${c.slice(0, 5)}-${c.slice(5)}` : c);
const peso = (n: number | string) => `${Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 4 })} kg`;
/** Valor digitado no padrão brasileiro ("92.500,00") no formato do banco ("92500.00"). */
const valorBanco = (t: string) => {
  const s = t.replace(/\s|R\$/g, "");
  if (!s) return "";
  return s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
};

interface LinhaCiot {
  chave: number;
  codigo: string;
  documento: string;
}

interface LinhaVale {
  chave: number;
  fornecedor: string;
  pagador: string;
  idvpo: string;
  valor: string;
  tipo: string;
}

export function NovoMdfe({
  empresaId,
  documentoEmpresa,
  ativa,
  ambiente,
  ctes,
  veiculos,
  motoristas,
  corrigir,
  ciotAntt,
}: {
  empresaId: string;
  /** CIOT direto na ANTT ligado para a empresa (com a conta de recebimento do frete) */
  ciotAntt?: { ambiente: string; recebimento: { tipo: string | null; pix: string | null; banco: string | null; agencia: string | null } } | null;
  /** CNPJ/CPF da transportadora: sugestão para "quem gerou o CIOT" */
  documentoEmpresa?: string;
  ativa: boolean;
  ambiente: "homologacao" | "producao";
  ctes: CteDisponivel[];
  veiculos: VeiculoCadastro[];
  motoristas: MotoristaCadastro[];
  corrigir?: { id: string; numero: number; pedido: PedidoMdfe } | null;
}) {
  const router = useRouter();
  const p0 = corrigir?.pedido;
  const [selecionados, setSelecionados] = React.useState<string[]>(p0?.cte_ids ?? []);
  const [veiculoId, setVeiculoId] = React.useState(p0?.veiculo_id ?? "");
  const [reboques, setReboques] = React.useState<string[]>(p0?.reboque_ids ?? []);
  const [motoristaIds, setMotoristaIds] = React.useState<string[]>(p0?.motorista_ids ?? []);
  // Caminhão, carreta ou motorista digitado na hora (quem carrega só se sabe no dia)
  const [gerarCiot, setGerarCiot] = React.useState(false);
  const [digitar, setDigitar] = React.useState<"caminhao" | "carreta" | "motorista" | null>(null);
  const aoDigitar = (id?: string) => {
    if (id) {
      if (digitar === "caminhao") setVeiculoId(id);
      if (digitar === "carreta") setReboques((l) => (l.includes(id) ? l : [...l, id].slice(0, 3)));
      if (digitar === "motorista") setMotoristaIds((l) => (l.includes(id) ? l : [...l, id].slice(0, 10)));
    }
    setDigitar(null);
    router.refresh();
  };
  const [percurso, setPercurso] = React.useState<string[]>(p0?.percurso ?? []);
  const [percursoMexido, setPercursoMexido] = React.useState(Boolean(p0?.percurso?.length));
  const [carga, setCarga] = React.useState({ tipo: p0?.carga.tipo ?? "01", produto: p0?.carga.produto ?? "", ncm: p0?.carga.ncm ?? "" });
  const [averbacoes, setAverbacoes] = React.useState((p0?.averbacoes ?? []).join("\n"));
  const [pagamento, setPagamento] = React.useState({ forma: p0?.pagamento?.forma ?? "vista", vencimento: p0?.pagamento?.vencimento ?? "" });
  const [valorCarga, setValorCarga] = React.useState(p0?.valor_carga ? String(p0.valor_carga).replace(".", ",") : "");
  const [ceps, setCeps] = React.useState({ carregamento: p0?.cep_carregamento ?? "", descarga: p0?.cep_descarga ?? "" });
  const [inicio, setInicio] = React.useState(p0?.inicio_viagem ?? "");
  const [observacoes, setObservacoes] = React.useState(p0?.observacoes ?? "");
  const [ciots, setCiots] = React.useState<LinhaCiot[]>(() =>
    (p0?.ciot?.length ? p0.ciot : [{ codigo: "", documento: documentoEmpresa ? formatarDocumento(documentoEmpresa) : "" }]).map((c, i) => ({ chave: i + 1, ...c })),
  );
  const [comVale, setComVale] = React.useState(Boolean(p0?.vale_pedagio?.dispositivos?.length));
  const [valeCategoria, setValeCategoria] = React.useState(p0?.vale_pedagio?.categoria ?? "");
  const [vales, setVales] = React.useState<LinhaVale[]>(() =>
    (p0?.vale_pedagio?.dispositivos?.length ? p0.vale_pedagio.dispositivos : [{ fornecedor_cnpj: "", pagador_documento: "", idvpo: "", valor: "", tipo: "01" as const }]).map((d, i) => ({
      chave: i + 1,
      fornecedor: d.fornecedor_cnpj,
      pagador: d.pagador_documento ?? "",
      idvpo: d.idvpo ?? "",
      valor: d.valor ? String(d.valor).replace(".", ",") : "",
      tipo: d.tipo ?? "01",
    })),
  );
  const mudarCiot = (chave: number, dados: Partial<LinhaCiot>) => setCiots((l) => l.map((c) => (c.chave === chave ? { ...c, ...dados } : c)));
  const mudarVale = (chave: number, dados: Partial<LinhaVale>) => setVales((l) => l.map((v) => (v.chave === chave ? { ...v, ...dados } : v)));
  const [previa, setPrevia] = React.useState<PreviaMdfe | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const [ocupado, setOcupado] = React.useState<"previa" | "emitir" | "damdfe" | null>(null);

  const escolhidos = ctes.filter((c) => selecionados.includes(c.id));
  const ufsInicio = [...new Set(escolhidos.map((c) => c.uf_inicio))];
  const ufsFim = [...new Set(escolhidos.map((c) => c.uf_fim))];
  const ufIni = ufsInicio.length === 1 ? ufsInicio[0] : null;
  const ufFim = ufsFim.length === 1 ? ufsFim[0] : null;
  const lotacao = escolhidos.length === 1;
  /** Números de averbação que já vieram da seguradora para os CT-e escolhidos */
  const averbacoesDosCte = escolhidos.map((c) => c.averbacao_numero).filter(Boolean).join("\n");
  const semValorCarga = escolhidos.some((c) => c.valor_carga == null);
  const somaCarga = escolhidos.reduce((s, c) => s + Number(c.valor_carga ?? 0), 0);
  const somaPeso = escolhidos.reduce((s, c) => s + Number(c.peso_kg ?? 0), 0);
  const tracoes = veiculos.filter((v) => v.ativo && v.tipo !== "carreta");
  const carretas = veiculos.filter((v) => v.ativo && v.tipo === "carreta");
  const veiculo = veiculos.find((v) => v.id === veiculoId);
  // Percurso sugerido pelas divisas enquanto o usuário não mexe
  const percursoAtual = percursoMexido ? percurso : ufIni && ufFim ? sugerirPercurso(ufIni, ufFim) : [];
  const percursoOk = ufIni && ufFim ? percursoValido(ufIni, ufFim, percursoAtual) : true;
  const mexerNoPercurso = (f: (l: string[]) => string[]) => {
    setPercurso(f(percursoAtual));
    setPercursoMexido(true);
  };
  // Produto predominante: o do primeiro CT-e, até o usuário digitar outro
  const produto = carga.produto || escolhidos[0]?.produto || "";


  const alternar = (lista: string[], id: string, max: number) => (lista.includes(id) ? lista.filter((x) => x !== id) : lista.length >= max ? lista : [...lista, id]);

  function pedido(): PedidoMdfe {
    return {
      cte_ids: selecionados,
      veiculo_id: veiculoId,
      reboque_ids: reboques,
      motorista_ids: motoristaIds,
      percurso: percursoAtual,
      carga: { tipo: carga.tipo, produto: produto.trim() || undefined, ncm: carga.ncm.replace(/\D/g, "") || undefined },
      averbacoes: averbacoes
        .split(/\n|;/)
        .map((a) => a.trim())
        .filter(Boolean),
      pagamento: lotacao ? { forma: pagamento.forma as "vista" | "prazo", vencimento: pagamento.forma === "prazo" ? pagamento.vencimento : "" } : undefined,
      cep_carregamento: lotacao ? ceps.carregamento.replace(/\D/g, "") || undefined : undefined,
      cep_descarga: lotacao ? ceps.descarga.replace(/\D/g, "") || undefined : undefined,
      valor_carga: semValorCarga ? valorBanco(valorCarga) : "",
      inicio_viagem: inicio,
      observacoes: observacoes.trim() || undefined,
      ciot: ciots.filter((c) => c.codigo.trim()).map((c) => ({ codigo: c.codigo.trim(), documento: c.documento.trim() })),
      vale_pedagio: comVale
        ? {
            categoria: valeCategoria,
            dispositivos: vales
              .filter((v) => v.fornecedor.trim() || v.valor.trim() || v.idvpo.trim())
              .map((v) => ({
                fornecedor_cnpj: v.fornecedor.trim(),
                pagador_documento: v.pagador.trim() || undefined,
                idvpo: v.idvpo.replace(/\D/g, "") || undefined,
                valor: valorBanco(v.valor),
                tipo: (v.tipo as "01" | "04" | "") || undefined,
              })),
          }
        : undefined,
    };
  }

  async function conferir() {
    setErro(null);
    setOcupado("previa");
    const r = await previaMdfe(empresaId, pedido(), corrigir?.id ?? null);
    setOcupado(null);
    if (r.ok && r.dados) setPrevia(r.dados);
    else setErro(r.mensagem ?? "Não foi possível conferir o MDF-e.");
  }

  async function baixarPrevia() {
    setOcupado("damdfe");
    try {
      const r = await fetch(`/api/mdfe/${empresaId}/previa`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pedido()) });
      if (!r.ok) throw new Error((await r.text()) || "Não foi possível gerar a prévia.");
      const url = URL.createObjectURL(await r.blob());
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar a prévia.");
    } finally {
      setOcupado(null);
    }
  }

  async function emitir() {
    setOcupado("emitir");
    const r = await emitirManifesto(empresaId, pedido(), corrigir?.id ?? null);
    setOcupado(null);
    if (r.ok && r.dados?.id) {
      toast.success(r.mensagem ?? "MDF-e enviado à SEFAZ.");
      router.push(`/e/${empresaId}/mdfe/${r.dados.id}`);
      return;
    }
    setPrevia(null);
    setErro(r.mensagem ?? "Não foi possível emitir o MDF-e.");
  }

  return (
    <div className="space-y-6">
      {!ativa ? (
        <Alerta tom="info" titulo="Modo de conferência">
          A emissão de MDF-e ainda não foi ligada pelo escritório (falta o certificado digital ou a autorização). Dá para montar a viagem, conferir e baixar a prévia do DAMDFE
          sem valor fiscal. Nada é enviado à SEFAZ.
        </Alerta>
      ) : ambiente === "homologacao" ? (
        <Alerta tom="info" titulo="Emissão em teste (homologação)">
          O MDF-e sai no ambiente de testes da SEFAZ, sem valor fiscal, e só aceita CT-e de teste.
        </Alerta>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-titulo">1. CT-e da viagem</h2>
        {ctes.length ? (
          <div className="max-h-80 overflow-auto rounded-lg border border-border">
            {ctes.map((c) => {
              const marcado = selecionados.includes(c.id);
              return (
                <label key={c.id} className={`flex cursor-pointer items-start gap-3 border-b border-border p-3 text-sm last:border-b-0 ${marcado ? "bg-primary/5" : ""}`}>
                  <Checkbox checked={marcado} onChange={() => setSelecionados((l) => alternar(l, c.id, 500))} className="mt-0.5" aria-label={`CT-e ${c.numero}`} />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">CT-e {c.numero}</span> · {c.tomador_nome}
                    <span className="block text-xs text-muted-foreground">
                      {c.municipio_inicio}/{c.uf_inicio} → {c.municipio_fim}/{c.uf_fim} · {c.peso_kg != null ? peso(c.peso_kg) : "sem peso"} ·{" "}
                      {c.valor_carga != null ? `carga ${formatarMoeda(c.valor_carga)}` : "sem valor da carga"} · {c.autorizada_em ? formatarData(c.autorizada_em) : ""}
                    </span>
                  </span>
                  <span className="numero whitespace-nowrap text-sm">{formatarMoeda(c.valor_total)}</span>
                </label>
              );
            })}
          </div>
        ) : (
          <Alerta tom="alerta">
            Não há CT-e autorizado {ambiente === "homologacao" ? "de teste " : ""}livre para manifestar. Emita o CT-e antes (em{" "}
            <Link href={`/e/${empresaId}/cte`} className="font-medium underline">
              Emitir CT-e
            </Link>
            ).
          </Alerta>
        )}
        {escolhidos.length ? (
          <p className="text-sm text-muted-foreground">
            {escolhidos.length} CT-e · {ufsInicio.join(", ")} → {ufsFim.join(", ")} · {peso(somaPeso)}
            {!semValorCarga ? ` · carga ${formatarMoeda(somaCarga)}` : ""}
            {lotacao ? (
              <Badge variante="info" className="ml-2">
                carga lotação
              </Badge>
            ) : null}
          </p>
        ) : null}
        {ufsInicio.length > 1 || ufsFim.length > 1 ? (
          <Alerta tom="alerta">O MDF-e tem um só estado de carregamento e um só de descarga. Separe estes CT-e em um MDF-e para cada estado.</Alerta>
        ) : null}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-titulo">2. Caminhão, carretas e motorista</h2>
        <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <Campo rotulo="Caminhão (tração)" htmlFor="veiculo" obrigatorio ajuda={veiculo && faltaNoVeiculo(veiculo).length ? `Falta ${faltaNoVeiculo(veiculo).join(", ")} no cadastro.` : undefined}>
            <Select id="veiculo" value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
              <option value="">Escolha...</option>
              {tracoes.map((v) => (
                <option key={v.id} value={v.id}>
                  {placa(v.placa)} — {v.descricao}
                </option>
              ))}
            </Select>
          </Campo>
          <div className="space-y-1">
            <span className="text-sm font-medium">Carretas (até 3)</span>
            <div className="flex flex-wrap gap-2">
              {carretas.length ? (
                carretas.map((v) => {
                  const marcado = reboques.includes(v.id);
                  return (
                    <label key={v.id} className={`flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1 text-sm ${marcado ? "border-primary bg-primary/5" : "border-border"}`}>
                      <Checkbox checked={marcado} onChange={() => setReboques((l) => alternar(l, v.id, 3))} aria-label={`Carreta ${v.placa}`} />
                      {placa(v.placa)}
                      {faltaNoVeiculo(v).length ? <span className="text-xs text-alerta">(falta {faltaNoVeiculo(v).join(", ")})</span> : null}
                    </label>
                  );
                })
              ) : (
                <span className="text-sm text-muted-foreground">Nenhuma carreta cadastrada.</span>
              )}
            </div>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <span className="text-sm font-medium">Motorista(s)</span>
            <div className="flex flex-wrap gap-2">
              {motoristas.filter((m) => m.ativo).length ? (
                motoristas
                  .filter((m) => m.ativo)
                  .map((m) => {
                    const marcado = motoristaIds.includes(m.id);
                    return (
                      <label key={m.id} className={`flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1 text-sm ${marcado ? "border-primary bg-primary/5" : "border-border"}`}>
                        <Checkbox checked={marcado} onChange={() => setMotoristaIds((l) => alternar(l, m.id, 10))} aria-label={`Motorista ${m.nome}`} />
                        {m.nome} <span className="text-xs text-muted-foreground">{formatarDocumento(m.cpf)}</span>
                      </label>
                    );
                  })
              ) : (
                <span className="text-sm text-muted-foreground">Nenhum motorista cadastrado.</span>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variante="contorno" tamanho="sm" onClick={() => setDigitar("caminhao")}>
            <Plus /> Digitar caminhão agora
          </Button>
          <Button type="button" variante="contorno" tamanho="sm" onClick={() => setDigitar("carreta")}>
            <Plus /> Digitar carreta agora
          </Button>
          <Button type="button" variante="contorno" tamanho="sm" onClick={() => setDigitar("motorista")}>
            <Plus /> Digitar motorista agora
          </Button>
          <Link href={`/e/${empresaId}/mdfe/cadastros`} className="text-sm font-medium underline-offset-4 hover:underline">
            Ver todos os cadastros
          </Link>
        </div>
        <p className="text-xs text-muted-foreground">Caminhão de terceiro que só se sabe no dia: digite aqui a placa, o dono e o motorista. Fica guardado para a próxima viagem.</p>
        <Dialog open={digitar !== null} onOpenChange={(a) => !a && setDigitar(null)}>
          <DialogContent titulo={digitar === "motorista" ? "Motorista desta viagem" : digitar === "carreta" ? "Carreta desta viagem" : "Caminhão desta viagem"}>
            {digitar === "motorista" ? (
              <FormMotorista empresaId={empresaId} naEmissao aoSalvar={aoDigitar} />
            ) : digitar ? (
              <FormVeiculo key={digitar} empresaId={empresaId} naEmissao tipoInicial={digitar === "carreta" ? "carreta" : "cavalo"} aoSalvar={aoDigitar} />
            ) : null}
          </DialogContent>
        </Dialog>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-titulo">3. Percurso</h2>
        {ufIni && ufFim ? (
          ufIni === ufFim ? (
            <p className="text-sm text-muted-foreground">Carrega e descarrega em {ufIni}: sem estados de percurso.</p>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge variante="neutro">{ufIni}</Badge>
                {percursoAtual.map((u, i) => (
                  <React.Fragment key={`${u}-${i}`}>
                    <span>→</span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5">
                      {u}
                      <button
                        type="button"
                        title={`Tirar ${u}`}
                        onClick={() => mexerNoPercurso((l) => l.filter((_, j) => j !== i))}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  </React.Fragment>
                ))}
                <span>→</span>
                <Badge variante="neutro">{ufFim}</Badge>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <Campo rotulo="Acrescentar estado (na ordem da viagem)" htmlFor="uf-percurso">
                  <Select
                    id="uf-percurso"
                    value=""
                    onChange={(e) => {
                      const uf = e.target.value;
                      if (uf) mexerNoPercurso((l) => [...l, uf]);
                    }}
                  >
                    <option value="">Escolha...</option>
                    {UFS_BRASIL.filter((u) => u !== ufIni && u !== ufFim).map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </Select>
                </Campo>
                <Button
                  type="button"
                  variante="contorno"
                  tamanho="sm"
                  onClick={() => {
                    setPercursoMexido(false);
                    setPercurso([]);
                  }}
                >
                  <Wand2 /> Sugerir pelas divisas
                </Button>
              </div>
              {!percursoOk ? <Alerta tom="alerta">Os estados precisam seguir as divisas, na ordem da viagem (a SEFAZ recusa percurso que pula estado).</Alerta> : null}
              <p className="text-xs text-muted-foreground">O portal sugere o caminho com menos estados. Confira com o motorista a rota de verdade.</p>
            </div>
          )
        ) : (
          <p className="text-sm text-muted-foreground">Escolha os CT-e para ver os estados da viagem.</p>
        )}
        <Campo rotulo="Início previsto da viagem" htmlFor="inicio" className="max-w-xs" ajuda="Opcional. Hora do local de carregamento.">
          <Input id="inicio" type="datetime-local" value={inicio} onChange={(e) => setInicio(e.target.value)} />
        </Campo>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-titulo">4. Carga e seguro</h2>
        <div className="grid gap-4 sm:grid-cols-4 [&>*]:min-w-0">
          <Campo rotulo="Tipo de carga" htmlFor="tipo-carga" obrigatorio>
            <Select id="tipo-carga" value={carga.tipo} onChange={(e) => setCarga({ ...carga, tipo: e.target.value })}>
              {TIPOS_CARGA.map((t) => (
                <option key={t.valor} value={t.valor}>
                  {t.rotulo}
                </option>
              ))}
            </Select>
          </Campo>
          <Campo rotulo="Produto predominante" htmlFor="produto" obrigatorio className="sm:col-span-2" ajuda="Ex.: SOJA EM GRÃOS. Vem do CT-e; ajuste se preciso.">
            <Input id="produto" maxLength={120} value={produto} onChange={(e) => setCarga({ ...carga, produto: e.target.value })} />
          </Campo>
          <Campo rotulo="NCM do produto" htmlFor="ncm" obrigatorio={lotacao} ajuda={lotacao ? "Obrigatório na carga lotação. Ex.: 1201.90.00 (soja)." : "Opcional."}>
            <Input id="ncm" inputMode="numeric" maxLength={10} value={carga.ncm} onChange={(e) => setCarga({ ...carga, ncm: e.target.value })} />
          </Campo>
          {semValorCarga && escolhidos.length ? (
            <Campo rotulo="Valor total da carga (R$)" htmlFor="valor-carga" obrigatorio ajuda="Algum CT-e não tem o valor da carga: informe o total (normalmente a soma das NF-e).">
              <Input id="valor-carga" inputMode="decimal" value={valorCarga} onChange={(e) => setValorCarga(e.target.value)} />
            </Campo>
          ) : null}
          <Campo
            rotulo="Averbação do seguro"
            htmlFor="averbacoes"
            obrigatorio
            className="sm:col-span-2"
            ajuda="Número que a seguradora dá ao averbar cada CT-e. Um por linha."
          >
            <Textarea id="averbacoes" rows={2} value={averbacoes} onChange={(e) => setAverbacoes(e.target.value)} />
            {averbacoesDosCte && averbacoesDosCte !== averbacoes.trim() ? (
              <Button type="button" variante="link" tamanho="sm" className="mt-1 h-auto p-0" onClick={() => setAverbacoes(averbacoesDosCte)}>
                Usar a averbação da Porto Seguro {escolhidos.length > 1 ? "dos CT-e escolhidos" : "deste CT-e"}
              </Button>
            ) : null}
          </Campo>
        </div>
        {lotacao ? (
          <div className="grid gap-4 rounded-lg border border-border p-3 sm:grid-cols-4 [&>*]:min-w-0">
            <p className="text-xs text-muted-foreground sm:col-span-4">
              Carga lotação (um só CT-e): a SEFAZ pede os CEPs de carregamento e descarga e como o frete é pago. Em branco, os CEPs vêm do remetente e do destinatário do CT-e.
            </p>
            <Campo rotulo="CEP do carregamento" htmlFor="cep-c">
              <Input id="cep-c" inputMode="numeric" maxLength={9} value={ceps.carregamento} onChange={(e) => setCeps({ ...ceps, carregamento: e.target.value })} />
            </Campo>
            <Campo rotulo="CEP da descarga" htmlFor="cep-d">
              <Input id="cep-d" inputMode="numeric" maxLength={9} value={ceps.descarga} onChange={(e) => setCeps({ ...ceps, descarga: e.target.value })} />
            </Campo>
            <Campo rotulo="Pagamento do frete" htmlFor="forma">
              <Select id="forma" value={pagamento.forma} onChange={(e) => setPagamento({ ...pagamento, forma: e.target.value as "vista" | "prazo" })}>
                <option value="vista">À vista</option>
                <option value="prazo">A prazo</option>
              </Select>
            </Campo>
            {pagamento.forma === "prazo" ? (
              <Campo rotulo="Vencimento" htmlFor="venc" obrigatorio>
                <Input id="venc" type="date" value={pagamento.vencimento} onChange={(e) => setPagamento({ ...pagamento, vencimento: e.target.value })} />
              </Campo>
            ) : null}
          </div>
        ) : null}
        <Campo rotulo="Observações" htmlFor="obs" ajuda="Somadas ao texto padrão da empresa.">
          <Textarea id="obs" rows={2} maxLength={2000} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
        </Campo>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-titulo">5. CIOT e vale-pedágio</h2>
        <p className="text-xs text-muted-foreground">
          O CIOT é obrigatório no MDF-e da transportadora desde 23/11/2026: sem ele, a SEFAZ recusa. O código (12 números) é gerado na plataforma de pagamento do frete
          habilitada pela ANTT — quando a viagem é feita por caminhão de terceiro (autônomo), quem contrata gera o CIOT ao contratar.
        </p>
        {ciotAntt ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3">
            <div className="min-w-0 flex-1 text-sm">
              <p className="font-medium">Viagem com caminhão da frota própria?</p>
              <p className="text-xs text-muted-foreground">
                Gere o CIOT aqui, direto na ANTT, sem custo{ciotAntt.ambiente === "homologacao" ? " (ligado no ambiente de TESTE: o CIOT ainda não vale para viagem real)" : ""}.
              </p>
            </div>
            <Button type="button" variante="contorno" onClick={() => setGerarCiot(true)}>
              Gerar o CIOT na ANTT
            </Button>
            <GerarCiotAntt
              empresaId={empresaId}
              aberto={gerarCiot}
              aoFechar={() => setGerarCiot(false)}
              aoGerar={(codigo) => {
                setCiots((l) => {
                  const linha = { codigo, documento: documentoEmpresa ? formatarDocumento(documentoEmpresa) : "" };
                  const vazia = l.findIndex((x) => !x.codigo.trim());
                  return vazia >= 0 ? l.map((x, i) => (i === vazia ? { ...x, ...linha } : x)) : [...l, { chave: Math.max(0, ...l.map((x) => x.chave)) + 1, ...linha }];
                });
                setGerarCiot(false);
              }}
              cteId={escolhidos.length === 1 ? escolhidos[0].id : null}
              qtdCtes={escolhidos.length}
              caminhao={veiculo ? { id: veiculo.id, placa: veiculo.placa, tipo: veiculo.tipo, terceiro: Boolean(veiculo.terceiro) } : null}
              carretas={veiculos.filter((v) => reboques.includes(v.id)).map((v) => ({ id: v.id, placa: v.placa, tipo: v.tipo, terceiro: Boolean(v.terceiro) }))}
              ncm={carga.ncm}
              ceps={ceps}
              recebimento={ciotAntt.recebimento}
              valorFrete={escolhidos.length === 1 ? escolhidos[0].valor_total : null}
            />
          </div>
        ) : null}
        <div className="space-y-2">
          {ciots.map((c, i) => (
            <div key={c.chave} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto] [&>*]:min-w-0">
              <Campo rotulo={i === 0 ? "CIOT" : `CIOT ${i + 1}`} htmlFor={`ciot-${c.chave}`} obrigatorio={i === 0}>
                <Input id={`ciot-${c.chave}`} inputMode="numeric" maxLength={20} placeholder="12 números" value={c.codigo} onChange={(e) => mudarCiot(c.chave, { codigo: e.target.value })} />
              </Campo>
              <Campo rotulo="CPF ou CNPJ de quem gerou o CIOT" htmlFor={`ciot-doc-${c.chave}`} obrigatorio={i === 0}>
                <Input id={`ciot-doc-${c.chave}`} inputMode="numeric" maxLength={20} value={c.documento} onChange={(e) => mudarCiot(c.chave, { documento: e.target.value })} />
              </Campo>
              {ciots.length > 1 ? (
                <Button type="button" variante="fantasma" tamanho="sm" aria-label="Tirar este CIOT" onClick={() => setCiots((l) => l.filter((x) => x.chave !== c.chave))}>
                  <X />
                </Button>
              ) : (
                <span />
              )}
            </div>
          ))}
          {ciots.length < 50 ? (
            <Button
              type="button"
              variante="fantasma"
              tamanho="sm"
              onClick={() => setCiots((l) => [...l, { chave: Math.max(0, ...l.map((x) => x.chave)) + 1, codigo: "", documento: l[0]?.documento ?? "" }])}
            >
              <Plus /> Outro CIOT
            </Button>
          ) : null}
        </div>

        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={comVale} onChange={(e) => setComVale(e.target.checked)} className="mt-0.5" />
          <span>
            Viagem com vale-pedágio obrigatório
            <span className="block text-xs text-muted-foreground">
              Comprado por quem contrata o frete (embarcador), na TAG ou pela placa. Informe o que ele passar: fornecedora, identificador (IDVPO) e valor.
            </span>
          </span>
        </label>
        {comVale ? (
          <div className="space-y-3 rounded-lg border border-border p-3">
            <Campo rotulo="Categoria do veículo (eixos)" htmlFor="vale-cat" obrigatorio className="max-w-sm">
              <Select id="vale-cat" value={valeCategoria} onChange={(e) => setValeCategoria(e.target.value)}>
                <option value="">Escolha</option>
                {CATEGORIAS_VALE_PEDAGIO.map((c) => (
                  <option key={c.valor} value={c.valor}>
                    {c.rotulo}
                  </option>
                ))}
              </Select>
            </Campo>
            {vales.map((v, i) => (
              <div key={v.chave} className="grid items-end gap-2 sm:grid-cols-[1.2fr_1.2fr_1.2fr_0.8fr_0.8fr_auto] [&>*]:min-w-0">
                <Campo rotulo={i === 0 ? "CNPJ da fornecedora" : `Fornecedora ${i + 1}`} htmlFor={`vale-forn-${v.chave}`} obrigatorio ajuda={i === 0 ? "Empresa da TAG ou do vale." : undefined}>
                  <Input id={`vale-forn-${v.chave}`} inputMode="numeric" maxLength={20} value={v.fornecedor} onChange={(e) => mudarVale(v.chave, { fornecedor: e.target.value })} />
                </Campo>
                <Campo rotulo="Quem pagou (CPF/CNPJ)" htmlFor={`vale-pg-${v.chave}`} ajuda={i === 0 ? "Em branco: a própria transportadora." : undefined}>
                  <Input id={`vale-pg-${v.chave}`} inputMode="numeric" maxLength={20} value={v.pagador} onChange={(e) => mudarVale(v.chave, { pagador: e.target.value })} />
                </Campo>
                <Campo rotulo="Identificador (IDVPO)" htmlFor={`vale-id-${v.chave}`}>
                  <Input id={`vale-id-${v.chave}`} inputMode="numeric" maxLength={25} value={v.idvpo} onChange={(e) => mudarVale(v.chave, { idvpo: e.target.value })} />
                </Campo>
                <Campo rotulo="Valor (R$)" htmlFor={`vale-valor-${v.chave}`} obrigatorio>
                  <Input id={`vale-valor-${v.chave}`} inputMode="decimal" value={v.valor} onChange={(e) => mudarVale(v.chave, { valor: e.target.value })} />
                </Campo>
                <Campo rotulo="Tipo" htmlFor={`vale-tipo-${v.chave}`}>
                  <Select id={`vale-tipo-${v.chave}`} value={v.tipo} onChange={(e) => mudarVale(v.chave, { tipo: e.target.value })}>
                    {TIPOS_VALE_PEDAGIO.map((t) => (
                      <option key={t.valor} value={t.valor}>
                        {t.rotulo}
                      </option>
                    ))}
                  </Select>
                </Campo>
                {vales.length > 1 ? (
                  <Button type="button" variante="fantasma" tamanho="sm" aria-label="Tirar esta compra" onClick={() => setVales((l) => l.filter((x) => x.chave !== v.chave))}>
                    <X />
                  </Button>
                ) : (
                  <span />
                )}
              </div>
            ))}
            {vales.length < 20 ? (
              <Button
                type="button"
                variante="fantasma"
                tamanho="sm"
                onClick={() => setVales((l) => [...l, { chave: Math.max(0, ...l.map((x) => x.chave)) + 1, fornecedor: "", pagador: "", idvpo: "", valor: "", tipo: "01" }])}
              >
                <Plus /> Outra compra de vale-pedágio
              </Button>
            ) : null}
          </div>
        ) : null}
      </section>

      {erro ? <Alerta tom="perigo">{erro}</Alerta> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" onClick={conferir} disabled={Boolean(ocupado) || !selecionados.length || !percursoOk}>
          {ocupado === "previa" ? <Loader2 className="animate-spin" /> : <ClipboardCheck />} {ativa ? "Conferir e emitir" : "Conferir o MDF-e"}
        </Button>
      </div>

      <Dialog open={Boolean(previa)} onOpenChange={(v) => !v && !ocupado && setPrevia(null)}>
        {previa ? (
          <DialogContent titulo="Confira o MDF-e antes de emitir" descricao="Dados montados pelo portal com os CT-e, o caminhão, os motoristas e a configuração." largura="lg">
            <ResumoPrevia previa={previa} />
            {!ativa ? <Alerta tom="info">Emissão desligada: só a conferência. Nada foi enviado à SEFAZ.</Alerta> : null}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button type="button" variante="contorno" onClick={() => setPrevia(null)} disabled={Boolean(ocupado)}>
                Voltar e corrigir
              </Button>
              <Button type="button" variante="contorno" onClick={baixarPrevia} disabled={Boolean(ocupado)}>
                {ocupado === "damdfe" ? <Loader2 className="animate-spin" /> : <FileDown />} Prévia do DAMDFE
              </Button>
              {ativa ? (
                <Button type="button" onClick={emitir} disabled={Boolean(ocupado)}>
                  {ocupado === "emitir" ? <Loader2 className="animate-spin" /> : <Send />} {ambiente === "homologacao" ? "Emitir MDF-e de teste" : "Emitir MDF-e"}
                </Button>
              ) : null}
            </div>
          </DialogContent>
        ) : null}
      </Dialog>
    </div>
  );
}

export function ResumoPrevia({ previa }: { previa: PreviaMdfe }) {
  const d = previa.dados;
  const linhas: [string, React.ReactNode][] = [
    ["Viagem", `${[d.ufInicio, ...d.percurso, d.ufFim].join(" → ")}`],
    ["Carregamento", d.carregamento.map((m) => m.municipio).join(", ")],
    ["Descarga", d.descarga.map((m) => `${m.municipio} (${m.ctes.length} CT-e)`).join(", ")],
    ["Caminhão", `${placa(d.veiculo.placa)} · tara ${d.veiculo.taraKg.toLocaleString("pt-BR")} kg`],
    ["Carretas", d.reboques.length ? d.reboques.map((r) => placa(r.placa)).join(", ") : "—"],
    ["Motorista(s)", d.condutores.map((c) => `${c.nome} (${formatarDocumento(c.cpf)})`).join(", ")],
    ["Contratante(s)", d.contratantes.map((c) => c.nome).join(", ")],
    ["Produto", `${d.produto.descricao} — ${rotulo(TIPOS_CARGA, d.produto.tipoCarga)}${d.produto.ncm ? ` — NCM ${d.produto.ncm}` : ""}`],
    ["Seguro", `${d.seguro.seguradora.nome} · apólice ${d.seguro.apolice} · averbação ${d.seguro.averbacoes.join(", ")}`],
    ["CIOT", (d.ciot ?? []).map((c) => `${c.codigo} (${formatarDocumento(c.documento)})`).join(", ") || "—"],
    ...(d.valePedagio
      ? ([
          [
            "Vale-pedágio",
            `${rotulo(CATEGORIAS_VALE_PEDAGIO, d.valePedagio.categoria)} · ${d.valePedagio.dispositivos
              .map((v) => `${formatarMoeda(v.valor)}${v.idvpo ? ` (IDVPO ${v.idvpo})` : ""}`)
              .join(", ")}`,
          ],
        ] as [string, React.ReactNode][])
      : []),
    ...(d.pagamento
      ? ([
          [
            "Pagamento do frete",
            `${formatarMoeda(d.pagamento.valor)} ${d.pagamento.forma === "prazo" ? `a prazo (vence ${formatarData(d.pagamento.vencimento ?? "")})` : "à vista"} · ${
              d.pagamento.banco.tipo === "pix" ? `PIX ${d.pagamento.banco.pix}` : d.pagamento.banco.tipo === "banco" ? `banco ${d.pagamento.banco.banco} ag. ${d.pagamento.banco.agencia}` : "IPEF"
            }`,
          ],
        ] as [string, React.ReactNode][])
      : []),
    ...(d.produto.lotacao ? ([["Lotação", `CEP ${cep(d.produto.lotacao.cepCarregamento)} → CEP ${cep(d.produto.lotacao.cepDescarga)}`]] as [string, React.ReactNode][]) : []),
  ];
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {linhas.map(([r, v]) => (
          <React.Fragment key={r}>
            <dt className="text-muted-foreground">{r}</dt>
            <dd className="min-w-0 break-words">{v}</dd>
          </React.Fragment>
        ))}
      </dl>
      <dl className="grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-3 text-center">
        <div>
          <dt className="text-xs text-muted-foreground">CT-e</dt>
          <dd className="font-semibold numero">{d.totais.qtdCte}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Peso</dt>
          <dd className="font-semibold numero">{peso(d.totais.pesoKg)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Valor da carga</dt>
          <dd className="font-semibold numero">{formatarMoeda(d.totais.valorCarga)}</dd>
        </div>
      </dl>
    </div>
  );
}
