import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { arquivada, criarEmpresa, excluirEmpresa, semPlanoDesde } from "../app/src/dados";

function ambiente() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../app/src/esquema.sql", import.meta.url), "utf8"));
  db.exec("INSERT INTO usuarios (id, email) VALUES ('u1', 'a@ex.com'), ('u2', 'b@ex.com')");
  const prep = (sql: string, args: unknown[] = []) => ({
    bind: (...v: unknown[]) => prep(sql, v),
    first: async <T>() => (db.prepare(sql).get(...(args as never[])) as T) ?? null,
    all: async <T>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  const APP = { prepare: (sql: string) => prep(sql), batch: async (ops: { run: () => Promise<unknown> }[]) => { for (const o of ops) await o.run(); } };
  return { env: { APP } as never, db };
}

const dados = { cnpj: "11222333000181", razao_social: "Padaria Teste", nome_fantasia: null, regime: "simples", rat: null, fap: null, terceiros: null, uf: "SP", municipio: null, convencao: null, acordo_42h: 0 } as never;
const testeAte = (db: DatabaseSync, id: string) => (db.prepare("SELECT teste_ate FROM assinaturas WHERE empresa_id = ?").get(id) as { teste_ate: string }).teste_ate;

describe("um teste grátis por CNPJ", () => {
  it("o mesmo CNPJ em outra conta nasce sem teste", async () => {
    const { env, db } = ambiente();
    const a = await criarEmpresa(env, dados, "u1");
    const b = await criarEmpresa(env, dados, "u2");
    expect(a.comTeste).toBe(true);
    expect(b.comTeste).toBe(false);
    expect(testeAte(db, a.id) > testeAte(db, b.id)).toBe(true);
    expect(testeAte(db, b.id)).toBe(new Date().toISOString().slice(0, 10));
  });

  it("excluir e cadastrar de novo não devolve o teste", async () => {
    const { env } = ambiente();
    const a = await criarEmpresa(env, dados, "u1");
    await excluirEmpresa(env, a.id);
    expect((await criarEmpresa(env, dados, "u1")).comTeste).toBe(false);
  });

  it("CNPJ diferente ganha o próprio teste", async () => {
    const { env } = ambiente();
    await criarEmpresa(env, dados, "u1");
    expect((await criarEmpresa(env, { ...(dados as object), cnpj: "11444777000161" } as never, "u1")).comTeste).toBe(true);
  });
});

describe("consulta por 90 dias sem plano", () => {
  const base = { teste_ate: "2026-12-21", periodo_ate: null, cancelada_em: null };
  it("conta a partir do fim do teste ou do período pago", () => {
    expect(semPlanoDesde({ ...base, situacao: "teste" })).toBeNull();
    expect(semPlanoDesde({ ...base, situacao: "ativa" })).toBeNull();
    expect(semPlanoDesde({ ...base, situacao: "expirada" })).toBe("2026-12-21");
    expect(semPlanoDesde({ ...base, situacao: "cancelada", periodo_ate: "2027-02-10" })).toBe("2027-02-10");
  });
  it("arquiva depois de 90 dias", () => {
    const e = { ...base, situacao: "expirada" };
    expect(arquivada(e, "2027-03-21")).toBe(false); // 90 dias
    expect(arquivada(e, "2027-03-22")).toBe(true);
    expect(arquivada({ ...base, situacao: "ativa" }, "2030-01-01")).toBe(false);
  });
});
