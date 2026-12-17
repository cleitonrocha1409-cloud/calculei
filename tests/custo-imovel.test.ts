import { describe, expect, it } from "vitest";
import { calcularCustoImovel, cronograma, itbi, mipDaIdade, taxaMensal, type EntradaCustoImovel } from "../src/lib/financeiro/custo-imovel";

const base: EntradaCustoImovel = {
  valorImovel: 500_000,
  entrada: 100_000,
  fgts: 30_000,
  prazoMeses: 360,
  jurosAnual: 0.1119,
  trMensal: 0,
  idade: 35,
  rendaFamiliar: 20_000,
  tarifaMensal: 25,
  cidade: "sp",
  aliquotaITBI: 0.03,
  registroPct: 0.01,
  primeiroImovelSFH: true,
  avaliacao: 3100,
  certidoes: 300,
  mudanca: 0,
  naPlanta: false,
  mesesObra: 24,
  obraFeita: 0,
  curvaObra: "linear",
  condominio: 600,
  iptuAnual: 1200,
};

describe("custo total do financiamento imobiliário", () => {
  it("ITBI de São Paulo: 0,5% sobre até R$ 120.968 financiados, 3% sobre o resto (imóvel até R$ 725.808)", () => {
    expect(itbi({ valorImovel: 700_000, cidade: "sp", aliquotaITBI: 0 }, 200_000).valor).toBe(17975.8);
    expect(itbi({ valorImovel: 800_000, cidade: "sp", aliquotaITBI: 0 }, 400_000).valor).toBe(24000);
    expect(itbi({ valorImovel: 300_000, cidade: "outra", aliquotaITBI: 0.02 }, 200_000).valor).toBe(6000);
  });

  it("SAC: amortização constante, juros pela taxa mensal equivalente, MIP pela idade e DFI pelo valor do imóvel", () => {
    const c = cronograma(400_000, base, "sac");
    const i = taxaMensal(0.1119);
    expect(c.meses[0].amortizacao).toBeCloseTo(400_000 / 360, 2);
    expect(c.meses[0].juros).toBeCloseTo(400_000 * i, 2);
    const seguros = 400_000 * mipDaIdade(35) + 500_000 * 0.00004684;
    expect(c.meses[0].seguros).toBeCloseTo(seguros, 1);
    expect(c.totalAmortizado).toBeCloseTo(400_000, 0);
    expect(c.meses[359].saldo).toBeCloseTo(0, 2);
  });

  it("Price sem TR: amortização + juros constantes", () => {
    const c = cronograma(400_000, { ...base, segurosInformados: 100 }, "price");
    const p1 = c.meses[0].amortizacao + c.meses[0].juros;
    const p300 = c.meses[299].amortizacao + c.meses[299].juros;
    expect(p300).toBeCloseTo(p1, 0);
    expect(c.totalJuros).toBeGreaterThan(cronograma(400_000, { ...base, segurosInformados: 100 }, "sac").totalJuros);
  });

  it("o CET fica acima da taxa de juros, por causa de seguros, tarifa e avaliação", () => {
    const r = calcularCustoImovel(base);
    expect(r.sac.cet).toBeGreaterThan(0.1119);
    expect(r.sac.cet).toBeLessThan(0.14);
  });

  it("soma o que sai na assinatura e separa o FGTS", () => {
    const r = calcularCustoImovel(base);
    const itbiSP = 120_968 * 0.005 + (500_000 - 120_968) * 0.03;
    expect(r.totalCustosEntrada).toBeCloseTo(itbiSP + 2500 + 3100 + 300, 2);
    expect(r.doBolso).toBeCloseTo(100_000 + r.totalCustosEntrada - 30_000, 2);
    expect(r.custoTotalSac).toBeCloseTo(100_000 + r.totalCustosEntrada + r.sac.totalPago, 2);
  });

  it("na planta, soma os juros de obra", () => {
    const r = calcularCustoImovel({ ...base, naPlanta: true, mesesObra: 24 });
    expect(r.obra!.total).toBeGreaterThan(0);
    expect(r.custoTotalSac).toBeCloseTo(100_000 + r.totalCustosEntrada + r.obra!.total + r.sac.totalPago, 2);
  });

  it("avisa cota acima de 80%, renda insuficiente e idade + prazo acima do limite", () => {
    const r = calcularCustoImovel({ ...base, entrada: 50_000, rendaFamiliar: 8_000, idade: 60 });
    expect(r.alertas.join(" ")).toMatch(/80%/);
    expect(r.alertas.join(" ")).toMatch(/30%/);
    expect(r.alertas.join(" ")).toMatch(/80 anos e 6 meses/);
  });
});
