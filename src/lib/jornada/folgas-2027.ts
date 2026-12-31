// O que o fim da escala 6x1 muda no ano de 2027: folgas a mais, horas a menos e valor da hora (EC 141/2026).
import { EC141, divisorMensal, jornadaNoPeriodo } from "../../data/jornada";
import { arred } from "../dinheiro";
import { feriadosComNome } from "../trabalhista/escala";

export type EscalaAntes = "6x1" | "5x2";

export interface EntradaFolgas {
  escala: EscalaAntes; // como era até 15/12/2026
  jornada: number; // horas semanais até 15/12/2026
  diaNovaFolga?: number | null; // 0 = domingo … 6 = sábado; vazio = varia
  salario?: number;
}

export interface ResultadoFolgas {
  folgasSemanais: number; // quantas vezes a nova folga cai no ano
  feriadosNaFolga: { data: string; nome: string }[]; // já seriam dias livres
  diasLivres: number; // folgas a mais, sem contar esses feriados
  horasAMenos: number; // horas de trabalho a menos em 2027
  jornada2027: number;
  jornadaFim: number; // a partir de 16/12/2027
  aumentoHora: number; // fração, em 2027
  aumentoHoraFim: number; // fração, a partir de 16/12/2027
  hora?: { antes: number; em2027: number; fim: number };
  extra50?: { antes: number; em2027: number; fim: number };
}

export class ErroFolgas extends Error {}

const ANO = 2027;
const DIA = 86400000;

/** Dias de 2027 que caem num dia da semana (0 = domingo). */
export function datasDoDia(diaSemana: number, ano = ANO): string[] {
  const datas: string[] = [];
  for (let t = Date.UTC(ano, 0, 1); t <= Date.UTC(ano, 11, 31); t += DIA) {
    const d = new Date(t);
    if (d.getUTCDay() === diaSemana) datas.push(d.toISOString().slice(0, 10));
  }
  return datas;
}

export function calcularFolgas2027(e: EntradaFolgas): ResultadoFolgas {
  if (!(e.jornada >= 10 && e.jornada <= 44)) throw new ErroFolgas("A jornada semanal precisa estar entre 10 e 44 horas.");
  const jornada2027 = jornadaNoPeriodo(e.jornada, "transicao", false);
  const jornadaFim = jornadaNoPeriodo(e.jornada, "final", false);

  let folgasSemanais = 0;
  let feriadosNaFolga: { data: string; nome: string }[] = [];
  if (e.escala === "6x1") {
    if (e.diaNovaFolga === null || e.diaNovaFolga === undefined) folgasSemanais = 52;
    else {
      const datas = datasDoDia(e.diaNovaFolga);
      const feriados = feriadosComNome(ANO);
      folgasSemanais = datas.length;
      feriadosNaFolga = datas.filter((d) => feriados.has(d)).map((data) => ({ data, nome: feriados.get(data)! }));
    }
  }

  // Semanas de cada fase dentro de 2027: 42h até 15/12 e 40h de 16/12 em diante.
  const inicio40 = Date.parse(`${EC141.inicio40h}T00:00:00Z`);
  const dias42 = (inicio40 - Date.UTC(ANO, 0, 1)) / DIA;
  const dias40 = (Date.UTC(ANO + 1, 0, 1) - inicio40) / DIA;
  const horasAMenos = Math.round(((e.jornada - jornada2027) * dias42 + (e.jornada - jornadaFim) * dias40) / 7);

  const r: ResultadoFolgas = {
    folgasSemanais,
    feriadosNaFolga,
    diasLivres: folgasSemanais - feriadosNaFolga.length,
    horasAMenos,
    jornada2027,
    jornadaFim,
    aumentoHora: e.jornada / jornada2027 - 1,
    aumentoHoraFim: e.jornada / jornadaFim - 1,
  };
  if (e.salario && e.salario > 0) {
    const h = (semanal: number) => e.salario! / divisorMensal(semanal);
    r.hora = { antes: arred(h(e.jornada)), em2027: arred(h(jornada2027)), fim: arred(h(jornadaFim)) };
    r.extra50 = { antes: arred(h(e.jornada) * 1.5), em2027: arred(h(jornada2027) * 1.5), fim: arred(h(jornadaFim) * 1.5) };
  }
  return r;
}
