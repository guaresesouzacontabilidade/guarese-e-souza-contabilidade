"use client";

import * as React from "react";
import { Pencil, Plus, Truck, UserRound } from "lucide-react";
import { BotaoEnviar, FormularioAcao } from "@/components/ui/acao";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EstadoVazio } from "@/components/ui/feedback";
import { Campo, Checkbox, Input, Select } from "@/components/ui/form";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";
import { salvarMotorista, salvarVeiculoMdfe } from "@/lib/mdfe-emissao/acoes";
import { TIPOS_VEICULO, UFS_BRASIL } from "@/lib/mdfe-emissao/rotulos";
import { TIPOS_CARROCERIA, TIPOS_PROPRIETARIO, TIPOS_RODADO, rotulo } from "@/lib/mdfe-emissao/tipos";
import { formatarDocumento } from "@/lib/formatos";

export interface VeiculoCadastro {
  id: string;
  placa: string;
  descricao: string;
  tipo: string;
  ativo: boolean;
  renavam: string | null;
  tara_kg: number | null;
  capacidade_kg: number | null;
  capacidade_m3: number | null;
  tipo_rodado: string | null;
  tipo_carroceria: string | null;
  uf_licenciamento: string | null;
  terceiro?: boolean;
  prop_documento?: string | null;
  prop_nome?: string | null;
  prop_rntrc?: string | null;
  prop_ie?: string | null;
  prop_uf?: string | null;
  prop_tipo?: string | null;
}

export interface MotoristaCadastro {
  id: string;
  nome: string;
  cpf: string;
  telefone: string | null;
  ativo: boolean;
}

/** O que falta no veículo para entrar no MDF-e (vazio = pronto). */
export function faltaNoVeiculo(v: VeiculoCadastro): string[] {
  const falta: string[] = [];
  if (v.tara_kg == null) falta.push("tara");
  if (v.tipo === "carreta") {
    if (v.capacidade_kg == null) falta.push("capacidade");
    if (!v.tipo_carroceria) falta.push("carroceria");
  } else if (!v.tipo_carroceria && v.tipo !== "cavalo") falta.push("carroceria");
  return falta;
}

const placaFormatada = (p: string) => (/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3)}` : p);
const kg = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("pt-BR")} kg`);

/**
 * Caminhão ou carreta. `naEmissao`: digitado na tela do MDF-e (já vem como de
 * terceiro; se a placa já existe, atualiza o mesmo veículo).
 */
export function FormVeiculo({
  empresaId,
  veiculo,
  aoSalvar,
  naEmissao,
  tipoInicial,
}: {
  empresaId: string;
  veiculo?: VeiculoCadastro;
  aoSalvar: (id?: string) => void;
  naEmissao?: boolean;
  tipoInicial?: string;
}) {
  const [tipo, setTipo] = React.useState(veiculo?.tipo ?? tipoInicial ?? "cavalo");
  const [terceiro, setTerceiro] = React.useState(veiculo ? Boolean(veiculo.terceiro) : Boolean(naEmissao));
  const carreta = tipo === "carreta";
  return (
    <FormularioAcao
      acao={salvarVeiculoMdfe.bind(null, empresaId, veiculo?.id ?? null)}
      aoSucesso={(r) => aoSalvar((r.dados as { id?: string } | undefined)?.id)}
      manterAoErrar
      className="space-y-4"
    >
      {({ estado, pendente }) => {
        const e = estado.erros ?? {};
        return (
          <>
            <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
              <Campo rotulo="Placa" htmlFor="placa" obrigatorio erro={e.placa}>
                <Input id="placa" name="placa" maxLength={8} defaultValue={veiculo?.placa ?? ""} className="uppercase" placeholder="ABC1D23" />
              </Campo>
              <Campo rotulo="Tipo" htmlFor="tipo">
                <Select id="tipo" name="tipo" value={tipo} onChange={(ev) => setTipo(ev.target.value)}>
                  {TIPOS_VEICULO.map((t) => (
                    <option key={t.valor} value={t.valor}>
                      {t.rotulo}
                    </option>
                  ))}
                </Select>
              </Campo>
              <Campo rotulo="Descrição" htmlFor="descricao" className="sm:col-span-2" ajuda="Ex.: Volvo FH 540, carreta graneleira 3 eixos.">
                <Input id="descricao" name="descricao" maxLength={120} defaultValue={veiculo?.descricao ?? ""} />
              </Campo>
              <Campo rotulo="RENAVAM" htmlFor="renavam" erro={e.renavam}>
                <Input id="renavam" name="renavam" inputMode="numeric" maxLength={11} defaultValue={veiculo?.renavam ?? ""} />
              </Campo>
              <Campo rotulo="UF de licenciamento" htmlFor="uf_licenciamento">
                <Select id="uf_licenciamento" name="uf_licenciamento" defaultValue={veiculo?.uf_licenciamento ?? ""}>
                  <option value="">—</option>
                  {UFS_BRASIL.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </Select>
              </Campo>
              <Campo rotulo="Tara (kg)" htmlFor="tara_kg" obrigatorio erro={e.tara_kg} ajuda="Peso do veículo vazio, como no documento (CRLV).">
                <Input id="tara_kg" name="tara_kg" inputMode="numeric" maxLength={7} defaultValue={veiculo?.tara_kg ?? ""} />
              </Campo>
              <Campo rotulo="Capacidade (kg)" htmlFor="capacidade_kg" obrigatorio={carreta} erro={e.capacidade_kg} ajuda={carreta ? "Obrigatória para carreta." : "Opcional no caminhão."}>
                <Input id="capacidade_kg" name="capacidade_kg" inputMode="numeric" maxLength={7} defaultValue={veiculo?.capacidade_kg ?? ""} />
              </Campo>
              <Campo rotulo="Capacidade (m³)" htmlFor="capacidade_m3" erro={e.capacidade_m3}>
                <Input id="capacidade_m3" name="capacidade_m3" inputMode="numeric" maxLength={3} defaultValue={veiculo?.capacidade_m3 ?? ""} />
              </Campo>
              {!carreta ? (
                <Campo rotulo="Tipo de rodado" htmlFor="tipo_rodado" ajuda="Em branco, o portal usa o tipo do veículo.">
                  <Select id="tipo_rodado" name="tipo_rodado" defaultValue={veiculo?.tipo_rodado ?? ""}>
                    <option value="">Pelo tipo do veículo</option>
                    {TIPOS_RODADO.map((t) => (
                      <option key={t.valor} value={t.valor}>
                        {t.rotulo}
                      </option>
                    ))}
                  </Select>
                </Campo>
              ) : null}
              <Campo rotulo="Tipo de carroceria" htmlFor="tipo_carroceria" obrigatorio={tipo !== "cavalo"} erro={e.tipo_carroceria}>
                <Select id="tipo_carroceria" name="tipo_carroceria" defaultValue={veiculo?.tipo_carroceria ?? (tipo === "cavalo" ? "00" : "")}>
                  <option value="">Escolha...</option>
                  {TIPOS_CARROCERIA.map((t) => (
                    <option key={t.valor} value={t.valor}>
                      {t.rotulo}
                    </option>
                  ))}
                </Select>
              </Campo>
            </div>
            {naEmissao ? <input type="hidden" name="reaproveitar" value="true" /> : null}
            <label className="flex items-start gap-2 text-sm">
              <Checkbox name="terceiro" checked={terceiro} onChange={(ev) => setTerceiro(ev.target.checked)} className="mt-0.5" />
              <span>
                Veículo de terceiro (o dono não é a transportadora)
                <span className="block text-xs text-muted-foreground">Autônomo ou outra empresa. O dono vai no MDF-e e o veículo não entra na Rentabilidade da frota.</span>
              </span>
            </label>
            {terceiro ? (
              <fieldset className="grid gap-4 rounded-lg border border-border p-3 sm:grid-cols-2 [&>*]:min-w-0">
                <legend className="px-1 text-sm font-medium">Dono do veículo</legend>
                <Campo rotulo="CPF ou CNPJ" htmlFor="prop_documento" obrigatorio erro={e.prop_documento}>
                  <Input id="prop_documento" name="prop_documento" maxLength={18} defaultValue={veiculo?.prop_documento ? formatarDocumento(veiculo.prop_documento) : ""} />
                </Campo>
                <Campo rotulo="Nome ou razão social" htmlFor="prop_nome" obrigatorio erro={e.prop_nome}>
                  <Input id="prop_nome" name="prop_nome" maxLength={60} defaultValue={veiculo?.prop_nome ?? ""} />
                </Campo>
                <Campo rotulo="RNTRC (registro na ANTT)" htmlFor="prop_rntrc" obrigatorio erro={e.prop_rntrc} ajuda="8 números, como no certificado da ANTT do dono.">
                  <Input id="prop_rntrc" name="prop_rntrc" inputMode="numeric" maxLength={9} defaultValue={veiculo?.prop_rntrc ?? ""} />
                </Campo>
                <Campo rotulo="Tipo" htmlFor="prop_tipo">
                  <Select id="prop_tipo" name="prop_tipo" defaultValue={veiculo?.prop_tipo ?? ""}>
                    <option value="">Pelo documento (CPF = autônomo, CNPJ = empresa)</option>
                    {TIPOS_PROPRIETARIO.map((t) => (
                      <option key={t.valor} value={t.valor}>
                        {t.rotulo}
                      </option>
                    ))}
                  </Select>
                </Campo>
                <Campo rotulo="Estado (UF) do dono" htmlFor="prop_uf" obrigatorio erro={e.prop_uf}>
                  <Select id="prop_uf" name="prop_uf" defaultValue={veiculo?.prop_uf ?? ""}>
                    <option value="">Escolha...</option>
                    {UFS_BRASIL.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </Select>
                </Campo>
                <Campo rotulo="Inscrição estadual" htmlFor="prop_ie" erro={e.prop_ie} ajuda="Se tiver. Em branco para autônomo sem inscrição.">
                  <Input id="prop_ie" name="prop_ie" maxLength={14} defaultValue={veiculo?.prop_ie ?? ""} />
                </Campo>
              </fieldset>
            ) : null}
            {veiculo ? (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox name="inativo" defaultChecked={!veiculo.ativo} /> Veículo desativado (vendido ou parado)
              </label>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {naEmissao ? "Fica guardado: na próxima viagem com esta placa é só escolher na lista." : "Veículo próprio é o mesmo da Rentabilidade da frota: os custos continuam lá."}
            </p>
            <div className="flex justify-end">
              <BotaoEnviar pendente={pendente}>{naEmissao ? "Usar este veículo" : veiculo ? "Salvar veículo" : "Cadastrar veículo"}</BotaoEnviar>
            </div>
          </>
        );
      }}
    </FormularioAcao>
  );
}

export function VeiculosMdfe({ empresaId, veiculos }: { empresaId: string; veiculos: VeiculoCadastro[] }) {
  const [editando, setEditando] = React.useState<VeiculoCadastro | "novo" | null>(null);
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle>Caminhões e carretas</CardTitle>
          <CardDescription>Placa, RENAVAM, tara, capacidade e carroceria, como no documento do veículo (CRLV).</CardDescription>
        </div>
        <Button tamanho="sm" onClick={() => setEditando("novo")}>
          <Plus /> Novo veículo
        </Button>
      </CardHeader>
      <CardContent className="p-0 sm:p-0">
        {veiculos.length ? (
          <Table>
            <THead>
              <Tr>
                <Th>Placa</Th>
                <Th>Veículo</Th>
                <Th className="text-right">Tara</Th>
                <Th className="text-right">Capacidade</Th>
                <Th>Carroceria</Th>
                <Th>MDF-e</Th>
                <Th />
              </Tr>
            </THead>
            <TBody>
              {veiculos.map((v) => {
                const falta = faltaNoVeiculo(v);
                return (
                  <Tr key={v.id} className={v.ativo ? undefined : "opacity-60"}>
                    <Td className="numero whitespace-nowrap font-medium">{placaFormatada(v.placa)}</Td>
                    <Td>
                      {v.descricao}
                      <span className="block text-xs text-muted-foreground">
                        {TIPOS_VEICULO.find((t) => t.valor === v.tipo)?.rotulo ?? v.tipo}
                        {v.uf_licenciamento ? ` · ${v.uf_licenciamento}` : ""}
                        {v.terceiro ? ` · terceiro: ${v.prop_nome ?? ""}` : ""}
                      </span>
                    </Td>
                    <Td className="numero text-right whitespace-nowrap">{kg(v.tara_kg)}</Td>
                    <Td className="numero text-right whitespace-nowrap">{kg(v.capacidade_kg)}</Td>
                    <Td className="text-sm">{v.tipo_carroceria ? rotulo(TIPOS_CARROCERIA, v.tipo_carroceria) : v.tipo === "cavalo" ? "Não aplicável" : "—"}</Td>
                    <Td>
                      {!v.ativo ? <Badge variante="neutro">Desativado</Badge> : falta.length ? <Badge variante="alerta">Falta {falta.join(", ")}</Badge> : <Badge variante="sucesso">Pronto</Badge>}
                    </Td>
                    <Td className="text-right">
                      <Button variante="fantasma" tamanho="sm" title="Editar" onClick={() => setEditando(v)}>
                        <Pencil />
                      </Button>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        ) : (
          <EstadoVazio icone={Truck} titulo="Nenhum veículo cadastrado" descricao="Cadastre o caminhão (cavalo, truck ou toco) e as carretas que entram no MDF-e." />
        )}
      </CardContent>
      <Dialog open={editando !== null} onOpenChange={(a) => !a && setEditando(null)}>
        <DialogContent titulo={editando === "novo" ? "Novo veículo" : `Veículo ${editando ? placaFormatada((editando as VeiculoCadastro).placa) : ""}`}>
          {editando ? <FormVeiculo empresaId={empresaId} veiculo={editando === "novo" ? undefined : editando} aoSalvar={() => setEditando(null)} /> : null}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export function FormMotorista({ empresaId, motorista, aoSalvar, naEmissao }: { empresaId: string; motorista?: MotoristaCadastro; aoSalvar: (id?: string) => void; naEmissao?: boolean }) {
  return (
    <FormularioAcao
      acao={salvarMotorista.bind(null, empresaId, motorista?.id ?? null)}
      aoSucesso={(r) => aoSalvar((r.dados as { id?: string } | undefined)?.id)}
      manterAoErrar
      className="space-y-4"
    >
      {({ estado, pendente }) => {
        const e = estado.erros ?? {};
        return (
          <>
            {naEmissao ? <input type="hidden" name="reaproveitar" value="true" /> : null}
            <Campo rotulo="Nome completo" htmlFor="nome" obrigatorio erro={e.nome}>
              <Input id="nome" name="nome" maxLength={60} defaultValue={motorista?.nome ?? ""} />
            </Campo>
            <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
              <Campo rotulo="CPF" htmlFor="cpf" obrigatorio erro={e.cpf}>
                <Input id="cpf" name="cpf" inputMode="numeric" maxLength={14} defaultValue={motorista ? formatarDocumento(motorista.cpf) : ""} />
              </Campo>
              <Campo rotulo="Celular (com DDD)" htmlFor="telefone" erro={e.telefone}>
                <Input id="telefone" name="telefone" inputMode="tel" maxLength={16} defaultValue={motorista?.telefone ?? ""} />
              </Campo>
            </div>
            {motorista ? (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox name="inativo" defaultChecked={!motorista.ativo} /> Motorista desligado
              </label>
            ) : null}
            <div className="flex justify-end">
              <BotaoEnviar pendente={pendente}>{naEmissao ? "Usar este motorista" : motorista ? "Salvar motorista" : "Cadastrar motorista"}</BotaoEnviar>
            </div>
          </>
        );
      }}
    </FormularioAcao>
  );
}

export function MotoristasMdfe({ empresaId, motoristas }: { empresaId: string; motoristas: MotoristaCadastro[] }) {
  const [editando, setEditando] = React.useState<MotoristaCadastro | "novo" | null>(null);
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle>Motoristas</CardTitle>
          <CardDescription>Nome e CPF de quem dirige: vão no MDF-e (até 10 por viagem).</CardDescription>
        </div>
        <Button tamanho="sm" onClick={() => setEditando("novo")}>
          <Plus /> Novo motorista
        </Button>
      </CardHeader>
      <CardContent className="p-0 sm:p-0">
        {motoristas.length ? (
          <Table>
            <THead>
              <Tr>
                <Th>Nome</Th>
                <Th>CPF</Th>
                <Th>Celular</Th>
                <Th />
              </Tr>
            </THead>
            <TBody>
              {motoristas.map((m) => (
                <Tr key={m.id} className={m.ativo ? undefined : "opacity-60"}>
                  <Td className="font-medium">
                    {m.nome}
                    {!m.ativo ? (
                      <Badge variante="neutro" className="ml-2">
                        Desligado
                      </Badge>
                    ) : null}
                  </Td>
                  <Td className="numero whitespace-nowrap">{formatarDocumento(m.cpf)}</Td>
                  <Td className="numero whitespace-nowrap">{m.telefone ?? "—"}</Td>
                  <Td className="text-right">
                    <Button variante="fantasma" tamanho="sm" title="Editar" onClick={() => setEditando(m)}>
                      <Pencil />
                    </Button>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <EstadoVazio icone={UserRound} titulo="Nenhum motorista cadastrado" descricao="Cadastre os motoristas com o CPF." />
        )}
      </CardContent>
      <Dialog open={editando !== null} onOpenChange={(a) => !a && setEditando(null)}>
        <DialogContent titulo={editando === "novo" ? "Novo motorista" : "Editar motorista"}>
          {editando ? <FormMotorista empresaId={empresaId} motorista={editando === "novo" ? undefined : editando} aoSalvar={() => setEditando(null)} /> : null}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
