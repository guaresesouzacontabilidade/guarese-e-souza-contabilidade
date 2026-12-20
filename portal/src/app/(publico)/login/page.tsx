import type { Metadata } from "next";
import { Lock } from "lucide-react";
import { Logo } from "@/components/marca/logo";
import { obterEscritorioPublico } from "@/lib/auth/escritorio-publico";
import { BORDAO_SISTEMA, NOME_SISTEMA } from "@/lib/marca/sistema";
import { LinhasCrescimento } from "@/components/marca/linhas-crescimento";
import { FormularioLogin } from "./formulario-login";
import { chaveDeAcessoAtiva } from "@/lib/auth/chave-acesso";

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
  const [esc, chave] = await Promise.all([obterEscritorioPublico(), chaveDeAcessoAtiva()]);

  return (
    <div className="-mx-4 -mt-8 grid w-[calc(100%+2rem)] overflow-hidden bg-card sm:mx-0 sm:mt-0 sm:w-full sm:max-w-5xl sm:rounded-[1.125rem] sm:border sm:border-border md:grid-cols-[1.25fr_1fr] md:shadow-[var(--shadow-md)]">
      {/* Lado institucional: verde profundo, a marca e as linhas de crescimento (no celular, faixa curta no alto) */}
      <section className="relative isolate flex min-h-[15rem] flex-col items-center justify-center overflow-hidden bg-institucional px-6 pb-12 pt-10 text-institucional-texto md:min-h-[34rem] md:items-start md:justify-start md:gap-14 md:px-10 md:py-10">
        {/* As linhas ficam na metade de baixo, longe do texto */}
        <LinhasCrescimento className="absolute inset-x-0 bottom-0 -z-10 h-[55%] w-full text-white opacity-60 md:h-[48%] md:opacity-100" />
        <div className="flex flex-col items-center gap-3 md:flex-row md:items-center">
          {esc.logoUrl ? (
            <span className="rounded-[10px] bg-white px-3 py-2">
              <Logo logoUrl={esc.logoUrl} className="h-10" />
            </span>
          ) : (
            <>
              <span className="flex size-14 shrink-0 items-center justify-center rounded-[14px] bg-white md:size-12 md:rounded-[12px]">
                <Logo versao="simbolo" className="h-9 md:h-8" />
              </span>
              <span className="text-center leading-none md:text-left">
                <span className="block font-marca text-xl font-bold tracking-[0.02em]">CATARINENSE</span>
                <span className="mt-1.5 block text-[11px] font-semibold tracking-[0.5em] text-institucional-texto/75">TECH</span>
              </span>
            </>
          )}
        </div>
        <div className="mt-5 max-w-md space-y-2 text-center md:mt-0 md:text-left">
          <h1 className="text-lg font-semibold leading-snug tracking-tight text-institucional-texto md:text-[1.75rem] md:leading-tight">{BORDAO_SISTEMA}</h1>
          <p className="hidden text-sm leading-relaxed text-institucional-texto/75 md:block">{esc.descricao_sistema || NOME_SISTEMA}</p>
        </div>
      </section>
      {/* Formulário: no celular é a folha branca que sobe sobre a faixa verde, com o botão ao alcance do polegar */}
      <section className="relative -mt-6 flex flex-col justify-center rounded-t-[1.125rem] bg-card px-6 pb-8 pt-7 sm:px-10 md:mt-0 md:rounded-none md:py-12">
        <div className="mx-auto w-full max-w-sm">
          <h2 className="text-[1.375rem] font-semibold tracking-tight">Entrar</h2>
          <p className="mb-6 mt-1 text-sm text-muted-foreground">Use o e-mail cadastrado pelo escritório.</p>
          <FormularioLogin proximo={proximo} aviso={motivo ? AVISOS[motivo] ?? null : null} chave={chave} />
          <p className="mt-8 flex items-center justify-center gap-1.5 text-xs text-muted-foreground md:justify-start">
            <Lock className="size-3.5" aria-hidden /> Conexão protegida. Cada empresa vê só os próprios dados.
          </p>
        </div>
      </section>
    </div>
  );
}
