import { describe, expect, it } from "vitest";
import { type Periodo, conferirPedido, periodoPrincipal, periodos } from "../app/src/ferias";

describe("períodos aquisitivos", () => {
  it("calcula aquisitivo, concessivo e prazo para começar", () => {
    const ps = periodos("2025-03-10", "2026-11-30", []);
    expect(ps).toHaveLength(2);
    expect(ps[0]).toMatchObject({ inicio: "2025-03-10", fim: "2026-03-09", concessivoFim: "2027-03-09", limiteInicio: "2027-02-08", saldo: 30, situacao: "a-programar" });
    expect(ps[1].situacao).toBe("em-aquisicao");
    expect(periodoPrincipal(ps)?.inicio).toBe("2025-03-10");
  });
  it("atenção a 60 dias do prazo e vencida depois dele", () => {
    expect(periodos("2025-03-10", "2027-01-01", [])[0].situacao).toBe("atencao");
    expect(periodos("2025-03-10", "2027-02-09", [])[0].situacao).toBe("vencida");
  });
  it("gozos registrados reduzem o saldo e quitam o período", () => {
    const g = [{ id: "a", aquisitivo_inicio: "2025-03-10", gozo_inicio: "2026-06-01", dias: 20, abono_dias: 10 }];
    expect(periodos("2025-03-10", "2026-11-30", g)[0]).toMatchObject({ saldo: 0, situacao: "quitado" });
  });
  it("admissão em 29/02", () => {
    expect(periodos("2024-02-29", "2026-11-30", [])[0]).toMatchObject({ fim: "2025-02-28", concessivoFim: "2026-02-28" });
  });
});

describe("conferência do pedido", () => {
  const p: Periodo = periodos("2025-03-10", "2026-11-30", [])[0];
  const base = { aquisitivoInicio: p.inicio, inicioGozo: "2026-12-07", dias: 30, vender: false, adiantar13: false, pagamento: "2026-12-04", salario: 3000, media: 0, dependentesIR: 0 };
  it("pedido válido", () => expect(Object.keys(conferirPedido(base, p, "5x2").erros)).toHaveLength(0));
  it("pagamento atrasado avisa o prazo, sem prometer dobra (STF, ADPF 501)", () => {
    const av = conferirPedido({ ...base, pagamento: base.inicioGozo }, p, "5x2").avisos.join(" ");
    expect(av).toContain("art. 145");
    expect(av).not.toMatch(/dobro/);
  });
  it("vender 10 dias exige no máximo 20 de descanso", () => expect(conferirPedido({ ...base, vender: true }, p, "5x2").erros.dias).toBeDefined());
  it("fracionamento: algum período com 14 dias", () => expect(conferirPedido({ ...base, dias: 10 }, p, "5x2").erros.dias).toBeUndefined());
  it("fracionamento impossível", () => expect(conferirPedido({ ...base, dias: 10, vender: true }, p, "5x2").erros.dias).toMatch(/14 dias/));
  it("não começa antes de completar o período", () => expect(conferirPedido({ ...base, inicioGozo: "2026-03-01" }, p, "5x2").erros.inicio).toBeDefined());
  it("alerta início na véspera do repouso", () => expect(conferirPedido({ ...base, inicioGozo: "2026-12-11" }, p, "5x2").avisos.join(" ")).toMatch(/2 dias/));
});
