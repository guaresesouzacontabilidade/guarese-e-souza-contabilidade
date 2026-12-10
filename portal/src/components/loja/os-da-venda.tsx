"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Loader2, Plus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Alerta } from "@/components/ui/feedback";
import { QuadroOsVenda, IconeOsVenda, type EstadoOsVenda } from "@/components/os/quadro-os-venda";
import { gerarOsDaVenda } from "@/lib/os/acoes-venda";
import { problemaOsDaVenda, type OsVendaConfig } from "@/lib/os/venda-regras";
import { ETAPA, type EtapaOs } from "@/lib/os/rotulos";
import { formatarDuracao, minutosEntre } from "@/lib/os/tempos-venda";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarDataHora } from "@/lib/formatos";

/** OS da venda como o banco devolve (os_da_venda). */
export interface OsDaVendaResumo {
  id: string;
  numero: number;
  etapa: string;
  pausada: boolean;
  entrega_forma: string | null;
  entrega_endereco: string | null;
  aberta_em: string;
  pronta_em: string | null;
  entregue_em: string | null;
  prazo: string | null;
  retirado_por: string | null;
  responsavel: string | null;
  valor_total: number;
  valor_recebido: number;
  valor_a_receber: number;
  servicos: { descricao: string; quantidade: number; unidade: string; valor: number }[];
}

/**
 * Cartão "Ordem de serviço" da página da venda (logo abaixo dos itens): a OS
 * com a forma de entrega e os três horários do indicador, ou o botão para
 * gerar a OS quando a venda ainda não tem.
 */
export function CartaoOsDaVenda({
  empresaId,
  vendaId,
  os,
  config,
  podeGerar,
  podeAbrirOs,
  iniciadaEm,
  finalizadaEm,
  enderecoVenda,
}: {
  empresaId: string;
  vendaId: string;
  os: OsDaVendaResumo | null;
  config: OsVendaConfig | null;
  podeGerar: boolean;
  podeAbrirOs: boolean;
  iniciadaEm: string | null;
  finalizadaEm: string;
  enderecoVenda: string | null;
}) {
  const [gerando, setGerando] = React.useState(false);
  if (!os && !(podeGerar && config)) return null;
  return (
    <Card data-testid="cartao-os-venda">
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <IconeOsVenda className="size-5" aria-hidden /> {os ? `Ordem de serviço nº ${os.numero}` : "Ordem de serviço"}
        </CardTitle>
        {os ? (
          <div className="flex items-center gap-2">
            {os.pausada ? <Badge variante="alerta">pausada</Badge> : null}
            <Badge variante={ETAPA[os.etapa as EtapaOs]?.variante ?? "neutro"}>{ETAPA[os.etapa as EtapaOs]?.rotulo ?? os.etapa}</Badge>
          </div>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {os ? (
          <ResumoOs os={os} iniciadaEm={iniciadaEm} finalizadaEm={finalizadaEm} />
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground">
              {config?.obrigatoria ? "Esta venda ainda não tem OS. Gere agora para a equipe separar e entregar." : "Esta venda não tem OS. Gere uma para entrega, marcenaria ou auxiliar."}
            </p>
            <Button onClick={() => setGerando(true)}>
              <Plus /> Gerar OS desta venda
            </Button>
          </div>
        )}
        {os && podeAbrirOs ? (
          <div className="flex justify-end">
            <Button asChild variante="contorno" tamanho="sm">
              <Link href={`/e/${empresaId}/os/${os.id}`}>
                <ExternalLink /> Abrir a OS
              </Link>
            </Button>
          </div>
        ) : null}
      </CardContent>
      {config && !os ? (
        <GerarOs aberto={gerando} aoFechar={() => setGerando(false)} empresaId={empresaId} vendaId={vendaId} config={config} enderecoVenda={enderecoVenda} />
      ) : null}
    </Card>
  );
}

function ResumoOs({ os, iniciadaEm, finalizadaEm }: { os: OsDaVendaResumo; iniciadaEm: string | null; finalizadaEm: string }) {
  const falta = Math.max(0, Number(os.valor_total) - Number(os.valor_recebido) - Number(os.valor_a_receber));
  const marcos = [
    { rotulo: "Início da venda", quando: iniciadaEm, dica: iniciadaEm ? null : "não registrado" },
    { rotulo: "Venda finalizada (OS gerada)", quando: finalizadaEm, dica: null },
    {
      rotulo: "OS finalizada",
      quando: os.etapa === "entregue" ? os.entregue_em : null,
      dica: os.etapa === "entregue" ? null : os.etapa === "cancelada" ? "cancelada" : `em andamento (${ETAPA[os.etapa as EtapaOs]?.rotulo ?? os.etapa})`,
    },
  ];
  const atendimento = minutosEntre(iniciadaEm, finalizadaEm);
  const entrega = os.etapa === "entregue" ? minutosEntre(finalizadaEm, os.entregue_em) : null;
  const completo = os.etapa === "entregue" ? minutosEntre(iniciadaEm ?? finalizadaEm, os.entregue_em) : null;
  return (
    <>
      <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Forma de entrega</dt>
          <dd className="font-medium">{os.entrega_forma ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Responsável</dt>
          <dd className="font-medium">{os.responsavel ?? "A definir"}</dd>
        </div>
        {os.entrega_endereco ? (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Endereço de entrega</dt>
            <dd className="font-medium">{os.entrega_endereco}</dd>
          </div>
        ) : null}
        {os.etapa === "entregue" && os.retirado_por ? (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Recebido por</dt>
            <dd className="font-medium">{os.retirado_por}</dd>
          </div>
        ) : null}
      </dl>

      <ol className="grid gap-2 sm:grid-cols-3" aria-label="Horários da venda e da OS">
        {marcos.map((m, i) => (
          <li key={m.rotulo} className="rounded-lg border border-border p-2.5">
            <p className="text-xs text-muted-foreground">
              {i + 1}. {m.rotulo}
            </p>
            <p className="font-semibold numero">{m.quando ? formatarDataHora(m.quando) : "—"}</p>
            {m.dica ? <p className="text-xs text-muted-foreground">{m.dica}</p> : null}
          </li>
        ))}
      </ol>
      <p className="text-muted-foreground">
        Atendimento: <span className="font-medium text-foreground">{formatarDuracao(atendimento)}</span> · Até a entrega:{" "}
        <span className="font-medium text-foreground">{formatarDuracao(entrega)}</span> · Processo completo:{" "}
        <span className="font-medium text-foreground">{formatarDuracao(completo)}</span>
      </p>

      {os.servicos.length ? (
        <div className="space-y-1">
          <p className="font-medium">Serviços da OS</p>
          <ul className="space-y-0.5">
            {os.servicos.map((s, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span>
                  {s.descricao} <span className="text-muted-foreground">({String(s.quantidade).replace(".", ",")} {s.unidade})</span>
                </span>
                <span className="numero">{formatarMoeda(s.valor)}</span>
              </li>
            ))}
          </ul>
          {falta > 0 ? (
            <Alerta tom="alerta" className="mt-2">
              Falta receber {formatarMoeda(falta)} dos serviços. O recebimento é feito pela OS.
            </Alerta>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function GerarOs({
  aberto,
  aoFechar,
  empresaId,
  vendaId,
  config,
  enderecoVenda,
}: {
  aberto: boolean;
  aoFechar: () => void;
  empresaId: string;
  vendaId: string;
  config: OsVendaConfig;
  enderecoVenda: string | null;
}) {
  const router = useRouter();
  const [estado, setEstado] = React.useState<EstadoOsVenda>({ gerar: true, entrega_forma_id: "", observacoes: "", itens: [] });
  const [endereco, setEndereco] = React.useState(enderecoVenda ?? "");
  const [enviando, setEnviando] = React.useState(false);

  async function gerar() {
    const dados = { ...estado, entrega_endereco: endereco };
    const falta = problemaOsDaVenda(config.formas, dados);
    if (falta) return toast.error(falta);
    setEnviando(true);
    const r = await gerarOsDaVenda(empresaId, vendaId, dados);
    setEnviando(false);
    if (!r.ok) return toast.error(r.mensagem ?? "Não foi possível gerar a OS.");
    toast.success(r.mensagem);
    aoFechar();
    router.refresh();
  }

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent titulo="Gerar OS desta venda" descricao="Escolha como a mercadoria sai e, se tiver, os serviços (marcenaria, auxiliar). Os produtos já estão na venda.">
        <QuadroOsVenda config={{ ...config, obrigatoria: true }} valor={estado} aoMudar={setEstado} endereco={endereco} aoMudarEndereco={setEndereco} prefixo="gerar-os" />
        <div className="mt-4 flex justify-end gap-2">
          <Button variante="contorno" onClick={aoFechar}>
            Voltar
          </Button>
          <Button onClick={gerar} disabled={enviando}>
            {enviando ? <Loader2 className="animate-spin" /> : <Plus />} Gerar OS
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
