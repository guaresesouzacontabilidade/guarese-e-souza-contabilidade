"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PlugZap } from "lucide-react";
import { BotaoAcao, BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Confirmacao, Dialog, DialogContent } from "@/components/ui/dialog";
import { Alerta } from "@/components/ui/feedback";
import { Campo, Checkbox, Input, Select, Textarea } from "@/components/ui/form";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";
import { cancelarCiotAntt, encerrarCiotAntt, gerarCiotAntt, salvarCiotAntt, testarCiotAntt } from "@/lib/ciot/acoes";
import { TIPOS_CARGA_CIOT, TIPOS_PAGAMENTO_CIOT } from "@/lib/ciot/declaracao";
import { formatarData, formatarDataHora } from "@/lib/formatos";
import { formatarMoeda } from "@/lib/dinheiro";

const placaFormatada = (p: string) => (/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3)}` : p);

/** Configuração do escritório: liga o CIOT direto na ANTT (teste ou produção) e testa a conexão. */
export function ConfigCiotAntt({ empresaId, ativo, ambiente, chaveNaHospedagem, mdfeConfigurado }: { empresaId: string; ativo: boolean; ambiente: string; chaveNaHospedagem: boolean; mdfeConfigurado: boolean }) {
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">CIOT direto na ANTT (frota própria)</CardTitle>
          <CardDescription>
            Gera o CIOT na própria tela do MDF-e, sem custo, com o certificado digital da transportadora. Vale quando a viagem é feita com caminhão da frota dela registrado na ANTT. Com
            caminhão de autônomo ou de transportadora pequena, o CIOT continua saindo pela instituição de pagamento de frete.
          </CardDescription>
        </div>
        <Badge variante={ativo && chaveNaHospedagem ? (ambiente === "producao" ? "sucesso" : "info") : "neutro"}>
          {!chaveNaHospedagem ? "Desconectado" : ativo ? (ambiente === "producao" ? "Ligado (produção)" : "Ligado (teste)") : "Desligado"}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {!chaveNaHospedagem ? (
          <Alerta tom="alerta">Falta cadastrar na hospedagem do portal a chave do gerador de identificador da ANTT. Até lá, nenhum CIOT é gerado por aqui.</Alerta>
        ) : null}
        {!mdfeConfigurado ? <Alerta tom="info">Salve antes a configuração do MDF-e (com o RNTRC).</Alerta> : null}
        <FormularioAcao acao={salvarCiotAntt.bind(null, empresaId)} manterAoErrar className="space-y-4">
          {({ pendente }) => (
            <>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox name="ciot_antt_ativo" defaultChecked={ativo} className="mt-0.5" />
                <span>
                  Ligar o CIOT direto na ANTT
                  <span className="block text-xs text-muted-foreground">Só para transportadora (ETC) com mais de 3 veículos no RNTRC. A ANTT recusa as demais.</span>
                </span>
              </label>
              <Campo rotulo="Ambiente da ANTT" htmlFor="ciot_antt_ambiente" ajuda="Comece pelo teste: o CIOT de teste não vale para viagem real. Passe para produção depois de um teste aceito.">
                <div>
                  <Select id="ciot_antt_ambiente" name="ciot_antt_ambiente" defaultValue={ambiente} className="max-w-xs">
                    <option value="homologacao">Teste (homologação)</option>
                    <option value="producao">Produção (vale de verdade)</option>
                  </Select>
                </div>
              </Campo>
              <div className="flex flex-wrap justify-end gap-2">
                <BotaoAcao variante="contorno" acao={() => testarCiotAntt(empresaId)} disabled={!mdfeConfigurado}>
                  <PlugZap /> Testar conexão com a ANTT
                </BotaoAcao>
                <BotaoEnviar pendente={pendente}>Salvar CIOT direto</BotaoEnviar>
              </div>
            </>
          )}
        </FormularioAcao>
      </CardContent>
    </Card>
  );
}

export interface VeiculoParaCiot {
  id: string;
  placa: string;
  tipo: string;
  terceiro: boolean;
}

/** Quadro "Gerar o CIOT na ANTT", aberto da tela do MDF-e com o que já foi escolhido nela. */
export function GerarCiotAntt({
  empresaId,
  aberto,
  aoFechar,
  aoGerar,
  cteId,
  qtdCtes,
  caminhao,
  carretas,
  ncm,
  ceps,
  recebimento,
  valorFrete,
}: {
  empresaId: string;
  aberto: boolean;
  aoFechar: () => void;
  aoGerar: (ciot: string) => void;
  cteId: string | null;
  qtdCtes: number;
  caminhao: VeiculoParaCiot | null;
  carretas: VeiculoParaCiot[];
  ncm: string;
  ceps: { carregamento: string; descarga: string };
  recebimento: { tipo: string | null; pix: string | null; banco: string | null; agencia: string | null };
  valorFrete: number | null;
}) {
  const router = useRouter();
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const veiculos = caminhao ? [caminhao, ...carretas] : [];
  const [eixos, setEixos] = React.useState<Record<string, string>>({});
  const [f, setF] = React.useState({
    inicio: hoje,
    fim: hoje,
    distancia: "",
    natureza: "",
    tipoCarga: "1",
    pagamento: recebimento.tipo === "banco" ? "2" : "6",
    pix: recebimento.pix ?? "",
    banco: recebimento.banco ?? "",
    agencia: recebimento.agencia ?? "",
    conta: "",
    aPrazo: false,
    vencimento: "",
    retornoVazio: false,
    altoDesempenho: false,
  });
  const [ocupado, setOcupado] = React.useState(false);
  const natureza = f.natureza || ncm.replace(/\D/g, "").slice(0, 4);
  const impedimento = !cteId
    ? qtdCtes > 1
      ? "O CIOT direto por aqui vale para carga lotação: escolha um só CT-e no MDF-e. Para carga fracionada, gere o CIOT fora e digite o número."
      : "Escolha antes o CT-e da viagem."
    : !caminhao
      ? "Escolha antes o caminhão."
      : veiculos.some((v) => v.terceiro)
        ? "Com caminhão ou carreta de terceiro, o CIOT não pode ser gerado direto na ANTT: ele sai pela instituição de pagamento de frete. Digite o número no campo CIOT."
        : null;

  async function gerar() {
    if (!cteId || !caminhao) return;
    setOcupado(true);
    const r = await gerarCiotAntt(empresaId, {
      cte_id: cteId,
      veiculo_id: caminhao.id,
      reboque_ids: carretas.map((c) => c.id),
      eixos: Object.fromEntries(veiculos.map((v) => [v.id, Number(eixos[v.id] ?? "")])),
      inicio_viagem: f.inicio,
      fim_viagem: f.fim,
      distancia_km: Number(f.distancia.replace(/\D/g, "")),
      natureza,
      tipo_carga: f.tipoCarga,
      cep_origem: ceps.carregamento,
      cep_destino: ceps.descarga,
      pagamento_tipo: f.pagamento,
      banco: f.banco,
      agencia: f.agencia,
      conta: f.conta,
      chave_pix: f.pix,
      parcelas: f.aPrazo && valorFrete ? [{ vencimento: f.vencimento, valor: valorFrete }] : [],
      alto_desempenho: f.altoDesempenho,
      retorno_vazio: f.retornoVazio,
    });
    setOcupado(false);
    if (!r.ok || !r.dados) {
      toast.error(r.mensagem ?? "Não foi possível gerar o CIOT.");
      return;
    }
    toast.success(r.mensagem ?? "CIOT gerado.");
    if (r.dados.aviso) toast.message(`Aviso da ANTT ao transportador: ${r.dados.aviso}`, { duration: 20_000 });
    aoGerar(r.dados.ciot);
    router.refresh();
  }

  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && aoFechar()}>
      <DialogContent titulo="Gerar o CIOT na ANTT">
        {impedimento ? (
          <Alerta tom="alerta">{impedimento}</Alerta>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Vão do CT-e: quem paga o frete, o destinatário, as cidades, o peso e o valor do frete{valorFrete ? ` (${formatarMoeda(valorFrete)})` : ""}. Complete o que a ANTT pede a mais.
            </p>
            <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
              <Campo rotulo="Início da viagem" htmlFor="ca-inicio" obrigatorio>
                <Input id="ca-inicio" type="date" min={hoje} value={f.inicio} onChange={(e) => setF({ ...f, inicio: e.target.value, fim: f.fim < e.target.value ? e.target.value : f.fim })} />
              </Campo>
              <Campo rotulo="Fim previsto" htmlFor="ca-fim" obrigatorio>
                <Input id="ca-fim" type="date" min={f.inicio} value={f.fim} onChange={(e) => setF({ ...f, fim: e.target.value })} />
              </Campo>
              {veiculos.map((v, i) => (
                <Campo key={v.id} rotulo={`Eixos ${i === 0 ? "do caminhão" : "da carreta"} ${placaFormatada(v.placa)}`} htmlFor={`ca-eixos-${v.id}`} obrigatorio ajuda={i === 0 ? "De 2 a 4." : "De 1 a 4."}>
                  <Select id={`ca-eixos-${v.id}`} value={eixos[v.id] ?? ""} onChange={(e) => setEixos({ ...eixos, [v.id]: e.target.value })}>
                    <option value="">Escolha...</option>
                    {(i === 0 ? [2, 3, 4] : [1, 2, 3, 4]).map((n) => (
                      <option key={n} value={n}>
                        {n} eixos
                      </option>
                    ))}
                  </Select>
                </Campo>
              ))}
              <Campo rotulo="Distância da viagem (km)" htmlFor="ca-km" obrigatorio ajuda="A ANTT confere com a origem e o destino e calcula o piso mínimo do frete.">
                <Input id="ca-km" inputMode="numeric" maxLength={6} value={f.distancia} onChange={(e) => setF({ ...f, distancia: e.target.value })} />
              </Campo>
              <Campo rotulo="Natureza da carga" htmlFor="ca-nat" obrigatorio ajuda="Os 4 primeiros números do NCM do produto (ex.: soja = 1201).">
                <Input id="ca-nat" inputMode="numeric" maxLength={4} value={natureza} onChange={(e) => setF({ ...f, natureza: e.target.value })} />
              </Campo>
              <Campo rotulo="Tipo de carga" htmlFor="ca-tipo" obrigatorio className="sm:col-span-2">
                <Select id="ca-tipo" value={f.tipoCarga} onChange={(e) => setF({ ...f, tipoCarga: e.target.value })}>
                  {TIPOS_CARGA_CIOT.map((t) => (
                    <option key={t.valor} value={t.valor}>
                      {t.rotulo}
                    </option>
                  ))}
                </Select>
              </Campo>
              <Campo rotulo="Como o cliente paga o frete" htmlFor="ca-pag" obrigatorio>
                <Select id="ca-pag" value={f.pagamento} onChange={(e) => setF({ ...f, pagamento: e.target.value })}>
                  {TIPOS_PAGAMENTO_CIOT.map((t) => (
                    <option key={t.valor} value={t.valor}>
                      {t.rotulo}
                    </option>
                  ))}
                </Select>
              </Campo>
              {f.pagamento === "6" ? (
                <Campo rotulo="Chave Pix da transportadora" htmlFor="ca-pix" obrigatorio>
                  <Input id="ca-pix" maxLength={77} value={f.pix} onChange={(e) => setF({ ...f, pix: e.target.value })} />
                </Campo>
              ) : ["2", "3", "4"].includes(f.pagamento) ? (
                <>
                  <Campo rotulo="Banco (número)" htmlFor="ca-banco" obrigatorio>
                    <Input id="ca-banco" inputMode="numeric" maxLength={3} value={f.banco} onChange={(e) => setF({ ...f, banco: e.target.value })} />
                  </Campo>
                  <Campo rotulo="Agência" htmlFor="ca-ag" obrigatorio>
                    <Input id="ca-ag" maxLength={10} value={f.agencia} onChange={(e) => setF({ ...f, agencia: e.target.value })} />
                  </Campo>
                  <Campo rotulo="Conta" htmlFor="ca-conta" obrigatorio>
                    <Input id="ca-conta" maxLength={20} value={f.conta} onChange={(e) => setF({ ...f, conta: e.target.value })} />
                  </Campo>
                </>
              ) : null}
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={f.aPrazo} onChange={(e) => setF({ ...f, aPrazo: e.target.checked })} /> Frete a prazo
              </label>
              {f.aPrazo ? (
                <Campo rotulo="Vencimento" htmlFor="ca-venc" obrigatorio>
                  <Input id="ca-venc" type="date" min={hoje} value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} className="max-w-xs" />
                </Campo>
              ) : null}
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={f.retornoVazio} onChange={(e) => setF({ ...f, retornoVazio: e.target.checked })} /> O caminhão volta vazio
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={f.altoDesempenho} onChange={(e) => setF({ ...f, altoDesempenho: e.target.checked })} /> Operação de alto desempenho
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variante="fantasma" onClick={aoFechar}>
                Cancelar
              </Button>
              <Button type="button" onClick={gerar} disabled={ocupado}>
                {ocupado ? "Gerando..." : "Gerar o CIOT"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export interface CiotGerado {
  id: string;
  ciot: string | null;
  situacao: string;
  ambiente: string;
  placa: string | null;
  valor_frete: number | null;
  inicio_viagem: string | null;
  created_at: string;
  mensagem: string | null;
}

const SITUACAO: Record<string, { rotulo: string; tom: "sucesso" | "neutro" | "perigo" | "info" }> = {
  gerado: { rotulo: "Aberto", tom: "info" },
  encerrado: { rotulo: "Encerrado", tom: "sucesso" },
  cancelado: { rotulo: "Cancelado", tom: "neutro" },
  rejeitado: { rotulo: "Recusado pela ANTT", tom: "perigo" },
};

/** CIOT gerados direto na ANTT: encerrar quando a viagem terminar; cancelar em até 24 horas do início. */
export function CiotGerados({ empresaId, itens, podeAgir }: { empresaId: string; itens: CiotGerado[]; podeAgir: boolean }) {
  const [motivo, setMotivo] = React.useState("");
  const router = useRouter();
  if (!itens.length) return null;
  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="text-base">CIOT gerados na ANTT</CardTitle>
        <CardDescription>Encerre o CIOT quando a viagem terminar. O cancelamento só é aceito até 24 horas depois do início da viagem.</CardDescription>
      </CardHeader>
      <CardContent className="p-0 sm:p-0">
        <Table>
          <THead>
            <Tr>
              <Th>CIOT</Th>
              <Th>Caminhão</Th>
              <Th className="hidden sm:table-cell">Início</Th>
              <Th className="hidden text-right md:table-cell">Frete</Th>
              <Th>Situação</Th>
              <Th />
            </Tr>
          </THead>
          <TBody>
            {itens.map((c) => (
              <Tr key={c.id}>
                <Td className="numero whitespace-nowrap font-medium">
                  {c.ciot ?? "—"}
                  <span className="block text-xs font-normal text-muted-foreground">
                    {formatarDataHora(c.created_at)}
                    {c.ambiente === "homologacao" ? " · teste" : ""}
                  </span>
                </Td>
                <Td className="numero whitespace-nowrap">{c.placa ? placaFormatada(c.placa) : "—"}</Td>
                <Td className="hidden whitespace-nowrap sm:table-cell">{c.inicio_viagem ? formatarData(c.inicio_viagem) : "—"}</Td>
                <Td className="numero hidden text-right md:table-cell">{c.valor_frete == null ? "—" : formatarMoeda(c.valor_frete)}</Td>
                <Td>
                  <Badge variante={SITUACAO[c.situacao]?.tom ?? "neutro"}>{SITUACAO[c.situacao]?.rotulo ?? c.situacao}</Badge>
                  {c.mensagem ? <span className="mt-1 block max-w-xs text-xs text-muted-foreground">{c.mensagem}</span> : null}
                </Td>
                <Td className="text-right">
                  {podeAgir && c.situacao === "gerado" ? (
                    <div className="flex flex-wrap justify-end gap-2">
                      <BotaoAcao tamanho="sm" variante="contorno" acao={() => encerrarCiotAntt(empresaId, c.id)} confirmar={{ titulo: `Encerrar o CIOT ${c.ciot}?`, descricao: "Confirma que a viagem foi feita. Depois de encerrado, não dá para cancelar.", textoConfirmar: "Encerrar" }}>
                        Encerrar
                      </BotaoAcao>
                      <Confirmacao
                        gatilho={
                          <Button tamanho="sm" variante="fantasma">
                            Cancelar
                          </Button>
                        }
                        titulo={`Cancelar o CIOT ${c.ciot}?`}
                        descricao="A ANTT só aceita até 24 horas depois do início da viagem."
                        textoConfirmar="Cancelar o CIOT"
                        variante="perigo"
                        aoConfirmar={async () => {
                          const r = await cancelarCiotAntt(empresaId, c.id, motivo);
                          if (!r.ok) {
                            toast.error(r.mensagem ?? "Não foi possível cancelar.");
                            return false;
                          }
                          toast.success(r.mensagem ?? "CIOT cancelado.");
                          setMotivo("");
                          router.refresh();
                        }}
                      >
                        <Campo rotulo="Motivo" htmlFor={`cm-${c.id}`} obrigatorio>
                          <Textarea id={`cm-${c.id}`} rows={2} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                        </Campo>
                      </Confirmacao>
                    </div>
                  ) : null}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </CardContent>
    </Card>
  );
}
