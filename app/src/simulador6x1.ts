// Simulador da transição da 6x1 com a equipe toda (EC 141/2026), a partir dos dados reais dos funcionários.
import { type Periodo, jornadaNoPeriodo } from "../../src/data/jornada";
import { arred } from "../../src/lib/dinheiro";
import type { FuncionarioJornada } from "./dados";

const SEMANAS_MES = 52 / 12;
/** Reflexo da hora extra habitual no descanso remunerado (2 dias de repouso a cada 5 trabalhados). */
const REFLEXO_DSR = 2 / 5;
/** Provisão de 13º e férias com 1/3: 1/12 + (1/12 × 4/3). */
const PROVISOES = 1 / 12 + 4 / 3 / 12;

export interface EmpresaSimulador {
  regime: string;
  rat: number | null;
  fap: number | null;
  terceiros: number | null;
  acordo_42h: number | boolean;
}

/** Encargos sobre a remuneração (fração): FGTS, INSS patronal conforme o regime e provisões de 13º e férias. */
export function encargosDaEmpresa(e: EmpresaSimulador): number {
  let sobreFolha = 0.08;
  if (e.regime === "presumido" || e.regime === "real") sobreFolha += 0.2 + ((e.rat ?? 0) * (e.fap ?? 1)) / 100 + (e.terceiros ?? 0) / 100;
  else if (e.regime === "mei") sobreFolha += 0.03;
  return (1 + PROVISOES) * (1 + sobreFolha) - 1;
}

export interface LinhaSimulador {
  id: string;
  nome: string;
  cargo: string | null;
  escala: string;
  jornadaHoje: number;
  jornada2026: number;
  jornada2027: number;
  salarioMensal: number | null;
  /** Horas a menos por mês a partir de dez/2027. */
  horasMes2027: number;
  valorHoraHoje: number | null;
  valorHora2027: number | null;
  /** Custo mensal para manter as horas de hoje com hora extra, a partir de dez/2027. */
  horaExtra2027: number;
  avisos: string[];
}

export interface FaseSimulador {
  horasMes: number;
  afetados: number;
  horaExtraMes: number;
  pessoasEquivalentes: number;
  contratacoes: number;
  contratarMes: number;
}

export interface ResultadoSimulador {
  encargos: number;
  linhas: LinhaSimulador[];
  transicao: FaseSimulador;
  final: FaseSimulador;
  folhaMes: number;
  semSalario: number;
  avisos: string[];
}

/** Salário mensal equivalente: horistas recebem pelas horas do mês (jornada × 5). */
const mensal = (f: FuncionarioJornada) => (f.salario == null ? null : f.tipo_salario === "hora" ? f.salario * f.jornada_semanal * 5 : f.salario);

function fase(linhas: { horasSemana: number; salario: number | null; novaSemana: number }[], encargos: number): FaseSimulador {
  const afetados = linhas.filter((l) => l.horasSemana > 0 && l.salario != null);
  const horasMes = arred(afetados.reduce((t, l) => t + l.horasSemana * SEMANAS_MES, 0));
  const horaExtraMes = arred(
    afetados.reduce((t, l) => t + l.horasSemana * SEMANAS_MES * (l.salario! / (l.novaSemana * 5)) * 1.5 * (1 + REFLEXO_DSR) * (1 + encargos), 0),
  );
  // Contratar: quantas pessoas cobrem as horas que faltam, com o salário médio de quem perde horas.
  const novaMedia = afetados.length ? afetados.reduce((t, l) => t + l.novaSemana, 0) / afetados.length : 40;
  const pessoasEquivalentes = horasMes / (novaMedia * SEMANAS_MES);
  const contratacoes = afetados.length ? Math.ceil(pessoasEquivalentes - 1e-9) : 0;
  const salarioMedio = afetados.length ? afetados.reduce((t, l) => t + l.salario!, 0) / afetados.length : 0;
  return { horasMes, afetados: afetados.length, horaExtraMes, pessoasEquivalentes, contratacoes, contratarMes: arred(contratacoes * salarioMedio * (1 + encargos)) };
}

export function simularTransicao(emp: EmpresaSimulador, funcionarios: FuncionarioJornada[]): ResultadoSimulador {
  const acordo = !!emp.acordo_42h;
  const encargos = encargosDaEmpresa(emp);
  const avisos: string[] = [];
  const base = funcionarios.map((f) => {
    const salario = mensal(f);
    const j = (p: Periodo) => (f.escala === "12x36" ? f.jornada_semanal : jornadaNoPeriodo(f.jornada_semanal, p, acordo));
    const j26 = j("transicao");
    const j27 = j("final");
    const linhaAvisos: string[] = [];
    if (f.escala === "6x1") linhaAvisos.push("Precisa de 2 folgas por semana a partir de 16/12/2026.");
    if (f.escala === "12x36") linhaAvisos.push("Escala 12x36: confira com o contador como a convenção trata a nova jornada.");
    if (f.escala === "outra") linhaAvisos.push("Escala sem padrão: confira os dias de folga.");
    if (f.tipo_salario === "hora") linhaAvisos.push("Horista: o salário do mês foi estimado pela jornada de hoje.");
    if (salario == null) linhaAvisos.push("Sem salário cadastrado: fica fora dos custos.");
    const horasMes27 = arred((f.jornada_semanal - j27) * SEMANAS_MES);
    const vh = (semanal: number) => (salario == null ? null : arred(salario / (semanal * 5)));
    const he27 =
      salario == null || horasMes27 <= 0 ? 0 : arred(horasMes27 * (salario / (j27 * 5)) * 1.5 * (1 + REFLEXO_DSR) * (1 + encargos));
    const linha: LinhaSimulador = {
      id: f.id,
      nome: f.nome,
      cargo: f.cargo,
      escala: f.escala,
      jornadaHoje: f.jornada_semanal,
      jornada2026: j26,
      jornada2027: j27,
      salarioMensal: salario == null ? null : arred(salario),
      horasMes2027: horasMes27,
      valorHoraHoje: vh(f.jornada_semanal),
      valorHora2027: vh(j27),
      horaExtra2027: he27,
      avisos: linhaAvisos,
    };
    return { linha, salario, perda26: f.jornada_semanal - j26, perda27: f.jornada_semanal - j27, j26, j27 };
  });
  const semSalario = base.filter((b) => b.salario == null).length;
  if (semSalario) avisos.push(`${semSalario} ${semSalario === 1 ? "funcionário está" : "funcionários estão"} sem salário cadastrado e ficaram fora dos custos.`);
  if (!acordo)
    avisos.push("Sem acordo ou convenção coletiva para 42 horas, a jornada diária continua limitada a 8 horas: com 2 folgas, já são 40 horas por semana em dezembro de 2026.");
  return {
    encargos,
    linhas: base.map((b) => b.linha),
    transicao: fase(base.map((b) => ({ horasSemana: b.perda26, salario: b.salario, novaSemana: b.j26 })), encargos),
    final: fase(base.map((b) => ({ horasSemana: b.perda27, salario: b.salario, novaSemana: b.j27 })), encargos),
    folhaMes: arred(base.reduce((t, b) => t + (b.salario ?? 0), 0) * (1 + encargos)),
    semSalario,
    avisos,
  };
}
