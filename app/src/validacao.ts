// Validação dos formulários do Cálculo em Dia Empresas. Cada função devolve { dados } ou { erros }.
import { cnpjValido, cpfValido } from "../../src/lib/ui/documentos";

export type Campos = Record<string, string | undefined>;
export type Resultado<T> = { dados: T; erros?: undefined } | { dados?: undefined; erros: Record<string, string> };

const limpa = (v: string | undefined, max = 120) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);
const digitos = (v: string | undefined) => String(v ?? "").replace(/\D/g, "");
const dataISO = (v: string | undefined) => {
  const t = String(v ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
  const d = new Date(`${t}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t ? null : t;
};
/** Aceita "1.234,56", "1234,56" e "1234.56". */
export const numero = (v: string | undefined): number | null => {
  let t = String(v ?? "").trim().replace(/\s|R\$/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

export const REGIMES = ["simples", "presumido", "real", "mei"] as const;
export const PAPEIS = ["dono", "contador", "auxiliar"] as const;
export const MOTIVOS_SALARIO = ["admissao", "reajuste", "promocao", "dissidio", "correcao"] as const;
export const ESCALAS = ["5x2", "6x1", "12x36", "outra"] as const;
export const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");

export function validarEmail(v: string | undefined): string | null {
  const e = String(v ?? "").trim().toLowerCase();
  return /^[^\s@]{1,64}@[^\s@]+\.[a-z]{2,}$/.test(e) && e.length <= 254 ? e : null;
}

export interface DadosEmpresa {
  cnpj: string;
  razao_social: string;
  nome_fantasia: string | null;
  regime: (typeof REGIMES)[number];
  rat: number | null;
  fap: number | null;
  terceiros: number | null;
  uf: string | null;
  municipio: string | null;
  convencao: string | null;
  acordo_42h: number;
}

export function validarEmpresa(c: Campos): Resultado<DadosEmpresa> {
  const erros: Record<string, string> = {};
  const cnpj = digitos(c.cnpj);
  if (!cnpjValido(cnpj)) erros.cnpj = "Confira o CNPJ.";
  const razao_social = limpa(c.razao_social, 150);
  if (razao_social.length < 2) erros.razao_social = "Informe a razão social.";
  const regime = (REGIMES as readonly string[]).includes(c.regime ?? "") ? (c.regime as DadosEmpresa["regime"]) : "simples";
  const pct = (campo: string, min: number, max: number) => {
    const n = numero(c[campo]);
    if (n === null) return null;
    if (n < min || n > max) erros[campo] = `Use um valor entre ${min} e ${max}.`;
    return n;
  };
  const rat = pct("rat", 0, 3);
  const fap = pct("fap", 0.5, 2);
  const terceiros = pct("terceiros", 0, 6);
  const uf = UFS.includes(String(c.uf ?? "").toUpperCase()) ? String(c.uf).toUpperCase() : null;
  if (Object.keys(erros).length) return { erros };
  return {
    dados: {
      cnpj,
      razao_social,
      nome_fantasia: limpa(c.nome_fantasia, 150) || null,
      regime,
      rat,
      fap,
      terceiros,
      uf,
      municipio: limpa(c.municipio, 80) || null,
      convencao: limpa(c.convencao, 200) || null,
      acordo_42h: c.acordo_42h ? 1 : 0,
    },
  };
}

export interface DadosFuncionario {
  nome: string;
  cpf: string;
  pis: string | null;
  nascimento: string | null;
  banco: string | null;
  cargo: string | null;
  cbo: string | null;
  admissao: string;
  tipo_salario: "mensal" | "hora";
  jornada_semanal: number;
  escala: (typeof ESCALAS)[number];
  dependentes_ir: number;
  filhos_salario_familia: number;
  vale_transporte: number;
  adiantamento_pct: number;
  insalubridade: 0 | 10 | 20 | 40;
  periculosidade: number;
  /** Só no cadastro: salário inicial. */
  salario: number | null;
}

export function validarFuncionario(c: Campos, cadastro: boolean): Resultado<DadosFuncionario> {
  const erros: Record<string, string> = {};
  const nome = limpa(c.nome, 120);
  if (nome.length < 3) erros.nome = "Informe o nome completo.";
  const cpf = digitos(c.cpf);
  if (!cpfValido(cpf)) erros.cpf = "Confira o CPF.";
  const pis = digitos(c.pis) || null;
  if (pis && pis.length !== 11) erros.pis = "O PIS tem 11 dígitos.";
  const nascimento = c.nascimento ? dataISO(c.nascimento) : null;
  if (c.nascimento && !nascimento) erros.nascimento = "Data inválida.";
  const admissao = dataISO(c.admissao);
  if (!admissao) erros.admissao = "Informe a data de admissão.";
  if (nascimento && admissao && nascimento >= admissao) erros.nascimento = "O nascimento deve ser antes da admissão.";
  const tipo_salario = c.tipo_salario === "hora" ? "hora" : "mensal";
  const jornada_semanal = numero(c.jornada_semanal) ?? 44;
  if (jornada_semanal <= 0 || jornada_semanal > 44) erros.jornada_semanal = "Jornada entre 1 e 44 horas por semana.";
  const escala = (ESCALAS as readonly string[]).includes(c.escala ?? "") ? (c.escala as DadosFuncionario["escala"]) : "5x2";
  const inteiro = (campo: string, max: number) => {
    const n = numero(c[campo]) ?? 0;
    if (!Number.isInteger(n) || n < 0 || n > max) erros[campo] = `Use um número inteiro de 0 a ${max}.`;
    return n;
  };
  const dependentes_ir = inteiro("dependentes_ir", 20);
  const filhos_salario_familia = inteiro("filhos_salario_familia", 20);
  const vale_transporte = numero(c.vale_transporte) ?? 0;
  if (vale_transporte < 0) erros.vale_transporte = "Valor inválido.";
  const adiantamento_pct = numero(c.adiantamento_pct) ?? 0;
  if (adiantamento_pct < 0 || adiantamento_pct > 60) erros.adiantamento_pct = "Use de 0% a 60%.";
  const ins = Number(c.insalubridade ?? 0);
  const insalubridade = ([0, 10, 20, 40].includes(ins) ? ins : 0) as DadosFuncionario["insalubridade"];
  let salario: number | null = null;
  if (cadastro) {
    salario = numero(c.salario);
    if (salario === null || salario <= 0) erros.salario = "Informe o salário.";
  }
  if (Object.keys(erros).length) return { erros };
  return {
    dados: {
      nome,
      cpf,
      pis,
      nascimento,
      banco: limpa(c.banco, 120) || null,
      cargo: limpa(c.cargo, 80) || null,
      cbo: digitos(c.cbo).slice(0, 6) || null,
      admissao: admissao!,
      tipo_salario,
      jornada_semanal,
      escala,
      dependentes_ir,
      filhos_salario_familia,
      vale_transporte,
      adiantamento_pct,
      insalubridade,
      periculosidade: c.periculosidade ? 1 : 0,
      salario,
    },
  };
}

export function validarSalario(c: Campos, admissao: string): Resultado<{ vigencia: string; valor: number; motivo: string }> {
  const erros: Record<string, string> = {};
  const vigencia = dataISO(c.vigencia);
  if (!vigencia) erros.vigencia = "Informe a data de vigência.";
  else if (vigencia < admissao) erros.vigencia = "A vigência não pode ser antes da admissão.";
  const valor = numero(c.valor);
  if (valor === null || valor <= 0) erros.valor = "Informe o novo salário.";
  const motivo = (MOTIVOS_SALARIO as readonly string[]).includes(c.motivo ?? "") ? c.motivo! : "reajuste";
  if (Object.keys(erros).length) return { erros };
  return { dados: { vigencia: vigencia!, valor: valor!, motivo } };
}

export function validarDesligamento(c: Campos, admissao: string): Resultado<{ data: string; motivo: string }> {
  const data = dataISO(c.data);
  if (!data) return { erros: { data: "Informe a data de desligamento." } };
  if (data < admissao) return { erros: { data: "A data deve ser depois da admissão." } };
  return { dados: { data, motivo: limpa(c.motivo, 60) || "nao-informado" } };
}

export function validarSocio(c: Campos): Resultado<{ nome: string; cpf: string; pro_labore: number; dependentes_ir: number }> {
  const erros: Record<string, string> = {};
  const nome = limpa(c.nome, 120);
  if (nome.length < 3) erros.nome = "Informe o nome completo.";
  const cpf = digitos(c.cpf);
  if (!cpfValido(cpf)) erros.cpf = "Confira o CPF.";
  const pro_labore = numero(c.pro_labore) ?? 0;
  if (pro_labore < 0) erros.pro_labore = "Valor inválido.";
  const dependentes_ir = numero(c.dependentes_ir) ?? 0;
  if (!Number.isInteger(dependentes_ir) || dependentes_ir < 0 || dependentes_ir > 20) erros.dependentes_ir = "Número inválido.";
  if (Object.keys(erros).length) return { erros };
  return { dados: { nome, cpf, pro_labore, dependentes_ir } };
}
