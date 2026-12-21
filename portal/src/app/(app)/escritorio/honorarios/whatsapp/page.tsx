import type { Metadata } from "next";
import Link from "next/link";
import { MessageCircle, PhoneOff } from "lucide-react";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Alerta, EstadoVazio } from "@/components/ui/feedback";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";
import { BotaoWhatsappCobranca } from "@/components/honorarios/whatsapp";
import { exigirHonorarios } from "@/lib/honorarios/acesso";
import { numeroCobranca } from "@/lib/honorarios/comum";
import { dadosEscritorio, valorParaPagar } from "@/lib/honorarios/montar";
import { montarWhatsappCobranca } from "@/lib/honorarios/whatsapp-envio";
import { filaWhatsapp } from "@/lib/honorarios/whatsapp-fila";
import { rotuloEtapa } from "@/lib/honorarios/whatsapp-manual";
import { hojeISO } from "@/lib/competencia";
import { formatarMoeda } from "@/lib/dinheiro";
import { formatarTelefone } from "@/lib/formatos";
import { envPublico } from "@/lib/env";

export const metadata: Metadata = { title: "Mandar pelo WhatsApp" };

const ETAPAS: Record<string, string> = { emissao: "Cobrança nova", lembrete: "Lembrete", avulso: "Mandada de novo" };
const telefone = (n: string) => formatarTelefone(n.replace(/^55/, ""));
const hora = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export default async function WhatsappHonorarios() {
  const s = await exigirHonorarios();
  const hoje = hojeISO();
  const inicioHoje = new Date(`${hoje}T00:00:00-03:00`).toISOString();
  const [fila, escritorio, { data: feitosHoje }] = await Promise.all([
    filaWhatsapp(s.supabase, hoje),
    dadosEscritorio(),
    s.supabase
      .from("honorarios_whatsapp_envios")
      .select("id, etapa, numero, valor, enviado_em, cobranca:honorarios_cobrancas(id, ano, numero, pagador_nome, descricao), autor:perfis(nome)")
      .gte("enviado_em", inicioHoje)
      .order("enviado_em", { ascending: false })
      .limit(500),
  ]);
  const site = envPublico.siteUrl();
  const prontos = fila.itens.map((i) => ({
    ...i,
    msg: montarWhatsappCobranca(i.cobranca, i.ficha, i.etapa.etapa, { hoje, site, escritorio: escritorio.nome, mensagensEditadas: fila.mensagens }),
  }));
  const comNumero = prontos.filter((i) => i.msg);
  const semNumero = prontos.filter((i) => !i.msg);

  return (
    <div className="space-y-5">
      <CabecalhoPagina
        titulo="Mandar pelo WhatsApp"
        descricao="Cobranças novas e lembretes de hoje. O botão abre o WhatsApp do escritório na conversa do cliente com a mensagem pronta: confira e aperte Enviar."
        voltar={{ href: "/escritorio/honorarios", rotulo: "Honorários" }}
      />

      <Alerta tom="info" titulo="Como funciona">
        Use no computador com o WhatsApp Web (ou o aplicativo) aberto no número do escritório. A mensagem já vai com o valor de hoje — com multa e juros, se estiver vencida —, o
        Pix copia e cola e o link para pagar. Ao clicar, a cobrança sai desta lista e fica anotado quem mandou. Os lembretes seguem os dias da régua (Configurações da cobrança).
      </Alerta>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Para mandar hoje <Badge variante={comNumero.length ? "alerta" : "sucesso"}>{comNumero.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {comNumero.length ? (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <Tr>
                    <Th>Cliente</Th>
                    <Th>Cobrança</Th>
                    <Th className="text-right">Valor hoje</Th>
                    <Th>Etapa</Th>
                    <Th>WhatsApp</Th>
                    <Th className="text-right">Ação</Th>
                  </Tr>
                </THead>
                <TBody>
                  {comNumero.map(({ cobranca: c, etapa, msg }) => (
                    <Tr key={c.id}>
                      <Td className="font-medium">
                        <Link href={`/escritorio/honorarios/cobrancas/${c.id}`} className="hover:underline">
                          {c.pagador_nome}
                        </Link>
                      </Td>
                      <Td className="text-sm text-muted-foreground">
                        {c.descricao} · nº {numeroCobranca(c)}
                      </Td>
                      <Td className="text-right tabular-nums">{formatarMoeda(msg!.valor)}</Td>
                      <Td className="text-sm">{rotuloEtapa(etapa, c.vencimento, hoje)}</Td>
                      <Td className="whitespace-nowrap text-sm">{telefone(msg!.numero)}</Td>
                      <Td className="text-right">
                        <BotaoWhatsappCobranca href={msg!.url} cobrancaId={c.id} etapa={etapa.etapa} dias={etapa.etapa === "lembrete" ? etapa.dias : null} />
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </div>
          ) : (
            <EstadoVazio icone={MessageCircle} titulo="Nada para mandar hoje" descricao="As cobranças novas e os lembretes do dia aparecem aqui." />
          )}
        </CardContent>
      </Card>

      {semNumero.length ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PhoneOff className="size-4 text-alerta" /> Sem WhatsApp cadastrado <Badge variante="neutro">{semNumero.length}</Badge>
            </CardTitle>
            <CardDescription>Cadastre o WhatsApp do contato na ficha do cliente para estas cobranças entrarem na lista.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border text-sm">
              {semNumero.map(({ cobranca: c, etapa }) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <Link href={`/escritorio/honorarios/cobrancas/${c.id}`} className="font-medium hover:underline">
                      {c.pagador_nome}
                    </Link>{" "}
                    <span className="text-muted-foreground">
                      · {c.descricao} · {formatarMoeda(valorParaPagar(c, hoje).valor)} · {rotuloEtapa(etapa, c.vencimento, hoje)}
                    </span>
                  </span>
                  {c.empresa_id ? (
                    <Link href={`/escritorio/honorarios/fichas/${c.empresa_id}`} className="text-primary hover:underline">
                      Abrir a ficha
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            Mandadas hoje <Badge variante="neutro">{feitosHoje?.length ?? 0}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {feitosHoje?.length ? (
            <ul className="divide-y divide-border text-sm">
              {feitosHoje.map((e) => {
                const c = e.cobranca as unknown as { id: string; ano: number; numero: number; pagador_nome: string; descricao: string } | null;
                const autor = (e.autor as unknown as { nome: string | null } | null)?.nome;
                return (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <span className="tabular-nums text-muted-foreground">{hora(e.enviado_em)}</span>{" "}
                      {c ? (
                        <Link href={`/escritorio/honorarios/cobrancas/${c.id}`} className="font-medium hover:underline">
                          {c.pagador_nome}
                        </Link>
                      ) : null}{" "}
                      <span className="text-muted-foreground">
                        · {ETAPAS[e.etapa] ?? e.etapa} · {formatarMoeda(e.valor)} · {telefone(e.numero)}
                      </span>
                    </span>
                    <span className="text-muted-foreground">{autor ? `por ${autor}` : null}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhuma ainda hoje.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
