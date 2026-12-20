"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, LayoutGrid, MessagesSquare, MoreHorizontal, Plus, Star, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Folha } from "@/components/ui/dialog";
import { guardarArquivosParaEnvio } from "@/lib/documentos/entrega-arquivos";
import { grupoAtivo, itemAtivo, type GrupoMenu } from "./navegacao";
import { MarcadorNavegacao } from "./navegacao-pendente";
import { GRUPOS_ACAO, type AcaoContexto } from "./acoes-contexto";
import { LISTA_VAZIA, usePreferencia } from "./preferencias";

/** Toque com resposta no aparelho (quando o aparelho permite). */
function vibrar() {
  try {
    navigator.vibrate?.(8);
  } catch {
    /* sem vibração */
  }
}

interface Aba {
  id: string;
  rotulo: string;
  href: string;
  icone: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  ativo: boolean;
  contador?: number;
}

/**
 * Navegação do celular (até 767 px; o tablet usa o menu lateral compacto).
 * Na empresa: Início | Financeiro | + | Serviços | Chat, com o + no meio
 * abrindo a folha de ações agrupadas. No escritório: Início | Empresas |
 * Prazos | Atendimento | Mais. Respeita a área segura do aparelho, e a página
 * ganha espaço no pé para nada ficar escondido atrás da barra.
 */
export function BarraInferior({
  grupos,
  empresaBase,
  caminho,
  acoes,
  contadores,
  abrirMenu,
}: {
  grupos: GrupoMenu[];
  /** "/e/<id>" no ambiente da empresa; null no escritório. */
  empresaBase: string | null;
  caminho: string;
  acoes: AcaoContexto[];
  contadores: Record<string, number>;
  abrirMenu: () => void;
}) {
  const [folha, setFolha] = React.useState(false);
  const achar = (ids: string[]) => ids.map((id) => grupos.find((g) => g.id === id)).find((g): g is GrupoMenu => Boolean(g));
  const ativo = grupoAtivo(caminho, grupos);
  const abas: Aba[] = [];
  let mais: Aba | null = null;

  if (empresaBase) {
    const inicio = achar(["inicio"]);
    const dinheiro = achar(["financeiro", "pagamentos", "loja", "os", "veterinaria", "fisioterapia", "hotel", "notas"]);
    const temChat = grupos.some((g) => g.itens.some((i) => i.href === `${empresaBase}/mensagens`));
    const servicos = `${empresaBase}/servicos`;
    const naServicos = caminho === servicos;
    if (inicio) abas.push({ id: "inicio", rotulo: "Início", href: inicio.itens[0].href, icone: inicio.icone, ativo: ativo === inicio && !naServicos });
    if (dinheiro)
      abas.push({
        id: "dinheiro",
        rotulo: dinheiro.id === "financeiro" ? "Financeiro" : dinheiro.rotulo.split(" ")[0],
        href: dinheiro.itens[0].href,
        icone: dinheiro.icone,
        ativo: ativo === dinheiro,
        contador: contadores[`${empresaBase}/financeiro/pagar`],
      });
    abas.push({
      id: "servicos",
      rotulo: "Serviços",
      href: servicos,
      icone: LayoutGrid,
      ativo: naServicos || (Boolean(ativo) && ativo !== inicio && ativo !== dinheiro && !(temChat && itemAtivo(caminho, { rotulo: "", href: `${empresaBase}/mensagens`, icone: LayoutGrid }))),
    });
    if (temChat)
      abas.push({
        id: "chat",
        rotulo: "Chat",
        href: `${empresaBase}/mensagens`,
        icone: MessagesSquare,
        ativo: caminho.startsWith(`${empresaBase}/mensagens`),
        contador: contadores[`${empresaBase}/mensagens`],
      });
  } else {
    for (const id of ["visao", "empresas", "prazos", "atendimento"]) {
      const g = grupos.find((x) => x.id === id);
      if (g)
        abas.push({
          id,
          rotulo: { visao: "Início", empresas: "Empresas", prazos: "Prazos", atendimento: "Atendimento" }[id] ?? g.rotulo,
          href: g.itens[0].href,
          icone: g.icone,
          ativo: ativo === g,
          contador: id === "atendimento" ? g.itens.reduce((s, i) => s + (contadores[i.href] ?? 0), 0) : undefined,
        });
    }
    mais = { id: "mais", rotulo: "Mais", href: "#", icone: MoreHorizontal, ativo: false };
  }
  if (abas.length < 2) return null;

  // O + fica no meio (posição 3) quando há ações
  const comMais = empresaBase && acoes.length;
  const colunas = abas.length + (comMais ? 1 : 0) + (mais ? 1 : 0);
  const itens: React.ReactNode[] = abas.map((a) => <AbaBarra key={a.id} aba={a} />);
  if (comMais)
    itens.splice(
      Math.min(2, itens.length),
      0,
      <li key="mais-acoes" className="flex justify-center">
        <button
          type="button"
          aria-label="Ações rápidas"
          aria-haspopup="dialog"
          onClick={() => {
            vibrar();
            setFolha(true);
          }}
          className="-mt-5 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_8px_20px_-8px_rgb(0_61_43/0.7)] ring-4 ring-background transition-transform duration-150 active:scale-95"
        >
          <Plus className="size-6" />
        </button>
      </li>,
    );
  if (mais)
    itens.push(
      <li key="mais">
        <button
          type="button"
          onClick={() => {
            vibrar();
            abrirMenu();
          }}
          className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-[10.5px] text-muted-foreground"
        >
          <MoreHorizontal className="size-[22px]" strokeWidth={1.75} />
          Mais
        </button>
      </li>,
    );

  return (
    <>
      <nav
        aria-label="Atalhos"
        className="casca-rodape fixed inset-x-0 bottom-0 z-30 border-t border-[color:var(--vidro-borda)] bg-[var(--vidro-barra)] pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_24px_-16px_rgb(16_24_40/0.35)] backdrop-blur-xl backdrop-saturate-150 md:hidden nao-imprimir"
      >
        <ul className="mx-auto grid h-16 max-w-lg" style={{ gridTemplateColumns: `repeat(${colunas}, minmax(0, 1fr))` }}>
          {itens}
        </ul>
      </nav>
      {comMais ? <FolhaAcoes aberta={folha} aoMudar={setFolha} acoes={acoes} /> : null}
    </>
  );
}

function AbaBarra({ aba }: { aba: Aba }) {
  const Icone = aba.icone;
  return (
    <li>
      <Link
        href={aba.href}
        onClick={vibrar}
        aria-current={aba.ativo ? "page" : undefined}
        aria-label={aba.contador ? `${aba.rotulo} (${aba.contador})` : undefined}
        className={cn(
          "relative flex h-full flex-col items-center justify-center gap-0.5 text-[10.5px] tracking-tight transition-colors active:bg-muted/60",
          aba.ativo ? "font-semibold text-primary" : "text-muted-foreground",
        )}
      >
        <span aria-hidden className={cn("absolute inset-x-5 top-0 h-[3px] rounded-b-full bg-primary transition-opacity", aba.ativo ? "opacity-100" : "opacity-0")} />
        <span className="relative">
          <Icone className="size-[22px]" strokeWidth={aba.ativo ? 2 : 1.75} />
          {aba.contador ? (
            <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-perigo px-1 text-[10px] font-bold leading-none text-white tabular-nums ring-2 ring-card">
              {aba.contador > 99 ? "99+" : aba.contador}
            </span>
          ) : null}
        </span>
        <span className="max-w-full truncate px-0.5">{aba.rotulo}</span>
        <MarcadorNavegacao />
      </Link>
    </li>
  );
}

/**
 * Folha do +: ações agrupadas por finalidade, com os favoritos no alto (a
 * estrela marca). Fecha tocando fora, arrastando a alça, com o botão Fechar
 * ou com Esc. Só aparecem as ações que o acesso da pessoa permite.
 */
function FolhaAcoes({ aberta, aoMudar, acoes }: { aberta: boolean; aoMudar: (v: boolean) => void; acoes: AcaoContexto[] }) {
  const router = useRouter();
  const [favoritas, setFavoritas] = usePreferencia<string[]>("acoes-favoritas", LISTA_VAZIA);
  const camera = React.useRef<HTMLInputElement>(null);
  const destinoCamera = React.useRef<string>("");
  const favs = favoritas.map((r) => acoes.find((a) => a.rotulo === r)).filter((a): a is AcaoContexto => Boolean(a));

  const linha = (a: AcaoContexto, chave: string) => {
    const Icone = a.icone;
    const fav = favoritas.includes(a.rotulo);
    const conteudo = (
      <>
        <Icone className="size-5 text-primary" strokeWidth={1.75} />
        <span className="flex-1 text-left">{a.rotulo}</span>
        <ChevronRight className="size-4 text-muted-foreground" />
      </>
    );
    return (
      <li key={chave} className="flex items-center">
        {a.camera ? (
          <button
            type="button"
            onClick={() => {
              destinoCamera.current = a.href;
              camera.current?.click();
            }}
            className="flex h-12 flex-1 items-center gap-3.5 rounded-lg px-3 text-[15px] active:bg-muted"
          >
            {conteudo}
          </button>
        ) : (
          <Link href={a.href} onClick={() => aoMudar(false)} className="flex h-12 flex-1 items-center gap-3.5 rounded-lg px-3 text-[15px] active:bg-muted">
            {conteudo}
          </Link>
        )}
        <button
          type="button"
          onClick={() => setFavoritas((l) => (l.includes(a.rotulo) ? l.filter((x) => x !== a.rotulo) : [...l, a.rotulo].slice(-6)))}
          aria-pressed={fav}
          aria-label={fav ? "Tirar das favoritas" : "Marcar como favorita"}
          title={`${fav ? "Tirar" : "Marcar"} ${a.rotulo} ${fav ? "das" : "como"} favorita`}
          className={cn("grid size-10 shrink-0 place-items-center rounded-lg", fav ? "text-primary" : "text-muted-foreground/60")}
        >
          <Star className={cn("size-4", fav && "fill-current")} />
        </button>
      </li>
    );
  };

  return (
    <Folha aberto={aberta} aoMudar={aoMudar} titulo="Ações rápidas">
      <div className="px-3 pb-2">
        {favs.length ? (
          <section className="mb-1">
            <h3 className="px-3 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">Favoritas</h3>
            <ul>{favs.map((a) => linha(a, `f-${a.rotulo}`))}</ul>
          </section>
        ) : null}
        {GRUPOS_ACAO.map(([id, titulo]) => {
          const doGrupo = acoes.filter((a) => (a.grupo ?? "esc") === id);
          if (!doGrupo.length) return null;
          return (
            <section key={id} className="border-t border-border pt-1 first:border-t-0">
              <h3 className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">{titulo}</h3>
              <ul>{doGrupo.map((a) => linha(a, a.rotulo))}</ul>
            </section>
          );
        })}
        <button type="button" onClick={() => aoMudar(false)} className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-[10px] border border-border text-sm font-medium">
          <X className="size-4" /> Fechar
        </button>
      </div>
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label="Fotografar documento"
        onChange={(e) => {
          const arquivos = e.target.files;
          if (!arquivos?.length) return;
          guardarArquivosParaEnvio(Array.from(arquivos), "camera");
          aoMudar(false);
          router.push(destinoCamera.current);
        }}
      />
    </Folha>
  );
}
