import Link from "next/link";
import { MessageCircleQuestion } from "lucide-react";
import type { Departamento } from "@/lib/mensagens/departamentos";

/**
 * "Tenho uma dúvida": abre a conversa já no setor certo, com o assunto e a
 * referência do item (a pessoa vê a referência antes de enviar).
 */
export function LinkDuvida({ base, setor, assunto, contexto, className }: { base: string; setor: Departamento; assunto: string; contexto: string; className?: string }) {
  const href = `${base}/mensagens?nova=1&setor=${setor}&assunto=${encodeURIComponent(assunto.slice(0, 180))}&contexto=${encodeURIComponent(contexto.slice(0, 400))}`;
  return (
    <Link href={href as never} className={className ?? "inline-flex min-h-9 items-center gap-1.5 text-sm text-primary underline-offset-2 hover:underline"}>
      <MessageCircleQuestion className="size-4" aria-hidden /> Tenho uma dúvida
    </Link>
  );
}
