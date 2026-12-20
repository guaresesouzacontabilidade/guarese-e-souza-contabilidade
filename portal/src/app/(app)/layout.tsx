import { AppShell } from "@/components/layout/app-shell";
import { BannerAmbiente } from "@/components/layout/banner-ambiente";
import { ProvedorNavegacao } from "@/components/layout/navegacao-pendente";
import { exigirSessao, obterEmpresasDoUsuario } from "@/lib/auth/sessao";
import { obterEscritorioPublico } from "@/lib/auth/escritorio-publico";
import { envServidor } from "@/lib/env-servidor";
import { cookies } from "next/headers";
import { AberturaMarca } from "@/components/marca/abertura";
import { COOKIE_ABERTURA } from "@/lib/marca/abertura";
import { competenciaAtual, somarMeses } from "@/lib/competencia";
import { formatarCompetencia } from "@/lib/formatos";

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const sessao = await exigirSessao();
  const equipe = sessao.perfil.tipo !== "cliente";
  const abertura = (await cookies()).get(COOKIE_ABERTURA)?.value === "1";
  const [empresas, escritorio, naoLidas, honorarios] = await Promise.all([
    obterEmpresasDoUsuario(),
    obterEscritorioPublico(),
    sessao.supabase.from("notificacoes").select("id", { count: "exact", head: true }).is("lida_em", null),
    // Financeiro do escritório: a linha da configuração só aparece para quem tem acesso
    equipe ? sessao.supabase.from("honorarios_config").select("id", { count: "exact", head: true }) : Promise.resolve({ count: 0 }),
  ]);
  return (
    <ProvedorNavegacao>
      {abertura ? <AberturaMarca /> : null}
      <BannerAmbiente />
      <AppShell
        usuario={{ id: sessao.usuarioId, nome: sessao.perfil.nome, email: sessao.perfil.email, tipo: sessao.perfil.tipo as "admin" | "equipe" | "cliente", honorarios: (honorarios.count ?? 0) > 0 }}
        empresas={empresas.map((e) => ({
          id: e.id,
          nome: e.nome_fantasia ?? e.razao_social,
          documento: e.documento,
          papel: e.papel,
          permissoes: [...e.permissoes],
          demonstracao: e.demonstracao,
          loja: e.loja,
          modalidade: e.gestao_modalidade,
          cte: e.cte,
          frota: e.frota,
          rhFuncionario: e.rh_funcionario,
          // A versão no endereço troca a imagem guardada no navegador quando a logo muda
          logo: e.logo_path ? `/api/empresas/${e.id}/logo?v=${encodeURIComponent(e.logo_atualizado_em ?? "1")}` : null,
          desligadas: e.ferramentas_desligadas,
        }))}
        logoUrl={escritorio.logoUrl}
        naoLidas={naoLidas.count ?? 0}
        chavePush={envServidor.push()?.publica ?? null}
        competencia={formatarCompetencia(somarMeses(competenciaAtual(), -1))}
      >
        {children}
      </AppShell>
    </ProvedorNavegacao>
  );
}
