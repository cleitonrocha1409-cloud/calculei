// Fim da escala 6x1 — Emenda Constitucional 141/2026 (publicada em 16/10/2026).
// Fontes divergem em um dia sobre o início (16 ou 17/12); usamos 16/12, dois meses após a publicação.

export const EC141 = {
  publicacao: "2026-10-16",
  inicio42h: "2026-12-16", // 42h semanais e 2 dias de repouso
  inicio40h: "2027-12-16", // 40h semanais
  limiteDiario: 8,
  // Na fase de 42h, a jornada pode ser distribuída em 5 dias de até 8h24, sem hora extra pelos 24 minutos, mesmo sem
  // acordo coletivo (liminar do STF nas ADIs 8.041 e 8.042, 12/11/2026, até 15/12/2027).
  diarioComAcordo42h: 8.4,
  diarioTransicao: 8.4,
  // Quem tem diploma e salário a partir de 2,5 × teto do INSS pode ter regras próprias de jornada.
  limiteHipersuficiente: 21188.87,
};

export type Periodo = "atual" | "transicao" | "final";

export const PERIODOS: Record<Periodo, { rotulo: string; curto: string }> = {
  atual: { rotulo: "Até 15/12/2026 (regra atual, 44h)", curto: "Hoje" },
  transicao: { rotulo: "De 16/12/2026 a 15/12/2027 (42h)", curto: "Dez/2026" },
  final: { rotulo: "A partir de 16/12/2027 (40h)", curto: "Dez/2027" },
};

/**
 * Jornada semanal máxima em cada período (EC 141/2026).
 * Na transição, são 42h com ou sem acordo coletivo: a liminar do STF de 12/11/2026 (ADIs 8.041 e 8.042) permite
 * distribuir as 42h em 5 dias de até 8h24 sem hora extra até 15/12/2027. O parâmetro do acordo fica só por compatibilidade.
 */
export function tetoSemanal(periodo: Periodo, _acordo42h = false): number {
  if (periodo === "atual") return 44;
  if (periodo === "transicao") return 42;
  return 40;
}

/** Período da EC 141 de uma data (AAAA-MM-DD). */
export function periodoDaData(iso: string): Periodo {
  return iso < EC141.inicio42h ? "atual" : iso < EC141.inicio40h ? "transicao" : "final";
}

/**
 * Divisor de horas de uma competência (AAAA-MM), para a jornada contratada.
 * No mês em que o limite muda (dez/2026 e dez/2027), vale o divisor mais favorável ao empregado, o do novo limite
 * (Decreto 13.173/2026, art. 5º, parágrafo único). Divisores: 220 (44h), 210 (42h), 200 (40h) — art. 5º.
 */
export function divisorDaCompetencia(jornadaContratada: number, competencia: string): number {
  const [a, m] = competencia.split("-").map(Number);
  const ultimoDia = `${competencia}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
  return divisorMensal(jornadaNoPeriodo(jornadaContratada, periodoDaData(ultimoDia), false));
}

/** Jornada semanal de um contrato num período: a menor entre a contratada e o teto. */
export function jornadaNoPeriodo(contratada: number, periodo: Periodo, acordo42h: boolean): number {
  return Math.min(contratada, tetoSemanal(periodo, acordo42h));
}

/** Divisor mensal de horas (CLT): jornada semanal × 5. 44h → 220; 42h → 210; 40h → 200. */
export const divisorMensal = (semanal: number) => semanal * 5;

/** Dias de trabalho por semana no período. */
export const diasNoPeriodo = (diasAtuais: number, periodo: Periodo) => (periodo === "atual" ? diasAtuais : Math.min(diasAtuais, 5));
