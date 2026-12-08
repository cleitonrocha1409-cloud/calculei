import { describe, expect, it } from "vitest";
import type { ResumoFolha } from "../app/src/folha";
import { agrupar, pagamentosDaFolha, periodos, quintoDiaUtil, totalEntre } from "../app/src/previsao";

const resumo = (o: Partial<ResumoFolha>): ResumoFolha => ({
  funcionarios: 3, totalVencimentos: 9000, totalDescontos: 1500, liquido: 7500, baseINSS: 9000, inssEmpregados: 800, irrf: 200, fgts: 720,
  inssPatronal: 0, ratAjustado: 0, terceiros: 0, proLabore: 0, inssSocios: 0, irrfSocios: 0, inssPatronalSocios: 0, custoTotal: 9720, avisos: [], ...o,
});

describe("pagamentos previstos", () => {
  it("5º dia útil conta sábado e pula domingo e feriado", () => {
    expect(quintoDiaUtil("2026-12")).toBe("2026-12-05"); // ter a sáb
    expect(quintoDiaUtil("2027-01")).toBe("2027-01-07"); // 01/01 feriado
    expect(quintoDiaUtil("2027-02")).toBe("2027-02-05");
  });

  it("folha mensal: adiantamento no dia 20, salários no 5º dia útil, guias no dia 20 seguinte", () => {
    const p = pagamentosDaFolha({ tipo: "mensal", competencia: "2026-12", origem: "estimado", regime: "simples", resumo: resumo({}), adiantamentos: 3000, proLaboreLiquido: 1400 });
    const por = (t: string) => p.find((x) => x.descricao.startsWith(t))!;
    expect(por("Adiantamento").data).toBe("2026-12-18"); // 20/12/2026 é domingo
    expect(por("Salários").data).toBe("2027-01-07");
    expect(por("Salários").valor).toBe(7500);
    expect(por("Pró-labore").valor).toBe(1400);
    expect(por("FGTS").data).toBe("2027-01-20");
    expect(por("DAS").valor).toBeNull();
  });

  it("dia do adiantamento e DAS médio informados pela empresa", () => {
    const p = pagamentosDaFolha({ tipo: "mensal", competencia: "2027-01", origem: "estimado", regime: "simples", resumo: resumo({}), adiantamentos: 3000, proLaboreLiquido: 0, diaAdiantamento: 15, dasMensal: 1850 });
    const ad = p.find((x) => x.chave === "adiantamento:2027-01")!;
    expect(ad.data).toBe("2027-01-15");
    const das = p.find((x) => x.chave === "das:mensal:2027-01")!;
    expect(das.valor).toBe(1850);
    expect(das.origem).toBe("informado");
    expect(p.find((x) => x.chave === "salarios:2027-01")!.data).toBe("2027-02-05");
    // dia 16/01/2027 é sábado: antecipa para sexta
    expect(pagamentosDaFolha({ tipo: "mensal", competencia: "2027-01", origem: "estimado", regime: "real", resumo: resumo({}), adiantamentos: 1, proLaboreLiquido: 0, diaAdiantamento: 16 })[0].data).toBe("2027-01-15");
  });

  it("chaves estáveis e únicas para marcar como pago", () => {
    const p = [
      ...pagamentosDaFolha({ tipo: "mensal", competencia: "2026-12", origem: "estimado", regime: "simples", resumo: resumo({}), adiantamentos: 1, proLaboreLiquido: 1 }),
      ...pagamentosDaFolha({ tipo: "13-2", competencia: "2026-12", origem: "estimado", regime: "simples", resumo: resumo({}), adiantamentos: 0, proLaboreLiquido: 0 }),
    ];
    const chaves = p.map((x) => x.chave);
    expect(new Set(chaves).size).toBe(chaves.length);
    expect(chaves).toContain("13-2:2026");
    expect(chaves).toContain("fgts:13-2:2026-12");
  });

  it("13º: parcelas nas datas legais", () => {
    const p1 = pagamentosDaFolha({ tipo: "13-1", competencia: "2026-11", origem: "estimado", regime: "simples", resumo: resumo({ inssEmpregados: 0, irrf: 0 }), adiantamentos: 0, proLaboreLiquido: 0 });
    expect(p1.find((x) => x.categoria === "decimo" && x.descricao.startsWith("1ª"))!.data).toBe("2026-11-30");
    const p2 = pagamentosDaFolha({ tipo: "13-2", competencia: "2026-12", origem: "estimado", regime: "simples", resumo: resumo({}), adiantamentos: 0, proLaboreLiquido: 0 });
    expect(p2.find((x) => x.descricao.startsWith("2ª"))!.data).toBe("2026-12-18");
    expect(p2.every((x) => x.categoria === "decimo")).toBe(true);
  });

  it("agrupa por semana (segunda a domingo) e por mês", () => {
    const sem = periodos("2026-12-09", "2026-12-31", "semana");
    expect(sem[0]).toMatchObject({ inicio: "2026-12-07", fim: "2026-12-13" });
    expect(periodos("2026-12-09", "2027-02-10", "mes").map((x) => x.chave)).toEqual(["2026-12", "2027-01", "2027-02"]);
    const pags = [
      { chave: "a:1", data: "2026-12-10", descricao: "a", valor: 100, categoria: "salarios" as const, origem: "estimado" as const },
      { chave: "b:1", data: "2026-12-20", descricao: "b", valor: null, categoria: "encargos" as const, origem: "estimado" as const },
      { chave: "c:1", data: "2026-12-21", descricao: "c", valor: 50, categoria: "encargos" as const, origem: "estimado" as const },
    ];
    const g = agrupar(pags, sem);
    expect(g[0].total).toBe(100);
    expect(g[2].por.encargos).toBe(50);
    expect(totalEntre(pags, "2026-12-01", "2026-12-31")).toBe(150);
  });
});
