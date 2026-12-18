"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, PackageCheck, ShieldCheck, Undo2, Wallet, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Alerta } from "@/components/ui/feedback";
import { Campo, Input, Select, Textarea } from "@/components/ui/form";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarData } from "@/lib/formatos";
import { formatarQuantidade, un } from "@/lib/gestao/rotulos";
import type { ResultadoAcao } from "@/lib/acoes";

/** Um pagamento da venda: o que já entrou (volta ao cliente) e o que está em aberto (a prazo, é cancelado). */
export interface PagamentoParaDevolver {
  id: string;
  /** Nome da forma como aparece na venda (ex.: "Dinheiro", "Cartão de crédito 3x", "A prazo 2x"). */
  nome: string;
  dinheiro: boolean;
  cartao: boolean;
  /** Já entrou (pago na hora ou parcela recebida): precisa devolver. */
  recebido: number;
  /** Parcelas a prazo ainda em aberto: são canceladas, sem devolução. */
  emAberto: number;
  /** Conta onde o valor entrou (sugerida para a devolução). */
  contaId: string | null;
}

export interface DevolucaoEscolhida {
  pagamento_id: string;
  modo: "caixa" | "conta";
  conta_id: string | null;
}

type Modo = DevolucaoEscolhida["modo"];

/**
 * Cancelamento de uma venda cujo caixa já foi fechado. O fechamento daquele
 * dia fica como foi conferido: hoje os produtos voltam ao estoque, as parcelas
 * em aberto são canceladas e a devolução ao cliente entra no Financeiro (e, em
 * dinheiro, sai do caixa aberto agora). Precisa da senha de quem autoriza.
 */
export function CancelarVendaFechada({
  numero,
  caixa,
  hoje,
  itens,
  pagamentos,
  contas,
  caixaAberto,
  autorizadores,
  acao,
  abertoInicial = false,
}: {
  numero: number;
  caixa: { nome: string; data: string };
  hoje: string;
  itens: { descricao: string; quantidade: number; unidade: string; estoque: boolean }[];
  pagamentos: PagamentoParaDevolver[];
  contas: { id: string; nome: string }[];
  /** Caixa aberto agora por quem está usando (para devolver em dinheiro). */
  caixaAberto: { nome: string } | null;
  autorizadores: { id: string; nome: string }[];
  acao: (motivo: string, quem: string, senha: string, devolucoes: DevolucaoEscolhida[]) => Promise<ResultadoAcao>;
  abertoInicial?: boolean;
}) {
  const router = useRouter();
  const [aberto, setAberto] = React.useState(abertoInicial);
  const [motivo, setMotivo] = React.useState("");
  const [quem, setQuem] = React.useState(autorizadores.length === 1 ? autorizadores[0].id : "");
  const [senha, setSenha] = React.useState("");
  const [erro, setErro] = React.useState<string | null>(null);
  const [pendente, iniciar] = React.useTransition();
  const aDevolver = pagamentos.filter((p) => p.recebido > 0);
  const [escolhas, setEscolhas] = React.useState<Record<string, { modo: Modo; conta: string }>>(() =>
    Object.fromEntries(
      aDevolver.map((p) => [p.id, { modo: p.dinheiro && caixaAberto ? "caixa" : "conta", conta: p.contaId && contas.some((c) => c.id === p.contaId) ? p.contaId : "" }]),
    ),
  );
  const mudar = (id: string, m: Partial<{ modo: Modo; conta: string }>) => setEscolhas((e) => ({ ...e, [id]: { ...e[id], ...m } }));
  const totalDevolver = aDevolver.reduce((s, p) => s + p.recebido, 0);
  const totalCancelado = pagamentos.reduce((s, p) => s + p.emAberto, 0);
  const comEstoque = itens.filter((i) => i.estoque);

  function confirmar() {
    setErro(null);
    if (motivo.trim().length < 3) return setErro("Explique o motivo do cancelamento.");
    const faltaConta = aDevolver.find((p) => escolhas[p.id]?.modo === "conta" && !escolhas[p.id]?.conta);
    if (faltaConta) return setErro(`Escolha de qual conta sai a devolução de ${faltaConta.nome}.`);
    if (!quem) return setErro("Escolha quem autoriza.");
    if (!senha) return setErro("Digite a senha de quem autoriza.");
    iniciar(async () => {
      const r = await acao(
        motivo,
        quem,
        senha,
        aDevolver.map((p) => ({ pagamento_id: p.id, modo: escolhas[p.id].modo, conta_id: escolhas[p.id].modo === "conta" ? escolhas[p.id].conta : null })),
      );
      setSenha("");
      if (!r.ok) return setErro(r.mensagem ?? "Não foi possível cancelar.");
      toast.success(r.mensagem ?? "Venda cancelada. O estoque voltou e a devolução foi registrada.");
      setAberto(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button variante="contorno" onClick={() => setAberto(true)}>
        <XCircle /> Cancelar venda
      </Button>
      <Dialog
        open={aberto}
        onOpenChange={(a) => {
          setAberto(a);
          if (!a) setSenha("");
        }}
      >
        <DialogContent largura="lg" titulo={`Cancelar a venda nº ${numero}?`} descricao="O caixa desta venda já foi fechado. Precisa da senha de quem pode autorizar.">
          <div className="space-y-4">
            <Alerta tom="info" titulo={`O fechamento do ${caixa.nome} de ${formatarData(caixa.data)} não muda`}>
              O caixa daquele dia continua como foi conferido. O cancelamento e a devolução entram com a data de hoje ({formatarData(hoje)}).
            </Alerta>

            <section className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <PackageCheck className="size-4 text-primary" /> Voltam para o estoque
              </h3>
              {comEstoque.length ? (
                <ul className="rounded-xl border border-border px-3 py-2 text-sm">
                  {comEstoque.map((i, n) => (
                    <li key={n} className="flex justify-between gap-3 py-0.5">
                      <span className="min-w-0 truncate">{i.descricao}</span>
                      <span className="numero shrink-0 text-muted-foreground">
                        {formatarQuantidade(i.quantidade)} {un(i.unidade)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Nenhum produto desta venda controla estoque.</p>
              )}
            </section>

            <section className="space-y-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                <Undo2 className="size-4 text-primary" /> Devolução ao cliente
              </h3>
              {aDevolver.length ? (
                <ul className="space-y-2">
                  {aDevolver.map((p) => {
                    const e = escolhas[p.id];
                    return (
                      <li key={p.id} className="rounded-xl border border-border p-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-medium">{p.nome}</span>
                          <span className="numero font-semibold">{formatarMoeda(p.recebido)}</span>
                        </div>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          <Campo rotulo="Como devolve" htmlFor={`dev-modo-${p.id}`}>
                            <Select id={`dev-modo-${p.id}`} value={e.modo} onChange={(ev) => mudar(p.id, { modo: ev.target.value as Modo })}>
                              <option value="caixa" disabled={!caixaAberto}>
                                {caixaAberto ? `Dinheiro do ${caixaAberto.nome}` : "Dinheiro (abra o caixa)"}
                              </option>
                              <option value="conta">{p.cartao ? "Estorno no cartão" : "PIX ou transferência"}</option>
                            </Select>
                          </Campo>
                          {e.modo === "conta" ? (
                            <Campo rotulo="Sai da conta" htmlFor={`dev-conta-${p.id}`}>
                              <Select id={`dev-conta-${p.id}`} value={e.conta} onChange={(ev) => mudar(p.id, { conta: ev.target.value })}>
                                <option value="">Escolha a conta…</option>
                                {contas.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.nome}
                                  </option>
                                ))}
                              </Select>
                            </Campo>
                          ) : (
                            <p className="self-end pb-2 text-xs text-muted-foreground">Entra como saída no caixa de hoje e conta no fechamento dele.</p>
                          )}
                        </div>
                        {p.cartao && e.modo === "conta" ? (
                          <p className="mt-2 text-xs text-muted-foreground">O estorno para o cliente é feito na própria maquininha; aqui o portal só registra.</p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Nada foi recebido desta venda: não há dinheiro para devolver.</p>
              )}
              {totalCancelado > 0 ? (
                <p className="rounded-lg bg-muted px-3 py-2 text-sm">
                  Parcelas a prazo em aberto: <strong className="numero">{formatarMoeda(totalCancelado)}</strong> são canceladas nas contas a receber (nada a devolver).
                </p>
              ) : null}
              <div className="flex items-center justify-between rounded-lg bg-muted px-3 py-2 text-sm">
                <span className="flex items-center gap-1.5">
                  <Wallet className="size-4" /> Total devolvido ao cliente
                </span>
                <strong className="numero">{formatarMoeda(totalDevolver)}</strong>
              </div>
              <p className="text-xs text-muted-foreground">
                No Financeiro, a devolução entra hoje na conta “Devoluções e cancelamentos de vendas”, que reduz a receita no DRE. O recebimento do dia da venda
                continua lá, igual ao que foi conferido.
              </p>
            </section>

            <Campo rotulo="Motivo" htmlFor="motivo-cancelamento-fechada" obrigatorio>
              <Textarea id="motivo-cancelamento-fechada" rows={2} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            </Campo>
            {autorizadores.length ? (
              <div className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-2">
                <p className="flex items-center gap-1.5 text-sm font-medium sm:col-span-2">
                  <ShieldCheck className="size-4 text-primary" /> Autorização
                </p>
                <Campo rotulo="Quem autoriza" htmlFor="cancelar-fechada-quem" obrigatorio>
                  <Select id="cancelar-fechada-quem" value={quem} onChange={(e) => setQuem(e.target.value)}>
                    <option value="">Escolha o nome…</option>
                    {autorizadores.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nome}
                      </option>
                    ))}
                  </Select>
                </Campo>
                <Campo rotulo="Senha" htmlFor="cancelar-fechada-senha" obrigatorio ajuda="A mesma senha que essa pessoa usa para entrar no portal.">
                  <Input id="cancelar-fechada-senha" type="password" autoComplete="off" value={senha} onChange={(e) => setSenha(e.target.value)} />
                </Campo>
              </div>
            ) : (
              <p className="rounded-lg bg-alerta-bg px-3 py-2 text-sm text-alerta-fg">
                Ninguém desta empresa tem a permissão “Cancelar vendas e orçamentos”. O dono da empresa pode liberar em Acessos.
              </p>
            )}
            {erro ? (
              <p role="alert" className="rounded-lg bg-perigo-bg px-3 py-2 text-sm text-perigo-fg">
                {erro}
              </p>
            ) : null}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variante="fantasma" onClick={() => setAberto(false)}>
                Voltar
              </Button>
              <Button variante="perigo" onClick={confirmar} disabled={pendente || !autorizadores.length}>
                {pendente ? <Loader2 className="animate-spin" /> : <XCircle />} Cancelar venda e registrar a devolução
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
