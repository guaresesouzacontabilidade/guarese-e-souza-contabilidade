import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EstimativaGuia } from "./estimativa";
import { FormGerarDasSerpro, FormTrocarGuia } from "./acoes-guia";
import type { Estimativa } from "@/lib/guias/atualizacao";
import { formatarCompetencia, formatarData } from "@/lib/formatos";
import { formatarMoeda } from "@/lib/dinheiro";

interface GuiaResumo {
  id: string;
  titulo: string;
  competencia: string;
  vencimento: string | null;
  valor: number | null;
}

/**
 * Solicitação de guia atualizada: a guia vencida, a estimativa e, para o
 * escritório, como resolver — gerar o DAS pelo Serpro (quando ligado) ou
 * escolher a guia nova já publicada.
 */
export function GuiaDaSolicitacao({
  base,
  empresaId,
  guia,
  nova,
  estimativa,
  equipe,
  emAberto,
  hoje,
  serpro,
  opcoes,
}: {
  base: string;
  empresaId: string;
  guia: GuiaResumo;
  nova: GuiaResumo | null;
  estimativa: Estimativa | null;
  equipe: boolean;
  emAberto: boolean;
  hoje: string;
  serpro: { ativo: boolean; motivo: string | null; das: boolean };
  opcoes: { id: string; rotulo: string }[];
}) {
  return (
    <Card data-testid="guia-da-solicitacao">
      <CardHeader>
        <CardTitle>Guia a atualizar</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1 text-sm">
          <Link href={`${base}/documentos/${guia.id}`} className="font-medium hover:underline">
            {guia.titulo}
          </Link>
          <p className="text-xs text-muted-foreground">
            Competência {formatarCompetencia(guia.competencia)} · venceu em {formatarData(guia.vencimento)} · {guia.valor != null ? formatarMoeda(guia.valor) : "valor não informado"}
          </p>
        </div>
        {nova ? (
          <div className="space-y-2 rounded-lg border border-sucesso/40 bg-sucesso-bg/40 p-3 text-sm">
            <p className="flex flex-wrap items-center gap-2 font-medium">
              <Badge variante="sucesso">Guia nova publicada</Badge> {nova.titulo}
            </p>
            <p className="text-xs text-muted-foreground">
              Vence em {formatarData(nova.vencimento)} · {nova.valor != null ? formatarMoeda(nova.valor) : "valor no arquivo"}
            </p>
            <Button asChild tamanho="sm">
              <Link href={`${base}/documentos/${nova.id}`}>Abrir a guia nova</Link>
            </Button>
          </div>
        ) : estimativa ? (
          <EstimativaGuia estimativa={estimativa} />
        ) : null}

        {equipe && emAberto && !nova ? (
          <div className="space-y-4 border-t border-border pt-4">
            <p className="text-sm font-medium">Resolver</p>
            {serpro.das ? (
              serpro.ativo ? (
                <FormGerarDasSerpro empresaId={empresaId} guiaAntigaId={guia.id} hoje={hoje} />
              ) : (
                <p className="text-xs text-muted-foreground">
                  <Badge>Desconectado</Badge> Emissão automática do DAS: {serpro.motivo} O administrador liga em Configurações → Integrações.
                </p>
              )
            ) : (
              <p className="text-xs text-muted-foreground">Esta guia não é DAS: emita a guia atualizada no sistema oficial (Sicalc, FGTS Digital, SEFAZ ou prefeitura).</p>
            )}
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">
                Emitiu fora do portal?{" "}
                <Link href={`${base}/documentos/publicar?categoria=esc_guia`} className="text-primary underline-offset-2 hover:underline">
                  Publique a guia nova
                </Link>{" "}
                e escolha abaixo. A vencida sai da agenda do cliente, a solicitação é concluída e o cliente é avisado.
              </p>
              <FormTrocarGuia empresaId={empresaId} guiaAntigaId={guia.id} opcoes={opcoes} />
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
