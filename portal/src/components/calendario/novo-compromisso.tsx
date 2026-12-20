"use client";

import * as React from "react";
import { CalendarPlus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BotaoAcao, BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Campo, Checkbox, Input, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { apagarCompromisso, criarCompromisso } from "@/lib/calendario/acoes";

export function NovoCompromisso({ empresaId, dataInicial }: { empresaId: string; dataInicial: string }) {
  const [aberto, setAberto] = React.useState(false);
  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button variante="contorno">
          <CalendarPlus /> Novo compromisso
        </Button>
      </DialogTrigger>
      <DialogContent titulo="Novo compromisso" descricao="Só você vê os seus compromissos neste calendário.">
        <FormularioAcao acao={criarCompromisso.bind(null, empresaId)} className="space-y-3" aoSucesso={() => setAberto(false)}>
          {({ estado, pendente }) => (
            <>
              {estado.mensagem && !estado.ok ? <p className="text-sm text-perigo">{estado.mensagem}</p> : null}
              <Campo rotulo="Compromisso" htmlFor="comp-titulo" erro={estado.erros?.titulo} obrigatorio>
                <Input id="comp-titulo" name="titulo" maxLength={120} placeholder="Ex.: reunião com o banco" />
              </Campo>
              <div className="grid grid-cols-2 gap-3">
                <Campo rotulo="Data" htmlFor="comp-data" erro={estado.erros?.data} obrigatorio>
                  <Input id="comp-data" name="data" type="date" defaultValue={dataInicial} />
                </Campo>
                <Campo rotulo="Hora (opcional)" htmlFor="comp-hora" erro={estado.erros?.hora}>
                  <Input id="comp-hora" name="hora" type="time" />
                </Campo>
              </div>
              <Campo rotulo="Anotação (opcional)" htmlFor="comp-obs">
                <Textarea id="comp-obs" name="observacao" rows={2} maxLength={500} />
              </Campo>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox name="avisar" defaultChecked /> Avisar no dia (sino e celular)
              </label>
              <BotaoEnviar pendente={pendente}>Anotar</BotaoEnviar>
            </>
          )}
        </FormularioAcao>
      </DialogContent>
    </Dialog>
  );
}

export function ApagarCompromisso({ empresaId, id }: { empresaId: string; id: string }) {
  return (
    <BotaoAcao acao={() => apagarCompromisso(empresaId, id)} tamanho="iconeSm" variante="fantasma" aria-label="Apagar o compromisso" title="Apagar">
      <Trash2 />
    </BotaoAcao>
  );
}
