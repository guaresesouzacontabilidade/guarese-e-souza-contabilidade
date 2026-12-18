import Link from "next/link";
import { redirect } from "next/navigation";
import { FileDown, FileSpreadsheet, ListTree, SlidersHorizontal, X } from "lucide-react";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina, urlCom } from "@/components/ui/pagina";
import { Alerta, EstadoVazio } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";
import { SeletorPeriodo } from "@/components/relatorios/seletor-periodo";
import { TabelaDre } from "@/components/relatorios/tabelas";
import { carregarDre } from "@/lib/relatorios/dados";
import { lerPeriodo, opcoesPeriodo } from "@/lib/relatorios/periodo";
import { parametro } from "@/lib/busca";
import { hojeISO } from "@/lib/competencia";
import { dec, formatarMoeda } from "@/lib/dinheiro";
import { formatarData } from "@/lib/formatos";
import { FORMAS_DRE, type RegimeDre } from "@/lib/relatorios/dre";
import { cn } from "@/lib/utils";

const UUID = /^[0-9a-f-]{36}$/i;

export async function ConteudoDre({ empresaId, sp, base: baseTela }: { empresaId: string; sp: Record<string, string | string[] | undefined>; base?: string }) {
  const ctx = await obterContextoEmpresa(empresaId);
  if (!ctx.pode("financeiro.ver")) redirect(`/e/${empresaId}/relatorios/publicados`);
  const hoje = hojeISO();
  const periodo = lerPeriodo(parametro(sp, "periodo"), hoje);
  const centro = UUID.test(parametro(sp, "centro")) ? parametro(sp, "centro") : "";
  const projeto = UUID.test(parametro(sp, "projeto")) ? parametro(sp, "projeto") : "";
  const detalhe = parametro(sp, "detalhe");
  // Regime de caixa é o padrão; a competência fica disponível só para a equipe do escritório
  const regime: RegimeDre = ctx.equipe && parametro(sp, "regime") === "competencia" ? "competencia" : "caixa";
  const caixa = regime === "caixa";

  const [dre, { data: centros }, { data: projetos }] = await Promise.all([
    carregarDre(ctx.supabase, empresaId, periodo.inicio, periodo.fim, { centro, projeto }, { modelo: true, regime, antigas: caixa }),
    ctx.supabase.from("centros_custo").select("id, nome").eq("empresa_id", empresaId).eq("ativo", true).order("nome"),
    ctx.supabase.from("projetos").select("id, nome").eq("empresa_id", empresaId).eq("ativo", true).order("nome"),
  ]);
  const baseEdicao = `/e/${empresaId}/relatorios/dre`;
  const base = baseTela ?? baseEdicao;
  const linhaDetalhe = detalhe ? dre.linhas.find((l) => l.chave === detalhe && l.tipo !== "total") : null;
  const filtroLinha = linhaDetalhe
    ? {
        p_empresa_id: empresaId,
        p_inicio: periodo.inicio,
        p_fim: periodo.fim,
        p_tipos: linhaDetalhe.tipos ?? [],
        p_categoria_id: linhaDetalhe.categoria_id ?? undefined,
        p_centro_custo_id: centro || undefined,
        p_categorias: linhaDetalhe.categoria_id ? undefined : linhaDetalhe.categoria_ids,
      }
    : null;
  const composicao = !filtroLinha
    ? null
    : caixa
      ? await ctx.supabase.rpc("relatorio_dre_composicao_caixa", { ...filtroLinha, p_projeto_id: projeto || undefined, p_forma: linhaDetalhe?.forma })
      : await ctx.supabase.rpc("relatorio_dre_composicao", filtroLinha);
  const itensComposicao = (composicao?.data ?? []) as {
    origem: string;
    lancamento_id: string | null;
    baixa_id: string | null;
    ajuste_id: string | null;
    data: string;
    descricao: string;
    contraparte: string | null;
    categoria_nome: string;
    valor: number;
    forma?: string | null;
    antiga?: boolean | null;
  }[];
  const comForma = itensComposicao.some((c) => c.forma);
  const exportar = (formato: string) =>
    urlCom(
      "/api/relatorios/exportar",
      {},
      { empresa: empresaId, tipo: "dre", periodo: periodo.chave, formato, centro: centro || null, projeto: projeto || null, regime: caixa ? null : "competencia" },
    );
  const vazio = dre.linhas.every((l) => dec(l.total).isZero());

  return (
    <>
      <CabecalhoPagina
        titulo="Resultado do período (DRE)"
        descricao={
          caixa
            ? "Regime de caixa: o que foi recebido e o que foi pago no período, na data do pagamento. Vendas a prazo e contas em aberto só entram quando forem pagas. As receitas aparecem por forma de recebimento. Clique em uma linha para ver o que a compõe."
            : "Competência: receitas, custos e despesas pela data em que a venda ou a despesa aconteceu, não quando foi paga. Clique em uma linha para ver os lançamentos que a compõem."
        }
        acoes={
          <>
            <Button asChild variante="contorno">
              <Link href={`${baseEdicao}/personalizar`}>
                <ListTree /> {dre.personalizado ? "Modelo do DRE" : "Personalizar"}
              </Link>
            </Button>
            <Button asChild variante="contorno">
              <Link href={`${baseEdicao}/ajustes`}>
                <SlidersHorizontal /> Ajustes
              </Link>
            </Button>
            <Button asChild variante="contorno">
              <a href={exportar("pdf")}>
                <FileDown /> PDF
              </a>
            </Button>
            <Button asChild variante="contorno">
              <a href={exportar("xlsx")}>
                <FileSpreadsheet /> Excel
              </a>
            </Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {ctx.equipe ? (
          <nav aria-label="Regime da DRE" className="inline-flex rounded-full bg-muted p-1 text-sm">
            {(
              [
                ["caixa", "Regime de caixa"],
                ["competencia", "Competência"],
              ] as const
            ).map(([valor, rotulo]) => (
              <Link
                key={valor}
                href={urlCom(base, sp, { regime: valor === "caixa" ? null : valor, detalhe: null })}
                aria-current={regime === valor ? "true" : undefined}
                scroll={false}
                className={cn(
                  "rounded-full px-3 py-1.5 font-medium",
                  regime === valor ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {rotulo}
              </Link>
            ))}
          </nav>
        ) : null}
        <SeletorPeriodo valor={periodo.chave} opcoes={opcoesPeriodo(hoje)} />
        {(centros?.length || projetos?.length) ? (
          <form className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="periodo" value={periodo.chave} />
            {caixa ? null : <input type="hidden" name="regime" value="competencia" />}
            {centros?.length ? (
              <Select name="centro" defaultValue={centro} aria-label="Centro de custo" className="w-full sm:w-52">
                <option value="">Todos os centros de custo</option>
                {centros.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Select>
            ) : null}
            {projetos?.length ? (
              <Select name="projeto" defaultValue={projeto} aria-label="Projeto" className="w-full sm:w-52">
                <option value="">Todos os projetos</option>
                {projetos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome}
                  </option>
                ))}
              </Select>
            ) : null}
            <Button type="submit" variante="contorno">
              Aplicar
            </Button>
          </form>
        ) : null}
      </div>

      {vazio ? (
        <EstadoVazio titulo="Sem receitas ou despesas confirmadas neste período" descricao="Lançamentos sugeridos (de XML ou leitura de documentos) só entram no resultado depois de confirmados." />
      ) : (
        <TabelaDre dre={dre} rotuloPeriodo={periodo.rotulo} hrefLinha={(chave) => urlCom(base, sp, { detalhe: chave })} ativa={detalhe} />
      )}

      {linhaDetalhe ? (
        <section className="mt-6 space-y-2" id="detalhe" aria-labelledby="t-detalhe">
          <div className="flex items-center justify-between gap-2">
            <h2 id="t-detalhe" className="text-base font-semibold">
              Composição: {linhaDetalhe.rotulo}
            </h2>
            <Button asChild tamanho="sm" variante="fantasma">
              <Link href={urlCom(base, sp, { detalhe: null })} scroll={false}>
                <X /> Fechar
              </Link>
            </Button>
          </div>
          {composicao?.error ? (
            <Alerta tom="perigo">{composicao.error.message}</Alerta>
          ) : (
            <Table>
              <THead>
                <tr>
                  <Th>{caixa ? "Pago em" : "Data"}</Th>
                  <Th>Descrição</Th>
                  <Th>Cliente/Fornecedor</Th>
                  <Th>Categoria</Th>
                  {comForma ? <Th>Forma</Th> : null}
                  <Th className="text-right">Valor</Th>
                </tr>
              </THead>
              <TBody>
                {itensComposicao.map((c, i) => (
                  <Tr key={`${c.lancamento_id ?? c.ajuste_id}-${c.baixa_id ?? ""}-${i}`}>
                    <Td className="whitespace-nowrap text-sm">{formatarData(c.data)}</Td>
                    <Td className="max-w-[18rem]">
                      {c.lancamento_id ? (
                        <Link href={`/e/${empresaId}/financeiro/lancamentos/${c.lancamento_id}`} className="block truncate hover:underline">
                          {c.descricao}
                        </Link>
                      ) : c.ajuste_id ? (
                        <Link href={`${base}/ajustes`} className="block truncate hover:underline">
                          {c.descricao}
                        </Link>
                      ) : (
                        c.descricao
                      )}
                      {c.origem === "ajuste_baixa" ? <span className="text-xs text-muted-foreground">reconhecido na data do pagamento</span> : null}
                      {c.origem === "ajuste_resultado" ? <span className="text-xs text-muted-foreground">ajuste no resultado (sem caixa)</span> : null}
                      {c.antiga ? <span className="block text-xs text-muted-foreground">venda antiga</span> : null}
                    </Td>
                    <Td className="max-w-[12rem] truncate text-sm">{c.contraparte ?? "—"}</Td>
                    <Td className="text-sm">{c.categoria_nome}</Td>
                    {comForma ? <Td className="whitespace-nowrap text-sm">{c.forma ? (FORMAS_DRE[c.forma] ?? FORMAS_DRE.outras) : "—"}</Td> : null}
                    <Td className="whitespace-nowrap text-right numero">{formatarMoeda(c.valor)}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </section>
      ) : null}

      <p className="mt-4 text-xs text-muted-foreground">
        {caixa
          ? "Vendas antigas são recebimentos de vendas feitas antes do mês do recebimento (ou trazidas do sistema anterior). "
          : null}
        Juros, multas, descontos e taxas de pagamentos entram no mês em que foram pagos. Transferências entre contas, aportes, retiradas de sócios,
        empréstimos e investimentos não entram no resultado (aparecem no fluxo de caixa). Ajustes no resultado (depreciação, provisões) entram só no
        DRE, sem mexer no caixa.{dre.personalizado ? " Linhas no modelo personalizado da empresa." : ""}
      </p>
    </>
  );
}
