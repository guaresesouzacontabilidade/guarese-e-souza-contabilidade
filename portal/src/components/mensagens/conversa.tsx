"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Lock, MessageSquarePlus, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Campo, Checkbox, Input, Select, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Alerta } from "@/components/ui/feedback";
import { alterarStatusConversa, criarConversa, enviarMensagem } from "@/lib/mensagens/acoes";
import { SeletorAnexos, type Anexo } from "./anexos";
import { DEPARTAMENTOS, type Departamento } from "@/lib/mensagens/departamentos";
import { useChaveEnvio, useRascunho } from "@/lib/rascunho";

const SEM_CONEXAO = "Sem conexão com o portal agora. Seu texto ficou guardado neste aparelho: tente de novo quando a internet voltar.";

interface ConfigAnexos {
  categoria: string;
  competencia: string;
  extensoes: string[];
  limiteMb: number;
}

export function NovaConversa({
  empresaId,
  equipe,
  competencias,
  anexos: cfg,
  base,
  inicial,
}: {
  empresaId: string;
  equipe: boolean;
  competencias: { valor: string; rotulo: string }[];
  anexos: ConfigAnexos;
  base: string;
  /** Conversa já começada a partir de outra tela ("Tenho uma dúvida"): setor, assunto e o contexto do item. */
  inicial?: { assunto?: string; departamento?: Departamento | null; contexto?: string | null; abrir?: boolean };
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(Boolean(inicial?.abrir));
  const [assunto, setAssunto] = useState(inicial?.assunto ?? "");
  const [departamento, setDepartamento] = useState<Departamento>(inicial?.departamento ?? "geral");
  const [corpo, setCorpo, limparCorpo, recuperadoNova] = useRascunho(`nova-conversa:${empresaId}`);
  const [chaveEnvio, renovarChave] = useChaveEnvio();
  const [tipo, setTipo] = useState<"mensagem" | "solicitacao">("mensagem");
  const [competencia, setCompetencia] = useState("");
  const [anexos, setAnexos] = useState<Anexo[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  function enviar() {
    setErro(null);
    iniciar(async () => {
      const texto = inicial?.contexto ? `${corpo}\n\n— Referência: ${inicial.contexto}` : corpo;
      let r: Awaited<ReturnType<typeof criarConversa>>;
      try {
        r = await criarConversa(empresaId, { assunto, corpo: texto, tipo, competencia: competencia || null, anexos: anexos.map((a) => a.id), departamento, chave: chaveEnvio() });
      } catch {
        setErro(SEM_CONEXAO);
        return;
      }
      if (!r.ok || !r.dados) {
        setErro(r.mensagem ?? "Não foi possível enviar.");
        return;
      }
      toast.success("Mensagem enviada.");
      renovarChave();
      setAberto(false);
      setAssunto("");
      limparCorpo();
      setAnexos([]);
      router.push(`${base}/${r.dados.id}`);
    });
  }

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button>
          <MessageSquarePlus /> Nova conversa
        </Button>
      </DialogTrigger>
      <DialogContent titulo="Nova conversa" descricao={equipe ? "A empresa é avisada no portal e por e-mail." : "A equipe do escritório recebe sua mensagem e responde por aqui."} largura="lg">
        <div className="space-y-4">
          {erro ? <Alerta tom="perigo">{erro}</Alerta> : null}
          {equipe ? (
            <Campo rotulo="Tipo" htmlFor="nc-tipo">
              <Select id="nc-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as "mensagem" | "solicitacao")}>
                <option value="mensagem">Mensagem</option>
                <option value="solicitacao">Solicitação (pede uma ação ou documento ao cliente)</option>
              </Select>
            </Campo>
          ) : null}
          {inicial?.contexto ? (
            <div className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm">
              <p className="text-xs font-medium text-muted-foreground">Sobre</p>
              <p>{inicial.contexto}</p>
              <p className="mt-1 text-xs text-muted-foreground">A referência vai junto com a sua mensagem.</p>
            </div>
          ) : null}
          <Campo rotulo="Setor" htmlFor="nc-setor">
            <Select id="nc-setor" value={departamento} onChange={(e) => setDepartamento(e.target.value as Departamento)}>
              {DEPARTAMENTOS.map(([v, r]) => (
                <option key={v} value={v}>
                  {r}
                </option>
              ))}
            </Select>
          </Campo>
          <Campo rotulo="Assunto" htmlFor="nc-assunto" obrigatorio>
            <Input id="nc-assunto" value={assunto} onChange={(e) => setAssunto(e.target.value)} maxLength={200} placeholder="Ex.: dúvida sobre a guia do Simples" />
          </Campo>
          <Campo rotulo="Mensagem" htmlFor="nc-corpo" obrigatorio ajuda={recuperadoNova ? "Recuperamos o texto que você tinha começado neste aparelho." : undefined}>
            <Textarea id="nc-corpo" value={corpo} onChange={(e) => setCorpo(e.target.value)} rows={6} maxLength={10000} />
          </Campo>
          <Campo rotulo="Competência relacionada (opcional)" htmlFor="nc-comp">
            <Select id="nc-comp" value={competencia} onChange={(e) => setCompetencia(e.target.value)}>
              <option value="">Nenhuma</option>
              {competencias.map((c) => (
                <option key={c.valor} value={c.valor}>
                  {c.rotulo}
                </option>
              ))}
            </Select>
          </Campo>
          <SeletorAnexos empresaId={empresaId} anexos={anexos} aoMudar={setAnexos} {...cfg} />
          <div className="flex justify-end">
            <Button onClick={enviar} disabled={pendente || !assunto.trim() || !corpo.trim()}>
              {pendente ? <Loader2 className="animate-spin" /> : <Send />} Enviar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ResponderConversa({
  empresaId,
  conversaId,
  equipe,
  status,
  anexos: cfg,
}: {
  empresaId: string;
  conversaId: string;
  equipe: boolean;
  status: string;
  anexos: ConfigAnexos;
}) {
  const router = useRouter();
  const [corpo, setCorpo, limparCorpo, recuperado] = useRascunho(`conversa:${conversaId}`);
  const [chaveEnvio, renovarChave] = useChaveEnvio();
  const [interna, setInterna] = useState(false);
  const [anexos, setAnexos] = useState<Anexo[]>([]);
  const [pendente, iniciar] = useTransition();

  function enviar() {
    iniciar(async () => {
      let r: Awaited<ReturnType<typeof enviarMensagem>>;
      try {
        r = await enviarMensagem(empresaId, conversaId, corpo, interna, anexos.map((a) => a.id), chaveEnvio());
      } catch {
        toast.error(SEM_CONEXAO);
        return;
      }
      if (r.ok) {
        toast.success(r.mensagem ?? "Enviado.");
        renovarChave();
        limparCorpo();
        setAnexos([]);
        setInterna(false);
        router.refresh();
      } else toast.error(r.mensagem ?? "Não foi possível enviar.");
    });
  }

  function mudarStatus(novo: "aberta" | "resolvida") {
    iniciar(async () => {
      const r = await alterarStatusConversa(empresaId, conversaId, novo);
      if (r.ok) {
        toast.success(r.mensagem ?? "Atualizado.");
        router.refresh();
      } else toast.error(r.mensagem ?? "Não foi possível atualizar.");
    });
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-sm">
      <Textarea
        aria-label="Sua resposta"
        value={corpo}
        onChange={(e) => setCorpo(e.target.value)}
        rows={4}
        maxLength={10000}
        placeholder={interna ? "Nota interna (visível somente para a equipe do escritório)" : "Escreva sua resposta"}
        className={interna ? "border-alerta bg-alerta-bg/40" : undefined}
      />
      {recuperado && corpo ? <p className="text-xs text-muted-foreground">Recuperamos o texto que você tinha começado neste aparelho.</p> : null}
      {interna ? (
        <p className="text-xs text-muted-foreground">Notas internas não aceitam anexos (o arquivo ficaria visível para a empresa).</p>
      ) : (
        <SeletorAnexos empresaId={empresaId} anexos={anexos} aoMudar={setAnexos} {...cfg} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          {equipe ? (
            <label className="inline-flex items-center gap-2 text-sm">
              <Checkbox
                checked={interna}
                disabled={anexos.length > 0}
                onChange={(e) => setInterna(e.target.checked)}
              />
              <Lock className="size-3.5" /> Nota interna
            </label>
          ) : null}
          {status === "aberta" ? (
            <Button tamanho="sm" variante="fantasma" disabled={pendente} onClick={() => mudarStatus("resolvida")}>
              <CheckCircle2 /> Marcar como resolvida
            </Button>
          ) : (
            <Button tamanho="sm" variante="fantasma" disabled={pendente} onClick={() => mudarStatus("aberta")}>
              <RotateCcw /> Reabrir
            </Button>
          )}
        </div>
        <Button onClick={enviar} disabled={pendente || !corpo.trim()}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />} {interna ? "Registrar nota" : "Enviar"}
        </Button>
      </div>
    </div>
  );
}
