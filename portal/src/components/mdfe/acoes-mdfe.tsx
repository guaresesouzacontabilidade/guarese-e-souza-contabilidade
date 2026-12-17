"use client";

import * as React from "react";
import Link from "next/link";
import { Ban, CircleStop, Loader2, SearchCheck, UserPlus } from "lucide-react";
import { BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Campo, Input, Select, Textarea } from "@/components/ui/form";
import { Alerta } from "@/components/ui/feedback";
import { cancelarMdfe, consultarAbertosNaSefaz, encerrarMdfe, incluirMotoristaMdfe, type MdfeAberto } from "@/lib/mdfe-emissao/acoes";
import { formatarDocumento } from "@/lib/formatos";

const hoje = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

export function EncerrarMdfe({
  empresaId,
  id,
  numero,
  municipios,
}: {
  empresaId: string;
  id: string;
  numero: number;
  municipios: { codigo: string; nome: string; uf: string }[];
}) {
  const [aberto, setAberto] = React.useState(false);
  return (
    <>
      <Button onClick={() => setAberto(true)}>
        <CircleStop /> Encerrar viagem
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent titulo={`Encerrar o MDF-e nº ${numero}`} descricao="Encerre quando a carga for entregue. Sem encerrar, a SEFAZ não autoriza o próximo MDF-e desta placa.">
          <FormularioAcao acao={encerrarMdfe.bind(null, empresaId, id)} aoSucesso={() => setAberto(false)} manterAoErrar className="space-y-3">
            {({ estado, pendente }) => (
              <>
                <Campo rotulo="Onde a viagem terminou" htmlFor="municipio_ibge" obrigatorio>
                  <Select id="municipio_ibge" name="municipio_ibge" defaultValue={municipios[0]?.codigo ?? ""}>
                    {municipios.map((m) => (
                      <option key={m.codigo} value={m.codigo}>
                        {m.nome}/{m.uf}
                      </option>
                    ))}
                  </Select>
                </Campo>
                <Campo rotulo="Data do encerramento" htmlFor="data" erro={estado.erros?.data}>
                  <Input id="data" name="data" type="date" defaultValue={hoje()} max={hoje()} />
                </Campo>
                <div className="flex justify-end">
                  <BotaoEnviar pendente={pendente} textoPendente="Enviando...">
                    Encerrar o MDF-e
                  </BotaoEnviar>
                </div>
              </>
            )}
          </FormularioAcao>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function CancelarMdfe({ empresaId, id, numero }: { empresaId: string; id: string; numero: number }) {
  const [aberto, setAberto] = React.useState(false);
  return (
    <>
      <Button variante="contorno" onClick={() => setAberto(true)}>
        <Ban /> Cancelar MDF-e
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent titulo={`Cancelar o MDF-e nº ${numero}`} descricao="Só até 24 horas depois da autorização e se a viagem não aconteceu. Se a carga saiu, encerre em vez de cancelar.">
          <FormularioAcao acao={cancelarMdfe.bind(null, empresaId, id)} aoSucesso={() => setAberto(false)} manterAoErrar className="space-y-3">
            {({ estado, pendente }) => (
              <>
                <Campo rotulo="Motivo do cancelamento" htmlFor="justificativa" obrigatorio erro={estado.erros?.justificativa} ajuda="De 15 a 255 caracteres.">
                  <Textarea id="justificativa" name="justificativa" rows={3} maxLength={255} minLength={15} />
                </Campo>
                <div className="flex justify-end">
                  <BotaoEnviar pendente={pendente} variante="perigo" textoPendente="Enviando...">
                    Cancelar o MDF-e
                  </BotaoEnviar>
                </div>
              </>
            )}
          </FormularioAcao>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function IncluirMotoristaMdfe({ empresaId, id, motoristas }: { empresaId: string; id: string; motoristas: { id: string; nome: string; cpf: string }[] }) {
  const [aberto, setAberto] = React.useState(false);
  return (
    <>
      <Button variante="contorno" onClick={() => setAberto(true)} disabled={!motoristas.length} title={motoristas.length ? undefined : "Cadastre outro motorista antes"}>
        <UserPlus /> Incluir motorista
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent titulo="Incluir motorista na viagem" descricao="Para troca ou revezamento de motorista no caminho. O motorista novo entra no MDF-e na SEFAZ.">
          <FormularioAcao acao={incluirMotoristaMdfe.bind(null, empresaId, id)} aoSucesso={() => setAberto(false)} manterAoErrar className="space-y-3">
            {({ estado, pendente }) => (
              <>
                <Campo rotulo="Motorista" htmlFor="motorista_id" obrigatorio erro={estado.erros?.motorista_id}>
                  <Select id="motorista_id" name="motorista_id" defaultValue="">
                    <option value="">Escolha...</option>
                    {motoristas.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nome} — {formatarDocumento(m.cpf)}
                      </option>
                    ))}
                  </Select>
                </Campo>
                <div className="flex justify-end">
                  <BotaoEnviar pendente={pendente} textoPendente="Enviando...">
                    Incluir motorista
                  </BotaoEnviar>
                </div>
              </>
            )}
          </FormularioAcao>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Consulta real na SEFAZ dos MDF-e da empresa ainda não encerrados (inclusive os emitidos fora do portal). */
export function ConsultarAbertos({ empresaId }: { empresaId: string }) {
  const [aberto, setAberto] = React.useState(false);
  const [ocupado, setOcupado] = React.useState(false);
  const [resultado, setResultado] = React.useState<{ mensagem: string; lista: MdfeAberto[]; erro: boolean } | null>(null);
  async function consultar() {
    setAberto(true);
    setOcupado(true);
    const r = await consultarAbertosNaSefaz(empresaId);
    setOcupado(false);
    setResultado({ mensagem: r.mensagem ?? "", lista: r.dados?.lista ?? [], erro: !r.ok });
  }
  return (
    <>
      <Button variante="contorno" onClick={consultar} disabled={ocupado}>
        {ocupado ? <Loader2 className="animate-spin" /> : <SearchCheck />} MDF-e em aberto na SEFAZ
      </Button>
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent titulo="MDF-e sem encerramento na SEFAZ" descricao="Consulta feita agora, com o certificado da empresa.">
          {ocupado ? (
            <p className="flex items-center gap-2 text-sm">
              <Loader2 className="size-4 animate-spin" /> Consultando a SEFAZ...
            </p>
          ) : resultado ? (
            <div className="space-y-3 text-sm">
              <Alerta tom={resultado.erro ? "perigo" : resultado.lista.length ? "alerta" : "sucesso"}>{resultado.mensagem}</Alerta>
              {resultado.lista.map((m) => (
                <div key={m.chave} className="rounded-lg border border-border p-3">
                  <p className="break-all font-mono text-xs">{m.chave}</p>
                  <p className="text-xs text-muted-foreground">Protocolo {m.protocolo}</p>
                  {m.id ? (
                    <Link href={`/e/${empresaId}/mdfe/${m.id}`} className="text-sm font-medium underline" onClick={() => setAberto(false)}>
                      MDF-e nº {m.numero} (placa {m.placa}): abrir para encerrar
                    </Link>
                  ) : (
                    <p className="text-xs">Emitido fora do portal: encerre no programa em que foi emitido (ou fale com o escritório).</p>
                  )}
                </div>
              ))}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
