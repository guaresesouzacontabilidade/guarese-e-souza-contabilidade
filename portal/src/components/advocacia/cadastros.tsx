"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Briefcase, Gavel, Pencil, Plus, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Campo, Checkbox, Input, Select, Textarea } from "@/components/ui/form";
import { BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { salvarAdvogado, salvarCliente, salvarConfiguracao, salvarParte, salvarProcesso, registrarAndamento } from "@/lib/advocacia/acoes";
import { AREAS, CATEGORIAS_ADVOGADO, ESTADOS_CIVIS, FASES, POLOS, SITUACOES, TIPOS_ANDAMENTO, TIPOS_PROCESSO, UFS, formatarCnj } from "@/lib/advocacia/rotulos";

function Opcoes({ mapa, vazio }: { mapa: Record<string, string>; vazio?: string }) {
  return (
    <>
      {vazio !== undefined ? <option value="">{vazio}</option> : null}
      {Object.entries(mapa).map(([v, r]) => (
        <option key={v} value={v}>
          {r}
        </option>
      ))}
    </>
  );
}

function OpcoesUf() {
  return (
    <>
      <option value="">—</option>
      {UFS.map((u) => (
        <option key={u} value={u}>
          {u}
        </option>
      ))}
    </>
  );
}

const GENEROS = { F: "Feminino (ex.: brasileira, inscrita)", M: "Masculino (ex.: brasileiro, inscrito)" };

interface EnderecoForm {
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
}

function CamposEndereco({ prefixo, e }: { prefixo: string; e?: Partial<EnderecoForm> }) {
  return (
    <section className="grid gap-4 sm:grid-cols-6">
      <Campo rotulo="CEP" htmlFor={`${prefixo}-cep`} className="sm:col-span-2">
        <Input id={`${prefixo}-cep`} name="cep" inputMode="numeric" maxLength={9} defaultValue={e?.cep ?? ""} />
      </Campo>
      <Campo rotulo="Rua / avenida" htmlFor={`${prefixo}-rua`} className="sm:col-span-4">
        <Input id={`${prefixo}-rua`} name="logradouro" maxLength={200} defaultValue={e?.logradouro ?? ""} />
      </Campo>
      <Campo rotulo="Número" htmlFor={`${prefixo}-num`}>
        <Input id={`${prefixo}-num`} name="numero" maxLength={20} defaultValue={e?.numero ?? ""} />
      </Campo>
      <Campo rotulo="Complemento" htmlFor={`${prefixo}-comp`} className="sm:col-span-2">
        <Input id={`${prefixo}-comp`} name="complemento" maxLength={100} defaultValue={e?.complemento ?? ""} />
      </Campo>
      <Campo rotulo="Bairro" htmlFor={`${prefixo}-bairro`} className="sm:col-span-3">
        <Input id={`${prefixo}-bairro`} name="bairro" maxLength={100} defaultValue={e?.bairro ?? ""} />
      </Campo>
      <Campo rotulo="Cidade" htmlFor={`${prefixo}-cidade`} className="sm:col-span-4">
        <Input id={`${prefixo}-cidade`} name="cidade" maxLength={100} defaultValue={e?.cidade ?? ""} />
      </Campo>
      <Campo rotulo="UF" htmlFor={`${prefixo}-uf`} className="sm:col-span-2">
        <Select id={`${prefixo}-uf`} name="uf" defaultValue={e?.uf ?? ""}>
          <OpcoesUf />
        </Select>
      </Campo>
    </section>
  );
}

// -----------------------------------------------------------------------------
// Cliente
// -----------------------------------------------------------------------------

export interface ClienteForm extends EnderecoForm {
  id: string;
  tipo_pessoa: string;
  nome: string;
  documento: string | null;
  genero: string | null;
  nacionalidade: string | null;
  estado_civil: string | null;
  profissao: string | null;
  rg: string | null;
  rg_orgao: string | null;
  nascimento: string | null;
  email: string | null;
  telefone: string | null;
  representante_nome: string | null;
  representante_cpf: string | null;
  representante_cargo: string | null;
  observacoes: string | null;
  consentimento_em: string | null;
  ativo: boolean;
}

export function DialogoCliente({ empresaId, cliente }: { empresaId: string; cliente?: ClienteForm }) {
  const [aberto, setAberto] = React.useState(false);
  const [tipo, setTipo] = React.useState(cliente?.tipo_pessoa ?? "PF");
  const router = useRouter();
  const c = cliente;
  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        {c ? (
          <Button variante="contorno" tamanho="sm">
            <Pencil /> Editar cadastro
          </Button>
        ) : (
          <Button>
            <UserPlus /> Novo cliente
          </Button>
        )}
      </DialogTrigger>
      <DialogContent titulo={c ? "Cadastro do cliente" : "Novo cliente"} descricao="A qualificação completa sai sozinha nas procurações, contratos e petições." largura="xl">
        <FormularioAcao
          acao={salvarCliente.bind(null, empresaId, c?.id ?? null)}
          manterAoErrar
          aoSucesso={(r) => {
            setAberto(false);
            const id = (r.dados as { id?: string } | undefined)?.id;
            if (!c && id) router.push(`/e/${empresaId}/advocacia/clientes/${id}`);
          }}
          className="space-y-5"
        >
          {({ estado, pendente }) => (
            <>
              <section className="grid gap-4 sm:grid-cols-3">
                <Campo rotulo="Tipo" htmlFor="cl-tipo">
                  <Select id="cl-tipo" name="tipo_pessoa" value={tipo} onChange={(e) => setTipo(e.target.value)}>
                    <option value="PF">Pessoa física</option>
                    <option value="PJ">Pessoa jurídica</option>
                  </Select>
                </Campo>
                <Campo rotulo={tipo === "PJ" ? "Razão social" : "Nome completo"} htmlFor="cl-nome" obrigatorio erro={estado.erros?.nome} className="sm:col-span-2">
                  <Input id="cl-nome" name="nome" maxLength={200} defaultValue={c?.nome ?? ""} required />
                </Campo>
                <Campo rotulo={tipo === "PJ" ? "CNPJ" : "CPF"} htmlFor="cl-doc">
                  <Input id="cl-doc" name="documento" maxLength={18} defaultValue={c?.documento ?? ""} />
                </Campo>
                {tipo === "PF" ? (
                  <>
                    <Campo rotulo="Gênero (para a concordância)" htmlFor="cl-genero">
                      <Select id="cl-genero" name="genero" defaultValue={c?.genero ?? ""}>
                        <Opcoes mapa={GENEROS} vazio="Não informar" />
                      </Select>
                    </Campo>
                    <Campo rotulo="Nacionalidade" htmlFor="cl-nac">
                      <Input id="cl-nac" name="nacionalidade" maxLength={60} placeholder="brasileira" defaultValue={c?.nacionalidade ?? ""} />
                    </Campo>
                    <Campo rotulo="Estado civil" htmlFor="cl-civil">
                      <Select id="cl-civil" name="estado_civil" defaultValue={c?.estado_civil ?? ""}>
                        <Opcoes mapa={ESTADOS_CIVIS} vazio="—" />
                      </Select>
                    </Campo>
                    <Campo rotulo="Profissão" htmlFor="cl-prof">
                      <Input id="cl-prof" name="profissao" maxLength={100} defaultValue={c?.profissao ?? ""} />
                    </Campo>
                    <Campo rotulo="Nascimento" htmlFor="cl-nasc">
                      <Input id="cl-nasc" name="nascimento" type="date" defaultValue={c?.nascimento ?? ""} />
                    </Campo>
                    <Campo rotulo="RG" htmlFor="cl-rg">
                      <Input id="cl-rg" name="rg" maxLength={30} defaultValue={c?.rg ?? ""} />
                    </Campo>
                    <Campo rotulo="Órgão emissor" htmlFor="cl-rgorg">
                      <Input id="cl-rgorg" name="rg_orgao" maxLength={30} placeholder="SSP/TO" defaultValue={c?.rg_orgao ?? ""} />
                    </Campo>
                  </>
                ) : (
                  <>
                    <Campo rotulo="Representante (nome)" htmlFor="cl-rep" className="sm:col-span-2">
                      <Input id="cl-rep" name="representante_nome" maxLength={200} defaultValue={c?.representante_nome ?? ""} />
                    </Campo>
                    <Campo rotulo="Cargo do representante" htmlFor="cl-repcargo">
                      <Input id="cl-repcargo" name="representante_cargo" maxLength={100} placeholder="sócio-administrador" defaultValue={c?.representante_cargo ?? ""} />
                    </Campo>
                    <Campo rotulo="CPF do representante" htmlFor="cl-repcpf">
                      <Input id="cl-repcpf" name="representante_cpf" maxLength={14} defaultValue={c?.representante_cpf ?? ""} />
                    </Campo>
                  </>
                )}
                <Campo rotulo="E-mail" htmlFor="cl-email">
                  <Input id="cl-email" name="email" type="email" maxLength={200} defaultValue={c?.email ?? ""} />
                </Campo>
                <Campo rotulo="Telefone / WhatsApp" htmlFor="cl-tel">
                  <Input id="cl-tel" name="telefone" inputMode="tel" maxLength={20} defaultValue={c?.telefone ?? ""} />
                </Campo>
              </section>
              <CamposEndereco prefixo="cl" e={c} />
              <Campo rotulo="Observações internas" htmlFor="cl-obs">
                <Textarea id="cl-obs" name="observacoes" rows={2} maxLength={2000} defaultValue={c?.observacoes ?? ""} />
              </Campo>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox name="consentimento" defaultChecked={Boolean(c?.consentimento_em)} className="mt-0.5" />
                <span>O cliente está ciente de como o escritório trata os dados pessoais dele (LGPD). Há um modelo de termo pronto em Documentos.</span>
              </label>
              {c ? (
                <label className="flex items-center gap-2 text-sm">
                  <input type="hidden" name="ativo" value="off" />
                  <Checkbox name="ativo" defaultChecked={c.ativo} /> Cliente ativo
                </label>
              ) : null}
              <div className="flex justify-end">
                <BotaoEnviar pendente={pendente}>{c ? "Salvar" : "Cadastrar cliente"}</BotaoEnviar>
              </div>
            </>
          )}
        </FormularioAcao>
      </DialogContent>
    </Dialog>
  );
}

// -----------------------------------------------------------------------------
// Processo
// -----------------------------------------------------------------------------

export interface ProcessoForm {
  id: string;
  cliente_id: string;
  tipo: string;
  numero: string | null;
  titulo: string;
  area: string;
  classe: string | null;
  assunto: string | null;
  orgao: string | null;
  comarca: string | null;
  uf: string | null;
  tribunal: string | null;
  polo: string;
  valor_causa: number | string | null;
  fase: string;
  situacao: string;
  distribuido_em: string | null;
  responsavel_id: string;
  observacoes: string | null;
  equipe: string[];
}

export interface Opcao {
  id: string;
  rotulo: string;
}

function valorBr(v: number | string | null | undefined) {
  if (v === null || v === undefined || v === "") return "";
  return Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function DialogoProcesso({
  empresaId,
  processo,
  clientes,
  advogados,
  clienteFixo,
  podeEquipe = true,
}: {
  empresaId: string;
  processo?: ProcessoForm;
  clientes: Opcao[];
  advogados: Opcao[];
  clienteFixo?: string;
  /** Só o responsável e o sócio trocam a equipe e o responsável. */
  podeEquipe?: boolean;
}) {
  const [aberto, setAberto] = React.useState(false);
  const router = useRouter();
  const p = processo;
  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        {p ? (
          <Button variante="contorno" tamanho="sm">
            <Pencil /> Editar processo
          </Button>
        ) : (
          <Button>
            <Gavel /> Novo processo
          </Button>
        )}
      </DialogTrigger>
      <DialogContent titulo={p ? "Dados do processo" : "Novo processo"} descricao="O número do CNJ é conferido pelo dígito verificador. Pode deixar em branco enquanto o processo não foi distribuído." largura="xl">
        <FormularioAcao
          acao={salvarProcesso.bind(null, empresaId, p?.id ?? null)}
          manterAoErrar
          aoSucesso={(r) => {
            setAberto(false);
            const id = (r.dados as { id?: string } | undefined)?.id;
            if (!p && id) router.push(`/e/${empresaId}/advocacia/processos/${id}`);
          }}
          className="space-y-5"
        >
          {({ estado, pendente }) => (
            <>
              <section className="grid gap-4 sm:grid-cols-3">
                <Campo rotulo="Cliente" htmlFor="pr-cliente" obrigatorio erro={estado.erros?.cliente_id} className="sm:col-span-2">
                  <Select id="pr-cliente" name="cliente_id" defaultValue={p?.cliente_id ?? clienteFixo ?? ""} required>
                    <option value="">Escolha o cliente</option>
                    {clientes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.rotulo}
                      </option>
                    ))}
                  </Select>
                </Campo>
                <Campo rotulo="Polo do cliente" htmlFor="pr-polo">
                  <Select id="pr-polo" name="polo" defaultValue={p?.polo ?? "ativo"}>
                    <Opcoes mapa={POLOS} />
                  </Select>
                </Campo>
                <Campo rotulo="Título" htmlFor="pr-titulo" obrigatorio erro={estado.erros?.titulo} className="sm:col-span-2">
                  <Input id="pr-titulo" name="titulo" maxLength={200} placeholder="Ação de cobrança — Fulano x Beltrano" defaultValue={p?.titulo ?? ""} required />
                </Campo>
                <Campo rotulo="Tipo" htmlFor="pr-tipo">
                  <Select id="pr-tipo" name="tipo" defaultValue={p?.tipo ?? "judicial"}>
                    <Opcoes mapa={TIPOS_PROCESSO} />
                  </Select>
                </Campo>
                <Campo rotulo="Número (CNJ)" htmlFor="pr-numero" erro={estado.erros?.numero} ajuda="NNNNNNN-DD.AAAA.J.TR.OOOO">
                  <Input id="pr-numero" name="numero" inputMode="numeric" maxLength={30} defaultValue={p?.numero ? formatarCnj(p.numero) : ""} />
                </Campo>
                <Campo rotulo="Área" htmlFor="pr-area">
                  <Select id="pr-area" name="area" defaultValue={p?.area ?? "civel"}>
                    <Opcoes mapa={AREAS} />
                  </Select>
                </Campo>
                <Campo rotulo="Classe (tipo de ação)" htmlFor="pr-classe">
                  <Input id="pr-classe" name="classe" maxLength={150} placeholder="Procedimento comum cível" defaultValue={p?.classe ?? ""} />
                </Campo>
                <Campo rotulo="Vara / juízo" htmlFor="pr-orgao">
                  <Input id="pr-orgao" name="orgao" maxLength={150} placeholder="2ª Vara Cível" defaultValue={p?.orgao ?? ""} />
                </Campo>
                <Campo rotulo="Comarca" htmlFor="pr-comarca">
                  <Input id="pr-comarca" name="comarca" maxLength={100} defaultValue={p?.comarca ?? ""} />
                </Campo>
                <Campo rotulo="UF" htmlFor="pr-uf">
                  <Select id="pr-uf" name="uf" defaultValue={p?.uf ?? ""}>
                    <OpcoesUf />
                  </Select>
                </Campo>
                <Campo rotulo="Tribunal" htmlFor="pr-tribunal">
                  <Input id="pr-tribunal" name="tribunal" maxLength={60} placeholder="TJTO, TRT10, TRF1" defaultValue={p?.tribunal ?? ""} />
                </Campo>
                <Campo rotulo="Assunto" htmlFor="pr-assunto">
                  <Input id="pr-assunto" name="assunto" maxLength={200} defaultValue={p?.assunto ?? ""} />
                </Campo>
                <Campo rotulo="Valor da causa (R$)" htmlFor="pr-valor" erro={estado.erros?.valor_causa}>
                  <Input id="pr-valor" name="valor_causa" inputMode="decimal" maxLength={20} defaultValue={valorBr(p?.valor_causa)} />
                </Campo>
                <Campo rotulo="Distribuído em" htmlFor="pr-dist">
                  <Input id="pr-dist" name="distribuido_em" type="date" defaultValue={p?.distribuido_em ?? ""} />
                </Campo>
                <Campo rotulo="Fase" htmlFor="pr-fase">
                  <Select id="pr-fase" name="fase" defaultValue={p?.fase ?? "inicial"}>
                    <Opcoes mapa={FASES} />
                  </Select>
                </Campo>
                <Campo rotulo="Situação" htmlFor="pr-situacao">
                  <Select id="pr-situacao" name="situacao" defaultValue={p?.situacao ?? "ativo"}>
                    <Opcoes mapa={SITUACOES} />
                  </Select>
                </Campo>
                <Campo rotulo="Advogado responsável" htmlFor="pr-resp" className="sm:col-span-2">
                  <Select id="pr-resp" name="responsavel_id" defaultValue={p?.responsavel_id ?? ""} disabled={!podeEquipe}>
                    <option value="">{p ? "—" : "Eu (quem cadastra)"}</option>
                    {advogados.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.rotulo}
                      </option>
                    ))}
                  </Select>
                  {!podeEquipe && p ? <input type="hidden" name="responsavel_id" value={p.responsavel_id} /> : null}
                </Campo>
              </section>
              {podeEquipe && advogados.length > 1 ? (
                <fieldset className="rounded-xl border border-border p-3">
                  <legend className="px-1 text-sm font-medium">Equipe do processo (veem o processo além do responsável)</legend>
                  <input type="hidden" name="definir_equipe" value="1" />
                  <div className="grid gap-2 sm:grid-cols-2">
                    {advogados.map((a) => (
                      <label key={a.id} className="flex items-center gap-2 text-sm">
                        <Checkbox name="equipe" value={a.id} defaultChecked={p?.equipe.includes(a.id) ?? false} /> {a.rotulo}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}
              <Campo rotulo="Observações internas" htmlFor="pr-obs">
                <Textarea id="pr-obs" name="observacoes" rows={3} maxLength={4000} defaultValue={p?.observacoes ?? ""} />
              </Campo>
              <div className="flex justify-end">
                <BotaoEnviar pendente={pendente}>{p ? "Salvar" : "Cadastrar processo"}</BotaoEnviar>
              </div>
            </>
          )}
        </FormularioAcao>
      </DialogContent>
    </Dialog>
  );
}

// -----------------------------------------------------------------------------
// Parte contrária
// -----------------------------------------------------------------------------

export interface ParteForm extends EnderecoForm {
  id: string;
  papel: string;
  tipo_pessoa: string;
  nome: string;
  documento: string | null;
  genero: string | null;
  nacionalidade: string | null;
  estado_civil: string | null;
  profissao: string | null;
  advogado_nome: string | null;
  advogado_oab: string | null;
  observacoes: string | null;
}

export function DialogoParte({ empresaId, processoId, parte }: { empresaId: string; processoId: string; parte?: ParteForm }) {
  const [aberto, setAberto] = React.useState(false);
  const [tipo, setTipo] = React.useState(parte?.tipo_pessoa ?? "PF");
  const p = parte;
  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        {p ? (
          <Button variante="fantasma" tamanho="sm" aria-label={`Editar ${p.nome}`}>
            <Pencil />
          </Button>
        ) : (
          <Button variante="contorno" tamanho="sm">
            <Plus /> Parte contrária
          </Button>
        )}
      </DialogTrigger>
      <DialogContent titulo={p ? "Parte do processo" : "Nova parte"} descricao="A primeira parte contrária entra sozinha nas petições ({{parte.qualificacao}})." largura="xl">
        <FormularioAcao acao={salvarParte.bind(null, empresaId, processoId, p?.id ?? null)} manterAoErrar aoSucesso={() => setAberto(false)} className="space-y-5">
          {({ estado, pendente }) => (
            <>
              <section className="grid gap-4 sm:grid-cols-3">
                <Campo rotulo="Papel" htmlFor="pt-papel">
                  <Select id="pt-papel" name="papel" defaultValue={p?.papel ?? "contraria"}>
                    <option value="contraria">Parte contrária</option>
                    <option value="outra">Outra parte</option>
                  </Select>
                </Campo>
                <Campo rotulo="Tipo" htmlFor="pt-tipo">
                  <Select id="pt-tipo" name="tipo_pessoa" value={tipo} onChange={(e) => setTipo(e.target.value)}>
                    <option value="PF">Pessoa física</option>
                    <option value="PJ">Pessoa jurídica</option>
                  </Select>
                </Campo>
                <Campo rotulo={tipo === "PJ" ? "CNPJ" : "CPF"} htmlFor="pt-doc">
                  <Input id="pt-doc" name="documento" maxLength={18} defaultValue={p?.documento ?? ""} />
                </Campo>
                <Campo rotulo={tipo === "PJ" ? "Razão social" : "Nome completo"} htmlFor="pt-nome" obrigatorio erro={estado.erros?.nome} className="sm:col-span-3">
                  <Input id="pt-nome" name="nome" maxLength={200} defaultValue={p?.nome ?? ""} required />
                </Campo>
                {tipo === "PF" ? (
                  <>
                    <Campo rotulo="Gênero" htmlFor="pt-genero">
                      <Select id="pt-genero" name="genero" defaultValue={p?.genero ?? ""}>
                        <Opcoes mapa={GENEROS} vazio="Não informar" />
                      </Select>
                    </Campo>
                    <Campo rotulo="Nacionalidade" htmlFor="pt-nac">
                      <Input id="pt-nac" name="nacionalidade" maxLength={60} defaultValue={p?.nacionalidade ?? ""} />
                    </Campo>
                    <Campo rotulo="Estado civil" htmlFor="pt-civil">
                      <Select id="pt-civil" name="estado_civil" defaultValue={p?.estado_civil ?? ""}>
                        <Opcoes mapa={ESTADOS_CIVIS} vazio="—" />
                      </Select>
                    </Campo>
                    <Campo rotulo="Profissão" htmlFor="pt-prof">
                      <Input id="pt-prof" name="profissao" maxLength={100} defaultValue={p?.profissao ?? ""} />
                    </Campo>
                  </>
                ) : null}
                <Campo rotulo="Advogado da parte" htmlFor="pt-adv">
                  <Input id="pt-adv" name="advogado_nome" maxLength={200} defaultValue={p?.advogado_nome ?? ""} />
                </Campo>
                <Campo rotulo="OAB do advogado da parte" htmlFor="pt-advoab">
                  <Input id="pt-advoab" name="advogado_oab" maxLength={30} defaultValue={p?.advogado_oab ?? ""} />
                </Campo>
              </section>
              <CamposEndereco prefixo="pt" e={p} />
              <div className="flex justify-end">
                <BotaoEnviar pendente={pendente}>{p ? "Salvar" : "Incluir parte"}</BotaoEnviar>
              </div>
            </>
          )}
        </FormularioAcao>
      </DialogContent>
    </Dialog>
  );
}

// -----------------------------------------------------------------------------
// Andamento
// -----------------------------------------------------------------------------

export function FormAndamento({ empresaId, processoId, hoje }: { empresaId: string; processoId: string; hoje: string }) {
  return (
    <FormularioAcao acao={registrarAndamento.bind(null, empresaId, processoId)} resetarAoSucesso className="space-y-3">
      {({ estado, pendente }) => (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Campo rotulo="Data" htmlFor="an-data">
              <Input id="an-data" name="data" type="date" defaultValue={hoje} />
            </Campo>
            <Campo rotulo="Tipo" htmlFor="an-tipo" className="sm:col-span-2">
              <Select id="an-tipo" name="tipo" defaultValue="andamento">
                <Opcoes mapa={TIPOS_ANDAMENTO} />
              </Select>
            </Campo>
          </div>
          <Campo rotulo="O que aconteceu" htmlFor="an-desc" erro={estado.erros?.descricao}>
            <Textarea id="an-desc" name="descricao" rows={3} maxLength={4000} placeholder="Ex.: Juntada da contestação; audiência designada para 10/02, às 14h." />
          </Campo>
          <div className="flex justify-end">
            <BotaoEnviar pendente={pendente} tamanho="sm">
              Registrar andamento
            </BotaoEnviar>
          </div>
        </>
      )}
    </FormularioAcao>
  );
}

// -----------------------------------------------------------------------------
// Advogados e escritório (configurações)
// -----------------------------------------------------------------------------

export interface AdvogadoForm {
  id: string;
  nome: string;
  genero: string | null;
  categoria: string;
  oab_numero: string | null;
  oab_uf: string | null;
  cpf: string | null;
  email: string | null;
  telefone: string | null;
  perfil_id: string | null;
  ve_todos: boolean;
  ativo: boolean;
}

export function DialogoAdvogado({ empresaId, advogado, usuarios }: { empresaId: string; advogado?: AdvogadoForm; usuarios: Opcao[] }) {
  const [aberto, setAberto] = React.useState(false);
  const a = advogado;
  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        {a ? (
          <Button variante="fantasma" tamanho="sm" aria-label={`Editar ${a.nome}`}>
            <Pencil />
          </Button>
        ) : (
          <Button>
            <Briefcase /> Novo advogado
          </Button>
        )}
      </DialogTrigger>
      <DialogContent titulo={a ? "Cadastro do advogado" : "Novo advogado, estagiário ou colaborador"} descricao="Ligue ao usuário do portal da própria pessoa: é assim que ela passa a ver os processos." largura="lg">
        <FormularioAcao acao={salvarAdvogado.bind(null, empresaId, a?.id ?? null)} manterAoErrar aoSucesso={() => setAberto(false)} className="space-y-5">
          {({ estado, pendente }) => (
            <>
              <section className="grid gap-4 sm:grid-cols-2">
                <Campo rotulo="Nome completo" htmlFor="ad-nome" obrigatorio erro={estado.erros?.nome} className="sm:col-span-2">
                  <Input id="ad-nome" name="nome" maxLength={200} defaultValue={a?.nome ?? ""} required />
                </Campo>
                <Campo rotulo="Categoria" htmlFor="ad-cat">
                  <Select id="ad-cat" name="categoria" defaultValue={a?.categoria ?? "advogado"}>
                    <Opcoes mapa={CATEGORIAS_ADVOGADO} />
                  </Select>
                </Campo>
                <Campo rotulo="Gênero (para a concordância)" htmlFor="ad-genero">
                  <Select id="ad-genero" name="genero" defaultValue={a?.genero ?? ""}>
                    <Opcoes mapa={GENEROS} vazio="Não informar" />
                  </Select>
                </Campo>
                <Campo rotulo="Número da OAB" htmlFor="ad-oab" ajuda="Obrigatório para advogados. Ex.: 12345 ou 12345A">
                  <Input id="ad-oab" name="oab_numero" maxLength={12} defaultValue={a?.oab_numero ?? ""} />
                </Campo>
                <Campo rotulo="UF da OAB" htmlFor="ad-oabuf">
                  <Select id="ad-oabuf" name="oab_uf" defaultValue={a?.oab_uf ?? ""}>
                    <OpcoesUf />
                  </Select>
                </Campo>
                <Campo rotulo="CPF" htmlFor="ad-cpf">
                  <Input id="ad-cpf" name="cpf" maxLength={14} defaultValue={a?.cpf ?? ""} />
                </Campo>
                <Campo rotulo="E-mail" htmlFor="ad-email">
                  <Input id="ad-email" name="email" type="email" maxLength={200} defaultValue={a?.email ?? ""} />
                </Campo>
                <Campo rotulo="Telefone" htmlFor="ad-tel">
                  <Input id="ad-tel" name="telefone" maxLength={20} defaultValue={a?.telefone ?? ""} />
                </Campo>
                <Campo rotulo="Usuário do portal" htmlFor="ad-perfil" ajuda="Só usuários do próprio escritório de advocacia. A equipe do escritório de contabilidade não entra (sigilo).">
                  <Select id="ad-perfil" name="perfil_id" defaultValue={a?.perfil_id ?? ""}>
                    <option value="">Sem usuário (só para os documentos)</option>
                    {usuarios.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.rotulo}
                      </option>
                    ))}
                  </Select>
                </Campo>
              </section>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox name="ve_todos" defaultChecked={a?.ve_todos ?? false} className="mt-0.5" />
                <span>
                  <strong>Vê todos os processos</strong> (sócio ou coordenação). Sem isso, a pessoa vê só os processos em que é responsável ou está na equipe.
                </span>
              </label>
              {a ? (
                <label className="flex items-center gap-2 text-sm">
                  <input type="hidden" name="ativo" value="off" />
                  <Checkbox name="ativo" defaultChecked={a.ativo} /> Cadastro ativo
                </label>
              ) : null}
              <div className="flex justify-end">
                <BotaoEnviar pendente={pendente}>{a ? "Salvar" : "Incluir"}</BotaoEnviar>
              </div>
            </>
          )}
        </FormularioAcao>
      </DialogContent>
    </Dialog>
  );
}

export interface ConfigForm {
  nome_escritorio: string | null;
  registro_oab: string | null;
  endereco: string | null;
  cidade_documentos: string | null;
  telefone: string | null;
  email: string | null;
}

export function FormConfiguracao({ empresaId, config, padrao }: { empresaId: string; config: ConfigForm | null; padrao: { nome: string; endereco: string; cidade: string } }) {
  const c = config;
  return (
    <FormularioAcao acao={salvarConfiguracao.bind(null, empresaId)} manterAoErrar className="space-y-4">
      {({ pendente }) => (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo rotulo="Nome no timbre" htmlFor="cf-nome" ajuda={`Vazio: ${padrao.nome}`}>
              <Input id="cf-nome" name="nome_escritorio" maxLength={200} defaultValue={c?.nome_escritorio ?? ""} />
            </Campo>
            <Campo rotulo="Registro da sociedade na OAB" htmlFor="cf-oab">
              <Input id="cf-oab" name="registro_oab" maxLength={60} defaultValue={c?.registro_oab ?? ""} />
            </Campo>
            <Campo rotulo="Endereço profissional (para as peças e o rodapé)" htmlFor="cf-end" ajuda={padrao.endereco ? `Vazio: ${padrao.endereco}` : undefined} className="sm:col-span-2">
              <Input id="cf-end" name="endereco" maxLength={300} defaultValue={c?.endereco ?? ""} />
            </Campo>
            <Campo rotulo="Cidade dos documentos" htmlFor="cf-cidade" ajuda={padrao.cidade ? `Vazio: ${padrao.cidade}` : "Ex.: Palmas/TO"}>
              <Input id="cf-cidade" name="cidade_documentos" maxLength={100} defaultValue={c?.cidade_documentos ?? ""} />
            </Campo>
            <Campo rotulo="Telefone" htmlFor="cf-tel">
              <Input id="cf-tel" name="telefone" maxLength={20} defaultValue={c?.telefone ?? ""} />
            </Campo>
            <Campo rotulo="E-mail" htmlFor="cf-email" className="sm:col-span-2">
              <Input id="cf-email" name="email" type="email" maxLength={200} defaultValue={c?.email ?? ""} />
            </Campo>
          </div>
          <div className="flex justify-end">
            <BotaoEnviar pendente={pendente}>Salvar dados do escritório</BotaoEnviar>
          </div>
        </>
      )}
    </FormularioAcao>
  );
}
