// Acesso por link no e-mail (sem senha), sessões e registro de auditoria.
import { novoId, sha256, tokenAleatorio } from "./cripto";

export interface Env {
  APP: D1Database;
  APP_CHAVE?: string;
  RESEND_API_KEY?: string;
  /** "dev" só no ambiente local: mostra o link na tela em vez de mandar e-mail. */
  MODO?: string;
  /** "aberto" libera o acesso a qualquer e-mail; sem isso, só liberados, usuários e convidados. */
  APP_ACESSO?: string;
  /** Número do WhatsApp de atendimento (só dígitos, com DDI), para o botão "Falar no WhatsApp". */
  WHATSAPP?: string;
  /** Banco da lista de espera do site (só leitura, no painel do administrador). */
  LISTA?: D1Database;
  /** Só em teste local: endereço usado nos links de acesso. */
  APP_ORIGEM?: string;
}

export interface Usuario {
  id: string;
  email: string;
  nome: string | null;
}

export const COOKIE = "sessao";
const LINK_MINUTOS = 15;
const SESSAO_DIAS = 30;

const agora = () => new Date();
const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");
const depois = (min: number) => iso(new Date(Date.now() + min * 60_000));

export async function ipHash(request: Request): Promise<string> {
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  return (await sha256(`${ip}|${iso(agora()).slice(0, 10)}`)).slice(0, 32);
}

export async function auditar(
  env: Env,
  r: { empresa_id?: string | null; usuario_id?: string | null; acao: string; entidade?: string; entidade_id?: string; detalhe?: string; ip_hash?: string },
) {
  await env.APP.prepare(
    "INSERT INTO auditoria (empresa_id, usuario_id, acao, entidade, entidade_id, detalhe, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(r.empresa_id ?? null, r.usuario_id ?? null, r.acao, r.entidade ?? null, r.entidade_id ?? null, r.detalhe ?? null, r.ip_hash ?? null)
    .run();
}

/**
 * Gera o link de acesso. Devolve o link (para envio) ou "limite" quando houve pedidos demais.
 * Limites: 3 links por e-mail a cada 15 min; 10 por IP por hora.
 */
export async function criarLink(env: Env, email: string, origem: string, ip: string): Promise<{ link: string } | { limite: true }> {
  const desde15 = iso(new Date(Date.now() - 15 * 60_000));
  const desde60 = iso(new Date(Date.now() - 60 * 60_000));
  const [porEmail, porIp] = await env.APP.batch([
    env.APP.prepare("SELECT COUNT(*) AS n FROM links_acesso WHERE email = ? AND criado_em > ?").bind(email, desde15),
    env.APP.prepare("SELECT COUNT(*) AS n FROM links_acesso WHERE ip_hash = ? AND criado_em > ?").bind(ip, desde60),
  ]);
  const n = (r: D1Result) => Number((r.results?.[0] as { n: number } | undefined)?.n ?? 0);
  if (n(porEmail) >= 3 || n(porIp) >= 10) return { limite: true };
  const token = tokenAleatorio();
  await env.APP.prepare("INSERT INTO links_acesso (token_hash, email, expira_em, ip_hash) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), email, depois(LINK_MINUTOS), ip)
    .run();
  return { link: `${origem}/entrar/link?t=${encodeURIComponent(token)}` };
}

/** No teste fechado, só recebe link quem está liberado, já tem conta ou foi convidado. */
export async function podeEntrar(env: Env, email: string): Promise<boolean> {
  if (env.APP_ACESSO === "aberto") return true;
  const r = await env.APP.prepare(
    `SELECT 1 FROM liberados WHERE email = ?1 UNION SELECT 1 FROM usuarios WHERE email = ?1 UNION SELECT 1 FROM convites WHERE email = ?1 AND aceito_em IS NULL LIMIT 1`,
  )
    .bind(email)
    .first();
  return !!r;
}

export async function enviarLink(env: Env, email: string, link: string): Promise<boolean> {
  if (env.MODO === "dev") return true;
  if (!env.RESEND_API_KEY) {
    console.error("enviarLink: segredo RESEND_API_KEY não configurado");
    return false;
  }
  const texto = `Para entrar no Cálculo em Dia Empresas, abra este link (vale por ${LINK_MINUTOS} minutos e só pode ser usado uma vez):\n\n${link}\n\nSe não foi você que pediu, ignore este e-mail.`;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#16202a;max-width:480px">
<p style="font-weight:700;color:#1f3b7a;font-size:18px">Cálculo em Dia Empresas</p>
<p>Toque no botão para entrar. O link vale por ${LINK_MINUTOS} minutos e só pode ser usado uma vez.</p>
<p><a href="${link}" style="display:inline-block;background:#1f3b7a;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700">Entrar</a></p>
<p style="color:#4a5866;font-size:14px">Se não foi você que pediu, ignore este e-mail.</p></div>`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "Cálculo em Dia <acesso@calculoemdia.com.br>", to: [email], subject: "Seu link para entrar", text: texto, html }),
  });
  if (!r.ok) console.error("enviarLink: Resend respondeu", r.status, (await r.text()).slice(0, 300));
  return r.ok;
}

/** Envia um e-mail pelo Resend. Em teste local, só registra no log. */
export async function enviarEmail(env: Env, para: string[], assunto: string, texto: string, htmlCorpo: string): Promise<boolean> {
  if (env.MODO === "dev") {
    console.log("e-mail (dev):", para.join(", "), "|", assunto, "|", texto.slice(0, 200));
    return true;
  }
  if (!env.RESEND_API_KEY || !para.length) return false;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "Cálculo em Dia <avisos@calculoemdia.com.br>",
      to: para,
      subject: assunto,
      text: texto,
      html: `<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#16202a;max-width:520px"><p style="font-weight:700;color:#1f3b7a;font-size:18px">Cálculo em Dia Empresas</p>${htmlCorpo}<p style="color:#4a5866;font-size:13px">Você recebe este aviso porque tem acesso à empresa como dono ou contador.</p></div>`,
    }),
  });
  if (!r.ok) console.error("enviarEmail: Resend respondeu", r.status, (await r.text()).slice(0, 300));
  return r.ok;
}

/** Usa o link (uma vez só). Cria o usuário no primeiro acesso, aceita convites e abre a sessão. */
export async function usarLink(env: Env, token: string, request: Request): Promise<{ sessao: string; usuario: Usuario } | null> {
  const h = await sha256(token);
  const usado = await env.APP.prepare(
    "UPDATE links_acesso SET usado_em = ? WHERE token_hash = ? AND usado_em IS NULL AND expira_em > ? RETURNING email",
  )
    .bind(iso(agora()), h, iso(agora()))
    .first<{ email: string }>();
  if (!usado) return null;
  const email = usado.email;
  let usuario = await env.APP.prepare("SELECT id, email, nome FROM usuarios WHERE email = ?").bind(email).first<Usuario>();
  if (!usuario) {
    usuario = { id: novoId(), email, nome: null };
    await env.APP.prepare("INSERT INTO usuarios (id, email) VALUES (?, ?) ON CONFLICT(email) DO NOTHING").bind(usuario.id, email).run();
    usuario = (await env.APP.prepare("SELECT id, email, nome FROM usuarios WHERE email = ?").bind(email).first<Usuario>())!;
  }
  // Convites pendentes para este e-mail viram acesso às empresas.
  const convites = await env.APP.prepare("SELECT id, empresa_id, papel FROM convites WHERE email = ? AND aceito_em IS NULL")
    .bind(email)
    .all<{ id: string; empresa_id: string; papel: string }>();
  for (const c of convites.results) {
    await env.APP.batch([
      env.APP.prepare("INSERT INTO membros (empresa_id, usuario_id, papel) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(c.empresa_id, usuario.id, c.papel),
      env.APP.prepare("UPDATE convites SET aceito_em = ? WHERE id = ?").bind(iso(agora()), c.id),
    ]);
  }
  const sessao = tokenAleatorio();
  const ip = await ipHash(request);
  await env.APP.batch([
    env.APP.prepare("INSERT INTO sessoes (id_hash, usuario_id, expira_em, ip_hash, agente) VALUES (?, ?, ?, ?, ?)").bind(
      await sha256(sessao),
      usuario.id,
      depois(SESSAO_DIAS * 24 * 60),
      ip,
      (request.headers.get("user-agent") ?? "").slice(0, 200),
    ),
    env.APP.prepare("UPDATE usuarios SET ultimo_acesso = ? WHERE id = ?").bind(iso(agora()), usuario.id),
  ]);
  await auditar(env, { usuario_id: usuario.id, acao: "entrar", ip_hash: ip });
  return { sessao, usuario };
}

export async function usuarioDaSessao(env: Env, sessao: string | undefined): Promise<Usuario | null> {
  if (!sessao) return null;
  return env.APP.prepare(
    "SELECT u.id, u.email, u.nome FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id WHERE s.id_hash = ? AND s.expira_em > ?",
  )
    .bind(await sha256(sessao), iso(agora()))
    .first<Usuario>();
}

export async function encerrarSessao(env: Env, sessao: string | undefined) {
  if (sessao) await env.APP.prepare("DELETE FROM sessoes WHERE id_hash = ?").bind(await sha256(sessao)).run();
}

export const cookieSessao = (valor: string, seguro: boolean) =>
  `${COOKIE}=${valor}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSAO_DIAS * 86400}${seguro ? "; Secure" : ""}`;
export const cookieApagado = (seguro: boolean) => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${seguro ? "; Secure" : ""}`;
