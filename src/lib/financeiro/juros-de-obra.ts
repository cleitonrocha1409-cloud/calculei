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
  if (!(e.liberadoInicial >= 0 && e.liberadoInicial < 1)) throw new ErroJurosObra("A obra já executada precisa ficar entre 0% e 99%.");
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
