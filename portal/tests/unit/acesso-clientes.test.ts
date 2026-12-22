import { describe, expect, it } from "vitest";
import { resumirAcessoClientes } from "@/lib/escritorio/acesso-clientes";

const empresa = (id: string, razao_social: string, nome_fantasia: string | null = null) => ({ id, razao_social, nome_fantasia });
const cliente = (empresa_id: string, ultimo_acesso_em: string | null, ativo = true) => ({ empresa_id, perfil: { ativo, ultimo_acesso_em } });

describe("empresas com cliente usando o portal", () => {
  it("conta só quem já entrou e lista o resto em ordem, com quem foi convidado", () => {
    const r = resumirAcessoClientes(
      [empresa("1", "Zeta Ltda"), empresa("2", "Beta Ltda", "Água Boa"), empresa("3", "Gama Ltda", "  "), empresa("4", "Delta Ltda")],
      [cliente("1", "2026-12-20T10:00:00Z"), cliente("1", null), cliente("2", null), cliente("4", "2026-12-20T10:00:00Z", false)],
    );
    expect(r.total).toBe(4);
    expect(r.comAcesso).toBe(1);
    expect(r.faltam).toEqual([
      { id: "2", nome: "Água Boa", convidada: true },
      { id: "4", nome: "Delta Ltda", convidada: false },
      { id: "3", nome: "Gama Ltda", convidada: false },
    ]);
  });

  it("todas com acesso: não falta ninguém", () => {
    expect(resumirAcessoClientes([empresa("1", "Alfa")], [cliente("1", "2026-12-20T10:00:00Z"), cliente("9", null)])).toEqual({ total: 1, comAcesso: 1, faltam: [] });
  });

  it("vínculo sem perfil visível não conta como acesso", () => {
    expect(resumirAcessoClientes([empresa("1", "Alfa")], [{ empresa_id: "1", perfil: null }]).comAcesso).toBe(0);
  });
});
