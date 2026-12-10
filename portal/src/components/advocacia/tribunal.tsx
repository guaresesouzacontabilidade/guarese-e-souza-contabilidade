import { Landmark, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BotaoAcao } from "@/components/ui/acao";
import { aplicarCapaTribunal, buscarNoTribunal } from "@/lib/advocacia/acoes";
import { tribunalDataJud, type CapaTribunal } from "@/lib/advocacia/datajud-regras";
import { formatarData, formatarDataHora } from "@/lib/formatos";

/**
 * Quadro do processo com a consulta ao DataJud (API pública do CNJ): situação
 * da última consulta, dados de capa vindos do tribunal e o botão de buscar.
 * Desconectado enquanto o escritório de contabilidade não ativar a chave.
 */

interface ProcessoTribunal {
  id: string;
  numero: string | null;
  tribunal_capa: unknown;
  tribunal_situacao: string | null;
  tribunal_erro: string | null;
  tribunal_consultado_em: string | null;
}

const GRAUS: Record<string, string> = { G1: "1º grau", G2: "2º grau", JE: "Juizado Especial", TR: "Turma Recursal", SUP: "Tribunal superior" };

function Linha({ rotulo, valor }: { rotulo: string; valor: string | null | undefined }) {
  if (!valor) return null;
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd>{valor}</dd>
    </div>
  );
}

export function CardTribunal({ empresaId, processo, conectado }: { empresaId: string; processo: ProcessoTribunal; conectado: boolean }) {
  const tribunal = tribunalDataJud(processo.numero);
  const capa = processo.tribunal_capa && typeof processo.tribunal_capa === "object" ? (processo.tribunal_capa as Partial<CapaTribunal>) : null;
  const podeBuscar = conectado && Boolean(processo.numero) && Boolean(tribunal);

  return (
    <Card data-testid="card-tribunal">
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <Landmark className="size-4" aria-hidden /> Tribunal (DataJud)
        </CardTitle>
        <Badge variante={conectado ? "sucesso" : "neutro"}>{conectado ? "Conectado" : "Desconectado"}</Badge>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {!conectado ? (
          <p className="text-muted-foreground">
            A consulta ao tribunal ainda não foi ativada pelo escritório de contabilidade. Enquanto isso, registre os andamentos à mão.
          </p>
        ) : !processo.numero ? (
          <p className="text-muted-foreground">Cadastre o número do processo (padrão CNJ) para buscar no tribunal.</p>
        ) : !tribunal ? (
          <p className="text-muted-foreground">Este tribunal não está na API pública do DataJud (por exemplo, o STF).</p>
        ) : !processo.tribunal_consultado_em ? (
          <p className="text-muted-foreground">Ainda não consultado. Busque agora ou espere a conferência automática da noite.</p>
        ) : (
          <div className="space-y-1">
            <p className="text-xs text-muted-foreground">Última consulta: {formatarDataHora(processo.tribunal_consultado_em)}</p>
            {processo.tribunal_situacao === "nao_encontrado" ? (
              <p className="rounded-lg bg-alerta-bg px-3 py-2 text-alerta-fg">
                O DataJud não tem este processo. Pode ser número ainda não enviado pelo tribunal, segredo de justiça ou número diferente.
              </p>
            ) : processo.tribunal_situacao === "erro" ? (
              <p className="rounded-lg bg-perigo-bg px-3 py-2 text-perigo-fg">{processo.tribunal_erro || "Não foi possível consultar o DataJud."}</p>
            ) : null}
          </div>
        )}

        {capa ? (
          <dl className="grid grid-cols-1 gap-2 rounded-lg border border-border p-3">
            <Linha
              rotulo="Tribunal e grau"
              valor={[capa.tribunal, (capa.graus ?? []).map((g) => GRAUS[g] ?? g).join(", ")].filter(Boolean).join(" · ")}
            />
            <Linha rotulo="Órgão julgador" valor={capa.orgao} />
            <Linha rotulo="Classe" valor={capa.classe} />
            <Linha rotulo="Assuntos" valor={capa.assuntos} />
            <Linha rotulo="Ajuizado em" valor={capa.ajuizamento ? formatarData(capa.ajuizamento) : null} />
            <Linha rotulo="Atualizado no CNJ em" valor={capa.atualizado_em ? formatarDataHora(capa.atualizado_em) : null} />
          </dl>
        ) : null}

        {podeBuscar || capa ? (
          <div className="flex flex-wrap gap-2">
            {podeBuscar ? (
              <BotaoAcao acao={buscarNoTribunal.bind(null, empresaId, processo.id)} tamanho="sm">
                <RefreshCw /> Buscar no tribunal
              </BotaoAcao>
            ) : null}
            {capa ? (
              <BotaoAcao
                acao={aplicarCapaTribunal.bind(null, empresaId, processo.id)}
                tamanho="sm"
                variante="contorno"
                confirmar={{
                  titulo: "Usar os dados do tribunal no cadastro?",
                  descricao: "O juízo, a classe e os assuntos do cadastro serão trocados pelos do tribunal. A data de distribuição só é preenchida se estiver vazia.",
                  textoConfirmar: "Usar dados do tribunal",
                }}
              >
                Usar dados do tribunal no cadastro
              </BotaoAcao>
            ) : null}
          </div>
        ) : null}

        <p className="text-xs text-muted-foreground">
          O DataJud mostra só as movimentações públicas, geralmente com alguns dias de atraso, e não traz as partes, as peças nem os processos em segredo de
          justiça. Continue conferindo os prazos no diário oficial e no sistema do tribunal.
        </p>
      </CardContent>
    </Card>
  );
}
