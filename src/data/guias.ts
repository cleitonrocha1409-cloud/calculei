// Blog Cálculo em Dia: artigos para quem emprega, sempre levando a uma ferramenta do site
// e ao Cálculo em Dia Empresas (lista de espera enquanto o sistema não abre).
import type { NomeIcone } from "../components/Icone.astro";

export interface Ferramenta {
  nome: string;
  url: string;
  /** Verbo do botão, ex.: "Gerar o holerite". */
  acao: string;
  icone: NomeIcone;
}

export type TemaCapa = "holerite" | "decimo" | "escala" | "custo" | "ferias" | "ponto" | "prolabore" | "horaExtra" | "demissao" | "guias";

export interface Guia {
  slug: string;
  /** Assunto mostrado como etiqueta no blog. */
  categoria: string;
  /** Minutos de leitura. */
  leitura: number;
  /** Ilustração da capa. */
  capa: TemaCapa;
  /** Título do artigo (h1). */
  titulo: string;
  /** Título curto para listas e trilha. */
  curto: string;
  /** Título para o Google (até ~60 caracteres, palavra-chave primeiro). */
  seoTitulo: string;
  /** Palavras-chave do artigo (article:tag e JSON-LD). */
  tags: string[];
  descricao: string;
  publicado: string; // AAAA-MM-DD
  atualizado?: string;
  ferramenta: Ferramenta;
  /** Slugs de outros guias para "Leia também". */
  relacionados: string[];
}

const F = {
  holerite: { nome: "Gerador de holerite", url: "/trabalhista/gerador-de-holerite/", acao: "Gerar o holerite grátis", icone: "holerite" },
  recibo13: { nome: "Recibo de 13º salário", url: "/trabalhista/recibo-de-13-salario/", acao: "Gerar o recibo do 13º grátis", icone: "decimo" },
  escala: { nome: "Escala de trabalho", url: "/trabalhista/escala-de-trabalho/", acao: "Montar a escala grátis", icone: "escala" },
  custo: { nome: "Custo do fim da 6x1 para a empresa", url: "/fim-da-escala-6x1/custo-para-empresa/", acao: "Calcular o custo grátis", icone: "pessoas" },
  ferias: { nome: "Recibo de férias", url: "/trabalhista/recibo-de-ferias/", acao: "Gerar o recibo de férias grátis", icone: "ferias" },
  ponto: { nome: "Folha de ponto", url: "/trabalhista/folha-de-ponto/", acao: "Gerar a folha de ponto grátis", icone: "ponto" },
  prolabore: { nome: "Recibo de pró-labore", url: "/trabalhista/recibo-de-pro-labore/", acao: "Gerar o recibo de pró-labore grátis", icone: "prolabore" },
  horaExtra: { nome: "Calculadora de hora extra", url: "/trabalhista/calculo-hora-extra/", acao: "Calcular a hora extra grátis", icone: "ponto" },
  rescisao: { nome: "Calculadora de rescisão", url: "/trabalhista/calculo-de-rescisao/", acao: "Calcular a rescisão grátis", icone: "pasta" },
} satisfies Record<string, Ferramenta>;

export const GUIAS: Guia[] = [
  {
    slug: "salario-minimo-2027",
    titulo: "Salário mínimo 2027: R$ 1.743. O que muda para a empresa?",
    curto: "Salário mínimo 2027",
    seoTitulo: "Salário mínimo 2027: R$ 1.743, valor por dia e por hora",
    tags: ["salário mínimo 2027", "novo salário mínimo", "salário mínimo por hora", "piso salarial 2027", "reajuste do salário mínimo", "folha de pagamento"],
    categoria: "Folha de pagamento",
    leitura: 3,
    capa: "custo",
    descricao: "O salário mínimo de 2027 é de R$ 1.743, a partir de 1º de janeiro: R$ 58,10 por dia e R$ 8,30 por hora (jornada de 42h). Veja o reajuste, quem é afetado e o que a empresa precisa ajustar na folha.",
    publicado: "2026-12-27",
    ferramenta: F.holerite,
    relacionados: ["como-fazer-holerite-do-funcionario", "quanto-custa-um-funcionario-no-simples-nacional", "pro-labore"],
  },
  {
    slug: "como-fazer-holerite-do-funcionario",
    titulo: "Holerite do funcionário: como fazer o cálculo em 2026?",
    curto: "Holerite",    seoTitulo: "Como fazer holerite do funcionário em 2026",    tags: ["holerite", "contracheque", "como fazer holerite", "holerite online grátis", "modelo de contracheque", "INSS 2026", "folha de pagamento"],
    categoria: "Folha de pagamento",
    leitura: 4,
    capa: "holerite",
    descricao: "Aprenda a montar o holerite (contracheque) do seu funcionário: proventos, INSS e IRRF de 2026, FGTS, vale-transporte e as duas vias. Com exemplo em reais e gerador grátis.",
    publicado: "2026-12-03",
    ferramenta: F.holerite,
    relacionados: ["guias-da-folha-fgts-dctfweb-das", "hora-extra-do-funcionario", "quanto-custa-um-funcionario-no-simples-nacional"],
  },
  {
    slug: "segunda-parcela-do-13-salario",
    titulo: "13º salário: como calcular e pagar a 2ª parcela até 20/12?",
    curto: "2ª parcela do 13º",    seoTitulo: "2ª parcela do 13º salário 2026: como calcular e pagar",    tags: ["13º salário", "segunda parcela do 13º", "décimo terceiro 2026", "recibo de 13º salário", "INSS do 13º", "prazo 20 de dezembro"],
    categoria: "13º salário",
    leitura: 4,
    capa: "decimo",
    descricao: "Como a empresa calcula a segunda parcela do 13º em 2026: avos, médias, desconto da 1ª parcela, INSS e IRRF, prazo de 20/12, guias e recibo. Com exemplo e gerador grátis.",
    publicado: "2026-12-03",
    ferramenta: F.recibo13,
    relacionados: ["guias-da-folha-fgts-dctfweb-das", "como-fazer-holerite-do-funcionario", "ferias-do-funcionario"],
  },
  {
    slug: "escala-5x2-para-comercio",
    titulo: "Escala 5x2: como montar na minha loja com poucos funcionários?",
    curto: "Escala 5x2",    seoTitulo: "Escala 5x2: como montar com poucos funcionários",    tags: ["escala 5x2", "modelo de escala 5x2", "escala de trabalho", "fim da escala 6x1", "escala para comércio", "folgas no domingo"],
    categoria: "Jornada e escala",
    leitura: 4,
    capa: "escala",
    descricao: "Como montar a escala 5x2 de uma loja, padaria ou restaurante com 2 a 6 funcionários depois do fim da 6x1: folgas, domingos, 42 horas e modelos prontos para imprimir.",
    publicado: "2026-12-03",
    ferramenta: F.escala,
    relacionados: ["folha-de-ponto", "hora-extra-do-funcionario", "quanto-custa-um-funcionario-no-simples-nacional"],
  },
  {
    slug: "quanto-custa-um-funcionario-no-simples-nacional",
    titulo: "Quanto custa um funcionário para a minha empresa?",
    curto: "Custo do funcionário",    seoTitulo: "Quanto custa um funcionário em 2026 no Simples Nacional",    tags: ["custo de funcionário", "quanto custa um funcionário", "encargos trabalhistas", "Simples Nacional", "FGTS", "provisão de férias e 13º"],
    categoria: "Custos",
    leitura: 3,
    capa: "custo",
    descricao: "Quanto um funcionário custa por mês para empresa do Simples Nacional em 2026: salário, FGTS, férias, 1/3, 13º, vale-transporte e o efeito do fim da 6x1. Com conta em reais.",
    publicado: "2026-12-03",
    ferramenta: F.custo,
    relacionados: ["quanto-custa-demitir-um-funcionario", "como-fazer-holerite-do-funcionario", "escala-5x2-para-comercio"],
  },
  {
    slug: "ferias-do-funcionario",
    titulo: "Férias do funcionário: como devo calcular?",
    curto: "Férias",    seoTitulo: "Férias do funcionário: como calcular em 2026",    tags: ["férias do funcionário", "cálculo de férias", "recibo de férias", "1/3 de férias", "abono pecuniário", "férias em dobro"],
    categoria: "Férias",
    leitura: 3,
    capa: "ferias",
    descricao: "Guia para a empresa: quando o funcionário tem direito a férias, prazo para conceder, como dividir em 3 períodos, 1/3, abono, INSS, IRRF e pagamento 2 dias antes. Com recibo grátis.",
    publicado: "2026-12-03",
    ferramenta: F.ferias,
    relacionados: ["como-fazer-holerite-do-funcionario", "segunda-parcela-do-13-salario", "quanto-custa-um-funcionario-no-simples-nacional"],
  },
  {
    slug: "folha-de-ponto",
    titulo: "Folha de ponto: minha empresa é obrigada a ter?",
    curto: "Folha de ponto",    seoTitulo: "Folha de ponto: quando é obrigatória e como fazer",    tags: ["folha de ponto", "controle de ponto", "folha de ponto manual", "CLT art. 74", "intervalo de almoço", "hora extra"],
    categoria: "Jornada e escala",
    leitura: 3,
    capa: "ponto",
    descricao: "Quando a empresa é obrigada a controlar o ponto, o que a folha precisa ter, como registrar intervalo, hora extra e folgas da escala 5x2. Com folha de ponto grátis para imprimir.",
    publicado: "2026-12-03",
    ferramenta: F.ponto,
    relacionados: ["escala-5x2-para-comercio", "hora-extra-do-funcionario", "como-fazer-holerite-do-funcionario"],
  },
  {
    slug: "pro-labore",
    titulo: "Pró-labore: quanto o sócio deve tirar e como pagar o INSS?",
    curto: "Pró-labore",    seoTitulo: "Pró-labore 2026: quanto o sócio deve tirar e INSS",    tags: ["pró-labore", "INSS do sócio", "distribuição de lucros", "recibo de pró-labore", "Fator R", "Simples Nacional"],
    categoria: "Sócios",
    leitura: 3,
    capa: "prolabore",
    descricao: "O que é pró-labore, diferença para a distribuição de lucros, INSS de 11% em 2026, imposto de renda, recibo mensal e o que muda no Simples Nacional. Com recibo grátis.",
    publicado: "2026-12-03",
    ferramenta: F.prolabore,
    relacionados: ["guias-da-folha-fgts-dctfweb-das", "quanto-custa-um-funcionario-no-simples-nacional", "como-fazer-holerite-do-funcionario"],
  },
  {
    slug: "hora-extra-do-funcionario",
    titulo: "Hora extra: como calcular com a nova jornada de 42 horas?",
    curto: "Hora extra",    seoTitulo: "Hora extra 2026: como calcular com a jornada de 42h",    tags: ["hora extra", "cálculo de hora extra", "divisor 210", "jornada de 42 horas", "DSR sobre hora extra", "adicional noturno"],
    categoria: "Jornada e escala",
    leitura: 3,
    capa: "horaExtra",
    descricao: "Como a empresa calcula hora extra em 2026: divisor da jornada de 44, 42 ou 40 horas, adicional de 50% e 100%, DSR, adicional noturno e limites. Com exemplo e calculadora grátis.",
    publicado: "2026-12-03",
    ferramenta: F.horaExtra,
    relacionados: ["escala-5x2-para-comercio", "folha-de-ponto", "como-fazer-holerite-do-funcionario"],
  },
  {
    slug: "quanto-custa-demitir-um-funcionario",
    titulo: "Quanto custa demitir um funcionário sem justa causa?",
    curto: "Custo de demitir",    seoTitulo: "Quanto custa demitir um funcionário em 2026",    tags: ["demissão sem justa causa", "custo de demissão", "rescisão", "multa de 40% do FGTS", "aviso prévio", "verbas rescisórias"],
    categoria: "Rescisão",
    leitura: 3,
    capa: "demissao",
    descricao: "O que a empresa paga ao demitir sem justa causa: saldo de salário, aviso prévio, férias, 13º, multa de 40% do FGTS, prazo de 10 dias e guias. Com exemplo e calculadora grátis.",
    publicado: "2026-12-03",
    ferramenta: F.rescisao,
    relacionados: ["quanto-custa-um-funcionario-no-simples-nacional", "ferias-do-funcionario", "guias-da-folha-fgts-dctfweb-das"],
  },
  {
    slug: "guias-da-folha-fgts-dctfweb-das",
    titulo: "Quais guias a empresa paga todo mês sobre a folha?",
    curto: "Guias da folha",    seoTitulo: "Guias da folha: FGTS Digital, DCTFWeb e DAS",    tags: ["FGTS Digital", "DCTFWeb", "DAS", "guias da folha", "vencimento dia 20", "eSocial"],
    categoria: "Impostos e guias",
    leitura: 3,
    capa: "guias",
    descricao: "Quais guias a pequena empresa paga todo mês sobre a folha: FGTS Digital, DARF da DCTFWeb e DAS do Simples. Vencimentos, o que entra em cada uma e as guias do 13º.",
    publicado: "2026-12-03",
    ferramenta: F.holerite,
    relacionados: ["segunda-parcela-do-13-salario", "como-fazer-holerite-do-funcionario", "pro-labore"],
  },
];

export const guiaPorSlug = (slug: string) => {
  const g = GUIAS.find((x) => x.slug === slug);
  if (!g) throw new Error(`Guia não encontrado: ${slug}`);
  return g;
};

/** Páginas de ferramentas que também levam a um artigo do blog (além da ferramenta principal de cada artigo). */
const EXTRAS: Record<string, string[]> = {
  "/trabalhista/calculo-de-ferias/": ["ferias-do-funcionario"],
  "/trabalhista/calculo-decimo-terceiro/": ["segunda-parcela-do-13-salario"],
  "/trabalhista/salario-liquido/": ["como-fazer-holerite-do-funcionario"],
  "/trabalhista/gerador-de-holerite/": ["guias-da-folha-fgts-dctfweb-das"],
  "/fim-da-escala-6x1/montador-de-escala/": ["escala-5x2-para-comercio"],
  "/fim-da-escala-6x1/nova-jornada/": ["hora-extra-do-funcionario", "escala-5x2-para-comercio"],
  "/trabalhista/fgts-e-multa/": ["quanto-custa-demitir-um-funcionario"],
};

/** Artigos do blog ligados a uma página de ferramenta (para os links internos). */
export const guiasDaPagina = (url: string): Guia[] => {
  const slugs = new Set([...GUIAS.filter((g) => g.ferramenta.url === url).map((g) => g.slug), ...(EXTRAS[url] ?? [])]);
  return [...slugs].map(guiaPorSlug);
};
