import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, FileCode2, PencilLine, RotateCcw, Trash2 } from "lucide-react";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Alerta } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BotaoAcao } from "@/components/ui/acao";
import { AtualizarEnquanto } from "@/components/ui/atualizar-enquanto";
import { CancelarMdfe, EncerrarMdfe, IncluirMotoristaMdfe } from "@/components/mdfe/acoes-mdfe";
import { ResumoPrevia } from "@/components/mdfe/novo-mdfe";
import { descartarMdfe, tentarDeNovoMdfe } from "@/lib/mdfe-emissao/acoes";
import { EM_ANDAMENTO_MDFE, SITUACAO_MDFE, TIPO_EVENTO_MDFE_ROTULO, type SituacaoMdfe } from "@/lib/mdfe-emissao/rotulos";
import type { DadosMdfe } from "@/lib/mdfe-emissao/tipos";
import { formatarDataHora } from "@/lib/formatos";

export const metadata: Metadata = { title: "MDF-e" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ainda dentro das 24 horas em que o MDF-e pode ser cancelado. */
function dentroDoPrazoDeCancelamento(autorizadaEm: string | null) {
  return autorizadaEm ? Date.now() - new Date(autorizadaEm).getTime() < 24 * 3_600_000 : false;
}

interface Mensagem {
  codigo: string;
  descricao: string;
  bloqueio?: { chave: string; protocolo: string };
}

export default async function DetalheMdfe({ params }: PageProps<"/e/[empresaId]/mdfe/[id]">) {
  const { empresaId, id } = await params;
  if (!UUID.test(id)) notFound();
  const ctx = await obterContextoEmpresa(empresaId);
  if (!ctx.pode("cte.emitir") && !ctx.pode("cte.configurar")) return <Alerta tom="alerta">Seu acesso não inclui a emissão de MDF-e desta empresa.</Alerta>;
  const emitir = ctx.pode("cte.emitir");
  const { data: m } = await ctx.supabase
    .from("mdfe_emissoes")
    .select("id, situacao, ambiente, serie, numero, chave, protocolo, autorizada_em, created_at, encerrada_em, cancelada_em, placa, dados, mensagens, cte_chaves")
    .eq("id", id)
    .eq("empresa_id", empresaId)
    .maybeSingle();
  if (!m) notFound();
  const [{ data: eventos }, { data: ctes }, { data: motoristas }] = await Promise.all([
    ctx.supabase.from("mdfe_eventos").select("id, tipo, sequencia, texto, dados, situacao, protocolo, registrado_em, mensagens, created_at, xml").eq("emissao_id", id).order("created_at"),
    ctx.supabase.from("cte_emissoes").select("id, numero, chave, tomador_nome").eq("empresa_id", empresaId).in("chave", m.cte_chaves),
    ctx.supabase.from("frota_motoristas").select("id, nome, cpf").eq("empresa_id", empresaId).eq("ativo", true).order("nome"),
  ]);
  const mensagens = (m.mensagens ?? []) as unknown as Mensagem[];
  const bloqueio = mensagens.find((x) => x.bloqueio)?.bloqueio ?? null;
  const { data: bloqueador } = bloqueio
    ? await ctx.supabase.from("mdfe_emissoes").select("id, numero, placa").eq("empresa_id", empresaId).eq("chave", bloqueio.chave).maybeSingle()
    : { data: null };

  const base = `/e/${empresaId}/mdfe`;
  const situacao = m.situacao as SituacaoMdfe;
  const s = SITUACAO_MDFE[situacao];
  const dados = m.dados as unknown as DadosMdfe;
  const emAndamento = EM_ANDAMENTO_MDFE.includes(situacao) || (eventos ?? []).some((e) => ["na_fila", "enviando"].includes(e.situacao));
  const autorizada = ["autorizada", "encerrando", "encerrada", "cancelando", "cancelada"].includes(situacao);
  const dentroDe24h = dentroDoPrazoDeCancelamento(m.autorizada_em);
  const condutoresAtuais = new Set([
    ...dados.condutores.map((c) => c.cpf),
    ...(eventos ?? []).filter((e) => e.tipo === "inclusao_condutor" && e.situacao !== "rejeitado").map((e) => (e.dados as { cpf?: string } | null)?.cpf ?? ""),
  ]);
  const outrosMotoristas = (motoristas ?? []).filter((x) => !condutoresAtuais.has(x.cpf));
  const municipios = [
    ...dados.descarga.map((d) => ({ codigo: d.codigoMunicipio, nome: d.municipio, uf: dados.ufFim })),
    ...dados.carregamento.map((d) => ({ codigo: d.codigoMunicipio, nome: d.municipio, uf: dados.ufInicio })),
  ].filter((x, i, l) => l.findIndex((y) => y.codigo === x.codigo) === i);

  return (
    <>
      <CabecalhoPagina
        titulo={`MDF-e nº ${m.numero}`}
        descricao={`Série ${m.serie} · ${m.placa.slice(0, 3)}-${m.placa.slice(3)} · ${dados.ufInicio} → ${dados.ufFim}`}
        voltar={{ href: base, rotulo: "MDF-e" }}
        acoes={
          autorizada ? (
            <>
              <Button asChild variante="contorno">
                <a href={`/api/mdfe/${empresaId}/${m.id}`} target="_blank" rel="noopener">
                  <Download /> DAMDFE (PDF)
                </a>
              </Button>
              <Button asChild variante="contorno">
                <a href={`/api/mdfe/${empresaId}/${m.id}?formato=xml`}>
                  <FileCode2 /> XML
                </a>
              </Button>
            </>
          ) : null
        }
      />
      <AtualizarEnquanto ativo={emAndamento} intervaloMs={3000} />

      <Alerta tom={s.tom === "neutro" ? "info" : s.tom} className="mb-4" titulo={s.rotulo}>
        {s.ajuda}
        {m.ambiente === "homologacao" ? " (MDF-e de teste, sem valor fiscal.)" : ""}
      </Alerta>
      {mensagens.length && !autorizada ? (
        <Alerta tom="perigo" className="mb-4" titulo="Resposta da SEFAZ">
          {mensagens.map((x) => (
            <p key={`${x.codigo}-${x.descricao}`}>
              {x.codigo !== "PORTAL" ? `${x.codigo}: ` : ""}
              {x.descricao}
            </p>
          ))}
          {bloqueio ? (
            <p className="mt-2">
              {bloqueador ? (
                <>
                  O MDF-e que bloqueia é o{" "}
                  <Link href={`${base}/${bloqueador.id}`} className="font-medium underline">
                    nº {bloqueador.numero} (placa {bloqueador.placa})
                  </Link>
                  : encerre-o e depois envie este de novo.
                </>
              ) : (
                "O MDF-e que bloqueia foi emitido fora do portal: encerre-o no programa em que foi emitido e depois envie este de novo."
              )}
            </p>
          ) : null}
        </Alerta>
      ) : mensagens.length ? (
        <Alerta tom="alerta" className="mb-4" titulo="Último evento não aceito">
          {mensagens.map((x) => `${x.codigo !== "PORTAL" ? `${x.codigo}: ` : ""}${x.descricao}`).join(" ")}
        </Alerta>
      ) : null}

      {emitir ? (
        <div className="mb-4 flex flex-wrap gap-2">
          {situacao === "autorizada" ? (
            <>
              <EncerrarMdfe empresaId={empresaId} id={m.id} numero={Number(m.numero)} municipios={municipios} />
              <IncluirMotoristaMdfe empresaId={empresaId} id={m.id} motoristas={outrosMotoristas} />
              {dentroDe24h ? <CancelarMdfe empresaId={empresaId} id={m.id} numero={Number(m.numero)} /> : null}
            </>
          ) : null}
          {situacao === "rejeitada" ? (
            <>
              <Button asChild>
                <Link href={`${base}/novo?corrigir=${m.id}`}>
                  <PencilLine /> Corrigir e enviar de novo
                </Link>
              </Button>
              <BotaoAcao
                acao={descartarMdfe.bind(null, empresaId, m.id)}
                variante="contorno"
                confirmar={{ titulo: "Descartar este MDF-e?", descricao: "Ele não será corrigido. O número fica sem uso.", textoConfirmar: "Descartar", perigo: true }}
              >
                <Trash2 /> Descartar
              </BotaoAcao>
            </>
          ) : null}
          {situacao === "falha" || situacao === "aguardando" ? (
            <BotaoAcao acao={tentarDeNovoMdfe.bind(null, empresaId, m.id)}>
              <RotateCcw /> Consultar e enviar de novo
            </BotaoAcao>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_22rem] [&>*]:min-w-0">
        <Card>
          <CardHeader>
            <CardTitle>Viagem</CardTitle>
          </CardHeader>
          <CardContent>
            <ResumoPrevia previa={{ dados, lotacao: dados.totais.qtdCte === 1 }} />
          </CardContent>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Autorização</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p>
                <span className="text-muted-foreground">Pedido em </span>
                {formatarDataHora(m.created_at)}
              </p>
              {m.autorizada_em ? (
                <p>
                  <span className="text-muted-foreground">Autorizado em </span>
                  {formatarDataHora(m.autorizada_em)}
                  <span className="block text-xs text-muted-foreground">Protocolo {m.protocolo}</span>
                </p>
              ) : null}
              {m.encerrada_em ? (
                <p>
                  <span className="text-muted-foreground">Encerrado em </span>
                  {formatarDataHora(m.encerrada_em)}
                </p>
              ) : null}
              {m.cancelada_em ? (
                <p>
                  <span className="text-muted-foreground">Cancelado em </span>
                  {formatarDataHora(m.cancelada_em)}
                </p>
              ) : null}
              {m.chave ? <p className="break-all font-mono text-xs">{m.chave}</p> : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>CT-e da viagem</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              {(ctes ?? []).map((c) => (
                <p key={c.id}>
                  <Link href={`/e/${empresaId}/cte/${c.id}`} className="font-medium underline-offset-4 hover:underline">
                    CT-e {c.numero}
                  </Link>{" "}
                  · {c.tomador_nome}
                </p>
              ))}
            </CardContent>
          </Card>
          {(eventos ?? []).length ? (
            <Card>
              <CardHeader>
                <CardTitle>Eventos</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {(eventos ?? []).map((e) => (
                  <div key={e.id}>
                    <p className="font-medium">
                      {TIPO_EVENTO_MDFE_ROTULO[e.tipo] ?? e.tipo}{" "}
                      <Badge variante={e.situacao === "registrado" ? "sucesso" : e.situacao === "rejeitado" ? "perigo" : "info"}>
                        {e.situacao === "registrado" ? "Registrado" : e.situacao === "rejeitado" ? "Não aceito" : "Enviando"}
                      </Badge>
                    </p>
                    <p className="text-xs text-muted-foreground">{e.texto}</p>
                    {e.registrado_em ? <p className="text-xs text-muted-foreground">{formatarDataHora(e.registrado_em)}{e.protocolo ? ` · protocolo ${e.protocolo}` : ""}</p> : null}
                    {e.situacao === "rejeitado" && e.mensagens ? (
                      <p className="text-xs text-perigo">{(e.mensagens as unknown as Mensagem[]).map((x) => `${x.codigo}: ${x.descricao}`).join(" ")}</p>
                    ) : null}
                    {e.xml ? (
                      <a href={`/api/mdfe/${empresaId}/${m.id}?formato=evento&evento=${e.id}`} className="text-xs underline">
                        XML do evento
                      </a>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
