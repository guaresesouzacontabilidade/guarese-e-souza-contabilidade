"use client";

import { BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Checkbox, Input, Label } from "@/components/ui/form";
import { salvarAlerta } from "@/lib/alertas/acoes";
import { TIPOS_ALERTA, type TipoAlerta } from "@/lib/alertas/tipos";

/** Uma linha de alerta: ligar, quando avisar e se também vai por e-mail. */
export function FormAlerta({
  empresaId,
  tipo,
  atual,
}: {
  empresaId: string;
  tipo: TipoAlerta;
  atual: { ativo: boolean; parametro: number; por_email: boolean } | null;
}) {
  const def = TIPOS_ALERTA.find((t) => t.tipo === tipo)!;
  const acao = salvarAlerta.bind(null, empresaId, tipo);
  const id = `alerta-${tipo}`;
  return (
    <FormularioAcao acao={acao} className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_14rem_auto] md:items-end" id={id}>
      {({ estado, pendente }) => (
        <>
          <div className="min-w-0 space-y-1.5">
            <label className="flex items-center gap-2 font-medium">
              <Checkbox name="ativo" defaultChecked={atual?.ativo ?? false} aria-describedby={`${id}-desc`} />
              {def.rotulo}
            </label>
            <p id={`${id}-desc`} className="text-sm text-muted-foreground">
              {def.descricao}
            </p>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <Checkbox name="por_email" defaultChecked={atual?.por_email ?? false} />
              Também por e-mail
            </label>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-param`} className="text-xs text-muted-foreground">
              {def.rotuloParametro}
            </Label>
            <Input
              id={`${id}-param`}
              name="parametro"
              inputMode={def.parametro === "dias" ? "numeric" : "decimal"}
              defaultValue={String(atual?.parametro ?? def.padrao).replace(".", ",")}
              aria-invalid={estado.erros?.parametro ? true : undefined}
              className="numero"
            />
            {estado.mensagem && !estado.ok ? <p className="text-xs text-perigo">{estado.mensagem}</p> : null}
          </div>
          <BotaoEnviar pendente={pendente} variante="contorno" aria-label={`Salvar o alerta ${def.rotulo}`}>
            Salvar
          </BotaoEnviar>
        </>
      )}
    </FormularioAcao>
  );
}
