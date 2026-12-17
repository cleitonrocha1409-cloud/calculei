// Quanto custa financiar um imóvel: tudo o que sai do bolso, da assinatura à última parcela.
import { arred } from "../dinheiro";
import { calcularJurosObra, type Curva } from "./juros-de-obra";

export class ErroCustoImovel extends Error {}

/** Seguro MIP por faixa de idade (% ao mês sobre o saldo devedor). Referência: tabela de uma seguradora habitacional
 * publicada em 2025 (Too Seguros, via CCCPM/Marinha). Cada banco e seguradora tem a sua. */
export const MIP_POR_IDADE: [number, number][] = [
  [25, 0.00022866],
  [30, 0.00029256],
  [35, 0.00028933],
  [40, 0.00030896],
  [45, 0.00032617],
  [50, 0.00034423],
  [55, 0.00037127],
  [60, 0.00039172],
  [65, 0.00040322],
  [80, 0.00043928],
];
/** Seguro DFI (% ao mês sobre o valor de avaliação do imóvel), mesma referência. */
export const DFI_MENSAL = 0.00004684;
/** Teto do SFH em 2026 (Conselho Monetário Nacional). */
export const TETO_SFH = 2_250_000;
/** ITBI de São Paulo em 2026 (Lei municipal 11.154/1991): 0,5% sobre a parte financiada pelo SFH até este valor,
 * para imóveis até o limite abaixo; 3% sobre o resto. */
export const ITBI_SP = { reduzida: 0.005, geral: 0.03, financiadoAte: 120_968, imovelAte: 725_808 };
/** Idade + prazo: a Caixa aceita até 80 anos e 6 meses no fim do contrato. */
export const IDADE_MAXIMA_FIM = 80.5;

export const mipDaIdade = (idade: number) => (MIP_POR_IDADE.find(([ate]) => idade <= ate) ?? MIP_POR_IDADE[MIP_POR_IDADE.length - 1])[1];

export type Sistema = "sac" | "price";

export interface EntradaCustoImovel {
  valorImovel: number;
  entrada: number;
  /** Parte da entrada paga com FGTS. */
  fgts: number;
  prazoMeses: number;
  /** Taxa efetiva ao ano, em fração. */
  jurosAnual: number;
  /** TR média ao mês, em fração (0 para não considerar). */
  trMensal: number;
  /** Idade do comprador mais velho, para o seguro MIP. */
  idade: number;
  rendaFamiliar: number;
  /** Seguros por mês informados pelo banco; vazio = estimativa pela tabela de referência. */
  segurosInformados?: number;
  tarifaMensal: number;
  // Custos de entrada
  cidade: "sp" | "outra";
  aliquotaITBI: number;
  /** Registro em cartório, em fração do valor do imóvel (estimativa). */
  registroPct: number;
  primeiroImovelSFH: boolean;
  avaliacao: number;
  certidoes: number;
  mudanca: number;
  // Imóvel na planta
  naPlanta: boolean;
  mesesObra: number;
  obraFeita: number;
  curvaObra: Curva;
  // Custos de morar
  condominio: number;
  iptuAnual: number;
}

export interface MesParcela {
  mes: number;
  amortizacao: number;
  juros: number;
  seguros: number;
  tarifa: number;
  parcela: number;
  saldo: number;
}

export interface Cronograma {
  meses: MesParcela[];
  primeira: number;
  ultima: number;
  totalJuros: number;
  totalSeguros: number;
  totalTarifas: number;
  totalAmortizado: number;
  totalPago: number;
  /** Custo efetivo total ao ano, com seguros, tarifas e a avaliação. */
  cet: number;
}

/** Taxa mensal equivalente à taxa efetiva anual. */
export const taxaMensal = (anual: number) => Math.pow(1 + anual, 1 / 12) - 1;

export function cronograma(
  financiado: number,
  e: Pick<EntradaCustoImovel, "prazoMeses" | "jurosAnual" | "trMensal" | "idade" | "segurosInformados" | "tarifaMensal" | "valorImovel" | "avaliacao">,
  sistema: Sistema,
): Cronograma {
  const i = taxaMensal(e.jurosAnual);
  const n = e.prazoMeses;
  let saldo = financiado;
  const meses: MesParcela[] = [];
  const fixos = e.segurosInformados !== undefined && e.segurosInformados > 0;
  for (let m = 1; m <= n; m++) {
    saldo = saldo * (1 + e.trMensal);
    const juros = saldo * i;
    const restantes = n - m + 1;
    const amortizacao = sistema === "sac" ? saldo / restantes : (i === 0 ? saldo / restantes : (saldo * i) / (1 - Math.pow(1 + i, -restantes))) - juros;
    const idade = e.idade + Math.floor((m - 1) / 12);
    const seguros = fixos ? e.segurosInformados! : saldo * mipDaIdade(idade) + e.valorImovel * DFI_MENSAL;
    saldo = Math.max(0, saldo - amortizacao);
    meses.push({
      mes: m,
      amortizacao: arred(amortizacao),
      juros: arred(juros),
      seguros: arred(seguros),
      tarifa: e.tarifaMensal,
      parcela: arred(amortizacao + juros + seguros + e.tarifaMensal),
      saldo: arred(saldo),
    });
  }
  const soma = (f: (x: MesParcela) => number) => arred(meses.reduce((t, x) => t + f(x), 0));
  const totalPago = soma((x) => x.parcela);
  return {
    meses,
    primeira: meses[0].parcela,
    ultima: meses[n - 1].parcela,
    totalJuros: soma((x) => x.juros),
    totalSeguros: soma((x) => x.seguros),
    totalTarifas: soma((x) => x.tarifa),
    totalAmortizado: soma((x) => x.amortizacao),
    totalPago,
    cet: cetAnual(financiado - e.avaliacao, meses.map((x) => x.parcela)),
  };
}

/** Taxa interna de retorno mensal (bisseção), anualizada. */
export function cetAnual(recebido: number, parcelas: number[]) {
  if (!(recebido > 0)) return NaN;
  const vp = (r: number) => parcelas.reduce((t, p, k) => t + p / Math.pow(1 + r, k + 1), 0);
  let lo = 0;
  let hi = 0.2;
  if (vp(lo) < recebido) return 0;
  for (let k = 0; k < 200; k++) {
    const meio = (lo + hi) / 2;
    if (vp(meio) > recebido) lo = meio;
    else hi = meio;
  }
  return Math.pow(1 + (lo + hi) / 2, 12) - 1;
}

export function itbi(e: Pick<EntradaCustoImovel, "valorImovel" | "cidade" | "aliquotaITBI">, financiado: number) {
  if (e.cidade === "sp") {
    if (e.valorImovel <= ITBI_SP.imovelAte && e.valorImovel <= TETO_SFH) {
      const parteReduzida = Math.min(financiado, ITBI_SP.financiadoAte);
      return { valor: arred(parteReduzida * ITBI_SP.reduzida + (e.valorImovel - parteReduzida) * ITBI_SP.geral), reduzida: parteReduzida };
    }
    return { valor: arred(e.valorImovel * ITBI_SP.geral), reduzida: 0 };
  }
  return { valor: arred(e.valorImovel * e.aliquotaITBI), reduzida: 0 };
}

export function calcularCustoImovel(e: EntradaCustoImovel) {
  if (!(e.valorImovel > 0)) throw new ErroCustoImovel("Informe o valor do imóvel.");
  if (!(e.entrada >= 0 && e.entrada < e.valorImovel)) throw new ErroCustoImovel("A entrada precisa ser menor que o valor do imóvel.");
  if (!(e.prazoMeses >= 12 && e.prazoMeses <= 420)) throw new ErroCustoImovel("O prazo precisa ficar entre 1 e 35 anos.");
  if (!(e.jurosAnual > 0 && e.jurosAnual < 0.5)) throw new ErroCustoImovel("Informe a taxa de juros ao ano.");
  if (!(e.idade >= 18 && e.idade <= 80)) throw new ErroCustoImovel("Informe a idade do comprador mais velho (18 a 80 anos).");
  const financiado = arred(e.valorImovel - e.entrada);
  const fgts = Math.min(Math.max(0, e.fgts), e.entrada);
  const alertas: string[] = [];

  // Na assinatura
  const imposto = itbi(e, financiado);
  const registroCheio = arred(e.valorImovel * e.registroPct);
  const registro = e.primeiroImovelSFH ? arred(registroCheio / 2) : registroCheio;
  const custosEntrada = [
    { rotulo: "ITBI", valor: imposto.valor },
    { rotulo: e.primeiroImovelSFH ? "Registro em cartório (com 50% de desconto)" : "Registro em cartório", valor: registro },
    { rotulo: "Avaliação do imóvel pelo banco", valor: arred(e.avaliacao) },
    { rotulo: "Certidões e documentos", valor: arred(e.certidoes) },
    ...(e.mudanca > 0 ? [{ rotulo: "Mudança e outros gastos", valor: arred(e.mudanca) }] : []),
  ];
  const totalCustosEntrada = arred(custosEntrada.reduce((t, c) => t + c.valor, 0));
  const totalAssinatura = arred(e.entrada + totalCustosEntrada);
  const doBolso = arred(totalAssinatura - fgts);

  // Obra
  const obra = e.naPlanta
    ? calcularJurosObra({
        valorFinanciado: financiado,
        jurosAnual: taxaMensal(e.jurosAnual) * 12,
        mesesObra: e.mesesObra,
        liberadoInicial: Math.min(1, Math.max(0, e.obraFeita)),
        curva: e.curvaObra,
        trMensal: e.trMensal,
        seguros: e.segurosInformados && e.segurosInformados > 0 ? e.segurosInformados : 0,
        tarifa: e.tarifaMensal,
        mesesAtraso: 0,
      })
    : null;

  // Parcelas
  const sac = cronograma(financiado, e, "sac");
  const price = cronograma(financiado, e, "price");
  const comTR = e.trMensal > 0 ? null : cronograma(financiado, { ...e, trMensal: 0.0015 }, "sac");

  const cota = financiado / e.valorImovel;
  if (cota > 0.8) alertas.push(`O banco financia em geral até 80% do imóvel pelo SAC (70% pela Price, na Caixa): aqui são ${Math.round(cota * 100)}%. A entrada mínima seria de ${arred(e.valorImovel * 0.2).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`);
  else if (cota > 0.7) alertas.push("Com mais de 70% financiado, a Caixa só aceita o SAC; na Price o limite é 70%.");
  if (e.valorImovel > TETO_SFH) alertas.push("Imóvel acima do teto do SFH (R$ 2,25 milhões): o financiamento sai pelo SFI, sem FGTS e sem o desconto de 50% no registro.");
  const idadeFim = e.idade + e.prazoMeses / 12 + (obra ? e.mesesObra / 12 : 0);
  if (idadeFim > IDADE_MAXIMA_FIM) alertas.push(`A idade mais o prazo passa de 80 anos e 6 meses (${idadeFim.toFixed(1).replace(".", ",")} anos no fim). O banco vai reduzir o prazo, e a parcela sobe.`);
  const rendaMinSac = arred(sac.primeira / 0.3);
  const rendaMinPrice = arred(price.primeira / 0.3);
  if (e.rendaFamiliar > 0 && sac.primeira > e.rendaFamiliar * 0.3)
    alertas.push(`A 1ª parcela do SAC compromete ${Math.round((sac.primeira / e.rendaFamiliar) * 100)}% da renda. Os bancos aceitam até 30%: renda mínima de ${rendaMinSac.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`);
  if (fgts > 0 && e.valorImovel > TETO_SFH) alertas.push("O FGTS só pode ser usado em imóveis dentro do SFH.");

  const moradiaMensal = arred(e.condominio + e.iptuAnual / 12);
  const custoTotal = (c: Cronograma) => arred(e.entrada + totalCustosEntrada + (obra?.total ?? 0) + c.totalPago);

  return {
    financiado,
    cota,
    fgts,
    imposto,
    custosEntrada,
    totalCustosEntrada,
    totalAssinatura,
    doBolso,
    obra,
    sac,
    price,
    comTR,
    rendaMinSac,
    rendaMinPrice,
    moradiaMensal,
    custoTotalSac: custoTotal(sac),
    custoTotalPrice: custoTotal(price),
    alertas,
  };
}
