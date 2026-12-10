import type { Metadata } from "next";
import Link from "next/link";
import { Gavel } from "lucide-react";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Card, CardContent } from "@/components/ui/card";
import { EstadoVazio } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/form";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";
import { CampoBusca } from "@/components/ui/campo-busca";
import { AdvIndisponivel } from "@/components/advocacia/comuns";
import { DialogoProcesso } from "@/components/advocacia/cadastros";
import { obterContextoAdv } from "@/lib/advocacia/contexto";
import { AREAS, FASES, SITUACOES, formatarCnj, formatarOab } from "@/lib/advocacia/rotulos";
import { aplicarBusca } from "@/lib/busca";

export const metadata: Metadata = { title: "Processos do escritório" };

export default async function PaginaProcessosAdv({ params, searchParams }: PageProps<"/e/[empresaId]/advocacia/processos">) {
  const { empresaId } = await params;
  const sp = await searchParams;
  const ctx = await obterContextoAdv(empresaId);
  if (!ctx.advogado) return <AdvIndisponivel ctx={ctx} empresaId={empresaId} />;
  const base = `/e/${empresaId}/advocacia`;
  const busca = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const situacao = typeof sp.situacao === "string" && Object.hasOwn(SITUACOES, sp.situacao) ? sp.situacao : "ativo";
  const area = typeof sp.area === "string" && Object.hasOwn(AREAS, sp.area) ? sp.area : "";
  let q = ctx.supabase
    .from("adv_processos")
    .select("id, numero, titulo, area, fase, situacao, comarca, uf, updated_at, cliente:adv_clientes(id, nome), responsavel:adv_advogados!adv_processos_responsavel_id_fkey(nome)")
    .eq("empresa_id", empresaId)
    .eq("situacao", situacao)
    .order("updated_at", { ascending: false })
    .limit(300);
  if (area) q = q.eq("area", area);
  q = aplicarBusca(q, busca);
  const [{ data: processos }, { data: clientes }, { data: advogados }] = await Promise.all([
    q,
    ctx.supabase.from("adv_clientes").select("id, nome").eq("empresa_id", empresaId).eq("ativo", true).order("nome").limit(1000),
    ctx.supabase.from("adv_advogados").select("id, nome, oab_numero, oab_uf").eq("empresa_id", empresaId).eq("ativo", true).order("nome"),
  ]);
  const opcoesClientes = (clientes ?? []).map((c) => ({ id: c.id, rotulo: c.nome }));
  const opcoesAdv = (advogados ?? []).map((a) => ({ id: a.id, rotulo: `${a.nome}${a.oab_numero ? ` (${formatarOab(a.oab_numero, a.oab_uf)})` : ""}` }));

  return (
    <>
      <CabecalhoPagina
        titulo="Processos"
        descricao={ctx.advogado.ve_todos ? "Todos os processos do escritório." : "Os processos em que você é responsável ou está na equipe."}
        voltar={{ href: base, rotulo: "Escritório de advocacia" }}
        acoes={<DialogoProcesso empresaId={empresaId} clientes={opcoesClientes} advogados={opcoesAdv} />}
      />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <CampoBusca defaultValue={busca} placeholder="Número, título, vara ou comarca" rotulo="Buscar processo" className="flex-1" />
        <Select name="situacao" defaultValue={situacao} aria-label="Situação" className="w-auto">
          {Object.entries(SITUACOES).map(([v, r]) => (
            <option key={v} value={v}>
              {r}
            </option>
          ))}
        </Select>
        <Select name="area" defaultValue={area} aria-label="Área" className="w-auto">
          <option value="">Todas as áreas</option>
          {Object.entries(AREAS).map(([v, r]) => (
            <option key={v} value={v}>
              {r}
            </option>
          ))}
        </Select>
        <Button type="submit" variante="contorno">
          Filtrar
        </Button>
      </form>
      {processos?.length ? (
        <Card>
          <CardContent className="p-0">
            <Table>
              <THead>
                <Tr>
                  <Th>Processo</Th>
                  <Th className="hidden md:table-cell">Cliente</Th>
                  <Th className="hidden lg:table-cell">Área e fase</Th>
                  <Th className="hidden sm:table-cell">Responsável</Th>
                </Tr>
              </THead>
              <TBody>
                {processos.map((p) => {
                  const cliente = p.cliente as unknown as { id: string; nome: string } | null;
                  const resp = p.responsavel as unknown as { nome: string } | null;
                  return (
                    <Tr key={p.id}>
                      <Td>
                        <Link href={`${base}/processos/${p.id}`} className="font-medium text-primary hover:underline" data-testid="link-processo">
                          {p.numero ? formatarCnj(p.numero) : "Sem número (não distribuído)"}
                        </Link>
                        <span className="block text-xs text-muted-foreground">{p.titulo}</span>
                      </Td>
                      <Td className="hidden md:table-cell">{cliente?.nome ?? "—"}</Td>
                      <Td className="hidden lg:table-cell">
                        <Badge variante="info">{AREAS[p.area as keyof typeof AREAS] ?? p.area}</Badge>{" "}
                        <span className="text-xs text-muted-foreground">{FASES[p.fase as keyof typeof FASES] ?? p.fase}</span>
                      </Td>
                      <Td className="hidden sm:table-cell">{resp?.nome ?? "—"}</Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
          </CardContent>
        </Card>
      ) : (
        <EstadoVazio
          icone={Gavel}
          titulo={busca || area || situacao !== "ativo" ? "Nenhum processo com esses filtros" : "Nenhum processo ainda"}
          descricao={opcoesClientes.length ? "Cadastre o processo para registrar andamentos e fazer as peças." : "Cadastre primeiro o cliente."}
          acao={opcoesClientes.length ? <DialogoProcesso empresaId={empresaId} clientes={opcoesClientes} advogados={opcoesAdv} /> : undefined}
        />
      )}
    </>
  );
}
