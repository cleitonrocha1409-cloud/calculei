// Cobrança com o Asaas: assinatura mensal "Pergunte ao cliente" (cartão, Pix ou boleto, com oferta de
// Pix Automático), página de pagamento do próprio Asaas e webhook que atualiza a assinatura.
// Ambiente: ASAAS_AMBIENTE = "producao" usa api.asaas.com; qualquer outro valor usa o sandbox.
import type { Env } from "./acesso";
import { PLANOS } from "./dados";

export interface EnvCobranca extends Env {
  ASAAS_API_KEY?: string;
  ASAAS_WEBHOOK_TOKEN?: string;
  ASAAS_AMBIENTE?: string;
}

export const PLANOS_PAGOS = ["essencial", "profissional", "negocio"] as const;
export type PlanoPago = (typeof PLANOS_PAGOS)[number];
export const ehPlanoPago = (p: string): p is PlanoPago => (PLANOS_PAGOS as readonly string[]).includes(p);

/** Mensalidade do plano: no Negócio, R$ 89 até 40 funcionários e R$ 5 por funcionário a mais. */
export function valorDoPlano(plano: PlanoPago, ativos: number): number {
  const p = PLANOS[plano];
  return p.preco + ("extra" in p ? Math.max(0, ativos - p.incluidos) * p.extra : 0);
}

export class ErroCobranca extends Error {}

const base = (env: EnvCobranca) => (env.ASAAS_AMBIENTE === "producao" ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3");

export async function asaas<T = Record<string, unknown>>(env: EnvCobranca, metodo: "GET" | "POST" | "PUT" | "DELETE", caminho: string, corpo?: Record<string, unknown>): Promise<T> {
  if (!env.ASAAS_API_KEY) throw new ErroCobranca("Cobrança não configurada (ASAAS_API_KEY).");
  const r = await fetch(`${base(env)}${caminho}`, {
    method: metodo,
    headers: { access_token: env.ASAAS_API_KEY, "content-type": "application/json", "user-agent": "CalculoEmDia-Empresas/1.0" },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const dados = (await r.json().catch(() => ({}))) as T & { errors?: { description: string }[] };
  if (!r.ok) throw new ErroCobranca(`Asaas ${r.status}: ${dados.errors?.map((e) => e.description).join("; ") ?? "erro"}`);
  return dados;
}

export interface EmpresaCobranca {
  id: string;
  razao_social: string;
  cnpj: string;
  teste_ate: string | null;
  asaas_cliente: string | null;
  asaas_assinatura: string | null;
}

const hojeBR = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

/** Data da primeira cobrança: quem assina durante o teste só paga quando ele acaba. */
export function primeiroVencimento(testeAte: string | null, hoje = hojeBR()): string {
  return testeAte && testeAte > hoje ? testeAte : hoje;
}

interface Cobranca {
  id: string;
  status: string;
  dueDate: string;
  invoiceUrl: string;
  value: number;
}

/** Link de pagamento da cobrança em aberto da assinatura (ou da mais recente). */
export async function linkDaFatura(env: EnvCobranca, assinatura: string): Promise<string | null> {
  const r = await asaas<{ data: Cobranca[] }>(env, "GET", `/subscriptions/${assinatura}/payments?limit=10`);
  const abertas = r.data.filter((p) => p.status === "PENDING" || p.status === "OVERDUE").sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  return (abertas[0] ?? r.data[0])?.invoiceUrl ?? null;
}

/**
 * Assina (ou troca de plano). Cria o cliente uma vez, cria a assinatura ou atualiza o valor da que existe,
 * e devolve o link da fatura em aberto para a pessoa pagar.
 */
export async function assinar(env: EnvCobranca, emp: EmpresaCobranca, plano: PlanoPago, email: string, ativos: number): Promise<{ link: string | null; trocou: boolean }> {
  let cliente = emp.asaas_cliente;
  if (!cliente) {
    const c = await asaas<{ id: string }>(env, "POST", "/customers", {
      name: emp.razao_social,
      cpfCnpj: emp.cnpj.replace(/\D/g, ""),
      email,
      externalReference: emp.id,
    });
    cliente = c.id;
    await env.APP.prepare("UPDATE assinaturas SET asaas_cliente = ? WHERE empresa_id = ?").bind(cliente, emp.id).run();
  }
  const valor = valorDoPlano(plano, ativos);
  const descricao = `Cálculo em Dia Empresas - plano ${PLANOS[plano].nome}`;
  let assinatura = emp.asaas_assinatura;
  if (assinatura) {
    const atual = await asaas<{ status: string; deleted?: boolean }>(env, "GET", `/subscriptions/${assinatura}`).catch(() => null);
    if (!atual || atual.deleted || atual.status !== "ACTIVE") assinatura = null;
  }
  let trocou = false;
  if (assinatura) {
    await asaas(env, "PUT", `/subscriptions/${assinatura}`, { value: valor, description: descricao, updatePendingPayments: true });
    trocou = true;
  } else {
    const s = await asaas<{ id: string }>(env, "POST", "/subscriptions", {
      customer: cliente,
      billingType: "UNDEFINED",
      value: valor,
      nextDueDate: primeiroVencimento(emp.teste_ate),
      cycle: "MONTHLY",
      description: descricao,
      externalReference: emp.id,
    });
    assinatura = s.id;
  }
  await env.APP.prepare(
    `UPDATE assinaturas SET asaas_assinatura = ?, asaas_plano = ?, cancelada_em = NULL,
       plano = CASE WHEN situacao IN ('ativa', 'atrasada') THEN ? ELSE plano END,
       atualizado_em = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE empresa_id = ?`,
  )
    .bind(assinatura, plano, plano, emp.id)
    .run();
  return { link: await linkDaFatura(env, assinatura), trocou };
}

/** Cancela: remove a assinatura no Asaas (sem novas cobranças). O acesso segue até o fim do período pago. */
export async function cancelar(env: EnvCobranca, empresaId: string, assinatura: string) {
  await asaas(env, "DELETE", `/subscriptions/${assinatura}`);
  await env.APP.prepare(
    `UPDATE assinaturas SET cancelada_em = strftime('%Y-%m-%dT%H:%M:%SZ','now'),
       situacao = CASE WHEN situacao = 'ativa' AND periodo_ate >= date('now', '-3 hours') THEN 'ativa' WHEN situacao = 'teste' THEN 'teste' ELSE 'cancelada' END,
       asaas_assinatura = CASE WHEN situacao = 'teste' THEN NULL ELSE asaas_assinatura END,
       atualizado_em = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE empresa_id = ?`,
  )
    .bind(empresaId)
    .run();
}

// Webhook ------------------------------------------------------------------------------

/** Confere o token do cabeçalho asaas-access-token (comparação em tempo constante). */
export function tokenValido(recebido: string | null | undefined, esperado: string | undefined): boolean {
  if (!recebido || !esperado || recebido.length !== esperado.length) return false;
  let d = 0;
  for (let i = 0; i < esperado.length; i++) d |= recebido.charCodeAt(i) ^ esperado.charCodeAt(i);
  return d === 0;
}

const somaMes = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number);
  const fim = new Date(Date.UTC(a, m + 1, 0)).getUTCDate(); // último dia do mês seguinte
  return new Date(Date.UTC(a, m, Math.min(d, fim))).toISOString().slice(0, 10);
};

export interface EventoAsaas {
  id: string;
  event: string;
  payment?: { id: string; subscription?: string | null; status: string; dueDate: string; externalReference?: string | null };
  subscription?: { id: string; status?: string; externalReference?: string | null };
}

/** Trata um evento do Asaas. Eventos de outras integrações da mesma conta são ignorados. Devolve uma descrição para o log. */
export async function tratarEvento(env: EnvCobranca, ev: EventoAsaas): Promise<string> {
  const assinaturaId = ev.payment?.subscription ?? ev.subscription?.id;
  if (!assinaturaId) return `ignorado: ${ev.event} sem assinatura`;
  const a = await env.APP.prepare("SELECT empresa_id, asaas_plano, situacao FROM assinaturas WHERE asaas_assinatura = ?")
    .bind(assinaturaId)
    .first<{ empresa_id: string; asaas_plano: string | null; situacao: string }>();
  if (!a) return `ignorado: assinatura ${assinaturaId} não é desta conta`;
  const upd = (sql: string, ...v: unknown[]) =>
    env.APP.prepare(`UPDATE assinaturas SET ${sql}, atualizado_em = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE empresa_id = ? AND situacao <> 'bloqueada'`)
      .bind(...v, a.empresa_id)
      .run();
  switch (ev.event) {
    case "PAYMENT_CONFIRMED":
    case "PAYMENT_RECEIVED":
    case "PAYMENT_RECEIVED_IN_CASH": {
      const ate = somaMes(ev.payment!.dueDate);
      await upd("situacao = 'ativa', plano = COALESCE(asaas_plano, plano), periodo_ate = MAX(COALESCE(periodo_ate, ''), ?)", ate);
      return `pago: ${a.empresa_id} até ${ate}`;
    }
    case "PAYMENT_OVERDUE":
      await upd("situacao = CASE WHEN situacao = 'ativa' THEN 'atrasada' ELSE situacao END");
      return `atrasada: ${a.empresa_id}`;
    case "SUBSCRIPTION_DELETED":
    case "SUBSCRIPTION_INACTIVATED":
      await upd(
        "situacao = CASE WHEN situacao = 'teste' THEN 'teste' WHEN situacao = 'ativa' AND periodo_ate >= date('now', '-3 hours') THEN 'ativa' ELSE 'cancelada' END, cancelada_em = COALESCE(cancelada_em, strftime('%Y-%m-%dT%H:%M:%SZ','now'))",
      );
      return `cancelada: ${a.empresa_id}`;
    default:
      return `sem ação: ${ev.event}`;
  }
}

/** Rotina diária: quem cancelou deixa de ter acesso quando o período pago acaba. */
export async function encerrarCanceladas(env: Env) {
  const r = await env.APP.prepare(
    "UPDATE assinaturas SET situacao = 'cancelada' WHERE cancelada_em IS NOT NULL AND situacao = 'ativa' AND (periodo_ate IS NULL OR periodo_ate < date('now', '-3 hours'))",
  ).run();
  return r.meta.changes ?? 0;
}

/** Plano Negócio: o valor acompanha os funcionários ativos (rotina diária). */
export async function sincronizarValores(env: EnvCobranca) {
  if (!env.ASAAS_API_KEY) return 0;
  const r = await env.APP.prepare(
    `SELECT a.empresa_id, a.asaas_assinatura, (SELECT COUNT(*) FROM funcionarios f WHERE f.empresa_id = a.empresa_id AND f.desligamento IS NULL) AS ativos
     FROM assinaturas a WHERE a.asaas_plano = 'negocio' AND a.situacao IN ('ativa', 'atrasada', 'teste') AND a.asaas_assinatura IS NOT NULL AND a.cancelada_em IS NULL`,
  ).all<{ empresa_id: string; asaas_assinatura: string; ativos: number }>();
  let n = 0;
  for (const x of r.results) {
    const s = await asaas<{ value: number }>(env, "GET", `/subscriptions/${x.asaas_assinatura}`);
    const valor = valorDoPlano("negocio", x.ativos);
    if (Math.abs(s.value - valor) > 0.001) {
      await asaas(env, "PUT", `/subscriptions/${x.asaas_assinatura}`, { value: valor, updatePendingPayments: true });
      n++;
    }
  }
  return n;
}

export interface FaturaResumo {
  id: string;
  cliente: string;
  valor: number;
  situacao: string;
  data: string;
  link: string | null;
}

/** Últimas cobranças desta integração para o painel do administrador. */
export async function ultimasFaturas(env: EnvCobranca): Promise<FaturaResumo[] | null> {
  if (!env.ASAAS_API_KEY) return null;
  const r = await asaas<{ data: (Cobranca & { customer: string; subscription?: string })[] }>(env, "GET", "/payments?limit=50");
  const nomes = new Map<string, string>();
  const empresas = await env.APP.prepare(
    "SELECT a.asaas_cliente, COALESCE(e.nome_fantasia, e.razao_social) AS nome FROM assinaturas a JOIN empresas e ON e.id = a.empresa_id WHERE a.asaas_cliente IS NOT NULL",
  ).all<{ asaas_cliente: string; nome: string }>();
  for (const e of empresas.results) nomes.set(e.asaas_cliente, e.nome);
  return r.data
    .filter((p) => nomes.has(p.customer))
    .slice(0, 25)
    .map((p) => ({ id: p.id, cliente: nomes.get(p.customer)!, valor: p.value, situacao: p.status, data: p.dueDate, link: p.invoiceUrl }));
}
