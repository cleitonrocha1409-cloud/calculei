// Escalas da empresa: configuração salva, equipe ligada a cada escala e validação do formulário.
import type { DadosEscala, Horario } from "../../src/lib/trabalhista/escala";
import type { Env } from "./acesso";
import { novoId } from "./cripto";
import type { Campos } from "./validacao";

export type ConfigEscala = Omit<DadosEscala, "competencia">;

export interface Escala {
  id: string;
  nome: string;
  config: ConfigEscala;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

function lerHorario(c: Campos, prefixo: string, erros: Record<string, string>): Horario | null {
  const entrada = String(c[`${prefixo}entrada`] ?? "").trim();
  const saida = String(c[`${prefixo}saida`] ?? "").trim();
  if (!entrada && !saida) return null;
  if (!HORA.test(entrada)) erros[`${prefixo}entrada`] = "Use o formato 08:00.";
  if (!HORA.test(saida)) erros[`${prefixo}saida`] = "Use o formato 17:00.";
  const intervalo = Math.max(0, Math.min(240, Math.floor(Number(String(c[`${prefixo}intervalo`] ?? "0").replace(",", ".")) || 0)));
  return { entrada, saida, intervalo };
}

export function validarEscala(c: Campos, acordo42h: boolean): { dados?: { nome: string; config: ConfigEscala }; erros?: Record<string, string> } {
  const erros: Record<string, string> = {};
  const nome = String(c.nome ?? "").trim().slice(0, 60);
  if (nome.length < 2) erros.nome = "Dê um nome à escala, por exemplo \"Balcão manhã\".";
  const modo = c.modo === "12x36" ? "12x36" : "semanal";
  const horario = lerHorario(c, "", erros);
  if (!horario && !erros.entrada) erros.entrada = "Informe o horário de entrada e saída.";
  const folgas = modo === "semanal" ? [0, 1, 2, 3, 4, 5, 6].filter((d) => c[`folga${d}`]) : [];
  if (modo === "semanal" && folgas.length >= 7) erros.folgas = "Deixe pelo menos um dia de trabalho.";
  const horarioSabado = modo === "semanal" ? lerHorario(c, "sab_", erros) : null;
  const inicio12x36 = modo === "12x36" ? String(c.inicio12x36 ?? "") : undefined;
  if (modo === "12x36" && !/^\d{4}-\d{2}-\d{2}$/.test(inicio12x36 ?? "")) erros.inicio12x36 = "Informe um dia de plantão para alternar a partir dele.";
  if (Object.keys(erros).length) return { erros };
  return {
    dados: {
      nome,
      config: { modo, folgas, horario: horario!, horarioSabado, inicio12x36, trabalhaFeriados: !!c.trabalhaFeriados, acordo42h },
    },
  };
}

export async function listarEscalas(env: Env, empresaId: string): Promise<Escala[]> {
  const r = await env.APP.prepare("SELECT id, nome, configuracao FROM escalas WHERE empresa_id = ? ORDER BY nome").bind(empresaId).all<{ id: string; nome: string; configuracao: string }>();
  return r.results.map((x) => ({ id: x.id, nome: x.nome, config: JSON.parse(x.configuracao) as ConfigEscala }));
}

export async function salvarEscala(env: Env, empresaId: string, id: string | null, nome: string, config: ConfigEscala, equipe: string[]): Promise<string> {
  const eid = id ?? novoId();
  const ops = [
    id
      ? env.APP.prepare("UPDATE escalas SET nome = ?, configuracao = ? WHERE id = ? AND empresa_id = ?").bind(nome, JSON.stringify(config), eid, empresaId)
      : env.APP.prepare("INSERT INTO escalas (id, empresa_id, nome, configuracao) VALUES (?, ?, ?, ?)").bind(eid, empresaId, nome, JSON.stringify(config)),
    // Quem saiu da equipe fica sem escala; quem entrou passa a usar esta.
    env.APP.prepare(`UPDATE funcionarios SET escala_id = NULL WHERE empresa_id = ? AND escala_id = ?`).bind(empresaId, eid),
  ];
  for (const f of equipe) ops.push(env.APP.prepare("UPDATE funcionarios SET escala_id = ? WHERE id = ? AND empresa_id = ?").bind(eid, f, empresaId));
  await env.APP.batch(ops);
  return eid;
}

export async function excluirEscala(env: Env, empresaId: string, id: string) {
  await env.APP.batch([
    env.APP.prepare("UPDATE funcionarios SET escala_id = NULL WHERE empresa_id = ? AND escala_id = ?").bind(empresaId, id),
    env.APP.prepare("DELETE FROM escalas WHERE id = ? AND empresa_id = ?").bind(id, empresaId),
  ]);
}

export async function equipeDasEscalas(env: Env, empresaId: string): Promise<{ id: string; nome: string; cargo: string | null; escala_id: string | null; admissao: string; desligamento: string | null }[]> {
  return (
    await env.APP.prepare("SELECT id, nome, cargo, escala_id, admissao, desligamento FROM funcionarios WHERE empresa_id = ? ORDER BY nome")
      .bind(empresaId)
      .all<{ id: string; nome: string; cargo: string | null; escala_id: string | null; admissao: string; desligamento: string | null }>()
  ).results;
}
