import { describe, expect, it } from "vitest";
import { pagamentoFerias } from "../app/src/ferias";

describe("data de pagamento das férias: 2 dias úteis antes do início", () => {
  it("início numa segunda: paga na quinta anterior", () => {
    expect(pagamentoFerias("2026-12-14")).toBe("2026-12-10");
  });
  it("início numa quinta: paga na terça", () => {
    expect(pagamentoFerias("2026-12-17")).toBe("2026-12-15");
  });
  it("pula feriado nacional", () => {
    // 04/01/2027 (segunda): sexta 01/01 é feriado → 31/12 e 30/12
    expect(pagamentoFerias("2027-01-04")).toBe("2026-12-30");
    // 22/04/2027 (quinta): 21/04 é Tiradentes → 20/04 e 19/04
    expect(pagamentoFerias("2027-04-22")).toBe("2027-04-19");
  });
});

describe("data de pagamento gravada fora de lugar", () => {
  it("data velha (preenchida antes de mudar o início) volta para a regra dos 2 dias úteis", async () => {
    const { pagamentoDasFerias } = await import("../app/src/ferias");
    // Caso real do cadastro de teste: início 06/01/2027 com pagamento 05/12/2026.
    expect(pagamentoDasFerias("2027-01-06", "2026-12-05")).toBe("2027-01-04");
    // Data escolhida pela empresa, dentro do razoável, é mantida.
    expect(pagamentoDasFerias("2027-01-06", "2026-12-30")).toBe("2026-12-30");
    expect(pagamentoDasFerias("2027-01-06", null)).toBe("2027-01-04");
  });
});
