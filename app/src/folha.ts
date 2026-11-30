// Folha do mês do Cálculo em Dia Empresas: monta o holerite de cada funcionário a partir do cadastro
// e dos lançamentos do mês, usando o mesmo motor de cálculo do site (src/lib/trabalhista).
import { INSS_2026 } from "../../src/data/parametros-2026";
import { arred } from "../../src/lib/dinheiro";
import { type DadosHolerite, type Escala, type ResultadoHolerite, calcularHolerite } from "../../src/lib/trabalhista/holerite";
import { type DocumentoFolha, reciboProLabore } from "../../src/lib/trabalhista/recibos";
import { nomeCompetencia } from "../../src/lib/ui/documentos";

/** Versão das tabelas de INSS, IRRF e FGTS usada no cálculo (guardada em cada folha). */
export const VERSAO_TABELAS = "2026.1";

/** Rubricas que o usuário lança no mês. */
export const RUBRICAS = {
  he50: { nome: "Horas extras 50%", unidade: "h" },
  he100: { nome: "Horas extras 100%", unidade: "h" },
  noturnas: { nome: "Horas noturnas", unidade: "h" },
  faltas: { nome: "Faltas", unidade: "dias" },
  dsr: { nome: "DSR perdidos", unidade: "dias" },
  comissoes: { nome: "Comissões", unidade: "R$" },
  adiantamento: { nome: "Adiantamento pago", unidade: "R$" },
  pensao: { nome: "Pensão alimentícia", unidade: "R$" },
  plano_saude: { nome: "Plano de saúde", unidade: "R$" },
  provento: { nome: "Outro provento", unidade: "R$" },
  desconto: { nome: "Outro desconto", unidade: "R$" },
} as const;
export type Rubrica = keyof typeof RUBRICAS;

export interface Lancamento {
  rubrica: Rubrica;
  descricao?: string | null;
  quantidade?: number | null;
  valor?: number | null;
  incide?: number | null;
}

export interface FuncionarioFolha {
  id: string;
  nome: string;
  cargo: string | null;
  admissao: string;
  desligamento: string | null;
  tipo_salario: "mensal" | "hora";
  jornada_semanal: number;
  escala: string;
  dependentes_ir: number;
  filhos_salario_familia: number;
  vale_transporte: number;
  adiantamento_pct: number;
  insalubridade: number;
  periculosidade: number;
  /** Salário vigente no último dia da competência. */
  salario: number;
  /** Houve mudança de salário dentro do mês? */
  salarioMudouNoMes?: boolean;
}

const ultimoDia = (competencia: string) => {
  const [a, m] = competencia.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
};
export const inicioMes = (competencia: string) => `${competencia}-01`;
export const fimMes = ultimoDia;

/** O funcionário tem vínculo em algum dia da competência? */
export const ativoNaCompetencia = (f: { admissao: string; desligamento: string | null }, competencia: string) =>
  f.admissao <= fimMes(competencia) && (!f.desligamento || f.desligamento >= inicioMes(competencia));

/** Dias a pagar no mês comercial de 30 dias (admissão ou desligamento no meio do mês). */
export function diasNoMes(admissao: string, desligamento: string | null, competencia: string): number {
  const ini = inicioMes(competencia);
  const fim = fimMes(competencia);
  const primeiro = admissao > ini ? Math.min(30, Number(admissao.slice(8))) : 1;
  const ultimo = desligamento && desligamento < fim ? Math.min(30, Number(desligamento.slice(8))) : 30;
  return Math.max(0, ultimo - primeiro + 1);
}

export interface ItemFolha {
  funcionario: FuncionarioFolha;
  entrada: DadosHolerite;
  resultado: ResultadoHolerite;
  dias: number;
  avisos: string[];
}

/** Monta a entrada do motor de cálculo a partir do cadastro e dos lançamentos do mês. */
export function montarEntrada(f: FuncionarioFolha, lanc: Lancamento[], competencia: string): { entrada: DadosHolerite; dias: number; avisos: string[] } {
  const avisos: string[] = [];
  const soma = (r: Rubrica, campo: "quantidade" | "valor") =>
    arred(lanc.filter((l) => l.rubrica === r).reduce((t, l) => t + Math.max(0, Number(l[campo] ?? 0)), 0));
  const dias = diasNoMes(f.admissao, f.desligamento, competencia);
  const escala: Escala = f.escala === "5x2" ? "5x2" : "6x1";
  let salarioBase = f.salario;
  if (f.tipo_salario === "hora") {
    salarioBase = arred(f.salario * f.jornada_semanal * 5);
    avisos.push(`Horista: salário do mês calculado como ${f.jornada_semanal * 5} horas × valor da hora.`);
  }
  if (f.salarioMudouNoMes) avisos.push("O salário mudou dentro do mês: o cálculo usa o valor vigente no último dia.");
  if (f.desligamento && f.desligamento <= fimMes(competencia))
    avisos.push("Desligado neste mês: as verbas rescisórias ficam fora da folha. Use a calculadora de rescisão.");
  if (f.escala === "12x36" || f.escala === "outra") avisos.push("Escala 12x36 ou outra: o DSR sobre variáveis usa domingos e feriados.");

  // Adiantamento: o lançado no mês; se não houver, o percentual do cadastro (pago no dia 20).
  const lancouAdiant = lanc.some((l) => l.rubrica === "adiantamento");
  const adiantamento = lancouAdiant ? soma("adiantamento", "valor") : arred(((salarioBase / 30) * dias * (f.adiantamento_pct || 0)) / 100);

  const entrada: DadosHolerite = {
    competencia,
    salarioBase,
    jornadaSemanal: f.jornada_semanal,
    escala,
    diasTrabalhados: dias,
    faltas: soma("faltas", "quantidade"),
    dsrDescontados: soma("dsr", "quantidade"),
    horasExtras50: soma("he50", "quantidade"),
    horasExtras100: soma("he100", "quantidade"),
    horasNoturnas: soma("noturnas", "quantidade"),
    comissoes: soma("comissoes", "valor"),
    insalubridade: ([0, 10, 20, 40].includes(f.insalubridade) ? f.insalubridade : 0) as 0 | 10 | 20 | 40,
    periculosidade: !!f.periculosidade,
    dependentesIR: f.dependentes_ir,
    filhosSalarioFamilia: f.filhos_salario_familia,
    valeTransporte: f.vale_transporte,
    adiantamento,
    pensao: soma("pensao", "valor"),
    planoSaude: soma("plano_saude", "valor"),
    outrosProventos: lanc
      .filter((l) => l.rubrica === "provento" && Number(l.valor) > 0)
      .map((l) => ({ descricao: l.descricao || "Outro provento", valor: Number(l.valor), incide: l.incide !== 0 })),
    outrosDescontos: lanc
      .filter((l) => l.rubrica === "desconto" && Number(l.valor) > 0)
      .map((l) => ({ descricao: l.descricao || "Outro desconto", valor: Number(l.valor) })),
  };
  return { entrada, dias, avisos };
}

export function calcularItem(f: FuncionarioFolha, lanc: Lancamento[], competencia: string): ItemFolha {
  const { entrada, dias, avisos } = montarEntrada(f, lanc, competencia);
  const resultado = calcularHolerite(entrada);
  return { funcionario: f, entrada, resultado, dias, avisos: [...avisos, ...resultado.avisos] };
}

export interface EmpresaEncargos {
  regime: string;
  rat: number | null;
  fap: number | null;
  terceiros: number | null;
}

export interface SocioFolha {
  id: string;
  nome: string;
  pro_labore: number;
  dependentes_ir: number;
}

export interface ResumoFolha {
  funcionarios: number;
  totalVencimentos: number;
  totalDescontos: number;
  liquido: number;
  baseINSS: number;
  inssEmpregados: number;
  irrf: number;
  fgts: number;
  /** Encargo patronal sobre a folha de empregados (zero no Simples, que paga no DAS). */
  inssPatronal: number;
  ratAjustado: number;
  terceiros: number;
  proLabore: number;
  inssSocios: number;
  irrfSocios: number;
  inssPatronalSocios: number;
  custoTotal: number;
  avisos: string[];
}

/** Totais da folha e encargos da empresa, conforme o regime tributário. */
export function resumirFolha(emp: EmpresaEncargos, itens: ItemFolha[], socios: { socio: SocioFolha; recibo: DocumentoFolha }[] = []): ResumoFolha {
  const s = (f: (i: ItemFolha) => number) => arred(itens.reduce((t, i) => t + f(i), 0));
  const baseINSS = s((i) => i.resultado.baseINSS);
  const avisos: string[] = [];
  let inssPatronal = 0;
  let ratAjustado = 0;
  let terceiros = 0;
  let inssPatronalSocios = 0;
  const proLabore = arred(socios.reduce((t, x) => t + x.socio.pro_labore, 0));
  if (emp.regime === "presumido" || emp.regime === "real") {
    inssPatronal = arred(baseINSS * 0.2);
    const rat = emp.rat ?? 0;
    const fap = emp.fap ?? 1;
    ratAjustado = arred((baseINSS * rat * fap) / 100);
    terceiros = arred((baseINSS * (emp.terceiros ?? 0)) / 100);
    inssPatronalSocios = arred(proLabore * 0.2);
    if (emp.rat === null) avisos.push("Informe o RAT nos dados da empresa para calcular esse encargo.");
    if (emp.terceiros === null) avisos.push("Informe o percentual de terceiros nos dados da empresa para calcular esse encargo.");
  } else if (emp.regime === "mei") {
    inssPatronal = arred(baseINSS * 0.03);
    avisos.push("MEI com empregado: 3% de INSS patronal sobre o salário, além do FGTS.");
  } else {
    avisos.push("Simples Nacional: o INSS patronal já vem no DAS (anexos I, II, III e V). No anexo IV ele é pago à parte e não está nesta conta.");
  }
  const inssSocios = arred(socios.reduce((t, x) => t + (x.recibo.linhas.find((l) => l.codigo === "201")?.desconto ?? 0), 0));
  const irrfSocios = arred(socios.reduce((t, x) => t + (x.recibo.linhas.find((l) => l.codigo === "202")?.desconto ?? 0), 0));
  const fgts = s((i) => i.resultado.fgts);
  const totalVencimentos = s((i) => i.resultado.totalVencimentos);
  const salarioFamilia = s((i) => i.resultado.linhas.find((l) => l.codigo === "040")?.vencimento ?? 0);
  const custoTotal = arred(totalVencimentos - salarioFamilia + fgts + inssPatronal + ratAjustado + terceiros + proLabore + inssPatronalSocios);
  if (salarioFamilia > 0) avisos.push("O salário-família é pago pela empresa e descontado do INSS a recolher; por isso fica fora do custo.");
  return {
    funcionarios: itens.length,
    totalVencimentos,
    totalDescontos: s((i) => i.resultado.totalDescontos),
    liquido: s((i) => i.resultado.liquido),
    baseINSS,
    inssEmpregados: s((i) => i.resultado.inss),
    irrf: s((i) => i.resultado.irrf),
    fgts,
    inssPatronal,
    ratAjustado,
    terceiros,
    proLabore,
    inssSocios,
    irrfSocios,
    inssPatronalSocios,
    custoTotal,
    avisos,
  };
}

export const reciboSocio = (s: SocioFolha, competencia: string) =>
  reciboProLabore({ competencia, valor: s.pro_labore, dependentesIR: s.dependentes_ir }, nomeCompetencia(competencia));

export { INSS_2026, nomeCompetencia };
