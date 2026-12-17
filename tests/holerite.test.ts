import { describe, expect, it } from "vitest";
import { calcularHolerite, diasDoMes, feriadosNacionais } from "../src/lib/trabalhista/holerite";

const linha = (r: ReturnType<typeof calcularHolerite>, cod: string) => r.linhas.find((l) => l.codigo === cod);

describe("calendário da folha", () => {
  it("feriados nacionais de 2026 incluem a Sexta-feira Santa (3/4) e não o Carnaval", () => {
    const f = feriadosNacionais(2026);
    expect(f).toContain("2026-04-03");
    expect(f).toContain("2026-11-20");
    expect(f).not.toContain("2026-02-17");
  });
  it("novembro de 2026: 23 dias úteis e 7 de descanso, no 6x1 e no 5x2 (sábado compensado é dia útil)", () => {
    expect(diasDoMes("2026-11", "6x1")).toEqual({ uteis: 23, descanso: 7, total: 30 });
    expect(diasDoMes("2026-11", "5x2")).toEqual({ uteis: 23, descanso: 7, total: 30 });
  });
  it("a partir de 16/12/2026 o sábado é repouso remunerado (EC 141): dezembro e janeiro", () => {
    // Dez/2026: domingos 6, 13, 20, 27; sábados depois de 16/12: 19 e 26; feriado 25/12 → 7 repousos, 24 úteis.
    expect(diasDoMes("2026-12", "5x2")).toEqual({ uteis: 24, descanso: 7, total: 31 });
    // Jan/2027: 5 sábados, 5 domingos, 1º/01 (sexta) → 11 repousos, 20 úteis.
    expect(diasDoMes("2027-01", "6x1")).toEqual({ uteis: 20, descanso: 11, total: 31 });
  });
  it("divisor pela competência: 220 até nov/2026, 210 em dez/2026 e 2027, 200 em dez/2027", () => {
    const vh = (c: string) => calcularHolerite({ competencia: c, salarioBase: 2100, jornadaSemanal: 44, escala: "5x2", horasExtras50: 10 }).linhas.find((l) => l.codigo === "010")!.vencimento!;
    expect(vh("2026-11")).toBeCloseTo((2100 / 220) * 1.5 * 10, 2);
    expect(vh("2026-12")).toBeCloseTo((2100 / 210) * 1.5 * 10, 2);
    expect(vh("2027-06")).toBeCloseTo((2100 / 210) * 1.5 * 10, 2);
    expect(vh("2027-12")).toBeCloseTo((2100 / 200) * 1.5 * 10, 2);
    // Contrato de 40h já usa 200 em qualquer competência.
    const v40 = calcularHolerite({ competencia: "2026-11", salarioBase: 2000, jornadaSemanal: 40, escala: "5x2", horasExtras50: 10 }).linhas.find((l) => l.codigo === "010")!.vencimento!;
    expect(v40).toBeCloseTo(150, 2);
  });
});

describe("holerite", () => {
  it("salário de R$ 3.000 com 10 horas extras de 50% em novembro/2026 (44h, 6x1)", () => {
    const r = calcularHolerite({ competencia: "2026-11", salarioBase: 3000, jornadaSemanal: 44, escala: "6x1", horasExtras50: 10 });
    expect(linha(r, "010")!.vencimento).toBe(204.55);
    expect(linha(r, "021")!.vencimento).toBe(62.25);
    expect(r.baseINSS).toBe(3266.8);
    expect(r.inss).toBe(280.62);
    expect(r.irrf).toBe(0);
    expect(r.fgts).toBe(261.34);
    expect(r.liquido).toBe(2986.18);
  });
  it("na jornada de 40 horas o divisor cai para 200 e a hora extra sobe", () => {
    const r = calcularHolerite({ competencia: "2026-12", salarioBase: 3000, jornadaSemanal: 40, escala: "5x2", horasExtras50: 10 });
    expect(r.valorHora).toBe(15);
    expect(linha(r, "010")!.vencimento).toBe(225);
  });
  it("faltas e DSR perdido reduzem a base; vale-transporte desconta até 6%", () => {
    const r = calcularHolerite({ competencia: "2026-11", salarioBase: 3000, jornadaSemanal: 44, escala: "6x1", faltas: 1, dsrDescontados: 1, valeTransporte: 400 });
    expect(linha(r, "101")!.desconto).toBe(100);
    expect(linha(r, "102")!.desconto).toBe(100);
    expect(r.baseINSS).toBe(2800);
    expect(linha(r, "210")!.desconto).toBe(180);
  });
  it("salário-família para quem ganha até R$ 1.980,38; sai da base do INSS", () => {
    const r = calcularHolerite({ competencia: "2026-11", salarioBase: 1800, jornadaSemanal: 44, escala: "6x1", filhosSalarioFamilia: 2 });
    expect(linha(r, "040")!.vencimento).toBe(135.08);
    expect(r.baseINSS).toBe(1800);
  });
  it("salário de R$ 9.000 com dependente paga IR pela tabela, sem redução", () => {
    const r = calcularHolerite({ competencia: "2026-11", salarioBase: 9000, jornadaSemanal: 44, escala: "6x1", dependentesIR: 1 });
    expect(r.inss).toBe(988.09);
    // base = 9000 − 988,09 − 189,59 = 7822,32 → 27,5% − 908,73 = 1242,41
    expect(r.irrf).toBe(1242.41);
    expect(r.faixaIRRF).toBe("27,5%");
  });
  it("periculosidade entra na base da hora extra", () => {
    const r = calcularHolerite({ competencia: "2026-11", salarioBase: 2200, jornadaSemanal: 44, escala: "6x1", periculosidade: true, horasExtras50: 10 });
    expect(linha(r, "005")!.vencimento).toBe(660);
    expect(r.valorHora).toBe(13);
    expect(linha(r, "010")!.vencimento).toBe(195);
  });
});
