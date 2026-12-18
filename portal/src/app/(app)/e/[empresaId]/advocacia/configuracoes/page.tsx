import type { Metadata } from "next";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alerta } from "@/components/ui/feedback";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";
import { AdvIndisponivel } from "@/components/advocacia/comuns";
import { DialogoAdvogado, FormConfiguracao, type AdvogadoForm } from "@/components/advocacia/cadastros";
import { PapelTimbrado } from "@/components/advocacia/timbre";
import { FormConferenciaDataJud } from "@/components/advocacia/datajud-config";
import { obterContextoAdv } from "@/lib/advocacia/contexto";
import { carregarEscritorio } from "@/lib/advocacia/dados";
import { BUCKET_TIMBRES } from "@/lib/advocacia/timbre";
import { CATEGORIAS_ADVOGADO, formatarOab } from "@/lib/advocacia/rotulos";

export const metadata: Metadata = { title: "Configurações do escritório" };

export default async function PaginaConfiguracoesAdv({ params }: PageProps<"/e/[empresaId]/advocacia/configuracoes">) {
  const { empresaId } = await params;
  const ctx = await obterContextoAdv(empresaId);
  if (!ctx.gerente) return <AdvIndisponivel ctx={ctx} empresaId={empresaId} />;
  const [{ data: cfg }, { data: advogados }, { data: membros }, escritorio, { data: empresa }, { data: conectado }] = await Promise.all([
    ctx.supabase
      .from("adv_config")
      .select("nome_escritorio, registro_oab, endereco, cidade_documentos, telefone, email, timbre_path, timbre_origem, margem_sup, margem_inf, margem_esq, margem_dir, datajud_automatico")
      .eq("empresa_id", empresaId)
      .maybeSingle(),
    ctx.supabase.from("adv_advogados").select("*, perfil:perfis(nome)").eq("empresa_id", empresaId).order("ativo", { ascending: false }).order("nome"),
    ctx.supabase.from("empresa_membros").select("user_id, perfil:perfis!empresa_membros_user_id_fkey(nome, tipo)").eq("empresa_id", empresaId).eq("ativo", true).neq("papel", "equipe"),
    carregarEscritorio(ctx.supabase, empresaId),
    ctx.supabase.from("empresas").select("razao_social, nome_fantasia, cidade, uf").eq("id", empresaId).maybeSingle(),
    ctx.supabase.rpc("adv_datajud_conectado"),
  ]);
  // Só usuários da própria empresa (nunca a equipe da contabilidade) podem ser ligados a um advogado
  const usuarios = (membros ?? [])
    .map((m) => ({ id: m.user_id, perfil: m.perfil as unknown as { nome: string; tipo: string } | null }))
    .filter((m) => m.perfil?.tipo === "cliente")
    .map((m) => ({ id: m.id, rotulo: m.perfil?.nome ?? "Usuário" }));
  // Prévia do papel timbrado (endereço temporário do armazenamento privado)
  const { data: assinado } = cfg?.timbre_path ? await ctx.supabase.storage.from(BUCKET_TIMBRES).createSignedUrl(cfg.timbre_path, 3600) : { data: null };
  const semUsuario = (advogados ?? []).filter((a) => a.ativo && !a.perfil_id).length;
  const socios = (advogados ?? []).filter((a) => a.ativo && a.ve_todos).length;

  return (
    <>
      <CabecalhoPagina
        titulo="Configurações do escritório"
        descricao="Como o escritório aparece no timbre dos documentos e quem são os advogados."
        voltar={{ href: `/e/${empresaId}/advocacia`, rotulo: "Escritório de advocacia" }}
      />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Timbre e dados do escritório</CardTitle>
          </CardHeader>
          <CardContent>
            <FormConfiguracao
              empresaId={empresaId}
              config={cfg}
              padrao={{
                nome: empresa?.nome_fantasia ?? empresa?.razao_social ?? escritorio.nome,
                endereco: cfg?.endereco ? "" : (escritorio.endereco ?? ""),
                cidade: [empresa?.cidade, empresa?.uf].filter(Boolean).join("/"),
              }}
            />
            <p className="mt-4 text-xs text-muted-foreground">O logotipo do timbre é o mesmo da empresa (Meus dados → Logotipo).</p>
          </CardContent>
        </Card>
        <Card className="xl:col-span-2" id="papel-timbrado">
          <CardHeader>
            <CardTitle>Papel timbrado do escritório</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-4 text-sm text-muted-foreground">
              Envie o papel timbrado que o escritório já usa: os documentos (PDF e Word) passam a sair nele, com o texto dentro das margens. Sem papel enviado, sai o timbre padrão acima.
            </p>
            <PapelTimbrado
              empresaId={empresaId}
              imagemUrl={assinado?.signedUrl ?? null}
              origem={cfg?.timbre_origem ?? null}
              margens={{ sup: Number(cfg?.margem_sup ?? 45), inf: Number(cfg?.margem_inf ?? 30), esq: Number(cfg?.margem_esq ?? 25), dir: Number(cfg?.margem_dir ?? 20) }}
              podeEditar={ctx.gerente}
            />
          </CardContent>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Advogados e equipe jurídica</CardTitle>
              <DialogoAdvogado empresaId={empresaId} usuarios={usuarios} />
            </CardHeader>
            <CardContent className="p-0">
              {advogados?.length ? (
                <Table>
                  <THead>
                    <Tr>
                      <Th>Nome</Th>
                      <Th className="hidden sm:table-cell">Usuário do portal</Th>
                      <Th className="w-0" />
                    </Tr>
                  </THead>
                  <TBody>
                    {advogados.map((a) => {
                      const perfil = a.perfil as unknown as { nome: string } | null;
                      return (
                        <Tr key={a.id} className={a.ativo ? undefined : "opacity-60"}>
                          <Td>
                            <span className="font-medium">{a.nome}</span>
                            {a.ve_todos ? <Badge variante="info" className="ml-2">Vê todos os processos</Badge> : null}
                            {!a.ativo ? <Badge variante="neutro" className="ml-2">Inativo</Badge> : null}
                            <span className="block text-xs text-muted-foreground">
                              {CATEGORIAS_ADVOGADO[a.categoria as keyof typeof CATEGORIAS_ADVOGADO] ?? a.categoria}
                              {a.oab_numero ? ` · ${formatarOab(a.oab_numero, a.oab_uf)}` : ""}
                            </span>
                          </Td>
                          <Td className="hidden text-sm sm:table-cell">{perfil?.nome ?? <span className="text-alerta">Sem usuário</span>}</Td>
                          <Td>
                            <DialogoAdvogado empresaId={empresaId} advogado={a as unknown as AdvogadoForm} usuarios={usuarios} />
                          </Td>
                        </Tr>
                      );
                    })}
                  </TBody>
                </Table>
              ) : (
                <p className="px-4 pb-4 text-sm text-muted-foreground sm:px-6">Cadastre os advogados. Quem tiver usuário no portal passa a ver os processos e fazer documentos.</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row items-center justify-between gap-2">
              <CardTitle>Consulta ao tribunal (DataJud)</CardTitle>
              <Badge variante={conectado ? "sucesso" : "neutro"}>{conectado ? "Conectada" : "Desconectada"}</Badge>
            </CardHeader>
            <CardContent>
              <FormConferenciaDataJud empresaId={empresaId} automatico={cfg?.datajud_automatico ?? true} conectado={conectado === true} />
            </CardContent>
          </Card>
          {advogados?.length && !socios ? (
            <Alerta tom="alerta" titulo="Ninguém vê todos os processos">
              Marque &ldquo;Vê todos os processos&rdquo; no cadastro do sócio responsável. Sem isso, cada advogado vê só os processos em que atua.
            </Alerta>
          ) : null}
          {semUsuario ? (
            <Alerta tom="info" titulo={`${semUsuario} ${semUsuario === 1 ? "advogado sem usuário" : "advogados sem usuário"} no portal`}>
              Eles saem nos documentos (procurações e assinaturas), mas não entram no portal. Para dar acesso, crie o usuário em Meus dados → Usuários e ligue-o ao cadastro aqui.
            </Alerta>
          ) : null}
          <Alerta tom="info" titulo="Sigilo profissional">
            Processos, clientes e documentos ficam visíveis só para os advogados com usuário ligado. A equipe do escritório de contabilidade pode configurar e cadastrar advogados, mas não lê o conteúdo.
          </Alerta>
        </div>
      </div>
    </>
  );
}
