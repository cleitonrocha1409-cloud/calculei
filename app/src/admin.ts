// Administração do Cálculo em Dia Empresas: visão dos clientes, assinaturas e mensagens.
// Por desenho, nada aqui lê dados de funcionários (nome, CPF, salário): só contagens.
import type { Env } from "./acesso";
import { novoId } from "./cripto";

export const ehAdmin = async (env: Env, email: string) => !!(await env.APP.prepare("SELECT 1 FROM admins WHERE email = ?").bind(email).first());

export async function emailsAdmins(env: Env): Promise<string[]> {
  return (await env.APP.prepare("SELECT email FROM admins").all<{ email: string }>()).results.map((x) => x.email);
}

export interface ClienteAdmin {
  id: string;
  razao_social: string;
  nome_fantasia: string | null;
  regime: string;
  criado_em: string;
  plano: string;
  situacao: string;
  teste_ate: string | null;
  periodo_ate: string | null;
  asaas_cliente: string | null;
  asaas_assinatura: string | null;
  asaas_plano: string | null;
  cancelada_em: string | null;
  ativos: number;
  donos: string | null;
  ultimo_acesso: string | null;
  folhas_fechadas: number;
  nao_lidas: number;
}

export async function clientes(env: Env): Promise<ClienteAdmin[]> {
  return (
    await env.APP.prepare(
      `SELECT e.id, e.razao_social, e.nome_fantasia, e.regime, e.criado_em,
         COALESCE(a.plano, 'teste') AS plano, COALESCE(a.situacao, 'teste') AS situacao, a.teste_ate, a.periodo_ate, a.asaas_cliente, a.asaas_assinatura, a.asaas_plano, a.cancelada_em,
         (SELECT COUNT(*) FROM funcionarios f WHERE f.empresa_id = e.id AND f.desligamento IS NULL) AS ativos,
         (SELECT GROUP_CONCAT(u.email, ', ') FROM membros m JOIN usuarios u ON u.id = m.usuario_id WHERE m.empresa_id = e.id AND m.papel = 'dono') AS donos,
         (SELECT MAX(u.ultimo_acesso) FROM membros m JOIN usuarios u ON u.id = m.usuario_id WHERE m.empresa_id = e.id) AS ultimo_acesso,
         (SELECT COUNT(*) FROM folhas fo WHERE fo.empresa_id = e.id AND fo.situacao = 'fechada') AS folhas_fechadas,
         (SELECT COALESCE(SUM(c.nao_lidas_admin), 0) FROM conversas c JOIN membros m ON m.usuario_id = c.usuario_id WHERE m.empresa_id = e.id) AS nao_lidas
       FROM empresas e LEFT JOIN assinaturas a ON a.empresa_id = e.id
       WHERE e.excluida_em IS NULL ORDER BY e.criado_em DESC`,
    ).all<ClienteAdmin>()
  ).results;
}

export interface UsoEmpresa {
  folhas: number;
  ferias: number;
  escalas: number;
  socios: number;
  acoes30: { acao: string; entidade: string | null; n: number }[];
}

/** Uso de uma empresa (só contagens). */
export async function uso(env: Env, empresaId: string): Promise<UsoEmpresa> {
  const [f, fe, es, so, ac] = await env.APP.batch([
    env.APP.prepare("SELECT COUNT(*) AS n FROM folhas WHERE empresa_id = ? AND situacao = 'fechada'").bind(empresaId),
    env.APP.prepare("SELECT COUNT(*) AS n FROM ferias r JOIN funcionarios f ON f.id = r.funcionario_id WHERE f.empresa_id = ?").bind(empresaId),
    env.APP.prepare("SELECT COUNT(*) AS n FROM escalas WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare("SELECT COUNT(*) AS n FROM socios WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare(
      "SELECT acao, entidade, COUNT(*) AS n FROM auditoria WHERE empresa_id = ? AND quando > strftime('%Y-%m-%dT%H:%M:%SZ','now','-30 day') GROUP BY acao, entidade ORDER BY n DESC LIMIT 12",
    ).bind(empresaId),
  ]);
  const n = (r: D1Result) => Number((r.results?.[0] as { n: number } | undefined)?.n ?? 0);
  return { folhas: n(f), ferias: n(fe), escalas: n(es), socios: n(so), acoes30: ac.results as UsoEmpresa["acoes30"] };
}

export async function estenderTeste(env: Env, empresaId: string, dias: number) {
  await env.APP.prepare(
    `UPDATE assinaturas SET teste_ate = date(MAX(COALESCE(teste_ate, date('now')), date('now')), ?), situacao = CASE WHEN situacao IN ('expirada','teste') THEN 'teste' ELSE situacao END,
       atualizado_em = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE empresa_id = ?`,
  )
    .bind(`+${dias} day`, empresaId)
    .run();
}

export async function definirBloqueio(env: Env, empresaId: string, bloquear: boolean) {
  await env.APP.prepare(
    `UPDATE assinaturas SET situacao = CASE WHEN ? = 1 THEN 'bloqueada' WHEN plano = 'teste' THEN 'teste' ELSE 'ativa' END, atualizado_em = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE empresa_id = ?`,
  )
    .bind(bloquear ? 1 : 0, empresaId)
    .run();
}

// Mensagens ------------------------------------------------------------------------

export interface Conversa {
  id: string;
  usuario_id: string;
  email: string;
  empresa_id: string | null;
  empresa: string | null;
  assunto: string;
  situacao: string;
  nao_lidas_admin: number;
  nao_lidas_cliente: number;
  comunicado: number;
  atualizado_em: string;
}

export interface Mensagem {
  id: string;
  autor: "cliente" | "admin";
  autor_email: string | null;
  texto: string;
  criado_em: string;
}

const SEL_CONVERSA = `SELECT c.*, u.email, COALESCE(e.nome_fantasia, e.razao_social) AS empresa
  FROM conversas c JOIN usuarios u ON u.id = c.usuario_id LEFT JOIN empresas e ON e.id = c.empresa_id`;

export async function conversasDoUsuario(env: Env, usuarioId: string): Promise<Conversa[]> {
  return (await env.APP.prepare(`${SEL_CONVERSA} WHERE c.usuario_id = ? ORDER BY c.atualizado_em DESC`).bind(usuarioId).all<Conversa>()).results;
}

export async function conversasAdmin(env: Env, filtro: "abertas" | "todas"): Promise<Conversa[]> {
  const onde = filtro === "abertas" ? "WHERE c.situacao = 'aberta' AND c.comunicado = 0" : "WHERE c.comunicado = 0";
  return (await env.APP.prepare(`${SEL_CONVERSA} ${onde} ORDER BY c.nao_lidas_admin > 0 DESC, c.atualizado_em DESC LIMIT 200`).all<Conversa>()).results;
}

export async function obterConversa(env: Env, id: string): Promise<Conversa | null> {
  return env.APP.prepare(`${SEL_CONVERSA} WHERE c.id = ?`).bind(id).first<Conversa>();
}

export async function mensagensDa(env: Env, conversaId: string): Promise<Mensagem[]> {
  return (await env.APP.prepare("SELECT id, autor, autor_email, texto, criado_em FROM mensagens WHERE conversa_id = ? ORDER BY criado_em, rowid").bind(conversaId).all<Mensagem>())
    .results;
}

export async function novaConversa(env: Env, usuarioId: string, empresaId: string | null, assunto: string, texto: string, email: string): Promise<string> {
  const id = novoId();
  await env.APP.batch([
    env.APP.prepare("INSERT INTO conversas (id, usuario_id, empresa_id, assunto, nao_lidas_admin) VALUES (?, ?, ?, ?, 1)").bind(id, usuarioId, empresaId, assunto),
    env.APP.prepare("INSERT INTO mensagens (id, conversa_id, autor, autor_email, texto) VALUES (?, ?, 'cliente', ?, ?)").bind(novoId(), id, email, texto),
  ]);
  return id;
}

export async function responder(env: Env, conversaId: string, autor: "cliente" | "admin", email: string, texto: string) {
  const contador = autor === "cliente" ? "nao_lidas_admin = nao_lidas_admin + 1, situacao = 'aberta'" : "nao_lidas_cliente = nao_lidas_cliente + 1, situacao = 'respondida'";
  await env.APP.batch([
    env.APP.prepare("INSERT INTO mensagens (id, conversa_id, autor, autor_email, texto) VALUES (?, ?, ?, ?, ?)").bind(novoId(), conversaId, autor, email, texto),
    env.APP.prepare(`UPDATE conversas SET ${contador}, atualizado_em = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?`).bind(conversaId),
  ]);
}

export async function marcarLida(env: Env, conversaId: string, por: "cliente" | "admin") {
  await env.APP.prepare(`UPDATE conversas SET ${por === "admin" ? "nao_lidas_admin" : "nao_lidas_cliente"} = 0 WHERE id = ?`).bind(conversaId).run();
}

export async function encerrar(env: Env, conversaId: string) {
  await env.APP.prepare("UPDATE conversas SET situacao = 'encerrada', nao_lidas_admin = 0 WHERE id = ?").bind(conversaId).run();
}

export const naoLidasCliente = async (env: Env, usuarioId: string) =>
  Number((await env.APP.prepare("SELECT COALESCE(SUM(nao_lidas_cliente), 0) AS n FROM conversas WHERE usuario_id = ?").bind(usuarioId).first<{ n: number }>())?.n ?? 0);

/** Comunicado: uma conversa para cada usuário com empresa ativa. */
export async function comunicado(env: Env, assunto: string, texto: string, emailAdmin: string): Promise<string[]> {
  const usuarios = (
    await env.APP.prepare(
      `SELECT DISTINCT u.id, u.email FROM usuarios u JOIN membros m ON m.usuario_id = u.id JOIN empresas e ON e.id = m.empresa_id WHERE e.excluida_em IS NULL`,
    ).all<{ id: string; email: string }>()
  ).results;
  const ops = [];
  for (const u of usuarios) {
    const id = novoId();
    ops.push(
      env.APP.prepare("INSERT INTO conversas (id, usuario_id, assunto, situacao, nao_lidas_cliente, comunicado) VALUES (?, ?, ?, 'respondida', 1, 1)").bind(id, u.id, assunto),
      env.APP.prepare("INSERT INTO mensagens (id, conversa_id, autor, autor_email, texto) VALUES (?, ?, 'admin', ?, ?)").bind(novoId(), id, emailAdmin, texto),
    );
  }
  for (let i = 0; i < ops.length; i += 50) await env.APP.batch(ops.slice(i, i + 50));
  return usuarios.map((u) => u.email);
}

// Lista de espera (banco do site) ----------------------------------------------------

export async function listaEspera(env: Env & { LISTA?: D1Database }) {
  if (!env.LISTA) return null;
  const [t, o, ult] = await env.LISTA.batch([
    env.LISTA.prepare("SELECT COUNT(*) AS n, SUM(criado_em > strftime('%Y-%m-%dT%H:%M:%SZ','now','-7 day')) AS semana FROM inscricoes"),
    env.LISTA.prepare(
      "SELECT COALESCE(substr(origem, 1, instr(origem || '?', '?') - 1), '—') AS pagina, COUNT(*) AS n FROM inscricoes GROUP BY pagina ORDER BY n DESC LIMIT 8",
    ),
    env.LISTA.prepare("SELECT email, perfil, funcionarios, origem, criado_em FROM inscricoes ORDER BY criado_em DESC LIMIT 30"),
  ]);
  const tot = t.results[0] as { n: number; semana: number | null };
  return {
    total: tot.n,
    semana: tot.semana ?? 0,
    origens: o.results as { pagina: string; n: number }[],
    ultimas: ult.results as { email: string; perfil: string; funcionarios: string | null; origem: string | null; criado_em: string }[],
  };
}
