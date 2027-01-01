import { DOMESTICO } from "../../data/parametros-2026";
import { arred, formatarBRL } from "../dinheiro";
import type { Linha } from "./rescisao";
import { calcularSalarioLiquido } from "./salario";

export interface EntradaDomestica {
  salario: number; // remuneração do mês (salário + horas extras e adicionais)
  dependentes?: number;
  valeTransporte?: boolean;
  custoVT?: number; // custo mensal das passagens; vazio = desconta 6% e não soma custo ao patrão
}

export interface ResultadoDomestica {
  salario: number;
  descontos: Linha[]; // o que sai do salário da empregada
  liquido: number;
  guia: Linha[]; // o que entra no DAE
  totalGuia: number;
  encargosPatrao: number; // só a parte do patrão no DAE (8% + 0,8% + 8% + 3,2%)
  vtPatrao: number; // parte do vale-transporte que fica com o patrão
  custoTotal: number; // salário + encargos + parte do VT
}

export function calcularDomestica(e: EntradaDomestica): ResultadoDomestica {
  const salario = arred(Math.max(0, e.salario));
  const s = calcularSalarioLiquido({ bruto: salario, dependentes: e.dependentes, valeTransporte: e.valeTransporte, custoVT: e.custoVT });
  const inss = s.descontos.find((d) => d.id === "inss")?.valor ?? 0;
  const irrf = s.descontos.find((d) => d.id === "irrf")?.valor ?? 0;
  const vtDesconto = s.descontos.find((d) => d.id === "vt")?.valor ?? 0;
  const pct = (p: number) => `${(p * 100).toLocaleString("pt-BR")}% de ${formatarBRL(salario)}`;

  const guia: Linha[] = [
    { id: "inss-empregada", rotulo: "INSS da empregada (descontado do salário)", valor: inss, memoria: "Tabela progressiva, a mesma dos demais empregados", base: "LC 150/2015, art. 34, I" },
    { id: "patronal", rotulo: "INSS do patrão (8%)", valor: arred(salario * DOMESTICO.patronal), memoria: pct(DOMESTICO.patronal), base: "LC 150/2015, art. 34, II" },
    { id: "gilrat", rotulo: "Seguro contra acidentes (0,8%)", valor: arred(salario * DOMESTICO.gilrat), memoria: pct(DOMESTICO.gilrat), base: "LC 150/2015, art. 34, III" },
    { id: "fgts", rotulo: "FGTS (8%)", valor: arred(salario * DOMESTICO.fgts), memoria: pct(DOMESTICO.fgts), base: "LC 150/2015, art. 34, IV" },
    { id: "indenizacao", rotulo: "Reserva da multa do FGTS (3,2%)", valor: arred(salario * DOMESTICO.indenizacao), memoria: pct(DOMESTICO.indenizacao) + "; fica guardado para a demissão sem justa causa", base: "LC 150/2015, art. 34, V, e art. 22" },
  ];
  if (irrf > 0) guia.push({ id: "irrf", rotulo: "Imposto de renda retido", valor: irrf, memoria: "Descontado do salário", base: "LC 150/2015, art. 34, VI" });

  const totalGuia = arred(guia.reduce((t, l) => t + l.valor, 0));
  const encargosPatrao = arred(guia.filter((l) => ["patronal", "gilrat", "fgts", "indenizacao"].includes(l.id)).reduce((t, l) => t + l.valor, 0));
  const vtPatrao = e.valeTransporte && e.custoVT && e.custoVT > 0 ? arred(Math.max(0, e.custoVT - vtDesconto)) : 0;

  return {
    salario,
    descontos: s.descontos,
    liquido: s.liquido,
    guia,
    totalGuia,
    encargosPatrao,
    vtPatrao,
    custoTotal: arred(salario + encargosPatrao + vtPatrao),
  };
}
