import { describe, expect, it } from "vitest";
import { chaves, cifrar, decifrar, marca, novoId, sha256, tokenAleatorio } from "../app/src/cripto";
import { numero, validarEmail, validarEmpresa, validarFuncionario, validarSalario } from "../app/src/validacao";

const SEGREDO = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i + 1)));

describe("criptografia", () => {
  it("cifra e decifra; o texto guardado não contém o dado", async () => {
    const k = await chaves(SEGREDO);
    const c = await cifrar(k, "52998224725");
    expect(c).toMatch(/^v1\./);
    expect(c).not.toContain("52998224725");
    expect(await decifrar(k, c)).toBe("52998224725");
  });
  it("cada cifragem usa um IV novo", async () => {
    const k = await chaves(SEGREDO);
    expect(await cifrar(k, "x")).not.toBe(await cifrar(k, "x"));
  });
  it("vazio continua vazio", async () => {
    const k = await chaves(SEGREDO);
    expect(await cifrar(k, "")).toBeNull();
    expect(await decifrar(k, null)).toBeNull();
  });
  it("outra chave não decifra", async () => {
    const k = await chaves(SEGREDO);
    const outra = await chaves(btoa(String.fromCharCode(...new Uint8Array(32).fill(9))));
    await expect(decifrar(outra, await cifrar(k, "segredo"))).rejects.toThrow();
  });
  it("HMAC é determinístico e depende da chave", async () => {
    const k = await chaves(SEGREDO);
    const outra = await chaves(btoa(String.fromCharCode(...new Uint8Array(32).fill(9))));
    expect(await marca(k, "52998224725")).toBe(await marca(k, "52998224725"));
    expect(await marca(k, "52998224725")).not.toBe(await marca(outra, "52998224725"));
  });
  it("exige chave de 32 bytes", async () => {
    await expect(chaves(btoa("curta"))).rejects.toThrow();
    expect(() => chaves(undefined)).toThrow();
  });
  it("tokens e ids aleatórios", async () => {
    expect(tokenAleatorio()).toHaveLength(43);
    expect(novoId()).toHaveLength(16);
    expect(tokenAleatorio()).not.toBe(tokenAleatorio());
    expect(await sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("validação", () => {
  it("números no formato brasileiro", () => {
    expect(numero("2.150,00")).toBe(2150);
    expect(numero("R$ 1.621,5")).toBe(1621.5);
    expect(numero("1621.50")).toBe(1621.5);
    expect(numero("")).toBeNull();
    expect(numero("abc")).toBeNull();
  });
  it("e-mail", () => {
    expect(validarEmail(" Dono@Exemplo.com ")).toBe("dono@exemplo.com");
    expect(validarEmail("sem-arroba")).toBeNull();
  });
  it("empresa: CNPJ e razão social obrigatórios; FAP no intervalo", () => {
    expect(validarEmpresa({ cnpj: "11111111111111", razao_social: "" }).erros).toMatchObject({ cnpj: expect.any(String), razao_social: expect.any(String) });
    expect(validarEmpresa({ cnpj: "11.222.333/0001-81", razao_social: "Padaria", fap: "3" }).erros?.fap).toBeDefined();
    const ok = validarEmpresa({ cnpj: "11.222.333/0001-81", razao_social: "Padaria", regime: "presumido", fap: "1,25", uf: "sp", acordo_42h: "1" });
    expect(ok.dados).toMatchObject({ cnpj: "11222333000181", regime: "presumido", fap: 1.25, uf: "SP", acordo_42h: 1 });
  });
  it("funcionário: CPF, admissão e salário no cadastro", () => {
    const e = validarFuncionario({ nome: "Ma", cpf: "123", admissao: "2026-02-30" }, true).erros!;
    expect(Object.keys(e).sort()).toEqual(["admissao", "cpf", "nome", "salario"]);
    const ok = validarFuncionario(
      { nome: "Maria  da Silva", cpf: "529.982.247-25", admissao: "2025-03-10", salario: "2.150,00", jornada_semanal: "42", dependentes_ir: "1", insalubridade: "20" },
      true,
    );
    expect(ok.dados).toMatchObject({ nome: "Maria da Silva", cpf: "52998224725", salario: 2150, jornada_semanal: 42, dependentes_ir: 1, insalubridade: 20 });
  });
  it("funcionário: jornada acima de 44h e nascimento depois da admissão", () => {
    const e = validarFuncionario({ nome: "Maria Silva", cpf: "52998224725", admissao: "2025-03-10", jornada_semanal: "48", nascimento: "2026-01-01" }, false).erros!;
    expect(e.jornada_semanal).toBeDefined();
    expect(e.nascimento).toBeDefined();
  });
  it("salário: vigência não pode ser antes da admissão", () => {
    expect(validarSalario({ vigencia: "2025-01-01", valor: "2000" }, "2025-03-10").erros?.vigencia).toBeDefined();
    expect(validarSalario({ vigencia: "2026-11-01", valor: "2.400,00", motivo: "promocao" }, "2025-03-10").dados).toEqual({ vigencia: "2026-11-01", valor: 2400, motivo: "promocao" });
  });
});
