// Início da empresa (o que precisa de atenção) e lista de funcionários com busca e filtros.
import { html, raw } from "hono/html";
import { nomeCompetencia } from "../../src/lib/ui/documentos";
import type { Usuario } from "./acesso";
import { type Empresa, type FuncionarioLinha, PLANOS, permissoes } from "./dados";
import { dataBR, icone, layout, moeda, nomeEmpresa, primeirosPassos, tourEmpresa } from "./paginas";

export interface ProximaFerias {
  id: string;
  nome: string;
  inicio: string;
  fim: string;
  pagamento: string | null;
}

export interface ResumoInicio {
  hoje: string;
  ativos: number;
  em6x1: number;
  folhas: { id: string; competencia: string; tipo: string; situacao: string }[];
  ferias: { vencidas: number; atencao: number; aProgramar: number };
  proximas: ProximaFerias[];
  prog: { funcionarios: number; escalas: number; folhas: number; fechadas: number; membros: number };
  /** Rescisões a pagar (não marcadas como pagas) e desligados recentes sem rescisão calculada. */
  rescisoes?: { aPagar: { fid: string; nome: string; pagamento: string }[]; semCalculo: { fid: string; nome: string }[] };
}

const somarDias = (s: string, n: number) => new Date(new Date(`${s}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);

/** Último dia útil (segunda a sexta) até a data. */
const diaUtilAte = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

type Tom = "erro" | "alerta" | "normal";
interface Pendencia {
  tom: Tom;
  texto: ReturnType<typeof html> | string;
  href: string;
  acao: string;
}

function pendencias(emp: Empresa, r: ResumoInicio): Pendencia[] {
  const b = `/e/${emp.id}`;
  const out: Pendencia[] = [];
  const comp = r.hoje.slice(0, 7);
  const mes = Number(comp.slice(5));
  const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
  if (emp.regime === "mei" && r.ativos > 1)
    out.push({ tom: "erro", texto: `MEI com ${r.ativos} empregados ativos: a lei permite só um (LC 123/2006, art. 18-C). Fale com o contador sobre a mudança de regime`, href: `${b}/dados`, acao: "Ver dados da empresa" });
  for (const x of r.rescisoes?.aPagar ?? []) {
    const atrasada = x.pagamento < r.hoje;
    out.push({
      tom: atrasada || x.pagamento <= somarDias(r.hoje, 3) ? "erro" : "alerta",
      texto: atrasada ? `Rescisão de ${x.nome}: o prazo venceu em ${dataBR(x.pagamento)} (multa de um salário, CLT art. 477, § 8º)` : `Rescisão de ${x.nome}: pagar até ${dataBR(x.pagamento)}`,
      href: `${b}/funcionarios/${x.fid}/rescisao`,
      acao: "Ver rescisão",
    });
  }
  for (const x of r.rescisoes?.semCalculo ?? [])
    out.push({ tom: "alerta", texto: `${x.nome} foi desligado sem rescisão calculada`, href: `${b}/funcionarios/${x.fid}/rescisao`, acao: "Calcular rescisão" });
  if (r.ferias.vencidas)
    out.push({ tom: "erro", texto: html`${plural(r.ferias.vencidas, "funcionário com férias vencidas", "funcionários com férias vencidas")}: os dias fora do prazo são pagos em dobro`, href: `${b}/ferias`, acao: "Ver férias" });
  for (const f of r.proximas.filter((x) => x.pagamento && x.pagamento >= r.hoje && x.pagamento <= somar(r.hoje, 7)))
    out.push({ tom: "alerta", texto: html`Pagar as férias de <strong>${f.nome}</strong> até ${dataBR(f.pagamento)}`, href: `${b}/ferias/${f.id}/recibo`, acao: "Ver recibo" });
  if (r.ferias.atencao)
    out.push({ tom: "alerta", texto: `${plural(r.ferias.atencao, "funcionário precisa", "funcionários precisam")} começar as férias nos próximos 60 dias`, href: `${b}/ferias`, acao: "Programar" });
  if (r.ativos) {
    const folha = r.folhas.find((x) => x.competencia === comp && x.tipo === "mensal");
    if (!folha) out.push({ tom: "normal", texto: `Folha de ${nomeCompetencia(comp)} ainda não foi aberta`, href: `${b}/folha`, acao: "Abrir a folha" });
    else if (folha.situacao !== "fechada") out.push({ tom: "normal", texto: `Folha de ${nomeCompetencia(comp)} aberta: lance o variável e feche`, href: `${b}/folha/${folha.id}`, acao: "Continuar" });
    const decimo = mes === 11 ? { tipo: "13-1", texto: "1ª parcela do 13º", prazo: diaUtilAte(`${comp}-30`) } : mes === 12 ? { tipo: "13-2", texto: "2ª parcela do 13º", prazo: diaUtilAte(`${comp}-20`) } : null;
    if (decimo && !r.folhas.some((x) => x.tipo === decimo.tipo && x.competencia === comp && x.situacao === "fechada"))
      out.push({ tom: r.hoje > decimo.prazo ? "erro" : "alerta", texto: `${decimo.texto}: pagar até ${dataBR(decimo.prazo)}`, href: `${b}/folha`, acao: "Calcular" });
  }
  if (r.ferias.aProgramar)
    out.push({ tom: "normal", texto: `${plural(r.ferias.aProgramar, "funcionário já pode", "funcionários já podem")} tirar férias`, href: `${b}/ferias`, acao: "Ver férias" });
  return out;
}

function somar(iso: string, dias: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function telaInicio(u: Usuario, emp: Empresa, r: ResumoInicio, aviso?: string) {
  const p = permissoes(emp.papel);
  const plano = PLANOS[emp.plano] ?? PLANOS.teste;
  const b = `/e/${emp.id}`;
  const lista = pendencias(emp, r);
  const comp = r.hoje.slice(0, 7);
  const folha = r.folhas.find((x) => x.competencia === comp && x.tipo === "mensal");
  return layout(
    nomeEmpresa(emp),
    html`<h1>${nomeEmpresa(emp)}</h1>
${aviso ? html`<p class="aviso aviso--ok" role="status">${aviso}</p>` : ""}
${
  emp.situacao === "expirada" || emp.situacao === "cancelada"
    ? html`<p class="aviso">Seus dados estão guardados para consulta. <a href="${b}/plano">Escolha um plano</a> para continuar lançando.</p>`
    : emp.situacao === "atrasada"
      ? html`<p class="aviso aviso--erro">O último pagamento não foi aprovado. <a href="${b}/plano">Atualizar pagamento</a></p>`
      : ""
}
${!r.prog.fechadas && p.editarPessoas ? primeirosPassos(emp, r.prog) : ""}
<div class="inicio">
<section class="inicio__pend" aria-labelledby="pend-t"><h2 id="pend-t">Precisa de atenção</h2>
${
  lista.length
    ? html`<ul class="pend">${lista.map(
        (x) => html`<li class="pend__i pend__i--${x.tom}"><span>${x.texto}</span><a class="botao botao--sec botao--peq" href="${x.href}">${x.acao}</a></li>`,
      )}</ul>`
    : html`<div class="cartao"><p style="margin:0">Nada pendente agora. ${r.ativos ? "" : html`Comece <a href="${b}/funcionarios/novo">adicionando os funcionários</a>.`}</p></div>`
}
</section>
<section class="inicio__res" aria-labelledby="res-t"><h2 id="res-t">A empresa hoje</h2>
<ul class="lista res">
<li><a class="item" href="${b}/funcionarios">${icone("pessoas")}<span class="item__t"><span class="item__n">Funcionários ativos</span></span><span class="item__v">${r.ativos}${plano.limite !== Infinity ? html` <span class="mini">de ${plano.limite}</span>` : ""}</span></a></li>
<li><a class="item" href="${folha ? `${b}/folha/${folha.id}` : `${b}/folha`}">${icone("folha")}<span class="item__t"><span class="item__n">Folha do mês</span><span class="item__s">${nomeCompetencia(comp)}</span></span><span class="selo ${folha?.situacao === "fechada" ? "selo--verde" : folha ? "selo--amarelo" : "selo--cinza"}">${folha?.situacao === "fechada" ? "Fechada" : folha ? "Aberta" : "Não aberta"}</span></a></li>
<li><a class="item" href="${b}/ferias">${icone("sol")}<span class="item__t"><span class="item__n">Férias programadas</span></span><span class="item__v">${r.proximas.length}</span></a></li>
${p.verSensivel ? html`<li><a class="item" href="${b}/pagamentos">${icone("calendario")}<span class="item__t"><span class="item__n">Pagamentos previstos</span><span class="item__s">Salários, guias, 13º e férias dos próximos 90 dias</span></span></a></li>` : ""}
${p.verSensivel ? html`<li><a class="item" href="${b}/transicao-6x1" data-tour="transicao">${icone("grafico")}<span class="item__t"><span class="item__n">Em escala 6x1</span><span class="item__s">Veja o impacto da transição</span></span><span class="item__v">${r.em6x1}</span></a></li>` : ""}
</ul>
</section>
</div>
${
  r.proximas.length
    ? html`<h2>Próximas férias</h2><ul class="lista">${r.proximas.slice(0, 6).map(
        (f) => html`<li><a class="item" href="${b}/ferias/${f.id}/recibo">${icone("sol")}<span class="item__t"><span class="item__n">${f.nome}</span><span class="item__s">${dataBR(f.inicio)} a ${dataBR(f.fim)}${f.pagamento ? ` · pagar até ${dataBR(f.pagamento)}` : ""}</span></span></a></li>`,
      )}</ul>`
    : ""
}
${
  p.editarPessoas
    ? html`<div class="acoes"><a class="botao" data-tour="funcionario" href="${b}/funcionarios/novo">${icone("mais")} Adicionar funcionário</a><a class="botao botao--sec" data-tour="folha" href="${b}/folha">${icone("folha")} Folha do mês</a></div>`
    : html`<div class="acoes"><a class="botao" data-tour="folha" href="${b}/folha">${icone("folha")} Folha do mês</a></div>`
}
${tourEmpresa(emp.situacao === "teste")}`,
    { usuario: u },
  );
}

const ESCALA_NOME: Record<string, string> = { "5x2": "5x2", "6x1": "6x1", "12x36": "12x36", outra: "Outra" };

export function telaFuncionarios(u: Usuario, emp: Empresa, todos: FuncionarioLinha[], ver: "ativos" | "desligados" | "todos") {
  const p = permissoes(emp.papel);
  const plano = PLANOS[emp.plano] ?? PLANOS.teste;
  const b = `/e/${emp.id}`;
  const ativos = todos.filter((f) => !f.desligamento);
  const deslig = todos.filter((f) => f.desligamento);
  const lista = ver === "ativos" ? ativos : ver === "desligados" ? deslig : todos;
  const sal = (f: FuncionarioLinha) => (f.salario == null ? "—" : f.tipo_salario === "hora" ? `${moeda(f.salario)}/h` : moeda(f.salario));
  const busca = (f: FuncionarioLinha) => `${f.nome} ${f.cargo ?? ""}`.toLowerCase();
  const aba = (k: typeof ver, texto: string, n: number) =>
    html`<a class="aba" href="${b}/funcionarios${k === "ativos" ? "" : `?ver=${k}`}" ${k === ver ? raw('aria-current="page"') : ""}>${texto} <span class="aba__n">${n}</span></a>`;
  return layout(
    "Funcionários",
    html`<div class="cabeca"><h1>Funcionários</h1>${p.editarPessoas ? html`<a class="botao" href="${b}/funcionarios/novo">${icone("mais")} Adicionar</a>` : ""}</div>
${plano.limite !== Infinity ? html`<p class="mini">${ativos.length} de ${plano.limite} funcionários ativos do plano ${plano.nome}.</p>` : ""}
<nav class="abas" aria-label="Filtrar funcionários">${aba("ativos", "Ativos", ativos.length)}${aba("desligados", "Desligados", deslig.length)}${aba("todos", "Todos", todos.length)}</nav>
${
  lista.length > 5
    ? html`<label class="busca"><span class="sr">Buscar funcionário</span>${icone("lupa")}<input type="search" id="busca-func" placeholder="Buscar por nome ou cargo" autocomplete="off"></label>`
    : ""
}
${
  lista.length
    ? html`<div class="tabela-func"><table class="tabela"><thead><tr><th scope="col">Nome</th><th scope="col">Admissão</th><th scope="col">Escala</th><th scope="col" class="num">Salário</th></tr></thead><tbody>${lista.map(
        (f) => html`<tr data-busca="${busca(f)}"><td><a href="${b}/funcionarios/${f.id}">${f.nome}</a>${f.cargo ? html`<br><span class="mini">${f.cargo}</span>` : ""}${f.desligamento ? html` <span class="selo selo--cinza">Desligado em ${dataBR(f.desligamento)}</span>` : ""}</td><td>${dataBR(f.admissao)}</td><td>${ESCALA_NOME[f.escala] ?? f.escala}</td><td class="num">${sal(f)}</td></tr>`,
      )}</tbody></table></div>
<ul class="lista lista-func">${lista.map(
        (f) => html`<li data-busca="${busca(f)}"><a class="item" href="${b}/funcionarios/${f.id}">${icone("socio")}<span class="item__t"><span class="item__n">${f.nome}</span><span class="item__s">${f.cargo ?? "Sem cargo"} · ${ESCALA_NOME[f.escala] ?? f.escala} · desde ${dataBR(f.admissao)}${f.desligamento ? ` · desligado em ${dataBR(f.desligamento)}` : ""}</span></span><span class="item__v">${sal(f)}</span></a></li>`,
      )}</ul>
<p class="mini" id="busca-vazio" hidden>Nenhum funcionário com esse nome ou cargo.</p>`
    : html`<div class="lista"><p class="vazio">${ver === "desligados" ? "Nenhum funcionário desligado." : "Nenhum funcionário ainda."}</p></div>`
}
<script>${raw(`(function(){var b=document.getElementById("busca-func");if(!b)return;var v=document.getElementById("busca-vazio");
var tira=function(s){return s.toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g,"")};
b.addEventListener("input",function(){var q=tira(b.value.trim()),n=0;document.querySelectorAll("[data-busca]").forEach(function(e){var ok=!q||tira(e.dataset.busca).indexOf(q)>=0;e.hidden=!ok;if(ok)n++});v.hidden=n>0})})();`)}</script>`,
    { usuario: u },
  );
}
