import type { Metadata } from "next";
import Link from "next/link";
import { BellRing, Bot, Clock, CloudDownload, FileSearch, FileSignature, HardDrive, Landmark, Mail, MessageCircle, ShieldAlert } from "lucide-react";
import { exigirAdmin } from "@/lib/auth/sessao";
import { obterEscritorioPublico } from "@/lib/auth/escritorio-publico";
import { envServidor } from "@/lib/env-servidor";
import { whatsappConectado } from "@/lib/whatsapp/cloud-api";
import { resumirAcessoClientes } from "@/lib/escritorio/acesso-clientes";
import { CabecalhoPagina } from "@/components/ui/pagina";
import { AbasLink } from "@/components/ui/abas";
import { Badge } from "@/components/ui/badge";
import { Alerta, EstadoVazio } from "@/components/ui/feedback";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  BotaoTestarEmail,
  FormDadosEscritorio,
  FormLembretes,
  FormLogo,
  FormRetencao,
  FormSeguranca,
  ListaExpurgo,
  ResponderPedido,
} from "@/components/escritorio/configuracoes";
import { formatarDataHora, formatarRelativo } from "@/lib/formatos";
import { ConfigurarIa, ConfigurarSuporteIa } from "@/components/escalas/ia-config";
import { MODELOS_IA } from "@/lib/escalas/ia";
import { CertificadoEscritorio } from "@/components/recibos/certificado-escritorio";
import { ConfigurarDataJud } from "@/components/advocacia/datajud-config";
import { ConfigurarIntegraContador } from "@/components/guias/integra-contador-config";

export const metadata: Metadata = { title: "Configurações" };

const ABAS = [
  { valor: "escritorio", rotulo: "Escritório" },
  { valor: "seguranca", rotulo: "Segurança" },
  { valor: "lembretes", rotulo: "Lembretes" },
  { valor: "integracoes", rotulo: "Integrações" },
  { valor: "privacidade", rotulo: "Privacidade (LGPD)" },
] as const;
type Aba = (typeof ABAS)[number]["valor"];

const TIPO_LGPD: Record<string, string> = {
  acesso: "Acesso aos dados",
  correcao: "Correção",
  portabilidade: "Cópia dos dados",
  anonimizacao: "Anonimização",
  exclusao: "Exclusão",
  revogacao_consentimento: "Revogação de consentimento",
  informacao: "Dúvida",
};
const STATUS_LGPD: Record<string, { rotulo: string; tom: "neutro" | "info" | "sucesso" | "alerta" | "perigo" }> = {
  aberta: { rotulo: "Novo", tom: "alerta" },
  em_andamento: { rotulo: "Em andamento", tom: "info" },
  concluida: { rotulo: "Concluído", tom: "sucesso" },
  recusada: { rotulo: "Não atendido", tom: "neutro" },
};

/** Tempo desde um instante (ms); "infinito" quando nunca aconteceu. */
function idadeMs(iso: string | null | undefined) {
  return iso ? Date.now() - Date.parse(iso) : Number.POSITIVE_INFINITY;
}
function diasAtras(n: number) {
  return new Date(Date.now() - n * 86_400_000).toISOString();
}

function Situacao({ ok, texto }: { ok: boolean | null; texto: string }) {
  return <Badge variante={ok === null ? "info" : ok ? "sucesso" : "neutro"}>{texto}</Badge>;
}

function Integracao({
  icone: Icone,
  titulo,
  situacao,
  children,
}: {
  icone: React.ComponentType<{ className?: string }>;
  titulo: string;
  situacao: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <Icone className="size-4" /> {titulo}
        </CardTitle>
        {situacao}
      </CardHeader>
      <CardContent className="space-y-2 text-sm text-muted-foreground">{children}</CardContent>
    </Card>
  );
}

export default async function PaginaConfiguracoes({ searchParams }: PageProps<"/escritorio/configuracoes">) {
  const s = await exigirAdmin();
  const sp = await searchParams;
  const aba: Aba = ABAS.some((a) => a.valor === sp.aba) ? (sp.aba as Aba) : "escritorio";
  const { data: esc } = await s.supabase.from("escritorio").select("*").eq("id", 1).single();
  if (!esc) return <Alerta tom="perigo">Configurações do escritório não encontradas.</Alerta>;

  const abas = ABAS.map((a) => ({ ...a, href: a.valor === "escritorio" ? "/escritorio/configuracoes" : `/escritorio/configuracoes?aba=${a.valor}` }));
  let conteudo: React.ReactNode = null;

  if (aba === "escritorio") {
    const [publico, { data: contador }] = await Promise.all([
      obterEscritorioPublico(),
      s.supabase.from("escritorio_contador").select("cpf, email, telefone").eq("id", 1).maybeSingle(),
    ]);
    conteudo = (
      <div className="grid gap-5 xl:grid-cols-3 [&>*]:min-w-0">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Dados do escritório</CardTitle>
            <CardDescription>Aparecem na tela de entrada, nos e-mails e no cabeçalho dos relatórios em PDF.</CardDescription>
          </CardHeader>
          <CardContent>
            <FormDadosEscritorio esc={esc} contador={contador} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Logomarca</CardTitle>
            <CardDescription>A logomarca oficial do escritório já vem aplicada no menu, na tela de entrada e nos relatórios em PDF. Envie outra imagem só se quiser substituí-la.</CardDescription>
          </CardHeader>
          <CardContent>
            <FormLogo logoUrl={publico.logoUrl} />
          </CardContent>
        </Card>
      </div>
    );
  } else if (aba === "seguranca") {
    const { data: seg } = await s.supabase.rpc("seguranca_usuarios");
    const { data: equipe } = await s.supabase.from("perfis").select("id").in("tipo", ["admin", "equipe"]).eq("ativo", true);
    const idsEquipe = new Set((equipe ?? []).map((p) => p.id));
    const semFator = (seg ?? []).filter((x) => idsEquipe.has(x.user_id) && !x.tem_2fa).length;
    conteudo = (
      <div className="grid gap-5 xl:grid-cols-3 [&>*]:min-w-0">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Acesso e arquivos</CardTitle>
            <CardDescription>As senhas são guardadas pelo serviço de autenticação (Supabase Auth), nunca pelo portal.</CardDescription>
          </CardHeader>
          <CardContent>
            <FormSeguranca esc={esc} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Situação da equipe</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p>
              {semFator ? (
                <>
                  <Badge variante={esc.exigir_2fa_equipe ? "perigo" : "alerta"}>{semFator}</Badge> pessoa(s) da equipe sem verificação em duas etapas.
                </>
              ) : (
                <>
                  <Badge variante="sucesso">Toda a equipe</Badge> usa verificação em duas etapas.
                </>
              )}
            </p>
            <p className="text-muted-foreground">
              Veja cada pessoa em{" "}
              <Link href="/escritorio/equipe" className="underline">
                Equipe e permissões
              </Link>
              . O registro de entradas, downloads e alterações fica em{" "}
              <Link href="/escritorio/auditoria" className="underline">
                Auditoria
              </Link>
              .
            </p>
          </CardContent>
        </Card>
      </div>
    );
  } else if (aba === "lembretes") {
    const [{ data: ativas }, { data: clientes }] = await Promise.all([
      s.supabase.from("empresas").select("id, razao_social, nome_fantasia").eq("ativa", true),
      s.supabase
        .from("empresa_membros")
        .select("empresa_id, perfil:perfis!empresa_membros_user_id_fkey(ativo, ultimo_acesso_em)")
        .eq("ativo", true)
        .in("papel", ["cliente_titular", "cliente_colaborador"]),
    ]);
    conteudo = (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Lembretes automáticos de pendências</CardTitle>
          <CardDescription>
            A rotina diária avisa os clientes sobre documentos do checklist que ainda não foram enviados, conforme os dias abaixo. Nada é enviado por um canal que não esteja conectado.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FormLembretes esc={esc} acesso={resumirAcessoClientes(ativas ?? [], clientes ?? [])} whatsappToken={Boolean(envServidor.whatsapp())} />
        </CardContent>
      </Card>
    );
  } else if (aba === "integracoes") {
    const smtp = envServidor.smtp();
    const push = Boolean(envServidor.push());
    const wpp = whatsappConectado({ phoneNumberId: esc.whatsapp_phone_number_id, modelo: esc.whatsapp_template_lembrete, idioma: esc.whatsapp_template_idioma });
    const clamav = envServidor.clamav();
    const cron = Boolean(envServidor.cronSecret());
    const seteDias = diasAtras(7);
    const [{ data: rotinas }, { count: pendentes }, { count: falhas }, { count: comCertificado }, { data: cfgIa }, { count: usosIa }, { data: certEsc }, { data: cfgDataJud }, { data: cfgIntegra }, { count: usosIntegra }] = await Promise.all([
      s.supabase.from("rotinas_status").select("rotina, ultima_execucao, ok, erro"),
      s.supabase.from("jobs").select("id", { count: "exact", head: true }).eq("status", "pendente"),
      s.supabase.from("jobs").select("id", { count: "exact", head: true }).eq("status", "falhou").gte("created_at", seteDias),
      s.supabase.from("notas_automaticas").select("empresa_id", { count: "exact", head: true }).gt("certificado_valido_ate", new Date().toISOString()),
      s.supabase.from("escritorio_ia").select("ativa, chave_final, modelo, limite_diario, testada_em, teste_ok, teste_erro, suporte_ativo, suporte_limite_usuario").eq("id", 1).maybeSingle(),
      s.supabase.from("escala_ia_usos").select("id", { count: "exact", head: true }).eq("situacao", "ok").gte("created_at", diasAtras(30)),
      s.supabase.from("escritorio_certificado").select("titular, documento, emissor, valido_ate, cadastrado_em").maybeSingle(),
      s.supabase.from("escritorio_datajud").select("ativa, chave_final, testada_em, teste_ok, teste_erro").eq("id", 1).maybeSingle(),
      s.supabase.from("integra_contador").select("ativo, chave_final, testado_em, teste_ok, teste_erro").eq("id", 1).maybeSingle(),
      s.supabase.from("integra_contador_usos").select("id", { count: "exact", head: true }).eq("servico", "gerar_das").eq("ok", true).gte("created_at", diasAtras(30)),
    ]);
    const certVencido = certEsc ? new Date(certEsc.valido_ate) <= new Date() : false;
    const iaLigada = Boolean(cfgIa?.ativa && cfgIa.chave_final);
    const chaveCertificados = Boolean(envServidor.certificadosChave());
    const semRede = envServidor.notasSemRede();
    const fila = rotinas?.find((r) => r.rotina === "fila");
    const diaria = rotinas?.find((r) => r.rotina === "diaria");
    const filaAtrasada = idadeMs(fila?.ultima_execucao) > 30 * 60_000;
    const diariaAtrasada = idadeMs(diaria?.ultima_execucao) > 26 * 3_600_000;
    const faltaWpp = [
      !envServidor.whatsapp() ? "token de acesso (variável WHATSAPP_TOKEN na hospedagem)" : null,
      !esc.whatsapp_phone_number_id ? "identificador do número (aba Lembretes)" : null,
      !esc.whatsapp_template_lembrete ? "modelo de mensagem aprovado pela Meta (aba Lembretes)" : null,
    ].filter(Boolean);

    conteudo = (
      <div className="space-y-5">
        <Alerta tom="info">
          Chaves e senhas das integrações ficam guardadas na hospedagem (variáveis de ambiente) ou, no caso da inteligência artificial e do certificado do escritório,
          cifradas no banco com a chave do servidor — e nunca aparecem nesta tela nem no navegador. Quando uma integração está desconectada, o portal não finge que enviou: o envio fica registrado como “não
          configurado”.
        </Alerta>
        <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
          <Integracao icone={Mail} titulo="E-mail (SMTP)" situacao={<Situacao ok={Boolean(smtp)} texto={smtp ? "Conectado" : "Desconectado"} />}>
            {smtp ? (
              <>
                <p>
                  Envio pelo servidor <span className="font-medium text-foreground">{smtp.host}</span>, remetente <span className="font-medium text-foreground">{smtp.remetente}</span>.
                </p>
                <BotaoTestarEmail />
              </>
            ) : (
              <p>
                Sem e-mail configurado, convites mostram um link para copiar e enviar por WhatsApp, e lembretes aparecem só dentro do portal. Para ativar, cadastre na hospedagem as
                variáveis SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS e SMTP_FROM (veja o guia de configuração).
              </p>
            )}
          </Integracao>

          <Integracao icone={BellRing} titulo="Notificações no aparelho (Web Push)" situacao={<Situacao ok={push} texto={push ? "Conectado" : "Desconectado"} />}>
            {push ? (
              <p>
                Cada pessoa ativa em Minha conta → Avisos, no celular ou no computador. O aviso é entregue pelo serviço de notificação do próprio navegador (Google, Apple,
                Mozilla ou Microsoft), com o conteúdo cifrado de ponta a ponta.
              </p>
            ) : (
              <p>
                Desconectado até a ativação: faltam as chaves de notificação (variáveis VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY na hospedagem). Enquanto isso, os avisos aparecem
                só no sino do portal.
              </p>
            )}
          </Integracao>

          <Integracao icone={MessageCircle} titulo="WhatsApp Business (Meta)" situacao={<Situacao ok={wpp} texto={wpp ? "Conectado" : "Desconectado"} />}>
            {wpp ? (
              <p>
                Lembretes por WhatsApp usam o modelo “{esc.whatsapp_template_lembrete}”. {esc.lembretes_whatsapp_ativo ? "Envio ativado." : "O envio está desligado na aba Lembretes."}{" "}
                {esc.avisos_whatsapp_ativo && esc.whatsapp_template_aviso
                  ? `Avisos de documentos, mensagens e solicitações usam o modelo “${esc.whatsapp_template_aviso}”.`
                  : "Avisos de documentos, mensagens e solicitações por WhatsApp: desligados (aba Lembretes)."}
              </p>
            ) : (
              <p>Desconectado até a ativação. Falta: {faltaWpp.join("; ")}. Nenhuma mensagem é enviada por WhatsApp enquanto isso.</p>
            )}
          </Integracao>

          <Integracao
            icone={Clock}
            titulo="Rotinas automáticas"
            situacao={<Situacao ok={cron && !filaAtrasada && !diariaAtrasada} texto={!cron ? "Desconectado" : filaAtrasada || diariaAtrasada ? "Verificar" : "Funcionando"} />}
          >
            {!cron ? (
              <p>Falta cadastrar a variável CRON_SECRET na hospedagem. Sem ela, leitura de documentos, e-mails e lembretes não rodam sozinhos.</p>
            ) : (
              <ul className="space-y-1">
                <li>
                  Fila de tarefas (a cada 5 minutos):{" "}
                  {fila ? (
                    <span className={fila.ok && !filaAtrasada ? "" : "text-perigo"}>
                      última execução {formatarRelativo(fila.ultima_execucao)}
                      {fila.ok ? "" : " — com erro"}
                    </span>
                  ) : (
                    <span className="text-perigo">ainda não executou</span>
                  )}
                </li>
                <li>
                  Rotina diária (checklist, recorrências e lembretes):{" "}
                  {diaria ? (
                    <span className={diaria.ok && !diariaAtrasada ? "" : "text-perigo"}>
                      última execução em {formatarDataHora(diaria.ultima_execucao)}
                      {diaria.ok ? "" : " — com erro"}
                    </span>
                  ) : (
                    <span className="text-perigo">ainda não executou</span>
                  )}
                </li>
                <li>
                  Tarefas aguardando: {pendentes ?? 0} · com falha nos últimos 7 dias: {falhas ?? 0}
                </li>
              </ul>
            )}
          </Integracao>

          <Integracao
            icone={CloudDownload}
            titulo="Notas automáticas (SEFAZ e NFS-e Nacional)"
            situacao={
              <Situacao
                ok={semRede ? null : chaveCertificados && Boolean(comCertificado)}
                texto={semRede ? "Desligada neste ambiente" : !chaveCertificados ? "Desconectada" : comCertificado ? `Ativa em ${comCertificado} empresa(s)` : "Aguardando certificados"}
              />
            }
          >
            <p>
              Busca as NF-e recebidas (SEFAZ – Ambiente Nacional) e as NFS-e (Ambiente Nacional da NFS-e) de cada empresa com o certificado digital A1 dela, cadastrado em
              Notas automáticas pelo cliente ou pela equipe (com a autorização do cliente). Sem certificado, nenhuma consulta é feita.
            </p>
            {semRede ? (
              <p className="mt-2">Este ambiente é de demonstração ou teste (NOTAS_AUTOMATICAS_SEM_REDE): nenhuma consulta fiscal sai daqui.</p>
            ) : !chaveCertificados ? (
              <p className="mt-2">
                Desconectada até a ativação: falta a chave de criptografia dos certificados (variável CERTIFICADOS_CHAVE na hospedagem). Sem ela, nenhum certificado é aceito.
              </p>
            ) : (
              <p className="mt-2">
                <Link href="/escritorio/notas-automaticas" className="text-primary hover:underline">
                  Ver a situação de cada empresa
                </Link>
              </p>
            )}
          </Integracao>

          <Integracao
            icone={FileSignature}
            titulo="Assinatura digital dos recibos (certificado do escritório)"
            situacao={
              <Situacao
                ok={!chaveCertificados ? false : certEsc ? !certVencido : false}
                texto={!chaveCertificados ? "Desconectada" : certEsc ? (certVencido ? "Certificado vencido" : "Conectada") : "Desconectada"}
              />
            }
          >
            <p>
              Cada recibo de honorários sai assinado digitalmente no próprio servidor do portal, no padrão da ICP-Brasil para PDF (PAdES, política AD-RB). A assinatura pode ser
              conferida por qualquer pessoa em validar.iti.gov.br. Use o certificado <span className="font-medium text-foreground">A1</span> (arquivo .pfx) do escritório
              (e-CNPJ) ou do contador (e-CPF); o A3, em cartão ou token, não pode ser usado por um servidor. A senha não é guardada; a chave fica cifrada e nunca vai ao
              navegador.
            </p>
            {!chaveCertificados ? (
              <p className="mt-2">Desconectada até a ativação: falta a chave de criptografia dos certificados (variável CERTIFICADOS_CHAVE na hospedagem).</p>
            ) : certEsc ? (
              <p className="mt-2">
                Assina: <span className="font-medium text-foreground">{certEsc.titular}</span> · emitido por {certEsc.emissor ?? "—"} · válido até{" "}
                {new Date(certEsc.valido_ate).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                {certVencido ? " (vencido: os recibos saem sem assinatura até a troca)" : ""}.
              </p>
            ) : (
              <p className="mt-2">Desconectada até o cadastro do certificado: enquanto isso, os recibos saem sem assinatura digital.</p>
            )}
            {chaveCertificados ? <CertificadoEscritorio cadastrado={Boolean(certEsc)} /> : null}
          </Integracao>

          <Integracao icone={FileSearch} titulo="Leitura de documentos (OCR)" situacao={<Situacao ok={envServidor.ocrAtivo()} texto={envServidor.ocrAtivo() ? "Ativa" : "Desligada"} />}>
            <p>
              Fotos e PDFs digitalizados são lidos no próprio servidor do portal (Tesseract). Nenhum documento é enviado a serviços de terceiros, e os dados lidos são sempre
              conferidos por uma pessoa antes de virar lançamento.
            </p>
          </Integracao>

          <Integracao icone={ShieldAlert} titulo="Antivírus (ClamAV)" situacao={<Situacao ok={Boolean(clamav)} texto={clamav ? "Conectado" : "Desconectado"} />}>
            <p>
              {clamav
                ? "Cada arquivo enviado é verificado antes de ficar disponível."
                : "Opcional. Os arquivos já passam por verificação de tipo, tamanho e conteúdo; a varredura antivírus fica desligada até um servidor ClamAV ser configurado (CLAMAV_HOST)."}
            </p>
          </Integracao>

          <Integracao
            icone={Bot}
            titulo="Inteligência artificial (Claude, da Anthropic)"
            situacao={<Situacao ok={iaLigada && cfgIa?.teste_ok !== false} texto={iaLigada ? (cfgIa?.teste_ok === false ? "Verificar" : "Conectada") : "Desconectada"} />}
          >
            <p>
              Usada só no <span className="font-medium text-foreground">assistente das escalas de trabalho</span>, quando alguém da empresa pede uma proposta ou um ajuste. Vai
              para a Anthropic apenas o necessário para montar a escala: apelidos (P1, P2...) no lugar dos nomes, cargo, jornada, restrições, horários e o texto do pedido. Nenhum
              documento, CPF ou salário é enviado. Pelos termos comerciais da Anthropic, esses dados não são usados para treinar a IA e são apagados em até 30 dias.
            </p>
            <p>
              Conciliação, classificação, resumos dos relatórios e a leitura de documentos continuam sem IA externa: são calculados por regras dentro do próprio portal.
            </p>
            {!iaLigada ? <p>Desconectada até a ativação: cadastre a chave da Anthropic abaixo e ligue o assistente. Enquanto isso, nenhum dado é enviado.</p> : null}
            {cfgIa?.testada_em ? (
              <p>
                Último teste: {formatarDataHora(cfgIa.testada_em)} — {cfgIa.teste_ok ? "funcionando" : `falhou (${cfgIa.teste_erro ?? "sem detalhe"})`}. Pedidos atendidos nos últimos 30
                dias: {usosIa ?? 0}.
              </p>
            ) : null}
            {cfgIa ? <ConfigurarIa cfg={{ ativa: cfgIa.ativa, chave_final: cfgIa.chave_final, modelo: cfgIa.modelo, limite_diario: cfgIa.limite_diario }} modelos={MODELOS_IA} /> : null}
            {cfgIa ? <ConfigurarSuporteIa ativo={cfgIa.suporte_ativo} limite={cfgIa.suporte_limite_usuario} temChave={Boolean(cfgIa.chave_final)} /> : null}
          </Integracao>

          <Integracao
            icone={Landmark}
            titulo="Guias atualizadas pela Receita (Integra Contador, do Serpro)"
            situacao={<Situacao ok={Boolean(cfgIntegra?.ativo && cfgIntegra.chave_final)} texto={cfgIntegra?.ativo && cfgIntegra.chave_final ? "Conectado" : "Desconectado"} />}
          >
            <p>
              Gera o <span className="font-medium text-foreground">DAS atualizado</span> (com multa e juros até a data do pagamento) direto no PGDAS-D, quando o cliente pede
              a guia de uma vencida: o portal publica a guia nova e troca pela antiga. Vai ao Serpro só o CNPJ do escritório e o da empresa, a competência e a data do
              pagamento; a conexão usa o certificado do escritório. Para DARF, FGTS, ICMS e ISS a guia continua sendo emitida pela equipe no sistema oficial.
            </p>
            <p>
              Precisa: contrato do Integra Contador na loja do Serpro (com o e-CNPJ do escritório), as chaves da Área do Cliente do Serpro, o certificado do escritório
              cadastrado acima e a procuração eletrônica de cada cliente para o escritório no e-CAC (código 00146, PGDAS-D). Cada emissão é cobrada pelo Serpro conforme o contrato.
            </p>
            {!cfgIntegra?.ativo || !cfgIntegra.chave_final ? <p>Desconectado até a ativação: enquanto isso, nada é enviado e a equipe publica a guia nova à mão.</p> : null}
            {cfgIntegra?.testado_em ? (
              <p>
                Último teste: {formatarDataHora(cfgIntegra.testado_em)} — {cfgIntegra.teste_ok ? "funcionando" : `falhou (${cfgIntegra.teste_erro ?? "sem detalhe"})`}.
              </p>
            ) : null}
            {cfgIntegra?.ativo ? <p>DAS gerados nos últimos 30 dias: {usosIntegra ?? 0}.</p> : null}
            {chaveCertificados ? (
              cfgIntegra ? (
                <ConfigurarIntegraContador cfg={{ ativo: cfgIntegra.ativo, chave_final: cfgIntegra.chave_final }} />
              ) : null
            ) : (
              <p>Para guardar as chaves, falta a chave de criptografia do servidor (variável CERTIFICADOS_CHAVE na hospedagem).</p>
            )}
          </Integracao>

          <Integracao
            icone={Landmark}
            titulo="Consulta de processos nos tribunais (DataJud, do CNJ)"
            situacao={<Situacao ok={Boolean(cfgDataJud?.ativa && cfgDataJud.chave_final)} texto={cfgDataJud?.ativa && cfgDataJud.chave_final ? "Conectada" : "Desconectada"} />}
          >
            <p>
              Usada só pelos clientes com o <span className="font-medium text-foreground">escritório de advocacia</span> ligado: busca na API pública do CNJ os dados de capa e as
              movimentações públicas dos processos e grava como andamentos. Vai ao CNJ apenas o número do processo — nenhum nome, documento ou peça. Não há inteligência
              artificial: as movimentações são gravadas como vêm, só classificadas pelo nome.
            </p>
            {!cfgDataJud?.ativa || !cfgDataJud.chave_final ? (
              <p>Desconectada até a ativação: cole abaixo a chave pública do DataJud e teste. Enquanto isso, nenhuma consulta é feita e os advogados registram os andamentos à mão.</p>
            ) : null}
            {cfgDataJud?.testada_em ? (
              <p>
                Último teste: {formatarDataHora(cfgDataJud.testada_em)} — {cfgDataJud.teste_ok ? "funcionando" : `falhou (${cfgDataJud.teste_erro ?? "sem detalhe"})`}.
              </p>
            ) : null}
            {chaveCertificados ? (
              cfgDataJud ? (
                <ConfigurarDataJud cfg={cfgDataJud} />
              ) : null
            ) : (
              <p>Para guardar a chave, falta a chave de criptografia do servidor (variável CERTIFICADOS_CHAVE na hospedagem).</p>
            )}
          </Integracao>

          <Integracao icone={HardDrive} titulo="Banco de dados e arquivos" situacao={<Situacao ok texto="Conectado" />}>
            <p>Supabase (região São Paulo). Arquivos ficam em armazenamento privado; cada download usa um link temporário e é registrado.</p>
          </Integracao>
        </div>
      </div>
    );
  } else {
    const [{ data: pedidos }, { data: categorias }, { data: politicas }, { data: vencidos }] = await Promise.all([
      s.supabase
        .from("solicitacoes_titular")
        .select("id, tipo, descricao, status, resposta, created_at, respondida_em, email, perfil:perfis!solicitacoes_titular_user_id_fkey(nome, email)")
        .order("created_at", { ascending: false })
        .limit(100),
      s.supabase.from("categorias_documento").select("codigo, nome, grupo, ordem").eq("ativo", true).order("ordem"),
      s.supabase.from("politicas_retencao").select("categoria_codigo, anos, observacao"),
      s.supabase.rpc("documentos_retencao_vencida", { p_limite: 200 }),
    ]);
    const pol = new Map((politicas ?? []).map((p) => [p.categoria_codigo, p]));
    const abertos = (pedidos ?? []).filter((p) => p.status === "aberta" || p.status === "em_andamento");
    const ordenados = [...abertos, ...(pedidos ?? []).filter((p) => !abertos.includes(p))];
    conteudo = (
      <div className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pedidos dos titulares {abertos.length ? <Badge variante="alerta">{abertos.length} em aberto</Badge> : null}</CardTitle>
            <CardDescription>
              Pedidos feitos pelos usuários em Minha conta (acesso, correção, cópia, exclusão…). A LGPD prevê resposta em até 15 dias. Para exclusão, use “Anonimizar dados” na página
              da pessoa em Equipe e permissões; documentos fiscais e contábeis seguem guardados pelo prazo legal.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {ordenados.length ? (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {ordenados.map((p) => {
                  const st = STATUS_LGPD[p.status] ?? { rotulo: p.status, tom: "neutro" as const };
                  const perfil = p.perfil as unknown as { nome: string; email: string } | null;
                  return (
                    <li key={p.id} className="space-y-1.5 px-4 py-3 text-sm">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{TIPO_LGPD[p.tipo] ?? p.tipo}</span>
                        <Badge variante={st.tom}>{st.rotulo}</Badge>
                        <span className="text-xs text-muted-foreground">
                          {perfil?.nome ?? p.email ?? "Usuário removido"} · {formatarDataHora(p.created_at)}
                        </span>
                      </p>
                      {p.descricao ? <p className="whitespace-pre-line text-muted-foreground">{p.descricao}</p> : null}
                      {p.resposta ? (
                        <p className="rounded-md bg-muted px-3 py-2">
                          <span className="font-medium">Resposta:</span> {p.resposta}
                        </p>
                      ) : null}
                      <ResponderPedido pedidoId={p.id} statusAtual={p.status} />
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Nenhum pedido recebido.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Prazos de guarda dos documentos</CardTitle>
            <CardDescription>
              Por quanto tempo os arquivos ficam guardados. Os prazos sugeridos seguem as obrigações fiscais e trabalhistas; ajuste conforme a orientação do escritório.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FormRetencao
              padrao={esc.retencao_padrao_anos}
              categorias={(categorias ?? []).map((c) => ({ codigo: c.codigo, nome: c.nome, grupo: c.grupo, anos: pol.get(c.codigo)?.anos ?? null, observacao: pol.get(c.codigo)?.observacao ?? null }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Documentos com prazo de guarda vencido</CardTitle>
            <CardDescription>Nada é apagado automaticamente: revise a lista e elimine somente o que não precisa mais ser guardado.</CardDescription>
          </CardHeader>
          <CardContent>
            {vencidos?.length ? (
              <ListaExpurgo documentos={vencidos} />
            ) : (
              <EstadoVazio titulo="Nenhum documento com prazo vencido" descricao="Quando houver, eles aparecem aqui para revisão." />
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <>
      <CabecalhoPagina titulo="Configurações" descricao="Dados do escritório, segurança, lembretes, integrações e privacidade. Somente administradores acessam esta página." />
      <AbasLink abas={abas} ativa={aba} className="mb-5" />
      {conteudo}
      <p className="mt-6 text-xs text-muted-foreground">Última alteração das configurações: {formatarDataHora(esc.updated_at)}.</p>
    </>
  );
}
