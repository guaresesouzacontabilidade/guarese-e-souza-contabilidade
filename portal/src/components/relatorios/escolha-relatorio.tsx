"use client";

import * as React from "react";
import { FileSpreadsheet, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Campo, Input, Select } from "@/components/ui/form";
import { cn } from "@/lib/utils";

export interface OpcaoRelatorio {
  tipo: string;
  titulo: string;
  descricao: string;
  /** Uso do filtro de seleção (conta, profissional...) neste relatório */
  selecao: "obrigatoria" | "opcional" | "nenhuma";
  periodo: "intervalo" | "data" | "mes" | "nenhum";
}

export interface FiltroSelecao {
  /** Nome do parâmetro na URL (ex.: conta, profissional) */
  parametro: string;
  rotulo: string;
  todos: string;
  escolher: string;
  /** Aviso quando falta escolher (ex.: "Escolha a conta.") */
  falta: string;
  /** paraObrigatoria: aparece quando o relatório exige a escolha (ex.: só contas de banco na conciliação) */
  opcoes: { id: string; nome: string; paraObrigatoria?: boolean }[];
}

/**
 * Escolha do relatório, do filtro (conta, profissional...) e do período; abre
 * o PDF (para imprimir) ou baixa o Excel do endereço informado.
 */
export function EscolhaRelatorio({
  endpoint,
  empresaId,
  relatorios,
  selecao,
  inicial,
  hoje,
  periodoInicial,
}: {
  endpoint: string;
  empresaId: string;
  relatorios: OpcaoRelatorio[];
  selecao?: FiltroSelecao;
  inicial: { relatorio: string; selecao: string };
  hoje: string;
  /** Período que já vem preenchido (padrão: do dia 1º do mês até hoje) */
  periodoInicial?: { inicio: string; fim: string };
}) {
  const [tipo, setTipo] = React.useState(relatorios.some((r) => r.tipo === inicial.relatorio) ? inicial.relatorio : relatorios[0].tipo);
  const [escolha, setEscolha] = React.useState(inicial.selecao);
  const [inicio, setInicio] = React.useState(periodoInicial?.inicio ?? `${hoje.slice(0, 7)}-01`);
  const [fim, setFim] = React.useState(periodoInicial?.fim ?? hoje);
  const [mes, setMes] = React.useState(hoje.slice(0, 7));
  const def = relatorios.find((r) => r.tipo === tipo)!;
  const modo = selecao ? def.selecao : "nenhuma";
  const opcoes = !selecao ? [] : modo === "obrigatoria" ? selecao.opcoes.filter((o) => o.paraObrigatoria !== false) : selecao.opcoes;
  const valida = modo === "nenhuma" ? "" : opcoes.some((o) => o.id === escolha) ? escolha : modo === "obrigatoria" && opcoes.length === 1 ? opcoes[0].id : "";
  const falta =
    modo === "obrigatoria" && !valida
      ? selecao!.falta
      : def.periodo === "intervalo" && inicio > fim
        ? "A data inicial é depois da final."
        : def.periodo === "mes" && !/^\d{4}-\d{2}$/.test(mes)
          ? "Escolha o mês."
          : null;

  const link = (formato: "pdf" | "xlsx") => {
    const q = new URLSearchParams({ empresa: empresaId, relatorio: tipo, formato });
    if (def.periodo === "intervalo") {
      q.set("inicio", inicio);
      q.set("fim", fim);
    } else if (def.periodo === "data") q.set("fim", fim);
    else if (def.periodo === "mes") q.set("fim", `${mes}-01`);
    if (valida && selecao) q.set(selecao.parametro, valida);
    return `${endpoint}?${q.toString()}`;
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
        {selecao && modo !== "nenhuma" ? (
          <Campo rotulo={selecao.rotulo} htmlFor="rel-selecao" obrigatorio={modo === "obrigatoria"}>
            <Select id="rel-selecao" value={valida} onChange={(e) => setEscolha(e.target.value)}>
              <option value="">{modo === "obrigatoria" ? selecao.escolher : selecao.todos}</option>
              {opcoes.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nome}
                </option>
              ))}
            </Select>
          </Campo>
        ) : null}
        {def.periodo === "intervalo" ? (
          <>
            <Campo rotulo="De" htmlFor="rel-inicio">
              <Input id="rel-inicio" type="date" value={inicio} max={fim} onChange={(e) => setInicio(e.target.value)} />
            </Campo>
            <Campo rotulo="Até" htmlFor="rel-fim">
              <Input id="rel-fim" type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
            </Campo>
          </>
        ) : def.periodo === "data" ? (
          <Campo rotulo="Posição em" htmlFor="rel-data">
            <Input id="rel-data" type="date" value={fim} onChange={(e) => setFim(e.target.value)} />
          </Campo>
        ) : def.periodo === "mes" ? (
          <Campo rotulo="Mês" htmlFor="rel-mes">
            <Input id="rel-mes" type="month" value={mes} onChange={(e) => setMes(e.target.value)} />
          </Campo>
        ) : (
          <p className="self-end pb-2 text-sm text-muted-foreground sm:col-span-2">Mostra a posição de hoje.</p>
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
