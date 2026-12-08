import { describe, expect, it } from "vitest";
import { AJUDA } from "../app/src/ajuda";
import { PLANOS } from "../app/src/dados";

const texto = (id: string) => AJUDA.flatMap((t) => t.perguntas).find((q) => q.id === id)!.r.join(" ");

describe("perguntas frequentes", () => {
  it("ids únicos (são usados como âncoras)", () => {
    const ids = [...AJUDA.map((t) => t.id), ...AJUDA.flatMap((t) => t.perguntas.map((q) => q.id))];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("preços e limites batem com os planos do sistema", () => {
    const r = texto("precos");
    expect(r).toContain(`R$ ${PLANOS.essencial.preco} por mês, até ${PLANOS.essencial.limite} funcionários`);
    expect(r).toContain(`R$ ${PLANOS.profissional.preco} por mês, até ${PLANOS.profissional.limite} funcionários`);
    expect(r).toContain(`R$ ${PLANOS.negocio.preco} por mês até ${PLANOS.negocio.incluidos} funcionários e R$ ${PLANOS.negocio.extra}`);
    expect(texto("teste")).toContain(`até ${PLANOS.teste.limite} funcionários`);
  });
});
