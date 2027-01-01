import { describe, expect, it } from "vitest";
import { calcularDomestica } from "../src/lib/trabalhista/domestica";

const v = (l: { id: string; valor: number }[], id: string) => l.find((x) => x.id === id)?.valor ?? 0;

describe("empregada doméstica: salário e DAE", () => {
  it("R$ 1.743: encargos de 20% e guia com o INSS da empregada", () => {
    const r = calcularDomestica({ salario: 1743 });
    expect(v(r.guia, "patronal")).toBe(139.44);
    expect(v(r.guia, "gilrat")).toBe(13.94);
    expect(v(r.guia, "fgts")).toBe(139.44);
    expect(v(r.guia, "indenizacao")).toBe(55.78);
    expect(r.encargosPatrao).toBe(348.6);
    const inss = v(r.guia, "inss-empregada");
    expect(inss).toBe(v(r.descontos, "inss"));
    expect(r.totalGuia).toBe(Math.round((348.6 + inss) * 100) / 100);
    expect(r.liquido).toBe(Math.round((1743 - inss) * 100) / 100);
    expect(r.custoTotal).toBe(2091.6);
    expect(r.guia.find((l) => l.id === "irrf")).toBeUndefined();
  });
  it("vale-transporte: patrão paga o que passa de 6%", () => {
    const r = calcularDomestica({ salario: 2000, valeTransporte: true, custoVT: 300 });
    expect(v(r.descontos, "vt")).toBe(120);
    expect(r.vtPatrao).toBe(180);
    expect(r.custoTotal).toBe(2000 + 400 + 180);
  });
  it("salário alto: IR retido entra na guia", () => {
    const r = calcularDomestica({ salario: 7000 });
    expect(v(r.guia, "irrf")).toBeGreaterThan(0);
  });
});
