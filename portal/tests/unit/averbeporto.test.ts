import { describe, expect, it } from "vitest";
import { consultarAverbacoes, entrarAverbePorto, enviarXmlAverbePorto } from "@/lib/averbacao/averbeporto";

const CHAVE = "52261211444777000161570010000000011400000017";
function servidor(respostas: (req: { corpo: URLSearchParams | FormData; headers: Record<string, string> }) => { status?: number; corpo: string; cookie?: string }) {
  const pedidos: { corpo: URLSearchParams | FormData; headers: Record<string, string> }[] = [];
  const buscar = (async (_url: string, init: RequestInit) => {
    const req = { corpo: init.body as URLSearchParams | FormData, headers: init.headers as Record<string, string> };
    pedidos.push(req);
    const r = respostas(req);
    return new Response(r.corpo, { status: r.status ?? 200, headers: r.cookie ? { "set-cookie": r.cookie } : {} });
  }) as unknown as typeof fetch;
  return { buscar, pedidos };
}

describe("AverbePorto (manual de integração da Porto Seguro)", () => {
  it("login: manda mod, comp, user e pass e guarda a sessão do cookie portal[ses]", async () => {
    const s = servidor(() => ({ corpo: '{"success":1,"C":{"id":"1","userName":"46985049000141","name":"Batatao"},"S":[]}', cookie: "portal[ses]=abc123; path=/; HttpOnly" }));
    const r = await entrarAverbePorto("usuario-api", "senha-api", { buscar: s.buscar });
    expect(r).toEqual({ sessao: "abc123", nome: "Batatao" });
    expect((s.pedidos[0].corpo as URLSearchParams).toString()).toBe("mod=login&comp=5&user=usuario-api&pass=senha-api");
    expect(s.pedidos[0].headers["User-Agent"]).toMatch(/^Mozilla\/5\.0 Sistema /);
  });

  it("login recusado, sem credencial e bloqueio por excesso de tentativas viram mensagens claras", async () => {
    const com = (corpo: string) => entrarAverbePorto("u", "s", { buscar: servidor(() => ({ corpo })).buscar });
    await expect(com('{"success":1,"logout":1}')).rejects.toThrow(/Credencial de API/);
    await expect(com('{"success":1,"error":{"code":"01","msg":"No login."}}')).rejects.toThrow(/não aceitou o acesso/);
    await expect(com('{"success":0,"error":{"code":"02","msg":"Captcha required"}}')).rejects.toThrow(/excesso de tentativas/);
    await expect(com("<html>")).rejects.toThrow(/não deu para ler/);
  });

  it("envio: multipart com o arquivo e a sessão; lê processado, duplicado, rejeitado e negado", async () => {
    const s = servidor(() => ({ corpo: '{"success":1,"S":{"P":1,"D":0,"R":0,"N":0},"prot":"1234567890123"}' }));
    const r = await enviarXmlAverbePorto("abc123", "<cteProc/>", "CTe.xml", { buscar: s.buscar });
    expect(r).toEqual({ situacao: "processado", protocolo: "1234567890123" });
    const f = s.pedidos[0].corpo as FormData;
    expect([f.get("mod"), f.get("comp"), f.get("path"), f.get("v")]).toEqual(["Upload", "5", "eguarda/php/", "2"]);
    expect((f.get("file") as File).name).toBe("CTe.xml");
    expect(s.pedidos[0].headers.Cookie).toBe("portal[ses]=abc123");
    const com = (corpo: string) => enviarXmlAverbePorto("abc123", "<x/>", "a.xml", { buscar: servidor(() => ({ corpo })).buscar });
    expect(await com('{"success":1,"S":[{"P":0,"D":1,"R":0,"N":0}],"prot":["99"]}')).toEqual({ situacao: "duplicado", protocolo: "99" });
    expect(await com('{"success":1,"S":{"P":0,"D":0,"R":1,"N":0},"error":[{"code":10,"msg":"XML de outro CNPJ"}]}')).toEqual({ situacao: "rejeitado", motivo: "XML de outro CNPJ" });
    expect(await com('{"success":1,"S":{"P":0,"D":0,"R":0,"N":1}}')).toEqual({ situacao: "negado", motivo: "sem detalhes" });
  });

  it("consulta o Número de Averbação ANTT pela chave", async () => {
    const s = servidor(() => ({ corpo: `{"success":1,"S":[{"chave":"${CHAVE}","protocolo":"1234567890123456789012345678901234567890"}]}` }));
    const m = await consultarAverbacoes("abc123", [CHAVE], { buscar: s.buscar });
    expect(m.get(CHAVE)).toBe("1234567890123456789012345678901234567890");
    expect((s.pedidos[0].corpo as URLSearchParams).toString()).toBe(`comp=5&mod=Protocolo&path=atwe%2Fphp%2F&chave%5B%5D=${CHAVE}`);
  });
});
