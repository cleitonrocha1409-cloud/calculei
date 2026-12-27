// Calendários oficiais de pagamento. Atualizar uma vez por ano, quando o governo publica o do ano seguinte.
// Datas conferidas em 13/12/2026: nenhuma cai em fim de semana ou feriado nacional (ver tests/calendarios.test.ts).

/** Mês de competência (1–12) → dias de pagamento por final 1,2,…,9,0. Dia < 10 = mês seguinte. */
type Tabela = Record<number, number[]>;

function expandir(ano: number, t: Tabela, viraMes = true): Record<number, string[]> {
  const out: Record<number, string[]> = {};
  for (const [m, dias] of Object.entries(t)) {
    const mes = Number(m);
    out[mes] = dias.map((d) => {
      let a = ano;
      let mm = mes;
      if (viraMes && d < 10) mm += 1;
      if (mm === 13) {
        mm = 1;
        a += 1;
      }
      return `${a}-${String(mm).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    });
  }
  return out;
}

// INSS 2026, benefícios de até 1 salário mínimo. Índice 0 = final 1 … índice 9 = final 0.
// Fonte: Tabela de Pagamento de Benefícios 2026 do INSS. Abril corrigido pelas notícias oficiais (27/4 e 4/5).
const INSS_2026_PISO: Tabela = {
  1: [26, 27, 28, 29, 30, 2, 3, 4, 5, 6],
  2: [23, 24, 25, 26, 27, 2, 3, 4, 5, 6],
  3: [25, 26, 27, 30, 31, 1, 2, 6, 7, 8],
  4: [24, 27, 28, 29, 30, 4, 5, 6, 7, 8],
  5: [25, 26, 27, 28, 29, 1, 2, 3, 5, 8],
  6: [24, 25, 26, 29, 30, 1, 2, 3, 6, 7],
  7: [27, 28, 29, 30, 31, 3, 4, 5, 6, 7],
  8: [25, 26, 27, 28, 31, 1, 2, 3, 4, 8],
  9: [24, 25, 28, 29, 30, 1, 2, 5, 6, 7],
  10: [26, 27, 28, 29, 30, 3, 4, 5, 6, 9],
  11: [24, 25, 26, 27, 30, 1, 2, 3, 4, 7],
  12: [22, 23, 28, 29, 30, 4, 5, 6, 7, 8],
};

// INSS 2027, benefícios de até 1 salário mínimo. Índice 0 = final 1 … índice 9 = final 0.
// Fonte: calendário de 2027 divulgado pelo INSS em 8/12/2026 (Agência Brasil). Dezembro paga de 23/12/2027 a 7/1/2028.
const INSS_2027_PISO: Tabela = {
  1: [25, 26, 27, 28, 29, 1, 2, 3, 4, 5],
  2: [22, 23, 24, 25, 26, 1, 2, 3, 4, 5],
  3: [24, 25, 29, 30, 31, 1, 2, 5, 6, 7],
  4: [26, 27, 28, 29, 30, 3, 4, 5, 6, 7],
  5: [24, 25, 26, 28, 31, 1, 2, 3, 4, 7],
  6: [24, 25, 28, 29, 30, 1, 2, 5, 6, 7],
  7: [26, 27, 28, 29, 30, 2, 3, 4, 5, 6],
  8: [25, 26, 27, 30, 31, 1, 2, 3, 6, 8],
  9: [24, 27, 28, 29, 30, 1, 4, 5, 6, 7],
  10: [25, 26, 27, 28, 29, 1, 3, 4, 5, 8],
  11: [24, 25, 26, 29, 30, 1, 2, 3, 6, 7],
  12: [23, 27, 28, 29, 30, 3, 4, 5, 6, 7],
};

// Bolsa Família 2026, por final do NIS (índice 0 = final 1). Fonte: calendário do MDS; out–dez revisados em 12/11/2026.
const BOLSA_2026: Tabela = {
  1: [19, 20, 21, 22, 23, 26, 27, 28, 29, 30],
  2: [12, 13, 18, 19, 20, 23, 24, 25, 26, 27],
  3: [18, 19, 20, 23, 24, 25, 26, 27, 30, 31],
  4: [16, 17, 20, 22, 23, 24, 27, 28, 29, 30],
  5: [18, 19, 20, 21, 22, 25, 26, 27, 28, 29],
  6: [17, 18, 19, 22, 23, 24, 25, 26, 29, 30],
  7: [20, 21, 22, 23, 24, 27, 28, 29, 30, 31],
  8: [18, 19, 20, 21, 24, 25, 26, 27, 28, 31],
  9: [17, 18, 21, 22, 23, 24, 25, 28, 29, 30],
  // Out–dez: calendário extraordinário do MDS (El Niño), em 3 dias: final 1, final 2 e os finais 3 a 0 juntos.
  10: [19, 20, 21, 21, 21, 21, 21, 21, 21, 21],
  11: [16, 17, 18, 18, 18, 18, 18, 18, 18, 18],
  12: [10, 11, 14, 14, 14, 14, 14, 14, 14, 14],
};

// Bolsa Família 2027, por final do NIS (índice 0 = final 1). Portaria MDS nº 1.243, de 22/12/2026 (DOU extra de 23/12):
// pagamento concentrado em 4 dias úteis consecutivos. Jan e fev são de transição (final 1, final 2, final 3 e os finais 4 a 0
// juntos); de março em diante, os grupos são 1 e 2; 3, 4 e 5; 6, 7 e 8; 9 e 0. Janelas de jan (18–21) e fev (15–18)
// confirmadas pelo MDS/Agência Brasil; datas por final conferidas em Exame, NC News e Cadê Brasília (24–26/12/2026).
const g4 = (a: number, b: number, c: number, d: number) => [a, a, b, b, b, c, c, c, d, d];
const BOLSA_2027: Tabela = {
  1: [18, 19, 20, 21, 21, 21, 21, 21, 21, 21],
  2: [15, 16, 17, 18, 18, 18, 18, 18, 18, 18],
  3: g4(16, 17, 18, 19),
  4: g4(13, 14, 15, 16),
  5: g4(18, 19, 20, 21),
  6: g4(15, 16, 17, 18),
  7: g4(13, 14, 15, 16),
  8: g4(17, 18, 19, 20),
  9: g4(14, 15, 16, 17),
  10: g4(19, 20, 21, 22),
  11: g4(16, 17, 18, 19),
  12: g4(14, 15, 16, 17),
};

export const CALENDARIOS = {
  atualizadoEm: "2026-12-27",
  inss: {
    2026: expandir(2026, INSS_2026_PISO),
    2027: expandir(2027, INSS_2027_PISO),
    fonte: "Tabelas de Pagamento de Benefícios 2026 e 2027, INSS",
    fonteUrl: "https://www.gov.br/inss/pt-br",
  },
  bolsa: {
    2026: expandir(2026, BOLSA_2026, false),
    2027: expandir(2027, BOLSA_2027, false),
    fonte: "Calendários de pagamento 2026 e 2027 do Ministério do Desenvolvimento e Assistência Social (MDS); 2027 pela Portaria MDS nº 1.243/2026",
    fonteUrl: "https://www.gov.br/mds/pt-br",
  },
  pis: {
    // Mês de nascimento (1–12) → data de liberação. Regra fixa do Codefat: dia 15 ou o dia útil seguinte.
    2026: { 1: "2026-02-16", 2: "2026-03-16", 3: "2026-04-15", 4: "2026-04-15", 5: "2026-05-15", 6: "2026-05-15", 7: "2026-06-15", 8: "2026-06-15", 9: "2026-07-15", 10: "2026-07-15", 11: "2026-08-17", 12: "2026-08-17" } as Record<number, string>,
    prazo2026: "2026-12-30",
    // Ano-base 2025. Resolução Codefat nº 1.032 (dez/2025), datas confirmadas por InfoMoney e Rankia em 27/12/2026.
    2027: { 1: "2027-02-15", 2: "2027-03-15", 3: "2027-04-15", 4: "2027-04-15", 5: "2027-05-17", 6: "2027-05-17", 7: "2027-06-15", 8: "2027-06-15", 9: "2027-07-15", 10: "2027-07-15", 11: "2027-08-16", 12: "2027-08-16" } as Record<number, string>,
    fonte: "Resolução do Codefat sobre o calendário do abono salarial",
    fonteUrl: "https://www.gov.br/trabalho-e-emprego/pt-br",
  },
};

/** Feriados nacionais usados para conferir as datas (2026, 2027 e início de 2028). Inclui Carnaval e Corpus Christi. */
export const FERIADOS = [
  "2026-01-01", "2026-02-16", "2026-02-17", "2026-04-03", "2026-04-21", "2026-05-01", "2026-06-04", "2026-09-07",
  "2026-10-12", "2026-11-02", "2026-11-15", "2026-11-20", "2026-12-25",
  "2027-01-01", "2027-02-08", "2027-02-09", "2027-03-26", "2027-04-21", "2027-05-01", "2027-05-27", "2027-09-07",
  "2027-10-12", "2027-11-02", "2027-11-15", "2027-11-20", "2027-12-25", "2028-01-01",
];
