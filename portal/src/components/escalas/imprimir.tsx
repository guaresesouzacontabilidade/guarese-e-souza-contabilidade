"use client";

import { CalendarDays, ChevronDown, FileSpreadsheet, LayoutGrid, Printer, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Menu, MenuConteudo, MenuGatilho, MenuItem, MenuRotulo, MenuSeparador } from "@/components/ui/menu";

const OPCOES = [
  { formato: "mes", rotulo: "Escala do mês", ajuda: "O mês inteiro numa folha deitada", icone: CalendarDays },
  { formato: "funcionarios", rotulo: "Uma folha por funcionário", ajuda: "Calendário de cada um, com a assinatura", icone: UserRound },
  { formato: "semana", rotulo: "Quem trabalha na semana", ajuda: "Para o quadro de avisos", icone: LayoutGrid },
] as const;

/**
 * Imprimir ou baixar a escala: os PDFs abrem numa aba nova (dá para imprimir
 * ou salvar dali) e a planilha é baixada. Com alterações não salvas, pede
 * para salvar antes (o arquivo sai do que está guardado).
 */
export function MenuImprimirEscala({ empresaId, escalaId, bloqueio }: { empresaId: string; escalaId: string; bloqueio?: string | null }) {
  const base = `/api/escalas/${empresaId}/${escalaId}`;
  if (bloqueio) {
    return (
      <Button variante="contorno" disabled title={bloqueio} className="print:hidden">
        <Printer /> Imprimir / baixar
      </Button>
    );
  }
  return (
    <Menu>
      <MenuGatilho asChild>
        <Button variante="contorno" className="print:hidden">
          <Printer /> Imprimir / baixar <ChevronDown className="size-4 opacity-70" />
        </Button>
      </MenuGatilho>
      <MenuConteudo className="w-72">
        <MenuRotulo>Para imprimir (PDF)</MenuRotulo>
        {OPCOES.map((o) => (
          <MenuItem key={o.formato} asChild>
            <a href={`${base}?formato=${o.formato}`} target="_blank" rel="noopener">
              <o.icone />
              <span className="flex flex-col">
                <span>{o.rotulo}</span>
                <span className="text-xs text-muted-foreground">{o.ajuda}</span>
              </span>
            </a>
          </MenuItem>
        ))}
        <MenuSeparador />
        <MenuItem asChild>
          <a href={`${base}?formato=excel`} download>
            <FileSpreadsheet />
            <span className="flex flex-col">
              <span>Planilha (Excel)</span>
              <span className="text-xs text-muted-foreground">Com cores, totais e a lista dia a dia</span>
            </span>
          </a>
        </MenuItem>
      </MenuConteudo>
    </Menu>
  );
}
