import Link from "next/link";
import { Truck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatarQuantidade, un } from "@/lib/gestao/rotulos";

export interface ItemDaVendaOs {
  codigo: string | null;
  descricao: string;
  unidade: string | null;
  pecas: number | string | null;
  comprimento_m: number | string | null;
  quantidade: number | string;
}

/** Na OS gerada com a venda: como a mercadoria sai e os itens para separar e entregar. */
export function ItensDaVendaOs({
  empresaId,
  vendaId,
  vendaNumero,
  forma,
  endereco,
  itens,
  linkVenda,
}: {
  empresaId: string;
  vendaId: string | null;
  vendaNumero: number | null;
  forma: string | null;
  endereco: string | null;
  itens: ItemDaVendaOs[];
  linkVenda: boolean;
}) {
  return (
    <Card data-testid="os-itens-venda">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2">
          <Truck className="size-5" aria-hidden /> Venda nº {vendaNumero}: separar e entregar
        </CardTitle>
        {linkVenda && vendaId ? (
          <Link href={`/e/${empresaId}/loja/vendas/${vendaId}`} className="text-sm text-primary hover:underline">
            Ver a venda
          </Link>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Forma de entrega</dt>
            <dd className="font-medium">{forma ?? "—"}</dd>
          </div>
          {endereco ? (
            <div>
              <dt className="text-muted-foreground">Endereço</dt>
              <dd className="font-medium">{endereco}</dd>
            </div>
          ) : null}
        </dl>
        {itens.length ? (
          <Table>
            <THead>
              <Tr>
                <Th>Item</Th>
                <Th className="text-right">Quantidade</Th>
              </Tr>
            </THead>
            <TBody>
              {itens.map((i, n) => (
                <Tr key={n}>
                  <Td>
                    {i.descricao}
                    {i.codigo ? <span className="block text-xs text-muted-foreground">{i.codigo}</span> : null}
                  </Td>
                  <Td className="text-right numero">
                    {i.pecas ? `${formatarQuantidade(i.pecas, 3)} pç${i.comprimento_m ? ` × ${formatarQuantidade(i.comprimento_m, 3)} m` : ""} · ` : ""}
                    {formatarQuantidade(i.quantidade)} {un(i.unidade)}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <p className="text-muted-foreground">Os itens da venda não estão disponíveis.</p>
        )}
      </CardContent>
    </Card>
  );
}
