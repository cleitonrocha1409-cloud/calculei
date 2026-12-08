// Telas do controle de férias.
import { html, raw } from "hono/html";
import type { DocumentoFolha } from "../../src/lib/trabalhista/recibos";
import type { Usuario } from "./acesso";
import { type Empresa, permissoes } from "./dados";
import type { Periodo, SituacaoPeriodo } from "./ferias";
import { feriadosNacionais } from "../../src/lib/trabalhista/holerite";

/** Feriados nacionais deste ano e dos dois seguintes, para a tela calcular a data de pagamento. */
const feriadosProximos = () => {
  const a = new Date().getUTCFullYear();
  return [a, a + 1, a + 2].flatMap(feriadosNacionais);
};
import { campo, dataBR, icone, layout, migalha, moeda, resumoErros } from "./paginas";

type Valores = Record<string, string | number | null | undefined>;

const SELO: Record<SituacaoPeriodo, [string, string]> = {
  vencida: ["Vencidas", "selo--vermelho"],
  atencao: ["Vencem em breve", "selo--amarelo"],
  "a-programar": ["A programar", ""],
  "em-aquisicao": ["Em aquisição", "selo--cinza"],
  quitado: ["Em dia", "selo--verde"],
};

export interface LinhaFerias {
  f: { id: string; nome: string; cargo: string | null; admissao: string };
  principal: Periodo | null;
}

export interface RegistroTela {
  id: string;
  nome: string;
  gozo_inicio: string | null;
  dias: number | null;
  abono_dias: number;
  liquido: number;
  pagamento: string | null;
}

const somarDias = (iso: string, n: number) => {
  const x = new Date(`${iso}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};

type Cel = ReturnType<typeof html> | string;
interface Linha {
  busca: string;
  celulas: Cel[];
  /** Versão do celular: título, linha de apoio, valor à direita e ação. */
  titulo: Cel;
  sub: Cel;
  lado?: Cel;
  acao?: Cel;
}

const NUM = /^(Saldo|Dias|Líquido)$/;

/** Tabela no computador e lista no celular, com o mesmo conteúdo. */
function tabela(colunas: string[], linhas: Linha[], vazio: string) {
  if (!linhas.length) return html`<div class="lista"><p class="vazio">${vazio}</p></div>`;
  return html`<div class="tabela-func"><table class="tabela"><thead><tr>${colunas.map((c) => html`<th scope="col" class="${NUM.test(c) ? "num" : ""}">${c}</th>`)}</tr></thead><tbody>${linhas.map(
    (l) => html`<tr data-busca="${l.busca}">${l.celulas.map((c, i) => html`<td class="${NUM.test(colunas[i] ?? "") ? "num" : ""}">${c}</td>`)}</tr>`,
  )}</tbody></table></div>
<ul class="lista lista-func">${linhas.map(
    (l) => html`<li data-busca="${l.busca}"><div class="item"><span class="item__t"><span class="item__n">${l.titulo}</span><span class="item__s">${l.sub}</span></span>${l.lado ? html`<span class="item__v">${l.lado}</span>` : ""}</div>${l.acao ? html`<div class="item__acao">${l.acao}</div>` : ""}</li>`,
  )}</ul>`;
}

export function telaFerias(u: Usuario, emp: Empresa, linhas: LinhaFerias[], registros: RegistroTela[], hoje: string, aviso?: string) {
  const pode = permissoes(emp.papel).editarPessoas;
  const b = `/e/${emp.id}`;
  const busca = (n: string, extra = "") => `${n} ${extra}`.toLowerCase();
  const peso: Record<string, number> = { vencida: 0, atencao: 1, "a-programar": 2 };
  const precisam = linhas
    .filter((l) => l.principal && l.principal.situacao in peso)
    .sort((x, y) => peso[x.principal!.situacao] - peso[y.principal!.situacao] || x.principal!.limiteInicio.localeCompare(y.principal!.limiteInicio));
  const tranquilos = linhas
    .filter((l) => !l.principal || !(l.principal.situacao in peso))
    .sort((x, y) => (x.principal?.fim ?? "9").localeCompare(y.principal?.fim ?? "9"));
  const comFim = registros.filter((r) => r.gozo_inicio && r.dias).map((r) => ({ ...r, fim: somarDias(r.gozo_inicio!, r.dias! - 1) }));
  const programadas = comFim.filter((r) => r.fim >= hoje).sort((x, y) => x.gozo_inicio!.localeCompare(y.gozo_inicio!));
  const historico = comFim.filter((r) => r.fim < hoje);
  const btnProgramar = (id: string) => html`<a class="botao botao--sec botao--peq" href="${b}/ferias/novo?f=${id}">Programar</a>`;
  const excluir = (id: string) =>
    pode
      ? html`<form method="post" action="${b}/ferias/${id}/excluir" data-confirma="Excluir este registro de férias?" class="inline"><button class="link-perigo" type="submit">Excluir</button></form>`
      : "";
  const recibo = (id: string) => html`<a href="${b}/ferias/${id}/recibo" target="_blank">Recibo</a> ${excluir(id)}`;
  const periodoCurto = (p: Periodo) => `${dataBR(p.inicio)} a ${dataBR(p.fim)}`;
  const selo = (p: Periodo) => html`<span class="selo ${SELO[p.situacao][1]}">${SELO[p.situacao][0]}</span>`;
  const emFerias = (r: { gozo_inicio: string | null; fim: string }) => r.gozo_inicio! <= hoje && r.fim >= hoje;
  const nomeCargo = (f: { nome: string; cargo: string | null }) => html`${f.nome}${f.cargo ? html`<br><span class="mini">${f.cargo}</span>` : ""}`;
  const diasTexto = (r: { dias: number | null; abono_dias: number }) => `${r.dias}${r.abono_dias ? ` + ${r.abono_dias} vendidos` : ""}`;
  return layout(
    "Férias",
    html`<h1>Férias</h1>
${aviso ? html`<p class="aviso aviso--ok" role="status">${aviso}</p>` : ""}
<nav class="abas" aria-label="Seções de férias">
<a class="aba" href="#precisam">Precisam de férias <span class="aba__n">${precisam.length}</span></a>
<a class="aba" href="#programadas">Programadas <span class="aba__n">${programadas.length}</span></a>
<a class="aba" href="#aquisicao">Em aquisição <span class="aba__n">${tranquilos.length}</span></a>
<a class="aba" href="#historico">Histórico <span class="aba__n">${historico.length}</span></a></nav>
${
  linhas.length > 5
    ? html`<label class="busca"><span class="sr">Buscar funcionário</span>${icone("lupa")}<input type="search" id="busca-func" placeholder="Buscar funcionário" autocomplete="off"></label><p class="mini" id="busca-vazio" hidden>Nenhum funcionário com esse nome.</p>`
    : ""
}

<section id="precisam"><h2>Precisam de férias</h2>
<p class="mini">Vencidas e as que precisam começar primeiro aparecem no topo.</p>
${tabela(
  ["Funcionário", "Período aquisitivo", "Saldo", "Começar até", "Situação", ""],
  precisam.map(({ f, principal }) => {
    const p = principal!;
    const prazo = p.situacao === "vencida" ? html`<strong class="txt-erro">prazo passou</strong>` : dataBR(p.limiteInicio);
    return {
      busca: busca(f.nome, f.cargo ?? ""),
      celulas: [nomeCargo(f), periodoCurto(p), `${p.saldo} dias`, prazo, selo(p), pode ? btnProgramar(f.id) : ""],
      titulo: f.nome,
      sub: html`${selo(p)} ${p.saldo} dias · ${p.situacao === "vencida" ? "prazo passou" : `começar até ${dataBR(p.limiteInicio)}`}`,
      acao: pode ? btnProgramar(f.id) : undefined,
    };
  }),
  "Ninguém precisa de férias agora.",
)}
${precisam.some((l) => l.principal!.situacao === "vencida") ? html`<p class="mini">Férias concedidas fora do prazo são pagas em dobro (CLT, art. 137).</p>` : ""}
</section>

<section id="programadas"><h2>Programadas e em andamento</h2>
${tabela(
  ["Funcionário", "Férias", "Dias", "Pagar até", "Líquido", ""],
  programadas.map((r) => {
    const nome = html`${r.nome}${emFerias(r) ? html` <span class="selo selo--verde">Em férias</span>` : ""}`;
    return {
      busca: busca(r.nome),
      celulas: [nome, `${dataBR(r.gozo_inicio)} a ${dataBR(r.fim)}`, diasTexto(r), r.pagamento ? dataBR(r.pagamento) : "—", moeda(r.liquido), recibo(r.id)],
      titulo: nome,
      sub: `${dataBR(r.gozo_inicio)} a ${dataBR(r.fim)} · ${diasTexto(r)} dias${r.pagamento ? ` · pagar até ${dataBR(r.pagamento)}` : ""}`,
      lado: moeda(r.liquido),
      acao: recibo(r.id),
    };
  }),
  "Nenhuma férias programada.",
)}
</section>

<section id="aquisicao"><details class="secao"><summary><h2>Em aquisição <span class="aba__n">${tranquilos.length}</span></h2></summary>
<p class="mini">Ainda não completaram 12 meses desde o último período, ou já tiraram todas as férias devidas.</p>
${tabela(
  ["Funcionário", "Situação"],
  tranquilos.map(({ f, principal: p }) => {
    const texto = p && p.situacao === "em-aquisicao" ? `Completa o período em ${dataBR(p.fim)}` : "Todos os períodos concedidos";
    return { busca: busca(f.nome, f.cargo ?? ""), celulas: [nomeCargo(f), texto], titulo: f.nome, sub: texto };
  }),
  "Nenhum funcionário nesta situação.",
)}</details></section>

<section id="historico"><details class="secao"><summary><h2>Histórico <span class="aba__n">${historico.length}</span></h2></summary>
${tabela(
  ["Funcionário", "Férias", "Dias", "Líquido", ""],
  historico.map((r) => ({
    busca: busca(r.nome),
    celulas: [r.nome, `${dataBR(r.gozo_inicio)} a ${dataBR(r.fim)}`, diasTexto(r), moeda(r.liquido), recibo(r.id)],
    titulo: r.nome,
    sub: `${dataBR(r.gozo_inicio)} a ${dataBR(r.fim)} · ${diasTexto(r)} dias`,
    lado: moeda(r.liquido),
    acao: recibo(r.id),
  })),
  "Nenhuma férias concluída ainda.",
)}</details></section>
<p class="mini">O prazo considera 30 dias por período. Faltas injustificadas no período aquisitivo podem reduzir os dias (CLT, art. 130).</p>
<script>${raw(`(function(){var b=document.getElementById("busca-func");if(!b)return;var v=document.getElementById("busca-vazio");
var tira=function(s){return s.toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g,"")};
b.addEventListener("input",function(){var q=tira(b.value.trim()),n=0;if(q)document.querySelectorAll("details.secao").forEach(function(d){d.open=true});
document.querySelectorAll("[data-busca]").forEach(function(e){var ok=!q||tira(e.dataset.busca).indexOf(q)>=0;e.hidden=!ok;if(ok)n++});v.hidden=n>0})})();`)}</script>`,
    { usuario: u },
  );
}

export function telaNovaFerias(
  u: Usuario,
  emp: Empresa,
  f: { id: string; nome: string },
  abertos: Periodo[],
  v: Valores,
  erros: Record<string, string> | undefined,
  previa?: { doc: DocumentoFolha; avisos: string[] },
) {
  const sel = String(v.aquisitivo ?? abertos[0]?.inicio ?? "");
  return layout(
    `Férias de ${f.nome}`,
    html`${migalha(`/e/${emp.id}/ferias`, "Férias")}<h1>Férias de ${f.nome}</h1>${resumoErros(erros)}
<form class="f" method="post" action="/e/${emp.id}/ferias/novo?f=${f.id}"><div class="grade">
<label class="cheia">Período aquisitivo<select name="aquisitivo">${abertos.map(
      (p) => html`<option value="${p.inicio}" ${p.inicio === sel ? raw("selected") : ""}>${dataBR(p.inicio)} a ${dataBR(p.fim)} · ${p.saldo} dias · começar até ${dataBR(p.limiteInicio)}</option>`,
    )}</select></label>
${campo("inicio", "Início das férias", v, erros, { tipo: "date", obrig: true })}
${campo("dias", "Dias de descanso", { ...v, dias: v.dias ?? 30 }, erros, { modo: "numeric", obrig: true })}
${campo("pagamento", "Data do pagamento", v, erros, { tipo: "date", dica: "(2 dias úteis antes do início; preenchida sozinha)" })}
${campo("media", "Média de variáveis", v, erros, { modo: "decimal", dica: "(R$ por mês; vem das folhas fechadas)" })}
<label class="marcar cheia"><input type="checkbox" name="vender" value="1" ${v.vender ? raw("checked") : ""}> Vender 10 dias (abono pecuniário)</label>
${erros?.vender ? html`<span class="erro">${erros.vender}</span>` : ""}
<label class="marcar cheia"><input type="checkbox" name="adiantar13" value="1" ${v.adiantar13 ? raw("checked") : ""}> Adiantar a 1ª parcela do 13º</label>
</div>
<div class="acoes"><button class="botao botao--sec" type="submit" name="acao" value="previa">Calcular</button>
${previa ? html`<button class="botao" type="submit" name="acao" value="salvar">Registrar férias</button>` : ""}</div></form>
${
  previa
    ? html`<div class="cartao" style="margin-top:1rem"><h2 style="margin-top:0">${previa.doc.titulo}</h2><p class="mini">${previa.doc.referencia}</p>
<table class="tabela hol"><tbody>${previa.doc.linhas.map(
        (l) => html`<tr><td>${l.descricao}${l.referencia ? html` <span class="mini">${l.referencia}</span>` : ""}</td><td class="v">${l.vencimento ? moeda(l.vencimento) : ""}</td><td class="v d">${l.desconto ? `− ${moeda(l.desconto)}` : ""}</td></tr>`,
      )}</tbody></table>
<dl class="dados"><dt>Líquido</dt><dd>${moeda(previa.doc.liquido)}</dd></dl>
${[...previa.avisos, ...previa.doc.avisos].map((a) => html`<p class="mini">• ${a}</p>`)}</div>`
    : html`<p class="mini">Toque em <strong>Calcular</strong> para ver o recibo antes de registrar.</p>`
}
<p class="mini">${icone("lista")} Depois de registrar, as férias entram no controle e o recibo fica disponível para imprimir.</p>
<script>${raw(`(function(){var F=${JSON.stringify(feriadosProximos())},i=document.querySelector('input[name="inicio"]'),p=document.querySelector('input[name="pagamento"]');if(!i||!p)return;
var mexeu=false;p.addEventListener("input",function(){mexeu=true});
function util(s){var w=new Date(s+"T12:00:00Z").getUTCDay();return w!==0&&w!==6&&F.indexOf(s)<0}
function antes(s){var t=new Date(s+"T12:00:00Z").getTime(),n=0,x;while(n<2){t-=864e5;x=new Date(t).toISOString().slice(0,10);if(util(x))n++}return x}
i.addEventListener("change",function(){if(!mexeu&&/^\\d{4}-\\d{2}-\\d{2}$/.test(i.value))p.value=antes(i.value)})})();`)}</script>`,
    { usuario: u },
  );
}
