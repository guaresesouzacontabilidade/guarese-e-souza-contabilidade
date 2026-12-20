import type { Metadata } from "next";
import Link from "next/link";
import { FolderOpen, LayoutGrid, List, Upload } from "lucide-react";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina, Paginacao, urlCom } from "@/components/ui/pagina";
import { Button } from "@/components/ui/button";
import { Checkbox, Select } from "@/components/ui/form";
import { CampoBusca } from "@/components/ui/campo-busca";
import { Alerta, EstadoVazio } from "@/components/ui/feedback";
import { AbasLink } from "@/components/ui/abas";
import { TabelaDocumentos, type LinhaDocumento } from "@/components/documentos/tabela-documentos";
import { hojeISO, listaCompetencias, lerCompetencia } from "@/lib/competencia";
import { AreaEnvio } from "@/components/documentos/area-envio";
import { GradeDocumentos } from "@/components/documentos/grade-documentos";
import { cn } from "@/lib/utils";
import { STATUS_DOCUMENTO } from "@/lib/rotulos";
import { aplicarBusca, parametro, termoBusca } from "@/lib/busca";

export const metadata: Metadata = { title: "Documentos" };
const POR_PAGINA = 30;

const SUBFILTROS_NFSE = [
  { valor: "nfse:tomadas", rotulo: "— NFS-e tomadas (serviços contratados)", operacao: "entrada" },
  { valor: "nfse:prestadas", rotulo: "— NFS-e prestadas (emitidas pela empresa)", operacao: "saida" },
] as const;

export default async function PaginaDocumentos({ params, searchParams }: PageProps<"/e/[empresaId]/documentos">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoEmpresa(empresaId);
  if (!ctx.pode("documentos.ver")) return <Alerta tom="alerta">Seu acesso não inclui a consulta de documentos desta empresa.</Alerta>;
  const revisor = ctx.pode("documentos.revisar");

  const origem = parametro(sp, "origem", ["cliente", "escritorio"]) || "cliente";
  const competencia = lerCompetencia(parametro(sp, "competencia"));
  // Notas trazidas pela busca automática × arquivos enviados pelas pessoas
  const fonte = origem === "cliente" ? parametro(sp, "fonte", ["automatica", "envio"]) : "";
  const categoria = parametro(sp, "categoria");
  // NFS-e tomadas × prestadas: pela operação da nota lida (entrada = tomada; saída = prestada)
  const operacaoNfse = SUBFILTROS_NFSE.find((f) => f.valor === categoria)?.operacao ?? null;
  const status = parametro(sp, "status", Object.keys(STATUS_DOCUMENTO));
  const busca = termoBusca(sp.busca);
  const conferir = parametro(sp, "conferir") === "1";
  const comZip = parametro(sp, "zip") === "1";
  const excluidos = revisor && parametro(sp, "excluidos") === "1";
  const pagina = Math.max(1, Number(parametro(sp, "pagina")) || 1);
  const vista = parametro(sp, "vista", ["grade"]) || "lista";
  const hoje = hojeISO();

  let q = ctx.supabase
    .from("documentos")
    .select(
      "id, empresa_id, nome_original, titulo, categoria_codigo, competencia, status, direcao, enviado_em, tamanho, extensao, recebido_apos_fechamento, requer_conferencia, verificacao_status, processamento_status, zip_origem_id, vencimento, valor, versao_atual, sugestao, excluido_em, autor:perfis!documentos_enviado_por_fkey(nome), fiscal:documentos_fiscais(operacao)",
      { count: "exact" },
    )
    .eq("empresa_id", empresaId)
    .eq("upload_status", "concluido")
    .eq("direcao", origem)
    .order("enviado_em", { ascending: false })
    .range((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA - 1);
  q = excluidos ? q.not("excluido_em", "is", null) : q.is("excluido_em", null);
  if (competencia) q = q.eq("competencia", competencia);
  if (fonte === "automatica") q = q.eq("origem", "automatica");
  else if (fonte === "envio") q = q.neq("origem", "automatica");
  if (operacaoNfse) q = q.eq("categoria_codigo", "nfse").eq("fiscal.operacao", operacaoNfse).not("fiscal", "is", null);
  else if (categoria) q = q.eq("categoria_codigo", categoria);
  if (status && origem === "cliente") q = q.eq("status", status);
  q = aplicarBusca(q, busca);
  if (conferir) q = q.eq("requer_conferencia", true);
  if (!comZip) q = q.is("zip_origem_id", null);

  // Contagem por situação (o que o escritório já conferiu) e o que ainda falta enviar
  const contarStatus = (s: string) =>
    ctx.supabase
      .from("documentos")
      .select("id", { count: "exact", head: true })
      .eq("empresa_id", empresaId)
      .eq("upload_status", "concluido")
      .eq("direcao", "cliente")
      .eq("status", s)
      .is("excluido_em", null)
      .is("zip_origem_id", null);
  const [{ data, count, error }, { data: categorias }, nRecebido, nAnalise, nCorrecao, nAprovado, nPendentes, nAtrasados] = await Promise.all([
    q,
    ctx.supabase.from("categorias_documento").select("codigo, nome, escritorio").order("ordem"),
    contarStatus("recebido"),
    contarStatus("em_analise"),
    contarStatus("correcao"),
    contarStatus("aprovado"),
    ctx.supabase.from("checklist_itens").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).in("status", ["pendente", "correcao"]),
    ctx.supabase.from("checklist_itens").select("id", { count: "exact", head: true }).eq("empresa_id", empresaId).in("status", ["pendente", "correcao"]).lt("prazo", hoje),
  ]);
  const nomes = new Map((categorias ?? []).map((c) => [c.codigo, c.nome]));
  const linhas: LinhaDocumento[] = (data ?? []).map((d) => ({
    id: d.id,
    empresa_id: d.empresa_id,
    nome: d.nome_original,
    titulo: d.titulo,
    categoria:
      d.categoria_codigo === "nfse" && d.fiscal?.[0]?.operacao
        ? d.fiscal[0].operacao === "entrada"
          ? "NFS-e tomada"
          : "NFS-e prestada"
        : (nomes.get(d.categoria_codigo) ?? d.categoria_codigo),
    competencia: d.competencia,
    status: d.status,
    direcao: d.direcao,
    enviado_em: d.enviado_em,
    enviado_por: (d.autor as { nome: string } | null)?.nome ?? null,
    tamanho: d.tamanho,
    recebido_apos_fechamento: d.recebido_apos_fechamento,
    requer_conferencia: d.requer_conferencia,
    verificacao_status: d.verificacao_status,
    processamento_status: d.processamento_status,
    zip_origem_id: d.zip_origem_id,
    eh_zip: d.extensao === "zip",
    vencimento: d.vencimento,
    valor: d.valor,
    versao_atual: d.versao_atual,
    sugestao: Boolean(d.sugestao),
  }));
  const base = `/e/${empresaId}/documentos`;
  const totalPaginas = Math.ceil((count ?? 0) / POR_PAGINA);
  const filtrando = Boolean(competencia || categoria || status || busca || conferir || fonte);

  return (
    <>
      <CabecalhoPagina
        titulo={ctx.equipe ? "Documentos" : "Meus documentos"}
        descricao="Tudo o que foi enviado ao escritório e o que o escritório disponibilizou para a empresa, com a situação de cada arquivo."
        acoes={
          <>
            {ctx.pode("documentos.publicar") ? (
              <Button asChild variante="contorno">
                <Link href={`${base}/publicar`}>Disponibilizar ao cliente</Link>
              </Button>
            ) : null}
            {ctx.pode("documentos.enviar") ? (
              <Button asChild>
                <Link href={`/e/${empresaId}/enviar`}>
                  <Upload /> Enviar documentos
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      {origem === "cliente" && ctx.pode("documentos.enviar") ? <AreaEnvio hrefEnviar={`/e/${empresaId}/enviar`} /> : null}
      <AbasLink
        ativa={origem}
        abas={[
          { valor: "cliente", rotulo: "Enviados pela empresa", href: urlCom(base, {}, { origem: null }) },
          { valor: "escritorio", rotulo: "Do escritório para a empresa", href: urlCom(base, {}, { origem: "escritorio" }) },
        ]}
      />
      {/* Busca e botão na primeira linha; os filtros embaixo, com espaço para o texto inteiro */}
      <form className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4" role="search">
        {origem === "escritorio" ? <input type="hidden" name="origem" value="escritorio" /> : null}
        <CampoBusca name="busca" defaultValue={busca} placeholder="Buscar pelo nome do arquivo" rotulo="Buscar documento" className="sm:col-span-2 lg:col-span-3" />
        <Select name="competencia" defaultValue={competencia?.slice(0, 7) ?? ""} aria-label="Competência">
          <option value="">Todas as competências</option>
          {listaCompetencias(36, 1).map((c) => (
            <option key={c.valor} value={c.valor}>
              {c.rotulo}
            </option>
          ))}
        </Select>
        <Select name="categoria" defaultValue={categoria} aria-label="Categoria">
          <option value="">Todas as categorias</option>
          {(categorias ?? [])
            .filter((c) => c.escritorio === (origem === "escritorio"))
            .flatMap((c) => [
              <option key={c.codigo} value={c.codigo}>
                {c.nome}
              </option>,
              ...(c.codigo === "nfse"
                ? SUBFILTROS_NFSE.map((f) => (
                    <option key={f.valor} value={f.valor}>
                      {f.rotulo}
                    </option>
                  ))
                : []),
            ])}
        </Select>
        {origem === "cliente" ? (
          <Select name="fonte" defaultValue={fonte} aria-label="Origem do arquivo">
            <option value="">Todos os arquivos</option>
            <option value="envio">Enviados por pessoas</option>
            <option value="automatica">Busca automática (SEFAZ e NFS-e)</option>
          </Select>
        ) : null}
        {origem === "cliente" ? (
          <Select name="status" defaultValue={status} aria-label="Situação">
            <option value="">Todas as situações</option>
            {Object.entries(STATUS_DOCUMENTO).map(([v, s]) => (
              <option key={v} value={v}>
                {s.rotulo}
              </option>
            ))}
          </Select>
        ) : null}
        <Button type="submit" variante="secundario" className="lg:col-start-4 lg:row-start-1">
          Filtrar
        </Button>
        <div className="flex flex-wrap items-center gap-4 text-sm sm:col-span-2 lg:col-span-4">
          <label className="inline-flex items-center gap-2">
            <Checkbox name="zip" value="1" defaultChecked={comZip} /> Mostrar arquivos extraídos de ZIP
          </label>
          {revisor ? (
            <>
              <label className="inline-flex items-center gap-2">
                <Checkbox name="conferir" value="1" defaultChecked={conferir} /> Somente leituras a conferir
              </label>
              <label className="inline-flex items-center gap-2">
                <Checkbox name="excluidos" value="1" defaultChecked={excluidos} /> Mostrar excluídos
              </label>
            </>
          ) : null}
          {filtrando ? (
            <Link href={urlCom(base, {}, { origem: origem === "escritorio" ? "escritorio" : null })} className="text-primary underline-offset-2 hover:underline">
              Limpar filtros
            </Link>
          ) : null}
        </div>
      </form>

      {/* Situação dos documentos: o que falta enviar e o que o escritório já conferiu; e a troca entre lista e grade */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {origem === "cliente" ? (
          <nav aria-label="Situação dos documentos" className="-mx-3 overflow-x-auto px-3 [contain:inline-size] sm:mx-0 sm:px-0 sm:[contain:none]">
            <ul className="flex min-w-max gap-1.5">
              {(
                [
                  ["Pendentes", nPendentes.count ?? 0, `/e/${empresaId}/pendencias`, false, ""],
                  ["Atrasados", nAtrasados.count ?? 0, `/e/${empresaId}/pendencias`, false, "perigo"],
                  ["Recebidos", nRecebido.count ?? 0, urlCom(base, sp, { status: "recebido", pagina: null }), status === "recebido", ""],
                  ["Em análise", nAnalise.count ?? 0, urlCom(base, sp, { status: "em_analise", pagina: null }), status === "em_analise", ""],
                  ["Em correção", nCorrecao.count ?? 0, urlCom(base, sp, { status: "correcao", pagina: null }), status === "correcao", "perigo"],
                  ["Conferidos", nAprovado.count ?? 0, urlCom(base, sp, { status: "aprovado", pagina: null }), status === "aprovado", ""],
                ] as const
              ).map(([rotulo, n, href, ativo, tom]) => (
                <li key={rotulo}>
                  <Link
                    href={href}
                    aria-current={ativo ? "true" : undefined}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors",
                      ativo ? "border-primary bg-secondary font-medium text-secondary-foreground" : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {rotulo}
                    <span className={cn("numero text-xs font-semibold", tom === "perigo" && n ? "text-perigo" : "text-foreground")}>{n}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : (
          <span />
        )}
        <div className="inline-flex rounded-[10px] border border-border bg-card p-0.5" role="group" aria-label="Forma de ver">
          <Link
            href={urlCom(base, sp, { vista: null })}
            aria-current={vista === "lista" ? "true" : undefined}
            className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px]", vista === "lista" ? "bg-muted font-medium text-foreground" : "text-muted-foreground")}
          >
            <List className="size-4" /> Lista
          </Link>
          <Link
            href={urlCom(base, sp, { vista: "grade" })}
            aria-current={vista === "grade" ? "true" : undefined}
            className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px]", vista === "grade" ? "bg-muted font-medium text-foreground" : "text-muted-foreground")}
          >
            <LayoutGrid className="size-4" /> Grade
          </Link>
        </div>
      </div>

      {error ? <Alerta tom="perigo">Não foi possível carregar os documentos.</Alerta> : null}
      {linhas.length ? (
        <>
          {vista === "grade" ? (
            <GradeDocumentos linhas={linhas} base={base} />
          ) : (
            <TabelaDocumentos linhas={linhas} podeBaixar={ctx.pode("documentos.baixar")} podeRevisar={revisor} empresaId={empresaId} base={base} />
          )}
          <Paginacao pagina={pagina} totalPaginas={totalPaginas} total={count ?? 0} montarHref={(p) => urlCom(base, sp, { pagina: p })} />
        </>
      ) : (
        <EstadoVazio
          icone={FolderOpen}
          titulo={filtrando ? "Nenhum documento encontrado com estes filtros" : origem === "escritorio" ? "O escritório ainda não disponibilizou documentos" : "Nenhum documento enviado ainda"}
          descricao={origem === "cliente" && !filtrando ? "Envie extratos, notas, comprovantes e demais documentos do mês pelo botão “Enviar documentos”." : undefined}
        />
      )}
    </>
  );
}
