"use client";

import { limparRascunhos } from "@/lib/rascunho";
import { RecursosApp } from "./recursos-app";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { Bell, Check, ChevronRight, LogOut, Menu as IconeMenu, MessageCircleQuestion, Monitor, Moon, Plus, Sun, UserCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Gaveta } from "@/components/ui/dialog";
import { Menu, MenuConteudo, MenuGatilho, MenuItem, MenuRotulo, MenuSeparador, Popover, PopoverConteudo, PopoverGatilho } from "@/components/ui/menu";
import { formatarRelativo } from "@/lib/formatos";
import { ROTULO_PAPEL } from "@/lib/permissoes";
import { BotaoSuporte } from "@/components/suporte/botao-suporte";
import { grupoAtivo, gruposEmpresa, gruposEscritorio, itemAtivo, type EmpresaMenu, type GrupoMenu } from "./navegacao";
import { listarNotificacoes, marcarNotificacoesLidas, type NotificacaoResumo } from "./acoes-layout";
import { contadoresMenu } from "./contadores";
import { criarClienteNavegador } from "@/lib/supabase/client";
import { ConviteAvisos } from "@/components/notificacoes/avisos";
import { avisosAtivosParaUsuario, renovarAvisos } from "@/components/notificacoes/aparelho";
import { BuscaGeral } from "./busca-geral";
import { ConteudoNavegacao, MarcadorNavegacao } from "./navegacao-pendente";
import { MenuLateral } from "./menu-lateral";
import { SeletorContexto } from "./seletor-contexto";
import { BarraInferior } from "./barra-inferior";
import { acoesNovo, comandosConsulta, type AcaoContexto } from "./acoes-contexto";
import { naFrente, usePreferencia, LISTA_VAZIA } from "./preferencias";
import { ProvedorMenu } from "./contexto-menu";
import { AlternarValores } from "@/components/painel/ocultar-valores";

interface Props {
  usuario: { id: string; nome: string; email: string; tipo: "admin" | "equipe" | "cliente"; honorarios?: boolean };
  empresas: EmpresaMenu[];
  logoUrl: string | null;
  naoLidas: number;
  /** Chave pública das notificações no aparelho (null = desconectado). */
  chavePush: string | null;
  /** Competência de trabalho (mês anterior), já escrita: "nov/2026". */
  competencia: string;
  children: React.ReactNode;
}

const RE_EMPRESA = /^\/e\/([0-9a-f-]{36})/i;

const semInscricao = () => () => {};
const noNavegador = () => true;
const noServidor = () => false;

function lerCookieEmpresa() {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(/(?:^|; )empresa_atual=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export function AppShell({ usuario, empresas, logoUrl, naoLidas, chavePush, competencia, children }: Props) {
  const caminho = usePathname();
  const [menuAberto, setMenuAberto] = useState(false);
  const [recolhido, setRecolhido] = usePreferencia<boolean>("menu-recolhido", false);
  const [, setEmpresasRecentes] = usePreferencia<string[]>("empresas-recentes", LISTA_VAZIA);
  const equipe = usuario.tipo !== "cliente";
  const admin = usuario.tipo === "admin";
  const honorarios = Boolean(usuario.honorarios);
  const idNaUrl = RE_EMPRESA.exec(caminho)?.[1] ?? null;
  // Lido apenas no navegador (no servidor não há cookie de seleção local).
  const idCookie = useSyncExternalStore(semInscricao, lerCookieEmpresa, () => null);

  useEffect(() => {
    if (idNaUrl) {
      document.cookie = `empresa_atual=${encodeURIComponent(idNaUrl)}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
      setEmpresasRecentes((l) => naFrente(l, idNaUrl, 8));
    }
  }, [idNaUrl, setEmpresasRecentes]);

  // Fecha o menu móvel ao trocar de página.
  const [caminhoAnterior, setCaminhoAnterior] = useState(caminho);
  if (caminho !== caminhoAnterior) {
    setCaminhoAnterior(caminho);
    setMenuAberto(false);
  }

  const empresaAtual = useMemo(() => {
    const id = idNaUrl ?? (equipe ? null : idCookie);
    return empresas.find((e) => e.id === id) ?? (equipe ? null : empresas[0] ?? null);
  }, [idNaUrl, idCookie, empresas, equipe]);

  // Ambiente do menu: a empresa aberta (equipe) ou a do cliente; senão, o escritório
  const empresaDoMenu = empresaAtual && (!equipe || idNaUrl) ? empresaAtual : null;
  const grupos = useMemo<GrupoMenu[]>(
    () => (empresaDoMenu ? gruposEmpresa(empresaDoMenu, equipe) : equipe ? gruposEscritorio(admin, honorarios) : []),
    [empresaDoMenu, equipe, admin, honorarios],
  );

  // Grupo da página atual: as outras telas do grupo aparecem como abas no topo (celular e tablet)
  const grupoDaPagina = useMemo(() => grupoAtivo(caminho, grupos), [caminho, grupos]);

  // Contadores discretos do menu (documentos a conferir, mensagens, vencidos...)
  const [contadores, setContadores] = useState<Record<string, number>>({});
  const idContadores = empresaDoMenu?.id ?? null;
  useEffect(() => {
    if (!equipe && !idContadores) return;
    let vivo = true;
    const buscar = () => {
      if (document.visibilityState !== "visible") return;
      contadoresMenu(idContadores)
        .then((r) => vivo && setContadores(r))
        .catch(() => {});
    };
    buscar();
    const t = setInterval(buscar, 120000);
    return () => {
      vivo = false;
      clearInterval(t);
    };
  }, [idContadores, equipe, caminho]);

  const acoes = useMemo(() => acoesNovo({ empresa: empresaDoMenu, grupos, equipe, admin }), [empresaDoMenu, grupos, equipe, admin]);
  const comandos = useMemo(() => comandosConsulta({ empresa: empresaDoMenu, grupos, equipe }), [empresaDoMenu, grupos, equipe]);

  // No celular: cápsula de atalhos no pé (cliente com empresa e equipe)
  const temBarraInferior = grupos.length > 1;

  const propsMenu = {
    equipe,
    empresa: empresaDoMenu,
    naEmpresa: Boolean(idNaUrl),
    empresas,
    grupos,
    caminho,
    logoUrl,
    contadores,
  };

  const valorMenu = useMemo(() => ({ grupos, empresa: empresaDoMenu, contadores }), [grupos, empresaDoMenu, contadores]);

  return (
    <ProvedorMenu valor={valorMenu}>
    <div className={cn("min-h-dvh transition-[padding] duration-200 md:pl-[4.25rem]", recolhido ? "lg:pl-[4.25rem]" : "lg:pl-[16.5rem]")}>
      {/* Tablet: menu lateral compacto (só os ícones); o botão de abrir mostra o menu inteiro por cima */}
      <aside className="casca-menu fixed inset-y-0 left-0 z-30 hidden w-[4.25rem] flex-col border-r border-sidebar-borda bg-sidebar text-sidebar-foreground md:flex lg:hidden nao-imprimir">
        <MenuLateral {...propsMenu} recolhido aoRecolher={(v) => (v ? null : setMenuAberto(true))} />
      </aside>
      {/* Menu lateral fixo (computador): recolhe para só os ícones e lembra a escolha neste aparelho */}
      <aside
        className={cn(
          "casca-menu fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-sidebar-borda bg-sidebar text-sidebar-foreground transition-[width] duration-200 lg:flex nao-imprimir",
          recolhido ? "w-[4.25rem]" : "w-[16.5rem]",
        )}
      >
        <MenuLateral {...propsMenu} recolhido={recolhido} aoRecolher={setRecolhido} />
      </aside>
      {/* Menu em gaveta (tablet e celular) */}
      <Gaveta aberto={menuAberto} aoMudar={setMenuAberto} titulo="Menu de navegação" className="bg-sidebar text-sidebar-foreground">
        <div className="flex h-full flex-col">
          <MenuLateral {...propsMenu} />
        </div>
      </Gaveta>

      <header className="casca-topo sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-card/92 px-3 backdrop-blur-md sm:px-5 nao-imprimir">
        {!temBarraInferior ? (
          <Button variante="fantasma" tamanho="icone" className="md:hidden" aria-label="Abrir menu" onClick={() => setMenuAberto(true)}>
            <IconeMenu className="size-5" />
          </Button>
        ) : null}
        <div className="min-w-0 flex-1 lg:hidden">
          <SeletorContexto empresas={empresas} atual={empresaDoMenu} equipe={equipe} caminho={caminho} soLogoNoCelular className="w-auto max-w-[16rem] border-transparent bg-transparent px-1 hover:border-border" />
        </div>
        <Caminho grupos={grupos} caminho={caminho} ambiente={empresaDoMenu ? empresaDoMenu.nome : equipe ? "Escritório" : ""} />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <span className="mr-1 hidden items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground xl:inline-flex" title="Competência de trabalho (mês anterior)">
            Competência <span className="font-semibold tabular-nums text-foreground">{competencia}</span>
          </span>
          <BuscaGeral
            empresas={empresas}
            empresaAtual={empresaAtual}
            empresaNaUrl={Boolean(idNaUrl)}
            equipe={equipe}
            admin={admin}
            honorarios={honorarios}
            acoes={[...acoes, ...comandos]}
          />
          {empresaDoMenu ? <AlternarValores compacto /> : null}
          <BotaoNovo acoes={acoes} />
          {/* Catarinense Assist (suporte 24h): no computador fica aqui no topo, sem cobrir a tela */}
          <Button
            variante="fantasma"
            tamanho="sm"
            className="w-9 px-0 lg:w-auto lg:px-3"
            onClick={() => window.dispatchEvent(new Event("suporte:abrir"))}
            aria-label="Abrir o Catarinense Assist (suporte 24h)"
          >
            <MessageCircleQuestion /> <span className="hidden lg:inline">Assist</span>
          </Button>
          <SinoNotificacoes naoLidasIniciais={naoLidas} usuarioId={usuario.id} chavePush={chavePush} />
          <MenuUsuario usuario={usuario} />
        </div>
      </header>

      <main id="conteudo" className={cn("mx-auto w-full max-w-7xl px-3 pt-4 sm:px-5 sm:pt-6 md:pb-10", temBarraInferior ? "pb-[calc(env(safe-area-inset-bottom)+5.5rem)]" : "pb-10")}>
        {grupoDaPagina && grupoDaPagina.itens.length > 1 ? <AbasGrupo grupo={grupoDaPagina} caminho={caminho} /> : null}
        {/* Ao clicar no menu, o esqueleto da página aparece na hora */}
        <ConteudoNavegacao>
          <div key={caminho}>{children}</div>
        </ConteudoNavegacao>
      </main>

      {temBarraInferior ? (
        <BarraInferior
          grupos={grupos}
          empresaBase={empresaDoMenu ? `/e/${empresaDoMenu.id}` : null}
          caminho={caminho}
          acoes={acoes}
          contadores={contadores}
          abrirMenu={() => setMenuAberto(true)}
        />
      ) : null}
      {/* O Assist abre pelo topo: sem botão flutuante cobrindo a página */}
      <RecursosApp usuarioId={usuario.id} />
      <BotaoSuporte
        key={empresaAtual?.id ?? "escritorio"}
        semBotao
        equipe={equipe}
        empresaId={empresaAtual?.id ?? null}
        podeSolicitar={Boolean(empresaAtual?.permissoes.includes("mensagens.usar"))}
        comBarraInferior={temBarraInferior}
      />
    </div>
    </ProvedorMenu>
  );
}

/** Caminho da página no topo (computador): ambiente › grupo › tela. */
function Caminho({ grupos, caminho, ambiente }: { grupos: GrupoMenu[]; caminho: string; ambiente: string }) {
  const grupo = grupoAtivo(caminho, grupos);
  const item = grupo?.itens.filter((i) => itemAtivo(caminho, i)).sort((a, b) => b.href.length - a.href.length)[0];
  const partes: { rotulo: string; href?: string }[] = [];
  if (ambiente) partes.push({ rotulo: ambiente, href: grupos[0]?.itens[0]?.href });
  if (grupo && item && grupo.itens.length > 1 && !grupo.plano && grupo.rotulo !== item.rotulo) partes.push({ rotulo: grupo.rotulo, href: grupo.itens[0].href });
  if (item && item.href !== partes[0]?.href) partes.push({ rotulo: item.rotulo, href: item.href === caminho ? undefined : item.href });
  if (!partes.length) return <div className="hidden flex-1 lg:block" />;
  return (
    <nav aria-label="Caminho" className="hidden min-w-0 flex-1 lg:block">
      <ol className="flex min-w-0 items-center gap-1.5 text-[13px]">
        {partes.map((p, i) => {
          const ultimo = i === partes.length - 1;
          return (
            <li key={`${p.rotulo}-${i}`} className={cn("flex min-w-0 items-center gap-1.5", !ultimo && "shrink")}>
              {i > 0 ? <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/70" aria-hidden /> : null}
              {ultimo ? (
                <span className="truncate font-semibold text-titulo" aria-current="page">
                  {p.rotulo}
                </span>
              ) : p.href ? (
                <Link href={p.href} className="truncate text-muted-foreground hover:text-foreground">
                  {p.rotulo}
                </Link>
              ) : (
                <span className="truncate text-muted-foreground">{p.rotulo}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** "+ Novo": o que se cria aqui, só com o que a pessoa pode fazer. */
function BotaoNovo({ acoes: todas }: { acoes: AcaoContexto[] }) {
  // No computador, "Fotografar" é o mesmo que enviar documento
  const acoes = todas.filter((a) => !a.camera);
  if (!acoes.length) return null;
  return (
    <Menu>
      <MenuGatilho asChild>
        <Button tamanho="sm" className="hidden sm:inline-flex" aria-label="Novo: criar ou registrar">
          <Plus /> Novo
        </Button>
      </MenuGatilho>
      <MenuConteudo align="end" className="w-64">
        <MenuRotulo>Criar ou registrar</MenuRotulo>
        {acoes.map((a) => {
          const Icone = a.icone;
          return (
            <MenuItem key={a.rotulo} asChild>
              <Link href={a.href}>
                <Icone /> {a.rotulo}
              </Link>
            </MenuItem>
          );
        })}
      </MenuConteudo>
    </Menu>
  );
}

/** Abas do grupo no topo da página (celular e tablet; no computador o menu lateral já mostra as mesmas telas). */
function AbasGrupo({ grupo, caminho }: { grupo: GrupoMenu; caminho: string }) {
  // O item mais específico é o atual (ex.: /loja/carregamentos não marca /loja)
  const atual = grupo.itens.filter((i) => itemAtivo(caminho, i)).sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <nav aria-label={`Telas de ${grupo.rotulo}`} className="-mx-3 mb-4 overflow-x-auto px-3 sm:mx-0 sm:px-0 lg:hidden nao-imprimir">
      <ul className="flex min-w-max items-center gap-1 border-b border-border">
        {grupo.itens.map((i) => {
          const ativo = i === atual;
          return (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={ativo ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex h-10 items-center border-b-2 px-2.5 text-sm transition-colors",
                  ativo ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {i.rotulo}
                <MarcadorNavegacao />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SinoNotificacoes({ naoLidasIniciais, usuarioId, chavePush }: { naoLidasIniciais: number; usuarioId: string; chavePush: string | null }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState<NotificacaoResumo[] | null>(null);
  const [naoLidas, setNaoLidas] = useState(naoLidasIniciais);
  // Quando a página é recarregada pelo servidor, o contador recebido prevalece.
  const [iniciaisAnteriores, setIniciaisAnteriores] = useState(naoLidasIniciais);
  if (naoLidasIniciais !== iniciaisAnteriores) {
    setIniciaisAnteriores(naoLidasIniciais);
    setNaoLidas(naoLidasIniciais);
  }

  useEffect(() => {
    // Atualiza o contador periodicamente (sem recarregar a página).
    const t = setInterval(() => {
      if (document.visibilityState === "visible") listarNotificacoes().then((r) => setNaoLidas(r.naoLidas)).catch(() => {});
    }, 60000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    // Quem ativou os avisos neste aparelho volta a recebê-los nesta sessão.
    renovarAvisos(usuarioId, chavePush).catch(() => {});
  }, [usuarioId, chavePush]);

  useEffect(() => {
    // Avisos em tempo real (a RLS do banco só entrega os da própria pessoa).
    const supabase = criarClienteNavegador();
    let canal: ReturnType<typeof supabase.channel> | null = null;
    let ativo = true;

    const aoMudar = (mudanca: { eventType: string; new: Partial<NotificacaoResumo> }) => {
      listarNotificacoes()
        .then((r) => {
          setNaoLidas(r.naoLidas);
          setItens((atuais) => (atuais === null ? null : r.itens));
        })
        .catch(() => {});
      const n = mudanca.new;
      if (mudanca.eventType === "DELETE" || !n.titulo || n.lida_em) return;
      // Com os avisos ativos neste aparelho, o próprio sistema já mostra a notificação.
      if (document.visibilityState !== "visible" || avisosAtivosParaUsuario(usuarioId)) return;
      const link = n.link;
      // Quem já está na tela do aviso (ex.: a própria conversa) vê a novidade ali mesmo
      if (link && new URL(link, window.location.origin).pathname === window.location.pathname) return;
      toast(n.titulo, {
        id: `aviso-${n.id}`,
        description: n.corpo ?? undefined,
        action: link ? { label: "Abrir", onClick: () => router.push(link) } : undefined,
      });
    };

    const assinar = async () => {
      // O canal precisa se identificar com a sessão antes de entrar: sem isso o
      // banco recusa a assinatura (o aviso é filtrado pelas regras de acesso).
      await supabase.realtime.setAuth();
      if (!ativo) return;
      canal = supabase
        .channel(`avisos-${usuarioId}-${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "notificacoes", filter: `user_id=eq.${usuarioId}` }, (m) =>
          aoMudar(m as unknown as { eventType: string; new: Partial<NotificacaoResumo> }),
        )
        .subscribe();
    };
    assinar().catch(() => {});
    return () => {
      ativo = false;
      if (canal) supabase.removeChannel(canal);
    };
  }, [usuarioId, router]);

  async function abrir(v: boolean) {
    setAberto(v);
    if (v) {
      const r = await listarNotificacoes();
      setItens(r.itens);
      setNaoLidas(r.naoLidas);
    }
  }

  return (
    <Popover open={aberto} onOpenChange={abrir}>
      <PopoverGatilho asChild>
        <Button variante="fantasma" tamanho="icone" aria-label={`Notificações${naoLidas ? ` (${naoLidas} não lidas)` : ""}`} className="relative">
          <Bell className="size-5" />
          {naoLidas > 0 ? (
            // No canto de cima do sino (sem cobrir o desenho), em vermelho forte fixo: o "perigo" dos temas escuros é
            // rosa claro e o número branco ficava ilegível
            <span className="pointer-events-none absolute left-1/2 top-0.5 ml-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none tabular-nums text-white ring-2 ring-card">
              {naoLidas > 99 ? "99+" : naoLidas}
            </span>
          ) : null}
        </Button>
      </PopoverGatilho>
      <PopoverConteudo className="w-96">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <p className="text-sm font-semibold">Notificações</p>
          {naoLidas > 0 ? (
            <button
              className="text-xs text-primary hover:underline"
              onClick={async () => {
                await marcarNotificacoesLidas();
                setNaoLidas(0);
                setItens((l) => l?.map((n) => ({ ...n, lida_em: n.lida_em ?? new Date().toISOString() })) ?? null);
                router.refresh();
              }}
            >
              Marcar todas como lidas
            </button>
          ) : null}
        </div>
        <ul className="max-h-96 divide-y divide-border overflow-y-auto">
          {itens === null ? <li className="px-3 py-6 text-center text-sm text-muted-foreground">Carregando...</li> : null}
          {itens?.length === 0 ? <li className="px-3 py-6 text-center text-sm text-muted-foreground">Nenhuma notificação.</li> : null}
          {itens?.map((n) => (
            <li key={n.id} className={cn("px-3 py-2.5", !n.lida_em && "bg-bege/50")}>
              <Link
                href={n.link ?? "/notificacoes"}
                onClick={() => {
                  setAberto(false);
                  if (!n.lida_em) marcarNotificacoesLidas([n.id]);
                }}
                className="block space-y-0.5"
              >
                <p className="text-sm font-medium leading-snug">{n.titulo}</p>
                {n.corpo ? <p className="line-clamp-2 whitespace-pre-line text-xs text-muted-foreground">{n.corpo}</p> : null}
                <p className="text-[11px] text-muted-foreground">{formatarRelativo(n.created_at)}</p>
              </Link>
            </li>
          ))}
        </ul>
        <ConviteAvisos usuarioId={usuarioId} chavePublica={chavePush} aoNavegar={() => setAberto(false)} />
        <div className="border-t border-border px-3 py-2 text-center">
          <Link href="/notificacoes" onClick={() => setAberto(false)} className="text-xs text-primary hover:underline">
            Ver todas
          </Link>
        </div>
      </PopoverConteudo>
    </Popover>
  );
}

function MenuUsuario({ usuario }: { usuario: Props["usuario"] }) {
  const { theme, setTheme } = useTheme();
  const montado = useSyncExternalStore(semInscricao, noNavegador, noServidor);
  const iniciais = usuario.nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  const temas = [
    ["light", "Claro", Sun],
    ["dark", "Escuro", Moon],
    ["system", "Igual ao aparelho", Monitor],
  ] as const;
  return (
    <Menu>
      <MenuGatilho asChild>
        <button
          className="ml-1 flex size-8 items-center justify-center rounded-full bg-institucional text-xs font-semibold text-institucional-texto ring-offset-2 ring-offset-card transition-shadow hover:ring-2 hover:ring-border"
          aria-label="Menu do usuário"
        >
          {iniciais || <UserCircle className="size-5" />}
        </button>
      </MenuGatilho>
      <MenuConteudo className="w-64" align="end">
        <div className="px-2.5 py-2">
          <p className="truncate text-sm font-semibold">{usuario.nome}</p>
          <p className="truncate text-xs text-muted-foreground">{usuario.email}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{ROTULO_PAPEL[usuario.tipo]}</p>
        </div>
        <MenuSeparador />
        <MenuItem asChild>
          <Link href="/conta">
            <UserCircle /> Minha conta e segurança
          </Link>
        </MenuItem>
        <MenuItem asChild>
          <Link href="/notificacoes">
            <Bell /> Notificações
          </Link>
        </MenuItem>
        <MenuSeparador />
        <MenuRotulo>Aparência</MenuRotulo>
        {temas.map(([valor, rotulo, Icone]) => (
          <MenuItem key={valor} onSelect={() => setTheme(valor)}>
            <Icone /> {rotulo}
            {montado && theme === valor ? <Check className="ml-auto text-primary" /> : null}
          </MenuItem>
        ))}
        <MenuSeparador />
        <form action="/auth/sair" method="post" onSubmit={() => limparRascunhos()}>
          <button type="submit" className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm text-perigo hover:bg-muted [&_svg]:size-4">
            <LogOut /> Sair
          </button>
        </form>
      </MenuConteudo>
    </Menu>
  );
}
