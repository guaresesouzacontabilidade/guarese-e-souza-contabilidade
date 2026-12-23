import type { Metadata } from "next";
import Link from "next/link";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Alerta } from "@/components/ui/feedback";
import { NovoMdfe, type CteDisponivel } from "@/components/mdfe/novo-mdfe";
import type { MotoristaCadastro, VeiculoCadastro } from "@/components/mdfe/cadastros";
import type { PedidoMdfe } from "@/lib/mdfe-emissao/acoes";
import { parametro } from "@/lib/busca";
import { mensagemErro } from "@/lib/acoes";
import { envServidor } from "@/lib/env-servidor";

export const metadata: Metadata = { title: "Novo MDF-e" };

/** Início da janela dos CT-e que podem entrar no MDF-e (60 dias). */
function desde60Dias() {
  return new Date(Date.now() - 60 * 86_400_000).toISOString();
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NovoMdfePagina({ params, searchParams }: PageProps<"/e/[empresaId]/mdfe/novo">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoEmpresa(empresaId);
  if (!ctx.pode("cte.emitir")) return <Alerta tom="alerta">Seu acesso não inclui a emissão de MDF-e desta empresa.</Alerta>;
  const base = `/e/${empresaId}/mdfe`;
  const corrigirId = parametro(sp, "corrigir");

  const { data: cfg } = await ctx.supabase.from("mdfe_config").select("ativa, ambiente, rntrc, emitente_id, seguradora_nome, ciot_antt_ativo, ciot_antt_ambiente, recebimento_tipo, recebimento_pix, recebimento_banco, recebimento_agencia").eq("empresa_id", empresaId).maybeSingle();
  if (!cfg?.rntrc || !cfg.emitente_id || !cfg.seguradora_nome) {
    return (
      <>
        <CabecalhoPagina titulo="Novo MDF-e" voltar={{ href: base, rotulo: "MDF-e" }} />
        <Alerta tom="alerta">O escritório ainda não configurou a emissão de MDF-e desta empresa (estabelecimento, RNTRC e seguro da carga). Fale com o escritório.</Alerta>
      </>
    );
  }
  const ambiente = cfg.ambiente as "homologacao" | "producao";
  const desde = desde60Dias();
  const [{ data: ctes0, error }, { data: ocupados }, { data: cad }, { data: corrigir }] = await Promise.all([
    ctx.supabase
      .from("cte_emissoes")
      .select("id, numero, serie, chave, autorizada_em, tomador_nome, municipio_inicio, uf_inicio, municipio_fim, uf_fim, valor_total, valor_carga, peso_kg, averbacao_numero, produto:dados->carga->>produto")
      .eq("empresa_id", empresaId)
      .eq("situacao", "autorizada")
      .eq("ambiente", ambiente)
      .gte("autorizada_em", desde)
      .order("autorizada_em", { ascending: false })
      .limit(300),
    ctx.supabase
      .from("mdfe_emissoes")
      .select("id, cte_chaves")
      .eq("empresa_id", empresaId)
      .in("situacao", ["na_fila", "enviando", "aguardando", "falha", "autorizada", "encerrando", "cancelando"]),
    ctx.supabase.rpc("mdfe_cadastros", { p_empresa_id: empresaId }),
    corrigirId && UUID.test(corrigirId)
      ? ctx.supabase.from("mdfe_emissoes").select("id, numero, situacao, pedido").eq("id", corrigirId).eq("empresa_id", empresaId).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  if (error) return <Alerta tom="perigo">Não foi possível carregar os CT-e: {mensagemErro(error)}</Alerta>;
  const usados = new Set((ocupados ?? []).flatMap((m) => m.cte_chaves));
  const ctes = (ctes0 ?? [])
    .filter((c) => c.chave && !usados.has(c.chave))
    .map((c) => ({ ...c, numero: Number(c.numero), valor_total: Number(c.valor_total), valor_carga: c.valor_carga == null ? null : Number(c.valor_carga), peso_kg: c.peso_kg == null ? null : Number(c.peso_kg) })) as CteDisponivel[];
  const c = cad as unknown as { veiculos: VeiculoCadastro[]; motoristas: MotoristaCadastro[] };
  const correcao = corrigir && corrigir.situacao === "rejeitada" ? { id: corrigir.id, numero: Number(corrigir.numero), pedido: corrigir.pedido as unknown as PedidoMdfe } : null;

  return (
    <>
      <CabecalhoPagina
        titulo={correcao ? `Corrigir o MDF-e nº ${correcao.numero}` : cfg.ativa ? "Novo MDF-e" : "Conferir um MDF-e"}
        descricao="Escolha os CT-e da viagem, o caminhão, as carretas e o motorista. O portal monta os municípios, o percurso, o peso e o valor da carga."
        voltar={{ href: base, rotulo: "MDF-e" }}
      />
      {!c.veiculos.length || !c.motoristas.length ? (
        <Alerta tom="alerta" className="mb-4">
          Antes, cadastre {!c.veiculos.length ? "o caminhão" : ""}
          {!c.veiculos.length && !c.motoristas.length ? " e " : ""}
          {!c.motoristas.length ? "o motorista" : ""} em{" "}
          <Link href={`${base}/cadastros`} className="font-medium underline">
            Caminhões e motoristas
          </Link>
          .
        </Alerta>
      ) : null}
      <NovoMdfe empresaId={empresaId} documentoEmpresa={ctx.acesso.documento} ativa={cfg.ativa} ambiente={ambiente} ctes={ctes} veiculos={c.veiculos} motoristas={c.motoristas}
        corrigir={correcao}
        ciotAntt={
          cfg.ciot_antt_ativo && envServidor.anttCiotChave()
            ? { ambiente: cfg.ciot_antt_ambiente, recebimento: { tipo: cfg.recebimento_tipo, pix: cfg.recebimento_pix, banco: cfg.recebimento_banco, agencia: cfg.recebimento_agencia } }
            : null
        }
      />
    </>
  );
}
