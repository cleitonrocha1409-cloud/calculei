// Lembretes por e-mail: vencimento das guias da folha (3 dias antes) e prazo das férias (60, 30, 15 e 7 dias antes).
import { type Env, enviarEmail } from "./acesso";
import { novoId } from "./cripto";
import { periodoPrincipal, periodos } from "./ferias";
import { CODIGOS_GUIA, type Guia, PORTAL_FGTS } from "./folha";

const hojeBR = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const somar = (s: string, n: number) => new Date(new Date(`${s}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const br = (s: string) => s.split("-").reverse().join("/");
const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Agenda (ou refaz) os lembretes de uma rescisão: pagamento das verbas e guias. */
export async function agendarRescisao(env: Env, empresaId: string, rescisaoId: string, nome: string, pagamento: string, liquido: number, guias: Guia[]) {
  const ref = `resc-${rescisaoId}`;
  await env.APP.prepare("DELETE FROM lembretes WHERE empresa_id = ? AND referencia LIKE ? AND enviado_em IS NULL").bind(empresaId, `${ref}|%`).run();
  const rotulo = `Rescisão de ${nome}`;
  const itens: { codigo: string; nome: string; vencimento: string; valor: number | null }[] = [
    { codigo: "rescisao", nome: "Pagamento das verbas rescisórias", vencimento: pagamento, valor: liquido },
    ...guias,
  ];
  await env.APP.batch(
    itens.map((g) =>
      env.APP.prepare("INSERT INTO lembretes (id, empresa_id, tipo, referencia, vencimento, valor) VALUES (?, ?, ?, ?, ?, ?)").bind(
        novoId(),
        empresaId,
        g.codigo,
        `${ref}|${rotulo}|${g.nome}`,
        g.vencimento,
        g.valor,
      ),
    ),
  );
}

/** Agenda os lembretes das guias de uma folha fechada. */
export async function agendarGuias(env: Env, empresaId: string, folhaId: string, rotulo: string, guias: Guia[]) {
  const ops = guias.map((g) =>
    env.APP.prepare("INSERT INTO lembretes (id, empresa_id, tipo, referencia, vencimento, valor) VALUES (?, ?, ?, ?, ?, ?)").bind(
      novoId(),
      empresaId,
      g.codigo,
      `${folhaId}|${rotulo}|${g.nome}`,
      g.vencimento,
      g.valor,
    ),
  );
  if (ops.length) await env.APP.batch(ops);
}

async function destinatarios(env: Env, empresaId: string): Promise<string[]> {
  const r = await env.APP.prepare("SELECT u.email FROM membros m JOIN usuarios u ON u.id = m.usuario_id WHERE m.empresa_id = ? AND m.papel IN ('dono','contador')")
    .bind(empresaId)
    .all<{ email: string }>();
  return r.results.map((x) => x.email);
}

/** Rotina diária (cron). */
export async function rodarLembretes(env: Env) {
  const hoje = hojeBR();
  const limite = somar(hoje, 3);

  // 1. Guias que vencem nos próximos 3 dias, agrupadas por empresa.
  const guias = await env.APP.prepare(
    `SELECT l.id, l.empresa_id, l.tipo, l.referencia, l.vencimento, l.valor, e.razao_social, e.nome_fantasia
     FROM lembretes l JOIN empresas e ON e.id = l.empresa_id
     WHERE l.tipo IN (${CODIGOS_GUIA.map(() => "?").join(",")}) AND l.enviado_em IS NULL AND l.vencimento BETWEEN ? AND ? AND e.excluida_em IS NULL`,
  )
    .bind(...CODIGOS_GUIA, hoje, limite)
    .all<{ id: string; empresa_id: string; tipo: string; referencia: string; vencimento: string; valor: number | null; razao_social: string; nome_fantasia: string | null }>();
  const porEmpresa = new Map<string, typeof guias.results>();
  for (const g of guias.results) porEmpresa.set(g.empresa_id, [...(porEmpresa.get(g.empresa_id) ?? []), g]);
  for (const [empresaId, lista] of porEmpresa) {
    const para = await destinatarios(env, empresaId);
    const nome = lista[0].nome_fantasia || lista[0].razao_social;
    const itens = lista.map((g) => {
      const [, rotulo, guia] = g.referencia.split("|");
      return { texto: `${guia} (${rotulo}): vence em ${br(g.vencimento)}${g.valor ? ` · ${moeda(g.valor)}` : ""}`, g };
    });
    const temFgts = lista.some((g) => g.tipo === "fgts");
    const ok = await enviarEmail(
      env,
      para,
      `Pagamentos vencendo: ${nome}`,
      `Guias e pagamentos de ${nome} que vencem nos próximos dias:\n\n${itens.map((i) => `- ${i.texto}`).join("\n")}\n\nhttps://app.calculoemdia.com.br/e/${empresaId}/folha${temFgts ? `\n\nGuia do FGTS: ${PORTAL_FGTS}` : ""}`,
      `<p>Guias e pagamentos de <strong>${esc(nome)}</strong> que vencem nos próximos dias:</p><ul>${itens.map((i) => `<li>${esc(i.texto)}</li>`).join("")}</ul><p><a href="https://app.calculoemdia.com.br/e/${empresaId}/folha">Abrir a folha</a>${temFgts ? ` · <a href="${PORTAL_FGTS}">Emitir a guia do FGTS no FGTS Digital</a>` : ""}</p>`,
    );
    if (ok)
      await env.APP.batch(lista.map((g) => env.APP.prepare("UPDATE lembretes SET enviado_em = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?").bind(g.id)));
  }

  // 2. Férias: avisa quando faltam 60, 30, 15 ou 7 dias para o último dia de começar sem pagar em dobro.
  const funcs = await env.APP.prepare(
    `SELECT f.id, f.empresa_id, f.nome, f.admissao, f.desligamento, e.razao_social, e.nome_fantasia
     FROM funcionarios f JOIN empresas e ON e.id = f.empresa_id
     WHERE (f.desligamento IS NULL OR f.desligamento > ?) AND e.excluida_em IS NULL`,
  )
    .bind(hoje)
    .all<{ id: string; empresa_id: string; nome: string; admissao: string; desligamento: string | null; razao_social: string; nome_fantasia: string | null }>();
  const regs = await env.APP.prepare("SELECT id, funcionario_id, aquisitivo_inicio, gozo_inicio, dias, abono_dias FROM ferias").all<{
    id: string;
    funcionario_id: string;
    aquisitivo_inicio: string;
    gozo_inicio: string | null;
    dias: number | null;
    abono_dias: number;
  }>();
  const avisosFerias = new Map<string, { nome: string; textos: string[]; chaves: string[] }>();
  for (const f of funcs.results) {
    const p = periodoPrincipal(periodos(f.admissao, hoje, regs.results.filter((r) => r.funcionario_id === f.id), f.desligamento));
    if (!p || (p.situacao !== "atencao" && p.situacao !== "a-programar")) continue;
    const faltam = Math.round((new Date(`${p.limiteInicio}T12:00:00Z`).getTime() - new Date(`${hoje}T12:00:00Z`).getTime()) / 86_400_000);
    if (![60, 30, 15, 7].includes(faltam)) continue;
    const chave = `${f.id}|${p.inicio}|${faltam}`;
    const ja = await env.APP.prepare("SELECT 1 FROM lembretes WHERE tipo = 'ferias' AND referencia = ?").bind(chave).first();
    if (ja) continue;
    const e = avisosFerias.get(f.empresa_id) ?? { nome: f.nome_fantasia || f.razao_social, textos: [], chaves: [] };
    e.textos.push(`${f.nome}: ${p.saldo} dias de férias do período ${br(p.inicio)} a ${br(p.fim)}. Começar até ${br(p.limiteInicio)} (faltam ${faltam} dias).`);
    e.chaves.push(chave);
    avisosFerias.set(f.empresa_id, e);
  }
  for (const [empresaId, e] of avisosFerias) {
    const para = await destinatarios(env, empresaId);
    const ok = await enviarEmail(
      env,
      para,
      `Férias a programar: ${e.nome}`,
      `Férias que precisam começar em breve para não serem pagas em dobro:\n\n${e.textos.map((t) => `- ${t}`).join("\n")}\n\nhttps://app.calculoemdia.com.br/e/${empresaId}/ferias`,
      `<p>Férias em <strong>${esc(e.nome)}</strong> que precisam começar em breve para não serem pagas em dobro:</p><ul>${e.textos.map((t) => `<li>${esc(t)}</li>`).join("")}</ul><p><a href="https://app.calculoemdia.com.br/e/${empresaId}/ferias">Abrir o controle de férias</a></p>`,
    );
    if (ok)
      await env.APP.batch(
        e.chaves.map((k) =>
          env.APP.prepare("INSERT INTO lembretes (id, empresa_id, tipo, referencia, vencimento, enviado_em) VALUES (?, ?, 'ferias', ?, ?, strftime('%Y-%m-%dT%H:%M:%SZ','now'))").bind(
            novoId(),
            empresaId,
            k,
            hoje,
          ),
        ),
      );
  }
  return { guias: guias.results.length, ferias: avisosFerias.size };
}
