import { describe, expect, it } from "vitest";
import { type FuncionarioFolha, ativoNaCompetencia, calcularItem, calcularItem13, diasNoMes, reciboSocio, resumirFolha } from "../app/src/folha";

const base: FuncionarioFolha = {
  id: "f1",
  nome: "Maria",
  cargo: "Padeira",
  admissao: "2025-03-10",
  desligamento: null,
  tipo_salario: "mensal",
  jornada_semanal: 44,
  escala: "6x1",
  dependentes_ir: 0,
  filhos_salario_familia: 0,
  vale_transporte: 0,
  adiantamento_pct: 0,
  insalubridade: 0,
  periculosidade: 0,
  salario: 2400,
};

describe("dias do mês comercial", () => {
  it("mês cheio", () => expect(diasNoMes("2025-01-01", null, "2026-11")).toBe(30));
  it("admissão no meio do mês", () => expect(diasNoMes("2026-11-16", null, "2026-11")).toBe(15));
  it("admissão no dia 31 conta 1 dia", () => expect(diasNoMes("2026-12-31", null, "2026-12")).toBe(0 + 1));
  it("fevereiro: admissão no dia 28 paga 3 dias (mês de 30)", () => expect(diasNoMes("2026-02-28", null, "2026-02")).toBe(3));
  it("desligamento no dia 10", () => expect(diasNoMes("2025-01-01", "2026-11-10", "2026-11")).toBe(10));
  it("desligamento no último dia de mês de 31 paga 30", () => expect(diasNoMes("2025-01-01", "2026-12-31", "2026-12")).toBe(30));
  it("vínculo na competência", () => {
    expect(ativoNaCompetencia({ admissao: "2026-12-01", desligamento: null }, "2026-11")).toBe(false);
    expect(ativoNaCompetencia({ admissao: "2025-01-01", desligamento: "2026-10-31" }, "2026-11")).toBe(false);
    expect(ativoNaCompetencia({ admissao: "2025-01-01", desligamento: "2026-11-01" }, "2026-11")).toBe(true);
  });
});

describe("holerite do mês a partir do cadastro e dos lançamentos", () => {
  it("sem lançamentos: salário cheio, INSS e líquido", () => {
    const i = calcularItem(base, [], "2026-11");
    expect(i.resultado.linhas[0]).toMatchObject({ codigo: "001", vencimento: 2400 });
    expect(i.resultado.inss).toBeGreaterThan(0);
    expect(i.resultado.fgts).toBe(192);
    expect(i.resultado.liquido).toBe(i.resultado.totalVencimentos - i.resultado.totalDescontos);
  });
  it("horas extras, faltas e outro provento sem incidência", () => {
    const i = calcularItem(
      base,
      [
        { rubrica: "he50", quantidade: 10 },
        { rubrica: "faltas", quantidade: 1 },
        { rubrica: "provento", descricao: "Reembolso", valor: 50, incide: 0 },
      ],
      "2026-11",
    );
    const cods = i.resultado.linhas.map((l) => l.codigo);
    expect(cods).toEqual(expect.arrayContaining(["010", "021", "101", "030"]));
    // Reembolso não entra na base do INSS.
    const he = i.resultado.linhas.find((l) => l.codigo === "010")!.vencimento!;
    const dsr = i.resultado.linhas.find((l) => l.codigo === "021")!.vencimento!;
    const falta = i.resultado.linhas.find((l) => l.codigo === "101")!.desconto!;
    expect(i.resultado.baseINSS).toBeCloseTo(2400 + he + dsr - falta, 2);
  });
  it("adiantamento: percentual do cadastro, ou o lançado (inclusive zero)", () => {
    const f = { ...base, adiantamento_pct: 40 };
    expect(calcularItem(f, [], "2026-11").entrada.adiantamento).toBe(960);
    expect(calcularItem(f, [{ rubrica: "adiantamento", valor: 500 }], "2026-11").entrada.adiantamento).toBe(500);
    expect(calcularItem(f, [{ rubrica: "adiantamento", valor: 0 }], "2026-11").entrada.adiantamento).toBe(0);
  });
  it("horista: valor da hora × jornada × 5", () => {
    const i = calcularItem({ ...base, tipo_salario: "hora", salario: 10, jornada_semanal: 44 }, [], "2026-11");
    expect(i.entrada.salarioBase).toBe(2200);
    expect(i.avisos.join(" ")).toMatch(/Horista/);
  });
  it("admitido no meio do mês recebe proporcional", () => {
    const i = calcularItem({ ...base, admissao: "2026-11-16" }, [], "2026-11");
    expect(i.dias).toBe(15);
    expect(i.resultado.linhas[0].vencimento).toBe(1200);
  });
});

describe("resumo e encargos", () => {
  const itens = [calcularItem(base, [], "2026-11"), calcularItem({ ...base, id: "f2", salario: 3000 }, [], "2026-11")];
  it("Simples: sem INSS patronal, com FGTS", () => {
    const r = resumirFolha({ regime: "simples", rat: null, fap: null, terceiros: null }, itens);
    expect(r.funcionarios).toBe(2);
    expect(r.inssPatronal).toBe(0);
    expect(r.fgts).toBe(432);
    expect(r.custoTotal).toBe(5400 + 432);
  });
  it("Presumido: 20% + RAT×FAP + terceiros", () => {
    const r = resumirFolha({ regime: "presumido", rat: 2, fap: 1, terceiros: 5.8 }, itens);
    expect(r.inssPatronal).toBe(1080);
    expect(r.ratAjustado).toBe(108);
    expect(r.terceiros).toBe(313.2);
    expect(r.custoTotal).toBe(5400 + 432 + 1080 + 108 + 313.2);
  });
  it("MEI: 3% de INSS patronal", () => {
    expect(resumirFolha({ regime: "mei", rat: null, fap: null, terceiros: null }, itens).inssPatronal).toBe(162);
  });
  it("pró-labore dos sócios entra no custo", () => {
    const s = { id: "s1", nome: "João", pro_labore: 3000, dependentes_ir: 0 };
    const r = resumirFolha({ regime: "simples", rat: null, fap: null, terceiros: null }, itens, [{ socio: s, recibo: reciboSocio(s, "2026-11") }]);
    expect(r.proLabore).toBe(3000);
    expect(r.inssSocios).toBe(330);
    expect(r.custoTotal).toBe(5400 + 432 + 3000);
  });
});

describe("13º salário na folha", () => {
  it("1ª parcela: metade do 13º com média de variáveis, sem descontos", () => {
    const i = calcularItem13(base, [], 1, 2026, { media: { soma: 1200, meses: 4 } });
    expect(i.dias).toBe(12);
    expect(i.resultado.linhas[0]).toMatchObject({ codigo: "060", vencimento: 1350 }); // (2400 + 300) / 2
    expect(i.resultado.totalDescontos).toBe(0);
    expect(i.resultado.fgts).toBe(108);
    expect(i.resultado.baseINSS).toBe(0);
  });
  it("2ª parcela: desconta a 1ª paga, INSS e IRRF sobre o total", () => {
    const i = calcularItem13(base, [], 2, 2026, { primeiraPaga: 1000 });
    const adiant = i.resultado.linhas.find((l) => l.codigo === "215")!;
    expect(adiant.desconto).toBe(1000);
    expect(i.resultado.baseINSS).toBe(2400);
    expect(i.resultado.fgts).toBe(112); // (2400 − 1000) × 8%
  });
  it("lançamentos substituem a média e a 1ª parcela padrão", () => {
    const i = calcularItem13(base, [{ rubrica: "media13", valor: 0 }, { rubrica: "primeira13", valor: 1200 }], 2, 2026, { media: { soma: 900, meses: 3 }, primeiraPaga: 999 });
    expect(i.resultado.linhas[0].vencimento).toBe(2400);
    expect(i.resultado.linhas.find((l) => l.codigo === "215")!.desconto).toBe(1200);
  });
  it("admitido no ano: avos proporcionais", () => {
    const i = calcularItem13({ ...base, admissao: "2026-07-10" }, [], 1, 2026);
    expect(i.dias).toBe(6);
    expect(i.resultado.linhas[0].vencimento).toBe(600);
  });
});
