// Rescisão dentro do app: usa o mesmo motor da calculadora do site e acrescenta o prazo de pagamento,
// as guias do desligamento e os dados que o app já conhece (férias, 1ª parcela do 13º, médias).
import { SALARIO_MINIMO_2026 } from "../../src/data/parametros-2026";
import { arred } from "../../src/lib/dinheiro";
import { type Aviso, type EntradaRescisao, type ResultadoRescisao, type TipoRescisao, calcularRescisao } from "../../src/lib/trabalhista/rescisao";
import type { Periodo } from "./ferias";
import { type Guia, PORTAL_FGTS, diaUtilAnterior } from "./folha";

/** Motivos de desligamento do cadastro (o mesmo valor fica em funcionarios.motivo_desligamento). */
export const MOTIVOS_DESLIGAMENTO = [
  ["sem-justa-causa", "Dispensa sem justa causa"],
  ["pedido", "Pedido de demissão"],
  ["acordo", "Acordo (art. 484-A)"],
  ["justa-causa", "Justa causa"],
  ["fim-contrato", "Fim do contrato de experiência ou por prazo"],
  ["rescisao-indireta", "Rescisão indireta"],
] as const;
export type MotivoDesligamento = (typeof MOTIVOS_DESLIGAMENTO)[number][0];

const TIPO_MOTOR: Record<MotivoDesligamento, TipoRescisao> = {
  "sem-justa-causa": "sem_justa_causa",
  pedido: "pedido_demissao",
  acordo: "acordo",
  "justa-causa": "justa_causa",
  // No término do contrato por prazo, as verbas são as do pedido sem aviso; o FGTS é sacado sem multa.
  "fim-contrato": "pedido_demissao",
  "rescisao-indireta": "rescisao_indireta",
};

/** Opções de aviso prévio para cada motivo, com rótulos do ponto de vista da empresa. */
export const AVISOS_DO_MOTIVO: Record<MotivoDesligamento, [Aviso, string][]> = {
  "sem-justa-causa": [
    ["indenizado", "Indenizado (o funcionário não trabalha o aviso)"],
    ["trabalhado", "Trabalhado (o último dia informado é o fim do aviso)"],
  ],
  pedido: [
    ["trabalhado", "Cumprido pelo funcionário"],
    ["dispensado", "A empresa dispensou o cumprimento"],
    ["nao_cumprido", "Não cumprido (desconto de 30 dias)"],
  ],
  acordo: [
    ["indenizado", "Indenizado pela metade"],
    ["trabalhado", "Trabalhado"],
  ],
  "justa-causa": [],
  "fim-contrato": [],
  "rescisao-indireta": [["indenizado", "Indenizado"]],
};

export const ehMotivo = (m: string | null | undefined): m is MotivoDesligamento => MOTIVOS_DESLIGAMENTO.some(([k]) => k === m);

const somar = (s: string, n: number) => new Date(new Date(`${s}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Prazo para pagar as verbas e entregar os documentos: 10 dias corridos contados do dia seguinte ao término do contrato
 * (CLT, art. 477, § 6º). Quando o 10º dia não tem expediente bancário, o pagamento é antecipado para o dia útil anterior.
 * O término é o último dia trabalhado: no aviso indenizado, o dia do desligamento; no trabalhado, o último dia do aviso.
 */
export function prazoRescisao(termino: string): string {
  return diaUtilAnterior(somar(termino, 10));
}

export interface DadosRescisao {
  motivo: MotivoDesligamento;
  /** Último dia trabalhado. */
  desligamento: string;
  aviso?: Aviso;
  /** Média mensal de variáveis (horas extras, comissões) que integra aviso, 13º e férias. */
  media: number;
  /** Horas extras, comissões e outros valores do mês da saída (com INSS, IRRF e FGTS). */
  extrasMes: number;
  /** Adiantamento salarial já pago no mês da saída. */
  adiantamentoMes: number;
  /** 1ª parcela do 13º já paga no ano da saída. */
  adiantamento13: number;
  /** Saldo do FGTS (extrato do FGTS); vazio = estimado. */
  saldoFgts?: number;
  outrosDescontos: number;
}

export interface FuncionarioRescisao {
  nome: string;
  cargo: string | null;
  admissao: string;
  tipo_salario: "mensal" | "hora";
  salario: number;
  jornada_semanal: number;
  dependentes_ir: number;
  insalubridade: number;
  periculosidade: number;
}

export interface EmpresaRescisao {
  regime: string;
  rat: number | null;
  fap: number | null;
  terceiros: number | null;
}

/**
 * Saldo do FGTS para fins rescisórios estimado pela empresa: o FGTS das folhas fechadas no app e,
 * nos meses sem folha fechada, 8% do salário vigente no mês com o reflexo de 13º e 1/3 de férias (× 40/36).
 * Vai até o mês anterior ao desligamento (o mês da saída entra no depósito rescisório).
 */
export function estimarSaldoFgts(
  admissao: string,
  desligamento: string,
  salarios: { vigencia: string; valor: number }[],
  folhas: { competencia: string; tipo: string; fgts: number }[],
): number {
  const fimComp = desligamento.slice(0, 7);
  const ordem = [...salarios].sort((a, b) => a.vigencia.localeCompare(b.vigencia));
  const salarioEm = (dia: string) => [...ordem].reverse().find((x) => x.vigencia <= dia)?.valor ?? ordem[0]?.valor ?? 0;
  const comFolha = new Set(folhas.filter((f) => f.tipo === "mensal").map((f) => f.competencia));
  let total = folhas.filter((f) => f.competencia < fimComp).reduce((t, f) => t + f.fgts, 0);
  for (let comp = admissao.slice(0, 7); comp < fimComp; ) {
    if (!comFolha.has(comp)) {
      const [a, m] = comp.split("-").map(Number);
      const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
      // Mês comercial de 30 dias; no mês da admissão, só os dias a partir dela.
      const ini = comp === admissao.slice(0, 7) ? Number(admissao.slice(8)) : 1;
      const dias = ini === 1 ? 30 : Math.max(1, Math.min(30, 31 - ini));
      total += 0.08 * salarioEm(`${comp}-${String(ultimo).padStart(2, "0")}`) * (dias / 30) * (40 / 36);
    }
    const [a, m] = comp.split("-").map(Number);
    comp = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
  }
  return arred(total);
}

export interface CalculoRescisao {
  dados: DadosRescisao;
  /** Remuneração fixa usada: salário + adicionais. */
  remuneracaoFixa: number;
  resultado: ResultadoRescisao;
  /** Data limite para pagar as verbas e entregar os documentos. */
  pagamento: string;
  guias: Guia[];
  /** Encargo patronal sobre a rescisão (zero no Simples, que paga no DAS). */
  inssPatronal: number;
  /** Quanto sai do caixa da empresa: líquido + guias (FGTS com multa, INSS e IRRF). */
  custoTotal: number;
  avisos: string[];
}

/** Férias vencidas que o app conhece: períodos completos até a saída com saldo, em dobro se o concessivo já terminou. */
export function feriasVencidasNaSaida(ps: Periodo[], desligamento: string): { dias: number; dobro: boolean }[] {
  return ps.filter((p) => p.fim <= desligamento && p.saldo > 0).map((p) => ({ dias: p.saldo, dobro: p.concessivoFim < desligamento }));
}

const meses = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function calcularRescisaoApp(
  f: FuncionarioRescisao,
  emp: EmpresaRescisao,
  d: DadosRescisao,
  ferias: { dias: number; dobro: boolean }[],
  /** Saldo do FGTS estimado pela empresa (folhas e histórico de salário), usado quando o saldo não é informado. */
  saldoEstimado?: number,
): CalculoRescisao {
  const salario = f.tipo_salario === "hora" ? arred(f.salario * f.jornada_semanal * 5) : f.salario;
  const peric = f.periculosidade ? arred(salario * 0.3) : 0;
  const insal = [10, 20, 40].includes(f.insalubridade) ? arred((SALARIO_MINIMO_2026 * f.insalubridade) / 100) : 0;
  const remuneracaoFixa = arred(salario + peric + insal);
  const opcoes = AVISOS_DO_MOTIVO[d.motivo].map(([a]) => a);
  const aviso = d.motivo === "fim-contrato" ? "dispensado" : d.aviso && opcoes.includes(d.aviso) ? d.aviso : opcoes[0];
  const entrada: EntradaRescisao = {
    tipo: TIPO_MOTOR[d.motivo],
    salario: remuneracaoFixa,
    mediaVariaveis: d.media,
    admissao: f.admissao,
    saida: d.desligamento,
    aviso,
    feriasVencidasDetalhe: ferias,
    dependentes: f.dependentes_ir,
    saldoFGTS: d.saldoFgts ?? saldoEstimado,
    adiantamento13: d.adiantamento13,
    proventosMes: d.extrasMes > 0 ? [{ rotulo: "Horas extras, comissões e outros valores do mês", valor: d.extrasMes }] : [],
    outrosDescontos: [
      { rotulo: "Adiantamento salarial já pago no mês", valor: d.adiantamentoMes },
      { rotulo: "Outros descontos", valor: d.outrosDescontos },
    ],
  };
  const resultado = calcularRescisao(entrada);
  if (d.saldoFgts === undefined) resultado.fgts.saldoEstimado = true;
  // Textos do ponto de vista da empresa.
  for (const l of resultado.descontos) {
    if (l.id === "adiantamento-13") l.memoria = "1ª parcela do 13º já paga neste ano";
    if (l.id === "aviso-desconto") l.memoria += " (o funcionário pediu demissão e não cumpriu o aviso)";
  }
  const avisos = resultado.alertas
    .filter((a) => !a.startsWith("O saldo do FGTS foi estimado"))
    .map((a) => (a.startsWith("Os descontos superam") ? "Os descontos superam as verbas e o líquido ficou negativo: confira o aviso prévio e os adiantamentos." : a));
  if (d.saldoFgts === undefined)
    avisos.push(
      saldoEstimado !== undefined
        ? "Saldo do FGTS estimado pelas folhas fechadas no app e pelo histórico de salário. A multa é calculada sobre o saldo para fins rescisórios: confira o valor no FGTS Digital e informe no campo antes de pagar."
        : "Saldo do FGTS estimado pelo salário atual. Confira o saldo para fins rescisórios no FGTS Digital e informe no campo antes de pagar.",
    );
  // Compensações na rescisão não podem passar de um mês de remuneração (CLT, art. 477, § 5º).
  const compensacoes = arred(resultado.descontos.filter((l) => !l.id.startsWith("inss") && !l.id.startsWith("ir-")).reduce((t, l) => t + l.valor, 0));
  if (compensacoes > resultado.info.remuneracao)
    avisos.push(`Os descontos que não são INSS nem IRRF somam ${compensacoes.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}, mais que um mês de remuneração. A compensação na rescisão é limitada a um mês (CLT, art. 477, § 5º): fale com o contador sobre o restante.`);

  if (d.motivo === "fim-contrato") {
    // Término do contrato por prazo: o FGTS é sacado (Lei 8.036/1990, art. 20, IX), sem multa e sem aviso prévio.
    resultado.fgts.saque = "integral";
    resultado.fgts.valorSaque = arred(resultado.fgts.saldo + resultado.fgts.depositoRescisao);
    avisos.push("Fim do contrato por prazo (experiência ou determinado): sem aviso prévio e sem multa do FGTS; o funcionário saca o FGTS. Se o contrato foi encerrado antes do prazo, o cálculo é outro (arts. 479 e 480 da CLT): fale com o contador.");
  }
  if (aviso === "trabalhado") {
    avisos.push("Aviso trabalhado: informe como desligamento o último dia do aviso; o prazo de pagamento conta a partir dele. Durante o aviso dado pela empresa, o funcionário escolhe entre sair 2 horas mais cedo por dia ou faltar 7 dias corridos, sem desconto (CLT, art. 488).");
    if (d.motivo === "sem-justa-causa" && resultado.info.diasAviso > 30)
      avisos.push(`O aviso é de ${resultado.info.diasAviso} dias: o funcionário trabalha no máximo 30 e os ${resultado.info.diasAviso - 30} dias restantes são pagos como indenizados (Nota Técnica MTE 184/2012 e jurisprudência do TST).`);
  }
  if (d.motivo === "sem-justa-causa" || d.motivo === "rescisao-indireta")
    avisos.push("Antes de dispensar, confira estabilidades (gestante, acidente de trabalho, CIPA, pré-aposentadoria da convenção) e a data-base da categoria: dispensa sem justa causa nos 30 dias antes da data-base, contando a projeção do aviso, gera indenização de um salário (Lei 7.238/1984, art. 9º; Súmula 314 do TST).");
  if (Number(d.desligamento.slice(8)) <= 9)
    avisos.push("Desligamento entre os dias 1 e 9: o FGTS do mês anterior, se ainda não foi recolhido, também vence no prazo da rescisão.");

  // Encargos e guias.
  const { baseMes, base13, baseAviso } = resultado.info;
  const baseInss = arred(baseMes + base13);
  let inssPatronal = 0;
  if (emp.regime === "presumido" || emp.regime === "real")
    inssPatronal = arred(baseInss * 0.2 + (baseInss * (emp.rat ?? 0) * (emp.fap ?? 1)) / 100 + (baseInss * (emp.terceiros ?? 0)) / 100);
  else if (emp.regime === "mei") inssPatronal = arred(baseInss * 0.03);
  void baseAviso;
  const inssEmpregado = arred(resultado.descontos.filter((l) => l.id.startsWith("inss")).reduce((t, l) => t + l.valor, 0));
  const irrf = arred(resultado.descontos.filter((l) => l.id.startsWith("ir-")).reduce((t, l) => t + l.valor, 0));
  const pagamento = prazoRescisao(d.desligamento);
  const comp = d.desligamento.slice(0, 7);
  const [a, m] = comp.split("-").map(Number);
  const proximo = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
  const [pa, pm] = pagamento.slice(0, 7).split("-").map(Number);
  const depoisPagto = pm === 12 ? `${pa + 1}-01` : `${pa}-${String(pm + 1).padStart(2, "0")}`;
  const guias: Guia[] = [];
  const fgtsTotal = arred(resultado.fgts.depositoRescisao + resultado.fgts.multa);
  if (fgtsTotal > 0)
    guias.push({
      codigo: "fgts",
      nome: "FGTS rescisório (FGTS Digital)",
      vencimento: pagamento,
      valor: fgtsTotal,
      detalhe: `8% sobre as verbas do mês, aviso indenizado e 13º${resultado.fgts.multa ? ` + multa de ${Math.round(resultado.fgts.percentualMulta * 100)}% sobre o saldo${resultado.fgts.saldoEstimado ? " (saldo estimado: confira no FGTS Digital)" : ""}` : ""}. Vence no mesmo prazo das verbas (10 dias). A guia sai no FGTS Digital depois do evento de desligamento no eSocial.`,
      portal: { texto: "Abrir o FGTS Digital", url: PORTAL_FGTS },
    });
  const inssTotal = arred(inssEmpregado + inssPatronal);
  if (inssTotal > 0)
    guias.push({
      codigo: "inss",
      nome: `INSS da rescisão (DCTFWeb de ${meses[m - 1]})`,
      vencimento: diaUtilAnterior(`${proximo}-20`),
      valor: inssTotal,
      detalhe: `INSS do funcionário${inssPatronal ? " e da empresa" : ""} sobre o salário do mês e o 13º. Entra na mesma DCTFWeb da folha de ${meses[m - 1]} e soma com o INSS dela.`,
    });
  if (irrf > 0)
    guias.push({
      codigo: "irrf",
      nome: `IRRF da rescisão (DCTFWeb de ${meses[pm - 1]})`,
      vencimento: diaUtilAnterior(`${depoisPagto}-20`),
      valor: irrf,
      detalhe: `Imposto retido nas verbas. Segue o mês do pagamento (${meses[pm - 1]}) e entra no DARF da DCTFWeb desse mês.`,
    });
  const custoTotal = arred(resultado.liquido + guias.reduce((t, g) => t + (g.valor ?? 0), 0));
  return { dados: { ...d, aviso }, remuneracaoFixa, resultado, pagamento, guias, inssPatronal, custoTotal, avisos };
}
