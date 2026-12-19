import { describe, expect, it } from "vitest";
// @ts-expect-error módulo JS do worker
import { limparMetrica } from "../worker/index.js";

describe("contagem própria de audiência", () => {
  const agora = Date.parse("2026-12-20T02:30:00Z"); // 19/12, 23h30 em Brasília
  it("aceita um evento válido e usa o dia de Brasília", () => {
    expect(limparMetrica({ e: "entrada", p: "/trabalhista/gerador-de-holerite", c: "anuncio-google", d: "Gerar Holerite Online!" }, agora)).toEqual({
      dia: "2026-12-19",
      evento: "entrada",
      pagina: "/trabalhista/gerador-de-holerite/",
      canal: "anuncio-google",
      detalhe: "gerar holerite online",
    });
  });
  it("ignora eventos fora da lista e corrige canal e página", () => {
    expect(limparMetrica({ e: "qualquer", p: "/" }, agora)).toBeNull();
    const m = limparMetrica({ e: "pagina", p: "https://x.com/a", c: "<script>" }, agora);
    expect(m).toMatchObject({ pagina: "/", canal: "outro", detalhe: "" });
    expect(limparMetrica({ e: "pagina", p: "/guia.pdf?x=1", c: "utm-contador" }, agora)).toMatchObject({ pagina: "/guia.pdf", canal: "utm-contador" });
  });
  it("limita o tamanho do detalhe", () => {
    expect(limparMetrica({ e: "gerar_documento", p: "/", d: "a".repeat(100) }, agora).detalhe).toHaveLength(40);
  });
});
