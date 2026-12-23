import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { obterContextoEmpresa } from "@/lib/auth/sessao";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { Alerta } from "@/components/ui/feedback";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormConfiguracaoMdfe, type ConfigMdfe } from "@/components/mdfe/configuracao";
import { ConfigCiotAntt } from "@/components/mdfe/ciot-antt";
import { mensagemErro } from "@/lib/acoes";
import { envServidor } from "@/lib/env-servidor";
import { formatarData } from "@/lib/formatos";
import { certificadoValido } from "@/lib/nfe-emissao/rotulos";

export const metadata: Metadata = { title: "Configurar emissão de MDF-e" };

function Passo({ feito, children }: { feito: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      {feito ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-sucesso" /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
      <span className={feito ? "text-muted-foreground" : undefined}>{children}</span>
    </li>
  );
}

export default async function ConfiguracaoMdfe({ params }: PageProps<"/e/[empresaId]/mdfe/configuracao">) {
  const { empresaId } = await params;
  const ctx = await obterContextoEmpresa(empresaId);
  if (!ctx.pode("cte.configurar")) return <Alerta tom="alerta">Somente a equipe do escritório configura a emissão de MDF-e.</Alerta>;
  const base = `/e/${empresaId}`;

  const [{ data: cfg, error }, { data: cte }, { data: cert }, { data: emitentes }, { data: cad }] = await Promise.all([
    ctx.supabase.from("mdfe_config").select("*").eq("empresa_id", empresaId).maybeSingle(),
    ctx.supabase.from("cte_config").select("emitente_id, rntrc").eq("empresa_id", empresaId).maybeSingle(),
    ctx.supabase.from("certificados_digitais").select("valido_ate").eq("empresa_id", empresaId).is("revogado_em", null).maybeSingle(),
    ctx.supabase.from("nfe_emitentes").select("id, nome, inscricao_estadual, ativo, municipio:municipios(nome, uf)").eq("empresa_id", empresaId).order("nome"),
    ctx.supabase.rpc("mdfe_cadastros", { p_empresa_id: empresaId }),
  ]);
  if (error) return <Alerta tom="perigo">Não foi possível carregar a configuração: {mensagemErro(error)}</Alerta>;

  // Sem configuração ainda: estabelecimento e RNTRC sugeridos pelo CT-e
  const atual: ConfigMdfe = {
    ativa: cfg?.ativa ?? false,
    ambiente: (cfg?.ambiente as ConfigMdfe["ambiente"]) ?? "homologacao",
    emitente_id: cfg?.emitente_id ?? cte?.emitente_id ?? null,
    serie: cfg?.serie ?? 1,
    proximo_numero_homologacao: Number(cfg?.proximo_numero_homologacao ?? 1),
    proximo_numero_producao: Number(cfg?.proximo_numero_producao ?? 1),
    rntrc: cfg?.rntrc ?? cte?.rntrc ?? null,
    seguradora_nome: cfg?.seguradora_nome ?? null,
    seguradora_cnpj: cfg?.seguradora_cnpj ?? null,
    apolice: cfg?.apolice ?? null,
    recebimento_tipo: (cfg?.recebimento_tipo as ConfigMdfe["recebimento_tipo"]) ?? null,
    recebimento_pix: cfg?.recebimento_pix ?? null,
    recebimento_banco: cfg?.recebimento_banco ?? null,
    recebimento_agencia: cfg?.recebimento_agencia ?? null,
    recebimento_ipef_cnpj: cfg?.recebimento_ipef_cnpj ?? null,
    autorizar_escritorio_xml: cfg?.autorizar_escritorio_xml ?? true,
    informacoes_padrao: cfg?.informacoes_padrao ?? null,
    autorizacao_texto: cfg?.autorizacao_texto ?? null,
  };
  const certificadoOk = certificadoValido(cert?.valido_ate);
  const cadastros = (cad ?? { veiculos: [], motoristas: [] }) as { veiculos: unknown[]; motoristas: unknown[] };
  const estabelecimentos = (emitentes ?? [])
    .filter((e) => e.ativo)
    .map((e) => {
      const m = e.municipio as { nome?: string; uf?: string } | null;
      return { id: e.id, nome: e.nome, inscricao_estadual: e.inscricao_estadual, municipio: m?.nome ?? null, uf: m?.uf ?? null };
    });

  return (
    <>
      <CabecalhoPagina
        titulo="Configurar emissão de MDF-e"
        descricao="Estabelecimento, RNTRC, série e numeração, seguro da carga e conta de recebimento do frete. Quem emite o MDF-e só escolhe os CT-e, o caminhão e o motorista."
        voltar={{ href: `${base}/mdfe`, rotulo: "MDF-e" }}
      />

      <div className="mb-4 grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Alerta tom={certificadoOk ? "sucesso" : "alerta"} titulo={certificadoOk ? "Certificado digital válido" : "Sem certificado digital válido"}>
          {certificadoOk ? (
            `O certificado A1 vale até ${formatarData(cert!.valido_ate)}. Ele assina o MDF-e e faz a conexão com a SEFAZ.`
          ) : (
            <>
              A emissão só liga com o certificado A1 da empresa.{" "}
              <Link href={`${base}/notas-automaticas`} className="font-medium underline">
                Cadastrar o certificado
              </Link>
              . Enquanto isso, o cliente pode cadastrar os caminhões e conferir o MDF-e (prévia sem valor fiscal).
            </>
          )}
        </Alerta>
        <Card>
          <CardContent className="pt-4">
            <p className="mb-2 text-sm font-medium">Para ligar a emissão</p>
            <ul className="space-y-1.5">
              <Passo feito={certificadoOk}>Certificado digital A1 da empresa</Passo>
              <Passo feito={Boolean(cfg?.emitente_id)}>Estabelecimento (inscrição estadual) escolhido</Passo>
              <Passo feito={Boolean(cfg?.rntrc)}>RNTRC da transportadora</Passo>
              <Passo feito={Boolean(cfg?.seguradora_nome && cfg.apolice)}>Seguradora da carga e apólice</Passo>
              <Passo feito={Boolean(cfg?.recebimento_tipo)}>Conta de recebimento do frete (carga lotação)</Passo>
              <Passo feito={cadastros.veiculos.length > 0 && cadastros.motoristas.length > 0}>
                Caminhões e motoristas cadastrados (
                <Link href={`${base}/mdfe/cadastros`} className="underline">
                  cadastros
                </Link>
                )
              </Passo>
              <Passo feito={Boolean(atual.autorizacao_texto)}>Autorização do cliente registrada</Passo>
              <Passo feito={atual.ativa}>Emissão ligada (comece em teste)</Passo>
            </ul>
          </CardContent>
        </Card>
      </div>

      <Alerta tom="info" className="mb-4" titulo="Autorizador do MDF-e">
        O MDF-e de todos os estados é autorizado pela SEFAZ Virtual do RS (SVRS). A transportadora precisa estar habilitada como emissora de MDF-e no seu estado. Depois de salvar,
        use &quot;Testar conexão com a SEFAZ&quot;, emita um MDF-e de teste com um CT-e de teste e encerre-o antes de passar para produção.
      </Alerta>

      <Card>
        <CardHeader>
          <CardTitle>Emissão</CardTitle>
          <CardDescription>Comece no ambiente de teste e passe para produção depois de conferir um MDF-e.</CardDescription>
        </CardHeader>
        <CardContent>
          {estabelecimentos.length ? null : (
            <Alerta tom="alerta" className="mb-4">
              Nenhum estabelecimento cadastrado. Cadastre a inscrição estadual em{" "}
              <Link href={`${base}/cte/configuracao`} className="font-medium underline">
                Configurar CT-e
              </Link>
              .
            </Alerta>
          )}
          <FormConfiguracaoMdfe empresaId={empresaId} cfg={atual} estabelecimentos={estabelecimentos} />
        </CardContent>
      </Card>
      <div className="mt-4">
        <ConfigCiotAntt
          empresaId={empresaId}
          ativo={Boolean(cfg?.ciot_antt_ativo)}
          ambiente={cfg?.ciot_antt_ambiente ?? "homologacao"}
          chaveNaHospedagem={Boolean(envServidor.anttCiotChave())}
          mdfeConfigurado={Boolean(cfg?.rntrc)}
        />
      </div>
    </>
  );
}
