import type { CategoriaDocumento } from "./rotulos";

/**
 * Modelos prontos do escritório de advocacia: pontos de partida que o advogado
 * revisa e completa (a responsabilidade pelo conteúdo jurídico é dele). Os
 * campos {{...}} saem preenchidos com os dados do cliente, do processo e do
 * advogado; os trechos entre colchetes em MAIÚSCULAS são para completar.
 * O escritório pode personalizar qualquer modelo (vira um modelo próprio).
 */

export interface ModeloPronto {
  codigo: string;
  categoria: CategoriaDocumento;
  titulo: string;
  descricao: string;
  /** Precisa de um processo escolhido (petições e recursos). */
  pedeProcesso: boolean;
  conteudo: string;
}

const m = (x: ModeloPronto) => x;

export const MODELOS_PRONTOS: ModeloPronto[] = [
  // ---------------------------------------------------------------- contratação
  m({
    codigo: "procuracao",
    categoria: "contratacao",
    titulo: "Procuração (ad judicia et extra)",
    descricao: "Poderes gerais para o foro e poderes especiais, com espaço para a finalidade.",
    pedeProcesso: false,
    conteudo: `# PROCURAÇÃO

**OUTORGANTE:** {{cliente.qualificacao}}.

**OUTORGADOS:** {{advogados.qualificacao}}.

**PODERES:** pelo presente instrumento particular de mandato, o(a) outorgante nomeia e constitui seus bastantes procuradores os outorgados acima, a quem confere amplos poderes para o foro em geral, com a cláusula ad judicia et extra, para representá-lo(a) em qualquer juízo, instância ou tribunal, e perante repartições públicas e particulares, podendo propor as ações competentes e defendê-lo(a) nas contrárias, seguindo umas e outras até final decisão, usando dos recursos legais e acompanhando-os, conferindo-lhes ainda poderes especiais para receber citação, confessar, reconhecer a procedência do pedido, transigir, desistir, renunciar ao direito sobre o qual se funda a ação, receber, dar quitação, firmar compromisso e assinar declaração de hipossuficiência econômica (art. 105 do Código de Processo Civil), podendo ainda substabelecer esta a outrem, com ou sem reserva de iguais poderes.

**FINALIDADE ESPECÍFICA:** [DESCREVER A FINALIDADE, SE HOUVER].

{{assinatura_cliente}}`,
  }),
  m({
    codigo: "substabelecimento_com_reserva",
    categoria: "contratacao",
    titulo: "Substabelecimento com reserva de poderes",
    descricao: "Passa os poderes a outro advogado, mantendo os próprios.",
    pedeProcesso: true,
    conteudo: `# SUBSTABELECIMENTO COM RESERVA DE PODERES

Pelo presente instrumento, {{advogado.nome}}, {{advogado.oab}}, substabelece, **com reserva de iguais poderes**, a [NOME DO ADVOGADO SUBSTABELECIDO], inscrito(a) na [OAB/UF Nº], os poderes que lhe foram conferidos por {{cliente.nome}} nos autos do processo nº {{processo.numero}}, em trâmite perante a {{processo.orgao}} da comarca de {{processo.comarca}}.

{{assinatura}}`,
  }),
  m({
    codigo: "substabelecimento_sem_reserva",
    categoria: "contratacao",
    titulo: "Substabelecimento sem reserva de poderes",
    descricao: "Passa todos os poderes a outro advogado, deixando o processo.",
    pedeProcesso: true,
    conteudo: `# SUBSTABELECIMENTO SEM RESERVA DE PODERES

Pelo presente instrumento, {{advogado.nome}}, {{advogado.oab}}, substabelece, **sem reserva de poderes**, a [NOME DO ADVOGADO SUBSTABELECIDO], inscrito(a) na [OAB/UF Nº], todos os poderes que lhe foram conferidos por {{cliente.nome}} nos autos do processo nº {{processo.numero}}, em trâmite perante a {{processo.orgao}} da comarca de {{processo.comarca}}, ficando o(a) substabelecido(a) responsável pelo acompanhamento do feito a partir desta data, com prévia ciência do(a) cliente.

{{assinatura}}`,
  }),
  m({
    codigo: "contrato_honorarios",
    categoria: "contratacao",
    titulo: "Contrato de prestação de serviços advocatícios",
    descricao: "Objeto, honorários (fixos, parcelas e êxito), despesas, obrigações e rescisão.",
    pedeProcesso: false,
    conteudo: `# CONTRATO DE PRESTAÇÃO DE SERVIÇOS ADVOCATÍCIOS E HONORÁRIOS

**CONTRATANTE:** {{cliente.qualificacao}}.

**CONTRATADOS:** {{advogados.qualificacao}}.

As partes acima identificadas têm entre si justo e contratado o seguinte, nos termos dos arts. 22 a 26 da Lei nº 8.906/1994 (Estatuto da Advocacia e da OAB) e do Código de Ética e Disciplina da OAB:

## CLÁUSULA PRIMEIRA — DO OBJETO

O presente contrato tem por objeto a prestação de serviços advocatícios para [DESCREVER O SERVIÇO: AÇÃO, DEFESA, CONSULTORIA], incluindo o acompanhamento em primeira instância. A atuação em instâncias superiores, em ações conexas ou incidentes autônomos dependerá de novo ajuste.

## CLÁUSULA SEGUNDA — DOS HONORÁRIOS

Pelos serviços, o(a) CONTRATANTE pagará aos CONTRATADOS:

- honorários iniciais de [VALOR E EXTENSO], pagos em [NÚMERO DE PARCELAS E VENCIMENTOS];
- honorários de êxito de [PERCENTUAL]% sobre o proveito econômico obtido, pagos quando do recebimento.

Os honorários de sucumbência, se houver, pertencem aos CONTRATADOS (art. 23 da Lei nº 8.906/1994) e não se compensam com os honorários contratados.

## CLÁUSULA TERCEIRA — DAS DESPESAS

Custas processuais, perícias, diligências, cópias, deslocamentos e demais despesas do processo correm por conta do(a) CONTRATANTE, mediante comprovação.

## CLÁUSULA QUARTA — DAS OBRIGAÇÕES

O(A) CONTRATANTE se obriga a fornecer, com veracidade e no prazo, os documentos e as informações necessários e a comunicar qualquer mudança de endereço ou contato. Os CONTRATADOS se obrigam a empregar zelo e técnica na defesa dos interesses do(a) CONTRATANTE e a mantê-lo(a) informado(a) sobre o andamento dos serviços, sem garantia de resultado, por se tratar de obrigação de meio.

## CLÁUSULA QUINTA — DA RESCISÃO

Qualquer das partes pode rescindir o contrato mediante comunicação por escrito. Em caso de revogação do mandato pelo(a) CONTRATANTE, serão devidos os honorários proporcionais ao trabalho realizado e, se já obtido, o êxito.

## CLÁUSULA SEXTA — DOS DADOS PESSOAIS

Os dados pessoais do(a) CONTRATANTE serão tratados somente para a execução deste contrato e o exercício regular de direitos em processo judicial, administrativo ou arbitral (Lei nº 13.709/2018, art. 7º, V e VI), com sigilo profissional.

## CLÁUSULA SÉTIMA — DO FORO

Fica eleito o foro da comarca de {{processo.comarca}} para dirimir quaisquer dúvidas oriundas deste contrato.

E, por estarem assim justos e contratados, assinam o presente em duas vias de igual teor.

{{assinatura_cliente}}

{{assinatura}}

>> Testemunhas:
>> 1. _________________________ CPF: ______________
>> 2. _________________________ CPF: ______________`,
  }),
  m({
    codigo: "declaracao_hipossuficiencia",
    categoria: "contratacao",
    titulo: "Declaração de hipossuficiência (justiça gratuita)",
    descricao: "Para o pedido de gratuidade da justiça (arts. 98 e 99 do CPC).",
    pedeProcesso: false,
    conteudo: `# DECLARAÇÃO DE HIPOSSUFICIÊNCIA ECONÔMICA

{{cliente.qualificacao}}, **DECLARA**, para os fins dos arts. 98 e 99 do Código de Processo Civil, sob as penas da lei, que não possui condições de arcar com as custas e despesas processuais e com os honorários advocatícios sem prejuízo do próprio sustento e do de sua família, razão pela qual requer os benefícios da gratuidade da justiça.

Declara ainda estar ciente de que a falsidade desta declaração pode configurar crime e sujeitar o(a) declarante às sanções civis e processuais cabíveis.

{{assinatura_cliente}}`,
  }),
  m({
    codigo: "termo_lgpd",
    categoria: "contratacao",
    titulo: "Termo de ciência sobre o tratamento de dados (LGPD)",
    descricao: "Informa ao cliente como o escritório usa e protege os dados pessoais.",
    pedeProcesso: false,
    conteudo: `# TERMO DE CIÊNCIA SOBRE O TRATAMENTO DE DADOS PESSOAIS

{{cliente.qualificacao}}, declara estar ciente de que {{escritorio.nome}} tratará os seus dados pessoais, e os documentos que entregar, exclusivamente para a prestação dos serviços advocatícios contratados e para o exercício regular de direitos em processos judiciais, administrativos ou arbitrais, nos termos da Lei nº 13.709/2018 (Lei Geral de Proteção de Dados Pessoais), art. 7º, V e VI.

Os dados ficam sob sigilo profissional, são acessados apenas pelos advogados e colaboradores envolvidos no atendimento e serão guardados pelo tempo necessário ao cumprimento das obrigações legais e à defesa em eventuais processos. O(a) titular pode solicitar a confirmação, o acesso e a correção dos seus dados pelo contato do escritório.

{{assinatura_cliente}}`,
  }),
  m({
    codigo: "recibo_honorarios",
    categoria: "contratacao",
    titulo: "Recibo de honorários advocatícios",
    descricao: "Recibo simples de pagamento de honorários.",
    pedeProcesso: false,
    conteudo: `# RECIBO DE HONORÁRIOS ADVOCATÍCIOS

Recebi(emos) de {{cliente.nome}}, inscrito(a) no CPF/CNPJ sob o nº {{cliente.documento}}, a importância de [VALOR E EXTENSO], referente a honorários advocatícios pelos serviços de [DESCREVER O SERVIÇO], dando por este plena e geral quitação do valor recebido.

{{assinatura}}`,
  }),

  // ---------------------------------------------------------------- petições
  m({
    codigo: "inicial_civel",
    categoria: "peticao",
    titulo: "Petição inicial — cível",
    descricao: "Estrutura do art. 319 do CPC: fatos, direito, pedidos, provas e valor da causa.",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

{{cliente.qualificacao}}, por seus advogados ({{advogados.qualificacao}}), vem, respeitosamente, à presença de Vossa Excelência, com fundamento no art. 319 e seguintes do Código de Processo Civil, propor a presente

# [NOME DA AÇÃO]

em face de {{parte.qualificacao}}, pelas razões de fato e de direito a seguir expostas.

## I — DOS FATOS

[DESCREVER OS FATOS EM ORDEM CRONOLÓGICA]

## II — DO DIREITO

[EXPOR OS FUNDAMENTOS JURÍDICOS DO PEDIDO]

## III — DOS PEDIDOS

Diante do exposto, requer:

- a citação da parte ré para, querendo, apresentar contestação, sob pena de revelia;
- [PEDIDO PRINCIPAL, COM AS ESPECIFICAÇÕES];
- a condenação da parte ré ao pagamento das custas processuais e dos honorários advocatícios.

O(A) autor(a) [MANIFESTA / NÃO MANIFESTA] interesse na realização de audiência de conciliação ou de mediação (art. 319, VII, do CPC).

## IV — DAS PROVAS

Protesta provar o alegado por todos os meios de prova em direito admitidos, especialmente documental, testemunhal e pericial.

## V — DO VALOR DA CAUSA

Dá-se à causa o valor de {{processo.valor_causa}}.

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "inicial_trabalhista",
    categoria: "peticao",
    titulo: "Reclamação trabalhista",
    descricao: "Estrutura do art. 840, § 1º, da CLT, com pedidos certos e com valor.",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

{{cliente.qualificacao}}, por seus advogados ({{advogados.qualificacao}}), vem, respeitosamente, com fundamento no art. 840, § 1º, da Consolidação das Leis do Trabalho, propor

# RECLAMAÇÃO TRABALHISTA

em face de {{parte.qualificacao}}, pelos fatos e fundamentos a seguir.

## I — DO CONTRATO DE TRABALHO

O(A) reclamante foi admitido(a) em [DATA DE ADMISSÃO], na função de [FUNÇÃO], com último salário de [VALOR], e dispensado(a) em [DATA E MODALIDADE DA DISPENSA].

## II — DOS FATOS E FUNDAMENTOS

[DESCREVER, PARA CADA PEDIDO, OS FATOS E O FUNDAMENTO LEGAL]

## III — DOS PEDIDOS

Diante do exposto, requer a notificação da reclamada para comparecer à audiência e, querendo, apresentar defesa, e a procedência dos pedidos abaixo, com os valores estimados:

- [PEDIDO 1] — R$ [VALOR];
- [PEDIDO 2] — R$ [VALOR];
- honorários de sucumbência (art. 791-A da CLT).

Requer ainda os benefícios da justiça gratuita, conforme declaração anexa, e a produção de todas as provas admitidas.

Dá-se à causa o valor de {{processo.valor_causa}}.

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "inicial_divorcio_consensual",
    categoria: "peticao",
    titulo: "Divórcio consensual",
    descricao: "Pedido conjunto (art. 731 do CPC): bens, guarda, convivência, alimentos e nome.",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

{{cliente.qualificacao}}, e {{parte.qualificacao}}, por seus advogados ({{advogados.qualificacao}}), vêm, respeitosamente, com fundamento no art. 226, § 6º, da Constituição Federal e no art. 731 do Código de Processo Civil, requerer o

# DIVÓRCIO CONSENSUAL

pelos fatos e nas condições a seguir.

## I — DO CASAMENTO

Os requerentes casaram-se em [DATA], sob o regime de [REGIME DE BENS], conforme certidão de casamento anexa, e não desejam manter o vínculo conjugal.

## II — DOS FILHOS

[INFORMAR OS FILHOS MENORES OU INCAPAZES, GUARDA, CONVIVÊNCIA E ALIMENTOS, OU QUE NÃO HÁ]

## III — DOS BENS

[DESCREVER A PARTILHA DOS BENS OU QUE NÃO HÁ BENS A PARTILHAR]

## IV — DOS ALIMENTOS ENTRE OS CÔNJUGES

[INFORMAR SE HÁ OU SE OS CÔNJUGES DISPENSAM]

## V — DO NOME

[INFORMAR SE O CÔNJUGE VOLTA A USAR O NOME DE SOLTEIRO]

## VI — DOS PEDIDOS

Requerem a homologação do acordo e a decretação do divórcio, com a expedição dos ofícios ao cartório de registro civil, e a intimação do Ministério Público, se houver interesse de incapaz.

Dá-se à causa o valor de {{processo.valor_causa}}.

Nestes termos, pedem deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "inicial_consumidor_jec",
    categoria: "peticao",
    titulo: "Petição inicial — consumidor (Juizado Especial Cível)",
    descricao: "Lei nº 9.099/1995 e Código de Defesa do Consumidor, com inversão do ônus da prova.",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

{{cliente.qualificacao}}, por seus advogados ({{advogados.qualificacao}}), vem, respeitosamente, com fundamento na Lei nº 9.099/1995 e no Código de Defesa do Consumidor (Lei nº 8.078/1990), propor a presente

# AÇÃO DE [NOME DA AÇÃO] C/C INDENIZAÇÃO POR DANOS MORAIS

em face de {{parte.qualificacao}}, pelos fatos e fundamentos a seguir.

## I — DOS FATOS

[DESCREVER A RELAÇÃO DE CONSUMO, O PROBLEMA E AS TENTATIVAS DE SOLUÇÃO]

## II — DO DIREITO

A relação entre as partes é de consumo (arts. 2º e 3º do CDC), respondendo o fornecedor pelos danos causados, independentemente de culpa (art. 14 do CDC). Diante da verossimilhança das alegações e da hipossuficiência do consumidor, requer a inversão do ônus da prova (art. 6º, VIII, do CDC).

[COMPLETAR A FUNDAMENTAÇÃO]

## III — DOS PEDIDOS

- a citação da parte ré para comparecer à audiência de conciliação;
- a inversão do ônus da prova;
- [PEDIDO PRINCIPAL];
- a condenação da parte ré ao pagamento de indenização por danos morais no valor de [VALOR].

Dá-se à causa o valor de {{processo.valor_causa}}.

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "contestacao",
    categoria: "peticao",
    titulo: "Contestação",
    descricao: "Preliminares, mérito e pedidos (arts. 335 a 337 do CPC).",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

Processo nº {{processo.numero}}

{{cliente.qualificacao}}, por seus advogados ({{advogados.qualificacao}}), nos autos da ação movida por {{parte.nome}}, vem, respeitosamente, no prazo legal, apresentar

# CONTESTAÇÃO

com fundamento nos arts. 335 e seguintes do Código de Processo Civil, pelas razões a seguir.

## I — SÍNTESE DA INICIAL

[RESUMIR O QUE A PARTE AUTORA ALEGA E PEDE]

## II — PRELIMINARES

[INDICAR AS PRELIMINARES DO ART. 337 DO CPC, SE HOUVER, OU APAGAR ESTE TÓPICO]

## III — DO MÉRITO

[IMPUGNAR ESPECIFICAMENTE OS FATOS E FUNDAMENTOS DA INICIAL (ART. 341 DO CPC)]

## IV — DOS PEDIDOS

Diante do exposto, requer:

- o acolhimento das preliminares, com a extinção do processo sem resolução do mérito;
- no mérito, a total improcedência dos pedidos;
- a condenação da parte autora ao pagamento das custas e dos honorários advocatícios.

Protesta provar o alegado por todos os meios de prova admitidos.

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "replica",
    categoria: "peticao",
    titulo: "Réplica (manifestação sobre a contestação)",
    descricao: "Resposta às preliminares e aos fatos novos da contestação (arts. 350 e 351 do CPC).",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

Processo nº {{processo.numero}}

{{cliente.nome}}, já qualificado(a) nos autos em epígrafe, por seus advogados, vem, respeitosamente, apresentar

# RÉPLICA

à contestação apresentada por {{parte.nome}}, com fundamento nos arts. 350 e 351 do Código de Processo Civil.

## I — DAS PRELIMINARES

[RESPONDER CADA PRELIMINAR LEVANTADA]

## II — DO MÉRITO

[RESPONDER OS FATOS IMPEDITIVOS, MODIFICATIVOS OU EXTINTIVOS ALEGADOS]

## III — CONCLUSÃO

Reitera os termos da inicial e requer a total procedência dos pedidos, com a produção das provas [ESPECIFICAR AS PROVAS].

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "manifestacao",
    categoria: "peticao",
    titulo: "Petição simples (manifestação nos autos)",
    descricao: "Para manifestações em geral no processo.",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

Processo nº {{processo.numero}}

{{cliente.nome}}, já qualificado(a) nos autos em epígrafe, por seus advogados, vem, respeitosamente, à presença de Vossa Excelência, expor e requerer o que segue.

[ESCREVER A MANIFESTAÇÃO]

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "juntada_documentos",
    categoria: "peticao",
    titulo: "Juntada de documentos",
    descricao: "Requer a juntada de documentos aos autos.",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

Processo nº {{processo.numero}}

{{cliente.nome}}, já qualificado(a) nos autos em epígrafe, por seus advogados, vem, respeitosamente, requerer a juntada dos documentos anexos, a saber:

- [DOCUMENTO 1];
- [DOCUMENTO 2].

[EXPLICAR A FINALIDADE DOS DOCUMENTOS, SE NECESSÁRIO]

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "dilacao_prazo",
    categoria: "peticao",
    titulo: "Pedido de dilação de prazo",
    descricao: "Pede mais prazo para cumprir uma determinação (art. 139, VI, do CPC).",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

Processo nº {{processo.numero}}

{{cliente.nome}}, já qualificado(a) nos autos em epígrafe, por seus advogados, vem, respeitosamente, requerer a **dilação do prazo** concedido para [INDICAR A DETERMINAÇÃO], por mais [NÚMERO] dias, com fundamento no art. 139, VI, do Código de Processo Civil, tendo em vista que [JUSTIFICAR O PEDIDO].

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "habilitacao_autos",
    categoria: "peticao",
    titulo: "Habilitação nos autos e intimações em nome do advogado",
    descricao: "Junta a procuração e pede que as intimações saiam em nome dos advogados (art. 272, § 5º, do CPC).",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

Processo nº {{processo.numero}}

{{cliente.nome}}, por seus advogados, vem, respeitosamente, requerer a juntada do instrumento de mandato anexo e a habilitação dos advogados {{advogados.qualificacao}}, requerendo que todas as publicações e intimações sejam feitas exclusivamente em nome de {{advogado.nome}}, {{advogado.oab}}, sob pena de nulidade (art. 272, § 5º, do Código de Processo Civil).

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "acordo_homologacao",
    categoria: "peticao",
    titulo: "Acordo para homologação",
    descricao: "Termos do acordo entre as partes, para homologação judicial (art. 515, II, do CPC).",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

Processo nº {{processo.numero}}

{{cliente.nome}} e {{parte.nome}}, já qualificados nos autos em epígrafe, por seus advogados, vêm, respeitosamente, informar que celebraram acordo, nos seguintes termos:

- [OBRIGAÇÃO, VALOR, FORMA E DATAS DE PAGAMENTO];
- em caso de atraso, incidirá multa de [PERCENTUAL]% sobre o saldo devedor, com vencimento antecipado das parcelas;
- cada parte arcará com os honorários de seus advogados; as custas, se houver, serão [DIVISÃO DAS CUSTAS].

Requerem a homologação do acordo, para que produza seus efeitos como título executivo judicial (art. 515, II, do Código de Processo Civil), com a suspensão do processo até o cumprimento e, ao final, a extinção do feito com resolução do mérito.

Nestes termos, pedem deferimento.

{{assinatura}}

>> _______________________________________
>> **{{parte.nome}}** (ou seu advogado)`,
  }),
  m({
    codigo: "desistencia",
    categoria: "peticao",
    titulo: "Pedido de desistência da ação",
    descricao: "Desistência (art. 485, VIII, do CPC); depois da contestação, depende de o réu concordar.",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

Processo nº {{processo.numero}}

{{cliente.nome}}, já qualificado(a) nos autos em epígrafe, por seus advogados, com poderes especiais para tanto, vem, respeitosamente, requerer a **homologação da desistência da ação**, com a extinção do processo sem resolução do mérito, nos termos do art. 485, VIII, do Código de Processo Civil. [SE JÁ HOUVE CONTESTAÇÃO: INFORMAR A CONCORDÂNCIA DA PARTE RÉ (ART. 485, § 4º)]

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "cumprimento_sentenca",
    categoria: "peticao",
    titulo: "Cumprimento de sentença (pagar quantia)",
    descricao: "Intimação para pagar em 15 dias, sob multa e honorários de 10% (art. 523 do CPC).",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

Processo nº {{processo.numero}}

{{cliente.nome}}, já qualificado(a) nos autos em epígrafe, por seus advogados, vem, respeitosamente, requerer o

# CUMPRIMENTO DE SENTENÇA

em face de {{parte.nome}}, nos termos dos arts. 523 e seguintes do Código de Processo Civil.

A sentença transitou em julgado em [DATA], condenando a parte executada ao pagamento de [DESCREVER A CONDENAÇÃO]. O valor atualizado do débito é de [VALOR], conforme demonstrativo anexo (art. 524 do CPC).

Requer a intimação da parte executada para pagar o débito no prazo de 15 (quinze) dias, sob pena de multa de 10% (dez por cento) e de honorários advocatícios de 10% (dez por cento) (art. 523, § 1º, do CPC) e, não havendo pagamento, a penhora de bens suficientes para a satisfação do crédito.

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),

  // ---------------------------------------------------------------- recursos
  m({
    codigo: "embargos_declaracao",
    categoria: "recurso",
    titulo: "Embargos de declaração",
    descricao: "Obscuridade, contradição, omissão ou erro material (art. 1.022 do CPC); prazo de 5 dias.",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

Processo nº {{processo.numero}}

{{cliente.nome}}, já qualificado(a) nos autos em epígrafe, por seus advogados, vem, respeitosamente, no prazo do art. 1.023 do Código de Processo Civil, opor

# EMBARGOS DE DECLARAÇÃO

em face da [DECISÃO / SENTENÇA] de [DATA], pelas razões a seguir.

## I — DA [OMISSÃO / CONTRADIÇÃO / OBSCURIDADE / ERRO MATERIAL]

[APONTAR O VÍCIO, COM A PASSAGEM DA DECISÃO E O PONTO QUE DEVE SER ESCLARECIDO (ART. 1.022 DO CPC)]

## II — DO PEDIDO

Requer o conhecimento e o provimento dos embargos para que seja sanado o vício apontado, [COM EFEITOS INFRINGENTES, SE FOR O CASO].

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "apelacao",
    categoria: "recurso",
    titulo: "Apelação",
    descricao: "Interposição e razões (arts. 1.009 a 1.014 do CPC); prazo de 15 dias úteis.",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

Processo nº {{processo.numero}}

{{cliente.nome}}, já qualificado(a) nos autos em epígrafe, por seus advogados, inconformado(a) com a sentença, vem, respeitosamente, no prazo legal, interpor

# RECURSO DE APELAÇÃO

com fundamento nos arts. 1.009 e seguintes do Código de Processo Civil, requerendo a intimação da parte apelada para as contrarrazões e a remessa dos autos ao Tribunal. [COMPROVANTE DE PREPARO ANEXO / PEDIDO DE GRATUIDADE]

{{assinatura}}

[quebra de página]

# RAZÕES DE APELAÇÃO

**Apelante:** {{cliente.nome}}
**Apelado(a):** {{parte.nome}}
**Processo de origem:** {{processo.numero}} — {{processo.orgao}} da comarca de {{processo.comarca}}

Egrégio Tribunal, colenda Câmara, ínclitos julgadores:

## I — DA TEMPESTIVIDADE E DO PREPARO

[DEMONSTRAR A TEMPESTIVIDADE E O PREPARO]

## II — SÍNTESE DO PROCESSO E DA SENTENÇA

[RESUMIR]

## III — DAS RAZÕES DE REFORMA

[EXPOR OS FUNDAMENTOS DE FATO E DE DIREITO PARA A REFORMA OU ANULAÇÃO]

## IV — DO PEDIDO

Requer o conhecimento e o provimento do recurso para [REFORMAR / ANULAR] a sentença, [PEDIDO ESPECÍFICO], com a inversão dos ônus da sucumbência.

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "recurso_ordinario",
    categoria: "recurso",
    titulo: "Recurso ordinário trabalhista",
    descricao: "Recurso da sentença trabalhista (art. 895 da CLT); prazo de 8 dias úteis.",
    pedeProcesso: true,
    conteudo: `**{{processo.enderecamento}}**

Processo nº {{processo.numero}}

{{cliente.nome}}, já qualificado(a) nos autos da reclamação trabalhista em epígrafe, por seus advogados, vem, respeitosamente, no prazo de 8 (oito) dias, interpor

# RECURSO ORDINÁRIO

com fundamento no art. 895, I, da Consolidação das Leis do Trabalho, requerendo o recebimento e a remessa ao Tribunal Regional do Trabalho, após a intimação da parte recorrida para contrarrazões. [DEPÓSITO RECURSAL E CUSTAS, SE A RECORRENTE FOR A EMPRESA]

{{assinatura}}

[quebra de página]

# RAZÕES DO RECURSO ORDINÁRIO

**Recorrente:** {{cliente.nome}}
**Recorrido(a):** {{parte.nome}}

Egrégio Tribunal Regional do Trabalho, colenda Turma:

## I — DOS PRESSUPOSTOS DE ADMISSIBILIDADE

[TEMPESTIVIDADE, REPRESENTAÇÃO, PREPARO]

## II — DAS RAZÕES DE REFORMA

[PARA CADA CAPÍTULO DA SENTENÇA: O QUE FOI DECIDIDO E POR QUE DEVE SER REFORMADO]

## III — DO PEDIDO

Requer o conhecimento e o provimento do recurso para reformar a sentença, [PEDIDOS].

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),
  m({
    codigo: "agravo_instrumento",
    categoria: "recurso",
    titulo: "Agravo de instrumento",
    descricao: "Contra decisão interlocutória das hipóteses do art. 1.015 do CPC; prazo de 15 dias úteis.",
    pedeProcesso: true,
    conteudo: `# EXCELENTÍSSIMO(A) SENHOR(A) DESEMBARGADOR(A) PRESIDENTE DO [TRIBUNAL]

**Agravante:** {{cliente.qualificacao}}
**Agravado(a):** {{parte.qualificacao}}
**Processo de origem:** {{processo.numero}} — {{processo.orgao}} da comarca de {{processo.comarca}}

{{cliente.nome}}, por seus advogados ({{advogados.qualificacao}}), vem, respeitosamente, com fundamento nos arts. 1.015 e seguintes do Código de Processo Civil, interpor

# AGRAVO DE INSTRUMENTO [COM PEDIDO DE EFEITO SUSPENSIVO / TUTELA RECURSAL]

contra a decisão de [DATA], que [RESUMIR A DECISÃO AGRAVADA], pelas razões a seguir.

## I — DO CABIMENTO E DA TEMPESTIVIDADE

[INDICAR O INCISO DO ART. 1.015 E A TEMPESTIVIDADE]

## II — DAS PEÇAS QUE INSTRUEM O RECURSO

Instruem o recurso as peças obrigatórias do art. 1.017 do CPC: [LISTAR].

## III — DAS RAZÕES DO PEDIDO DE REFORMA

[EXPOR AS RAZÕES]

## IV — DO PEDIDO

Requer [A CONCESSÃO DE EFEITO SUSPENSIVO / DA TUTELA RECURSAL] e, ao final, o provimento do recurso para reformar a decisão agravada, [PEDIDO].

Os advogados das partes são: agravante — {{advogados.qualificacao}}; agravado(a) — [NOME E ENDEREÇO DO ADVOGADO DA PARTE AGRAVADA].

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),

  // ---------------------------------------------------------------- extrajudiciais
  m({
    codigo: "notificacao_extrajudicial",
    categoria: "extrajudicial",
    titulo: "Notificação extrajudicial",
    descricao: "Comunica formalmente uma exigência, com prazo para cumprimento.",
    pedeProcesso: false,
    conteudo: `# NOTIFICAÇÃO EXTRAJUDICIAL

**NOTIFICANTE:** {{cliente.qualificacao}}, por seus advogados ({{advogados.qualificacao}}).

**NOTIFICADO(A):** [NOME E QUALIFICAÇÃO DO NOTIFICADO].

Prezado(a) Senhor(a),

Pela presente, o(a) NOTIFICANTE vem, por meio de seus advogados, **NOTIFICÁ-LO(A)** a respeito de [DESCREVER O ASSUNTO E OS FATOS].

Diante disso, fica Vossa Senhoria notificado(a) para, no prazo de [NÚMERO] dias a contar do recebimento desta, [DESCREVER A PROVIDÊNCIA EXIGIDA], sob pena de serem adotadas as medidas judiciais cabíveis, com a cobrança das despesas e dos honorários advocatícios.

Eventual contato poderá ser feito com {{advogado.nome}}, {{advogado.oab}}, pelo [E-MAIL E TELEFONE DO ESCRITÓRIO].

{{assinatura}}`,
  }),
  m({
    codigo: "confissao_divida",
    categoria: "extrajudicial",
    titulo: "Termo de confissão de dívida",
    descricao: "Título executivo extrajudicial com duas testemunhas (art. 784, III, do CPC).",
    pedeProcesso: false,
    conteudo: `# INSTRUMENTO PARTICULAR DE CONFISSÃO DE DÍVIDA

**CREDOR(A):** {{cliente.qualificacao}}.

**DEVEDOR(A):** [NOME E QUALIFICAÇÃO COMPLETA DO DEVEDOR].

## CLÁUSULA PRIMEIRA — DA DÍVIDA

O(A) DEVEDOR(A) reconhece e confessa dever ao(à) CREDOR(A) a quantia líquida, certa e exigível de [VALOR E EXTENSO], originada de [ORIGEM DA DÍVIDA].

## CLÁUSULA SEGUNDA — DO PAGAMENTO

A dívida será paga em [NÚMERO] parcelas de [VALOR], vencendo-se a primeira em [DATA] e as demais no mesmo dia dos meses seguintes, por [FORMA DE PAGAMENTO].

## CLÁUSULA TERCEIRA — DO ATRASO

O atraso de qualquer parcela implicará multa de [PERCENTUAL]%, juros de mora de 1% ao mês e correção monetária, com o vencimento antecipado das parcelas restantes.

## CLÁUSULA QUARTA — DO TÍTULO EXECUTIVO

Este instrumento, assinado pelo(a) devedor(a) e por duas testemunhas, constitui título executivo extrajudicial, nos termos do art. 784, III, do Código de Processo Civil.

## CLÁUSULA QUINTA — DO FORO

Fica eleito o foro da comarca de [COMARCA] para dirimir as questões deste instrumento.

{{local_data}}

>> _______________________________________
>> **DEVEDOR(A)**
>>
>> _______________________________________
>> **{{cliente.nome}}** (credor)
>>
>> Testemunhas:
>> 1. _________________________ CPF: ______________
>> 2. _________________________ CPF: ______________`,
  }),
  m({
    codigo: "acordo_extrajudicial",
    categoria: "extrajudicial",
    titulo: "Termo de acordo extrajudicial",
    descricao: "Acordo entre as partes sem processo, com quitação e multa.",
    pedeProcesso: false,
    conteudo: `# TERMO DE ACORDO EXTRAJUDICIAL

**PRIMEIRA PARTE:** {{cliente.qualificacao}}.

**SEGUNDA PARTE:** [NOME E QUALIFICAÇÃO DA OUTRA PARTE].

As partes resolvem, de comum acordo, encerrar a questão relativa a [DESCREVER A QUESTÃO], nos termos abaixo:

## CLÁUSULA PRIMEIRA — DO OBJETO

[DESCREVER AS OBRIGAÇÕES DE CADA PARTE, VALORES, PRAZOS E FORMA]

## CLÁUSULA SEGUNDA — DO DESCUMPRIMENTO

O descumprimento de qualquer obrigação implicará multa de [PERCENTUAL OU VALOR], sem prejuízo da execução do acordo.

## CLÁUSULA TERCEIRA — DA QUITAÇÃO

Cumprido o acordo, as partes dão-se mútua, plena e geral quitação quanto ao objeto deste termo, para nada mais reclamarem.

{{local_data}}

>> _______________________________________
>> **{{cliente.nome}}**
>>
>> _______________________________________
>> **SEGUNDA PARTE**
>>
>> Testemunhas:
>> 1. _________________________ CPF: ______________
>> 2. _________________________ CPF: ______________`,
  }),
  m({
    codigo: "requerimento_administrativo",
    categoria: "extrajudicial",
    titulo: "Requerimento administrativo",
    descricao: "Pedido a órgão público (INSS, prefeitura, autarquias), com fatos e fundamentos.",
    pedeProcesso: false,
    conteudo: `# AO(À) [ÓRGÃO / AUTORIDADE DESTINATÁRIA]

**Requerente:** {{cliente.qualificacao}}, por seus advogados ({{advogados.qualificacao}}).

**Assunto:** [ASSUNTO DO REQUERIMENTO]

O(A) requerente vem, respeitosamente, apresentar o presente requerimento administrativo, pelos fatos e fundamentos a seguir.

## I — DOS FATOS

[DESCREVER]

## II — DO DIREITO

[FUNDAMENTAR]

## III — DO PEDIDO

Requer [PEDIDO], com a análise e a resposta no prazo legal, juntando os documentos anexos: [LISTAR].

Nestes termos, pede deferimento.

{{assinatura}}`,
  }),

  // ---------------------------------------------------------------- para o cliente
  m({
    codigo: "relatorio_andamento",
    categoria: "cliente",
    titulo: "Relatório de andamento ao cliente",
    descricao: "Carta ao cliente com a situação do processo e os próximos passos.",
    pedeProcesso: true,
    conteudo: `# RELATÓRIO DE ANDAMENTO PROCESSUAL

**Cliente:** {{cliente.nome}}
**Processo:** {{processo.numero}} — {{processo.titulo}}
**Juízo:** {{processo.orgao}} — {{processo.comarca}}

Prezado(a) cliente,

Informamos a seguir a situação atual do seu processo.

## SITUAÇÃO ATUAL

[RESUMIR EM LINGUAGEM SIMPLES O QUE ACONTECEU DESDE O ÚLTIMO CONTATO]

## PRÓXIMOS PASSOS

[EXPLICAR O QUE VAI ACONTECER E OS PRAZOS PREVISTOS]

## O QUE PRECISAMOS DO(A) SENHOR(A)

[DOCUMENTOS OU INFORMAÇÕES, OU "NADA NO MOMENTO"]

Permanecemos à disposição para esclarecimentos.

{{assinatura}}`,
  }),
];

const PRONTOS = new Map(MODELOS_PRONTOS.map((x) => [x.codigo, x]));

export function modeloPronto(codigo: string | null | undefined): ModeloPronto | null {
  return codigo ? (PRONTOS.get(codigo) ?? null) : null;
}
