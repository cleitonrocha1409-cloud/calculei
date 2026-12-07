import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { assinar, cancelar, encerrarCanceladas, type EnvCobranca, primeiroVencimento, sincronizarValores, tokenValido, tratarEvento, valorDoPlano } from "../app/src/cobranca";

/** D1 mínimo sobre o SQLite do Node, só com o que a cobrança usa. */
function d1() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../app/src/esquema.sql", import.meta.url), "utf8"));
  const prep = (sql: string, args: unknown[] = []) => ({
    bind: (...v: unknown[]) => prep(sql, v),
    first: async <T>() => (db.prepare(sql).get(...(args as never[])) as T) ?? null,
    all: async <T>() => ({ results: db.prepare(sql).all(...(args as never[])) as T[] }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...(args as never[])).changes) } }),
  });
  return { prepare: (sql: string) => prep(sql), db };
}

function ambiente(teste_ate = "2099-01-15") {
  const banco = d1();
  banco.db.exec(`INSERT INTO empresas (id, cnpj, razao_social, regime, uf) VALUES ('e1', '11222333000181', 'Padaria Teste', 'simples', 'SP');
    INSERT INTO assinaturas (empresa_id, plano, situacao, teste_ate) VALUES ('e1', 'teste', 'teste', '${teste_ate}');`);
  const env = { APP: banco as unknown as D1Database, ASAAS_API_KEY: "chave", ASAAS_WEBHOOK_TOKEN: "x".repeat(40) } as EnvCobranca;
  const linha = () => banco.db.prepare("SELECT * FROM assinaturas WHERE empresa_id = 'e1'").get() as Record<string, string | null>;
  return { env, banco, linha };
}

afterEach(() => vi.unstubAllGlobals());

describe("cobrança no Asaas", () => {
  it("valor dos planos", () => {
    expect(valorDoPlano("essencial", 10)).toBe(29);
    expect(valorDoPlano("profissional", 20)).toBe(49);
    expect(valorDoPlano("negocio", 25)).toBe(89);
    expect(valorDoPlano("negocio", 40)).toBe(89);
    expect(valorDoPlano("negocio", 47)).toBe(124);
  });
  it("primeira cobrança no fim do teste, ou hoje", () => {
    expect(primeiroVencimento("2026-12-20", "2026-12-07")).toBe("2026-12-20");
    expect(primeiroVencimento("2026-12-01", "2026-12-07")).toBe("2026-12-07");
    expect(primeiroVencimento(null, "2026-12-07")).toBe("2026-12-07");
  });
  it("token do webhook", () => {
    expect(tokenValido("a".repeat(40), "a".repeat(40))).toBe(true);
    expect(tokenValido("a".repeat(40), "b".repeat(40))).toBe(false);
    expect(tokenValido(null, "a")).toBe(false);
    expect(tokenValido("a", undefined)).toBe(false);
  });

  it("assina durante o teste: cria cliente e assinatura e devolve a fatura", async () => {
    const { env, linha } = ambiente();
    const chamadas: { metodo: string; url: string; corpo?: Record<string, unknown> }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const corpo = init.body ? JSON.parse(String(init.body)) : undefined;
      chamadas.push({ metodo: String(init.method), url, corpo });
      const resp = url.endsWith("/customers") ? { id: "cus_1" } : url.endsWith("/subscriptions") ? { id: "sub_1" } : { data: [{ id: "pay_1", status: "PENDING", dueDate: "2099-01-15", invoiceUrl: "https://sandbox.asaas.com/i/1", value: 29 }] };
      return new Response(JSON.stringify(resp), { status: 200 });
    });
    const r = await assinar(env, { id: "e1", razao_social: "Padaria Teste", cnpj: "11.222.333/0001-81", teste_ate: "2099-01-15", asaas_cliente: null, asaas_assinatura: null }, "essencial", "dono@ex.com", 2);
    expect(r.link).toBe("https://sandbox.asaas.com/i/1");
    expect(chamadas[0].url).toContain("api-sandbox.asaas.com/v3/customers");
    expect(chamadas[0].corpo).toMatchObject({ cpfCnpj: "11222333000181", externalReference: "e1" });
    expect(chamadas[1].corpo).toMatchObject({ customer: "cus_1", billingType: "UNDEFINED", value: 29, nextDueDate: "2099-01-15", cycle: "MONTHLY", externalReference: "e1" });
    expect(linha()).toMatchObject({ asaas_cliente: "cus_1", asaas_assinatura: "sub_1", asaas_plano: "essencial", plano: "teste", situacao: "teste" });
  });

  it("pagamento confirmado ativa o plano; atraso e cancelamento", async () => {
    const { env, banco, linha } = ambiente();
    banco.db.exec("UPDATE assinaturas SET asaas_assinatura = 'sub_1', asaas_plano = 'profissional' WHERE empresa_id = 'e1'");
    expect(await tratarEvento(env, { id: "ev1", event: "PAYMENT_CONFIRMED", payment: { id: "p1", subscription: "sub_1", status: "CONFIRMED", dueDate: "2027-01-31" } })).toContain("pago");
    expect(linha()).toMatchObject({ situacao: "ativa", plano: "profissional", periodo_ate: "2027-02-28" });
    await tratarEvento(env, { id: "ev2", event: "PAYMENT_OVERDUE", payment: { id: "p2", subscription: "sub_1", status: "OVERDUE", dueDate: "2027-02-28" } });
    expect(linha().situacao).toBe("atrasada");
    await tratarEvento(env, { id: "ev3", event: "PAYMENT_RECEIVED", payment: { id: "p2", subscription: "sub_1", status: "RECEIVED", dueDate: "2027-02-28" } });
    expect(linha()).toMatchObject({ situacao: "ativa", periodo_ate: "2027-03-28" });
    // Evento de outra integração da mesma conta (ex.: outro sistema no mesmo sandbox) não mexe em nada.
    expect(await tratarEvento(env, { id: "ev4", event: "PAYMENT_CONFIRMED", payment: { id: "x", subscription: "sub_outro", status: "CONFIRMED", dueDate: "2027-01-01" } })).toContain("ignorado");
    expect(await tratarEvento(env, { id: "ev5", event: "PAYMENT_CONFIRMED", payment: { id: "y", subscription: null, status: "CONFIRMED", dueDate: "2027-01-01" } })).toContain("ignorado");
  });

  it("cancelar mantém o acesso até o fim do período pago", async () => {
    const { env, banco, linha } = ambiente();
    banco.db.exec("UPDATE assinaturas SET asaas_assinatura = 'sub_1', situacao = 'ativa', plano = 'essencial', periodo_ate = '2099-02-10' WHERE empresa_id = 'e1'");
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ deleted: true }), { status: 200 }));
    await cancelar(env, "e1", "sub_1");
    expect(linha().situacao).toBe("ativa");
    expect(linha().cancelada_em).toBeTruthy();
    expect(await encerrarCanceladas(env)).toBe(0);
    banco.db.exec("UPDATE assinaturas SET periodo_ate = '2000-01-01' WHERE empresa_id = 'e1'");
    expect(await encerrarCanceladas(env)).toBe(1);
    expect(linha().situacao).toBe("cancelada");
  });

  it("cancelar uma assinatura agendada no teste não tira o teste", async () => {
    const { env, banco, linha } = ambiente();
    banco.db.exec("UPDATE assinaturas SET asaas_assinatura = 'sub_1', asaas_plano = 'essencial' WHERE empresa_id = 'e1'");
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ deleted: true }), { status: 200 }));
    await cancelar(env, "e1", "sub_1");
    expect(linha()).toMatchObject({ situacao: "teste", asaas_assinatura: null });
  });

  it("Negócio: o valor acompanha os funcionários ativos", async () => {
    const { env, banco } = ambiente();
    banco.db.exec("UPDATE assinaturas SET asaas_assinatura = 'sub_1', asaas_plano = 'negocio', plano = 'negocio', situacao = 'ativa' WHERE empresa_id = 'e1'");
    const cols = (banco.db.prepare("PRAGMA table_info(funcionarios)").all() as { name: string; notnull: number; dflt_value: unknown }[]).filter((c) => c.notnull && c.dflt_value === null && c.name !== "id" && c.name !== "empresa_id");
    for (let i = 0; i < 43; i++) {
      const extras = cols.map((c) => c.name);
      banco.db.prepare(`INSERT INTO funcionarios (id, empresa_id${extras.map((n) => `, ${n}`).join("")}) VALUES (?, 'e1'${extras.map(() => ", ?").join("")})`).run(`f${i}`, ...extras.map((n) => (n === "admissao" ? "2026-01-01" : `x${i}`)));
    }
    const puts: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      if (init.method === "PUT") puts.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ value: 89 }), { status: 200 });
    });
    expect(await sincronizarValores(env)).toBe(1);
    expect(puts[0]).toMatchObject({ value: 104, updatePendingPayments: true });
  });
});
