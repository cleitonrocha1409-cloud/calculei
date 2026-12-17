// Folha do mês do Cálculo em Dia Empresas: monta o holerite de cada funcionário a partir do cadastro
// e dos lançamentos do mês, usando o mesmo motor de cálculo do site (src/lib/trabalhista).
import { INSS_2026 } from "../../src/data/parametros-2026";
import { arred } from "../../src/lib/dinheiro";
import { type DadosHolerite, type Escala, type ResultadoHolerite, calcularHolerite, feriadosNacionais as feriadosDoAno } from "../../src/lib/trabalhista/holerite";
import { type DocumentoFolha, recibo13, reciboProLabore } from "../../src/lib/trabalhista/recibos";
import { nomeCompetencia } from "../../src/lib/ui/documentos";
import type { FeriasDoMes } from "./ferias-folha";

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
  media13: { nome: "Média de variáveis", unidade: "R$" },
  primeira13: { nome: "1ª parcela paga", unidade: "R$" },
} as const;

/** Tipos de folha. O 13º usa a competência de novembro (1ª parcela) e de dezembro (2ª). */
export const TIPOS_FOLHA = {
  mensal: "Folha mensal",
  "13-1": "13º salário – 1ª parcela",
  "13-2": "13º salário – 2ª parcela",
} as const;
export type TipoFolha = keyof typeof TIPOS_FOLHA;
export const competenciaDoTipo = (tipo: TipoFolha, ano: number, mes: string) =>
  tipo === "13-1" ? `${ano}-11` : tipo === "13-2" ? `${ano}-12` : mes;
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
  entrada: DadosHolerite | Record<string, unknown>;
  resultado: ResultadoHolerite;
  /** Dias pagos no mês (folha mensal) ou avos (13º). */
  dias: number;
  avisos: string[];
  /** Recibo próprio (13º): título, bases e declaração para imprimir. */
  documento?: DocumentoFolha;
}

/** Monta a entrada do motor de cálculo a partir do cadastro e dos lançamentos do mês. */
export function montarEntrada(
  f: FuncionarioFolha,
  lanc: Lancamento[],
  competencia: string,
  ferias?: FeriasDoMes,
): { entrada: DadosHolerite; dias: number; avisos: string[] } {
  const avisos: string[] = [];
  const soma = (r: Rubrica, campo: "quantidade" | "valor") =>
    arred(lanc.filter((l) => l.rubrica === r).reduce((t, l) => t + Math.max(0, Number(l[campo] ?? 0)), 0));
  const diasContrato = diasNoMes(f.admissao, f.desligamento, competencia);
  // Dias de férias saem do salário do mês: foram pagos antes, no recibo de férias (CLT, art. 145).
  const dias = Math.max(0, diasContrato - (ferias?.dias ?? 0));
  const escala: Escala = f.escala === "5x2" ? "5x2" : "6x1";
  let salarioBase = f.salario;
  if (f.tipo_salario === "hora") {
    salarioBase = arred(f.salario * f.jornada_semanal * 5);
    avisos.push(`Horista: salário do mês calculado como ${f.jornada_semanal * 5} horas × valor da hora.`);
  }
  if (f.salarioMudouNoMes) avisos.push("O salário mudou dentro do mês: o cálculo usa o valor vigente no último dia.");
  if (f.desligamento && f.desligamento <= fimMes(competencia))
    avisos.push("Desligado neste mês: calcule a rescisão no cadastro do funcionário. Depois de calculada, ele sai desta folha e o mês é pago no termo de rescisão.");
  if (f.escala === "12x36" || f.escala === "outra")
    avisos.push(competencia >= "2026-12" ? "Escala 12x36 ou outra: o DSR sobre variáveis usa domingos, sábados (a partir de 16/12/2026) e feriados; confira a convenção." : "Escala 12x36 ou outra: o DSR sobre variáveis usa domingos e feriados.");
  if (competencia >= "2026-12") {
    if (f.escala === "6x1") avisos.push("Escala 6x1 no cadastro: a partir de 16/12/2026 ela só vale com acordo ou convenção coletiva e duas folgas por semana na média do mês (EC 141/2026).");
    const teto = competencia >= "2027-12" ? 40 : 42;
    if (f.jornada_semanal > teto)
      avisos.push(`Jornada de ${f.jornada_semanal} horas no cadastro: o limite agora é de ${teto} horas. A hora é calculada com o divisor ${teto * 5} (Decreto 13.173/2026); atualize a jornada no cadastro.`);
    if (f.tipo_salario === "hora" && f.jornada_semanal > teto)
      avisos.push(`Horista: com a jornada menor, o salário do mês não pode cair (EC 141/2026). Reajuste o valor da hora em ${f.jornada_semanal}/${teto} ao atualizar a jornada.`);
  }

  // Adiantamento: o lançado no mês; se não houver, o percentual do cadastro (pago no dia 20).
  const lancouAdiant = lanc.some((l) => l.rubrica === "adiantamento");
  const adiantamento = lancouAdiant ? soma("adiantamento", "valor") : arred(((salarioBase / 30) * dias * (f.adiantamento_pct || 0)) / 100);

  const entrada: DadosHolerite = {
    competencia,
    salarioBase,
    jornadaSemanal: f.jornada_semanal,
    escala,
    diasTrabalhados: dias,
    diasContrato,
    feriasNoMes: ferias,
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

export function calcularItem(f: FuncionarioFolha, lanc: Lancamento[], competencia: string, ferias?: FeriasDoMes): ItemFolha {
  const { entrada, dias, avisos } = montarEntrada(f, lanc, competencia, ferias);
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
    // INSS devido na competência: o do holerite mais o retido no recibo das férias gozadas no mês.
    inssEmpregados: s((i) => i.resultado.inssDevido ?? i.resultado.inss),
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

/** 13º salário de um funcionário (1ª ou 2ª parcela), no mesmo formato da folha mensal. */
export function calcularItem13(
  f: FuncionarioFolha,
  lanc: Lancamento[],
  parcela: 1 | 2,
  ano: number,
  padrao: { media?: { soma: number; meses: number }; primeiraPaga?: number; adiantadoNasFerias?: number } = {},
): ItemFolha {
  const avisos: string[] = [];
  const salario = f.tipo_salario === "hora" ? arred(f.salario * f.jornada_semanal * 5) : f.salario;
  if (f.tipo_salario === "hora") avisos.push(`Horista: 13º sobre ${f.jornada_semanal * 5} horas × valor da hora.`);
  const lMedia = lanc.find((l) => l.rubrica === "media13");
  let media = 0;
  if (lMedia) media = Math.max(0, Number(lMedia.valor ?? 0));
  else if (padrao.media && padrao.media.meses > 0) {
    media = arred(padrao.media.soma / padrao.media.meses);
    if (media > 0) avisos.push(`Média de variáveis calculada de ${padrao.media.meses} ${padrao.media.meses === 1 ? "folha fechada" : "folhas fechadas"} do ano (horas extras, adicional noturno, comissões e DSR).`);
  }
  const lPrim = lanc.find((l) => l.rubrica === "primeira13");
  const nasFerias = arred(Math.max(0, padrao.adiantadoNasFerias ?? 0));
  let primeiraPaga: number | undefined;
  if (parcela === 2) {
    if (lPrim) primeiraPaga = Math.max(0, Number(lPrim.valor ?? 0));
    else if (padrao.primeiraPaga !== undefined) {
      primeiraPaga = arred(padrao.primeiraPaga + nasFerias);
      avisos.push(
        nasFerias
          ? `1ª parcela descontada: folha da 1ª parcela fechada no sistema mais ${nasFerias.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} adiantados nas férias.`
          : "1ª parcela descontada conforme a folha da 1ª parcela fechada no sistema.",
      );
    } else if (nasFerias) {
      // Sem folha da 1ª parcela: o que foi pago nas férias, completado até a metade (o que a folha de novembro pagaria).
      const metade = recibo13({ parcela: 1, ano, salario, mediaVariaveis: media, admissao: f.admissao }).totalVencimentos;
      primeiraPaga = Math.max(metade, nasFerias);
      avisos.push(`Sem folha da 1ª parcela fechada no sistema: foi descontado o adiantamento das férias completado até a metade do 13º. Ajuste se pagou outro valor.`);
    } else avisos.push("Sem folha da 1ª parcela fechada no sistema: foi descontada a metade do 13º. Ajuste se pagou outro valor.");
  }
  const doc = recibo13({
    parcela,
    ano,
    salario,
    mediaVariaveis: media,
    admissao: f.admissao,
    dependentesIR: f.dependentes_ir,
    primeiraPaga,
    adiantadoNasFerias: parcela === 1 ? nasFerias : undefined,
  });
  const total = doc.linhas.find((l) => l.codigo === "060" || l.codigo === "061")?.vencimento ?? 0;
  const avos = Number(doc.linhas[0]?.referencia.split("/")[0] ?? 0);
  const inss = doc.linhas.find((l) => l.codigo === "201")?.desconto ?? 0;
  const irrf = doc.linhas.find((l) => l.codigo === "202")?.desconto ?? 0;
  const primeira = doc.linhas.find((l) => l.codigo === "215")?.desconto ?? 0;
  const baseFGTS = parcela === 1 ? total : arred(total - primeira);
  const baseINSS = parcela === 1 ? 0 : total; // INSS do 13º é recolhido em dezembro, sobre o valor integral
  const resultado: ResultadoHolerite = {
    linhas: doc.linhas,
    totalVencimentos: doc.totalVencimentos,
    totalDescontos: doc.totalDescontos,
    liquido: doc.liquido,
    baseINSS,
    baseFGTS,
    fgts: arred(baseFGTS * 0.08),
    baseIRRF: 0,
    faixaIRRF: "",
    inss,
    inssDevido: inss,
    irrf,
    diasUteis: 0,
    diasDescanso: 0,
    valorHora: 0,
    avisos: [],
  };
  return {
    funcionario: f,
    entrada: { parcela, ano, salario, media, primeiraPaga: primeiraPaga ?? null },
    resultado,
    dias: avos,
    avisos: [...avisos, ...doc.avisos.slice(0, 1)],
    documento: doc,
  };
}

/** Códigos de vencimentos variáveis que entram na média do 13º e das férias. */
export const CODIGOS_VARIAVEIS = ["010", "011", "015", "020", "021"];

export { INSS_2026, nomeCompetencia };

// Guias e prazos ----------------------------------------------------------------


/** Dia útil no próprio dia ou antes (FGTS Digital e DARF antecipam quando o vencimento cai em dia sem expediente bancário). */
export function diaUtilAnterior(dataISO: string): string {
  let d = new Date(`${dataISO}T12:00:00Z`);
  for (let i = 0; i < 10; i++) {
    const s = d.toISOString().slice(0, 10);
    const w = d.getUTCDay();
    if (w !== 0 && w !== 6 && !feriadosDoAno(d.getUTCFullYear()).includes(s)) return s;
    d = new Date(d.getTime() - 86_400_000);
  }
  return dataISO;
}

/** Dia útil no próprio dia ou depois (o DAS do Simples é prorrogado quando cai em dia sem expediente). */
export function diaUtilPosterior(dataISO: string): string {
  let d = new Date(`${dataISO}T12:00:00Z`);
  for (let i = 0; i < 10; i++) {
    const s = d.toISOString().slice(0, 10);
    const w = d.getUTCDay();
    if (w !== 0 && w !== 6 && !feriadosDoAno(d.getUTCFullYear()).includes(s)) return s;
    d = new Date(d.getTime() + 86_400_000);
  }
  return dataISO;
}

/** Códigos das guias. A rotina de lembretes envia todos estes (não deixe um código novo fora daqui). */
// "dctfweb" (INSS + IRRF somados) não é mais gerado; fica na lista para lembretes antigos.
// "rescisao" é o pagamento das verbas rescisórias (prazo do art. 477, § 6º).
export const CODIGOS_GUIA = ["fgts", "inss", "irrf", "das", "inss13", "irrf13", "rescisao", "dctfweb"] as const;
export type PagamentoSalario = "mes-seguinte" | "mesmo-mes";

/** Portal oficial onde a guia do FGTS (GFD) é emitida. O app não emite a guia: não há API pública. */
export const PORTAL_FGTS = "https://fgtsdigital.sistema.gov.br";

export interface Guia {
  codigo: (typeof CODIGOS_GUIA)[number];
  nome: string;
  vencimento: string;
  valor: number | null;
  detalhe: string;
  /** Site oficial onde a guia é emitida, quando houver. */
  portal?: { texto: string; url: string };
}

/** Guias da folha: FGTS Digital, DCTFWeb (INSS e IRRF) e, no Simples, o DAS. */
export function guiasDaFolha(tipo: string, competencia: string, regime: string, r: ResumoFolha, salarioFamilia = 0, pagamentoSalario: PagamentoSalario = "mes-seguinte"): Guia[] {
  const [a, m] = competencia.split("-").map(Number);
  const proximo = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
  const dia20Seguinte = diaUtilAnterior(`${proximo}-20`);
  const guias: Guia[] = [];
  if (r.fgts > 0)
    guias.push({
      codigo: "fgts",
      nome: "FGTS (FGTS Digital)",
      vencimento: dia20Seguinte,
      valor: r.fgts,
      detalhe: "8% sobre a remuneração. A guia (GFD) é emitida no FGTS Digital, com os dados enviados ao eSocial: confira se o valor bate com este.",
      portal: { texto: "Abrir o FGTS Digital", url: PORTAL_FGTS },
    });
  const inssTotal = arred(r.inssEmpregados + r.inssPatronal + r.ratAjustado + r.terceiros + r.inssSocios + r.inssPatronalSocios - salarioFamilia);
  const irrf = arred(r.irrf + r.irrfSocios);
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (tipo === "13-2") {
    // 2ª parcela do 13º: INSS e IRRF têm prazos diferentes e não podem ser somados num único vencimento.
    // INSS: até 20/12, antecipado se não houver expediente bancário (IN RFB 2.110/2022; DCTFWeb anual do 13º).
    if (inssTotal > 0)
      guias.push({
        codigo: "inss13",
        nome: "INSS do 13º (DCTFWeb anual)",
        vencimento: diaUtilAnterior(`${a}-12-20`),
        valor: inssTotal,
        detalhe: `Contribuições sobre o 13º: INSS dos empregados e da empresa${salarioFamilia ? " (já descontado o salário-família)" : ""}. Confira no eSocial e na DCTFWeb antes de pagar.`,
      });
    // IRRF: fato gerador no pagamento (dezembro); entra na apuração mensal de dezembro e vence no último dia útil
    // do 2º decêndio de janeiro (Lei 11.196/2005, art. 70, I, "e").
    if (irrf > 0)
      guias.push({
        codigo: "irrf13",
        nome: "IRRF do 13º (DCTFWeb de dezembro)",
        vencimento: diaUtilAnterior(`${a + 1}-01-20`),
        valor: irrf,
        detalhe: `Imposto de renda retido na 2ª parcela do 13º (${brl(irrf)}). Entra no DARF da DCTFWeb de dezembro, junto com o IRRF dos demais pagamentos do mês.`,
      });
  } else if (tipo === "mensal") {
    // Folha mensal: INSS pela competência (DCTFWeb do mês da folha, vence dia 20 do mês seguinte).
    if (inssTotal > 0)
      guias.push({
        codigo: "inss",
        nome: "INSS da folha (DCTFWeb)",
        vencimento: dia20Seguinte,
        valor: inssTotal,
        detalhe: `INSS dos empregados e da empresa${salarioFamilia ? " (já descontado o salário-família)" : ""}. Confira no eSocial e na DCTFWeb antes de pagar.`,
      });
    // IRRF pelo mês do pagamento (regime de caixa): salários pagos no mês seguinte entram na apuração desse mês
    // e vencem no último dia útil do 2º decêndio do mês subsequente (Lei 11.196/2005, art. 70, I, "e").
    if (irrf > 0) {
      const mesPagto = pagamentoSalario === "mesmo-mes" ? competencia : proximo;
      const [pa, pm] = mesPagto.split("-").map(Number);
      const depois = pm === 12 ? `${pa + 1}-01` : `${pa}-${String(pm + 1).padStart(2, "0")}`;
      const nomeMesPagto = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"][pm - 1];
      guias.push({
        codigo: "irrf",
        nome: `IRRF dos salários (DCTFWeb de ${nomeMesPagto})`,
        vencimento: diaUtilAnterior(`${depois}-20`),
        valor: irrf,
        detalhe: `Imposto retido nos salários e no pró-labore (${brl(irrf)}). Segue o mês do pagamento: ${pagamentoSalario === "mesmo-mes" ? "pagos no próprio mês" : "pagos no mês seguinte, até o 5º dia útil"}. Entra no DARF da DCTFWeb de ${nomeMesPagto}, junto com o INSS da folha desse mês.`,
      });
    }
  }
  if (tipo === "mensal" && (regime === "simples" || regime === "mei"))
    guias.push({
      codigo: "das",
      nome: regime === "mei" ? "DAS-MEI" : "DAS (Simples Nacional)",
      vencimento: diaUtilPosterior(`${proximo}-20`),
      valor: null,
      detalhe: "O valor depende do faturamento e é calculado no PGDAS-D (ou fixo no MEI).",
    });
  return guias;
}
