import type { Metadata } from "next";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FisioIndisponivel } from "@/components/fisioterapia/comuns";
import { DialogoProfissional, DialogoServicoClinica, FormConfigFisio } from "@/components/fisioterapia/configuracoes";
import { FormWhatsappFisio } from "@/components/fisioterapia/whatsapp";
import { envServidor } from "@/lib/env-servidor";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { obterContextoFisio } from "@/lib/fisioterapia/contexto";
import { formatarMoeda } from "@/lib/dinheiro";
import { registroProfissional, TIPOS_AGENDA } from "@/lib/fisioterapia/rotulos";

export const metadata: Metadata = { title: "Configurações da clínica" };

export default async function PaginaConfigFisio({ params }: PageProps<"/e/[empresaId]/fisioterapia/configuracoes">) {
  const { empresaId } = await params;
  const ctx = await obterContextoFisio(empresaId);
  if (!ctx.gerente) return <FisioIndisponivel empresaId={empresaId} equipe={ctx.equipe} ativa={ctx.clinicaAtiva} />;
  const [{ data: cfg }, { data: profissionais }, { data: servicos }, { data: membros }, { data: segredo }] = await Promise.all([
    ctx.supabase.from("fisio_config").select("*").eq("empresa_id", empresaId).maybeSingle(),
    ctx.supabase.from("fisio_profissionais").select("*, perfil:perfis(nome)").eq("empresa_id", empresaId).order("nome"),
    ctx.supabase
      .from("fisio_servicos")
      .select("id, nome, tipo, duracao_min, valor, cor, ativo, ordem, profissionais:fisio_servico_profissionais(profissional_id)")
      .eq("empresa_id", empresaId)
      .order("ativo", { ascending: false })
      .order("ordem")
      .order("nome"),
    ctx.supabase.from("empresa_membros").select("user_id, perfil:perfis!empresa_membros_user_id_fkey(nome)").eq("empresa_id", empresaId).eq("ativo", true).neq("papel", "equipe"),
    // Só a existência do token do WhatsApp (o valor nunca sai do servidor)
    criarClienteAdmin().from("fisio_whatsapp_segredo").select("empresa_id").eq("empresa_id", empresaId).maybeSingle(),
  ]);
  const usuarios = (membros ?? []).map((m) => ({ id: m.user_id, nome: (m.perfil as unknown as { nome: string } | null)?.nome ?? "Usuário" }));
  const listaProf = (profissionais ?? []).map((p) => ({ id: p.id, nome: p.nome, profissao: p.profissao, ativo: p.ativo }));
  const nomeProf = new Map(listaProf.map((p) => [p.id, p.nome]));
  const duracaoPadrao = cfg?.duracao_padrao_min ?? 50;

  return (
    <>
      <CabecalhoPagina titulo="Configurações da clínica" descricao="Profissionais, serviços (fisioterapia, pilates, estética, massagem...), agenda, valores e mensagem de confirmação." voltar={{ href: `/e/${empresaId}/fisioterapia`, rotulo: "Painel da clínica" }} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Profissionais</CardTitle>
              <CardDescription>Fisioterapeutas, instrutores, esteticistas, massoterapeutas... Só o fisioterapeuta com o usuário ligado ao CREFITO lê e registra o prontuário.</CardDescription>
            </div>
            <DialogoProfissional empresaId={empresaId} usuarios={usuarios} />
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border">
              {(profissionais ?? []).map((p) => (
                <li key={p.id} className={`flex items-center justify-between gap-2 py-2 ${p.ativo ? "" : "opacity-60"}`}>
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="inline-block size-3 shrink-0 rounded-full" style={{ backgroundColor: p.cor }} aria-hidden />
                    <div className="min-w-0">
                      <p className="font-medium">
                        {p.nome} {p.responsavel_tecnico ? <Badge variante="info">Resp. técnico</Badge> : null} {!p.ativo ? <Badge>Inativo</Badge> : null}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {registroProfissional(p)}
                        {p.especialidade ? ` · ${p.especialidade}` : ""} · repasse {String(p.repasse_percentual).replace(".", ",")}% ·{" "}
                        {(p.perfil as unknown as { nome: string } | null)?.nome ? `usuário ${(p.perfil as unknown as { nome: string }).nome}` : "sem usuário"}
                      </p>
                    </div>
                  </div>
                  <DialogoProfissional empresaId={empresaId} usuarios={usuarios} profissional={{ ...p, repasse_percentual: Number(p.repasse_percentual) }} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Serviços</CardTitle>
              <CardDescription>O que a clínica atende, com duração, valor e quem atende. A agenda já puxa a duração e só mostra os profissionais do serviço.</CardDescription>
            </div>
            <DialogoServicoClinica empresaId={empresaId} profissionais={listaProf} duracaoPadrao={duracaoPadrao} />
          </CardHeader>
          <CardContent>
            {(servicos ?? []).length ? (
              <ul className="divide-y divide-border">
                {(servicos ?? []).map((sv) => {
                  const ids = (sv.profissionais ?? []).map((x) => x.profissional_id);
                  return (
                    <li key={sv.id} className={`flex items-center justify-between gap-2 py-2 ${sv.ativo ? "" : "opacity-60"}`}>
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="inline-block size-3 shrink-0 rounded-full" style={{ backgroundColor: sv.cor ?? "#94a3b8" }} aria-hidden />
                        <div className="min-w-0">
                          <p className="font-medium">
                            {sv.nome} {!sv.ativo ? <Badge>Inativo</Badge> : null}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {TIPOS_AGENDA[sv.tipo] ?? sv.tipo} · {sv.duracao_min} min · {Number(sv.valor) > 0 ? formatarMoeda(Number(sv.valor)) : "valor da sessão padrão"} ·{" "}
                            {ids.length ? ids.map((id) => nomeProf.get(id) ?? "—").join(", ") : "todos os profissionais"}
                          </p>
                        </div>
                      </div>
                      <DialogoServicoClinica
                        empresaId={empresaId}
                        profissionais={listaProf}
                        duracaoPadrao={duracaoPadrao}
                        servico={{ id: sv.id, nome: sv.nome, tipo: sv.tipo, duracao_min: sv.duracao_min, valor: Number(sv.valor), cor: sv.cor, ativo: sv.ativo, profissionais: ids }}
                      />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Nenhum serviço cadastrado. Sem serviços, a agenda funciona como antes (tipo e duração escolhidos na hora). Cadastre, por exemplo, Fisioterapia, Pilates, Drenagem linfática e Massagem.
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Clínica e agenda</CardTitle>
          </CardHeader>
          <CardContent>
            {cfg ? <FormConfigFisio empresaId={empresaId} cfg={{ ...cfg, valor_sessao: Number(cfg.valor_sessao) }} /> : <p className="text-sm text-muted-foreground">Configuração criada ao ligar a gestão.</p>}
          </CardContent>
        </Card>
        {cfg ? (
          <Card className="xl:col-span-2">
            <CardHeader>
              <CardTitle>Confirmação pelo WhatsApp da clínica</CardTitle>
              <CardDescription>O paciente recebe no dia do atendimento o link para confirmar ou desmarcar.</CardDescription>
            </CardHeader>
            <CardContent>
              <FormWhatsappFisio empresaId={empresaId} cfg={cfg} temToken={Boolean(segredo)} tokenEscritorio={Boolean(envServidor.whatsapp())} />
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}
