// Reforma tributária do consumo — EC 132/2023 e LC 214/2025.
export const REFORMA = {
  // Alíquota de referência da CBS para 2027 aprovada pelo Senado em 09/12/2026 (Projeto de Resolução nº 10/2026).
  // O TCU havia calculado 11,3% em 28/10/2026. Vale só para 2027; para 2028 será recalculada.
  cbsReferencia2027: 0.105,
  statusCbs: "Alíquota de referência de 10,5% aprovada pelo Senado em 09/12/2026 (o TCU havia calculado 11,3%). Vale para 2027 e será recalculada para 2028.",
  teste2026: { cbs: 0.009, ibs: 0.001 },
  ibsTransicao: 0.001, // 2027 e 2028: 0,05% estadual + 0,05% municipal
  reducaoCbsTransicao: 0.001, // a CBS é reduzida em 0,1 ponto em 2027 e 2028
};

export const REDUCOES = {
  padrao: { rotulo: "Alíquota padrão", fator: 0, exemplos: "A maioria dos bens e serviços" },
  r30: { rotulo: "Redução de 30%", fator: 0.3, exemplos: "Profissões intelectuais regulamentadas, como advogados, contadores e engenheiros" },
  r60: { rotulo: "Redução de 60%", fator: 0.6, exemplos: "Saúde, educação, medicamentos, alimentos fora da cesta básica, transporte coletivo" },
  zero: { rotulo: "Alíquota zero", fator: 1, exemplos: "Itens da Cesta Básica Nacional e alguns medicamentos" },
} as const;

export type Reducao = keyof typeof REDUCOES;
