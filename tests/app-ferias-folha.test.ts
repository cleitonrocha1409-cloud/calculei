import { describe, expect, it } from "vitest";
import { documentoFerias } from "../app/src/ferias";
import { adiantamento13DasFerias, feriasNaCompetencia, gozoNaCompetencia, irrfDasFerias } from "../app/src/ferias-folha";
import { calcularItem, calcularItem13, type FuncionarioFolha, resumirFolha } from "../app/src/folha";
import { calcularINSS } from "../src/lib/trabalhista/impostos";

const func: FuncionarioFolha = {
  id: "f1",
  nome: "Ana",
  cargo: null,
  admissao: "2025-01-10",
  desligamento: null,
  tipo_salario: "mensal",
  jornada_semanal: 40,
  escala: "5x2",
  dependentes_ir: 0,
  filhos_salario_familia: 0,
  vale_transporte: 0,
  adiantamento_pct: 0,
  insalubridade: 0,
  periculosidade: 0,
  salario: 3000,
};

function registro(inicio: string, dias: number, extra: { adiantar13?: boolean; salario?: number } = {}) {
  const pedido = {
    aquisitivoInicio: "2025-01-10",
    inicioGozo: inicio,
    dias,
    vender: false,
    adiantar13: !!extra.adiantar13,
    pagamento: "",
    salario: extra.salario ?? 3000,
    media: 0,
    dependentesIR: 0,
  };
  const documento = documentoFerias(pedido);
  return { id: "r1", funcionario_id: "f1", gozo_inicio: inicio, dias, recibo: JSON.stringify({ documento, entrada: pedido }) };
}

describe("dias de gozo na competência", () => {
  it("férias de 06/01 a 04/02: 26 dias em janeiro e 4 em fevereiro", () => {
    expect(gozoNaCompetencia("2027-01-06", 30, "2027-01").calendario).toBe(26);
    expect(gozoNaCompetencia("2027-01-06", 30, "2027-02")).toEqual({ calendario: 4, antes: 26 });
    expect(gozoNaCompetencia("2027-01-06", 30, "2027-03").calendario).toBe(0);
  });
});

describe("folha mensal com férias", () => {
  const reg = registro("2027-01-06", 30);
  it("o salário do mês paga só os dias fora das férias (salário + férias = 30 dias)", () => {
    const jan = calcularItem(func, [], "2027-01", feriasNaCompetencia([reg], "f1", "2027-01"));
    const fev = calcularItem(func, [], "2027-02", feriasNaCompetencia([reg], "f1", "2027-02"));
    expect(jan.resultado.linhas.find((l) => l.codigo === "001")?.vencimento).toBe(400); // 4 dias
    expect(fev.resultado.linhas.find((l) => l.codigo === "001")?.vencimento).toBe(2600); // 26 dias
  });

  it("INSS e FGTS das férias entram na competência do gozo, rateados pelos dias, sem perder centavos", () => {
    const doc = JSON.parse(reg.recibo).documento as { linhas: { codigo: string; vencimento?: number; desconto?: number }[] };
    const tributavel = 3000 + 1000;
    const inssRecibo = doc.linhas.find((l) => l.codigo === "201")!.desconto!;
    const jan = feriasNaCompetencia([reg], "f1", "2027-01")!;
    const fev = feriasNaCompetencia([reg], "f1", "2027-02")!;
    expect(jan.base + fev.base).toBeCloseTo(tributavel, 2);
    expect(jan.inssRetido + fev.inssRetido).toBeCloseTo(inssRecibo, 2);
    const item = calcularItem(func, [], "2027-01", jan);
    // INSS do mês sobre salário + parte das férias, menos o já retido no recibo.
    expect(item.resultado.inssDevido).toBe(calcularINSS(400 + jan.base));
    expect(item.resultado.inss).toBeCloseTo(calcularINSS(400 + jan.base) - jan.inssRetido, 2);
    expect(item.resultado.baseFGTS).toBeCloseTo(400 + jan.base, 2);
    // A guia de INSS do mês leva o devido inteiro (holerite + retido nas férias).
    const resumo = resumirFolha({ regime: "simples", rat: null, fap: null, terceiros: null }, [item]);
    expect(resumo.inssEmpregados).toBe(item.resultado.inssDevido);
  });

  it("sem férias, nada muda", () => {
    const item = calcularItem(func, [], "2027-03", feriasNaCompetencia([reg], "f1", "2027-03"));
    expect(item.resultado.linhas.find((l) => l.codigo === "001")?.vencimento).toBe(3000);
    expect(item.resultado.inssDevido).toBe(item.resultado.inss);
  });

  it("IRRF das férias vai para o mês do pagamento", () => {
    const alto = registro("2027-01-06", 30, { salario: 9000 });
    const ir = irrfDasFerias(alto)!;
    expect(ir.valor).toBeGreaterThan(0);
    expect(ir.pagamento).toBe("2027-01-04");
  });
});

describe("13º adiantado nas férias", () => {
  const reg = registro("2027-03-08", 30, { adiantar13: true });
  it("é localizado no ano do pagamento", () => {
    expect(adiantamento13DasFerias([reg], 2027).get("f1")).toBe(1500);
    expect(adiantamento13DasFerias([reg], 2026).get("f1")).toBeUndefined();
  });
  it("o FGTS do adiantamento entra na folha do mês em que as férias foram pagas", () => {
    const mar = feriasNaCompetencia([reg], "f1", "2027-03")!;
    expect(mar.fgtsExtra).toBe(1500);
  });
  it("a folha da 1ª parcela não paga de novo; a 2ª desconta o que já foi pago", () => {
    const p1 = calcularItem13(func, [], 1, 2027, { adiantadoNasFerias: 1500 });
    expect(p1.resultado.totalVencimentos).toBe(0);
    const p2 = calcularItem13(func, [], 2, 2027, { primeiraPaga: 0, adiantadoNasFerias: 1500 });
    expect(p2.resultado.linhas.find((l) => l.codigo === "215")?.desconto).toBe(1500);
  });
});
