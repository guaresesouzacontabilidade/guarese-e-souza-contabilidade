import type { Metadata } from "next";
import Link from "next/link";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Alerta } from "@/components/ui/feedback";
import { FormAlerta } from "@/components/alertas/form-alerta";
import { TIPOS_ALERTA } from "@/lib/alertas/tipos";
import { formatarData } from "@/lib/formatos";

export const metadata: Metadata = { title: "Meus alertas" };

/**
 * Alertas personalizados: cada pessoa escolhe o que quer ser avisada nesta
 * empresa. Os avisos chegam no sino do portal e no aparelho (quando ativado),
 * e por e-mail se marcar. Só aparecem os alertas do que a pessoa pode ver.
 */
export default async function PaginaAlertas({ params }: PageProps<"/e/[empresaId]/alertas">) {
  const { empresaId } = await params;
  const ctx = await obterContextoEmpresa(empresaId);
  const verFin = ctx.pode("financeiro.ver") && !ctx.acesso.ferramentas_desligadas.includes("financeiro");
  const disponiveis = TIPOS_ALERTA.filter((t) => (t.permissao === "financeiro.ver" ? verFin : ctx.pode("documentos.ver")));
  if (!disponiveis.length) return <Alerta tom="alerta">Seu acesso nesta empresa não inclui o financeiro nem os documentos, então não há alertas para configurar.</Alerta>;

  const [{ data: meus }, { data: previa }] = await Promise.all([
    ctx.supabase.from("alertas_pessoais").select("tipo, ativo, parametro, por_email, ultimo_aviso_em").eq("empresa_id", empresaId),
    ctx.supabase.rpc("alertas_previa", { p_empresa_id: empresaId }),
  ]);
  const porTipo = new Map((meus ?? []).map((a) => [a.tipo, a]));
  const ocultos = TIPOS_ALERTA.length - disponiveis.length;

  return (
    <>
      <CabecalhoPagina
        titulo="Meus alertas"
        descricao="Escolha o que você quer ser avisado nesta empresa e com quanta antecedência. Os avisos chegam no sino do portal e no celular (se os avisos no aparelho estiverem ativados); por e-mail só se você marcar."
      />

      <section className="mb-6 overflow-hidden rounded-xl border border-border bg-card" aria-labelledby="alertas-titulo">
        <h2 id="alertas-titulo" className="border-b border-border px-5 py-3 text-sm font-semibold">
          Alertas desta empresa
        </h2>
        <div className="divide-y divide-border">
          {disponiveis.map((t) => {
            const a = porTipo.get(t.tipo);
            return (
              <div key={t.tipo}>
                <FormAlerta empresaId={empresaId} tipo={t.tipo} atual={a ? { ativo: a.ativo, parametro: Number(a.parametro), por_email: a.por_email } : null} />
                {a?.ultimo_aviso_em ? <p className="-mt-2 px-5 pb-3 text-xs text-muted-foreground">Último aviso em {formatarData(a.ultimo_aviso_em)}.</p> : null}
              </div>
            );
          })}
        </div>
        {ocultos ? <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">Alguns alertas não aparecem porque seu acesso não inclui o financeiro ou os documentos desta empresa.</p> : null}
      </section>

      <section className="rounded-xl border border-border bg-card" aria-labelledby="previa-titulo">
        <h2 id="previa-titulo" className="border-b border-border px-5 py-3 text-sm font-semibold">
          O que seus alertas avisariam hoje
        </h2>
        {previa?.length ? (
          <ul className="divide-y divide-border" data-testid="previa-alertas">
            {previa.map((p) => (
              <li key={p.tipo} className="px-5 py-3">
                <Link href={p.link as never} className="font-medium text-primary underline-offset-2 hover:underline">
                  {p.titulo}
                </Link>
                <p className="text-sm text-muted-foreground">{p.corpo}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-4 text-sm text-muted-foreground">Nada para avisar hoje com os alertas ligados.</p>
        )}
        <p className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
          Os avisos saem uma vez por dia, pela manhã, sem repetir o mesmo aviso no mesmo dia. Para receber no celular, ative os avisos no aparelho em{" "}
          <Link href="/conta" className="text-primary underline-offset-2 hover:underline">
            Minha conta
          </Link>
          .
        </p>
      </section>
    </>
  );
}
