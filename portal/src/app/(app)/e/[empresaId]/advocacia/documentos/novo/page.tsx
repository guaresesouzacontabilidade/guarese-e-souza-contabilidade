import type { Metadata } from "next";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { AdvIndisponivel } from "@/components/advocacia/comuns";
import { NovoDocumento, type ModeloOpcao } from "@/components/advocacia/documentos";
import { obterContextoAdv } from "@/lib/advocacia/contexto";
import { MODELOS_PRONTOS, modeloPronto } from "@/lib/advocacia/modelos";
import { formatarCnj } from "@/lib/advocacia/rotulos";

export const metadata: Metadata = { title: "Novo documento" };

function parametro(v: string | string[] | undefined, max = 80) {
  return typeof v === "string" ? v.slice(0, max) : undefined;
}

export default async function PaginaNovoDocumentoAdv({ params, searchParams }: PageProps<"/e/[empresaId]/advocacia/documentos/novo">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoAdv(empresaId);
  if (!ctx.advogado) return <AdvIndisponivel ctx={ctx} empresaId={empresaId} />;
  const base = `/e/${empresaId}/advocacia`;
  const [{ data: proprios }, { data: clientes }, { data: processos }] = await Promise.all([
    ctx.supabase.from("adv_modelos").select("id, titulo, descricao, categoria, base_codigo").eq("empresa_id", empresaId).eq("ativo", true).order("titulo"),
    ctx.supabase.from("adv_clientes").select("id, nome").eq("empresa_id", empresaId).eq("ativo", true).order("nome").limit(2000),
    ctx.supabase.from("adv_processos").select("id, numero, titulo, cliente_id").eq("empresa_id", empresaId).neq("situacao", "arquivado").order("updated_at", { ascending: false }).limit(2000),
  ]);
  const modelos: ModeloOpcao[] = [
    ...(proprios ?? []).map((m) => ({
      valor: `proprio:${m.id}`,
      titulo: m.titulo,
      descricao: m.descricao ?? "Modelo do escritório",
      categoria: m.categoria,
      pedeProcesso: Boolean(modeloPronto(m.base_codigo)?.pedeProcesso),
      proprio: true,
    })),
    ...MODELOS_PRONTOS.map((m) => ({ valor: `pronto:${m.codigo}`, titulo: m.titulo, descricao: m.descricao, categoria: m.categoria, pedeProcesso: m.pedeProcesso, proprio: false })),
  ];
  const modelo = parametro(sp.modelo);
  const clienteId = parametro(sp.cliente, 40);
  const processoId = parametro(sp.processo, 40);

  return (
    <>
      <CabecalhoPagina
        titulo="Novo documento"
        descricao="Escolha o modelo, o cliente e, nas peças, o processo. O texto sai preenchido e você revisa antes de imprimir."
        voltar={{ href: `${base}/documentos`, rotulo: "Documentos" }}
      />
      <NovoDocumento
        empresaId={empresaId}
        modelos={modelos}
        clientes={(clientes ?? []).map((c) => ({ id: c.id, rotulo: c.nome }))}
        processos={(processos ?? []).map((p) => ({ id: p.id, cliente_id: p.cliente_id, rotulo: p.numero ? `${formatarCnj(p.numero)} — ${p.titulo}` : p.titulo }))}
        inicial={{
          modelo: modelos.some((m) => m.valor === modelo) ? modelo : undefined,
          clienteId: (clientes ?? []).some((c) => c.id === clienteId) ? clienteId : undefined,
          processoId: (processos ?? []).some((p) => p.id === processoId) ? processoId : undefined,
        }}
      />
    </>
  );
}
