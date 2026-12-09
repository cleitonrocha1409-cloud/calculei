import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CODIGOS_GUIA, type ResumoFolha, guiasDaFolha } from "../app/src/folha";
import { agendarGuias, rodarLembretes } from "../app/src/lembretes";
import { pagamentosDaFolha, totalEntre } from "../app/src/previsao";

const resumo = (o: Partial<ResumoFolha>): ResumoFolha => ({
  funcionarios: 2, totalVencimentos: 6000, totalDescontos: 700, liquido: 5300, baseINSS: 6000, inssEmpregados: 500, irrf: 200, fgts: 480,
  inssPatronal: 0, ratAjustado: 0, terceiros: 0, proLabore: 0, inssSocios: 0, irrfSocios: 0, inssPatronalSocios: 0, custoTotal: 6480, avisos: [], ...o,
});

describe("guias da 2ª parcela do 13º: INSS e IRRF separados", () => {
  it("INSS em 20/12 (antecipado) e IRRF na apuração de dezembro, até 20/01", () => {
    const g = guiasDaFolha("13-2", "2026-12", "simples", resumo({}));
    const inss = g.find((x) => x.codigo === "inss13")!;
    const irrf = g.find((x) => x.codigo === "irrf13")!;
    expect(inss).toMatchObject({ vencimento: "2026-12-18", valor: 500 }); // 20/12/2026 é domingo
    expect(irrf).toMatchObject({ vencimento: "2027-01-20", valor: 200 });
    expect(g.some((x) => x.codigo === "dctfweb")).toBe(false);
    expect(g.find((x) => x.codigo === "fgts")).toMatchObject({ vencimento: "2027-01-20", portal: { url: "https://fgtsdigital.sistema.gov.br" } });
  });

  it("previsão: em 18/12 entram só os R$ 500 de INSS, não R$ 700", () => {
    const p = pagamentosDaFolha({ tipo: "13-2", competencia: "2026-12", origem: "estimado", regime: "simples", resumo: resumo({ liquido: 0 }), adiantamentos: 0, proLaboreLiquido: 0 });
    expect(totalEntre(p, "2026-12-18", "2026-12-18")).toBe(500);
    expect(p.find((x) => x.chave === "irrf13:13-2:2026-12")!.data).toBe("2027-01-20");
  });

  it("sem IRRF retido, não gera guia de IRRF", () => {
    expect(guiasDaFolha("13-2", "2026-12", "simples", resumo({ irrf: 0 })).some((x) => x.codigo === "irrf13")).toBe(false);
  });

  it("vencimento do IRRF antecipado quando 20/01 não é dia útil", () => {
    // 20/01/2029 é sábado
    expect(guiasDaFolha("13-2", "2028-12", "real", resumo({})).find((x) => x.codigo === "irrf13")!.vencimento).toBe("2029-01-19");
  });

  it("1ª parcela: só FGTS", () => {
    expect(guiasDaFolha("13-1", "2026-11", "simples", resumo({ inssEmpregados: 0, irrf: 0 })).map((x) => x.codigo)).toEqual(["fgts"]);
  });
});

describe("guias da folha mensal: INSS pela competência, IRRF pelo mês do pagamento", () => {
  it("salários pagos no mês seguinte: IRRF de dezembro vence em fevereiro", () => {
    const g = guiasDaFolha("mensal", "2026-12", "simples", resumo({}));
    expect(g.map((x) => x.codigo)).toEqual(["fgts", "inss", "irrf", "das"]);
    expect(g.find((x) => x.codigo === "inss")).toMatchObject({ vencimento: "2027-01-20", valor: 500 });
    // pago em janeiro → apuração de janeiro → 20/02/2027 é sábado → 19/02
    expect(g.find((x) => x.codigo === "irrf")).toMatchObject({ vencimento: "2027-02-19", valor: 200, nome: "IRRF dos salários (DCTFWeb de janeiro)" });
  });

  it("salários pagos no próprio mês: IRRF vence com o INSS", () => {
    const g = guiasDaFolha("mensal", "2026-12", "simples", resumo({}), 0, "mesmo-mes");
    expect(g.find((x) => x.codigo === "irrf")).toMatchObject({ vencimento: "2027-01-20", nome: "IRRF dos salários (DCTFWeb de dezembro)" });
  });

  it("salário-família sai do INSS, não do IRRF", () => {
    const g = guiasDaFolha("mensal", "2026-10", "real", resumo({}), 60);
    expect(g.find((x) => x.codigo === "inss")!.valor).toBe(440);
    expect(g.find((x) => x.codigo === "irrf")!.valor).toBe(200);
  });

  it("previsão: data dos salários segue a escolha da empresa", () => {
    const base = { tipo: "mensal" as const, competencia: "2026-12", origem: "estimado" as const, regime: "simples", resumo: resumo({}), adiantamentos: 0, proLaboreLiquido: 0 };
    expect(pagamentosDaFolha(base).find((x) => x.chave === "salarios:2026-12")!.data).toBe("2027-01-07");
    expect(pagamentosDaFolha({ ...base, pagamentoSalario: "mesmo-mes" }).find((x) => x.chave === "salarios:2026-12")!.data).toBe("2026-12-31");
    expect(pagamentosDaFolha(base).find((x) => x.chave === "irrf:mensal:2026-12")!.data).toBe("2027-02-19");
  });
});

describe("lembretes das guias do 13º", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("envia o INSS do 13º antes de 18/12 e o IRRF antes de 20/01", async () => {
    const db = new DatabaseSync(":memory:");
    db.exec(readFileSync(new URL("../app/src/esquema.sql", import.meta.url), "utf8"));
    db.exec(`INSERT INTO usuarios (id, email) VALUES ('u1', 'dono@ex.com');
      INSERT INTO empresas (id, cnpj, razao_social) VALUES ('e1', '11222333000181', 'Padaria');
      INSERT INTO membros (empresa_id, usuario_id, papel) VALUES ('e1', 'u1', 'dono');`);
    const prep = (sql: string, args: unknown[] = []) => ({
      bind: (...v: unknown[]) => prep(sql, v),
      first: async <T>() => (db.prepare(sql).get(...(args as never[])) as T) ?? null,
      all: async <T>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
      run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
    });
    const env = { APP: { prepare: (sql: string) => prep(sql), batch: async (ops: { run: () => Promise<unknown> }[]) => { for (const o of ops) await o.run(); } }, RESEND_API_KEY: "teste" } as never;
    const enviados: string[] = [];
    vi.stubGlobal("fetch", async (_u: string, init: { body: string }) => {
      enviados.push(JSON.parse(init.body).text);
      return new Response("{}", { status: 200 });
    });
    await agendarGuias(env, "e1", "folha13", "13º salário 2026 (2ª parcela)", guiasDaFolha("13-2", "2026-12", "simples", resumo({})));

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-16T12:00:00Z"));
    await rodarLembretes(env);
    expect(enviados).toHaveLength(1);
    expect(enviados[0]).toContain("INSS do 13º");
    expect(enviados[0]).toContain("18/12/2026");
    expect(enviados[0]).not.toContain("IRRF do 13º");

    vi.setSystemTime(new Date("2027-01-18T12:00:00Z"));
    await rodarLembretes(env);
    expect(enviados).toHaveLength(2);
    expect(enviados[1]).toContain("IRRF do 13º");
    expect(enviados[1]).toContain("20/01/2027");
    // o FGTS do 13º vence no mesmo dia: o e-mail traz o link do FGTS Digital
    expect(enviados[1]).toContain("https://fgtsdigital.sistema.gov.br");
    expect(enviados[0]).not.toContain("fgtsdigital");
  });

  it("todo código de guia está na rotina de lembretes", () => {
    const fonte = readFileSync(new URL("../app/src/lembretes.ts", import.meta.url), "utf8");
    expect(fonte).toContain("CODIGOS_GUIA");
    expect(CODIGOS_GUIA).toEqual(expect.arrayContaining(["fgts", "inss", "irrf", "das", "inss13", "irrf13"]));
  });
});
