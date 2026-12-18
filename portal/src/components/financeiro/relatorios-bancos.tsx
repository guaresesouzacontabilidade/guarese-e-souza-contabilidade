"use client";

import * as React from "react";
import { FileSpreadsheet, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Campo, Input, Select } from "@/components/ui/form";
import { cn } from "@/lib/utils";

export interface OpcaoRelatorioBanco {
  tipo: string;
  titulo: string;
  descricao: string;
  conta: "obrigatoria" | "opcional" | "nenhuma";
  periodo: "intervalo" | "data";
}

/**
 * Escolha do relatório de bancos e conciliação, da conta e do período; abre o
 * PDF (para imprimir) ou baixa o Excel.
 */
export function RelatoriosBancos({
  empresaId,
  relatorios,
  contas,
  inicial,
  hoje,
}: {
  empresaId: string;
  relatorios: OpcaoRelatorioBanco[];
  contas: { id: string; nome: string; banco: boolean }[];
  inicial: { relatorio: string; conta: string };
  hoje: string;
}) {
  const [tipo, setTipo] = React.useState(relatorios.some((r) => r.tipo === inicial.relatorio) ? inicial.relatorio : relatorios[0].tipo);
  const [conta, setConta] = React.useState(inicial.conta);
  const [inicio, setInicio] = React.useState(`${hoje.slice(0, 7)}-01`);
  const [fim, setFim] = React.useState(hoje);
  const def = relatorios.find((r) => r.tipo === tipo)!;
  // A conciliação é de uma conta de banco; os outros aceitam todas
  const opcoesConta = def.conta === "obrigatoria" ? contas.filter((c) => c.banco) : contas;
  const contaValida = def.conta === "nenhuma" ? "" : opcoesConta.some((c) => c.id === conta) ? conta : def.conta === "obrigatoria" && opcoesConta.length === 1 ? opcoesConta[0].id : "";
  const falta = def.conta === "obrigatoria" && !contaValida ? "Escolha a conta." : def.periodo === "intervalo" && inicio > fim ? "A data inicial é depois da final." : null;

  const link = (formato: "pdf" | "xlsx") => {
    const q = new URLSearchParams({ empresa: empresaId, relatorio: tipo, formato, fim });
    if (def.periodo === "intervalo") q.set("inicio", inicio);
    if (contaValida) q.set("conta", contaValida);
    return `/api/financeiro/bancos?${q.toString()}`;
  };

  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Relatório</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup">
          {relatorios.map((r) => (
            <label
              key={r.tipo}
              className={cn(
                "flex cursor-pointer flex-col gap-1 rounded-2xl border bg-card p-3 transition-colors",
                r.tipo === tipo ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/40",
              )}
            >
              <span className="flex items-center gap-2 font-medium">
                <input type="radio" name="relatorio" value={r.tipo} checked={r.tipo === tipo} onChange={() => setTipo(r.tipo)} className="accent-[var(--primary)]" />
                {r.titulo}
              </span>
              <span className="text-xs text-muted-foreground">{r.descricao}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-3">
        {def.conta !== "nenhuma" ? (
          <Campo rotulo="Conta" htmlFor="rb-conta" obrigatorio={def.conta === "obrigatoria"}>
            <Select id="rb-conta" value={contaValida} onChange={(e) => setConta(e.target.value)}>
              <option value="">{def.conta === "obrigatoria" ? "Escolha a conta do banco…" : "Todas as contas"}</option>
              {opcoesConta.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </Select>
          </Campo>
        ) : null}
        {def.periodo === "intervalo" ? (
          <>
            <Campo rotulo="De" htmlFor="rb-inicio">
              <Input id="rb-inicio" type="date" value={inicio} max={fim} onChange={(e) => setInicio(e.target.value)} />
            </Campo>
            <Campo rotulo="Até" htmlFor="rb-fim">
              <Input id="rb-fim" type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
            </Campo>
          </>
        ) : (
          <Campo rotulo="Posição em" htmlFor="rb-data">
            <Input id="rb-data" type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
          </Campo>
        )}
      </div>

      {falta ? <p className="text-sm text-alerta-fg">{falta}</p> : null}
      <div className="flex flex-wrap gap-2">
        {falta ? (
          <>
            <Button disabled>
              <Printer /> Abrir PDF para imprimir
            </Button>
            <Button variante="contorno" disabled>
              <FileSpreadsheet /> Baixar Excel
            </Button>
          </>
        ) : (
          <>
            <Button asChild>
              <a href={link("pdf")} target="_blank" rel="noopener">
                <Printer /> Abrir PDF para imprimir
              </a>
            </Button>
            <Button asChild variante="contorno">
              <a href={link("xlsx")}>
                <FileSpreadsheet /> Baixar Excel
              </a>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
