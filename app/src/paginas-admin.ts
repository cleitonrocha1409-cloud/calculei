// Telas da administração (/admin) e da caixa de mensagens do cliente (/mensagens).
import { html, raw } from "hono/html";
import type { Usuario } from "./acesso";
import type { ClienteAdmin, Conversa, Mensagem, UsoEmpresa } from "./admin";
import type { FaturaResumo } from "./cobranca";
import { PLANOS, type Plano } from "./dados";
import { campo, dataBR, icone, layout, migalha, moeda } from "./paginas";

const quando = (s: string | null) =>
  s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—";
const SITUACAO: Record<string, [string, string]> = {
  teste: ["Em teste", ""],
  ativa: ["Ativa", "selo--verde"],
  atrasada: ["Atrasada", "selo--amarelo"],
  cancelada: ["Cancelada", "selo--cinza"],
  expirada: ["Teste expirado", "selo--cinza"],
  bloqueada: ["Bloqueada", "selo--vermelho"],
};
const selo = (s: string) => html`<span class="selo ${SITUACAO[s]?.[1] ?? ""}">${SITUACAO[s]?.[0] ?? s}</span>`;
const FATURA: Record<string, [string, string]> = {
  RECEIVED: ["Recebida", "selo--verde"],
  CONFIRMED: ["Confirmada", "selo--verde"],
  RECEIVED_IN_CASH: ["Recebida", "selo--verde"],
  PENDING: ["Em aberto", "selo--amarelo"],
  OVERDUE: ["Vencida", "selo--vermelho"],
  REFUNDED: ["Estornada", "selo--cinza"],
  REFUND_REQUESTED: ["Estorno pedido", "selo--cinza"],
  CHARGEBACK_REQUESTED: ["Contestada", "selo--vermelho"],
};
const seloFatura = (s: string) => html`<span class="selo ${FATURA[s]?.[1] ?? ""}">${FATURA[s]?.[0] ?? s}</span>`;
const nome = (c: { nome_fantasia: string | null; razao_social: string }) => c.nome_fantasia || c.razao_social;

/** Mensalidade de uma assinatura ativa (para o MRR). */
export function mensalidade(plano: string, ativos: number): number {
  const p = PLANOS[plano as Plano];
  if (!p || !("preco" in p)) return 0;
  return p.preco + ("extra" in p ? Math.max(0, ativos - 20) * p.extra : 0);
}

const navAdmin = (atual: string) =>
  html`<nav class="atalhos" style="margin-top:0">${[
    ["/admin", "Clientes"],
    ["/admin/mensagens", "Mensagens"],
    ["/admin/comunicado", "Comunicado"],
    ["/admin/lista", "Lista de espera"],
  ].map(([h, t]) => html`<a class="atalho" href="${h}" ${h === atual ? raw('aria-current="page" style="border-color:var(--azul)"') : ""}>${t}</a>`)}</nav>`;

export function telaAdmin(u: Usuario, cs: ClienteAdmin[], hoje: string, faturas: FaturaResumo[] | null = null) {
  const conta = (s: string) => cs.filter((c) => c.situacao === s).length;
  const mrr = cs.filter((c) => c.situacao === "ativa").reduce((t, c) => t + mensalidade(c.plano, c.ativos), 0);
  const em3dias = new Date(new Date(`${hoje}T12:00:00Z`).getTime() + 3 * 86_400_000).toISOString().slice(0, 10);
  const fimTeste = cs.filter((c) => c.situacao === "teste" && c.teste_ate && c.teste_ate >= hoje && c.teste_ate <= em3dias).length;
  const naoLidas = cs.reduce((t, c) => t + c.nao_lidas, 0);
  return layout(
    "Administração",
    html`<h1>Administração</h1>${navAdmin("/admin")}
<div class="cartao"><dl class="dados">
<dt>Empresas</dt><dd>${cs.length}</dd>
<dt>Em teste</dt><dd>${conta("teste")}${fimTeste ? ` (${fimTeste} ${fimTeste === 1 ? "termina" : "terminam"} em até 3 dias)` : ""}</dd>
<dt>Ativas</dt><dd>${conta("ativa")}</dd>
<dt>Atrasadas</dt><dd>${conta("atrasada")}</dd>
<dt>Canceladas ou expiradas</dt><dd>${conta("cancelada") + conta("expirada")}</dd>
<dt>Receita mensal (MRR)</dt><dd>${moeda(mrr)}</dd>
<dt>Funcionários cadastrados</dt><dd>${cs.reduce((t, c) => t + c.ativos, 0)}</dd>
<dt>Mensagens sem ler</dt><dd>${naoLidas ? html`<a href="/admin/mensagens">${naoLidas}</a>` : "0"}</dd>
</dl></div>
<h2>Clientes</h2>
<ul class="lista">${
      cs.length
        ? cs.map(
            (c) => html`<li><a class="item" href="/admin/e/${c.id}"><span class="item__t"><span class="item__n">${nome(c)}</span>
<span class="item__s">${c.donos ?? "sem dono"} · ${PLANOS[c.plano as Plano]?.nome ?? c.plano} · ${c.ativos} func. · ${c.folhas_fechadas} folhas fechadas</span>
<span class="item__s">Cadastro ${dataBR(c.criado_em)} · último acesso ${quando(c.ultimo_acesso)}${c.situacao === "teste" && c.teste_ate ? ` · teste até ${dataBR(c.teste_ate)}` : ""}</span></span>
${c.nao_lidas ? html`<span class="selo selo--amarelo">${c.nao_lidas} msg</span>` : ""}${selo(c.situacao)}</a></li>`,
          )
        : html`<li class="vazio">Nenhum cliente ainda.</li>`
    }</ul>
<h2>Cobranças recentes</h2>
${
  faturas === null
    ? html`<p class="mini">Cobrança ainda não configurada (segredo ASAAS_API_KEY).</p>`
    : faturas.length
      ? html`<ul class="lista">${faturas.map(
          (f) => html`<li><div class="item"><span class="item__t"><span class="item__n">${f.cliente}</span><span class="item__s">vence ${dataBR(f.data)}${f.link ? html` · <a href="${f.link}" target="_blank" rel="noopener">fatura</a>` : ""}</span></span>
<span class="item__v">${moeda(f.valor)}</span>${seloFatura(f.situacao)}</div></li>`,
        )}</ul>`
      : html`<p class="mini">Nenhuma cobrança ainda.</p>`
}
<p class="mini">Por segurança, a administração vê só contagens de funcionários, nunca nomes, CPFs ou salários.</p>`,
    { usuario: u },
  );
}

export function telaAdminCliente(u: Usuario, c: ClienteAdmin, uso: UsoEmpresa, conversas: Conversa[], aviso?: string) {
  return layout(
    nome(c),
    html`${migalha("/admin", "Clientes")}<h1>${nome(c)}</h1>
${aviso ? html`<p class="aviso aviso--ok" role="status">${aviso}</p>` : ""}
<div class="cartao"><dl class="dados">
<dt>Situação</dt><dd>${selo(c.situacao)}</dd>
<dt>Plano</dt><dd>${PLANOS[c.plano as Plano]?.nome ?? c.plano}${c.situacao === "ativa" ? ` · ${moeda(mensalidade(c.plano, c.ativos))}/mês` : ""}</dd>
${c.teste_ate ? html`<dt>Teste até</dt><dd>${dataBR(c.teste_ate)}</dd>` : ""}
${c.periodo_ate ? html`<dt>Pago até</dt><dd>${dataBR(c.periodo_ate)}</dd>` : ""}
<dt>Dono</dt><dd>${c.donos ?? "—"}</dd>
<dt>Regime</dt><dd>${c.regime}</dd>
<dt>Cadastro</dt><dd>${dataBR(c.criado_em)}</dd>
<dt>Último acesso</dt><dd>${quando(c.ultimo_acesso)}</dd>
<dt>Funcionários ativos</dt><dd>${c.ativos}</dd>
<dt>Folhas fechadas</dt><dd>${uso.folhas}</dd>
<dt>Férias registradas</dt><dd>${uso.ferias}</dd>
<dt>Escalas</dt><dd>${uso.escalas}</dd>
<dt>Sócios</dt><dd>${uso.socios}</dd>
</dl></div>
<h2>O que usou nos últimos 30 dias</h2>
<ul class="lista">${
      uso.acoes30.length
        ? uso.acoes30.map((a) => html`<li><div class="item"><span class="item__t">${a.acao} ${a.entidade ?? ""}</span><span class="item__v">${a.n}</span></div></li>`)
        : html`<li class="vazio">Sem uso no período.</li>`
    }</ul>
<h2>Ações</h2>
<div class="acoes" style="margin-top:0">
<form method="post" action="/admin/e/${c.id}/teste"><input type="hidden" name="dias" value="7"><button class="botao botao--sec" type="submit">Estender teste em 7 dias</button></form>
<form method="post" action="/admin/e/${c.id}/teste"><input type="hidden" name="dias" value="14"><button class="botao botao--sec" type="submit">+14 dias</button></form>
<form method="post" action="/admin/e/${c.id}/link"><button class="botao botao--sec" type="submit">Reenviar link de acesso ao dono</button></form>
<form method="post" action="/admin/e/${c.id}/bloqueio" data-confirma="${c.situacao === "bloqueada" ? "Desbloquear esta empresa?" : "Bloquear o acesso desta empresa?"}"><input type="hidden" name="bloquear" value="${c.situacao === "bloqueada" ? "0" : "1"}">
<button class="botao ${c.situacao === "bloqueada" ? "botao--sec" : "botao--perigo"}" type="submit">${c.situacao === "bloqueada" ? "Desbloquear" : "Bloquear acesso"}</button></form></div>
<h2>Conversas</h2>${listaConversas(conversas, "/admin/mensagens", true)}`,
    { usuario: u },
  );
}

function listaConversas(cs: Conversa[], base: string, admin: boolean) {
  return html`<ul class="lista">${
    cs.length
      ? cs.map((c) => {
          const nl = admin ? c.nao_lidas_admin : c.nao_lidas_cliente;
          return html`<li><a class="item" href="${base}/${c.id}">${icone(c.comunicado ? "lista" : "pessoas")}<span class="item__t"><span class="item__n">${c.assunto}</span>
<span class="item__s">${admin ? `${c.email}${c.empresa ? ` · ${c.empresa}` : ""} · ` : ""}${quando(c.atualizado_em)}</span></span>
${nl ? html`<span class="selo selo--amarelo">${nl} ${nl === 1 ? "nova" : "novas"}</span>` : c.situacao === "encerrada" ? html`<span class="selo selo--cinza">Encerrada</span>` : ""}</a></li>`;
        })
      : html`<li class="vazio">Nenhuma conversa.</li>`
  }</ul>`;
}

export const telaAdminMensagens = (u: Usuario, cs: Conversa[], filtro: string) =>
  layout(
    "Mensagens",
    html`<h1>Mensagens</h1>${navAdmin("/admin/mensagens")}
<p><a href="/admin/mensagens?todas=${filtro === "todas" ? "0" : "1"}">${filtro === "todas" ? "Ver só as abertas" : "Ver todas, inclusive encerradas"}</a></p>
${listaConversas(cs, "/admin/mensagens", true)}`,
    { usuario: u },
  );

export function telaConversa(u: Usuario, c: Conversa, msgs: Mensagem[], modo: "admin" | "cliente") {
  const base = modo === "admin" ? "/admin/mensagens" : "/mensagens";
  return layout(
    c.assunto,
    html`${migalha(base, "Mensagens")}<h1>${c.assunto}</h1>
${modo === "admin" ? html`<p class="mini">${c.email}${c.empresa ? ` · ${c.empresa}` : ""}</p>` : ""}
<div class="conversa">${msgs.map(
      (m) => html`<div class="msg ${m.autor === modo ? "msg--minha" : ""}"><div class="msg__quem">${m.autor === "admin" ? "Equipe Cálculo em Dia" : modo === "admin" ? m.autor_email : "Você"} · ${quando(m.criado_em)}</div>
<div class="msg__texto">${m.texto}</div></div>`,
    )}</div>
${
  c.comunicado && modo === "cliente"
    ? html`<p class="mini">Este é um aviso para todos os clientes. Para falar com a gente, <a href="/mensagens/nova">abra uma conversa</a>.</p>`
    : html`<form class="f" method="post" action="${base}/${c.id}"><label>Sua resposta<textarea name="texto" rows="4" required maxlength="4000"></textarea></label>
<div class="acoes" style="margin-top:0"><button class="botao" type="submit">Enviar</button></div></form>
${modo === "admin" && c.situacao !== "encerrada" ? html`<form method="post" action="${base}/${c.id}/encerrar"><button class="botao botao--sec" type="submit">Encerrar conversa</button></form>` : ""}`
}`,
    { usuario: u },
  );
}

export const telaMinhasMensagens = (u: Usuario, cs: Conversa[], whatsapp?: string) =>
  layout(
    "Fale conosco",
    html`<h1>Fale conosco</h1>
<p>Mande sua dúvida ou sugestão. A equipe responde por aqui e avisa no seu e-mail.</p>
<div class="acoes" style="margin-top:0"><a class="botao" href="/mensagens/nova">${icone("mais")} Nova mensagem</a>
${whatsapp ? html`<a class="botao botao--sec" href="https://wa.me/${whatsapp}" target="_blank" rel="noopener">Falar no WhatsApp</a>` : ""}</div>
<h2>Suas conversas</h2>${listaConversas(cs, "/mensagens", false)}`,
    { usuario: u },
  );

export const telaNovaMensagem = (u: Usuario, empresas: { id: string; nome: string }[], erro?: string, v: Record<string, string | undefined> = {}) =>
  layout(
    "Nova mensagem",
    html`${migalha("/mensagens", "Mensagens")}<h1>Nova mensagem</h1>
${erro ? html`<p class="aviso aviso--erro" role="alert">${erro}</p>` : ""}
<form class="f" method="post" action="/mensagens/nova">
${campo("assunto", "Assunto", v, undefined, { obrig: true })}
${empresas.length > 1 ? html`<label>Sobre qual empresa<select name="empresa">${empresas.map((e) => html`<option value="${e.id}">${e.nome}</option>`)}</select></label>` : empresas.length ? html`<input type="hidden" name="empresa" value="${empresas[0].id}">` : ""}
<label>Mensagem<textarea name="texto" rows="6" required maxlength="4000">${v.texto ?? ""}</textarea></label>
<p class="mini">Não mande CPF, salário ou dados de funcionários por aqui. Se precisar que a equipe veja algo da sua empresa, diga e explicamos como dar acesso temporário.</p>
<button class="botao botao--largo" type="submit">Enviar</button></form>`,
    { usuario: u },
  );

export const telaComunicado = (u: Usuario, aviso?: string) =>
  layout(
    "Comunicado",
    html`<h1>Comunicado para todos</h1>${navAdmin("/admin/comunicado")}
${aviso ? html`<p class="aviso aviso--ok" role="status">${aviso}</p>` : ""}
<form class="f" method="post" action="/admin/comunicado" data-confirma="Enviar este comunicado para todos os clientes?">
${campo("assunto", "Assunto", {}, undefined, { obrig: true })}
<label>Mensagem<textarea name="texto" rows="8" required maxlength="4000"></textarea></label>
<label class="marcar"><input type="checkbox" name="email" value="1" checked> Avisar também por e-mail</label>
<button class="botao" type="submit">Enviar para todos</button></form>`,
    { usuario: u },
  );

export function telaAdminLista(u: Usuario, l: Awaited<ReturnType<typeof import("./admin").listaEspera>>) {
  return layout(
    "Lista de espera",
    html`<h1>Lista de espera</h1>${navAdmin("/admin/lista")}
${
  l
    ? html`<div class="cartao"><dl class="dados"><dt>Inscritos</dt><dd>${l.total}</dd><dt>Últimos 7 dias</dt><dd>${l.semana}</dd></dl></div>
<h2>Por página de origem</h2><ul class="lista">${l.origens.map((o) => html`<li><div class="item"><span class="item__t">${o.pagina}</span><span class="item__v">${o.n}</span></div></li>`)}</ul>
<h2>Últimas inscrições</h2><ul class="lista">${l.ultimas.map(
        (i) => html`<li><div class="item"><span class="item__t"><span class="item__n">${i.email}</span><span class="item__s">${quando(i.criado_em)} · ${i.perfil}${i.funcionarios ? ` · ${i.funcionarios} func.` : ""}</span></span></div></li>`,
      )}</ul>`
    : html`<p>Banco da lista de espera não conectado.</p>`
}`,
    { usuario: u },
  );
}
