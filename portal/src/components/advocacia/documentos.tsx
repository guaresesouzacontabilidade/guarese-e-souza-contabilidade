"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Copy, Download, FileText, History, Loader2, RotateCcw, Save, Search, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Campo, Checkbox, Input, Select, Textarea } from "@/components/ui/form";
import { BotaoAcao, BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { cn } from "@/lib/utils";
import { criarDocumento, definirStatusDocumento, excluirDocumento, personalizarModelo, restaurarVersao, salvarDocumento, salvarModelo } from "@/lib/advocacia/acoes";
import { lerDocumento, marcarPendencias, pendencias, type Trecho } from "@/lib/advocacia/formato";
import { CAMPOS } from "@/lib/advocacia/preencher";
import { CATEGORIAS_DOCUMENTO } from "@/lib/advocacia/rotulos";

// -----------------------------------------------------------------------------
// Pré-visualização (o mesmo desenho do PDF)
// -----------------------------------------------------------------------------

function Trechos({ ts }: { ts: Trecho[] }) {
  return (
    <>
      {ts.flatMap((t, i) =>
        marcarPendencias(t.texto).map((p, j) =>
          p.pendencia ? (
            <mark key={`${i}-${j}`} className="rounded bg-amber-200/80 px-0.5 text-amber-950" data-pendencia>
              {p.texto}
            </mark>
          ) : t.negrito ? (
            <strong key={`${i}-${j}`}>{p.texto}</strong>
          ) : (
            <React.Fragment key={`${i}-${j}`}>{p.texto}</React.Fragment>
          ),
        ),
      )}
    </>
  );
}

function Linhas({ ls }: { ls: Trecho[][] }) {
  return (
    <>
      {ls.map((l, i) => (
        <React.Fragment key={i}>
          {i ? <br /> : null}
          <Trechos ts={l} />
        </React.Fragment>
      ))}
    </>
  );
}

export function Previa({ conteudo, className }: { conteudo: string; className?: string }) {
  const blocos = React.useMemo(() => lerDocumento(conteudo), [conteudo]);
  return (
    <div className={cn("rounded-lg border border-border bg-white px-6 py-8 font-[Arial,Helvetica,sans-serif] text-[13px] leading-relaxed text-neutral-900 shadow-inner sm:px-10", className)} data-testid="previa-documento">
      {blocos.map((b, i) => {
        switch (b.tipo) {
          case "titulo":
            return (
              <p key={i} className="my-4 text-center text-[15px] font-bold">
                <Trechos ts={b.trechos} />
              </p>
            );
          case "subtitulo":
            return (
              <p key={i} className="mb-2 mt-4 font-bold">
                <Trechos ts={b.trechos} />
              </p>
            );
          case "centro":
            return (
              <p key={i} className="my-3 text-center">
                <Linhas ls={b.linhas} />
              </p>
            );
          case "item":
            return (
              <p key={i} className="mb-1.5 ml-6 text-justify -indent-3">
                • <Trechos ts={b.trechos} />
              </p>
            );
          case "quebra":
            return <hr key={i} className="my-6 border-dashed border-neutral-300" aria-label="Quebra de página" />;
          default:
            return (
              <p key={i} className="mb-3 indent-10 text-justify">
                <Linhas ls={b.linhas} />
              </p>
            );
        }
      })}
    </div>
  );
}

/** Ajuda curta do formato do texto. */
function AjudaFormato() {
  return (
    <details className="rounded-lg border border-border px-3 py-2 text-xs text-muted-foreground">
      <summary className="cursor-pointer font-medium text-foreground">Como formatar o texto</summary>
      <ul className="mt-2 space-y-1">
        <li>
          <code># TÍTULO</code> — título centralizado em negrito
        </li>
        <li>
          <code>## I — DOS FATOS</code> — subtítulo em negrito
        </li>
        <li>
          <code>**texto**</code> — negrito no meio da frase
        </li>
        <li>
          <code>- item</code> — item de lista; <code>&gt;&gt; texto</code> — linha centralizada
        </li>
        <li>
          <code>[quebra de página]</code> — começa outra página. Linha em branco separa os parágrafos.
        </li>
        <li>
          <code>{"{{cliente.nome}}"}</code> — campo: é preenchido sozinho ao salvar.
        </li>
        <li>Trechos entre colchetes em MAIÚSCULAS ficam destacados como pendência e impedem marcar como final.</li>
      </ul>
    </details>
  );
}

/** Insere um campo {{...}} onde está o cursor. */
function InserirCampo({ alvo, aoInserir }: { alvo: React.RefObject<HTMLTextAreaElement | null>; aoInserir: (texto: string) => void }) {
  const grupos = React.useMemo(() => {
    const m = new Map<string, typeof CAMPOS>();
    for (const c of CAMPOS) m.set(c.grupo, [...(m.get(c.grupo) ?? []), c]);
    return [...m.entries()];
  }, []);
  return (
    <Select
      aria-label="Inserir campo"
      value=""
      className="h-9 w-auto max-w-60"
      onChange={(e) => {
        const chave = e.target.value;
        if (!chave) return;
        const el = alvo.current;
        const campo = chave === "assinatura" || chave === "assinatura_cliente" ? `\n{{${chave}}}\n` : `{{${chave}}}`;
        if (!el) return aoInserir(campo);
        const ini = el.selectionStart ?? el.value.length;
        const fim = el.selectionEnd ?? ini;
        const novo = el.value.slice(0, ini) + campo + el.value.slice(fim);
        aoInserir(novo);
        requestAnimationFrame(() => {
          el.focus();
          el.setSelectionRange(ini + campo.length, ini + campo.length);
        });
      }}
    >
      <option value="">Inserir campo…</option>
      {grupos.map(([g, cs]) => (
        <optgroup key={g} label={g}>
          {cs.map((c) => (
            <option key={c.chave} value={c.chave}>
              {c.rotulo}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  );
}

// -----------------------------------------------------------------------------
// Novo documento: escolher o modelo, o cliente e o processo
// -----------------------------------------------------------------------------

export interface ModeloOpcao {
  valor: string;
  titulo: string;
  descricao: string;
  categoria: string;
  pedeProcesso: boolean;
  proprio: boolean;
}

export function NovoDocumento({
  empresaId,
  modelos,
  clientes,
  processos,
  inicial,
}: {
  empresaId: string;
  modelos: ModeloOpcao[];
  clientes: { id: string; rotulo: string }[];
  processos: { id: string; rotulo: string; cliente_id: string }[];
  inicial: { modelo?: string; clienteId?: string; processoId?: string };
}) {
  const router = useRouter();
  const [busca, setBusca] = React.useState("");
  const [modelo, setModelo] = React.useState(inicial.modelo ?? "");
  const [cliente, setCliente] = React.useState(inicial.clienteId ?? "");
  const [processo, setProcesso] = React.useState(inicial.processoId ?? "");
  const escolhido = modelos.find((m) => m.valor === modelo) ?? null;
  const filtrados = React.useMemo(() => {
    const q = busca
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .trim();
    if (!q) return modelos;
    return modelos.filter((m) =>
      `${m.titulo} ${m.descricao}`
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .includes(q),
    );
  }, [busca, modelos]);
  const porCategoria = Object.keys(CATEGORIAS_DOCUMENTO)
    .map((c) => [c, filtrados.filter((m) => m.categoria === c)] as const)
    .filter(([, ms]) => ms.length);
  const processosDoCliente = processos.filter((p) => !cliente || p.cliente_id === cliente);

  return (
    <FormularioAcao
      acao={criarDocumento.bind(null, empresaId)}
      manterAoErrar
      atualizarAoSucesso={false}
      aoSucesso={(r) => {
        const id = (r.dados as { id?: string } | undefined)?.id;
        if (id) router.push(`/e/${empresaId}/advocacia/documentos/${id}`);
      }}
      className="grid gap-5 lg:grid-cols-[1fr_22rem]"
    >
      {({ estado, pendente }) => (
        <>
          <Card>
            <CardHeader>
              <CardTitle>1. Escolha o modelo</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar: procuração, contestação, apelação…" className="pl-9" aria-label="Procurar modelo" />
              </label>
              {estado.erros?.modelo ? <p className="text-sm text-perigo">{estado.erros.modelo[0]}</p> : null}
              <input type="hidden" name="modelo" value={modelo} />
              <div className="max-h-[32rem] space-y-4 overflow-y-auto pr-1" role="radiogroup" aria-label="Modelos">
                {porCategoria.map(([cat, ms]) => (
                  <section key={cat}>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{CATEGORIAS_DOCUMENTO[cat as keyof typeof CATEGORIAS_DOCUMENTO]}</h3>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {ms.map((m) => (
                        <button
                          key={m.valor}
                          type="button"
                          role="radio"
                          aria-checked={modelo === m.valor}
                          onClick={() => setModelo(m.valor)}
                          className={cn(
                            "rounded-xl border p-3 text-left text-sm transition-colors",
                            modelo === m.valor ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:border-primary/40",
                          )}
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <FileText className="size-4 shrink-0 text-primary" /> {m.titulo}
                            {m.proprio ? <Badge variante="info">do escritório</Badge> : null}
                          </span>
                          <span className="mt-1 block text-xs text-muted-foreground">{m.descricao}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
                {!porCategoria.length ? <p className="text-sm text-muted-foreground">Nenhum modelo com esse nome.</p> : null}
              </div>
            </CardContent>
          </Card>
          <Card className="h-fit lg:sticky lg:top-20">
            <CardHeader>
              <CardTitle>2. Para quem</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Campo rotulo="Cliente" htmlFor="nd-cliente" obrigatorio erro={estado.erros?.cliente_id}>
                <Select
                  id="nd-cliente"
                  name="cliente_id"
                  value={cliente}
                  onChange={(e) => {
                    setCliente(e.target.value);
                    setProcesso("");
                  }}
                >
                  <option value="">Escolha o cliente</option>
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.rotulo}
                    </option>
                  ))}
                </Select>
              </Campo>
              <Campo rotulo={escolhido?.pedeProcesso ? "Processo" : "Processo (opcional)"} htmlFor="nd-processo" obrigatorio={escolhido?.pedeProcesso} erro={estado.erros?.processo_id}>
                <Select id="nd-processo" name="processo_id" value={processo} onChange={(e) => setProcesso(e.target.value)}>
                  <option value="">{processosDoCliente.length ? "Sem processo" : "O cliente não tem processo"}</option>
                  {processosDoCliente.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.rotulo}
                    </option>
                  ))}
                </Select>
              </Campo>
              <Campo rotulo="Título (opcional)" htmlFor="nd-titulo" ajuda="Vazio: o nome do modelo e do cliente.">
                <Input id="nd-titulo" name="titulo" maxLength={200} />
              </Campo>
              {escolhido ? <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">Modelo: {escolhido.titulo}</p> : null}
              <BotaoEnviar pendente={pendente} textoPendente="Preparando…" className="w-full">
                Criar documento preenchido
              </BotaoEnviar>
              <p className="text-xs text-muted-foreground">Os dados do cliente, do processo e do advogado entram sozinhos. O que faltar aparece destacado para completar.</p>
            </CardContent>
          </Card>
        </>
      )}
    </FormularioAcao>
  );
}

// -----------------------------------------------------------------------------
// Editor do documento
// -----------------------------------------------------------------------------

export interface VersaoDoc {
  id: string;
  versao: number;
  autor_nome: string | null;
  created_at: string;
}

export function EditorDocumento({
  empresaId,
  documento,
  versoes,
  podeApagar,
}: {
  empresaId: string;
  documento: { id: string; titulo: string; conteudo: string; status: string; versao: number };
  versoes: VersaoDoc[];
  podeApagar: boolean;
}) {
  const router = useRouter();
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const [titulo, setTitulo] = React.useState(documento.titulo);
  const [conteudo, setConteudo] = React.useState(documento.conteudo);
  const [salvando, iniciar] = React.useTransition();
  const final = documento.status === "final";
  const mudou = titulo !== documento.titulo || conteudo !== documento.conteudo;
  const faltam = React.useMemo(() => pendencias(conteudo), [conteudo]);

  // Atualiza o texto quando o servidor devolve outra versão (salvar, restaurar)
  const [versaoVista, setVersaoVista] = React.useState(documento.versao);
  if (versaoVista !== documento.versao) {
    setVersaoVista(documento.versao);
    setTitulo(documento.titulo);
    setConteudo(documento.conteudo);
  }

  // Aviso ao sair com alterações não salvas
  React.useEffect(() => {
    if (!mudou) return;
    const aviso = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [mudou]);

  const salvar = React.useCallback(() => {
    iniciar(async () => {
      const r = await salvarDocumento(empresaId, documento.id, titulo, conteudo);
      if (r.ok) {
        toast.success(r.mensagem ?? "Salvo.");
        router.refresh();
      } else toast.error(r.mensagem ?? "Não foi possível salvar.");
    });
  }, [empresaId, documento.id, titulo, conteudo, router]);

  // Ctrl+S salva
  React.useEffect(() => {
    const atalho = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!final && mudou && !salvando) salvar();
      }
    };
    window.addEventListener("keydown", atalho);
    return () => window.removeEventListener("keydown", atalho);
  }, [final, mudou, salvando, salvar]);

  const base = `/api/advocacia/${empresaId}/documentos/${documento.id}`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {final ? (
          <Badge variante="sucesso">
            <CheckCircle2 /> Final
          </Badge>
        ) : (
          <Badge variante="alerta">Rascunho</Badge>
        )}
        <span className="text-xs text-muted-foreground">versão {documento.versao}</span>
        {mudou ? <span className="text-xs font-medium text-alerta">alterações não salvas</span> : null}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button asChild variante="contorno" tamanho="sm">
            <a href={`${base}?formato=pdf`} target="_blank" rel="noopener" aria-disabled={mudou}>
              <Download /> PDF
            </a>
          </Button>
          <Button asChild variante="contorno" tamanho="sm">
            <a href={`${base}?formato=docx`} aria-disabled={mudou}>
              <Download /> Word
            </a>
          </Button>
          {final ? (
            <BotaoAcao acao={() => definirStatusDocumento(empresaId, documento.id, "rascunho")} variante="contorno" tamanho="sm">
              <Undo2 /> Reabrir como rascunho
            </BotaoAcao>
          ) : (
            <>
              <BotaoAcao
                acao={() => definirStatusDocumento(empresaId, documento.id, "final")}
                variante="contorno"
                tamanho="sm"
                disabled={mudou || faltam.length > 0}
                title={faltam.length ? "Complete as pendências destacadas" : mudou ? "Salve antes" : undefined}
              >
                <CheckCircle2 /> Marcar como final
              </BotaoAcao>
              <Button tamanho="sm" onClick={salvar} disabled={!mudou || salvando}>
                {salvando ? <Loader2 className="animate-spin" /> : <Save />} Salvar
              </Button>
            </>
          )}
        </div>
      </div>
      {mudou ? <p className="text-xs text-muted-foreground">Os arquivos (PDF e Word) saem com a última versão salva.</p> : null}
      {faltam.length && !final ? (
        <p className="flex items-start gap-2 rounded-lg border border-alerta/40 bg-alerta/10 px-3 py-2 text-sm" data-testid="pendencias">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-alerta" />
          <span>
            {faltam.length === 1 ? "1 pendência" : `${faltam.length} pendências`} para completar: {faltam.slice(0, 4).join(", ")}
            {faltam.length > 4 ? "…" : ""}
          </span>
        </p>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="space-y-2">
          <Campo rotulo="Título" htmlFor="doc-titulo">
            <Input id="doc-titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={200} disabled={final} />
          </Campo>
          {!final ? (
            <div className="flex flex-wrap items-center gap-2">
              <InserirCampo alvo={ref} aoInserir={setConteudo} />
            </div>
          ) : null}
          <Textarea
            ref={ref}
            aria-label="Texto do documento"
            value={conteudo}
            onChange={(e) => setConteudo(e.target.value)}
            readOnly={final}
            rows={30}
            spellCheck
            lang="pt-BR"
            className="min-h-[32rem] font-mono text-[13px] leading-relaxed"
          />
          <AjudaFormato />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Como vai sair</p>
          <Previa conteudo={conteudo} className="max-h-[48rem] overflow-y-auto" />
        </div>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="size-4" /> Histórico de versões
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-border text-sm">
            {versoes.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <strong>Versão {v.versao}</strong> — {new Date(v.created_at).toLocaleString("pt-BR", { timeZone: "America/Araguaina", dateStyle: "short", timeStyle: "short" })}
                  {v.autor_nome ? ` · ${v.autor_nome}` : ""}
                </span>
                {!final && v.versao !== documento.versao ? (
                  <BotaoAcao
                    acao={() => restaurarVersao(empresaId, documento.id, v.id)}
                    variante="fantasma"
                    tamanho="sm"
                    confirmar={{ titulo: `Voltar ao texto da versão ${v.versao}?`, descricao: "O texto atual continua no histórico.", textoConfirmar: "Restaurar" }}
                  >
                    <RotateCcw /> Restaurar
                  </BotaoAcao>
                ) : null}
              </li>
            ))}
          </ul>
          {podeApagar && !final ? (
            <div className="mt-4 border-t border-border pt-4">
              <BotaoAcao
                acao={() => excluirDocumento(empresaId, documento.id)}
                aoSucesso={() => router.push(`/e/${empresaId}/advocacia/documentos`)}
                variante="perigo"
                tamanho="sm"
                confirmar={{ titulo: "Apagar este rascunho?", descricao: "O rascunho e o histórico dele somem. Documento final não pode ser apagado.", textoConfirmar: "Apagar", perigo: true }}
              >
                <Trash2 /> Apagar rascunho
              </BotaoAcao>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Modelos do escritório
// -----------------------------------------------------------------------------

export function BotaoPersonalizar({ empresaId, codigo }: { empresaId: string; codigo: string }) {
  const router = useRouter();
  return (
    <BotaoAcao
      acao={() => personalizarModelo(empresaId, codigo)}
      aoSucesso={(r) => {
        const id = (r.dados as { id?: string } | undefined)?.id;
        if (id) router.push(`/e/${empresaId}/advocacia/modelos/${id}`);
      }}
      variante="fantasma"
      tamanho="sm"
    >
      <Copy /> Personalizar
    </BotaoAcao>
  );
}

export interface ModeloForm {
  id: string;
  titulo: string;
  categoria: string;
  descricao: string | null;
  conteudo: string;
  base_codigo: string | null;
  ativo: boolean;
}

export function EditorModelo({ empresaId, modelo }: { empresaId: string; modelo?: ModeloForm }) {
  const router = useRouter();
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const [conteudo, setConteudo] = React.useState(modelo?.conteudo ?? "# TÍTULO DO DOCUMENTO\n\n{{cliente.qualificacao}}, …\n\n{{assinatura}}");
  return (
    <FormularioAcao
      acao={salvarModelo.bind(null, empresaId, modelo?.id ?? null)}
      manterAoErrar
      aoSucesso={(r) => {
        const id = (r.dados as { id?: string } | undefined)?.id;
        if (!modelo && id) router.push(`/e/${empresaId}/advocacia/modelos/${id}`);
      }}
      className="space-y-4"
    >
      {({ estado, pendente }) => (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Campo rotulo="Nome do modelo" htmlFor="mo-titulo" obrigatorio erro={estado.erros?.titulo} className="sm:col-span-2">
              <Input id="mo-titulo" name="titulo" maxLength={150} defaultValue={modelo?.titulo ?? ""} required />
            </Campo>
            <Campo rotulo="Categoria" htmlFor="mo-cat" erro={estado.erros?.categoria}>
              <Select id="mo-cat" name="categoria" defaultValue={modelo?.categoria ?? "peticao"}>
                {Object.entries(CATEGORIAS_DOCUMENTO).map(([v, r]) => (
                  <option key={v} value={v}>
                    {r}
                  </option>
                ))}
              </Select>
            </Campo>
            <Campo rotulo="Para que serve" htmlFor="mo-desc" className="sm:col-span-3">
              <Input id="mo-desc" name="descricao" maxLength={500} defaultValue={modelo?.descricao ?? ""} />
            </Campo>
          </div>
          {modelo?.base_codigo ? <input type="hidden" name="base_codigo" value={modelo.base_codigo} /> : null}
          <div className="grid gap-4 xl:grid-cols-2">
            <div className="space-y-2">
              <InserirCampo alvo={ref} aoInserir={setConteudo} />
              <Textarea
                ref={ref}
                name="conteudo"
                aria-label="Texto do modelo"
                value={conteudo}
                onChange={(e) => setConteudo(e.target.value)}
                rows={28}
                className="min-h-[30rem] font-mono text-[13px] leading-relaxed"
              />
              {estado.erros?.conteudo ? <p className="text-sm text-perigo">{estado.erros.conteudo[0]}</p> : null}
              <AjudaFormato />
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Como vai sair (os campos aparecem entre chaves)</p>
              <Previa conteudo={conteudo} className="max-h-[46rem] overflow-y-auto" />
            </div>
          </div>
          {modelo ? (
            <label className="flex items-center gap-2 text-sm">
              <input type="hidden" name="ativo" value="off" />
              <Checkbox name="ativo" defaultChecked={modelo.ativo} /> Modelo ativo (aparece ao criar documentos)
            </label>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button asChild variante="fantasma">
              <Link href={`/e/${empresaId}/advocacia/modelos`}>Voltar aos modelos</Link>
            </Button>
            <BotaoEnviar pendente={pendente}>{modelo ? "Salvar modelo" : "Criar modelo"}</BotaoEnviar>
          </div>
        </>
      )}
    </FormularioAcao>
  );
}
