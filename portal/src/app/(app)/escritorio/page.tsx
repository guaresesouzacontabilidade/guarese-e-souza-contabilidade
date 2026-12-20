import type { Metadata } from "next";
import { exigirEquipe } from "@/lib/auth/sessao";
import { competenciaAtual, hojeISO, somarDias, somarMeses, ultimoDiaDoMes } from "@/lib/competencia";
import { formatarCompetencia, nomeMes } from "@/lib/formatos";
import { buscarTudo } from "@/lib/supabase/paginar";
import { diasDaSemana } from "@/components/painel/blocos";
import { Andamento, FaixaResumo, Linhas, ListaPrioridades, Secao, type Prioridade } from "@/components/painel/razao";
import { formatarMoeda } from "@/lib/dinheiro";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Visão geral da carteira" };

const ABERTAS = ["pendente", "em_andamento", "aguardando_cliente", "em_revisao"];

export default async function VisaoGeralEscritorio() {
  const s = await exigirEquipe();
  const hoje = hojeISO();
  const comp = somarMeses(competenciaAtual(), -1);
  const inicioMes = competenciaAtual();
  const fimMes = ultimoDiaDoMes(inicioMes);
  const semana = diasDaSemana(hoje);
  const [iniSemana, fimSemana] = [semana[0].data, semana[6].data];

  const [empresas, itens, fila, correcoes, aposFechamento, naoAplica, conversas, competencias, solicitacoes, semResponsavel, vencendo, achados, tarefasMes, tarefasSemana, atrasadas, atrasadasLista, agendaHoje, proximosVenc] =
    await Promise.all([
      buscarTudo((de, ate) => s.supabase.from("empresas").select("id, razao_social, nome_fantasia, cidade, uf").eq("ativa", true).order("razao_social").range(de, ate)),
      buscarTudo((de, ate) =>
        s.supabase.from("checklist_itens").select("empresa_id, status, obrigatorio, prazo, competencia").gte("competencia", somarMeses(comp, -2)).range(de, ate),
      ),
      s.supabase
        .from("documentos")
        .select("id", { count: "exact", head: true })
        .eq("direcao", "cliente")
        .eq("upload_status", "concluido")
        .is("excluido_em", null)
        .is("zip_origem_id", null)
        .in("status", ["recebido", "em_analise"]),
      s.supabase.from("documentos").select("id", { count: "exact", head: true }).eq("status", "correcao").is("excluido_em", null),
      s.supabase.from("documentos").select("id", { count: "exact", head: true }).eq("recebido_apos_fechamento", true).is("apos_fechamento_avaliado_em", null).is("excluido_em", null),
      s.supabase.from("checklist_itens").select("id", { count: "exact", head: true }).eq("status", "nao_se_aplica_solicitado"),
      s.supabase.from("conversas").select("id", { count: "exact", head: true }).eq("status", "aberta").eq("aguardando", "escritorio"),
      s.supabase.from("competencias").select("empresa_id, status").eq("competencia", comp),
      s.supabase.from("solicitacoes").select("id", { count: "exact", head: true }).in("status", ["aberta", "em_andamento"]),
      s.supabase.from("solicitacoes").select("created_at", { count: "exact" }).in("status", ["aberta", "em_andamento"]).is("responsavel_id", null).order("created_at").limit(1),
      s.supabase.from("vencimentos").select("id", { count: "exact", head: true }).eq("situacao", "ativo").lte("validade", somarDias(hoje, 15)),
      buscarTudo((de, ate) => s.supabase.from("auditor_achados").select("empresa_id, valor_estimado, situacao").in("situacao", ["novo", "confirmado", "publicado"]).range(de, ate)),
      // Tarefas do mês: pelo prazo legal (ou o interno, quando não há prazo legal)
      buscarTudo((de, ate) =>
        s.supabase
          .from("tarefas")
          .select("status, responsavel_id")
          .or(`and(prazo_legal.gte.${inicioMes},prazo_legal.lte.${fimMes}),and(prazo_legal.is.null,prazo_interno.gte.${inicioMes},prazo_interno.lte.${fimMes})`)
          .range(de, ate),
      ),
      // Tarefas em aberto da semana, pelo prazo interno da equipe (ou o legal)
      buscarTudo((de, ate) =>
        s.supabase
          .from("tarefas")
          .select("prazo_interno, prazo_legal")
          .in("status", ABERTAS)
          .or(`and(prazo_interno.gte.${iniSemana},prazo_interno.lte.${fimSemana}),and(prazo_interno.is.null,prazo_legal.gte.${iniSemana},prazo_legal.lte.${fimSemana})`)
          .range(de, ate),
      ),
      s.supabase
        .from("tarefas")
        .select("id", { count: "exact", head: true })
        .in("status", ABERTAS)
        .or(`prazo_legal.lt.${hoje},and(prazo_legal.is.null,prazo_interno.lt.${hoje})`),
      // Para o prazo mais antigo e quem mais tem obrigações atrasadas
      s.supabase
        .from("tarefas")
        .select("prazo_legal, prazo_interno, responsavel_id")
        .in("status", ABERTAS)
        .or(`prazo_legal.lt.${hoje},and(prazo_legal.is.null,prazo_interno.lt.${hoje})`)
        .order("prazo_legal", { ascending: true, nullsFirst: false })
        .limit(1000),
      // Agenda de hoje: o que vence hoje pelo prazo interno (ou o legal)
      s.supabase
        .from("tarefas")
        .select("id, status, empresa_id, empresa:empresas(razao_social, nome_fantasia), obrigacao:obrigacoes(nome), responsavel:perfis!tarefas_responsavel_id_fkey(nome)")
        .in("status", ABERTAS)
        .or(`prazo_interno.eq.${hoje},and(prazo_interno.is.null,prazo_legal.eq.${hoje})`)
        .limit(8),
      // Próximos vencimentos (certificados, alvarás, certidões) em 30 dias, já vencidos primeiro
      s.supabase
        .from("vencimentos")
        .select("id, empresa_id, tipo, descricao, validade, empresa:empresas(razao_social, nome_fantasia)")
        .eq("situacao", "ativo")
        .lte("validade", somarDias(hoje, 30))
        .order("validade")
        .limit(6),
    ]);

  // Entrega de documentos da competência de trabalho e itens atrasados
  const entrega = new Map<string, { total: number; ok: number; atrasados: number }>();
  let itensAtrasados = 0;
  for (const i of itens) {
    const e = entrega.get(i.empresa_id) ?? { total: 0, ok: 0, atrasados: 0 };
    if (i.competencia === comp && i.obrigatorio) {
      e.total++;
      if (i.status === "concluido" || i.status === "nao_se_aplica") e.ok++;
    }
    if ((i.status === "pendente" || i.status === "correcao") && i.prazo < hoje) {
      e.atrasados++;
      itensAtrasados++;
    }
    entrega.set(i.empresa_id, e);
  }
  const comChecklist = empresas.filter((e) => (entrega.get(e.id)?.total ?? 0) > 0);
  const completas = comChecklist.filter((e) => entrega.get(e.id)!.ok === entrega.get(e.id)!.total).length;
  const maisAtrasadas = empresas
    .map((e) => ({ id: e.id, nome: e.nome_fantasia ?? e.razao_social, atrasados: entrega.get(e.id)?.atrasados ?? 0 }))
    .filter((e) => e.atrasados > 0)
    .sort((a, b) => b.atrasados - a.atrasados)
    .slice(0, 3);

  // Obrigações do mês
  const concluidas = tarefasMes.filter((t) => t.status === "concluida" || t.status === "dispensada").length;
  const aguardandoCliente = tarefasMes.filter((t) => t.status === "aguardando_cliente").length;
  const porDia = new Map<string, number>();
  for (const t of tarefasSemana) {
    const d = (t.prazo_interno ?? t.prazo_legal) as string;
    porDia.set(d, (porDia.get(d) ?? 0) + 1);
  }

  // Tarefas do mês por pessoa da equipe
  const porPessoa = new Map<string, { total: number; feitas: number }>();
  for (const t of tarefasMes) {
    const k = t.responsavel_id ?? "";
    const p = porPessoa.get(k) ?? { total: 0, feitas: 0 };
    p.total++;
    if (t.status === "concluida" || t.status === "dispensada") p.feitas++;
    porPessoa.set(k, p);
  }
  // Quem mais tem obrigações atrasadas (o responsável principal do assunto)
  const atrasosPorPessoa = new Map<string, number>();
  for (const t of atrasadasLista.data ?? []) if (t.responsavel_id) atrasosPorPessoa.set(t.responsavel_id, (atrasosPorPessoa.get(t.responsavel_id) ?? 0) + 1);
  const principalAtraso = [...atrasosPorPessoa.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
  const idsEquipe = [...new Set([...porPessoa.keys(), ...(principalAtraso ? [principalAtraso[0]] : [])])].filter(Boolean);
  const { data: perfis } = idsEquipe.length ? await s.supabase.from("perfis").select("id, nome").in("id", idsEquipe) : { data: [] };
  const nomePessoa = new Map((perfis ?? []).map((p) => [p.id, p.nome as string]));
  const equipe = [...porPessoa.entries()]
    .map(([id, p]) => ({ id, nome: id ? (nomePessoa.get(id) ?? "Equipe") : "Sem responsável", ...p }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);

  // Fechamento, auditor e cidades
  const statusComp = new Map((competencias.data ?? []).map((c) => [c.empresa_id, c.status]));
  const fechadas = [...statusComp.values()].filter((v) => v === "fechada").length;
  const emFechamento = [...statusComp.values()].filter((v) => v === "em_fechamento").length;
  const economia = achados.reduce((soma, a) => soma + Number(a.valor_estimado ?? 0), 0);
  const empresasComAchado = new Set(achados.map((a) => a.empresa_id)).size;
  const paraRevisar = achados.filter((a) => a.situacao === "novo").length;

  // Saudação pela hora de Brasília
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const saudacao = hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
  const primeiroNome = (s.perfil.nome ?? "").split(/\s+/)[0] ?? "";
  const dataExtenso = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${hoje}T12:00:00-03:00`));
  const mesTarefas = nomeMes(Number(inicioMes.slice(5, 7)));
  const mesComp = nomeMes(Number(comp.slice(5, 7)));

  // Prazos em palavras ("venceu há 3 dias", "vence hoje", "vence em 5 dias")
  const dias = (d: string) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86_400_000);
  const prazoEmPalavras = (d: string | null | undefined, verbo = "vence") => {
    if (!d) return undefined;
    const n = dias(d);
    if (n === 0) return `${verbo} hoje`;
    return n < 0 ? `${verbo === "vence" ? "venceu" : verbo} há ${-n} dia${n === -1 ? "" : "s"}` : `${verbo} em ${n} dia${n === 1 ? "" : "s"}`;
  };
  const obrigacaoMaisAntiga = (atrasadasLista.data ?? []).map((t) => (t.prazo_legal ?? t.prazo_interno) as string).sort()[0];
  const documentoMaisAntigo = itens
    .filter((i) => (i.status === "pendente" || i.status === "correcao") && i.prazo < hoje)
    .map((i) => i.prazo as string)
    .sort()[0];
  const vencimentoMaisPerto = (proximosVenc.data ?? []).find((v) => dias(v.validade as string) <= 15)?.validade as string | undefined;
  const solicitacaoMaisAntiga = semResponsavel.data?.[0]?.created_at as string | undefined;
  const nomeEmpresa = (e: unknown) => {
    const x = (Array.isArray(e) ? e[0] : e) as { razao_social?: string; nome_fantasia?: string | null } | null;
    return x ? (x.nome_fantasia ?? x.razao_social ?? "") : "";
  };
  const nomeDe = (e: unknown) => ((Array.isArray(e) ? e[0] : e) as { nome?: string } | null)?.nome ?? null;
  const fechamentoPendente = Math.max(0, empresas.length - fechadas);

  const prioridades: Prioridade[] = [
    {
      quantidade: atrasadas.count ?? 0,
      titulo: "Obrigações com prazo vencido",
      detalhe: "Tarefas da equipe em aberto depois do prazo legal (ou do interno, quando não há legal).",
      prazo: prazoEmPalavras(obrigacaoMaisAntiga),
      responsavel: principalAtraso ? `${nomePessoa.get(principalAtraso[0]) ?? "Equipe"} (${principalAtraso[1]})` : "Sem responsável",
      href: "/escritorio/obrigacoes/tarefas?filtro=atrasadas",
      acao: "Ver atrasadas",
      tom: "perigo" as const,
    },
    {
      quantidade: itensAtrasados,
      titulo: "Documentos dos clientes em atraso",
      detalhe: "Itens do checklist pendentes ou em correção depois do prazo.",
      prazo: prazoEmPalavras(documentoMaisAntigo),
      responsavel: "Clientes",
      href: "/escritorio/pendencias?situacao=atraso",
      acao: "Cobrar",
      tom: "perigo" as const,
    },
    {
      quantidade: vencendo.count ?? 0,
      titulo: "Certificados, alvarás e certidões vencendo",
      detalhe: "Vencidos ou com validade nos próximos 15 dias.",
      prazo: prazoEmPalavras(vencimentoMaisPerto),
      href: "/escritorio/vencimentos?situacao=30",
      acao: "Ver vencimentos",
      tom: "alerta" as const,
    },
    {
      quantidade: semResponsavel.count ?? 0,
      titulo: "Solicitações sem responsável",
      detalhe: "Pedidos dos clientes que ainda não foram atribuídos a ninguém da equipe.",
      prazo: solicitacaoMaisAntiga ? prazoEmPalavras(solicitacaoMaisAntiga.slice(0, 10), "aberta")?.replace("aberta em", "aberta há") : undefined,
      responsavel: "Ninguém ainda",
      href: "/escritorio/solicitacoes?situacao=abertas",
      acao: "Atribuir",
      tom: "alerta" as const,
    },
    {
      quantidade: aposFechamento.count ?? 0,
      titulo: "Documentos recebidos depois do fechamento",
      detalhe: "Chegaram com o mês já fechado e ainda não foram avaliados.",
      href: "/escritorio/documentos?situacao=todas&fechamento=1",
      acao: "Avaliar",
      tom: "info" as const,
    },
    {
      quantidade: naoAplica.count ?? 0,
      titulo: "Pedidos de “não se aplica” a revisar",
      detalhe: "O cliente informou que o documento não existe naquele mês.",
      href: "/escritorio/pendencias?situacao=conferir",
      acao: "Revisar",
      tom: "info" as const,
    },
    {
      quantidade: fechamentoPendente,
      titulo: `Empresas com o fechamento de ${mesComp} pendente`,
      detalhe: `${emFechamento} em fechamento; as outras ainda abertas.`,
      href: "/escritorio/fechamentos",
      acao: "Abrir fechamentos",
      tom: "info" as const,
    },
  ].filter((p) => p.quantidade > 0);

  const agenda = (agendaHoje.data ?? []).map((t) => ({
    id: t.id as string,
    empresa: nomeEmpresa(t.empresa),
    obrigacao: nomeDe(t.obrigacao) ?? "Obrigação",
    responsavel: nomeDe(t.responsavel),
    aguardando: t.status === "aguardando_cliente",
  }));

  return (
    <div className="space-y-7">
      <header className="min-w-0">
        <h1 className="text-[1.625rem] font-semibold tracking-tight text-titulo sm:text-[1.75rem]">{primeiroNome ? `${saudacao}, ${primeiroNome}.` : `${saudacao}.`}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          <span className="first-letter:uppercase">{dataExtenso}</span> · Competência de trabalho <span className="font-medium text-foreground numero">{formatarCompetencia(comp)}</span>
        </p>
      </header>

      <FaixaResumo
        rotulo="Resumo da carteira"
        celulas={[
          { rotulo: "Empresas ativas", valor: empresas.length, href: "/escritorio/empresas" },
          { rotulo: "Obrigações atrasadas", valor: atrasadas.count ?? 0, alerta: (atrasadas.count ?? 0) > 0, href: "/escritorio/obrigacoes/tarefas?filtro=atrasadas" },
          {
            rotulo: "Documentos para conferência",
            valor: fila.count ?? 0,
            detalhe: correcoes.count ? `${correcoes.count} em correção` : "nenhum em correção",
            href: "/escritorio/documentos",
          },
          { rotulo: "Mensagens pendentes", valor: conversas.count ?? 0, detalhe: `${solicitacoes.count ?? 0} solicitação(ões) abertas`, href: "/escritorio/mensagens" },
          { rotulo: `Fechamentos de ${mesComp}`, valor: `${fechadas}/${empresas.length}`, detalhe: `${emFechamento} em fechamento`, href: "/escritorio/fechamentos" },
        ]}
      />

      <section aria-labelledby="prioridades" className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="prioridades" className="text-[1.0625rem] font-semibold text-titulo">
            Precisa da sua atenção
          </h2>
          <span className="text-xs text-muted-foreground">{prioridades.length ? "Do mais urgente ao menos urgente" : ""}</span>
        </div>
        <ListaPrioridades itens={prioridades} vazio="Nada atrasado hoje: obrigações, documentos e vencimentos em dia." />
      </section>

      <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <Secao titulo="Agenda de hoje" subtitulo="Obrigações que vencem hoje e os prazos da semana" href="/escritorio/obrigacoes" className="lg:col-span-2">
          <ol className="grid grid-cols-7 gap-1 text-center" aria-label="Prazos da semana">
            {semana.map((d) => {
              const qtd = porDia.get(d.data) ?? 0;
              return (
                <li key={d.data} className={cn("rounded-lg px-1 py-1.5", d.hoje && "bg-secondary")}>
                  <span className="block text-[11px] uppercase tracking-wide text-muted-foreground">{d.dia}</span>
                  <span aria-current={d.hoje ? "date" : undefined} className={cn("block text-sm font-semibold numero", d.hoje ? "text-primary" : "text-titulo")}>
                    {d.numero}
                  </span>
                  <span className={cn("mt-0.5 block text-xs numero", qtd ? "font-semibold text-foreground" : "text-muted-foreground")}>{qtd ? `${qtd} prazo${qtd > 1 ? "s" : ""}` : "—"}</span>
                </li>
              );
            })}
          </ol>
          {agenda.length ? (
            <ul className="divide-y divide-border border-t border-border">
              {agenda.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-titulo">{a.obrigacao}</span>
                    <span className="block truncate text-xs text-muted-foreground">{a.empresa}</span>
                  </span>
                  <span className="hidden shrink-0 text-xs text-muted-foreground sm:block">{a.aguardando ? "Esperando o cliente" : (a.responsavel ?? "Sem responsável")}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="border-t border-border pt-3 text-sm text-muted-foreground">Nenhuma obrigação vence hoje.</p>
          )}
        </Secao>

        <Secao titulo="Próximos vencimentos" subtitulo="Certificados, alvarás e certidões em 30 dias" href="/escritorio/vencimentos?situacao=30">
          {(proximosVenc.data ?? []).length ? (
            <ul className="divide-y divide-border">
              {(proximosVenc.data ?? []).map((v) => {
                const n = dias(v.validade as string);
                return (
                  <li key={v.id as string} className="flex items-center gap-3 py-2.5 text-sm first:pt-0">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-titulo">{(v.descricao as string | null) || (v.tipo as string)}</span>
                      <span className="block truncate text-xs text-muted-foreground">{nomeEmpresa(v.empresa)}</span>
                    </span>
                    <span className={cn("shrink-0 text-xs font-medium numero", n < 0 ? "text-perigo" : n <= 15 ? "text-alerta" : "text-muted-foreground")}>
                      {n < 0 ? `vencido há ${-n}d` : n === 0 ? "vence hoje" : `em ${n}d`}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nada vence nos próximos 30 dias.</p>
          )}
        </Secao>

        <Secao titulo="Situação da carteira" subtitulo={`Obrigações de ${mesTarefas} e entrega de documentos de ${mesComp}`} href="/escritorio/mapa" rotuloLink="Mapa da carteira" className="lg:col-span-2">
          <div className="grid gap-6 sm:grid-cols-2 [&>*]:min-w-0">
            <div className="space-y-3">
              {tarefasMes.length ? (
                <Andamento feito={concluidas} total={tarefasMes.length} rotulo="Obrigações do mês concluídas" legenda={`${concluidas} de ${tarefasMes.length} obrigações concluídas`} />
              ) : (
                <p className="text-sm text-muted-foreground">Nenhuma obrigação com prazo neste mês.</p>
              )}
              <Linhas
                itens={[
                  { rotulo: "Atrasadas", valor: atrasadas.count ?? 0, tom: (atrasadas.count ?? 0) ? "perigo" : "neutro", href: "/escritorio/obrigacoes/tarefas?filtro=atrasadas" },
                  { rotulo: "Vencem nos próximos 7 dias", valor: tarefasSemana.length, tom: tarefasSemana.length ? "alerta" : "neutro", href: "/escritorio/obrigacoes/tarefas?filtro=semana" },
                  { rotulo: "Esperando o cliente", valor: aguardandoCliente, href: "/escritorio/obrigacoes/tarefas?filtro=cliente" },
                ]}
              />
            </div>
            <div className="space-y-3">
              {comChecklist.length ? (
                <Andamento feito={completas} total={comChecklist.length} rotulo="Empresas com os documentos completos" legenda={`${completas} de ${comChecklist.length} empresas com documentos completos`} />
              ) : (
                <p className="text-sm text-muted-foreground">O checklist de {formatarCompetencia(comp, true)} ainda não foi gerado.</p>
              )}
              {maisAtrasadas.length ? (
                <Linhas itens={maisAtrasadas.map((e) => ({ rotulo: e.nome, valor: `${e.atrasados} atrasado(s)`, tom: "perigo" as const, href: `/e/${e.id}/pendencias` }))} />
              ) : comChecklist.length ? (
                <p className="text-sm text-sucesso-fg">Nenhum documento atrasado na carteira.</p>
              ) : null}
            </div>
          </div>
        </Secao>

        <Secao titulo="Progresso dos fechamentos" subtitulo={`Competência ${formatarCompetencia(comp)}`} href="/escritorio/fechamentos">
          <Andamento feito={fechadas} total={empresas.length} rotulo="Empresas com o mês fechado" legenda={`${fechadas} de ${empresas.length} empresas fechadas`} />
          <Linhas
            itens={[
              { rotulo: "Em fechamento", valor: emFechamento },
              { rotulo: "Abertas", valor: Math.max(0, empresas.length - fechadas - emFechamento) },
            ]}
          />
        </Secao>

        <Secao titulo="Desempenho da equipe" subtitulo={`Obrigações de ${mesTarefas} concluídas por pessoa`} href="/escritorio/obrigacoes" className="lg:col-span-2">
          {equipe.length ? (
            <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {equipe.map((p) => (
                <li key={p.id || "sem"}>
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="truncate font-medium text-titulo">{p.nome}</span>
                    <span className="shrink-0 numero text-muted-foreground">
                      {p.feitas} de {p.total}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(100 * p.feitas) / p.total}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhuma tarefa com prazo neste mês.</p>
          )}
        </Secao>

        <Secao titulo="Oportunidades tributárias" subtitulo="Achados do auditor fiscal" href="/escritorio/auditor-fiscal">
          <div>
            <p className="text-2xl font-semibold tracking-tight numero text-titulo">{formatarMoeda(economia)}</p>
            <p className="text-xs text-muted-foreground">
              economia estimada em {achados.length} achado(s) de {empresasComAchado} empresa(s)
            </p>
          </div>
          <Linhas
            itens={[
              { rotulo: "Em análise pela equipe", valor: paraRevisar, tom: paraRevisar ? "alerta" : "neutro" },
              { rotulo: "Confirmados ou publicados", valor: achados.length - paraRevisar, tom: "sucesso" },
            ]}
          />
          <p className="text-xs text-muted-foreground">Estimativa: só vale para o cliente depois da revisão da equipe.</p>
        </Secao>
      </div>
    </div>
  );
}
