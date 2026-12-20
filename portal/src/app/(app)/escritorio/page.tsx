import type { Metadata } from "next";
import { exigirEquipe } from "@/lib/auth/sessao";
import { competenciaAtual, hojeISO, somarDias, somarMeses, ultimoDiaDoMes } from "@/lib/competencia";
import { formatarCompetencia, nomeMes } from "@/lib/formatos";
import { buscarTudo } from "@/lib/supabase/paginar";
import { diasDaSemana } from "@/components/painel/blocos";
import { Andamento, Carimbo, FaixaResumo, Linhas, ListaPrioridades, Secao, type Prioridade } from "@/components/painel/razao";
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

  const [empresas, itens, fila, correcoes, aposFechamento, naoAplica, conversas, competencias, solicitacoes, semResponsavel, vencendo, achados, tarefasMes, tarefasSemana, atrasadas] =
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
      s.supabase.from("solicitacoes").select("id", { count: "exact", head: true }).in("status", ["aberta", "em_andamento"]).is("responsavel_id", null),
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
  const maiorDia = Math.max(1, ...porDia.values());

  // Tarefas do mês por pessoa da equipe
  const porPessoa = new Map<string, { total: number; feitas: number }>();
  for (const t of tarefasMes) {
    const k = t.responsavel_id ?? "";
    const p = porPessoa.get(k) ?? { total: 0, feitas: 0 };
    p.total++;
    if (t.status === "concluida" || t.status === "dispensada") p.feitas++;
    porPessoa.set(k, p);
  }
  const idsEquipe = [...porPessoa.keys()].filter(Boolean);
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
  const porCidade = new Map<string, number>();
  for (const e of empresas) {
    const c = e.cidade ? `${e.cidade}${e.uf ? `/${e.uf}` : ""}` : "Sem cidade";
    porCidade.set(c, (porCidade.get(c) ?? 0) + 1);
  }
  const cidades = [...porCidade.entries()].sort((a, b) => b[1] - a[1]);
  const topoCidades = cidades.slice(0, 4);
  const outrasCidades = cidades.slice(4).reduce((s2, [, n]) => s2 + n, 0);
  const maiorCidade = Math.max(1, ...cidades.map(([, n]) => n));

  // Saudação pela hora de Brasília
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const saudacao = hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
  const primeiroNome = (s.perfil.nome ?? "").split(/\s+/)[0] ?? "";
  const dataExtenso = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${hoje}T12:00:00-03:00`));
  const mesTarefas = nomeMes(Number(inicioMes.slice(5, 7)));
  const mesComp = nomeMes(Number(comp.slice(5, 7)));

  const prioridades: Prioridade[] = [
    {
      quantidade: atrasadas.count ?? 0,
      titulo: "Obrigações com prazo vencido",
      detalhe: "Tarefas da equipe em aberto depois do prazo legal (ou do interno, quando não há legal).",
      href: "/escritorio/obrigacoes/tarefas?filtro=atrasadas",
      acao: "Ver atrasadas",
      tom: "perigo" as const,
    },
    {
      quantidade: itensAtrasados,
      titulo: "Documentos dos clientes em atraso",
      detalhe: "Itens do checklist pendentes ou em correção depois do prazo.",
      href: "/escritorio/pendencias?situacao=atraso",
      acao: "Cobrar",
      tom: "perigo" as const,
    },
    {
      quantidade: vencendo.count ?? 0,
      titulo: "Certificados, alvarás e certidões vencendo",
      detalhe: "Vencidos ou com validade nos próximos 15 dias.",
      href: "/escritorio/vencimentos?situacao=30",
      acao: "Ver vencimentos",
      tom: "alerta" as const,
    },
    {
      quantidade: semResponsavel.count ?? 0,
      titulo: "Solicitações sem responsável",
      detalhe: "Pedidos dos clientes que ainda não foram atribuídos a ninguém da equipe.",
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
  ].filter((p) => p.quantidade > 0);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">
            {primeiroNome ? `${saudacao}, ${primeiroNome}` : saudacao} · <span className="first-letter:uppercase">{dataExtenso}</span>
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-titulo sm:text-[1.75rem]">Visão geral da carteira</h1>
        </div>
        <Carimbo>Competência de trabalho · {formatarCompetencia(comp)}</Carimbo>
      </header>

      <FaixaResumo
        rotulo="Resumo da carteira"
        celulas={[
          { rotulo: "Empresas ativas", valor: empresas.length, href: "/escritorio/empresas" },
          { rotulo: "Obrigações atrasadas", valor: atrasadas.count ?? 0, alerta: (atrasadas.count ?? 0) > 0, href: "/escritorio/obrigacoes/tarefas?filtro=atrasadas" },
          {
            rotulo: "Documentos a conferir",
            valor: fila.count ?? 0,
            detalhe: correcoes.count ? `${correcoes.count} em correção` : "nenhum em correção",
            href: "/escritorio/documentos",
          },
          { rotulo: "Mensagens aguardando", valor: conversas.count ?? 0, detalhe: `${solicitacoes.count ?? 0} solicitação(ões) abertas`, href: "/escritorio/mensagens" },
          { rotulo: `Fechamentos de ${mesComp}`, valor: `${fechadas}/${empresas.length}`, detalhe: `${emFechamento} em fechamento`, href: "/escritorio/fechamentos" },
        ]}
      />

      <section aria-labelledby="prioridades" className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="prioridades" className="text-base font-semibold text-titulo">
            Prioridades de hoje
          </h2>
          <span className="text-xs text-muted-foreground">{prioridades.length ? `${prioridades.length} assunto(s), do mais urgente ao menos` : ""}</span>
        </div>
        <ListaPrioridades itens={prioridades} vazio="Nada atrasado hoje: obrigações, documentos e vencimentos em dia." />
      </section>

      <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <Secao titulo={`Obrigações de ${mesTarefas}`} subtitulo="Pelo prazo legal do mês" href="/escritorio/obrigacoes" className="lg:col-span-2">
          {tarefasMes.length ? (
            <div className="grid gap-5 sm:grid-cols-2 [&>*]:min-w-0">
              <Andamento feito={concluidas} total={tarefasMes.length} rotulo="Obrigações do mês concluídas" legenda={`${concluidas} de ${tarefasMes.length} concluídas`} />
              <Linhas
                itens={[
                  { rotulo: "Atrasadas", valor: atrasadas.count ?? 0, tom: (atrasadas.count ?? 0) ? "perigo" : "neutro", href: "/escritorio/obrigacoes/tarefas?filtro=atrasadas" },
                  { rotulo: "Vencem nos próximos 7 dias", valor: tarefasSemana.length, tom: tarefasSemana.length ? "alerta" : "neutro", href: "/escritorio/obrigacoes/tarefas?filtro=semana" },
                  { rotulo: "Esperando o cliente", valor: aguardandoCliente, href: "/escritorio/obrigacoes/tarefas?filtro=cliente" },
                  { rotulo: "Concluídas", valor: concluidas, tom: "sucesso", href: "/escritorio/obrigacoes/tarefas?filtro=concluidas" },
                ]}
              />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhuma obrigação com prazo neste mês. As tarefas são geradas em Obrigações e prazos.</p>
          )}
        </Secao>

        <Secao titulo={`Fechamento de ${mesComp}`} subtitulo="Competência de trabalho" href="/escritorio/fechamentos">
          <Andamento feito={fechadas} total={empresas.length} rotulo="Empresas com o mês fechado" legenda={`${fechadas} de ${empresas.length} empresas fechadas`} />
          <Linhas
            itens={[
              { rotulo: "Em fechamento", valor: emFechamento },
              { rotulo: "Abertas", valor: Math.max(0, empresas.length - fechadas - emFechamento) },
            ]}
          />
        </Secao>

        <Secao titulo={`Entrega de documentos de ${mesComp}`} subtitulo="Checklist obrigatório de cada empresa" href="/escritorio/pendencias" rotuloLink="Abrir pendências" className="lg:col-span-2">
          {comChecklist.length ? (
            <div className="grid gap-5 sm:grid-cols-2 [&>*]:min-w-0">
              <Andamento feito={completas} total={comChecklist.length} rotulo="Empresas com os documentos completos" legenda={`${completas} de ${comChecklist.length} empresas completas`} />
              {maisAtrasadas.length ? (
                <Linhas itens={maisAtrasadas.map((e) => ({ rotulo: e.nome, valor: `${e.atrasados} atrasado(s)`, tom: "perigo" as const, href: `/e/${e.id}/pendencias` }))} />
              ) : (
                <p className="text-sm text-sucesso-fg">Nenhum documento atrasado na carteira.</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">O checklist de {formatarCompetencia(comp, true)} ainda não foi gerado.</p>
          )}
        </Secao>

        <Secao titulo="Economia tributária" subtitulo="Achados do auditor fiscal" href="/escritorio/auditor-fiscal">
          <div>
            <p className="text-2xl font-semibold tracking-tight numero text-titulo">{formatarMoeda(economia)}</p>
            <p className="text-xs text-muted-foreground">
              estimativa de {achados.length} achado(s) em {empresasComAchado} empresa(s)
            </p>
          </div>
          <Linhas
            itens={[
              { rotulo: "Em revisão pela equipe", valor: paraRevisar, tom: paraRevisar ? "alerta" : "neutro" },
              { rotulo: "Confirmados ou publicados", valor: achados.length - paraRevisar, tom: "sucesso" },
            ]}
          />
          <p className="text-xs text-muted-foreground">Estimativa: só vale para o cliente depois da revisão da equipe.</p>
        </Secao>

        <Secao titulo="Prazos da semana" subtitulo="Tarefas em aberto por dia, pelo prazo interno" href="/escritorio/obrigacoes" className="lg:col-span-2">
          <ol className="grid grid-cols-7 gap-1 text-center">
            {semana.map((d) => {
              const qtd = porDia.get(d.data) ?? 0;
              return (
                <li key={d.data} className={cn("rounded-lg px-1 py-2", d.hoje && "bg-secondary")}>
                  <span className="block text-[11px] uppercase tracking-wide text-muted-foreground">{d.dia}</span>
                  <span aria-current={d.hoje ? "date" : undefined} className={cn("block text-sm font-semibold numero", d.hoje ? "text-primary" : "text-titulo")}>
                    {d.numero}
                  </span>
                  <span className="mx-auto mt-2 flex h-10 w-4 items-end overflow-hidden rounded-sm bg-muted" aria-hidden>
                    <span className={cn("w-full", d.hoje ? "bg-primary" : "bg-foreground/55")} style={{ height: `${Math.round((qtd / maiorDia) * 100)}%` }} />
                  </span>
                  <span className={cn("mt-1 block text-sm numero", qtd ? "font-semibold text-titulo" : "text-muted-foreground")}>{qtd}</span>
                </li>
              );
            })}
          </ol>
        </Secao>

        <Secao titulo="Carga da equipe" subtitulo={`Obrigações de ${mesTarefas} por pessoa`} href="/escritorio/obrigacoes">
          {equipe.length ? (
            <ul className="space-y-3">
              {equipe.map((p) => (
                <li key={p.id || "sem"}>
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="truncate font-medium text-titulo">{p.nome}</span>
                    <span className="shrink-0 numero text-muted-foreground">
                      {p.feitas}/{p.total}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(100 * p.feitas) / p.total}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhuma tarefa com prazo neste mês.</p>
          )}
        </Secao>

        <Secao titulo="Clientes por cidade" subtitulo={`${empresas.length} empresas ativas`} href="/escritorio/mapa" rotuloLink="Mapa da carteira" className="lg:col-span-3">
          <ul className="grid gap-x-8 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
            {[...topoCidades, ...(outrasCidades ? [["Outras cidades", outrasCidades] as [string, number]] : [])].map(([cidade, n]) => (
              <li key={cidade}>
                <div className="flex justify-between gap-2 text-sm">
                  <span className="truncate">{cidade}</span>
                  <span className="font-semibold numero">{n}</span>
                </div>
                <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-foreground/60" style={{ width: `${(100 * n) / maiorCidade}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Secao>
      </div>
    </div>
  );
}
