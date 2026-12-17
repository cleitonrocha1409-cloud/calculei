// Juros de obra (taxa de evolução de obra): o que o comprador paga ao banco enquanto o imóvel é construído.
// Regra da Caixa (cartilha de juros na fase de obras): sobre o saldo já liberado à construtora,
//   atualização = saldo × TR do mês
//   juros       = (saldo + atualização) × taxa nominal anual ÷ 12
// mais seguros (MIP e DFI) e tarifa de administração, quando houver. Nada disso abate a dívida.
import { arred } from "../dinheiro";

export class ErroJurosObra extends Error {}

export type Curva = "linear" | "s";

export interface EntradaJurosObra {
  valorFinanciado: number;
  /** Taxa de juros nominal ao ano, em fração (0,105 = 10,5% a.a.). */
  jurosAnual: number;
  /** Meses de obra a partir da assinatura. */
  mesesObra: number;
  /** Parte da obra já executada (e liberada) na assinatura, em fração. */
  liberadoInicial: number;
  /** Como o dinheiro é liberado ao longo da obra. */
  curva: Curva;
  /** TR ao mês, em fração (0,0015 = 0,15%). Zero em contratos sem atualização. */
  trMensal: number;
  /** Seguros MIP + DFI por mês, em reais. */
  seguros: number;
  /** Tarifa de administração por mês, em reais. */
  tarifa: number;
  /** Meses de atraso na entrega: a obra fica 100% liberada e o encargo continua. */
  mesesAtraso: number;
}

export interface MesObra {
  mes: number;
  percentual: number;
  saldo: number;
  atualizacao: number;
  juros: number;
  outros: number;
  total: number;
  atraso: boolean;
}

export interface ResultadoJurosObra {
  meses: MesObra[];
  primeira: number;
  ultima: number;
  media: number;
  totalJuros: number;
  totalAtualizacao: number;
  totalOutros: number;
  total: number;
  custoAtraso: number;
  taxaMensal: number;
}

const formato = (x: number, curva: Curva) => (curva === "s" ? x * x * (3 - 2 * x) : x);

/** Parte liberada (fração) ao fim do mês m de n, a partir de uma parte inicial. */
export function liberadoNoMes(m: number, n: number, inicial: number, curva: Curva) {
  return inicial + (1 - inicial) * formato(Math.min(1, m / n), curva);
}

export function calcularJurosObra(e: EntradaJurosObra): ResultadoJurosObra {
  if (!(e.valorFinanciado > 0)) throw new ErroJurosObra("Informe o valor financiado.");
  if (!(e.jurosAnual > 0 && e.jurosAnual < 1)) throw new ErroJurosObra("Informe a taxa de juros ao ano.");
  if (!(e.mesesObra >= 1 && e.mesesObra <= 72)) throw new ErroJurosObra("O prazo da obra precisa ficar entre 1 e 72 meses.");
  if (!(e.liberadoInicial >= 0 && e.liberadoInicial <= 1)) throw new ErroJurosObra("A obra já executada precisa ficar entre 0% e 100%.");
  if (!(e.trMensal >= 0 && e.trMensal < 0.05)) throw new ErroJurosObra("Confira a TR ao mês.");
  if (!(e.mesesAtraso >= 0 && e.mesesAtraso <= 36)) throw new ErroJurosObra("O atraso precisa ficar entre 0 e 36 meses.");
  const taxaMensal = e.jurosAnual / 12;
  const outros = arred(Math.max(0, e.seguros) + Math.max(0, e.tarifa));
  const meses: MesObra[] = [];
  const total = e.mesesObra + Math.round(e.mesesAtraso);
  for (let m = 1; m <= total; m++) {
    const percentual = liberadoNoMes(m, e.mesesObra, e.liberadoInicial, e.curva);
    const saldo = arred(e.valorFinanciado * percentual);
    const atualizacao = arred(saldo * e.trMensal);
    const juros = arred((saldo + atualizacao) * taxaMensal);
    meses.push({ mes: m, percentual, saldo, atualizacao, juros, outros, total: arred(atualizacao + juros + outros), atraso: m > e.mesesObra });
  }
  const soma = (f: (x: MesObra) => number, lista = meses) => arred(lista.reduce((t, x) => t + f(x), 0));
  const totalGeral = soma((x) => x.total);
  return {
    meses,
    primeira: meses[0].total,
    ultima: meses[e.mesesObra - 1].total,
    media: arred(totalGeral / meses.length),
    totalJuros: soma((x) => x.juros),
    totalAtualizacao: soma((x) => x.atualizacao),
    totalOutros: soma((x) => x.outros),
    total: totalGeral,
    custoAtraso: soma((x) => x.total, meses.filter((x) => x.atraso)),
    taxaMensal,
  };
}

/** Encargo de um mês pela regra da Caixa. */
export function encargoDoMes(saldo: number, trMensal: number, jurosAnual: number, outros = 0) {
  const atualizacao = arred(saldo * trMensal);
  const juros = arred((saldo + atualizacao) * (jurosAnual / 12));
  return { atualizacao, juros, total: arred(atualizacao + juros + outros) };
}

export interface LinhaCobrada {
  /** Mês da cobrança, AAAA-MM. */
  mes: string;
  /** Saldo liberado à construtora, em reais. */
  liberado: number;
  /** TR do mês, em fração; vazio usa a TR padrão. */
  tr?: number;
  /** Valor cobrado pelo banco no mês. */
  cobrado?: number;
}

export type Situacao = "confere" | "acima" | "abaixo" | "sem-valor";

export interface LinhaConferida extends LinhaCobrada {
  esperado: number;
  atualizacao: number;
  juros: number;
  diferenca: number;
  /** TR que explicaria exatamente o valor cobrado, com a taxa e os outros encargos informados. */
  trImplicita?: number;
  situacao: Situacao;
}

export interface EntradaConferencia {
  jurosAnual: number;
  trPadrao: number;
  /** Seguros + tarifa por mês. */
  outros: number;
  linhas: LinhaCobrada[];
}

/** Tolerância para dizer que o valor cobrado confere: R$ 1 ou 0,5% do esperado (seguro MIP varia com o saldo e a idade). */
export const tolerancia = (esperado: number) => Math.max(1, esperado * 0.005);

export function conferirJurosObra(e: EntradaConferencia) {
  if (!(e.jurosAnual > 0 && e.jurosAnual < 1)) throw new ErroJurosObra("Informe a taxa de juros ao ano.");
  const outros = arred(Math.max(0, e.outros));
  const i = e.jurosAnual / 12;
  const linhas: LinhaConferida[] = e.linhas
    .filter((l) => l.liberado > 0)
    .sort((a, b) => a.mes.localeCompare(b.mes))
    .map((l) => {
      const tr = l.tr ?? e.trPadrao;
      const enc = encargoDoMes(l.liberado, tr, e.jurosAnual, outros);
      if (!(l.cobrado && l.cobrado > 0)) return { ...l, ...enc, esperado: enc.total, diferenca: 0, situacao: "sem-valor" as const };
      const diferenca = arred(l.cobrado - enc.total);
      // cobrado − outros = saldo·tr + (saldo + saldo·tr)·i  →  tr = ((cobrado − outros)/saldo − i)/(1 + i)
      const trImplicita = ((l.cobrado - outros) / l.liberado - i) / (1 + i);
      const situacao: Situacao = Math.abs(diferenca) <= tolerancia(enc.total) ? "confere" : diferenca > 0 ? "acima" : "abaixo";
      return { ...l, ...enc, esperado: enc.total, diferenca, trImplicita, situacao };
    });
  const comValor = linhas.filter((l) => l.situacao !== "sem-valor");
  const soma = (f: (l: LinhaConferida) => number, lista = comValor) => arred(lista.reduce((t, l) => t + f(l), 0));
  return {
    linhas,
    totalCobrado: soma((l) => l.cobrado ?? 0),
    totalEsperado: soma((l) => l.esperado),
    diferenca: soma((l) => l.diferenca),
    divergentes: comValor.filter((l) => l.situacao !== "confere").length,
    conferidos: comValor.length,
  };
}
