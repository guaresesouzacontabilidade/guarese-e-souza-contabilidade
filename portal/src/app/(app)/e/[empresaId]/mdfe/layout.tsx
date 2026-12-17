import { GuardaFerramenta } from "@/components/empresas/guarda-ferramenta";

/** MDF-e: faz parte da emissão de CT-e (some quando o escritório desliga a ferramenta para a empresa). */
export default async function LayoutMdfe({ children, params }: LayoutProps<"/e/[empresaId]/mdfe">) {
  const { empresaId } = await params;
  return (
    <GuardaFerramenta empresaId={empresaId} ferramenta="cte">
      {children}
    </GuardaFerramenta>
  );
}
