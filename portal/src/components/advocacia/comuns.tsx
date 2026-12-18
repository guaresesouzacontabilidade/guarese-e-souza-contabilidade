import Link from "next/link";
import { Scale } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EstadoVazio } from "@/components/ui/feedback";
import type { ContextoAdv } from "@/lib/advocacia/contexto";

/**
 * Tela mostrada quando a pessoa não pode usar processos e documentos: a
 * advocacia não está ligada, é a equipe do escritório de contabilidade
 * (sigilo profissional) ou o usuário ainda não foi ligado a um advogado.
 */
export function AdvIndisponivel({ ctx, empresaId }: { ctx: ContextoAdv; empresaId: string }) {
  if (!ctx.advocaciaAtiva) {
    return (
      <EstadoVazio
        icone={Scale}
        titulo="Gestão do escritório de advocacia não contratada"
        descricao="Serviço opcional para escritórios de advocacia: clientes, processos e documentos feitos a partir de modelos (procurações, contratos, petições e recursos), com sigilo por advogado. Fale com o escritório de contabilidade para aderir."
        acao={
          ctx.equipe ? (
            <Button asChild>
              <Link href={`/e/${empresaId}/loja/configuracoes`}>Ligar a gestão do escritório de advocacia</Link>
            </Button>
          ) : undefined
        }
      />
    );
  }
  if (ctx.equipe) {
    return (
      <EstadoVazio
        icone={Scale}
        titulo="Processos e documentos protegidos pelo sigilo profissional"
        descricao="Por sigilo (Estatuto da Advocacia, art. 7º, II), só os advogados do escritório, com o próprio usuário, leem os processos, os clientes e os documentos. A equipe do escritório de contabilidade pode configurar o escritório e cadastrar os advogados."
        acao={
          ctx.gerente ? (
            <Button asChild variante="contorno">
              <Link href={`/e/${empresaId}/advocacia/configuracoes`}>Configurações do escritório</Link>
            </Button>
          ) : undefined
        }
      />
    );
  }
  return (
    <EstadoVazio
      icone={Scale}
      titulo="Seu usuário ainda não está ligado a um advogado"
      descricao="Processos, clientes e documentos são sigilosos: só quem está cadastrado como advogado, estagiário ou colaborador do escritório, com o próprio usuário, tem acesso."
      acao={
        ctx.gerente ? (
          <Button asChild>
            <Link href={`/e/${empresaId}/advocacia/configuracoes`}>Cadastrar-me em Configurações do escritório</Link>
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">Peça ao sócio responsável para ligar o seu usuário ao seu cadastro.</p>
        )
      }
    />
  );
}
