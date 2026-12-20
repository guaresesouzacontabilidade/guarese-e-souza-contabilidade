import type { Metadata } from "next";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina, urlCom } from "@/components/ui/pagina";
import { AtualizarAoVivo } from "@/components/tempo-real/atualizar-ao-vivo";
import { AbasLink } from "@/components/ui/abas";
import { Alerta } from "@/components/ui/feedback";
import { ListaConversas, type LinhaConversa } from "@/components/mensagens/lista";
import { NovaConversa } from "@/components/mensagens/conversa";
import { competenciaAtual, listaCompetencias, somarMeses } from "@/lib/competencia";
import { parametro } from "@/lib/busca";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { CampoBusca } from "@/components/ui/campo-busca";
import { DEPARTAMENTOS, lerDepartamento } from "@/lib/mensagens/departamentos";

export const metadata: Metadata = { title: "Mensagens" };

export default async function MensagensEmpresa({ params, searchParams }: PageProps<"/e/[empresaId]/mensagens">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoEmpresa(empresaId);
  if (!ctx.pode("mensagens.usar")) return <Alerta tom="alerta">Seu acesso não inclui a central de mensagens desta empresa.</Alerta>;
  const filtro = parametro(sp, "filtro", ["abertas", "resolvidas", "todas"]) || "abertas";
  const base = `/e/${empresaId}/mensagens`;
  const setor = lerDepartamento(parametro(sp, "setor"));
  const busca = parametro(sp, "busca").trim().slice(0, 100);
  // Conversa começada em outra tela ("Tenho uma dúvida"): abre já com setor, assunto e o contexto
  const nova = parametro(sp, "nova") === "1";
  const inicial = nova
    ? { abrir: true, departamento: setor, assunto: parametro(sp, "assunto").slice(0, 200), contexto: parametro(sp, "contexto").slice(0, 500) || null }
    : undefined;

  let q = ctx.supabase
    .from("conversas")
    .select("id, empresa_id, assunto, tipo, status, aguardando, competencia, ultima_mensagem_em, departamento")
    .eq("empresa_id", empresaId)
    .order("ultima_mensagem_em", { ascending: false })
    .limit(200);
  if (filtro === "abertas") q = q.eq("status", "aberta");
  if (filtro === "resolvidas") q = q.eq("status", "resolvida");
  if (setor && !nova) q = q.eq("departamento", setor);
  if (busca) q = q.ilike("assunto", `%${busca.replace(/[%_,()]/g, " ")}%`);
  const [{ data }, { data: leituras }, { data: cat }, { data: esc }] = await Promise.all([
    q,
    ctx.supabase.from("conversa_leituras").select("conversa_id, lida_em").eq("user_id", ctx.sessao.usuarioId),
    ctx.supabase.from("categorias_documento").select("codigo, extensoes").in("codigo", [ctx.equipe ? "esc_outros" : "outros"]),
    ctx.supabase.from("escritorio").select("upload_tamanho_maximo_mb").single(),
  ]);
  const lidas = new Map((leituras ?? []).map((l) => [l.conversa_id, l.lida_em]));
  const conversas: LinhaConversa[] = (data ?? []).map((c) => ({ ...c, nao_lida: !lidas.get(c.id) || lidas.get(c.id)! < c.ultima_mensagem_em }));
  const categoriaAnexo = ctx.equipe && ctx.pode("documentos.publicar") ? "esc_outros" : "outros";

  return (
    <>
      <CabecalhoPagina
        titulo="Mensagens"
        descricao={ctx.equipe ? "Conversas e solicitações com esta empresa." : "Fale com o escritório: dúvidas, solicitações e envio de informações. Tudo fica registrado."}
        acoes={
          <NovaConversa
            empresaId={empresaId}
            equipe={ctx.equipe}
            competencias={listaCompetencias(12, 0)}
            base={base}
            inicial={inicial}
            anexos={{
              categoria: categoriaAnexo,
              competencia: somarMeses(competenciaAtual(), -1).slice(0, 7),
              extensoes: cat?.[0]?.extensoes ?? ["pdf", "jpg", "jpeg", "png"],
              limiteMb: esc?.upload_tamanho_maximo_mb ?? 50,
            }}
          />
        }
      />
      <AbasLink
        ativa={filtro}
        abas={[
          { valor: "abertas", rotulo: "Abertas", href: base },
          { valor: "resolvidas", rotulo: "Resolvidas", href: urlCom(base, {}, { filtro: "resolvidas" }) },
          { valor: "todas", rotulo: "Todas", href: urlCom(base, {}, { filtro: "todas" }) },
        ]}
      />
      {/* Setor e pesquisa pelo assunto */}
      <div className="mb-4 space-y-3">
        <nav aria-label="Setores" className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
          <ul className="flex min-w-max gap-1.5">
            {[["", "Todos os setores"] as const, ...DEPARTAMENTOS].map(([v, r]) => (
              <li key={r}>
                <Link
                  href={urlCom(base, sp, { setor: v || null, nova: null, assunto: null, contexto: null })}
                  aria-current={(setor ?? "") === v && !nova ? "true" : undefined}
                  className={cn(
                    "inline-flex h-8 items-center rounded-full border px-3 text-[13px]",
                    (setor ?? "") === v && !nova ? "border-primary bg-secondary font-medium text-secondary-foreground" : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  {r}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <form role="search" className="flex gap-2">
          {filtro !== "abertas" ? <input type="hidden" name="filtro" value={filtro} /> : null}
          {setor ? <input type="hidden" name="setor" value={setor} /> : null}
          <CampoBusca name="busca" defaultValue={busca} placeholder="Pesquisar pelo assunto" rotulo="Pesquisar conversas" className="flex-1" />
        </form>
      </div>
      <ListaConversas conversas={conversas} lado={ctx.equipe ? "escritorio" : "cliente"} />
      <AtualizarAoVivo canal={`mensagens-${empresaId}`} assinaturas={[{ tabela: "conversas", filtro: `empresa_id=eq.${empresaId}` }]} />
    </>
  );
}
