/**
 * Formato do texto dos documentos do escritório de advocacia (o mesmo para a
 * pré-visualização, o PDF e o Word). Simples de digitar no editor:
 *
 *   # TÍTULO                 título centralizado, em negrito
 *   ## I — DOS FATOS         subtítulo em negrito
 *   >> texto                 linha centralizada (local e data, assinaturas)
 *   - texto                  item de lista
 *   **texto**                negrito no meio da frase
 *   [quebra de página]       começa uma página nova
 *
 * Linha em branco separa parágrafos; os parágrafos comuns saem justificados,
 * com recuo na primeira linha. Trechos entre colchetes em MAIÚSCULAS
 * ("[DESCREVER OS FATOS]", "[PREENCHER: CPF]") são pendências a completar.
 */

export interface Trecho {
  texto: string;
  negrito: boolean;
}

export type Bloco =
  | { tipo: "titulo"; trechos: Trecho[] }
  | { tipo: "subtitulo"; trechos: Trecho[] }
  | { tipo: "centro"; linhas: Trecho[][] }
  | { tipo: "item"; trechos: Trecho[] }
  | { tipo: "paragrafo"; linhas: Trecho[][] }
  | { tipo: "quebra" };

/** "Texto com **negrito** aqui" → trechos com e sem negrito. */
export function trechos(linha: string): Trecho[] {
  const saida: Trecho[] = [];
  const partes = linha.split("**");
  partes.forEach((texto, i) => {
    if (texto) saida.push({ texto, negrito: i % 2 === 1 });
  });
  // "**" sem par: o resto da linha não fica em negrito por engano
  if (partes.length % 2 === 0 && saida.length) saida[saida.length - 1] = { ...saida[saida.length - 1], negrito: false };
  return saida.length ? saida : [{ texto: "", negrito: false }];
}

const QUEBRA = /^\[\s*quebra de p[aá]gina\s*\]$/i;

/** Lê o texto do documento em blocos. */
export function lerDocumento(texto: string): Bloco[] {
  const blocos: Bloco[] = [];
  let atual: Bloco | null = null;
  const fechar = () => {
    if (atual) blocos.push(atual);
    atual = null;
  };
  for (const bruta of texto.replace(/\r\n?/g, "\n").split("\n")) {
    const linha = bruta.replace(/\s+$/, "");
    const limpa = linha.trim();
    if (!limpa) {
      fechar();
      continue;
    }
    if (QUEBRA.test(limpa)) {
      fechar();
      blocos.push({ tipo: "quebra" });
      continue;
    }
    if (limpa.startsWith("## ")) {
      fechar();
      blocos.push({ tipo: "subtitulo", trechos: trechos(limpa.slice(3).trim()) });
      continue;
    }
    if (limpa.startsWith("# ")) {
      fechar();
      blocos.push({ tipo: "titulo", trechos: trechos(limpa.slice(2).trim()) });
      continue;
    }
    if (limpa.startsWith(">>")) {
      const conteudo = trechos(limpa.slice(2).trim());
      const a = atual as Bloco | null;
      if (a?.tipo === "centro") a.linhas.push(conteudo);
      else {
        fechar();
        atual = { tipo: "centro", linhas: [conteudo] };
      }
      continue;
    }
    if (limpa.startsWith("- ")) {
      fechar();
      blocos.push({ tipo: "item", trechos: trechos(limpa.slice(2).trim()) });
      continue;
    }
    const a = atual as Bloco | null;
    if (a?.tipo === "paragrafo") a.linhas.push(trechos(limpa));
    else {
      fechar();
      atual = { tipo: "paragrafo", linhas: [trechos(limpa)] };
    }
  }
  fechar();
  return blocos;
}

/** Pendências do texto: trechos entre colchetes em maiúsculas ("[DESCREVER OS FATOS]", "[PREENCHER: CPF do cliente]"). */
export function pendencias(texto: string): string[] {
  const achadas = new Set<string>();
  for (const m of texto.matchAll(/\[([^\]\n]{3,120})\]/g)) {
    const dentro = m[1].trim();
    if (/^quebra de p[aá]gina$/i.test(dentro)) continue;
    if (/^PREENCHER:/.test(dentro) || dentro === dentro.toLocaleUpperCase("pt-BR")) achadas.add(`[${dentro}]`);
  }
  return [...achadas];
}

/** Separa um texto em pedaços comuns e pendências, para destacar as pendências na pré-visualização. */
export function marcarPendencias(texto: string): { texto: string; pendencia: boolean }[] {
  const saida: { texto: string; pendencia: boolean }[] = [];
  let ultimo = 0;
  for (const m of texto.matchAll(/\[([^\]\n]{3,120})\]/g)) {
    const dentro = m[1].trim();
    const ehPendencia = !/^quebra de p[aá]gina$/i.test(dentro) && (/^PREENCHER:/.test(dentro) || dentro === dentro.toLocaleUpperCase("pt-BR"));
    if (!ehPendencia) continue;
    const i = m.index ?? 0;
    if (i > ultimo) saida.push({ texto: texto.slice(ultimo, i), pendencia: false });
    saida.push({ texto: m[0], pendencia: true });
    ultimo = i + m[0].length;
  }
  if (ultimo < texto.length) saida.push({ texto: texto.slice(ultimo), pendencia: false });
  return saida;
}
