import { Alerta } from "@/components/ui/feedback";
import { formatarData } from "@/lib/formatos";

export interface ContaComSaldoInicial {
  id: string;
  nome: string;
  saldo_inicial_data?: string | null;
}

/** O pagamento (ou recebimento) desta data fica dentro do saldo inicial da conta e não muda o saldo? */
export function antesDoSaldoInicial(data: string | null | undefined, conta: ContaComSaldoInicial | null | undefined): boolean {
  return Boolean(data && conta?.saldo_inicial_data && /^\d{4}-\d{2}-\d{2}$/.test(data) && data <= conta.saldo_inicial_data);
}

/**
 * Aviso para quem registra um pagamento ou recebimento com data até a data do
 * saldo inicial da conta: o saldo inicial é o do fim daquele dia, então o
 * movimento não entra no saldo da conta (o caso da conta nova criada com a data
 * de hoje e usada no mesmo dia).
 */
export function AvisoSaldoInicial({ data, conta, className }: { data: string | null | undefined; conta: ContaComSaldoInicial | null | undefined; className?: string }) {
  if (!antesDoSaldoInicial(data, conta)) return null;
  return (
    <Alerta tom="alerta" className={className} titulo="Não vai entrar no saldo da conta">
      A conta {conta!.nome} começa com o saldo do fim do dia {formatarData(conta!.saldo_inicial_data!)}. Pagamentos e recebimentos com data até esse dia ficam dentro
      desse saldo e não mudam o saldo da conta. Use uma data depois dessa ou mude a data do saldo inicial da conta para o dia anterior (Caixa e bancos → lápis da
      conta).
    </Alerta>
  );
}
