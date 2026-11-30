import { describe, expect, it } from "vitest";
import { emissaoDoToken, sessaoParada, LIMITE_SEM_USO_SEGUNDOS } from "@/lib/auth/ociosidade";

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");
const token = (iat: number) => `${b64('{"alg":"HS256"}')}.${b64(JSON.stringify({ sub: "x", iat, exp: iat + 3600 }))}.assinatura`;
const sessao = (iat: number) => JSON.stringify({ access_token: token(iat), refresh_token: "r", expires_at: iat + 3600 });

describe("emissaoDoToken", () => {
  it("lê o iat do cookie inteiro em base64", () => {
    expect(emissaoDoToken([{ name: "sb-abc-auth-token", value: `base64-${b64(sessao(1_700_000_000))}` }])).toBe(1_700_000_000);
  });

  it("junta os pedaços do cookie na ordem", () => {
    const valor = `base64-${b64(sessao(1_700_000_123))}`;
    const meio = Math.floor(valor.length / 2);
    const cookies = [
      { name: "sb-abc-auth-token.1", value: valor.slice(meio) },
      { name: "sb-abc-auth-token.0", value: valor.slice(0, meio) },
      { name: "sb-abc-auth-token-code-verifier", value: "ignorar" },
      { name: "portal_aberto", value: "1" },
    ];
    expect(emissaoDoToken(cookies)).toBe(1_700_000_123);
  });

  it("aceita o formato antigo (JSON sem base64)", () => {
    expect(emissaoDoToken([{ name: "sb-127-auth-token", value: sessao(1_700_000_999) }])).toBe(1_700_000_999);
  });

  it("sem cookie ou com conteúdo estragado, devolve nulo (não encerra por engano)", () => {
    expect(emissaoDoToken([])).toBeNull();
    expect(emissaoDoToken([{ name: "sb-abc-auth-token", value: "base64-@@@" }])).toBeNull();
    expect(emissaoDoToken([{ name: "sb-abc-auth-token", value: `base64-${b64('{"access_token":"sem.pontos"}')}` }])).toBeNull();
  });
});

describe("sessaoParada", () => {
  const agora = 1_800_000_000_000;
  it("mais de 8 horas sem uso: parada", () => {
    expect(sessaoParada(agora / 1000 - LIMITE_SEM_USO_SEGUNDOS - 60, agora)).toBe(true);
  });
  it("usada há pouco: não está parada", () => {
    expect(sessaoParada(agora / 1000 - 3600, agora)).toBe(false);
  });
  it("sem informação: não encerra", () => {
    expect(sessaoParada(null, agora)).toBe(false);
  });
});
