import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardCheck, MapPinned, Plus, Settings2, Truck } from "lucide-react";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina, Indicador } from "@/components/ui/pagina";
import { Alerta, EstadoVazio } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";
import { SeletorCompetencia } from "@/components/calculos/seletor-competencia";
import { AtualizarEnquanto } from "@/components/ui/atualizar-enquanto";
import { ConsultarAbertos } from "@/components/mdfe/acoes-mdfe";
import { CiotGerados } from "@/components/mdfe/ciot-antt";
import { competenciaAtual, lerCompetencia, listaCompetencias, ultimoDiaDoMes } from "@/lib/competencia";
import { parametro } from "@/lib/busca";
import { mensagemErro } from "@/lib/acoes";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarDataHora } from "@/lib/formatos";
import { certificadoValido } from "@/lib/nfe-emissao/rotulos";
import { EM_ANDAMENTO_MDFE, SITUACAO_MDFE, type SituacaoMdfe } from "@/lib/mdfe-emissao/rotulos";

export const metadata: Metadata = { title: "MDF-e (manifesto)" };

/** Autorizado há mais de 5 dias (a SEFAZ passa a bloquear a placa). */
function antigo(autorizadaEm: string | null) {
  return Boolean(autorizadaEm && Date.now() - new Date(autorizadaEm).getTime() > 5 * 86_400_000);
}

const placa = (p: string) => (/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3)}` : p);

export default async function ListaMdfe({ params, searchParams }: PageProps<"/e/[empresaId]/mdfe">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoEmpresa(empresaId);
  const configurar = ctx.pode("cte.configurar");
  const emitir = ctx.pode("cte.emitir");
  if (!emitir && !configurar) return <Alerta tom="alerta">Seu acesso não inclui a emissão de MDF-e desta empresa.</Alerta>;
  const base = `/e/${empresaId}/mdfe`;
  const comp = lerCompetencia(parametro(sp, "competencia")) ?? competenciaAtual();
  const fim = ultimoDiaDoMes(comp);

  const campos = "id, created_at, autorizada_em, numero, serie, placa, motoristas, uf_inicio, uf_fim, municipios_carregamento, municipios_descarga, qtd_cte, valor_carga, peso_kg, situacao, ambiente";
  const [{ data: cfg }, { data: lista0, error }, { data: abertos }, { data: cert }] = await Promise.all([
    ctx.supabase.from("mdfe_config").select("ativa, ambiente, rntrc, emitente_id, seguradora_nome").eq("empresa_id", empresaId).maybeSingle(),
    ctx.supabase
      .from("mdfe_emissoes")
      .select(campos)
      .eq("empresa_id", empresaId)
      .gte("created_at", `${comp}T00:00:00-03:00`)
      .lte("created_at", `${fim}T23:59:59-03:00`)
      .order("created_at", { ascending: false })
      .limit(300),
    // Em viagem (sem encerrar), de qualquer mês
    ctx.supabase.from("mdfe_emissoes").select(campos).eq("empresa_id", empresaId).in("situacao", ["autorizada", "encerrando"]).order("autorizada_em").limit(100),
    ctx.supabase.from("certificados_digitais").select("valido_ate").eq("empresa_id", empresaId).is("revogado_em", null).maybeSingle(),
  ]);
  if (error) return <Alerta tom="perigo">Não foi possível carregar os MDF-e: {mensagemErro(error)}</Alerta>;
  const lista = lista0 ?? [];
  const emViagem = abertos ?? [];
  const ativa = Boolean(cfg?.ativa);
  const configurada = Boolean(cfg?.rntrc && cfg.emitente_id && cfg.seguradora_nome);
  const andamento = [...lista, ...emViagem].some((n) => EM_ANDAMENTO_MDFE.includes(n.situacao as SituacaoMdfe));
  const certificadoOk = certificadoValido(cert?.valido_ate);
  const antigos = emViagem.filter((m) => antigo(m.autorizada_em));

  const linha = (n: (typeof lista)[number]) => {
    const s = SITUACAO_MDFE[n.situacao as SituacaoMdfe];
    return (
      <Tr key={n.id}>
        <Td className="whitespace-nowrap">
          <Link href={`${base}/${n.id}`} className="font-medium underline-offset-4 hover:underline">
            {formatarDataHora(n.autorizada_em ?? n.created_at)}
          </Link>
        </Td>
        <Td className="numero whitespace-nowrap">
          {n.numero}
          <span className="block text-xs text-muted-foreground">série {n.serie}</span>
        </Td>
        <Td className="whitespace-nowrap">
          <span className="font-medium">{placa(n.placa)}</span>
          <span className="block max-w-48 truncate text-xs text-muted-foreground">{n.motoristas}</span>
        </Td>
        <Td className="text-sm">
          {n.municipios_carregamento}/{n.uf_inicio} → {n.municipios_descarga}/{n.uf_fim}
          <span className="block text-xs text-muted-foreground">
            {n.qtd_cte} CT-e · {Number(n.peso_kg).toLocaleString("pt-BR", { maximumFractionDigits: 4 })} kg
          </span>
        </Td>
        <Td className="text-right numero whitespace-nowrap">{formatarMoeda(n.valor_carga)}</Td>
        <Td>
          <Badge variante={s.tom}>{s.rotulo}</Badge>
          {n.ambiente === "homologacao" ? (
            <Badge variante="contorno" className="ml-1">
              teste
            </Badge>
          ) : null}
        </Td>
      </Tr>
    );
  };
  const cabecalho = (
    <THead>
      <Tr>
        <Th>Data</Th>
        <Th>Número</Th>
        <Th>Placa e motorista</Th>
        <Th>Viagem</Th>
        <Th className="text-right">Valor da carga</Th>
        <Th>Situação</Th>
      </Tr>
    </THead>
  );

  const { data: ciots } = await ctx.supabase
    .from("ciot_operacoes")
    .select("id, ciot, situacao, ambiente, placa, valor_frete, inicio_viagem, created_at, mensagem")
    .eq("empresa_id", empresaId)
    .order("created_at", { ascending: false })
    .limit(30);
  return (
    <>
      <CabecalhoPagina
        titulo="MDF-e (manifesto da viagem)"
        descricao="O manifesto que acompanha o caminhão: junta os CT-e da viagem, o caminhão, as carretas e o motorista. Encerre o MDF-e quando a carga for entregue."
        acoes={
          <>
            <SeletorCompetencia valor={comp.slice(0, 7)} opcoes={listaCompetencias(24, 0)} rotulo="Mês" />
            <Button asChild variante="contorno">
              <Link href={`${base}/cadastros`}>
                <Truck /> Caminhões e motoristas
              </Link>
            </Button>
            {configurar ? (
              <Button asChild variante="contorno">
                <Link href={`${base}/configuracao`}>
                  <Settings2 /> Configurar emissão
                </Link>
              </Button>
            ) : null}
            {emitir && configurada ? (
              <Button asChild variante={ativa ? undefined : "contorno"}>
                <Link href={`${base}/novo`}>{ativa ? <Plus /> : <ClipboardCheck />} {ativa ? "Novo MDF-e" : "Conferir um MDF-e"}</Link>
              </Button>
            ) : null}
          </>
        }
      />
      <AtualizarEnquanto ativo={andamento} intervaloMs={3000} />

      {!ativa ? (
        <Alerta tom="alerta" className="mb-4" titulo="Emissão desconectada">
          {configurar ? (
            <>
              Para ligar o MDF-e: {certificadoOk ? "certificado digital válido ✔" : "cadastre o certificado digital A1 em Notas automáticas"}; informe o RNTRC, a seguradora e a
              apólice; registre a autorização do cliente e ligue em{" "}
              <Link href={`${base}/configuracao`} className="font-medium underline">
                Configurar emissão
              </Link>
              . {configurada ? "Enquanto isso, o cliente já pode conferir o MDF-e (prévia sem valor fiscal)." : null} Nenhum MDF-e é enviado à SEFAZ enquanto a emissão estiver
              desligada.
            </>
          ) : configurada ? (
            "O escritório ainda não ligou a emissão de MDF-e (falta o certificado digital ou a autorização). Você já pode cadastrar os caminhões e motoristas e conferir o MDF-e de uma viagem, sem valor fiscal."
          ) : (
            "O escritório ainda não configurou a emissão de MDF-e para a sua empresa. Enquanto isso, cadastre os caminhões, as carretas e os motoristas."
          )}
        </Alerta>
      ) : cfg?.ambiente === "homologacao" ? (
        <Alerta tom="info" className="mb-4" titulo="Emissão em teste (homologação)">
          Os MDF-e desta empresa saem no ambiente de testes da SEFAZ, sem valor fiscal. O escritório passa para produção depois de conferir.
        </Alerta>
      ) : null}
      {antigos.length ? (
        <Alerta tom="alerta" className="mb-4" titulo="MDF-e sem encerrar há mais de 5 dias">
          A SEFAZ bloqueia novos MDF-e da mesma placa enquanto houver manifesto aberto. Encerre: {antigos.map((m) => `nº ${m.numero} (${placa(m.placa)})`).join(", ")}.
        </Alerta>
      ) : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Indicador rotulo="Em viagem (sem encerrar)" valor={emViagem.length} icone={MapPinned} tom={emViagem.length ? "alerta" : "neutro"} />
        <Indicador rotulo="MDF-e no mês" valor={lista.filter((n) => !["rejeitada", "descartada"].includes(n.situacao)).length} />
        <Indicador
          rotulo="Rejeitados ou sem resposta"
          valor={lista.filter((n) => ["rejeitada", "falha"].includes(n.situacao)).length}
          tom={lista.some((n) => ["rejeitada", "falha"].includes(n.situacao)) ? "alerta" : "neutro"}
        />
      </div>

      {emViagem.length ? (
        <Card className="mb-4">
          <CardContent className="p-0 sm:p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
              <h2 className="text-sm font-semibold text-titulo">Em viagem: encerre quando a carga for entregue</h2>
              {ativa && certificadoOk ? <ConsultarAbertos empresaId={empresaId} /> : null}
            </div>
            <Table>
              {cabecalho}
              <TBody>{emViagem.map(linha)}</TBody>
            </Table>
          </CardContent>
        </Card>
      ) : ativa && certificadoOk ? (
        <div className="mb-4 flex justify-end">
          <ConsultarAbertos empresaId={empresaId} />
        </div>
      ) : null}

      <Card>
        <CardContent className="p-0 sm:p-0">
          {lista.length ? (
            <Table>
              {cabecalho}
              <TBody>{lista.map(linha)}</TBody>
            </Table>
          ) : (
            <EstadoVazio
              icone={MapPinned}
              titulo="Nenhum MDF-e neste mês"
              descricao={ativa ? "Use “Novo MDF-e” com os CT-e da viagem." : "Quando a emissão estiver ligada, os MDF-e emitidos aparecem aqui."}
            />
          )}
        </CardContent>
      </Card>
      <CiotGerados empresaId={empresaId} itens={(ciots ?? []).map((c) => ({ ...c, valor_frete: c.valor_frete == null ? null : Number(c.valor_frete) }))} podeAgir={emitir} />
    </>
  );
}
