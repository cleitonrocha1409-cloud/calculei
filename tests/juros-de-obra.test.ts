import { describe, expect, it } from "vitest";
import { calcularJurosObra, liberadoNoMes } from "../src/lib/financeiro/juros-de-obra";

const base = {
  valorFinanciado: 200_000,
  jurosAnual: 0.105,
  mesesObra: 24,
  liberadoInicial: 0,
  curva: "linear" as const,
  trMensal: 0.0015,
  seguros: 0,
  tarifa: 25,
  mesesAtraso: 0,
};

describe("juros de obra", () => {
  it("segue a fórmula da cartilha da Caixa: TR sobre o saldo liberado, juros nominais ÷ 12 sobre saldo + TR", () => {
    const r = calcularJurosObra(base);
    expect(r.meses[0]).toMatchObject({ saldo: 8333.33, atualizacao: 12.5, juros: 73.03, total: 110.53 });
    expect(r.meses[23]).toMatchObject({ saldo: 200000, atualizacao: 300, juros: 1752.63, total: 2077.63 });
    expect(r.ultima).toBe(2077.63);
    expect(r.meses).toHaveLength(24);
  });

  it("parte já executada na assinatura entra desde o 1º mês", () => {
    expect(liberadoNoMes(0, 24, 0.3, "linear")).toBeCloseTo(0.3);
    const r = calcularJurosObra({ ...base, liberadoInicial: 0.3 });
    expect(r.meses[0].saldo).toBeCloseTo(200000 * (0.3 + 0.7 / 24), 1);
  });

  it("curva em S libera menos no começo e chega a 100% no último mês", () => {
    expect(liberadoNoMes(3, 24, 0, "s")).toBeLessThan(liberadoNoMes(3, 24, 0, "linear"));
    expect(liberadoNoMes(24, 24, 0, "s")).toBe(1);
    expect(liberadoNoMes(12, 24, 0, "s")).toBeCloseTo(0.5);
  });

  it("atraso na entrega mantém o encargo cheio e é somado à parte", () => {
    const r = calcularJurosObra({ ...base, mesesAtraso: 6 });
    expect(r.meses).toHaveLength(30);
    expect(r.custoAtraso).toBeCloseTo(6 * 2077.63, 2);
    expect(r.total).toBeCloseTo(calcularJurosObra(base).total + r.custoAtraso, 2);
  });

  it("sem TR (taxa prefixada), só juros + tarifa", () => {
    const r = calcularJurosObra({ ...base, trMensal: 0 });
    expect(r.totalAtualizacao).toBe(0);
    expect(r.meses[23].juros).toBe(1750);
  });

  it("valida as entradas", () => {
    expect(() => calcularJurosObra({ ...base, valorFinanciado: 0 })).toThrow();
    expect(() => calcularJurosObra({ ...base, mesesObra: 0 })).toThrow();
    expect(() => calcularJurosObra({ ...base, liberadoInicial: 1.2 })).toThrow();
  });
});

import { conferirJurosObra, encargoDoMes } from "../src/lib/financeiro/juros-de-obra";

describe("conferir juros de obra já cobrados", () => {
  const taxa = 0.105;
  const certo = encargoDoMes(80_000, 0.0015, taxa, 25).total; // 80.000 liberados
  it("valor cobrado igual ao da regra confere e a TR implícita volta a TR usada", () => {
    const r = conferirJurosObra({ jurosAnual: taxa, trPadrao: 0.0015, outros: 25, linhas: [{ mes: "2026-10", liberado: 80_000, cobrado: certo }] });
    expect(r.linhas[0].situacao).toBe("confere");
    expect(r.linhas[0].trImplicita).toBeCloseTo(0.0015, 5);
    expect(r.diferenca).toBe(0);
  });
  it("cobrança acima da regra aparece como divergente, com a diferença", () => {
    const r = conferirJurosObra({ jurosAnual: taxa, trPadrao: 0.0015, outros: 25, linhas: [{ mes: "2026-11", liberado: 80_000, cobrado: certo + 50 }, { mes: "2026-10", liberado: 70_000 }] });
    expect(r.linhas.map((l) => l.mes)).toEqual(["2026-10", "2026-11"]);
    expect(r.linhas[1]).toMatchObject({ situacao: "acima", diferenca: 50 });
    expect(r.linhas[0].situacao).toBe("sem-valor");
    expect(r.divergentes).toBe(1);
    expect(r.totalCobrado).toBeCloseTo(certo + 50, 2);
  });
  it("TR do mês informada na linha prevalece sobre a padrão", () => {
    const r = conferirJurosObra({ jurosAnual: taxa, trPadrao: 0.0015, outros: 0, linhas: [{ mes: "2026-10", liberado: 100_000, tr: 0 }] });
    expect(r.linhas[0]).toMatchObject({ atualizacao: 0, juros: 875 });
  });
});
