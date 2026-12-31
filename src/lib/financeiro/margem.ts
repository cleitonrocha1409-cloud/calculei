// Margem de lucro, markup e preço de venda de um produto ou serviço.
import { arred } from "../dinheiro";

export class ErroMargem extends Error {}

export interface EntradaMargem {
  modo: "analisar" | "preco"; // tenho o preço | quero o preço
  custo: number; // por unidade
  preco?: number; // modo analisar
  margem?: number; // modo preço: fração do preço de venda
  taxas?: number; // impostos, cartão, marketplace e comissão: fração do preço de venda
  fixas?: number; // despesas fixas do mês, para o ponto de equilíbrio
}

export interface ResultadoMargem {
  custo: number;
  preco: number;
  valorTaxas: number;
  lucro: number;
  margem: number; // lucro ÷ preço
  markup: number; // (preço − custo) ÷ custo
  multiplicador: number; // preço ÷ custo
  descontoMaximo: number; // fração até zerar o lucro (0 se já há prejuízo)
  equilibrio?: number; // unidades por mês para pagar as despesas fixas
}

const montar = (custo: number, preco: number, taxas: number, fixas = 0): ResultadoMargem => {
  const valorTaxas = arred(preco * taxas);
  const lucro = arred(preco - valorTaxas - custo);
  return {
    custo,
    preco,
    valorTaxas,
    lucro,
    margem: lucro / preco,
    markup: (preco - custo) / custo,
    multiplicador: preco / custo,
    descontoMaximo: Math.max(0, 1 - custo / (preco * (1 - taxas))),
    equilibrio: fixas > 0 && lucro > 0 ? Math.ceil(Number((fixas / lucro).toFixed(6))) : undefined,
  };
};

export function calcularMargem(e: EntradaMargem): ResultadoMargem {
  const taxas = e.taxas ?? 0;
  if (!(e.custo > 0)) throw new ErroMargem("Informe o custo por unidade.");
  if (!(taxas >= 0 && taxas < 1)) throw new ErroMargem("Impostos e taxas precisam ficar entre 0% e 99%.");
  if (e.modo === "analisar") {
    if (!(e.preco! > 0)) throw new ErroMargem("Informe o preço de venda.");
    return montar(e.custo, e.preco!, taxas, e.fixas);
  }
  const margem = e.margem ?? 0;
  if (!(margem >= 0 && margem < 1)) throw new ErroMargem("A margem precisa ficar entre 0% e 99%. Acima disso, o que você procura é o markup, que é calculado sobre o custo.");
  if (margem + taxas >= 0.995)
    throw new ErroMargem("A margem somada aos impostos e taxas chega a 100% do preço: não sobra nada para pagar o custo. Reduza um dos dois.");
  return montar(e.custo, arred(e.custo / (1 - taxas - margem)), taxas, e.fixas);
}

/** O que sobra se a pessoa der um desconto sobre o preço. */
export function comDesconto(r: ResultadoMargem, desconto: number, taxas = 0) {
  const preco = arred(r.preco * (1 - desconto));
  const lucro = arred(preco - arred(preco * taxas) - r.custo);
  return { preco, lucro, margem: lucro / preco };
}
