import { describe, expect, it } from "vitest";
import { calcularFolgas2027, datasDoDia } from "../src/lib/jornada/folgas-2027";
import { calcularMargem, comDesconto } from "../src/lib/financeiro/margem";

describe("folgas em 2027 com o fim da 6x1", () => {
  it("6x1 de 44h: 52 folgas, 109 horas a menos e hora 4,76% maior", () => {
    const r = calcularFolgas2027({ escala: "6x1", jornada: 44, salario: 2310 });
    expect(r.diasLivres).toBe(52);
    expect(r.horasAMenos).toBe(109); // 2h × 349/7 + 4h × 16/7 = 108,86
    expect(r.aumentoHora).toBeCloseTo(44 / 42 - 1, 10);
    expect(r.aumentoHoraFim).toBeCloseTo(0.1, 10);
    expect(r.hora).toEqual({ antes: 10.5, em2027: 11, fim: 11.55 });
    expect(r.extra50).toEqual({ antes: 15.75, em2027: 16.5, fim: 17.33 });
  });
  it("folga no sábado: 52 sábados, 3 já são feriados", () => {
    const r = calcularFolgas2027({ escala: "6x1", jornada: 44, diaNovaFolga: 6 });
    expect(r.folgasSemanais).toBe(52);
    expect(r.feriadosNaFolga.map((f) => f.data)).toEqual(["2027-05-01", "2027-11-20", "2027-12-25"]);
    expect(r.diasLivres).toBe(49);
    expect(r.hora).toBeUndefined();
  });
  it("2027 começa e termina na sexta: 53 sextas e 365 dias no total", () => {
    expect(datasDoDia(5)).toHaveLength(53);
    expect([0, 1, 2, 3, 4, 5, 6].reduce((s, d) => s + datasDoDia(d).length, 0)).toBe(365);
    const r = calcularFolgas2027({ escala: "6x1", jornada: 44, diaNovaFolga: 5 });
    expect(r.feriadosNaFolga.map((f) => f.data)).toEqual(["2027-01-01", "2027-03-26"]);
    expect(r.diasLivres).toBe(51);
  });
  it("5x2 de 44h ganha horas, não dias; 6x1 de 36h ganha dias, não horas", () => {
    const a = calcularFolgas2027({ escala: "5x2", jornada: 44 });
    expect([a.diasLivres, a.horasAMenos]).toEqual([0, 109]);
    const b = calcularFolgas2027({ escala: "6x1", jornada: 36, salario: 1800 });
    expect([b.diasLivres, b.horasAMenos, b.aumentoHora]).toEqual([52, 0, 0]);
    expect(b.hora!.em2027).toBe(b.hora!.antes);
  });
  it("recusa jornada fora de 10 a 44 horas", () => {
    expect(() => calcularFolgas2027({ escala: "6x1", jornada: 48 })).toThrow();
  });
});

describe("margem de lucro", () => {
  it("custo 50, preço 80: margem 37,5% e markup 60%", () => {
    const r = calcularMargem({ modo: "analisar", custo: 50, preco: 80 });
    expect(r.lucro).toBe(30);
    expect(r.margem).toBeCloseTo(0.375, 10);
    expect(r.markup).toBeCloseTo(0.6, 10);
    expect(r.multiplicador).toBeCloseTo(1.6, 10);
    expect(r.descontoMaximo).toBeCloseTo(0.375, 10);
  });
  it("com 10% de taxas: lucro 22, margem 27,5%", () => {
    const r = calcularMargem({ modo: "analisar", custo: 50, preco: 80, taxas: 0.1, fixas: 2200 });
    expect([r.valorTaxas, r.lucro]).toEqual([8, 22]);
    expect(r.margem).toBeCloseTo(0.275, 10);
    expect(r.equilibrio).toBe(100);
  });
  it("preço para margem de 30% com 10% de taxas: 50 ÷ 0,6 = 83,33", () => {
    const r = calcularMargem({ modo: "preco", custo: 50, margem: 0.3, taxas: 0.1 });
    expect(r.preco).toBe(83.33);
    expect(r.lucro).toBe(25);
    expect(r.margem).toBeCloseTo(0.3, 3);
  });
  it("prejuízo aparece negativo, sem desconto possível nem ponto de equilíbrio", () => {
    const r = calcularMargem({ modo: "analisar", custo: 50, preco: 52, taxas: 0.1, fixas: 1000 });
    expect(r.lucro).toBe(-3.2);
    expect(r.descontoMaximo).toBe(0);
    expect(r.equilibrio).toBeUndefined();
  });
  it("desconto de 10% derruba a margem de 37,5% para 30,6%", () => {
    const d = comDesconto(calcularMargem({ modo: "analisar", custo: 50, preco: 80 }), 0.1);
    expect([d.preco, d.lucro]).toEqual([72, 22]);
    expect(d.margem).toBeCloseTo(0.3056, 4);
  });
  it("margem + taxas de 100% não tem preço possível", () => {
    expect(() => calcularMargem({ modo: "preco", custo: 50, margem: 0.9, taxas: 0.1 })).toThrow();
    expect(() => calcularMargem({ modo: "preco", custo: 50, margem: 1.2 })).toThrow(/markup/);
  });
});
