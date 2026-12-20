"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Fingerprint, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { criarClienteNavegador } from "@/lib/supabase/client";
import { formatarData } from "@/lib/formatos";
import { concluirEntradaComChave } from "@/app/(publico)/login/acoes";

/** O aparelho tem leitor de digital/rosto (ou chave de segurança) que o navegador entende? */
function useSuporteChave() {
  const [suporte, setSuporte] = React.useState<"carregando" | "sim" | "nao">("carregando");
  React.useEffect(() => {
    const pk = (window as Window & { PublicKeyCredential?: { isUserVerifyingPlatformAuthenticatorAvailable?: () => Promise<boolean> } }).PublicKeyCredential;
    if (!pk) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSuporte("nao");
      return;
    }
    // Sem leitor no aparelho ainda dá para usar o celular ou uma chave de segurança: o navegador oferece
    setSuporte("sim");
  }, []);
  return suporte;
}

function mensagemErro(e: unknown): string {
  const t = e instanceof Error ? `${e.name} ${e.message}` : String(e ?? "");
  if (/NotAllowed|abort|cancel/i.test(t)) return "Cancelado. Nada foi alterado.";
  if (/InvalidState|already/i.test(t)) return "Este aparelho já está cadastrado.";
  if (/not.?enabled|disabled|passkey.*off/i.test(t)) return "A entrada com digital não está ativada neste portal.";
  return "Não deu certo agora. Tente de novo ou use a senha.";
}

/** Botão na tela de entrada (só aparece com o recurso ativado no provedor de login). */
export function EntrarComChave({ proximo }: { proximo?: string }) {
  const suporte = useSuporteChave();
  const [pendente, setPendente] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  if (suporte !== "sim") return null;

  async function entrar() {
    setErro(null);
    setPendente(true);
    try {
      const supabase = criarClienteNavegador();
      const { error } = await supabase.auth.signInWithPasskey();
      if (error) throw error;
      const manter = (document.querySelector('input[name="manter"]') as HTMLInputElement | null)?.checked ?? false;
      const r = await concluirEntradaComChave(proximo ?? null, manter);
      if (r && !r.ok) setErro(r.mensagem ?? "Não foi possível entrar.");
    } catch (e) {
      // O redirecionamento do Next também chega aqui como exceção: deixa seguir
      if (e && typeof e === "object" && "digest" in e && String((e as { digest?: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
      setErro(mensagemErro(e));
    } finally {
      setPendente(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 text-xs text-muted-foreground" aria-hidden>
        <span className="h-px flex-1 bg-border" /> ou <span className="h-px flex-1 bg-border" />
      </div>
      <Button type="button" variante="contorno" className="w-full" tamanho="lg" onClick={entrar} disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Fingerprint />} Entrar com digital ou rosto
      </Button>
      {erro ? (
        <p className="text-center text-sm text-perigo" role="alert">
          {erro}
        </p>
      ) : null}
    </div>
  );
}

interface Chave {
  id: string;
  friendly_name?: string | null;
  created_at: string;
  last_used_at?: string | null;
}

/** Minha conta: cadastrar este aparelho, ver e remover as chaves de acesso. */
export function ChavesDeAcesso({ ativo }: { ativo: boolean }) {
  const router = useRouter();
  const suporte = useSuporteChave();
  const [chaves, setChaves] = React.useState<Chave[] | null>(null);
  const [pendente, setPendente] = React.useState(false);

  const carregar = React.useCallback(async () => {
    if (!ativo) return;
    try {
      const { data, error } = await criarClienteNavegador().auth.passkey.list();
      if (error) throw error;
      setChaves((data ?? []) as Chave[]);
    } catch {
      setChaves([]);
    }
  }, [ativo]);
  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void carregar();
  }, [carregar]);

  async function cadastrar() {
    setPendente(true);
    try {
      const { error } = await criarClienteNavegador().auth.registerPasskey();
      if (error) throw error;
      toast.success("Pronto: na próxima entrada, use a digital ou o rosto deste aparelho.");
      await carregar();
      router.refresh();
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setPendente(false);
    }
  }

  async function remover(id: string) {
    setPendente(true);
    try {
      const { error } = await criarClienteNavegador().auth.passkey.delete({ passkeyId: id });
      if (error) throw error;
      toast.success("Chave removida. Esse aparelho volta a entrar só com a senha.");
      await carregar();
    } catch (e) {
      toast.error(mensagemErro(e));
    } finally {
      setPendente(false);
    }
  }

  if (!ativo) {
    return (
      <div className="space-y-2 text-sm" data-testid="chave-acesso">
        <p>
          <Badge>Desligado</Badge> A entrada com digital ou rosto ainda não foi ativada neste portal. Enquanto isso, entre com a senha (e o código, se tiver
          a verificação em duas etapas).
        </p>
        <p className="text-xs text-muted-foreground">Quem ativa é o administrador, no provedor de login. A digital nunca é enviada ao portal: fica no aparelho.</p>
      </div>
    );
  }
  return (
    <div className="space-y-3 text-sm" data-testid="chave-acesso">
      <p className="text-muted-foreground">
        Entre sem digitar a senha, usando a digital, o rosto ou o PIN do aparelho. A digital nunca sai do aparelho: o portal recebe só uma confirmação
        assinada, conferida pelo provedor de login.
      </p>
      {suporte === "nao" ? (
        <p>
          <Badge variante="alerta">Sem suporte</Badge> Este navegador não aceita chaves de acesso. Continue entrando com a senha, ou use outro navegador.
        </p>
      ) : (
        <Button onClick={cadastrar} disabled={pendente || suporte !== "sim"}>
          {pendente ? <Loader2 className="animate-spin" /> : <Fingerprint />} Cadastrar este aparelho
        </Button>
      )}
      {chaves === null ? null : chaves.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border" aria-label="Chaves de acesso cadastradas">
          {chaves.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0">
                <span className="block truncate font-medium">{c.friendly_name || "Chave de acesso"}</span>
                <span className="block text-xs text-muted-foreground">
                  Cadastrada em {formatarData(c.created_at)}
                  {c.last_used_at ? ` · último uso em ${formatarData(c.last_used_at)}` : ""}
                </span>
              </span>
              <Button tamanho="sm" variante="fantasma" onClick={() => remover(c.id)} disabled={pendente} aria-label={`Remover a chave ${c.friendly_name || "de acesso"}`}>
                <Trash2 /> Remover
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">Nenhum aparelho cadastrado ainda.</p>
      )}
    </div>
  );
}
