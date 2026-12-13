// Controle de férias: períodos aquisitivos, prazo para conceder (CLT, arts. 130 a 137) e recibo de férias.
import { feriadosNacionais } from "../../src/lib/trabalhista/holerite";
import { type DocumentoFolha, reciboFerias } from "../../src/lib/trabalhista/recibos";

const DIA = 86_400_000;
const d = (iso: string) => new Date(`${iso}T12:00:00Z`);
const iso = (x: Date) => x.toISOString().slice(0, 10);
const somar = (s: string, dias: number) => iso(new Date(d(s).getTime() + dias * DIA));
/** Mesmo dia, N anos depois. 29/02 em ano não bissexto vira 01/03, e o período termina em 28/02. */
function somarAnos(s: string, anos: number): string {
  const [a, m, dd] = s.split("-").map(Number);
  return iso(new Date(Date.UTC(a + anos, m - 1, dd, 12)));
}
export const diasAte = (de: string, ate: string) => Math.round((d(ate).getTime() - d(de).getTime()) / DIA);

export interface GozoRegistrado {
  id: string;
  aquisitivo_inicio: string;
  gozo_inicio: string | null;
  dias: number | null;
  abono_dias: number;
}

export type SituacaoPeriodo = "em-aquisicao" | "a-programar" | "atencao" | "vencida" | "quitado";

export interface Periodo {
  inicio: string;
  fim: string;
  /** Último dia do período concessivo (12 meses depois do aquisitivo). */
  concessivoFim: string;
  /** Último dia para começar as férias que faltam sem cair em dobro. */
  limiteInicio: string;
  diasUsados: number;
  saldo: number;
  situacao: SituacaoPeriodo;
  gozos: GozoRegistrado[];
}

/** Períodos aquisitivos desde a admissão até hoje (ou até o desligamento), com o saldo de cada um. */
export function periodos(admissao: string, hoje: string, gozos: GozoRegistrado[], desligamento?: string | null): Periodo[] {
  const fimVinculo = desligamento && desligamento < hoje ? desligamento : hoje;
  const out: Periodo[] = [];
  for (let n = 0; n < 60; n++) {
    const inicio = somarAnos(admissao, n);
    if (inicio > fimVinculo) break;
    const fim = somar(somarAnos(admissao, n + 1), -1);
    const concessivoFim = somar(somarAnos(admissao, n + 2), -1);
    const doPeriodo = gozos.filter((g) => g.aquisitivo_inicio === inicio);
    const diasUsados = doPeriodo.reduce((t, g) => t + (g.dias ?? 0) + (g.abono_dias ?? 0), 0);
    const saldo = Math.max(0, 30 - diasUsados);
    const limiteInicio = somar(concessivoFim, -Math.max(saldo, 1) + 1);
    let situacao: SituacaoPeriodo;
    if (saldo === 0) situacao = "quitado";
    else if (fim >= hoje) situacao = "em-aquisicao";
    else if (hoje > limiteInicio) situacao = "vencida";
    else if (diasAte(hoje, limiteInicio) <= 60) situacao = "atencao";
    else situacao = "a-programar";
    out.push({ inicio, fim, concessivoFim, limiteInicio, diasUsados, saldo, situacao, gozos: doPeriodo });
  }
  return out;
}

/** O período que mais pede atenção (vencida > atenção > a programar > em aquisição). */
export function periodoPrincipal(ps: Periodo[]): Periodo | null {
  const ordem: SituacaoPeriodo[] = ["vencida", "atencao", "a-programar", "em-aquisicao"];
  for (const s of ordem) {
    const p = ps.find((x) => x.situacao === s);
    if (p) return p;
  }
  return null;
}

/** Dia útil: segunda a sexta, fora dos feriados nacionais. */
const diaUtil = (s: string) => {
  const w = d(s).getUTCDay();
  return w !== 0 && w !== 6 && !feriadosNacionais(Number(s.slice(0, 4))).includes(s);
};

/** Data de pagamento das férias: 2 dias úteis antes do início (CLT, art. 145, com folga para a compensação bancária). */
export function pagamentoFerias(inicio: string): string {
  let x = inicio;
  for (let n = 0; n < 2; ) {
    x = somar(x, -1);
    if (diaUtil(x)) n++;
  }
  return x;
}

/**
 * Data de pagamento gravada, com proteção contra data velha: uma data a mais de 30 dias antes do início
 * só aparece quando o início mudou depois de a data ser preenchida. Nesse caso vale a regra (2 dias úteis antes).
 */
export function pagamentoDasFerias(inicio: string, salvo: string | null | undefined): string {
  return salvo && salvo >= somar(inicio, -30) ? salvo : pagamentoFerias(inicio);
}

export interface PedidoFerias {
  aquisitivoInicio: string;
  inicioGozo: string;
  dias: number;
  vender: boolean;
  adiantar13: boolean;
  pagamento: string;
  salario: number;
  media: number;
  dependentesIR: number;
  /** Data em que o funcionário foi (ou será) avisado por escrito (CLT, art. 135). */
  avisoEm?: string;
}

/** Confere o pedido contra a CLT. Devolve erros (impedem) e avisos (só alertam). */
export function conferirPedido(
  p: PedidoFerias,
  periodo: Periodo,
  escala: string,
  /** Feriados estaduais e municipais da empresa (data → nome). */
  feriadosLocais: Map<string, string> = new Map(),
): { erros: Record<string, string>; avisos: string[] } {
  const erros: Record<string, string> = {};
  const avisos: string[] = [];
  const vendidos = p.vender ? 10 : 0;
  if (!(p.dias >= 5 && p.dias <= 30)) erros.dias = "Cada período de férias tem de 5 a 30 dias.";
  else if (p.dias + vendidos > periodo.saldo) erros.dias = `Restam ${periodo.saldo} dias neste período aquisitivo${vendidos ? " (contando os 10 vendidos)" : ""}.`;
  if (p.vender && periodo.diasUsados > 0) erros.vender = "O abono de 10 dias é pedido uma vez por período aquisitivo, junto com as primeiras férias.";
  if (p.inicioGozo <= periodo.fim) erros.inicio = `O período aquisitivo termina em ${periodo.fim.split("-").reverse().join("/")}. As férias começam depois disso.`;
  if (!(p.salario > 0)) erros.inicio = "Funcionário sem salário cadastrado.";
  // Fracionamento (art. 134, § 1º): até 3 períodos, um com 14 dias ou mais.
  const anteriores = periodo.gozos.filter((g) => (g.dias ?? 0) > 0);
  if (anteriores.length >= 3) erros.dias = "As férias podem ser divididas em no máximo 3 períodos.";
  const temQuatorze = anteriores.some((g) => (g.dias ?? 0) >= 14) || p.dias >= 14;
  if (!temQuatorze && periodo.saldo - p.dias - vendidos < 14) erros.dias = "Um dos períodos precisa ter pelo menos 14 dias.";
  // Início (art. 134, § 3º): não pode começar nos 2 dias antes de feriado ou do repouso semanal.
  const ano = Number(p.inicioGozo.slice(0, 4));
  const feriados = new Set([...feriadosNacionais(ano), ...feriadosNacionais(ano + 1)]);
  const repouso = (s: string) => {
    const w = d(s).getUTCDay();
    return w === 0 || (escala === "5x2" && w === 6) || feriados.has(s) || feriadosLocais.has(s);
  };
  const proximos = [somar(p.inicioGozo, 1), somar(p.inicioGozo, 2)];
  if (proximos.some(repouso)) {
    const local = proximos.find((x) => feriadosLocais.has(x) && !feriados.has(x));
    avisos.push(
      `As férias não podem começar nos 2 dias que antecedem feriado ou o repouso semanal (CLT, art. 134, § 3º).${local ? ` ${local.slice(8)}/${local.slice(5, 7)} é feriado local (${feriadosLocais.get(local)}).` : ""} Confira a data de início.`,
    );
  }
  // Aviso por escrito com pelo menos 30 dias de antecedência (art. 135).
  if (p.avisoEm && p.avisoEm > somar(p.inicioGozo, -30))
    avisos.push(`O funcionário precisa ser avisado por escrito com pelo menos 30 dias de antecedência (CLT, art. 135). Para começar em ${p.inicioGozo.slice(8)}/${p.inicioGozo.slice(5, 7)}, o aviso deveria ser dado até ${somar(p.inicioGozo, -30).split("-").reverse().join("/")}.`);
  if (p.pagamento && p.pagamento > somar(p.inicioGozo, -2))
    // A dobra do art. 137 vale para férias concedidas fora do período concessivo, não para o atraso no pagamento:
    // o STF declarou inconstitucional a Súmula 450 do TST (ADPF 501, 2022). O atraso continua sendo infração.
    avisos.push("O pagamento das férias deve ser feito até 2 dias antes do início (CLT, art. 145). Pagar depois desse prazo é infração trabalhista, sujeita a multa administrativa.");
  if (p.inicioGozo > periodo.limiteInicio)
    avisos.push("Este gozo termina depois do período concessivo: os dias fora do prazo são pagos em dobro (CLT, art. 137).");
  if (p.adiantar13 && !/^\d{4}-0[1-6]/.test(p.inicioGozo))
    avisos.push("O adiantamento do 13º nas férias precisa ser pedido pelo funcionário em janeiro (Lei 4.749/1965, art. 2º, § 2º).");
  return { erros, avisos };
}

export function documentoFerias(p: PedidoFerias): DocumentoFolha {
  return reciboFerias({
    salario: p.salario,
    mediaVariaveis: p.media,
    inicioGozo: p.inicioGozo,
    dias: p.dias,
    venderDias: p.vender,
    adiantar13: p.adiantar13,
    dependentesIR: p.dependentesIR,
    inicioAquisitivo: p.aquisitivoInicio,
    pagamento: p.pagamento,
  });
}

export { somar as somarDiasISO };
