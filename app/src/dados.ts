// Leitura e gravação no banco do Cálculo em Dia Empresas.
import type { Env } from "./acesso";
import type { FuncionarioFolha, Lancamento, ResumoFolha, Rubrica } from "./folha";
import { CODIGOS_VARIAVEIS, type TipoFolha, VERSAO_TABELAS, fimMes, inicioMes } from "./folha";
import { type Chaves, cifrar, decifrar, marca, novoId, sha256 } from "./cripto";
import type { DadosEmpresa, DadosFuncionario } from "./validacao";

export type Papel = "dono" | "contador" | "auxiliar";

/** O que cada papel pode fazer na empresa. */
export const permissoes = (p: Papel) => ({
  verSensivel: p !== "auxiliar", // CPF, PIS, nascimento, conta
  editarPessoas: p !== "auxiliar", // cadastro, salário, desligamento
  equipe: p === "dono", // convidar e remover acessos
  empresa: p !== "auxiliar", // dados da empresa
  auditoria: p === "dono",
  lancarFolha: true, // todos lançam horas extras, faltas e comissões
  fecharFolha: p !== "auxiliar", // abrir, fechar e excluir a folha
});

export const PLANOS = {
  teste: { nome: "Teste grátis", limite: 40 },
  essencial: { nome: "Essencial", limite: 10, preco: 29 },
  profissional: { nome: "Profissional", limite: 20, preco: 49 },
  negocio: { nome: "Negócio", limite: Infinity, preco: 89, incluidos: 40, extra: 5 }, // R$ 5 por funcionário acima de 40
} as const;
export type Plano = keyof typeof PLANOS;

/** Ferramentas de cada plano. O teste grátis libera tudo, para a empresa conhecer o Negócio. */
export interface Recursos {
  /** Pessoas com acesso à empresa, contando o dono. */
  acessos: number;
  /** Planilha da folha para o contador (CSV). */
  exportarFolha: boolean;
  /** Histórico de quem acessou e alterou. */
  historico: boolean;
  /** Simulador da transição da 6x1 com a equipe toda. */
  simulador6x1: boolean;
}
const RECURSOS: Record<Plano, Recursos> = {
  teste: { acessos: Infinity, exportarFolha: true, historico: true, simulador6x1: true },
  essencial: { acessos: 2, exportarFolha: false, historico: false, simulador6x1: false },
  profissional: { acessos: 5, exportarFolha: true, historico: false, simulador6x1: false },
  negocio: { acessos: Infinity, exportarFolha: true, historico: true, simulador6x1: true },
};
/** Recursos da empresa: com o teste vencido ou a assinatura encerrada, valem os do Essencial. */
export const recursos = (emp: { plano: string; situacao?: string }): Recursos =>
  emp.situacao === "expirada" || emp.situacao === "cancelada" ? RECURSOS.essencial : (RECURSOS[emp.plano as Plano] ?? RECURSOS.essencial);
/** Plano mais barato que libera um recurso. */
export const planoQueLibera = (r: keyof Omit<Recursos, "acessos">): "profissional" | "negocio" => (RECURSOS.profissional[r] ? "profissional" : "negocio");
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
  periodo_ate: string | null;
  asaas_cliente: string | null;
  asaas_assinatura: string | null;
  asaas_plano: string | null;
  cancelada_em: string | null;
  das_mensal: number | null;
  dia_adiantamento: number;
  pagamento_salario: "mes-seguinte" | "mesmo-mes";
}

/** Empresa com o papel do usuário; null se ele não tem acesso. */
export async function empresaDoUsuario(env: Env, empresaId: string, usuarioId: string): Promise<Empresa | null> {
  return env.APP.prepare(
    `SELECT e.*, m.papel, COALESCE(a.plano, 'teste') AS plano,
       CASE WHEN COALESCE(a.situacao, 'teste') = 'teste' AND a.teste_ate IS NOT NULL AND a.teste_ate <= date('now', '-3 hours') THEN 'expirada' ELSE COALESCE(a.situacao, 'teste') END AS situacao,
       a.teste_ate, a.periodo_ate, a.asaas_cliente, a.asaas_assinatura, a.asaas_plano, a.cancelada_em
     FROM empresas e JOIN membros m ON m.empresa_id = e.id AND m.usuario_id = ?
     LEFT JOIN assinaturas a ON a.empresa_id = e.id
     WHERE e.id = ? AND e.excluida_em IS NULL`,
  )
    .bind(usuarioId, empresaId)
    .first<Empresa>();
}

/** Hash do CNPJ para o controle de um teste por CNPJ. */
export const hashCnpj = (cnpj: string) => sha256(`cnpj|${cnpj.replace(/\D/g, "")}`);

/** Cria a empresa. O teste grátis vale uma vez por CNPJ: se o CNPJ já teve teste, a empresa nasce sem teste. */
export async function criarEmpresa(env: Env, d: DadosEmpresa, usuarioId: string): Promise<{ id: string; comTeste: boolean }> {
  const id = novoId();
  const h = await hashCnpj(d.cnpj);
  const jaTeve = !!(await env.APP.prepare("SELECT 1 AS x FROM testes_cnpj WHERE cnpj_hash = ?").bind(h).first());
  const testeAte = jaTeve ? hoje() : new Date(Date.now() + TESTE_DIAS * 86400_000).toISOString().slice(0, 10);
  await env.APP.batch([
    env.APP.prepare(
      `INSERT INTO empresas (id, cnpj, razao_social, nome_fantasia, regime, rat, fap, terceiros, uf, municipio, convencao, acordo_42h)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, d.cnpj, d.razao_social, d.nome_fantasia, d.regime, d.rat, d.fap, d.terceiros, d.uf, d.municipio, d.convencao, d.acordo_42h),
    env.APP.prepare("INSERT INTO membros (empresa_id, usuario_id, papel) VALUES (?, ?, 'dono')").bind(id, usuarioId),
    env.APP.prepare("INSERT INTO assinaturas (empresa_id, plano, situacao, teste_ate) VALUES (?, 'teste', 'teste', ?)").bind(id, testeAte),
    env.APP.prepare("INSERT OR IGNORE INTO testes_cnpj (cnpj_hash) VALUES (?)").bind(h),
  ]);
  return { id, comTeste: !jaTeve };
}

/** Dias de consulta depois que o teste acaba ou a assinatura termina. Depois disso, só plano, exportar ou excluir. */
export const DIAS_CONSULTA = 90;

/** Data em que a empresa ficou sem plano (fim do teste ou do período pago), ou null se tem plano. */
export function semPlanoDesde(emp: { situacao: string; teste_ate: string | null; periodo_ate: string | null; cancelada_em: string | null }): string | null {
  if (emp.situacao === "expirada") return emp.teste_ate;
  if (emp.situacao === "cancelada") return emp.periodo_ate ?? emp.cancelada_em?.slice(0, 10) ?? null;
  return null;
}

/** Empresa sem plano há mais de 90 dias: dados guardados, mas só dá para assinar, exportar ou excluir. */
export function arquivada(emp: Parameters<typeof semPlanoDesde>[0], agora = hoje()): boolean {
  const desde = semPlanoDesde(emp);
  if (!desde) return false;
  return (Date.parse(agora) - Date.parse(desde)) / 86400_000 > DIAS_CONSULTA;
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
  escala: string;
  tipo_salario: string;
}

export async function listarFuncionarios(env: Env, empresaId: string, incluirDesligados = false): Promise<FuncionarioLinha[]> {
  const r = await env.APP.prepare(
    `SELECT f.id, f.nome, f.cargo, f.admissao, f.desligamento, f.escala, f.tipo_salario,
       (SELECT s.valor FROM salarios s WHERE s.funcionario_id = f.id AND s.vigencia <= ? ORDER BY s.vigencia DESC, s.criado_em DESC LIMIT 1) AS salario
     FROM funcionarios f WHERE f.empresa_id = ? ${incluirDesligados ? "" : "AND f.desligamento IS NULL"}
     ORDER BY f.desligamento IS NOT NULL, f.nome`,
  )
    .bind(hoje(), empresaId)
    .all<FuncionarioLinha>();
  return r.results;
}

export interface FuncionarioJornada {
  id: string;
  nome: string;
  cargo: string | null;
  tipo_salario: string;
  jornada_semanal: number;
  escala: string;
  salario: number | null;
}

/** Funcionários ativos com jornada, escala e salário vigente, para o simulador da 6x1. */
export async function funcionariosJornada(env: Env, empresaId: string): Promise<FuncionarioJornada[]> {
  const r = await env.APP.prepare(
    `SELECT f.id, f.nome, f.cargo, f.tipo_salario, f.jornada_semanal, f.escala,
       (SELECT s.valor FROM salarios s WHERE s.funcionario_id = f.id AND s.vigencia <= ? ORDER BY s.vigencia DESC, s.criado_em DESC LIMIT 1) AS salario
     FROM funcionarios f WHERE f.empresa_id = ? AND f.desligamento IS NULL ORDER BY f.nome`,
  )
    .bind(hoje(), empresaId)
    .all<FuncionarioJornada>();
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

// Folha do mês ---------------------------------------------------------------


export interface Folha {
  id: string;
  empresa_id: string;
  competencia: string;
  tipo: string;
  situacao: "rascunho" | "fechada";
  versao_tabelas: string;
  fechada_em: string | null;
  fechada_por_email: string | null;
  resumo: string | null;
}

export async function listarFolhas(env: Env, empresaId: string) {
  return (
    await env.APP.prepare(
      `SELECT f.id, f.competencia, f.tipo, f.situacao, f.fechada_em,
         (SELECT COUNT(*) FROM folha_itens i WHERE i.folha_id = f.id) AS itens,
         (SELECT SUM(liquido) FROM folha_itens i WHERE i.folha_id = f.id) AS liquido
       FROM folhas f WHERE f.empresa_id = ? ORDER BY f.competencia DESC, f.criado_em DESC`,
    )
      .bind(empresaId)
      .all<{ id: string; competencia: string; tipo: string; situacao: string; fechada_em: string | null; itens: number; liquido: number | null }>()
  ).results;
}

export class FolhaExiste extends Error {
  constructor(public id: string) {
    super("folha já existe");
  }
}

export async function criarFolha(env: Env, empresaId: string, competencia: string, tipo: TipoFolha = "mensal"): Promise<string> {
  const existe = await env.APP.prepare("SELECT id FROM folhas WHERE empresa_id = ? AND competencia = ? AND tipo = ?").bind(empresaId, competencia, tipo).first<{ id: string }>();
  if (existe) throw new FolhaExiste(existe.id);
  const id = novoId();
  await env.APP.prepare("INSERT INTO folhas (id, empresa_id, competencia, tipo, versao_tabelas) VALUES (?, ?, ?, ?, ?)")
    .bind(id, empresaId, competencia, tipo, VERSAO_TABELAS)
    .run();
  return id;
}

/** Soma das verbas variáveis e número de folhas mensais fechadas do ano, por funcionário (média do 13º e das férias). */
export async function variaveisDoAno(env: Env, empresaId: string, ano: number): Promise<Map<string, { soma: number; meses: number }>> {
  const r = await env.APP.prepare(
    `SELECT i.funcionario_id, i.resultado FROM folha_itens i JOIN folhas f ON f.id = i.folha_id
     WHERE f.empresa_id = ? AND f.tipo = 'mensal' AND f.situacao = 'fechada' AND f.competencia LIKE ?`,
  )
    .bind(empresaId, `${ano}-%`)
    .all<{ funcionario_id: string; resultado: string }>();
  const m = new Map<string, { soma: number; meses: number }>();
  for (const row of r.results) {
    const item = JSON.parse(row.resultado) as { resultado: { linhas: { codigo: string; vencimento?: number }[] } };
    const v = item.resultado.linhas.filter((l) => CODIGOS_VARIAVEIS.includes(l.codigo)).reduce((t, l) => t + (l.vencimento ?? 0), 0);
    const atual = m.get(row.funcionario_id) ?? { soma: 0, meses: 0 };
    m.set(row.funcionario_id, { soma: atual.soma + v, meses: atual.meses + 1 });
  }
  return m;
}

/** Valor da 1ª parcela do 13º paga a cada funcionário (folha 13-1 fechada do ano). */
export async function primeiraParcelaPaga(env: Env, empresaId: string, ano: number): Promise<Map<string, number>> {
  const r = await env.APP.prepare(
    `SELECT i.funcionario_id, i.total_vencimentos FROM folha_itens i JOIN folhas f ON f.id = i.folha_id
     WHERE f.empresa_id = ? AND f.tipo = '13-1' AND f.situacao = 'fechada' AND f.competencia = ?`,
  )
    .bind(empresaId, `${ano}-11`)
    .all<{ funcionario_id: string; total_vencimentos: number }>();
  return new Map(r.results.map((x) => [x.funcionario_id, x.total_vencimentos]));
}

export async function obterFolha(env: Env, empresaId: string, id: string): Promise<Folha | null> {
  return env.APP.prepare(
    "SELECT f.*, u.email AS fechada_por_email FROM folhas f LEFT JOIN usuarios u ON u.id = f.fechada_por WHERE f.id = ? AND f.empresa_id = ?",
  )
    .bind(id, empresaId)
    .first<Folha>();
}

/** Funcionários com vínculo na competência, com o salário vigente no último dia do mês. */
export async function funcionariosDaCompetencia(env: Env, empresaId: string, competencia: string): Promise<FuncionarioFolha[]> {
  const ini = inicioMes(competencia);
  const fim = fimMes(competencia);
  const r = await env.APP.prepare(
    `SELECT f.id, f.nome, f.cargo, f.admissao, f.desligamento, f.tipo_salario, f.jornada_semanal, f.escala, f.dependentes_ir,
       f.filhos_salario_familia, f.vale_transporte, f.adiantamento_pct, f.insalubridade, f.periculosidade,
       (SELECT s.valor FROM salarios s WHERE s.funcionario_id = f.id AND s.vigencia <= ?2 ORDER BY s.vigencia DESC, s.criado_em DESC LIMIT 1) AS salario,
       (SELECT COUNT(*) FROM salarios s WHERE s.funcionario_id = f.id AND s.vigencia > ?1 AND s.vigencia <= ?2 AND s.motivo <> 'admissao') AS mudou
     FROM funcionarios f
     WHERE f.empresa_id = ?3 AND f.admissao <= ?2 AND (f.desligamento IS NULL OR f.desligamento >= ?1)
     ORDER BY f.nome`,
  )
    .bind(ini, fim, empresaId)
    .all<FuncionarioFolha & { mudou: number }>();
  return r.results.filter((f) => f.salario !== null).map(({ mudou, ...f }) => ({ ...f, salarioMudouNoMes: mudou > 0 }));
}

export async function lancamentosDaFolha(env: Env, folhaId: string): Promise<Map<string, (Lancamento & { id: string })[]>> {
  const r = await env.APP.prepare("SELECT id, funcionario_id, rubrica, descricao, quantidade, valor, incide FROM lancamentos WHERE folha_id = ? ORDER BY rowid")
    .bind(folhaId)
    .all<Lancamento & { id: string; funcionario_id: string }>();
  const m = new Map<string, (Lancamento & { id: string })[]>();
  for (const l of r.results) {
    const lista = m.get(l.funcionario_id) ?? [];
    lista.push(l);
    m.set(l.funcionario_id, lista);
  }
  return m;
}

/** Substitui todos os lançamentos do funcionário na folha. */
export async function salvarLancamentos(env: Env, folhaId: string, funcionarioId: string, lancs: Lancamento[]) {
  const ops = [env.APP.prepare("DELETE FROM lancamentos WHERE folha_id = ? AND funcionario_id = ?").bind(folhaId, funcionarioId)];
  for (const l of lancs)
    ops.push(
      env.APP.prepare("INSERT INTO lancamentos (id, folha_id, funcionario_id, rubrica, descricao, quantidade, valor, incide) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(
        novoId(),
        folhaId,
        funcionarioId,
        l.rubrica as Rubrica,
        l.descricao ?? null,
        l.quantidade ?? null,
        l.valor ?? null,
        l.incide ?? null,
      ),
    );
  await env.APP.batch(ops);
}

export interface ItemCongelado {
  funcionario_id: string;
  resultado: string;
  total_vencimentos: number;
  total_descontos: number;
  liquido: number;
  numero_controle: string | null;
}

/** Fecha a folha: grava o resultado de cada funcionário e o resumo. Só funciona se ainda estiver em rascunho. */
export async function fecharFolha(
  env: Env,
  folhaId: string,
  usuarioId: string,
  itens: { funcionario_id: string; resultado: unknown; total_vencimentos: number; total_descontos: number; liquido: number; base_inss: number; base_fgts: number; base_irrf: number; fgts: number; inss: number; irrf: number; numero_controle: string }[],
  resumo: unknown,
): Promise<boolean> {
  const marcada = await env.APP.prepare(
    "UPDATE folhas SET situacao = 'fechada', fechada_em = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), fechada_por = ?, resumo = ? WHERE id = ? AND situacao = 'rascunho' RETURNING id",
  )
    .bind(usuarioId, JSON.stringify(resumo), folhaId)
    .first();
  if (!marcada) return false;
  const ops = itens.map((i) =>
    env.APP.prepare(
      `INSERT INTO folha_itens (folha_id, funcionario_id, resultado, total_vencimentos, total_descontos, liquido, base_inss, base_fgts, base_irrf, fgts, inss, irrf, numero_controle)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(folhaId, i.funcionario_id, JSON.stringify(i.resultado), i.total_vencimentos, i.total_descontos, i.liquido, i.base_inss, i.base_fgts, i.base_irrf, i.fgts, i.inss, i.irrf, i.numero_controle),
  );
  if (ops.length) await env.APP.batch(ops);
  return true;
}

export async function itensDaFolhaFechada(env: Env, folhaId: string): Promise<ItemCongelado[]> {
  return (
    await env.APP.prepare("SELECT funcionario_id, resultado, total_vencimentos, total_descontos, liquido, numero_controle FROM folha_itens WHERE folha_id = ?")
      .bind(folhaId)
      .all<ItemCongelado>()
  ).results;
}

export async function excluirFolhaRascunho(env: Env, empresaId: string, folhaId: string): Promise<boolean> {
  await env.APP.prepare("DELETE FROM folha_conferencia WHERE folha_id IN (SELECT id FROM folhas WHERE id = ? AND empresa_id = ? AND situacao = 'rascunho')").bind(folhaId, empresaId).run();
  const r = await env.APP.prepare("DELETE FROM folhas WHERE id = ? AND empresa_id = ? AND situacao = 'rascunho' RETURNING id").bind(folhaId, empresaId).first();
  return !!r;
}

export type { ResumoFolha };

// Férias ---------------------------------------------------------------------

export interface FeriasRegistro {
  id: string;
  funcionario_id: string;
  aquisitivo_inicio: string;
  aquisitivo_fim: string;
  gozo_inicio: string | null;
  dias: number | null;
  abono_dias: number;
  adianta_13: number;
  situacao: string;
  recibo: string | null;
  aviso_em: string | null;
  ciencia_em: string | null;
  criado_em: string;
}

export async function feriasDaEmpresa(env: Env, empresaId: string): Promise<FeriasRegistro[]> {
  return (
    await env.APP.prepare(
      `SELECT r.* FROM ferias r JOIN funcionarios f ON f.id = r.funcionario_id WHERE f.empresa_id = ? ORDER BY r.gozo_inicio DESC`,
    )
      .bind(empresaId)
      .all<FeriasRegistro>()
  ).results;
}

export async function registrarFerias(
  env: Env,
  r: { funcionario_id: string; aquisitivo_inicio: string; aquisitivo_fim: string; gozo_inicio: string; dias: number; abono_dias: number; adianta_13: number; recibo: unknown; aviso_em?: string | null },
): Promise<string> {
  const id = novoId();
  await env.APP.prepare(
    "INSERT INTO ferias (id, funcionario_id, aquisitivo_inicio, aquisitivo_fim, gozo_inicio, dias, abono_dias, adianta_13, situacao, recibo, aviso_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'paga', ?, ?)",
  )
    .bind(id, r.funcionario_id, r.aquisitivo_inicio, r.aquisitivo_fim, r.gozo_inicio, r.dias, r.abono_dias, r.adianta_13, JSON.stringify(r.recibo), r.aviso_em ?? null)
    .run();
  return id;
}

/** Registra (ou apaga, com data null) a ciência do funcionário no aviso de férias. */
export async function registrarCienciaFerias(env: Env, empresaId: string, id: string, data: string | null): Promise<boolean> {
  const r = await env.APP.prepare(
    "UPDATE ferias SET ciencia_em = ? WHERE id = ? AND funcionario_id IN (SELECT id FROM funcionarios WHERE empresa_id = ?) RETURNING id",
  )
    .bind(data, id, empresaId)
    .first();
  return !!r;
}

// Conferência da folha ---------------------------------------------------------

export type SituacaoConferencia = "sem-alteracao" | "lancado";

export async function conferenciasDaFolha(env: Env, folhaId: string): Promise<Map<string, SituacaoConferencia>> {
  const r = await env.APP.prepare("SELECT funcionario_id, situacao FROM folha_conferencia WHERE folha_id = ?").bind(folhaId).all<{ funcionario_id: string; situacao: SituacaoConferencia }>();
  return new Map(r.results.map((x) => [x.funcionario_id, x.situacao]));
}

export async function marcarConferido(env: Env, folhaId: string, funcionarioId: string, situacao: SituacaoConferencia | null, usuarioId: string) {
  if (!situacao) {
    await env.APP.prepare("DELETE FROM folha_conferencia WHERE folha_id = ? AND funcionario_id = ?").bind(folhaId, funcionarioId).run();
    return;
  }
  await env.APP.prepare(
    "INSERT INTO folha_conferencia (folha_id, funcionario_id, situacao, usuario_id) VALUES (?, ?, ?, ?) ON CONFLICT (folha_id, funcionario_id) DO UPDATE SET situacao = excluded.situacao, usuario_id = excluded.usuario_id, conferido_em = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')",
  )
    .bind(folhaId, funcionarioId, situacao, usuarioId)
    .run();
}

export async function excluirFerias(env: Env, empresaId: string, id: string): Promise<boolean> {
  const r = await env.APP.prepare(
    "DELETE FROM ferias WHERE id = ? AND funcionario_id IN (SELECT id FROM funcionarios WHERE empresa_id = ?) RETURNING id",
  )
    .bind(id, empresaId)
    .first();
  return !!r;
}

/** Média mensal das verbas variáveis nas folhas mensais fechadas entre duas competências (inclusive). */
export async function mediaVariaveis(env: Env, empresaId: string, funcionarioId: string, de: string, ate: string): Promise<{ soma: number; meses: number }> {
  const r = await env.APP.prepare(
    `SELECT i.resultado FROM folha_itens i JOIN folhas f ON f.id = i.folha_id
     WHERE f.empresa_id = ? AND i.funcionario_id = ? AND f.tipo = 'mensal' AND f.situacao = 'fechada' AND f.competencia BETWEEN ? AND ?`,
  )
    .bind(empresaId, funcionarioId, de, ate)
    .all<{ resultado: string }>();
  let soma = 0;
  for (const row of r.results) {
    const item = JSON.parse(row.resultado) as { resultado: { linhas: { codigo: string; vencimento?: number }[] } };
    soma += item.resultado.linhas.filter((l) => CODIGOS_VARIAVEIS.includes(l.codigo)).reduce((t, l) => t + (l.vencimento ?? 0), 0);
  }
  return { soma, meses: r.results.length };
}

// Primeiros passos e LGPD ---------------------------------------------------------------

export async function progresso(env: Env, empresaId: string) {
  const r = await env.APP.prepare(
    `SELECT
       (SELECT COUNT(*) FROM funcionarios WHERE empresa_id = ?1) AS funcionarios,
       (SELECT COUNT(*) FROM escalas WHERE empresa_id = ?1) AS escalas,
       (SELECT COUNT(*) FROM folhas WHERE empresa_id = ?1) AS folhas,
       (SELECT COUNT(*) FROM folhas WHERE empresa_id = ?1 AND situacao = 'fechada') AS fechadas,
       (SELECT COUNT(*) FROM membros WHERE empresa_id = ?1) AS membros`,
  )
    .bind(empresaId)
    .first<{ funcionarios: number; escalas: number; folhas: number; fechadas: number; membros: number }>();
  return r!;
}

/** Todos os dados da empresa, com os dados pessoais decifrados (só para o dono). */
// Pagamentos previstos -------------------------------------------------------

/** Ajustes da previsão: DAS médio (null = não informado), dia do adiantamento (1 a 28) e mês em que os salários são pagos. */
export async function salvarAjustesPagamentos(env: Env, empresaId: string, das: number | null, dia: number, pagamentoSalario: "mes-seguinte" | "mesmo-mes") {
  await env.APP.prepare("UPDATE empresas SET das_mensal = ?, dia_adiantamento = ?, pagamento_salario = ? WHERE id = ?").bind(das, dia, pagamentoSalario, empresaId).run();
}

export interface PagamentoFeito {
  chave: string;
  pago_em: string;
  valor: number | null;
}

export async function pagamentosFeitos(env: Env, empresaId: string): Promise<Map<string, PagamentoFeito>> {
  const r = await env.APP.prepare("SELECT chave, pago_em, valor FROM pagamentos_feitos WHERE empresa_id = ?").bind(empresaId).all<PagamentoFeito>();
  return new Map(r.results.map((x) => [x.chave, x]));
}

export async function marcarPago(env: Env, empresaId: string, chave: string, pagoEm: string, valor: number | null, usuarioId: string) {
  await env.APP.prepare(
    "INSERT INTO pagamentos_feitos (empresa_id, chave, pago_em, valor, usuario_id) VALUES (?, ?, ?, ?, ?) ON CONFLICT (empresa_id, chave) DO UPDATE SET pago_em = excluded.pago_em, valor = excluded.valor, usuario_id = excluded.usuario_id",
  )
    .bind(empresaId, chave, pagoEm, valor, usuarioId)
    .run();
}

export async function desmarcarPago(env: Env, empresaId: string, chave: string) {
  await env.APP.prepare("DELETE FROM pagamentos_feitos WHERE empresa_id = ? AND chave = ?").bind(empresaId, chave).run();
}

export async function exportarEmpresa(env: Env, k: Chaves, empresaId: string) {
  const q = (sql: string) => env.APP.prepare(sql).bind(empresaId).all().then((r) => r.results as Record<string, unknown>[]);
  const [empresa, funcs, salarios, socios, folhas, itens, lancs, ferias, escalas, membros, auditoria, pagos] = await Promise.all([
    q("SELECT * FROM empresas WHERE id = ?"),
    q("SELECT * FROM funcionarios WHERE empresa_id = ?"),
    q("SELECT s.* FROM salarios s JOIN funcionarios f ON f.id = s.funcionario_id WHERE f.empresa_id = ?"),
    q("SELECT * FROM socios WHERE empresa_id = ?"),
    q("SELECT * FROM folhas WHERE empresa_id = ?"),
    q("SELECT i.* FROM folha_itens i JOIN folhas f ON f.id = i.folha_id WHERE f.empresa_id = ?"),
    q("SELECT l.* FROM lancamentos l JOIN folhas f ON f.id = l.folha_id WHERE f.empresa_id = ?"),
    q("SELECT r.* FROM ferias r JOIN funcionarios f ON f.id = r.funcionario_id WHERE f.empresa_id = ?"),
    q("SELECT * FROM escalas WHERE empresa_id = ?"),
    q("SELECT u.email, m.papel, m.criado_em FROM membros m JOIN usuarios u ON u.id = m.usuario_id WHERE m.empresa_id = ?"),
    q("SELECT a.quando, u.email, a.acao, a.entidade, a.detalhe FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id WHERE a.empresa_id = ? ORDER BY a.id"),
    q("SELECT chave, pago_em, valor FROM pagamentos_feitos WHERE empresa_id = ?"),
  ]);
  const abrir = async (linhas: Record<string, unknown>[]) => {
    for (const l of linhas) {
      for (const campo of Object.keys(l)) {
        if (campo.endsWith("_cifrado")) {
          l[campo.replace("_cifrado", "")] = await decifrar(k, l[campo] as string | null);
          delete l[campo];
        }
        if (campo.endsWith("_hash")) delete l[campo];
      }
      for (const j of ["resultado", "recibo", "configuracao", "resumo"]) if (typeof l[j] === "string") l[j] = JSON.parse(l[j] as string);
    }
    return linhas;
  };
  return {
    gerado_em: new Date().toISOString(),
    empresa: empresa[0],
    funcionarios: await abrir(funcs),
    salarios,
    socios: await abrir(socios),
    folhas: await abrir(folhas),
    folha_itens: await abrir(itens),
    lancamentos: lancs,
    ferias: await abrir(ferias),
    escalas: await abrir(escalas),
    acessos: membros,
    historico: auditoria,
    pagamentos_marcados: pagos,
  };
}

/** Apaga a empresa e tudo ligado a ela. O registro de auditoria da exclusão fica sem vínculo. */
export async function excluirEmpresa(env: Env, empresaId: string) {
  const ids = (await env.APP.prepare("SELECT id FROM funcionarios WHERE empresa_id = ?").bind(empresaId).all<{ id: string }>()).results.map((x) => x.id);
  const ops = [
    env.APP.prepare("DELETE FROM lancamentos WHERE folha_id IN (SELECT id FROM folhas WHERE empresa_id = ?)").bind(empresaId),
    env.APP.prepare("DELETE FROM folha_conferencia WHERE folha_id IN (SELECT id FROM folhas WHERE empresa_id = ?)").bind(empresaId),
    env.APP.prepare("DELETE FROM rescisoes WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare("DELETE FROM folha_itens WHERE folha_id IN (SELECT id FROM folhas WHERE empresa_id = ?)").bind(empresaId),
    env.APP.prepare("DELETE FROM folhas WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare("DELETE FROM ferias WHERE funcionario_id IN (SELECT id FROM funcionarios WHERE empresa_id = ?)").bind(empresaId),
    env.APP.prepare("DELETE FROM salarios WHERE funcionario_id IN (SELECT id FROM funcionarios WHERE empresa_id = ?)").bind(empresaId),
    env.APP.prepare("DELETE FROM funcionarios WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare("DELETE FROM socios WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare("DELETE FROM escalas WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare("DELETE FROM documentos WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare("DELETE FROM lembretes WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare("DELETE FROM convites WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare("DELETE FROM pagamentos_feitos WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare("DELETE FROM membros WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare("DELETE FROM assinaturas WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare("UPDATE conversas SET empresa_id = NULL WHERE empresa_id = ?").bind(empresaId),
    env.APP.prepare("DELETE FROM empresas WHERE id = ?").bind(empresaId),
  ];
  await env.APP.batch(ops);
  return ids.length;
}

// Rescisões ----------------------------------------------------------------------

export interface RescisaoRegistro {
  id: string;
  funcionario_id: string;
  desligamento: string;
  motivo: string;
  pagamento: string;
  liquido: number;
  calculo: string;
  criado_em: string;
}

/** Grava (ou refaz) a rescisão e registra o desligamento no cadastro, numa só operação. */
export async function salvarRescisao(
  env: Env,
  empresaId: string,
  funcionarioId: string,
  r: { desligamento: string; motivo: string; pagamento: string; liquido: number; calculo: unknown },
): Promise<string> {
  const atual = await env.APP.prepare("SELECT id FROM rescisoes WHERE funcionario_id = ? AND empresa_id = ?").bind(funcionarioId, empresaId).first<{ id: string }>();
  const id = atual?.id ?? novoId();
  await env.APP.batch([
    env.APP.prepare(
      `INSERT INTO rescisoes (id, funcionario_id, empresa_id, desligamento, motivo, pagamento, liquido, calculo) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (funcionario_id) DO UPDATE SET desligamento = excluded.desligamento, motivo = excluded.motivo, pagamento = excluded.pagamento,
         liquido = excluded.liquido, calculo = excluded.calculo, criado_em = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')`,
    ).bind(id, funcionarioId, empresaId, r.desligamento, r.motivo, r.pagamento, r.liquido, JSON.stringify(r.calculo)),
    env.APP.prepare("UPDATE funcionarios SET desligamento = ?, motivo_desligamento = ?, atualizado_em = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ? AND empresa_id = ?").bind(
      r.desligamento,
      r.motivo,
      funcionarioId,
      empresaId,
    ),
  ]);
  return id;
}

export async function rescisaoDoFuncionario(env: Env, empresaId: string, funcionarioId: string): Promise<RescisaoRegistro | null> {
  return env.APP.prepare("SELECT * FROM rescisoes WHERE funcionario_id = ? AND empresa_id = ?").bind(funcionarioId, empresaId).first<RescisaoRegistro>();
}

/** Rescisões da empresa com desligamento a partir de uma data (AAAA-MM-DD). */
export async function rescisoesDaEmpresa(env: Env, empresaId: string, desde = "0000-00-00"): Promise<(RescisaoRegistro & { nome: string })[]> {
  const r = await env.APP.prepare(
    "SELECT r.*, f.nome FROM rescisoes r JOIN funcionarios f ON f.id = r.funcionario_id WHERE r.empresa_id = ? AND r.desligamento >= ? ORDER BY r.desligamento",
  )
    .bind(empresaId, desde)
    .all<RescisaoRegistro & { nome: string }>();
  return r.results;
}

export async function excluirRescisao(env: Env, empresaId: string, funcionarioId: string) {
  const r = await env.APP.prepare("DELETE FROM rescisoes WHERE funcionario_id = ? AND empresa_id = ? RETURNING id").bind(funcionarioId, empresaId).first<{ id: string }>();
  if (r) await env.APP.prepare("DELETE FROM lembretes WHERE empresa_id = ? AND referencia LIKE ?").bind(empresaId, `resc-${r.id}|%`).run();
}

/** Desligados sem rescisão calculada, a partir de uma data. */
export async function desligadosSemRescisao(env: Env, empresaId: string, desde: string): Promise<{ id: string; nome: string; desligamento: string }[]> {
  const r = await env.APP.prepare(
    "SELECT f.id, f.nome, f.desligamento FROM funcionarios f LEFT JOIN rescisoes r ON r.funcionario_id = f.id WHERE f.empresa_id = ? AND f.desligamento >= ? AND r.id IS NULL ORDER BY f.desligamento",
  )
    .bind(empresaId, desde)
    .all<{ id: string; nome: string; desligamento: string }>();
  return r.results;
}

/** FGTS calculado nas folhas fechadas do funcionário (mensal e 13º), por competência e tipo. */
export async function fgtsDasFolhas(env: Env, empresaId: string, funcionarioId: string): Promise<{ competencia: string; tipo: string; fgts: number }[]> {
  const r = await env.APP.prepare(
    `SELECT f.competencia, f.tipo, i.resultado FROM folha_itens i JOIN folhas f ON f.id = i.folha_id
     WHERE f.empresa_id = ? AND i.funcionario_id = ? AND f.situacao = 'fechada'`,
  )
    .bind(empresaId, funcionarioId)
    .all<{ competencia: string; tipo: string; resultado: string }>();
  return r.results.map((x) => ({ competencia: x.competencia, tipo: x.tipo, fgts: Number((JSON.parse(x.resultado) as { resultado?: { fgts?: number } }).resultado?.fgts ?? 0) }));
}
