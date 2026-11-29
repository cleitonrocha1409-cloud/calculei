// Rotas do Cálculo em Dia Empresas (app.calculoemdia.com.br).
import { Hono } from "hono";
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
  enviarLink,
  ipHash,
  podeEntrar,
  usarLink,
  usuarioDaSessao,
} from "./acesso";
import { chaves } from "./cripto";
import * as db from "./dados";
import * as t from "./paginas";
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
  const id = await db.criarEmpresa(c.env, r.dados, u.id);
  await auditar(c.env, { empresa_id: id, usuario_id: u.id, acao: "criar", entidade: "empresa", entidade_id: id, ip_hash: c.get("ip") });
  return c.redirect(`/e/${id}?ok=empresa`, 303);
});

// Rotas de uma empresa: confere o acesso antes de tudo.
app.use("/e/:id/*", async (c, next) => {
  const emp = await db.empresaDoUsuario(c.env, c.req.param("id"), c.get("usuario").id);
  if (!emp) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  c.set("empresa", emp);
  await next();
});
app.use("/e/:id", async (c, next) => {
  const emp = await db.empresaDoUsuario(c.env, c.req.param("id"), c.get("usuario").id);
  if (!emp) return c.html(t.telaNaoEncontrado(c.get("usuario")), 404);
  c.set("empresa", emp);
  await next();
});

const AVISOS: Record<string, string> = {
  empresa: "Empresa cadastrada. Agora adicione os funcionários.",
  dados: "Dados da empresa salvos.",
  funcionario: "Funcionário cadastrado.",
  editado: "Dados salvos.",
  salario: "Novo salário registrado.",
  desligado: "Desligamento registrado.",
  reativado: "Funcionário reativado.",
  socio: "Sócio salvo.",
};
const aviso = (c: { req: { query: (k: string) => string | undefined } }) => AVISOS[c.req.query("ok") ?? ""];
const negar = (c: { get: (k: "usuario") => Usuario; html: (h: unknown, s: number) => Response }) => c.html(t.telaNaoEncontrado(c.get("usuario")), 403);

app.get("/e/:id", async (c) => {
  const emp = c.get("empresa");
  const [funcionarios, socios] = await Promise.all([db.listarFuncionarios(c.env, emp.id), db.listarSocios(c.env, emp.id)]);
  return c.html(t.telaEmpresa(c.get("usuario"), emp, funcionarios, socios, aviso(c)));
});

app.get("/e/:id/funcionarios", async (c) => {
  const emp = c.get("empresa");
  return c.html(t.telaDesligados(c.get("usuario"), emp, await db.listarFuncionarios(c.env, emp.id, true)));
});

// Dados da empresa
const formEmpresa = (id: string) => ({ acao: `/e/${id}/dados`, titulo: "Dados da empresa", voltar: [`/e/${id}`, "Voltar"] as [string, string] });
app.get("/e/:id/dados", (c) => {
  const emp = c.get("empresa");
  if (!db.permissoes(emp.papel).empresa) return negar(c);
  const v = { ...emp, rat: emp.rat ?? "", fap: emp.fap ?? "", terceiros: emp.terceiros ?? "" } as Record<string, string | number | null>;
  for (const k of ["rat", "fap", "terceiros"]) if (typeof v[k] === "number") v[k] = String(v[k]).replace(".", ",");
  return c.html(t.telaFormEmpresa(c.get("usuario"), v, undefined, formEmpresa(emp.id)));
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
  if ((await db.contarAtivos(c.env, emp.id)) >= db.PLANOS[emp.plano].limite) return c.html(t.telaLimitePlano(c.get("usuario"), emp));
  return c.html(t.telaFormFuncionario(c.get("usuario"), emp, {}, undefined, { acao: `/e/${emp.id}/funcionarios/novo`, novo: true, voltar: `/e/${emp.id}` }));
});

app.post("/e/:id/funcionarios/novo", async (c) => {
  const emp = c.get("empresa");
  const u = c.get("usuario");
  if (!db.permissoes(emp.papel).editarPessoas) return negar(c);
  if ((await db.contarAtivos(c.env, emp.id)) >= db.PLANOS[emp.plano].limite) return c.html(t.telaLimitePlano(u, emp));
  const f = await campos(c);
  const form = { acao: `/e/${emp.id}/funcionarios/novo`, novo: true, voltar: `/e/${emp.id}` };
  const r = validarFuncionario(f, true);
  if (r.erros) return c.html(t.telaFormFuncionario(u, emp, f, r.erros, form), 400);
  try {
    const id = await db.criarFuncionario(c.env, await chaves(c.env.APP_CHAVE), emp.id, r.dados, u.id);
    await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "criar", entidade: "funcionário", entidade_id: id, detalhe: r.dados.nome, ip_hash: c.get("ip") });
    return c.redirect(`/e/${emp.id}/funcionarios/${id}?ok=funcionario`, 303);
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
  return c.html(t.telaFuncionario(u, emp, f, await db.historicoSalarios(c.env, f.id), { aviso: aviso(c) }));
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
  if (r.erros) return c.html(t.telaFuncionario(u, emp, f, await db.historicoSalarios(c.env, f.id), { erros: r.erros, v }), 400);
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
  await db.desligar(c.env, emp.id, fid, null, null);
  await auditar(c.env, { empresa_id: emp.id, usuario_id: u.id, acao: "alterar", entidade: "funcionário", entidade_id: fid, detalhe: "reativado", ip_hash: c.get("ip") });
  return c.redirect(`/e/${emp.id}/funcionarios/${fid}?ok=reativado`, 303);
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

app.get("/e/:id/historico", async (c) => {
  const emp = c.get("empresa");
  if (!db.permissoes(emp.papel).auditoria) return negar(c);
  return c.html(t.telaAuditoria(c.get("usuario"), emp, await db.auditoriaDaEmpresa(c.env, emp.id)));
});

app.notFound((c) => c.html(t.telaNaoEncontrado(c.get("usuario") ?? null), 404));
app.onError((e, c) => {
  console.error(e);
  return c.html(t.layout("Erro", html`<div class="centro"><h1>Algo deu errado</h1><p>Tente de novo em instantes.</p><a class="botao" href="/">Voltar ao início</a></div>`), 500);
});

export default app;
