// Cobrança com Stripe: Checkout para assinar, portal do cliente e webhook que atualiza a assinatura.
// Os preços são achados pela lookup_key, sem ids fixos no código (iguais em teste e produção).
import type { Env } from "./acesso";

export interface EnvCobranca extends Env {
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
}

export const LOOKUP: Record<string, string> = {
  essencial: "calculoemdia_essencial_mensal",
  profissional: "calculoemdia_profissional_mensal",
  negocio: "calculoemdia_negocio_mensal",
};
const PLANO_DA_LOOKUP = Object.fromEntries(Object.entries(LOOKUP).map(([k, v]) => [v, k]));

/** Codifica parâmetros aninhados no formato do Stripe (a[b][0]=c). */
function formulario(obj: Record<string, unknown>, prefixo = "", out: string[] = []): string[] {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const chave = prefixo ? `${prefixo}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === "object" ? formulario(x as Record<string, unknown>, `${chave}[${i}]`, out) : out.push(`${encodeURIComponent(`${chave}[${i}]`)}=${encodeURIComponent(String(x))}`)));
    else if (typeof v === "object") formulario(v as Record<string, unknown>, chave, out);
    else out.push(`${encodeURIComponent(chave)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

export class ErroStripe extends Error {}

export async function stripe<T = Record<string, unknown>>(env: EnvCobranca, metodo: "GET" | "POST", caminho: string, params: Record<string, unknown> = {}): Promise<T> {
  if (!env.STRIPE_SECRET_KEY) throw new ErroStripe("Cobrança ainda não configurada (falta o segredo STRIPE_SECRET_KEY).");
  const corpo = formulario(params).join("&");
  const url = `https://api.stripe.com/v1${caminho}${metodo === "GET" && corpo ? `?${corpo}` : ""}`;
  const r = await fetch(url, {
    method: metodo,
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded", "Stripe-Version": "2026-04-22.dahlia" },
    body: metodo === "POST" ? corpo : undefined,
  });
  const j = (await r.json()) as T & { error?: { message?: string } };
  if (!r.ok) {
    console.error("Stripe", caminho, r.status, j.error?.message);
    throw new ErroStripe(j.error?.message ?? `Stripe respondeu ${r.status}`);
  }
  return j;
}

async function precoDoPlano(env: EnvCobranca, plano: string): Promise<string> {
  const r = await stripe<{ data: { id: string }[] }>(env, "GET", "/prices", { "lookup_keys[]": LOOKUP[plano], active: true });
  if (!r.data[0]) throw new ErroStripe(`Preço do plano ${plano} não encontrado no Stripe.`);
  return r.data[0].id;
}

interface EmpresaCobranca {
  id: string;
  razao_social: string;
  cnpj: string;
  stripe_cliente: string | null;
  teste_ate: string | null;
}

/** Cria (uma vez) o cliente no Stripe e abre o Checkout da assinatura. Devolve a URL de pagamento. */
export async function abrirCheckout(env: EnvCobranca, emp: EmpresaCobranca, plano: string, email: string, ativos: number, origem: string): Promise<string> {
  let cliente = emp.stripe_cliente;
  if (!cliente) {
    const c = await stripe<{ id: string }>(env, "POST", "/customers", {
      email,
      name: emp.razao_social,
      metadata: { empresa_id: emp.id, cnpj: emp.cnpj },
      preferred_locales: ["pt-BR"],
    });
    cliente = c.id;
    await env.APP.prepare("UPDATE assinaturas SET stripe_cliente = ? WHERE empresa_id = ?").bind(cliente, emp.id).run();
  }
  const preco = await precoDoPlano(env, plano);
  // Quem assina durante o teste só paga quando o teste acaba.
  const hoje = Date.now();
  const fimTeste = emp.teste_ate ? new Date(`${emp.teste_ate}T03:00:00Z`).getTime() : 0;
  const trialEnd = fimTeste - hoje > 2 * 86_400_000 ? Math.floor(fimTeste / 1000) : undefined;
  const s = await stripe<{ url: string }>(env, "POST", "/checkout/sessions", {
    mode: "subscription",
    customer: cliente,
    client_reference_id: emp.id,
    locale: "pt-BR",
    line_items: [{ price: preco, quantity: plano === "negocio" ? Math.max(1, ativos) : 1 }],
    subscription_data: { metadata: { empresa_id: emp.id, plano }, trial_end: trialEnd },
    metadata: { empresa_id: emp.id, plano },
    success_url: `${origem}/e/${emp.id}/plano?ok=assinado`,
    cancel_url: `${origem}/e/${emp.id}/plano`,
  });
  return s.url;
}

export async function abrirPortal(env: EnvCobranca, clienteStripe: string, retorno: string): Promise<string> {
  const s = await stripe<{ url: string }>(env, "POST", "/billing_portal/sessions", { customer: clienteStripe, return_url: retorno, locale: "pt-BR" });
  return s.url;
}

// Webhook ------------------------------------------------------------------------------

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Confere a assinatura do webhook (cabeçalho Stripe-Signature), com tolerância de 5 minutos. */
export async function webhookValido(corpo: string, cabecalho: string | null, segredo: string): Promise<boolean> {
  if (!cabecalho) return false;
  const partes = Object.fromEntries(cabecalho.split(",").map((p) => p.split("=") as [string, string]));
  const t = Number(partes.t);
  const assinaturas = cabecalho.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !assinaturas.length || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const chave = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const esperado = hex(await crypto.subtle.sign("HMAC", chave, new TextEncoder().encode(`${t}.${corpo}`)));
  return assinaturas.some((a) => a.length === esperado.length && a === esperado);
}

interface AssinaturaStripe {
  id: string;
  customer: string;
  status: string;
  cancel_at_period_end?: boolean;
  metadata?: { empresa_id?: string; plano?: string };
  items: { data: { id: string; current_period_end?: number; price: { lookup_key: string | null } }[] };
  current_period_end?: number;
}

const SITUACAO: Record<string, string> = {
  trialing: "ativa",
  active: "ativa",
  past_due: "atrasada",
  unpaid: "atrasada",
  incomplete: "atrasada",
  canceled: "cancelada",
  incomplete_expired: "cancelada",
  paused: "atrasada",
};

/** Atualiza a assinatura da empresa a partir da assinatura do Stripe. */
export async function sincronizarAssinatura(env: EnvCobranca, a: AssinaturaStripe): Promise<string | null> {
  let empresa = a.metadata?.empresa_id ?? null;
  if (!empresa) {
    const r = await env.APP.prepare("SELECT empresa_id FROM assinaturas WHERE stripe_cliente = ?").bind(a.customer).first<{ empresa_id: string }>();
    empresa = r?.empresa_id ?? null;
  }
  if (!empresa) return null;
  const item = a.items.data[0];
  const plano = (item?.price.lookup_key && PLANO_DA_LOOKUP[item.price.lookup_key]) || a.metadata?.plano || "essencial";
  const fim = item?.current_period_end ?? a.current_period_end;
  const situacao = SITUACAO[a.status] ?? "atrasada";
  await env.APP.prepare(
    `UPDATE assinaturas SET plano = CASE WHEN ? = 'cancelada' THEN plano ELSE ? END, situacao = CASE WHEN situacao = 'bloqueada' THEN situacao ELSE ? END,
       stripe_cliente = ?, stripe_assinatura = ?, periodo_ate = ?, atualizado_em = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE empresa_id = ?`,
  )
    .bind(situacao, plano, situacao, a.customer, a.id, fim ? new Date(fim * 1000).toISOString().slice(0, 10) : null, empresa)
    .run();
  return empresa;
}

/** Trata um evento do Stripe. Devolve uma descrição curta para o log. */
export async function tratarEvento(env: EnvCobranca, evento: { type: string; data: { object: Record<string, unknown> } }): Promise<string> {
  const o = evento.data.object;
  switch (evento.type) {
    case "checkout.session.completed": {
      const sub = o.subscription as string | null;
      if (!sub) return "checkout sem assinatura";
      const a = await stripe<AssinaturaStripe>(env, "GET", `/subscriptions/${sub}`);
      return `checkout: ${await sincronizarAssinatura(env, a)}`;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return `assinatura: ${await sincronizarAssinatura(env, o as unknown as AssinaturaStripe)}`;
    case "invoice.paid":
    case "invoice.payment_failed": {
      const sub = (o.subscription as string | undefined) ?? ((o.parent as { subscription_details?: { subscription?: string } } | undefined)?.subscription_details?.subscription);
      if (!sub) return "fatura sem assinatura";
      const a = await stripe<AssinaturaStripe>(env, "GET", `/subscriptions/${sub}`);
      return `fatura: ${await sincronizarAssinatura(env, a)}`;
    }
    default:
      return `ignorado: ${evento.type}`;
  }
}

/** Plano Negócio: a quantidade cobrada acompanha os funcionários ativos (rotina diária). */
export async function sincronizarQuantidades(env: EnvCobranca) {
  if (!env.STRIPE_SECRET_KEY) return 0;
  const r = await env.APP.prepare(
    `SELECT a.empresa_id, a.stripe_assinatura, (SELECT COUNT(*) FROM funcionarios f WHERE f.empresa_id = a.empresa_id AND f.desligamento IS NULL) AS ativos
     FROM assinaturas a WHERE a.plano = 'negocio' AND a.situacao = 'ativa' AND a.stripe_assinatura IS NOT NULL`,
  ).all<{ empresa_id: string; stripe_assinatura: string; ativos: number }>();
  let n = 0;
  for (const x of r.results) {
    const a = await stripe<AssinaturaStripe & { items: { data: { id: string; quantity: number }[] } }>(env, "GET", `/subscriptions/${x.stripe_assinatura}`);
    const item = a.items.data[0];
    const qtd = Math.max(1, x.ativos);
    if (item && item.quantity !== qtd) {
      await stripe(env, "POST", `/subscription_items/${item.id}`, { quantity: qtd, proration_behavior: "create_prorations" });
      n++;
    }
  }
  return n;
}

export interface FaturaResumo {
  id: string;
  cliente: string;
  email: string | null;
  valor: number;
  situacao: string;
  data: string;
  link: string | null;
}

/** Últimas faturas para o painel do administrador. */
export async function ultimasFaturas(env: EnvCobranca): Promise<FaturaResumo[] | null> {
  if (!env.STRIPE_SECRET_KEY) return null;
  const r = await stripe<{ data: { id: string; customer_name: string | null; customer_email: string | null; amount_due: number; status: string; created: number; hosted_invoice_url: string | null }[] }>(
    env,
    "GET",
    "/invoices",
    { limit: 25 },
  );
  return r.data.map((i) => ({
    id: i.id,
    cliente: i.customer_name ?? "—",
    email: i.customer_email,
    valor: i.amount_due / 100,
    situacao: i.status,
    data: new Date(i.created * 1000).toISOString().slice(0, 10),
    link: i.hosted_invoice_url,
  }));
}
