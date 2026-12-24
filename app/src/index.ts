// ESTE SITE É DEDICADO A NOSSO SENHOR JESUS CRISTO NOSSO REI E REDENTOR
// E É PROTEGIDO PELO PRÍNCIPE DAS MILICIAS CELESTES SÃO MIGUEL ARCANJO
//
// São Miguel Arcanjo, defendei-nos no combate.
// Sede o nosso refúgio contra as maldades e ciladas do demônio.
// Que Deus manifeste o seu poder sobre ele. Eis a nossa humilde súplica.
// E vós, Príncipe da Milícia Celeste, com o poder que Deus vos conferiu,
// precipitai no inferno Satanás e os outros espíritos malignos,
// que andam pelo mundo tentando as almas. Amém.
//
// Rotas do Cálculo em Dia Empresas (app.calculoemdia.com.br).
import { type Context, Hono } from "hono";
import { getCookie } from "hono/cookie";
import { html } from "hono/html";
import {
  COOKIE,
  type Env,
  type Usuario,
  auditar,
  cookieApagado,
  cookieSessao,
  criarLink,
  encerrarSessao,
  enviarEmail,
  enviarLink,
  ipHash,
  podeEntrar,
  usarLink,
  usuarioDaSessao,
} from "./acesso";
import { chaves } from "./cripto";
import { agendarGuias, agendarRescisao, rodarLembretes } from "./lembretes";
import * as tr from "./paginas-rescisao";
import { type CalculoRescisao, type DadosRescisao, type FuncionarioRescisao, calcularRescisaoApp, ehMotivo, estimarSaldoFgts, feriasVencidasNaSaida } from "./rescisao";
import * as db from "./dados";
import { contexto } from "./contexto";
import * as t from "./paginas";
import * as tf from "./paginas-folha";
import * as tfe from "./paginas-ferias";
import { feriadosDaEmpresa } from "./feriados-empresa";
import * as te from "./paginas-escala";
import * as escalas from "./escalas";
import * as adm from "./admin";
import * as ta from "./paginas-admin";
import * as tp from "./paginas-plano";
import { telaSimulador } from "./paginas-simulador";
import { telaAjuda } from "./paginas-ajuda";
import { telaFuncionarios, telaInicio } from "./paginas-inicio";
import { telaPagamentos } from "./paginas-pagamentos";
import { type FolhaPrevista, type Pagamento, mesAnterior, mesSeguinte, pagamentosDaFolha } from "./previsao";
import { simularTransicao } from "./simulador6x1";
import { type EnvCobranca, type EventoAsaas, ErroCobranca, assinar, cancelar, ehPlanoPago, encerrarCanceladas, linkDaFatura, sincronizarValores, tokenValido, tratarEvento, ultimasFaturas } from "./cobranca";
import { montarEscala } from "../../src/lib/trabalhista/escala";
import { adiantamento13DasFerias, feriasNaCompetencia, irrfDasFerias } from "./ferias-folha";
import { conferirPedido, documentoFerias, pagamentoDasFerias, pagamentoFerias, periodoPrincipal, periodos, somarDiasISO } from "./ferias";
import { type FuncionarioFolha, type ItemFolha, type Lancamento, type ResumoFolha, type Rubrica, type TipoFolha, calcularItem, calcularItem13, competenciaDoTipo, diaUtilAnterior, guiasDaFolha, nomeCompetencia, reciboSocio, resumirFolha } from "./folha";
import type { DocumentoFolha } from "../../src/lib/trabalhista/recibos";
import { numeroControle } from "../../src/lib/ui/documentos";
import { type Campos, PAPEIS, numero, validarDesligamento, validarEmail, validarEmpresa, validarFuncionario, validarSalario, validarSocio } from "./validacao";

type Vars = { usuario: Usuario; empresa: db.Empresa; ip: string };
const app = new Hono<{ Bindings: Env; Variables: Vars }>();

const campos = async (c: { req: { parseBody: () => Promise<Record<string, unknown>> } }): Promise<Campos> => {
  const b = await c.req.parseBody();
  const r: Campos = {};
  for (const [k, v] of Object.entries(b)) if (typeof v === "string") r[k] = v;
  return r;
};
const seguro = (url: string) => new URL(url).protocol === "https:";

// Cabeçalhos de segurança em todas as respostas.
app.use("*", async (c, next) => {
  await next();
  c.res.headers.set("X-Frame-Options", "DENY");
  c.res.headers.set("X-Content-Type-Options", "nosniff");
  c.res.headers.set("Referrer-Policy", "same-origin");
  c.res.headers.set("Cache-Control", "no-store");
  c.res.headers.set("Content-Security-Policy", "default-src 'self'; img-src 'self' https://calculoemdia.com.br data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
});

// Formulários só podem vir do próprio app (proteção contra CSRF; o cookie também é SameSite=Lax).
app.use("*", async (c, next) => {
  if (c.req.method === "POST") {
    const origem = c.req.header("origin");
    const esperado = new URL(c.req.url).origin;
    if (origem && origem !== esperado) return c.text("Origem não permitida", 403);
    if (!origem && c.req.header("sec-fetch-site") && c.req.header("sec-fetch-site") !== "same-origin") return c.text("Origem não permitida", 403);
  }
  c.set("ip", await ipHash(c.req.raw));
  await next();
});

// Acesso --------------------------------------------------------------------

app.get("/entrar", (c) => c.html(t.telaEntrar()));

app.post("/entrar", async (c) => {
  const f = await campos(c);
  const email = validarEmail(f.email);
  if (!email) return c.html(t.telaEntrar({ erro: "Confira o e-mail.", email: f.email }), 400);
  // Mesma resposta para quem não pode entrar, para não revelar quais e-mails têm acesso.
  if (!(await podeEntrar(c.env, email))) return c.html(t.telaEnviado(email));
  // Em teste local o servidor reescreve o endereço para o domínio de produção; o link usa APP_ORIGEM.
  const origem = c.env.MODO === "dev" && c.env.APP_ORIGEM ? c.env.APP_ORIGEM : new URL(c.req.url).origin;
  const r = await criarLink(c.env, email, origem, c.get("ip"));
  if ("limite" in r) return c.html(t.telaEntrar({ erro: "Muitos pedidos seguidos. Aguarde alguns minutos e tente de novo.", email }), 429);
  const ok = await enviarLink(c.env, email, r.link);
  if (!ok) return c.html(t.telaEntrar({ erro: "Não conseguimos enviar o e-mail agora. Tente de novo em instantes.", email }), 502);
  return c.html(t.telaEnviado(email, c.env.MODO === "dev" ? r.link : undefined));
});

// O GET só mostra o botão: leitores de e-mail que abrem links sozinhos não gastam o acesso.
app.get("/entrar/link", (c) => {
  const token = c.req.query("t");
  return token ? c.html(t.telaLink(token)) : c.redirect("/entrar");
});

app.post("/entrar/link", async (c) => {
  const f = await campos(c);
  const r = f.t ? await usarLink(c.env, f.t, c.req.raw) : null;
  if (!r) return c.html(t.telaLinkInvalido(), 400);
  c.header("Set-Cookie", cookieSessao(r.sessao, seguro(c.req.url)));
  return c.redirect("/", 303);
});

app.post("/sair", async (c) => {
  await encerrarSessao(c.env, getCookie(c, COOKIE));
  c.header("Set-Cookie", cookieApagado(seguro(c.req.url)));
  return c.redirect("/entrar", 303);
});

// Webhook do Asaas: público, autenticado pelo token do cabeçalho asaas-access-token.
// Responde 200 também a eventos de outras integrações da mesma conta, para a fila do Asaas não parar.
app.post("/asaas/webhook", async (c) => {
  const env = c.env as EnvCobranca;
  if (!tokenValido(c.req.header("asaas-access-token"), env.ASAAS_WEBHOOK_TOKEN)) return c.text("token inválido", 401);
  let ev: EventoAsaas;
  try {
    ev = await c.req.json<EventoAsaas>();
  } catch {
    return c.text("corpo inválido", 400);
  }
  try {
    console.log("asaas", ev.id, ev.event, await tratarEvento(env, ev));
    return c.json({ ok: true });
  } catch (e) {
    console.error("asaas webhook", ev.event, e);
    return c.text("erro", 500);
  }
});

// Gera a chave APP_CHAVE no próprio navegador: o valor nunca passa pelo servidor nem fica guardado.
app.get("/gerar-chave", (c) =>
  c.html(
    t.layout(
      "Gerar chave",
      html`<div class="centro"><h1>Chave de criptografia</h1>
<p>Esta chave é gerada no seu navegador e não é enviada a lugar nenhum. Copie e cole no Cloudflare como o segredo <strong>APP_CHAVE</strong>.</p>
<p class="aviso">Guarde uma cópia em local seguro. Se a chave for trocada ou perdida depois do cadastro de funcionários, os dados pessoais deixam de poder ser lidos.</p>
<input id="chave" readonly style="font-family:monospace"><div class="acoes"><button class="botao" type="button" id="copiar">Copiar</button></div></div>
<script>var b=new Uint8Array(32);crypto.getRandomValues(b);var k=btoa(String.fromCharCode.apply(null,b));var i=document.getElementById("chave");i.value=k;
document.getElementById("copiar").onclick=function(){navigator.clipboard.writeText(k);this.textContent="Copiado"};</script>`,
    ),
  ),
);

// Daqui em diante, só com sessão.
app.use("*", async (c, next) => {
  const u = await usuarioDaSessao(c.env, getCookie(c, COOKIE));
  if (!u) return c.redirect("/entrar");
  c.set("usuario", u);
  await next();
});

app.get("/", async (c) => {
  const u = c.get("usuario");
  const empresas = await db.empresasDoUsuario(c.env, u.id);
  if (empresas.length === 1) return c.redirect(`/e/${empresas[0].id}`);
  return c.html(t.telaPainel(u, empresas));
});
app.get("/empresas", async (c) => c.html(t.telaPainel(c.get("usuario"), await db.empresasDoUsuario(c.env, c.get("usuario").id))));

app.get("/empresas/nova", (c) => c.html(t.telaFormEmpresa(c.get("usuario"), {}, undefined, { acao: "/empresas/nova", titulo: "Cadastrar empresa", voltar: ["/empresas", "Empresas"] })));

app.post("/empresas/nova", async (c) => {
  const u = c.get("usuario");
  const f = await campos(c);
  const r = validarEmpresa(f);
  if (r.erros) return c.html(t.telaFormEmpresa(u, f, r.erros, { acao: "/empresas/nova", titulo: "Cadastrar empresa", voltar: ["/empresas", "Empresas"] }), 400);
  const { id, comTeste } = await db.criarEmpresa(c.env, r.dados, u.id);
  await auditar(c.env, { empresa_id: id, usuario_id: u.id, acao: "criar", entidade: "empresa", entidade_id: id, detalhe: comTeste ? undefined : "CNPJ já teve teste grátis", ip_hash: c.get("ip") });
  return c.redirect(comTeste ? `/e/${id}?ok=empresa` : `/e/${id}/plano?ok=sem-teste`, 303);
});

// Rotas de uma empresa: confere o acesso antes de tudo.
app.use("/e/:id/*", async (c, next) => {
  const emp = await db.empresaDoUsuario(c.env, c.req.param("id"), c.get("usuario").id);
  if (!emp) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  if (emp.situacao === "bloqueada") return c.html(t.telaBloqueada(c.get("usuario"), emp), 403);
  // Sem plano (teste acabou ou cancelou): pode consultar e imprimir; lançar e alterar, só com plano.
  const semPlano = emp.situacao === "expirada" || emp.situacao === "cancelada";
  if (semPlano && c.req.method === "POST" && !c.req.path.includes("/plano") && !c.req.path.endsWith("/dados/excluir")) return c.redirect(`/e/${emp.id}/plano`, 303);
  // Sem plano há mais de 90 dias: só assinar, exportar ou excluir.
  if (db.arquivada(emp) && !/\/(plano|dados\/exportar|dados\/excluir)(\/|$)/.test(c.req.path)) return c.redirect(`/e/${emp.id}`, 303);
  c.set("empresa", emp);
  await contexto.run({ emp, caminho: c.req.path }, next);
});
app.use("/e/:id", async (c, next) => {
  const emp = await db.empresaDoUsuario(c.env, c.req.param("id"), c.get("usuario").id);
  if (!emp) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  if (emp.situacao === "bloqueada") return c.html(t.telaBloqueada(c.get("usuario"), emp), 403);
  c.set("empresa", emp);
  await contexto.run({ emp, caminho: c.req.path }, next);
});

const AVISOS: Record<string, string> = {
  empresa: "Empresa cadastrada. Agora adicione os funcionários.",
  dados: "Dados da empresa salvos.",
  funcionario: "Funcionário cadastrado.",
  "funcionario-mei": "Funcionário cadastrado. Atenção: o MEI pode ter só um empregado (LC 123/2006, art. 18-C). Com dois, a empresa sai do MEI. Fale com o contador.",
  editado: "Dados salvos.",
  salario: "Novo salário registrado.",
  desligado: "Desligamento registrado. Calcule a rescisão para saber o valor e o prazo de pagamento.",
  reativado: "Funcionário reativado.",
  socio: "Sócio salvo.",
};
const aviso = (c: { req: { query: (k: string) => string | undefined } }) => AVISOS[c.req.query("ok") ?? ""];
// biome-ignore lint: o contexto varia por rota
const negar = (c: Context<{ Bindings: Env; Variables: Vars }, any>) => c.html(t.telaNaoEncontrado(c.get("usuario")), 403);

app.get("/e/:id", async (c) => {
  const emp = c.get("empresa");
  if (db.arquivada(emp)) return c.html(t.telaArquivada(c.get("usuario"), emp));
  const hojeI = hojeBR();
  const [fer, folhas, prog, equipe, rescs, semResc, feitos] = await Promise.all([
    dadosFerias(c.env, emp),
    db.listarFolhas(c.env, emp.id),
    db.progresso(c.env, emp.id),
    db.funcionariosJornada(c.env, emp.id),
    db.rescisoesDaEmpresa(c.env, emp.id, somarDiasISO(hojeI, -60)),
    db.desligadosSemRescisao(c.env, emp.id, somarDiasISO(hojeI, -30)),
    db.pagamentosFeitos(c.env, emp.id),
  ]);
  const conta = (s: string) => fer.linhas.filter((l) => l.principal?.situacao === s).length;
  return c.html(
    telaInicio(
      c.get("usuario"),
      emp,
      {
        hoje: fer.hoje,
        ativos: equipe.length,
        em6x1: equipe.filter((f) => f.escala === "6x1").length,
        folhas,
        ferias: { vencidas: conta("vencida"), atencao: conta("atencao"), aProgramar: conta("a-programar") },
        proximas: proximasFerias(fer),
        prog,
        rescisoes: {
          aPagar: rescs.filter((r) => !feitos.has(`rescisao:${r.id}`) && r.pagamento >= somarDiasISO(hojeI, -30)).map((r) => ({ fid: r.funcionario_id, nome: r.nome, pagamento: r.pagamento })),
          semCalculo: semResc.map((x) => ({ fid: x.id, nome: x.nome })),
        },
      },
      aviso(c),
    ),
  );
});

app.get("/e/:id/funcionarios", async (c) => {
  const emp = c.get("empresa");
  const q = c.req.query("ver") ?? (c.req.query("todos") ? "todos" : "ativos");
  const ver = q === "desligados" || q === "todos" ? q : "ativos";
  return c.html(telaFuncionarios(c.get("usuario"), emp, await db.listarFuncionarios(c.env, emp.id, true), ver));
});

// Dados da empresa
const formEmpresa = (id: string, dono = false, erro?: string) => ({ acao: `/e/${id}/dados`, titulo: "Dados da empresa", voltar: [`/e/${id}`, "Voltar"] as [string, string], lgpd: dono ? { id, erro } : undefined });
app.get("/e/:id/dados", (c) => {
  const emp = c.get("empresa");
  if (!db.permissoes(emp.papel).empresa) return negar(c);
  const v = { ...emp, rat: emp.rat ?? "", fap: emp.fap ?? "", terceiros: emp.terceiros ?? "" } as Record<string, string | number | null>;
  for (const k of ["rat", "fap", "terceiros"]) if (typeof v[k] === "number") v[k] = String(v[k]).replace(".", ",");
  return c.html(t.telaFormEmpresa(c.get("usuario"), v, undefined, formEmpresa(emp.id, emp.papel === "dono")));
});
app.post("/e/:id/dados", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).empresa) return negar(c);
  const f = await campos(c);
  const r = validarEmpresa(f);
  if (r.erros) return c.html(t.telaFormEmpresa(u, f, r.erros, formEmpresa(emp.id)), 400);
  await db.atualizarEmpresa(c.env, emp.id, r.dados);
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "alterar", entidade: "empresa", entidade_id: emp.id, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}?ok=dados`, 303);
});

// Funcionários
app.get("/e/:id/funcionarios/novo", async (c) => {
  const emp = c.get("empresa");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const ativos = await db.contarAtivos(c.env, emp.id);
  if (ativos >= db.PLANOS[emp.plano].limite) return c.html(t.telaLimitePlano(c.get("usuario"), emp));
  const aviso = emp.regime === "mei" ? t.avisoMei(ativos) : undefined;
  return c.html(t.telaFormFuncionario(c.get("usuario"), emp, {}, undefined, { acao: `/e/${emp.id}/funcionarios/novo`, novo: true, voltar: `/e/${emp.id}`, aviso }));
});

app.post("/e/:id/funcionarios/novo", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const ativos = await db.contarAtivos(c.env, emp.id);
  if (ativos >= db.PLANOS[emp.plano].limite) return c.html(t.telaLimitePlano(u, emp));
  const f = await campos(c);
  const form = { acao: `/e/${emp.id}/funcionarios/novo`, novo: true, voltar: `/e/${emp.id}`, aviso: emp.regime === "mei" ? t.avisoMei(ativos) : undefined };
  const r = validarFuncionario(f, true);
  if (r.erros) return c.html(t.telaFormFuncionario(u, emp, f, r.erros, form), 400);
  try {
    const id = await db.criarFuncionario(c.env, await chaves(c.env.APP_CHAVE), emp.id, r.dados, u.id);
    await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "criar", entidade: "funcionário", entidade_id: id, detalhe: r.dados.nome, ip_hash: c.get("ip") });
    return c.redirect(`/e/${emp.id}/funcionarios/${id}?ok=${emp.regime === "mei" && ativos >= 1 ? "funcionario-mei" : "funcionario"}`, 303);
  } catch (e) {
    if (e instanceof db.CpfDuplicado) return c.html(t.telaFormFuncionario(u, emp, f, { cpf: "Já existe um funcionário com este CPF nesta empresa." }, form), 400);
    throw e;
  }
});

async function carregarFuncionario(c: { env: Env; get: <K extends keyof Vars>(k: K) => Vars[K]; req: { param: (k: string) => string } }) {
  const emp = c.get("empresa");
  const perm = db.permissoes(emp.papel);
  const k = perm.verSensivel ? await chaves(c.env.APP_CHAVE) : null;
  return db.obterFuncionario(c.env, k, emp.id, c.req.param("fid"));
}

app.get("/e/:id/funcionarios/:fid", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  const f = await carregarFuncionario(c);
  if (!f) return c.html(t.telaNaoEncontrado(u), 404);
  if (db.permissoes(emp.papel).verSensivel)
    await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "ver", entidade: "funcionário", entidade_id: f.id, detalhe: f.nome, ip_hash: c.get("ip") });
  return c.html(t.telaFuncionario(u, emp, f, await db.historicoSalarios(c.env, f.id), { aviso: aviso(c), rescisao: await db.rescisaoDoFuncionario(c.env, emp.id, f.id) }));
});

const valoresDoFuncionario = (f: db.Funcionario) => {
  const v: Record<string, string | number | null> = { ...f };
  for (const k of ["vale_transporte", "adiantamento_pct", "jornada_semanal"]) v[k] = String(v[k] ?? "").replace(".", ",");
  return v;
};

app.get("/e/:id/funcionarios/:fid/editar", async (c) => {
  const emp = c.get("empresa");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const f = await carregarFuncionario(c);
  if (!f) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  return c.html(t.telaFormFuncionario(c.get("usuario"), emp, valoresDoFuncionario(f), undefined, { acao: `/e/${emp.id}/funcionarios/${f.id}/editar`, novo: false, voltar: `/e/${emp.id}/funcionarios/${f.id}` }));
});

app.post("/e/:id/funcionarios/:fid/editar", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const fid = c.req.param("fid");
  const form = { acao: `/e/${emp.id}/funcionarios/${fid}/editar`, novo: false, voltar: `/e/${emp.id}/funcionarios/${fid}` };
  const f = await campos(c);
  const r = validarFuncionario(f, false);
  if (r.erros) return c.html(t.telaFormFuncionario(u, emp, f, r.erros, form), 400);
  const atual = await db.obterFuncionario(c.env, null, emp.id, fid);
  if (!atual) return c.html(t.telaNaoEncontrado(u), 404);
  try {
    await db.atualizarFuncionario(c.env, await chaves(c.env.APP_CHAVE), emp.id, fid, r.dados);
  } catch (e) {
    if (e instanceof db.CpfDuplicado) return c.html(t.telaFormFuncionario(u, emp, f, { cpf: "Já existe um funcionário com este CPF nesta empresa." }, form), 400);
    throw e;
  }
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "alterar", entidade: "funcionário", entidade_id: fid, detalhe: r.dados.nome, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/funcionarios/${fid}?ok=editado`, 303);
});

app.post("/e/:id/funcionarios/:fid/salario", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const f = await carregarFuncionario(c);
  if (!f) return c.html(t.telaNaoEncontrado(u), 404);
  const v = await campos(c);
  const r = validarSalario(v, f.admissao);
  if (r.erros) return c.html(t.telaFuncionario(u, emp, f, await db.historicoSalarios(c.env, f.id), { erros: r.erros, v, rescisao: await db.rescisaoDoFuncionario(c.env, emp.id, f.id) }), 400);
  await db.novoSalario(c.env, f.id, r.dados, u.id);
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "alterar", entidade: "salário", entidade_id: f.id, detalhe: `${f.nome}: ${r.dados.valor} desde ${r.dados.vigencia}`, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/funcionarios/${f.id}?ok=salario`, 303);
});

app.post("/e/:id/funcionarios/:fid/desligar", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const f = await db.obterFuncionario(c.env, null, emp.id, c.req.param("fid"));
  if (!f) return c.html(t.telaNaoEncontrado(u), 404);
  const r = validarDesligamento(await campos(c), f.admissao);
  if (r.erros) return c.redirect(`/e/${emp.id}/funcionarios/${f.id}`, 303);
  await db.desligar(c.env, emp.id, f.id, r.dados.data, r.dados.motivo);
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "desligar", entidade: "funcionário", entidade_id: f.id, detalhe: f.nome, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/funcionarios/${f.id}?ok=desligado`, 303);
});

app.post("/e/:id/funcionarios/:fid/reativar", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  if ((await db.contarAtivos(c.env, emp.id)) >= db.PLANOS[emp.plano].limite) return c.html(t.telaLimitePlano(u, emp));
  const fid = c.req.param("fid");
  await db.excluirRescisao(c.env, emp.id, fid);
  await db.desligar(c.env, emp.id, fid, null, null);
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "alterar", entidade: "funcionário", entidade_id: fid, detalhe: "reativado", ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/funcionarios/${fid}?ok=reativado`, 303);
});


// Rescisão ---------------------------------------------------------------------

/** Dados do funcionário e do app para a rescisão: salário na data, férias vencidas, médias e 13º já pago. */
async function baseRescisao(env: Env, emp: db.Empresa, fid: string, desligamento: string) {
  const f = await db.obterFuncionario(env, null, emp.id, fid);
  if (!f) return null;
  const [sal, regs, fgtsFolhas] = await Promise.all([db.historicoSalarios(env, f.id), db.feriasDaEmpresa(env, emp.id), db.fgtsDasFolhas(env, emp.id, f.id)]);
  const vigente = sal.find((s) => s.vigencia <= desligamento) ?? sal[sal.length - 1];
  const func: FuncionarioRescisao = {
    nome: f.nome,
    cargo: f.cargo,
    admissao: f.admissao,
    tipo_salario: f.tipo_salario,
    salario: vigente?.valor ?? 0,
    jornada_semanal: f.jornada_semanal,
    dependentes_ir: f.dependentes_ir,
    insalubridade: f.insalubridade,
    periculosidade: f.periculosidade,
  };
  const ps = periodos(f.admissao, desligamento, regs.filter((r) => r.funcionario_id === f.id), desligamento);
  const mult = f.tipo_salario === "hora" ? f.jornada_semanal * 5 : 1;
  const saldoFgts = estimarSaldoFgts(f.admissao, desligamento, sal.map((x) => ({ vigencia: x.vigencia, valor: x.valor * mult })), fgtsFolhas);
  return { f, func, ferias: feriasVencidasNaSaida(ps, desligamento), saldoFgts };
}

const dataValida = (s: string | undefined) => (/^\d{4}-\d{2}-\d{2}$/.test(s ?? "") ? s! : "");
const valorBR = (n: number) => (n ? n.toFixed(2).replace(".", ",") : "");

async function sugestoesRescisao(env: Env, emp: db.Empresa, f: db.Funcionario, func: FuncionarioRescisao, desligamento: string) {
  const comp = desligamento.slice(0, 7);
  const ano = Number(comp.slice(0, 4));
  const de = `${ano - 1}${comp.slice(4)}`;
  const [m, primeiras, folhas, regsFerias] = await Promise.all([
    db.mediaVariaveis(env, emp.id, f.id, de, mesAnterior(comp)),
    db.primeiraParcelaPaga(env, emp.id, ano),
    db.listarFolhas(env, emp.id),
    db.feriasDaEmpresa(env, emp.id),
  ]);
  const adiant13Ferias = adiantamento13DasFerias(regsFerias, ano).get(f.id) ?? 0;
  const salario = func.tipo_salario === "hora" ? func.salario * func.jornada_semanal * 5 : func.salario;
  const dia = Number(desligamento.slice(8));
  const adiant = f.adiantamento_pct > 0 && dia >= (emp.dia_adiantamento ?? 20) ? (salario * f.adiantamento_pct) / 100 : 0;
  const avisos: string[] = [];
  const folhaMes = folhas.find((x) => x.tipo === "mensal" && x.competencia === comp && x.situacao === "rascunho");
  if (folhaMes) {
    const lancs = (await db.lancamentosDaFolha(env, folhaMes.id)).get(f.id) ?? [];
    if (lancs.some((l) => ["he50", "he100", "noturnas", "comissoes", "provento"].includes(l.rubrica)))
      avisos.push("Há horas extras, comissões ou outros valores lançados na folha deste mês para este funcionário: some esses valores em “Horas extras, comissões e outros valores do mês”.");
  }
  const fechadaMes = folhas.find((x) => x.tipo === "mensal" && x.competencia === comp && x.situacao === "fechada");
  if (fechadaMes && (await db.itensDaFolhaFechada(env, fechadaMes.id)).some((i) => i.funcionario_id === f.id))
    avisos.push("A folha deste mês já foi fechada com este funcionário: o salário do mês já foi pago nela. Informe o líquido pago em “Outros descontos” para não pagar duas vezes.");
  if (folhas.some((x) => x.tipo === "13-2" && x.competencia.startsWith(String(ano)) && x.situacao === "fechada"))
    avisos.push("A 2ª parcela do 13º deste ano já foi paga: informe o total já pago de 13º no campo da 1ª parcela.");
  return {
    v: {
      media: m.meses ? valorBR(m.soma / m.meses) : "",
      adiantamento: valorBR(adiant),
      adiantamento13: valorBR((primeiras.get(f.id) ?? 0) + adiant13Ferias),
    },
    avisos,
  };
}

function lerRescisao(v: Record<string, string | undefined>, admissao: string): { dados?: DadosRescisao; erros?: Record<string, string> } {
  const erros: Record<string, string> = {};
  const desligamento = dataValida(v.desligamento);
  if (!desligamento) erros.desligamento = "Informe o último dia trabalhado.";
  else if (desligamento < admissao) erros.desligamento = "A data precisa ser depois da admissão.";
  const motivo = ehMotivo(v.motivo) ? v.motivo : null;
  if (!motivo) erros.motivo = "Escolha o motivo.";
  const val = (k: string) => {
    const n = numero(v[k]);
    if (n !== null && n !== undefined && (Number.isNaN(n) || n < 0)) erros[k] = "Valor inválido.";
    return Math.max(0, n ?? 0);
  };
  const saldo = (v.saldo_fgts ?? "").trim() ? val("saldo_fgts") : undefined;
  const dados = {
    motivo: motivo!,
    desligamento,
    aviso: (v.aviso as DadosRescisao["aviso"]) || undefined,
    media: val("media"),
    extrasMes: val("extras"),
    adiantamentoMes: val("adiantamento"),
    adiantamento13: val("adiantamento13"),
    saldoFgts: saldo,
    outrosDescontos: val("outros_desc"),
  };
  return Object.keys(erros).length ? { erros } : { dados };
}

app.get("/e/:id/funcionarios/:fid/rescisao", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const fid = c.req.param("fid");
  const salva = await db.rescisaoDoFuncionario(c.env, emp.id, fid);
  if (salva) {
    const s = JSON.parse(salva.calculo) as tr.RescisaoSalva;
    const f = await db.obterFuncionario(c.env, null, emp.id, fid);
    if (!f) return c.html(t.telaNaoEncontrado(u), 404);
    const d = s.calculo.dados;
    const v = { desligamento: d.desligamento, motivo: d.motivo, aviso: d.aviso, media: valorBR(d.media), extras: valorBR(d.extrasMes), adiantamento: valorBR(d.adiantamentoMes), adiantamento13: valorBR(d.adiantamento13), saldo_fgts: d.saldoFgts !== undefined ? valorBR(d.saldoFgts) || "0" : "", outros_desc: valorBR(d.outrosDescontos) };
    const ok = c.req.query("ok") === "salva" ? "Rescisão salva e desligamento registrado. Os prazos entraram nos pagamentos previstos e nos lembretes." : undefined;
    return c.html(tr.telaRescisao(u, emp, f, v, undefined, s.calculo, { ferias: s.ferias ?? [], salvo: true, aviso: ok }));
  }
  const f0 = await db.obterFuncionario(c.env, null, emp.id, fid);
  if (!f0) return c.html(t.telaNaoEncontrado(u), 404);
  const desligamento = f0.desligamento ?? hojeBR();
  const b = await baseRescisao(c.env, emp, fid, desligamento);
  if (!b) return c.html(t.telaNaoEncontrado(u), 404);
  const sug = await sugestoesRescisao(c.env, emp, b.f, b.func, desligamento);
  const v = { desligamento, motivo: ehMotivo(f0.motivo_desligamento) ? f0.motivo_desligamento : "sem-justa-causa", ...sug.v };
  return c.html(tr.telaRescisao(u, emp, b.f, v, undefined, null, { ferias: b.ferias, aviso: sug.avisos.join(" ") || undefined }));
});

app.post("/e/:id/funcionarios/:fid/rescisao", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const fid = c.req.param("fid");
  const v = await campos(c);
  const f0 = await db.obterFuncionario(c.env, null, emp.id, fid);
  if (!f0) return c.html(t.telaNaoEncontrado(u), 404);
  const lido = lerRescisao(v, f0.admissao);
  const b = await baseRescisao(c.env, emp, fid, lido.dados?.desligamento || f0.desligamento || hojeBR());
  if (!b) return c.html(t.telaNaoEncontrado(u), 404);
  if (!lido.dados) return c.html(tr.telaRescisao(u, emp, b.f, v, lido.erros, null, { ferias: b.ferias }), 400);
  let calc: CalculoRescisao;
  try {
    calc = calcularRescisaoApp(b.func, emp, lido.dados, b.ferias, b.saldoFgts);
  } catch (e) {
    return c.html(tr.telaRescisao(u, emp, b.f, v, { desligamento: (e as Error).message }, null, { ferias: b.ferias }), 400);
  }
  const vMostrar = { ...v, aviso: calc.dados.aviso ?? v.aviso };
  const existente = await db.rescisaoDoFuncionario(c.env, emp.id, fid);
  if (v.acao !== "salvar") return c.html(tr.telaRescisao(u, emp, b.f, vMostrar, undefined, calc, { ferias: b.ferias, salvo: !!existente }));
  const rid = await db.salvarRescisao(c.env, emp.id, fid, {
    desligamento: calc.dados.desligamento,
    motivo: calc.dados.motivo,
    pagamento: calc.pagamento,
    liquido: calc.resultado.liquido,
    calculo: { funcionario: b.func, calculo: calc, ferias: b.ferias } satisfies tr.RescisaoSalva,
  });
  await agendarRescisao(c.env, emp.id, rid, b.func.nome, calc.pagamento, calc.resultado.liquido, calc.guias);
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "desligar", entidade: "funcionário", entidade_id: fid, detalhe: `${b.func.nome}: rescisão ${existente ? "refeita" : "calculada"}, pagar até ${calc.pagamento}`, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/funcionarios/${fid}/rescisao?ok=salva`, 303);
});

app.get("/e/:id/funcionarios/:fid/rescisao/recibo", async (c) => {
  const emp = c.get("empresa");
  if (!db.permissoes(emp.papel).verSensivel) return negar(c);
  const r = await db.rescisaoDoFuncionario(c.env, emp.id, c.req.param("fid"));
  if (!r) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  return c.html(tr.telaReciboRescisao(emp, JSON.parse(r.calculo) as tr.RescisaoSalva));
});

// Sócios
app.get("/e/:id/socios", async (c) => {
  const emp = c.get("empresa");
  return c.html(t.telaSocios(c.get("usuario"), emp, await db.listarSocios(c.env, emp.id), { aviso: aviso(c) }));
});
app.post("/e/:id/socios", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const v = await campos(c);
  const r = validarSocio(v);
  const lista = () => db.listarSocios(c.env, emp.id);
  if (r.erros) return c.html(t.telaSocios(u, emp, await lista(), { v, erros: r.erros }), 400);
  try {
    const id = await db.criarSocio(c.env, await chaves(c.env.APP_CHAVE), emp.id, r.dados);
    await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "criar", entidade: "sócio", entidade_id: id, detalhe: r.dados.nome, ip_hash: c.get("ip") });
  } catch (e) {
    if (e instanceof db.CpfDuplicado) return c.html(t.telaSocios(u, emp, await lista(), { v, erros: { cpf: "Este CPF já está cadastrado como sócio." } }), 400);
    throw e;
  }
  return c.redirect(`/e/${emp.id}/socios?ok=socio`, 303);
});
app.post("/e/:id/socios/:sid", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const v = await campos(c);
  const pro = numero(v.pro_labore) ?? 0;
  const dep = numero(v.dependentes_ir) ?? 0;
  const saida = /^\d{4}-\d{2}-\d{2}$/.test(v.saida ?? "") ? v.saida! : null;
  if (pro < 0 || !Number.isInteger(dep) || dep < 0 || dep > 20) return c.redirect(`/e/${emp.id}/socios`, 303);
  await db.atualizarSocio(c.env, emp.id, c.req.param("sid"), { pro_labore: pro, dependentes_ir: dep, saida });
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "alterar", entidade: "sócio", entidade_id: c.req.param("sid"), ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/socios?ok=socio`, 303);
});

// Quem acessa (só o dono)
app.get("/e/:id/equipe", async (c) => {
  const emp = c.get("empresa");
  if (!db.permissoes(emp.papel).equipe) return negar(c);
  return c.html(t.telaEquipe(c.get("usuario"), emp, await db.equipe(c.env, emp.id)));
});
app.post("/e/:id/equipe", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).equipe) return negar(c);
  const v = await campos(c);
  const email = validarEmail(v.email);
  const papel = (PAPEIS as readonly string[]).includes(v.papel ?? "") ? (v.papel as db.Papel) : "contador";
  if (!email) return c.html(t.telaEquipe(u, emp, await db.equipe(c.env, emp.id), { erro: "Confira o e-mail." }), 400);
  const atual = await db.equipe(c.env, emp.id);
  const jaTem = atual.membros.some((m) => m.email === email) || atual.convites.some((x) => x.email === email);
  if (!jaTem && atual.membros.length + atual.convites.length >= db.recursos(emp).acessos)
    return c.html(t.telaEquipe(u, emp, atual, { erro: "Seu plano não permite mais acessos." }), 403);
  const r = await db.convidar(c.env, emp.id, email, papel, u.id);
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "acesso", entidade: "equipe", detalhe: `${email}: ${papel}`, ip_hash: c.get("ip") });
  const msg = r === "membro" ? `${email} já pode acessar a empresa.` : `Pronto. Quando ${email} entrar em app.calculoemdia.com.br com este e-mail, verá a empresa.`;
  return c.html(t.telaEquipe(u, emp, await db.equipe(c.env, emp.id), { aviso: msg }));
});
app.post("/e/:id/equipe/remover", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).equipe) return negar(c);
  const v = await campos(c);
  const ok = v.usuario && v.usuario !== u.id ? await db.removerMembro(c.env, emp.id, v.usuario) : false;
  if (ok) await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "acesso", entidade: "equipe", detalhe: "acesso removido", ip_hash: c.get("ip") });
  return c.html(t.telaEquipe(u, emp, await db.equipe(c.env, emp.id), ok ? { aviso: "Acesso removido." } : { erro: "Não foi possível remover este acesso." }));
});
app.post("/e/:id/equipe/cancelar", async (c) => {
  const emp = c.get("empresa");
  if (!db.permissoes(emp.papel).equipe) return negar(c);
  const v = await campos(c);
  if (v.convite) await db.cancelarConvite(c.env, emp.id, v.convite);
  return c.redirect(`/e/${emp.id}/equipe`, 303);
});

app.get("/e/:id/transicao-6x1", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).verSensivel) return negar(c);
  if (!db.recursos(emp).simulador6x1)
    return c.html(
      t.telaRecursoPlano(u, emp, "Transição da 6x1 na sua equipe", "Veja, funcionário por funcionário, quantas horas a equipe perde em dezembro de 2026 e em dezembro de 2027 e quanto custa cobrir com hora extra ou com contratação.", "negocio"),
    );
  return c.html(telaSimulador(u, emp, simularTransicao(emp, await db.funcionariosJornada(c.env, emp.id))));
});

app.get("/e/:id/historico", async (c) => {
  const emp = c.get("empresa");
  if (!db.permissoes(emp.papel).auditoria) return negar(c);
  if (!db.recursos(emp).historico)
    return c.html(t.telaRecursoPlano(c.get("usuario"), emp, "Histórico de acessos", "Veja quem entrou, consultou e alterou os dados da empresa, com data e hora.", "negocio"));
  return c.html(t.telaAuditoria(c.get("usuario"), emp, await db.auditoriaDaEmpresa(c.env, emp.id)));
});


// Folha do mês -----------------------------------------------------------------

/** Competência sugerida: o mês atual no horário de Brasília. */
const competenciaAtual = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);
const COMPETENCIA_MAX = "2026-12"; // tabelas de INSS e IRRF disponíveis

interface ItemSalvo {
  funcionario: FuncionarioFolha;
  entrada: unknown;
  resultado: ItemFolha["resultado"];
  dias: number;
  avisos: string[];
  documento?: DocumentoFolha;
}
interface ResumoSalvo {
  resumo: ResumoFolha;
  socios: { nome: string; recibo: DocumentoFolha }[];
}

/** Monta a folha: em rascunho, calcula com o cadastro de hoje; fechada, lê o que foi congelado. */
type Rescindido = { id: string; nome: string; liquido: number; pagamento: string };

async function montarFolha(env: Env, emp: db.Empresa, folha: db.Folha) {
  if (folha.situacao === "fechada") {
    const itens = (await db.itensDaFolhaFechada(env, folha.id)).map((i) => JSON.parse(i.resultado) as ItemSalvo);
    itens.sort((a, b) => a.funcionario.nome.localeCompare(b.funcionario.nome, "pt-BR"));
    const salvo = JSON.parse(folha.resumo ?? "null") as ResumoSalvo | null;
    return {
      linhas: itens.map((i) => ({ item: i as unknown as ItemFolha, lancs: [] })),
      resumo: salvo?.resumo ?? resumirFolha(emp, itens as unknown as ItemFolha[]),
      socios: salvo?.socios ?? [],
      rescindidos: [] as Rescindido[],
    };
  }
  if (folha.tipo === "13-1" || folha.tipo === "13-2") {
    const ano = Number(folha.competencia.slice(0, 4));
    const parcela = folha.tipo === "13-1" ? 1 : 2;
    const fimAno = `${ano}-12-31`;
    const [funcs, lancs, medias, primeiras, regsFerias] = await Promise.all([
      db.funcionariosDaCompetencia(env, emp.id, `${ano}-12`),
      db.lancamentosDaFolha(env, folha.id),
      db.variaveisDoAno(env, emp.id, ano),
      parcela === 2 ? db.primeiraParcelaPaga(env, emp.id, ano) : Promise.resolve(new Map<string, number>()),
      db.feriasDaEmpresa(env, emp.id),
    ]);
    const nasFerias = adiantamento13DasFerias(regsFerias, ano);
    // Quem foi desligado no ano recebe o 13º proporcional na rescisão.
    const linhas = funcs
      .filter((f) => !f.desligamento || f.desligamento > fimAno)
      .map((f) => {
        const l = lancs.get(f.id) ?? [];
        return {
          item: calcularItem13(f, l, parcela as 1 | 2, ano, { media: medias.get(f.id), primeiraPaga: primeiras.get(f.id), adiantadoNasFerias: nasFerias.get(f.id) }),
          lancs: l,
        };
      });
    return { linhas, resumo: resumirFolha(emp, linhas.map((x) => x.item)), socios: [] as { nome: string; recibo: DocumentoFolha }[], rescindidos: [] as Rescindido[] };
  }
  const [todos, lancs, socios, rescs, regsFerias] = await Promise.all([
    db.funcionariosDaCompetencia(env, emp.id, folha.competencia),
    folha.id ? db.lancamentosDaFolha(env, folha.id) : Promise.resolve(new Map<string, (Lancamento & { id: string })[]>()),
    db.listarSocios(env, emp.id),
    db.rescisoesDaEmpresa(env, emp.id, `${folha.competencia}-01`),
    db.feriasDaEmpresa(env, emp.id),
  ]);
  // Quem tem rescisão calculada com saída neste mês é pago no termo de rescisão, não na folha.
  const rescindidos = rescs.filter((r) => r.desligamento.startsWith(folha.competencia));
  const ids = new Set(rescindidos.map((r) => r.funcionario_id));
  const funcs = todos.filter((f) => !ids.has(f.id));
  const linhas = funcs.map((f) => {
    const l = lancs.get(f.id) ?? [];
    return { item: calcularItem(f, l, folha.competencia, feriasNaCompetencia(regsFerias, f.id, folha.competencia)), lancs: l };
  });
  const ativos = socios.filter((s) => !s.saida || s.saida >= `${folha.competencia}-01`).filter((s) => s.pro_labore > 0);
  const recibos = ativos.map((s) => ({ socio: s, recibo: reciboSocio(s, folha.competencia) }));
  return {
    linhas,
    resumo: resumirFolha(emp, linhas.map((x) => x.item), recibos),
    socios: recibos.map((r) => ({ nome: r.socio.nome, recibo: r.recibo })),
    rescindidos: rescindidos.map((r) => ({ id: r.funcionario_id, nome: r.nome, liquido: r.liquido, pagamento: r.pagamento })),
  };
}

// Pagamentos previstos: próximos 90 dias.
app.get("/e/:id/pagamentos", async (c) => {
  const emp = c.get("empresa");
  if (!db.permissoes(emp.papel).verSensivel) return negar(c);
  const por = c.req.query("por") === "mes" ? "mes" : "semana";
  const hoje = hojeBR();
  const ate = somarDiasISO(hoje, 90);
  const [lista, fer, feitos] = await Promise.all([db.listarFolhas(c.env, emp.id), dadosFerias(c.env, emp), db.pagamentosFeitos(c.env, emp.id)]);
  const achar = (tipo: string, comp: string) => lista.find((f) => f.tipo === tipo && f.competencia === comp);
  // Competências cujos pagamentos podem cair na janela: do mês anterior até o último mês da janela.
  const pedidos: { tipo: "mensal" | "13-1" | "13-2"; comp: string }[] = [];
  // Começa dois meses antes para mostrar também o que venceu nos últimos 30 dias sem ser marcado como pago.
  for (let m = mesAnterior(mesAnterior(hoje.slice(0, 7))); m <= ate.slice(0, 7); m = mesSeguinte(m)) {
    if (m < "2026-01") continue;
    pedidos.push({ tipo: "mensal", comp: m });
    if (m.endsWith("-11")) pedidos.push({ tipo: "13-1", comp: m });
    if (m.endsWith("-12")) pedidos.push({ tipo: "13-2", comp: m });
  }
  const previstas: FolhaPrevista[] = [];
  for (const { tipo, comp } of pedidos) {
    const existente = achar(tipo, comp);
    const folha = existente
      ? await db.obterFolha(c.env, emp.id, existente.id)
      : ({ id: "", empresa_id: emp.id, competencia: comp, tipo, situacao: "rascunho", versao_tabelas: "", fechada_em: null, fechada_por_email: null, resumo: null } as db.Folha);
    if (!folha) continue;
    const m = await montarFolha(c.env, emp, folha);
    previstas.push({
      tipo,
      competencia: comp,
      origem: existente ? (folha.situacao === "fechada" ? "calculado" : "em-aberto") : "estimado",
      href: existente ? `/e/${emp.id}/folha/${existente.id}` : undefined,
      regime: emp.regime,
      resumo: m.resumo,
      adiantamentos: tipo === "mensal" ? m.linhas.reduce((t, l) => t + Number((l.item.entrada as { adiantamento?: number }).adiantamento ?? 0), 0) : 0,
      proLaboreLiquido: m.socios.reduce((t, s) => t + (s.recibo.liquido ?? 0), 0),
      diaAdiantamento: emp.dia_adiantamento,
      dasMensal: emp.das_mensal,
      pagamentoSalario: emp.pagamento_salario,
    });
  }
  const pags: Pagamento[] = previstas.flatMap(pagamentosDaFolha);
  // Férias já registradas: o líquido do recibo na data de pagamento.
  for (const r of fer.regs) {
    if (!r.recibo) continue;
    const rec = JSON.parse(r.recibo) as { documento?: { liquido?: number }; entrada?: { pagamento?: string }; funcionario?: { nome?: string } };
    const data = r.gozo_inicio ? pagamentoDasFerias(r.gozo_inicio, rec.entrada?.pagamento) : rec.entrada?.pagamento;
    if (!data) continue;
    pags.push({ chave: `ferias:${r.id}`, data, descricao: `Férias de ${rec.funcionario?.nome ?? "funcionário"} (líquido)`, valor: rec.documento?.liquido ?? 0, categoria: "ferias", origem: "calculado", href: `/e/${emp.id}/ferias/${r.id}/recibo` });
    // IRRF das férias: tributado em separado no mês do pagamento; vence com a DCTFWeb desse mês (dia 20 seguinte).
    // O INSS e o FGTS das férias entram na folha do mês do gozo.
    const ir = irrfDasFerias(r);
    if (ir) {
      const [pa, pm] = ir.pagamento.slice(0, 7).split("-").map(Number);
      const seguinte = pm === 12 ? `${pa + 1}-01` : `${pa}-${String(pm + 1).padStart(2, "0")}`;
      pags.push({ chave: `irrf:ferias-${r.id}`, data: diaUtilAnterior(`${seguinte}-20`), descricao: `IRRF das férias · ${rec.funcionario?.nome ?? "funcionário"}`, valor: ir.valor, categoria: "encargos", origem: "calculado", href: `/e/${emp.id}/ferias/${r.id}/recibo` });
    }
  }
  // Rescisões calculadas: líquido no prazo do art. 477 e as guias próprias.
  for (const r of await db.rescisoesDaEmpresa(c.env, emp.id, somarDiasISO(hoje, -90))) {
    const calc = (JSON.parse(r.calculo) as tr.RescisaoSalva).calculo;
    const href = `/e/${emp.id}/funcionarios/${r.funcionario_id}/rescisao`;
    pags.push({ chave: `rescisao:${r.id}`, data: r.pagamento, descricao: `Rescisão de ${r.nome} (líquido)`, valor: r.liquido, categoria: "salarios", origem: "calculado", href });
    for (const g of calc.guias)
      pags.push({ chave: `${g.codigo}:resc-${r.id}`, data: g.vencimento, descricao: `${g.nome} · ${r.nome}`, valor: g.valor, categoria: "encargos", origem: "calculado", href, portal: g.portal });
  }
  // Férias que precisam ser programadas: estimativa bruta (salário × dias/30 × 4/3), sem data.
  const sal = new Map(fer.funcs.map((f) => [f.id, f.tipo_salario === "hora" ? f.salario * f.jornada_semanal * 5 : f.salario]));
  const pend = fer.linhas.filter((l) => l.principal && ["vencida", "atencao", "a-programar"].includes(l.principal.situacao));
  const feriasSemData = {
    funcionarios: pend.length,
    valor: pend.reduce((t, l) => t + ((sal.get(l.f.id) ?? 0) * l.principal!.saldo) / 30 * (4 / 3) * (l.principal!.situacao === "vencida" ? 2 : 1), 0),
  };
  return c.html(
    telaPagamentos(c.get("usuario"), emp, pags, {
      hoje,
      ate,
      por,
      feriasSemData,
      temDas: emp.regime === "simples" || emp.regime === "mei",
      usaTabelas2026: ate >= "2027-01-01",
      feitos,
      podeMarcar: db.permissoes(emp.papel).editarPessoas,
      podeAjustar: db.permissoes(emp.papel).empresa,
      aviso: ({ ajustes: "Ajustes salvos.", pago: "Pagamento marcado como pago.", desfeito: "Marcação desfeita." } as Record<string, string>)[c.req.query("ok") ?? ""],
    }),
  );
});

/** Volta para a tela de pagamentos (só caminhos dela, nunca um endereço de fora). */
const voltaPagamentos = (empId: string, volta: string | undefined, ok: string) => {
  const base = `/e/${empId}/pagamentos`;
  const mes = volta === `${base}?por=mes`;
  return `${base}?${mes ? "por=mes&" : ""}ok=${ok}`;
};

app.post("/e/:id/pagamentos/ajustes", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).empresa) return negar(c);
  const f = await campos(c);
  // "1.850" sem vírgula é mil oitocentos e cinquenta, não 1,85.
  const dasTexto = String(f.das_mensal ?? "").trim();
  const das = /^\d{1,3}(\.\d{3})+$/.test(dasTexto) ? Number(dasTexto.replace(/\./g, "")) : numero(dasTexto);
  const dia = Math.min(28, Math.max(1, Math.floor(numero(f.dia_adiantamento) ?? 20)));
  const pagamentoSalario = f.pagamento_salario === "mesmo-mes" ? "mesmo-mes" : "mes-seguinte";
  await db.salvarAjustesPagamentos(c.env, emp.id, das != null && das > 0 ? Math.round(das * 100) / 100 : null, dia, pagamentoSalario);
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "alterar", entidade: "previsão de pagamentos", detalhe: `DAS médio ${das ?? "—"}, adiantamento dia ${dia}, salários ${pagamentoSalario}`, ip_hash: c.get("ip") });
  return c.redirect(voltaPagamentos(emp.id, f.volta, "ajustes"), 303);
});

app.post("/e/:id/pagamentos/pago", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const f = await campos(c);
  const chave = String(f.chave ?? "");
  if (!/^[a-z0-9-]+(:[A-Za-z0-9_-]+){1,2}$/.test(chave)) return c.redirect(`/e/${emp.id}/pagamentos`, 303);
  if (f.acao === "desfazer") {
    await db.desmarcarPago(c.env, emp.id, chave);
    await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "alterar", entidade: "pagamento", detalhe: `desmarcado: ${chave}`, ip_hash: c.get("ip") });
    return c.redirect(voltaPagamentos(emp.id, f.volta, "desfeito"), 303);
  }
  const valor = numero(f.valor);
  await db.marcarPago(c.env, emp.id, chave, hojeBR(), valor, u.id);
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "alterar", entidade: "pagamento", detalhe: `pago: ${chave}`, ip_hash: c.get("ip") });
  return c.redirect(voltaPagamentos(emp.id, f.volta, "pago"), 303);
});

app.get("/e/:id/folha", async (c) => {
  const emp = c.get("empresa");
  return c.html(tf.telaFolhas(c.get("usuario"), emp, await db.listarFolhas(c.env, emp.id), competenciaAtual()));
});

app.post("/e/:id/folha", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).fecharFolha) return negar(c);
  const form = await campos(c);
  const tipo: TipoFolha = form.tipo === "13-1" || form.tipo === "13-2" ? form.tipo : "mensal";
  const mes = form.competencia ?? "";
  const comp = /^\d{4}-\d{2}$/.test(mes) ? competenciaDoTipo(tipo, Number(mes.slice(0, 4)), mes) : mes;
  const lista = () => db.listarFolhas(c.env, emp.id);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(comp)) return c.html(tf.telaFolhas(u, emp, await lista(), competenciaAtual(), "Escolha o mês da folha."), 400);
  if (comp > COMPETENCIA_MAX) return c.html(tf.telaFolhas(u, emp, await lista(), competenciaAtual(), "As tabelas de INSS e IRRF de 2027 ainda não foram publicadas. Por enquanto, a folha vai até dezembro de 2026."), 400);
  if (comp < "2026-01") return c.html(tf.telaFolhas(u, emp, await lista(), competenciaAtual(), "A folha usa as tabelas de 2026. Meses anteriores ainda não estão disponíveis."), 400);
  try {
    const id = await db.criarFolha(c.env, emp.id, comp, tipo);
    await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "criar", entidade: "folha", entidade_id: id, detalhe: `${comp} ${tipo}`, ip_hash: c.get("ip") });
    return c.redirect(`/e/${emp.id}/folha/${id}`, 303);
  } catch (e) {
    if (e instanceof db.FolhaExiste) return c.redirect(`/e/${emp.id}/folha/${e.id}`, 303);
    throw e;
  }
});

const AVISOS_FOLHA: Record<string, string> = {
  lancado: "Lançamentos salvos, folha recalculada e funcionário marcado como conferido.",
  conferido: "Funcionário marcado como conferido.",
  desmarcado: "Conferência desmarcada.",
  conferidos: "Funcionários restantes marcados como sem alteração.",
  fechada: "Folha fechada. Os holerites estão prontos para imprimir.",
  "ja-fechada": "Esta folha já estava fechada.",
};

app.get("/e/:id/folha/:fid", async (c) => {
  const emp = c.get("empresa");
  const folha = await db.obterFolha(c.env, emp.id, c.req.param("fid"));
  if (!folha) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  const m = await montarFolha(c.env, emp, folha);
  return c.html(
    tf.telaFolha(c.get("usuario"), emp, folha, m.linhas, m.resumo, {
      aviso: AVISOS_FOLHA[c.req.query("ok") ?? ""],
      aberto: c.req.query("f"),
      socios: m.socios.map((s) => ({ nome: s.nome, liquido: s.recibo.liquido })),
      guias: guiasDaFolha(folha.tipo, folha.competencia, emp.regime, m.resumo, salarioFamiliaDe(m.linhas), emp.pagamento_salario),
      podeExportar: db.permissoes(emp.papel).verSensivel,
      conferencia: await db.conferenciasDaFolha(c.env, folha.id),
      ver: c.req.query("ver"),
      rescindidos: m.rescindidos,
    }),
  );
});

app.get("/e/:id/folha/:fid/alteracoes", async (c) => {
  const emp = c.get("empresa");
  const folha = await db.obterFolha(c.env, emp.id, c.req.param("fid"));
  if (!folha) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  const [m, conf] = await Promise.all([montarFolha(c.env, emp, folha), db.conferenciasDaFolha(c.env, folha.id)]);
  return c.html(tf.telaAlteracoes(c.get("usuario"), emp, folha, m.linhas, conf));
});

const verValido = (v: string | undefined) => (v && /^[a-z-]{1,20}$/.test(v) ? `&ver=${v}` : "");

app.post("/e/:id/folha/:fid/conferir/:funcId", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).lancarFolha) return negar(c);
  const folha = await db.obterFolha(c.env, emp.id, c.req.param("fid"));
  if (!folha) return c.html(t.telaNaoEncontrado(u), 404);
  if (folha.situacao !== "rascunho") return c.redirect(`/e/${emp.id}/folha/${folha.id}?ok=ja-fechada`, 303);
  const funcId = c.req.param("funcId");
  const funcs = await db.funcionariosDaCompetencia(c.env, emp.id, folha.competencia);
  if (!funcs.some((x) => x.id === funcId)) return c.html(t.telaNaoEncontrado(u), 404);
  const v = await campos(c);
  const situacao = v.situacao === "sem-alteracao" || v.situacao === "lancado" ? v.situacao : null;
  await db.marcarConferido(c.env, folha.id, funcId, situacao, u.id);
  return c.redirect(`/e/${emp.id}/folha/${folha.id}?ok=${situacao ? "conferido" : "desmarcado"}${verValido(v.ver)}`, 303);
});

app.post("/e/:id/folha/:fid/conferir-restantes", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).lancarFolha) return negar(c);
  const folha = await db.obterFolha(c.env, emp.id, c.req.param("fid"));
  if (!folha) return c.html(t.telaNaoEncontrado(u), 404);
  if (folha.situacao !== "rascunho") return c.redirect(`/e/${emp.id}/folha/${folha.id}?ok=ja-fechada`, 303);
  const [m, conf] = await Promise.all([montarFolha(c.env, emp, folha), db.conferenciasDaFolha(c.env, folha.id)]);
  const restantes = m.linhas.filter((l) => !conf.has(l.item.funcionario.id) && !l.lancs.length);
  for (const l of restantes) await db.marcarConferido(c.env, folha.id, l.item.funcionario.id, "sem-alteracao", u.id);
  if (restantes.length)
    await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "alterar", entidade: "folha", entidade_id: folha.id, detalhe: `${folha.competencia}: ${restantes.length} sem alteração`, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/folha/${folha.id}?ok=conferidos`, 303);
});

/** Lê o formulário de lançamentos de um funcionário. */
function lerLancamentos(v: Campos): Lancamento[] {
  const out: Lancamento[] = [];
  const qtd = (r: Rubrica, max: number) => {
    const n = numero(v[r]);
    if (n !== null && n > 0) out.push({ rubrica: r, quantidade: Math.min(n, max) });
  };
  const val = (r: Rubrica) => {
    const n = numero(v[r]);
    if (n !== null && n > 0) out.push({ rubrica: r, valor: Math.min(n, 10_000_000) });
  };
  qtd("he50", 300);
  qtd("he100", 300);
  qtd("noturnas", 300);
  qtd("faltas", 30);
  qtd("dsr", 10);
  val("comissoes");
  // Adiantamento: aceita zero explícito (não houve adiantamento neste mês).
  const ad = numero(v.adiantamento);
  if (ad !== null && ad >= 0 && String(v.adiantamento ?? "").trim() !== "") out.push({ rubrica: "adiantamento", valor: ad });
  val("pensao");
  val("plano_saude");
  const pv = numero(v.provento_valor);
  if (pv !== null && pv > 0) out.push({ rubrica: "provento", descricao: String(v.provento_desc ?? "").trim().slice(0, 40) || "Outro provento", valor: pv, incide: v.provento_incide ? 1 : 0 });
  const dv = numero(v.desconto_valor);
  if (dv !== null && dv > 0) out.push({ rubrica: "desconto", descricao: String(v.desconto_desc ?? "").trim().slice(0, 40) || "Outro desconto", valor: dv });
  return out;
}

/** Lançamentos do 13º: média de variáveis e valor pago na 1ª parcela (aceitam zero explícito). */
function lerLancamentos13(v: Campos): Lancamento[] {
  const out: Lancamento[] = [];
  for (const r of ["media13", "primeira13"] as const) {
    const n = numero(v[r]);
    if (n !== null && n >= 0 && String(v[r] ?? "").trim() !== "") out.push({ rubrica: r, valor: Math.min(n, 10_000_000) });
  }
  return out;
}

app.post("/e/:id/folha/:fid/lancar/:funcId", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).lancarFolha) return negar(c);
  const folha = await db.obterFolha(c.env, emp.id, c.req.param("fid"));
  if (!folha) return c.html(t.telaNaoEncontrado(u), 404);
  if (folha.situacao !== "rascunho") return c.redirect(`/e/${emp.id}/folha/${folha.id}?ok=ja-fechada`, 303);
  const funcId = c.req.param("funcId");
  const funcs = await db.funcionariosDaCompetencia(c.env, emp.id, folha.competencia);
  const f = funcs.find((x) => x.id === funcId);
  if (!f) return c.html(t.telaNaoEncontrado(u), 404);
  const form = await campos(c);
  const lancs = folha.tipo === "mensal" ? lerLancamentos(form) : lerLancamentos13(form);
  await db.salvarLancamentos(c.env, folha.id, f.id, lancs);
  await db.marcarConferido(c.env, folha.id, f.id, lancs.length ? "lancado" : "sem-alteracao", u.id);
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "alterar", entidade: "folha", entidade_id: folha.id, detalhe: `${folha.competencia}: lançamentos de ${f.nome}`, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/folha/${folha.id}?ok=lancado&f=${f.id}#f-${f.id}`, 303);
});

app.post("/e/:id/folha/:fid/fechar", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).fecharFolha) return negar(c);
  const folha = await db.obterFolha(c.env, emp.id, c.req.param("fid"));
  if (!folha) return c.html(t.telaNaoEncontrado(u), 404);
  if (folha.situacao !== "rascunho") return c.redirect(`/e/${emp.id}/folha/${folha.id}?ok=ja-fechada`, 303);
  const m = await montarFolha(c.env, emp, folha);
  const itens = m.linhas.map(({ item }) => {
    const r = item.resultado;
    const congelado: ItemSalvo = { funcionario: item.funcionario, entrada: item.entrada, resultado: r, dias: item.dias, avisos: item.avisos, documento: item.documento };
    return {
      funcionario_id: item.funcionario.id,
      resultado: congelado,
      total_vencimentos: r.totalVencimentos,
      total_descontos: r.totalDescontos,
      liquido: r.liquido,
      base_inss: r.baseINSS,
      base_fgts: r.baseFGTS,
      base_irrf: r.baseIRRF,
      fgts: r.fgts,
      inss: r.inss,
      irrf: r.irrf,
      numero_controle: numeroControle(JSON.stringify([emp.cnpj, folha.competencia, folha.tipo, item.funcionario.id, r.linhas])),
    };
  });
  const ok = await db.fecharFolha(c.env, folha.id, u.id, itens, { resumo: m.resumo, socios: m.socios } satisfies ResumoSalvo);
  if (ok) {
    const { tituloFolha } = tf;
    await agendarGuias(c.env, emp.id, folha.id, tituloFolha(folha), guiasDaFolha(folha.tipo, folha.competencia, emp.regime, m.resumo, salarioFamiliaDe(m.linhas), emp.pagamento_salario));
  }
  if (ok)
    await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "fechar", entidade: "folha", entidade_id: folha.id, detalhe: `${folha.competencia}: ${itens.length} ${itens.length === 1 ? "holerite" : "holerites"}`, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/folha/${folha.id}?ok=${ok ? "fechada" : "ja-fechada"}`, 303);
});

app.post("/e/:id/folha/:fid/excluir", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).fecharFolha) return negar(c);
  const fid = c.req.param("fid");
  if (await db.excluirFolhaRascunho(c.env, emp.id, fid))
    await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "excluir", entidade: "folha", entidade_id: fid, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/folha`, 303);
});

const n2 = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

app.get("/e/:id/folha/:fid/holerites", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  const folha = await db.obterFolha(c.env, emp.id, c.req.param("fid"));
  if (!folha) return c.html(t.telaNaoEncontrado(u), 404);
  const m = await montarFolha(c.env, emp, folha);
  const so = c.req.query("f");
  const ref = `Referência: ${nomeCompetencia(folha.competencia)}`;
  const docs: tf.DocImpressao[] = m.linhas
    .filter(({ item }) => !so || item.funcionario.id === so)
    .map(({ item }) => {
      const r = item.resultado;
      const d = item.documento;
      if (d)
        return {
          titulo: d.titulo,
          referencia: folha.situacao === "fechada" ? d.referencia : `${d.referencia} (prévia)`,
          pessoa: { nome: item.funcionario.nome, cargo: item.funcionario.cargo, admissao: item.funcionario.admissao },
          linhas: d.linhas,
          totalVencimentos: d.totalVencimentos,
          totalDescontos: d.totalDescontos,
          liquido: d.liquido,
          bases: d.bases,
          declaracao: d.declaracao,
          controle: numeroControle(JSON.stringify([emp.cnpj, folha.competencia, folha.tipo, item.funcionario.id, d.linhas])),
        };
      return {
        titulo: "Recibo de pagamento de salário",
        referencia: folha.situacao === "fechada" ? ref : `${ref} (prévia)`,
        pessoa: { nome: item.funcionario.nome, cargo: item.funcionario.cargo, admissao: item.funcionario.admissao },
        linhas: r.linhas,
        totalVencimentos: r.totalVencimentos,
        totalDescontos: r.totalDescontos,
        liquido: r.liquido,
        bases: [
          { rotulo: "Salário-base", valor: n2(item.funcionario.tipo_salario === "hora" ? item.funcionario.salario * item.funcionario.jornada_semanal * 5 : item.funcionario.salario) },
          { rotulo: "Base INSS", valor: n2(r.baseINSS) },
          { rotulo: "Base FGTS", valor: n2(r.baseFGTS) },
          { rotulo: "FGTS do mês", valor: n2(r.fgts) },
          { rotulo: "Base IRRF", valor: n2(r.baseIRRF) },
          { rotulo: "Faixa IRRF", valor: r.faixaIRRF },
        ],
        declaracao: "Declaro ter recebido a importância líquida discriminada neste recibo.",
        controle: numeroControle(JSON.stringify([emp.cnpj, folha.competencia, item.funcionario.id, r.linhas])),
      };
    });
  if (!so)
    for (const s of m.socios)
      docs.push({
        titulo: s.recibo.titulo,
        referencia: s.recibo.referencia,
        pessoa: { nome: s.nome, cargo: "Sócio", rotulo: "Sócio" },
        linhas: s.recibo.linhas,
        totalVencimentos: s.recibo.totalVencimentos,
        totalDescontos: s.recibo.totalDescontos,
        liquido: s.recibo.liquido,
        bases: s.recibo.bases,
        declaracao: s.recibo.declaracao,
        controle: numeroControle(JSON.stringify([emp.cnpj, folha.competencia, s.nome, s.recibo.linhas])),
      });
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "exportar", entidade: "holerites", entidade_id: folha.id, detalhe: `${folha.competencia}${so ? " (1 funcionário)" : ""}`, ip_hash: c.get("ip") });
  const separadas = c.req.query("vias") === "separadas";
  const base = `/e/${emp.id}/folha/${folha.id}/holerites?${so ? `f=${so}` : "x=1"}`;
  return c.html(tf.telaHolerites(emp, folha.competencia, docs, separadas, base));
});

const salarioFamiliaDe = (linhas: { item: ItemFolha }[]) =>
  linhas.reduce((t, { item }) => t + (item.resultado.linhas.find((l) => l.codigo === "040")?.vencimento ?? 0), 0);

/** Planilha da folha para o contador (CSV com ; e vírgula decimal, abre direto no Excel). */
app.get("/e/:id/folha/:fid/planilha.csv", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).verSensivel) return negar(c);
  if (!db.recursos(emp).exportarFolha)
    return c.html(t.telaRecursoPlano(u, emp, "Planilha para o contador", "Baixe a folha do mês numa planilha com cada provento, desconto e encargo por funcionário, pronta para o contador lançar.", "profissional"));
  const folha = await db.obterFolha(c.env, emp.id, c.req.param("fid"));
  if (!folha) return c.html(t.telaNaoEncontrado(u), 404);
  const m = await montarFolha(c.env, emp, folha);
  const k = await chaves(c.env.APP_CHAVE);
  const cpfs = new Map<string, string>();
  for (const { item } of m.linhas) {
    const f = await db.obterFuncionario(c.env, k, emp.id, item.funcionario.id);
    if (f?.cpf) cpfs.set(f.id, f.cpf);
  }
  const colunas: [string, string][] = [
    ["001", "Salário"], ["005", "Periculosidade"], ["006", "Insalubridade"], ["010", "HE 50%"], ["011", "HE 100%"], ["015", "Adic. noturno"], ["020", "Comissões"], ["021", "DSR s/ variáveis"],
    ["040", "Salário-família"], ["050", "Férias"], ["051", "1/3 férias"], ["060", "13º 1ª parcela"], ["061", "13º integral"],
    ["101", "Faltas"], ["102", "DSR s/ faltas"], ["201", "INSS"], ["202", "IRRF"], ["210", "Vale-transporte"], ["211", "Adiantamento"], ["212", "Pensão"], ["213", "Plano de saúde"], ["215", "Adiant. 13º"],
  ];
  const n = (v: number | undefined) => (v ? v.toFixed(2).replace(".", ",") : "0,00");
  // Texto entre aspas; células que começam com = + - @ ganham apóstrofo para o Excel não executar fórmulas.
  const q = (s: string) => `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
  const linhas = [
    ["Nome", "CPF", "Cargo", "Admissão", "Dias/avos", ...colunas.map((x) => x[1]), "Outros proventos", "Outros descontos", "Total vencimentos", "Total descontos", "Líquido", "Base INSS", "Base FGTS", "FGTS", "Base IRRF"].map(q).join(";"),
  ];
  for (const { item } of m.linhas) {
    const r = item.resultado;
    const val = (cod: string) => r.linhas.filter((l) => l.codigo === cod).reduce((t, l) => t + (l.vencimento ?? l.desconto ?? 0), 0);
    const conhecidos = new Set(colunas.map((x) => x[0]));
    const outrosP = r.linhas.filter((l) => !conhecidos.has(l.codigo) && l.vencimento).reduce((t, l) => t + (l.vencimento ?? 0), 0);
    const outrosD = r.linhas.filter((l) => !conhecidos.has(l.codigo) && l.desconto).reduce((t, l) => t + (l.desconto ?? 0), 0);
    const f = item.funcionario;
    linhas.push(
      [
        q(f.nome), q(cpfs.get(f.id) ?? ""), q(f.cargo ?? ""), q(f.admissao.split("-").reverse().join("/")), String(item.dias),
        ...colunas.map((x) => n(val(x[0]))), n(outrosP), n(outrosD), n(r.totalVencimentos), n(r.totalDescontos), n(r.liquido), n(r.baseINSS), n(r.baseFGTS), n(r.fgts), n(r.baseIRRF),
      ].join(";"),
    );
  }
  for (const s of m.socios) {
    const val = (cod: string) => s.recibo.linhas.find((l) => l.codigo === cod)?.vencimento ?? s.recibo.linhas.find((l) => l.codigo === cod)?.desconto ?? 0;
    linhas.push([q(s.nome), q(""), q("Sócio (pró-labore)"), q(""), "", ...colunas.map((x) => n(x[0] === "001" ? val("001") : x[0] === "201" || x[0] === "202" ? val(x[0]) : 0)), "0,00", "0,00", n(s.recibo.totalVencimentos), n(s.recibo.totalDescontos), n(s.recibo.liquido), "", "", "", ""].join(";"));
  }
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "exportar", entidade: "planilha", entidade_id: folha.id, detalhe: `${folha.competencia} ${folha.tipo}`, ip_hash: c.get("ip") });
  const nome = `folha-${folha.competencia}${folha.tipo === "mensal" ? "" : `-${folha.tipo}`}.csv`;
  return new Response(`\uFEFF${linhas.join("\r\n")}\r\n`, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${nome}"`, "Cache-Control": "no-store" },
  });
});

// Férias -----------------------------------------------------------------------

const hojeBR = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

/** Funcionários ativos com períodos aquisitivos e o que já foi registrado. */
async function dadosFerias(env: Env, emp: db.Empresa) {
  const hoje = hojeBR();
  const [funcs, regs] = await Promise.all([db.funcionariosDaCompetencia(env, emp.id, hoje.slice(0, 7)), db.feriasDaEmpresa(env, emp.id)]);
  const ativos = funcs.filter((f) => !f.desligamento || f.desligamento > hoje);
  const linhas = ativos.map((f) => {
    const ps = periodos(f.admissao, hoje, regs.filter((r) => r.funcionario_id === f.id), f.desligamento);
    return { f, periodos: ps, principal: periodoPrincipal(ps) };
  });
  return { hoje, funcs, regs, linhas };
}

/** Férias registradas que ainda não terminaram, da mais próxima para a mais distante. */
function proximasFerias(x: Awaited<ReturnType<typeof dadosFerias>>) {
  const nomes = new Map(x.funcs.map((f) => [f.id, f.nome]));
  return x.regs
    .filter((r) => r.gozo_inicio && r.dias)
    .map((r) => {
      const entrada = r.recibo ? (JSON.parse(r.recibo) as { entrada?: { pagamento?: string } }).entrada : undefined;
      return { id: r.id, nome: nomes.get(r.funcionario_id) ?? "Ex-funcionário", inicio: r.gozo_inicio!, fim: somarDiasISO(r.gozo_inicio!, r.dias! - 1), pagamento: pagamentoDasFerias(r.gozo_inicio!, entrada?.pagamento) };
    })
    .filter((r) => r.fim >= x.hoje)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
}

app.get("/e/:id/ferias", async (c) => {
  const emp = c.get("empresa");
  const { hoje, funcs, regs, linhas } = await dadosFerias(c.env, emp);
  const nomes = new Map(funcs.map((f) => [f.id, f.nome]));
  const registros = regs.map((r) => {
    const doc = r.recibo ? (JSON.parse(r.recibo) as { documento: DocumentoFolha }).documento : null;
    const entrada = r.recibo ? (JSON.parse(r.recibo) as { entrada?: { pagamento?: string } }).entrada : undefined;
    return { id: r.id, nome: nomes.get(r.funcionario_id) ?? "Ex-funcionário", gozo_inicio: r.gozo_inicio, dias: r.dias, abono_dias: r.abono_dias, liquido: doc?.liquido ?? 0, pagamento: r.gozo_inicio ? pagamentoDasFerias(r.gozo_inicio, entrada?.pagamento) : null, aviso_em: r.aviso_em, ciencia_em: r.ciencia_em };
  });
  const aviso = c.req.query("ok") === "ciencia" ? "Ciência registrada." : c.req.query("ok") === "registrada" ? "Férias registradas. Elas aparecem em Programadas, com a data de pagamento e o recibo." : undefined;
  return c.html(tfe.telaFerias(c.get("usuario"), emp, linhas, registros, hoje, aviso));
});

async function formFerias(c: Context<{ Bindings: Env; Variables: Vars }, any>, v: Record<string, string | undefined>) {
  const emp = c.get("empresa");
  const { hoje, linhas } = await dadosFerias(c.env, emp);
  const linha = linhas.find((l) => l.f.id === c.req.query("f"));
  if (!linha) return null;
  const abertos = linha.periodos.filter((p) => p.saldo > 0 && p.fim < hoje);
  return { emp, linha, abertos, hoje };
}

app.get("/e/:id/ferias/novo", async (c) => {
  const emp = c.get("empresa");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const x = await formFerias(c, {});
  if (!x || !x.abertos.length) return c.redirect(`/e/${emp.id}/ferias`, 303);
  const p = x.abertos[0];
  const ate = x.hoje.slice(0, 7);
  const de = `${Number(ate.slice(0, 4)) - 1}${ate.slice(4)}`;
  const m = await db.mediaVariaveis(c.env, emp.id, x.linha.f.id, de, ate);
  const inicio = [x.hoje, somarDiasISO(p.fim, 1)].sort()[1];
  const v = { aquisitivo: p.inicio, inicio, dias: String(Math.min(30, p.saldo)), pagamento: pagamentoFerias(inicio), aviso: x.hoje, media: m.meses ? String((m.soma / m.meses).toFixed(2)).replace(".", ",") : "" };
  return c.html(tfe.telaNovaFerias(c.get("usuario"), emp, x.linha.f, x.abertos, v, undefined));
});

app.post("/e/:id/ferias/novo", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const v = await campos(c);
  const x = await formFerias(c, v);
  if (!x || !x.abertos.length) return c.redirect(`/e/${emp.id}/ferias`, 303);
  const periodo = x.abertos.find((p) => p.inicio === v.aquisitivo) ?? x.abertos[0];
  const f = x.linha.f;
  const erros: Record<string, string> = {};
  const inicio = /^\d{4}-\d{2}-\d{2}$/.test(v.inicio ?? "") ? v.inicio! : "";
  if (!inicio) erros.inicio = "Informe o início das férias.";
  // A data só é a digitada quando a pessoa mexeu no campo; senão, sai da regra a partir do início (evita data velha
  // quando o início muda depois de a data ter sido preenchida).
  const manual = v.pagamento_auto === "0" && /^\d{4}-\d{2}-\d{2}$/.test(v.pagamento ?? "");
  const pagamento = manual ? v.pagamento! : inicio ? pagamentoFerias(inicio) : "";
  if (manual && inicio && pagamento < somarDiasISO(inicio, -30))
    erros.pagamento = `A data de pagamento está a mais de 30 dias do início das férias. O prazo é até 2 dias antes do início (CLT, art. 145): para começar em ${inicio.split("-").reverse().join("/")}, pague até ${pagamentoFerias(inicio).split("-").reverse().join("/")}.`;
  v.pagamento = pagamento;
  v.pagamento_auto = manual ? "0" : "1";
  const pedido = {
    aquisitivoInicio: periodo.inicio,
    inicioGozo: inicio,
    dias: Math.floor(numero(v.dias) ?? 0),
    vender: !!v.vender,
    adiantar13: !!v.adiantar13,
    pagamento,
    salario: f.tipo_salario === "hora" ? f.salario * f.jornada_semanal * 5 : f.salario,
    media: Math.max(0, numero(v.media) ?? 0),
    dependentesIR: f.dependentes_ir,
    avisoEm: /^\d{4}-\d{2}-\d{2}$/.test(v.aviso ?? "") ? v.aviso! : undefined,
  };
  const ano = Number(inicio.slice(0, 4)) || Number(x.hoje.slice(0, 4));
  const locais = await feriadosDaEmpresa(emp, [ano, ano + 1]);
  const conf = inicio ? conferirPedido(pedido, periodo, f.escala, locais) : { erros: {}, avisos: [] };
  Object.assign(erros, conf.erros);
  if (Object.keys(erros).length) return c.html(tfe.telaNovaFerias(u, emp, f, x.abertos, v, erros), 400);
  const doc = documentoFerias(pedido);
  if (v.acao !== "salvar") return c.html(tfe.telaNovaFerias(u, emp, f, x.abertos, v, undefined, { doc, avisos: conf.avisos }));
  const id = await db.registrarFerias(c.env, {
    funcionario_id: f.id,
    aquisitivo_inicio: periodo.inicio,
    aquisitivo_fim: periodo.fim,
    gozo_inicio: inicio,
    dias: pedido.dias,
    abono_dias: pedido.vender ? 10 : 0,
    adianta_13: pedido.adiantar13 ? 1 : 0,
    recibo: { documento: doc, entrada: pedido, funcionario: { nome: f.nome, cargo: f.cargo, admissao: f.admissao } },
    aviso_em: pedido.avisoEm ?? null,
  });
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "criar", entidade: "férias", entidade_id: id, detalhe: `${f.nome}: ${inicio}, ${pedido.dias} dias`, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/ferias?ok=registrada`, 303);
});

app.get("/e/:id/ferias/:rid/recibo", async (c) => {
  const emp = c.get("empresa");
  const regs = await db.feriasDaEmpresa(c.env, emp.id);
  const r = regs.find((x) => x.id === c.req.param("rid"));
  if (!r?.recibo) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  const salvo = JSON.parse(r.recibo) as { documento: DocumentoFolha; funcionario: { nome: string; cargo: string | null; admissao: string } };
  const d = salvo.documento;
  const doc: tf.DocImpressao = {
    titulo: d.titulo,
    referencia: d.referencia,
    pessoa: salvo.funcionario,
    linhas: d.linhas,
    totalVencimentos: d.totalVencimentos,
    totalDescontos: d.totalDescontos,
    liquido: d.liquido,
    bases: d.bases,
    declaracao: d.declaracao,
    controle: numeroControle(JSON.stringify([emp.cnpj, r.id, d.linhas])),
  };
  const separadas = c.req.query("vias") === "separadas";
  return c.html(tf.telaHolerites(emp, (r.gozo_inicio ?? "").slice(0, 7), [doc], separadas, `/e/${emp.id}/ferias/${r.id}/recibo?x=1`));
});

app.get("/e/:id/ferias/:rid/aviso", async (c) => {
  const emp = c.get("empresa");
  const regs = await db.feriasDaEmpresa(c.env, emp.id);
  const r = regs.find((x) => x.id === c.req.param("rid"));
  if (!r?.gozo_inicio || !r.dias) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  const salvo = r.recibo ? (JSON.parse(r.recibo) as { entrada?: { pagamento?: string }; funcionario?: { nome: string; cargo: string | null } }) : {};
  return c.html(
    tfe.telaAvisoFerias(
      emp,
      {
        nome: salvo.funcionario?.nome ?? "Funcionário",
        cargo: salvo.funcionario?.cargo ?? null,
        aquisitivo_inicio: r.aquisitivo_inicio,
        aquisitivo_fim: r.aquisitivo_fim,
        gozo_inicio: r.gozo_inicio,
        dias: r.dias,
        abono_dias: r.abono_dias,
        pagamento: pagamentoDasFerias(r.gozo_inicio, salvo.entrada?.pagamento),
        aviso_em: r.aviso_em,
        ciencia_em: r.ciencia_em,
      },
      emp.municipio ? `${emp.municipio}${emp.uf ? `/${emp.uf}` : ""}` : "",
    ),
  );
});

app.post("/e/:id/ferias/:rid/ciencia", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const v = await campos(c);
  const rid = c.req.param("rid");
  const data = /^\d{4}-\d{2}-\d{2}$/.test(v.data ?? "") && v.data! <= hojeBR() ? v.data! : null;
  if (data && (await db.registrarCienciaFerias(c.env, emp.id, rid, data)))
    await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "editar", entidade: "férias", entidade_id: rid, detalhe: `ciência em ${data}`, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/ferias?ok=ciencia#programadas`, 303);
});

app.post("/e/:id/ferias/:rid/excluir", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const rid = c.req.param("rid");
  if (await db.excluirFerias(c.env, emp.id, rid))
    await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "excluir", entidade: "férias", entidade_id: rid, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/ferias`, 303);
});

// Escalas e ponto ------------------------------------------------------------------

const compValida = (c: string | undefined) => (c && /^\d{4}-(0[1-9]|1[0-2])$/.test(c) ? c : competenciaAtual());
const ativosEm = <T extends { admissao: string; desligamento: string | null }>(lista: T[], comp: string) =>
  lista.filter((f) => f.admissao <= `${comp}-31` && (!f.desligamento || f.desligamento >= `${comp}-01`));

/** Valores do formulário a partir de uma escala salva. */
function valoresEscala(e: escalas.Escala, equipe: { id: string; escala_id: string | null }[]): Record<string, string> {
  const c = e.config;
  const v: Record<string, string> = { nome: e.nome, modo: c.modo, entrada: c.horario.entrada, saida: c.horario.saida, intervalo: String(c.horario.intervalo) };
  for (const d of c.folgas) v[`folga${d}`] = "1";
  if (c.horarioSabado) Object.assign(v, { sab_entrada: c.horarioSabado.entrada, sab_saida: c.horarioSabado.saida, sab_intervalo: String(c.horarioSabado.intervalo) });
  if (c.trabalhaFeriados) v.trabalhaFeriados = "1";
  if (c.inicio12x36) v.inicio12x36 = c.inicio12x36;
  v.equipe = equipe.filter((f) => f.escala_id === e.id).map((f) => f.id).join(",");
  return v;
}

app.get("/e/:id/escalas", async (c) => {
  const emp = c.get("empresa");
  const comp = competenciaAtual();
  const [lista, equipe] = await Promise.all([escalas.listarEscalas(c.env, emp.id), escalas.equipeDasEscalas(c.env, emp.id)]);
  const comR = lista.map((e) => ({ ...e, r: montarEscala({ ...e.config, competencia: comp, acordo42h: !!emp.acordo_42h }) }));
  const aviso = c.req.query("ok") === "salva" ? "Escala salva." : undefined;
  return c.html(te.telaEscalas(c.get("usuario"), emp, comR, ativosEm(equipe, comp), comp, aviso));
});

async function formEscalaPost(c: Context<{ Bindings: Env; Variables: Vars }, any>, id: string | null) {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const body = await c.req.parseBody({ all: true });
  const v: Campos = {};
  for (const [k, x] of Object.entries(body)) if (typeof x === "string") v[k] = x;
  const equipeSel = ([] as unknown[]).concat(body.equipe ?? []).filter((x): x is string => typeof x === "string");
  v.equipe = equipeSel.join(",");
  const equipe = ativosEm(await escalas.equipeDasEscalas(c.env, emp.id), competenciaAtual());
  const r = escalas.validarEscala(v, !!emp.acordo_42h);
  if (r.erros) return c.html(te.telaFormEscala(u, emp, equipe, { id: id ?? undefined, v, erros: r.erros }), 400);
  const validos = equipeSel.filter((f) => equipe.some((x) => x.id === f));
  const eid = await escalas.salvarEscala(c.env, emp.id, id, r.dados!.nome, r.dados!.config, validos);
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: id ? "alterar" : "criar", entidade: "escala", entidade_id: eid, detalhe: r.dados!.nome, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/escalas?ok=salva`, 303);
}

app.get("/e/:id/escalas/nova", async (c) => {
  const emp = c.get("empresa");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const equipe = ativosEm(await escalas.equipeDasEscalas(c.env, emp.id), competenciaAtual());
  const v = { modo: "semanal", entrada: "08:00", saida: "17:00", intervalo: "60", folga0: "1", folga6: "1" };
  return c.html(te.telaFormEscala(c.get("usuario"), emp, equipe, { v }));
});
app.post("/e/:id/escalas/nova", (c) => formEscalaPost(c, null));

app.get("/e/:id/escalas/imprimir", async (c) => {
  const emp = c.get("empresa");
  const comp = compValida(c.req.query("c"));
  const [lista, equipe] = await Promise.all([escalas.listarEscalas(c.env, emp.id), escalas.equipeDasEscalas(c.env, emp.id)]);
  const ativos = ativosEm(equipe, comp);
  const grupos = lista
    .map((e) => ({ escala: e, r: montarEscala({ ...e.config, competencia: comp, acordo42h: !!emp.acordo_42h }), membros: ativos.filter((f) => f.escala_id === e.id) }))
    .filter((g) => g.membros.length);
  return c.html(te.telaImprimirEscala(emp, comp, grupos));
});

app.get("/e/:id/ponto", async (c) => {
  const emp = c.get("empresa");
  const comp = compValida(c.req.query("c"));
  const [lista, equipe] = await Promise.all([escalas.listarEscalas(c.env, emp.id), escalas.equipeDasEscalas(c.env, emp.id)]);
  const so = c.req.query("f");
  const itens = ativosEm(equipe, comp)
    .filter((f) => !so || f.id === so)
    .map((f) => {
      const e = lista.find((x) => x.id === f.escala_id) ?? null;
      return { membro: f, escala: e, r: e ? montarEscala({ ...e.config, competencia: comp, acordo42h: !!emp.acordo_42h }) : null };
    });
  return c.html(te.telaFolhasPonto(emp, comp, itens));
});

app.get("/e/:id/escalas/:eid", async (c) => {
  const emp = c.get("empresa");
  const [lista, equipe] = await Promise.all([escalas.listarEscalas(c.env, emp.id), escalas.equipeDasEscalas(c.env, emp.id)]);
  const e = lista.find((x) => x.id === c.req.param("eid"));
  if (!e) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  const previa = montarEscala({ ...e.config, competencia: competenciaAtual(), acordo42h: !!emp.acordo_42h });
  return c.html(te.telaFormEscala(c.get("usuario"), emp, ativosEm(equipe, competenciaAtual()), { id: e.id, v: valoresEscala(e, equipe), previa }));
});
app.post("/e/:id/escalas/:eid", (c) => formEscalaPost(c, c.req.param("eid")));
app.post("/e/:id/escalas/:eid/excluir", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  const eid = c.req.param("eid");
  await escalas.excluirEscala(c.env, emp.id, eid);
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "excluir", entidade: "escala", entidade_id: eid, ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/escalas`, 303);
});

app.get("/e/:id/dados/exportar", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (emp.papel !== "dono") return negar(c);
  const dados = await db.exportarEmpresa(c.env, await chaves(c.env.APP_CHAVE), emp.id);
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "exportar", entidade: "todos os dados", ip_hash: c.get("ip") });
  return new Response(JSON.stringify(dados, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="calculoemdia-${emp.cnpj}-${hojeBR()}.json"`, "Cache-Control": "no-store" },
  });
});

app.post("/e/:id/dados/excluir", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (emp.papel !== "dono") return negar(c);
  const cnpj = String((await campos(c)).cnpj ?? "").replace(/\D/g, "");
  const v = { ...emp } as unknown as Record<string, string>;
  if (cnpj !== emp.cnpj) return c.html(t.telaFormEmpresa(u, v, undefined, formEmpresa(emp.id, true, "O CNPJ digitado não confere.")), 400);
  if (emp.situacao === "ativa" || emp.situacao === "atrasada")
    return c.html(t.telaFormEmpresa(u, v, undefined, formEmpresa(emp.id, true, "Cancele a assinatura em Plano antes de excluir a empresa.")), 400);
  const n = await db.excluirEmpresa(c.env, emp.id);
  await auditar(c.env, { usuario_id: u.id, acao: "excluir", entidade: "empresa", entidade_id: emp.id, detalhe: `${emp.razao_social} (${n} funcionários)`, ip_hash: c.get("ip") });
  return c.redirect("/empresas", 303);
});

// Plano e assinatura ---------------------------------------------------------------------

app.get("/e/:id/plano", async (c) => {
  const emp = c.get("empresa");
  const avisos: Record<string, string> = {
    "sem-teste": "Empresa cadastrada. Este CNPJ já usou o teste grátis, então é preciso escolher um plano para começar a lançar.",
    trocado: "Plano alterado. As próximas cobranças já saem com o novo valor.",
    cancelado: "Assinatura cancelada. Não haverá novas cobranças.",
  };
  return c.html(tp.telaPlano(c.get("usuario"), emp, await db.contarAtivos(c.env, emp.id), { dono: emp.papel === "dono", aviso: avisos[c.req.query("ok") ?? ""] }));
});

app.post("/e/:id/plano/assinar", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (emp.papel !== "dono") return negar(c);
  const plano = String((await campos(c)).plano ?? "");
  const ativos = await db.contarAtivos(c.env, emp.id);
  if (!ehPlanoPago(plano) || ativos > db.PLANOS[plano].limite) return c.redirect(`/e/${emp.id}/plano`, 303);
  try {
    const r = await assinar(c.env as EnvCobranca, emp, plano, u.email, ativos);
    await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: r.trocou ? "editar" : "criar", entidade: "assinatura", detalhe: `${r.trocou ? "troca para" : "assinatura"} ${plano}`, ip_hash: c.get("ip") });
    if (r.trocou && (emp.situacao === "ativa" || emp.situacao === "atrasada")) return c.redirect(`/e/${emp.id}/plano?ok=trocado`, 303);
    return c.redirect(r.link ?? `/e/${emp.id}/plano`, 303);
  } catch (e) {
    console.error("assinar", e);
    return c.html(tp.telaPlano(u, emp, ativos, { dono: true, erro: e instanceof ErroCobranca ? "Não conseguimos abrir o pagamento agora. Tente de novo em instantes ou fale conosco." : "Erro inesperado." }), 502);
  }
});

// Fatura em aberto (pagar, ou trocar o cartão pagando a próxima com outro cartão).
app.post("/e/:id/plano/fatura", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (emp.papel !== "dono" || !emp.asaas_assinatura) return negar(c);
  try {
    const link = await linkDaFatura(c.env as EnvCobranca, emp.asaas_assinatura);
    if (link) return c.redirect(link, 303);
  } catch (e) {
    console.error("fatura", e);
  }
  return c.html(tp.telaPlano(u, emp, await db.contarAtivos(c.env, emp.id), { dono: true, erro: "Não encontramos uma fatura em aberto agora. Fale conosco se precisar." }), 502);
});

app.post("/e/:id/plano/cancelar", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (emp.papel !== "dono" || !emp.asaas_assinatura) return negar(c);
  if ((await campos(c)).confirmo !== "sim") return c.redirect(`/e/${emp.id}/plano`, 303);
  try {
    await cancelar(c.env as EnvCobranca, emp.id, emp.asaas_assinatura);
    await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "excluir", entidade: "assinatura", detalhe: "cancelamento", ip_hash: c.get("ip") });
    return c.redirect(`/e/${emp.id}/plano?ok=cancelado`, 303);
  } catch (e) {
    console.error("cancelar", e);
    return c.html(tp.telaPlano(u, emp, await db.contarAtivos(c.env, emp.id), { dono: true, erro: "Não conseguimos cancelar agora. Tente de novo em instantes ou fale conosco." }), 502);
  }
});

// Fale conosco (cliente) ---------------------------------------------------------------

const avisarAdmins = async (env: Env, assunto: string, de: string, texto: string, conversaId: string) => {
  const para = await adm.emailsAdmins(env);
  const esc = (x: string) => x.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
  await enviarEmail(env, para, `Nova mensagem: ${assunto}`, `${de} escreveu:\n\n${texto}\n\nhttps://app.calculoemdia.com.br/admin/mensagens/${conversaId}`,
    `<p><strong>${esc(de)}</strong> escreveu:</p><blockquote style="border-left:3px solid #ffe27a;padding-left:.8rem;white-space:pre-wrap">${esc(texto)}</blockquote><p><a href="https://app.calculoemdia.com.br/admin/mensagens/${conversaId}">Responder no painel</a></p>`);
};

app.get("/ajuda", async (c) => {
  const u = c.get("usuario");
  return c.html(telaAjuda(u, await db.empresasDoUsuario(c.env, u.id), c.env.WHATSAPP));
});

app.get("/mensagens", async (c) => {
  const u = c.get("usuario");
  return c.html(ta.telaMinhasMensagens(u, await adm.conversasDoUsuario(c.env, u.id), c.env.WHATSAPP));
});

app.get("/mensagens/nova", async (c) => {
  const u = c.get("usuario");
  const emps = (await db.empresasDoUsuario(c.env, u.id)).map((e) => ({ id: e.id, nome: e.nome_fantasia || e.razao_social }));
  return c.html(ta.telaNovaMensagem(u, emps));
});

app.post("/mensagens/nova", async (c) => {
  const u = c.get("usuario");
  const v = await campos(c);
  const emps = await db.empresasDoUsuario(c.env, u.id);
  const assunto = String(v.assunto ?? "").trim().slice(0, 120);
  const texto = String(v.texto ?? "").trim().slice(0, 4000);
  if (assunto.length < 3 || texto.length < 3)
    return c.html(ta.telaNovaMensagem(u, emps.map((e) => ({ id: e.id, nome: e.nome_fantasia || e.razao_social })), "Escreva o assunto e a mensagem.", v), 400);
  const empresa = emps.find((e) => e.id === v.empresa)?.id ?? null;
  const id = await adm.novaConversa(c.env, u.id, empresa, assunto, texto, u.email);
  await avisarAdmins(c.env, assunto, u.email, texto, id);
  return c.redirect(`/mensagens/${id}`, 303);
});

async function conversaDoCliente(env: Env, u: Usuario, id: string) {
  const conv = await adm.obterConversa(env, id);
  return conv && conv.usuario_id === u.id ? conv : null;
}

app.get("/mensagens/:cid", async (c) => {
  const u = c.get("usuario");
  const conv = await conversaDoCliente(c.env, u, c.req.param("cid"));
  if (!conv) return c.html(t.telaNaoEncontrado(u), 404);
  await adm.marcarLida(c.env, conv.id, "cliente");
  return c.html(ta.telaConversa(u, conv, await adm.mensagensDa(c.env, conv.id), "cliente"));
});

app.post("/mensagens/:cid", async (c) => {
  const u = c.get("usuario");
  const conv = await conversaDoCliente(c.env, u, c.req.param("cid"));
  if (!conv || conv.comunicado) return c.html(t.telaNaoEncontrado(u), 404);
  const texto = String((await campos(c)).texto ?? "").trim().slice(0, 4000);
  if (texto) {
    await adm.responder(c.env, conv.id, "cliente", u.email, texto);
    await avisarAdmins(c.env, conv.assunto, u.email, texto, conv.id);
  }
  return c.redirect(`/mensagens/${conv.id}`, 303);
});

// Administração ------------------------------------------------------------------------

app.use("/admin/*", async (c, next) => {
  if (!(await adm.ehAdmin(c.env, c.get("usuario").email))) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  await next();
});
app.use("/admin", async (c, next) => {
  if (!(await adm.ehAdmin(c.env, c.get("usuario").email))) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  await next();
});

const auditarAdmin = (c: Context<{ Bindings: Env; Variables: Vars }, any>, acao: string, empresa: string | null, detalhe: string) =>
  auditar(c.env, { empresa_id: empresa, usuario_id: c.get("usuario").id, acao, entidade: "administração", detalhe, ip_hash: c.get("ip") });

app.get("/admin", async (c) => {
  const faturas = await ultimasFaturas(c.env as EnvCobranca).catch(() => null);
  return c.html(ta.telaAdmin(c.get("usuario"), await adm.clientes(c.env), hojeBR(), faturas));
});

app.get("/admin/e/:eid", async (c) => {
  const eid = c.req.param("eid");
  const cs = await adm.clientes(c.env);
  const cli = cs.find((x) => x.id === eid);
  if (!cli) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  const convs = (await adm.conversasAdmin(c.env, "todas")).filter((x) => x.empresa_id === eid);
  const avisos: Record<string, string> = { teste: "Teste estendido.", link: "Link de acesso enviado ao dono.", bloqueio: "Acesso atualizado." };
  return c.html(ta.telaAdminCliente(c.get("usuario"), cli, await adm.uso(c.env, eid), convs, avisos[c.req.query("ok") ?? ""]));
});

app.post("/admin/e/:eid/teste", async (c) => {
  const eid = c.req.param("eid");
  const dias = Number((await campos(c)).dias) === 14 ? 14 : 7;
  await adm.estenderTeste(c.env, eid, dias);
  await auditarAdmin(c, "alterar", eid, `teste estendido em ${dias} dias`);
  return c.redirect(`/admin/e/${eid}?ok=teste`, 303);
});

app.post("/admin/e/:eid/bloqueio", async (c) => {
  const eid = c.req.param("eid");
  const bloquear = (await campos(c)).bloquear === "1";
  await adm.definirBloqueio(c.env, eid, bloquear);
  await auditarAdmin(c, "alterar", eid, bloquear ? "acesso bloqueado" : "acesso desbloqueado");
  return c.redirect(`/admin/e/${eid}?ok=bloqueio`, 303);
});

app.post("/admin/e/:eid/link", async (c) => {
  const eid = c.req.param("eid");
  const cli = (await adm.clientes(c.env)).find((x) => x.id === eid);
  const email = cli?.donos?.split(", ")[0];
  if (email) {
    const r = await criarLink(c.env, email, new URL(c.req.url).origin, c.get("ip"));
    if ("link" in r) await enviarLink(c.env, email, r.link);
  }
  await auditarAdmin(c, "acesso", eid, "link de acesso reenviado ao dono");
  return c.redirect(`/admin/e/${eid}?ok=link`, 303);
});

app.get("/admin/mensagens", async (c) => {
  const todas = c.req.query("todas") === "1";
  return c.html(ta.telaAdminMensagens(c.get("usuario"), await adm.conversasAdmin(c.env, todas ? "todas" : "abertas"), todas ? "todas" : "abertas"));
});

app.get("/admin/mensagens/:cid", async (c) => {
  const conv = await adm.obterConversa(c.env, c.req.param("cid"));
  if (!conv) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  await adm.marcarLida(c.env, conv.id, "admin");
  return c.html(ta.telaConversa(c.get("usuario"), conv, await adm.mensagensDa(c.env, conv.id), "admin"));
});

app.post("/admin/mensagens/:cid", async (c) => {
  const u = c.get("usuario");
  const conv = await adm.obterConversa(c.env, c.req.param("cid"));
  if (!conv) return c.html(t.telaNaoEncontrado(u), 404);
  const texto = String((await campos(c)).texto ?? "").trim().slice(0, 4000);
  if (texto) {
    await adm.responder(c.env, conv.id, "admin", u.email, texto);
    const esc = (x: string) => x.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
    await enviarEmail(c.env, [conv.email], `Resposta: ${conv.assunto}`, `A equipe do Cálculo em Dia respondeu:\n\n${texto}\n\nhttps://app.calculoemdia.com.br/mensagens/${conv.id}`,
      `<p>A equipe do Cálculo em Dia respondeu sua mensagem <strong>${esc(conv.assunto)}</strong>:</p><blockquote style="border-left:3px solid #ffe27a;padding-left:.8rem;white-space:pre-wrap">${esc(texto)}</blockquote><p><a href="https://app.calculoemdia.com.br/mensagens/${conv.id}">Ver a conversa</a></p>`);
  }
  return c.redirect(`/admin/mensagens/${conv.id}`, 303);
});

app.post("/admin/mensagens/:cid/encerrar", async (c) => {
  await adm.encerrar(c.env, c.req.param("cid"));
  return c.redirect("/admin/mensagens", 303);
});

app.get("/admin/comunicado", (c) => c.html(ta.telaComunicado(c.get("usuario"))));
app.post("/admin/comunicado", async (c) => {
  const u = c.get("usuario");
  const v = await campos(c);
  const assunto = String(v.assunto ?? "").trim().slice(0, 120);
  const texto = String(v.texto ?? "").trim().slice(0, 4000);
  if (assunto.length < 3 || texto.length < 3) return c.html(ta.telaComunicado(u, "Escreva o assunto e a mensagem."), 400);
  const emails = await adm.comunicado(c.env, assunto, texto, u.email);
  if (v.email) {
    const esc = (x: string) => x.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
    for (const e of emails)
      await enviarEmail(c.env, [e], assunto, `${texto}\n\nhttps://app.calculoemdia.com.br/mensagens`, `<div style="white-space:pre-wrap">${esc(texto)}</div><p><a href="https://app.calculoemdia.com.br/mensagens">Abrir no Cálculo em Dia</a></p>`);
  }
  await auditarAdmin(c, "criar", null, `comunicado para ${emails.length} usuários`);
  return c.html(ta.telaComunicado(u, `Comunicado enviado para ${emails.length} ${emails.length === 1 ? "usuário" : "usuários"}.`));
});

app.get("/admin/lista", async (c) => c.html(ta.telaAdminLista(c.get("usuario"), await adm.listaEspera(c.env))));

app.notFound((c) => c.html(t.telaNaoEncontrado(c.get("usuario") ?? null), 404));
app.onError((e, c) => {
  console.error(e);
  return c.html(t.layout("Erro", html`<div class="centro"><h1>Algo deu errado</h1><p>Tente de novo em instantes.</p><a class="botao" href="/">Voltar ao início</a></div>`), 500);
});

export default {
  fetch: app.fetch,
  // Rotina diária às 8h de Brasília: lembretes de guias e de férias.
  async scheduled(_evento: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(rodarLembretes(env).then((r) => console.log("lembretes", JSON.stringify(r))));
    ctx.waitUntil(sincronizarValores(env as EnvCobranca).then((n) => console.log("valores atualizados no Asaas:", n)).catch((e) => console.error("sincronizar valores", e)));
    ctx.waitUntil(encerrarCanceladas(env).then((n) => n && console.log("assinaturas encerradas:", n)).catch((e) => console.error("encerrar canceladas", e)));
  },
};
