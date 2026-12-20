import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { Logo } from "@/components/marca/logo";
import { obterEscritorioPublico } from "@/lib/auth/escritorio-publico";
import { NOME_SISTEMA } from "@/lib/marca/sistema";
import { FormularioLogin } from "./formulario-login";

export const metadata: Metadata = { title: "Entrar" };

const AVISOS: Record<string, string> = {
  inativo: "Seu acesso está desativado. Fale com o escritório.",
  sessao: "Sua sessão foi encerrada. Entre novamente.",
  saiu: "Você saiu do portal com segurança.",
  fechado: "Por segurança, a sessão foi encerrada porque o portal foi fechado. Entre novamente.",
  parado: "Por segurança, a sessão foi encerrada depois de 8 horas sem uso. Entre novamente.",
  link: "O link utilizado é inválido ou passou do prazo (os links valem 1 hora). Use “Esqueci minha senha” ou peça ao escritório um novo link de acesso.",
  senha: "Senha definida com sucesso. Entre com sua nova senha.",
};

export default async function PaginaLogin({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const proximo = typeof sp.proximo === "string" ? sp.proximo : undefined;
  const motivo = typeof sp.motivo === "string" ? sp.motivo : typeof sp.erro === "string" ? sp.erro : null;
  const esc = await obterEscritorioPublico();

  // O que se faz no portal, em três linhas objetivas (sem ícones decorativos)
  const funcoes = [
    ["Documentos", "Envio pelo computador ou pelo celular, com a conferência do escritório."],
    ["Prazos e guias", "Pendências do mês, guias de impostos e vencimentos com aviso antes."],
    ["Gestão da empresa", "Financeiro, vendas, notas fiscais e relatórios da própria empresa."],
  ] as const;

  return (
    <div className="grid w-full max-w-5xl overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--sombra-card)] md:grid-cols-[1.05fr_1fr]">
      {/* Lado institucional: verde profundo, a marca e o que o portal faz */}
      <section className="flex flex-col justify-between gap-8 bg-primary px-6 py-7 text-primary-foreground sm:px-10 sm:py-10">
        <div className="flex items-center gap-3">
          {esc.logoUrl ? (
            <span className="rounded-lg bg-white px-3 py-2">
              <Logo logoUrl={esc.logoUrl} className="h-10" />
            </span>
          ) : (
            <>
              <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white">
                <Logo versao="simbolo" className="h-8" />
              </span>
              <span className="leading-none">
                <span className="block font-marca text-xl font-bold tracking-[0.02em]">CATARINENSE</span>
                <span className="mt-1 block text-[11px] font-semibold tracking-[0.45em] text-primary-foreground/75">TECH</span>
              </span>
            </>
          )}
        </div>
        <div className="hidden space-y-6 md:block">
          <div className="space-y-3">
            <h1 className="text-[1.65rem] font-semibold leading-snug tracking-tight text-primary-foreground">{esc.descricao_sistema || NOME_SISTEMA}</h1>
            <p className="max-w-md text-sm leading-relaxed text-primary-foreground/80">{esc.mensagem_login}</p>
          </div>
          <ol className="divide-y divide-primary-foreground/15 border-y border-primary-foreground/15">
            {funcoes.map(([titulo, texto], n) => (
              <li key={titulo} className="flex gap-4 py-3">
                <span className="w-6 shrink-0 pt-0.5 text-xs font-semibold tabular-nums text-primary-foreground/60">{String(n + 1).padStart(2, "0")}</span>
                <span>
                  <span className="block text-sm font-semibold">{titulo}</span>
                  <span className="block text-sm text-primary-foreground/75">{texto}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <p className="hidden items-center gap-2 text-xs text-primary-foreground/70 md:flex">
          <ShieldCheck className="size-4" aria-hidden /> Acesso protegido e dados separados por empresa.
        </p>
      </section>
      {/* Formulário: no celular vira a folha branca logo abaixo da marca */}
      <section className="-mt-4 flex flex-col justify-center rounded-t-2xl bg-card px-6 py-8 sm:px-10 md:mt-0 md:rounded-none">
        <div className="mx-auto w-full max-w-sm">
          <h2 className="mb-1 text-2xl font-semibold tracking-tight">Entrar</h2>
          <p className="mb-6 text-sm text-muted-foreground">Use o e-mail cadastrado pelo escritório.</p>
          <FormularioLogin proximo={proximo} aviso={motivo ? AVISOS[motivo] ?? null : null} />
        </div>
      </section>
    </div>
  );
}
