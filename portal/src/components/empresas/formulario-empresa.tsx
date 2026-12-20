"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, Save, Search } from "lucide-react";
import { toast } from "sonner";
import { Campo, Checkbox, Input, Select, Textarea } from "@/components/ui/form";
import { BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Button } from "@/components/ui/button";
import { PainelReceita } from "@/components/empresas/dados-receita";
import type { ResultadoAcao } from "@/lib/acoes";
import type { DadosReceita } from "@/lib/empresas/receita";
import { buscarDadosReceita } from "@/app/(app)/escritorio/empresas/acoes";
import { REGIMES, SERVICOS } from "@/lib/rotulos";
import { formatarCnpj, formatarCpf, somenteDigitos, validarCnpj, validarCpf } from "@/lib/formatos";
import { cn } from "@/lib/utils";

/** Etapas do cadastro de empresa nova (a edição continua numa página só). */
const ETAPAS = ["Identificação", "Endereço e contato", "Atendimento", "Conferir e cadastrar"] as const;
const CAMPO_ETAPA: Record<string, number> = { documento: 0, razao_social: 0, regime_tributario: 0, uf: 1, email: 1, servicos: 2 };
type Erros = Partial<Record<string, string>>;

/** Conferência da etapa (as mesmas regras do servidor, para avisar antes de seguir). */
function conferirEtapa(etapa: number, form: HTMLFormElement): Erros {
  const fd = new FormData(form);
  const v = (n: string) => String(fd.get(n) ?? "").trim();
  const e: Erros = {};
  if (etapa === 0) {
    const doc = somenteDigitos(v("documento"));
    const pj = v("tipo_pessoa") !== "PF";
    if (!doc) e.documento = "Informe o CNPJ ou CPF.";
    else if (pj ? !validarCnpj(doc) : !validarCpf(doc)) e.documento = pj ? "CNPJ inválido. Confira os números." : "CPF inválido. Confira os números.";
    if (!v("regime_tributario")) e.regime_tributario = "Escolha o regime tributário.";
    if (v("razao_social").length < 2) e.razao_social = "Informe a razão social (ou nome completo).";
  }
  if (etapa === 1) {
    if (v("uf") && !/^[A-Za-z]{2}$/.test(v("uf"))) e.uf = "Use a sigla do estado com 2 letras (ex.: TO).";
    if (v("email") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v("email"))) e.email = "E-mail inválido.";
  }
  if (etapa === 2 && !fd.getAll("servicos").length) e.servicos = "Selecione ao menos um serviço.";
  return e;
}

/** Resumo para conferir antes de cadastrar. */
function lerResumo(form: HTMLFormElement, equipe: { id: string; nome: string }[]) {
  const fd = new FormData(form);
  const v = (n: string) => String(fd.get(n) ?? "").trim();
  const endereco = [v("logradouro"), v("numero"), v("complemento"), v("bairro"), [v("cidade"), v("uf").toUpperCase()].filter(Boolean).join("/"), v("cep")].filter(Boolean).join(", ");
  return [
    { etapa: 0, rotulo: v("tipo_pessoa") === "PF" ? "CPF" : "CNPJ", valor: v("documento") },
    { etapa: 0, rotulo: "Razão social", valor: v("razao_social") },
    { etapa: 0, rotulo: "Nome fantasia", valor: v("nome_fantasia") },
    { etapa: 0, rotulo: "Regime tributário", valor: REGIMES[v("regime_tributario")] ?? "" },
    { etapa: 0, rotulo: "Atividade", valor: [v("cnae"), v("atividade_principal")].filter(Boolean).join(" · ") },
    { etapa: 1, rotulo: "Endereço", valor: endereco },
    { etapa: 1, rotulo: "Contato", valor: [v("email"), v("telefone")].filter(Boolean).join(" · ") },
    { etapa: 2, rotulo: "Contador responsável", valor: equipe.find((p) => p.id === v("contador_responsavel_id"))?.nome ?? "Não definido" },
    { etapa: 2, rotulo: "Serviços", valor: fd.getAll("servicos").map((x) => SERVICOS[String(x)] ?? String(x)).join(", ") },
  ];
}

export interface DadosEmpresaForm {
  tipo_pessoa?: string;
  documento?: string;
  razao_social?: string;
  nome_fantasia?: string | null;
  inscricao_estadual?: string | null;
  inscricao_municipal?: string | null;
  regime_tributario?: string;
  atividade_principal?: string | null;
  cnae?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
  cep?: string | null;
  email?: string | null;
  telefone?: string | null;
  contador_responsavel_id?: string | null;
  data_inicio_atendimento?: string | null;
  servicos?: string[];
  controla_estoque?: boolean;
  observacoes?: string | null;
  ativa?: boolean;
}

export function FormularioEmpresa({
  acao,
  inicial,
  equipe,
  edicao = false,
  somenteLeitura = false,
}: {
  acao: (anterior: ResultadoAcao, fd: FormData) => Promise<ResultadoAcao>;
  inicial?: DadosEmpresaForm;
  equipe: { id: string; nome: string }[];
  edicao?: boolean;
  somenteLeitura?: boolean;
}) {
  const [tipo, setTipo] = useState(inicial?.tipo_pessoa ?? "PJ");
  const [doc, setDoc] = useState(inicial?.documento ? (inicial.tipo_pessoa === "PF" ? formatarCpf(inicial.documento) : formatarCnpj(inicial.documento)) : "");
  const servicos = new Set(inicial?.servicos ?? ["contabil", "fiscal"]);
  const [receita, setReceita] = useState<DadosReceita | null>(null);
  const [buscando, iniciarBusca] = useTransition();
  // Cadastro novo em etapas; a edição continua numa página só
  const assistente = !edicao && !somenteLeitura;
  const [etapa, setEtapa] = useState(0);
  const [errosLocais, setErrosLocais] = useState<Erros>({});
  const [resumo, setResumo] = useState<ReturnType<typeof lerResumo>>([]);
  const raiz = useRef<HTMLFieldSetElement>(null);
  const oculto = (n: number) => assistente && etapa !== n;

  function irPara(n: number) {
    const form = raiz.current?.form;
    if (!form) return;
    if (n > etapa) {
      // Só avança com a etapa atual (e as do meio) em ordem
      for (let i = etapa; i < n; i++) {
        const e = conferirEtapa(i, form);
        if (Object.keys(e).length) {
          setErrosLocais(e);
          setEtapa(i);
          setTimeout(() => form.querySelector<HTMLElement>(`[name="${Object.keys(e)[0]}"]`)?.focus(), 0);
          return;
        }
      }
    }
    setErrosLocais({});
    if (n === ETAPAS.length - 1) setResumo(lerResumo(form, equipe));
    setEtapa(n);
    raiz.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  /** Consulta o CNPJ na Receita e preenche o formulário (a equipe confere antes de salvar). */
  function buscarNaReceita(form: HTMLFormElement | null) {
    if (!form) return;
    iniciarBusca(async () => {
      const r = await buscarDadosReceita(doc);
      if (!r.ok || !r.dados) {
        toast.error(r.mensagem ?? "Não foi possível consultar a Receita agora.");
        return;
      }
      const { receita: d, regime } = r.dados;
      const definir = (nome: string, valor: string | null | undefined) => {
        const campo = form.elements.namedItem(nome);
        if (valor && (campo instanceof HTMLInputElement || campo instanceof HTMLSelectElement)) campo.value = valor;
      };
      definir("razao_social", d.razaoSocial);
      definir("nome_fantasia", d.nomeFantasia);
      definir("cnae", d.cnaePrincipal?.codigo);
      definir("atividade_principal", d.cnaePrincipal?.descricao);
      definir("logradouro", d.endereco.logradouro);
      definir("numero", d.endereco.numero);
      definir("complemento", d.endereco.complemento);
      definir("bairro", d.endereco.bairro);
      definir("cidade", d.endereco.municipio);
      definir("uf", d.endereco.uf);
      definir("cep", d.endereco.cep);
      definir("email", d.email);
      definir("telefone", d.telefones[0]);
      // Regime: sugerido pela Receita; na edição, só preenche se estiver em branco
      const regimeAtual = form.elements.namedItem("regime_tributario");
      if (regime && regimeAtual instanceof HTMLSelectElement && (!edicao || !regimeAtual.value)) regimeAtual.value = regime;
      setReceita(d);
      toast.success(r.mensagem ?? "Dados da Receita preenchidos.");
    });
  }

  return (
    <FormularioAcao acao={acao} className="space-y-6">
      {({ estado, pendente }) => (
        <fieldset
          ref={raiz}
          disabled={somenteLeitura}
          className="scroll-mt-24 space-y-6"
          onKeyDown={(e) => {
            // Enter num campo leva à próxima etapa (não cadastra antes da conferência)
            if (assistente && etapa < ETAPAS.length - 1 && e.key === "Enter" && e.target instanceof HTMLInputElement) {
              e.preventDefault();
              irPara(etapa + 1);
            }
          }}
        >
          {assistente ? (
            <>
              <VoltarParaErro estado={estado.erros} aoVoltar={(n) => setEtapa(n)} />
              <ol className="flex flex-wrap gap-x-5 gap-y-2 border-b border-border pb-3 text-sm" aria-label="Etapas do cadastro">
                {ETAPAS.map((r, i) => (
                  <li key={r}>
                    <button
                      type="button"
                      onClick={() => irPara(i)}
                      aria-current={etapa === i ? "step" : undefined}
                      className={cn("inline-flex items-center gap-2", etapa === i ? "font-semibold text-titulo" : i < etapa ? "text-foreground" : "text-muted-foreground")}
                    >
                      <span
                        className={cn(
                          "grid size-6 place-items-center rounded-full border text-xs numero",
                          etapa === i ? "border-primary bg-primary text-primary-foreground" : i < etapa ? "border-primary text-primary" : "border-border",
                        )}
                        aria-hidden
                      >
                        {i < etapa ? <Check className="size-3.5" /> : i + 1}
                      </span>
                      {r}
                    </button>
                  </li>
                ))}
              </ol>
              <p className="sr-only" aria-live="polite">
                Etapa {etapa + 1} de {ETAPAS.length}: {ETAPAS[etapa]}
              </p>
            </>
          ) : null}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" hidden={oculto(0)}>
            <Campo rotulo="Tipo" htmlFor="tipo_pessoa">
              <Select id="tipo_pessoa" name="tipo_pessoa" value={tipo} onChange={(e) => setTipo(e.target.value)} disabled={edicao}>
                <option value="PJ">Pessoa jurídica (CNPJ)</option>
                <option value="PF">Pessoa física / produtor (CPF)</option>
              </Select>
              {edicao ? <input type="hidden" name="tipo_pessoa" value={tipo} /> : null}
            </Campo>
            <Campo
              rotulo={tipo === "PJ" ? "CNPJ" : "CPF"}
              htmlFor="documento"
              obrigatorio
              erro={errosLocais.documento ?? estado.erros?.documento}
              ajuda={tipo === "PJ" && !somenteLeitura ? "Digite o CNPJ e clique na lupa para buscar os dados na Receita." : undefined}
            >
              <div className="flex gap-2">
                <Input
                  id="documento"
                  name="documento"
                  inputMode="numeric"
                  value={doc}
                  readOnly={edicao}
                  onChange={(e) => {
                    const d = somenteDigitos(e.target.value).slice(0, tipo === "PJ" ? 14 : 11);
                    setDoc(d.length === 14 ? formatarCnpj(d) : d.length === 11 && tipo === "PF" ? formatarCpf(d) : d);
                  }}
                  placeholder={tipo === "PJ" ? "00.000.000/0000-00" : "000.000.000-00"}
                  aria-invalid={Boolean(estado.erros?.documento)}
                />
                {tipo === "PJ" && !somenteLeitura ? (
                  <Button
                    type="button"
                    variante="contorno"
                    tamanho="icone"
                    aria-label="Buscar dados na Receita"
                    title="Buscar dados na Receita"
                    disabled={buscando || somenteDigitos(doc).length !== 14}
                    onClick={(e) => buscarNaReceita(e.currentTarget.form)}
                  >
                    {buscando ? <Loader2 className="animate-spin" /> : <Search />}
                  </Button>
                ) : null}
              </div>
            </Campo>
            <Campo rotulo="Regime tributário" htmlFor="regime_tributario" obrigatorio erro={errosLocais.regime_tributario ?? estado.erros?.regime_tributario}>
              <Select id="regime_tributario" name="regime_tributario" defaultValue={inicial?.regime_tributario ?? ""}>
                <option value="" disabled>
                  Selecione
                </option>
                {Object.entries(REGIMES).map(([v, r]) => (
                  <option key={v} value={v}>
                    {r}
                  </option>
                ))}
              </Select>
            </Campo>
            <Campo rotulo={tipo === "PJ" ? "Razão social" : "Nome completo"} htmlFor="razao_social" obrigatorio erro={errosLocais.razao_social ?? estado.erros?.razao_social} className="sm:col-span-2">
              <Input id="razao_social" name="razao_social" defaultValue={inicial?.razao_social ?? ""} />
            </Campo>
            <Campo rotulo="Nome fantasia" htmlFor="nome_fantasia">
              <Input id="nome_fantasia" name="nome_fantasia" defaultValue={inicial?.nome_fantasia ?? ""} />
            </Campo>
            <Campo rotulo="Inscrição estadual" htmlFor="inscricao_estadual">
              <Input id="inscricao_estadual" name="inscricao_estadual" defaultValue={inicial?.inscricao_estadual ?? ""} />
            </Campo>
            <Campo rotulo="Inscrição municipal" htmlFor="inscricao_municipal">
              <Input id="inscricao_municipal" name="inscricao_municipal" defaultValue={inicial?.inscricao_municipal ?? ""} />
            </Campo>
            <Campo rotulo="CNAE principal" htmlFor="cnae">
              <Input id="cnae" name="cnae" defaultValue={inicial?.cnae ?? ""} placeholder="0000-0/00" />
            </Campo>
            <Campo rotulo="Atividade principal" htmlFor="atividade_principal" className="sm:col-span-2 lg:col-span-3">
              <Input id="atividade_principal" name="atividade_principal" defaultValue={inicial?.atividade_principal ?? ""} />
            </Campo>
          </section>

          {receita ? (
            <section className="space-y-2" hidden={oculto(0)}>
              <PainelReceita dados={receita} />
              <input type="hidden" name="dados_receita" value={JSON.stringify(receita)} />
              {!edicao && receita.socios.length ? (
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox name="cadastrar_socios" defaultChecked />
                  Cadastrar {receita.socios.length === 1 ? "o sócio" : `os ${receita.socios.length} sócios`} como contatos da empresa (sem e-mail e telefone; não recebem
                  lembretes)
                </label>
              ) : null}
            </section>
          ) : null}

          <section className="space-y-3" hidden={oculto(1)}>
            <h3 className="text-sm font-semibold">Endereço e contato</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
              <Campo rotulo="Logradouro" htmlFor="logradouro" className="lg:col-span-3">
                <Input id="logradouro" name="logradouro" defaultValue={inicial?.logradouro ?? ""} />
              </Campo>
              <Campo rotulo="Número" htmlFor="numero">
                <Input id="numero" name="numero" defaultValue={inicial?.numero ?? ""} />
              </Campo>
              <Campo rotulo="Complemento" htmlFor="complemento" className="lg:col-span-2">
                <Input id="complemento" name="complemento" defaultValue={inicial?.complemento ?? ""} />
              </Campo>
              <Campo rotulo="Bairro" htmlFor="bairro" className="lg:col-span-2">
                <Input id="bairro" name="bairro" defaultValue={inicial?.bairro ?? ""} />
              </Campo>
              <Campo rotulo="Cidade" htmlFor="cidade" className="lg:col-span-2">
                <Input id="cidade" name="cidade" defaultValue={inicial?.cidade ?? ""} />
              </Campo>
              <Campo rotulo="UF" htmlFor="uf" erro={errosLocais.uf ?? estado.erros?.uf}>
                <Input id="uf" name="uf" maxLength={2} defaultValue={inicial?.uf ?? ""} className="uppercase" />
              </Campo>
              <Campo rotulo="CEP" htmlFor="cep">
                <Input id="cep" name="cep" inputMode="numeric" defaultValue={inicial?.cep ?? ""} />
              </Campo>
              <Campo rotulo="E-mail da empresa" htmlFor="email" erro={errosLocais.email ?? estado.erros?.email} className="lg:col-span-3">
                <Input id="email" name="email" type="email" defaultValue={inicial?.email ?? ""} />
              </Campo>
              <Campo rotulo="Telefone" htmlFor="telefone" className="lg:col-span-3">
                <Input id="telefone" name="telefone" type="tel" defaultValue={inicial?.telefone ?? ""} />
              </Campo>
            </div>
          </section>

          <section className="space-y-3" hidden={oculto(2)}>
            <h3 className="text-sm font-semibold">Atendimento</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Campo rotulo="Contador responsável" htmlFor="contador_responsavel_id">
                <Select id="contador_responsavel_id" name="contador_responsavel_id" defaultValue={inicial?.contador_responsavel_id ?? ""}>
                  <option value="">Não definido</option>
                  {equipe.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </Select>
              </Campo>
              <Campo rotulo="Início do atendimento" htmlFor="data_inicio_atendimento">
                <Input id="data_inicio_atendimento" name="data_inicio_atendimento" type="date" defaultValue={inicial?.data_inicio_atendimento ?? ""} />
              </Campo>
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox name="controla_estoque" defaultChecked={inicial?.controla_estoque ?? false} />
                  Controla estoque (para cálculo do CMV)
                </label>
              </div>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Serviços contratados</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {Object.entries(SERVICOS).map(([v, r]) => (
                  <label key={v} className="flex items-center gap-2 text-sm">
                    <Checkbox name="servicos" value={v} defaultChecked={servicos.has(v)} />
                    {r}
                  </label>
                ))}
              </div>
              {errosLocais.servicos || estado.erros?.servicos ? (
                <p className="text-xs text-perigo" role="alert">
                  {errosLocais.servicos ?? estado.erros?.servicos?.[0]}
                </p>
              ) : null}
              <p className="text-xs text-muted-foreground">O checklist mensal padrão é gerado conforme o regime tributário e os serviços contratados.</p>
            </fieldset>
            <Campo rotulo="Observações internas" htmlFor="observacoes">
              <Textarea id="observacoes" name="observacoes" defaultValue={inicial?.observacoes ?? ""} />
            </Campo>
          </section>

          {assistente && etapa === ETAPAS.length - 1 ? (
            <section className="space-y-2" aria-labelledby="resumo-empresa">
              <h3 id="resumo-empresa" className="text-sm font-semibold">
                Confira antes de cadastrar
              </h3>
              <dl className="divide-y divide-border rounded-xl border border-border" data-testid="resumo-cadastro">
                {resumo.map((l) => (
                  <div key={l.rotulo} className="grid gap-1 px-3 py-2 text-sm sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:items-center sm:gap-3">
                    <dt className="text-muted-foreground">{l.rotulo}</dt>
                    <dd className={cn("min-w-0 break-words", !l.valor && "text-muted-foreground")}>{l.valor || "não informado"}</dd>
                    <button type="button" className="justify-self-start text-xs text-primary underline-offset-2 hover:underline sm:justify-self-end" onClick={() => irPara(l.etapa)}>
                      Alterar
                    </button>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-muted-foreground">Ao cadastrar, o portal gera o checklist mensal pelo regime e pelos serviços contratados.</p>
            </section>
          ) : null}

          {!somenteLeitura ? (
            <div className={cn("flex gap-2", assistente ? "justify-between" : "justify-end")}>
              {assistente && etapa > 0 ? (
                <Button type="button" variante="contorno" onClick={() => irPara(etapa - 1)}>
                  <ArrowLeft /> Voltar
                </Button>
              ) : (
                <span />
              )}
              {assistente && etapa < ETAPAS.length - 1 ? (
                <Button type="button" onClick={() => irPara(etapa + 1)}>
                  Continuar <ArrowRight />
                </Button>
              ) : (
                <BotaoEnviar pendente={pendente}>
                  <Save />
                  {edicao ? "Salvar alterações" : "Cadastrar empresa"}
                </BotaoEnviar>
              )}
            </div>
          ) : null}
        </fieldset>
      )}
    </FormularioAcao>
  );
}

/** Se o servidor recusar algum campo, volta para a etapa onde ele está. */
function VoltarParaErro({ estado, aoVoltar }: { estado: Record<string, string[] | undefined> | undefined; aoVoltar: (n: number) => void }) {
  useEffect(() => {
    if (!estado) return;
    const etapas = Object.keys(estado)
      .map((k) => CAMPO_ETAPA[k])
      .filter((n): n is number => n !== undefined);
    if (etapas.length) aoVoltar(Math.min(...etapas));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado]);
  return null;
}
