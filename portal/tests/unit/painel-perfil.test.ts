import { describe, expect, it } from "vitest";
import { ordenarPorPerfil, perfilDoPainel } from "@/lib/painel/perfil";
import type { Permissao } from "@/lib/permissoes";

const com = (...ps: string[]) => (p: Permissao) => ps.includes(p);

describe("perfil do painel", () => {
  it("usa o papel e as permissões que a pessoa já tem", () => {
    expect(perfilDoPainel("equipe", com())).toBe("contador");
    expect(perfilDoPainel("admin", com())).toBe("contador");
    expect(perfilDoPainel("cliente_titular", com("gestao.vender"))).toBe("empresario");
    expect(perfilDoPainel("cliente_colaborador", com("gestao.vender"))).toBe("vendedor");
    expect(perfilDoPainel("cliente_colaborador", com("gestao.vender", "financeiro.ver", "financeiro.editar"))).toBe("financeiro");
    expect(perfilDoPainel("cliente_colaborador", com("escalas.gerenciar"))).toBe("rh");
    expect(perfilDoPainel("cliente_colaborador", com("financeiro.ver"))).toBe("gestor");
    expect(perfilDoPainel("cliente_colaborador", com("documentos.ver"))).toBe("geral");
  });

  it("ordena os atalhos do perfil primeiro e mantém os outros", () => {
    const opcoes = [{ id: "receita" }, { id: "documentos" }, { id: "venda" }, { id: "clientes" }, { id: "contador" }];
    expect(ordenarPorPerfil(opcoes, "vendedor").map((o) => o.id)).toEqual(["venda", "clientes", "receita", "documentos", "contador"]);
    expect(ordenarPorPerfil(opcoes, "contador").map((o) => o.id)).toEqual(["documentos", "contador", "receita", "venda", "clientes"]);
  });
});
