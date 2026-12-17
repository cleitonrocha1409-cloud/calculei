import { describe, expect, it } from "vitest";
import { planoQueLibera, recursos } from "../app/src/dados";
import { encargosDaEmpresa, simularTransicao } from "../app/src/simulador6x1";

const simples = { regime: "simples", rat: null, fap: null, terceiros: null, acordo_42h: 0 };
const f = (id: string, o: Partial<{ salario: number | null; jornada_semanal: number; escala: string; tipo_salario: string }> = {}) => ({
  id,
  nome: `Pessoa ${id}`,
  cargo: null,
  tipo_salario: "mensal",
  jornada_semanal: 44,
  escala: "6x1",
  salario: 2200,
  ...o,
});

describe("recursos por plano", () => {
  it("separa as ferramentas", () => {
    expect(recursos({ plano: "essencial" })).toMatchObject({ acessos: 2, exportarFolha: false, historico: false, simulador6x1: false });
    expect(recursos({ plano: "profissional" })).toMatchObject({ acessos: 5, exportarFolha: true, historico: false });
    expect(recursos({ plano: "negocio" }).simulador6x1).toBe(true);
    expect(recursos({ plano: "teste", situacao: "teste" }).historico).toBe(true);
    expect(recursos({ plano: "teste", situacao: "expirada" }).historico).toBe(false);
    expect(planoQueLibera("exportarFolha")).toBe("profissional");
    expect(planoQueLibera("simulador6x1")).toBe("negocio");
  });
});

describe("simulador da transição da 6x1", () => {
  it("encargos do Simples: FGTS e provisões", () => {
    expect(encargosDaEmpresa(simples)).toBeCloseTo((1 + 1 / 12 + 4 / 36) * 1.08 - 1, 6);
  });

  it("sem acordo coletivo, 42h na transição (liminar do STF) e 40h no fim", () => {
    const r = simularTransicao(simples, [f("1")]);
    expect(r.linhas[0]).toMatchObject({ jornada2026: 42, jornada2027: 40, valorHoraHoje: 10, valorHora2027: 11 });
    expect(r.linhas[0].horasMes2027).toBeCloseTo((4 * 52) / 12, 1);
    expect(r.transicao.afetados).toBe(1);
    expect(r.linhas[0].avisos.join(" ")).toContain("2 folgas");
  });

  it("com acordo, 42h na transição e 40h no fim", () => {
    const r = simularTransicao({ ...simples, acordo_42h: 1 }, [f("1"), f("2", { jornada_semanal: 40, escala: "5x2" })]);
    expect(r.linhas[0]).toMatchObject({ jornada2026: 42, jornada2027: 40 });
    expect(r.transicao.afetados).toBe(1);
    expect(r.final.afetados).toBe(1);
    expect(r.linhas[1].horaExtra2027).toBe(0);
  });

  it("conta contratações pelas horas que faltam", () => {
    const r = simularTransicao(simples, Array.from({ length: 12 }, (_, i) => f(String(i))));
    // 12 pessoas × 4h = 48h por semana: 1,2 pessoa de 40h → 2 contratações
    expect(r.final.pessoasEquivalentes).toBeCloseTo(1.2, 6);
    expect(r.final.contratacoes).toBe(2);
    expect(r.final.horaExtraMes).toBeGreaterThan(0);
  });

  it("deixa de fora quem não tem salário e avisa", () => {
    const r = simularTransicao(simples, [f("1", { salario: null })]);
    expect(r.semSalario).toBe(1);
    expect(r.final.afetados).toBe(0);
    expect(r.avisos[0]).toContain("sem salário");
  });
});
