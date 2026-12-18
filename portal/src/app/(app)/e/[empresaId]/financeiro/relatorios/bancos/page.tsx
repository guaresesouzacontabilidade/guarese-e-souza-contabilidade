import type { Metadata } from "next";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Alerta } from "@/components/ui/feedback";
import { Card, CardContent } from "@/components/ui/card";
import { EscolhaRelatorio } from "@/components/relatorios/escolha-relatorio";
import { ORDEM_RELATORIOS_BANCO, RELATORIOS_BANCO } from "@/lib/relatorios/bancos";
import { hojeISO } from "@/lib/competencia";

export const metadata: Metadata = { title: "Relatórios de bancos e conciliação" };

/** Contas que recebem extrato do banco (tudo menos o caixa em dinheiro). */
const COM_EXTRATO = new Set(["conta_corrente", "poupanca", "investimento", "cartao_credito", "adquirente", "outra"]);

export default async function RelatoriosBancosPagina({ params, searchParams }: PageProps<"/e/[empresaId]/financeiro/relatorios/bancos">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoEmpresa(empresaId);
  if (!ctx.pode("financeiro.ver")) {
    return (
      <>
        <CabecalhoPagina titulo="Relatórios de bancos e conciliação" />
        <Alerta tom="info">Seu acesso não inclui o financeiro desta empresa.</Alerta>
      </>
    );
  }
  const { data: contas } = await ctx.supabase.from("contas_financeiras").select("id, nome, tipo, ativa").eq("empresa_id", empresaId).order("ativa", { ascending: false }).order("nome");
  const um = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  return (
    <>
      <CabecalhoPagina
        titulo="Relatórios de bancos e conciliação"
        descricao="Escolha o relatório, a conta e o período. O PDF abre pronto para imprimir; o Excel baixa com os filtros nas colunas para analisar."
      />
      <Card>
        <CardContent className="pt-5">
          <EscolhaRelatorio
            endpoint="/api/financeiro/bancos"
            empresaId={empresaId}
            relatorios={ORDEM_RELATORIOS_BANCO.map((t) => {
              const r = RELATORIOS_BANCO[t];
              return { tipo: t, titulo: r.titulo, descricao: r.descricao, selecao: r.conta, periodo: r.periodo };
            })}
            selecao={{
              parametro: "conta",
              rotulo: "Conta",
              todos: "Todas as contas",
              escolher: "Escolha a conta do banco…",
              falta: "Escolha a conta.",
              opcoes: (contas ?? []).map((c) => ({ id: c.id, nome: `${c.nome}${c.ativa ? "" : " (inativa)"}`, paraObrigatoria: COM_EXTRATO.has(c.tipo) })),
            }}
            inicial={{ relatorio: um(sp.relatorio), selecao: um(sp.conta) }}
            hoje={hojeISO()}
          />
        </CardContent>
      </Card>
    </>
  );
}
