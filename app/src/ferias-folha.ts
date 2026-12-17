// Férias registradas na folha: dias de gozo que saem do salário do mês, a parte das férias que entra na base de
// INSS e FGTS da competência do gozo, o IRRF das férias (mês do pagamento) e o 13º adiantado nas férias.
import { arred } from "../../src/lib/dinheiro";
import { pagamentoDasFerias } from "./ferias";

export interface RegistroFeriasFolha {
  id?: string;
  funcionario_id: string;
  gozo_inicio: string | null;
  dias: number | null;
  recibo: string | null;
}

interface ReciboSalvo {
  documento?: { linhas?: { codigo: string; vencimento?: number; desconto?: number }[] };
  entrada?: { pagamento?: string };
}

const DIA = 86_400_000;
const data = (s: string) => new Date(`${s}T12:00:00Z`);
const somar = (s: string, n: number) => new Date(data(s).getTime() + n * DIA).toISOString().slice(0, 10);
const diasDoMes = (comp: string) => {
  const [a, m] = comp.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).getUTCDate();
};

function lerRecibo(r: RegistroFeriasFolha) {
  if (!r.recibo || !r.gozo_inicio || !(Number(r.dias) > 0)) return null;
  let rec: ReciboSalvo;
  try {
    rec = JSON.parse(r.recibo) as ReciboSalvo;
  } catch {
    return null;
  }
  const linha = (c: string) => rec.documento?.linhas?.find((l) => l.codigo === c);
  return {
    inicio: r.gozo_inicio,
    dias: Number(r.dias),
    tributavel: arred((linha("050")?.vencimento ?? 0) + (linha("051")?.vencimento ?? 0)),
    inss: linha("201")?.desconto ?? 0,
    irrf: linha("202")?.desconto ?? 0,
    adiant13: linha("054")?.vencimento ?? 0,
    pagamento: pagamentoDasFerias(r.gozo_inicio, rec.entrada?.pagamento),
  };
}

/**
 * Dias de gozo dentro da competência, no calendário. No mês comercial de 30 dias, o salário do mês paga
 * 30 − dias de férias no mês: assim salário + férias somam sempre 30 dias, em meses de 28, 30 ou 31 dias.
 */
export function gozoNaCompetencia(inicio: string, dias: number, competencia: string) {
  const fim = somar(inicio, dias - 1);
  const de = `${competencia}-01`;
  const ate = `${competencia}-${String(diasDoMes(competencia)).padStart(2, "0")}`;
  const a = inicio > de ? inicio : de;
  const b = fim < ate ? fim : ate;
  if (a > b) return { calendario: 0, antes: 0 };
  return {
    calendario: Math.round((data(b).getTime() - data(a).getTime()) / DIA) + 1,
    antes: Math.round((data(a).getTime() - data(inicio).getTime()) / DIA),
  };
}

/** Rateio de um valor pelos dias de gozo, sem perder centavos entre os meses. */
const rateio = (total: number, dias: number, antes: number, noMes: number) =>
  arred(arred((total * (antes + noMes)) / dias) - arred((total * antes) / dias));

export interface FeriasDoMes {
  /** Dias de gozo no mês (saem do salário do mês comercial de 30 dias). */
  dias: number;
  /** Parte de férias + 1/3 que cabe à competência (base de INSS e FGTS). */
  base: number;
  /** Parte do INSS retido no recibo que cabe à competência. */
  inssRetido: number;
  /** 13º adiantado nas férias pagas neste mês (só FGTS). */
  fgtsExtra: number;
}

/** Férias de um funcionário que tocam a competência. */
export function feriasNaCompetencia(regs: RegistroFeriasFolha[], funcionarioId: string, competencia: string): FeriasDoMes | undefined {
  let dias = 0;
  let base = 0;
  let inssRetido = 0;
  let fgtsExtra = 0;
  let achou = false;
  for (const r of regs) {
    if (r.funcionario_id !== funcionarioId) continue;
    const x = lerRecibo(r);
    if (!x) continue;
    const g = gozoNaCompetencia(x.inicio, x.dias, competencia);
    if (g.calendario > 0) {
      achou = true;
      dias += g.calendario;
      base = arred(base + rateio(x.tributavel, x.dias, g.antes, g.calendario));
      inssRetido = arred(inssRetido + rateio(x.inss, x.dias, g.antes, g.calendario));
    }
    if (x.adiant13 > 0 && x.pagamento.startsWith(competencia)) {
      achou = true;
      fgtsExtra = arred(fgtsExtra + x.adiant13);
    }
  }
  return achou ? { dias: Math.min(30, dias), base, inssRetido, fgtsExtra } : undefined;
}

/** 1ª parcela do 13º paga junto com as férias, por funcionário, nas férias pagas no ano. */
export function adiantamento13DasFerias(regs: RegistroFeriasFolha[], ano: number): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of regs) {
    const x = lerRecibo(r);
    if (!x || !(x.adiant13 > 0) || !x.pagamento.startsWith(String(ano))) continue;
    m.set(r.funcionario_id, arred((m.get(r.funcionario_id) ?? 0) + x.adiant13));
  }
  return m;
}

/** IRRF retido no recibo de férias: entra na DCTFWeb do mês do pagamento (tributação em separado). */
export function irrfDasFerias(r: RegistroFeriasFolha): { valor: number; pagamento: string } | null {
  const x = lerRecibo(r);
  return x && x.irrf > 0 ? { valor: x.irrf, pagamento: x.pagamento } : null;
}
