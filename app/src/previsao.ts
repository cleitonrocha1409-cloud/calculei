// Pagamentos previstos: o que a empresa vai pagar nos próximos dias, semanas e meses.
// Junta salários, adiantamentos, pró-labore, guias (FGTS, INSS/IRRF), 13º e férias já programadas.
import { feriadosNacionais } from "../../src/lib/trabalhista/holerite";
import { type PagamentoSalario, type ResumoFolha, diaUtilAnterior, guiasDaFolha } from "./folha";

export type Categoria = "salarios" | "encargos" | "decimo" | "ferias";
/** calculado = folha fechada ou recibo registrado; em-aberto = folha aberta; estimado = com os salários de hoje. */
export type Origem = "calculado" | "em-aberto" | "estimado" | "informado";

export interface Pagamento {
  /** Identifica o pagamento entre um mês e outro, para marcar como pago. */
  chave: string;
  data: string;
  descricao: string;
  /** null quando o valor não depende da folha (DAS: depende do faturamento). */
  valor: number | null;
  categoria: Categoria;
  origem: Origem;
  href?: string;
  /** Site oficial para emitir a guia (FGTS Digital). */
  portal?: { texto: string; url: string };
}

export const CATEGORIAS: Record<Categoria, string> = {
  salarios: "Salários e pró-labore",
  encargos: "Guias e encargos",
  decimo: "13º salário",
  ferias: "Férias",
};

const somar = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const mesSeguinte = (comp: string) => {
  const [a, m] = comp.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
};
export const mesAnterior = (comp: string) => {
  const [a, m] = comp.split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
};

/** 5º dia útil do mês (CLT, art. 459): sábado conta como dia útil; domingos e feriados nacionais, não. */
export function quintoDiaUtil(comp: string): string {
  const feriados = feriadosNacionais(Number(comp.slice(0, 4)));
  let d = `${comp}-01`;
  let n = 0;
  for (;;) {
    if (new Date(`${d}T12:00:00Z`).getUTCDay() !== 0 && !feriados.includes(d)) n++;
    if (n === 5) return d;
    d = somar(d, 1);
  }
}

const NOME_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const nomeMes = (comp: string) => `${NOME_MES[Number(comp.slice(5)) - 1]}/${comp.slice(0, 4)}`;

export interface FolhaPrevista {
  tipo: "mensal" | "13-1" | "13-2";
  competencia: string;
  origem: Origem;
  /** Endereço da folha no app, quando ela existe. */
  href?: string;
  regime: string;
  resumo: ResumoFolha;
  /** Soma dos adiantamentos salariais do mês (pagos por volta do dia 20). */
  adiantamentos: number;
  /** Líquido do pró-labore dos sócios. */
  proLaboreLiquido: number;
  /** Dia do adiantamento salarial (1 a 28); antecipado para dia útil. */
  diaAdiantamento?: number;
  /** DAS médio informado pela empresa (Simples/MEI). */
  dasMensal?: number | null;
  /** Salários pagos no mês seguinte (até o 5º dia útil, padrão) ou no próprio mês (último dia útil). */
  pagamentoSalario?: PagamentoSalario;
}

/** Pagamentos que nascem de uma folha (mensal ou 13º). */
export function pagamentosDaFolha(f: FolhaPrevista): Pagamento[] {
  const out: Pagamento[] = [];
  const base = { origem: f.origem, href: f.href };
  if (f.tipo === "mensal") {
    const dia = String(Math.min(28, Math.max(1, f.diaAdiantamento ?? 20))).padStart(2, "0");
    if (f.adiantamentos > 0)
      out.push({ ...base, chave: `adiantamento:${f.competencia}`, data: diaUtilAnterior(`${f.competencia}-${dia}`), descricao: `Adiantamento salarial de ${nomeMes(f.competencia)}`, valor: f.adiantamentos, categoria: "salarios" });
    const pagto =
      f.pagamentoSalario === "mesmo-mes" ? diaUtilAnterior(somar(`${mesSeguinte(f.competencia)}-01`, -1)) : quintoDiaUtil(mesSeguinte(f.competencia));
    if (f.resumo.liquido > 0) out.push({ ...base, chave: `salarios:${f.competencia}`, data: pagto, descricao: `Salários de ${nomeMes(f.competencia)} (líquido)`, valor: f.resumo.liquido, categoria: "salarios" });
    if (f.proLaboreLiquido > 0) out.push({ ...base, chave: `prolabore:${f.competencia}`, data: pagto, descricao: `Pró-labore de ${nomeMes(f.competencia)} (líquido)`, valor: f.proLaboreLiquido, categoria: "salarios" });
  } else {
    const ano = f.competencia.slice(0, 4);
    const data = f.tipo === "13-1" ? diaUtilAnterior(`${ano}-11-30`) : diaUtilAnterior(`${ano}-12-20`);
    if (f.resumo.liquido > 0)
      out.push({ ...base, chave: `${f.tipo}:${ano}`, data, descricao: `${f.tipo === "13-1" ? "1ª" : "2ª"} parcela do 13º de ${ano} (líquido)`, valor: f.resumo.liquido, categoria: "decimo" });
  }
  for (const g of guiasDaFolha(f.tipo, f.competencia, f.regime, f.resumo, 0, f.pagamentoSalario)) {
    const ref = f.tipo === "mensal" ? nomeMes(f.competencia) : `${f.tipo === "13-1" ? "1ª" : "2ª"} parcela do 13º`;
    const das = g.codigo === "das" && g.valor == null && f.dasMensal ? f.dasMensal : null;
    out.push({
      ...base,
      ...(das ? { origem: "informado" as const } : {}),
      chave: `${g.codigo}:${f.tipo}:${f.competencia}`,
      data: g.vencimento,
      descricao: `${g.nome} · ${ref}${das ? " (valor médio informado)" : ""}`,
      valor: das ?? g.valor,
      categoria: f.tipo === "mensal" ? "encargos" : "decimo",
      portal: g.portal,
    });
  }
  return out;
}

export interface Periodo {
  chave: string;
  inicio: string;
  fim: string;
  rotulo: string;
}

/** Semanas (segunda a domingo) ou meses entre duas datas. */
export function periodos(de: string, ate: string, por: "semana" | "mes"): Periodo[] {
  const out: Periodo[] = [];
  if (por === "mes") {
    for (let c = de.slice(0, 7); c <= ate.slice(0, 7); c = mesSeguinte(c)) {
      const fim = somar(`${mesSeguinte(c)}-01`, -1);
      out.push({ chave: c, inicio: `${c}-01`, fim, rotulo: nomeMes(c).replace(/^./, (x) => x.toUpperCase()) });
    }
    return out;
  }
  const w = new Date(`${de}T12:00:00Z`).getUTCDay();
  for (let i = somar(de, -((w + 6) % 7)); i <= ate; i = somar(i, 7)) {
    const fim = somar(i, 6);
    const br = (x: string) => `${x.slice(8)}/${x.slice(5, 7)}`;
    out.push({ chave: i, inicio: i, fim, rotulo: `${br(i)} a ${br(fim)}` });
  }
  return out;
}

/** Total por categoria em cada período. */
export function agrupar(pags: Pagamento[], ps: Periodo[]) {
  return ps.map((p) => {
    const itens = pags.filter((x) => x.data >= p.inicio && x.data <= p.fim);
    const por = Object.fromEntries(Object.keys(CATEGORIAS).map((c) => [c, 0])) as Record<Categoria, number>;
    for (const x of itens) por[x.categoria] += x.valor ?? 0;
    return { ...p, itens, por, total: itens.reduce((t, x) => t + (x.valor ?? 0), 0) };
  });
}

export const totalEntre = (pags: Pagamento[], de: string, ate: string) =>
  pags.filter((x) => x.data >= de && x.data <= ate).reduce((t, x) => t + (x.valor ?? 0), 0);

export { somar as somarDias };
