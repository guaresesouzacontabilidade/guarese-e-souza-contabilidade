import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FilePen, Trash2 } from "lucide-react";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BotaoAcao } from "@/components/ui/acao";
import { AdvIndisponivel } from "@/components/advocacia/comuns";
import { DialogoParte, DialogoProcesso, FormAndamento, type ParteForm, type ProcessoForm } from "@/components/advocacia/cadastros";
import { CardTribunal } from "@/components/advocacia/tribunal";
import { obterContextoAdv } from "@/lib/advocacia/contexto";
import { hojeEscritorio } from "@/lib/advocacia/dados";
import { excluirAndamento, excluirParte } from "@/lib/advocacia/acoes";
import { AREAS, FASES, POLOS, SITUACOES, TIPOS_ANDAMENTO, TIPOS_PROCESSO, formatarCnj, formatarOab, segmentoCnj } from "@/lib/advocacia/rotulos";
import { formatarData, formatarDocumento } from "@/lib/formatos";
import { formatarMoeda } from "@/lib/dinheiro";

export const metadata: Metadata = { title: "Processo" };

function Dado({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd className="text-sm">{valor || "—"}</dd>
    </div>
  );
}

export default async function PaginaProcessoAdv({ params }: PageProps<"/e/[empresaId]/advocacia/processos/[processoId]">) {
  const { empresaId, processoId } = await params;
  const ctx = await obterContextoAdv(empresaId);
  if (!ctx.advogado) return <AdvIndisponivel ctx={ctx} empresaId={empresaId} />;
  const base = `/e/${empresaId}/advocacia`;
  const { data: p } = await ctx.supabase
    .from("adv_processos")
    .select("*, cliente:adv_clientes(id, nome), responsavel:adv_advogados!adv_processos_responsavel_id_fkey(id, nome, oab_numero, oab_uf)")
    .eq("id", processoId)
    .eq("empresa_id", empresaId)
    .maybeSingle();
  if (!p) notFound();
  const [{ data: partes }, { data: equipe }, { data: andamentos }, { data: documentos }, { data: clientes }, { data: advogados }, { data: conectado }] = await Promise.all([
    ctx.supabase.from("adv_partes").select("*").eq("processo_id", processoId).order("created_at"),
    ctx.supabase.from("adv_processo_advogados").select("advogado:adv_advogados(id, nome, oab_numero, oab_uf)").eq("processo_id", processoId),
    ctx.supabase.from("adv_andamentos").select("id, data, tipo, descricao, autor_nome, criado_por, origem").eq("processo_id", processoId).order("data", { ascending: false }).order("created_at", { ascending: false }),
    ctx.supabase.from("adv_documentos").select("id, titulo, status, updated_at").eq("processo_id", processoId).order("updated_at", { ascending: false }),
    ctx.supabase.from("adv_clientes").select("id, nome").eq("empresa_id", empresaId).eq("ativo", true).order("nome").limit(1000),
    ctx.supabase.from("adv_advogados").select("id, nome, oab_numero, oab_uf").eq("empresa_id", empresaId).eq("ativo", true).order("nome"),
    ctx.supabase.rpc("adv_datajud_conectado"),
  ]);
  const cliente = p.cliente as unknown as { id: string; nome: string } | null;
  const responsavel = p.responsavel as unknown as { id: string; nome: string; oab_numero: string | null; oab_uf: string | null } | null;
  const time = (equipe ?? []).map((e) => e.advogado as unknown as { id: string; nome: string; oab_numero: string | null; oab_uf: string | null } | null).filter((a) => a !== null);
  const podeEquipe = ctx.advogado.ve_todos || p.responsavel_id === ctx.advogado.id;
  const form: ProcessoForm = { ...(p as unknown as ProcessoForm), equipe: time.map((a) => a!.id) };
  const opcoesAdv = (advogados ?? []).map((a) => ({ id: a.id, rotulo: `${a.nome}${a.oab_numero ? ` (${formatarOab(a.oab_numero, a.oab_uf)})` : ""}` }));
  const segmento = segmentoCnj(p.numero);

  return (
    <>
      <CabecalhoPagina
        titulo={p.numero ? formatarCnj(p.numero) : p.titulo}
        descricao={p.numero ? p.titulo : "Processo ainda sem número (não distribuído)"}
        voltar={{ href: `${base}/processos`, rotulo: "Processos" }}
        acoes={
          <>
            <DialogoProcesso empresaId={empresaId} processo={form} clientes={(clientes ?? []).map((c) => ({ id: c.id, rotulo: c.nome }))} advogados={opcoesAdv} podeEquipe={podeEquipe} />
            <Button asChild>
              <Link href={`${base}/documentos/novo?cliente=${p.cliente_id}&processo=${p.id}`}>
                <FilePen /> Nova peça
              </Link>
            </Button>
          </>
        }
      />
      <Card className="mb-4">
        <CardContent className="pt-4 sm:pt-5">
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Dado
              rotulo="Cliente"
              valor={
                cliente ? (
                  <Link href={`${base}/clientes/${cliente.id}`} className="text-primary hover:underline">
                    {cliente.nome}
                  </Link>
                ) : null
              }
            />
            <Dado rotulo="Polo do cliente" valor={POLOS[p.polo as keyof typeof POLOS]} />
            <Dado rotulo="Tipo e área" valor={`${TIPOS_PROCESSO[p.tipo as keyof typeof TIPOS_PROCESSO]} · ${AREAS[p.area as keyof typeof AREAS]}`} />
            <Dado rotulo="Situação e fase" valor={`${SITUACOES[p.situacao as keyof typeof SITUACOES]} · ${FASES[p.fase as keyof typeof FASES]}`} />
            <Dado rotulo="Juízo" valor={[p.orgao, p.comarca ? `${p.comarca}${p.uf ? `/${p.uf}` : ""}` : null].filter(Boolean).join(" — ")} />
            <Dado rotulo="Tribunal" valor={[p.tribunal, segmento].filter(Boolean).join(" · ")} />
            <Dado rotulo="Classe" valor={p.classe} />
            <Dado rotulo="Valor da causa" valor={p.valor_causa !== null ? formatarMoeda(p.valor_causa) : null} />
            <Dado rotulo="Distribuído em" valor={p.distribuido_em ? formatarData(p.distribuido_em) : null} />
            <Dado rotulo="Responsável" valor={responsavel ? `${responsavel.nome}${responsavel.oab_numero ? ` (${formatarOab(responsavel.oab_numero, responsavel.oab_uf)})` : ""}` : null} />
            <Dado rotulo="Equipe" valor={time.map((a) => a!.nome).join(", ")} />
          </dl>
          {p.observacoes ? <p className="mt-4 whitespace-pre-line rounded-lg bg-muted px-3 py-2 text-sm">{p.observacoes}</p> : null}
        </CardContent>
      </Card>
      <div className="grid gap-4 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Andamentos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <FormAndamento empresaId={empresaId} processoId={p.id} hoje={hojeEscritorio()} />
              {andamentos?.length ? (
                <ol className="space-y-3 border-l border-border pl-4" data-testid="andamentos">
                  {andamentos.map((a) => (
                    <li key={a.id} className="relative">
                      <span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-primary" aria-hidden />
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs text-muted-foreground">
                          {formatarData(a.data)} · <strong>{TIPOS_ANDAMENTO[a.tipo as keyof typeof TIPOS_ANDAMENTO] ?? a.tipo}</strong>
                          {a.origem === "tribunal" ? null : a.autor_nome ? ` · ${a.autor_nome}` : ""}
                          {a.origem === "tribunal" ? (
                            <Badge variante="info" className="ml-2 align-middle">
                              do tribunal
                            </Badge>
                          ) : null}
                        </p>
                        {a.criado_por === ctx.sessao.usuarioId ? (
                          <BotaoAcao
                            acao={excluirAndamento.bind(null, empresaId, a.id)}
                            variante="fantasma"
                            tamanho="iconeSm"
                            aria-label="Apagar andamento"
                            confirmar={{ titulo: "Apagar este andamento?", textoConfirmar: "Apagar", perigo: true }}
                          >
                            <Trash2 />
                          </BotaoAcao>
                        ) : null}
                      </div>
                      <p className="whitespace-pre-line text-sm">{a.descricao}</p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">Nenhum andamento registrado.</p>
              )}
            </CardContent>
          </Card>
        </div>
        <div className="space-y-4">
          <CardTribunal empresaId={empresaId} processo={p} conectado={conectado === true} />
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Partes</CardTitle>
              <DialogoParte empresaId={empresaId} processoId={p.id} />
            </CardHeader>
            <CardContent>
              {partes?.length ? (
                <ul className="divide-y divide-border text-sm">
                  {partes.map((pt) => (
                    <li key={pt.id} className="flex items-start justify-between gap-2 py-2">
                      <span>
                        <span className="font-medium">{pt.nome}</span>
                        <span className="block text-xs text-muted-foreground">
                          {pt.papel === "contraria" ? "Parte contrária" : "Outra parte"}
                          {pt.documento ? ` · ${formatarDocumento(pt.documento)}` : ""}
                          {pt.advogado_nome ? ` · adv. ${pt.advogado_nome}${pt.advogado_oab ? ` (${pt.advogado_oab})` : ""}` : ""}
                        </span>
                      </span>
                      <span className="flex shrink-0">
                        <DialogoParte empresaId={empresaId} processoId={p.id} parte={pt as ParteForm} />
                        <BotaoAcao
                          acao={excluirParte.bind(null, empresaId, pt.id)}
                          variante="fantasma"
                          tamanho="sm"
                          aria-label={`Retirar ${pt.nome}`}
                          confirmar={{ titulo: `Retirar ${pt.nome} do processo?`, textoConfirmar: "Retirar", perigo: true }}
                        >
                          <Trash2 />
                        </BotaoAcao>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Cadastre a parte contrária para ela sair nas petições.</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Documentos do processo</CardTitle>
            </CardHeader>
            <CardContent>
              {documentos?.length ? (
                <ul className="divide-y divide-border text-sm">
                  {documentos.map((d) => (
                    <li key={d.id} className="flex items-center justify-between gap-2 py-2">
                      <Link href={`${base}/documentos/${d.id}`} className="min-w-0 truncate font-medium text-primary hover:underline">
                        {d.titulo}
                      </Link>
                      <Badge variante={d.status === "final" ? "sucesso" : "alerta"}>{d.status === "final" ? "Final" : "Rascunho"}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Nenhuma peça ainda.</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
