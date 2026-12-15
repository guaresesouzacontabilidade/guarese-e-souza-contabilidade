import type { Metadata } from "next";
import { ItensDaVendaOs, type ItemDaVendaOs } from "@/components/os/itens-da-venda";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileCheck2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Alerta } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";
import { AcoesOs } from "@/components/os/acoes-os";
import { FotosOs } from "@/components/os/fotos-os";
import { NovoPrazoOs } from "@/components/os/novo-prazo";
import { RecebimentosOs } from "@/components/os/receber-os";
import type { PessoaOs, ServicoOs } from "@/components/os/form-os";
import { envPublico } from "@/lib/env";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarDataHora, formatarDocumento, formatarTelefone } from "@/lib/formatos";
import {
  andamento,
  atrasada,
  AVISO_WHATSAPP,
  faltaReceber,
  ETAPA,
  entregaPrevista,
  execucaoAgora,
  formatarEntrega,
  formatarMinutos,
  linkWhatsApp,
  montarMensagem,
  pausaAgora,
  PRIORIDADE,
  type EtapaOs,
} from "@/lib/os/rotulos";

export const metadata: Metadata = { title: "Ordem de serviço" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const minutosEntre = (de: string | null, ate: string | null) => (de && ate ? Math.max((new Date(ate).getTime() - new Date(de).getTime()) / 60000, 0) : null);

const ROTULO_EVENTO: Record<string, string> = {
  criada: "OS aberta",
  editada: "OS alterada",
  pausa: "Pausada",
  retomada: "Retomada",
  responsavel: "Responsável",
  cancelada: "Cancelada",
  pagamento: "Pagamento",
  estorno: "Estorno",
  foto: "Foto",
  aviso: "WhatsApp",
  nfe: "NF-e",
};

export default async function DetalheOs({ params }: PageProps<"/e/[empresaId]/os/[osId]">) {
  const { empresaId, osId } = await params;
  if (!UUID.test(osId)) notFound();
  const ctx = await obterContextoEmpresa(empresaId);
  if (!ctx.pode("os.operar")) return <Alerta tom="alerta">Seu acesso não inclui as ordens de serviço desta empresa.</Alerta>;

  const [{ data: o }, { data: itens }, { data: eventos }, { data: equipe }, { data: servicos }, { data: cfg }, { data: fotos }, { data: produtos }] = await Promise.all([
    ctx.supabase.from("os_ordens").select("*").eq("id", osId).eq("empresa_id", empresaId).maybeSingle(),
    ctx.supabase.from("os_itens").select("*, servico:os_servicos(setor)").eq("ordem_id", osId).order("posicao"),
    ctx.supabase.from("os_eventos").select("*, usuario:perfis(nome)").eq("ordem_id", osId).order("em", { ascending: false }).limit(200),
    ctx.supabase.from("os_equipe").select("id, nome, cor, ativo").eq("empresa_id", empresaId).order("nome"),
    ctx.supabase.from("os_servicos").select("*").eq("empresa_id", empresaId).order("nome"),
    ctx.supabase.from("os_config").select("mensagem_pronta, nome_exibicao, whatsapp_ativo").eq("empresa_id", empresaId).maybeSingle(),
    ctx.supabase.from("os_fotos").select("id, momento, legenda, mime, enviado_por").eq("ordem_id", osId).not("confirmado_em", "is", null).order("created_at"),
    ctx.supabase
      .from("os_produtos")
      .select("id, produto_id, codigo, descricao, unidade, pecas, comprimento_m, quantidade, preco_unitario, desconto, total, posicao")
      .eq("ordem_id", osId)
      .order("posicao"),
  ]);
  if (!o) notFound();
  // OS gerada com a venda: os itens da venda para separar e entregar
  const { data: itensVenda } = o.venda_id ? await ctx.supabase.rpc("os_itens_da_venda", { p_ordem_id: o.id }) : { data: null };
  const etapa = o.etapa as EtapaOs;
  const agora = new Date().getTime();
  const and = andamento(o, agora);
  const pessoa = (equipe ?? []).find((p) => p.id === o.responsavel_id);
  const link = `${envPublico.siteUrl()}/acompanhar/${o.codigo_publico}`;
  const loja = cfg?.nome_exibicao ?? ctx.acesso.nome_fantasia ?? ctx.acesso.razao_social;
  const whatsapp = linkWhatsApp(o.cliente_telefone, montarMensagem(cfg?.mensagem_pronta, { cliente: o.cliente_nome, numero: o.numero, link, loja }));
  const exec = execucaoAgora(o, agora);
  const entrega = entregaPrevista(o);
  const podeReceber = ctx.acesso.loja && ctx.pode("gestao.vender");
  const fechada = etapa === "entregue" || etapa === "cancelada";
  const listaProdutos = produtos ?? [];
  // NF-e dos produtos (a mão de obra vai na nota de serviço, à parte)
  const podeNfeProdutos = listaProdutos.length > 0 && etapa !== "cancelada" && ctx.pode("nfe.emitir");
  const aviso = o.aviso_whatsapp ? AVISO_WHATSAPP[o.aviso_whatsapp] : null;
  const tempos = [
    { rotulo: "Na fila", valor: minutosEntre(o.aberta_em, o.iniciada_em ?? (etapa === "fila" ? new Date(agora).toISOString() : null)) },
    { rotulo: "Execução (sem pausas)", valor: o.iniciada_em ? exec : null },
    { rotulo: "Pausas", valor: Number(o.minutos_pausa) || o.pausada ? pausaAgora(o, agora) : null },
    { rotulo: "Pronta esperando retirada", valor: minutosEntre(o.pronta_em, o.entregue_em ?? (etapa === "pronta" ? new Date(agora).toISOString() : null)) },
    { rotulo: "Total (abertura até pronta)", valor: minutosEntre(o.aberta_em, o.pronta_em) },
  ];

  return (
    <>
      <CabecalhoPagina
        titulo={`OS nº ${o.numero} — ${o.cliente_nome}`}
        descricao={
          <span className="flex flex-wrap items-center gap-2">
            <Badge variante={ETAPA[etapa].variante}>{ETAPA[etapa].rotulo}</Badge>
            {o.prioridade !== "normal" ? <Badge variante={PRIORIDADE[o.prioridade]?.variante ?? "neutro"}>{PRIORIDADE[o.prioridade]?.rotulo}</Badge> : null}
            {atrasada(o, agora) ? <Badge variante="perigo">Atrasada</Badge> : null}
            {o.pausada ? <Badge variante="alerta">Pausada: {o.pausa_motivo}</Badge> : null}
            <span>Aberta em {formatarDataHora(o.aberta_em)}</span>
          </span>
        }
        voltar={{ href: `/e/${empresaId}/os`, rotulo: "Esteira de serviços" }}
      />
      <div className="mb-4">
        <AcoesOs
          empresaId={empresaId}
          os={{
            id: o.id,
            numero: o.numero,
            cliente_nome: o.cliente_nome,
            cliente_telefone: o.cliente_telefone,
            cliente_documento: o.cliente_documento,
            descricao: o.descricao,
            observacoes: o.observacoes,
            prioridade: o.prioridade,
            responsavel_id: o.responsavel_id,
            prazo: o.prazo,
            avisar_whatsapp: o.avisar_whatsapp,
            // OS da venda: sem isso o formulário não mostra a forma de entrega e o salvar é recusado
            venda_numero: o.venda_numero,
            entrega_forma_id: o.entrega_forma_id,
            entrega_endereco: o.entrega_endereco,
            itens: (itens ?? []).map((i) => ({
              servico_id: i.servico_id,
              descricao: i.descricao,
              quantidade: i.quantidade,
              unidade: i.unidade,
              minutos_estimados: i.minutos_estimados,
              valor_unitario: i.valor_unitario,
            })),
            produtos: listaProdutos.map((p) => ({
              produto_id: p.produto_id,
              codigo: p.codigo,
              descricao: p.descricao,
              unidade: p.unidade,
              pecas: p.pecas,
              comprimento_m: p.comprimento_m,
              quantidade: p.quantidade,
              preco_unitario: p.preco_unitario,
              desconto: p.desconto,
            })),
          }}
          etapa={etapa}
          pausada={o.pausada}
          responsavelId={o.responsavel_id}
          servicos={(servicos ?? []) as ServicoOs[]}
          equipe={(equipe ?? []) as PessoaOs[]}
          whatsapp={whatsapp}
          linkAcompanhar={link}
          podeGerenciar={ctx.pode("os.gerenciar")}
          podeReceber={podeReceber}
          falta={faltaReceber(o)}
          whatsappAtivo={Boolean(cfg?.whatsapp_ativo)}
        />
      </div>
      {etapa === "cancelada" ? <Alerta tom="perigo" className="mb-4">Cancelada em {formatarDataHora(o.cancelada_em)}: {o.cancelada_motivo}</Alerta> : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {o.venda_id || o.venda_numero ? (
            <ItensDaVendaOs
              empresaId={empresaId}
              vendaId={o.venda_id}
              vendaNumero={o.venda_numero}
              forma={o.entrega_forma}
              endereco={o.entrega_endereco}
              itens={(itensVenda ?? []) as unknown as ItemDaVendaOs[]}
              linkVenda={ctx.pode("gestao.vender")}
            />
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>Serviços</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Table>
                <THead>
                  <Tr>
                    <Th>Serviço</Th>
                    <Th className="text-right">Quantidade</Th>
                    <Th className="text-right">Tempo estimado</Th>
                    <Th className="text-right">Valor</Th>
                  </Tr>
                </THead>
                <TBody>
                  {(itens ?? []).map((i) => (
                    <Tr key={i.id}>
                      <Td>
                        {i.descricao}
                        {(i.servico as { setor?: string | null } | null)?.setor ? <span className="block text-xs text-muted-foreground">{(i.servico as { setor: string }).setor}</span> : null}
                      </Td>
                      <Td className="text-right">
                        {String(i.quantidade).replace(".", ",")} {i.unidade}
                      </Td>
                      <Td className="text-right">{formatarMinutos(i.minutos_estimados)}</Td>
                      <Td className="text-right">{formatarMoeda(Number(i.valor_unitario) * Number(i.quantidade))}</Td>
                    </Tr>
                  ))}
                  <Tr>
                    <Td className="font-semibold">{listaProdutos.length ? "Total dos serviços" : "Total"}</Td>
                    <Td />
                    <Td className="text-right font-semibold">{formatarMinutos(o.minutos_estimados)}</Td>
                    <Td className="text-right font-semibold">{formatarMoeda(listaProdutos.length ? o.valor_servicos : o.valor_total)}</Td>
                  </Tr>
                </TBody>
              </Table>
              {o.descricao ? (
                <div>
                  <p className="text-xs font-medium text-muted-foreground">O que fazer</p>
                  <p className="whitespace-pre-wrap text-sm">{o.descricao}</p>
                </div>
              ) : null}
              {o.observacoes ? (
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Observações internas</p>
                  <p className="whitespace-pre-wrap text-sm">{o.observacoes}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>
          {listaProdutos.length ? (
            <Card data-testid="os-produtos">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
                <CardTitle>Produtos usados</CardTitle>
                {podeNfeProdutos ? (
                  <Button asChild variante="secundario" tamanho="sm">
                    <Link href={`/e/${empresaId}/notas-produto/nova?os=${o.id}`}>
                      <FileCheck2 /> {o.nfe_emissao_id ? "Emitir outra NF-e dos produtos" : "Emitir NF-e dos produtos"}
                    </Link>
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-3">
                <Table>
                  <THead>
                    <Tr>
                      <Th>Produto</Th>
                      <Th className="text-right">Quantidade</Th>
                      <Th className="text-right">Preço</Th>
                      <Th className="text-right">Valor</Th>
                    </Tr>
                  </THead>
                  <TBody>
                    {listaProdutos.map((p) => (
                      <Tr key={p.id}>
                        <Td>
                          {p.descricao}
                          <span className="block text-xs text-muted-foreground">
                            Cód. {p.codigo}
                            {p.pecas != null ? ` · ${String(p.pecas).replace(".", ",")} peça(s)${p.comprimento_m != null ? ` de ${String(p.comprimento_m).replace(".", ",")} m` : ""}` : ""}
                            {Number(p.desconto) ? ` · desconto ${formatarMoeda(p.desconto)}` : ""}
                          </span>
                        </Td>
                        <Td className="text-right">
                          {String(Number(p.quantidade)).replace(".", ",")} {p.unidade.toLowerCase()}
                        </Td>
                        <Td className="text-right">{formatarMoeda(p.preco_unitario)}</Td>
                        <Td className="text-right">{formatarMoeda(p.total)}</Td>
                      </Tr>
                    ))}
                    <Tr>
                      <Td className="font-semibold">Total dos produtos</Td>
                      <Td />
                      <Td />
                      <Td className="text-right font-semibold">{formatarMoeda(o.valor_produtos)}</Td>
                    </Tr>
                  </TBody>
                </Table>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
                  <span className="text-muted-foreground" data-testid="os-estoque">
                    {o.estoque_baixado_em
                      ? `Saíram do estoque em ${formatarDataHora(o.estoque_baixado_em)} (na entrega).`
                      : etapa === "cancelada"
                        ? "OS cancelada: nada saiu do estoque."
                        : "Saem do estoque quando a OS for entregue."}
                    {o.nfe_emissao_id ? " NF-e dos produtos emitida." : ""}
                  </span>
                  <span>
                    Total da OS (serviços + produtos): <strong>{formatarMoeda(o.valor_total)}</strong>
                  </span>
                </div>
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>Fotos</CardTitle>
            </CardHeader>
            <CardContent>
              <FotosOs
                empresaId={empresaId}
                osId={o.id}
                etapa={etapa}
                podeEnviar={etapa !== "cancelada"}
                fotos={(fotos ?? []).map((f) => ({
                  id: f.id,
                  momento: f.momento,
                  legenda: f.legenda,
                  mime: f.mime,
                  podeExcluir: ctx.pode("os.gerenciar") || (f.enviado_por === ctx.sessao.usuarioId && !fechada),
                }))}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Histórico</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-2 text-sm">
                {(eventos ?? []).map((e) => (
                  <li key={e.id} className="flex flex-wrap gap-x-2 border-l-2 border-border pl-3">
                    <span className="font-medium">
                      {e.tipo === "etapa" ? `${ETAPA[(e.de_etapa ?? "fila") as EtapaOs]?.rotulo ?? e.de_etapa} → ${ETAPA[(e.para_etapa ?? "fila") as EtapaOs]?.rotulo ?? e.para_etapa}` : ROTULO_EVENTO[e.tipo] ?? e.tipo}
                    </span>
                    {e.detalhe ? <span className="text-muted-foreground">{e.detalhe}</span> : null}
                    <span className="text-xs text-muted-foreground">
                      {formatarDataHora(e.em)}
                      {(e.usuario as { nome?: string } | null)?.nome ? ` · ${(e.usuario as { nome?: string }).nome}` : ""}
                    </span>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>
        <div className="space-y-4">
          {Number(o.valor_total) > 0 || Number(o.valor_recebido) > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Pagamento</CardTitle>
              </CardHeader>
              <CardContent>
                <RecebimentosOs empresaId={empresaId} osId={o.id} />
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>Tempos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div>
                <div className="flex justify-between">
                  <span>Execução × estimado</span>
                  <strong className={and.situacao === "estourou" ? "text-perigo" : undefined}>
                    {formatarMinutos(exec)} / {formatarMinutos(o.minutos_estimados)}
                  </strong>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className={and.situacao === "estourou" ? "h-full bg-perigo" : and.situacao === "perto" ? "h-full bg-alerta" : "h-full bg-sucesso"}
                    style={{ width: `${Math.min(and.percentual, 100)}%` }}
                  />
                </div>
              </div>
              <dl className="space-y-1.5">
                {tempos.map((t) => (
                  <div key={t.rotulo} className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">{t.rotulo}</dt>
                    <dd>{t.valor === null ? "—" : formatarMinutos(t.valor)}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Cliente e entrega</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-sm">
              <p>{o.cliente_nome}</p>
              {o.cliente_telefone ? <p>{formatarTelefone(o.cliente_telefone)}</p> : null}
              {o.cliente_documento ? <p>{formatarDocumento(o.cliente_documento)}</p> : null}
              <p className="pt-2">
                <span className="text-muted-foreground">Responsável:</span> {pessoa?.nome ?? "—"}
              </p>
              {o.prazo_recombinacoes > 0 ? (
                <div className="space-y-0.5" data-testid="os-prazo-recombinado">
                  <p>
                    <span className="text-muted-foreground">Prazo original:</span>{" "}
                    {o.prazo_original ? <span className="line-through decoration-muted-foreground/60">{formatarDataHora(o.prazo_original)}</span> : "sem prazo combinado (só a previsão)"}
                  </p>
                  <p className="font-medium">
                    <span className="text-muted-foreground">Novo prazo combinado:</span> {formatarEntrega(entrega)}
                    {o.prazo_recombinacoes > 1 ? <span className="text-xs text-muted-foreground"> ({o.prazo_recombinacoes}ª vez)</span> : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Combinado por {o.prazo_recombinado_por_nome ?? "—"}
                    {o.prazo_recombinado_em ? ` em ${formatarDataHora(o.prazo_recombinado_em)}` : ""}
                    {o.prazo_recombinado_motivo ? ` · ${o.prazo_recombinado_motivo}` : ""}
                  </p>
                </div>
              ) : (
                <p>
                  <span className="text-muted-foreground">{o.prazo ? "Prazo combinado" : "Previsão"}:</span> {formatarEntrega(entrega)}
                </p>
              )}
              {!fechada ? (
                <div className="pt-1">
                  <NovoPrazoOs empresaId={empresaId} osId={o.id} prazoAtual={o.prazo} />
                </div>
              ) : null}
              {o.prazo && o.previsao ? (
                <p>
                  <span className="text-muted-foreground">Previsão na abertura:</span> {formatarEntrega(o.previsao)}
                </p>
              ) : null}
              {aviso ? (
                <p className={aviso.tom === "perigo" ? "text-perigo" : aviso.tom === "alerta" ? "text-alerta" : aviso.tom === "sucesso" ? "text-sucesso" : "text-muted-foreground"} data-testid="os-aviso-whatsapp">
                  {aviso.rotulo}
                  {o.aviso_whatsapp_em ? ` em ${formatarDataHora(o.aviso_whatsapp_em)}` : ""}
                  {o.aviso_whatsapp === "falhou" && o.aviso_whatsapp_erro ? `: ${o.aviso_whatsapp_erro}` : ""}
                </p>
              ) : null}
              {o.entregue_em ? (
                <div className="space-y-1 border-t border-border pt-2">
                  <p>
                    <span className="text-muted-foreground">Entregue:</span> {formatarDataHora(o.entregue_em)}
                    {o.retirado_por ? ` · retirado por ${o.retirado_por}` : ""}
                    {o.retirado_documento ? ` (doc. ${o.retirado_documento})` : ""}
                  </p>
                  {o.entregador_nome ? (
                    <p data-testid="os-entregador">
                      <span className="text-muted-foreground">Entregador:</span> {o.entregador_nome}
                      {o.entregador_veiculo ? ` · ${o.entregador_veiculo}` : ""}
                      {o.entregador_telefone ? ` · ${formatarTelefone(o.entregador_telefone)}` : ""}
                    </p>
                  ) : null}
                  {o.assinatura_caminho ? (
                    // eslint-disable-next-line @next/next/no-img-element -- assinatura privada por link temporário
                    <img src={`/api/os/${empresaId}/assinatura/${o.id}`} alt={`Assinatura de ${o.retirado_por ?? "quem retirou"}`} className="h-20 w-auto rounded border border-border bg-white p-1" data-testid="os-assinatura" />
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
