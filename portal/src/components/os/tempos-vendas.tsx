import { Download } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatarDuracao, resumoTempos, rotuloNoPrazo, type GrupoTempos, type LinhaTempoVenda } from "@/lib/os/tempos-venda";

/**
 * Relatório: vendas com OS, do início da venda à entrega (o indicador do
 * processo completo), por forma de entrega e por vendedor.
 */
export function TemposDasVendas({ empresaId, linhas, inicio, fim }: { empresaId: string; linhas: LinhaTempoVenda[]; inicio: string; fim: string }) {
  const r = resumoTempos(linhas);
  return (
    <Card data-testid="os-tempos-vendas">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
        <div className="space-y-1.5">
          <CardTitle>Vendas com OS: do início da venda à entrega</CardTitle>
          <CardDescription>Início da venda (primeiro item no caixa) → venda finalizada (OS gerada) → OS finalizada (entregue).</CardDescription>
        </div>
        {linhas.length ? (
          <Button asChild variante="contorno" tamanho="sm">
            <a href={`/api/os/${empresaId}/tempos-vendas?inicio=${inicio}&fim=${fim}`}>
              <Download /> Baixar Excel
            </a>
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {linhas.length ? (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Bloco rotulo="Vendas com OS" valor={String(r.vendas)} detalhe={`${r.entregues} entregue(s) · ${r.emAberto} em aberto`} />
              <Bloco rotulo="Atendimento" valor={formatarDuracao(r.atendimento.media)} detalhe="início → venda finalizada" />
              <Bloco rotulo="Até a entrega" valor={formatarDuracao(r.entrega.media)} detalhe={`maior: ${formatarDuracao(r.entrega.maior)}`} />
              <Bloco rotulo="Processo completo" valor={formatarDuracao(r.completo.media)} detalhe={`maior: ${formatarDuracao(r.completo.maior)}`} />
              <Bloco rotulo="Dentro da meta" valor={r.comMeta ? `${Math.round((r.noPrazo / r.comMeta) * 100)}%` : "—"} detalhe={rotuloNoPrazo(r.noPrazo, r.comMeta)} />
            </div>
            <TabelaGrupos titulo="Forma de entrega" grupos={r.porForma} />
            <TabelaGrupos titulo="Vendedor" grupos={r.porVendedor} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhuma venda com OS no período. A OS da venda é gerada no caixa (quadro “Ordem de serviço”) ou na página da venda.</p>
        )}
      </CardContent>
    </Card>
  );
}

function Bloco({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe: string }) {
  return (
    <div className="rounded-xl bg-muted/50 p-3">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <p className="font-titulo text-xl font-bold numero">{valor}</p>
      <p className="text-xs text-muted-foreground">{detalhe}</p>
    </div>
  );
}

function TabelaGrupos({ titulo, grupos }: { titulo: string; grupos: GrupoTempos[] }) {
  return (
    <Table>
      <THead>
        <Tr>
          <Th>{titulo}</Th>
          <Th className="text-right">Vendas</Th>
          <Th className="text-right">Entregues</Th>
          <Th className="text-right">Média até a entrega</Th>
          <Th className="text-right">Processo completo</Th>
          <Th className="text-right">Meta</Th>
          <Th className="text-right">Dentro da meta</Th>
        </Tr>
      </THead>
      <TBody>
        {grupos.map((g) => (
          <Tr key={g.nome}>
            <Td className="font-medium">{g.nome}</Td>
            <Td className="text-right">{g.vendas}</Td>
            <Td className="text-right">{g.entregues}</Td>
            <Td className="text-right">{formatarDuracao(g.entrega.media)}</Td>
            <Td className="text-right">{formatarDuracao(g.completo.media)}</Td>
            <Td className="text-right">{g.meta ? formatarDuracao(g.meta) : "—"}</Td>
            <Td className="text-right">{rotuloNoPrazo(g.noPrazo, g.comMeta)}</Td>
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}
