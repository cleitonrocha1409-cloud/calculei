// Leitura e gravação no banco do Cálculo em Dia Empresas.
import type { Env } from "./acesso";
import { type Chaves, cifrar, decifrar, marca, novoId } from "./cripto";
import type { DadosEmpresa, DadosFuncionario } from "./validacao";

export type Papel = "dono" | "contador" | "auxiliar";

/** O que cada papel pode fazer na empresa. */
export const permissoes = (p: Papel) => ({
  verSensivel: p !== "auxiliar", // CPF, PIS, nascimento, conta
  editarPessoas: p !== "auxiliar", // cadastro, salário, desligamento
  equipe: p === "dono", // convidar e remover acessos
  empresa: p !== "auxiliar", // dados da empresa
  auditoria: p === "dono",
});

export const PLANOS = {
  teste: { nome: "Teste grátis", limite: 20 },
  essencial: { nome: "Essencial", limite: 3 },
  profissional: { nome: "Profissional", limite: 10 },
  negocio: { nome: "Negócio", limite: Infinity }, // R$ 5 por funcionário acima de 20
} as const;
export type Plano = keyof typeof PLANOS;
export const TESTE_DIAS = 14;

const hoje = () => new Date().toISOString().slice(0, 10);

export interface EmpresaResumo {
  id: string;
  razao_social: string;
  nome_fantasia: string | null;
  cnpj: string;
  papel: Papel;
  ativos: number;
}

export async function empresasDoUsuario(env: Env, usuarioId: string): Promise<EmpresaResumo[]> {
  const r = await env.APP.prepare(
    `SELECT e.id, e.razao_social, e.nome_fantasia, e.cnpj, m.papel,
       (SELECT COUNT(*) FROM funcionarios f WHERE f.empresa_id = e.id AND f.desligamento IS NULL) AS ativos
     FROM membros m JOIN empresas e ON e.id = m.empresa_id
     WHERE m.usuario_id = ? AND e.excluida_em IS NULL ORDER BY e.razao_social`,
  )
    .bind(usuarioId)
    .all<EmpresaResumo>();
  return r.results;
}

export interface Empresa extends DadosEmpresa {
  id: string;
  papel: Papel;
  plano: Plano;
  situacao: string;
  teste_ate: string | null;
}

/** Empresa com o papel do usuário; null se ele não tem acesso. */
export async function empresaDoUsuario(env: Env, empresaId: string, usuarioId: string): Promise<Empresa | null> {
  return env.APP.prepare(
    `SELECT e.*, m.papel, COALESCE(a.plano, 'teste') AS plano, COALESCE(a.situacao, 'teste') AS situacao, a.teste_ate
     FROM empresas e JOIN membros m ON m.empresa_id = e.id AND m.usuario_id = ?
     LEFT JOIN assinaturas a ON a.empresa_id = e.id
     WHERE e.id = ? AND e.excluida_em IS NULL`,
  )
    .bind(usuarioId, empresaId)
    .first<Empresa>();
}

export async function criarEmpresa(env: Env, d: DadosEmpresa, usuarioId: string): Promise<string> {
  const id = novoId();
  const testeAte = new Date(Date.now() + TESTE_DIAS * 86400_000).toISOString().slice(0, 10);
  await env.APP.batch([
    env.APP.prepare(
      `INSERT INTO empresas (id, cnpj, razao_social, nome_fantasia, regime, rat, fap, terceiros, uf, municipio, convencao, acordo_42h)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, d.cnpj, d.razao_social, d.nome_fantasia, d.regime, d.rat, d.fap, d.terceiros, d.uf, d.municipio, d.convencao, d.acordo_42h),
    env.APP.prepare("INSERT INTO membros (empresa_id, usuario_id, papel) VALUES (?, ?, 'dono')").bind(id, usuarioId),
    env.APP.prepare("INSERT INTO assinaturas (empresa_id, plano, situacao, teste_ate) VALUES (?, 'teste', 'teste', ?)").bind(id, testeAte),
  ]);
  return id;
}

export async function atualizarEmpresa(env: Env, id: string, d: DadosEmpresa) {
  await env.APP.prepare(
    `UPDATE empresas SET cnpj = ?, razao_social = ?, nome_fantasia = ?, regime = ?, rat = ?, fap = ?, terceiros = ?, uf = ?,
       municipio = ?, convencao = ?, acordo_42h = ? WHERE id = ?`,
  )
    .bind(d.cnpj, d.razao_social, d.nome_fantasia, d.regime, d.rat, d.fap, d.terceiros, d.uf, d.municipio, d.convencao, d.acordo_42h, id)
    .run();
}

// Funcionários ------------------------------------------------------------

export interface FuncionarioLinha {
  id: string;
  nome: string;
  cargo: string | null;
  admissao: string;
  desligamento: string | null;
  salario: number | null;
}

export async function listarFuncionarios(env: Env, empresaId: string, incluirDesligados = false): Promise<FuncionarioLinha[]> {
  const r = await env.APP.prepare(
    `SELECT f.id, f.nome, f.cargo, f.admissao, f.desligamento,
       (SELECT s.valor FROM salarios s WHERE s.funcionario_id = f.id AND s.vigencia <= ? ORDER BY s.vigencia DESC, s.criado_em DESC LIMIT 1) AS salario
     FROM funcionarios f WHERE f.empresa_id = ? ${incluirDesligados ? "" : "AND f.desligamento IS NULL"}
     ORDER BY f.desligamento IS NOT NULL, f.nome`,
  )
    .bind(hoje(), empresaId)
    .all<FuncionarioLinha>();
  return r.results;
}

export const contarAtivos = async (env: Env, empresaId: string) =>
  Number(
    (await env.APP.prepare("SELECT COUNT(*) AS n FROM funcionarios WHERE empresa_id = ? AND desligamento IS NULL").bind(empresaId).first<{ n: number }>())
      ?.n ?? 0,
  );

export interface Funcionario extends Omit<DadosFuncionario, "cpf" | "pis" | "nascimento" | "banco" | "salario"> {
  id: string;
  empresa_id: string;
  cpf: string | null;
  pis: string | null;
  nascimento: string | null;
  banco: string | null;
  desligamento: string | null;
  motivo_desligamento: string | null;
}

export interface Salario {
  id: string;
  vigencia: string;
  valor: number;
  motivo: string;
  criado_em: string;
}

/** Busca o funcionário; decifra os dados sensíveis só quando o papel permite. */
export async function obterFuncionario(env: Env, k: Chaves | null, empresaId: string, id: string): Promise<Funcionario | null> {
  const f = await env.APP.prepare("SELECT * FROM funcionarios WHERE id = ? AND empresa_id = ?").bind(id, empresaId).first<Record<string, unknown>>();
  if (!f) return null;
  const sensivel = async (campo: string) => (k ? decifrar(k, f[campo] as string | null) : null);
  const { cpf_cifrado, cpf_hash, pis_cifrado, nascimento_cifrado, banco_cifrado, ...resto } = f;
  return {
    ...(resto as unknown as Funcionario),
    cpf: await sensivel("cpf_cifrado"),
    pis: await sensivel("pis_cifrado"),
    nascimento: await sensivel("nascimento_cifrado"),
    banco: await sensivel("banco_cifrado"),
  };
}

export async function historicoSalarios(env: Env, funcionarioId: string): Promise<Salario[]> {
  const r = await env.APP.prepare("SELECT id, vigencia, valor, motivo, criado_em FROM salarios WHERE funcionario_id = ? ORDER BY vigencia DESC, criado_em DESC")
    .bind(funcionarioId)
    .all<Salario>();
  return r.results;
}

export class CpfDuplicado extends Error {}

export async function criarFuncionario(env: Env, k: Chaves, empresaId: string, d: DadosFuncionario, usuarioId: string): Promise<string> {
  const id = novoId();
  const cpfHash = await marca(k, d.cpf);
  const existe = await env.APP.prepare("SELECT 1 FROM funcionarios WHERE empresa_id = ? AND cpf_hash = ?").bind(empresaId, cpfHash).first();
  if (existe) throw new CpfDuplicado();
  await env.APP.batch([
    env.APP.prepare(
      `INSERT INTO funcionarios (id, empresa_id, nome, cpf_cifrado, cpf_hash, pis_cifrado, nascimento_cifrado, banco_cifrado, cargo, cbo, admissao,
         tipo_salario, jornada_semanal, escala, dependentes_ir, filhos_salario_familia, vale_transporte, adiantamento_pct, insalubridade, periculosidade)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      id,
      empresaId,
      d.nome,
      await cifrar(k, d.cpf),
      cpfHash,
      await cifrar(k, d.pis),
      await cifrar(k, d.nascimento),
      await cifrar(k, d.banco),
      d.cargo,
      d.cbo,
      d.admissao,
      d.tipo_salario,
      d.jornada_semanal,
      d.escala,
      d.dependentes_ir,
      d.filhos_salario_familia,
      d.vale_transporte,
      d.adiantamento_pct,
      d.insalubridade,
      d.periculosidade,
    ),
    env.APP.prepare("INSERT INTO salarios (id, funcionario_id, vigencia, valor, motivo, criado_por) VALUES (?, ?, ?, ?, 'admissao', ?)").bind(
      novoId(),
      id,
      d.admissao,
      d.salario,
      usuarioId,
    ),
  ]);
  return id;
}

export async function atualizarFuncionario(env: Env, k: Chaves, empresaId: string, id: string, d: DadosFuncionario) {
  const cpfHash = await marca(k, d.cpf);
  const outro = await env.APP.prepare("SELECT 1 FROM funcionarios WHERE empresa_id = ? AND cpf_hash = ? AND id <> ?").bind(empresaId, cpfHash, id).first();
  if (outro) throw new CpfDuplicado();
  await env.APP.prepare(
    `UPDATE funcionarios SET nome = ?, cpf_cifrado = ?, cpf_hash = ?, pis_cifrado = ?, nascimento_cifrado = ?, banco_cifrado = ?, cargo = ?, cbo = ?,
       admissao = ?, tipo_salario = ?, jornada_semanal = ?, escala = ?, dependentes_ir = ?, filhos_salario_familia = ?, vale_transporte = ?,
       adiantamento_pct = ?, insalubridade = ?, periculosidade = ?, atualizado_em = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
     WHERE id = ? AND empresa_id = ?`,
  )
    .bind(
      d.nome,
      await cifrar(k, d.cpf),
      cpfHash,
      await cifrar(k, d.pis),
      await cifrar(k, d.nascimento),
      await cifrar(k, d.banco),
      d.cargo,
      d.cbo,
      d.admissao,
      d.tipo_salario,
      d.jornada_semanal,
      d.escala,
      d.dependentes_ir,
      d.filhos_salario_familia,
      d.vale_transporte,
      d.adiantamento_pct,
      d.insalubridade,
      d.periculosidade,
      id,
      empresaId,
    )
    .run();
}

export async function novoSalario(env: Env, funcionarioId: string, s: { vigencia: string; valor: number; motivo: string }, usuarioId: string) {
  await env.APP.prepare("INSERT INTO salarios (id, funcionario_id, vigencia, valor, motivo, criado_por) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(novoId(), funcionarioId, s.vigencia, s.valor, s.motivo, usuarioId)
    .run();
}

export async function desligar(env: Env, empresaId: string, id: string, data: string | null, motivo: string | null) {
  await env.APP.prepare("UPDATE funcionarios SET desligamento = ?, motivo_desligamento = ?, atualizado_em = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ? AND empresa_id = ?")
    .bind(data, motivo, id, empresaId)
    .run();
}

// Sócios -------------------------------------------------------------------

export interface Socio {
  id: string;
  nome: string;
  pro_labore: number;
  dependentes_ir: number;
  saida: string | null;
}

export async function listarSocios(env: Env, empresaId: string): Promise<Socio[]> {
  return (await env.APP.prepare("SELECT id, nome, pro_labore, dependentes_ir, saida FROM socios WHERE empresa_id = ? ORDER BY saida IS NOT NULL, nome").bind(empresaId).all<Socio>())
    .results;
}

export async function criarSocio(env: Env, k: Chaves, empresaId: string, d: { nome: string; cpf: string; pro_labore: number; dependentes_ir: number }) {
  const cpfHash = await marca(k, d.cpf);
  const existe = await env.APP.prepare("SELECT 1 FROM socios WHERE empresa_id = ? AND cpf_hash = ?").bind(empresaId, cpfHash).first();
  if (existe) throw new CpfDuplicado();
  const id = novoId();
  await env.APP.prepare("INSERT INTO socios (id, empresa_id, nome, cpf_cifrado, cpf_hash, pro_labore, dependentes_ir) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, empresaId, d.nome, await cifrar(k, d.cpf), cpfHash, d.pro_labore, d.dependentes_ir)
    .run();
  return id;
}

export async function atualizarSocio(env: Env, empresaId: string, id: string, d: { pro_labore: number; dependentes_ir: number; saida: string | null }) {
  await env.APP.prepare("UPDATE socios SET pro_labore = ?, dependentes_ir = ?, saida = ? WHERE id = ? AND empresa_id = ?")
    .bind(d.pro_labore, d.dependentes_ir, d.saida, id, empresaId)
    .run();
}

// Equipe -------------------------------------------------------------------

export interface Membro {
  usuario_id: string;
  email: string;
  papel: Papel;
}
export interface Convite {
  id: string;
  email: string;
  papel: Papel;
  criado_em: string;
}

export async function equipe(env: Env, empresaId: string): Promise<{ membros: Membro[]; convites: Convite[] }> {
  const [m, c] = await env.APP.batch([
    env.APP.prepare("SELECT m.usuario_id, u.email, m.papel FROM membros m JOIN usuarios u ON u.id = m.usuario_id WHERE m.empresa_id = ? ORDER BY m.papel, u.email").bind(empresaId),
    env.APP.prepare("SELECT id, email, papel, criado_em FROM convites WHERE empresa_id = ? AND aceito_em IS NULL ORDER BY criado_em").bind(empresaId),
  ]);
  return { membros: m.results as unknown as Membro[], convites: c.results as unknown as Convite[] };
}

/** Convida por e-mail. Se a pessoa já tem conta, o acesso vale na hora. */
export async function convidar(env: Env, empresaId: string, email: string, papel: Papel, porUsuario: string): Promise<"membro" | "convite"> {
  const u = await env.APP.prepare("SELECT id FROM usuarios WHERE email = ?").bind(email).first<{ id: string }>();
  if (u) {
    await env.APP.prepare("INSERT INTO membros (empresa_id, usuario_id, papel) VALUES (?, ?, ?) ON CONFLICT(empresa_id, usuario_id) DO UPDATE SET papel = excluded.papel")
      .bind(empresaId, u.id, papel)
      .run();
    return "membro";
  }
  await env.APP.prepare(
    "INSERT INTO convites (id, empresa_id, email, papel, convidado_por) VALUES (?, ?, ?, ?, ?) ON CONFLICT(empresa_id, email) DO UPDATE SET papel = excluded.papel, aceito_em = NULL",
  )
    .bind(novoId(), empresaId, email, papel, porUsuario)
    .run();
  return "convite";
}

export async function removerMembro(env: Env, empresaId: string, usuarioId: string): Promise<boolean> {
  const donos = await env.APP.prepare("SELECT usuario_id FROM membros WHERE empresa_id = ? AND papel = 'dono'").bind(empresaId).all<{ usuario_id: string }>();
  if (donos.results.length === 1 && donos.results[0].usuario_id === usuarioId) return false; // a empresa precisa de um dono
  await env.APP.prepare("DELETE FROM membros WHERE empresa_id = ? AND usuario_id = ?").bind(empresaId, usuarioId).run();
  return true;
}

export async function cancelarConvite(env: Env, empresaId: string, id: string) {
  await env.APP.prepare("DELETE FROM convites WHERE id = ? AND empresa_id = ?").bind(id, empresaId).run();
}

export interface RegistroAuditoria {
  quando: string;
  email: string | null;
  acao: string;
  entidade: string | null;
  detalhe: string | null;
}

export async function auditoriaDaEmpresa(env: Env, empresaId: string, limite = 200): Promise<RegistroAuditoria[]> {
  return (
    await env.APP.prepare(
      "SELECT a.quando, u.email, a.acao, a.entidade, a.detalhe FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id WHERE a.empresa_id = ? ORDER BY a.id DESC LIMIT ?",
    )
      .bind(empresaId, limite)
      .all<RegistroAuditoria>()
  ).results;
}
