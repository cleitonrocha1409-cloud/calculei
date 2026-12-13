import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { desligadosSemRescisao, excluirRescisao, rescisaoDoFuncionario, rescisoesDaEmpresa, salvarRescisao } from "../app/src/dados";
import { periodos } from "../app/src/ferias";
import { CODIGOS_GUIA } from "../app/src/folha";
import { type FuncionarioRescisao, calcularRescisaoApp, estimarSaldoFgts, feriasVencidasNaSaida, prazoRescisao } from "../app/src/rescisao";
import { calcularRescisao } from "../src/lib/trabalhista/rescisao";

const func: FuncionarioRescisao = {
  nome: "Ana Souza",
  cargo: "Caixa",
  admissao: "2023-03-01",
  tipo_salario: "mensal",
  salario: 3000,
  jornada_semanal: 44,
  dependentes_ir: 0,
  insalubridade: 0,
  periculosidade: 0,
};
const simples = { regime: "simples", rat: null, fap: null, terceiros: null };
const base = { media: 0, extrasMes: 0, adiantamentoMes: 0, adiantamento13: 0, outrosDescontos: 0 };

describe("prazo de pagamento da rescisão (CLT, art. 477, § 6º)", () => {
  it("10 dias corridos depois do último dia trabalhado", () => {
    expect(prazoRescisao("2026-12-14")).toBe("2026-12-24"); // exemplo da Nota Orientativa FGTS Digital 13/2026
  });
  it("antecipa quando cai em fim de semana ou feriado", () => {
    expect(prazoRescisao("2027-01-06")).toBe("2027-01-15"); // 16/01/2027 é sábado
    expect(prazoRescisao("2026-12-15")).toBe("2026-12-24"); // 25/12 é feriado
  });
});

describe("cálculo da rescisão no app", () => {
  it("sem justa causa: verbas, multa de 40%, prazo e guias", () => {
    const c = calcularRescisaoApp(func, simples, { ...base, motivo: "sem-justa-causa", desligamento: "2026-12-14", aviso: "indenizado" }, []);
    expect(c.pagamento).toBe("2026-12-24");
    expect(c.resultado.fgts.percentualMulta).toBe(0.4);
    expect(c.resultado.proventos.some((l) => l.id === "aviso")).toBe(true);
    const fgts = c.guias.find((g) => g.codigo === "fgts")!;
    expect(fgts.vencimento).toBe("2026-12-24");
    expect(fgts.valor).toBeCloseTo(c.resultado.fgts.depositoRescisao + c.resultado.fgts.multa, 2);
    expect(c.guias.find((g) => g.codigo === "inss")!.vencimento).toBe("2027-01-20");
    expect(c.inssPatronal).toBe(0); // Simples: no DAS
    for (const g of c.guias) expect(CODIGOS_GUIA as readonly string[]).toContain(g.codigo);
  });

  it("aviso inválido para o motivo cai no padrão; fim de contrato não tem aviso nem multa e libera o FGTS", () => {
    const c = calcularRescisaoApp(func, simples, { ...base, motivo: "fim-contrato", desligamento: "2026-06-30", aviso: "indenizado" }, []);
    expect(c.dados.aviso).toBe("dispensado");
    expect(c.resultado.fgts.multa).toBe(0);
    expect(c.resultado.fgts.saque).toBe("integral");
    expect(c.resultado.proventos.some((l) => l.id === "aviso")).toBe(false);
  });

  it("justa causa: sem férias proporcionais e sem 13º", () => {
    const c = calcularRescisaoApp(func, simples, { ...base, motivo: "justa-causa", desligamento: "2026-10-10" }, []);
    expect(c.resultado.proventos.map((l) => l.id)).toEqual(["saldo"]);
    expect(c.resultado.fgts.saque).toBe("nao");
  });

  it("presumido: INSS patronal sobre salário do mês e 13º", () => {
    const c = calcularRescisaoApp(func, { regime: "presumido", rat: 2, fap: 1, terceiros: 5.8 }, { ...base, motivo: "pedido", desligamento: "2026-10-31", aviso: "trabalhado" }, []);
    const b = c.resultado.info.baseMes + c.resultado.info.base13;
    expect(c.inssPatronal).toBeCloseTo(b * 0.278, 1);
  });

  it("descontos e valores do mês entram no líquido", () => {
    const sem = calcularRescisaoApp(func, simples, { ...base, motivo: "pedido", desligamento: "2026-10-31", aviso: "trabalhado" }, []);
    const com = calcularRescisaoApp(func, simples, { ...base, motivo: "pedido", desligamento: "2026-10-31", aviso: "trabalhado", adiantamentoMes: 1200, adiantamento13: 1000 }, []);
    expect(com.resultado.liquido).toBeCloseTo(sem.resultado.liquido - 2200, 2);
    const extra = calcularRescisaoApp(func, simples, { ...base, motivo: "pedido", desligamento: "2026-10-31", aviso: "trabalhado", extrasMes: 500 }, []);
    expect(extra.resultado.info.baseMes).toBe(3500);
  });

  it("férias vencidas do app: saldo do período e dobro quando o concessivo terminou", () => {
    const ps = periodos("2023-03-01", "2026-10-31", [{ id: "g", aquisitivo_inicio: "2024-03-01", gozo_inicio: "2025-06-01", dias: 20, abono_dias: 0 }], "2026-10-31");
    const v = feriasVencidasNaSaida(ps, "2026-10-31");
    // 2023/24: 30 dias, concessivo terminou em 29/02/2025 (dobro); 2024/25: saldo de 10 dias (concessivo até 28/02/2026, já passou);
    // 2025/26: completo em 28/02/2026, ainda no concessivo.
    expect(v).toEqual([
      { dias: 30, dobro: true },
      { dias: 10, dobro: true },
      { dias: 30, dobro: false },
    ]);
    const c = calcularRescisaoApp(func, simples, { ...base, motivo: "sem-justa-causa", desligamento: "2026-10-31", aviso: "indenizado" }, v);
    const vencidas = c.resultado.proventos.filter((l) => l.id.startsWith("ferias-vencidas"));
    expect(vencidas.map((l) => l.valor)).toEqual([6000, 2000, 3000]);
  });
});

describe("ponto de vista da empresa", () => {
  it("aviso trabalhado sem justa causa: no máximo 30 dias trabalhados, o resto indenizado e projetado", () => {
    // 3 anos completos: aviso de 39 dias; 30 trabalhados e 9 indenizados.
    const c = calcularRescisaoApp(func, simples, { ...base, motivo: "sem-justa-causa", desligamento: "2026-12-14", aviso: "trabalhado" }, []);
    const aviso = c.resultado.proventos.find((l) => l.id === "aviso")!;
    expect(aviso.valor).toBe(900);
    expect(c.resultado.info.dataProjetada).toBe("2026-12-23");
    expect(c.avisos.join(" ")).toContain("art. 488");
    // Pedido de demissão: aviso de 30 dias, nada a indenizar.
    const p = calcularRescisaoApp(func, simples, { ...base, motivo: "pedido", desligamento: "2026-12-14", aviso: "trabalhado" }, []);
    expect(p.resultado.proventos.some((l) => l.id === "aviso")).toBe(false);
  });

  it("custo total = líquido + guias; saldo estimado pela empresa entra na multa", () => {
    const c = calcularRescisaoApp(func, simples, { ...base, motivo: "sem-justa-causa", desligamento: "2026-12-14", aviso: "indenizado" }, [], 8000);
    expect(c.resultado.fgts.saldo).toBe(8000);
    expect(c.resultado.fgts.saldoEstimado).toBe(true);
    expect(c.resultado.fgts.multa).toBeCloseTo((8000 + c.resultado.fgts.depositoRescisao) * 0.4, 2);
    const guias = c.guias.reduce((t, g) => t + (g.valor ?? 0), 0);
    expect(c.custoTotal).toBeCloseTo(c.resultado.liquido + guias, 2);
    expect(c.avisos.join(" ")).toContain("FGTS Digital");
    const inf = calcularRescisaoApp(func, simples, { ...base, motivo: "sem-justa-causa", desligamento: "2026-12-14", aviso: "indenizado", saldoFgts: 5000 }, [], 8000);
    expect(inf.resultado.fgts.saldo).toBe(5000);
    expect(inf.resultado.fgts.saldoEstimado).toBe(false);
  });

  it("descontos de compensação acima de um mês geram alerta (art. 477, § 5º)", () => {
    const c = calcularRescisaoApp(func, simples, { ...base, motivo: "pedido", desligamento: "2026-12-14", aviso: "nao_cumprido", adiantamentoMes: 1200, adiantamento13: 1500 }, []);
    expect(c.avisos.join(" ")).toContain("477, § 5º");
  });

  it("estimativa do saldo do FGTS: folhas fechadas pelo valor real e os outros meses pelo salário da época", () => {
    const salarios = [
      { vigencia: "2026-01-01", valor: 3000 },
      { vigencia: "2026-03-01", valor: 3600 },
    ];
    // jan e fev sem folha (3000 × 8% × 40/36 cada); março com folha fechada (FGTS 288); abril sem folha (3600); saída em maio.
    const v = estimarSaldoFgts("2026-01-01", "2026-05-10", salarios, [{ competencia: "2026-03", tipo: "mensal", fgts: 288 }]);
    expect(v).toBeCloseTo(2 * 3000 * 0.08 * (40 / 36) + 288 + 3600 * 0.08 * (40 / 36), 1);
  });
});

describe("motor do site continua igual", () => {
  it("períodos vencidos por número, sem detalhe", () => {
    const r = calcularRescisao({ tipo: "sem_justa_causa", salario: 3000, admissao: "2023-03-01", saida: "2026-10-31", periodosFeriasVencidas: 1 });
    expect(r.proventos.find((l) => l.id === "ferias-vencidas")?.valor).toBe(3000);
  });
});

function ambiente() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../app/src/esquema.sql", import.meta.url), "utf8"));
  const prep = (sql: string, args: unknown[] = []) => ({
    bind: (...v: unknown[]) => prep(sql, v),
    first: async <T>() => (db.prepare(sql).get(...(args as never[])) as T) ?? null,
    all: async <T>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  const APP = { prepare: (sql: string) => prep(sql), batch: async (ops: { run: () => Promise<unknown> }[]) => { for (const o of ops) await o.run(); } };
  db.exec(`INSERT INTO empresas (id, cnpj, razao_social, regime) VALUES ('e1', '11222333000181', 'Padaria', 'simples'), ('e2', '11444777000161', 'Outra', 'simples');
    INSERT INTO funcionarios (id, empresa_id, nome, cpf_cifrado, cpf_hash, admissao) VALUES ('x', 'e1', 'Ana', 'c', 'h', '2023-03-01'), ('y', 'e1', 'Bia', 'c', 'h2', '2024-01-01');
    UPDATE funcionarios SET desligamento = '2026-12-01' WHERE id = 'y';`);
  return { env: { APP } as never, db };
}

describe("rescisões no banco", () => {
  it("salva, registra o desligamento e refaz sem duplicar", async () => {
    const { env, db } = ambiente();
    const id = await salvarRescisao(env, "e1", "x", { desligamento: "2026-12-14", motivo: "sem-justa-causa", pagamento: "2026-12-24", liquido: 9000, calculo: {} });
    const id2 = await salvarRescisao(env, "e1", "x", { desligamento: "2026-12-15", motivo: "sem-justa-causa", pagamento: "2026-12-24", liquido: 9100, calculo: {} });
    expect(id2).toBe(id);
    expect((await rescisaoDoFuncionario(env, "e1", "x"))?.liquido).toBe(9100);
    expect((db.prepare("SELECT desligamento FROM funcionarios WHERE id = 'x'").get() as { desligamento: string }).desligamento).toBe("2026-12-15");
    expect((await rescisoesDaEmpresa(env, "e1", "2026-12-01")).map((r) => r.nome)).toEqual(["Ana"]);
    expect(await rescisaoDoFuncionario(env, "e2", "x")).toBeNull();
  });
  it("lista desligados sem rescisão e apaga lembretes ao desfazer", async () => {
    const { env, db } = ambiente();
    expect((await desligadosSemRescisao(env, "e1", "2026-11-01")).map((x) => x.nome)).toEqual(["Bia"]);
    const id = await salvarRescisao(env, "e1", "x", { desligamento: "2026-12-14", motivo: "pedido", pagamento: "2026-12-24", liquido: 1, calculo: {} });
    db.exec(`INSERT INTO lembretes (id, empresa_id, tipo, referencia, vencimento) VALUES ('l1', 'e1', 'rescisao', 'resc-${id}|Rescisão de Ana|Pagamento', '2026-12-24'), ('l2', 'e1', 'fgts', 'folha|Dez|FGTS', '2027-01-20')`);
    await excluirRescisao(env, "e1", "x");
    expect(await rescisaoDoFuncionario(env, "e1", "x")).toBeNull();
    expect((db.prepare("SELECT id FROM lembretes").all() as { id: string }[]).map((x) => x.id)).toEqual(["l2"]);
  });
});
