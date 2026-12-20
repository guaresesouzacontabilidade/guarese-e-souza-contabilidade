import type { Metadata } from "next";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { TodosServicos } from "@/components/layout/todos-servicos";

export const metadata: Metadata = { title: "Todos os serviços" };

/** Todos os módulos que a pessoa pode usar na empresa (o acesso à empresa é conferido no servidor). */
export default async function PaginaServicos({ params }: PageProps<"/e/[empresaId]/servicos">) {
  const { empresaId } = await params;
  await obterContextoEmpresa(empresaId);
  return <TodosServicos />;
}
