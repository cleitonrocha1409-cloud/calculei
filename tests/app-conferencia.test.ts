import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { conferenciasDaFolha, excluirFolhaRascunho, marcarConferido, registrarCienciaFerias } from "../app/src/dados";
import { feriadosDaEmpresa } from "../app/src/feriados-empresa";
import { type Periodo, conferirPedido, periodos } from "../app/src/ferias";
import { avisoMei } from "../app/src/paginas";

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
    INSERT INTO folhas (id, empresa_id, competencia, tipo, situacao, versao_tabelas) VALUES ('f1', 'e1', '2026-12', 'mensal', 'rascunho', '2026.1');`);
  return { env: { APP } as never, db };
}

describe("conferência da folha", () => {
  it("marca, troca e desmarca por funcionário", async () => {
    const { env } = ambiente();
    await marcarConferido(env, "f1", "a", "sem-alteracao", "u1");
    await marcarConferido(env, "f1", "b", "lancado", "u1");
    await marcarConferido(env, "f1", "a", "lancado", "u1");
    let m = await conferenciasDaFolha(env, "f1");
    expect([...m.entries()].sort()).toEqual([["a", "lancado"], ["b", "lancado"]]);
    await marcarConferido(env, "f1", "b", null, "u1");
    m = await conferenciasDaFolha(env, "f1");
    expect(m.has("b")).toBe(false);
    expect(m.size).toBe(1);
  });
  it("excluir o rascunho apaga a conferência", async () => {
    const { env, db } = ambiente();
    await marcarConferido(env, "f1", "a", "sem-alteracao", "u1");
    expect(await excluirFolhaRascunho(env, "e1", "f1")).toBe(true);
    expect((db.prepare("SELECT COUNT(*) AS n FROM folha_conferencia").get() as { n: number }).n).toBe(0);
  });
  it("outra empresa não apaga a conferência de quem não é dela", async () => {
    const { env } = ambiente();
    await marcarConferido(env, "f1", "a", "sem-alteracao", "u1");
    expect(await excluirFolhaRascunho(env, "e2", "f1")).toBe(false);
    expect((await conferenciasDaFolha(env, "f1")).size).toBe(1);
  });
});

describe("aviso e ciência das férias", () => {
  const p: Periodo = periodos("2025-03-10", "2026-11-30", [])[0];
  const base = { aquisitivoInicio: p.inicio, inicioGozo: "2026-12-07", dias: 30, vender: false, adiantar13: false, pagamento: "2026-12-04", salario: 3000, media: 0, dependentesIR: 0 };

  it("aviso com menos de 30 dias de antecedência gera alerta (art. 135)", () => {
    const av = conferirPedido({ ...base, avisoEm: "2026-11-20" }, p, "5x2").avisos.join(" ");
    expect(av).toContain("art. 135");
    expect(av).toContain("07/11/2026");
  });
  it("aviso com 30 dias ou mais não gera alerta", () => {
    expect(conferirPedido({ ...base, avisoEm: "2026-11-07" }, p, "5x2").avisos.join(" ")).not.toContain("art. 135");
  });

  it("carrega feriados estaduais e do município da empresa", async () => {
    const m = await feriadosDaEmpresa({ uf: "SP", municipio: "são paulo" }, [2028]);
    expect(m.get("2028-07-09")).toBeDefined(); // estadual
    expect(m.has("2028-01-25")).toBe(true); // aniversário de São Paulo
    expect((await feriadosDaEmpresa({ uf: null, municipio: null }, [2028])).size).toBe(0);
  });

  it("início antes de feriado municipal gera alerta do art. 134, § 3º", async () => {
    const locais = await feriadosDaEmpresa({ uf: "SP", municipio: "São Paulo" }, [2028]);
    const pedido = { ...base, inicioGozo: "2028-01-24" }; // segunda; 25/01 é feriado em São Paulo
    expect(conferirPedido(pedido, p, "6x1").avisos.join(" ")).not.toContain("134");
    const av = conferirPedido(pedido, p, "6x1", locais).avisos.join(" ");
    expect(av).toContain("134");
    expect(av).toContain("25/01");
  });

  it("ciência só vale para férias da própria empresa", async () => {
    const { env, db } = ambiente();
    db.exec(`INSERT INTO funcionarios (id, empresa_id, nome, cpf_cifrado, cpf_hash, admissao) VALUES ('x', 'e1', 'Ana', 'c', 'h', '2025-01-01');
      INSERT INTO ferias (id, funcionario_id, aquisitivo_inicio, aquisitivo_fim, gozo_inicio, dias) VALUES ('r1', 'x', '2025-01-01', '2025-12-31', '2026-12-14', 30);`);
    expect(await registrarCienciaFerias(env, "e2", "r1", "2026-11-10")).toBe(false);
    expect(await registrarCienciaFerias(env, "e1", "r1", "2026-11-10")).toBe(true);
    expect((db.prepare("SELECT ciencia_em FROM ferias WHERE id = 'r1'").get() as { ciencia_em: string }).ciencia_em).toBe("2026-11-10");
  });
});

describe("MEI: um único empregado (LC 123/2006, art. 18-C)", () => {
  it("avisa sobre o salário no primeiro e sobre o desenquadramento no segundo", () => {
    expect(avisoMei(0)).toContain("salário mínimo");
    expect(avisoMei(1)).toContain("só um empregado");
  });
});
